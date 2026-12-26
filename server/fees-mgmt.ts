import { randomUUID } from 'node:crypto';
import express, { type Request, type Response, type NextFunction, type Router } from 'express';
import { academicYear as currentAcademicYear, dateKey, type User } from '../shared/model';
import {
  computeNetPayment,
  daysOverdueFrom,
  DISCOUNT_TYPES,
  FEE_PAYMENT_MODES,
  FINE_STATUSES,
  formatReceiptNo
} from '../shared/fees';
import { pool } from './db';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
type Middleware = (req: Request, res: Response, next: NextFunction) => void;
type PoolClientLike = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> };

const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(val: unknown, max = 500): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function posNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : 0;
}

function validDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

async function nextReceiptNo(client: PoolClientLike, paidDate: string): Promise<string> {
  const year = validDate(paidDate) ? paidDate.slice(0, 4) : String(new Date().getFullYear());
  const res = await client.query(
    `INSERT INTO fee_receipt_counters (year, seq) VALUES ($1, 1)
     ON CONFLICT (year) DO UPDATE SET seq = fee_receipt_counters.seq + 1
     RETURNING seq`,
    [year]
  );
  return formatReceiptNo(year, Number(res.rows[0].seq));
}

function mapPayment(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    receiptNo: String(r.receiptNo),
    studentId: String(r.studentId),
    feeId: r.feeId ? String(r.feeId) : null,
    installmentId: r.installmentId ? String(r.installmentId) : null,
    fineId: r.fineId ? String(r.fineId) : null,
    academicYear: String(r.academicYear),
    description: String(r.description),
    amount: Number(r.amount || 0),
    discountAmount: Number(r.discountAmount || 0),
    fineAmount: Number(r.fineAmount || 0),
    netAmount: Number(r.netAmount || 0),
    paymentMode: String(r.paymentMode),
    referenceNo: String(r.referenceNo || ''),
    chequeNo: String(r.chequeNo || ''),
    bankName: String(r.bankName || ''),
    paidDate: String(r.paidDate),
    receivedBy: String(r.receivedBy || ''),
    notes: String(r.notes || ''),
    status: String(r.status),
    createdAt: new Date(String(r.createdAt)).toISOString()
  };
}

function mapFine(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    studentId: String(r.studentId),
    feeId: r.feeId ? String(r.feeId) : null,
    academicYear: String(r.academicYear),
    reason: String(r.reason),
    amount: Number(r.amount || 0),
    appliedDate: String(r.appliedDate),
    status: String(r.status),
    paidDate: String(r.paidDate || ''),
    paymentMode: String(r.paymentMode || ''),
    receiptNo: String(r.receiptNo || '')
  };
}

function mapDiscount(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    studentId: String(r.studentId),
    academicYear: String(r.academicYear),
    title: String(r.title),
    discountType: String(r.discountType),
    value: Number(r.value || 0),
    reason: String(r.reason || ''),
    status: String(r.status),
    approvedBy: String(r.approvedBy || '')
  };
}

function mapInstallment(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    studentId: String(r.studentId),
    academicYear: String(r.academicYear),
    structureId: r.structureId ? String(r.structureId) : null,
    title: String(r.title),
    installmentNo: Number(r.installmentNo || 1),
    amount: Number(r.amount || 0),
    dueDate: String(r.dueDate),
    status: String(r.status),
    paidDate: String(r.paidDate || ''),
    paymentMode: String(r.paymentMode || ''),
    receiptNo: String(r.receiptNo || '')
  };
}

function mapRefund(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    paymentId: String(r.paymentId),
    studentId: String(r.studentId),
    receiptNo: String(r.receiptNo),
    amount: Number(r.amount || 0),
    refundDate: String(r.refundDate),
    refundMode: String(r.refundMode),
    referenceNo: String(r.referenceNo || ''),
    reason: String(r.reason || ''),
    status: String(r.status),
    processedBy: String(r.processedBy || ''),
    createdAt: new Date(String(r.createdAt)).toISOString()
  };
}

