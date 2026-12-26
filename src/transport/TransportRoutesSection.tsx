import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MapPin, Plus, Route, Trash2 } from 'lucide-react';
import type { TransportDriverRow, TransportRouteRow, TransportStopRow, TransportVehicleRow } from '../../shared/transport';
import { api } from '../api';
import '../academic/academic.css';

export function TransportRoutesSection() {
 const [routes, setRoutes] = useState<TransportRouteRow[]>([]);
 const [stops, setStops] = useState<TransportStopRow[]>([]);
 const [vehicles, setVehicles] = useState<TransportVehicleRow[]>([]);
 const [drivers, setDrivers] = useState<TransportDriverRow[]>([]);
 const [selectedRouteId, setSelectedRouteId] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [rForm, setRForm] = useState({ routeName: '', routeCode: '', vehicleId: '', driverId: '', startPoint: '', endPoint: '', morningTime: '07:30', afternoonTime: '14:30', monthlyFee: '500' });
 const [sForm, setSForm] = useState({ stopName: '', pickupTime: '07:45', dropTime: '14:45', landmark: '', stopOrder: '1', monthlyFee: '' });

 const load = useCallback(async () => {
  try {
   const [rRes, vRes, dRes] = await Promise.all([
    api<{ routes: TransportRouteRow[] }>('/transport/routes'),
    api<{ vehicles: TransportVehicleRow[] }>('/transport/vehicles'),
    api<{ drivers: TransportDriverRow[] }>('/transport/drivers')
   ]);
   setRoutes(rRes.routes); setVehicles(vRes.vehicles); setDrivers(dRes.drivers);
   setSelectedRouteId(prev => prev || rRes.routes[0]?.id || '');
  } catch (e) { setError((e as Error).message); }
 }, []);

 const loadStops = useCallback(async () => {
  if (!selectedRouteId) { setStops([]); return; }
  try {
   const res = await api<{ stops: TransportStopRow[] }>(`/transport/stops?routeId=${encodeURIComponent(selectedRouteId)}`);
   setStops(res.stops);
  } catch (e) { setError((e as Error).message); }
 }, [selectedRouteId]);

 useEffect(() => { void load(); }, [load]);
 useEffect(() => { void loadStops(); }, [loadStops]);

 async function addRoute(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   const res = await api<{ route: TransportRouteRow }>('/transport/routes', 'POST', {
    ...rForm, vehicleId: rForm.vehicleId || null, driverId: rForm.driverId || null, monthlyFee: Number(rForm.monthlyFee || 0)
   });
   setMsg(`Created route ${res.route.routeName}.`);
   setRForm({ routeName: '', routeCode: '', vehicleId: '', driverId: '', startPoint: '', endPoint: '', morningTime: '07:30', afternoonTime: '14:30', monthlyFee: '500' });
   setSelectedRouteId(res.route.id);
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function addStop(e: FormEvent) {
  e.preventDefault(); if (!selectedRouteId) return;
  setError(''); setMsg('');
  try {
   await api('/transport/stops', 'POST', { ...sForm, routeId: selectedRouteId, stopOrder: Number(sForm.stopOrder || 1) });
   setMsg(`Added stop "${sForm.stopName}".`);
   setSForm(f => ({ ...f, stopName: '', landmark: '', stopOrder: String(stops.length + 2) }));
   await loadStops(); await load();
  } catch (err) { setError((err as Error).message); }
 }

 const vNo = (id: string | null) => vehicles.find(v => v.id === id)?.vehicleNo || '—';
 const dName = (id: string | null) => drivers.find(d => d.id === id)?.name || '—';

 return (
  <>
   <div className="page-heading"><div><h1>Routes &amp; Stops</h1><p>Configure bus routes, pickup/drop timings, monthly fees, and ordered stops.</p></div></div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head"><h2><Route size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Add Route</h2></div>
    <form className="acad-form" onSubmit={e => void addRoute(e)}>
     <div className="acad-grid cols-3">
      <label>Route Name *<input required placeholder="e.g. North Sector Express" value={rForm.routeName} onChange={e => setRForm(f => ({ ...f, routeName: e.target.value }))} /></label>
      <label>Route Code *<input required placeholder="e.g. RT-01" value={rForm.routeCode} onChange={e => setRForm(f => ({ ...f, routeCode: e.target.value }))} /></label>
      <label>Monthly Fee<input type="number" min="0" value={rForm.monthlyFee} onChange={e => setRForm(f => ({ ...f, monthlyFee: e.target.value }))} /></label>
      <label>Vehicle<select value={rForm.vehicleId} onChange={e => setRForm(f => ({ ...f, vehicleId: e.target.value }))}><option value="">Unassigned</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.vehicleNo}</option>)}</select></label>
      <label>Driver<select value={rForm.driverId} onChange={e => setRForm(f => ({ ...f, driverId: e.target.value }))}><option value="">Unassigned</option>{drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Start Point<input placeholder="e.g. Sector 14" value={rForm.startPoint} onChange={e => setRForm(f => ({ ...f, startPoint: e.target.value }))} /></label>
      <label>End Point<input placeholder="e.g. Oakridge Academy" value={rForm.endPoint} onChange={e => setRForm(f => ({ ...f, endPoint: e.target.value }))} /></label>
      <label>Morning Start<input type="time" value={rForm.morningTime} onChange={e => setRForm(f => ({ ...f, morningTime: e.target.value }))} /></label>
      <label>Afternoon Start<input type="time" value={rForm.afternoonTime} onChange={e => setRForm(f => ({ ...f, afternoonTime: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Route</button>
    </form>
   </section>

   <section className="panel table-panel" style={{ marginBottom: 16 }}>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Route</th><th>Code</th><th>Vehicle</th><th>Driver</th><th>Timings</th><th>Fee</th><th>Stops / Students</th><th>Actions</th></tr></thead>
      <tbody>{routes.map(r => (
       <tr key={r.id}>
        <td><b>{r.routeName}</b><div className="acad-sub-note">{r.startPoint} → {r.endPoint}</div></td>
        <td className="mono">{r.routeCode}</td>
        <td className="mono">{vNo(r.vehicleId)}</td>
        <td>{dName(r.driverId)}</td>
        <td>{r.morningTime} / {r.afternoonTime}</td>
        <td>{r.monthlyFee}</td>
        <td>{r.stopCount || 0} / {r.assignedCount || 0}</td>
        <td>
         <div className="actions">
          <button className="secondary" onClick={() => setSelectedRouteId(r.id)}>Manage Stops</button>
          <button className="icon-button danger" aria-label="Delete route" onClick={() => void api(`/transport/routes/${r.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button>
         </div>
        </td>
       </tr>
      ))}</tbody>
     </table>
     {!routes.length && <div className="empty">No routes created yet.</div>}
    </div>
   </section>

   <section className="panel">
    <div className="acad-card-head">
     <h2><MapPin size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Route Stops</h2>
     <select value={selectedRouteId} onChange={e => setSelectedRouteId(e.target.value)} style={{ maxWidth: 260 }}>
      <option value="">Select route</option>
      {routes.map(r => <option key={r.id} value={r.id}>{r.routeName} ({r.routeCode})</option>)}
     </select>
    </div>
    <form className="acad-form" onSubmit={e => void addStop(e)}>
     <div className="acad-grid cols-3">
      <label>Stop Name *<input required placeholder="e.g. City Mall Gate" value={sForm.stopName} onChange={e => setSForm(f => ({ ...f, stopName: e.target.value }))} /></label>
      <label>Pickup Time<input type="time" value={sForm.pickupTime} onChange={e => setSForm(f => ({ ...f, pickupTime: e.target.value }))} /></label>
      <label>Drop Time<input type="time" value={sForm.dropTime} onChange={e => setSForm(f => ({ ...f, dropTime: e.target.value }))} /></label>
      <label>Landmark<input value={sForm.landmark} onChange={e => setSForm(f => ({ ...f, landmark: e.target.value }))} /></label>
      <label>Order<input type="number" min="1" value={sForm.stopOrder} onChange={e => setSForm(f => ({ ...f, stopOrder: e.target.value }))} /></label>
      <label>Fee Override (optional)<input type="number" min="0" placeholder="Route default" value={sForm.monthlyFee} onChange={e => setSForm(f => ({ ...f, monthlyFee: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={!selectedRouteId}><Plus size={14} /> Add Stop</button>
    </form>
    <div className="table-scroll">
     <table>
      <thead><tr><th>#</th><th>Stop</th><th>Pickup</th><th>Drop</th><th>Landmark</th><th>Fee</th><th>Actions</th></tr></thead>
      <tbody>{stops.map(s => (
       <tr key={s.id}>
        <td>{s.stopOrder}</td>
        <td><b>{s.stopName}</b></td>
        <td>{s.pickupTime}</td>
        <td>{s.dropTime}</td>
        <td>{s.landmark || '—'}</td>
        <td>{s.monthlyFee !== null ? s.monthlyFee : 'Route default'}</td>
        <td><button className="icon-button danger" aria-label="Delete stop" onClick={() => void api(`/transport/stops/${s.id}`, 'DELETE').then(loadStops)}><Trash2 size={14} /></button></td>
       </tr>
      ))}</tbody>
     </table>
     {!stops.length && <div className="empty">No stops added for this route.</div>}
    </div>
   </section>
  </>
 );
}
