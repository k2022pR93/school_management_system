import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import type { UnifiedNotificationItem } from '../../shared/portal';
import { api } from '../api';
import '../academic/academic.css';

export function PortalNotificationsSection() {
 const [items, setItems] = useState<UnifiedNotificationItem[]>([]);
 const [sourceFilter, setSourceFilter] = useState('');
 const [error, setError] = useState('');

 useEffect(() => {
  api<{ notifications: UnifiedNotificationItem[] }>('/portal/notifications')
   .then(r => setItems(Array.isArray(r?.notifications) ? r.notifications : []))
   .catch(e => setError((e as Error).message));
 }, []);

 const visible = sourceFilter ? items.filter(i => i.source === sourceFilter) : items;

 return (
  <>
   <div className="page-heading">
    <div><h1>School Notifications Inbox</h1><p>All announcements, attendance alerts, homework reminders, exam results, and bus updates in one place.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-tabs" style={{ margin: 0 }}>
     {['', 'Announcement', 'Attendance', 'Homework', 'Exam Result', 'Transport'].map(src => (
      <button key={src || 'all'} className={sourceFilter === src ? 'active' : ''} onClick={() => setSourceFilter(src)}>
       {src || `All (${items.length})`}
      </button>
     ))}
    </div>
   </section>

   <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    {visible.map(n => (
     <section className="panel" key={n.id}>
      <div className="acad-card-head" style={{ marginBottom: 6 }}>
       <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <BellRing size={16} />
        <b>{n.title}</b>
        <span className="badge">{n.source}</span>
        <span className="acad-sub-note" style={{ display: 'inline', margin: 0 }}>{n.studentName}</span>
       </div>
       <span className="muted" style={{ fontSize: 12 }}>{n.createdAt ? new Date(n.createdAt).toLocaleDateString() : ''}</span>
      </div>
      <p style={{ margin: 0 }}>{n.message}</p>
     </section>
    ))}
    {!visible.length && <section className="panel"><div className="empty">No notifications in this category yet.</div></section>}
   </div>
  </>
 );
}
