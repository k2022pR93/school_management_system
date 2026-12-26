import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Download, Plus, Receipt, UsersRound } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database } from '../../shared/model';
import { computeNetPayment, FEE_PAYMENT_MODES, formatCurrency, type FeePaymentRow } from '../../shared/fees';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import { downloadFeeReceiptPdf } from './feeExport';
import '../academic/academic.css';

type Tab = 'collect' | 'receipts' | 'assign';

export function FeePaymentsSection({ db, onDataChanged }: { db: Database; onDataChanged: () => Promise<void> }) {
 const [tab, setTab] = useState<Tab>('collect');
 const [payments, setPayments] = useState<FeePaymentRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [payForm, setPayForm] = useState({
  studentId: '', feeId: '', academicYear: academicYear(), description: '',
  amount: '', discountAmount: '0', fineAmount: '0',
  paymentMode: 'Cash', referenceNo: '', chequeNo: '', bankName: '', paidDate: dateKey(), notes: ''
 });

 const [assignForm, setAssignForm] = useState({ structureId: db.feeStructures[0]?.id || '', studentId: '' });

 const load = useCallback(async () => {
  try { const res = await api<{ payments: FeePaymentRow[] }>('/fees-mgmt/payments'); setPayments(res.payments); }
  catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 const pendingFeesForStudent = db.fees.filter(f => f.studentId === payForm.studentId && f.status !== 'Paid');
 const net = computeNetPayment(Number(payForm.amount || 0), Number(payForm.discountAmount || 0), Number(payForm.fineAmount || 0));

 async function submitPayment(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ payment: FeePaymentRow }>('/fees-mgmt/payments', 'POST', {
    ...payForm, feeId: payForm.feeId || undefined,
    amount: Number(payForm.amount), discountAmount: Number(payForm.discountAmount || 0), fineAmount: Number(payForm.fineAmount || 0)
   });
   setMsg(`Payment recorded! Receipt No: ${res.payment.receiptNo}`);
   setPayForm(f => ({ ...f, feeId: '', description: '', amount: '', discountAmount: '0', fineAmount: '0', referenceNo: '', chequeNo: '', bankName: '', notes: '' }));
   await load(); await onDataChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function submitAssign(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ assigned: number; skipped: number }>('/fees-mgmt/assign', 'POST', {
    structureId: assignForm.structureId, studentId: assignForm.studentId || undefined
   });
   setMsg(`Assigned fee to ${res.assigned} student(s)${res.skipped ? ` (${res.skipped} already assigned)` : ''}.`);
   await onDataChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const sObj = (id: string) => db.students.find(s => s.id === id);

 return (
  <>
   <div className="page-heading"><div><h1>Collect Fees &amp; Receipts</h1></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'collect' ? 'active' : ''} onClick={() => setTab('collect')}><CreditCard size={15} /> Collect Fee</button>
    <button className={tab === 'receipts' ? 'active' : ''} onClick={() => setTab('receipts')}><Receipt size={15} /> Payment Receipts ({payments.length})</button>
    <button className={tab === 'assign' ? 'active' : ''} onClick={() => setTab('assign')}><UsersRound size={15} /> Assign to Students</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'collect' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Record Cash / Online / Cheque Payment</h2><span className="badge active">Net: {formatCurrency(net)}</span></div>
     <form className="acad-form" onSubmit={e => void submitPayment(e)}>
      <div className="acad-grid cols-3">
       <label>Student *<select required value={payForm.studentId} onChange={e => setPayForm(f => ({ ...f, studentId: e.target.value, feeId: '' }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({className(db, s.classId)})</option>)}</select></label>
       <label>Pending Fee Item (optional)<select value={payForm.feeId} onChange={e => {
        const fee = pendingFeesForStudent.find(x => x.id === e.target.value);
        setPayForm(f => ({ ...f, feeId: e.target.value, description: fee ? fee.description : f.description, amount: fee ? fee.amount : f.amount, academicYear: fee ? fee.academicYear : f.academicYear }));
       }}><option value="">Custom / Manual</option>{pendingFeesForStudent.map(f => <option key={f.id} value={f.id}>{f.description} — {formatCurrency(f.amount)} (Due {f.date})</option>)}</select></label>
       <label>Academic Year<select value={payForm.academicYear} onChange={e => setPayForm(f => ({ ...f, academicYear: e.target.value }))}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select></label>
       <label className="span-2">Description *<input required placeholder="e.g. Tuition Fee — Term 1" value={payForm.description} onChange={e => setPayForm(f => ({ ...f, description: e.target.value }))} /></label>
       <label>Paid Date *<input type="date" required value={payForm.paidDate} onChange={e => setPayForm(f => ({ ...f, paidDate: e.target.value }))} /></label>
       <label>Base Amount *<input type="number" min="0.01" step="0.01" required value={payForm.amount} onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))} /></label>
       <label>Discount / Scholarship<input type="number" min="0" step="0.01" value={payForm.discountAmount} onChange={e => setPayForm(f => ({ ...f, discountAmount: e.target.value }))} /></label>
       <label>Late Fee / Fine<input type="number" min="0" step="0.01" value={payForm.fineAmount} onChange={e => setPayForm(f => ({ ...f, fineAmount: e.target.value }))} /></label>
       <label>Payment Mode *<select value={payForm.paymentMode} onChange={e => setPayForm(f => ({ ...f, paymentMode: e.target.value }))}>{FEE_PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}</select></label>
       {(payForm.paymentMode === 'Online' || payForm.paymentMode === 'UPI' || payForm.paymentMode === 'Card') && (
        <label className="span-2">Transaction / Gateway Reference ID<input placeholder="e.g. TXN982341234" value={payForm.referenceNo} onChange={e => setPayForm(f => ({ ...f, referenceNo: e.target.value }))} /></label>
       )}
       {payForm.paymentMode === 'Cheque' && (
        <>
         <label>Cheque Number *<input required value={payForm.chequeNo} onChange={e => setPayForm(f => ({ ...f, chequeNo: e.target.value }))} /></label>
         <label>Bank Name<input value={payForm.bankName} onChange={e => setPayForm(f => ({ ...f, bankName: e.target.value }))} /></label>
        </>
       )}
       <label className="span-all">Notes<input placeholder="Optional remarks…" value={payForm.notes} onChange={e => setPayForm(f => ({ ...f, notes: e.target.value }))} /></label>
      </div>
      <div className="acad-warning" style={{ marginBottom: 0 }}>Online mode records external gateway/UPI/card transaction references and generates an official receipt (no live payment gateway is charged).</div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> {busy ? 'Recording…' : 'Record Payment & Generate Receipt'}</button>
     </form>
    </section>
   )}

   {tab === 'receipts' && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Receipt No</th><th>Student</th><th>Description</th><th>Mode</th><th>Date</th><th>Net Paid</th><th>Status</th><th>PDF</th></tr></thead>
       <tbody>{payments.map(p => (
        <tr key={p.id}>
         <td className="mono"><b>{p.receiptNo}</b></td>
         <td>{sObj(p.studentId)?.name || 'Student'}</td>
         <td>{p.description}{(p.referenceNo || p.chequeNo) && <span className="acad-sub-note">Ref: {p.referenceNo || p.chequeNo}</span>}</td>
         <td><span className="badge">{p.paymentMode}</span></td>
         <td>{displayDate(p.paidDate)}</td>
         <td className="mono"><b>{formatCurrency(p.netAmount)}</b></td>
         <td><span className={'badge ' + (p.status === 'Completed' ? 'paid' : 'absent')}>{p.status}</span></td>
         <td><button className="icon-button" aria-label="Download Receipt PDF" onClick={() => void downloadFeeReceiptPdf(p, sObj(p.studentId), db)}><Download size={16} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!payments.length && <div className="empty">No payment receipts yet. Record a payment under Collect Fee.</div>}
     </div>
    </section>
   )}

   {tab === 'assign' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Student-wise / Bulk Class Fee Assignment</h2></div>
     <form className="acad-form" onSubmit={e => void submitAssign(e)}>
      <div className="acad-grid cols-2">
       <label>Fee Structure Item *
        <select required value={assignForm.structureId} onChange={e => setAssignForm(f => ({ ...f, structureId: e.target.value }))}>
         <option value="">Select fee item</option>
         {db.feeStructures.map(fs => <option key={fs.id} value={fs.id}>{className(db, fs.classId)} — {fs.description} ({formatCurrency(fs.amount)} · {fs.academicYear})</option>)}
        </select>
       </label>
       <label>Student (leave blank for ALL active students in class)
        <select value={assignForm.studentId} onChange={e => setAssignForm(f => ({ ...f, studentId: e.target.value }))}>
         <option value="">All active students in selected class</option>
         {db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({className(db, s.classId)})</option>)}
        </select>
       </label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !assignForm.structureId}><Plus size={15} /> Assign Fee</button>
     </form>
    </section>
   )}
  </>
 );
}
