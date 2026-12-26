import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { Database, User } from '../../shared/model';
import type { ParentMessageRow } from '../../shared/portal';
import { api } from '../api';
import '../academic/academic.css';

export function PortalMessagesSection({ db, user }: { db: Database; user: User }) {
 const [messages, setMessages] = useState<ParentMessageRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  studentId: db.students[0]?.id || '',
  teacherId: user.role === 'teacher' ? (user.teacherId || '') : (db.teachers[0]?.id || ''),
  subject: '',
  body: ''
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<{ messages: ParentMessageRow[] }>('/portal/messages');
   setMessages(Array.isArray(res?.messages) ? res.messages : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function send(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/portal/messages', 'POST', form);
   setMsg('Message sent.');
   setForm(f => ({ ...f, subject: '', body: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>{user.role === 'parent' || user.role === 'student' ? 'Communicate with Teachers' : 'Parent Messages'}</h1><p>Direct threaded communication between parents and teachers.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head"><h2><MessageSquare size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Send Message</h2></div>
    <form className="acad-form" onSubmit={e => void send(e)}>
     <div className="acad-grid cols-3">
      <label>Student *<select required value={form.studentId} onChange={e => setForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Teacher *<select required value={form.teacherId} disabled={user.role === 'teacher'} onChange={e => setForm(f => ({ ...f, teacherId: e.target.value }))}><option value="">Select teacher</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name} ({t.subject})</option>)}</select></label>
      <label>Subject *<input required placeholder="e.g. Question about math assignment" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} /></label>
      <label className="span-all">Message *<textarea required placeholder="Write your message…" value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Send size={14} /> Send Message</button>
    </form>
   </section>

   <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    {messages.map(m => (
     <section className="panel" key={m.id}>
      <div className="acad-card-head" style={{ marginBottom: 6 }}>
       <div>
        <b>{m.subject}</b>
        <div className="acad-sub-note">
         From <b>{m.senderName}</b> ({m.senderRole}) · Student: <b>{m.studentName}</b> · Teacher: <b>{m.teacherName}</b>
        </div>
       </div>
       <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span className="muted" style={{ fontSize: 12 }}>{m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}</span>
        <button type="button" className="secondary" onClick={() => setForm(f => ({ ...f, studentId: m.studentId, teacherId: m.teacherId, subject: m.subject.startsWith('Re:') ? m.subject : `Re: ${m.subject}` }))}>Reply</button>
       </div>
      </div>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{m.body}</p>
     </section>
    ))}
    {!messages.length && <section className="panel"><div className="empty">No messages yet. Start a conversation above!</div></section>}
   </div>
  </>
 );
}
