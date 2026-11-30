import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import usePet from '../hooks/usePet';
import { getPetRecommendations, todayIso } from '../services/medicalService';

const PRIORITY_STYLE = {
  HIGH: { label: 'Important', color: '#b91c1c', background: '#fee2e2' },
  MEDIUM: { label: 'Recommended', color: '#b45309', background: '#fef3c7' },
  LOW: { label: 'Nice to do', color: '#1d4ed8', background: '#dbeafe' },
  INFO: { label: 'Info', color: '#047857', background: '#d1fae5' },
};

const CATEGORY_ICON = {
  Vaccinations: '💉', 'Vet visits': '🩺', Weight: '⚖️', Activity: '🐾', Feeding: '🍖', Medication: '💊', Care: '✅',
};

function Recommendations() {
  const { petId } = useParams();
  const navigate = useNavigate();
  const { pet, loading } = usePet(petId);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getPetRecommendations(petId, todayIso())
      .then(setData)
      .catch((err) => setError(err.message));
  }, [petId]);

  if (loading) return <p>Loading...</p>;
  if (!pet) return null;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px' }}>
        <button className="btn btn-ghost" onClick={() => navigate(`/pets/${pet.id}`)}>← Back to {pet.name}'s Profile</button>
      </div>

      <section className="section-card">
        <h2>Recommendations for {pet.name}</h2>
        <p className="eyebrow" style={{ color: '#d43a57', marginBottom: '16px' }}>Based on {pet.name}'s records in PetWise</p>

        {error && <p style={{ color: '#b91c1c' }}>{error}</p>}
        {!data && !error && <p style={{ color: '#64748b' }}>Checking {pet.name}'s records…</p>}

        {data && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {data.recommendations.map((tip, i) => {
              const style = PRIORITY_STYLE[tip.priority] || PRIORITY_STYLE.INFO;
              return (
                <div key={i} style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0', background: 'white', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '1.6rem', lineHeight: 1 }}>{CATEGORY_ICON[tip.category] || '📋'}</div>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                      <strong>{tip.title}</strong>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: style.color, background: style.background, padding: '2px 8px', borderRadius: '999px' }}>
                        {style.label}
                      </span>
                    </div>
                    <p style={{ margin: 0, color: '#475569' }}>{tip.detail}</p>
                  </div>
                  {tip.actionPath && (
                    <button className="btn btn-secondary" style={{ alignSelf: 'center' }} onClick={() => navigate(tip.actionPath)}>
                      {tip.actionLabel || 'Open'}
                    </button>
                  )}
                </div>
              );
            })}
            <p style={{ marginTop: '8px', color: '#64748b', fontSize: '0.85rem' }}>{data.disclaimer}</p>
          </div>
        )}
      </section>
    </>
  );
}

export default Recommendations;
