import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import { academicYear as currentAcademicYear, dateKey, type User } from '../shared/model';
import { generateAdmissionNo, recordStudentHistory } from './students-extra';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const SOURCES = ['Website', 'Walk-in', 'Referral', 'Social Media', 'Newspaper', 'Phone', 'Other'] as const;
const PRIORITIES = ['High', 'Medium', 'Low'] as const;
const STATUSES = ['New', 'Contacted', 'Campus Visit', 'Applied', 'Waitlisted', 'Approved', 'Rejected', 'Converted'] as const;
const DOC_STATUSES = ['Pending', 'Verified', 'Incomplete'] as const;
const FU_METHODS = ['Call', 'Email', 'WhatsApp', 'Campus Visit', 'Other'] as const;

function str(v: unknown, max = 400): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function posNum(v: unknown, fallback = 0): number { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : fallback; }

async function nextEnquiryNo(): Promise<string> {
  const yr = dateKey().slice(0, 4);
  const r = await pool.query('SELECT count(*)::int AS cnt FROM admission_enquiries WHERE "enquiryNo" LIKE $1', [`ENQ-${yr}-%`]);
  const seq = Number(r.rows[0]?.cnt || 0) + 1;
  return `ENQ-${yr}-${String(seq).padStart(4, '0')}`;
}

