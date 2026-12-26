import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, ClipboardEdit, Plus, Trash2, X } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import {
 CORRECTION_STATUSES, STAFF_ATTENDANCE_STATUSES_LIST, STUDENT_ATTENDANCE_STATUSES,
 type AttendanceCorrectionRow, type AttendanceTargetType
} from '../../shared/attendance';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

export function AttendanceCorrectionsSection({ db, onDataChanged }: { db: Database; onDataChanged: () => Promise<void> }) {
 const [corrections, setCorrections] = useState<AttendanceCorrectionRow[]>([]);
 const [statusFilter, setStatusFilter] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  targetType: 'student' as AttendanceTargetType,
  personId: '',
  date: dateKey(),
  requestedStatus: 'Present',
  reason: ''
 });

 const load = useCallback(async () => {
  try {
   const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
   const res = await api<{ corrections: AttendanceCorrectionRow[] }>(`/attendance-mgmt/corrections${qs}`);
   setCorrections(res.corrections);
  } catch (e) { setError((e as Error).message); }
 }, [statusFilter]);

 useEffect(() => { void load(); }, [load]);

 const statusOptions = form.targetType === 'staff' ? STAFF_ATTENDANCE_STATUSES_LIST : STUDENT_ATTENDANCE_STATUSES;

 async function submit(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/attendance-mgmt/corrections', 'POST', form);
   setMsg('Correction request submitted. Approve it below to update the official attendance register.');
   setForm(f => ({ ...f, personId: '', reason: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function decide(id: string, decision: 'Approve' | 'Reject') {
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/attendance-mgmt/corrections/${id}/decision`, 'POST', { decision });
   setMsg(decision === 'Approve'
    ? 'Correction approved and applied to the attendance register.'
    : 'Correction request rejected.');
   await load();
   if (decision === 'Approve') await onDataChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function remove(id: string) {
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/attendance-mgmt/corrections/${id}`, 'DELETE');
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Attendance Corrections</h1><p>Request, review, and approve student or staff attendance changes with an audit trail.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 18 }}>
    <div className="acad-card-head">
     <h2><ClipboardEdit size={17} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Submit Attendance Correction</h2>
    </div>
    <form className="acad-form" onSubmit={e => void submit(e)}>
     <div className="acad-grid cols-3">
      <label>Record Type
       <select value={form.targetType} onChange={e => setForm(f => ({ ...f, targetType: e.target.value as AttendanceTargetType, personId: '', requestedStatus: 'Present' }))}>
        <option value="student">Student Attendance</option>
        <option value="staff">Teacher / Staff Attendance</option>
       </select>
      </label>
      <label>{form.targetType === 'student' ? 'Student *' : 'Teacher / Staff *'}
       <select required value={form.personId} onChange={e => setForm(f => ({ ...f, personId: e.target.value }))}>
        <option value="">Select {form.targetType === 'student' ? 'student' : 'staff member'}</option>
        {form.targetType === 'student'
         ? db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({className(db, s.classId)})</option>)
         : db.teachers.map(t => <option key={t.id} value={t.id}>{t.name} ({t.employeeId || t.staffType || 'Teaching'})</option>)}
       </select>
      </label>
      <label>Date *<input type="date" required value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></label>
      <label>Corrected Status *
       <select value={form.requestedStatus} onChange={e => setForm(f => ({ ...f, requestedStatus: e.target.value }))}>
        {statusOptions.map(st => <option key={st}>{st}</option>)}
       </select>
      </label>
      <label className="span-2">Reason for Correction *
       <input required placeholder="e.g. Medical note submitted, biometric punch missed" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
      </label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Submit Correction Request</button>
    </form>
   </section>

   <section className="panel table-panel">
    <div className="acad-card-head">
     <h2>Correction Audit Log ({corrections.length})</h2>
     <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ maxWidth: 180 }}>
      <option value="">All statuses</option>
      {CORRECTION_STATUSES.map(s => <option key={s}>{s}</option>)}
     </select>
    </div>
    <div className="table-scroll">
     <table>
      <thead>
       <tr><th>Type</th><th>Person</th><th>Date</th><th>Original</th><th>Requested</th><th>Reason</th><th>Status</th><th>Reviewed By</th><th>Actions</th></tr>
      </thead>
      <tbody>
       {corrections.map(c => (
        <tr key={c.id}>
         <td><span className="badge">{c.targetType === 'student' ? 'Student' : 'Staff'}</span></td>
         <td><b>{c.personName || 'Unknown'}</b><div className="acad-sub-note">by {c.requestedBy || 'admin'}</div></td>
         <td>{displayDate(c.date)}</td>
         <td><span className={'badge ' + c.originalStatus.toLowerCase().replace(/\s+/g, '-')}>{c.originalStatus || 'Unmarked'}</span></td>
         <td><span className={'badge ' + c.requestedStatus.toLowerCase().replace(/\s+/g, '-')}>{c.requestedStatus}</span></td>
         <td>{c.reason}</td>
         <td><span className={'badge ' + c.status.toLowerCase()}>{c.status}</span></td>
         <td>{c.reviewedBy || '—'}</td>
         <td>
          <div className="actions">
           {c.status === 'Pending' && (
            <>
             <button className="secondary" disabled={busy} onClick={() => void decide(c.id, 'Approve')} title="Approve & apply">
              <Check size={14} /> Approve
             </button>
             <button className="icon-button danger" disabled={busy} onClick={() => void decide(c.id, 'Reject')} aria-label="Reject" title="Reject">
              <X size={15} />
             </button>
            </>
           )}
           <button className="icon-button danger" disabled={busy} onClick={() => void remove(c.id)} aria-label="Delete" title="Delete">
            <Trash2 size={14} />
           </button>
          </div>
         </td>
        </tr>
       ))}
      </tbody>
     </table>
     {!corrections.length && <div className="empty">No attendance correction requests found.</div>}
    </div>
   </section>
  </>
 );
}
