import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Cake, CalendarDays, Send, Wallet } from 'lucide-react';
import type { Database } from '../../shared/model';
import { formatCurrency } from '../../shared/fees';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'bulk' | 'birthdays' | 'fees' | 'holidays';

interface BirthdayRow { id: string; type: string; name: string; dateOfBirth: string; isToday: boolean; phone: string; email: string; meta: string; }
interface FeeReminderRow { studentId: string; studentName: string; classId: string; parentName: string; phone: string; email: string; pendingAmount: number; pendingItems: number; earliestDue: string; }
interface HolidayRow { id: string; name: string; startDate: string; endDate: string; holidayType: string; description: string; }

export function CommunicationsBulkSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('bulk');
 const [birthdays, setBirthdays] = useState<BirthdayRow[]>([]);
 const [reminders, setReminders] = useState<FeeReminderRow[]>([]);
 const [holidays, setHolidays] = useState<HolidayRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [campaign, setCampaign] = useState({
  channel: 'SMS', category: 'Bulk Campaign', audience: 'All Parents', classId: '', subject: '', message: 'Dear {{name}}, '
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const [bRes, fRes, hRes] = await Promise.all([
    api<{ birthdays: BirthdayRow[] }>('/communications/birthdays'),
    api<{ reminders: FeeReminderRow[] }>('/communications/fee-reminders'),
    api<{ holidays: HolidayRow[] }>('/communications/holidays')
   ]);
   setBirthdays(Array.isArray(bRes?.birthdays) ? bRes.birthdays : []);
   setReminders(Array.isArray(fRes?.reminders) ? fRes.reminders : []);
   setHolidays(Array.isArray(hRes?.holidays) ? hRes.holidays : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function sendBulk(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ sent: number; channel: string; audience: string }>('/communications/bulk', 'POST', campaign);
   setMsg(`Sent ${res.sent} ${res.channel} notification(s) to ${res.audience}.`);
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function quickWish(b: BirthdayRow) {
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/communications/send', 'POST', {
    channel: b.phone ? 'SMS' : 'Email', category: 'Birthday',
    recipientType: b.type, recipientId: b.id, recipientName: b.name,
    destination: b.phone || b.email, subject: 'Happy Birthday!',
    message: `Happy Birthday, ${b.name}! Wishing you a wonderful year ahead from Oakridge Academy.`
   });
   setMsg(`Birthday wish sent to ${b.name}!`);
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function quickFeeReminder(r: FeeReminderRow) {
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/communications/send', 'POST', {
    channel: r.phone ? 'SMS' : 'Email', category: 'Fee Reminder',
    recipientType: 'parent', recipientId: r.studentId, recipientName: r.parentName,
    destination: r.phone || r.email, subject: 'Fee Payment Reminder',
    message: `Dear ${r.parentName}, ${r.studentName} has pending fees of ${formatCurrency(r.pendingAmount)} (${r.pendingItems} item(s), earliest due ${r.earliestDue}).`
   });
   setMsg(`Fee reminder logged for ${r.studentName}.`);
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function broadcastHoliday(h: HolidayRow) {
  setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ sent: number }>('/communications/bulk', 'POST', {
    channel: 'Push', category: 'Holiday', audience: 'All Parents',
    subject: `Holiday Notice: ${h.name}`,
    message: `School will remain closed for ${h.name} from ${h.startDate} to ${h.endDate}.`
   });
   setMsg(`Broadcasted holiday notice "${h.name}" to ${res.sent} parent(s).`);
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Bulk SMS / Email &amp; Automated Alerts</h1><p>Run targeted bulk campaigns, birthday wishes, fee reminders, and holiday broadcasts.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'bulk' ? 'active' : ''} onClick={() => setTab('bulk')}><Send size={15} /> Bulk SMS / Email</button>
    <button className={tab === 'birthdays' ? 'active' : ''} onClick={() => setTab('birthdays')}><Cake size={15} /> Birthday Wishes ({birthdays.length})</button>
    <button className={tab === 'fees' ? 'active' : ''} onClick={() => setTab('fees')}><Wallet size={15} /> Fee Reminders ({reminders.length})</button>
    <button className={tab === 'holidays' ? 'active' : ''} onClick={() => setTab('holidays')}><CalendarDays size={15} /> Holiday Notices ({holidays.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'bulk' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Create Bulk Campaign</h2></div>
     <form className="acad-form" onSubmit={e => void sendBulk(e)}>
      <div className="acad-grid cols-3">
       <label>Channel<select value={campaign.channel} onChange={e => setCampaign(c => ({ ...c, channel: e.target.value }))}><option>SMS</option><option>Email</option><option>WhatsApp</option><option>Push</option></select></label>
       <label>Audience
        <select value={campaign.audience} onChange={e => setCampaign(c => ({ ...c, audience: e.target.value }))}>
         <option>All Parents</option>
         <option>All Students</option>
         <option>All Teachers</option>
         <option>Specific Class</option>
         <option>Pending Fee Parents</option>
        </select>
       </label>
       {campaign.audience === 'Specific Class' && (
        <label>Class<select required value={campaign.classId} onChange={e => setCampaign(c => ({ ...c, classId: e.target.value }))}><option value="">Select class</option>{db.classes.map(cl => <option key={cl.id} value={cl.id}>{className(db, cl.id)}</option>)}</select></label>
       )}
       <label className="span-all">Subject / Title<input placeholder="Required for Email / Push campaigns" value={campaign.subject} onChange={e => setCampaign(c => ({ ...c, subject: e.target.value }))} /></label>
       <label className="span-all">Message * (supports <code>{`{{name}}`}</code> placeholder)<textarea required value={campaign.message} onChange={e => setCampaign(c => ({ ...c, message: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Send size={14} /> Launch Bulk Campaign</button>
     </form>
    </section>
   )}

   {tab === 'birthdays' && (
    <section className="panel table-panel">
     <div className="acad-card-head"><h2>Birthdays This Month</h2></div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Name</th><th>Role</th><th>DOB</th><th>Contact</th><th>Action</th></tr></thead>
       <tbody>{birthdays.map(b => (
        <tr key={`${b.type}-${b.id}`}>
         <td><b>{b.name}</b> {b.isToday && <span className="badge paid">TODAY</span>}</td>
         <td>{b.meta}</td>
         <td>{displayDate(b.dateOfBirth)}</td>
         <td>{b.phone || b.email || '—'}</td>
         <td><button className="primary" disabled={busy} onClick={() => void quickWish(b)}><Cake size={13} /> Send Wish</button></td>
        </tr>
       ))}</tbody>
      </table>
      {!birthdays.length && <div className="empty">No student or staff birthdays found for this month.</div>}
     </div>
    </section>
   )}

   {tab === 'fees' && (
    <section className="panel table-panel">
     <div className="acad-card-head">
      <h2>Pending Fee Reminders</h2>
      <button className="primary" disabled={busy || !reminders.length} onClick={() => void api<{ sent: number }>('/communications/bulk', 'POST', { channel: 'SMS', category: 'Fee Reminder', audience: 'Pending Fee Parents', message: 'Dear {{name}}, this is a friendly reminder regarding pending school fees. Please clear dues at the earliest.' }).then(r => setMsg(`Sent ${r.sent} bulk fee reminders.`)).catch(e => setError((e as Error).message))}><Send size={14} /> Remind All</button>
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Class</th><th>Parent / Contact</th><th>Pending Amount</th><th>Items</th><th>Earliest Due</th><th>Action</th></tr></thead>
       <tbody>{reminders.map(r => (
        <tr key={r.studentId}>
         <td><b>{r.studentName}</b></td>
         <td>{className(db, r.classId)}</td>
         <td>{r.parentName}<div className="acad-sub-note">{r.phone || r.email || '—'}</div></td>
         <td><b style={{ color: '#b42318' }}>{formatCurrency(r.pendingAmount)}</b></td>
         <td>{r.pendingItems}</td>
         <td>{displayDate(r.earliestDue)}</td>
         <td><button className="secondary" disabled={busy} onClick={() => void quickFeeReminder(r)}><Send size={13} /> Remind</button></td>
        </tr>
       ))}</tbody>
      </table>
      {!reminders.length && <div className="empty">No pending fees found across active students!</div>}
     </div>
    </section>
   )}

   {tab === 'holidays' && (
    <section className="panel table-panel">
     <div className="acad-card-head"><h2>School Holidays Broadcast</h2></div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Holiday</th><th>Type</th><th>Dates</th><th>Action</th></tr></thead>
       <tbody>{holidays.map(h => (
        <tr key={h.id}>
         <td><b>{h.name}</b><div className="acad-sub-note">{h.description}</div></td>
         <td><span className="badge">{h.holidayType}</span></td>
         <td>{displayDate(h.startDate)}{h.endDate !== h.startDate ? ` – ${displayDate(h.endDate)}` : ''}</td>
         <td><button className="primary" disabled={busy} onClick={() => void broadcastHoliday(h)}><Send size={13} /> Broadcast Push Notice</button></td>
        </tr>
       ))}</tbody>
      </table>
      {!holidays.length && <div className="empty">No holidays configured under Academic → Calendar &amp; Holidays yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
