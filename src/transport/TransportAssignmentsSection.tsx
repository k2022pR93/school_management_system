import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Banknote, Check, Plus, RefreshCw, Trash2, UsersRound } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import type { TransportAssignmentRow, TransportFeeRow, TransportRouteRow, TransportStopRow } from '../../shared/transport';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'assignments' | 'fees';

export function TransportAssignmentsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('assignments');
 const [routes, setRoutes] = useState<TransportRouteRow[]>([]);
 const [stops, setStops] = useState<TransportStopRow[]>([]);
 const [assignments, setAssignments] = useState<TransportAssignmentRow[]>([]);
 const [fees, setFees] = useState<TransportFeeRow[]>([]);
 const [month, setMonth] = useState(dateKey().slice(0, 7));
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [form, setForm] = useState({ studentId: '', routeId: '', stopId: '', monthlyFee: '', startDate: dateKey() });

 const load = useCallback(async () => {
  setError('');
  try {
   const [rRes, sRes, aRes, fRes] = await Promise.all([
    api<{ routes: TransportRouteRow[] }>('/transport/routes'),
    api<{ stops: TransportStopRow[] }>('/transport/stops'),
    api<{ assignments: TransportAssignmentRow[] }>('/transport/assignments'),
    api<{ fees: TransportFeeRow[] }>(`/transport/fees?month=${encodeURIComponent(month)}`)
   ]);
   setRoutes(rRes.routes); setStops(sRes.stops); setAssignments(aRes.assignments); setFees(fRes.fees);
  } catch (e) { setError((e as Error).message); }
 }, [month]);

 useEffect(() => { void load(); }, [load]);

 const routeStops = stops.filter(s => s.routeId === form.routeId);

 async function saveAssignment(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/transport/assignments', 'POST', {
    ...form,
    stopId: form.stopId || null,
    monthlyFee: form.monthlyFee !== '' ? Number(form.monthlyFee) : undefined
   });
   setMsg('Student transport assignment saved.');
   setForm(f => ({ ...f, studentId: '', stopId: '', monthlyFee: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function generateFees() {
  setError(''); setMsg('');
  try {
   const res = await api<{ generated: number }>('/transport/fees/generate', 'POST', { month });
   setMsg(`Generated ${res.generated} transport fee record(s) for ${month}.`);
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading"><div><h1>Student Transport &amp; Fees</h1><p>Assign students to routes/stops and manage monthly transport fee records.</p></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'assignments' ? 'active' : ''} onClick={() => setTab('assignments')}><UsersRound size={15} /> Student Assignments ({assignments.length})</button>
    <button className={tab === 'fees' ? 'active' : ''} onClick={() => setTab('fees')}><Banknote size={15} /> Transport Fees ({fees.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'assignments' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Assign Student to Route &amp; Stop</h2></div>
      <form className="acad-form" onSubmit={e => void saveAssignment(e)}>
       <div className="acad-grid cols-3">
        <label>Student *<select required value={form.studentId} onChange={e => setForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({className(db, s.classId)})</option>)}</select></label>
        <label>Route *<select required value={form.routeId} onChange={e => setForm(f => ({ ...f, routeId: e.target.value, stopId: '' }))}><option value="">Select route</option>{routes.map(r => <option key={r.id} value={r.id}>{r.routeName} ({r.routeCode}) — {r.monthlyFee}/mo</option>)}</select></label>
        <label>Pickup / Drop Stop<select value={form.stopId} onChange={e => setForm(f => ({ ...f, stopId: e.target.value }))}><option value="">Route default</option>{routeStops.map(s => <option key={s.id} value={s.id}>{s.stopName} ({s.pickupTime})</option>)}</select></label>
        <label>Monthly Fee (blank = route/stop default)<input type="number" min="0" value={form.monthlyFee} onChange={e => setForm(f => ({ ...f, monthlyFee: e.target.value }))} /></label>
        <label>Start Date<input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></label>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}><button className="primary"><Plus size={14} /> Save Assignment</button></div>
       </div>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Student</th><th>Class</th><th>Route</th><th>Stop (Pickup / Drop)</th><th>Monthly Fee</th><th>Start Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{assignments.map(a => (
         <tr key={a.id}>
          <td><b>{a.studentName}</b><div className="acad-sub-note">{a.parentName} · {a.phone || '—'}</div></td>
          <td>{a.classId ? className(db, a.classId) : '—'}</td>
          <td>{a.routeName}</td>
          <td>{a.stopName}<div className="acad-sub-note">{a.pickupTime || '—'} / {a.dropTime || '—'}</div></td>
          <td><b>{a.monthlyFee}</b></td>
          <td>{displayDate(a.startDate)}</td>
          <td><span className="badge paid">{a.status}</span></td>
          <td><button className="icon-button danger" aria-label="Remove assignment" onClick={() => void api(`/transport/assignments/${a.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
         </tr>
        ))}</tbody>
       </table>
       {!assignments.length && <div className="empty">No students assigned to transport routes yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'fees' && (
    <section className="panel table-panel">
     <div className="acad-card-head">
      <h2>Monthly Transport Fee Ledger</h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
       <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ maxWidth: 165 }} />
       <button className="primary" onClick={() => void generateFees()}><RefreshCw size={14} /> Generate Month Fees</button>
      </div>
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Route</th><th>Month</th><th>Amount</th><th>Status</th><th>Paid Date / Ref</th><th>Action</th></tr></thead>
       <tbody>{fees.map(f => (
        <tr key={f.id}>
         <td><b>{f.studentName}</b></td>
         <td>{f.routeName}</td>
         <td>{f.month}</td>
         <td><b>{f.amount}</b></td>
         <td><span className={'badge ' + f.status.toLowerCase()}>{f.status}</span></td>
         <td>{f.paidDate ? `${displayDate(f.paidDate)} · ${f.receiptRef}` : '—'}</td>
         <td>{f.status === 'Pending' && (
          <button className="secondary" onClick={() => void api(`/transport/fees/${f.id}/pay`, 'PATCH', { paymentMode: 'Cash' }).then(load)}><Check size={13} /> Mark Paid</button>
         )}</td>
        </tr>
       ))}</tbody>
      </table>
      {!fees.length && <div className="empty">No transport fee records for {month}. Click Generate Month Fees above.</div>}
     </div>
    </section>
   )}
  </>
 );
}
