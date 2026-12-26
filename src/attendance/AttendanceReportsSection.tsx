import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, BellRing, Download, FileSpreadsheet, FileText, MessageSquare, Send, Settings } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import {
 SMS_CATEGORIES, type AttendanceSettings, type AttendanceStats,
 type MonthlyStaffReportRow, type MonthlyStudentReportRow, type SmsNotificationRow
} from '../../shared/attendance';
import { api } from '../api';
import { className } from '../Dashboard';
import { downloadMonthlyStudentsPdf, exportLowAlertsCsv, exportMonthlyStaffCsv, exportMonthlyStudentsCsv } from './attendanceExport';
import '../academic/academic.css';

type Tab = 'students' | 'staff' | 'alerts';

interface AlertRow {
 studentId: string;
 studentName: string;
 admissionNo: string;
 classId: string;
 parentName: string;
 phone: string;
 email: string;
 stats: AttendanceStats;
}

export function AttendanceReportsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('students');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [loading, setLoading] = useState(false);

 const [month, setMonth] = useState(dateKey().slice(0, 7));
 const [classId, setClassId] = useState('');
 const [staffType, setStaffType] = useState('');

 const [settings, setSettings] = useState<AttendanceSettings>({
  id: 'default', lowAttendanceThreshold: 75, lateCutoffTime: '09:15', halfDayWeight: 0.5, lateCountsPresent: true
 });
 const [studentRows, setStudentRows] = useState<MonthlyStudentReportRow[]>([]);
 const [staffRows, setStaffRows] = useState<MonthlyStaffReportRow[]>([]);
 const [alerts, setAlerts] = useState<AlertRow[]>([]);
 const [alertThreshold, setAlertThreshold] = useState(75);
 const [smsList, setSmsList] = useState<SmsNotificationRow[]>([]);
 const [smsForm, setSmsForm] = useState({ studentId: '', category: 'Absent Alert', message: '' });

 const loadStudents = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const params = new URLSearchParams({ month });
   if (classId) params.set('classId', classId);
   const res = await api<{ month: string; settings: AttendanceSettings; rows: MonthlyStudentReportRow[] }>(`/attendance-mgmt/reports/monthly-students?${params.toString()}`);
   setStudentRows(res.rows); setSettings(res.settings); setAlertThreshold(res.settings.lowAttendanceThreshold);
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [month, classId]);

 const loadStaff = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const params = new URLSearchParams({ month });
   if (staffType) params.set('staffType', staffType);
   const res = await api<{ month: string; settings: AttendanceSettings; rows: MonthlyStaffReportRow[] }>(`/attendance-mgmt/reports/monthly-staff?${params.toString()}`);
   setStaffRows(res.rows); setSettings(res.settings);
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [month, staffType]);

 const loadAlertsAndSms = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const params = new URLSearchParams();
   if (month) params.set('month', month);
   if (classId) params.set('classId', classId);
   const [alRes, smsRes] = await Promise.all([
    api<{ threshold: number; settings: AttendanceSettings; alerts: AlertRow[] }>(`/attendance-mgmt/alerts?${params.toString()}`),
    api<{ notifications: SmsNotificationRow[] }>('/attendance-mgmt/sms')
   ]);
   setAlerts(alRes.alerts); setSettings(alRes.settings); setAlertThreshold(alRes.threshold);
   setSmsList(smsRes.notifications);
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [month, classId]);

 useEffect(() => {
  if (tab === 'students') void loadStudents();
  else if (tab === 'staff') void loadStaff();
  else void loadAlertsAndSms();
 }, [tab, loadStudents, loadStaff, loadAlertsAndSms]);

 async function saveSettings(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   const res = await api<{ settings: AttendanceSettings }>('/attendance-mgmt/settings', 'PUT', settings);
   setSettings(res.settings);
   setMsg('Attendance policy settings updated.');
   await loadAlertsAndSms();
  } catch (err) { setError((err as Error).message); }
 }

 async function notifyOne(a: AlertRow) {
  setError(''); setMsg('');
  try {
   await api('/attendance-mgmt/sms/send', 'POST', {
    studentId: a.studentId,
    recipientName: a.parentName,
    phone: a.phone,
    category: 'Low Attendance',
    message: `Dear ${a.parentName}, ${a.studentName}'s attendance for ${month} is ${a.stats.percentage}% (below the ${alertThreshold}% threshold). Please contact the school.`
   });
   setMsg(`SMS alert recorded for ${a.studentName}'s parent (${a.phone || 'Not on file'}).`);
   await loadAlertsAndSms();
  } catch (err) { setError((err as Error).message); }
 }

 async function notifyAll() {
  if (!alerts.length) return;
  setError(''); setMsg('');
  try {
   const items = alerts.map(a => ({
    studentId: a.studentId,
    recipientName: a.parentName,
    phone: a.phone,
    category: 'Low Attendance',
    message: `Dear ${a.parentName}, ${a.studentName}'s attendance for ${month} is ${a.stats.percentage}% (below ${alertThreshold}%). Please contact the school.`
   }));
   const res = await api<{ sent: number }>('/attendance-mgmt/sms/send', 'POST', { items });
   setMsg(`Recorded ${res.sent} parent SMS notification(s).`);
   await loadAlertsAndSms();
  } catch (err) { setError((err as Error).message); }
 }

 async function sendCustomSms(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  const s = db.students.find(x => x.id === smsForm.studentId);
  try {
   await api('/attendance-mgmt/sms/send', 'POST', {
    studentId: smsForm.studentId || null,
    recipientName: s ? (s.fatherName || s.motherName || 'Parent / Guardian') : 'Parent / Guardian',
    phone: s ? (s.fatherPhone || s.motherPhone || s.phone || '') : '',
    category: smsForm.category,
    message: smsForm.message
   });
   setMsg('Parent SMS notification logged.');
   setSmsForm(f => ({ ...f, message: '' }));
   await loadAlertsAndSms();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Attendance Reports, Alerts &amp; SMS</h1><p>Monthly attendance percentages, low-attendance alerts, and parent SMS notifications.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'students' ? 'active' : ''} onClick={() => setTab('students')}><FileSpreadsheet size={15} /> Monthly Student Report</button>
    <button className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}><FileSpreadsheet size={15} /> Monthly Staff Report</button>
    <button className={tab === 'alerts' ? 'active' : ''} onClick={() => setTab('alerts')}><AlertTriangle size={15} /> Low Alerts &amp; Parent SMS</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'students' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2>Student Monthly Filters</h2>
       <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="secondary" disabled={!studentRows.length} onClick={() => exportMonthlyStudentsCsv(studentRows, month, db)}><Download size={14} /> Export CSV</button>
        <button className="secondary" disabled={!studentRows.length} onClick={() => void downloadMonthlyStudentsPdf(studentRows, month, db, settings.lowAttendanceThreshold)}><FileText size={14} /> Export PDF</button>
       </div>
      </div>
      <div className="acad-grid cols-3">
       <label>Month<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>
       <label>Class
        <select value={classId} onChange={e => setClassId(e.target.value)}>
         <option value="">All classes</option>
         {db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}
        </select>
       </label>
       <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
        <span className="muted">{loading ? 'Loading…' : `${studentRows.length} student(s) · Alert below ${settings.lowAttendanceThreshold}%`}</span>
       </div>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead>
         <tr><th>Student</th><th>Admission No</th><th>Class</th><th>Present</th><th>Absent</th><th>Late</th><th>Half Day</th><th>Total</th><th>Attendance %</th></tr>
        </thead>
        <tbody>
         {studentRows.map(r => {
          const isLow = r.stats.total > 0 && r.stats.percentage < settings.lowAttendanceThreshold;
          return (
           <tr key={r.studentId}>
            <td><b>{r.studentName}</b></td>
            <td className="mono">{r.admissionNo || '—'}</td>
            <td>{className(db, r.classId)}</td>
            <td>{r.stats.present}</td>
            <td>{r.stats.absent}</td>
            <td>{r.stats.late}</td>
            <td>{r.stats.halfDay}</td>
            <td>{r.stats.total}</td>
            <td>
             {r.stats.total > 0
              ? <span className={'badge ' + (isLow ? 'absent' : 'present')}>{r.stats.percentage}%</span>
              : <span className="muted">—</span>}
            </td>
           </tr>
          );
         })}
        </tbody>
       </table>
       {!loading && !studentRows.length && <div className="empty">No student attendance records for this month.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'staff' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2>Staff Monthly Filters</h2>
       <button className="secondary" disabled={!staffRows.length} onClick={() => exportMonthlyStaffCsv(staffRows, month)}><Download size={14} /> Export CSV</button>
      </div>
      <div className="acad-grid cols-3">
       <label>Month<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>
       <label>Staff Category
        <select value={staffType} onChange={e => setStaffType(e.target.value)}>
         <option value="">All Staff</option>
         <option value="Teaching">Teaching Staff</option>
         <option value="Non-Teaching">Non-Teaching Staff</option>
        </select>
       </label>
       <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
        <span className="muted">{loading ? 'Loading…' : `${staffRows.length} staff member(s)`}</span>
       </div>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead>
         <tr><th>Staff Member</th><th>Emp ID</th><th>Type</th><th>Present</th><th>Absent</th><th>Late</th><th>Half Day</th><th>Leave</th><th>Attendance %</th></tr>
        </thead>
        <tbody>
         {staffRows.map(r => (
          <tr key={r.teacherId}>
           <td><b>{r.teacherName}</b><div className="acad-sub-note">{r.designation}</div></td>
           <td className="mono">{r.employeeId || '—'}</td>
           <td><span className="badge">{r.staffType}</span></td>
           <td>{r.stats.present}</td>
           <td>{r.stats.absent}</td>
           <td>{r.stats.late}</td>
           <td>{r.stats.halfDay}</td>
           <td>{r.stats.onLeave}</td>
           <td>
            {r.stats.total > 0
             ? <span className={'badge ' + (r.stats.percentage < settings.lowAttendanceThreshold ? 'absent' : 'present')}>{r.stats.percentage}%</span>
             : <span className="muted">—</span>}
           </td>
          </tr>
         ))}
        </tbody>
       </table>
       {!loading && !staffRows.length && <div className="empty">No staff attendance records for this month.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'alerts' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2><Settings size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Attendance Policy Settings</h2>
      </div>
      <form className="acad-form" onSubmit={e => void saveSettings(e)}>
       <div className="acad-grid cols-3">
        <label>Low Attendance Threshold (%)<input type="number" min="1" max="100" value={settings.lowAttendanceThreshold} onChange={e => setSettings(s => ({ ...s, lowAttendanceThreshold: Number(e.target.value) }))} /></label>
        <label>Late Cutoff Time (HH:MM)<input type="time" value={settings.lateCutoffTime} onChange={e => setSettings(s => ({ ...s, lateCutoffTime: e.target.value }))} /></label>
        <label>Half Day Credit Weight<input type="number" min="0" max="1" step="0.1" value={settings.halfDayWeight} onChange={e => setSettings(s => ({ ...s, halfDayWeight: Number(e.target.value) }))} /></label>
       </div>
       <button className="secondary" style={{ alignSelf: 'flex-start' }}>Save Policy Settings</button>
      </form>
     </section>

     <section className="panel table-panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <div>
        <h2><BellRing size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Low Attendance Alerts (&lt; {alertThreshold}%)</h2>
        <p className="acad-sub-note">Month: {month} · {alerts.length} student(s) below threshold</p>
       </div>
       <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ maxWidth: 160 }} />
        <button className="secondary" disabled={!alerts.length} onClick={() => exportLowAlertsCsv(alerts, alertThreshold, db)}><Download size={14} /> Export CSV</button>
        <button className="primary" disabled={!alerts.length} onClick={() => void notifyAll()}><Send size={14} /> Notify All via SMS</button>
       </div>
      </div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Student</th><th>Class</th><th>Parent / Contact</th><th>Present / Total</th><th>Attendance %</th><th>Action</th></tr></thead>
        <tbody>
         {alerts.map(a => (
          <tr key={a.studentId}>
           <td><b>{a.studentName}</b><div className="acad-sub-note">{a.admissionNo}</div></td>
           <td>{className(db, a.classId)}</td>
           <td>{a.parentName}<div className="acad-sub-note">{a.phone || 'No phone on file'}</div></td>
           <td>{a.stats.effectivePresent} / {a.stats.total}</td>
           <td><span className="badge absent">{a.stats.percentage}%</span></td>
           <td><button className="secondary" onClick={() => void notifyOne(a)}><Send size={13} /> Send SMS</button></td>
          </tr>
         ))}
        </tbody>
       </table>
       {!loading && !alerts.length && <div className="empty">No students are below the {alertThreshold}% threshold for {month}.</div>}
      </div>
     </section>

     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head">
       <h2><MessageSquare size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Send Parent SMS Notification</h2>
      </div>
      <div className="acad-warning" style={{ marginBottom: 12 }}>
       SMS notifications are recorded locally in the database and logged in <code>sms_logs.log</code> with provider <b>Simulated (Log)</b>. Connect an external SMS gateway (Twilio/MSG91) in production to dispatch live texts.
      </div>
      <form className="acad-form" onSubmit={e => void sendCustomSms(e)}>
       <div className="acad-grid cols-3">
        <label>Student *
         <select required value={smsForm.studentId} onChange={e => setSmsForm(f => ({ ...f, studentId: e.target.value }))}>
          <option value="">Select student</option>
          {db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.fatherPhone || s.motherPhone || s.phone || 'No phone'})</option>)}
         </select>
        </label>
        <label>Category
         <select value={smsForm.category} onChange={e => setSmsForm(f => ({ ...f, category: e.target.value }))}>
          {SMS_CATEGORIES.map(c => <option key={c}>{c}</option>)}
         </select>
        </label>
        <label>Message *
         <input required placeholder="e.g. Your child was marked absent today." value={smsForm.message} onChange={e => setSmsForm(f => ({ ...f, message: e.target.value }))} />
        </label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Send size={14} /> Send SMS Notification</button>
      </form>
     </section>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2>Parent SMS Dispatch Log ({smsList.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Student</th><th>Recipient / Phone</th><th>Category</th><th>Message</th><th>Provider</th><th>Status</th><th>Sent By</th></tr></thead>
        <tbody>
         {smsList.map(s => (
          <tr key={s.id}>
           <td><b>{s.studentName || '—'}</b></td>
           <td>{s.recipientName}<div className="acad-sub-note">{s.phone}</div></td>
           <td><span className="badge">{s.category}</span></td>
           <td>{s.message}</td>
           <td>{s.provider}</td>
           <td><span className={'badge ' + s.status.toLowerCase()}>{s.status}</span></td>
           <td>{s.sentBy}</td>
          </tr>
         ))}
        </tbody>
       </table>
       {!smsList.length && <div className="empty">No parent SMS notifications have been sent yet.</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
