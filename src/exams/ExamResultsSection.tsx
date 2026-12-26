import { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Download, FileText, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import type { Database } from '../../shared/model';
import type {
 ExamRow, GradeScaleRow, ResultNotificationRow, StudentResultRow
} from '../../shared/exams';
import { api } from '../api';
import { className } from '../Dashboard';
import { downloadClassResultsPdf, downloadExamMarksheetPdf, exportExamResultsCsv } from './examExport';
import '../academic/academic.css';

type Tab = 'merit' | 'passfail' | 'notifications';

interface ResultsPayload {
 exam: ExamRow;
 scales: GradeScaleRow[];
 results: StudentResultRow[];
 summary: {
  totalStudents: number; passedCount: number; failedCount: number; absentCount: number;
  passPercentage: number; avgPercentage: number;
 };
}

export function ExamResultsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('merit');
 const [exams, setExams] = useState<ExamRow[]>([]);
 const [examId, setExamId] = useState('');
 const [classId, setClassId] = useState('');
 const [data, setData] = useState<ResultsPayload | null>(null);
 const [notifications, setNotifications] = useState<ResultNotificationRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 useEffect(() => {
  api<{ exams: ExamRow[] }>('/exams-mgmt/exams')
   .then(r => { setExams(r.exams); if (r.exams[0]) setExamId(r.exams[0].id); })
   .catch(e => setError((e as Error).message));
 }, []);

 const load = useCallback(async () => {
  if (!examId) { setData(null); return; }
  setError('');
  try {
   const params = new URLSearchParams({ examId });
   if (classId) params.set('classId', classId);
   const [rRes, nRes] = await Promise.all([
    api<ResultsPayload>(`/exams-mgmt/results?${params.toString()}`),
    api<{ notifications: ResultNotificationRow[] }>(`/exams-mgmt/notifications?examId=${encodeURIComponent(examId)}`)
   ]);
   setData(rRes); setNotifications(nRes.notifications);
  } catch (e) { setError((e as Error).message); }
 }, [examId, classId]);

 useEffect(() => { void load(); }, [load]);

 async function publish() {
  if (!examId) return;
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/exams-mgmt/results/publish', 'POST', { examId });
   setMsg('Exam results published successfully.');
   await load();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 async function notify(studentIds?: string[]) {
  if (!examId) return;
  setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ sent: number }>('/exams-mgmt/notifications/send', 'POST', { examId, classId: classId || undefined, studentIds });
   setMsg(`Logged ${res.sent} parent result notification(s).`);
   await load();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 const failedRows = data ? data.results.filter(r => r.resultStatus !== 'PASS') : [];
 const passedRows = data ? data.results.filter(r => r.resultStatus === 'PASS') : [];

 return (
  <>
   <div className="page-heading">
    <div><h1>Results, Ranking &amp; Marksheets</h1><p>Calculated totals, percentages, class ranking, marksheet PDFs, pass/fail reports, and parent notifications.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'merit' ? 'active' : ''} onClick={() => setTab('merit')}><Award size={15} /> Merit List &amp; Marksheets</button>
    <button className={tab === 'passfail' ? 'active' : ''} onClick={() => setTab('passfail')}><ShieldAlert size={15} /> Pass / Fail Report</button>
    <button className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}><MessageSquare size={15} /> Parent Notifications ({notifications.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-3" style={{ marginBottom: 12 }}>
     <label>Exam<select value={examId} onChange={e => setExamId(e.target.value)}><option value="">Select exam</option>{exams.map(ex => <option key={ex.id} value={ex.id}>{ex.name} ({ex.status})</option>)}</select></label>
     <label>Class Filter<select value={classId} onChange={e => setClassId(e.target.value)}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
     <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
      {data && data.exam.status !== 'Published' && (
       <button className="primary" disabled={busy || !data.results.length} onClick={() => void publish()}><CheckCircle2 size={14} /> Publish Results</button>
      )}
      {data && data.results.length > 0 && (
       <>
        <button className="secondary" onClick={() => exportExamResultsCsv(data.exam, data.results, db, tab === 'passfail' ? 'passfail' : 'all')}><Download size={14} /> CSV</button>
        <button className="secondary" onClick={() => void downloadClassResultsPdf(data.exam, data.results, db)}><FileText size={14} /> Result Sheet PDF</button>
       </>
      )}
     </div>
    </div>

    {data && (
     <div className="acad-grid cols-4" style={{ gap: 10 }}>
      <div className="badge" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Total Students</span><b>{data.summary.totalStudents}</b></div>
      <div className="badge paid" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Passed</span><b>{data.summary.passedCount} ({data.summary.passPercentage}%)</b></div>
      <div className="badge absent" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Failed / Absent</span><b>{data.summary.failedCount + data.summary.absentCount}</b></div>
      <div className="badge active" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Class Avg</span><b>{data.summary.avgPercentage}%</b></div>
     </div>
    )}
   </section>

   {tab === 'merit' && (
    <section className="panel table-panel">
     <div className="acad-card-head">
      <h2>Merit List &amp; Report Cards</h2>
      {data && data.results.length > 0 && (
       <button className="primary" disabled={busy} onClick={() => void notify()}><Send size={14} /> Notify All Parents</button>
      )}
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Rank</th><th>Student</th><th>Class</th><th>Total</th><th>%</th><th>Grade</th><th>GPA</th><th>Result</th><th>Actions</th></tr></thead>
       <tbody>
        {data?.results.map(r => (
         <tr key={r.studentId}>
          <td><b>#{r.rank}</b></td>
          <td><b>{r.studentName}</b><div className="acad-sub-note">{r.admissionNo}</div></td>
          <td>{className(db, r.classId)}</td>
          <td>{r.totalObtained} / {r.totalMax}</td>
          <td><b>{r.percentage}%</b></td>
          <td><span className="badge">{r.grade}</span></td>
          <td>{r.gpa}</td>
          <td><span className={'badge ' + (r.resultStatus === 'PASS' ? 'paid' : 'absent')}>{r.resultStatus}</span></td>
          <td>
           <div className="actions">
            <button className="secondary" onClick={() => data && void downloadExamMarksheetPdf(data.exam, r, data.scales, db)}><Download size={13} /> Marksheet PDF</button>
            <button className="secondary" disabled={busy} onClick={() => void notify([r.studentId])} title="Notify parent"><Send size={13} /></button>
           </div>
          </td>
         </tr>
        ))}
       </tbody>
      </table>
      {(!data || !data.results.length) && <div className="empty">No marks entered for this exam yet. Use Marks Entry to enter subject marks.</div>}
     </div>
    </section>
   )}

   {tab === 'passfail' && (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Passed Students ({passedRows.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Rank</th><th>Student</th><th>Class</th><th>Total</th><th>%</th><th>Grade</th></tr></thead>
        <tbody>
         {passedRows.map(r => (
          <tr key={r.studentId}>
           <td>#{r.rank}</td><td><b>{r.studentName}</b></td><td>{className(db, r.classId)}</td>
           <td>{r.totalObtained}/{r.totalMax}</td><td>{r.percentage}%</td><td><span className="badge paid">{r.grade}</span></td>
          </tr>
         ))}
        </tbody>
       </table>
       {!passedRows.length && <div className="empty">No passed students.</div>}
      </div>
     </section>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Failed / Absent Students ({failedRows.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Student</th><th>Class</th><th>Total</th><th>%</th><th>Status</th><th>Failed / Absent Subjects</th></tr></thead>
        <tbody>
         {failedRows.map(r => (
          <tr key={r.studentId}>
           <td><b>{r.studentName}</b></td><td>{className(db, r.classId)}</td>
           <td>{r.totalObtained}/{r.totalMax}</td><td>{r.percentage}%</td>
           <td><span className="badge absent">{r.resultStatus}</span></td>
           <td>{[...r.failedSubjects, ...r.absentSubjects.map(a => `${a} (AB)`)].join(', ') || 'Below overall pass %'}</td>
          </tr>
         ))}
        </tbody>
       </table>
       {!failedRows.length && <div className="empty">No failed or absent students.</div>}
      </div>
     </section>
    </div>
   )}

   {tab === 'notifications' && (
    <section className="panel table-panel">
     <div className="acad-card-head"><h2>Parent Result Notification Log ({notifications.length})</h2></div>
     <div className="acad-warning" style={{ margin: '0 0 14px' }}>
      Result notifications are logged locally with provider <b>Simulated (Log)</b> and recorded in <code>sms_logs.log</code>. Connect an SMS/WhatsApp gateway in production for live delivery.
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Recipient / Phone</th><th>Message</th><th>Provider</th><th>Status</th><th>Sent By</th></tr></thead>
       <tbody>
        {notifications.map(n => (
         <tr key={n.id}>
          <td><b>{n.studentName || 'Student'}</b></td>
          <td>{n.recipientName}<div className="acad-sub-note">{n.phone}</div></td>
          <td>{n.message}</td>
          <td>{n.provider}</td>
          <td><span className={'badge ' + n.status.toLowerCase()}>{n.status}</span></td>
          <td>{n.sentBy}</td>
         </tr>
        ))}
       </tbody>
      </table>
      {!notifications.length && <div className="empty">No parent result notifications sent for this exam yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
