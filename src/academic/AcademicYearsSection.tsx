import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarRange, CheckCircle2, Clock, Layers, Plus, School, Trash2, UserCheck } from 'lucide-react';
import { academicYear, academicYearOptions, type Database } from '../../shared/model';
import { ACADEMIC_YEAR_STATUSES, type AcademicYearRow, type BellPeriodRow, type SectionRow } from '../../shared/academic';
import type { TeacherClassAssignment } from '../../shared/staff';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import './academic.css';

type Tab = 'years' | 'sections' | 'periods' | 'classTeachers';

export function AcademicYearsSection({ db, go }: { db: Database; go: (p: 'classes' | 'lessons') => void }) {
 const [tab, setTab] = useState<Tab>('years');
 const [years, setYears] = useState<AcademicYearRow[]>([]);
 const [sections, setSections] = useState<SectionRow[]>([]);
 const [periods, setPeriods] = useState<BellPeriodRow[]>([]);
 const [classTeachers, setClassTeachers] = useState<TeacherClassAssignment[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const [yearForm, setYearForm] = useState({ name: '', startDate: '', endDate: '', status: 'Upcoming', isCurrent: false });
 const [secForm, setSecForm] = useState({ classId: db.classes[0]?.id || '', name: '', room: '', capacity: '40', status: 'Active' });
 const [perForm, setPerForm] = useState({ name: 'Period 1', startTime: '09:00', endTime: '09:45', periodOrder: '1', isBreak: false });
 const [ctForm, setCtForm] = useState({ teacherId: '', classId: db.classes[0]?.id || '', academicYear: academicYear(), isClassTeacher: true });

 const load = useCallback(async () => {
  setError('');
  try {
   const [y, s, p, ct] = await Promise.all([
    api<{ years: AcademicYearRow[] }>('/academic/years'),
    api<{ sections: SectionRow[] }>('/academic/sections'),
    api<{ periods: BellPeriodRow[] }>('/academic/periods'),
    api<{ assignments: TeacherClassAssignment[] }>('/academic/class-teachers')
   ]);
   setYears(y.years); setSections(s.sections); setPeriods(p.periods); setClassTeachers(ct.assignments);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function run(fn: () => Promise<unknown>) {
  setBusy(true); setError('');
  try { await fn(); await load(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 const yearOptions = Array.from(new Set([...academicYearOptions(), ...years.map(y => y.name)])).sort().reverse();

 return (
  <>
   <div className="page-heading">
    <div><h1>Academic Setup</h1></div>
    <div className="acad-quick-links">
     <button className="secondary" onClick={() => go('classes')}><School size={15} /> Class Management</button>
     <button className="secondary" onClick={() => go('lessons')}><Clock size={15} /> Class Timetable</button>
    </div>
   </div>

   <div className="acad-tabs" role="tablist">
    <button className={tab === 'years' ? 'active' : ''} onClick={() => setTab('years')}><CalendarRange size={15} /> Academic Years ({years.length})</button>
    <button className={tab === 'sections' ? 'active' : ''} onClick={() => setTab('sections')}><Layers size={15} /> Sections ({sections.length})</button>
    <button className={tab === 'periods' ? 'active' : ''} onClick={() => setTab('periods')}><Clock size={15} /> Periods ({periods.length})</button>
    <button className={tab === 'classTeachers' ? 'active' : ''} onClick={() => setTab('classTeachers')}><UserCheck size={15} /> Class Teachers ({classTeachers.length})</button>
   </div>

   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

   {tab === 'years' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Academic Year Management</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/years', 'POST', yearForm); setYearForm({ name: '', startDate: '', endDate: '', status: 'Upcoming', isCurrent: false }); }); }}>
      <div className="acad-grid cols-4">
       <label>Academic Year *<input required placeholder="2027-2028" value={yearForm.name} onChange={e => setYearForm(f => ({ ...f, name: e.target.value }))} /></label>
       <label>Start Date *<input type="date" required value={yearForm.startDate} onChange={e => setYearForm(f => ({ ...f, startDate: e.target.value }))} /></label>
       <label>End Date *<input type="date" required value={yearForm.endDate} onChange={e => setYearForm(f => ({ ...f, endDate: e.target.value }))} /></label>
       <label>Status<select value={yearForm.status} onChange={e => setYearForm(f => ({ ...f, status: e.target.value }))}>{ACADEMIC_YEAR_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
       <label className="acad-check"><input type="checkbox" checked={yearForm.isCurrent} onChange={e => setYearForm(f => ({ ...f, isCurrent: e.target.checked }))} /> Set as current year</label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Academic Year</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Year</th><th>Start Date</th><th>End Date</th><th>Status</th><th>Current</th><th>Actions</th></tr></thead>
       <tbody>{years.map(y => (
        <tr key={y.id}>
         <td><b>{y.name}</b></td><td>{displayDate(y.startDate)}</td><td>{displayDate(y.endDate)}</td>
         <td><span className={'badge ' + (y.status === 'Active' ? 'active' : y.status === 'Closed' ? 'acad-badge-closed' : 'acad-badge-upcoming')}>{y.status}</span></td>
         <td>{y.isCurrent ? <span className="badge acad-badge-current">Current</span> : <button className="text-button" onClick={() => void run(() => api(`/academic/years/${y.id}`, 'PUT', { ...y, status: 'Active', isCurrent: true }))}><CheckCircle2 size={14} /> Set current</button>}</td>
         <td><button className="icon-button danger" aria-label="Delete year" onClick={() => { if (window.confirm(`Delete ${y.name}?`)) void run(() => api(`/academic/years/${y.id}`, 'DELETE')); }}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
     </div>
    </section>
   )}

   {tab === 'sections' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Section Management</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/sections', 'POST', { ...secForm, capacity: Number(secForm.capacity) || 40 }); setSecForm(f => ({ ...f, name: '', room: '' })); }); }}>
      <div className="acad-grid cols-4">
       <label>Class *<select required value={secForm.classId} onChange={e => setSecForm(f => ({ ...f, classId: e.target.value }))}><option value="">Select class</option>{db.classes.map(c => <option key={c.id} value={c.id}>{c.name} ({c.section})</option>)}</select></label>
       <label>Section Name *<input required placeholder="e.g. A, B, C" value={secForm.name} onChange={e => setSecForm(f => ({ ...f, name: e.target.value }))} /></label>
       <label>Room<input placeholder="e.g. 204" value={secForm.room} onChange={e => setSecForm(f => ({ ...f, room: e.target.value }))} /></label>
       <label>Capacity<input type="number" min="1" max="500" value={secForm.capacity} onChange={e => setSecForm(f => ({ ...f, capacity: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Section</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Class</th><th>Section</th><th>Room</th><th>Capacity</th><th>Status</th><th></th></tr></thead>
       <tbody>{sections.map(s => (
        <tr key={s.id}>
         <td><b>{db.classes.find(c => c.id === s.classId)?.name || '—'}</b></td><td>{s.name}</td><td>{s.room || '—'}</td><td>{s.capacity}</td>
         <td><span className={'badge ' + (s.status === 'Active' ? 'active' : 'inactive')}>{s.status}</span></td>
         <td><button className="icon-button danger" aria-label="Delete section" onClick={() => void run(() => api(`/academic/sections/${s.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!sections.length && <div className="empty">No sections yet.</div>}
     </div>
    </section>
   )}

   {tab === 'periods' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Period Management (Bell Schedule)</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/periods', 'POST', { ...perForm, periodOrder: Number(perForm.periodOrder) || 1 }); setPerForm(f => ({ ...f, name: `Period ${Number(f.periodOrder) + 1}`, periodOrder: String(Number(f.periodOrder) + 1) })); }); }}>
      <div className="acad-grid cols-4">
       <label>Period / Slot Name *<input required placeholder="e.g. Period 1, Lunch Break" value={perForm.name} onChange={e => setPerForm(f => ({ ...f, name: e.target.value }))} /></label>
       <label>Start Time *<input type="time" required value={perForm.startTime} onChange={e => setPerForm(f => ({ ...f, startTime: e.target.value }))} /></label>
       <label>End Time *<input type="time" required value={perForm.endTime} onChange={e => setPerForm(f => ({ ...f, endTime: e.target.value }))} /></label>
       <label>Order<input type="number" min="1" max="50" value={perForm.periodOrder} onChange={e => setPerForm(f => ({ ...f, periodOrder: e.target.value }))} /></label>
       <label className="acad-check"><input type="checkbox" checked={perForm.isBreak} onChange={e => setPerForm(f => ({ ...f, isBreak: e.target.checked }))} /> Break / Recess</label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Period</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Order</th><th>Period Name</th><th>Start</th><th>End</th><th>Type</th><th></th></tr></thead>
       <tbody>{periods.map(p => (
        <tr key={p.id}>
         <td>{p.periodOrder}</td><td><b>{p.name}</b></td><td className="mono">{p.startTime}</td><td className="mono">{p.endTime}</td>
         <td><span className={'badge ' + (p.isBreak ? 'acad-badge-break' : 'active')}>{p.isBreak ? 'Break' : 'Class Period'}</span></td>
         <td><button className="icon-button danger" aria-label="Delete period" onClick={() => void run(() => api(`/academic/periods/${p.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!periods.length && <div className="empty">No bell periods configured yet.</div>}
     </div>
    </section>
   )}

   {tab === 'classTeachers' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Class Teacher Assignment</h2><span className="muted">Synced with Teacher Profile → Assignments</span></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!ctForm.teacherId || !ctForm.classId) return; void run(() => api(`/teachers/${ctForm.teacherId}/classes`, 'POST', { classId: ctForm.classId, academicYear: ctForm.academicYear, isClassTeacher: ctForm.isClassTeacher })); }}>
      <div className="acad-grid cols-4">
       <label>Class *<select required value={ctForm.classId} onChange={e => setCtForm(f => ({ ...f, classId: e.target.value }))}><option value="">Select class</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Teacher *<select required value={ctForm.teacherId} onChange={e => setCtForm(f => ({ ...f, teacherId: e.target.value }))}><option value="">Select teacher</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
       <label>Academic Year<select value={ctForm.academicYear} onChange={e => setCtForm(f => ({ ...f, academicYear: e.target.value }))}>{yearOptions.map(y => <option key={y}>{y}</option>)}</select></label>
       <label className="acad-check"><input type="checkbox" checked={ctForm.isClassTeacher} onChange={e => setCtForm(f => ({ ...f, isClassTeacher: e.target.checked }))} /> Primary Class Teacher</label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Assign Teacher</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Class</th><th>Teacher</th><th>Academic Year</th><th>Role</th><th></th></tr></thead>
       <tbody>{classTeachers.map(ct => (
        <tr key={ct.id}>
         <td><b>{className(db, ct.classId)}</b></td>
         <td>{db.teachers.find(t => t.id === ct.teacherId)?.name || 'Teacher'}</td>
         <td>{ct.academicYear}</td>
         <td><span className={'badge ' + (ct.isClassTeacher ? 'active' : '')}>{ct.isClassTeacher ? 'Class Teacher' : 'Subject Teacher'}</span></td>
         <td><button className="icon-button danger" aria-label="Remove assignment" onClick={() => void run(() => api(`/teachers/${ct.teacherId}/classes/${ct.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!classTeachers.length && <div className="empty">No class teachers assigned yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
