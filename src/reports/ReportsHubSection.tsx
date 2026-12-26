import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { dateKey, dayOffset } from '../../shared/model';
import { formatCurrency } from '../../shared/fees';
import { api } from '../api';
import '../academic/academic.css';

type Tab = 'overview' | 'students' | 'attendance' | 'fees' | 'performance' | 'teachers' | 'admissions' | 'financials';

interface SummaryData {
 range: { startDate: string; endDate: string };
 students: { total: number; active: number; newInRange: number; byClass: Record<string, number>; byCategory: Record<string, number>; byGender: Record<string, number> };
 attendance: { totalMarks: number; rate: number; counts: Record<string, number>; staffRate: number; staffMarks: number };
 fees: { gross: number; refunds: number; net: number; byMode: Record<string, number>; totalPending: number; overdueDefaultersCount: number };
 performance: {
  classPerformance: { className: string; entries: number; avgPercent: number; passRate: number }[];
  subjectPerformance: { subject: string; entries: number; avgPercent: number; passRate: number; highest: number; lowest: number }[];
 };
 teachers: { total: number; teaching: number; nonTeaching: number; pendingLeaves: number; avgEvaluation: number; payrollPaid: number; payrollPending: number };
 admissions: { totalInRange: number; converted: number; conversionRate: number; feesCollected: number; byStatus: Record<string, number>; bySource: Record<string, number> };
 financials: {
  income: { feeNet: number; transportPaid: number; admissionFees: number; totalIncome: number };
  expenses: { payrollPaid: number; maintenanceCost: number; purchaseOrders: number; totalExpenses: number };
  netSurplus: number;
 };
}

