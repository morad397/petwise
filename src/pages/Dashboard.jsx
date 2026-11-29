import { Link } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import heroImage from '../assets/hero.png';


const REMINDER_ICONS = {
  FEEDING: '🍖', MEDICATION: '💊', VACCINATION: '💉', VET_VISIT: '🩺', WALK: '🐕', APPOINTMENT: '📅', OTHER: '🔔',
};

// "in 3d" / "today" / "overdue"
const daysLeft = (iso) => {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const due = new Date(iso); due.setHours(0, 0, 0, 0);
  const days = Math.round((due - start) / 86400000);
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  return `${days}d`;
};

const AI_PICKS = [
  { id: 1, image: heroImage, label: 'Premium Salmon Dry Food', price: '38.99' },
  { id: 2, image: heroImage, label: 'Orthopedic Memory Foam Bed', price: '89.99' },
];

import PetImage from '../components/PetImage';
import { getMyPets, formatWeight, getAppointments } from '../services/dataService';
import { getCurrentUser } from '../services/authService';
import { getReminders } from '../services/reminderService';
import { formatDate, todayIso, getPetSummary, feedingApi } from '../services/medicalService';
import { completeReminder } from '../services/reminderService';

function Dashboard() {
  const [pets, setPets] = useState([]);
  const [userName] = useState(() => getCurrentUser().fullName || 'Pet Owner');
  const [summary, setSummary] = useState(null);
  const [todayMeals, setTodayMeals] = useState([]);
  const [activePetIndex, setActivePetIndex] = useState(0);
  const [appointments, setAppointments] = useState([]);
  const [reminders, setReminders] = useState([]);

  useEffect(() => {
    let cancelled = false;

    // The server returns only the logged-in user's pets
    getMyPets()
      .then((userPets) => {
        if (cancelled) return;
        setPets(userPets);
        let index = Number(localStorage.getItem('petwise-active-pet-index') || 0);
        if (index >= userPets.length) index = 0;
        setActivePetIndex(index);
      })
      .catch((error) => console.error('Failed to load pets', error));
    getAppointments()
      .then((list) => !cancelled && setAppointments(list))
      .catch((error) => console.error('Failed to load appointments', error));
    getReminders({ includeCompleted: false })
      .then((list) => !cancelled && setReminders(list))
      .catch((error) => console.error('Failed to load reminders', error));

    const handlePetChange = () => {
      setActivePetIndex(Number(localStorage.getItem('petwise-active-pet-index') || 0));
    };
    window.addEventListener('pet-changed', handlePetChange);

    return () => {
      cancelled = true;
      window.removeEventListener('pet-changed', handlePetChange);
    };
  }, []);

  const activePet = pets[activePetIndex] || pets[0] || { name: 'Your Pet', species: 'Pet', breed: '', age: '' };
  const activePetId = activePet.id;

  const loadPetDay = useCallback(() => {
    if (!activePetId) return;
    const day = todayIso();
    getPetSummary(activePetId, day).then(setSummary).catch(() => setSummary(null));
    feedingApi.list(activePetId, day).then(setTodayMeals).catch(() => setTodayMeals([]));
  }, [activePetId]);

  useEffect(() => {
    loadPetDay();
  }, [loadPetDay]);
  const daysAgo = (iso) => {
    const days = Math.round((new Date(todayIso()) - new Date(iso.slice(0, 10))) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 30) return `${days} days ago`;
    return formatDate(iso);
  };
  const recentActivity = (summary?.recentActivity || []).map((a, i) => ({ id: i, icon: a.icon, label: a.label, time: daysAgo(a.date) }));
  const healthScore = summary?.healthScore;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const scoreTips = (summary?.scoreParts || []).filter((p) => p.tip).map((p) => p.tip);

  // Today's real care checklist: the pet's meals + today's reminders for this pet
  const todayEnd = `${todayIso()}T23:59:59`;
  const checklist = [
    ...todayMeals.map((m) => ({ id: `meal-${m.id}`, kind: 'meal', ref: m, label: `${m.mealName} (${m.time}): ${m.food}${m.amount ? `, ${m.amount}` : ''}`, done: m.fed })),
    ...reminders
      .filter((r) => String(r.petId) === String(activePetId) && r.dueDate <= todayEnd)
      .map((r) => ({ id: `rem-${r.id}`, kind: 'reminder', ref: r, label: r.title, done: false })),
  ];
  const today = todayIso();
  const upcomingAppointments = appointments.filter(
    (a) => a.appointmentDate >= today && ['PENDING', 'CONFIRMED', 'RESCHEDULE_REQUESTED'].includes(a.status)
  );
  const upcoming = upcomingAppointments.slice(0, 3).map((a) => ({
    id: a.id,
    title: `${a.service} — ${a.petName}`,
    date: `${formatDate(a.appointmentDate)} · ${a.appointmentTime}`,
    with: a.clinicName,
    status: a.status === 'CONFIRMED' ? 'confirmed' : 'pending',
  }));
  const dueReminders = reminders.slice(0, 4).map((r) => ({
    id: r.id,
    icon: REMINDER_ICONS[r.type] || '🔔',
    label: r.petName && !r.title.includes(r.petName) ? `${r.title} (${r.petName})` : r.title,
    daysLeft: daysLeft(r.dueDate),
  }));
  const nextVisit = upcomingAppointments.find((a) => String(a.petId) === String(activePet.id));
  const aiPicks = AI_PICKS;

  const toggleChecklistItem = async (id) => {
    const item = checklist.find((c) => c.id === id);
    if (!item) return;
    try {
      if (item.kind === 'meal') {
        if (item.done) await feedingApi.undoFed(activePetId, item.ref.id, todayIso());
        else await feedingApi.markFed(activePetId, item.ref.id, todayIso());
      } else {
        await completeReminder(item.ref.id);
        setReminders((list) => list.filter((r) => r.id !== item.ref.id));
      }
      loadPetDay();
    } catch (e) {
      alert(e.message);
    }
  };

  return (
    <>
        <section className="section-card hero-panel dashboard-hero">
          <div>
            <p className="eyebrow">Your pet family</p>
            <h1>Welcome back, {userName}</h1>
            <p>Track appointments, reminders, health notes, and emergency support from one polished home dashboard.</p>
          </div>
          <div className="hero-actions">
            <Link to="/add-pet" className="btn btn-primary">+ Add New Pet</Link>
            <Link to="/appointments" className="btn btn-secondary">View Calendar</Link>
          </div>
        </section>

        {pets.length === 0 ? (
          <section className="section-card empty-dashboard-state">
            <h2>No pets added yet</h2>
            <p>Add your first dog or cat to start building your care dashboard.</p>
            <Link to="/add-pet" className="btn btn-primary">Add Your First Pet</Link>
          </section>
        ) : (
          <>
            <div className="dash-greeting-row">
              <div>
                <h1 className="dash-greeting">{greeting}, {userName.split(' ')[0]}!</h1>
                <p className="dash-subgreeting">
                  {healthScore == null
                    ? `Here's ${activePet.name}'s daily summary.`
                    : healthScore >= 80
                      ? `${activePet.name}'s care is up to date. Here's your daily summary.`
                      : `${activePet.name} needs a little attention: ${scoreTips[0] || 'check the summary below'}.`}
                </p>
              </div>
              <div className="dash-weather-pill">📅 {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
            </div>

            <div className="dash-grid">
              <div className="dash-col-main">
                <section className="section-card dash-pet-card">
                  <PetImage pet={activePet} className="dash-pet-avatar" />
                  <div className="dash-pet-info">
                    <div className="dash-pet-name-row">
                      <h3>{activePet.name}</h3>
                      <span className="status-pill">{activePet.species}</span>
                    </div>
                    <p className="dash-pet-sub">{activePet.breed} · {activePet.age} · {formatWeight(activePet, '—')}</p>
                    <div className="dash-pet-stats">
                      <div>
                        <strong>{healthScore != null ? `${healthScore}%` : '—'}</strong>
                        <span>Care Score</span>
                      </div>
                      <div>
                        <strong>{summary?.nextAppointmentDate ? formatDate(summary.nextAppointmentDate).replace(/, \d{4}$/, '') : nextVisit ? formatDate(nextVisit.appointmentDate).replace(/, \d{4}$/, '') : '—'}</strong>
                        <span>Next Vet</span>
                      </div>
                      <div>
                        <strong>{dueReminders.length} due</strong>
                        <span>Reminders</span>
                      </div>
                    </div>
                  </div>
                  <div className="dash-health-ring" style={{ '--pct': `${healthScore || 0}%` }}
                    title={(summary?.scoreParts || []).map((p) => `${p.label}: ${p.points}/${p.maxPoints}${p.tip ? ` (${p.tip})` : ''}`).join('\n')}>
                    <span>{healthScore ?? '—'}</span>
                    <small>Care</small>
                  </div>
                </section>

                <section className="section-card dash-checklist-card">
                  <div className="dash-card-header">
                    <h3>Daily Care Checklist</h3>
                    <span className="dash-muted">{checklist.filter((c) => c.done).length}/{checklist.length} done</span>
                  </div>
                  <div className="dash-progress-track">
                    <div
                      className="dash-progress-fill"
                      style={{ width: `${checklist.length ? (checklist.filter((c) => c.done).length / checklist.length) * 100 : 0}%` }}
                    />
                  </div>
                  <ul className="dash-checklist">
                    {checklist.length === 0 && (
                      <li><span>Nothing for today. Add {activePet.name}'s meals on the <Link to={`/pets/${activePetId}/feeding`}>Feeding</Link> page.</span></li>
                    )}
                    {checklist.map((item) => (
                      <li key={item.id} className={item.done ? 'is-done' : ''}>
                        <button
                          type="button"
                          className="dash-checkbox"
                          onClick={() => toggleChecklistItem(item.id)}
                          aria-label={`Toggle ${item.label}`}
                        />
                        <span>{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="section-card dash-activity-card">
                  <h3>Recent Activity</h3>
                  <ul className="dash-activity-list">
                    {recentActivity.length === 0 && <li><small>No activity recorded yet.</small></li>}
                    {recentActivity.map((activity) => (
                      <li key={activity.id}>
                        <span className="dash-activity-icon">{activity.icon}</span>
                        <div>
                          <p>{activity.label}</p>
                          <small>{activity.time}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <div className="dash-col-side">
                <section className="section-card dash-quick-actions">
                  <h3>Quick Actions</h3>
                  <div className="dash-quick-grid">
                    <Link to="/appointments" className="dash-quick-btn dash-quick-pink">
                      <span>📅</span>
                      Book Vet
                    </Link>
                    <Link to="/ai-vet" className="dash-quick-btn dash-quick-purple">
                      <span>💬</span>
                      AI Vet
                    </Link>
                    <Link to="/reminders" className="dash-quick-btn dash-quick-green">
                      <span>🔔</span>
                      Reminders
                    </Link>
                    <Link to="/shop" className="dash-quick-btn dash-quick-blue">
                      <span>🛍️</span>
                      Shop
                    </Link>
                  </div>
                </section>

                <section className="section-card dash-upcoming-card">
                  <div className="dash-card-header">
                    <h3>Upcoming</h3>
                    <Link to="/appointments" className="dash-link">View all</Link>
                  </div>
                  <ul className="dash-upcoming-list">
                    {upcoming.length === 0 && <li><small>No upcoming appointments.</small></li>}
                    {upcoming.map((item) => (
                      <li key={item.id}>
                        <div>
                          <p>{item.title}</p>
                          <small>{item.date} · {item.with}</small>
                        </div>
                        <span className={`dash-status-badge dash-status-${item.status}`}>
                          {item.status === 'confirmed' ? 'Confirmed' : 'Pending'}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link to="/appointments" className="dash-add-btn">+ Book Appointment</Link>
                </section>

                <section className="section-card dash-reminders-card">
                  <div className="dash-card-header">
                    <h3>Due Reminders</h3>
                    <Link to="/reminders" className="dash-link">View all</Link>
                  </div>
                  <ul className="dash-due-list">
                    {dueReminders.length === 0 && <li><small>No reminders due.</small></li>}
                    {dueReminders.map((item) => (
                      <li key={item.id}>
                        <span className="dash-activity-icon">{item.icon}</span>
                        <div>
                          <p>{item.label}</p>
                        </div>
                        <span className="dash-days-left">{item.daysLeft}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="section-card dash-ai-picks-card">
                  <div className="dash-card-header">
                    <h3>AI Picks for {activePet.name}</h3>
                    <Link to="/shop" className="dash-link">Shop all</Link>
                  </div>
                  <ul className="dash-picks-list">
                    {aiPicks.map((item) => (
                      <li key={item.id}>
                        <img src={item.image} alt={item.label} />
                        <div>
                          <p>{item.label}</p>
                          <small>${item.price}</small>
                        </div>
                        <Link to="/shop" className="dash-cart-btn" aria-label={`Add ${item.label} to cart`}>🛒</Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>
          </>
        )}
      </>
  );
}

export default Dashboard;
