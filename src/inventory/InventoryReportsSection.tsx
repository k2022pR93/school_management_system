import { useEffect, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { formatCurrency } from '../../shared/fees';
import { api } from '../api';
import '../academic/academic.css';

interface InvReport {
 totalItems: number; totalValue: number; lowStockCount: number; openPoValue: number;
 byCategory: Record<string, { items: number; units: number; value: number }>;
 lowStock: { id: string; sku: string; name: string; category: string; quantity: number; reorderLevel: number }[];
}

export function InventoryReportsSection() {
 const [data, setData] = useState<InvReport | null>(null);
 const [error, setError] = useState('');

 useEffect(() => {
  api<InvReport>('/inventory/reports').then(setData).catch(e => setError((e as Error).message));
 }, []);

 function exportCsv() {
  if (!data) return;
  const rows = [
   ['Category', 'Item Count', 'Total Units', 'Stock Value'],
   ...Object.entries(data.byCategory).map(([cat, info]) => [cat, info.items, info.units, info.value])
  ];
  const csv = '\uFEFF' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'inventory-report.csv';
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Inventory Reports</h1><p>Stock valuation by category, low-stock alerts, and open purchase order value.</p></div>
    <button className="secondary" disabled={!data} onClick={exportCsv}><Download size={14} /> Export CSV</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {!data ? <section className="panel muted">Loading report…</section> : (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-grid cols-4" style={{ gap: 10 }}>
       <div className="badge" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Total SKUs</span><b>{data.totalItems}</b></div>
       <div className="badge paid" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Total Stock Value</span><b>{formatCurrency(data.totalValue)}</b></div>
       <div className="badge absent" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Low Stock Items</span><b>{data.lowStockCount}</b></div>
       <div className="badge pending" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px' }}><span>Open PO Value</span><b>{formatCurrency(data.openPoValue)}</b></div>
      </div>
     </section>

     <section className="panel table-panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Category-wise Valuation</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Category</th><th>Items</th><th>Total Units</th><th>Valuation</th></tr></thead>
        <tbody>{Object.entries(data.byCategory).map(([cat, info]) => (
         <tr key={cat}><td><b>{cat}</b></td><td>{info.items}</td><td>{info.units}</td><td><b>{formatCurrency(info.value)}</b></td></tr>
        ))}</tbody>
       </table>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="acad-card-head"><h2><AlertTriangle size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Low Stock Alerts ({data.lowStock.length})</h2></div>
      <div className="table-scroll">
       <table>
        <thead><tr><th>Item</th><th>SKU</th><th>Category</th><th>Current Qty</th><th>Reorder Level</th></tr></thead>
        <tbody>{data.lowStock.map(l => (
         <tr key={l.id}><td><b>{l.name}</b></td><td className="mono">{l.sku || '—'}</td><td>{l.category}</td><td><span className="badge absent">{l.quantity}</span></td><td>{l.reorderLevel}</td></tr>
        ))}</tbody>
       </table>
       {!data.lowStock.length && <div className="empty">All items are above their reorder levels!</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
