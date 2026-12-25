import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Award, Banknote, CalendarOff, CheckCircle2, ClipboardCheck, Download, Plus, RefreshCw, Star, Trash2, UsersRound, XCircle } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database, type Row } from '../../shared/model';
import {
 calculateLeaveDays, formatMoney, LEAVE_STATUSES, LEAVE_TYPES, STAFF_ATTENDANCE_STATUSES,
 STAFF_PAYMENT_MODES, type StaffAttendanceRow, type StaffLeaveRow, type StaffPayrollRow,
 type StaffSalaryStructure, type TeacherEvaluationRow, type TeacherPerformanceSummary
} from '../../shared/staff';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import { TeacherList } from '../TeacherList';
import { downloadPayslipPdf, downloadPerformanceReportPdf } from './teacherExport';
import './teachers.css';

type Tab = 'directory' | 'attendance' | 'leave' | 'payroll' | 'performance';

export function TeachersWorkspace({
 db, admin, edit, remove, viewProfile, openIdCard
}: {
 db: Database; admin: boolean;
 edit: (r: Row) => void; remove: (r: Row) => void;
 viewProfile?: (r: Row) => void; openIdCard?: (r: Row) => void;
}) {
 const [tab, setTab] = useState<Tab>('directory');
 if (!admin || !viewProfile) {
  return <TeacherList db={db} admin={admin} edit={edit} remove={remove} />;
 }
 return (
  <>
   <div className="tch-workspace-tabs" role="tablist" aria-label="Teacher workspace sections">
    <button type="button" className={tab === 'directory' ? 'active' : ''} onClick={() => setTab('directory')}><UsersRound size={15} /> Directory &amp; Staff</button>
    <button type="button" className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}><ClipboardCheck size={15} /> Staff Attendance</button>
    <button type="button" className={tab === 'leave' ? 'active' : ''} onClick={() => setTab('leave')}><CalendarOff size={15} /> Leave</button>
    <button type="button" className={tab === 'payroll' ? 'active' : ''} onClick={() => setTab('payroll')}><Banknote size={15} /> Payroll &amp; Payslips</button>
    <button type="button" className={tab === 'performance' ? 'active' : ''} onClick={() => setTab('performance')}><Award size={15} /> Performance</button>
   </div>
   {tab === 'directory' && <TeacherList db={db} admin={admin} edit={edit} remove={remove} viewProfile={viewProfile} openIdCard={openIdCard} />}
   {tab === 'attendance' && <BulkAttendance db={db} />}
   {tab === 'leave' && <BulkLeaves db={db} />}
   {tab === 'payroll' && <BulkPayroll db={db} />}
   {tab === 'performance' && <BulkPerformance db={db} />}
  </>
 );
}