export function ReportsHubSection({ go }: { go: (p: never) => void }) {
 const [tab, setTab] = useState<Tab>('overview');
 const [startDate, setStartDate] = useState(dayOffset(-30));
 const [endDate, setEndDate] = useState(dateKey());
 const [data, setData] = useState<SummaryData | null>(null);
 const [error, setError] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<SummaryData>(`/reports/summary?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`);
   setData(res);
  } catch (e) { setError((e as Error).message); }
 }, [startDate, endDate]);

 useEffect(() => { void load(); }, [load]);

 function exportCsv() {
  if (!data) return;
  const rows: unknown[][] = [
   ['Section', 'Metric', 'Value'],
   ['Date Range', 'Period', `${data.range.startDate} to ${data.range.endDate}`],
   ['Students', 'Total / Active / New', `${data.students.total} / ${data.students.active} / ${data.students.newInRange}`],
   ['Attendance', 'Student Rate %', data.attendance.rate],
   ['Attendance', 'Staff Rate %', data.attendance.staffRate],
   ['Fees', 'Gross / Refunds / Net', `${data.fees.gross} / ${data.fees.refunds} / ${data.fees.net}`],
   ['Fees', 'Total Pending / Overdue Items', `${data.fees.totalPending} / ${data.fees.overdueDefaultersCount}`],
   ['Teachers', 'Total / Avg Rating', `${data.teachers.total} / ${data.teachers.avgEvaluation}`],
   ['Admissions', 'Enquiries / Converted / Rate %', `${data.admissions.totalInRange} / ${data.admissions.converted} / ${data.admissions.conversionRate}`],
   ['Financials', 'Total Income', data.financials.income.totalIncome],
   ['Financials', 'Total Expenses', data.financials.expenses.totalExpenses],
   ['Financials', 'Net Surplus', data.financials.netSurplus],
   ...data.performance.classPerformance.map(c => ['Class Performance', c.className, `${c.avgPercent}% (Pass ${c.passRate}%)`]),
   ...data.performance.subjectPerformance.map(s => ['Subject Performance', s.subject, `${s.avgPercent}% (Pass ${s.passRate}%)`])
  ];
  const csv = '\uFEFF' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = `school-analytics-${startDate}-to-${endDate}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
 }

 async function exportPdf() {
  if (!data) return;
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const left = 14, right = 196;
  pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, 210, 26, 'F');
  pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16);
  pdf.text('Oakridge Academy — Executive Analytics Report', left, 12);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
  pdf.text(`Period: ${data.range.startDate} to ${data.range.endDate}`, left, 20);
  pdf.setTextColor(32, 52, 45);
  let y = 38;
  const lines = [
   `Students: ${data.students.total} total, ${data.students.active} active, ${data.students.newInRange} new in range`,
   `Attendance: Students ${data.attendance.rate}% (${data.attendance.totalMarks} marks) | Staff ${data.attendance.staffRate}%`,
   `Fee Collection: Gross ${formatCurrency(data.fees.gross)} | Refunds ${formatCurrency(data.fees.refunds)} | Net ${formatCurrency(data.fees.net)}`,
   `Pending Fees: ${formatCurrency(data.fees.totalPending)} | Overdue Defaulter Items: ${data.fees.overdueDefaultersCount}`,
   `Teachers: ${data.teachers.total} (${data.teachers.teaching} teaching) | Avg Evaluation: ${data.teachers.avgEvaluation}/5`,
   `Admissions: ${data.admissions.totalInRange} enquiries | ${data.admissions.converted} converted (${data.admissions.conversionRate}%)`,
   `Financials: Income ${formatCurrency(data.financials.income.totalIncome)} | Expenses ${formatCurrency(data.financials.expenses.totalExpenses)} | Net ${formatCurrency(data.financials.netSurplus)}`
  ];
  pdf.setFontSize(10);
  for (const ln of lines) { pdf.text(ln, left, y); y += 9; }
  y += 4;
  pdf.setFont('helvetica', 'bold'); pdf.text('Class-wise Performance', left, y); y += 7;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  for (const c of data.performance.classPerformance) {
   pdf.text(`${c.className}: Avg ${c.avgPercent}% | Pass Rate ${c.passRate}% (${c.entries} records)`, left, y); y += 6;
  }
  y += 4;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.text('Subject-wise Performance', left, y); y += 7;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  for (const s of data.performance.subjectPerformance) {
   if (y > 278) { pdf.addPage(); y = 20; }
   pdf.text(`${s.subject}: Avg ${s.avgPercent}% | Pass ${s.passRate}% | High ${s.highest}% | Low ${s.lowest}%`, left, y); y += 6;
  }
  pdf.text('Generated by Campusly.', left, 286);
  void right;
  pdf.save(`analytics-report-${startDate}-to-${endDate}.pdf`);
 }

 function Bars({ map }: { map: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(map));
  return (
   <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
    {Object.entries(map).map(([k, v]) => (
     <div key={k} style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 52px', gap: 8, alignItems: 'center' }}>
      <span style={{ fontSize: 13 }}>{k}</span>
      <div className="acad-progress-track"><div className="acad-progress-fill" style={{ width: `${Math.round((v / max) * 100)}%` }} /></div>
      <b style={{ textAlign: 'right' }}>{v}</b>
     </div>
    ))}
    {!Object.keys(map).length && <span className="muted">No data for this range.</span>}
   </div>
  );
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Reports &amp; Analytics</h1><p>Unified student, attendance, fee, exam, teacher, admission, performance, and financial reporting with custom date ranges.</p></div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
     <button className="secondary" disabled={!data} onClick={exportCsv}><FileSpreadsheet size={14} /> Export Excel (CSV)</button>
     <button className="primary" disabled={!data} onClick={() => void exportPdf()}><FileText size={14} /> Export PDF</button>
    </div>
   </div>

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-3">
     <label>Start Date<input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></label>
     <label>End Date<input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></label>
     <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
      <button className="secondary" onClick={() => { setStartDate(dayOffset(-7)); setEndDate(dateKey()); }}>7d</button>
      <button className="secondary" onClick={() => { setStartDate(dayOffset(-30)); setEndDate(dateKey()); }}>30d</button>
      <button className="secondary" onClick={() => { setStartDate(`${dateKey().slice(0, 4)}-01-01`); setEndDate(dateKey()); }}>YTD</button>
     </div>
    </div>
   </section>

   <div className="acad-tabs" role="tablist">
    {([
     ['overview', 'Overview'], ['students', 'Students'], ['attendance', 'Attendance'],
     ['fees', 'Fees & Defaulters'], ['performance', 'Class & Subject'], ['teachers', 'Teachers'],
     ['admissions', 'Admissions'], ['financials', 'Financials']
    ] as [Tab, string][]).map(([id, label]) => (
     <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
    ))}
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {!data ? <section className="panel muted">Loading analytics…</section> : (
    <>
     {tab === 'overview' && (
      <div className="acad-grid cols-4" style={{ gap: 12 }}>
       <div className="panel"><small className="muted">Students (Active / Total)</small><h2>{data.students.active} / {data.students.total}</h2><small className="acad-sub-note">+{data.students.newInRange} in range</small></div>
       <div className="panel"><small className="muted">Student Attendance Rate</small><h2>{data.attendance.rate}%</h2><small className="acad-sub-note">Staff: {data.attendance.staffRate}%</small></div>
       <div className="panel"><small className="muted">Net Fee Collection</small><h2>{formatCurrency(data.fees.net)}</h2><small className="acad-sub-note">{data.fees.overdueDefaultersCount} overdue items</small></div>
       <div className="panel"><small className="muted">Net Financial Surplus</small><h2 style={{ color: data.financials.netSurplus >= 0 ? '#166534' : '#b42318' }}>{formatCurrency(data.financials.netSurplus)}</h2><small className="acad-sub-note">Income {formatCurrency(data.financials.income.totalIncome)}</small></div>
       <div className="panel"><small className="muted">Teachers &amp; Staff</small><h2>{data.teachers.total}</h2><small className="acad-sub-note">Avg Eval: {data.teachers.avgEvaluation} / 5</small></div>
       <div className="panel"><small className="muted">Admissions in Range</small><h2>{data.admissions.totalInRange}</h2><small className="acad-sub-note">{data.admissions.conversionRate}% converted</small></div>
       <div className="panel"><small className="muted">Pending Fees Total</small><h2>{formatCurrency(data.fees.totalPending)}</h2><button className="text-button" onClick={() => go('feeReports' as never)}>View Defaulters →</button></div>
       <div className="panel"><small className="muted">Payroll Paid (Period)</small><h2>{formatCurrency(data.teachers.payrollPaid)}</h2><small className="acad-sub-note">Pending: {formatCurrency(data.teachers.payrollPending)}</small></div>
      </div>
     )}

     {tab === 'students' && (
      <div className="acad-grid cols-3" style={{ gap: 16 }}>
       <section className="panel"><div className="acad-card-head"><h2>By Class</h2></div><Bars map={data.students.byClass} /></section>
       <section className="panel"><div className="acad-card-head"><h2>By Category</h2></div><Bars map={data.students.byCategory} /></section>
       <section className="panel"><div className="acad-card-head"><h2>By Gender</h2></div><Bars map={data.students.byGender} /></section>
      </div>
     )}

     {tab === 'attendance' && (
      <section className="panel">
       <div className="acad-card-head"><h2>Attendance Breakdown ({data.attendance.rate}% Student / {data.attendance.staffRate}% Staff)</h2><button className="secondary" onClick={() => go('attendanceReports' as never)}>Detailed Attendance →</button></div>
       <Bars map={data.attendance.counts} />
      </section>
     )}

     {tab === 'fees' && (
      <section className="panel">
       <div className="acad-card-head"><h2>Fee Collection &amp; Defaulters</h2><button className="secondary" onClick={() => go('feeReports' as never)}>Full Defaulter List →</button></div>
       <div className="acad-grid cols-4" style={{ gap: 10, marginBottom: 14 }}>
        <div className="badge paid" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Gross</span><b>{formatCurrency(data.fees.gross)}</b></div>
        <div className="badge absent" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Refunds</span><b>{formatCurrency(data.fees.refunds)}</b></div>
        <div className="badge active" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Net</span><b>{formatCurrency(data.fees.net)}</b></div>
        <div className="badge pending" style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px' }}><span>Pending</span><b>{formatCurrency(data.fees.totalPending)}</b></div>
       </div>
       <Bars map={data.fees.byMode} />
      </section>
     )}

     {tab === 'performance' && (
      <div className="acad-grid cols-2" style={{ gap: 16 }}>
       <section className="panel table-panel">
        <div className="acad-card-head"><h2><BarChart3 size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Class-wise Performance</h2></div>
        <div className="table-scroll">
         <table><thead><tr><th>Class</th><th>Records</th><th>Avg %</th><th>Pass Rate</th></tr></thead><tbody>
          {data.performance.classPerformance.map(c => <tr key={c.className}><td><b>{c.className}</b></td><td>{c.entries}</td><td>{c.avgPercent}%</td><td><span className={'badge ' + (c.passRate >= 70 ? 'paid' : 'absent')}>{c.passRate}%</span></td></tr>)}
         </tbody></table>
         {!data.performance.classPerformance.length && <div className="empty">No exam marks recorded yet.</div>}
        </div>
       </section>
       <section className="panel table-panel">
        <div className="acad-card-head"><h2>Subject-wise Performance</h2></div>
        <div className="table-scroll">
         <table><thead><tr><th>Subject</th><th>Avg %</th><th>High / Low</th><th>Pass Rate</th></tr></thead><tbody>
          {data.performance.subjectPerformance.map(s => <tr key={s.subject}><td><b>{s.subject}</b></td><td>{s.avgPercent}%</td><td>{s.highest}% / {s.lowest}%</td><td><span className={'badge ' + (s.passRate >= 70 ? 'paid' : 'absent')}>{s.passRate}%</span></td></tr>)}
         </tbody></table>
         {!data.performance.subjectPerformance.length && <div className="empty">No exam marks recorded yet.</div>}
        </div>
       </section>
      </div>
     )}

     {tab === 'teachers' && (
      <section className="panel">
       <div className="acad-card-head"><h2>Teacher &amp; Staff Summary</h2></div>
       <div className="acad-grid cols-3" style={{ gap: 12 }}>
        <div className="badge" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Teaching Staff</span><b>{data.teachers.teaching}</b></div>
        <div className="badge" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Non-Teaching Staff</span><b>{data.teachers.nonTeaching}</b></div>
        <div className="badge pending" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Pending Leaves</span><b>{data.teachers.pendingLeaves}</b></div>
        <div className="badge active" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Avg Evaluation</span><b>{data.teachers.avgEvaluation} / 5</b></div>
        <div className="badge paid" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Payroll Paid</span><b>{formatCurrency(data.teachers.payrollPaid)}</b></div>
        <div className="badge pending" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Payroll Pending</span><b>{formatCurrency(data.teachers.payrollPending)}</b></div>
       </div>
      </section>
     )}

     {tab === 'admissions' && (
      <div className="acad-grid cols-2" style={{ gap: 16 }}>
       <section className="panel"><div className="acad-card-head"><h2>Pipeline ({data.admissions.totalInRange} enquiries)</h2><button className="secondary" onClick={() => go('admissionsReports' as never)}>Full Funnel →</button></div><Bars map={data.admissions.byStatus} /></section>
       <section className="panel"><div className="acad-card-head"><h2>Sources ({data.admissions.conversionRate}% converted)</h2></div><Bars map={data.admissions.bySource} /></section>
      </div>
     )}

     {tab === 'financials' && (
      <div className="acad-grid cols-2" style={{ gap: 16 }}>
       <section className="panel table-panel">
        <div className="acad-card-head"><h2>Income</h2><span className="badge paid">{formatCurrency(data.financials.income.totalIncome)}</span></div>
        <div className="table-scroll">
         <table><tbody>
          <tr><td>Net Fee Collection (after refunds)</td><td style={{ textAlign: 'right' }}><b>{formatCurrency(data.financials.income.feeNet)}</b></td></tr>
          <tr><td>Transport Fees Collected</td><td style={{ textAlign: 'right' }}><b>{formatCurrency(data.financials.income.transportPaid)}</b></td></tr>
          <tr><td>Admission Fees Collected</td><td style={{ textAlign: 'right' }}><b>{formatCurrency(data.financials.income.admissionFees)}</b></td></tr>
         </tbody></table>
        </div>
       </section>
       <section className="panel table-panel">
        <div className="acad-card-head"><h2>Expenses</h2><span className="badge absent">{formatCurrency(data.financials.expenses.totalExpenses)}</span></div>
        <div className="table-scroll">
         <table><tbody>
          <tr><td>Staff Payroll Paid</td><td style={{ textAlign: 'right' }}><b>{formatCurrency(data.financials.expenses.payrollPaid)}</b></td></tr>
          <tr><td>Vehicle Maintenance</td><td style={{ textAlign: 'right' }}><b>{formatCurrency(data.financials.expenses.maintenanceCost)}</b></td></tr>
          <tr><td>Purchase Orders Received</td><td style={{ textAlign: 'right' }}><b>{formatCurrency(data.financials.expenses.purchaseOrders)}</b></td></tr>
          <tr><td><b>Net Surplus / (Deficit)</b></td><td style={{ textAlign: 'right' }}><b style={{ color: data.financials.netSurplus >= 0 ? '#166534' : '#b42318' }}>{formatCurrency(data.financials.netSurplus)}</b></td></tr>
         </tbody></table>
        </div>
       </section>
      </div>
     )}
    </>
   )}
   <div style={{ display: 'none' }}><Download size={12} /></div>
  </>
 );
}
