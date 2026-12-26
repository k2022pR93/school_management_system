import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Copy, DatabaseBackup, KeyRound, Plus, Settings, Upload } from 'lucide-react';
import { academicYearOptions } from '../../shared/model';
import { api } from '../api';
import '../academic/academic.css';

type Tab = 'profile' | 'backup' | 'apiKeys';

interface SchoolSettings {
 schoolName: string; tagline: string; email: string; phone: string; website: string;
 address: string; currency: string; timezone: string; currentAcademicYear: string;
 dateFormat: string; maintenanceMode: boolean;
}
interface ApiKeyRow { id: string; name: string; keyPrefix: string; scopes: string; status: string; createdBy: string; createdAt: string; }

export function SystemSettingsSection({ go }: { go: (p: never) => void }) {
 const [tab, setTab] = useState<Tab>('profile');
 const [settings, setSettings] = useState<SchoolSettings>({
  schoolName: 'Oakridge Academy', tagline: '', email: '', phone: '', website: '',
  address: '', currency: 'INR', timezone: 'Asia/Kolkata', currentAcademicYear: academicYearOptions()[0] || '2026-2027',
  dateFormat: 'YYYY-MM-DD', maintenanceMode: false
 });
 const [keys, setKeys] = useState<ApiKeyRow[]>([]);
 const [keyForm, setKeyForm] = useState({ name: '', scopes: 'read' });
 const [newApiKey, setNewApiKey] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const [sRes, kRes] = await Promise.all([
    api<{ settings: SchoolSettings }>('/system/settings'),
    api<{ keys: ApiKeyRow[] }>('/system/api-keys')
   ]);
   if (sRes?.settings) setSettings(s => ({ ...s, ...sRes.settings }));
   setKeys(Array.isArray(kRes?.keys) ? kRes.keys : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function saveSettings(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/system/settings', 'PUT', settings);
   setMsg('School profile and system settings saved.');
  } catch (err) { setError((err as Error).message); }
 }

 async function createKey(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg(''); setNewApiKey('');
  try {
   const res = await api<{ apiKey: string }>('/system/api-keys', 'POST', keyForm);
   setNewApiKey(res.apiKey);
   setMsg('API key generated. Copy it now — it is shown only once.');
   setKeyForm({ name: '', scopes: 'read' });
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function handleRestoreFile(e: ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  setError(''); setMsg('');
  try {
   const text = await file.text();
   const json = JSON.parse(text);
   const res = await api<{ restored: number }>('/system/restore', 'POST', json);
   setMsg(`Restored ${res.restored} configuration record(s) safely from backup.`);
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading"><div><h1>School Profile &amp; System Settings</h1><p>Configure school profile, academic session, backups, and external API keys.</p></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}><Settings size={15} /> School &amp; System Settings</button>
    <button className={tab === 'backup' ? 'active' : ''} onClick={() => setTab('backup')}><DatabaseBackup size={15} /> Backup &amp; Restore</button>
    <button className={tab === 'apiKeys' ? 'active' : ''} onClick={() => setTab('apiKeys')}><KeyRound size={15} /> API Management ({keys.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'profile' && (
    <section className="panel">
     <div className="acad-card-head">
      <h2>School Profile &amp; Session Settings</h2>
      <button className="secondary" onClick={() => go('academicYears' as never)}>Manage Academic Years →</button>
     </div>
     <form className="acad-form" onSubmit={e => void saveSettings(e)}>
      <div className="acad-grid cols-3">
       <label>School Name *<input required value={settings.schoolName} onChange={e => setSettings(s => ({ ...s, schoolName: e.target.value }))} /></label>
       <label>Tagline<input value={settings.tagline} onChange={e => setSettings(s => ({ ...s, tagline: e.target.value }))} /></label>
       <label>Contact Email<input type="email" value={settings.email} onChange={e => setSettings(s => ({ ...s, email: e.target.value }))} /></label>
       <label>Phone<input value={settings.phone} onChange={e => setSettings(s => ({ ...s, phone: e.target.value }))} /></label>
       <label>Website<input value={settings.website} onChange={e => setSettings(s => ({ ...s, website: e.target.value }))} /></label>
       <label>Current Academic Session<select value={settings.currentAcademicYear} onChange={e => setSettings(s => ({ ...s, currentAcademicYear: e.target.value }))}>{academicYearOptions([settings.currentAcademicYear]).map(y => <option key={y}>{y}</option>)}</select></label>
       <label>Currency<select value={settings.currency} onChange={e => setSettings(s => ({ ...s, currency: e.target.value }))}><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option></select></label>
       <label>Timezone<input value={settings.timezone} onChange={e => setSettings(s => ({ ...s, timezone: e.target.value }))} /></label>
       <label>Date Format<select value={settings.dateFormat} onChange={e => setSettings(s => ({ ...s, dateFormat: e.target.value }))}><option>YYYY-MM-DD</option><option>DD/MM/YYYY</option><option>MM/DD/YYYY</option></select></label>
       <label className="span-2">Address<input value={settings.address} onChange={e => setSettings(s => ({ ...s, address: e.target.value }))} /></label>
       <label className="acad-check"><input type="checkbox" checked={settings.maintenanceMode} onChange={e => setSettings(s => ({ ...s, maintenanceMode: e.target.checked }))} /> Maintenance Mode</label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }}>Save Settings</button>
     </form>
    </section>
   )}

   {tab === 'backup' && (
    <div className="acad-grid cols-2" style={{ gap: 16 }}>
     <section className="panel">
      <h2>Export JSON Backup</h2>
      <p className="muted" style={{ margin: '10px 0 16px' }}>Downloads a snapshot of core school records, settings, and role permissions. Password hashes and active session tokens are excluded for security.</p>
      <a href="/api/system/backup" className="primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderRadius: 9, textDecoration: 'none' }}><DatabaseBackup size={15} /> Download Backup JSON</a>
     </section>
     <section className="panel">
      <h2>Restore Configuration Snapshot</h2>
      <p className="muted" style={{ margin: '10px 0 16px' }}>Safely restores school profile settings and role permissions from a previously exported Campusly JSON backup without wiping user accounts.</p>
      <label className="secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderRadius: 9, border: '1px solid var(--line)' }}>
       <Upload size={15} /> Choose Backup JSON
       <input type="file" hidden accept=".json,application/json" onChange={e => void handleRestoreFile(e)} />
      </label>
     </section>
    </div>
   )}

   {tab === 'apiKeys' && (
    <>
     {newApiKey && (
      <div className="stu-notice" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
       <span><b>New API Key (shown once):</b> <code className="mono">{newApiKey}</code></span>
       <button type="button" className="secondary" onClick={() => void navigator.clipboard?.writeText(newApiKey)}><Copy size={13} /> Copy</button>
      </div>
     )}
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Generate API Key</h2></div>
      <form className="acad-form" onSubmit={e => void createKey(e)}>
       <div className="acad-grid cols-3">
        <label>Key Name *<input required placeholder="e.g. Mobile App Integration" value={keyForm.name} onChange={e => setKeyForm(f => ({ ...f, name: e.target.value }))} /></label>
        <label>Scopes<select value={keyForm.scopes} onChange={e => setKeyForm(f => ({ ...f, scopes: e.target.value }))}><option value="read">read</option><option value="read,write">read,write</option><option value="webhooks">webhooks</option></select></label>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}><button className="primary"><Plus size={14} /> Generate Key</button></div>
       </div>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Name</th><th>Key Preview</th><th>Scopes</th><th>Status</th><th>Created By</th><th>Action</th></tr></thead>
        <tbody>{keys.map(k => (
         <tr key={k.id}>
          <td><b>{k.name}</b></td>
          <td className="mono">{k.keyPrefix}</td>
          <td><span className="badge">{k.scopes}</span></td>
          <td><span className={'badge ' + (k.status === 'Active' ? 'paid' : 'absent')}>{k.status}</span></td>
          <td>{k.createdBy}</td>
          <td>
           <button className="secondary" onClick={() => void api(`/system/api-keys/${k.id}`, 'PATCH', { status: k.status === 'Active' ? 'Revoked' : 'Active' }).then(load)}>
            {k.status === 'Active' ? 'Revoke' : 'Reactivate'}
           </button>
          </td>
         </tr>
        ))}</tbody>
       </table>
       {!keys.length && <div className="empty">No API keys created yet.</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
