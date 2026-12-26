import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BellRing, ExternalLink, Mail, MessageSquare, Send, Smartphone } from 'lucide-react';
import type { Database } from '../../shared/model';
import { api } from '../api';
import '../academic/academic.css';

const CHANNELS = ['SMS', 'Email', 'WhatsApp', 'Push'] as const;
const CATEGORIES = ['General', 'Birthday', 'Fee Reminder', 'Attendance', 'Examination', 'Holiday', 'Homework', 'Notice'] as const;

interface CommLogRow {
 id: string; channel: string; category: string; audience: string; recipientType: string;
 recipientName: string; destination: string; subject: string; message: string;
 provider: string; status: string; sentBy: string; createdAt: string;
}

export function CommunicationsHubSection({ db, go }: { db: Database; go: (p: never) => void }) {
 const [logs, setLogs] = useState<CommLogRow[]>([]);
 const [channelFilter, setChannelFilter] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  channel: 'SMS', category: 'General', recipientType: 'parent', recipientId: '',
  recipientName: '', destination: '', subject: '', message: ''
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const qs = channelFilter ? `?channel=${encodeURIComponent(channelFilter)}` : '';
   const res = await api<{ logs: CommLogRow[] }>(`/communications/logs${qs}`);
   setLogs(Array.isArray(res?.logs) ? res.logs : []);
  } catch (e) { setError((e as Error).message); }
 }, [channelFilter]);

 useEffect(() => { void load(); }, [load]);

 async function send(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/communications/send', 'POST', form);
   setMsg(`${form.channel} notification logged successfully.`);
   setForm(f => ({ ...f, subject: '', message: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const waPhone = form.destination.replace(/[^\d]/g, '');
 const waUrl = form.channel === 'WhatsApp' && waPhone && form.message
  ? `https://wa.me/${waPhone}?text=${encodeURIComponent(form.message)}`
  : '';

 return (
  <>
   <div className="page-heading">
    <div><h1>Communications &amp; Notifications</h1><p>Send SMS, Email, WhatsApp, and Push notifications and review unified delivery logs.</p></div>
   </div>
   <div className="acad-quick-links" style={{ marginBottom: 16 }}>
    <button className="secondary" onClick={() => go('announcements' as never)}>Notice Board</button>
    <button className="secondary" onClick={() => go('portalMessages' as never)}>Parent-Teacher Chat</button>
    <button className="secondary" onClick={() => go('attendanceReports' as never)}>Attendance Alerts</button>
    <button className="secondary" onClick={() => go('homeworkReports' as never)}>Homework Alerts</button>
    <button className="secondary" onClick={() => go('examResults' as never)}>Exam Notifications</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head">
     <h2><Send size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Send Notification</h2>
     <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {CHANNELS.map(ch => (
       <button key={ch} type="button" className={form.channel === ch ? 'primary' : 'secondary'} onClick={() => setForm(f => ({ ...f, channel: ch }))}>
        {ch === 'SMS' ? <Smartphone size={13} /> : ch === 'Email' ? <Mail size={13} /> : ch === 'WhatsApp' ? <MessageSquare size={13} /> : <BellRing size={13} />} {ch}
       </button>
      ))}
     </div>
    </div>
    <div className="acad-warning" style={{ marginBottom: 12 }}>
     <b>SMS / Email / WhatsApp</b> are recorded locally with simulated log providers (connect Twilio, MSG91, or SMTP in production for live delivery). <b>Push</b> messages appear immediately inside the recipient’s in-app <b>Notifications Inbox</b>.
    </div>
    <form className="acad-form" onSubmit={e => void send(e)}>
     <div className="acad-grid cols-3">
      <label>Category<select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Recipient Type
       <select value={form.recipientType} onChange={e => setForm(f => ({ ...f, recipientType: e.target.value, recipientId: '', recipientName: '', destination: '' }))}>
        <option value="parent">Parent</option>
        <option value="student">Student</option>
        <option value="teacher">Teacher</option>
        <option value="group">All Users (Broadcast)</option>
       </select>
      </label>
      {form.recipientType !== 'group' && (
       <label>Quick Select Recipient
        <select value={form.recipientId} onChange={e => {
         const id = e.target.value;
         if (form.recipientType === 'teacher') {
          const t = db.teachers.find(x => x.id === id);
          setForm(f => ({ ...f, recipientId: id, recipientName: t?.name || '', destination: form.channel === 'Email' ? (t?.email || '') : (t?.phone || '') }));
         } else {
          const s = db.students.find(x => x.id === id);
          setForm(f => ({ ...f, recipientId: id, recipientName: s ? (form.recipientType === 'parent' ? (s.fatherName || `${s.name}'s Parent`) : s.name) : '', destination: form.channel === 'Email' ? (s?.fatherEmail || s?.email || '') : (s?.fatherPhone || s?.phone || '') }));
         }
        }}>
         <option value="">Choose recipient</option>
         {form.recipientType === 'teacher'
          ? db.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)
          : db.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
       </label>
      )}
      <label>Recipient Name<input placeholder="e.g. Parent / Guardian" value={form.recipientName} onChange={e => setForm(f => ({ ...f, recipientName: e.target.value }))} /></label>
      <label>{form.channel === 'Email' ? 'Email Address' : form.channel === 'Push' ? 'Target' : 'Phone Number'}
       <input placeholder={form.channel === 'Email' ? 'name@example.com' : form.channel === 'Push' ? 'In-App' : '+91-9876543210'} value={form.destination} onChange={e => setForm(f => ({ ...f, destination: e.target.value }))} />
      </label>
      {(form.channel === 'Email' || form.channel === 'Push') && (
       <label>Subject / Title<input placeholder="Notification heading" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} /></label>
      )}
      <label className="span-all">Message *<textarea required placeholder="Enter notification message…" value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))} /></label>
     </div>
     <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      <button className="primary" disabled={busy}><Send size={14} /> Send {form.channel}</button>
      {waUrl && <a className="secondary" href={waUrl} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', textDecoration: 'none' }}><ExternalLink size={14} /> Open in WhatsApp</a>}
     </div>
    </form>
   </section>

   <section className="panel table-panel">
    <div className="acad-card-head">
     <h2>Delivery Log ({logs.length})</h2>
     <select value={channelFilter} onChange={e => setChannelFilter(e.target.value)} style={{ maxWidth: 180 }}>
      <option value="">All Channels</option>
      {CHANNELS.map(c => <option key={c}>{c}</option>)}
     </select>
    </div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Channel</th><th>Category</th><th>Recipient</th><th>Destination</th><th>Message</th><th>Provider</th><th>Status</th><th>Sent By</th></tr></thead>
      <tbody>{logs.map(l => (
       <tr key={l.id}>
        <td><span className="badge">{l.channel}</span></td>
        <td>{l.category}</td>
        <td><b>{l.recipientName}</b><div className="acad-sub-note">{l.audience}</div></td>
        <td className="mono">{l.destination}</td>
        <td>{l.subject ? <b>{l.subject}: </b> : null}{l.message}</td>
        <td>{l.provider}</td>
        <td><span className={'badge ' + l.status.toLowerCase()}>{l.status}</span></td>
        <td>{l.sentBy}</td>
       </tr>
      ))}</tbody>
     </table>
     {!logs.length && <div className="empty">No communication logs yet.</div>}
    </div>
   </section>
  </>
 );
}
