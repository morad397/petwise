import { useParams, useNavigate } from 'react-router-dom';
import usePet from '../hooks/usePet';
import useRecords from '../hooks/useRecords';
import RecordSection from '../components/medical/RecordSection';
import { weightsApi, habitsApi, formatDate, todayIso, daysAgoIso } from '../services/medicalService';

const ACTIVITIES = [
  { value: 'WALK', label: 'Walk', icon: '🐕' },
  { value: 'PLAY', label: 'Play', icon: '🎾' },
  { value: 'TRAINING', label: 'Training', icon: '🎓' },
  { value: 'GROOMING', label: 'Grooming', icon: '🛁' },
  { value: 'OTHER', label: 'Other', icon: '🐾' },
];

function WeightHabits() {
  const { petId } = useParams();
  const navigate = useNavigate();
  const { pet, loading } = usePet(petId);
  const weights = useRecords(weightsApi, petId, Boolean(pet));
  const habits = useRecords(habitsApi, petId, Boolean(pet));

  if (loading) return <p>Loading...</p>;
  if (!pet) return null;

  // newest first; compare each entry with the one before it
  const changeFrom = (index) => {
    const older = weights.records[index + 1];
    if (!older) return null;
    const diff = Math.round((weights.records[index].weightKg - older.weightKg) * 10) / 10;
    if (diff === 0) return '±0 kg';
    return `${diff > 0 ? '+' : ''}${diff} kg`;
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px' }}>
        <button className="btn btn-ghost" onClick={() => navigate(`/pets/${pet.id}`)}>← Back to {pet.name}'s Profile</button>
      </div>

      {weights.error && <p style={{ color: '#d93025', fontWeight: 'bold' }}>{weights.error}</p>}

      <RecordSection
        title={`Weight Tracker for ${pet.name}`}
        addLabel="Add Weight Entry"
        emptyText={`No weight entries added for ${pet.name}.`}
        records={weights.records}
        initialValues={{ weightKg: '', recordedDate: todayIso(), notes: '' }}
        fields={[
          { name: 'weightKg', label: 'Weight (kg)', type: 'number', step: '0.1', required: true },
          { name: 'recordedDate', label: 'Date', type: 'date', required: true },
          { name: 'notes', label: 'Notes' },
        ]}
        onCreate={async (values) => {
          await weightsApi.create(pet.id, { ...values, weightKg: Number(values.weightKg) });
          await weights.reload();
        }}
        onDelete={async (record) => {
          await weightsApi.remove(pet.id, record.id);
          await weights.reload();
        }}
        renderRecord={(w) => {
          const change = changeFrom(weights.records.indexOf(w));
          return (
            <>
              <strong style={{ fontSize: '1.05rem' }}>⚖️ {w.weightKg} kg</strong>
              {change && <span style={{ marginLeft: '8px', color: '#64748b' }}>({change})</span>}
              <p style={{ margin: '4px 0 0', color: '#4a5568' }}>{formatDate(w.recordedDate)}</p>
              {w.notes && <p style={{ margin: '4px 0 0', color: '#64748b' }}>{w.notes}</p>}
            </>
          );
        }}
      />

      {habits.error && <p style={{ color: '#d93025', fontWeight: 'bold' }}>{habits.error}</p>}
      {(() => {
        const weekAgo = daysAgoIso(6);
        const minutes = habits.records.filter((h) => h.activityDate >= weekAgo).reduce((sum, h) => sum + h.durationMinutes, 0);
        return habits.records.length > 0 && (
          <p style={{ margin: '0 0 8px', color: '#4a5568' }}>
            <strong>This week:</strong> {minutes} minutes of activity
          </p>
        );
      })()}
      <RecordSection
        title={`Habits & Activity for ${pet.name}`}
        addLabel="Add Activity"
        emptyText={`No activities added for ${pet.name}. Log walks, play time or training.`}
        records={habits.records}
        initialValues={{ activity: 'WALK', durationMinutes: '30', activityDate: todayIso(), notes: '' }}
        fields={[
          { name: 'activity', label: 'Activity', type: 'select', required: true, options: ACTIVITIES.map((a) => ({ value: a.value, label: `${a.icon} ${a.label}` })) },
          { name: 'durationMinutes', label: 'Minutes', type: 'number', step: '1', required: true },
          { name: 'activityDate', label: 'Date', type: 'date', required: true },
          { name: 'notes', label: 'Notes' },
        ]}
        onCreate={async (values) => {
          await habitsApi.create(pet.id, { ...values, durationMinutes: Number(values.durationMinutes) });
          await habits.reload();
        }}
        onDelete={async (record) => {
          await habitsApi.remove(pet.id, record.id);
          await habits.reload();
        }}
        renderRecord={(h) => {
          const info = ACTIVITIES.find((a) => a.value === h.activity) || ACTIVITIES[ACTIVITIES.length - 1];
          return (
            <>
              <strong style={{ fontSize: '1.05rem' }}>{info.icon} {info.label} • {h.durationMinutes} min</strong>
              <p style={{ margin: '4px 0 0', color: '#4a5568' }}>{formatDate(h.activityDate)}{h.createdByName ? ` • by ${h.createdByName}` : ''}</p>
              {h.notes && <p style={{ margin: '4px 0 0', color: '#64748b' }}>{h.notes}</p>}
            </>
          );
        }}
      />
    </>
  );
}

export default WeightHabits;
