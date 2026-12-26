import { useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { api } from '../api';
import '../academic/academic.css';

interface AdmissionReport {
 total: number; converted: number; waitlisted: number; approved: number;
 conversionRate: number; feeCollected: number; feePending: number;
 byStatus: Record<string, number>; bySource: Record<string, number>; byClass: Record<string, number>;
}

export function AdmissionsReportsSection() {
 const [data, setData] = useState<AdmissionReport | null>(null);
 const [error, setError] = useState('');

 useEffect(() => {
  api<AdmissionReport>('/admissions/reports').then(setData).catch(e => setError((e as Error).message));
 }, []);

 function exportCsv() {
  if (!data) return;
  const rows = [
   ['Metric', 'Count'],
   ['Total Enquiries', data.total],
   ['Converted to Students', data.converted],
   ['Approved', data.approved],
   ['Waitlisted', data.waitlisted],
   ['Conversion Rate %', data.conversionRate],
   ['Fees Collected', data.feeCollected],
   ['Fees Pending', data.feePending],
   ...Object.entries(data.byStatus).map(([k, v]) => [`Stage: ${k}`, v]),
   ...Object.entries(data.bySource).map(([k, v]) => [`Source: ${k}`, v])
  ];
  const csv = '\uFEFF' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'admission-report.csv';
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Admission Reports &amp; Funnel</h1><p>Enquiry conversion rate, pipeline stages, lead sources, and admission fee totals.</p></div>
    <button className="secondary" disabled={!data} onClick={exportCsv}><Download size={14} /> Export CSV</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {!data ? <section className="panel muted">Loading report…</section> : (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-grid cols-4" style={{ gap: 10 }}>
       <div className="badge" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Total Enquiries</span><b>{data.total}</b></div>
       <div className="badge paid" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Conversion Rate</span><b>{data.conversionRate}%</b></div>
       <div className="badge active" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Fees Collected</span><b>{data.feeCollected}</b></div>
       <div className="badge pending" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Fees Pending</span><b>{data.feePending}</b></div>
      </div>
     </section>
     <div className="acad-grid cols-3" style={{ gap: 16 }}>
      {[
       { title: 'Pipeline by Stage', map: data.byStatus },
       { title: 'Leads by Source', map: data.bySource },
       { title: 'Demand by Class', map: data.byClass }
      ].map(group => {
       const max = Math.max(1, ...Object.values(group.map));
       return (
        <section className="panel" key={group.title}>
         <div className="acad-card-head"><h2><BarChart3 size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />{group.title}</h2></div>
         <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {Object.entries(group.map).map(([k, v]) => (
           <div key={k} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 32px', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13 }}>{k}</span>
            <div className="acad-progress-track"><div className="acad-progress-fill" style={{ width: `${Math.round((v / max) * 100)}%` }} /></div>
            <b style={{ textAlign: 'right' }}>{v}</b>
           </div>
          ))}
          {!Object.keys(group.map).length && <span className="muted">No data yet.</span>}
         </div>
        </section>
       );
      })}
     </div>
    </>
   )}
  </>
 );
}
