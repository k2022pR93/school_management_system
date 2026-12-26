import express, { type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { pool } from './db';
import { dateKey, type User } from '../shared/model';
import { HOMEWORK_STATUSES, HOMEWORK_TYPES, isSubmissionLate } from '../shared/homework';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const UPLOADS_ROOT = resolve('uploads', 'homework');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIMES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'text/plain': '.txt',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx'
};

function str(v: unknown, max = 500): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function validDate(d: string): boolean { return /^\d{4}-\d{2}-\d{2}$/.test(d); }
function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function safePath(subDir: string, storedName: string): string {
  const safeSub = subDir.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = basename(storedName);
  const full = resolve(UPLOADS_ROOT, safeSub, safeName);
  if (!full.startsWith(UPLOADS_ROOT + sep)) throw new Error('Invalid upload path.');
  return full;
}

function verifyMagic(buffer: Buffer, mime: string): boolean {
  if (mime === 'image/png') return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (mime === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mime === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mime === 'application/pdf') return buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-';
  return true; // text/doc/docx allowed with MIME check
}

function decodeUpload(rawBase64: string, mimeType: string): { error?: string; buffer?: Buffer; ext?: string } {
  const ext = ALLOWED_MIMES[mimeType];
  if (!ext) return { error: 'Allowed file types: PDF, JPG, PNG, WEBP, TXT, DOC, DOCX.' };
  const cleaned = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
  if (!cleaned) return { error: 'Empty file data.' };
  const buffer = Buffer.from(cleaned, 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) return { error: 'File must be between 1 byte and 5 MB.' };
  if (!verifyMagic(buffer, mimeType)) return { error: 'File contents do not match the declared file type.' };
  return { buffer, ext };
}

async function teacherClassIds(teacherId?: string): Promise<string[]> {
  if (!teacherId) return [];
  const [lRes, tcRes] = await Promise.all([
    pool.query('SELECT DISTINCT "classId" FROM lessons WHERE "teacherId"=$1', [teacherId]),
    pool.query('SELECT DISTINCT "classId" FROM teacher_classes WHERE "teacherId"=$1', [teacherId])
  ]);
  return Array.from(new Set([...lRes.rows.map(r => String(r.classId)), ...tcRes.rows.map(r => String(r.classId))]));
}

async function studentClassIds(studentIds: string[]): Promise<string[]> {
  if (!studentIds.length) return [];
  const r = await pool.query('SELECT DISTINCT "classId" FROM students WHERE id = ANY($1::text[])', [studentIds]);
  return r.rows.map(x => String(x.classId));
}

function staffOnly(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin' && req.user?.role !== 'teacher') {
    return res.status(403).json({ error: 'Admin or teacher access required.' });
  }
  next();
}

function mapAttachment(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    homeworkId: String(r.homeworkId),
    fileName: String(r.fileName),
    mimeType: String(r.mimeType),
    fileSize: Number(r.fileSize || 0),
    uploadedBy: String(r.uploadedBy || ''),
    uploadedAt: r.uploadedAt ? new Date(r.uploadedAt as string).toISOString() : ''
  };
}

function mapSubmission(r: Record<string, unknown>, extra?: Record<string, unknown>) {
  return {
    id: String(r.id),
    homeworkId: String(r.homeworkId),
    homeworkTitle: extra?.homeworkTitle ? String(extra.homeworkTitle) : undefined,
    subject: extra?.subject ? String(extra.subject) : undefined,
    maxMarks: extra?.maxMarks !== undefined ? Number(extra.maxMarks) : undefined,
    dueDate: extra?.dueDate ? String(extra.dueDate) : undefined,
    studentId: String(r.studentId),
    studentName: extra?.studentName ? String(extra.studentName) : undefined,
    classId: extra?.classId ? String(extra.classId) : undefined,
    admissionNo: extra?.admissionNo ? String(extra.admissionNo) : undefined,
    submissionText: String(r.submissionText || ''),
    fileName: String(r.fileName || ''),
    mimeType: String(r.mimeType || ''),
    fileSize: Number(r.fileSize || 0),
    submittedAt: String(r.submittedAt || ''),
    status: String(r.status),
    marksObtained: r.marksObtained !== null && r.marksObtained !== undefined ? Number(r.marksObtained) : null,
    feedback: String(r.feedback || ''),
    evaluatedBy: String(r.evaluatedBy || ''),
    evaluatedAt: String(r.evaluatedAt || '')
  };
}

