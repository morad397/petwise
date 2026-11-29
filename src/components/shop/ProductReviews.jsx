import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getReviews, writeReview, deleteReview } from '../../services/shopService';
import { getCurrentUser } from '../../services/authService';

export const Stars = ({ value, size = '1rem' }) => (
  <span style={{ color: '#f59e0b', fontSize: size, letterSpacing: '1px' }} aria-label={`${value} out of 5 stars`}>
    {'★★★★★'.slice(0, Math.round(value || 0))}
    <span style={{ color: '#d6dbe3' }}>{'★★★★★'.slice(Math.round(value || 0))}</span>
  </span>
);

// Pop-up with a product's reviews and a form to write (or update) your own
export default function ProductReviews({ product, onClose, onChanged }) {
  const me = getCurrentUser();
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  const load = () =>
    getReviews(product.id)
      .then((list) => {
        setReviews(list);
        const mine = list.find((r) => r.userId === me.id);
        if (mine) {
          setRating(mine.rating);
          setComment(mine.comment || '');
        }
      })
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const mine = reviews.find((r) => r.userId === me.id);

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      await writeReview(product.id, rating, comment.trim());
      setError('');
      await load();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleDelete = async (review) => {
    if (!window.confirm('Delete this review?')) return;
    try {
      await deleteReview(review.id);
      setComment('');
      setRating(5);
      await load();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 33, 56, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '12px' }} onClick={onClose}>
      <div className="section-card" style={{ width: 'min(560px, 100%)', maxHeight: '90vh', overflowY: 'auto', margin: 0 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <h2 style={{ margin: 0 }}>Reviews: {product.name}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {product.ratingCount > 0 && (
          <p style={{ margin: '6px 0 0', color: '#4a5568' }}>
            <Stars value={product.ratingAverage} /> {product.ratingAverage} out of 5 ({product.ratingCount} review{product.ratingCount > 1 ? 's' : ''})
          </p>
        )}

        {error && <p style={{ color: '#d93025', fontWeight: 600 }}>{error}</p>}

        {me.role === 'PET_OWNER' && (
          <form className="form-card" onSubmit={handleSubmit} style={{ marginTop: '12px' }}>
            <strong>{mine ? 'Your review' : 'Write a review'}</strong>
            <div style={{ display: 'flex', gap: '4px' }} role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.6rem', color: n <= rating ? '#f59e0b' : '#d6dbe3', padding: 0 }}>
                  ★
                </button>
              ))}
            </div>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="What did you think? (optional)"
              style={{ minHeight: '70px', resize: 'vertical', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0' }} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="submit" className="btn btn-primary">{mine ? 'Update Review' : 'Post Review'}</button>
              {mine && <button type="button" className="btn btn-ghost" style={{ color: '#d43a57' }} onClick={() => handleDelete(mine)}>Delete</button>}
            </div>
          </form>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
          {reviews.length === 0 && <p style={{ color: '#94a3b8' }}>No reviews yet.</p>}
          {reviews.map((r) => (
            <div key={r.id} style={{ borderTop: '1px solid #eef1f6', paddingTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <span><strong>{r.userName}</strong> <Stars value={r.rating} size="0.9rem" /></span>
                <small style={{ color: '#94a3b8' }}>
                  {r.verifiedPurchase && <span style={{ color: '#15803d', marginRight: '6px' }}>✓ Verified purchase</span>}
                  {new Date(r.updatedAt).toLocaleDateString()}
                </small>
              </div>
              {r.comment && <p style={{ margin: '4px 0 0', color: '#334155' }}>{r.comment}</p>}
              {me.role === 'ADMIN' && (
                <button className="btn btn-ghost" style={{ color: '#d43a57', padding: '2px 0' }} onClick={() => handleDelete(r)}>Remove review</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
