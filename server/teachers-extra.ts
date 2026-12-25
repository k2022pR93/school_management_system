import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import express, { type Request, type Response, type NextFunction, type Router } from 'express';
import { academicYear, dateKey, type User } from '../shared/model';
import {
  calculateLeaveDays,
  computeSalaryTotals,
  EMPLOYMENT_TYPES,
  formatEmployeeId,
  GENDERS,
  LEAVE_TYPES,
  STAFF_ATTENDANCE_STATUSES,
  STAFF_DOCUMENT_TYPES,
  STAFF_PAYMENT_MODES,
  STAFF_STATUSES,
  STAFF_TYPES,
  staffDocLabel,
  type StaffDocType,
  type TeacherPerformanceSummary
} from '../shared/staff';
import { pool } from './db';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
type Middleware = (req: Request, res: Response, next: NextFunction) => void;
type PoolClientLike = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> };

const UPLOADS_ROOT = resolve('uploads', 'staff');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOC_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf'
};

const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(val: unknown, max = 500): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function num(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function validDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function validMonth(val: string): boolean {
  return /^\d{4}-\d{2}$/.test(val);
}

function validYear(val: string): boolean {
  return /^\d{4}-\d{4}$/.test(val) && Number(val.slice(5)) === Number(val.slice(0, 4)) + 1;
}

function hasValidMagicBytes(buffer: Buffer, mime: string): boolean {
  if (mime === 'image/png') return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (mime === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mime === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mime === 'application/pdf') return buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-';
  return false;
}

function safeUploadPath(teacherId: string, storedName: string): string {
  const safeId = teacherId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = basename(storedName);
  const full = resolve(UPLOADS_ROOT, safeId, safeName);
  if (!full.startsWith(UPLOADS_ROOT + sep)) throw new Error('Invalid upload path.');
  return full;
}

export async function generateEmployeeId(client: PoolClientLike, joiningDate?: string): Promise<string> {
  const year = joiningDate && validDate(joiningDate) ? joiningDate.slice(0, 4) : String(new Date().getFullYear());
  const res = await client.query(
    `INSERT INTO staff_employee_counters (year, seq) VALUES ($1, 1)
     ON CONFLICT (year) DO UPDATE SET seq = staff_employee_counters.seq + 1
     RETURNING seq`,
    [year]
  );
  return formatEmployeeId(year, Number(res.rows[0].seq));
}

export async function cleanupStaffUploads(teacherId: string) {
  const dir = join(UPLOADS_ROOT, teacherId.replace(/[^a-zA-Z0-9_-]/g, ''));
  if (resolve(dir).startsWith(UPLOADS_ROOT + sep)) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function parseTeacherBody(body: Record<string, unknown>) {
  const data = {
    name: str(body.name, 160),
    email: str(body.email, 160).toLowerCase(),
    subject: str(body.subject, 120),
    staffType: str(body.staffType, 30) || 'Teaching',
    designation: str(body.designation, 80) || 'Teacher',
    department: str(body.department, 80),
    employmentType: str(body.employmentType, 30) || 'Full-Time',
    status: str(body.status, 20) || 'Active',
    phone: str(body.phone, 40),
    gender: str(body.gender, 20),
    dateOfBirth: str(body.dateOfBirth, 20),
    bloodGroup: str(body.bloodGroup, 10),
    joiningDate: str(body.joiningDate, 20) || dateKey(),
    qualification: str(body.qualification, 160),
    experienceYears: str(body.experienceYears, 20),
    specialization: str(body.specialization, 160),
    aadhaarNo: str(body.aadhaarNo, 40),
    panNo: str(body.panNo, 30),
    address: str(body.address, 400),
    city: str(body.city, 80),
    state: str(body.state, 80),
    postalCode: str(body.postalCode, 20),
    emergencyContactName: str(body.emergencyContactName, 120),
    emergencyContactPhone: str(body.emergencyContactPhone, 40),
    bankName: str(body.bankName, 120),
    accountNo: str(body.accountNo, 60),
    ifscCode: str(body.ifscCode, 30)
  };
  if (!data.name) return { error: 'Full name is required.', data };
  if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { error: 'Valid email address is required.', data };
  if (!data.subject) data.subject = data.staffType === 'Teaching' ? 'General' : data.designation || data.staffType;
  if (!STAFF_TYPES.includes(data.staffType as never)) return { error: 'Invalid staff type.', data };
  if (!EMPLOYMENT_TYPES.includes(data.employmentType as never)) return { error: 'Invalid employment type.', data };
  if (!STAFF_STATUSES.includes(data.status as never)) return { error: 'Invalid staff status.', data };
  if (data.gender && !GENDERS.includes(data.gender as never)) return { error: 'Invalid gender.', data };
  if (data.dateOfBirth && !validDate(data.dateOfBirth)) return { error: 'Date of birth must be YYYY-MM-DD.', data };
  if (data.joiningDate && !validDate(data.joiningDate)) return { error: 'Joining date must be YYYY-MM-DD.', data };
  return { error: '', data };
}

function mapDoc(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    teacherId: String(row.teacherId),
    docType: String(row.docType) as StaffDocType,
    label: String(row.label),
    fileName: String(row.fileName),
    mimeType: String(row.mimeType),
    fileSize: Number(row.fileSize),
    uploadedBy: String(row.uploadedBy || ''),
    uploadedAt: new Date(String(row.uploadedAt)).toISOString()
  };
}

function mapLeave(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    teacherId: String(row.teacherId),
    leaveType: String(row.leaveType),
    startDate: String(row.startDate),
    endDate: String(row.endDate),
    days: Number(row.days),
    reason: String(row.reason || ''),
    status: String(row.status),
    reviewNote: String(row.reviewNote || ''),
    reviewedBy: String(row.reviewedBy || ''),
    reviewedAt: String(row.reviewedAt || ''),
    createdAt: new Date(String(row.createdAt)).toISOString()
  };
}

