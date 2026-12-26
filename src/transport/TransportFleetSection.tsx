import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Bus, Copy, Download, FileText, MapPin, Plus, Trash2, UserCheck, Wrench } from 'lucide-react';
import { dateKey, type User } from '../../shared/model';
import {
 docExpiryStatus, DRIVER_STATUSES, MAINTENANCE_TYPES, mapPinUrl, VEHICLE_DOC_TYPES,
 VEHICLE_STATUSES, VEHICLE_TYPES, type TransportDocRow, type TransportDriverRow,
 type TransportMaintenanceRow, type TransportVehicleRow
} from '../../shared/transport';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'vehicles' | 'drivers' | 'documents' | 'maintenance';

function readBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result || ''));
  r.onerror = () => reject(new Error('Failed to read file.'));
  r.readAsDataURL(file);
 });
}

interface MyBus {
 id: string; status: string; monthlyFee: number; routeName: string; routeCode: string;
 stopName: string; pickupTime: string; dropTime: string; vehicleNo: string;
 driverName: string; driverPhone: string; lastLat: number | null; lastLng: number | null; lastGpsAt: string;
}

export function TransportFleetSection({ user }: { user: User }) {
 const isAdmin = user.role === 'admin';
 const [tab, setTab] = useState<Tab>('vehicles');
 const [myBuses, setMyBuses] = useState<MyBus[]>([]);
 const [vehicles, setVehicles] = useState<TransportVehicleRow[]>([]);
 const [drivers, setDrivers] = useState<TransportDriverRow[]>([]);
 const [docs, setDocs] = useState<TransportDocRow[]>([]);
 const [maint, setMaint] = useState<TransportMaintenanceRow[]>([]);
 const [newGpsKey, setNewGpsKey] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [vForm, setVForm] = useState({ vehicleNo: '', vehicleType: 'Bus', model: '', year: '2025', capacity: '35', gpsDeviceId: '', assignedDriverId: '' });
 const [dForm, setDForm] = useState({ name: '', phone: '', licenseNo: '', licenseExpiry: '', emergencyContact: '', address: '' });
 const [docForm, setDocForm] = useState({ vehicleId: '', docType: 'Insurance', docNumber: '', issueDate: dateKey(), expiryDate: dateKey(), notes: '' });
 const [docFile, setDocFile] = useState<File | null>(null);
 const [mForm, setMForm] = useState({ vehicleId: '', serviceDate: dateKey(), maintenanceType: 'Routine Service', description: '', vendor: '', cost: '0', odometerKm: '0', nextServiceDate: '', status: 'Completed' });

 const load = useCallback(async () => {
  setError('');
  try {
   if (!isAdmin) {
    const res = await api<{ assignments: MyBus[] }>('/transport/my');
    setMyBuses(res.assignments);
    return;
   }
   const [vRes, dRes, docRes, mRes] = await Promise.all([
    api<{ vehicles: TransportVehicleRow[] }>('/transport/vehicles'),
    api<{ drivers: TransportDriverRow[] }>('/transport/drivers'),
    api<{ documents: TransportDocRow[] }>('/transport/documents'),
    api<{ records: TransportMaintenanceRow[] }>('/transport/maintenance')
   ]);
   setVehicles(vRes.vehicles); setDrivers(dRes.drivers); setDocs(docRes.documents); setMaint(mRes.records);
  } catch (e) { setError((e as Error).message); }
 }, [isAdmin]);

 useEffect(() => { void load(); }, [load]);

 if (!isAdmin) {
  return (
   <>
    <div className="page-heading"><div><h1>School Transport</h1><p>View your assigned bus route, stop timings, driver details, and latest GPS pin.</p></div></div>
    {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
     {myBuses.map(b => (
      <section className="panel" key={b.id}>
       <div className="acad-card-head">
        <h2><Bus size={17} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />{b.routeName} ({b.routeCode})</h2>
        <span className="badge paid">{b.status}</span>
       </div>
       <div className="acad-grid cols-3">
        <div><small className="muted">Stop</small><div><b>{b.stopName}</b></div></div>
        <div><small className="muted">Pickup / Drop</small><div><b>{b.pickupTime || '—'} / {b.dropTime || '—'}</b></div></div>
        <div><small className="muted">Vehicle</small><div><b>{b.vehicleNo}</b></div></div>
        <div><small className="muted">Driver</small><div><b>{b.driverName}</b> ({b.driverPhone || '—'})</div></div>
        <div><small className="muted">Monthly Fee</small><div><b>{b.monthlyFee}</b></div></div>
        {b.lastLat !== null && b.lastLng !== null && (
         <div><small className="muted">Last GPS Location</small><div><a href={mapPinUrl(b.lastLat, b.lastLng)} target="_blank" rel="noreferrer"><MapPin size={13} /> Open Map Pin</a></div></div>
        )}
       </div>
      </section>
     ))}
     {!myBuses.length && <section className="panel"><div className="empty">No school transport route is currently assigned.</div></section>}
    </div>
   </>
  );
 }

 async function addVehicle(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg(''); setNewGpsKey('');
  try {
   const res = await api<{ vehicle: TransportVehicleRow; gpsApiKey: string }>('/transport/vehicles', 'POST', {
    ...vForm, capacity: Number(vForm.capacity || 30), assignedDriverId: vForm.assignedDriverId || null
   });
   setNewGpsKey(res.gpsApiKey);
   setMsg(`Added vehicle ${res.vehicle.vehicleNo}. Save its GPS API key below.`);
   setVForm({ vehicleNo: '', vehicleType: 'Bus', model: '', year: '2025', capacity: '35', gpsDeviceId: '', assignedDriverId: '' });
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function addDriver(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/transport/drivers', 'POST', dForm);
   setMsg(`Added driver ${dForm.name}.`);
   setDForm({ name: '', phone: '', licenseNo: '', licenseExpiry: '', emergencyContact: '', address: '' });
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function addDoc(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   let payload: Record<string, unknown> = { ...docForm };
   if (docFile) {
    if (docFile.size > 5 * 1024 * 1024) throw new Error('File must be 5 MB or smaller.');
    payload = { ...payload, fileName: docFile.name, mimeType: docFile.type || 'application/octet-stream', contentBase64: await readBase64(docFile) };
   }
   await api('/transport/documents', 'POST', payload);
   setMsg('Vehicle document saved.');
   setDocForm(f => ({ ...f, docNumber: '', notes: '' })); setDocFile(null);
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function addMaint(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/transport/maintenance', 'POST', { ...mForm, cost: Number(mForm.cost || 0), odometerKm: Number(mForm.odometerKm || 0) });
   setMsg('Maintenance record added.');
   setMForm(f => ({ ...f, description: '', vendor: '', cost: '0', odometerKm: '0' }));
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 const dName = (id: string | null) => drivers.find(d => d.id === id)?.name || '—';

 return (
  <>
   <div className="page-heading"><div><h1>Fleet, Drivers &amp; Maintenance</h1><p>Manage school vehicles, drivers, compliance documents, and service history.</p></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'vehicles' ? 'active' : ''} onClick={() => setTab('vehicles')}><Bus size={15} /> Vehicles ({vehicles.length})</button>
    <button className={tab === 'drivers' ? 'active' : ''} onClick={() => setTab('drivers')}><UserCheck size={15} /> Drivers ({drivers.length})</button>
    <button className={tab === 'documents' ? 'active' : ''} onClick={() => setTab('documents')}><FileText size={15} /> Vehicle Documents ({docs.length})</button>
    <button className={tab === 'maintenance' ? 'active' : ''} onClick={() => setTab('maintenance')}><Wrench size={15} /> Maintenance ({maint.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}
   {newGpsKey && (
    <div className="stu-notice" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
     <span><b>GPS Device API Key (copy now):</b> <code className="mono">{newGpsKey}</code></span>
     <button type="button" className="secondary" onClick={() => void navigator.clipboard?.writeText(newGpsKey)}><Copy size={13} /> Copy</button>
    </div>
   )}

   {tab === 'vehicles' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Add Vehicle</h2></div>
      <form className="acad-form" onSubmit={e => void addVehicle(e)}>
       <div className="acad-grid cols-3">
        <label>Vehicle No *<input required placeholder="e.g. DL-01-SC-1234" value={vForm.vehicleNo} onChange={e => setVForm(f => ({ ...f, vehicleNo: e.target.value }))} /></label>
        <label>Type<select value={vForm.vehicleType} onChange={e => setVForm(f => ({ ...f, vehicleType: e.target.value }))}>{VEHICLE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label>Capacity *<input type="number" min="1" required value={vForm.capacity} onChange={e => setVForm(f => ({ ...f, capacity: e.target.value }))} /></label>
        <label>Model<input placeholder="e.g. Tata Starbus" value={vForm.model} onChange={e => setVForm(f => ({ ...f, model: e.target.value }))} /></label>
        <label>GPS Tracker ID<input placeholder="Optional IMEI/ID" value={vForm.gpsDeviceId} onChange={e => setVForm(f => ({ ...f, gpsDeviceId: e.target.value }))} /></label>
        <label>Assigned Driver<select value={vForm.assignedDriverId} onChange={e => setVForm(f => ({ ...f, assignedDriverId: e.target.value }))}><option value="">Unassigned</option>{drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Vehicle</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Vehicle No</th><th>Type / Model</th><th>Capacity</th><th>Driver</th><th>GPS Key</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{vehicles.map(v => (
         <tr key={v.id}>
          <td className="mono"><b>{v.vehicleNo}</b></td>
          <td>{v.vehicleType}{v.model ? ` · ${v.model}` : ''}</td>
          <td>{v.capacity} seats</td>
          <td>{dName(v.assignedDriverId)}</td>
          <td className="mono">{v.gpsKeyPreview || '—'}</td>
          <td>
           <select value={v.status} onChange={e => void api(`/transport/vehicles/${v.id}`, 'PATCH', { status: e.target.value }).then(load)}>
            {VEHICLE_STATUSES.map(s => <option key={s}>{s}</option>)}
           </select>
          </td>
          <td><button className="icon-button danger" aria-label="Delete vehicle" onClick={() => void api(`/transport/vehicles/${v.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
         </tr>
        ))}</tbody>
       </table>
       {!vehicles.length && <div className="empty">No vehicles registered yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'drivers' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Add Driver</h2></div>
      <form className="acad-form" onSubmit={e => void addDriver(e)}>
       <div className="acad-grid cols-3">
        <label>Full Name *<input required value={dForm.name} onChange={e => setDForm(f => ({ ...f, name: e.target.value }))} /></label>
        <label>Phone *<input required value={dForm.phone} onChange={e => setDForm(f => ({ ...f, phone: e.target.value }))} /></label>
        <label>License No *<input required value={dForm.licenseNo} onChange={e => setDForm(f => ({ ...f, licenseNo: e.target.value }))} /></label>
        <label>License Expiry<input type="date" value={dForm.licenseExpiry} onChange={e => setDForm(f => ({ ...f, licenseExpiry: e.target.value }))} /></label>
        <label>Emergency Contact<input value={dForm.emergencyContact} onChange={e => setDForm(f => ({ ...f, emergencyContact: e.target.value }))} /></label>
        <label>Address<input value={dForm.address} onChange={e => setDForm(f => ({ ...f, address: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Driver</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Driver</th><th>Phone</th><th>License No</th><th>Expiry</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{drivers.map(d => (
         <tr key={d.id}>
          <td><b>{d.name}</b><div className="acad-sub-note">{d.address}</div></td>
          <td>{d.phone}</td>
          <td className="mono">{d.licenseNo}</td>
          <td>{d.licenseExpiry ? displayDate(d.licenseExpiry) : '—'}</td>
          <td>
           <select value={d.status} onChange={e => void api(`/transport/drivers/${d.id}`, 'PATCH', { status: e.target.value }).then(load)}>
            {DRIVER_STATUSES.map(s => <option key={s}>{s}</option>)}
           </select>
          </td>
          <td><button className="icon-button danger" aria-label="Delete driver" onClick={() => void api(`/transport/drivers/${d.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
         </tr>
        ))}</tbody>
       </table>
       {!drivers.length && <div className="empty">No drivers added yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'documents' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Add Vehicle Document (RC, Insurance, PUC, Permit)</h2></div>
      <form className="acad-form" onSubmit={e => void addDoc(e)}>
       <div className="acad-grid cols-3">
        <label>Vehicle *<select required value={docForm.vehicleId} onChange={e => setDocForm(f => ({ ...f, vehicleId: e.target.value }))}><option value="">Select vehicle</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.vehicleNo}</option>)}</select></label>
        <label>Document Type<select value={docForm.docType} onChange={e => setDocForm(f => ({ ...f, docType: e.target.value }))}>{VEHICLE_DOC_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label>Document Number<input value={docForm.docNumber} onChange={e => setDocForm(f => ({ ...f, docNumber: e.target.value }))} /></label>
        <label>Issue Date<input type="date" value={docForm.issueDate} onChange={e => setDocForm(f => ({ ...f, issueDate: e.target.value }))} /></label>
        <label>Expiry Date *<input type="date" required value={docForm.expiryDate} onChange={e => setDocForm(f => ({ ...f, expiryDate: e.target.value }))} /></label>
        <label>Attachment (PDF/Image)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e: ChangeEvent<HTMLInputElement>) => setDocFile(e.target.files?.[0] || null)} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Save Document</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Vehicle</th><th>Type</th><th>Number</th><th>Expiry</th><th>Status</th><th>File</th><th>Actions</th></tr></thead>
        <tbody>{docs.map(d => {
         const st = docExpiryStatus(d.expiryDate, dateKey());
         return (
          <tr key={d.id}>
           <td className="mono"><b>{d.vehicleNo}</b></td>
           <td>{d.docType}</td>
           <td className="mono">{d.docNumber || '—'}</td>
           <td>{d.expiryDate ? displayDate(d.expiryDate) : '—'}</td>
           <td><span className={'badge ' + (st === 'Valid' ? 'paid' : st === 'Expiring Soon' ? 'pending' : 'absent')}>{st}</span></td>
           <td>{d.fileName ? <a href={`/api/transport/documents/${d.id}/download`}><Download size={13} /> {d.fileName}</a> : '—'}</td>
           <td><button className="icon-button danger" aria-label="Delete doc" onClick={() => void api(`/transport/documents/${d.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
          </tr>
         );
        })}</tbody>
       </table>
       {!docs.length && <div className="empty">No vehicle documents uploaded yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'maintenance' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Log Maintenance / Service Record</h2></div>
      <form className="acad-form" onSubmit={e => void addMaint(e)}>
       <div className="acad-grid cols-3">
        <label>Vehicle *<select required value={mForm.vehicleId} onChange={e => setMForm(f => ({ ...f, vehicleId: e.target.value }))}><option value="">Select vehicle</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.vehicleNo}</option>)}</select></label>
        <label>Service Date *<input type="date" required value={mForm.serviceDate} onChange={e => setMForm(f => ({ ...f, serviceDate: e.target.value }))} /></label>
        <label>Type<select value={mForm.maintenanceType} onChange={e => setMForm(f => ({ ...f, maintenanceType: e.target.value }))}>{MAINTENANCE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label className="span-2">Description *<input required placeholder="e.g. Oil change & brake pad replacement" value={mForm.description} onChange={e => setMForm(f => ({ ...f, description: e.target.value }))} /></label>
        <label>Vendor<input value={mForm.vendor} onChange={e => setMForm(f => ({ ...f, vendor: e.target.value }))} /></label>
        <label>Cost<input type="number" min="0" step="0.01" value={mForm.cost} onChange={e => setMForm(f => ({ ...f, cost: e.target.value }))} /></label>
        <label>Odometer (km)<input type="number" min="0" value={mForm.odometerKm} onChange={e => setMForm(f => ({ ...f, odometerKm: e.target.value }))} /></label>
        <label>Next Service Date<input type="date" value={mForm.nextServiceDate} onChange={e => setMForm(f => ({ ...f, nextServiceDate: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Service Log</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Vehicle</th><th>Date</th><th>Type</th><th>Description</th><th>Vendor</th><th>Cost</th><th>Odometer</th><th>Next Due</th><th>Actions</th></tr></thead>
        <tbody>{maint.map(m => (
         <tr key={m.id}>
          <td className="mono"><b>{m.vehicleNo}</b></td>
          <td>{displayDate(m.serviceDate)}</td>
          <td><span className="badge">{m.maintenanceType}</span></td>
          <td>{m.description}</td>
          <td>{m.vendor || '—'}</td>
          <td><b>{m.cost}</b></td>
          <td>{m.odometerKm} km</td>
          <td>{m.nextServiceDate ? displayDate(m.nextServiceDate) : '—'}</td>
          <td><button className="icon-button danger" aria-label="Delete log" onClick={() => void api(`/transport/maintenance/${m.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
         </tr>
        ))}</tbody>
       </table>
       {!maint.length && <div className="empty">No maintenance records logged yet.</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
