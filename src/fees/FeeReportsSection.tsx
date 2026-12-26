import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarRange, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database } from '../../shared/model';
import {
 FEE_PAYMENT_MODES, formatCurrency,
 type DefaulterRow, type FeePaymentRow, type FeeRefundRow, type PendingFeeReportRow
} from '../../shared/fees';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import { downloadDailyCollectionPdf, exportDefaultersCsv, exportPendingFeesCsv } from './feeExport';
import '../academic/academic.css';

type Tab = 'pending' | 'defaulters' | 'daily';

interface DailyCollectionData {
 startDate: string;
 endDate: string;
 grossCollected: number;
 totalRefunds: number;
 netCollection: number;
 byMode: Record<string, number>;
 payments: FeePaymentRow[];
 refunds: FeeRefundRow[];
}

export function FeeReportsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('pending');
 const [error, setError] = useState('');
 const [loading, setLoading] = useState(false);

 // Pending fees filters & data
 const [pendingYear, setPendingYear] = useState(academicYear());
 const [pendingClass, setPendingClass] = useState('');
 const [pendingRows, setPendingRows] = useState<PendingFeeReportRow[]>([]);

 // Defaulters data
 const [defaulters, setDefaulters] = useState<DefaulterRow[]>([]);

 // Daily collection filters & data
 const [startDate, setStartDate] = useState(dateKey());
 const [endDate, setEndDate] = useState(dateKey());
 const [daily, setDaily] = useState<DailyCollectionData>({
  startDate: dateKey(), endDate: dateKey(), grossCollected: 0, totalRefunds: 0, netCollection: 0,
  byMode: { Cash: 0, Online: 0, Cheque: 0, UPI: 0, Card: 0 }, payments: [], refunds: []
 });

 const loadPending = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const params = new URLSearchParams();
   if (pendingYear) params.set('academicYear', pendingYear);
   if (pendingClass) params.set('classId', pendingClass);
   const qs = params.toString();
   const res = await api<{ rows: PendingFeeReportRow[] }>(`/fees-mgmt/reports/pending${qs ? '?' + qs : ''}`);
   setPendingRows(res.rows);
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [pendingYear, pendingClass]);

 const loadDefaulters = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const res = await api<{ defaulters: DefaulterRow[] }>('/fees-mgmt/reports/defaulters');
   setDefaulters(res.defaulters);
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, []);

 const loadDaily = useCallback(async () => {
  if (!startDate || !endDate) return;
  if (endDate < startDate) { setError('End date cannot be earlier than start date.'); return; }
  setLoading(true); setError('');
  try {
   const params = new URLSearchParams({ startDate, endDate });
   const res = await api<DailyCollectionData>(`/fees-mgmt/reports/daily-collection?${params.toString()}`);
   setDaily(res);
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [startDate, endDate]);

 useEffect(() => {
  if (tab === 'pending') void loadPending();
  else if (tab === 'defaulters') void loadDefaulters();
  else void loadDaily();
 }, [tab, loadPending, loadDefaulters, loadDaily]);

 const pendingTotals = pendingRows.reduce((acc, r) => ({
  billed: acc.billed + r.totalFeeAmount,
  paid: acc.paid + r.paidAmount,
  discounts: acc.discounts + r.discountTotal,
  fines: acc.fines + r.finePending,
  pending: acc.pending + r.pendingAmount
 }), { billed: 0, paid: 0, discounts: 0, fines: 0, pending: 0 });

 const defaulterTotal = defaulters.reduce((sum, r) => sum + r.amount, 0);
 const studentName = (id: string) => db.students.find(s => s.id === id)?.name || 'Student';

 return (
  <>
   <div className="page-heading">
    <div><h1>Fee Reports &amp; Defaulters</h1><p>Track pending balances, overdue defaulters, and daily collection summaries.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'pending' ? 'active' : ''} onClick={() => setTab('pending')}><FileSpreadsheet size={15} /> Pending Fees Report</button>
    <button className={tab === 'defaulters' ? 'active' : ''} onClick={() => setTab('defaulters')}><AlertTriangle size={15} /> Fee Defaulter List ({defaulters.length})</button>
    <button className={tab === 'daily' ? 'active' : ''} onClick={() => setTab('daily')}><CalendarRange size={15} /> Daily Collection Report</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

   {tab === 'pending' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2>Pending Fees Filters</h2>
       <button className="secondary" disabled={!pendingRows.length} onClick={() => exportPendingFeesCsv(pendingRows, db)}>
        <Download size={14} /> Export CSV
       </button>
      </div>
      <div className="acad-grid cols-3">
       <label>Academic Year
        <select value={pendingYear} onChange={e => setPendingYear(e.target.value)}>
         <option value="">All academic years</option>
         {academicYearOptions().map(y => <option key={y} value={y}>{y}</option>)}
        </select>
       </label>
       <label>Class
        <select value={pendingClass} onChange={e => setPendingClass(e.target.value)}>
         <option value="">All classes</option>
         {db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}
        </select>
       </label>
       <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
        <span className="muted">{loading ? 'Loading…' : `${pendingRows.length} student(s) with pending dues`}</span>
       </div>
      </div>
      <div className="acad-grid cols-3" style={{ marginTop: 14, gap: 10 }}>
       <div className="badge" style={{ justifyContent: 'space-between', padding: '10px 12px', display: 'flex' }}><span>Total Billed</span><b>{formatCurrency(pendingTotals.billed)}</b></div>
       <div className="badge paid" style={{ justifyContent: 'space-between', padding: '10px 12px', display: 'flex' }}><span>Paid</span><b>{formatCurrency(pendingTotals.paid)}</b></div>
       <div className="badge" style={{ justifyContent: 'space-between', padding: '10px 12px', display: 'flex' }}><span>Discounts</span><b>{formatCurrency(pendingTotals.discounts)}</b></div>
       <div className="badge pending" style={{ justifyContent: 'space-between', padding: '10px 12px', display: 'flex' }}><span>Pending Fines</span><b>{formatCurrency(pendingTotals.fines)}</b></div>
       <div className="badge overdue span-2" style={{ justifyContent: 'space-between', padding: '10px 12px', display: 'flex' }}><span>Net Pending Balance</span><b>{formatCurrency(pendingTotals.pending)}</b></div>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead>
         <tr><th>Student</th><th>Class</th><th>Year</th><th>Total Fees</th><th>Paid</th><th>Discounts</th><th>Pending Fines</th><th>Pending Balance</th><th>Items</th></tr>
        </thead>
        <tbody>
         {pendingRows.map(r => (
          <tr key={r.studentId}>
           <td><b>{r.studentName}</b></td>
           <td>{className(db, r.classId)}</td>
           <td>{r.academicYear}</td>
           <td>{formatCurrency(r.totalFeeAmount)}</td>
           <td>{formatCurrency(r.paidAmount)}</td>
           <td>{formatCurrency(r.discountTotal)}</td>
           <td>{formatCurrency(r.finePending)}</td>
           <td><b style={{ color: '#b42318' }}>{formatCurrency(r.pendingAmount)}</b></td>
           <td>{r.pendingItems}</td>
          </tr>
         ))}
        </tbody>
       </table>
       {!loading && !pendingRows.length && <div className="empty">No pending fees for the selected filters.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'defaulters' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <div>
        <h2>Overdue Defaulters</h2>
        <p className="acad-sub-note">{defaulters.length} overdue item(s) · Total overdue: <b>{formatCurrency(defaulterTotal)}</b></p>
       </div>
       <button className="secondary" disabled={!defaulters.length} onClick={() => exportDefaultersCsv(defaulters, db)}>
        <Download size={14} /> Export CSV
       </button>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead>
         <tr><th>Student</th><th>Class</th><th>Parent / Contact</th><th>Type</th><th>Description</th><th>Due Date</th><th>Days Overdue</th><th>Amount Due</th></tr>
        </thead>
        <tbody>
         {defaulters.map(d => (
          <tr key={d.id}>
           <td><b>{d.studentName}</b></td>
           <td>{className(db, d.classId)}</td>
           <td>{d.contact}</td>
           <td><span className="badge">{d.itemType}</span></td>
           <td>{d.description}</td>
           <td>{displayDate(d.dueDate)}</td>
           <td><span className="badge overdue">{d.daysOverdue}d overdue</span></td>
           <td><b>{formatCurrency(d.amount)}</b></td>
          </tr>
         ))}
        </tbody>
       </table>
       {!loading && !defaulters.length && <div className="empty">No overdue fee defaulters found.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'daily' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2>Collection Date Range</h2>
       <button className="secondary" onClick={() => void downloadDailyCollectionPdf(daily, db)}>
        <FileText size={14} /> Export PDF
       </button>
      </div>
      <div className="acad-grid cols-3">
       <label>Start Date<input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></label>
       <label>End Date<input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></label>
       <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
        <span className="muted">{loading ? 'Loading…' : `${daily.payments.length} receipt(s), ${daily.refunds.length} refund(s)`}</span>
       </div>
      </div>

      <div className="acad-grid cols-3" style={{ marginTop: 14, gap: 10 }}>
       <div className="badge paid" style={{ justifyContent: 'space-between', padding: '12px 14px', display: 'flex' }}>
        <span>Gross Collected</span><b>{formatCurrency(daily.grossCollected)}</b>
       </div>
       <div className="badge overdue" style={{ justifyContent: 'space-between', padding: '12px 14px', display: 'flex' }}>
        <span>Refunds Processed</span><b>{formatCurrency(daily.totalRefunds)}</b>
       </div>
       <div className="badge active" style={{ justifyContent: 'space-between', padding: '12px 14px', display: 'flex' }}>
        <span>Net Collection</span><b>{formatCurrency(daily.netCollection)}</b>
       </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
       {FEE_PAYMENT_MODES.map(mode => (
        <span key={mode} className="badge" style={{ padding: '6px 10px' }}>
         {mode}: <b style={{ marginLeft: 4 }}>{formatCurrency(daily.byMode[mode] || 0)}</b>
        </span>
       ))}
      </div>
     </section>

     <section className="panel table-panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Receipts in Range</h2><span className="muted">{daily.payments.length} records</span></div>
      <div className="table-scroll">
       <table>
        <thead>
         <tr><th>Receipt No</th><th>Student</th><th>Description</th><th>Mode</th><th>Date</th><th>Net Amount</th><th>Status</th></tr>
        </thead>
        <tbody>
         {daily.payments.map(p => (
          <tr key={p.id}>
           <td className="mono"><b>{p.receiptNo}</b></td>
           <td>{studentName(p.studentId)}</td>
           <td>{p.description}</td>
           <td>{p.paymentMode}{p.referenceNo || p.chequeNo ? <div className="acad-sub-note">{p.referenceNo || p.chequeNo}</div> : null}</td>
           <td>{displayDate(p.paidDate)}</td>
           <td><b>{formatCurrency(p.netAmount)}</b></td>
           <td><span className={'badge ' + p.status.toLowerCase()}>{p.status}</span></td>
          </tr>
         ))}
        </tbody>
       </table>
       {!loading && !daily.payments.length && <div className="empty">No fee payments recorded for this date range.</div>}
      </div>
     </section>

     {daily.refunds.length > 0 && (
      <section className="panel table-panel">
       <div className="acad-card-head"><h2>Processed Refunds in Range</h2><span className="muted">{daily.refunds.length} records</span></div>
       <div className="table-scroll">
        <table>
         <thead><tr><th>Receipt No</th><th>Student</th><th>Refund Date</th><th>Mode</th><th>Amount</th><th>Reason</th></tr></thead>
         <tbody>
          {daily.refunds.map(rf => (
           <tr key={rf.id}>
            <td className="mono"><b>{rf.receiptNo}</b></td>
            <td>{studentName(rf.studentId)}</td>
            <td>{displayDate(rf.refundDate)}</td>
            <td>{rf.refundMode}</td>
            <td><b style={{ color: '#b42318' }}>-{formatCurrency(rf.amount)}</b></td>
            <td>{rf.reason || '—'}</td>
           </tr>
          ))}
         </tbody>
        </table>
       </div>
      </section>
     )}
    </>
   )}
  </>
 );
}
