import { useEffect, useMemo, useState } from 'react';
import { Search, ChevronLeft, ChevronRight, RotateCcw, Mail, School, CalendarDays, Calendar, Pencil, Trash2, Eye, IdCard, FileSpreadsheet, FileText } from 'lucide-react';
import type { Database, Row } from '../shared/model';
import { REG_FEE_STATUSES, REGISTRATION_STATUSES, STUDENT_CATEGORIES } from '../shared/studentProfile';
import { className, displayDate, initials } from './Dashboard';
import { exportStudentsExcel, exportStudentsPdf } from './students/studentExport';
import './students.css';
import './students/student-profile.css';

type Filters = {
 search: string; email: string; classId: string; year: string; joined: string;
 category: string; regStatus: string; feeStatus: string;
 page: number; limit: number;
};
const defaults: Filters = { search: '', email: '', classId: '', year: '', joined: '', category: '', regStatus: '', feeStatus: '', page: 1, limit: 10 };

function readFilters(): Filters {
 const params = new URLSearchParams(window.location.search);
 const limit = Number(params.get('limit') || 10), page = Number(params.get('page') || 1);
 return {
  search: params.get('q') || '', email: params.get('email') || '', classId: params.get('class') || '',
  year: params.get('year') || '', joined: params.get('joined') || '',
  category: params.get('category') || '', regStatus: params.get('regStatus') || '', feeStatus: params.get('feeStatus') || '',
  page: Number.isSafeInteger(page) && page > 0 ? page : 1, limit: [10, 20, 50].includes(limit) ? limit : 10
 };
}

function writeFilters(f: Filters) {
 const params = new URLSearchParams();
 if (f.search) params.set('q', f.search);
 if (f.email) params.set('email', f.email);
 if (f.classId) params.set('class', f.classId);
 if (f.year) params.set('year', f.year);
 if (f.joined) params.set('joined', f.joined);
 if (f.category) params.set('category', f.category);
 if (f.regStatus) params.set('regStatus', f.regStatus);
 if (f.feeStatus) params.set('feeStatus', f.feeStatus);
 if (f.page !== 1) params.set('page', String(f.page));
 if (f.limit !== 10) params.set('limit', String(f.limit));
 const query = params.toString();
 window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
}