function mapSalary(row: Record<string, unknown>) {
  return {
    teacherId: String(row.teacherId),
    basicSalary: Number(row.basicSalary || 0),
    hra: Number(row.hra || 0),
    allowances: Number(row.allowances || 0),
    pfDeduction: Number(row.pfDeduction || 0),
    taxDeduction: Number(row.taxDeduction || 0),
    otherDeduction: Number(row.otherDeduction || 0),
    effectiveFrom: String(row.effectiveFrom || ''),
    updatedAt: row.updatedAt ? new Date(String(row.updatedAt)).toISOString() : undefined
  };
}

function mapPayroll(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    teacherId: String(row.teacherId),
    month: String(row.month),
    workingDays: Number(row.workingDays || 26),
    presentDays: Number(row.presentDays || 0),
    paidLeaveDays: Number(row.paidLeaveDays || 0),
    unpaidLeaveDays: Number(row.unpaidLeaveDays || 0),
    basicSalary: Number(row.basicSalary || 0),
    hra: Number(row.hra || 0),
    allowances: Number(row.allowances || 0),
    grossSalary: Number(row.grossSalary || 0),
    pfDeduction: Number(row.pfDeduction || 0),
    taxDeduction: Number(row.taxDeduction || 0),
    otherDeduction: Number(row.otherDeduction || 0),
    leaveDeduction: Number(row.leaveDeduction || 0),
    totalDeductions: Number(row.totalDeductions || 0),
    netSalary: Number(row.netSalary || 0),
    status: String(row.status) as 'Pending' | 'Paid',
    paymentMode: String(row.paymentMode || ''),
    paidDate: String(row.paidDate || ''),
    referenceNo: String(row.referenceNo || ''),
    createdAt: new Date(String(row.createdAt)).toISOString()
  };
}

function mapEvaluation(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    teacherId: String(row.teacherId),
    academicYear: String(row.academicYear),
    period: String(row.period),
    punctuality: Number(row.punctuality),
    teachingQuality: Number(row.teachingQuality),
    subjectKnowledge: Number(row.subjectKnowledge),
    studentEngagement: Number(row.studentEngagement),
    professionalism: Number(row.professionalism),
    overallRating: Number(row.overallRating),
    strengths: String(row.strengths || ''),
    improvements: String(row.improvements || ''),
    comments: String(row.comments || ''),
    evaluatedBy: String(row.evaluatedBy || ''),
    evaluatedAt: new Date(String(row.evaluatedAt)).toISOString()
  };
}

