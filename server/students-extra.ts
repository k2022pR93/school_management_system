import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import express, { type Request, type Response, type NextFunction, type Router } from 'express';
import { academicYear, dateKey, type User } from '../shared/model';
import {
  buildFullName,
  docTypeLabel,
  DOCUMENT_TYPES,
  formatAdmissionNumber,
  GENDERS,
  PAYMENT_MODES,
  REG_FEE_STATUSES,
  REGISTRATION_STATUSES,
  REGISTRATION_TYPES,
  STUDENT_CATEGORIES,
  type DocType,
  type DuplicateStudentMatch
} from '../shared/studentProfile';
import { pool } from './db';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
type Middleware = (req: Request, res: Response, next: NextFunction) => void;
type PoolClientLike = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> };

const UPLOADS_ROOT = resolve('uploads', 'students');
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

function validDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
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

function safeUploadPath(studentId: string, storedName: string): string {
  const safeStudent = studentId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = basename(storedName);
  const full = resolve(UPLOADS_ROOT, safeStudent, safeName);
  if (!full.startsWith(UPLOADS_ROOT + sep)) throw new Error('Invalid upload path.');
  return full;
}

export async function generateAdmissionNo(client: PoolClientLike, yearText?: string): Promise<string> {
  const ay = yearText && validYear(yearText) ? yearText : academicYear();
  const year = ay.slice(0, 4);
  const res = await client.query(
    `INSERT INTO student_admission_counters (year, seq) VALUES ($1, 1)
     ON CONFLICT (year) DO UPDATE SET seq = student_admission_counters.seq + 1
     RETURNING seq`,
    [year]
  );
  return formatAdmissionNumber(ay, Number(res.rows[0].seq));
}

