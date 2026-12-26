import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, ShoppingCart, Trash2, Truck } from 'lucide-react';
import { dateKey } from '../../shared/model';
import { formatCurrency } from '../../shared/fees';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'orders' | 'suppliers';

interface SupplierRow { id: string; name: string; contactPerson: string; phone: string; email: string; category: string; gstNo: string; address: string; status: string; }
interface ItemRow { id: string; name: string; unitPrice: number; }
interface PoRow { id: string; poNo: string; supplierName: string; itemName: string; quantity: number; unitPrice: number; totalAmount: number; orderDate: string; expectedDate: string; receivedDate: string; status: string; }

export function InventoryProcurementSection() {
 const [tab, setTab] = useState<Tab>('orders');
 const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
 const [items, setItems] = useState<ItemRow[]>([]);
 const [orders, setOrders] = useState<PoRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [supForm, setSupForm] = useState({ name: '', contactPerson: '', phone: '', email: '', category: 'Stationery', gstNo: '', address: '' });
 const [poForm, setPoForm] = useState({ supplierId: '', itemId: '', itemName: '', quantity: '10', unitPrice: '0', orderDate: dateKey(), expectedDate: '', notes: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const [sRes, iRes, pRes] = await Promise.all([
    api<{ suppliers: SupplierRow[] }>('/inventory/suppliers'),
    api<{ items: ItemRow[] }>('/inventory/items'),
    api<{ orders: PoRow[] }>('/inventory/purchase-orders')
   ]);
   setSuppliers(Array.isArray(sRes?.suppliers) ? sRes.suppliers : []);
   setItems(Array.isArray(iRes?.items) ? iRes.items : []);
   setOrders(Array.isArray(pRes?.orders) ? pRes.orders : []);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function addSupplier(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/inventory/suppliers', 'POST', supForm);
   setMsg(`Added supplier "${supForm.name}".`);
   setSupForm({ name: '', contactPerson: '', phone: '', email: '', category: 'Stationery', gstNo: '', address: '' });
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function addPo(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   await api('/inventory/purchase-orders', 'POST', {
    ...poForm, quantity: Number(poForm.quantity || 1), unitPrice: Number(poForm.unitPrice || 0)
   });
   setMsg('Purchase order created.');
   setPoForm(f => ({ ...f, itemId: '', itemName: '', notes: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 async function receivePo(po: PoRow) {
  setError(''); setMsg('');
  try {
   await api(`/inventory/purchase-orders/${po.id}/receive`, 'POST', {});
   setMsg(`Received ${po.poNo}. Stock automatically increased by ${po.quantity}!`);
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading"><div><h1>Suppliers &amp; Purchase Orders</h1><p>Manage approved vendors, raise purchase orders, and auto-stock items upon delivery.</p></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}><ShoppingCart size={15} /> Purchase Orders ({orders.length})</button>
    <button className={tab === 'suppliers' ? 'active' : ''} onClick={() => setTab('suppliers')}><Truck size={15} /> Suppliers ({suppliers.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'orders' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Create Purchase Order</h2></div>
      <form className="acad-form" onSubmit={e => void addPo(e)}>
       <div className="acad-grid cols-3">
        <label>Supplier<select value={poForm.supplierId} onChange={e => setPoForm(f => ({ ...f, supplierId: e.target.value }))}><option value="">Select supplier</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Existing Item (optional)
         <select value={poForm.itemId} onChange={e => {
          const it = items.find(x => x.id === e.target.value);
          setPoForm(f => ({ ...f, itemId: e.target.value, itemName: it ? it.name : f.itemName, unitPrice: it ? String(it.unitPrice) : f.unitPrice }));
         }}><option value="">Custom item</option>{items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        </label>
        <label>Item Name *<input required value={poForm.itemName} onChange={e => setPoForm(f => ({ ...f, itemName: e.target.value }))} /></label>
        <label>Quantity *<input type="number" min="1" required value={poForm.quantity} onChange={e => setPoForm(f => ({ ...f, quantity: e.target.value }))} /></label>
        <label>Unit Price *<input type="number" min="0" step="0.01" required value={poForm.unitPrice} onChange={e => setPoForm(f => ({ ...f, unitPrice: e.target.value }))} /></label>
        <label>Expected Delivery<input type="date" value={poForm.expectedDate} onChange={e => setPoForm(f => ({ ...f, expectedDate: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Create Purchase Order</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>PO No</th><th>Supplier</th><th>Item</th><th>Qty × Price</th><th>Total</th><th>Order / Expected</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{orders.map(p => (
         <tr key={p.id}>
          <td className="mono"><b>{p.poNo}</b></td>
          <td>{p.supplierName}</td>
          <td><b>{p.itemName}</b></td>
          <td>{p.quantity} × {formatCurrency(p.unitPrice)}</td>
          <td><b>{formatCurrency(p.totalAmount)}</b></td>
          <td>{displayDate(p.orderDate)}{p.expectedDate ? ` → ${displayDate(p.expectedDate)}` : ''}</td>
          <td><span className={'badge ' + (p.status === 'Received' ? 'paid' : p.status === 'Cancelled' ? 'absent' : 'pending')}>{p.status}</span></td>
          <td>{p.status === 'Ordered' && <button className="primary" onClick={() => void receivePo(p)}><Check size={13} /> Mark Received</button>}</td>
         </tr>
        ))}</tbody>
       </table>
       {!orders.length && <div className="empty">No purchase orders created yet.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'suppliers' && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Add Supplier</h2></div>
      <form className="acad-form" onSubmit={e => void addSupplier(e)}>
       <div className="acad-grid cols-3">
        <label>Company Name *<input required value={supForm.name} onChange={e => setSupForm(f => ({ ...f, name: e.target.value }))} /></label>
        <label>Contact Person<input value={supForm.contactPerson} onChange={e => setSupForm(f => ({ ...f, contactPerson: e.target.value }))} /></label>
        <label>Phone<input value={supForm.phone} onChange={e => setSupForm(f => ({ ...f, phone: e.target.value }))} /></label>
        <label>Email<input type="email" value={supForm.email} onChange={e => setSupForm(f => ({ ...f, email: e.target.value }))} /></label>
        <label>Category<input value={supForm.category} onChange={e => setSupForm(f => ({ ...f, category: e.target.value }))} /></label>
        <label>GST / Tax No<input value={supForm.gstNo} onChange={e => setSupForm(f => ({ ...f, gstNo: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Supplier</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Supplier</th><th>Contact</th><th>Category</th><th>GST No</th><th>Actions</th></tr></thead>
        <tbody>{suppliers.map(s => (
         <tr key={s.id}>
          <td><b>{s.name}</b></td>
          <td>{s.contactPerson || '—'}<div className="acad-sub-note">{s.phone} {s.email}</div></td>
          <td><span className="badge">{s.category}</span></td>
          <td className="mono">{s.gstNo || '—'}</td>
          <td><button className="icon-button danger" aria-label="Delete supplier" onClick={() => void api(`/inventory/suppliers/${s.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
         </tr>
        ))}</tbody>
       </table>
       {!suppliers.length && <div className="empty">No suppliers added yet.</div>}
      </div>
     </section>
    </>
   )}
  </>
 );
}