export function createHomeworkRouter(auth: RequestHandler, _admin: RequestHandler) {
  const router = express.Router();
  const largeJson = express.json({ limit: '8mb' });

  // ── List Homework (scoped by role) ──
  router.get('/', auth, wrap(async (req, res) => {
    const user = req.user!;
    const classIdFilter = str(req.query.classId, 100);
    const subjectFilter = str(req.query.subject, 120);
    const statusFilter = str(req.query.status, 20);

    let allowedClasses: string[] | null = null;
    if (user.role === 'teacher') allowedClasses = await teacherClassIds(user.teacherId);
    else if (user.role === 'student' || user.role === 'parent') allowedClasses = await studentClassIds(user.studentIds);

    if (allowedClasses && !allowedClasses.length) return res.json({ homework: [] });

    const clauses: string[] = [];
    const values: unknown[] = [];
    if (allowedClasses) { values.push(allowedClasses); clauses.push(`"classId" = ANY($${values.length}::text[])`); }
    if (classIdFilter) { values.push(classIdFilter); clauses.push(`"classId"=$${values.length}`); }
    if (subjectFilter) { values.push(subjectFilter); clauses.push(`lower(subject)=lower($${values.length})`); }
    if (statusFilter) { values.push(statusFilter); clauses.push(`status=$${values.length}`); }
    if (user.role === 'student' || user.role === 'parent') clauses.push(`status <> 'Draft'`);

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const hwRes = await pool.query(`SELECT * FROM homework ${where} ORDER BY "dueDate" DESC, "createdAt" DESC LIMIT 300`, values);
    const hwIds = hwRes.rows.map(h => String(h.id));
    if (!hwIds.length) return res.json({ homework: [] });

    const [attRes, subRes] = await Promise.all([
      pool.query('SELECT * FROM homework_attachments WHERE "homeworkId" = ANY($1::text[]) ORDER BY "uploadedAt" ASC', [hwIds]),
      pool.query('SELECT * FROM homework_submissions WHERE "homeworkId" = ANY($1::text[])', [hwIds])
    ]);

    const attMap = new Map<string, ReturnType<typeof mapAttachment>[]>();
    for (const a of attRes.rows) {
      const k = String(a.homeworkId);
      const list = attMap.get(k) || [];
      list.push(mapAttachment(a));
      attMap.set(k, list);
    }

    const homework = hwRes.rows.map(h => {
      const id = String(h.id);
      const subs = subRes.rows.filter(s => String(s.homeworkId) === id);
      const mySubRow = (user.role === 'student' || user.role === 'parent')
        ? subs.find(s => user.studentIds.includes(String(s.studentId)))
        : undefined;
      return {
        id,
        title: String(h.title),
        description: String(h.description || ''),
        homeworkType: String(h.homeworkType),
        classId: String(h.classId),
        subject: String(h.subject),
        teacherId: h.teacherId ? String(h.teacherId) : null,
        assignedDate: String(h.assignedDate),
        dueDate: String(h.dueDate),
        maxMarks: Number(h.maxMarks ?? 10),
        status: String(h.status),
        createdBy: String(h.createdBy || ''),
        createdAt: h.createdAt ? new Date(h.createdAt as string).toISOString() : '',
        attachments: attMap.get(id) || [],
        submissionCount: subs.length,
        evaluatedCount: subs.filter(s => s.status === 'Evaluated').length,
        mySubmission: mySubRow ? mapSubmission(mySubRow) : null
      };
    });
    res.json({ homework });
  }));

  // ── Create Homework ──
  router.post('/', auth, staffOnly, wrap(async (req, res) => {
    const title = str(req.body?.title, 180);
    const description = str(req.body?.description, 2000);
    const homeworkType = str(req.body?.homeworkType, 30) || 'Homework';
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 120);
    const assignedDate = str(req.body?.assignedDate, 20) || dateKey();
    const dueDate = str(req.body?.dueDate, 20);
    const maxMarks = num(req.body?.maxMarks, 10);
    const status = str(req.body?.status, 20) || 'Active';
    const teacherId = req.user?.teacherId || str(req.body?.teacherId, 100) || null;

    if (!title || !classId || !subject || !validDate(dueDate) || !validDate(assignedDate)) {
      return res.status(400).json({ error: 'Title, class, subject, assigned date, and due date are required.' });
    }
    if (!HOMEWORK_TYPES.includes(homeworkType as never)) return res.status(400).json({ error: 'Invalid homework type.' });
    if (!HOMEWORK_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });

    if (req.user?.role === 'teacher') {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(classId)) return res.status(403).json({ error: 'You can only assign homework to your assigned classes.' });
    }

    const r = await pool.query(
      `INSERT INTO homework (id,title,description,"homeworkType","classId",subject,"teacherId","assignedDate","dueDate","maxMarks",status,"createdBy")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [randomUUID(), title, description, homeworkType, classId, subject, teacherId, assignedDate, dueDate, maxMarks, status, req.user?.email || req.user?.name || 'staff']
    );
    res.status(201).json({ homework: { ...r.rows[0], maxMarks: Number(r.rows[0].maxMarks), attachments: [] } });
  }));

  router.patch('/:id', auth, staffOnly, wrap(async (req, res) => {
    const curRes = await pool.query('SELECT * FROM homework WHERE id=$1', [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Homework not found.' });
    if (req.user?.role === 'teacher') {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(String(cur.classId))) return res.status(403).json({ error: 'Access denied.' });
    }
    const status = str(req.body?.status, 20) || String(cur.status);
    const dueDate = str(req.body?.dueDate, 20) || String(cur.dueDate);
    if (!HOMEWORK_STATUSES.includes(status as never) || !validDate(dueDate)) return res.status(400).json({ error: 'Invalid status or due date.' });
    const r = await pool.query('UPDATE homework SET status=$1,"dueDate"=$2 WHERE id=$3 RETURNING *', [status, dueDate, req.params.id]);
    res.json({ homework: r.rows[0] });
  }));

  router.delete('/:id', auth, staffOnly, wrap(async (req, res) => {
    const curRes = await pool.query('SELECT "classId" FROM homework WHERE id=$1', [req.params.id]);
    if (!curRes.rows[0]) return res.status(404).json({ error: 'Homework not found.' });
    if (req.user?.role === 'teacher') {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(String(curRes.rows[0].classId))) return res.status(403).json({ error: 'Access denied.' });
    }
    await pool.query('DELETE FROM homework WHERE id=$1', [req.params.id]);
    await rm(join(UPLOADS_ROOT, req.params.id.replace(/[^a-zA-Z0-9_-]/g, '')), { recursive: true, force: true }).catch(() => {});
    res.json({ ok: true });
  }));

  // ── Homework File Attachments ──
  router.post('/:id/attachments', auth, staffOnly, largeJson, wrap(async (req, res) => {
    const hwRes = await pool.query('SELECT id,"classId" FROM homework WHERE id=$1', [req.params.id]);
    if (!hwRes.rows[0]) return res.status(404).json({ error: 'Homework not found.' });
    if (req.user?.role === 'teacher') {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(String(hwRes.rows[0].classId))) return res.status(403).json({ error: 'Access denied.' });
    }
    const fileName = basename(str(req.body?.fileName, 180) || 'attachment');
    const mimeType = str(req.body?.mimeType, 120);
    const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
    const decoded = decodeUpload(contentBase64, mimeType);
    if (decoded.error || !decoded.buffer || !decoded.ext) return res.status(400).json({ error: decoded.error });

    const id = randomUUID();
    const storedName = `${id}${decoded.ext}`;
    const dir = join(UPLOADS_ROOT, req.params.id.replace(/[^a-zA-Z0-9_-]/g, ''));
    await mkdir(dir, { recursive: true });
    const full = safePath(req.params.id, storedName);
    await writeFile(full, decoded.buffer);

    const r = await pool.query(
      `INSERT INTO homework_attachments (id,"homeworkId","fileName","storedName","mimeType","fileSize","uploadedBy")
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [id, req.params.id, fileName, storedName, mimeType, decoded.buffer.length, req.user?.email || req.user?.name || 'staff']
    );
    res.status(201).json({ attachment: mapAttachment(r.rows[0]) });
  }));

  router.get('/:id/attachments/:attId/download', auth, wrap(async (req, res) => {
    const r = await pool.query('SELECT * FROM homework_attachments WHERE id=$1 AND "homeworkId"=$2', [req.params.attId, req.params.id]);
    const att = r.rows[0];
    if (!att) return res.status(404).json({ error: 'Attachment not found.' });
    const buf = await readFile(safePath(req.params.id, String(att.storedName)));
    res.setHeader('Content-Type', String(att.mimeType));
    res.setHeader('Content-Disposition', `attachment; filename="${String(att.fileName).replace(/"/g, '')}"`);
    res.send(buf);
  }));

  router.delete('/:id/attachments/:attId', auth, staffOnly, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM homework_attachments WHERE id=$1 AND "homeworkId"=$2 RETURNING "storedName"', [req.params.attId, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Attachment not found.' });
    await unlink(safePath(req.params.id, String(r.rows[0].storedName))).catch(() => {});
    res.json({ ok: true });
  }));

  // ── Submissions & Teacher Evaluation ──
  router.get('/submissions', auth, staffOnly, wrap(async (req, res) => {
    const homeworkId = str(req.query.homeworkId, 100);
    const statusFilter = str(req.query.status, 20);
    const allowed = req.user?.role === 'teacher' ? await teacherClassIds(req.user.teacherId) : null;

    const [subRes, hwRes, stuRes] = await Promise.all([
      homeworkId
        ? pool.query('SELECT * FROM homework_submissions WHERE "homeworkId"=$1 ORDER BY "submittedAt" DESC', [homeworkId])
        : pool.query('SELECT * FROM homework_submissions ORDER BY "submittedAt" DESC LIMIT 300'),
      pool.query('SELECT id,title,"classId",subject,"maxMarks","dueDate" FROM homework'),
      pool.query('SELECT id,name,"admissionNo","classId" FROM students')
    ]);
    const hwMap = new Map(hwRes.rows.map(h => [String(h.id), h]));
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));

    const submissions = subRes.rows
      .map(s => {
        const hw = hwMap.get(String(s.homeworkId));
        const stu = stuMap.get(String(s.studentId));
        if (allowed && hw && !allowed.includes(String(hw.classId))) return null;
        if (statusFilter && String(s.status) !== statusFilter) return null;
        return mapSubmission(s, {
          homeworkTitle: hw?.title, subject: hw?.subject, maxMarks: hw?.maxMarks, dueDate: hw?.dueDate,
          studentName: stu?.name || 'Student', classId: stu?.classId, admissionNo: stu?.admissionNo
        });
      })
      .filter(Boolean);
    res.json({ submissions });
  }));

  router.post('/:id/submit', auth, largeJson, wrap(async (req, res) => {
    const user = req.user!;
    const hwRes = await pool.query('SELECT * FROM homework WHERE id=$1', [req.params.id]);
    const hw = hwRes.rows[0];
    if (!hw) return res.status(404).json({ error: 'Homework not found.' });

    const studentId = (user.role === 'student') ? (user.studentId || '') : str(req.body?.studentId, 100);
    if (!studentId) return res.status(400).json({ error: 'Student is required.' });
    if (user.role === 'parent') return res.status(403).json({ error: 'Parents cannot submit homework on behalf of a student.' });

    const submissionText = str(req.body?.submissionText, 3000);
    const fileNameRaw = str(req.body?.fileName, 180);
    const mimeType = str(req.body?.mimeType, 120);
    const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';

    let fileName = '', storedName = '', storedMime = '', fileSize = 0;
    if (contentBase64 && mimeType) {
      const decoded = decodeUpload(contentBase64, mimeType);
      if (decoded.error || !decoded.buffer || !decoded.ext) return res.status(400).json({ error: decoded.error });
      fileName = basename(fileNameRaw || 'submission');
      storedName = `sub-${randomUUID()}${decoded.ext}`;
      storedMime = mimeType;
      fileSize = decoded.buffer.length;
      const dir = join(UPLOADS_ROOT, `sub-${req.params.id.replace(/[^a-zA-Z0-9_-]/g, '')}`);
      await mkdir(dir, { recursive: true });
      await writeFile(safePath(`sub-${req.params.id}`, storedName), decoded.buffer);
    }

    if (!submissionText && !fileName) return res.status(400).json({ error: 'Enter answer text or attach a file.' });
    const today = dateKey();
    const status = isSubmissionLate(String(hw.dueDate), today) ? 'Late' : 'Submitted';
    const r = await pool.query(
      `INSERT INTO homework_submissions (id,"homeworkId","studentId","submissionText","fileName","storedName","mimeType","fileSize","submittedAt",status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT ("homeworkId","studentId") DO UPDATE SET
         "submissionText"=EXCLUDED."submissionText",
         "fileName"=CASE WHEN EXCLUDED."fileName"<>'' THEN EXCLUDED."fileName" ELSE homework_submissions."fileName" END,
         "storedName"=CASE WHEN EXCLUDED."storedName"<>'' THEN EXCLUDED."storedName" ELSE homework_submissions."storedName" END,
         "mimeType"=CASE WHEN EXCLUDED."mimeType"<>'' THEN EXCLUDED."mimeType" ELSE homework_submissions."mimeType" END,
         "fileSize"=CASE WHEN EXCLUDED."fileSize">0 THEN EXCLUDED."fileSize" ELSE homework_submissions."fileSize" END,
         "submittedAt"=EXCLUDED."submittedAt",
         status=EXCLUDED.status
       RETURNING *`,
      [randomUUID(), req.params.id, studentId, submissionText, fileName, storedName, storedMime, fileSize, today, status]
    );
    res.status(201).json({ submission: mapSubmission(r.rows[0]) });
  }));

  router.get('/submissions/:subId/download', auth, wrap(async (req, res) => {
    const r = await pool.query('SELECT * FROM homework_submissions WHERE id=$1', [req.params.subId]);
    const sub = r.rows[0];
    if (!sub || !sub.storedName) return res.status(404).json({ error: 'Submission attachment not found.' });
    const buf = await readFile(safePath(`sub-${String(sub.homeworkId)}`, String(sub.storedName)));
    res.setHeader('Content-Type', String(sub.mimeType));
    res.setHeader('Content-Disposition', `attachment; filename="${String(sub.fileName).replace(/"/g, '')}"`);
    res.send(buf);
  }));

  router.post('/submissions/:subId/evaluate', auth, staffOnly, wrap(async (req, res) => {
    const subRes = await pool.query('SELECT * FROM homework_submissions WHERE id=$1', [req.params.subId]);
    const sub = subRes.rows[0];
    if (!sub) return res.status(404).json({ error: 'Submission not found.' });
    const hwRes = await pool.query('SELECT "classId","maxMarks" FROM homework WHERE id=$1', [sub.homeworkId]);
    const hw = hwRes.rows[0];
    if (req.user?.role === 'teacher' && hw) {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(String(hw.classId))) return res.status(403).json({ error: 'Access denied.' });
    }
    const maxMarks = Number(hw?.maxMarks ?? 100);
    const status = req.body?.status === 'Resubmit' ? 'Resubmit' : 'Evaluated';
    const marksObtained = status === 'Evaluated' && req.body?.marksObtained !== '' && req.body?.marksObtained !== null && req.body?.marksObtained !== undefined
      ? Math.min(maxMarks, num(req.body.marksObtained, 0))
      : null;
    const feedback = str(req.body?.feedback, 600);
    const actor = req.user?.email || req.user?.name || 'teacher';
    const r = await pool.query(
      `UPDATE homework_submissions SET status=$1,"marksObtained"=$2,feedback=$3,"evaluatedBy"=$4,"evaluatedAt"=$5 WHERE id=$6 RETURNING *`,
      [status, marksObtained, feedback, actor, new Date().toISOString(), req.params.subId]
    );
    res.json({ submission: mapSubmission(r.rows[0]) });
  }));

  // ── Pending Homework Report ──
  router.get('/reports/pending', auth, staffOnly, wrap(async (req, res) => {
    const classId = str(req.query.classId, 100);
    const homeworkId = str(req.query.homeworkId, 100);
    const allowed = req.user?.role === 'teacher' ? await teacherClassIds(req.user.teacherId) : null;
    const today = dateKey();

    const [hwRes, stuRes, subRes] = await Promise.all([
      pool.query('SELECT * FROM homework WHERE status=\'Active\' ORDER BY "dueDate" ASC'),
      pool.query('SELECT id,name,"admissionNo","classId","fatherName","motherName","fatherPhone","motherPhone",phone FROM students WHERE status=\'Active\''),
      pool.query('SELECT "homeworkId","studentId",status FROM homework_submissions')
    ]);

    const subKeyMap = new Map(subRes.rows.map(s => [`${s.homeworkId}|${s.studentId}`, String(s.status)]));
    const rows: Record<string, unknown>[] = [];
    for (const h of hwRes.rows) {
      const hClass = String(h.classId);
      if (allowed && !allowed.includes(hClass)) continue;
      if (classId && hClass !== classId) continue;
      if (homeworkId && String(h.id) !== homeworkId) continue;
      const isOverdue = String(h.dueDate) < today;
      const classStudents = stuRes.rows.filter(s => String(s.classId) === hClass);
      for (const s of classStudents) {
        const st = subKeyMap.get(`${h.id}|${s.id}`);
        if (!st || st === 'Resubmit' || st === 'Late') {
          rows.push({
            homeworkId: String(h.id),
            title: String(h.title),
            classId: hClass,
            subject: String(h.subject),
            dueDate: String(h.dueDate),
            isOverdue,
            studentId: String(s.id),
            studentName: String(s.name),
            admissionNo: String(s.admissionNo || ''),
            parentName: String(s.fatherName || s.motherName || 'Parent / Guardian'),
            phone: String(s.fatherPhone || s.motherPhone || s.phone || ''),
            status: !st ? 'Missing' : st
          });
        }
      }
    }
    res.json({ rows });
  }));

  // ── Parent Notifications ──
  router.get('/notifications', auth, staffOnly, wrap(async (_req, res) => {
    const [nRes, stuRes] = await Promise.all([
      pool.query('SELECT * FROM homework_notifications ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    res.json({
      notifications: nRes.rows.map(r => ({
        id: String(r.id),
        homeworkId: r.homeworkId ? String(r.homeworkId) : null,
        studentId: String(r.studentId),
        studentName: stuMap.get(String(r.studentId)) || 'Student',
        recipientName: String(r.recipientName || ''),
        phone: String(r.phone || ''),
        message: String(r.message),
        provider: String(r.provider || 'Simulated (Log)'),
        status: String(r.status),
        sentBy: String(r.sentBy || ''),
        createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
      }))
    });
  }));

  router.post('/notifications/send', auth, staffOnly, wrap(async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [req.body];
    if (!items.length || items.length > 500) return res.status(400).json({ error: 'Provide between 1 and 500 notifications.' });
    const actor = req.user?.email || req.user?.name || 'staff';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const it of items) {
        const studentId = str(it?.studentId, 100);
        const homeworkId = str(it?.homeworkId, 100) || null;
        const recipientName = str(it?.recipientName, 140) || 'Parent / Guardian';
        const phone = str(it?.phone, 40) || 'Not on file';
        const message = str(it?.message, 600);
        if (!studentId || !message) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Student and message are required.' });
        }
        const status = phone === 'Not on file' ? 'Queued' : 'Sent';
        await client.query(
          `INSERT INTO homework_notifications (id,"homeworkId","studentId","recipientName",phone,message,provider,status,"sentBy")
           VALUES ($1,$2,$3,$4,$5,$6,'Simulated (Log)',$7,$8)`,
          [randomUUID(), homeworkId, studentId, recipientName, phone, message, status, actor]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ sent: items.length });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  return router;
}