function datesBetween(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const d = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');
  while (d <= end && dates.length < 366) {
    dates.push(dateKey(d));
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

async function computeTeacherPerformance(teacherId?: string, year?: string): Promise<TeacherPerformanceSummary[]> {
  const tQuery = teacherId
    ? await pool.query('SELECT id FROM teachers WHERE id=$1', [teacherId])
    : await pool.query('SELECT id FROM teachers ORDER BY name');
  const ids = tQuery.rows.map(r => String(r.id));
  if (!ids.length) return [];

  const [att, lessons, classes, subjects, evals, grades] = await Promise.all([
    pool.query('SELECT "teacherId", status, date FROM staff_attendance WHERE "teacherId"=ANY($1::text[])', [ids]),
    pool.query('SELECT "teacherId", "classId", subject, date FROM lessons WHERE "teacherId"=ANY($1::text[])', [ids]),
    pool.query('SELECT "teacherId", "classId", "academicYear" FROM teacher_classes WHERE "teacherId"=ANY($1::text[])', [ids]),
    pool.query('SELECT "teacherId", subject, "academicYear" FROM teacher_subjects WHERE "teacherId"=ANY($1::text[])', [ids]),
    pool.query('SELECT "teacherId", "overallRating", "academicYear" FROM teacher_evaluations WHERE "teacherId"=ANY($1::text[])', [ids]),
    pool.query('SELECT "classId", subject, score, total, "academicYear" FROM grades')
  ]);

  const inYear = (d: string) => !year || academicYear(d) === year;

  return ids.map(id => {
    const myAtt = att.rows.filter(r => r.teacherId === id && inYear(String(r.date)));
    const presentDays = myAtt.filter(r => r.status === 'Present').length;
    const lateDays = myAtt.filter(r => r.status === 'Late').length;
    const halfDays = myAtt.filter(r => r.status === 'Half Day').length;
    const absentDays = myAtt.filter(r => r.status === 'Absent').length;
    const onLeaveDays = myAtt.filter(r => r.status === 'On Leave').length;
    const totalAttendanceDays = myAtt.length;
    const effectivePresent = presentDays + lateDays + halfDays * 0.5;
    const attendanceRate = totalAttendanceDays ? Math.round((effectivePresent / totalAttendanceDays) * 1000) / 10 : 0;

    const myLessons = lessons.rows.filter(r => r.teacherId === id && inYear(String(r.date)));
    const myClasses = classes.rows.filter(r => r.teacherId === id && (!year || !r.academicYear || r.academicYear === year));
    const mySubjects = subjects.rows.filter(r => r.teacherId === id && (!year || !r.academicYear || r.academicYear === year));
    const myEvals = evals.rows.filter(r => r.teacherId === id && (!year || r.academicYear === year));

    const classSubjectKeys = new Set(myLessons.map(l => `${l.classId}|${String(l.subject).trim().toLowerCase()}`));
    const matchedGrades = grades.rows.filter(g =>
      (!year || g.academicYear === year) &&
      classSubjectKeys.has(`${g.classId}|${String(g.subject).trim().toLowerCase()}`)
    );
    const totalObtained = matchedGrades.reduce((n, g) => n + Number(g.score || 0), 0);
    const totalMax = matchedGrades.reduce((n, g) => n + Number(g.total || 0), 0);
    const avgStudentScore = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : null;
    const avgEvaluationRating = myEvals.length
      ? Math.round((myEvals.reduce((n, e) => n + Number(e.overallRating || 0), 0) / myEvals.length) * 100) / 100
      : null;

    const distinctClassIds = new Set([...myClasses.map(c => String(c.classId)), ...myLessons.map(l => String(l.classId))]);
    const distinctSubjectNames = new Set([...mySubjects.map(s => String(s.subject).toLowerCase()), ...myLessons.map(l => String(l.subject).toLowerCase())]);

    return {
      teacherId: id,
      totalAttendanceDays,
      presentDays,
      absentDays,
      lateDays,
      halfDays,
      onLeaveDays,
      attendanceRate,
      weeklyPeriods: myLessons.length,
      assignedClasses: distinctClassIds.size,
      assignedSubjects: distinctSubjectNames.size,
      avgStudentScore,
      studentRecordsCount: matchedGrades.length,
      avgEvaluationRating,
      evaluationCount: myEvals.length
    };
  });
}

export function createTeacherExtraRouter(auth: Middleware, admin: Middleware): Router {
  const router = express.Router();

  router.get('/next-employee-id', auth, admin, wrap(async (req, res) => {
    const joining = str(req.query.joiningDate, 20);
    const year = joining && validDate(joining) ? joining.slice(0, 4) : String(new Date().getFullYear());
    const result = await pool.query('SELECT seq FROM staff_employee_counters WHERE year=$1', [year]);
    res.json({ employeeId: formatEmployeeId(year, Number(result.rows[0]?.seq || 0) + 1) });
  }));

  router.get('/attendance', auth, admin, wrap(async (req, res) => {
    const date = str(req.query.date, 20);
    const month = str(req.query.month, 10);
    const teacherId = str(req.query.teacherId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (date) {
      if (!validDate(date)) return res.status(400).json({ error: 'Invalid date.' });
      values.push(date); clauses.push(`date=$${values.length}`);
    }
    if (month) {
      if (!validMonth(month)) return res.status(400).json({ error: 'Invalid month (YYYY-MM).' });
      values.push(`${month}-%`); clauses.push(`date LIKE $${values.length}`);
    }
    if (teacherId) {
      values.push(teacherId); clauses.push(`"teacherId"=$${values.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT id,"teacherId",date,status,notes FROM staff_attendance ${where} ORDER BY date DESC, "teacherId"`, values);
    res.json({ records: result.rows });
  }));

  router.post('/attendance/batch', auth, admin, wrap(async (req, res) => {
    const { date, marks } = req.body || {};
    if (typeof date !== 'string' || !validDate(date) || !Array.isArray(marks) || !marks.length || marks.length > 2000) {
      return res.status(400).json({ error: 'Provide a valid date and attendance marks.' });
    }
    if (marks.some(m => !m || typeof m.teacherId !== 'string' || !STAFF_ATTENDANCE_STATUSES.includes(m.status))) {
      return res.status(400).json({ error: 'Invalid staff attendance marks.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const m of marks) {
        await client.query(
          `INSERT INTO staff_attendance (id,"teacherId",date,status,notes)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT ("teacherId",date) DO UPDATE SET status=EXCLUDED.status, notes=EXCLUDED.notes`,
          [randomUUID(), m.teacherId, date, m.status, str(m.notes, 300)]
        );
      }
      await client.query('COMMIT');
      res.json({ ok: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.get('/leaves', auth, admin, wrap(async (req, res) => {
    const status = str(req.query.status, 20);
    const teacherId = str(req.query.teacherId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (status) { values.push(status); clauses.push(`status=$${values.length}`); }
    if (teacherId) { values.push(teacherId); clauses.push(`"teacherId"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM staff_leaves ${where} ORDER BY "createdAt" DESC`, values);
    res.json({ leaves: result.rows.map(mapLeave) });
  }));

  router.post('/leaves', auth, admin, wrap(async (req, res) => {
    const teacherId = str(req.body?.teacherId, 100);
    const leaveType = str(req.body?.leaveType, 30);
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20);
    const reason = str(req.body?.reason, 500);
    if (!teacherId || !LEAVE_TYPES.includes(leaveType as never) || !validDate(startDate) || !validDate(endDate)) {
      return res.status(400).json({ error: 'Complete all leave request fields.' });
    }
    const days = calculateLeaveDays(startDate, endDate);
    if (!days) return res.status(400).json({ error: 'End date must be on or after start date.' });
    const result = await pool.query(
      `INSERT INTO staff_leaves (id,"teacherId","leaveType","startDate","endDate",days,reason,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Pending') RETURNING *`,
      [randomUUID(), teacherId, leaveType, startDate, endDate, days, reason]
    );
    res.status(201).json({ leave: mapLeave(result.rows[0]) });
  }));

  router.post('/leaves/:leaveId/decision', auth, admin, wrap(async (req, res) => {
    const decision = str(req.body?.decision, 20);
    const reviewNote = str(req.body?.reviewNote, 400);
    if (decision !== 'Approve' && decision !== 'Reject') return res.status(400).json({ error: 'Decision must be Approve or Reject.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM staff_leaves WHERE id=$1 FOR UPDATE', [req.params.leaveId]);
      if (!existing.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Leave request not found.' });
      }
      const leave = existing.rows[0];
      const newStatus = decision === 'Approve' ? 'Approved' : 'Rejected';
      const actor = req.user?.email || req.user?.name || 'admin';
      const updated = await client.query(
        'UPDATE staff_leaves SET status=$1, "reviewNote"=$2, "reviewedBy"=$3, "reviewedAt"=$4 WHERE id=$5 RETURNING *',
        [newStatus, reviewNote, actor, new Date().toISOString(), req.params.leaveId]
      );
      if (decision === 'Approve') {
        for (const d of datesBetween(String(leave.startDate), String(leave.endDate))) {
          await client.query(
            `INSERT INTO staff_attendance (id,"teacherId",date,status,notes)
             VALUES ($1,$2,$3,'On Leave',$4)
             ON CONFLICT ("teacherId",date) DO UPDATE SET status='On Leave', notes=EXCLUDED.notes`,
            [randomUUID(), leave.teacherId, d, `${String(leave.leaveType)} leave (approved)`]
          );
        }
      }
      await client.query('COMMIT');
      res.json({ leave: mapLeave(updated.rows[0]) });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.delete('/leaves/:leaveId', auth, admin, wrap(async (req, res) => {
    const result = await pool.query('DELETE FROM staff_leaves WHERE id=$1', [req.params.leaveId]);
    if (!result.rowCount) return res.status(404).json({ error: 'Leave request not found.' });
    res.json({ ok: true });
  }));

  router.get('/salaries', auth, admin, wrap(async (_req, res) => {
    const result = await pool.query('SELECT * FROM staff_salaries ORDER BY "teacherId"');
    res.json({ salaries: result.rows.map(mapSalary) });
  }));

  router.get('/payroll', auth, admin, wrap(async (req, res) => {
    const month = str(req.query.month, 10);
    const teacherId = str(req.query.teacherId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (month) {
      if (!validMonth(month)) return res.status(400).json({ error: 'Month must use YYYY-MM format.' });
      values.push(month); clauses.push(`month=$${values.length}`);
    }
    if (teacherId) { values.push(teacherId); clauses.push(`"teacherId"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM staff_payroll ${where} ORDER BY month DESC, "teacherId"`, values);
    res.json({ payroll: result.rows.map(mapPayroll) });
  }));

  router.post('/payroll/generate', auth, admin, wrap(async (req, res) => {
    const month = str(req.body?.month, 10);
    const workingDays = Math.max(1, Math.min(31, Number(req.body?.workingDays) || 26));
    const singleTeacherId = str(req.body?.teacherId, 100);
    if (!validMonth(month)) return res.status(400).json({ error: 'Valid month (YYYY-MM) is required.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const salaries = singleTeacherId
        ? await client.query('SELECT * FROM staff_salaries WHERE "teacherId"=$1', [singleTeacherId])
        : await client.query('SELECT s.* FROM staff_salaries s JOIN teachers t ON t.id=s."teacherId" WHERE t.status<>\'Inactive\'');

      let generated = 0;
      for (const s of salaries.rows) {
        const tId = String(s.teacherId);
        const existingPaid = await client.query('SELECT status FROM staff_payroll WHERE "teacherId"=$1 AND month=$2', [tId, month]);
        if (existingPaid.rows[0]?.status === 'Paid') continue;

        const att = await client.query('SELECT status FROM staff_attendance WHERE "teacherId"=$1 AND date LIKE $2', [tId, `${month}-%`]);
        const presentDays = att.rows.reduce((sum, r) => sum + (r.status === 'Present' || r.status === 'Late' ? 1 : r.status === 'Half Day' ? 0.5 : 0), 0);

        const leaves = await client.query('SELECT "leaveType","startDate","endDate" FROM staff_leaves WHERE "teacherId"=$1 AND status=\'Approved\'', [tId]);
        let paidLeaveDays = 0, unpaidLeaveDays = 0;
        for (const lv of leaves.rows) {
          for (const d of datesBetween(String(lv.startDate), String(lv.endDate))) {
            if (!d.startsWith(month + '-')) continue;
            if (lv.leaveType === 'Unpaid') unpaidLeaveDays++;
            else paidLeaveDays++;
          }
        }

        const basicSalary = Number(s.basicSalary || 0);
        const hra = Number(s.hra || 0);
        const allowances = Number(s.allowances || 0);
        const pfDeduction = Number(s.pfDeduction || 0);
        const taxDeduction = Number(s.taxDeduction || 0);
        const otherDeduction = Number(s.otherDeduction || 0);
        const leaveDeduction = Number((((basicSalary + hra + allowances) / workingDays) * unpaidLeaveDays).toFixed(2));
        const { grossSalary, totalDeductions, netSalary } = computeSalaryTotals({
          basicSalary, hra, allowances, pfDeduction, taxDeduction, otherDeduction, leaveDeduction
        });

        await client.query(
          `INSERT INTO staff_payroll (
            id,"teacherId",month,"workingDays","presentDays","paidLeaveDays","unpaidLeaveDays",
            "basicSalary",hra,allowances,"grossSalary","pfDeduction","taxDeduction","otherDeduction",
            "leaveDeduction","totalDeductions","netSalary",status
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'Pending')
          ON CONFLICT ("teacherId",month) DO UPDATE SET
            "workingDays"=EXCLUDED."workingDays", "presentDays"=EXCLUDED."presentDays",
            "paidLeaveDays"=EXCLUDED."paidLeaveDays", "unpaidLeaveDays"=EXCLUDED."unpaidLeaveDays",
            "basicSalary"=EXCLUDED."basicSalary", hra=EXCLUDED.hra, allowances=EXCLUDED.allowances,
            "grossSalary"=EXCLUDED."grossSalary", "pfDeduction"=EXCLUDED."pfDeduction",
            "taxDeduction"=EXCLUDED."taxDeduction", "otherDeduction"=EXCLUDED."otherDeduction",
            "leaveDeduction"=EXCLUDED."leaveDeduction", "totalDeductions"=EXCLUDED."totalDeductions",
            "netSalary"=EXCLUDED."netSalary"`,
          [
            randomUUID(), tId, month, workingDays, presentDays, paidLeaveDays, unpaidLeaveDays,
            basicSalary, hra, allowances, grossSalary, pfDeduction, taxDeduction, otherDeduction,
            leaveDeduction, totalDeductions, netSalary
          ]
        );
        generated++;
      }
      await client.query('COMMIT');
      res.json({ ok: true, generated });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.patch('/payroll/:payrollId/pay', auth, admin, wrap(async (req, res) => {
    const paymentMode = str(req.body?.paymentMode, 40) || 'Bank Transfer';
    const paidDate = str(req.body?.paidDate, 20) || dateKey();
    const referenceNo = str(req.body?.referenceNo, 80) || `PAY-${Date.now().toString().slice(-6)}`;
    if (!STAFF_PAYMENT_MODES.includes(paymentMode as never)) return res.status(400).json({ error: 'Invalid payment mode.' });
    if (!validDate(paidDate)) return res.status(400).json({ error: 'Paid date must be YYYY-MM-DD.' });
    const result = await pool.query(
      `UPDATE staff_payroll SET status='Paid', "paymentMode"=$1, "paidDate"=$2, "referenceNo"=$3 WHERE id=$4 RETURNING *`,
      [paymentMode, paidDate, referenceNo, req.params.payrollId]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Payroll record not found.' });
    res.json({ payroll: mapPayroll(result.rows[0]) });
  }));

  router.get('/performance', auth, admin, wrap(async (req, res) => {
    const year = str(req.query.academicYear, 20);
    if (year && !validYear(year)) return res.status(400).json({ error: 'Invalid academic year.' });
    const [summaries, evals] = await Promise.all([
      computeTeacherPerformance(undefined, year || undefined),
      year
        ? pool.query('SELECT * FROM teacher_evaluations WHERE "academicYear"=$1 ORDER BY "evaluatedAt" DESC', [year])
        : pool.query('SELECT * FROM teacher_evaluations ORDER BY "evaluatedAt" DESC')
    ]);
    res.json({ summaries, evaluations: evals.rows.map(mapEvaluation) });
  }));

  router.post('/', auth, admin, wrap(async (req, res) => {
    const { error, data } = parseTeacherBody(req.body || {});
    if (error) return res.status(400).json({ error });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const id = randomUUID();
      const employeeId = await generateEmployeeId(client, data.joiningDate);
      const inserted = await client.query(
        `INSERT INTO teachers (
          id, name, email, subject, "employeeId", "staffType", designation, department, "employmentType", status,
          phone, gender, "dateOfBirth", "bloodGroup", "joiningDate", qualification, "experienceYears", specialization,
          "aadhaarNo", "panNo", address, city, state, "postalCode", "emergencyContactName", "emergencyContactPhone",
          "bankName", "accountNo", "ifscCode"
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
          $11,$12,$13,$14,$15,$16,$17,$18,
          $19,$20,$21,$22,$23,$24,$25,$26,
          $27,$28,$29
        ) RETURNING *`,
        [
          id, data.name, data.email, data.subject, employeeId, data.staffType, data.designation, data.department, data.employmentType, data.status,
          data.phone, data.gender, data.dateOfBirth, data.bloodGroup, data.joiningDate, data.qualification, data.experienceYears, data.specialization,
          data.aadhaarNo, data.panNo, data.address, data.city, data.state, data.postalCode, data.emergencyContactName, data.emergencyContactPhone,
          data.bankName, data.accountNo, data.ifscCode
        ]
      );
      await client.query('COMMIT');
      res.status(201).json({ teacher: inserted.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.put('/:id', auth, admin, wrap(async (req, res) => {
    const { error, data } = parseTeacherBody(req.body || {});
    if (error) return res.status(400).json({ error });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT "employeeId" FROM teachers WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!existing.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Teacher / staff record not found.' });
      }
      const employeeId = String(existing.rows[0].employeeId || '') || await generateEmployeeId(client, data.joiningDate);
      const updated = await client.query(
        `UPDATE teachers SET
          name=$1, email=$2, subject=$3, "employeeId"=$4, "staffType"=$5, designation=$6, department=$7,
          "employmentType"=$8, status=$9, phone=$10, gender=$11, "dateOfBirth"=$12, "bloodGroup"=$13,
          "joiningDate"=$14, qualification=$15, "experienceYears"=$16, specialization=$17,
          "aadhaarNo"=$18, "panNo"=$19, address=$20, city=$21, state=$22, "postalCode"=$23,
          "emergencyContactName"=$24, "emergencyContactPhone"=$25, "bankName"=$26, "accountNo"=$27, "ifscCode"=$28
         WHERE id=$29 RETURNING *`,
        [
          data.name, data.email, data.subject, employeeId, data.staffType, data.designation, data.department,
          data.employmentType, data.status, data.phone, data.gender, data.dateOfBirth, data.bloodGroup,
          data.joiningDate, data.qualification, data.experienceYears, data.specialization,
          data.aadhaarNo, data.panNo, data.address, data.city, data.state, data.postalCode,
          data.emergencyContactName, data.emergencyContactPhone, data.bankName, data.accountNo, data.ifscCode,
          req.params.id
        ]
      );
      await client.query('COMMIT');
      res.json({ teacher: updated.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.get('/:id/profile', auth, admin, wrap(async (req, res) => {
    const t = await pool.query(
      `SELECT t.*,
        coalesce((SELECT d.id FROM staff_documents d WHERE d."teacherId"=t.id AND d."docType"='photo' ORDER BY d."uploadedAt" DESC LIMIT 1), '') AS "photoDocId"
       FROM teachers t WHERE t.id=$1`,
      [req.params.id]
    );
    if (!t.rows[0]) return res.status(404).json({ error: 'Teacher not found.' });
    const [docs, subjects, classes, att, leaves, salary, payroll, evals, perf] = await Promise.all([
      pool.query('SELECT * FROM staff_documents WHERE "teacherId"=$1 ORDER BY "uploadedAt" DESC', [req.params.id]),
      pool.query('SELECT * FROM teacher_subjects WHERE "teacherId"=$1 ORDER BY subject', [req.params.id]),
      pool.query('SELECT * FROM teacher_classes WHERE "teacherId"=$1 ORDER BY "academicYear" DESC', [req.params.id]),
      pool.query('SELECT id,"teacherId",date,status,notes FROM staff_attendance WHERE "teacherId"=$1 ORDER BY date DESC LIMIT 60', [req.params.id]),
      pool.query('SELECT * FROM staff_leaves WHERE "teacherId"=$1 ORDER BY "createdAt" DESC', [req.params.id]),
      pool.query('SELECT * FROM staff_salaries WHERE "teacherId"=$1', [req.params.id]),
      pool.query('SELECT * FROM staff_payroll WHERE "teacherId"=$1 ORDER BY month DESC LIMIT 24', [req.params.id]),
      pool.query('SELECT * FROM teacher_evaluations WHERE "teacherId"=$1 ORDER BY "evaluatedAt" DESC', [req.params.id]),
      computeTeacherPerformance(req.params.id)
    ]);
    res.json({
      teacher: t.rows[0],
      documents: docs.rows.map(mapDoc),
      subjectAssignments: subjects.rows,
      classAssignments: classes.rows,
      attendance: att.rows,
      leaves: leaves.rows.map(mapLeave),
      salary: salary.rows[0] ? mapSalary(salary.rows[0]) : null,
      payroll: payroll.rows.map(mapPayroll),
      evaluations: evals.rows.map(mapEvaluation),
      performance: perf[0] || null
    });
  }));

  router.post('/:id/subjects', auth, admin, wrap(async (req, res) => {
    const subject = str(req.body?.subject, 100);
    const classId = str(req.body?.classId, 100) || null;
    const ay = str(req.body?.academicYear, 20) || academicYear();
    if (!subject) return res.status(400).json({ error: 'Subject name is required.' });
    if (ay && !validYear(ay)) return res.status(400).json({ error: 'Invalid academic year.' });
    const result = await pool.query(
      'INSERT INTO teacher_subjects (id,"teacherId",subject,"classId","academicYear") VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [randomUUID(), req.params.id, subject, classId, ay]
    );
    res.status(201).json({ assignment: result.rows[0] });
  }));

  router.delete('/:id/subjects/:assignmentId', auth, admin, wrap(async (req, res) => {
    const result = await pool.query('DELETE FROM teacher_subjects WHERE id=$1 AND "teacherId"=$2', [req.params.assignmentId, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Assignment not found.' });
    res.json({ ok: true });
  }));

  router.post('/:id/classes', auth, admin, wrap(async (req, res) => {
    const classId = str(req.body?.classId, 100);
    const ay = str(req.body?.academicYear, 20) || academicYear();
    const isClassTeacher = Boolean(req.body?.isClassTeacher);
    if (!classId || !validYear(ay)) return res.status(400).json({ error: 'Select a valid class and academic year.' });
    const result = await pool.query(
      `INSERT INTO teacher_classes (id,"teacherId","classId","academicYear","isClassTeacher")
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT ("teacherId","classId","academicYear") DO UPDATE SET "isClassTeacher"=EXCLUDED."isClassTeacher"
       RETURNING *`,
      [randomUUID(), req.params.id, classId, ay, isClassTeacher]
    );
    res.status(201).json({ assignment: result.rows[0] });
  }));

  router.delete('/:id/classes/:assignmentId', auth, admin, wrap(async (req, res) => {
    const result = await pool.query('DELETE FROM teacher_classes WHERE id=$1 AND "teacherId"=$2', [req.params.assignmentId, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Assignment not found.' });
    res.json({ ok: true });
  }));

  router.put('/:id/salary', auth, admin, wrap(async (req, res) => {
    const t = await pool.query('SELECT id FROM teachers WHERE id=$1', [req.params.id]);
    if (!t.rows[0]) return res.status(404).json({ error: 'Staff member not found.' });
    const effectiveFrom = str(req.body?.effectiveFrom, 20) || dateKey();
    if (!validDate(effectiveFrom)) return res.status(400).json({ error: 'Effective date must be YYYY-MM-DD.' });
    const result = await pool.query(
      `INSERT INTO staff_salaries ("teacherId","basicSalary",hra,allowances,"pfDeduction","taxDeduction","otherDeduction","effectiveFrom","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
       ON CONFLICT ("teacherId") DO UPDATE SET
        "basicSalary"=EXCLUDED."basicSalary", hra=EXCLUDED.hra, allowances=EXCLUDED.allowances,
        "pfDeduction"=EXCLUDED."pfDeduction", "taxDeduction"=EXCLUDED."taxDeduction",
        "otherDeduction"=EXCLUDED."otherDeduction", "effectiveFrom"=EXCLUDED."effectiveFrom", "updatedAt"=now()
       RETURNING *`,
      [req.params.id, num(req.body?.basicSalary), num(req.body?.hra), num(req.body?.allowances), num(req.body?.pfDeduction), num(req.body?.taxDeduction), num(req.body?.otherDeduction), effectiveFrom]
    );
    res.json({ salary: mapSalary(result.rows[0]) });
  }));

  router.post('/:id/evaluations', auth, admin, wrap(async (req, res) => {
    const ay = str(req.body?.academicYear, 20) || academicYear();
    const period = str(req.body?.period, 60);
    const clamp = (v: unknown) => Math.min(5, Math.max(1, Math.round(Number(v) || 3)));
    const p = clamp(req.body?.punctuality), tq = clamp(req.body?.teachingQuality), sk = clamp(req.body?.subjectKnowledge), se = clamp(req.body?.studentEngagement), pr = clamp(req.body?.professionalism);
    if (!validYear(ay) || !period) return res.status(400).json({ error: 'Select academic year and evaluation period.' });
    const overall = Number(((p + tq + sk + se + pr) / 5).toFixed(2));
    const result = await pool.query(
      `INSERT INTO teacher_evaluations (
        id,"teacherId","academicYear",period,punctuality,"teachingQuality","subjectKnowledge","studentEngagement",
        professionalism,"overallRating",strengths,improvements,comments,"evaluatedBy"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [randomUUID(), req.params.id, ay, period, p, tq, sk, se, pr, overall, str(req.body?.strengths, 500), str(req.body?.improvements, 500), str(req.body?.comments, 800), req.user?.email || req.user?.name || 'admin']
    );
    res.status(201).json({ evaluation: mapEvaluation(result.rows[0]) });
  }));

  router.delete('/:id/evaluations/:evalId', auth, admin, wrap(async (req, res) => {
    const result = await pool.query('DELETE FROM teacher_evaluations WHERE id=$1 AND "teacherId"=$2', [req.params.evalId, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Evaluation not found.' });
    res.json({ ok: true });
  }));

  router.post(
    '/:id/documents',
    auth,
    admin,
    express.json({ limit: '8mb' }),
    wrap(async (req, res) => {
      const t = await pool.query('SELECT id FROM teachers WHERE id=$1', [req.params.id]);
      if (!t.rows[0]) return res.status(404).json({ error: 'Staff member not found.' });
      const docType = str(req.body?.docType, 40) as StaffDocType;
      if (!STAFF_DOCUMENT_TYPES.some(d => d.value === docType)) return res.status(400).json({ error: 'Invalid document type.' });
      const fileName = basename(str(req.body?.fileName, 160) || 'document');
      const mime = str(req.body?.mimeType, 80).toLowerCase();
      const rawData = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
      const base64 = rawData.includes(',') ? rawData.split(',')[1] : rawData;
      const label = str(req.body?.label, 120) || staffDocLabel(docType);

      if (!ALLOWED_DOC_MIMES.has(mime)) return res.status(400).json({ error: 'Only JPEG, PNG, WebP images and PDF files are allowed.' });
      if (docType === 'photo' && !ALLOWED_PHOTO_MIMES.has(mime)) return res.status(400).json({ error: 'Employee photo must be JPEG, PNG, or WebP.' });
      if (!base64) return res.status(400).json({ error: 'File content is required.' });
      const buffer = Buffer.from(base64, 'base64');
      if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) return res.status(400).json({ error: 'File must be 5 MB or smaller.' });
      if (!hasValidMagicBytes(buffer, mime)) return res.status(400).json({ error: 'File content does not match declared file type.' });

      const storedName = `${randomUUID()}${MIME_EXTENSIONS[mime]}`;
      const targetPath = safeUploadPath(req.params.id, storedName);
      await mkdir(resolve(UPLOADS_ROOT, req.params.id.replace(/[^a-zA-Z0-9_-]/g, '')), { recursive: true });
      await writeFile(targetPath, buffer);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (docType === 'photo') {
          const old = await client.query('DELETE FROM staff_documents WHERE "teacherId"=$1 AND "docType"=\'photo\' RETURNING "storedName"', [req.params.id]);
          for (const row of old.rows) {
            await unlink(safeUploadPath(req.params.id, String(row.storedName))).catch(() => {});
          }
        }
        const inserted = await client.query(
          `INSERT INTO staff_documents (id,"teacherId","docType",label,"fileName","storedName","mimeType","fileSize","uploadedBy")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [randomUUID(), req.params.id, docType, label, fileName, storedName, mime, buffer.length, req.user?.email || req.user?.name || 'admin']
        );
        await client.query('COMMIT');
        res.status(201).json({ document: mapDoc(inserted.rows[0]) });
      } catch (err) {
        await client.query('ROLLBACK');
        await unlink(targetPath).catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    })
  );

  router.get('/:id/documents/:docId', auth, admin, wrap(async (req, res) => {
    const result = await pool.query('SELECT * FROM staff_documents WHERE id=$1 AND "teacherId"=$2', [req.params.docId, req.params.id]);
    const doc = result.rows[0];
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    const data = await readFile(safeUploadPath(req.params.id, String(doc.storedName)));
    const safeName = String(doc.fileName).replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', String(doc.mimeType));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.send(data);
  }));

  router.delete('/:id/documents/:docId', auth, admin, wrap(async (req, res) => {
    const deleted = await pool.query('DELETE FROM staff_documents WHERE id=$1 AND "teacherId"=$2 RETURNING "storedName"', [req.params.docId, req.params.id]);
    if (!deleted.rows[0]) return res.status(404).json({ error: 'Document not found.' });
    await unlink(safeUploadPath(req.params.id, String(deleted.rows[0].storedName))).catch(() => {});
    res.json({ ok: true });
  }));

  return router;
}
