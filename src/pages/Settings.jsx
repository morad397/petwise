import { useEffect, useState } from 'react';
import ChangePasswordCard from '../components/ChangePasswordCard';
import UserAvatar from '../components/UserAvatar';
import { getCurrentUser, updateMe } from '../services/authService';
import { getAddresses, saveAddress, deleteAddress } from '../services/shopService';

const ROLE_LABELS = { PET_OWNER: 'Pet Owner', CLINIC_STAFF: 'Clinic Staff', ADMIN: 'Admin' };
const DEFAULT_PREFS = { feeding_reminders: true, vaccination_reminders: true, vet_reminders: true, language: 'en' };
const EMPTY_ADDRESS = { label: '', fullName: '', street: '', city: '', postalCode: '', phone: '', isDefault: false };

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

function Settings() {
  const [user, setUser] = useState(getCurrentUser);
  const [form, setForm] = useState(() => ({
    fullName: user.fullName || '',
    email: user.email || '',
    bio: user.bio || '',
    avatarUrl: user.avatarUrl || '',
    preferences: { ...DEFAULT_PREFS, ...(user.preferences || {}) },
  }));
  const [message, setMessage] = useState(null); // { ok, text }
  const [isSaving, setIsSaving] = useState(false);

  const [addresses, setAddresses] = useState([]);
  const [addressForm, setAddressForm] = useState(null);

  const loadAddresses = () => getAddresses().then(setAddresses).catch(() => setAddresses([]));
  useEffect(() => {
    loadAddresses();
  }, []);

  const setField = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));
  const setPref = (name, value) => setForm((current) => ({ ...current, preferences: { ...current.preferences, [name]: value } }));

  const handlePhoto = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessage({ ok: false, text: 'Please choose a JPEG, PNG or WEBP image.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMessage({ ok: false, text: 'The photo is too large (max 2 MB).' });
      return;
    }
    setForm((current) => ({ ...current, avatarUrl: '' }));
    const dataUrl = await fileToDataUrl(file);
    setForm((current) => ({ ...current, avatarUrl: dataUrl }));
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    setMessage(null);
    try {
      // The role cannot be changed here; only an admin can change roles.
      const updated = await updateMe({
        fullName: form.fullName,
        email: form.email,
        bio: form.bio,
        avatarUrl: form.avatarUrl || null,
        preferences: form.preferences,
      });
      setUser(updated);
      setMessage({ ok: true, text: 'Settings saved.' });
    } catch (e) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setIsSaving(false);
    }
  }

  const handleSaveAddress = async (event) => {
    event.preventDefault();
    try {
      await saveAddress({
        ...addressForm,
        label: addressForm.label.trim() || null,
        postalCode: addressForm.postalCode.trim() || null,
        phone: addressForm.phone.trim() || null,
      });
      setAddressForm(null);
      loadAddresses();
    } catch (e) {
      alert(e.message);
    }
  };

  const runAddress = async (action) => {
    try {
      await action();
      loadAddresses();
    } catch (e) {
      alert(e.message);
    }
  };

  return (
    <>
      <section className="section-card">
        <p className="eyebrow">Preferences</p>
        <h1>Settings</h1>

        {message && <p style={{ color: message.ok ? '#15803d' : '#d93025', fontWeight: 'bold' }}>{message.text}</p>}
        <form className="settings-grid" onSubmit={handleSubmit}>
          <div className="form-card">
            <h3>Profile</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <UserAvatar user={{ fullName: form.fullName, avatar: form.avatarUrl }} size={72} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                  Change photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhoto} style={{ display: 'none' }} />
                </label>
                {form.avatarUrl && (
                  <button type="button" className="btn btn-ghost" onClick={() => setForm((c) => ({ ...c, avatarUrl: '' }))}>Remove photo</button>
                )}
              </div>
            </div>
            <label className="form-group">
              <span>Full Name</span>
              <input type="text" value={form.fullName} onChange={setField('fullName')} placeholder="Enter your name" />
            </label>
            <label className="form-group">
              <span>Email</span>
              <input type="email" value={form.email} onChange={setField('email')} placeholder="Enter your email" />
            </label>
            <label className="form-group">
              <span>About me</span>
              <textarea value={form.bio} onChange={setField('bio')} maxLength={500} placeholder="e.g. Proud owner of two cats" style={{ minHeight: '70px', resize: 'vertical' }} />
            </label>
            <label className="form-group">
              <span>Role</span>
              <input type="text" value={ROLE_LABELS[user.role] || user.role || ''} disabled />
            </label>
          </div>

          <div className="form-card">
            <h3>Notifications</h3>
            <label className="checkbox-row">
              <input type="checkbox" checked={form.preferences.feeding_reminders} onChange={(e) => setPref('feeding_reminders', e.target.checked)} /> Feeding reminders
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={form.preferences.vaccination_reminders} onChange={(e) => setPref('vaccination_reminders', e.target.checked)} /> Vaccination reminders
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={form.preferences.vet_reminders} onChange={(e) => setPref('vet_reminders', e.target.checked)} /> Vet visit reminders
            </label>
          </div>

          <div className="form-card">
            <h3>Language</h3>
            <label className="form-group">
              <span>Preferred language</span>
              <select value={form.preferences.language} onChange={(e) => setPref('language', e.target.value)}>
                <option value="en">English</option>
                <option value="he">עברית</option>
                <option value="ar">العربية</option>
              </select>
            </label>
            <small style={{ color: '#64748b' }}>Saved to your account. The interface is in English for now.</small>
          </div>

          <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save Settings'}</button>
        </form>
      </section>

      <section className="section-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Saved Addresses</h2>
          {!addressForm && (
            <button className="btn btn-secondary" onClick={() => setAddressForm({ ...EMPTY_ADDRESS, fullName: user.fullName || '' })}>+ Add Address</button>
          )}
        </div>
        <p style={{ color: '#64748b' }}>Used to fill in the shipping address at checkout.</p>

        {addressForm && (
          <form className="form-card" onSubmit={handleSaveAddress}>
            <label className="form-group"><span>Label</span>
              <input value={addressForm.label} onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })} placeholder="e.g. Home, Work" />
            </label>
            <label className="form-group"><span>Full name *</span>
              <input required value={addressForm.fullName} onChange={(e) => setAddressForm({ ...addressForm, fullName: e.target.value })} />
            </label>
            <label className="form-group"><span>Street and number *</span>
              <input required value={addressForm.street} onChange={(e) => setAddressForm({ ...addressForm, street: e.target.value })} />
            </label>
            <label className="form-group"><span>City *</span>
              <input required value={addressForm.city} onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })} />
            </label>
            <label className="form-group"><span>Postal code</span>
              <input value={addressForm.postalCode} onChange={(e) => setAddressForm({ ...addressForm, postalCode: e.target.value })} />
            </label>
            <label className="form-group"><span>Phone</span>
              <input value={addressForm.phone} onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })} />
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={addressForm.isDefault} onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })} /> Use as default
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="submit" className="btn btn-primary">Save Address</button>
              <button type="button" className="btn btn-ghost" onClick={() => setAddressForm(null)}>Cancel</button>
            </div>
          </form>
        )}

        {addresses.length === 0 && !addressForm && <p style={{ color: '#94a3b8' }}>No saved addresses yet.</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
          {addresses.map((a) => (
            <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '12px 14px', border: '1px solid #eef1f6', borderRadius: '12px', background: 'white' }}>
              <div>
                <strong>{a.label || 'Address'}</strong>
                {a.isDefault && <span className="status-pill status-completed" style={{ marginLeft: '8px', padding: '2px 8px' }}>Default</span>}
                <div style={{ color: '#4a5568' }}>{a.fullName}, {a.street}, {a.city}{a.postalCode ? ` ${a.postalCode}` : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                {!a.isDefault && <button className="btn btn-ghost" onClick={() => runAddress(() => saveAddress({ ...a, isDefault: true }))}>Make default</button>}
                <button className="btn btn-ghost" onClick={() => setAddressForm({ ...EMPTY_ADDRESS, ...a, label: a.label || '', postalCode: a.postalCode || '', phone: a.phone || '' })}>Edit</button>
                <button className="btn btn-ghost" style={{ color: '#d43a57' }} onClick={() => window.confirm('Delete this address?') && runAddress(() => deleteAddress(a.id))}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section-card">
        <ChangePasswordCard />
      </section>
    </>
  );
}

export default Settings;
