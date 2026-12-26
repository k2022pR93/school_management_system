import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Link2, Plus, Trash2, UsersRound } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database } from '../../shared/model';
import { ENROLLMENT_STATUSES, SUBJECT_TYPES, type EnrollmentRow, type SubjectRow } from '../../shared/academic';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import './academic.css';

type Tab = 'subjects' | 'assign' | 'enrollment';

export function AcademicSubjectsSection({
 db,
 saveClassSubject,
 removeClassSubject,
 onDataChanged
}: {
 db: Database;
 saveClassSubject: (classId: string, name: string, id?: string) => Promise<void>;
 removeClassSubject: (id: string) => Promise<void>;
 onDataChanged: () => Promise<void>;
}) {
 const [tab, setTab] = useState<Tab>('subjects');
 const [subjects, setSubjects] = useState<SubjectRow[]>([]);
 const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const [subForm, setSubForm] = useState({ name: '', code: '', type: 'Core', description: '' });
 const [assignForm, setAssignForm] = useState({ classId: db.classes[0]?.id || '', name: '' });
 const [enrForm, setEnrForm] = useState({ studentId: '', academicYear: academicYear(), classId: db.classes[0]?.id || '', section: '', rollNo: '', status: 'Active', enrolledDate: dateKey() });
 const [filterYear, setFilterYear] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const [s, e] = await Promise.all([
    api<{ subjects: SubjectRow[] }>('/academic/subjects'),
    api<{ enrollments: EnrollmentRow[] }>('/academic/enrollments' + (filterYear ? `?academicYear=${encodeURIComponent(filterYear)}` : ''))
   ]);
   setSubjects(s.subjects); setEnrollments(e.enrollments);
  } catch (err) { setError((err as Error).message); }
 }, [filterYear]);

 useEffect(() => { void load(); }, [load]);

 async function run(fn: () => Promise<unknown>) {
  setBusy(true); setError('');
  try { await fn(); await load(); }
  catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading"><div><h1>Subjects &amp; Enrollment</h1></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'subjects' ? 'active' : ''} onClick={() => setTab('subjects')}><BookOpen size={15} /> Subjects Master ({subjects.length})</button>
    <button className={tab === 'assign' ? 'active' : ''} onClick={() => setTab('assign')}><Link2 size={15} /> Class-Subject Assignment ({db.classSubjects.length})</button>
    <button className={tab === 'enrollment' ? 'active' : ''} onClick={() => setTab('enrollment')}><UsersRound size={15} /> Student Enrollment ({enrollments.length})</button>
   </div>

   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

   {tab === 'subjects' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Subject Management (Master Catalog)</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/subjects', 'POST', subForm); setSubForm({ name: '', code: '', type: 'Core', description: '' }); }); }}>
      <div className="acad-grid cols-4">
       <label>Subject Name *<input required placeholder="e.g. Mathematics" value={subForm.name} onChange={e => setSubForm(f => ({ ...f, name: e.target.value }))} /></label>
       <label>Code<input placeholder="e.g. MATH101" value={subForm.code} onChange={e => setSubForm(f => ({ ...f, code: e.target.value }))} /></label>
       <label>Type<select value={subForm.type} onChange={e => setSubForm(f => ({ ...f, type: e.target.value }))}>{SUBJECT_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Description<input placeholder="Optional notes" value={subForm.description} onChange={e => setSubForm(f => ({ ...f, description: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Subject</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Subject</th><th>Code</th><th>Type</th><th>Description</th><th>Status</th><th></th></tr></thead>
       <tbody>{subjects.map(s => (
        <tr key={s.id}>
         <td><b>{s.name}</b></td><td className="mono">{s.code || '—'}</td><td><span className="badge">{s.type}</span></td><td>{s.description || '—'}</td>
         <td><span className={'badge ' + (s.status === 'Active' ? 'active' : 'inactive')}>{s.status}</span></td>
         <td><button className="icon-button danger" aria-label="Delete subject" onClick={() => void run(() => api(`/academic/subjects/${s.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!subjects.length && <div className="empty">No master subjects yet.</div>}
     </div>
    </section>
   )}

   {tab === 'assign' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Class-Subject Assignment</h2><span className="muted">Synced with Timetable Subject Master</span></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!assignForm.classId || !assignForm.name.trim()) return; void run(async () => { await saveClassSubject(assignForm.classId, assignForm.name.trim()); setAssignForm(f => ({ ...f, name: '' })); }); }}>
      <div className="acad-grid cols-2">
       <label>Class *<select required value={assignForm.classId} onChange={e => setAssignForm(f => ({ ...f, classId: e.target.value }))}><option value="">Select class</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Subject *<input required list="acad-subject-list" placeholder="Select or type subject" value={assignForm.name} onChange={e => setAssignForm(f => ({ ...f, name: e.target.value }))} /></label>
       <datalist id="acad-subject-list">{subjects.map(s => <option key={s.id} value={s.name} />)}</datalist>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Assign Subject to Class</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Class</th><th>Subject</th><th></th></tr></thead>
       <tbody>{db.classSubjects.slice().sort((a, b) => className(db, a.classId).localeCompare(className(db, b.classId)) || a.name.localeCompare(b.name)).map(cs => (
        <tr key={cs.id}>
         <td><b>{className(db, cs.classId)}</b></td><td>{cs.name}</td>
         <td><button className="icon-button danger" aria-label="Remove assignment" onClick={() => void run(() => removeClassSubject(cs.id))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!db.classSubjects.length && <div className="empty">No class-subject assignments yet.</div>}
     </div>
    </section>
   )}

   {tab === 'enrollment' && (
    <section className="panel">
     <div className="acad-card-head">
      <h2>Student Enrollment</h2>
      <select className="tch-table-select" value={filterYear} onChange={e => setFilterYear(e.target.value)}>
       <option value="">All academic years</option>
       {academicYearOptions().map(y => <option key={y}>{y}</option>)}
      </select>
     </div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/enrollments', 'POST', enrForm); setEnrForm(f => ({ ...f, studentId: '', rollNo: '' })); await onDataChanged(); }); }}>
      <div className="acad-grid cols-3">
       <label>Student *<select required value={enrForm.studentId} onChange={e => setEnrForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}</select></label>
       <label>Academic Year *<select required value={enrForm.academicYear} onChange={e => setEnrForm(f => ({ ...f, academicYear: e.target.value }))}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select></label>
       <label>Class *<select required value={enrForm.classId} onChange={e => setEnrForm(f => ({ ...f, classId: e.target.value, section: db.classes.find(c => c.id === e.target.value)?.section || '' }))}>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Section<input value={enrForm.section} placeholder="e.g. A" onChange={e => setEnrForm(f => ({ ...f, section: e.target.value }))} /></label>
       <label>Roll Number<input value={enrForm.rollNo} placeholder="e.g. 12" onChange={e => setEnrForm(f => ({ ...f, rollNo: e.target.value }))} /></label>
       <label>Status<select value={enrForm.status} onChange={e => setEnrForm(f => ({ ...f, status: e.target.value }))}>{ENROLLMENT_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Save Enrollment</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Academic Year</th><th>Class &amp; Section</th><th>Roll No</th><th>Enrolled</th><th>Status</th><th></th></tr></thead>
       <tbody>{enrollments.map(en => (
        <tr key={en.id}>
         <td><b>{db.students.find(s => s.id === en.studentId)?.name || 'Student'}</b></td>
         <td>{en.academicYear}</td>
         <td>{db.classes.find(c => c.id === en.classId)?.name || '—'}{en.section ? ` · ${en.section}` : ''}</td>
         <td className="mono">{en.rollNo || '—'}</td>
         <td>{displayDate(en.enrolledDate)}</td>
         <td><span className={'badge ' + (en.status === 'Active' ? 'active' : en.status === 'Transferred' ? 'absent' : 'pending')}>{en.status}</span></td>
         <td><button className="icon-button danger" aria-label="Delete enrollment" onClick={() => void run(() => api(`/academic/enrollments/${en.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!enrollments.length && <div className="empty">No enrollment records yet. Active enrollments automatically sync the student’s class.</div>}
     </div>
    </section>
   )}
  </>
 );
}