export function createFeesMgmtRouter(auth: Middleware, admin: Middleware): Router {
  const router = express.Router();

  // ── Student-wise / Bulk Class Fee Assignment ──
  router.post('/assign', auth, admin, wrap(async (req, res) => {
    const structureId = str(req.body?.structureId, 100);
    const studentId = str(req.body?.studentId, 100);
    if (!structureId) return res.status(400).json({ error: 'Select a fee structure item.' });

    const sRes = await pool.query('SELECT * FROM fee_structures WHERE id=$1', [structureId]);
    const st = sRes.rows[0];
    if (!st) return res.status(404).json({ error: 'Fee structure item not found.' });

    const targets = studentId
      ? (await pool.query('SELECT id FROM students WHERE id=$1', [studentId])).rows
      : (await pool.query('SELECT id FROM students WHERE "classId"=$1 AND status=\'Active\'', [st.classId])).rows;

    if (!targets.length) return res.status(400).json({ error: 'No matching active students found.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let assigned = 0, skipped = 0;
      for (const row of targets) {
        const exists = await client.query('SELECT 1 FROM fees WHERE "studentId"=$1 AND "structureId"=$2 LIMIT 1', [row.id, structureId]);
        if (exists.rowCount) { skipped++; continue; }
        await client.query(
          'INSERT INTO fees (id,"studentId","classId","academicYear","structureId",description,amount,status,date) VALUES ($1,$2,$3,$4,$5,$6,$7,\'Pending\',$8)',
          [randomUUID(), row.id, st.classId, st.academicYear, structureId, st.description, st.amount, st.date]
        );
        assigned++;
      }
      await client.query('COMMIT');
      res.status(201).json({ assigned, skipped });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  // ── Payments & Receipts (Cash / Online / Cheque / UPI / Card) ──
  router.get('/payments', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.query.studentId, 100);
    const date = str(req.query.date, 20);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (studentId) { values.push(studentId); clauses.push(`"studentId"=$${values.length}`); }
    if (date) { values.push(date); clauses.push(`"paidDate"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM fee_payments ${where} ORDER BY "paidDate" DESC, "createdAt" DESC LIMIT 300`, values);
    res.json({ payments: result.rows.map(mapPayment) });
  }));

  router.post('/payments', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.body?.studentId, 100);
    const feeId = str(req.body?.feeId, 100) || null;
    const installmentId = str(req.body?.installmentId, 100) || null;
    const fineId = str(req.body?.fineId, 100) || null;
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const description = str(req.body?.description, 200);
    const amount = posNum(req.body?.amount);
    const discountAmount = posNum(req.body?.discountAmount);
    const fineAmount = posNum(req.body?.fineAmount);
    const paymentMode = str(req.body?.paymentMode, 20);
    const referenceNo = str(req.body?.referenceNo, 100);
    const chequeNo = str(req.body?.chequeNo, 60);
    const bankName = str(req.body?.bankName, 120);
    const paidDate = str(req.body?.paidDate, 20) || dateKey();
    const notes = str(req.body?.notes, 400);

    if (!studentId || !description || amount <= 0) return res.status(400).json({ error: 'Student, description, and positive amount are required.' });
    if (!FEE_PAYMENT_MODES.includes(paymentMode as never)) return res.status(400).json({ error: 'Select a valid payment mode.' });
    if (!validDate(paidDate)) return res.status(400).json({ error: 'Paid date must be YYYY-MM-DD.' });
    if (paymentMode === 'Cheque' && !chequeNo) return res.status(400).json({ error: 'Enter the cheque number for cheque payments.' });

    const netAmount = computeNetPayment(amount, discountAmount, fineAmount);
    const actor = req.user?.email || req.user?.name || 'admin';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const receiptNo = await nextReceiptNo(client, paidDate);
      const inserted = await client.query(
        `INSERT INTO fee_payments (
          id,"receiptNo","studentId","feeId","installmentId","fineId","academicYear",description,
          amount,"discountAmount","fineAmount","netAmount","paymentMode","referenceNo","chequeNo",
          "bankName","paidDate","receivedBy",notes,status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'Completed')
        RETURNING *`,
        [
          randomUUID(), receiptNo, studentId, feeId, installmentId, fineId, ay, description,
          amount, discountAmount, fineAmount, netAmount, paymentMode, referenceNo, chequeNo,
          bankName, paidDate, actor, notes
        ]
      );
      if (feeId) await client.query('UPDATE fees SET status=\'Paid\' WHERE id=$1', [feeId]);
      if (installmentId) await client.query('UPDATE fee_installments SET status=\'Paid\',"paidDate"=$1,"paymentMode"=$2,"receiptNo"=$3 WHERE id=$4', [paidDate, paymentMode, receiptNo, installmentId]);
      if (fineId) await client.query('UPDATE fee_fines SET status=\'Paid\',"paidDate"=$1,"paymentMode"=$2,"receiptNo"=$3 WHERE id=$4', [paidDate, paymentMode, receiptNo, fineId]);
      await client.query('COMMIT');
      res.status(201).json({ payment: mapPayment(inserted.rows[0]) });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  // ── Installment Management ──
  router.get('/installments', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.query.studentId, 100);
    const result = studentId
      ? await pool.query('SELECT * FROM fee_installments WHERE "studentId"=$1 ORDER BY "dueDate","installmentNo"', [studentId])
      : await pool.query('SELECT * FROM fee_installments ORDER BY "dueDate" ASC, "installmentNo" ASC LIMIT 300');
    res.json({ installments: result.rows.map(mapInstallment) });
  }));

  router.post('/installments/generate', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.body?.studentId, 100);
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const structureId = str(req.body?.structureId, 100) || null;
    const title = str(req.body?.title, 120) || 'Tuition Installment';
    const totalAmount = posNum(req.body?.totalAmount);
    const count = Math.max(2, Math.min(12, Math.round(Number(req.body?.count) || 3)));
    const firstDueDate = str(req.body?.firstDueDate, 20) || dateKey();
    if (!studentId || totalAmount <= 0 || !validDate(firstDueDate)) {
      return res.status(400).json({ error: 'Student, positive total amount, and valid first due date are required.' });
    }
    const base = Math.floor((totalAmount / count) * 100) / 100;
    const remainder = Number((totalAmount - base * count).toFixed(2));
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const created: Record<string, unknown>[] = [];
      for (let i = 0; i < count; i++) {
        const d = new Date(firstDueDate + 'T12:00:00');
        d.setMonth(d.getMonth() + i);
        const amount = i === count - 1 ? Number((base + remainder).toFixed(2)) : base;
        const r = await client.query(
          'INSERT INTO fee_installments (id,"studentId","academicYear","structureId",title,"installmentNo",amount,"dueDate",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,\'Pending\') RETURNING *',
          [randomUUID(), studentId, ay, structureId, `${title} (${i + 1}/${count})`, i + 1, amount, dateKey(d)]
        );
        created.push(r.rows[0]);
      }
      await client.query('COMMIT');
      res.status(201).json({ installments: created.map(mapInstallment) });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.post('/installments/:id/pay', auth, admin, wrap(async (req, res) => {
    const paymentMode = str(req.body?.paymentMode, 20) || 'Cash';
    const referenceNo = str(req.body?.referenceNo, 100);
    const paidDate = str(req.body?.paidDate, 20) || dateKey();
    if (!FEE_PAYMENT_MODES.includes(paymentMode as never) || !validDate(paidDate)) {
      return res.status(400).json({ error: 'Invalid payment mode or date.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM fee_installments WHERE id=$1 FOR UPDATE', [req.params.id]);
      const inst = existing.rows[0];
      if (!inst) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Installment not found.' }); }
      if (inst.status === 'Paid') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Installment is already paid.' }); }
      const receiptNo = await nextReceiptNo(client, paidDate);
      const actor = req.user?.email || req.user?.name || 'admin';
      const amt = Number(inst.amount);
      await client.query(
        'UPDATE fee_installments SET status=\'Paid\',"paidDate"=$1,"paymentMode"=$2,"receiptNo"=$3 WHERE id=$4',
        [paidDate, paymentMode, receiptNo, inst.id]
      );
      const pay = await client.query(
        `INSERT INTO fee_payments (
          id,"receiptNo","studentId","installmentId","academicYear",description,
          amount,"discountAmount","fineAmount","netAmount","paymentMode","referenceNo","paidDate","receivedBy",status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,0,0,$7,$8,$9,$10,$11,'Completed') RETURNING *`,
        [randomUUID(), receiptNo, inst.studentId, inst.id, inst.academicYear, inst.title, amt, paymentMode, referenceNo, paidDate, actor]
      );
      await client.query('COMMIT');
      res.json({ payment: mapPayment(pay.rows[0]) });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.delete('/installments/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM fee_installments WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Installment not found.' });
    res.json({ ok: true });
  }));

  // ── Late Fees / Fines ──
  router.get('/fines', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.query.studentId, 100);
    const result = studentId
      ? await pool.query('SELECT * FROM fee_fines WHERE "studentId"=$1 ORDER BY "appliedDate" DESC', [studentId])
      : await pool.query('SELECT * FROM fee_fines ORDER BY "appliedDate" DESC LIMIT 300');
    res.json({ fines: result.rows.map(mapFine) });
  }));

  router.post('/fines', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.body?.studentId, 100);
    const feeId = str(req.body?.feeId, 100) || null;
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const reason = str(req.body?.reason, 200);
    const amount = posNum(req.body?.amount);
    const appliedDate = str(req.body?.appliedDate, 20) || dateKey();
    if (!studentId || !reason || amount <= 0 || !validDate(appliedDate)) {
      return res.status(400).json({ error: 'Student, reason, positive amount, and valid date are required.' });
    }
    const result = await pool.query(
      'INSERT INTO fee_fines (id,"studentId","feeId","academicYear",reason,amount,"appliedDate",status) VALUES ($1,$2,$3,$4,$5,$6,$7,\'Pending\') RETURNING *',
      [randomUUID(), studentId, feeId, ay, reason, amount, appliedDate]
    );
    res.status(201).json({ fine: mapFine(result.rows[0]) });
  }));

  router.post('/fines/:id/pay', auth, admin, wrap(async (req, res) => {
    const paymentMode = str(req.body?.paymentMode, 20) || 'Cash';
    const referenceNo = str(req.body?.referenceNo, 100);
    const paidDate = str(req.body?.paidDate, 20) || dateKey();
    if (!FEE_PAYMENT_MODES.includes(paymentMode as never) || !validDate(paidDate)) {
      return res.status(400).json({ error: 'Invalid payment mode or date.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM fee_fines WHERE id=$1 FOR UPDATE', [req.params.id]);
      const fine = existing.rows[0];
      if (!fine) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Fine not found.' }); }
      if (fine.status !== 'Pending') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Fine is not pending.' }); }
      const receiptNo = await nextReceiptNo(client, paidDate);
      const actor = req.user?.email || req.user?.name || 'admin';
      const amt = Number(fine.amount);
      await client.query('UPDATE fee_fines SET status=\'Paid\',"paidDate"=$1,"paymentMode"=$2,"receiptNo"=$3 WHERE id=$4', [paidDate, paymentMode, receiptNo, fine.id]);
      const pay = await client.query(
        `INSERT INTO fee_payments (
          id,"receiptNo","studentId","fineId","academicYear",description,
          amount,"discountAmount","fineAmount","netAmount","paymentMode","referenceNo","paidDate","receivedBy",status
        ) VALUES ($1,$2,$3,$4,$5,$6,0,0,$7,$7,$8,$9,$10,$11,'Completed') RETURNING *`,
        [randomUUID(), receiptNo, fine.studentId, fine.id, fine.academicYear, `Late fee / fine: ${String(fine.reason)}`, amt, paymentMode, referenceNo, paidDate, actor]
      );
      await client.query('COMMIT');
      res.json({ payment: mapPayment(pay.rows[0]) });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.patch('/fines/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    if (!FINE_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const r = await pool.query('UPDATE fee_fines SET status=$1 WHERE id=$2 RETURNING *', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Fine not found.' });
    res.json({ fine: mapFine(r.rows[0]) });
  }));

  router.delete('/fines/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM fee_fines WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Fine not found.' });
    res.json({ ok: true });
  }));

  // ── Discounts & Scholarships ──
  router.get('/discounts', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.query.studentId, 100);
    const result = studentId
      ? await pool.query('SELECT * FROM fee_discounts WHERE "studentId"=$1 ORDER BY "createdAt" DESC', [studentId])
      : await pool.query('SELECT * FROM fee_discounts ORDER BY "createdAt" DESC LIMIT 300');
    res.json({ discounts: result.rows.map(mapDiscount) });
  }));

  router.post('/discounts', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.body?.studentId, 100);
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const title = str(req.body?.title, 140);
    const discountType = str(req.body?.discountType, 20) || 'Fixed';
    const value = posNum(req.body?.value);
    const reason = str(req.body?.reason, 300);
    if (!studentId || !title || value <= 0) return res.status(400).json({ error: 'Student, title, and positive value are required.' });
    if (!DISCOUNT_TYPES.includes(discountType as never)) return res.status(400).json({ error: 'Invalid discount type.' });
    if (discountType === 'Percentage' && value > 100) return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    const result = await pool.query(
      'INSERT INTO fee_discounts (id,"studentId","academicYear",title,"discountType",value,reason,status,"approvedBy") VALUES ($1,$2,$3,$4,$5,$6,$7,\'Active\',$8) RETURNING *',
      [randomUUID(), studentId, ay, title, discountType, value, reason, req.user?.email || req.user?.name || 'admin']
    );
    res.status(201).json({ discount: mapDiscount(result.rows[0]) });
  }));

  router.patch('/discounts/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20) === 'Revoked' ? 'Revoked' : 'Active';
    const r = await pool.query('UPDATE fee_discounts SET status=$1 WHERE id=$2 RETURNING *', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Discount not found.' });
    res.json({ discount: mapDiscount(r.rows[0]) });
  }));

  router.delete('/discounts/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM fee_discounts WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Discount not found.' });
    res.json({ ok: true });
  }));

  // ── Refund Management ──
  router.get('/refunds', auth, admin, wrap(async (_req, res) => {
    const result = await pool.query('SELECT * FROM fee_refunds ORDER BY "createdAt" DESC LIMIT 200');
    res.json({ refunds: result.rows.map(mapRefund) });
  }));

  router.post('/refunds', auth, admin, wrap(async (req, res) => {
    const paymentId = str(req.body?.paymentId, 100);
    const amount = posNum(req.body?.amount);
    const refundDate = str(req.body?.refundDate, 20) || dateKey();
    const refundMode = str(req.body?.refundMode, 20) || 'Cash';
    const referenceNo = str(req.body?.referenceNo, 100);
    const reason = str(req.body?.reason, 400);
    if (!paymentId || amount <= 0 || !validDate(refundDate)) return res.status(400).json({ error: 'Payment, positive amount, and date are required.' });
    if (!FEE_PAYMENT_MODES.includes(refundMode as never)) return res.status(400).json({ error: 'Invalid refund mode.' });
    const payRes = await pool.query('SELECT * FROM fee_payments WHERE id=$1', [paymentId]);
    const pay = payRes.rows[0];
    if (!pay) return res.status(404).json({ error: 'Payment receipt not found.' });
    if (amount > Number(pay.netAmount)) return res.status(400).json({ error: 'Refund amount cannot exceed the net payment amount.' });

    const inserted = await pool.query(
      'INSERT INTO fee_refunds (id,"paymentId","studentId","receiptNo",amount,"refundDate","refundMode","referenceNo",reason,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,\'Pending\') RETURNING *',
      [randomUUID(), paymentId, pay.studentId, pay.receiptNo, amount, refundDate, refundMode, referenceNo, reason]
    );
    res.status(201).json({ refund: mapRefund(inserted.rows[0]) });
  }));

  router.post('/refunds/:id/decision', auth, admin, wrap(async (req, res) => {
    const decision = str(req.body?.decision, 20);
    if (decision !== 'Process' && decision !== 'Reject') return res.status(400).json({ error: 'Decision must be Process or Reject.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM fee_refunds WHERE id=$1 FOR UPDATE', [req.params.id]);
      const rf = existing.rows[0];
      if (!rf) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Refund not found.' }); }
      const newStatus = decision === 'Process' ? 'Processed' : 'Rejected';
      const actor = req.user?.email || req.user?.name || 'admin';
      const updated = await client.query('UPDATE fee_refunds SET status=$1,"processedBy"=$2 WHERE id=$3 RETURNING *', [newStatus, actor, req.params.id]);
      if (decision === 'Process') {
        const payRes = await client.query('UPDATE fee_payments SET status=\'Refunded\' WHERE id=$1 RETURNING "feeId","installmentId","fineId"', [rf.paymentId]);
        const p = payRes.rows[0];
        if (p?.feeId) await client.query('UPDATE fees SET status=\'Pending\' WHERE id=$1', [p.feeId]);
        if (p?.installmentId) await client.query('UPDATE fee_installments SET status=\'Pending\',"paidDate"=\'\',"receiptNo"=\'\' WHERE id=$1', [p.installmentId]);
        if (p?.fineId) await client.query('UPDATE fee_fines SET status=\'Pending\',"paidDate"=\'\',"receiptNo"=\'\' WHERE id=$1', [p.fineId]);
      }
      await client.query('COMMIT');
      res.json({ refund: mapRefund(updated.rows[0]) });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  // ── Reports ──
  router.get('/reports/pending', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const classId = str(req.query.classId, 100);
    const [students, feeRows, fines, discounts] = await Promise.all([
      pool.query('SELECT id,name,"classId" FROM students ORDER BY name'),
      pool.query('SELECT "studentId","classId","academicYear",amount,status FROM fees'),
      pool.query('SELECT "studentId","academicYear",amount,status FROM fee_fines'),
      pool.query('SELECT "studentId","academicYear","discountType",value,status FROM fee_discounts WHERE status=\'Active\'')
    ]);

    const rows = students.rows
      .filter(s => !classId || s.classId === classId)
      .map(s => {
        const myFees = feeRows.rows.filter(f => f.studentId === s.id && (!ay || f.academicYear === ay));
        const totalFeeAmount = myFees.reduce((n, f) => n + Number(f.amount || 0), 0);
        const paidAmount = myFees.filter(f => f.status === 'Paid').reduce((n, f) => n + Number(f.amount || 0), 0);
        const finePending = fines.rows.filter(fn => fn.studentId === s.id && fn.status === 'Pending' && (!ay || fn.academicYear === ay)).reduce((n, fn) => n + Number(fn.amount || 0), 0);
        const myDiscounts = discounts.rows.filter(d => d.studentId === s.id && (!ay || d.academicYear === ay));
        const discountTotal = myDiscounts.reduce((n, d) => n + (d.discountType === 'Percentage' ? totalFeeAmount * Number(d.value) / 100 : Number(d.value)), 0);
        const pendingAmount = Number(Math.max(0, totalFeeAmount - paidAmount - discountTotal + finePending).toFixed(2));
        const pendingItems = myFees.filter(f => f.status !== 'Paid').length + fines.rows.filter(fn => fn.studentId === s.id && fn.status === 'Pending' && (!ay || fn.academicYear === ay)).length;
        return {
          studentId: String(s.id),
          studentName: String(s.name),
          classId: String(s.classId),
          academicYear: ay || currentAcademicYear(),
          totalFeeAmount: Number(totalFeeAmount.toFixed(2)),
          paidAmount: Number(paidAmount.toFixed(2)),
          finePending: Number(finePending.toFixed(2)),
          discountTotal: Number(discountTotal.toFixed(2)),
          pendingAmount,
          pendingItems
        };
      })
      .filter(r => r.pendingAmount > 0 || r.pendingItems > 0);

    res.json({ rows });
  }));

  router.get('/reports/defaulters', auth, admin, wrap(async (_req, res) => {
    const today = dateKey();
    const [students, fees, insts, fines] = await Promise.all([
      pool.query('SELECT id,name,"classId",phone,"fatherPhone","motherPhone" FROM students'),
      pool.query('SELECT id,"studentId",description,amount,date FROM fees WHERE status<>\'Paid\' AND date<$1', [today]),
      pool.query('SELECT id,"studentId",title,amount,"dueDate" FROM fee_installments WHERE status<>\'Paid\' AND "dueDate"<$1', [today]),
      pool.query('SELECT id,"studentId",reason,amount,"appliedDate" FROM fee_fines WHERE status=\'Pending\' AND "appliedDate"<$1', [today])
    ]);
    const stuMap = new Map(students.rows.map(s => [String(s.id), s]));
    const contactOf = (s?: Record<string, unknown>) => String(s?.fatherPhone || s?.motherPhone || s?.phone || '—');
    const defaulters = [
      ...fees.rows.map(f => {
        const s = stuMap.get(String(f.studentId));
        return { id: 'fee-' + f.id, studentId: String(f.studentId), studentName: String(s?.name || 'Student'), classId: String(s?.classId || ''), contact: contactOf(s), itemType: 'Fee', description: String(f.description), dueDate: String(f.date), daysOverdue: daysOverdueFrom(String(f.date), today), amount: Number(f.amount || 0) };
      }),
      ...insts.rows.map(i => {
        const s = stuMap.get(String(i.studentId));
        return { id: 'inst-' + i.id, studentId: String(i.studentId), studentName: String(s?.name || 'Student'), classId: String(s?.classId || ''), contact: contactOf(s), itemType: 'Installment', description: String(i.title), dueDate: String(i.dueDate), daysOverdue: daysOverdueFrom(String(i.dueDate), today), amount: Number(i.amount || 0) };
      }),
      ...fines.rows.map(fn => {
        const s = stuMap.get(String(fn.studentId));
        return { id: 'fine-' + fn.id, studentId: String(fn.studentId), studentName: String(s?.name || 'Student'), classId: String(s?.classId || ''), contact: contactOf(s), itemType: 'Fine', description: String(fn.reason), dueDate: String(fn.appliedDate), daysOverdue: daysOverdueFrom(String(fn.appliedDate), today), amount: Number(fn.amount || 0) };
      })
    ].sort((a, b) => b.daysOverdue - a.daysOverdue);
    res.json({ defaulters });
  }));

  router.get('/reports/daily-collection', auth, admin, wrap(async (req, res) => {
    const startDate = str(req.query.startDate, 20) || str(req.query.date, 20) || dateKey();
    const endDate = str(req.query.endDate, 20) || startDate;
    if (!validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      return res.status(400).json({ error: 'Provide valid start and end dates.' });
    }
    const [pays, refunds] = await Promise.all([
      pool.query('SELECT * FROM fee_payments WHERE "paidDate">=$1 AND "paidDate"<=$2 ORDER BY "paidDate" DESC, "createdAt" DESC', [startDate, endDate]),
      pool.query('SELECT * FROM fee_refunds WHERE "refundDate">=$1 AND "refundDate"<=$2 AND status=\'Processed\' ORDER BY "refundDate" DESC', [startDate, endDate])
    ]);
    const payments = pays.rows.map(mapPayment);
    const byMode: Record<string, number> = { Cash: 0, Online: 0, Cheque: 0, UPI: 0, Card: 0 };
    let grossCollected = 0;
    for (const p of payments) {
      if (p.status === 'Refunded') continue;
      grossCollected += p.netAmount;
      byMode[p.paymentMode] = Number(((byMode[p.paymentMode] || 0) + p.netAmount).toFixed(2));
    }
    const totalRefunds = refunds.rows.reduce((n, r) => n + Number(r.amount || 0), 0);
    res.json({
      startDate,
      endDate,
      grossCollected: Number(grossCollected.toFixed(2)),
      totalRefunds: Number(totalRefunds.toFixed(2)),
      netCollection: Number((grossCollected - totalRefunds).toFixed(2)),
      byMode,
      payments,
      refunds: refunds.rows.map(mapRefund)
    });
  }));

  return router;
}
