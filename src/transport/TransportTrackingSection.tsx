import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BellRing, MapPin, MessageSquare, Navigation, Send } from 'lucide-react';
import {
 BUS_ALERT_CATEGORIES, mapPinUrl,
 type TransportGpsLogRow, type TransportNotificationRow, type TransportRouteRow, type TransportVehicleRow
} from '../../shared/transport';
import { api } from '../api';
import '../academic/academic.css';

type Tab = 'gps' | 'alerts';

export function TransportTrackingSection() {
 const [tab, setTab] = useState<Tab>('gps');
 const [vehicles, setVehicles] = useState<TransportVehicleRow[]>([]);
 const [routes, setRoutes] = useState<TransportRouteRow[]>([]);
 const [gpsLogs, setGpsLogs] = useState<TransportGpsLogRow[]>([]);
 const [notifications, setNotifications] = useState<TransportNotificationRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [gpsForm, setGpsForm] = useState({ vehicleId: '', latitude: '28.6139', longitude: '77.2090', speedKmh: '32', statusNote: 'On route' });
 const [alertForm, setAlertForm] = useState({ routeId: '', category: 'Delayed', message: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const [vRes, rRes, gRes, nRes] = await Promise.all([
    api<{ vehicles: TransportVehicleRow[] }>('/transport/vehicles'),
    api<{ routes: TransportRouteRow[] }>('/transport/routes'),
    api<{ logs: TransportGpsLogRow[] }>('/transport/gps/logs'),
    api<{ notifications: TransportNotificationRow[] }>('/transport/notifications')
   ]);
   setVehicles(vRes.vehicles); setRoutes(rRes.routes); setGpsLogs(gRes.logs); setNotifications(nRes.notifications);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function sendGps(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/transport/gps/update', 'POST', {
    vehicleId: gpsForm.vehicleId,
    latitude: Number(gpsForm.latitude),
    longitude: Number(gpsForm.longitude),
    speedKmh: Number(gpsForm.speedKmh || 0),
    statusNote: gpsForm.statusNote
   });
   setMsg('GPS location updated.');
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function sendAlert(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   const res = await api<{ sent: number }>('/transport/notifications/send', 'POST', alertForm);
   setMsg(`Logged ${res.sent} parent bus notification(s).`);
   setAlertForm(f => ({ ...f, message: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading"><div><h1>GPS Tracking &amp; Parent Bus Alerts</h1><p>Receive live vehicle coordinates via device webhook and broadcast bus alerts to parents.</p></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'gps' ? 'active' : ''} onClick={() => setTab('gps')}><Navigation size={15} /> GPS Tracking ({gpsLogs.length})</button>
    <button className={tab === 'alerts' ? 'active' : ''} onClick={() => setTab('alerts')}><BellRing size={15} /> Parent Bus Notifications ({notifications.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'gps' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Simulate / Push GPS Location</h2></div>
      <div className="acad-warning" style={{ marginBottom: 12 }}>
       Hardware webhook endpoint: <code>POST /api/transport/gps/update</code> with header <code>x-device-key: &lt;VEHICLE_GPS_KEY&gt;</code> and body <code>{`{"latitude":28.6139,"longitude":77.2090,"speedKmh":32}`}</code>.
      </div>
      <form className="acad-form" onSubmit={e => void sendGps(e)}>
       <div className="acad-grid cols-3">
        <label>Vehicle *<select required value={gpsForm.vehicleId} onChange={e => setGpsForm(f => ({ ...f, vehicleId: e.target.value }))}><option value="">Select vehicle</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.vehicleNo} ({v.vehicleType})</option>)}</select></label>
        <label>Latitude *<input type="number" step="0.000001" required value={gpsForm.latitude} onChange={e => setGpsForm(f => ({ ...f, latitude: e.target.value }))} /></label>
        <label>Longitude *<input type="number" step="0.000001" required value={gpsForm.longitude} onChange={e => setGpsForm(f => ({ ...f, longitude: e.target.value }))} /></label>
        <label>Speed (km/h)<input type="number" min="0" value={gpsForm.speedKmh} onChange={e => setGpsForm(f => ({ ...f, speedKmh: e.target.value }))} /></label>
        <label className="span-2">Status Note<input value={gpsForm.statusNote} onChange={e => setGpsForm(f => ({ ...f, statusNote: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><MapPin size={14} /> Update GPS Pin</button>
      </form>
     </section>

     <section className="panel table-panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Latest Vehicle Locations</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Vehicle</th><th>Coordinates</th><th>Speed</th><th>Last Ping</th><th>Map</th></tr></thead>
        <tbody>{vehicles.map(v => (
         <tr key={v.id}>
          <td className="mono"><b>{v.vehicleNo}</b></td>
          <td className="mono">{v.lastLat !== null && v.lastLng !== null ? `${v.lastLat.toFixed(5)}, ${v.lastLng.toFixed(5)}` : 'No GPS data'}</td>
          <td>{v.lastSpeed !== null ? `${v.lastSpeed} km/h` : '—'}</td>
          <td>{v.lastGpsAt ? new Date(v.lastGpsAt).toLocaleString() : '—'}</td>
          <td>{v.lastLat !== null && v.lastLng !== null ? <a href={mapPinUrl(v.lastLat, v.lastLng)} target="_blank" rel="noreferrer"><MapPin size={13} /> Open Map</a> : '—'}</td>
         </tr>
        ))}</tbody>
       </table>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Recent GPS Ping History</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Vehicle</th><th>Coordinates</th><th>Speed</th><th>Note</th><th>Recorded At</th></tr></thead>
        <tbody>{gpsLogs.map(g => (
         <tr key={g.id}>
          <td className="mono">{g.vehicleNo}</td>
          <td className="mono">{g.latitude.toFixed(5)}, {g.longitude.toFixed(5)}</td>
          <td>{g.speedKmh} km/h</td>
          <td>{g.statusNote || '—'}</td>
          <td>{new Date(g.recordedAt).toLocaleString()}</td>
         </tr>
        ))}</tbody>
       </table>
       {!gpsLogs.length && <div className="empty">No GPS logs recorded yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'alerts' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2><MessageSquare size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Broadcast Route Alert to Parents</h2></div>
      <div className="acad-warning" style={{ marginBottom: 12 }}>
       Bus alerts are logged locally with provider <b>Simulated (Log)</b> and recorded in <code>sms_logs.log</code>. Connect an SMS/WhatsApp gateway in production for live delivery.
      </div>
      <form className="acad-form" onSubmit={e => void sendAlert(e)}>
       <div className="acad-grid cols-3">
        <label>Route *<select required value={alertForm.routeId} onChange={e => setAlertForm(f => ({ ...f, routeId: e.target.value }))}><option value="">Select route</option>{routes.map(r => <option key={r.id} value={r.id}>{r.routeName} ({r.routeCode}) — {r.assignedCount || 0} student(s)</option>)}</select></label>
        <label>Alert Type<select value={alertForm.category} onChange={e => setAlertForm(f => ({ ...f, category: e.target.value }))}>{BUS_ALERT_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Message *<input required placeholder="e.g. Bus RT-01 is delayed by 15 mins due to traffic." value={alertForm.message} onChange={e => setAlertForm(f => ({ ...f, message: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Send size={14} /> Send Route Alert</button>
      </form>
     </section>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Bus Notification Log ({notifications.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Student</th><th>Recipient / Phone</th><th>Type</th><th>Message</th><th>Provider</th><th>Status</th><th>Sent By</th></tr></thead>
        <tbody>{notifications.map(n => (
         <tr key={n.id}>
          <td><b>{n.studentName}</b></td>
          <td>{n.recipientName}<div className="acad-sub-note">{n.phone}</div></td>
          <td><span className="badge">{n.category}</span></td>
          <td>{n.message}</td>
          <td>{n.provider}</td>
          <td><span className={'badge ' + n.status.toLowerCase()}>{n.status}</span></td>
          <td>{n.sentBy}</td>
         </tr>
        ))}</tbody>
       </table>
       {!notifications.length && <div className="empty">No bus notifications sent yet.</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