function BulkAttendance({ db }: { db: Database }) {
 const [date, setDate] = useState(dateKey());
 const [records, setRecords] = useState<StaffAttendanceRow[]>([]);
 const [draft, setDraft] = useState<Record<string, { status: string; notes: string }>>({});
 const [busy, setBusy] = useState(false);
 const [msg, setMsg] = useState('');
 const [error, setError] = useState('');
 const load = useCallback(async () => {
  try { const res = await api<{ records: StaffAttendanceRow[] }>(`/teachers/attendance?date=${date}`); setRecords(res.records); setDraft({}); }
  catch (e) { setError((e as Error).message); }
 }, [date]);
 useEffect(() => { void load(); }, [load]);
 const savedMap = new Map(records.map(r => [r.teacherId, r]));
 const statusOf = (id: string) => draft[id]?.status ?? savedMap.get(id)?.status ?? '';
 const notesOf = (id: string) => draft[id]?.notes ?? savedMap.get(id)?.notes ?? '';
 const staff = db.teachers.filter(t => (t.status || 'Active') !== 'Inactive');
 const marked = staff.filter(t => statusOf(t.id)).length;
 async function save(e: FormEvent) {
  e.preventDefault();
  const marks = staff.filter(t => statusOf(t.id)).map(t => ({ teacherId: t.id, status: statusOf(t.id), notes: notesOf(t.id) }));
  if (!marks.length) return;
  setBusy(true); setError(''); setMsg('');
  try { await api('/teachers/attendance/batch', 'POST', { date, marks }); setMsg('Staff attendance saved.'); await load(); }
  catch (err) { setError((err as Error).message); } finally { setBusy(false); }
 }
 return (
  <section className="panel table-panel">
   <form onSubmit={e => void save(e)}>
    <div className="tch-filter-bar cols-2">
     <label>Date<input type="date" required value={date} onChange={e => { setDate(e.target.value); setMsg(''); }} /></label>
     <div style={{ display: 'flex', alignItems: 'end', justifyContent: 'flex-end' }}>
      <button type="button" className="secondary" onClick={() => setDraft(Object.fromEntries(staff.map(t => [t.id, { status: 'Present', notes: notesOf(t.id) }])))}>Mark all present</button>
     </div>
    </div>
    {error && <div className="error" style={{ margin: '12px 20px' }}>{error}</div>}
    <div className="table-scroll">
     <table>
      <thead><tr><th>Staff Member</th><th>Emp ID</th><th>Status</th><th>Notes</th></tr></thead>
      <tbody>{staff.map(t => (
       <tr key={t.id}>
        <td><b>{t.name}</b><span className="tch-row-note">{t.designation || 'Teacher'} · {t.staffType || 'Teaching'}</span></td>
        <td className="mono">{t.employeeId || '—'}</td>
        <td><select className="tch-table-select" value={statusOf(t.id)} onChange={e => setDraft(d => ({ ...d, [t.id]: { status: e.target.value, notes: notesOf(t.id) } }))}><option value="">Select status</option>{STAFF_ATTENDANCE_STATUSES.map(s => <option key={s}>{s}</option>)}</select></td>
        <td><input className="tch-table-input" placeholder="Optional note" value={notesOf(t.id)} onChange={e => setDraft(d => ({ ...d, [t.id]: { status: statusOf(t.id), notes: e.target.value } }))} /></td>
       </tr>
      ))}</tbody>
     </table>
    </div>
    {msg && <div className="tch-msg">{msg}</div>}
    <div className="tch-footer"><span className="muted">{marked} of {staff.length} marked</span><button className="primary" disabled={busy || !marked}>{busy ? 'Saving…' : 'Save Attendance'}</button></div>
   </form>
  </section>
 );
}

