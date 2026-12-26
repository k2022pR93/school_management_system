import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarOff, Check, Plus, X } from 'lucide-react';
import { dateKey, type Database, type User } from '../../shared/model';
import { computeInclusiveDays, STUDENT_LEAVE_TYPES, type StudentLeaveRow } from '../../shared/portal';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

export function PortalLeavesSection({ db, user }: { db: Database; user: User }) {
 const canReview = user.role === 'admin' || user.role === 'teacher';
 const canApply = user.role === 'parent' || user.role === 'student' || user.role === 'admin';
 const [leaves, setLeaves] = useState<StudentLeaveRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  studentId: db.students[0]?.id || '',
  leaveType: 'Sick Leave',
  startDate: dateKey(),
  endDate: dateKey(),
  reason: ''
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<{ leaves: StudentLeaveRow[] }>('/portal/leaves');
   setLeaves(Array.isArray(res?.leaves) ? res.leaves : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function submit(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/portal/leaves', 'POST', form);
   setMsg('Leave application submitted for review.');
   setForm(f => ({ ...f, reason: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function decide(id: string, decision: 'Approve' | 'Reject') {
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/portal/leaves/${id}/decision`, 'POST', { decision });
   setMsg(`Leave request ${decision === 'Approve' ? 'approved' : 'rejected'}.`);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>{canReview ? 'Student Leave Requests' : 'Apply for Leave'}</h1><p>{canReview ? 'Review and approve or reject parent-submitted student leave applications.' : 'Submit a leave request for your child and track approval status.'}</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {canApply && (
    <section className="panel" style={{ marginBottom: 16 }}>
     <div className="acad-card-head">
      <h2><CalendarOff size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />New Leave Application</h2>
      <span className="badge active">{computeInclusiveDays(form.startDate, form.endDate)} day(s)</span>
     </div>
     <form className="acad-form" onSubmit={e => void submit(e)}>
      <div className="acad-grid cols-3">
       <label>Student *<select required value={form.studentId} onChange={e => setForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({className(db, s.classId)})</option>)}</select></label>
       <label>Leave Type<select value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))}>{STUDENT_LEAVE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Start Date *<input type="date" required value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></label>
       <label>End Date *<input type="date" required value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} /></label>
       <label className="span-2">Reason *<input required placeholder="e.g. Fever and doctor appointment" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={14} /> Submit Leave Request</button>
     </form>
    </section>
   )}

   <section className="panel table-panel">
    <div className="acad-card-head"><h2>Leave History ({leaves.length})</h2></div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Student</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Reviewed By</th>{canReview && <th>Actions</th>}</tr></thead>
      <tbody>{leaves.map(l => (
       <tr key={l.id}>
        <td><b>{l.studentName}</b><div className="acad-sub-note">{l.classId ? className(db, l.classId) : ''}</div></td>
        <td><span className="badge">{l.leaveType}</span></td>
        <td>{displayDate(l.startDate)}{l.endDate !== l.startDate ? ` – ${displayDate(l.endDate)}` : ''}</td>
        <td>{l.days}</td>
        <td>{l.reason}</td>
        <td><span className={'badge ' + (l.status === 'Approved' ? 'paid' : l.status === 'Rejected' ? 'absent' : 'pending')}>{l.status}</span></td>
        <td>{l.reviewedBy || '—'}</td>
        {canReview && (
         <td>
          {l.status === 'Pending' ? (
           <div className="actions">
            <button className="secondary" disabled={busy} onClick={() => void decide(l.id, 'Approve')}><Check size={13} /> Approve</button>
            <button className="icon-button danger" disabled={busy} onClick={() => void decide(l.id, 'Reject')} aria-label="Reject"><X size={14} /></button>
           </div>
          ) : '—'}
         </td>
        )}
       </tr>
      ))}</tbody>
     </table>
     {!leaves.length && <div className="empty">No leave applications found.</div>}
    </div>
   </section>
  </>
 );
}
