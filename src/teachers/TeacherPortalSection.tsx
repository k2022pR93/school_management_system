import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, CalendarOff, Plus, School } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import { calculateLeaveDays, LEAVE_TYPES, type StaffLeaveRow } from '../../shared/staff';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

interface MyData {
 teacher: { id: string; name: string; email: string; employeeId?: string; designation?: string; department?: string; subject?: string } | null;
 classes: { id: string; name: string; section: string; room: string; isClassTeacher?: boolean }[];
 subjects: { subject: string; classId: string | null; source: string }[];
 leaves: StaffLeaveRow[];
}

export function TeacherPortalSection({ db }: { db: Database }) {
 const [data, setData] = useState<MyData>({ teacher: null, classes: [], subjects: [], leaves: [] });
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({ leaveType: 'Casual', startDate: dateKey(), endDate: dateKey(), reason: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<MyData>('/teacher-portal/my');
   setData({
    teacher: res.teacher || null,
    classes: Array.isArray(res.classes) ? res.classes : [],
    subjects: Array.isArray(res.subjects) ? res.subjects : [],
    leaves: Array.isArray(res.leaves) ? res.leaves : []
   });
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function submitLeave(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/teacher-portal/leaves', 'POST', form);
   setMsg('Leave request submitted to administration.');
   setForm(f => ({ ...f, reason: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div>
     <h1>My Subjects &amp; Leave</h1>
     <p>{data.teacher ? `${data.teacher.name}${data.teacher.employeeId ? ` · ${data.teacher.employeeId}` : ''}${data.teacher.designation ? ` · ${data.teacher.designation}` : ''}` : 'View your assigned classes, subjects, and leave requests.'}</p>
    </div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <div className="acad-grid cols-2" style={{ gap: 16, marginBottom: 16 }}>
    <section className="panel table-panel">
     <div className="acad-card-head"><h2><School size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Assigned Classes ({data.classes.length})</h2></div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Class</th><th>Room</th><th>Role</th></tr></thead>
       <tbody>{data.classes.map(c => (
        <tr key={c.id}>
         <td><b>{c.name} · {c.section}</b></td>
         <td>{c.room || '—'}</td>
         <td><span className={'badge ' + (c.isClassTeacher ? 'paid' : 'active')}>{c.isClassTeacher ? 'Class Teacher' : 'Subject Teacher'}</span></td>
        </tr>
       ))}</tbody>
      </table>
      {!data.classes.length && <div className="empty">No classes assigned yet.</div>}
     </div>
    </section>

    <section className="panel table-panel">
     <div className="acad-card-head"><h2><BookOpen size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Assigned Subjects ({data.subjects.length})</h2></div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Subject</th><th>Class</th><th>Source</th></tr></thead>
       <tbody>{data.subjects.map((s, idx) => (
        <tr key={`${s.subject}-${s.classId}-${idx}`}>
         <td><b>{s.subject}</b></td>
         <td>{s.classId ? className(db, s.classId) : 'All'}</td>
         <td><span className="badge">{s.source}</span></td>
        </tr>
       ))}</tbody>
      </table>
      {!data.subjects.length && <div className="empty">No subjects assigned yet.</div>}
     </div>
    </section>
   </div>

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head">
     <h2><CalendarOff size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Apply for Leave</h2>
     <span className="badge active">{calculateLeaveDays(form.startDate, form.endDate)} day(s)</span>
    </div>
    <form className="acad-form" onSubmit={e => void submitLeave(e)}>
     <div className="acad-grid cols-3">
      <label>Leave Type<select value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))}>{LEAVE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Start Date *<input type="date" required value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></label>
      <label>End Date *<input type="date" required value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} /></label>
      <label className="span-all">Reason *<input required placeholder="e.g. Medical check-up, personal work" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={14} /> Submit Leave Request</button>
    </form>
   </section>

   <section className="panel table-panel">
    <div className="acad-card-head"><h2>My Leave Requests ({data.leaves.length})</h2></div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Review Note</th></tr></thead>
      <tbody>{data.leaves.map(l => (
       <tr key={l.id}>
        <td><span className="badge">{l.leaveType}</span></td>
        <td>{displayDate(l.startDate)}{l.endDate !== l.startDate ? ` – ${displayDate(l.endDate)}` : ''}</td>
        <td>{l.days}</td>
        <td>{l.reason}</td>
        <td><span className={'badge ' + (l.status === 'Approved' ? 'paid' : l.status === 'Rejected' ? 'absent' : 'pending')}>{l.status}</span></td>
        <td>{l.reviewNote || '—'}</td>
       </tr>
      ))}</tbody>
     </table>
     {!data.leaves.length && <div className="empty">No leave requests submitted yet.</div>}
    </div>
   </section>
  </>
 );
}
