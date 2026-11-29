import { useState } from 'react';
import { changePassword } from '../services/authService';

const EMPTY = { current: '', next: '', confirm: '' };

// Used on the Settings page (owners, admins) and the staff Profile page
export default function ChangePasswordCard() {
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null); // { ok: boolean, text }
  const [isSaving, setIsSaving] = useState(false);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (form.next.length < 6) {
      setMessage({ ok: false, text: 'The new password must be at least 6 characters.' });
      return;
    }
    if (form.next !== form.confirm) {
      setMessage({ ok: false, text: 'The new passwords do not match.' });
      return;
    }
    setIsSaving(true);
    try {
      await changePassword(form.current, form.next);
      setForm(EMPTY);
      setMessage({ ok: true, text: 'Password changed. Use the new password next time you log in.' });
    } catch (e) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h3>Change Password</h3>
      {message && (
        <p style={{ margin: 0, fontWeight: 600, color: message.ok ? '#15803d' : '#d93025' }}>{message.text}</p>
      )}
      <label className="form-group">
        <span>Current password</span>
        <input type="password" autoComplete="current-password" value={form.current} onChange={set('current')} required />
      </label>
      <label className="form-group">
        <span>New password (at least 6 characters)</span>
        <input type="password" autoComplete="new-password" value={form.next} onChange={set('next')} required />
      </label>
      <label className="form-group">
        <span>Repeat new password</span>
        <input type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} required />
      </label>
      <button type="submit" className="btn btn-primary" disabled={isSaving}>
        {isSaving ? 'Saving…' : 'Change Password'}
      </button>
    </form>
  );
}
