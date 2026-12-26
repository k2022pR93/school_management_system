import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Mail, ScrollText, Smartphone } from 'lucide-react';
import { api } from '../api';
import '../academic/academic.css';

type Tab = 'audit' | 'errors' | 'sms' | 'email';

interface AuditRow { id: string; actorEmail: string; actorRole: string; action: string; target: string; details: string; createdAt: string; }
interface MsgLogRow { id: string; category: string; recipientName: string; destination: string; subject: string; message: string; provider: string; status: string; sentBy: string; createdAt: string; }

export function SystemLogsSection({ go }: { go: (p: never) => void }) {
 const [tab, setTab] = useState<Tab>('audit');
 const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
 const [errorBlocks, setErrorBlocks] = useState<string[]>([]);
 const [smsLogs, setSmsLogs] = useState<MsgLogRow[]>([]);
 const [emailLogs, setEmailLogs] = useState<MsgLogRow[]>([]);
 const [error, setError] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const [aRes, eRes, sRes, mRes] = await Promise.all([
    api<{ logs: AuditRow[] }>('/system/audit-logs'),
    api<{ errors: string[] }>('/system/logs/errors'),
    api<{ logs: MsgLogRow[] }>('/system/logs/messages?channel=SMS'),
    api<{ logs: MsgLogRow[] }>('/system/logs/messages?channel=Email')
   ]);
   setAuditLogs(Array.isArray(aRes?.logs) ? aRes.logs : []);
   setErrorBlocks(Array.isArray(eRes?.errors) ? eRes.errors : []);
   setSmsLogs(Array.isArray(sRes?.logs) ? sRes.logs : []);
   setEmailLogs(Array.isArray(mRes?.logs) ? mRes.logs : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 return (
  <>
   <div className="page-heading">
    <div><h1>Audit, Error, SMS &amp; Email Logs</h1><p>Security audit trail, HTTP 4xx/5xx error logs, and outbound messaging logs.</p></div>
    <button className="secondary" onClick={() => go('apiLogs' as never)}>Open Raw API Logs →</button>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}><ScrollText size={15} /> Audit Logs ({auditLogs.length})</button>
    <button className={tab === 'errors' ? 'active' : ''} onClick={() => setTab('errors')}><AlertTriangle size={15} /> Error Logs ({errorBlocks.length})</button>
    <button className={tab === 'sms' ? 'active' : ''} onClick={() => setTab('sms')}><Smartphone size={15} /> SMS Logs ({smsLogs.length})</button>
    <button className={tab === 'email' ? 'active' : ''} onClick={() => setTab('email')}><Mail size={15} /> Email Logs ({emailLogs.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}

   {tab === 'audit' && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Details</th><th>Timestamp</th></tr></thead>
       <tbody>{auditLogs.map(l => (
        <tr key={l.id}>
         <td><span className="badge">{l.action}</span></td>
         <td><b>{l.actorEmail}</b><div className="acad-sub-note">{l.actorRole}</div></td>
         <td className="mono">{l.target}</td>
         <td>{l.details}</td>
         <td>{new Date(l.createdAt).toLocaleString()}</td>
        </tr>
       ))}</tbody>
      </table>
      {!auditLogs.length && <div className="empty">No audit logs yet.</div>}
     </div>
    </section>
   )}

   {tab === 'errors' && (
    <section className="panel">
     <textarea readOnly value={errorBlocks.length ? errorBlocks.join('\n\n================================================================================\n\n') : 'No HTTP error or failed API log entries found in sms_logs.log.'}
      style={{ width: '100%', minHeight: 420, background: '#0b0f0d', color: '#f3f6f4', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12.5, padding: 14, borderRadius: 10, border: '1px solid #26332d' }} />
    </section>
   )}

   {(tab === 'sms' || tab === 'email') && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Category</th><th>Recipient</th><th>Destination</th><th>Message</th><th>Provider</th><th>Status</th><th>Sent At</th></tr></thead>
       <tbody>{(tab === 'sms' ? smsLogs : emailLogs).map(m => (
        <tr key={m.id}>
         <td><span className="badge">{m.category}</span></td>
         <td><b>{m.recipientName}</b></td>
         <td className="mono">{m.destination}</td>
         <td>{m.subject ? <b>{m.subject}: </b> : null}{m.message}</td>
         <td>{m.provider}</td>
         <td><span className={'badge ' + m.status.toLowerCase()}>{m.status}</span></td>
         <td>{new Date(m.createdAt).toLocaleString()}</td>
        </tr>
       ))}</tbody>
      </table>
      {!(tab === 'sms' ? smsLogs : emailLogs).length && <div className="empty">No {tab.toUpperCase()} logs recorded yet.</div>}
     </div>
    </section>
   )}
  </>
 );
}
