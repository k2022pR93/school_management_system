import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, MessageSquare, Send } from 'lucide-react';
import type { Database } from '../../shared/model';
import type { HomeworkNotificationRow, HomeworkRow, PendingHomeworkReportRow } from '../../shared/homework';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import { exportPendingHomeworkCsv } from './homeworkExport';
import '../academic/academic.css';

type Tab = 'pending' | 'notifications';

export function HomeworkReportsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('pending');
 const [homeworks, setHomeworks] = useState<HomeworkRow[]>([]);
 const [rows, setRows] = useState<PendingHomeworkReportRow[]>([]);
 const [notifications, setNotifications] = useState<HomeworkNotificationRow[]>([]);
 const [filterClass, setFilterClass] = useState('');
 const [filterHw, setFilterHw] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 useEffect(() => {
  api<{ homework: HomeworkRow[] }>('/homework').then(r => setHomeworks(r.homework)).catch(() => {});
 }, []);

 const load = useCallback(async () => {
  setError('');
  try {
   const params = new URLSearchParams();
   if (filterClass) params.set('classId', filterClass);
   if (filterHw) params.set('homeworkId', filterHw);
   const qs = params.toString();
   const [pRes, nRes] = await Promise.all([
    api<{ rows: PendingHomeworkReportRow[] }>(`/homework/reports/pending${qs ? '?' + qs : ''}`),
    api<{ notifications: HomeworkNotificationRow[] }>('/homework/notifications')
   ]);
   setRows(pRes.rows); setNotifications(nRes.notifications);
  } catch (e) { setError((e as Error).message); }
 }, [filterClass, filterHw]);

 useEffect(() => { void load(); }, [load]);

 async function notify(targets: PendingHomeworkReportRow[]) {
  if (!targets.length) return;
  setBusy(true); setError(''); setMsg('');
  try {
   const items = targets.map(t => ({
    homeworkId: t.homeworkId,
    studentId: t.studentId,
    recipientName: t.parentName,
    phone: t.phone,
    message: `Dear ${t.parentName}, ${t.studentName}'s homework "${t.title}" (${t.subject}) due ${t.dueDate} is currently ${t.status}${t.isOverdue ? ' (OVERDUE)' : ''}. Please ensure submission.`
   }));
   const res = await api<{ sent: number }>('/homework/notifications/send', 'POST', { items });
   setMsg(`Logged ${res.sent} parent notification(s).`);
   await load();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 const overdueCount = rows.filter(r => r.isOverdue).length;

 return (
  <>
   <div className="page-heading">
    <div><h1>Pending Homework Reports &amp; Alerts</h1><p>Track missing, late, and resubmission homework items and notify parents.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'pending' ? 'active' : ''} onClick={() => setTab('pending')}><AlertTriangle size={15} /> Pending Homework ({rows.length})</button>
    <button className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}><MessageSquare size={15} /> Parent Notifications ({notifications.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'pending' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <div>
        <h2>Pending Filters</h2>
        <p className="acad-sub-note">{rows.length} pending item(s) · {overdueCount} overdue</p>
       </div>
       <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="secondary" disabled={!rows.length} onClick={() => exportPendingHomeworkCsv(rows, db)}><Download size={14} /> Export CSV</button>
        <button className="primary" disabled={busy || !rows.length} onClick={() => void notify(rows)}><Send size={14} /> Notify All Parents</button>
       </div>
      </div>
      <div className="acad-grid cols-2">
       <label>Class<select value={filterClass} onChange={e => setFilterClass(e.target.value)}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Homework<select value={filterHw} onChange={e => setFilterHw(e.target.value)}><option value="">All Active Homework</option>{homeworks.map(h => <option key={h.id} value={h.id}>{h.title}</option>)}</select></label>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Homework</th><th>Class</th><th>Subject</th><th>Due Date</th><th>Student</th><th>Parent / Contact</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
         {rows.map(r => (
          <tr key={`${r.homeworkId}-${r.studentId}`}>
           <td><b>{r.title}</b></td>
           <td>{className(db, r.classId)}</td>
           <td>{r.subject}</td>
           <td><span style={{ color: r.isOverdue ? '#b42318' : undefined, fontWeight: r.isOverdue ? 600 : 400 }}>{displayDate(r.dueDate)}{r.isOverdue ? ' (Overdue)' : ''}</span></td>
           <td><b>{r.studentName}</b><div className="acad-sub-note">{r.admissionNo}</div></td>
           <td>{r.parentName}<div className="acad-sub-note">{r.phone || 'No phone on file'}</div></td>
           <td><span className={'badge ' + (r.status === 'Missing' || r.isOverdue ? 'absent' : 'pending')}>{r.status}</span></td>
           <td><button className="secondary" disabled={busy} onClick={() => void notify([r])}><Send size={13} /> Notify</button></td>
          </tr>
         ))}
        </tbody>
       </table>
       {!rows.length && <div className="empty">No pending homework items! All active assignments are submitted.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'notifications' && (
    <section className="panel table-panel">
     <div className="acad-card-head"><h2>Parent Notification Log ({notifications.length})</h2></div>
     <div className="acad-warning" style={{ margin: '0 0 14px' }}>
      Homework notifications are logged locally with provider <b>Simulated (Log)</b> and recorded in <code>sms_logs.log</code>. Connect an SMS/WhatsApp gateway in production for live delivery.
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Recipient / Phone</th><th>Message</th><th>Provider</th><th>Status</th><th>Sent By</th></tr></thead>
       <tbody>
        {notifications.map(n => (
         <tr key={n.id}>
          <td><b>{n.studentName || 'Student'}</b></td>
          <td>{n.recipientName}<div className="acad-sub-note">{n.phone}</div></td>
          <td>{n.message}</td>
          <td>{n.provider}</td>
          <td><span className={'badge ' + n.status.toLowerCase()}>{n.status}</span></td>
          <td>{n.sentBy}</td>
         </tr>
        ))}
       </tbody>
      </table>
      {!notifications.length && <div className="empty">No homework parent notifications sent yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