function mapEnquiry(r: Record<string, unknown>) {
  let docChecklist: string[] = [];
  try { docChecklist = JSON.parse(String(r.docChecklist || '[]')); } catch { docChecklist = []; }
  return {
    ...r,
    admissionFeeAmount: Number(r.admissionFeeAmount || 0),
    waitlistNo: r.waitlistNo !== null && r.waitlistNo !== undefined ? Number(r.waitlistNo) : null,
    docChecklist,
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

export function createAdmissionsRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  // ── Public Endpoints (No Login Required for Online Admission Form) ──
  router.get('/public/classes', wrap(async (_req, res) => {
    const r = await pool.query('SELECT id,name,section FROM classes ORDER BY name,section');
    res.json({ classes: r.rows });
  }));

  router.post('/public/apply', wrap(async (req, res) => {
    const studentName = str(req.body?.studentName, 140);
    const parentName = str(req.body?.parentName, 140);
    const parentPhone = str(req.body?.parentPhone, 40);
    const classId = str(req.body?.classId, 100) || null;
    if (!studentName || !parentName || !parentPhone) {
      return res.status(400).json({ error: 'Student name, parent name, and phone number are required.' });
    }
    const enquiryNo = await nextEnquiryNo();
    const r = await pool.query(
      `INSERT INTO admission_enquiries (
        id,"enquiryNo","academicYear","studentName","dateOfBirth",gender,"classId","previousSchool",
        "parentName","parentPhone","parentEmail",address,source,priority,status,notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Website','Medium','Applied',$13) RETURNING "enquiryNo",status,"studentName","academicYear"`,
      [
        randomUUID(), enquiryNo, str(req.body?.academicYear, 20) || currentAcademicYear(),
        studentName, str(req.body?.dateOfBirth, 20), str(req.body?.gender, 20), classId,
        str(req.body?.previousSchool, 160), parentName, parentPhone, str(req.body?.parentEmail, 140),
        str(req.body?.address, 300), str(req.body?.notes, 500)
      ]
    );
    res.status(201).json({ application: r.rows[0] });
  }));

  router.get('/public/status', wrap(async (req, res) => {
    const enquiryNo = str(req.query.enquiryNo, 40).toUpperCase();
    const phoneLast4 = str(req.query.phone, 20).replace(/\D/g, '').slice(-4);
    if (!enquiryNo || phoneLast4.length < 4) {
      return res.status(400).json({ error: 'Enter your Application No and last 4 digits of your phone.' });
    }
    const r = await pool.query(
      'SELECT "enquiryNo","studentName","academicYear",status,"docStatus","admissionFeeStatus","waitlistNo","parentPhone","createdAt" FROM admission_enquiries WHERE upper("enquiryNo")=$1',
      [enquiryNo]
    );
    const row = r.rows[0];
    if (!row || String(row.parentPhone).replace(/\D/g, '').slice(-4) !== phoneLast4) {
      return res.status(404).json({ error: 'Application not found. Verify the Application No and phone digits.' });
    }
    res.json({
      application: {
        enquiryNo: row.enquiryNo, studentName: row.studentName, academicYear: row.academicYear,
        status: row.status, docStatus: row.docStatus, admissionFeeStatus: row.admissionFeeStatus,
        waitlistNo: row.waitlistNo, createdAt: row.createdAt
      }
    });
  }));

  // ── Admin Endpoints ──
  router.get('/enquiries', auth, admin, wrap(async (req, res) => {
    const status = str(req.query.status, 30);
    const source = str(req.query.source, 30);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (status) { values.push(status); clauses.push(`status=$${values.length}`); }
    if (source) { values.push(source); clauses.push(`source=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const r = await pool.query(`SELECT * FROM admission_enquiries ${where} ORDER BY CASE WHEN status='Waitlisted' THEN COALESCE("waitlistNo",999) ELSE 0 END ASC, "createdAt" DESC LIMIT 300`, values);
    res.json({ enquiries: r.rows.map(mapEnquiry) });
  }));

  router.post('/enquiries', auth, admin, wrap(async (req, res) => {
    const studentName = str(req.body?.studentName, 140);
    const parentName = str(req.body?.parentName, 140);
    const parentPhone = str(req.body?.parentPhone, 40);
    if (!studentName || !parentName || !parentPhone) {
      return res.status(400).json({ error: 'Student name, parent name, and phone are required.' });
    }
    const source = SOURCES.includes(str(req.body?.source, 30) as never) ? str(req.body.source, 30) : 'Walk-in';
    const priority = PRIORITIES.includes(str(req.body?.priority, 20) as never) ? str(req.body.priority, 20) : 'Medium';
    const status = STATUSES.includes(str(req.body?.status, 30) as never) ? str(req.body.status, 30) : 'New';
    const enquiryNo = await nextEnquiryNo();
    const r = await pool.query(
      `INSERT INTO admission_enquiries (
        id,"enquiryNo","academicYear","studentName","dateOfBirth",gender,"classId","previousSchool",
        "parentName","parentPhone","parentEmail",address,source,priority,status,"admissionFeeAmount",notes,"assignedTo"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [
        randomUUID(), enquiryNo, str(req.body?.academicYear, 20) || currentAcademicYear(),
        studentName, str(req.body?.dateOfBirth, 20), str(req.body?.gender, 20),
        str(req.body?.classId, 100) || null, str(req.body?.previousSchool, 160),
        parentName, parentPhone, str(req.body?.parentEmail, 140), str(req.body?.address, 300),
        source, priority, status, posNum(req.body?.admissionFeeAmount, 0),
        str(req.body?.notes, 500), req.user?.email || req.user?.name || 'admin'
      ]
    );
    res.status(201).json({ enquiry: mapEnquiry(r.rows[0]) });
  }));

  router.patch('/enquiries/:id', auth, admin, wrap(async (req, res) => {
    const curRes = await pool.query('SELECT * FROM admission_enquiries WHERE id=$1', [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Enquiry not found.' });
    const status = req.body?.status && STATUSES.includes(str(req.body.status, 30) as never) ? str(req.body.status, 30) : String(cur.status);
    const docStatus = req.body?.docStatus && DOC_STATUSES.includes(str(req.body.docStatus, 20) as never) ? str(req.body.docStatus, 20) : String(cur.docStatus);
    const docChecklist = Array.isArray(req.body?.docChecklist) ? JSON.stringify(req.body.docChecklist) : String(cur.docChecklist || '[]');
    let waitlistNo = cur.waitlistNo;
    if (status === 'Waitlisted' && (waitlistNo === null || waitlistNo === undefined)) {
      const w = await pool.query('SELECT COALESCE(MAX("waitlistNo"),0)::int + 1 AS nxt FROM admission_enquiries WHERE status=\'Waitlisted\'');
      waitlistNo = Number(w.rows[0].nxt);
    } else if (status !== 'Waitlisted') {
      waitlistNo = null;
    }
    const feeStatus = ['Pending', 'Paid', 'Waived'].includes(str(req.body?.admissionFeeStatus, 20)) ? str(req.body.admissionFeeStatus, 20) : String(cur.admissionFeeStatus);
    const feeAmt = req.body?.admissionFeeAmount !== undefined ? posNum(req.body.admissionFeeAmount, 0) : Number(cur.admissionFeeAmount || 0);
    const feeMode = req.body?.admissionFeeMode !== undefined ? str(req.body.admissionFeeMode, 40) : String(cur.admissionFeeMode || '');
    const feePaidDate = feeStatus === 'Paid' && !cur.admissionFeePaidDate ? dateKey() : String(cur.admissionFeePaidDate || '');
    const feeReceipt = feeStatus === 'Paid' && !cur.admissionFeeReceipt ? `ADM-${dateKey().replace(/-/g, '')}-${String(cur.enquiryNo).slice(-4)}` : String(cur.admissionFeeReceipt || '');

    const r = await pool.query(
      `UPDATE admission_enquiries SET
        status=$1,"waitlistNo"=$2,"docStatus"=$3,"docChecklist"=$4,
        "admissionFeeAmount"=$5,"admissionFeeStatus"=$6,"admissionFeeMode"=$7,"admissionFeePaidDate"=$8,"admissionFeeReceipt"=$9
       WHERE id=$10 RETURNING *`,
      [status, waitlistNo, docStatus, docChecklist, feeAmt, feeStatus, feeMode, feePaidDate, feeReceipt, req.params.id]
    );
    res.json({ enquiry: mapEnquiry(r.rows[0]) });
  }));

  router.delete('/enquiries/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM admission_enquiries WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Enquiry not found.' });
    res.json({ ok: true });
  }));

  // ── Convert Approved Enquiry → Real Student Record ──
  router.post('/enquiries/:id/convert', auth, admin, wrap(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const eRes = await client.query('SELECT * FROM admission_enquiries WHERE id=$1 FOR UPDATE', [req.params.id]);
      const enq = eRes.rows[0];
      if (!enq) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Enquiry not found.' }); }
      if (enq.convertedStudentId) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Enquiry is already converted to a student.' }); }
      if (!enq.classId) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Assign a class before converting to a student.' }); }

      const stuId = randomUUID();
      const admissionNo = await generateAdmissionNo(client, String(enq.academicYear));
      const email = enq.parentEmail ? `${String(enq.studentName).toLowerCase().replace(/[^a-z0-9]/g, '')}.${String(enq.enquiryNo).slice(-4)}@student.local` : `${stuId.slice(0, 8)}@student.local`;
      await client.query(
        `INSERT INTO students (
          id,name,email,"classId",joined,status,"admissionNo","academicYear","registrationStatus",
          "dateOfBirth",gender,"fatherName","fatherPhone","fatherEmail","currentAddress","previousSchool",
          "regFeeAmount","regFeeStatus","regFeeReceiptNo","regFeePaidDate","regFeePaymentMode"
        ) VALUES ($1,$2,$3,$4,$5,'Active',$6,$7,'Approved',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          stuId, enq.studentName, email, enq.classId, dateKey(), admissionNo, enq.academicYear,
          enq.dateOfBirth || '', enq.gender || '', enq.parentName, enq.parentPhone, enq.parentEmail || '',
          enq.address || '', enq.previousSchool || '',
          String(enq.admissionFeeAmount || '0'), String(enq.admissionFeeStatus || 'Pending'),
          String(enq.admissionFeeReceipt || ''), String(enq.admissionFeePaidDate || ''), String(enq.admissionFeeMode || '')
        ]
      );
      await recordStudentHistory(client, stuId, 'Converted from Enquiry', `Converted from ${String(enq.enquiryNo)} (${admissionNo}).`, req.user?.email || 'admin', 'Approved', 'Approved');
      await client.query('UPDATE admission_enquiries SET status=\'Converted\',"convertedStudentId"=$1,"waitlistNo"=NULL WHERE id=$2', [stuId, req.params.id]);
      await client.query('COMMIT');
      res.status(201).json({ studentId: stuId, admissionNo });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  // ── Follow-ups ──
  router.get('/enquiries/:id/followups', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('SELECT * FROM admission_followups WHERE "enquiryId"=$1 ORDER BY "createdAt" DESC', [req.params.id]);
    res.json({ followups: r.rows });
  }));

  router.post('/enquiries/:id/followups', auth, admin, wrap(async (req, res) => {
    const method = FU_METHODS.includes(str(req.body?.method, 30) as never) ? str(req.body.method, 30) : 'Call';
    const notes = str(req.body?.notes, 600);
    if (!notes) return res.status(400).json({ error: 'Follow-up notes are required.' });
    const r = await pool.query(
      'INSERT INTO admission_followups (id,"enquiryId","followUpDate",method,outcome,notes,"nextFollowUpDate","createdBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [randomUUID(), req.params.id, str(req.body?.followUpDate, 20) || dateKey(), method, str(req.body?.outcome, 120), notes, str(req.body?.nextFollowUpDate, 20), req.user?.email || 'admin']
    );
    await pool.query('UPDATE admission_enquiries SET status=CASE WHEN status=\'New\' THEN \'Contacted\' ELSE status END WHERE id=$1', [req.params.id]);
    res.status(201).json({ followup: r.rows[0] });
  }));

  // ── Reports ──
  router.get('/reports', auth, admin, wrap(async (_req, res) => {
    const [enqRes, clsRes] = await Promise.all([
      pool.query('SELECT * FROM admission_enquiries'),
      pool.query('SELECT id,name,section FROM classes')
    ]);
    const clsMap = new Map(clsRes.rows.map(c => [String(c.id), `${c.name} · ${c.section}`]));
    const byStatus: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    const byClass: Record<string, number> = {};
    let feeCollected = 0;
    let feePending = 0;
    for (const e of enqRes.rows) {
      byStatus[String(e.status)] = (byStatus[String(e.status)] || 0) + 1;
      bySource[String(e.source)] = (bySource[String(e.source)] || 0) + 1;
      const cn = e.classId ? (clsMap.get(String(e.classId)) || 'Unknown') : 'Unassigned';
      byClass[cn] = (byClass[cn] || 0) + 1;
      if (e.admissionFeeStatus === 'Paid') feeCollected += Number(e.admissionFeeAmount || 0);
      else if (e.admissionFeeStatus === 'Pending') feePending += Number(e.admissionFeeAmount || 0);
    }
    const total = enqRes.rows.length;
    const converted = byStatus['Converted'] || 0;
    res.json({
      total,
      converted,
      waitlisted: byStatus['Waitlisted'] || 0,
      approved: byStatus['Approved'] || 0,
      conversionRate: total ? Math.round((converted / total) * 1000) / 10 : 0,
      feeCollected: Number(feeCollected.toFixed(2)),
      feePending: Number(feePending.toFixed(2)),
      byStatus,
      bySource,
      byClass
    });
  }));

  return router;
}
