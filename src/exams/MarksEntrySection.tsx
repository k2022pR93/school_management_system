import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import type { Database } from '../../shared/model';
import {
 computeMarkTotals, type ExamMarkRow, type ExamRow, type ExamScheduleRow, type GradeScaleRow
} from '../../shared/exams';
import { api } from '../api';
import { className } from '../Dashboard';
import '../academic/academic.css';

interface DraftEntry {
 theoryMarks: string;
 practicalMarks: string;
 internalMarks: string;
 isAbsent: boolean;
 remarks: string;
}

export function MarksEntrySection({ db }: { db: Database }) {
 const [exams, setExams] = useState<ExamRow[]>([]);
 const [scales, setScales] = useState<GradeScaleRow[]>([]);
 const [schedules, setSchedules] = useState<ExamScheduleRow[]>([]);
 const [examId, setExamId] = useState('');
 const [classId, setClassId] = useState(db.classes[0]?.id || '');
 const [subject, setSubject] = useState('');
 const [theoryMax, setTheoryMax] = useState('70');
 const [practicalMax, setPracticalMax] = useState('20');
 const [internalMax, setInternalMax] = useState('10');
 const [passMarks, setPassMarks] = useState('40');
 const [draft, setDraft] = useState<Record<string, DraftEntry>>({});
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 useEffect(() => {
  Promise.all([
   api<{ exams: ExamRow[] }>('/exams-mgmt/exams'),
   api<{ scales: GradeScaleRow[] }>('/exams-mgmt/grade-scales')
  ]).then(([eRes, gsRes]) => {
   setExams(eRes.exams);
   setScales(gsRes.scales);
   if (eRes.exams[0]) setExamId(eRes.exams[0].id);
  }).catch(e => setError((e as Error).message));
 }, []);

 useEffect(() => {
  if (!examId) { setSchedules([]); return; }
  api<{ schedules: ExamScheduleRow[] }>(`/exams-mgmt/schedules?examId=${encodeURIComponent(examId)}`)
   .then(r => setSchedules(r.schedules))
   .catch(() => setSchedules([]));
 }, [examId]);

 const students = db.students.filter(s => s.classId === classId && s.status === 'Active').sort((a, b) => a.name.localeCompare(b.name));
 const subjectOptions = Array.from(new Set([
  ...schedules.filter(s => s.classId === classId).map(s => s.subject),
  ...db.classSubjects.filter(s => s.classId === classId).map(s => s.name)
 ])).sort();

 const loadExistingMarks = useCallback(async () => {
  if (!examId || !classId || !subject) { setDraft({}); return; }
  setError('');
  const sched = schedules.find(s => s.classId === classId && s.subject.toLowerCase() === subject.toLowerCase());
  if (sched) {
   setTheoryMax(String(sched.theoryMax));
   setPracticalMax(String(sched.practicalMax));
   setInternalMax(String(sched.internalMax));
   setPassMarks(String(sched.passMarks));
  }
  try {
   const res = await api<{ marks: ExamMarkRow[] }>(`/exams-mgmt/marks?examId=${encodeURIComponent(examId)}&classId=${encodeURIComponent(classId)}&subject=${encodeURIComponent(subject)}`);
   const map: Record<string, DraftEntry> = {};
   for (const m of res.marks) {
    map[m.studentId] = {
     theoryMarks: String(m.theoryMarks),
     practicalMarks: String(m.practicalMarks),
     internalMarks: String(m.internalMarks),
     isAbsent: m.isAbsent,
     remarks: m.remarks
    };
   }
   setDraft(map);
  } catch (e) { setError((e as Error).message); }
 }, [examId, classId, subject, schedules]);

 useEffect(() => { void loadExistingMarks(); }, [loadExistingMarks]);

 const entryOf = (id: string): DraftEntry => draft[id] || { theoryMarks: '0', practicalMarks: '0', internalMarks: '0', isAbsent: false, remarks: '' };
 const update = (id: string, patch: Partial<DraftEntry>) => setDraft(d => ({ ...d, [id]: { ...entryOf(id), ...patch } }));

 async function saveMarks(e: FormEvent) {
  e.preventDefault();
  if (!examId || !classId || !subject) { setError('Select exam, class, and subject.'); return; }
  setBusy(true); setError(''); setMsg('');
  try {
   const sched = schedules.find(s => s.classId === classId && s.subject.toLowerCase() === subject.toLowerCase());
   const entries = students.map(s => {
    const row = entryOf(s.id);
    return {
     studentId: s.id,
     theoryMarks: Number(row.theoryMarks || 0),
     practicalMarks: Number(row.practicalMarks || 0),
     internalMarks: Number(row.internalMarks || 0),
     isAbsent: row.isAbsent,
     remarks: row.remarks
    };
   });
   const res = await api<{ saved: number }>('/exams-mgmt/marks/bulk', 'POST', {
    examId, classId, scheduleId: sched?.id || null, subject,
    theoryMax: Number(theoryMax || 0),
    practicalMax: Number(practicalMax || 0),
    internalMax: Number(internalMax || 0),
    passMarks: Number(passMarks || 0),
    entries
   });
   setMsg(`Saved marks for ${res.saved} student(s) in ${subject}.`);
   await loadExistingMarks();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const tMax = Number(theoryMax || 0), pMax = Number(practicalMax || 0), iMax = Number(internalMax || 0), pMarks = Number(passMarks || 0);

 return (
  <>
   <div className="page-heading">
    <div><h1>Subject-wise Marks Entry</h1><p>Enter Theory, Practical, and Internal Assessment marks with automatic totals and grades.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-3" style={{ marginBottom: 12 }}>
     <label>Exam *
      <select value={examId} onChange={e => setExamId(e.target.value)}>
       <option value="">Select exam</option>
       {exams.map(ex => <option key={ex.id} value={ex.id}>{ex.name} ({ex.academicYear})</option>)}
      </select>
     </label>
     <label>Class *
      <select value={classId} onChange={e => { setClassId(e.target.value); setSubject(''); }}>
       <option value="">Select class</option>
       {db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}
      </select>
     </label>
     <label>Subject *
      {subjectOptions.length
       ? <select value={subject} onChange={e => setSubject(e.target.value)}><option value="">Select subject</option>{subjectOptions.map(s => <option key={s}>{s}</option>)}</select>
       : <input placeholder="e.g. Mathematics" value={subject} onChange={e => setSubject(e.target.value)} />}
     </label>
    </div>
    <div className="acad-grid cols-4">
     <label>Theory Max<input type="number" min="0" value={theoryMax} onChange={e => setTheoryMax(e.target.value)} /></label>
     <label>Practical Max<input type="number" min="0" value={practicalMax} onChange={e => setPracticalMax(e.target.value)} /></label>
     <label>Internal Max<input type="number" min="0" value={internalMax} onChange={e => setInternalMax(e.target.value)} /></label>
     <label>Pass Marks (out of {tMax + pMax + iMax})<input type="number" min="0" value={passMarks} onChange={e => setPassMarks(e.target.value)} /></label>
    </div>
   </section>

   <section className="panel table-panel">
    <form onSubmit={e => void saveMarks(e)}>
     {!examId || !classId || !subject ? (
      <div className="empty">Select an exam, class, and subject to load students for marks entry.</div>
     ) : (
      <>
       <div className="table-scroll">
        <table>
         <thead>
          <tr><th>Student</th><th>Theory (/{tMax})</th><th>Practical (/{pMax})</th><th>Internal (/{iMax})</th><th>Absent</th><th>Total</th><th>%</th><th>Grade</th><th>Status</th></tr>
         </thead>
         <tbody>
          {students.map(s => {
           const row = entryOf(s.id);
           const calc = computeMarkTotals({
            theoryMarks: Number(row.theoryMarks || 0), theoryMax: tMax,
            practicalMarks: Number(row.practicalMarks || 0), practicalMax: pMax,
            internalMarks: Number(row.internalMarks || 0), internalMax: iMax,
            passMarks: pMarks, isAbsent: row.isAbsent
           }, scales);
           return (
            <tr key={s.id}>
             <td><b>{s.name}</b><div className="acad-sub-note">{s.admissionNo || ''}</div></td>
             <td><input type="number" min="0" max={tMax} step="0.5" disabled={row.isAbsent} style={{ maxWidth: 85 }} value={row.isAbsent ? '0' : row.theoryMarks} onChange={e => update(s.id, { theoryMarks: e.target.value })} /></td>
             <td><input type="number" min="0" max={pMax} step="0.5" disabled={row.isAbsent} style={{ maxWidth: 85 }} value={row.isAbsent ? '0' : row.practicalMarks} onChange={e => update(s.id, { practicalMarks: e.target.value })} /></td>
             <td><input type="number" min="0" max={iMax} step="0.5" disabled={row.isAbsent} style={{ maxWidth: 85 }} value={row.isAbsent ? '0' : row.internalMarks} onChange={e => update(s.id, { internalMarks: e.target.value })} /></td>
             <td><input type="checkbox" aria-label={`Mark ${s.name} absent`} checked={row.isAbsent} onChange={e => update(s.id, { isAbsent: e.target.checked })} /></td>
             <td><b>{row.isAbsent ? 'AB' : `${calc.totalObtained}/${calc.totalMax}`}</b></td>
             <td>{row.isAbsent ? '—' : `${calc.percentage}%`}</td>
             <td><span className="badge">{calc.grade}</span></td>
             <td><span className={'badge ' + (row.isAbsent || !calc.passed ? 'absent' : 'paid')}>{row.isAbsent ? 'ABSENT' : calc.passed ? 'PASS' : 'FAIL'}</span></td>
            </tr>
           );
          })}
         </tbody>
        </table>
        {!students.length && <div className="empty">No active students in this class.</div>}
       </div>
       <div className="attendance-footer">
        <span className="muted">{students.length} student(s) in {className(db, classId)}</span>
        <button className="primary" disabled={busy || !students.length}><Save size={15} /> {busy ? 'Saving…' : 'Save Subject Marks'}</button>
       </div>
      </>
     )}
    </form>
   </section>
  </>
 );
}