export function StudentList({
 db,
 admin,
 edit,
 remove,
 viewProfile,
 openIdCard
}: {
 db: Database;
 admin: boolean;
 edit: (r: Row) => void;
 remove: (r: Row) => void;
 viewProfile?: (r: Row) => void;
 openIdCard?: (r: Row) => void;
}) {
 const [filters, setFilters] = useState<Filters>(readFilters);
 const [exportBusy, setExportBusy] = useState(false);

 useEffect(() => { writeFilters(filters); }, [filters]);
 useEffect(() => {
  const onPop = () => { if (window.location.pathname.replace(/\/+$/, '') === '/students') setFilters(readFilters()); };
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
 }, []);

 function update(patch: Partial<Filters>) { setFilters(f => ({ ...f, ...patch, page: patch.page ?? 1 })); }

 const years = useMemo(() => Array.from(new Set(db.students.map(s => (s.joined || '').slice(0, 4)).filter(Boolean))).sort().reverse(), [db.students]);
 const matched = useMemo(() => {
  const q = filters.search.trim().toLowerCase(), email = filters.email.trim().toLowerCase();
  return db.students.filter(s =>
   (!q || [s.name, s.email, s.admissionNo || '', s.phone || '', s.fatherName || '', s.motherName || '', className(db, s.classId), s.joined, s.status, s.registrationStatus || '', s.category || ''].some(v => String(v).toLowerCase().includes(q))) &&
   (!email || s.email.toLowerCase().includes(email)) &&
   (!filters.classId || s.classId === filters.classId) &&
   (!filters.year || s.joined.startsWith(filters.year + '-')) &&
   (!filters.joined || s.joined === filters.joined) &&
   (!filters.category || (s.category || 'General') === filters.category) &&
   (!filters.regStatus || (s.registrationStatus || 'Approved') === filters.regStatus) &&
   (!filters.feeStatus || (s.regFeeStatus || 'Pending') === filters.feeStatus));
 }, [db, filters]);

 const pages = Math.max(1, Math.ceil(matched.length / filters.limit)), current = Math.min(filters.page, pages);
 useEffect(() => { if (filters.page !== current) setFilters(f => ({ ...f, page: current })); }, [filters.page, current]);
 const start = (current - 1) * filters.limit, visible = matched.slice(start, start + filters.limit);
 const hasFilters = !!(filters.search || filters.email || filters.classId || filters.year || filters.joined || filters.category || filters.regStatus || filters.feeStatus);

 async function handlePdf() {
  if (!matched.length) return;
  setExportBusy(true);
  try { await exportStudentsPdf(matched, db); } finally { setExportBusy(false); }
 }

 return (
  <section className="panel table-panel student-list">
   <div className="student-filters">
    <div className="student-search">
     <div className="search-box">
      <Search size={18} />
      <input aria-label="Search students" placeholder="Search name, admission no, email, phone, parent…" value={filters.search} onChange={e => update({ search: e.target.value })} />
     </div>
     <div className="heading-actions">
      <button type="button" className="secondary" disabled={!matched.length} onClick={() => exportStudentsExcel(matched, db)}><FileSpreadsheet size={15} /> Export Excel</button>
      <button type="button" className="secondary" disabled={!matched.length || exportBusy} onClick={() => void handlePdf()}><FileText size={15} /> {exportBusy ? 'Exporting…' : 'Export PDF'}</button>
      <span className="muted" style={{ alignSelf: 'center' }}>{matched.length} records</span>
     </div>
    </div>

    <div className="filter-grid">
     <label>Email<div className="filter-input"><Mail size={16} /><input type="email" placeholder="Filter by email" value={filters.email} onChange={e => update({ email: e.target.value })} /></div></label>
     <label>Class<div className="filter-input"><School size={16} /><select value={filters.classId} onChange={e => update({ classId: e.target.value })}><option value="">All classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></div></label>
     <label>Joined year<div className="filter-input"><Calendar size={16} /><select value={filters.year} onChange={e => update({ year: e.target.value, joined: '' })}><option value="">All years</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select></div></label>
     <label>Joined date<div className="filter-input"><CalendarDays size={16} /><input type="date" value={filters.joined} onChange={e => update({ joined: e.target.value, year: e.target.value ? e.target.value.slice(0, 4) : '' })} /></div></label>
    </div>

    <div className="stu-extra-filters">
     <label>Category<select value={filters.category} onChange={e => update({ category: e.target.value })}><option value="">All categories</option>{STUDENT_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
     <label>Registration Status<select value={filters.regStatus} onChange={e => update({ regStatus: e.target.value })}><option value="">All reg. statuses</option>{REGISTRATION_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
     <label>Fee Status<select value={filters.feeStatus} onChange={e => update({ feeStatus: e.target.value })}><option value="">All fee statuses</option>{REG_FEE_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
    </div>

    {hasFilters && <button className="clear-filters" onClick={() => setFilters({ ...defaults, limit: filters.limit })}><RotateCcw size={14} /> Clear filters</button>}
   </div>

   <div className="table-scroll">
    <table>
     <thead>
      <tr>
       <th>Full name</th>
       <th>Adm No</th>
       <th>Email</th>
       <th>Class</th>
       <th>Category</th>
       <th>Joined</th>
       <th>Reg. Status</th>
       <th>Status</th>
       {admin && <th>Actions</th>}
      </tr>
     </thead>
     <tbody>
      {visible.map((r, i) => {
       const regStatus = r.registrationStatus || 'Approved';
       const photoUrl = r.photoDocId ? `/api/students/${r.id}/documents/${r.photoDocId}` : '';
       return (
        <tr key={r.id}>
         <td>
          <div className="person">
           {photoUrl ? <img className="stu-row-photo" src={photoUrl} alt={r.name} /> : <span className={'avatar a' + ((start + i) % 5)}>{initials(r.name)}</span>}
           <b>{r.name}</b>
          </div>
         </td>
         <td className="mono">{r.admissionNo || '—'}</td>
         <td>{r.email}</td>
         <td>{className(db, r.classId)}</td>
         <td><span className="badge">{r.category || 'General'}</span></td>
         <td>{displayDate(r.joined)}</td>
         <td><span className={'badge reg-' + regStatus.toLowerCase().replace(/[^a-z]/g, '')}>{regStatus}</span></td>
         <td><span className={'badge ' + r.status.toLowerCase()}>{r.status}</span></td>
         {admin && (
          <td>
           <div className="actions">
            {viewProfile && <button className="icon-button" aria-label={'View profile for ' + r.name} onClick={() => viewProfile(r)}><Eye size={16} /></button>}
            {openIdCard && <button className="icon-button" aria-label={'ID Card for ' + r.name} onClick={() => openIdCard(r)}><IdCard size={16} /></button>}
            <button className="icon-button" aria-label={'Edit ' + r.name} onClick={() => edit(r)}><Pencil size={16} /></button>
            <button className="icon-button danger" aria-label={'Delete ' + r.name} onClick={() => remove(r)}><Trash2 size={16} /></button>
           </div>
          </td>
         )}
        </tr>
       );
      })}
     </tbody>
    </table>
    {!visible.length && <div className="empty">No students match your filters.</div>}
   </div>

   <div className="pagination">
    <span className="muted">{matched.length ? start + 1 : 0}–{Math.min(start + filters.limit, matched.length)} of {matched.length}</span>
    <label className="page-size">Rows per page<select value={filters.limit} onChange={e => update({ limit: Number(e.target.value) })}>{[10, 20, 50].map(n => <option key={n}>{n}</option>)}</select></label>
    <div className="page-controls">
     <button className="page-button" disabled={current <= 1} aria-label="Previous page" onClick={() => update({ page: current - 1 })}><ChevronLeft size={17} /></button>
     <span>Page {current} of {pages}</span>
     <button className="page-button" disabled={current >= pages} aria-label="Next page" onClick={() => update({ page: current + 1 })}><ChevronRight size={17} /></button>
    </div>
   </div>
  </section>
 );
}
