import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookMarked, ClipboardList, Plus, Trash2 } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database } from '../../shared/model';
import { LESSON_PLAN_STATUSES, SYLLABUS_STATUSES, syllabusProgress, type LessonPlanRow, type SyllabusRow } from '../../shared/academic';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import './academic.css';

type Tab = 'syllabus' | 'plans';

export function AcademicSyllabusSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('syllabus');
 const [year, setYear] = useState(academicYear());
 const [syllabi, setSyllabi] = useState<SyllabusRow[]>([]);
 const [plans, setPlans] = useState<LessonPlanRow[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const [sylForm, setSylForm] = useState({ classId: db.classes[0]?.id || '', subject: '', unitTitle: '', description: '', estimatedPeriods: '6', targetDate: '' });
 const [planForm, setPlanForm] = useState({ classId: db.classes[0]?.id || '', subject: '', teacherId: '', syllabusId: '', title: '', objectives: '', plannedDate: dateKey(), durationMinutes: '45', status: 'Planned', notes: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const [s, p] = await Promise.all([
    api<{ syllabi: SyllabusRow[] }>(`/academic/syllabi?academicYear=${encodeURIComponent(year)}`),
    api<{ plans: LessonPlanRow[] }>(`/academic/lesson-plans?academicYear=${encodeURIComponent(year)}`)
   ]);
   setSyllabi(s.syllabi); setPlans(p.plans);
  } catch (err) { setError((err as Error).message); }
 }, [year]);

 useEffect(() => { void load(); }, [load]);

 async function run(fn: () => Promise<unknown>) {
  setBusy(true); setError('');
  try { await fn(); await load(); }
  catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Syllabus &amp; Lesson Plans</h1></div>
    <select className="tch-table-select" value={year} onChange={e => setYear(e.target.value)}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select>
   </div>

   <div className="acad-tabs" role="tablist">
    <button className={tab === 'syllabus' ? 'active' : ''} onClick={() => setTab('syllabus')}><BookMarked size={15} /> Syllabus Management ({syllabi.length})</button>
    <button className={tab === 'plans' ? 'active' : ''} onClick={() => setTab('plans')}><ClipboardList size={15} /> Lesson Planning ({plans.length})</button>
   </div>

   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

   {tab === 'syllabus' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Syllabus Units · {year}</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/syllabi', 'POST', { ...sylForm, academicYear: year, estimatedPeriods: Number(sylForm.estimatedPeriods) || 1 }); setSylForm(f => ({ ...f, unitTitle: '', description: '' })); }); }}>
      <div className="acad-grid cols-3">
       <label>Class *<select required value={sylForm.classId} onChange={e => setSylForm(f => ({ ...f, classId: e.target.value }))}>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Subject *<input required placeholder="e.g. Science" value={sylForm.subject} onChange={e => setSylForm(f => ({ ...f, subject: e.target.value }))} /></label>
       <label>Unit / Chapter Title *<input required placeholder="e.g. Unit 1: Motion" value={sylForm.unitTitle} onChange={e => setSylForm(f => ({ ...f, unitTitle: e.target.value }))} /></label>
       <label>Estimated Periods<input type="number" min="1" value={sylForm.estimatedPeriods} onChange={e => setSylForm(f => ({ ...f, estimatedPeriods: e.target.value }))} /></label>
       <label>Target Date<input type="date" value={sylForm.targetDate} onChange={e => setSylForm(f => ({ ...f, targetDate: e.target.value }))} /></label>
       <label>Description<input placeholder="Key topics covered" value={sylForm.description} onChange={e => setSylForm(f => ({ ...f, description: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Syllabus Unit</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Class</th><th>Subject</th><th>Unit</th><th>Progress</th><th>Target</th><th>Status</th><th></th></tr></thead>
       <tbody>{syllabi.map(s => {
        const pct = syllabusProgress(s.estimatedPeriods, s.completedPeriods);
        return (
         <tr key={s.id}>
          <td>{className(db, s.classId)}</td><td><b>{s.subject}</b></td>
          <td><b>{s.unitTitle}</b>{s.description && <span className="acad-sub-note">{s.description}</span>}</td>
          <td>
           <div className="acad-progress">
            <div className="acad-progress-track"><div className="acad-progress-fill" style={{ width: `${pct}%` }} /></div>
            <span className="mono">{s.completedPeriods}/{s.estimatedPeriods}</span>
           </div>
          </td>
          <td>{s.targetDate ? displayDate(s.targetDate) : '—'}</td>
          <td>
           <select className="tch-table-select" value={s.status} onChange={e => void run(() => api(`/academic/syllabi/${s.id}`, 'PUT', { ...s, status: e.target.value, completedPeriods: e.target.value === 'Completed' ? s.estimatedPeriods : s.completedPeriods }))}>
            {SYLLABUS_STATUSES.map(st => <option key={st}>{st}</option>)}
           </select>
          </td>
          <td><button className="icon-button danger" aria-label="Delete unit" onClick={() => void run(() => api(`/academic/syllabi/${s.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
         </tr>
        );
       })}</tbody>
      </table>
      {!syllabi.length && <div className="empty">No syllabus units for {year} yet.</div>}
     </div>
    </section>
   )}

   {tab === 'plans' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Lesson Planning · {year}</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/lesson-plans', 'POST', { ...planForm, academicYear: year, teacherId: planForm.teacherId || undefined, syllabusId: planForm.syllabusId || undefined, durationMinutes: Number(planForm.durationMinutes) || 45 }); setPlanForm(f => ({ ...f, title: '', objectives: '', notes: '' })); }); }}>
      <div className="acad-grid cols-3">
       <label>Class *<select required value={planForm.classId} onChange={e => setPlanForm(f => ({ ...f, classId: e.target.value }))}>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Subject *<input required value={planForm.subject} placeholder="e.g. Mathematics" onChange={e => setPlanForm(f => ({ ...f, subject: e.target.value }))} /></label>
       <label>Teacher<select value={planForm.teacherId} onChange={e => setPlanForm(f => ({ ...f, teacherId: e.target.value }))}><option value="">Unassigned</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
       <label>Lesson Title *<input required value={planForm.title} placeholder="e.g. Quadratic Equations Intro" onChange={e => setPlanForm(f => ({ ...f, title: e.target.value }))} /></label>
       <label>Planned Date *<input type="date" required value={planForm.plannedDate} onChange={e => setPlanForm(f => ({ ...f, plannedDate: e.target.value }))} /></label>
       <label>Syllabus Unit (optional)<select value={planForm.syllabusId} onChange={e => setPlanForm(f => ({ ...f, syllabusId: e.target.value }))}><option value="">None</option>{syllabi.filter(s => s.classId === planForm.classId).map(s => <option key={s.id} value={s.id}>{s.subject} — {s.unitTitle}</option>)}</select></label>
       <label className="span-2">Learning Objectives<input value={planForm.objectives} placeholder="What students should learn…" onChange={e => setPlanForm(f => ({ ...f, objectives: e.target.value }))} /></label>
       <label>Duration (min)<input type="number" min="10" max="300" value={planForm.durationMinutes} onChange={e => setPlanForm(f => ({ ...f, durationMinutes: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Lesson Plan</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Date</th><th>Class &amp; Subject</th><th>Title &amp; Objectives</th><th>Teacher</th><th>Duration</th><th>Status</th><th></th></tr></thead>
       <tbody>{plans.map(p => (
        <tr key={p.id}>
         <td>{displayDate(p.plannedDate)}</td>
         <td>{className(db, p.classId)}<span className="acad-sub-note">{p.subject}</span></td>
         <td><b>{p.title}</b>{p.objectives && <span className="acad-sub-note">{p.objectives}</span>}</td>
         <td>{p.teacherId ? db.teachers.find(t => t.id === p.teacherId)?.name || '—' : '—'}</td>
         <td>{p.durationMinutes} min</td>
         <td>
          <select className="tch-table-select" value={p.status} onChange={e => void run(() => api(`/academic/lesson-plans/${p.id}`, 'PUT', { ...p, status: e.target.value }))}>
           {LESSON_PLAN_STATUSES.map(st => <option key={st}>{st}</option>)}
          </select>
         </td>
         <td><button className="icon-button danger" aria-label="Delete plan" onClick={() => void run(() => api(`/academic/lesson-plans/${p.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!plans.length && <div className="empty">No lesson plans for {year} yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
