import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Award, CalendarClock, ClipboardList, Plus, Trash2 } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database } from '../../shared/model';
import {
 EXAM_STATUSES, EXAM_TYPES,
 type ExamRow, type ExamScheduleRow, type GradeScaleRow
} from '../../shared/exams';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'exams' | 'schedule' | 'scales';

export function ExamManagementSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('exams');
 const [exams, setExams] = useState<ExamRow[]>([]);
 const [schedules, setSchedules] = useState<ExamScheduleRow[]>([]);
 const [scales, setScales] = useState<GradeScaleRow[]>([]);
 const [selectedExamId, setSelectedExamId] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [examForm, setExamForm] = useState({
  name: '', examType: 'Mid-Term', academicYear: academicYear(), classId: '',
  startDate: dateKey(), endDate: dateKey(), passPercentage: '40', status: 'Scheduled', notes: ''
 });
 const [schedForm, setSchedForm] = useState({
  classId: db.classes[0]?.id || '', subject: '', examDate: dateKey(),
  startTime: '09:00', endTime: '12:00', room: '',
  theoryMax: '70', practicalMax: '20', internalMax: '10', passMarks: '40', invigilatorId: ''
 });
 const [scaleForm, setScaleForm] = useState({
  label: '', minPercent: '', maxPercent: '', gradePoint: '', isPass: true, remarks: ''
 });

 const loadAll = useCallback(async () => {
  try {
   const [eRes, gsRes] = await Promise.all([
    api<{ exams: ExamRow[] }>('/exams-mgmt/exams'),
    api<{ scales: GradeScaleRow[] }>('/exams-mgmt/grade-scales')
   ]);
   setExams(eRes.exams); setScales(gsRes.scales);
   setSelectedExamId(prev => prev || eRes.exams[0]?.id || '');
  } catch (e) { setError((e as Error).message); }
 }, []);

 const loadSchedules = useCallback(async () => {
  if (!selectedExamId) { setSchedules([]); return; }
  try {
   const res = await api<{ schedules: ExamScheduleRow[] }>(`/exams-mgmt/schedules?examId=${encodeURIComponent(selectedExamId)}`);
   setSchedules(res.schedules);
  } catch (e) { setError((e as Error).message); }
 }, [selectedExamId]);

 useEffect(() => { void loadAll(); }, [loadAll]);
 useEffect(() => { void loadSchedules(); }, [loadSchedules]);

 const classSubjects = db.classSubjects.filter(s => s.classId === schedForm.classId).map(s => s.name);

 async function createExam(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ exam: ExamRow }>('/exams-mgmt/exams', 'POST', {
    ...examForm, classId: examForm.classId || null, passPercentage: Number(examForm.passPercentage)
   });
   setMsg(`Exam "${res.exam.name}" created.`);
   setExamForm(f => ({ ...f, name: '', notes: '' }));
   setSelectedExamId(res.exam.id);
   await loadAll();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function addSchedule(e: FormEvent) {
  e.preventDefault();
  if (!selectedExamId) { setError('Create or select an exam first.'); return; }
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/exams-mgmt/schedules', 'POST', {
    ...schedForm,
    examId: selectedExamId,
    theoryMax: Number(schedForm.theoryMax),
    practicalMax: Number(schedForm.practicalMax),
    internalMax: Number(schedForm.internalMax),
    passMarks: Number(schedForm.passMarks),
    invigilatorId: schedForm.invigilatorId || null
   });
   setMsg(`Scheduled ${schedForm.subject} exam.`);
   setSchedForm(f => ({ ...f, subject: '', room: '' }));
   await loadSchedules();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function addScale(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/exams-mgmt/grade-scales', 'POST', {
    ...scaleForm,
    minPercent: Number(scaleForm.minPercent),
    maxPercent: Number(scaleForm.maxPercent),
    gradePoint: Number(scaleForm.gradePoint)
   });
   setMsg('Grade band added.');
   setScaleForm({ label: '', minPercent: '', maxPercent: '', gradePoint: '', isPass: true, remarks: '' });
   await loadAll();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const tName = (id: string | null) => db.teachers.find(t => t.id === id)?.name || '—';

 return (
  <>
   <div className="page-heading">
    <div><h1>Exams, Schedules &amp; Grade Scales</h1><p>Create examinations, schedule subjects with theory/practical/internal weights, and manage grade bands.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'exams' ? 'active' : ''} onClick={() => setTab('exams')}><ClipboardList size={15} /> Exams ({exams.length})</button>
    <button className={tab === 'schedule' ? 'active' : ''} onClick={() => setTab('schedule')}><CalendarClock size={15} /> Exam Schedule ({schedules.length})</button>
    <button className={tab === 'scales' ? 'active' : ''} onClick={() => setTab('scales')}><Award size={15} /> Grade Scales ({scales.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'exams' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Create New Exam</h2></div>
      <form className="acad-form" onSubmit={e => void createExam(e)}>
       <div className="acad-grid cols-3">
        <label>Exam Name *<input required placeholder="e.g. Mid-Term Exam 2026" value={examForm.name} onChange={e => setExamForm(f => ({ ...f, name: e.target.value }))} /></label>
        <label>Exam Type<select value={examForm.examType} onChange={e => setExamForm(f => ({ ...f, examType: e.target.value }))}>{EXAM_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label>Academic Year<select value={examForm.academicYear} onChange={e => setExamForm(f => ({ ...f, academicYear: e.target.value }))}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select></label>
        <label>Target Class<select value={examForm.classId} onChange={e => setExamForm(f => ({ ...f, classId: e.target.value }))}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}</select></label>
        <label>Start Date<input type="date" value={examForm.startDate} onChange={e => setExamForm(f => ({ ...f, startDate: e.target.value }))} /></label>
        <label>End Date<input type="date" value={examForm.endDate} onChange={e => setExamForm(f => ({ ...f, endDate: e.target.value }))} /></label>
        <label>Pass Percentage (%)<input type="number" min="1" max="100" value={examForm.passPercentage} onChange={e => setExamForm(f => ({ ...f, passPercentage: e.target.value }))} /></label>
        <label>Status<select value={examForm.status} onChange={e => setExamForm(f => ({ ...f, status: e.target.value }))}>{EXAM_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Notes<input placeholder="Optional instructions" value={examForm.notes} onChange={e => setExamForm(f => ({ ...f, notes: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Create Exam</button>
      </form>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Exam</th><th>Type</th><th>Year</th><th>Class</th><th>Dates</th><th>Pass %</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
         {exams.map(ex => (
          <tr key={ex.id}>
           <td><b>{ex.name}</b>{ex.notes ? <div className="acad-sub-note">{ex.notes}</div> : null}</td>
           <td><span className="badge">{ex.examType}</span></td>
           <td>{ex.academicYear}</td>
           <td>{ex.classId ? className(db, ex.classId) : 'All Classes'}</td>
           <td>{ex.startDate ? displayDate(ex.startDate) : '—'}{ex.endDate && ex.endDate !== ex.startDate ? ` – ${displayDate(ex.endDate)}` : ''}</td>
           <td>{ex.passPercentage}%</td>
           <td>
            <select value={ex.status} onChange={e => void api(`/exams-mgmt/exams/${ex.id}`, 'PATCH', { status: e.target.value }).then(loadAll)}>
             {EXAM_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
           </td>
           <td>
            <div className="actions">
             <button className="secondary" onClick={() => { setSelectedExamId(ex.id); setTab('schedule'); }}>Schedule</button>
             <button className="icon-button danger" aria-label="Delete exam" onClick={() => void api(`/exams-mgmt/exams/${ex.id}`, 'DELETE').then(() => { setSelectedExamId(''); return loadAll(); })}><Trash2 size={14} /></button>
            </div>
           </td>
          </tr>
         ))}
        </tbody>
       </table>
       {!exams.length && <div className="empty">No exams created yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'schedule' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2>Add Subject Exam Schedule</h2>
       <select value={selectedExamId} onChange={e => setSelectedExamId(e.target.value)} style={{ maxWidth: 280 }}>
        <option value="">Select exam</option>
        {exams.map(ex => <option key={ex.id} value={ex.id}>{ex.name} ({ex.academicYear})</option>)}
       </select>
      </div>
      <form className="acad-form" onSubmit={e => void addSchedule(e)}>
       <div className="acad-grid cols-3">
        <label>Class *<select required value={schedForm.classId} onChange={e => setSchedForm(f => ({ ...f, classId: e.target.value, subject: '' }))}><option value="">Select class</option>{db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}</select></label>
        <label>Subject *
         {classSubjects.length
          ? <select required value={schedForm.subject} onChange={e => setSchedForm(f => ({ ...f, subject: e.target.value }))}><option value="">Select subject</option>{classSubjects.map(s => <option key={s}>{s}</option>)}</select>
          : <input required placeholder="e.g. Mathematics" value={schedForm.subject} onChange={e => setSchedForm(f => ({ ...f, subject: e.target.value }))} />}
        </label>
        <label>Exam Date *<input type="date" required value={schedForm.examDate} onChange={e => setSchedForm(f => ({ ...f, examDate: e.target.value }))} /></label>
        <label>Start Time<input type="time" value={schedForm.startTime} onChange={e => setSchedForm(f => ({ ...f, startTime: e.target.value }))} /></label>
        <label>End Time<input type="time" value={schedForm.endTime} onChange={e => setSchedForm(f => ({ ...f, endTime: e.target.value }))} /></label>
        <label>Room / Hall<input placeholder="e.g. Hall B" value={schedForm.room} onChange={e => setSchedForm(f => ({ ...f, room: e.target.value }))} /></label>
        <label>Theory Max Marks<input type="number" min="0" value={schedForm.theoryMax} onChange={e => setSchedForm(f => ({ ...f, theoryMax: e.target.value }))} /></label>
        <label>Practical Max Marks<input type="number" min="0" value={schedForm.practicalMax} onChange={e => setSchedForm(f => ({ ...f, practicalMax: e.target.value }))} /></label>
        <label>Internal Max Marks<input type="number" min="0" value={schedForm.internalMax} onChange={e => setSchedForm(f => ({ ...f, internalMax: e.target.value }))} /></label>
        <label>Pass Marks<input type="number" min="0" value={schedForm.passMarks} onChange={e => setSchedForm(f => ({ ...f, passMarks: e.target.value }))} /></label>
        <label className="span-2">Invigilator<select value={schedForm.invigilatorId} onChange={e => setSchedForm(f => ({ ...f, invigilatorId: e.target.value }))}><option value="">Unassigned</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !selectedExamId}><Plus size={15} /> Add to Schedule</button>
      </form>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Date</th><th>Time</th><th>Class</th><th>Subject</th><th>Room</th><th>Max (T / P / I)</th><th>Pass</th><th>Invigilator</th><th>Actions</th></tr></thead>
        <tbody>
         {schedules.map(s => (
          <tr key={s.id}>
           <td>{displayDate(s.examDate)}</td>
           <td className="mono">{s.startTime}–{s.endTime}</td>
           <td>{className(db, s.classId)}</td>
           <td><b>{s.subject}</b></td>
           <td>{s.room || '—'}</td>
           <td>{s.theoryMax} / {s.practicalMax} / {s.internalMax} = <b>{s.theoryMax + s.practicalMax + s.internalMax}</b></td>
           <td>{s.passMarks}</td>
           <td>{tName(s.invigilatorId)}</td>
           <td><button className="icon-button danger" aria-label="Delete schedule" onClick={() => void api(`/exams-mgmt/schedules/${s.id}`, 'DELETE').then(loadSchedules)}><Trash2 size={14} /></button></td>
          </tr>
         ))}
        </tbody>
       </table>
       {!schedules.length && <div className="empty">{selectedExamId ? 'No subjects scheduled for this exam yet.' : 'Create or select an exam above.'}</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'scales' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Add Grade Band</h2></div>
      <form className="acad-form" onSubmit={e => void addScale(e)}>
       <div className="acad-grid cols-3">
        <label>Label *<input required placeholder="e.g. A+" value={scaleForm.label} onChange={e => setScaleForm(f => ({ ...f, label: e.target.value }))} /></label>
        <label>Min % *<input type="number" min="0" max="100" step="0.01" required value={scaleForm.minPercent} onChange={e => setScaleForm(f => ({ ...f, minPercent: e.target.value }))} /></label>
        <label>Max % *<input type="number" min="0" max="100" step="0.01" required value={scaleForm.maxPercent} onChange={e => setScaleForm(f => ({ ...f, maxPercent: e.target.value }))} /></label>
        <label>Grade Point<input type="number" min="0" max="10" step="0.1" value={scaleForm.gradePoint} onChange={e => setScaleForm(f => ({ ...f, gradePoint: e.target.value }))} /></label>
        <label>Remarks<input placeholder="e.g. Distinction" value={scaleForm.remarks} onChange={e => setScaleForm(f => ({ ...f, remarks: e.target.value }))} /></label>
        <label className="acad-check"><input type="checkbox" checked={scaleForm.isPass} onChange={e => setScaleForm(f => ({ ...f, isPass: e.target.checked }))} /> Passing Grade</label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Grade Scale</button>
      </form>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Grade</th><th>Range (%)</th><th>Grade Point</th><th>Outcome</th><th>Remarks</th><th>Actions</th></tr></thead>
        <tbody>
         {scales.map(s => (
          <tr key={s.id}>
           <td><b>{s.label}</b></td>
           <td>{s.minPercent}% – {s.maxPercent}%</td>
           <td>{s.gradePoint}</td>
           <td><span className={'badge ' + (s.isPass ? 'paid' : 'absent')}>{s.isPass ? 'Pass' : 'Fail'}</span></td>
           <td>{s.remarks || '—'}</td>
           <td><button className="icon-button danger" aria-label="Delete grade scale" onClick={() => void api(`/exams-mgmt/grade-scales/${s.id}`, 'DELETE').then(loadAll)}><Trash2 size={14} /></button></td>
          </tr>
         ))}
        </tbody>
       </table>
      </div>
     </section>
    </>
   )}
  </>
 );
}
