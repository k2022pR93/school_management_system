import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Plus, Sun, Trash2 } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey } from '../../shared/model';
import { AUDIENCES, EVENT_TYPES, HOLIDAY_TYPES, inclusiveDayCount, type AcademicEventRow, type SchoolHolidayRow } from '../../shared/academic';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import './academic.css';

type Tab = 'events' | 'holidays';

export function AcademicCalendarSection() {
 const [tab, setTab] = useState<Tab>('events');
 const [year, setYear] = useState(academicYear());
 const [events, setEvents] = useState<AcademicEventRow[]>([]);
 const [holidays, setHolidays] = useState<SchoolHolidayRow[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const [evForm, setEvForm] = useState({ title: '', eventType: 'Event', startDate: dateKey(), endDate: dateKey(), audience: 'Everyone', description: '' });
 const [holForm, setHolForm] = useState({ name: '', holidayType: 'Festival', startDate: dateKey(), endDate: dateKey(), description: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const [e, h] = await Promise.all([
    api<{ events: AcademicEventRow[] }>(`/academic/events?academicYear=${encodeURIComponent(year)}`),
    api<{ holidays: SchoolHolidayRow[] }>(`/academic/holidays?academicYear=${encodeURIComponent(year)}`)
   ]);
   setEvents(e.events); setHolidays(h.holidays);
  } catch (err) { setError((err as Error).message); }
 }, [year]);

 useEffect(() => { void load(); }, [load]);

 async function run(fn: () => Promise<unknown>) {
  setBusy(true); setError('');
  try { await fn(); await load(); }
  catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Calendar &amp; Holidays</h1></div>
    <select className="tch-table-select" value={year} onChange={e => setYear(e.target.value)}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'events' ? 'active' : ''} onClick={() => setTab('events')}><CalendarDays size={15} /> Academic Calendar ({events.length})</button>
    <button className={tab === 'holidays' ? 'active' : ''} onClick={() => setTab('holidays')}><Sun size={15} /> School Holidays ({holidays.length})</button>
   </div>

   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

   {tab === 'events' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Academic Calendar · {year}</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/events', 'POST', { ...evForm, academicYear: year }); setEvForm(f => ({ ...f, title: '', description: '' })); }); }}>
      <div className="acad-grid cols-3">
       <label>Event Title *<input required placeholder="e.g. Half-Yearly Exams" value={evForm.title} onChange={e => setEvForm(f => ({ ...f, title: e.target.value }))} /></label>
       <label>Event Type<select value={evForm.eventType} onChange={e => setEvForm(f => ({ ...f, eventType: e.target.value }))}>{EVENT_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Audience<select value={evForm.audience} onChange={e => setEvForm(f => ({ ...f, audience: e.target.value }))}>{AUDIENCES.map(a => <option key={a}>{a}</option>)}</select></label>
       <label>Start Date *<input type="date" required value={evForm.startDate} onChange={e => setEvForm(f => ({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate }))} /></label>
       <label>End Date *<input type="date" required value={evForm.endDate} onChange={e => setEvForm(f => ({ ...f, endDate: e.target.value }))} /></label>
       <label>Description<input placeholder="Optional details" value={evForm.description} onChange={e => setEvForm(f => ({ ...f, description: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Event</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Event</th><th>Type</th><th>Dates</th><th>Days</th><th>Audience</th><th></th></tr></thead>
       <tbody>{events.map(ev => (
        <tr key={ev.id}>
         <td><b>{ev.title}</b>{ev.description && <span className="acad-sub-note">{ev.description}</span>}</td>
         <td><span className={'badge ' + (ev.eventType === 'Exam' ? 'acad-badge-exam' : 'active')}>{ev.eventType}</span></td>
         <td>{displayDate(ev.startDate)}{ev.endDate !== ev.startDate ? ` – ${displayDate(ev.endDate)}` : ''}</td>
         <td>{inclusiveDayCount(ev.startDate, ev.endDate)}</td>
         <td>{ev.audience}</td>
         <td><button className="icon-button danger" aria-label="Delete event" onClick={() => void run(() => api(`/academic/events/${ev.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!events.length && <div className="empty">No calendar events for {year} yet.</div>}
     </div>
    </section>
   )}

   {tab === 'holidays' && (
    <section className="panel">
     <div className="acad-card-head"><h2>School Holidays · {year}</h2><span className="muted">{holidays.reduce((n, h) => n + inclusiveDayCount(h.startDate, h.endDate), 0)} total holiday days</span></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/academic/holidays', 'POST', { ...holForm, academicYear: year }); setHolForm(f => ({ ...f, name: '', description: '' })); }); }}>
      <div className="acad-grid cols-3">
       <label>Holiday Name *<input required placeholder="e.g. Winter Break" value={holForm.name} onChange={e => setHolForm(f => ({ ...f, name: e.target.value }))} /></label>
       <label>Holiday Type<select value={holForm.holidayType} onChange={e => setHolForm(f => ({ ...f, holidayType: e.target.value }))}>{HOLIDAY_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Description<input placeholder="Optional note" value={holForm.description} onChange={e => setHolForm(f => ({ ...f, description: e.target.value }))} /></label>
       <label>Start Date *<input type="date" required value={holForm.startDate} onChange={e => setHolForm(f => ({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate }))} /></label>
       <label>End Date *<input type="date" required value={holForm.endDate} onChange={e => setHolForm(f => ({ ...f, endDate: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Holiday</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Holiday</th><th>Type</th><th>Dates</th><th>Days</th><th></th></tr></thead>
       <tbody>{holidays.map(h => (
        <tr key={h.id}>
         <td><b>{h.name}</b>{h.description && <span className="acad-sub-note">{h.description}</span>}</td>
         <td><span className="badge acad-badge-break">{h.holidayType}</span></td>
         <td>{displayDate(h.startDate)}{h.endDate !== h.startDate ? ` – ${displayDate(h.endDate)}` : ''}</td>
         <td>{inclusiveDayCount(h.startDate, h.endDate)}</td>
         <td><button className="icon-button danger" aria-label="Delete holiday" onClick={() => void run(() => api(`/academic/holidays/${h.id}`, 'DELETE'))}><Trash2 size={15} /></button></td>
        </tr>
       ))}</tbody>
      </table>
      {!holidays.length && <div className="empty">No school holidays for {year} yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
