import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import { dateKey, type User } from '../shared/model';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const ITEM_CATEGORIES = ['Stationery', 'Uniform', 'Sports Equipment', 'Furniture', 'Computer & Hardware', 'Other'] as const;
const TX_TYPES = ['IN', 'OUT', 'ADJUST', 'DAMAGED'] as const;
const PO_STATUSES = ['Draft', 'Ordered', 'Received', 'Cancelled'] as const;

function str(v: unknown, max = 300): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function posInt(v: unknown, fallback = 0): number { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? n : fallback; }
function posNum(v: unknown, fallback = 0): number { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : fallback; }

export function createInventoryRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  // ── Suppliers ──
  router.get('/suppliers', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM inventory_suppliers ORDER BY name ASC');
    res.json({ suppliers: r.rows });
  }));

  router.post('/suppliers', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 140);
    if (!name) return res.status(400).json({ error: 'Supplier name is required.' });
    const r = await pool.query(
      'INSERT INTO inventory_suppliers (id,name,"contactPerson",phone,email,category,"gstNo",address,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,\'Active\') RETURNING *',
      [randomUUID(), name, str(req.body?.contactPerson, 120), str(req.body?.phone, 40), str(req.body?.email, 140), str(req.body?.category, 60) || 'General', str(req.body?.gstNo, 40), str(req.body?.address, 240)]
    );
    res.status(201).json({ supplier: r.rows[0] });
  }));

  router.delete('/suppliers/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM inventory_suppliers WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Supplier not found.' });
    res.json({ ok: true });
  }));

  // ── Items & Assets ──
  router.get('/items', auth, admin, wrap(async (req, res) => {
    const category = str(req.query.category, 40);
    const q = str(req.query.q, 120).toLowerCase();
    const [iRes, sRes] = await Promise.all([
      category ? pool.query('SELECT * FROM inventory_items WHERE category=$1 ORDER BY name ASC', [category])
        : pool.query('SELECT * FROM inventory_items ORDER BY category ASC, name ASC'),
      pool.query('SELECT id,name FROM inventory_suppliers')
    ]);
    const sMap = new Map(sRes.rows.map(s => [String(s.id), String(s.name)]));
    const items = iRes.rows
      .map(it => ({
        ...it,
        quantity: Number(it.quantity || 0),
        reorderLevel: Number(it.reorderLevel || 5),
        unitPrice: Number(it.unitPrice || 0),
        stockValue: Number((Number(it.quantity || 0) * Number(it.unitPrice || 0)).toFixed(2)),
        supplierName: it.supplierId ? sMap.get(String(it.supplierId)) || '—' : '—',
        isLowStock: Number(it.quantity || 0) <= Number(it.reorderLevel || 5)
      }))
      .filter(it => !q || String(it.name).toLowerCase().includes(q) || String(it.sku).toLowerCase().includes(q));
    res.json({ items });
  }));

  router.post('/items', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 140);
    const category = str(req.body?.category, 40);
    if (!name || !ITEM_CATEGORIES.includes(category as never)) {
      return res.status(400).json({ error: 'Item name and valid category are required.' });
    }
    const r = await pool.query(
      'INSERT INTO inventory_items (id,sku,name,category,unit,quantity,"reorderLevel","unitPrice",location,"supplierId",specs,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,\'Active\') RETURNING *',
      [
        randomUUID(), str(req.body?.sku, 60).toUpperCase(), name, category,
        str(req.body?.unit, 30) || 'pcs', posInt(req.body?.quantity, 0),
        posInt(req.body?.reorderLevel, 5), posNum(req.body?.unitPrice, 0),
        str(req.body?.location, 120), str(req.body?.supplierId, 100) || null,
        str(req.body?.specs, 240)
      ]
    );
    res.status(201).json({ item: r.rows[0] });
  }));

  router.delete('/items/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM inventory_items WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Item not found.' });
    res.json({ ok: true });
  }));

  // ── Stock In / Stock Out ──
  router.get('/transactions', auth, admin, wrap(async (_req, res) => {
    const [tRes, iRes] = await Promise.all([
      pool.query('SELECT * FROM inventory_transactions ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name,category FROM inventory_items')
    ]);
    const iMap = new Map(iRes.rows.map(i => [String(i.id), i]));
    res.json({
      transactions: tRes.rows.map(t => {
        const it = iMap.get(String(t.itemId));
        return { ...t, quantity: Number(t.quantity), itemName: String(it?.name || 'Item'), category: String(it?.category || '') };
      })
    });
  }));

  router.post('/transactions', auth, admin, wrap(async (req, res) => {
    const itemId = str(req.body?.itemId, 100);
    const txType = str(req.body?.txType, 20);
    const quantity = posInt(req.body?.quantity, 0);
    const reason = str(req.body?.reason, 300);
    const referenceNo = str(req.body?.referenceNo, 80);
    const txDate = str(req.body?.txDate, 20) || dateKey();
    if (!itemId || !TX_TYPES.includes(txType as never) || quantity <= 0) {
      return res.status(400).json({ error: 'Item, valid transaction type, and positive quantity are required.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const curRes = await client.query('SELECT quantity FROM inventory_items WHERE id=$1 FOR UPDATE', [itemId]);
      const cur = curRes.rows[0];
      if (!cur) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Item not found.' }); }
      const currentQty = Number(cur.quantity || 0);
      let nextQty = currentQty;
      if (txType === 'IN') nextQty = currentQty + quantity;
      else if (txType === 'OUT' || txType === 'DAMAGED') {
        if (quantity > currentQty) { await client.query('ROLLBACK'); return res.status(409).json({ error: `Insufficient stock (${currentQty} available).` }); }
        nextQty = currentQty - quantity;
      } else {
        nextQty = quantity;
      }
      await client.query('UPDATE inventory_items SET quantity=$1 WHERE id=$2', [nextQty, itemId]);
      const ins = await client.query(
        'INSERT INTO inventory_transactions (id,"itemId","txType",quantity,"referenceNo",reason,"txDate","createdBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
        [randomUUID(), itemId, txType, quantity, referenceNo, reason, txDate, req.user?.email || 'admin']
      );
      await client.query('COMMIT');
      res.status(201).json({ transaction: ins.rows[0], newQuantity: nextQty });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  // ── Purchase Orders ──
  router.get('/purchase-orders', auth, admin, wrap(async (_req, res) => {
    const [pRes, sRes] = await Promise.all([
      pool.query('SELECT * FROM purchase_orders ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name FROM inventory_suppliers')
    ]);
    const sMap = new Map(sRes.rows.map(s => [String(s.id), String(s.name)]));
    res.json({
      orders: pRes.rows.map(p => ({
        ...p,
        quantity: Number(p.quantity),
        unitPrice: Number(p.unitPrice),
        totalAmount: Number(p.totalAmount),
        supplierName: p.supplierId ? sMap.get(String(p.supplierId)) || '—' : '—'
      }))
    });
  }));

  router.post('/purchase-orders', auth, admin, wrap(async (req, res) => {
    const itemId = str(req.body?.itemId, 100) || null;
    const itemName = str(req.body?.itemName, 140);
    const quantity = Math.max(1, posInt(req.body?.quantity, 1));
    const unitPrice = posNum(req.body?.unitPrice, 0);
    const orderDate = str(req.body?.orderDate, 20) || dateKey();
    if (!itemName) return res.status(400).json({ error: 'Item name is required.' });
    const yr = orderDate.slice(0, 4);
    const cnt = await pool.query('SELECT count(*)::int AS c FROM purchase_orders WHERE "poNo" LIKE $1', [`PO-${yr}-%`]);
    const poNo = `PO-${yr}-${String(Number(cnt.rows[0]?.c || 0) + 1).padStart(4, '0')}`;
    const totalAmount = Number((quantity * unitPrice).toFixed(2));
    const r = await pool.query(
      'INSERT INTO purchase_orders (id,"poNo","supplierId","itemId","itemName",quantity,"unitPrice","totalAmount","orderDate","expectedDate",status,notes,"createdBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,\'Ordered\',$11,$12) RETURNING *',
      [randomUUID(), poNo, str(req.body?.supplierId, 100) || null, itemId, itemName, quantity, unitPrice, totalAmount, orderDate, str(req.body?.expectedDate, 20), str(req.body?.notes, 240), req.user?.email || 'admin']
    );
    res.status(201).json({ order: r.rows[0] });
  }));

  router.post('/purchase-orders/:id/receive', auth, admin, wrap(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const pRes = await client.query('SELECT * FROM purchase_orders WHERE id=$1 FOR UPDATE', [req.params.id]);
      const po = pRes.rows[0];
      if (!po) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Purchase order not found.' }); }
      if (po.status === 'Received') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Order already received.' }); }
      const receivedDate = dateKey();
      await client.query('UPDATE purchase_orders SET status=\'Received\',"receivedDate"=$1 WHERE id=$2', [receivedDate, req.params.id]);
      if (po.itemId) {
        await client.query('UPDATE inventory_items SET quantity = quantity + $1 WHERE id=$2', [Number(po.quantity), po.itemId]);
        await client.query(
          'INSERT INTO inventory_transactions (id,"itemId","txType",quantity,"referenceNo",reason,"txDate","createdBy") VALUES ($1,$2,\'IN\',$3,$4,\'Purchase Order received\',$5,$6)',
          [randomUUID(), po.itemId, Number(po.quantity), po.poNo, receivedDate, req.user?.email || 'admin']
        );
      }
      await client.query('COMMIT');
      res.json({ ok: true, poNo: po.poNo });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.patch('/purchase-orders/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    if (!PO_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const r = await pool.query('UPDATE purchase_orders SET status=$1 WHERE id=$2 RETURNING *', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Purchase order not found.' });
    res.json({ order: r.rows[0] });
  }));

  // ── Reports ──
  router.get('/reports', auth, admin, wrap(async (_req, res) => {
    const [iRes, pRes, tRes] = await Promise.all([
      pool.query('SELECT * FROM inventory_items'),
      pool.query('SELECT * FROM purchase_orders'),
      pool.query('SELECT * FROM inventory_transactions ORDER BY "createdAt" DESC LIMIT 50')
    ]);
    const byCategory: Record<string, { items: number; units: number; value: number }> = {};
    let totalValue = 0;
    const lowStock: Record<string, unknown>[] = [];
    for (const it of iRes.rows) {
      const cat = String(it.category);
      const qty = Number(it.quantity || 0);
      const val = qty * Number(it.unitPrice || 0);
      totalValue += val;
      const cur = byCategory[cat] || { items: 0, units: 0, value: 0 };
      cur.items += 1; cur.units += qty; cur.value = Number((cur.value + val).toFixed(2));
      byCategory[cat] = cur;
      if (qty <= Number(it.reorderLevel || 5)) lowStock.push({ ...it, quantity: qty, reorderLevel: Number(it.reorderLevel || 5) });
    }
    const openPoValue = pRes.rows.filter(p => p.status === 'Ordered').reduce((n, p) => n + Number(p.totalAmount || 0), 0);
    res.json({
      totalItems: iRes.rows.length,
      totalValue: Number(totalValue.toFixed(2)),
      lowStockCount: lowStock.length,
      openPoValue: Number(openPoValue.toFixed(2)),
      byCategory,
      lowStock,
      recentTransactions: tRes.rows
    });
  }));

  return router;
}
