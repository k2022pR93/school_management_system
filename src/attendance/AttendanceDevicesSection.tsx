import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Camera, Copy, Fingerprint, Plus, QrCode, ScanLine, Trash2, UploadCloud } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import {
 buildQrPayload, DEVICE_TARGET_TYPES,
 type BiometricDeviceRow, type BiometricLogRow, type QrAttendanceLogRow, type QrSessionRow
} from '../../shared/attendance';
import { qrToSvgMarkup } from '../../shared/qr';
import { api } from '../api';
import { className } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'qr' | 'biometric';

type BarcodeDetectorLike = { detect: (source: ImageBitmapSource) => Promise<{ rawValue?: string }[]> };
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

export function AttendanceDevicesSection({ db, onDataChanged }: { db: Database; onDataChanged: () => Promise<void> }) {
 const [tab, setTab] = useState<Tab>('qr');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 // QR state
 const [sessions, setSessions] = useState<QrSessionRow[]>([]);
 const [qrLogs, setQrLogs] = useState<QrAttendanceLogRow[]>([]);
 const [scanInput, setScanInput] = useState('');
 const [scanSessionToken, setScanSessionToken] = useState('');
 const [scanDate, setScanDate] = useState(dateKey());
 const [sessionClassId, setSessionClassId] = useState(db.classes[0]?.id || '');
 const [sessionHours, setSessionHours] = useState(4);
 const [badgeType, setBadgeType] = useState<'student' | 'staff'>('student');
 const [badgePersonId, setBadgePersonId] = useState('');
 const [cameraActive, setCameraActive] = useState(false);
 const videoRef = useRef<HTMLVideoElement | null>(null);
 const streamRef = useRef<MediaStream | null>(null);
 const timerRef = useRef<number | null>(null);

 // Biometric state
 const [devices, setDevices] = useState<BiometricDeviceRow[]>([]);
 const [bioLogs, setBioLogs] = useState<BiometricLogRow[]>([]);
 const [newApiKey, setNewApiKey] = useState('');
 const [devForm, setDevForm] = useState({ name: '', deviceCode: '', location: '', targetType: 'both' });
 const [punchForm, setPunchForm] = useState({ deviceCode: '', personCode: '', direction: 'IN', date: dateKey(), time: '09:00' });

 const loadQr = useCallback(async () => {
  try {
   const [sRes, lRes] = await Promise.all([
    api<{ sessions: QrSessionRow[] }>('/attendance-mgmt/qr/sessions'),
    api<{ logs: QrAttendanceLogRow[] }>('/attendance-mgmt/qr/logs')
   ]);
   setSessions(sRes.sessions); setQrLogs(lRes.logs);
  } catch (e) { setError((e as Error).message); }
 }, []);

 const loadBio = useCallback(async () => {
  try {
   const [dRes, lRes] = await Promise.all([
    api<{ devices: BiometricDeviceRow[] }>('/attendance-mgmt/biometric/devices'),
    api<{ logs: BiometricLogRow[] }>('/attendance-mgmt/biometric/logs')
   ]);
   setDevices(dRes.devices); setBioLogs(lRes.logs);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => {
  if (tab === 'qr') void loadQr();
  else void loadBio();
 }, [tab, loadQr, loadBio]);

 const stopCamera = useCallback(() => {
  if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; }
  if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
  setCameraActive(false);
 }, []);

 useEffect(() => () => stopCamera(), [stopCamera]);

 const submitQrScan = useCallback(async (payload: string, source: 'QR Scanner' | 'Camera' | 'Manual') => {
  if (!payload.trim()) return;
  setError(''); setMsg('');
  try {
   const res = await api<{ person: { name: string; userType: string }; status: string }>('/attendance-mgmt/qr/scan', 'POST', {
    payload: payload.trim(), sessionToken: scanSessionToken || undefined, date: scanDate, source
   });
   setMsg(`Checked in ${res.person.name} (${res.person.userType}) as ${res.status}.`);
   setScanInput('');
   await loadQr();
   await onDataChanged();
  } catch (e) { setError((e as Error).message); }
 }, [scanSessionToken, scanDate, loadQr, onDataChanged]);

 async function startCamera() {
  const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
   setError('Live camera QR scanning requires a browser with BarcodeDetector support (Chrome/Edge). Use the scanner/manual input box instead.');
   return;
  }
  try {
   const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
   streamRef.current = stream;
   setCameraActive(true);
   window.setTimeout(() => { if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play(); } }, 50);
   const detector = new Ctor({ formats: ['qr_code'] });
   timerRef.current = window.setInterval(async () => {
    if (!videoRef.current || videoRef.current.readyState < 2) return;
    try {
     const hits = await detector.detect(videoRef.current);
     const code = hits[0]?.rawValue;
     if (code) {
      stopCamera();
      await submitQrScan(code, 'Camera');
     }
    } catch { /* ignore frame decode errors */ }
   }, 700);
  } catch (e) { setError('Unable to access camera: ' + (e as Error).message); }
 }

 async function createQrSession(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   const res = await api<{ session: QrSessionRow }>('/attendance-mgmt/qr/sessions', 'POST', {
    classId: sessionClassId, date: scanDate, hoursValid: sessionHours
   });
   setMsg(`Created QR session token: ${res.session.token}`);
   setScanSessionToken(res.session.token);
   await loadQr();
  } catch (err) { setError((err as Error).message); }
 }

 const activeSession = sessions.find(s => s.token === scanSessionToken) || sessions[0];
 const sessionQrSvg = useMemo(() => {
  if (!activeSession) return '';
  try { return qrToSvgMarkup(buildQrPayload('SES', activeSession.token), 5, 2); }
  catch { return ''; }
 }, [activeSession]);

 const badgePerson = badgeType === 'student'
  ? db.students.find(s => s.id === badgePersonId)
  : db.teachers.find(t => t.id === badgePersonId);
 const badgePayload = badgePerson
  ? buildQrPayload(badgeType === 'student' ? 'S' : 'T', badgeType === 'student' ? (badgePerson.admissionNo || badgePerson.id) : (badgePerson.employeeId || badgePerson.id))
  : '';
 const badgeQrSvg = useMemo(() => {
  if (!badgePayload) return '';
  try { return qrToSvgMarkup(badgePayload, 5, 2); }
  catch { return ''; }
 }, [badgePayload]);

 async function registerDevice(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg(''); setNewApiKey('');
  try {
   const res = await api<{ device: BiometricDeviceRow; apiKey: string }>('/attendance-mgmt/biometric/devices', 'POST', devForm);
   setNewApiKey(res.apiKey);
   setMsg(`Registered device "${res.device.name}" (${res.device.deviceCode}). Save the API key shown below!`);
   setDevForm({ name: '', deviceCode: '', location: '', targetType: 'both' });
   await loadBio();
  } catch (err) { setError((err as Error).message); }
 }

 async function sendTestPunch(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   const res = await api<{ processed: number; unmatched: number }>('/attendance-mgmt/biometric/punch', 'POST', punchForm);
   setMsg(`Punch processed: ${res.processed} matched, ${res.unmatched} unmatched.`);
   setPunchForm(f => ({ ...f, personCode: '' }));
   await loadBio();
   if (res.processed > 0) await onDataChanged();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>QR Code &amp; Biometric Attendance</h1><p>Check in students or staff via QR badges, handheld scanners, camera, or biometric device webhooks.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'qr' ? 'active' : ''} onClick={() => { setTab('qr'); stopCamera(); }}><QrCode size={15} /> QR Code Attendance</button>
    <button className={tab === 'biometric' ? 'active' : ''} onClick={() => { setTab('biometric'); stopCamera(); }}><Fingerprint size={15} /> Biometric Integration</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'qr' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2><ScanLine size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />QR Check-In Kiosk</h2>
       <button type="button" className="secondary" onClick={() => cameraActive ? stopCamera() : void startCamera()}>
        <Camera size={14} /> {cameraActive ? 'Stop Camera' : 'Scan with Camera'}
       </button>
      </div>
      {cameraActive && (
       <div style={{ marginBottom: 12, textAlign: 'center' }}>
        <video ref={videoRef} style={{ maxWidth: 320, width: '100%', borderRadius: 10, border: '1px solid var(--line)' }} muted playsInline />
       </div>
      )}
      <form className="acad-form" onSubmit={e => { e.preventDefault(); void submitQrScan(scanInput, 'QR Scanner'); }}>
       <div className="acad-grid cols-3">
        <label className="span-2">Scan QR Code / Enter Admission No, Employee ID, or Email
         <input autoFocus placeholder="e.g. CAMP:S:ADM-2026-0001 or ADM-2026-0001" value={scanInput} onChange={e => setScanInput(e.target.value)} />
        </label>
        <label>Attendance Date<input type="date" value={scanDate} onChange={e => setScanDate(e.target.value)} /></label>
        <label className="span-2">Active Session (optional)
         <select value={scanSessionToken} onChange={e => setScanSessionToken(e.target.value)}>
          <option value="">No session restriction</option>
          {sessions.filter(s => s.active).map(s => <option key={s.id} value={s.token}>{s.token} — {className(db, s.classId)} ({s.date})</option>)}
         </select>
        </label>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
         <button className="primary" style={{ width: '100%' }}><ScanLine size={14} /> Mark Present</button>
        </div>
       </div>
      </form>
     </section>

     <div className="acad-grid cols-2" style={{ marginBottom: 16, gap: 16 }}>
      <section className="panel">
       <div className="acad-card-head"><h2>Daily Class QR Session</h2></div>
       <form className="acad-form" onSubmit={e => void createQrSession(e)}>
        <label>Class<select required value={sessionClassId} onChange={e => setSessionClassId(e.target.value)}>{db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}</select></label>
        <label>Valid Hours<input type="number" min="1" max="24" value={sessionHours} onChange={e => setSessionHours(Number(e.target.value) || 4)} /></label>
        <button className="secondary"><Plus size={14} /> Generate Class Session QR</button>
       </form>
       {activeSession && sessionQrSvg && (
        <div style={{ textAlign: 'center', marginTop: 14, padding: 12, background: '#f8faf8', borderRadius: 10, border: '1px solid var(--line)' }}>
         <div dangerouslySetInnerHTML={{ __html: sessionQrSvg }} />
         <div className="mono" style={{ marginTop: 6 }}><b>{activeSession.token}</b></div>
         <div className="acad-sub-note">{className(db, activeSession.classId)} · {activeSession.date}</div>
        </div>
       )}
      </section>

      <section className="panel">
       <div className="acad-card-head"><h2>Student / Staff QR Badge</h2></div>
       <div className="acad-form">
        <label>Person Type
         <select value={badgeType} onChange={e => { setBadgeType(e.target.value as 'student' | 'staff'); setBadgePersonId(''); }}>
          <option value="student">Student</option>
          <option value="staff">Teacher / Staff</option>
         </select>
        </label>
        <label>Select Person
         <select value={badgePersonId} onChange={e => setBadgePersonId(e.target.value)}>
          <option value="">Choose {badgeType}</option>
          {badgeType === 'student'
           ? db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.admissionNo || s.email})</option>)
           : db.teachers.map(t => <option key={t.id} value={t.id}>{t.name} ({t.employeeId || t.email})</option>)}
         </select>
        </label>
       </div>
       {badgePerson && badgeQrSvg && (
        <div style={{ textAlign: 'center', marginTop: 14, padding: 12, background: '#f8faf8', borderRadius: 10, border: '1px solid var(--line)' }}>
         <div dangerouslySetInnerHTML={{ __html: badgeQrSvg }} />
         <div style={{ marginTop: 6 }}><b>{badgePerson.name}</b></div>
         <div className="mono acad-sub-note">{badgePayload}</div>
         <button type="button" className="secondary" style={{ marginTop: 8 }} onClick={() => void submitQrScan(badgePayload, 'Manual')}>Quick Check-In</button>
        </div>
       )}
      </section>
     </div>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Recent QR Check-In Logs ({qrLogs.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Person</th><th>Type</th><th>Date</th><th>Status</th><th>Source</th><th>Scanned Code</th><th>By</th></tr></thead>
        <tbody>
         {qrLogs.map(l => (
          <tr key={l.id}>
           <td><b>{l.personName || 'Unknown'}</b></td>
           <td><span className="badge">{l.userType}</span></td>
           <td>{l.attendanceDate}</td>
           <td><span className={'badge ' + l.markedStatus.toLowerCase()}>{l.markedStatus}</span></td>
           <td>{l.source}</td>
           <td className="mono">{l.code}</td>
           <td>{l.scannedBy}</td>
          </tr>
         ))}
        </tbody>
       </table>
       {!qrLogs.length && <div className="empty">No QR attendance scans recorded yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'biometric' && (
    <>
     {newApiKey && (
      <div className="stu-notice" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
       <span><b>New Device API Key (copy now, shown once):</b> <code className="mono">{newApiKey}</code></span>
       <button type="button" className="secondary" onClick={() => void navigator.clipboard?.writeText(newApiKey)}><Copy size={13} /> Copy Key</button>
      </div>
     )}

     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2><Fingerprint size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Register Biometric Device</h2></div>
      <form className="acad-form" onSubmit={e => void registerDevice(e)}>
       <div className="acad-grid cols-3">
        <label>Device Name *<input required placeholder="e.g. Main Gate Terminal" value={devForm.name} onChange={e => setDevForm(f => ({ ...f, name: e.target.value }))} /></label>
        <label>Device Code *<input required placeholder="e.g. BIO-GATE-01" value={devForm.deviceCode} onChange={e => setDevForm(f => ({ ...f, deviceCode: e.target.value }))} /></label>
        <label>Location<input placeholder="e.g. Block A Lobby" value={devForm.location} onChange={e => setDevForm(f => ({ ...f, location: e.target.value }))} /></label>
        <label>Target Group
         <select value={devForm.targetType} onChange={e => setDevForm(f => ({ ...f, targetType: e.target.value }))}>
          {DEVICE_TARGET_TYPES.map(t => <option key={t} value={t}>{t === 'both' ? 'Students & Staff' : t === 'student' ? 'Students Only' : 'Staff Only'}</option>)}
         </select>
        </label>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
         <button className="primary"><Plus size={14} /> Add Device &amp; Generate Key</button>
        </div>
       </div>
      </form>
      <div className="acad-warning" style={{ marginTop: 12, marginBottom: 0 }}>
       Webhook endpoint: <code>POST /api/attendance-mgmt/biometric/punch</code> with header <code>x-device-key: &lt;API_KEY&gt;</code> and JSON body <code>{`{"personCode":"ADM-2026-0001","direction":"IN"}`}</code> or <code>{`{"punches":[...]}`}</code>.
      </div>
     </section>

     <section className="panel table-panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Registered Devices ({devices.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Name</th><th>Code</th><th>Location</th><th>Target</th><th>Key Preview</th><th>Status</th><th>Last Sync</th><th>Actions</th></tr></thead>
        <tbody>
         {devices.map(d => (
          <tr key={d.id}>
           <td><b>{d.name}</b></td>
           <td className="mono">{d.deviceCode}</td>
           <td>{d.location || '—'}</td>
           <td><span className="badge">{d.targetType}</span></td>
           <td className="mono">{d.apiKeyPreview}</td>
           <td><span className={'badge ' + d.status.toLowerCase()}>{d.status}</span></td>
           <td>{d.lastSyncAt ? new Date(d.lastSyncAt).toLocaleString() : 'Never'}</td>
           <td>
            <div className="actions">
             <button className="secondary" onClick={() => void api(`/attendance-mgmt/biometric/devices/${d.id}`, 'PATCH', { status: d.status === 'Active' ? 'Inactive' : 'Active' }).then(loadBio)}>
              {d.status === 'Active' ? 'Disable' : 'Enable'}
             </button>
             <button className="icon-button danger" aria-label="Delete device" onClick={() => void api(`/attendance-mgmt/biometric/devices/${d.id}`, 'DELETE').then(loadBio)}>
              <Trash2 size={14} />
             </button>
            </div>
           </td>
          </tr>
         ))}
        </tbody>
       </table>
       {!devices.length && <div className="empty">No biometric terminals registered yet.</div>}
      </div>
     </section>

     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2><UploadCloud size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Simulate / Manual Biometric Punch</h2></div>
      <form className="acad-form" onSubmit={e => void sendTestPunch(e)}>
       <div className="acad-grid cols-3">
        <label>Admission No / Employee ID / Email *<input required placeholder="e.g. ADM-2026-0001 or EMP-2026-0001" value={punchForm.personCode} onChange={e => setPunchForm(f => ({ ...f, personCode: e.target.value }))} /></label>
        <label>Direction<select value={punchForm.direction} onChange={e => setPunchForm(f => ({ ...f, direction: e.target.value }))}><option value="IN">IN (Marks Present / Late)</option><option value="OUT">OUT (Logs Departure)</option></select></label>
        <label>Device (optional)<select value={punchForm.deviceCode} onChange={e => setPunchForm(f => ({ ...f, deviceCode: e.target.value }))}><option value="">Manual</option>{devices.map(d => <option key={d.id} value={d.deviceCode}>{d.name} ({d.deviceCode})</option>)}</select></label>
        <label>Date<input type="date" value={punchForm.date} onChange={e => setPunchForm(f => ({ ...f, date: e.target.value }))} /></label>
        <label>Time (HH:MM)<input type="time" value={punchForm.time} onChange={e => setPunchForm(f => ({ ...f, time: e.target.value }))} /></label>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}><button className="primary" style={{ width: '100%' }}>Record Punch</button></div>
       </div>
      </form>
     </section>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Biometric Punch Logs ({bioLogs.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Device</th><th>Badge / Code</th><th>Matched Person</th><th>Direction</th><th>Date</th><th>Marked Status</th><th>Match</th><th>Note</th></tr></thead>
        <tbody>
         {bioLogs.map(l => (
          <tr key={l.id}>
           <td className="mono">{l.deviceCode || 'MANUAL'}</td>
           <td className="mono">{l.personCode}</td>
           <td>{l.personName ? <><b>{l.personName}</b> <span className="badge">{l.userType}</span></> : <span className="muted">Unmatched</span>}</td>
           <td><span className="badge">{l.direction}</span></td>
           <td>{l.attendanceDate}</td>
           <td>{l.markedStatus ? <span className={'badge ' + l.markedStatus.toLowerCase()}>{l.markedStatus}</span> : '—'}</td>
           <td><span className={'badge ' + l.matchStatus.toLowerCase()}>{l.matchStatus}</span></td>
           <td>{l.note}</td>
          </tr>
         ))}
        </tbody>
       </table>
       {!bioLogs.length && <div className="empty">No biometric punches recorded yet.</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