function BulkLeaves({ db }: { db: Database }) {
 const [leaves, setLeaves] = useState<StaffLeaveRow[]>([]);
 const [status, setStatus] = useState('');
 const [form, setForm] = useState({ teacherId: '', leaveType: 'Casual', startDate: dateKey(), endDate: dateKey(), reason: '' });
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);
 const load = useCallback(async () => {
  try { const res = await api<{ leaves: StaffLeaveRow[] }>('/teachers/leaves' + (status ? `?status=${status}` : '')); setLeaves(res.leaves); }
  catch (e) { setError((e as Error).message); }
 }, [status]);
 useEffect(() => { void load(); }, [load]);
 const tName = (id: string) => db.teachers.find(t => t.id === id)?.name || 'Staff';
 return (
  <div className="stu-sections">
   <section className="panel">
    <div className="tch-card-head"><h2>Apply Leave Request</h2><span className="badge active">{calculateLeaveDays(form.startDate, form.endDate)} days</span></div>
    <form className="tch-form-inline" style={{ marginBottom: 0 }} onSubmit={e => { e.preventDefault(); setBusy(true); setError(''); api('/teachers/leaves', 'POST', form).then(() => { setForm(f => ({ ...f, reason: '' })); return load(); }).catch(err => setError(err.message)).finally(() => setBusy(false)); }}>
     <div className="tch-inline-grid">
      <label>Staff *<select required value={form.teacherId} onChange={e => setForm(f => ({ ...f, teacherId: e.target.value }))}><option value="">Select staff</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Type<select value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))}>{LEAVE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Start Date<input type="date" required value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></label>
      <label>End Date<input type="date" required value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} /></label>
      <label className="span-2">Reason<input value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Submit</button>
    </form>
   </section>
   {error && <div className="error">{error}</div>}
   <section className="panel table-panel">
    <div className="tch-toolbar"><b>Leave Requests ({leaves.length})</b><select className="tch-table-select" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{LEAVE_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Staff</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{leaves.map(l => (
       <tr key={l.id}>
        <td><b>{tName(l.teacherId)}</b></td><td><span className="badge">{l.leaveType}</span></td><td>{displayDate(l.startDate)} – {displayDate(l.endDate)}</td><td>{l.days}</td><td>{l.reason || '—'}</td>
        <td><span className={'badge ' + (l.status === 'Approved' ? 'paid' : l.status === 'Rejected' ? 'absent' : 'pending')}>{l.status}</span></td>
        <td><div className="actions">
         {l.status === 'Pending' && <>
          <button className="icon-button" aria-label="Approve" onClick={() => void api(`/teachers/leaves/${l.id}/decision`, 'POST', { decision: 'Approve' }).then(load).catch(e => setError(e.message))}><CheckCircle2 size={16} /></button>
          <button className="icon-button danger" aria-label="Reject" onClick={() => void api(`/teachers/leaves/${l.id}/decision`, 'POST', { decision: 'Reject' }).then(load).catch(e => setError(e.message))}><XCircle size={16} /></button>
         </>}
         <button className="icon-button danger" aria-label="Delete" onClick={() => void api(`/teachers/leaves/${l.id}`, 'DELETE').then(load).catch(e => setError(e.message))}><Trash2 size={15} /></button>
        </div></td>
       </tr>
      ))}</tbody>
     </table>
     {!leaves.length && <div className="empty">No leave requests.</div>}
    </div>
   </section>
  </div>
 );
}

function BulkPayroll({ db }: { db: Database }) {
 const [month, setMonth] = useState(dateKey().slice(0, 7));
 const [workingDays, setWorkingDays] = useState(26);
 const [salaries, setSalaries] = useState<StaffSalaryStructure[]>([]);
 const [payroll, setPayroll] = useState<StaffPayrollRow[]>([]);
 const [msg, setMsg] = useState('');
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);
 const load = useCallback(async () => {
  try {
   const [sRes, pRes] = await Promise.all([
    api<{ salaries: StaffSalaryStructure[] }>('/teachers/salaries'),
    api<{ payroll: StaffPayrollRow[] }>(`/teachers/payroll?month=${month}`)
   ]);
   setSalaries(sRes.salaries); setPayroll(pRes.payroll);
  } catch (e) { setError((e as Error).message); }
 }, [month]);
 useEffect(() => { void load(); }, [load]);
 const tObj = (id: string) => db.teachers.find(t => t.id === id);
 return (
  <section className="panel table-panel">
   <div className="tch-filter-bar">
    <label>Month<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>
    <label>Working Days<input type="number" min="1" max="31" value={workingDays} onChange={e => setWorkingDays(Number(e.target.value) || 26)} /></label>
    <div style={{ display: 'flex', alignItems: 'end', justifyContent: 'flex-end' }}>
     <button className="primary" disabled={busy || !salaries.length} onClick={() => { setBusy(true); setError(''); setMsg(''); api<{ generated: number }>('/teachers/payroll/generate', 'POST', { month, workingDays }).then(r => { setMsg(`Generated payroll for ${r.generated} staff.`); return load(); }).catch(e => setError(e.message)).finally(() => setBusy(false)); }}><RefreshCw size={15} /> Generate Payroll</button>
    </div>
   </div>
   {error && <div className="error" style={{ margin: '12px 20px' }}>{error}</div>}
   {msg && <div className="tch-msg">{msg}</div>}
   <div className="table-scroll">
    <table>
     <thead><tr><th>Staff</th><th>Present / Unpaid Lv</th><th>Gross</th><th>Deductions</th><th>Net Salary</th><th>Status</th><th>Actions</th></tr></thead>
     <tbody>{payroll.map(p => {
      const t = tObj(p.teacherId);
      return (
       <tr key={p.id}>
        <td><b>{t?.name || 'Staff'}</b><span className="tch-row-note">{t?.employeeId || ''}</span></td>
        <td>{p.presentDays} / {p.unpaidLeaveDays}</td>
        <td className="mono">{formatMoney(p.grossSalary)}</td>
        <td className="mono">{formatMoney(p.totalDeductions)}</td>
        <td className="mono"><b>{formatMoney(p.netSalary)}</b></td>
        <td><span className={'badge ' + p.status.toLowerCase()}>{p.status}</span></td>
        <td><div className="actions">
         {p.status === 'Pending' && <button className="text-button" onClick={() => { const mode = window.prompt(`Mode (${STAFF_PAYMENT_MODES.join('/')}):`, 'Bank Transfer'); if (mode) void api(`/teachers/payroll/${p.id}/pay`, 'PATCH', { paymentMode: STAFF_PAYMENT_MODES.includes(mode as never) ? mode : 'Bank Transfer', paidDate: dateKey() }).then(load).catch(e => setError(e.message)); }}>Mark Paid</button>}
         {t && <button className="icon-button" aria-label="Download Payslip PDF" onClick={() => void downloadPayslipPdf(t, p)}><Download size={16} /></button>}
        </div></td>
       </tr>
      );
     })}</tbody>
    </table>
    {!payroll.length && <div className="empty">{salaries.length ? 'Click Generate Payroll for this month.' : 'Configure each staff member’s salary inside their Profile → Salary & Payroll tab first.'}</div>}
   </div>
  </section>
 );
}

