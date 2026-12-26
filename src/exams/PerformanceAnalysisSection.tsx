import { useEffect, useState } from 'react';
import { BarChart3, Trophy } from 'lucide-react';
import type { Database } from '../../shared/model';
import type { ExamRow, StudentResultRow, SubjectAnalysisRow } from '../../shared/exams';
import { api } from '../api';
import { className } from '../Dashboard';
import '../academic/academic.css';

interface AnalysisData {
 exam: ExamRow;
 results: StudentResultRow[];
 subjectAnalysis: SubjectAnalysisRow[];
 gradeDistribution: Record<string, number>;
 summary: {
  totalStudents: number; passedCount: number; failedCount: number; absentCount: number;
  passPercentage: number; avgPercentage: number;
 };
}

export function PerformanceAnalysisSection({ db }: { db: Database }) {
 const [exams, setExams] = useState<ExamRow[]>([]);
 const [examId, setExamId] = useState('');
 const [classId, setClassId] = useState('');
 const [data, setData] = useState<AnalysisData | null>(null);
 const [error, setError] = useState('');

 useEffect(() => {
  api<{ exams: ExamRow[] }>('/exams-mgmt/exams')
   .then(r => { setExams(r.exams); if (r.exams[0]) setExamId(r.exams[0].id); })
   .catch(e => setError((e as Error).message));
 }, []);

 useEffect(() => {
  if (!examId) { setData(null); return; }
  const params = new URLSearchParams({ examId });
  if (classId) params.set('classId', classId);
  api<AnalysisData>(`/exams-mgmt/results?${params.toString()}`)
   .then(setData)
   .catch(e => setError((e as Error).message));
 }, [examId, classId]);

 const maxDist = data ? Math.max(1, ...Object.values(data.gradeDistribution)) : 1;

 return (
  <>
   <div className="page-heading">
    <div><h1>Student Performance Analysis</h1><p>Subject-wise averages, pass rates, grade distribution, and top performers.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-2">
     <label>Exam<select value={examId} onChange={e => setExamId(e.target.value)}><option value="">Select exam</option>{exams.map(ex => <option key={ex.id} value={ex.id}>{ex.name} ({ex.academicYear})</option>)}</select></label>
     <label>Class Filter<select value={classId} onChange={e => setClassId(e.target.value)}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
    </div>
   </section>

   {!data || !data.results.length ? (
    <section className="panel"><div className="empty">Select an exam with entered marks to view performance analytics.</div></section>
   ) : (
    <>
     <div className="acad-grid cols-2" style={{ gap: 16, marginBottom: 16 }}>
      <section className="panel">
       <div className="acad-card-head"><h2><BarChart3 size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Grade Distribution</h2></div>
       <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Object.entries(data.gradeDistribution).map(([grade, count]) => (
         <div key={grade} style={{ display: 'grid', gridTemplateColumns: '48px 1fr 56px', alignItems: 'center', gap: 10 }}>
          <b>{grade}</b>
          <div className="acad-progress-track" style={{ height: 12 }}>
           <div className="acad-progress-fill" style={{ width: `${Math.round((count / maxDist) * 100)}%` }} />
          </div>
          <span className="muted" style={{ textAlign: 'right' }}>{count}</span>
         </div>
        ))}
       </div>
      </section>

      <section className="panel">
       <div className="acad-card-head"><h2><Trophy size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Top Performers</h2></div>
       <div className="table-scroll">
        <table>
         <thead><tr><th>Rank</th><th>Student</th><th>%</th><th>Grade</th></tr></thead>
         <tbody>
          {data.results.slice(0, 5).map(r => (
           <tr key={r.studentId}>
            <td><b>#{r.rank}</b></td>
            <td><b>{r.studentName}</b><div className="acad-sub-note">{className(db, r.classId)}</div></td>
            <td><b>{r.percentage}%</b></td>
            <td><span className="badge paid">{r.grade}</span></td>
           </tr>
          ))}
         </tbody>
        </table>
       </div>
      </section>
     </div>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Subject-wise Performance Breakdown</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Subject</th><th>Students</th><th>Average %</th><th>Highest</th><th>Lowest</th><th>Pass</th><th>Fail</th><th>Absent</th><th>Pass Rate</th></tr></thead>
        <tbody>
         {data.subjectAnalysis.map(s => (
          <tr key={s.subject}>
           <td><b>{s.subject}</b></td>
           <td>{s.count}</td>
           <td>
            <div className="acad-progress">
             <div className="acad-progress-track"><div className="acad-progress-fill" style={{ width: `${Math.min(100, s.avgPercent)}%` }} /></div>
             <span>{s.avgPercent}%</span>
            </div>
           </td>
           <td>{s.highest}/{s.totalMax}</td>
           <td>{s.lowest}/{s.totalMax}</td>
           <td>{s.passCount}</td>
           <td>{s.failCount}</td>
           <td>{s.absentCount}</td>
           <td><span className={'badge ' + (s.passRate >= 70 ? 'paid' : 'absent')}>{s.passRate}%</span></td>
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
