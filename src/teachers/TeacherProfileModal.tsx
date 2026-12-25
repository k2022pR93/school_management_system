import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
 Award, BookOpen, CalendarDays, CalendarOff, Check, CheckCircle2, ClipboardCheck,
 Clock, CreditCard, Download, FileText, IdCard, Pencil, Plus, RefreshCw, School,
 Star, Trash2, Upload, UserRound, X, XCircle
} from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database, type Row } from '../../shared/model';
import { weekday, weekdays } from '../../shared/timetable';
import {
 calculateLeaveDays, computeSalaryTotals, formatFileSize, formatMoney, LEAVE_TYPES,
 STAFF_DOCUMENT_TYPES, STAFF_PAYMENT_MODES,
 type StaffAttendanceRow, type StaffDocType, type StaffDocument, type StaffLeaveRow,
 type StaffPayrollRow, type StaffSalaryStructure, type TeacherClassAssignment,
 type TeacherEvaluationRow, type TeacherPerformanceSummary, type TeacherSubjectAssignment
} from '../../shared/staff';
import { api } from '../api';
import { className, displayDate, initials } from '../Dashboard';
import { EmployeeIdCard } from './EmployeeIdCard';
import { downloadPayslipPdf, downloadPerformanceReportPdf } from './teacherExport';
import '../timetable.css';
import './teachers.css';

type ProfileTab = 'overview' | 'documents' | 'assignments' | 'timetable' | 'attendance' | 'leave' | 'payroll' | 'performance';

function readFileAsBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
 });
}

function Detail({ label, value }: { label: string; value?: string }) {
 return <div><dt>{label}</dt><dd>{value || '—'}</dd></div>;
}

function timeLabel(time: string) {
 const [h, m] = time.split(':').map(Number);
 return Number.isFinite(h) ? (h % 12 || 12) + ':' + String(m || 0).padStart(2, '0') + (h < 12 ? ' AM' : ' PM') : time;
}

