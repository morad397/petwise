// medicalService.js
// A pet's medical records: vaccinations, treatments (vet visits + medications) and weight entries.

import { apiRequest } from './api';

const base = (petId, kind) => `/pets/${encodeURIComponent(petId)}/${kind}`;

function recordApi(kind) {
  return {
    list: (petId) => apiRequest(base(petId, kind)),
    create: (petId, data) => apiRequest(base(petId, kind), { method: 'POST', body: data }),
    update: (petId, id, data) => apiRequest(`${base(petId, kind)}/${id}`, { method: 'PUT', body: data }),
    remove: (petId, id) => apiRequest(`${base(petId, kind)}/${id}`, { method: 'DELETE' }),
  };
}

export const vaccinationsApi = recordApi('vaccinations');
export const treatmentsApi = recordApi('treatments');
export const weightsApi = recordApi('weights');
export const habitsApi = recordApi('habits');

// Dashboard summary: { healthScore, scoreParts: [{label, points, maxPoints, tip}], recentActivity, nextAppointmentDate }
export const getPetSummary = (petId, date) => apiRequest(`/pets/${encodeURIComponent(petId)}/summary?date=${date}`);
// care tips worked out on the server from the pet's records (simple rules, not AI)
export const getPetRecommendations = (petId, date) =>
  apiRequest(`/pets/${encodeURIComponent(petId)}/recommendations?date=${date}`);

// "2026-03-01" -> "Mar 1, 2026"
export const formatDate = (isoDate) => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

// Today's local date as "YYYY-MM-DD"
export const todayIso = () => new Date().toLocaleDateString('en-CA');

// The local date n days ago as "YYYY-MM-DD"
export const daysAgoIso = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA');
};

// --- Feeding schedule (meals + "fed today" log) ---
const feedingBase = (petId) => `/pets/${encodeURIComponent(petId)}/feeding`;
export const feedingApi = {
  // date: the user's local "YYYY-MM-DD", so "fed" means fed on their today
  list: (petId, date) => apiRequest(`${feedingBase(petId)}?date=${date}`),
  create: (petId, data) => apiRequest(feedingBase(petId), { method: 'POST', body: data }),
  update: (petId, id, data) => apiRequest(`${feedingBase(petId)}/${id}`, { method: 'PUT', body: data }),
  remove: (petId, id) => apiRequest(`${feedingBase(petId)}/${id}`, { method: 'DELETE' }),
  markFed: (petId, id, date) => apiRequest(`${feedingBase(petId)}/${id}/fed`, { method: 'POST', body: { date } }),
  undoFed: (petId, id, date) => apiRequest(`${feedingBase(petId)}/${id}/fed?date=${date}`, { method: 'DELETE' }),
};