function BulkPerformance({ db }: { db: Database }) {
 const [year, setYear] = useState(academicYear());
 const [summaries, setSummaries] = useState<TeacherPerformanceSummary[]>([]);
 const [evals, setEvals] = useState<TeacherEvaluationRow[]>([]);
 const [error, setError] = useState('');
 useEffect(() => {
  api<{ summaries: TeacherPerformanceSummary[]; evaluations: TeacherEvaluationRow[] }>(`/teachers/performance?academicYear=${encodeURIComponent(year)}`)
   .then(r => { setSummaries(r.summaries); setEvals(r.evaluations); })
   .catch(e => setError(e.message));
 }, [year]);
 const tObj = (id: string) => db.teachers.find(t => t.id === id);
 return (
  <section className="panel table-panel">
   <div className="tch-toolbar"><b>Teacher Performance · {year}</b><select className="tch-table-select" value={year} onChange={e => setYear(e.target.value)}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select></div>
   {error && <div className="error" style={{ margin: '12px 20px' }}>{error}</div>}
   <div className="table-scroll">
    <table>
     <thead><tr><th>Teacher</th><th>Attendance</th><th>Periods</th><th>Classes / Subjects</th><th>Avg Student Score</th><th>Avg Evaluation</th><th>PDF</th></tr></thead>
     <tbody>{summaries.map(s => {
      const t = tObj(s.teacherId);
      if (!t) return null;
      return (
       <tr key={s.teacherId}>
        <td><b>{t.name}</b><span className="tch-row-note">{t.department || t.subject}</span></td>
        <td>{s.totalAttendanceDays ? `${s.attendanceRate}%` : '—'}</td>
        <td>{s.weeklyPeriods}</td>
        <td>{s.assignedClasses} / {s.assignedSubjects}</td>
        <td>{s.avgStudentScore !== null ? `${s.avgStudentScore}%` : '—'}</td>
        <td>{s.avgEvaluationRating !== null ? <span className="tch-rating-stars"><Star size={13} fill="currentColor" /> {s.avgEvaluationRating} / 5</span> : '—'}</td>
        <td><button className="icon-button" aria-label="Download Performance PDF" onClick={() => void downloadPerformanceReportPdf(t, s, evals.filter(e => e.teacherId === s.teacherId), year)}><Download size={16} /></button></td>
       </tr>
      );
     })}</tbody>
    </table>
    {!summaries.length && <div className="empty">No teachers found.</div>}
   </div>
  </section>
 );
}