export function TeacherProfileModal({
 teacherId,
 db,
 close,
 onEdit,
 onChanged,
 page = false
}: {
 teacherId: string;
 db: Database;
 close: () => void;
 onEdit: (teacher: Row) => void;
 onChanged: () => Promise<void>;
 page?: boolean;
}) {
 const years = academicYearOptions();
 const [tab, setTab] = useState<ProfileTab>('overview');
 const [teacher, setTeacher] = useState<Row | null>(null);
 const [docs, setDocs] = useState<StaffDocument[]>([]);
 const [subjectAssigns, setSubjectAssigns] = useState<TeacherSubjectAssignment[]>([]);
 const [classAssigns, setClassAssigns] = useState<TeacherClassAssignment[]>([]);
 const [attendance, setAttendance] = useState<StaffAttendanceRow[]>([]);
 const [leaves, setLeaves] = useState<StaffLeaveRow[]>([]);
 const [salary, setSalary] = useState<StaffSalaryStructure | null>(null);
 const [payroll, setPayroll] = useState<StaffPayrollRow[]>([]);
 const [evals, setEvals] = useState<TeacherEvaluationRow[]>([]);
 const [perf, setPerf] = useState<TeacherPerformanceSummary | null>(null);
 const [loading, setLoading] = useState(true);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [showIdCard, setShowIdCard] = useState(false);

 // Forms
 const [docType, setDocType] = useState<StaffDocType>('id_proof');
 const [docLabel, setDocLabel] = useState('');
 const [docFile, setDocFile] = useState<File | null>(null);

 const [subForm, setSubForm] = useState({ subject: '', classId: '', academicYear: academicYear() });
 const [clsForm, setClsForm] = useState({ classId: '', academicYear: academicYear(), isClassTeacher: false });
 const [ttYear, setTtYear] = useState(academicYear());

 const [leaveForm, setLeaveForm] = useState({ leaveType: 'Casual', startDate: dateKey(), endDate: dateKey(), reason: '' });
 const [salForm, setSalForm] = useState({ basicSalary: '0', hra: '0', allowances: '0', pfDeduction: '0', taxDeduction: '0', otherDeduction: '0', effectiveFrom: dateKey() });
 const [payMonth, setPayMonth] = useState(dateKey().slice(0, 7));

 const [evalForm, setEvalForm] = useState({
  academicYear: academicYear(), period: 'Term 1',
  punctuality: '4', teachingQuality: '4', subjectKnowledge: '4', studentEngagement: '4', professionalism: '4',
  strengths: '', improvements: '', comments: ''
 });

 const load = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const res = await api<{
    teacher: Row; documents: StaffDocument[];
    subjectAssignments: TeacherSubjectAssignment[];
    classAssignments: TeacherClassAssignment[];
    attendance: StaffAttendanceRow[];
    leaves: StaffLeaveRow[];
    salary: StaffSalaryStructure | null;
    payroll: StaffPayrollRow[];
    evaluations: TeacherEvaluationRow[];
    performance: TeacherPerformanceSummary | null;
   }>(`/teachers/${teacherId}/profile`);
   setTeacher(res.teacher);
   setDocs(res.documents);
   setSubjectAssigns(res.subjectAssignments);
   setClassAssigns(res.classAssignments);
   setAttendance(res.attendance);
   setLeaves(res.leaves);
   setSalary(res.salary);
   setPayroll(res.payroll);
   setEvals(res.evaluations);
   setPerf(res.performance);
   setSalForm({
    basicSalary: String(res.salary?.basicSalary ?? 0),
    hra: String(res.salary?.hra ?? 0),
    allowances: String(res.salary?.allowances ?? 0),
    pfDeduction: String(res.salary?.pfDeduction ?? 0),
    taxDeduction: String(res.salary?.taxDeduction ?? 0),
    otherDeduction: String(res.salary?.otherDeduction ?? 0),
    effectiveFrom: res.salary?.effectiveFrom || dateKey()
   });
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [teacherId]);

 useEffect(() => { void load(); }, [load]);
 useEffect(() => {
  if (page) return;
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !showIdCard) close(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, [close, showIdCard, page]);

 const weekLessons = useMemo(() => weekdays.map((name, i) => ({
  name,
  items: db.lessons
   .filter(l => l.teacherId === teacherId && academicYear(l.date) === ttYear && weekday(l.date) === i + 1)
   .sort((a, b) => a.time.localeCompare(b.time))
 })), [db.lessons, teacherId, ttYear]);

 async function run(fn: () => Promise<void>, okMsg?: string) {
  setBusy(true); setError(''); setNotice('');
  try { await fn(); if (okMsg) setNotice(okMsg); await load(); await onChanged(); }
  catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function uploadDoc(e: FormEvent) {
  e.preventDefault();
  if (!docFile) return;
  if (docFile.size > 5 * 1024 * 1024) { setError('File must be 5 MB or smaller.'); return; }
  await run(async () => {
   const contentBase64 = await readFileAsBase64(docFile);
   await api(`/teachers/${teacherId}/documents`, 'POST', {
    docType, label: docLabel.trim() || STAFF_DOCUMENT_TYPES.find(d => d.value === docType)?.label || 'Document',
    fileName: docFile.name,
    mimeType: docFile.type || (docFile.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
    contentBase64
   });
   setDocFile(null); setDocLabel('');
  }, 'Document uploaded.');
 }

 const salPreview = computeSalaryTotals({
  basicSalary: Number(salForm.basicSalary || 0), hra: Number(salForm.hra || 0), allowances: Number(salForm.allowances || 0),
  pfDeduction: Number(salForm.pfDeduction || 0), taxDeduction: Number(salForm.taxDeduction || 0), otherDeduction: Number(salForm.otherDeduction || 0)
 });
 const photoUrl = teacher?.photoDocId ? `/api/teachers/${teacher.id}/documents/${teacher.photoDocId}` : '';

 const body = (
  <section className={page ? 'modal stu-profile-modal stu-page-card' : 'modal stu-profile-modal'} role={page ? undefined : 'dialog'} aria-modal={page ? undefined : true} aria-label="Teacher profile" onMouseDown={e => e.stopPropagation()}>
   <div className="modal-heading">
    <div className="stu-profile-head">
     {photoUrl ? <img className="stu-profile-photo" src={photoUrl} alt={teacher?.name || 'Staff'} /> : <span className="avatar a1 stu-profile-avatar">{teacher ? initials(teacher.name) : 'EM'}</span>}
     <div>
      <h2>{teacher ? teacher.name : 'Loading…'}</h2>
      {teacher && (
       <div className="stu-profile-sub">
        {teacher.employeeId && <><span className="mono">{teacher.employeeId}</span><span>·</span></>}
        <span>{teacher.designation || 'Teacher'}</span><span>·</span>
        <span className="badge active">{teacher.status || 'Active'}</span>
       </div>
      )}
     </div>
    </div>
    <div className="heading-actions">
     {teacher && (
      <>
       <button type="button" className="secondary" onClick={() => setShowIdCard(true)}><IdCard size={16} /> ID Card</button>
       <button type="button" className="secondary" onClick={() => onEdit(teacher)}><Pencil size={15} /> Edit</button>
      </>
     )}
     {!page && <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>}
    </div>
   </div>

   <div className="stu-tabs" role="tablist">
    <button type="button" className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}><UserRound size={14} /> Profile</button>
    <button type="button" className={tab === 'documents' ? 'active' : ''} onClick={() => setTab('documents')}><FileText size={14} /> Documents ({docs.length})</button>
    <button type="button" className={tab === 'assignments' ? 'active' : ''} onClick={() => setTab('assignments')}><BookOpen size={14} /> Assignments</button>
    <button type="button" className={tab === 'timetable' ? 'active' : ''} onClick={() => setTab('timetable')}><CalendarDays size={14} /> Timetable</button>
    <button type="button" className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}><ClipboardCheck size={14} /> Attendance</button>
    <button type="button" className={tab === 'leave' ? 'active' : ''} onClick={() => setTab('leave')}><CalendarOff size={14} /> Leave ({leaves.length})</button>
    <button type="button" className={tab === 'payroll' ? 'active' : ''} onClick={() => setTab('payroll')}><CreditCard size={14} /> Salary &amp; Payroll</button>
    <button type="button" className={tab === 'performance' ? 'active' : ''} onClick={() => setTab('performance')}><Award size={14} /> Performance</button>
   </div>

   {error && <div className="error" role="alert">{error}</div>}
   {notice && <div className="stu-notice" role="status">{notice}</div>}

   {loading ? <div className="empty">Loading profile…</div> : !teacher ? <div className="empty">Staff record not found.</div> : tab === 'overview' ? (
    <div className="stu-sections">
     <div className="stu-detail-card">
      <h3>Employment Details</h3>
      <dl className="stu-detail-grid">
       <Detail label="Employee ID" value={teacher.employeeId} />
       <Detail label="Staff Type" value={teacher.staffType || 'Teaching'} />
       <Detail label="Designation" value={teacher.designation || 'Teacher'} />
       <Detail label="Department" value={teacher.department} />
       <Detail label="Primary Subject" value={teacher.subject} />
       <Detail label="Employment Type" value={teacher.employmentType || 'Full-Time'} />
       <Detail label="Status" value={teacher.status || 'Active'} />
       <Detail label="Joining Date" value={teacher.joiningDate ? displayDate(teacher.joiningDate) : ''} />
       <Detail label="Qualification" value={teacher.qualification} />
       <Detail label="Experience" value={teacher.experienceYears ? `${teacher.experienceYears} years` : ''} />
       <Detail label="Specialization" value={teacher.specialization} />
      </dl>
     </div>
     <div className="stu-detail-card">
      <h3>Personal, Contact &amp; Emergency</h3>
      <dl className="stu-detail-grid">
       <Detail label="Email" value={teacher.email} />
       <Detail label="Phone" value={teacher.phone} />
       <Detail label="Gender" value={teacher.gender} />
       <Detail label="Date of Birth" value={teacher.dateOfBirth ? displayDate(teacher.dateOfBirth) : ''} />
       <Detail label="Blood Group" value={teacher.bloodGroup} />
       <Detail label="Address" value={[teacher.address, teacher.city, teacher.state, teacher.postalCode].filter(Boolean).join(', ')} />
       <Detail label="Emergency Contact" value={teacher.emergencyContactName} />
       <Detail label="Emergency Phone" value={teacher.emergencyContactPhone} />
      </dl>
     </div>
     <div className="stu-detail-card">
      <h3>Bank, IDs &amp; Salary Summary</h3>
      <dl className="stu-detail-grid">
       <Detail label="Aadhaar / Gov ID" value={teacher.aadhaarNo} />
       <Detail label="PAN" value={teacher.panNo} />
       <Detail label="Bank Name" value={teacher.bankName} />
       <Detail label="Account No" value={teacher.accountNo} />
       <Detail label="IFSC Code" value={teacher.ifscCode} />
       <Detail label="Monthly Net" value={salary ? formatMoney(computeSalaryTotals(salary).netSalary) : 'Not configured'} />
      </dl>
     </div>
    </div>
   ) : tab === 'documents' ? (
    <>
     <form className="stu-upload-form" onSubmit={e => void uploadDoc(e)}>
      <div className="stu-grid">
       <label>Document Type
        <select value={docType} onChange={e => setDocType(e.target.value as StaffDocType)}>
         {STAFF_DOCUMENT_TYPES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
       </label>
       <label>Label (optional)<input value={docLabel} onChange={e => setDocLabel(e.target.value)} /></label>
       <label className="span-2">File (JPEG, PNG, WebP, or PDF · max 5 MB)
        <input type="file" accept={docType === 'photo' ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp'} onChange={e => setDocFile(e.target.files?.[0] || null)} />
       </label>
      </div>
      <button type="submit" className="primary" disabled={busy || !docFile}><Upload size={15} /> Upload Document</button>
     </form>
     <div className="stu-doc-list">
      {docs.map(doc => {
       const url = `/api/teachers/${teacher.id}/documents/${doc.id}`;
       return (
        <div className="stu-doc-item" key={doc.id}>
         <div className="stu-doc-preview">{doc.mimeType.startsWith('image/') ? <img src={url} alt={doc.label} /> : <FileText size={24} />}</div>
         <div className="stu-doc-info"><b>{doc.label}</b><small>{doc.fileName} · {formatFileSize(doc.fileSize)}</small></div>
         <div className="actions">
          <a className="icon-button" href={url} target="_blank" rel="noreferrer" aria-label="Preview"><FileText size={16} /></a>
          <a className="icon-button" href={url + '?download=1'} aria-label="Download"><Download size={16} /></a>
          <button type="button" className="icon-button danger" disabled={busy} onClick={() => { if (window.confirm(`Delete "${doc.label}"?`)) void run(() => api(`/teachers/${teacherId}/documents/${doc.id}`, 'DELETE').then(() => {}), 'Document deleted.'); }}><Trash2 size={16} /></button>
         </div>
        </div>
       );
      })}
      {!docs.length && <div className="empty">No staff documents uploaded yet.</div>}
     </div>
    </>
   ) : tab === 'assignments' ? (
    <div className="tch-split-grid">
     <div className="stu-detail-card">
      <h3>Subject Assignment</h3>
      <form className="tch-form-inline" onSubmit={e => { e.preventDefault(); void run(async () => { await api(`/teachers/${teacherId}/subjects`, 'POST', { ...subForm, classId: subForm.classId || undefined }); setSubForm(f => ({ ...f, subject: '' })); }, 'Subject assigned.'); }}>
       <div className="tch-inline-grid">
        <label>Subject *<input required value={subForm.subject} onChange={e => setSubForm(f => ({ ...f, subject: e.target.value }))} /></label>
        <label>Class<select value={subForm.classId} onChange={e => setSubForm(f => ({ ...f, classId: e.target.value }))}><option value="">General</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
        <label className="span-2">Academic Year<select value={subForm.academicYear} onChange={e => setSubForm(f => ({ ...f, academicYear: e.target.value }))}>{years.map(y => <option key={y}>{y}</option>)}</select></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Assign Subject</button>
      </form>
      <div className="table-scroll">
       <table><tbody>{subjectAssigns.map(s => <tr key={s.id}><td><b>{s.subject}</b></td><td>{s.classId ? className(db, s.classId) : 'General'}</td><td>{s.academicYear}</td><td><button className="icon-button danger" onClick={() => void run(() => api(`/teachers/${teacherId}/subjects/${s.id}`, 'DELETE').then(() => {}))}><Trash2 size={14} /></button></td></tr>)}</tbody></table>
       {!subjectAssigns.length && <p className="muted">No subjects assigned.</p>}
      </div>
     </div>
     <div className="stu-detail-card">
      <h3>Class Assignment</h3>
      <form className="tch-form-inline" onSubmit={e => { e.preventDefault(); void run(async () => { await api(`/teachers/${teacherId}/classes`, 'POST', clsForm); setClsForm(f => ({ ...f, classId: '', isClassTeacher: false })); }, 'Class assigned.'); }}>
       <div className="tch-inline-grid">
        <label>Class *<select required value={clsForm.classId} onChange={e => setClsForm(f => ({ ...f, classId: e.target.value }))}><option value="">Select class</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
        <label>Academic Year<select value={clsForm.academicYear} onChange={e => setClsForm(f => ({ ...f, academicYear: e.target.value }))}>{years.map(y => <option key={y}>{y}</option>)}</select></label>
        <label className="stu-checkbox span-2"><input type="checkbox" checked={clsForm.isClassTeacher} onChange={e => setClsForm(f => ({ ...f, isClassTeacher: e.target.checked }))} /> Class Teacher</label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Assign Class</button>
      </form>
      <div className="table-scroll">
       <table><tbody>{classAssigns.map(c => <tr key={c.id}><td><b>{className(db, c.classId)}</b></td><td>{c.academicYear}</td><td>{c.isClassTeacher ? <span className="tch-class-teacher-tag">Class Teacher</span> : 'Subject Teacher'}</td><td><button className="icon-button danger" onClick={() => void run(() => api(`/teachers/${teacherId}/classes/${c.id}`, 'DELETE').then(() => {}))}><Trash2 size={14} /></button></td></tr>)}</tbody></table>
       {!classAssigns.length && <p className="muted">No classes assigned.</p>}
      </div>
     </div>
    </div>
   ) : tab === 'timetable' ? (
    <div>
     <div className="tch-card-head"><h3>Weekly Teaching Schedule</h3><select className="tch-table-select" value={ttYear} onChange={e => setTtYear(e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select></div>
     <div className="week-grid">
      {weekLessons.map(day => (
       <div className="week-day" key={day.name}>
        <div className="week-day-title"><b>{day.name}</b><small>{day.items.length} period{day.items.length === 1 ? '' : 's'}</small></div>
        {day.items.map(l => (
         <div className="period-card" key={l.id}>
          <div className="period-time"><Clock size={14} />{timeLabel(l.time)}</div>
          <strong>{l.subject}</strong>
          <span className="period-teacher"><School size={14} />{className(db, l.classId)}</span>
         </div>
        ))}
        {!day.items.length && <div className="day-empty">Free</div>}
       </div>
      ))}
     </div>
    </div>
   ) : tab === 'attendance' ? (
    <div className="table-scroll">
     <table>
      <thead><tr><th>Date</th><th>Status</th><th>Notes</th></tr></thead>
      <tbody>{attendance.map(a => (
       <tr key={a.id}>
        <td>{displayDate(a.date)}</td>
        <td><span className={'badge ' + (a.status === 'Present' ? 'present' : a.status === 'Absent' ? 'absent' : a.status === 'On Leave' ? 'tch-badge-leave' : 'tch-badge-half')}>{a.status}</span></td>
        <td>{a.notes || '—'}</td>
       </tr>
      ))}</tbody>
     </table>
     {!attendance.length && <div className="empty">No attendance records yet. Mark daily attendance under Teachers → Staff Attendance.</div>}
    </div>
   ) : tab === 'leave' ? (
    <div className="stu-sections">
     <form className="tch-form-inline" onSubmit={e => { e.preventDefault(); void run(async () => { await api('/teachers/leaves', 'POST', { ...leaveForm, teacherId }); setLeaveForm(f => ({ ...f, reason: '' })); }, 'Leave request submitted.'); }}>
      <div className="tch-inline-grid">
       <label>Leave Type<select value={leaveForm.leaveType} onChange={e => setLeaveForm(f => ({ ...f, leaveType: e.target.value }))}>{LEAVE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Days<input readOnly className="stu-readonly" value={calculateLeaveDays(leaveForm.startDate, leaveForm.endDate)} /></label>
       <label>Start Date<input type="date" required value={leaveForm.startDate} onChange={e => setLeaveForm(f => ({ ...f, startDate: e.target.value }))} /></label>
       <label>End Date<input type="date" required value={leaveForm.endDate} onChange={e => setLeaveForm(f => ({ ...f, endDate: e.target.value }))} /></label>
       <label className="span-2">Reason<input value={leaveForm.reason} onChange={e => setLeaveForm(f => ({ ...f, reason: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Apply Leave</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
       <tbody>{leaves.map(l => (
        <tr key={l.id}>
         <td><span className="badge">{l.leaveType}</span></td>
         <td>{displayDate(l.startDate)} – {displayDate(l.endDate)}</td><td>{l.days}</td><td>{l.reason || '—'}</td>
         <td><span className={'badge ' + (l.status === 'Approved' ? 'paid' : l.status === 'Rejected' ? 'absent' : 'pending')}>{l.status}</span></td>
         <td><div className="actions">
          {l.status === 'Pending' && <>
           <button className="icon-button" disabled={busy} onClick={() => void run(() => api(`/teachers/leaves/${l.id}/decision`, 'POST', { decision: 'Approve' }).then(() => {}), 'Leave approved.')}><CheckCircle2 size={16} /></button>
           <button className="icon-button danger" disabled={busy} onClick={() => void run(() => api(`/teachers/leaves/${l.id}/decision`, 'POST', { decision: 'Reject' }).then(() => {}), 'Leave rejected.')}><XCircle size={16} /></button>
          </>}
          <button className="icon-button danger" disabled={busy} onClick={() => void run(() => api(`/teachers/leaves/${l.id}`, 'DELETE').then(() => {}))}><Trash2 size={14} /></button>
         </div></td>
        </tr>
       ))}</tbody>
      </table>
      {!leaves.length && <div className="empty">No leave requests yet.</div>}
     </div>
    </div>
   ) : tab === 'payroll' ? (
    <div className="stu-sections">
     <form className="stu-detail-card stu-form" onSubmit={e => { e.preventDefault(); void run(() => api(`/teachers/${teacherId}/salary`, 'PUT', salForm).then(() => {}), 'Salary structure saved.'); }}>
      <h3>Salary Structure</h3>
      <div className="stu-grid">
       <label>Basic Salary<input type="number" min="0" step="0.01" value={salForm.basicSalary} onChange={e => setSalForm(f => ({ ...f, basicSalary: e.target.value }))} /></label>
       <label>HRA<input type="number" min="0" step="0.01" value={salForm.hra} onChange={e => setSalForm(f => ({ ...f, hra: e.target.value }))} /></label>
       <label>Allowances<input type="number" min="0" step="0.01" value={salForm.allowances} onChange={e => setSalForm(f => ({ ...f, allowances: e.target.value }))} /></label>
       <label>Effective From<input type="date" value={salForm.effectiveFrom} onChange={e => setSalForm(f => ({ ...f, effectiveFrom: e.target.value }))} /></label>
       <label>PF Deduction<input type="number" min="0" step="0.01" value={salForm.pfDeduction} onChange={e => setSalForm(f => ({ ...f, pfDeduction: e.target.value }))} /></label>
       <label>Tax (TDS)<input type="number" min="0" step="0.01" value={salForm.taxDeduction} onChange={e => setSalForm(f => ({ ...f, taxDeduction: e.target.value }))} /></label>
       <label className="span-2">Other Deductions<input type="number" min="0" step="0.01" value={salForm.otherDeduction} onChange={e => setSalForm(f => ({ ...f, otherDeduction: e.target.value }))} /></label>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
       <span className="muted">Gross: <b className="mono">{formatMoney(salPreview.grossSalary)}</b> · Net: <b className="mono">{formatMoney(salPreview.netSalary)}</b></span>
       <button className="primary" disabled={busy}><Check size={15} /> Save Salary</button>
      </div>
     </form>
     <div className="stu-detail-card">
      <div className="tch-card-head">
       <h3>Payroll &amp; Payslips</h3>
       <div className="heading-actions">
        <input className="tch-table-input" type="month" value={payMonth} onChange={e => setPayMonth(e.target.value)} />
        <button className="secondary" disabled={busy || !salary} onClick={() => void run(() => api('/teachers/payroll/generate', 'POST', { month: payMonth, teacherId }).then(() => {}), `Payroll generated for ${payMonth}.`)}><RefreshCw size={14} /> Generate</button>
       </div>
      </div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Month</th><th>Gross</th><th>Deductions</th><th>Net</th><th>Status</th><th></th></tr></thead>
        <tbody>{payroll.map(p => (
         <tr key={p.id}>
          <td className="mono">{p.month}</td><td className="mono">{formatMoney(p.grossSalary)}</td><td className="mono">{formatMoney(p.totalDeductions)}</td><td className="mono"><b>{formatMoney(p.netSalary)}</b></td>
          <td><span className={'badge ' + p.status.toLowerCase()}>{p.status}</span></td>
          <td><div className="actions">
           {p.status === 'Pending' && <button className="text-button" onClick={() => { const mode = window.prompt(`Mode (${STAFF_PAYMENT_MODES.join('/')}):`, 'Bank Transfer'); if (mode) void run(() => api(`/teachers/payroll/${p.id}/pay`, 'PATCH', { paymentMode: STAFF_PAYMENT_MODES.includes(mode as never) ? mode : 'Bank Transfer', paidDate: dateKey() }).then(() => {}), 'Marked paid.'); }}>Pay</button>}
           <button className="icon-button" aria-label="Download Payslip PDF" onClick={() => void downloadPayslipPdf(teacher, p)}><Download size={16} /></button>
          </div></td>
         </tr>
        ))}</tbody>
       </table>
       {!payroll.length && <div className="empty">No payroll generated yet.</div>}
      </div>
     </div>
    </div>
   ) : (
    <div className="stu-sections">
     {perf && (
      <div className="tch-summary-grid">
       <div className="tch-stat-card"><small>Attendance Rate</small><strong>{perf.attendanceRate}%</strong></div>
       <div className="tch-stat-card"><small>Weekly Periods</small><strong>{perf.weeklyPeriods}</strong></div>
       <div className="tch-stat-card"><small>Avg Student Score</small><strong>{perf.avgStudentScore !== null ? perf.avgStudentScore + '%' : '—'}</strong></div>
       <div className="tch-stat-card"><small>Avg Evaluation</small><strong>{perf.avgEvaluationRating !== null ? perf.avgEvaluationRating + ' / 5' : '—'}</strong></div>
      </div>
     )}
     <form className="tch-form-inline" onSubmit={e => { e.preventDefault(); void run(async () => { await api(`/teachers/${teacherId}/evaluations`, 'POST', evalForm); setEvalForm(f => ({ ...f, strengths: '', improvements: '', comments: '' })); }, 'Evaluation added.'); }}>
      <div className="tch-inline-grid">
       <label>Academic Year<select value={evalForm.academicYear} onChange={e => setEvalForm(f => ({ ...f, academicYear: e.target.value }))}>{years.map(y => <option key={y}>{y}</option>)}</select></label>
       <label>Period<input required value={evalForm.period} onChange={e => setEvalForm(f => ({ ...f, period: e.target.value }))} /></label>
       {([['punctuality', 'Punctuality'], ['teachingQuality', 'Teaching Quality'], ['subjectKnowledge', 'Subject Knowledge'], ['studentEngagement', 'Engagement'], ['professionalism', 'Professionalism']] as const).map(([k, l]) => (
        <label key={k}>{l} (1–5)<select value={evalForm[k]} onChange={e => setEvalForm(f => ({ ...f, [k]: e.target.value }))}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
       ))}
       <label className="span-2">Strengths<input value={evalForm.strengths} onChange={e => setEvalForm(f => ({ ...f, strengths: e.target.value }))} /></label>
       <label className="span-2">Improvements<input value={evalForm.improvements} onChange={e => setEvalForm(f => ({ ...f, improvements: e.target.value }))} /></label>
      </div>
      <div className="heading-actions">
       <button className="primary" disabled={busy}><Plus size={15} /> Save Evaluation</button>
       {perf && <button type="button" className="secondary" onClick={() => void downloadPerformanceReportPdf(teacher, perf, evals, '')}><Download size={15} /> Download PDF Report</button>}
      </div>
     </form>
     {evals.map(ev => (
      <div className="tch-eval-card" key={ev.id}>
       <div className="tch-eval-head">
        <b>{ev.period} · {ev.academicYear}</b>
        <div className="actions">
         <span className="tch-rating-stars"><Star size={14} fill="currentColor" /> {ev.overallRating} / 5</span>
         <button className="icon-button danger" onClick={() => void run(() => api(`/teachers/${teacherId}/evaluations/${ev.id}`, 'DELETE').then(() => {}))}><Trash2 size={14} /></button>
        </div>
       </div>
       <small className="muted">P:{ev.punctuality} · T:{ev.teachingQuality} · S:{ev.subjectKnowledge} · E:{ev.studentEngagement} · Pr:{ev.professionalism}</small>
       {ev.strengths && <p><b>Strengths:</b> {ev.strengths}</p>}
       {ev.improvements && <p><b>Improvements:</b> {ev.improvements}</p>}
      </div>
     ))}
    </div>
   )}
  </section>
 );

 return (
  <>
   {page ? body : <div className="modal-overlay" onMouseDown={close}>{body}</div>}
   {showIdCard && teacher && <EmployeeIdCard teacher={teacher} close={() => setShowIdCard(false)} />}
  </>
 );
}