export async function recordStudentHistory(
  client: PoolClientLike,
  studentId: string,
  action: string,
  details: string,
  performedBy: string,
  previousStatus = '',
  newStatus = ''
) {
  await client.query(
    `INSERT INTO student_history (id, "studentId", action, details, "previousStatus", "newStatus", "performedBy")
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [randomUUID(), studentId, action, details, previousStatus, newStatus, performedBy]
  );
}

async function detectDuplicateStudents(
  client: PoolClientLike,
  input: { name: string; dateOfBirth: string; email: string; phone: string; aadhaarNo: string; excludeId?: string }
): Promise<DuplicateStudentMatch[]> {
  const matches = new Map<string, DuplicateStudentMatch>();
  const add = (row: Record<string, unknown>, reason: string) => {
    const id = String(row.id);
    const existing = matches.get(id);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    } else {
      matches.set(id, {
        id,
        admissionNo: String(row.admissionNo || ''),
        name: String(row.name || ''),
        email: String(row.email || ''),
        dateOfBirth: String(row.dateOfBirth || ''),
        status: String(row.status || ''),
        registrationStatus: String(row.registrationStatus || 'Approved'),
        reasons: [reason]
      });
    }
  };

  const name = input.name.trim().toLowerCase();
  const dob = input.dateOfBirth.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim();
  const aadhaar = input.aadhaarNo.trim().toLowerCase();
  const exclude = input.excludeId || '';

  if (email) {
    const res = await client.query('SELECT id,"admissionNo",name,email,"dateOfBirth",status,"registrationStatus" FROM students WHERE lower(email)=$1 AND id<>$2', [email, exclude]);
    for (const r of res.rows) add(r, 'Matching email');
  }
  if (name && dob) {
    const res = await client.query('SELECT id,"admissionNo",name,email,"dateOfBirth",status,"registrationStatus" FROM students WHERE lower(name)=$1 AND "dateOfBirth"=$2 AND id<>$3', [name, dob, exclude]);
    for (const r of res.rows) add(r, 'Matching name and date of birth');
  }
  if (aadhaar) {
    const res = await client.query('SELECT id,"admissionNo",name,email,"dateOfBirth",status,"registrationStatus" FROM students WHERE lower("aadhaarNo")=$1 AND id<>$2', [aadhaar, exclude]);
    for (const r of res.rows) add(r, 'Matching Aadhaar / Gov ID');
  }
  if (name && phone) {
    const res = await client.query('SELECT id,"admissionNo",name,email,"dateOfBirth",status,"registrationStatus" FROM students WHERE lower(name)=$1 AND phone=$2 AND id<>$3', [name, phone, exclude]);
    for (const r of res.rows) add(r, 'Matching name and phone');
  }

  return Array.from(matches.values());
}

function parseStudentPayload(body: Record<string, unknown>, isEdit: boolean) {
  const firstName = str(body.firstName, 100);
  const middleName = str(body.middleName, 100);
  const lastName = str(body.lastName, 100);
  const combinedName = buildFullName(firstName, middleName, lastName);
  const name = combinedName || str(body.name, 240);

  const data = {
    name,
    email: str(body.email, 160).toLowerCase(),
    classId: str(body.classId, 100),
    joined: str(body.joined, 20) || dateKey(),
    status: str(body.status, 20) || 'Active',
    admissionNo: str(body.admissionNo, 40),
    registrationType: str(body.registrationType, 30) || 'New',
    registrationStatus: str(body.registrationStatus, 30) || (isEdit ? 'Approved' : 'Pending'),
    academicYear: str(body.academicYear, 20) || academicYear(str(body.joined, 20) || dateKey()),
    section: str(body.section, 40),
    firstName: firstName || (name ? name.split(/\s+/)[0] : ''),
    middleName,
    lastName: lastName || (name.includes(' ') ? name.split(/\s+/).slice(1).join(' ') : ''),
    dateOfBirth: str(body.dateOfBirth, 20),
    gender: str(body.gender, 20),
    bloodGroup: str(body.bloodGroup, 10),
    nationality: str(body.nationality, 60),
    motherTongue: str(body.motherTongue, 60),
    phone: str(body.phone, 40),
    aadhaarNo: str(body.aadhaarNo, 40),
    category: str(body.category, 20) || 'General',
    caste: str(body.caste, 80),
    religion: str(body.religion, 80),
    fatherName: str(body.fatherName, 120),
    fatherPhone: str(body.fatherPhone, 40),
    fatherOccupation: str(body.fatherOccupation, 120),
    fatherEmail: str(body.fatherEmail, 160),
    motherName: str(body.motherName, 120),
    motherPhone: str(body.motherPhone, 40),
    motherOccupation: str(body.motherOccupation, 120),
    motherEmail: str(body.motherEmail, 160),
    guardianName: str(body.guardianName, 120),
    guardianRelation: str(body.guardianRelation, 60),
    guardianPhone: str(body.guardianPhone, 40),
    currentAddress: str(body.currentAddress, 500),
    permanentAddress: str(body.permanentAddress, 500),
    city: str(body.city, 80),
    state: str(body.state, 80),
    postalCode: str(body.postalCode, 20),
    country: str(body.country, 80),
    previousSchool: str(body.previousSchool, 160),
    previousClass: str(body.previousClass, 60),
    previousBoard: str(body.previousBoard, 80),
    tcNumber: str(body.tcNumber, 80),
    tcDate: str(body.tcDate, 20),
    previousPercentage: str(body.previousPercentage, 20),
    emergencyContactName: str(body.emergencyContactName, 120),
    emergencyContactRelation: str(body.emergencyContactRelation, 60),
    emergencyContactPhone: str(body.emergencyContactPhone, 40),
    allergies: str(body.allergies, 400),
    medicalConditions: str(body.medicalConditions, 400),
    medications: str(body.medications, 400),
    doctorName: str(body.doctorName, 120),
    doctorPhone: str(body.doctorPhone, 40),
    regFeeAmount: str(body.regFeeAmount, 20) || '0',
    regFeeStatus: str(body.regFeeStatus, 20) || 'Pending',
    regFeeReceiptNo: str(body.regFeeReceiptNo, 80),
    regFeePaidDate: str(body.regFeePaidDate, 20),
    regFeePaymentMode: str(body.regFeePaymentMode, 40)
  };

  if (!data.name) return { error: 'Student name is required.', data };
  if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { error: 'Valid student email is required.', data };
  if (!data.classId) return { error: 'Class selection is required.', data };
  if (!validDate(data.joined)) return { error: 'Valid joined / registration date is required.', data };
  if (!['Active', 'Inactive'].includes(data.status)) return { error: 'Status must be Active or Inactive.', data };
  if (data.dateOfBirth && !validDate(data.dateOfBirth)) return { error: 'Date of birth must be YYYY-MM-DD.', data };
  if (data.gender && !GENDERS.includes(data.gender as never)) return { error: 'Invalid gender.', data };
  if (!STUDENT_CATEGORIES.includes(data.category as never)) return { error: 'Category must be General, OBC, SC, or ST.', data };
  if (!REGISTRATION_TYPES.includes(data.registrationType as never)) return { error: 'Invalid registration type.', data };
  if (!REGISTRATION_STATUSES.includes(data.registrationStatus as never)) return { error: 'Invalid registration status.', data };
  if (data.academicYear && !validYear(data.academicYear)) return { error: 'Academic year must use YYYY-YYYY format.', data };
  if (data.tcDate && !validDate(data.tcDate)) return { error: 'TC date must be YYYY-MM-DD.', data };
  if (data.regFeePaidDate && !validDate(data.regFeePaidDate)) return { error: 'Fee paid date must be YYYY-MM-DD.', data };
  if (!Number.isFinite(Number(data.regFeeAmount)) || Number(data.regFeeAmount) < 0) return { error: 'Registration fee amount must be non-negative.', data };
  if (!REG_FEE_STATUSES.includes(data.regFeeStatus as never)) return { error: 'Invalid registration fee status.', data };
  if (data.regFeePaymentMode && !PAYMENT_MODES.includes(data.regFeePaymentMode as never)) return { error: 'Invalid payment mode.', data };
  return { error: '', data };
}

function mapDoc(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    docType: String(row.docType) as DocType,
    label: String(row.label),
    fileName: String(row.fileName),
    mimeType: String(row.mimeType),
    fileSize: Number(row.fileSize),
    uploadedBy: String(row.uploadedBy || ''),
    uploadedAt: new Date(String(row.uploadedAt)).toISOString()
  };
}

function mapHistory(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    action: String(row.action),
    details: String(row.details),
    previousStatus: String(row.previousStatus || ''),
    newStatus: String(row.newStatus || ''),
    performedBy: String(row.performedBy || ''),
    createdAt: new Date(String(row.createdAt)).toISOString()
  };
}

export async function cleanupStudentUploads(studentId: string) {
  const dir = join(UPLOADS_ROOT, studentId.replace(/[^a-zA-Z0-9_-]/g, ''));
  if (resolve(dir).startsWith(UPLOADS_ROOT + sep)) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export function createStudentExtraRouter(auth: Middleware, admin: Middleware): Router {
  const router = express.Router();

  router.get('/next-admission-no', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20) || academicYear();
    const year = validYear(ay) ? ay.slice(0, 4) : academicYear().slice(0, 4);
    const result = await pool.query('SELECT seq FROM student_admission_counters WHERE year=$1', [year]);
    const nextSeq = Number(result.rows[0]?.seq || 0) + 1;
    res.json({ admissionNo: formatAdmissionNumber(`${year}-${Number(year) + 1}`, nextSeq) });
  }));

  router.post('/check-duplicate', auth, admin, wrap(async (req, res) => {
    const body = req.body || {};
    const name = buildFullName(str(body.firstName, 100), str(body.middleName, 100), str(body.lastName, 100)) || str(body.name, 240);
    const duplicates = await detectDuplicateStudents(pool, {
      name,
      dateOfBirth: str(body.dateOfBirth, 20),
      email: str(body.email, 160),
      phone: str(body.phone, 40),
      aadhaarNo: str(body.aadhaarNo, 40),
      excludeId: str(body.excludeId, 100) || undefined
    });
    res.json({ duplicates });
  }));

  router.post('/', auth, admin, wrap(async (req, res) => {
    const { error, data } = parseStudentPayload(req.body || {}, false);
    if (error) return res.status(400).json({ error });

    const allowDuplicate = Boolean(req.body?.allowDuplicate);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (!allowDuplicate) {
        const duplicates = await detectDuplicateStudents(client, {
          name: data.name,
          dateOfBirth: data.dateOfBirth,
          email: data.email,
          phone: data.phone,
          aadhaarNo: data.aadhaarNo
        });
        if (duplicates.length) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            error: 'Possible duplicate student detected. Review the matching record(s) before saving.',
            duplicates
          });
        }
      }

      const cls = await client.query('SELECT section FROM classes WHERE id=$1', [data.classId]);
      if (!cls.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Selected class does not exist.' });
      }
      const section = data.section || String(cls.rows[0].section || '');
      const id = randomUUID();
      const admissionNo = data.admissionNo || await generateAdmissionNo(client, data.academicYear);
      const actor = req.user?.email || req.user?.name || 'admin';
      const studentStatus = data.registrationStatus === 'Pending' || data.registrationStatus === 'Rejected' || data.registrationStatus === 'Transferred'
        ? 'Inactive'
        : data.status;

      const inserted = await client.query(
        `INSERT INTO students (
          id, name, email, "classId", joined, status,
          "admissionNo", "registrationType", "registrationStatus", "academicYear", section,
          "firstName", "middleName", "lastName", "dateOfBirth", gender, "bloodGroup",
          nationality, "motherTongue", phone, "aadhaarNo", category, caste, religion,
          "fatherName", "fatherPhone", "fatherOccupation", "fatherEmail",
          "motherName", "motherPhone", "motherOccupation", "motherEmail",
          "guardianName", "guardianRelation", "guardianPhone",
          "currentAddress", "permanentAddress", city, state, "postalCode", country,
          "previousSchool", "previousClass", "previousBoard", "tcNumber", "tcDate", "previousPercentage",
          "emergencyContactName", "emergencyContactRelation", "emergencyContactPhone",
          allergies, "medicalConditions", medications, "doctorName", "doctorPhone",
          "regFeeAmount", "regFeeStatus", "regFeeReceiptNo", "regFeePaidDate", "regFeePaymentMode"
        ) VALUES (
          $1,$2,$3,$4,$5,$6,
          $7,$8,$9,$10,$11,
          $12,$13,$14,$15,$16,$17,
          $18,$19,$20,$21,$22,$23,$24,
          $25,$26,$27,$28,
          $29,$30,$31,$32,
          $33,$34,$35,
          $36,$37,$38,$39,$40,$41,
          $42,$43,$44,$45,$46,$47,
          $48,$49,$50,
          $51,$52,$53,$54,$55,
          $56,$57,$58,$59,$60
        ) RETURNING *`,
        [
          id, data.name, data.email, data.classId, data.joined, studentStatus,
          admissionNo, data.registrationType, data.registrationStatus, data.academicYear, section,
          data.firstName, data.middleName, data.lastName, data.dateOfBirth, data.gender, data.bloodGroup,
          data.nationality, data.motherTongue, data.phone, data.aadhaarNo, data.category, data.caste, data.religion,
          data.fatherName, data.fatherPhone, data.fatherOccupation, data.fatherEmail,
          data.motherName, data.motherPhone, data.motherOccupation, data.motherEmail,
          data.guardianName, data.guardianRelation, data.guardianPhone,
          data.currentAddress, data.permanentAddress, data.city, data.state, data.postalCode, data.country,
          data.previousSchool, data.previousClass, data.previousBoard, data.tcNumber, data.tcDate, data.previousPercentage,
          data.emergencyContactName, data.emergencyContactRelation, data.emergencyContactPhone,
          data.allergies, data.medicalConditions, data.medications, data.doctorName, data.doctorPhone,
          data.regFeeAmount, data.regFeeStatus, data.regFeeReceiptNo, data.regFeePaidDate, data.regFeePaymentMode
        ]
      );

      await recordStudentHistory(
        client,
        id,
        'Created',
        `Student registered with admission number ${admissionNo} (${data.registrationType}, ${data.academicYear})${allowDuplicate ? ' [duplicate override confirmed]' : ''}.`,
        actor,
        '',
        data.registrationStatus
      );
      await client.query('COMMIT');
      res.status(201).json({ student: inserted.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.put('/:id', auth, admin, wrap(async (req, res) => {
    const { error, data } = parseStudentPayload(req.body || {}, true);
    if (error) return res.status(400).json({ error });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM students WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!existing.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Student not found.' });
      }
      const prev = existing.rows[0];
      const cls = await client.query('SELECT section FROM classes WHERE id=$1', [data.classId]);
      if (!cls.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Selected class does not exist.' });
      }
      const section = data.section || String(cls.rows[0].section || '');
      const admissionNo = String(prev.admissionNo || '') || data.admissionNo || await generateAdmissionNo(client, data.academicYear);
      const actor = req.user?.email || req.user?.name || 'admin';

      const updated = await client.query(
        `UPDATE students SET
          name=$1, email=$2, "classId"=$3, joined=$4, status=$5,
          "admissionNo"=$6, "registrationType"=$7, "registrationStatus"=$8, "academicYear"=$9, section=$10,
          "firstName"=$11, "middleName"=$12, "lastName"=$13, "dateOfBirth"=$14, gender=$15, "bloodGroup"=$16,
          nationality=$17, "motherTongue"=$18, phone=$19, "aadhaarNo"=$20, category=$21, caste=$22, religion=$23,
          "fatherName"=$24, "fatherPhone"=$25, "fatherOccupation"=$26, "fatherEmail"=$27,
          "motherName"=$28, "motherPhone"=$29, "motherOccupation"=$30, "motherEmail"=$31,
          "guardianName"=$32, "guardianRelation"=$33, "guardianPhone"=$34,
          "currentAddress"=$35, "permanentAddress"=$36, city=$37, state=$38, "postalCode"=$39, country=$40,
          "previousSchool"=$41, "previousClass"=$42, "previousBoard"=$43, "tcNumber"=$44, "tcDate"=$45, "previousPercentage"=$46,
          "emergencyContactName"=$47, "emergencyContactRelation"=$48, "emergencyContactPhone"=$49,
          allergies=$50, "medicalConditions"=$51, medications=$52, "doctorName"=$53, "doctorPhone"=$54,
          "regFeeAmount"=$55, "regFeeStatus"=$56, "regFeeReceiptNo"=$57, "regFeePaidDate"=$58, "regFeePaymentMode"=$59
         WHERE id=$60 RETURNING *`,
        [
          data.name, data.email, data.classId, data.joined, data.status,
          admissionNo, data.registrationType, data.registrationStatus, data.academicYear, section,
          data.firstName, data.middleName, data.lastName, data.dateOfBirth, data.gender, data.bloodGroup,
          data.nationality, data.motherTongue, data.phone, data.aadhaarNo, data.category, data.caste, data.religion,
          data.fatherName, data.fatherPhone, data.fatherOccupation, data.fatherEmail,
          data.motherName, data.motherPhone, data.motherOccupation, data.motherEmail,
          data.guardianName, data.guardianRelation, data.guardianPhone,
          data.currentAddress, data.permanentAddress, data.city, data.state, data.postalCode, data.country,
          data.previousSchool, data.previousClass, data.previousBoard, data.tcNumber, data.tcDate, data.previousPercentage,
          data.emergencyContactName, data.emergencyContactRelation, data.emergencyContactPhone,
          data.allergies, data.medicalConditions, data.medications, data.doctorName, data.doctorPhone,
          data.regFeeAmount, data.regFeeStatus, data.regFeeReceiptNo, data.regFeePaidDate, data.regFeePaymentMode,
          req.params.id
        ]
      );

      await recordStudentHistory(
        client,
        req.params.id,
        'Updated',
        `Student profile updated for ${data.name}.`,
        actor,
        String(prev.registrationStatus || 'Approved'),
        data.registrationStatus
      );
      await client.query('COMMIT');
      res.json({ student: updated.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.get('/:id/profile', auth, admin, wrap(async (req, res) => {
    const stu = await pool.query(
      `SELECT s.*,
        coalesce((SELECT d.id FROM student_documents d WHERE d."studentId"=s.id AND d."docType"='photo' ORDER BY d."uploadedAt" DESC LIMIT 1), '') AS "photoDocId"
       FROM students s WHERE s.id=$1`,
      [req.params.id]
    );
    if (!stu.rows[0]) return res.status(404).json({ error: 'Student not found.' });
    const docs = await pool.query('SELECT * FROM student_documents WHERE "studentId"=$1 ORDER BY "uploadedAt" DESC', [req.params.id]);
    const hist = await pool.query('SELECT * FROM student_history WHERE "studentId"=$1 ORDER BY "createdAt" DESC', [req.params.id]);
    res.json({ student: stu.rows[0], documents: docs.rows.map(mapDoc), history: hist.rows.map(mapHistory) });
  }));

  router.post('/:id/decision', auth, admin, wrap(async (req, res) => {
    const decision = str(req.body?.decision, 20);
    const reviewNote = str(req.body?.reviewNote, 500);
    if (decision !== 'Approve' && decision !== 'Reject') return res.status(400).json({ error: 'Decision must be Approve or Reject.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM students WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!existing.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Student not found.' });
      }
      const prev = existing.rows[0];
      const actor = req.user?.email || req.user?.name || 'admin';
      const newRegStatus = decision === 'Approve' ? 'Approved' : 'Rejected';
      const newStatus = decision === 'Approve' ? 'Active' : 'Inactive';
      const updated = await client.query(
        `UPDATE students SET "registrationStatus"=$1, status=$2, "reviewNote"=$3, "reviewedBy"=$4, "reviewedAt"=$5
         WHERE id=$6 RETURNING *`,
        [newRegStatus, newStatus, reviewNote, actor, new Date().toISOString(), req.params.id]
      );
      await recordStudentHistory(
        client,
        req.params.id,
        decision === 'Approve' ? 'Approved' : 'Rejected',
        `Admission ${newRegStatus.toLowerCase()}${reviewNote ? `: ${reviewNote}` : '.'}`,
        actor,
        String(prev.registrationStatus || ''),
        newRegStatus
      );
      await client.query('COMMIT');
      res.json({ student: updated.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.patch('/:id/fee', auth, admin, wrap(async (req, res) => {
    const amount = str(req.body?.regFeeAmount, 20) || '0';
    const feeStatus = str(req.body?.regFeeStatus, 20);
    const receiptNo = str(req.body?.regFeeReceiptNo, 80);
    const paidDate = str(req.body?.regFeePaidDate, 20);
    const paymentMode = str(req.body?.regFeePaymentMode, 40);

    if (!Number.isFinite(Number(amount)) || Number(amount) < 0) return res.status(400).json({ error: 'Enter a valid fee amount.' });
    if (!REG_FEE_STATUSES.includes(feeStatus as never)) return res.status(400).json({ error: 'Invalid fee status.' });
    if (paidDate && !validDate(paidDate)) return res.status(400).json({ error: 'Paid date must be YYYY-MM-DD.' });
    if (paymentMode && !PAYMENT_MODES.includes(paymentMode as never)) return res.status(400).json({ error: 'Invalid payment mode.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT "registrationStatus" FROM students WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!existing.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Student not found.' });
      }
      const actor = req.user?.email || req.user?.name || 'admin';
      const effectiveDate = feeStatus === 'Paid' ? (paidDate || dateKey()) : paidDate;
      const effectiveReceipt = feeStatus === 'Paid' ? (receiptNo || `RCP-${Date.now().toString().slice(-6)}`) : receiptNo;
      const updated = await client.query(
        `UPDATE students SET "regFeeAmount"=$1, "regFeeStatus"=$2, "regFeeReceiptNo"=$3, "regFeePaidDate"=$4, "regFeePaymentMode"=$5
         WHERE id=$6 RETURNING *`,
        [amount, feeStatus, effectiveReceipt, effectiveDate, paymentMode, req.params.id]
      );
      await recordStudentHistory(
        client,
        req.params.id,
        'Fee Updated',
        `Registration fee updated to ${amount} (${feeStatus})${paymentMode ? ` via ${paymentMode}` : ''}${effectiveReceipt ? `, Receipt: ${effectiveReceipt}` : ''}.`,
        actor,
        String(existing.rows[0].registrationStatus || ''),
        String(existing.rows[0].registrationStatus || '')
      );
      await client.query('COMMIT');
      res.json({ student: updated.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.post('/:id/transfer', auth, admin, wrap(async (req, res) => {
    const mode = str(req.body?.mode, 30);
    if (mode !== 'Transfer' && mode !== 'Re-admission') return res.status(400).json({ error: 'Mode must be Transfer or Re-admission.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM students WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!existing.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Student not found.' });
      }
      const prev = existing.rows[0];
      const actor = req.user?.email || req.user?.name || 'admin';

      if (mode === 'Transfer') {
        const transferSchool = str(req.body?.transferSchool, 160);
        const transferDate = str(req.body?.transferDate, 20) || dateKey();
        const transferReason = str(req.body?.transferReason, 500);
        if (!validDate(transferDate)) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Transfer date must be YYYY-MM-DD.' });
        }
        const updated = await client.query(
          `UPDATE students SET "registrationStatus"='Transferred', status='Inactive', "transferSchool"=$1, "transferDate"=$2, "transferReason"=$3
           WHERE id=$4 RETURNING *`,
          [transferSchool, transferDate, transferReason, req.params.id]
        );
        await recordStudentHistory(
          client,
          req.params.id,
          'Transferred',
          `Student transferred${transferSchool ? ` to ${transferSchool}` : ''} on ${transferDate}${transferReason ? `. Reason: ${transferReason}` : '.'}`,
          actor,
          String(prev.registrationStatus || ''),
          'Transferred'
        );
        await client.query('COMMIT');
        res.json({ student: updated.rows[0] });
        return;
      }

      const ay = str(req.body?.academicYear, 20);
      const classId = str(req.body?.classId, 100);
      const section = str(req.body?.section, 40);
      const note = str(req.body?.reason, 500);
      if (!validYear(ay) || !classId) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Select a valid academic year and class for re-admission.' });
      }
      const cls = await client.query('SELECT section FROM classes WHERE id=$1', [classId]);
      if (!cls.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Selected class does not exist.' });
      }
      const effectiveSection = section || String(cls.rows[0].section || '');
      const updated = await client.query(
        `UPDATE students SET "registrationStatus"='Re-admitted', "registrationType"='Re-admission', status='Active',
          "academicYear"=$1, "classId"=$2, section=$3, "transferSchool"='', "transferDate"='', "transferReason"=''
         WHERE id=$4 RETURNING *`,
        [ay, classId, effectiveSection, req.params.id]
      );
      await recordStudentHistory(
        client,
        req.params.id,
        'Re-admitted',
        `Student re-admitted for ${ay}${note ? `. Note: ${note}` : '.'}`,
        actor,
        String(prev.registrationStatus || ''),
        'Re-admitted'
      );
      await client.query('COMMIT');
      res.json({ student: updated.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.post(
    '/:id/documents',
    auth,
    admin,
    express.json({ limit: '8mb' }),
    wrap(async (req, res) => {
      const stu = await pool.query('SELECT id,"registrationStatus" FROM students WHERE id=$1', [req.params.id]);
      if (!stu.rows[0]) return res.status(404).json({ error: 'Student not found.' });

      const docType = str(req.body?.docType, 40) as DocType;
      if (!DOCUMENT_TYPES.some(d => d.value === docType)) return res.status(400).json({ error: 'Invalid document type.' });

      const fileName = basename(str(req.body?.fileName, 160) || 'document');
      const mime = str(req.body?.mimeType, 80).toLowerCase();
      const rawData = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
      const base64 = rawData.includes(',') ? rawData.split(',')[1] : rawData;
      const label = str(req.body?.label, 120) || docTypeLabel(docType);

      if (!ALLOWED_DOC_MIMES.has(mime)) return res.status(400).json({ error: 'Only JPEG, PNG, WebP images and PDF files are allowed.' });
      if (docType === 'photo' && !ALLOWED_PHOTO_MIMES.has(mime)) return res.status(400).json({ error: 'Student photo must be JPEG, PNG, or WebP.' });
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
        if (docType === 'photo' || docType === 'birth_certificate') {
          const old = await client.query('DELETE FROM student_documents WHERE "studentId"=$1 AND "docType"=$2 RETURNING "storedName"', [req.params.id, docType]);
          for (const row of old.rows) {
            await unlink(safeUploadPath(req.params.id, String(row.storedName))).catch(() => {});
          }
        }
        const actor = req.user?.email || req.user?.name || 'admin';
        const inserted = await client.query(
          `INSERT INTO student_documents (id,"studentId","docType",label,"fileName","storedName","mimeType","fileSize","uploadedBy")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [randomUUID(), req.params.id, docType, label, fileName, storedName, mime, buffer.length, actor]
        );
        await recordStudentHistory(
          client,
          req.params.id,
          'Document Uploaded',
          `Uploaded ${label} (${fileName}).`,
          actor,
          String(stu.rows[0].registrationStatus || ''),
          String(stu.rows[0].registrationStatus || '')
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
    const result = await pool.query('SELECT * FROM student_documents WHERE id=$1 AND "studentId"=$2', [req.params.docId, req.params.id]);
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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const deleted = await client.query('DELETE FROM student_documents WHERE id=$1 AND "studentId"=$2 RETURNING *', [req.params.docId, req.params.id]);
      if (!deleted.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Document not found.' });
      }
      const doc = deleted.rows[0];
      const stu = await client.query('SELECT "registrationStatus" FROM students WHERE id=$1', [req.params.id]);
      const actor = req.user?.email || req.user?.name || 'admin';
      await recordStudentHistory(
        client,
        req.params.id,
        'Document Deleted',
        `Removed ${String(doc.label)} (${String(doc.fileName)}).`,
        actor,
        stu.rows[0] ? String(stu.rows[0].registrationStatus || '') : '',
        stu.rows[0] ? String(stu.rows[0].registrationStatus || '') : ''
      );
      await client.query('COMMIT');
      await unlink(safeUploadPath(req.params.id, String(doc.storedName))).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.post('/:id/id-card-log', auth, admin, wrap(async (req, res) => {
    const stu = await pool.query('SELECT "admissionNo","registrationStatus" FROM students WHERE id=$1', [req.params.id]);
    if (!stu.rows[0]) return res.status(404).json({ error: 'Student not found.' });
    const actor = req.user?.email || req.user?.name || 'admin';
    await recordStudentHistory(
      pool,
      req.params.id,
      'ID Card Generated',
      `Student ID card generated${stu.rows[0].admissionNo ? ` for ${String(stu.rows[0].admissionNo)}` : ''}.`,
      actor,
      String(stu.rows[0].registrationStatus || ''),
      String(stu.rows[0].registrationStatus || '')
    );
    res.json({ ok: true });
  }));

  return router;
}
