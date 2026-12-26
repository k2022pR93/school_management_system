import { useEffect, useState } from 'react';
import { Award, Download, Receipt } from 'lucide-react';
import type { Database } from '../../shared/model';
import { formatCurrency, type FeePaymentRow } from '../../shared/fees';
import type { ExamRow, GradeScaleRow, StudentResultRow } from '../../shared/exams';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import { downloadFeeReceiptPdf } from '../fees/feeExport';
import { downloadExamMarksheetPdf } from '../exams/examExport';
import '../academic/academic.css';

type Tab = 'receipts' | 'results';

export function PortalReceiptsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('receipts');
 const [payments, setPayments] = useState<FeePaymentRow[]>([]);
 const [results, setResults] = useState<{ exam: ExamRow; result: StudentResultRow }[]>([]);
 const [scales, setScales] = useState<GradeScaleRow[]>([]);
 const [error, setError] = useState('');

 useEffect(() => {
  Promise.all([
   api<{ payments: FeePaymentRow[] }>('/portal/fee-receipts'),
   api<{ items: { exam: ExamRow; result: StudentResultRow }[]; scales: GradeScaleRow[] }>('/portal/results')
  ]).then(([pRes, rRes]) => {
   setPayments(Array.isArray(pRes?.payments) ? pRes.payments : []);
   setResults(Array.isArray(rRes?.items) ? rRes.items : []);
   setScales(Array.isArray(rRes?.scales) ? rRes.scales : []);
  }).catch(e => setError((e as Error).message));
 }, []);

 const studentOf = (id: string) => db.students.find(s => s.id === id);

 return (
  <>
   <div className="page-heading">
    <div><h1>Fee Receipts &amp; Exam Marksheets</h1><p>Download official fee payment receipts and published examination marksheet PDFs.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'receipts' ? 'active' : ''} onClick={() => setTab('receipts')}><Receipt size={15} /> Fee Receipts ({payments.length})</button>
    <button className={tab === 'results' ? 'active' : ''} onClick={() => setTab('results')}><Award size={15} /> Published Exam Results ({results.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}

   {tab === 'receipts' && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Receipt No</th><th>Student</th><th>Description</th><th>Mode</th><th>Date</th><th>Net Paid</th><th>Status</th><th>PDF</th></tr></thead>
       <tbody>{payments.map(p => (
        <tr key={p.id}>
         <td className="mono"><b>{p.receiptNo}</b></td>
         <td>{studentOf(p.studentId)?.name || 'Student'}</td>
         <td>{p.description}</td>
         <td>{p.paymentMode}{p.referenceNo || p.chequeNo ? <div className="acad-sub-note">{p.referenceNo || p.chequeNo}</div> : null}</td>
         <td>{displayDate(p.paidDate)}</td>
         <td><b>{formatCurrency(p.netAmount)}</b></td>
         <td><span className={'badge ' + p.status.toLowerCase()}>{p.status}</span></td>
         <td><button className="secondary" onClick={() => void downloadFeeReceiptPdf(p, studentOf(p.studentId), db)}><Download size={13} /> Receipt PDF</button></td>
        </tr>
       ))}</tbody>
      </table>
      {!payments.length && <div className="empty">No fee payment receipts available yet.</div>}
     </div>
    </section>
   )}

   {tab === 'results' && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Exam</th><th>Student</th><th>Class</th><th>Total</th><th>%</th><th>Grade / GPA</th><th>Rank</th><th>Result</th><th>PDF</th></tr></thead>
       <tbody>{results.map(({ exam, result }) => (
        <tr key={`${exam.id}-${result.studentId}`}>
         <td><b>{exam.name}</b><div className="acad-sub-note">{exam.academicYear}</div></td>
         <td>{result.studentName}</td>
         <td>{className(db, result.classId)}</td>
         <td>{result.totalObtained} / {result.totalMax}</td>
         <td><b>{result.percentage}%</b></td>
         <td>{result.grade} ({result.gpa})</td>
         <td><b>#{result.rank}</b></td>
         <td><span className={'badge ' + (result.resultStatus === 'PASS' ? 'paid' : 'absent')}>{result.resultStatus}</span></td>
         <td><button className="secondary" onClick={() => void downloadExamMarksheetPdf(exam, result, scales, db)}><Download size={13} /> Marksheet</button></td>
        </tr>
       ))}</tbody>
      </table>
      {!results.length && <div className="empty">No published exam results available yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
