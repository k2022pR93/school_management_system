import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Boxes, Plus, Search, Trash2 } from 'lucide-react';
import { dateKey } from '../../shared/model';
import { formatCurrency } from '../../shared/fees';
import { api } from '../api';
import '../academic/academic.css';

const CATEGORIES = ['Stationery', 'Uniform', 'Sports Equipment', 'Furniture', 'Computer & Hardware', 'Other'] as const;

interface SupplierRow { id: string; name: string; }
interface ItemRow {
 id: string; sku: string; name: string; category: string; unit: string; quantity: number;
 reorderLevel: number; unitPrice: number; stockValue: number; location: string;
 supplierId: string | null; supplierName: string; specs: string; isLowStock: boolean;
}

export function InventoryItemsSection() {
 const [items, setItems] = useState<ItemRow[]>([]);
 const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
 const [catFilter, setCatFilter] = useState('');
 const [search, setSearch] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [form, setForm] = useState({
  sku: '', name: '', category: 'Stationery', unit: 'pcs', quantity: '10',
  reorderLevel: '5', unitPrice: '0', location: '', supplierId: '', specs: ''
 });
 const [txItem, setTxItem] = useState<ItemRow | null>(null);
 const [txForm, setTxForm] = useState({ txType: 'IN', quantity: '1', referenceNo: '', reason: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const params = new URLSearchParams();
   if (catFilter) params.set('category', catFilter);
   if (search.trim()) params.set('q', search.trim());
   const qs = params.toString();
   const [iRes, sRes] = await Promise.all([
    api<{ items: ItemRow[] }>(`/inventory/items${qs ? '?' + qs : ''}`),
    api<{ suppliers: SupplierRow[] }>('/inventory/suppliers')
   ]);
   setItems(Array.isArray(iRes?.items) ? iRes.items : []);
   setSuppliers(Array.isArray(sRes?.suppliers) ? sRes.suppliers : []);
  } catch (e) { setError((e as Error).message); }
 }, [catFilter, search]);

 useEffect(() => { void load(); }, [load]);

 async function addItem(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/inventory/items', 'POST', {
    ...form,
    quantity: Number(form.quantity || 0),
    reorderLevel: Number(form.reorderLevel || 5),
    unitPrice: Number(form.unitPrice || 0),
    supplierId: form.supplierId || null
   });
   setMsg(`Added "${form.name}" to inventory.`);
   setForm(f => ({ ...f, sku: '', name: '', location: '', specs: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function submitTx(e: FormEvent) {
  e.preventDefault(); if (!txItem) return;
  setError(''); setMsg('');
  try {
   const res = await api<{ newQuantity: number }>('/inventory/transactions', 'POST', {
    itemId: txItem.id, txType: txForm.txType, quantity: Number(txForm.quantity || 1),
    referenceNo: txForm.referenceNo, reason: txForm.reason, txDate: dateKey()
   });
   setMsg(`Stock updated for ${txItem.name}. New qty: ${res.newQuantity} ${txItem.unit}.`);
   setTxItem(null);
   setTxForm({ txType: 'IN', quantity: '1', referenceNo: '', reason: '' });
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Inventory &amp; Assets</h1><p>Manage stationery, uniforms, sports equipment, school furniture, computer hardware, and stock movements.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={!catFilter ? 'active' : ''} onClick={() => setCatFilter('')}>All Categories</button>
    {CATEGORIES.map(c => <button key={c} className={catFilter === c ? 'active' : ''} onClick={() => setCatFilter(c)}>{c}</button>)}
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head"><h2><Boxes size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Add Inventory Item / Asset</h2></div>
    <form className="acad-form" onSubmit={e => void addItem(e)}>
     <div className="acad-grid cols-3">
      <label>Item Name *<input required placeholder="e.g. A4 Paper Reams" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label>
      <label>Category<select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>SKU / Asset Tag<input placeholder="e.g. STN-101" value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))} /></label>
      <label>Initial Stock Qty<input type="number" min="0" value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} /></label>
      <label>Unit<input placeholder="pcs / set / ream" value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} /></label>
      <label>Unit Price<input type="number" min="0" step="0.01" value={form.unitPrice} onChange={e => setForm(f => ({ ...f, unitPrice: e.target.value }))} /></label>
      <label>Reorder Level<input type="number" min="0" value={form.reorderLevel} onChange={e => setForm(f => ({ ...f, reorderLevel: e.target.value }))} /></label>
      <label>Location / Room<input placeholder="e.g. Store Room A" value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} /></label>
      <label>Supplier<select value={form.supplierId} onChange={e => setForm(f => ({ ...f, supplierId: e.target.value }))}><option value="">Unassigned</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Item</button>
    </form>
   </section>

   {txItem && (
    <section className="panel" style={{ marginBottom: 16 }}>
     <div className="acad-card-head">
      <h2>Stock In / Out — {txItem.name} (Current: {txItem.quantity} {txItem.unit})</h2>
      <button className="secondary" onClick={() => setTxItem(null)}>Cancel</button>
     </div>
     <form className="acad-form" onSubmit={e => void submitTx(e)}>
      <div className="acad-grid cols-4">
       <label>Type<select value={txForm.txType} onChange={e => setTxForm(f => ({ ...f, txType: e.target.value }))}><option value="IN">Stock IN (+)</option><option value="OUT">Stock OUT (-)</option><option value="DAMAGED">Damaged / Write-off (-)</option><option value="ADJUST">Set Exact Qty</option></select></label>
       <label>Quantity *<input type="number" min="1" required value={txForm.quantity} onChange={e => setTxForm(f => ({ ...f, quantity: e.target.value }))} /></label>
       <label>Reference No<input placeholder="e.g. REQ-102" value={txForm.referenceNo} onChange={e => setTxForm(f => ({ ...f, referenceNo: e.target.value }))} /></label>
       <label>Reason<input placeholder="Issued to Lab / Restock" value={txForm.reason} onChange={e => setTxForm(f => ({ ...f, reason: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }}>Update Stock</button>
     </form>
    </section>
   )}

   <section className="panel table-panel">
    <div className="acad-card-head">
     <div className="search-box"><Search size={15} /><input placeholder="Search name or SKU…" value={search} onChange={e => setSearch(e.target.value)} /></div>
     <span className="muted">{items.length} item(s)</span>
    </div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Item / SKU</th><th>Category</th><th>Stock</th><th>Unit Price</th><th>Total Value</th><th>Location</th><th>Supplier</th><th>Actions</th></tr></thead>
      <tbody>{items.map(it => (
       <tr key={it.id}>
        <td><b>{it.name}</b><div className="acad-sub-note mono">{it.sku || '—'}</div></td>
        <td><span className="badge">{it.category}</span></td>
        <td><span className={'badge ' + (it.isLowStock ? 'absent' : 'paid')}>{it.quantity} {it.unit}{it.isLowStock ? ' (Low)' : ''}</span></td>
        <td>{formatCurrency(it.unitPrice)}</td>
        <td><b>{formatCurrency(it.stockValue)}</b></td>
        <td>{it.location || '—'}</td>
        <td>{it.supplierName}</td>
        <td>
         <div className="actions">
          <button className="secondary" onClick={() => { setTxItem(it); setTxForm(f => ({ ...f, txType: 'IN' })); }} title="Stock In"><ArrowDownLeft size={13} /> In</button>
          <button className="secondary" onClick={() => { setTxItem(it); setTxForm(f => ({ ...f, txType: 'OUT' })); }} title="Stock Out"><ArrowUpRight size={13} /> Out</button>
          <button className="icon-button danger" aria-label="Delete item" onClick={() => void api(`/inventory/items/${it.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button>
         </div>
        </td>
       </tr>
      ))}</tbody>
     </table>
     {!items.length && <div className="empty">No inventory items found.</div>}
    </div>
   </section>
  </>
 );
}
