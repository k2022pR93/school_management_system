import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { History, KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import '../academic/academic.css';

type Tab = 'permissions' | 'passwords' | 'loginHistory';

interface PermRow { id: string; role: string; module: string; canView: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean; }
interface SysUser { id: string; name: string; email: string; role: string; }
interface LoginRow { id: string; email: string; role: string; outcome: string; ipAddress: string; userAgent: string; reason: string; createdAt: string; }

export function SystemSecuritySection({ go }: { go: (p: never) => void }) {
 const [tab, setTab] = useState<Tab>('permissions');
 const [perms, setPerms] = useState<PermRow[]>([]);
 const [roleFilter, setRoleFilter] = useState('teacher');
 const [users, setUsers] = useState<SysUser[]>([]);
 const [history, setHistory] = useState<LoginRow[]>([]);
 const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
 const [resetForm, setResetForm] = useState({ userId: '', newPassword: '' });
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const [pRes, uRes, hRes] = await Promise.all([
    api<{ permissions: PermRow[] }>('/system/permissions'),
    api<{ users: SysUser[] }>('/system/users'),
    api<{ history: LoginRow[] }>('/system/login-history')
   ]);
   setPerms(Array.isArray(pRes?.permissions) ? pRes.permissions : []);
   setUsers(Array.isArray(uRes?.users) ? uRes.users : []);
   setHistory(Array.isArray(hRes?.history) ? hRes.history : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function togglePerm(p: PermRow, field: 'canView' | 'canCreate' | 'canEdit' | 'canDelete') {
  const updated = { ...p, [field]: !p[field] };
  setPerms(list => list.map(x => x.id === p.id ? updated : x));
  try { await api('/system/permissions', 'PUT', { permissions: [updated] }); setMsg(`Updated ${p.role} → ${p.module} permissions.`); }
  catch (e) { setError((e as Error).message); void load(); }
 }

 async function changeMyPassword(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/system/change-password', 'POST', pwForm);
   setMsg('Your password has been updated.');
   setPwForm({ currentPassword: '', newPassword: '' });
  } catch (err) { setError((err as Error).message); }
 }

 async function resetUserPassword(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api(`/system/users/${resetForm.userId}/reset-password`, 'POST', { newPassword: resetForm.newPassword });
   setMsg('User password reset successfully.');
   setResetForm({ userId: '', newPassword: '' });
  } catch (err) { setError((err as Error).message); }
 }

 const visiblePerms = perms.filter(p => p.role === roleFilter);

 return (
  <>
   <div className="page-heading">
    <div><h1>Roles, Permissions &amp; Security</h1><p>Module-wise role permissions, password management, and login history.</p></div>
    <button className="secondary" onClick={() => go('accounts' as never)}>Manage Portal Accounts →</button>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'permissions' ? 'active' : ''} onClick={() => setTab('permissions')}><ShieldCheck size={15} /> Module Permissions</button>
    <button className={tab === 'passwords' ? 'active' : ''} onClick={() => setTab('passwords')}><KeyRound size={15} /> Password Management</button>
    <button className={tab === 'loginHistory' ? 'active' : ''} onClick={() => setTab('loginHistory')}><History size={15} /> Login History ({history.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'permissions' && (
    <section className="panel table-panel">
     <div className="acad-card-head">
      <h2>Role Matrix</h2>
      <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} style={{ maxWidth: 180 }}>
       <option value="admin">Admin</option>
       <option value="teacher">Teacher</option>
       <option value="student">Student</option>
       <option value="parent">Parent</option>
      </select>
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Module</th><th>View</th><th>Create</th><th>Edit</th><th>Delete</th></tr></thead>
       <tbody>{visiblePerms.map(p => (
        <tr key={p.id}>
         <td><b style={{ textTransform: 'capitalize' }}>{p.module}</b></td>
         {(['canView', 'canCreate', 'canEdit', 'canDelete'] as const).map(f => (
          <td key={f}><input type="checkbox" checked={p[f]} onChange={() => void togglePerm(p, f)} /></td>
         ))}
        </tr>
       ))}</tbody>
      </table>
     </div>
    </section>
   )}

   {tab === 'passwords' && (
    <div className="acad-grid cols-2" style={{ gap: 16 }}>
     <section className="panel">
      <h2>Change My Password</h2>
      <form className="acad-form" onSubmit={e => void changeMyPassword(e)}>
       <label>Current Password<input type="password" required value={pwForm.currentPassword} onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value }))} /></label>
       <label>New Password (min 8 chars)<input type="password" minLength={8} required value={pwForm.newPassword} onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))} /></label>
       <button className="primary" style={{ alignSelf: 'flex-start' }}>Update My Password</button>
      </form>
     </section>
     <section className="panel">
      <h2>Admin Password Reset</h2>
      <form className="acad-form" onSubmit={e => void resetUserPassword(e)}>
       <label>Select User<select required value={resetForm.userId} onChange={e => setResetForm(f => ({ ...f, userId: e.target.value }))}><option value="">Choose user</option>{users.map(u => <option key={u.id} value={u.id}>{u.name} ({u.role}) — {u.email}</option>)}</select></label>
       <label>New Temporary Password (min 8 chars)<input type="password" minLength={8} required value={resetForm.newPassword} onChange={e => setResetForm(f => ({ ...f, newPassword: e.target.value }))} /></label>
       <button className="primary" style={{ alignSelf: 'flex-start' }}>Reset Password</button>
      </form>
     </section>
    </div>
   )}

   {tab === 'loginHistory' && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Email</th><th>Role</th><th>Outcome</th><th>IP Address</th><th>Reason</th><th>Time</th></tr></thead>
       <tbody>{history.map(h => (
        <tr key={h.id}>
         <td><b>{h.email}</b></td>
         <td><span className="badge">{h.role}</span></td>
         <td><span className={'badge ' + (h.outcome === 'Success' ? 'paid' : 'absent')}>{h.outcome}</span></td>
         <td className="mono">{h.ipAddress || '—'}</td>
         <td>{h.reason || '—'}</td>
         <td>{new Date(h.createdAt).toLocaleString()}</td>
        </tr>
       ))}</tbody>
      </table>
      {!history.length && <div className="empty">No login attempts recorded yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
