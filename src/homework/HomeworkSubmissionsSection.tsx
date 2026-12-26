import { useCallback, useEffect, useState } from 'react';
import { Check, Download, RotateCcw } from 'lucide-react';
import type { Database } from '../../shared/model';
import { formatFileSize, SUBMISSION_STATUSES, type HomeworkRow, type HomeworkSubmissionRow } from '../../shared/homework';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

export function HomeworkSubmissionsSection({ db }: { db: Database }) {
 const [homeworks, setHomeworks] = useState<HomeworkRow[]>([]);
 const [submissions, setSubmissions] = useState<HomeworkSubmissionRow[]>([]);
 const [filterHw, setFilterHw] = useState('');
 const [filterStatus, setFilterStatus] = useState('');
 const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
 const [draftFeedback, setDraftFeedback] = useState<Record<string, string>>({});
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 useEffect(() => {
  api<{ homework: HomeworkRow[] }>('/homework').then(r => setHomeworks(r.homework)).catch(e => setError((e as Error).message));
 }, []);

 const load = useCallback(async () => {
  setError('');
  try {
   const params = new URLSearchParams();
   if (filterHw) params.set('homeworkId', filterHw);
   if (filterStatus) params.set('status', filterStatus);
   const qs = params.toString();
   const res = await api<{ submissions: HomeworkSubmissionRow[] }>(`/homework/submissions${qs ? '?' + qs : ''}`);
   setSubmissions(res.submissions);
   const m: Record<string, string> = {};
   const f: Record<string, string> = {};
   for (const s of res.submissions) {
    m[s.id] = s.marksObtained !== null ? String(s.marksObtained) : '';
    f[s.id] = s.feedback || '';
   }
   setDraftMarks(m); setDraftFeedback(f);
  } catch (e) { setError((e as Error).message); }
 }, [filterHw, filterStatus]);

 useEffect(() => { void load(); }, [load]);

 async function evaluate(sub: HomeworkSubmissionRow, status: 'Evaluated' | 'Resubmit') {
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/homework/submissions/${sub.id}/evaluate`, 'POST', {
    status,
    marksObtained: status === 'Evaluated' && draftMarks[sub.id] !== '' ? Number(draftMarks[sub.id]) : null,
    feedback: draftFeedback[sub.id] || ''
   });
   setMsg(status === 'Evaluated' ? `Evaluated ${sub.studentName}'s submission.` : `Requested resubmission from ${sub.studentName}.`);
   await load();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Submissions &amp; Evaluation</h1><p>Review student homework attachments, provide feedback, request resubmission, and assign marks.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-2">
     <label>Homework / Assignment
      <select value={filterHw} onChange={e => setFilterHw(e.target.value)}>
       <option value="">All Assignments</option>
       {homeworks.map(h => <option key={h.id} value={h.id}>{h.title} — {className(db, h.classId)}</option>)}
      </select>
     </label>
     <label>Status
      <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
       <option value="">All Statuses</option>
       {SUBMISSION_STATUSES.map(s => <option key={s}>{s}</option>)}
      </select>
     </label>
    </div>
   </section>

   <section className="panel table-panel">
    <div className="table-scroll">
     <table>
      <thead>
       <tr><th>Student</th><th>Homework</th><th>Submission</th><th>Date</th><th>Status</th><th>Marks</th><th>Feedback</th><th>Actions</th></tr>
      </thead>
      <tbody>
       {submissions.map(s => (
        <tr key={s.id}>
         <td><b>{s.studentName || 'Student'}</b><div className="acad-sub-note">{s.classId ? className(db, s.classId) : ''}</div></td>
         <td><b>{s.homeworkTitle || 'Homework'}</b><div className="acad-sub-note">{s.subject} · /{s.maxMarks}</div></td>
         <td>
          {s.submissionText && <div style={{ maxWidth: 220, whiteSpace: 'pre-wrap', fontSize: 13 }}>{s.submissionText}</div>}
          {s.fileName && (
           <a href={`/api/homework/submissions/${s.id}/download`} className="badge" style={{ marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'underline' }}>
            <Download size={11} /> {s.fileName} ({formatFileSize(s.fileSize)})
           </a>
          )}
         </td>
         <td>{s.submittedAt ? displayDate(s.submittedAt) : '—'}</td>
         <td><span className={'badge ' + (s.status === 'Evaluated' ? 'paid' : s.status === 'Late' || s.status === 'Resubmit' ? 'absent' : 'active')}>{s.status}</span></td>
         <td>
          <input type="number" min="0" max={s.maxMarks || 100} step="0.5" placeholder="Marks" style={{ width: 78 }}
           value={draftMarks[s.id] ?? ''} onChange={e => setDraftMarks(d => ({ ...d, [s.id]: e.target.value }))} />
         </td>
         <td>
          <input placeholder="Feedback notes" style={{ minWidth: 160 }}
           value={draftFeedback[s.id] ?? ''} onChange={e => setDraftFeedback(d => ({ ...d, [s.id]: e.target.value }))} />
         </td>
         <td>
          <div className="actions">
           <button className="secondary" disabled={busy} onClick={() => void evaluate(s, 'Evaluated')} title="Save Evaluation"><Check size={14} /> Grade</button>
           <button className="icon-button" disabled={busy} onClick={() => void evaluate(s, 'Resubmit')} aria-label="Request resubmit" title="Request resubmit"><RotateCcw size={14} /></button>
          </div>
         </td>
        </tr>
       ))}
      </tbody>
     </table>
     {!submissions.length && <div className="empty">No homework submissions found.</div>}
    </div>
   </section>
  </>
 );
}
