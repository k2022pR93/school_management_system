import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { pool } from './db';
import { dateKey, type User } from '../shared/model';
import {
  computeAttendanceStats,
  DEVICE_TARGET_TYPES,
  parseQrPayload,
  SMS_CATEGORIES,
  STAFF_ATTENDANCE_STATUSES_LIST,
  statusFromPunchTime,
  STUDENT_ATTENDANCE_STATUSES,
  type AttendanceSettings
} from '../shared/attendance';

type AuthRequest = Request & { user?: User & { studentIds?: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(v: unknown, max = 300): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function validDate(d: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(d);
}
function validMonth(m: string): boolean {
  return /^\d{4}-\d{2}$/.test(m);
}
function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}
function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function getSettings(): Promise<AttendanceSettings> {
  const r = await pool.query('SELECT * FROM attendance_settings WHERE id=\'default\'');
  const row = r.rows[0];
  if (!row) {
    return {
      id: 'default',
      lowAttendanceThreshold: 75,
      lateCutoffTime: '09:15',
      halfDayWeight: 0.5,
      lateCountsPresent: true
    };
  }
  return {
    id: String(row.id),
    lowAttendanceThreshold: Number(row.lowAttendanceThreshold ?? 75),
    lateCutoffTime: String(row.lateCutoffTime || '09:15'),
    halfDayWeight: Number(row.halfDayWeight ?? 0.5),
    lateCountsPresent: Boolean(row.lateCountsPresent ?? true),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : ''
  };
}

function mapCorrection(r: Record<string, unknown>, personName = '') {
  return {
    id: String(r.id),
    targetType: String(r.targetType),
    personId: String(r.personId),
    personName,
    date: String(r.date),
    originalStatus: String(r.originalStatus || ''),
    requestedStatus: String(r.requestedStatus),
    reason: String(r.reason),
    status: String(r.status),
    requestedBy: String(r.requestedBy || ''),
    reviewedBy: String(r.reviewedBy || ''),
    reviewNote: String(r.reviewNote || ''),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : '',
    reviewedAt: String(r.reviewedAt || '')
  };
}

function mapSms(r: Record<string, unknown>, studentName = '') {
  return {
    id: String(r.id),
    studentId: r.studentId ? String(r.studentId) : null,
    studentName,
    recipientName: String(r.recipientName || ''),
    phone: String(r.phone || ''),
    category: String(r.category),
    message: String(r.message),
    provider: String(r.provider || 'Simulated (Log)'),
    status: String(r.status),
    sentBy: String(r.sentBy || ''),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

function mapDevice(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name),
    deviceCode: String(r.deviceCode),
    location: String(r.location || ''),
    targetType: String(r.targetType),
    apiKeyPreview: String(r.apiKeyPreview || ''),
    status: String(r.status),
    lastSyncAt: String(r.lastSyncAt || ''),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

function mapBioLog(r: Record<string, unknown>, personName = '') {
  return {
    id: String(r.id),
    deviceId: r.deviceId ? String(r.deviceId) : null,
    deviceCode: String(r.deviceCode || ''),
    personCode: String(r.personCode),
    userType: String(r.userType),
    personId: r.personId ? String(r.personId) : null,
    personName,
    direction: String(r.direction),
    punchedAt: String(r.punchedAt),
    attendanceDate: String(r.attendanceDate),
    markedStatus: String(r.markedStatus || ''),
    matchStatus: String(r.matchStatus),
    note: String(r.note || ''),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

function mapQrSession(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    token: String(r.token),
    classId: String(r.classId),
    date: String(r.date),
    expiresAt: String(r.expiresAt),
    createdBy: String(r.createdBy || ''),
    active: Boolean(r.active),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

function mapQrLog(r: Record<string, unknown>, personName = '') {
  return {
    id: String(r.id),
    sessionId: r.sessionId ? String(r.sessionId) : null,
    userType: String(r.userType),
    personId: String(r.personId),
    personName,
    code: String(r.code),
    attendanceDate: String(r.attendanceDate),
    markedStatus: String(r.markedStatus),
    scannedBy: String(r.scannedBy || ''),
    source: String(r.source || 'QR Scanner'),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

async function resolvePerson(
  code: string,
  hint: 'student' | 'staff' | 'both' | 'raw'
): Promise<{ userType: 'student' | 'staff'; id: string; name: string } | null> {
  const clean = code.trim();
  if (!clean) return null;
  if (hint === 'student' || hint === 'both' || hint === 'raw') {
    const s = await pool.query(
      'SELECT id, name FROM students WHERE id=$1 OR lower("admissionNo")=lower($1) OR lower(email)=lower($1) LIMIT 1',
      [clean]
    );
    if (s.rows[0]) return { userType: 'student', id: String(s.rows[0].id), name: String(s.rows[0].name) };
  }
  if (hint === 'staff' || hint === 'both' || hint === 'raw') {
    const t = await pool.query(
      'SELECT id, name FROM teachers WHERE id=$1 OR lower("employeeId")=lower($1) OR lower(email)=lower($1) LIMIT 1',
      [clean]
    );
    if (t.rows[0]) return { userType: 'staff', id: String(t.rows[0].id), name: String(t.rows[0].name) };
  }
  return null;
}

export function createAttendanceMgmtRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  // ── Settings ──
  router.get('/settings', auth, admin, wrap(async (_req, res) => {
    res.json({ settings: await getSettings() });
  }));

  router.put('/settings', auth, admin, wrap(async (req, res) => {
    const threshold = Math.max(1, Math.min(100, Number(req.body?.lowAttendanceThreshold ?? 75)));
    const lateCutoffTime = str(req.body?.lateCutoffTime, 10) || '09:15';
    const halfDayWeight = Math.max(0, Math.min(1, Number(req.body?.halfDayWeight ?? 0.5)));
    const lateCountsPresent = req.body?.lateCountsPresent !== false;
    if (!/^\d{2}:\d{2}$/.test(lateCutoffTime)) {
      return res.status(400).json({ error: 'Late cutoff time must use HH:MM format.' });
    }
    const r = await pool.query(
      `INSERT INTO attendance_settings (id,"lowAttendanceThreshold","lateCutoffTime","halfDayWeight","lateCountsPresent","updatedAt")
       VALUES ('default',$1,$2,$3,$4,now())
       ON CONFLICT (id) DO UPDATE SET
         "lowAttendanceThreshold"=EXCLUDED."lowAttendanceThreshold",
         "lateCutoffTime"=EXCLUDED."lateCutoffTime",
         "halfDayWeight"=EXCLUDED."halfDayWeight",
         "lateCountsPresent"=EXCLUDED."lateCountsPresent",
         "updatedAt"=now()
       RETURNING *`,
      [threshold, lateCutoffTime, halfDayWeight, lateCountsPresent]
    );
    const row = r.rows[0];
    res.json({
      settings: {
        id: String(row.id),
        lowAttendanceThreshold: Number(row.lowAttendanceThreshold),
        lateCutoffTime: String(row.lateCutoffTime),
        halfDayWeight: Number(row.halfDayWeight),
        lateCountsPresent: Boolean(row.lateCountsPresent),
        updatedAt: new Date(row.updatedAt).toISOString()
      }
    });
  }));

  // ── Bulk Student Attendance (supports Present / Absent / Late / Half Day) ──
  router.post('/bulk', auth, admin, wrap(async (req, res) => {
    const date = str(req.body?.date, 20);
    const marks = req.body?.marks;
    if (!validDate(date) || !Array.isArray(marks) || !marks.length || marks.length > 2000) {
      return res.status(400).json({ error: 'Provide a valid date and between 1 and 2000 attendance marks.' });
    }
    const seen = new Set<string>();
    for (const m of marks) {
      const sid = str(m?.studentId, 100);
      const st = str(m?.status, 20);
      if (!sid || !STUDENT_ATTENDANCE_STATUSES.includes(st as never)) {
        return res.status(400).json({ error: `Invalid mark status "${st}". Allowed: ${STUDENT_ATTENDANCE_STATUSES.join(', ')}.` });
      }
      if (seen.has(sid)) return res.status(400).json({ error: 'Duplicate student in bulk attendance payload.' });
      seen.add(sid);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const m of marks) {
        await client.query(
          'INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO UPDATE SET status=EXCLUDED.status',
          [randomUUID(), str(m.studentId, 100), date, str(m.status, 20)]
        );
      }
      await client.query('COMMIT');
      res.json({ ok: true, saved: marks.length, date });
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }));

  // ── Attendance Correction Requests & Audit Trail ──
  router.get('/corrections', auth, admin, wrap(async (req, res) => {
    const statusFilter = str(req.query.status, 20);
    const [corrRes, stuRes, tchRes] = await Promise.all([
      statusFilter
        ? pool.query('SELECT * FROM attendance_corrections WHERE status=$1 ORDER BY "createdAt" DESC LIMIT 300', [statusFilter])
        : pool.query('SELECT * FROM attendance_corrections ORDER BY "createdAt" DESC LIMIT 300'),
      pool.query('SELECT id, name FROM students'),
      pool.query('SELECT id, name FROM teachers')
    ]);
    const stuMap = new Map(stuRes.rows.map(r => [String(r.id), String(r.name)]));
    const tchMap = new Map(tchRes.rows.map(r => [String(r.id), String(r.name)]));
    const corrections = corrRes.rows.map(r => {
      const name = r.targetType === 'student' ? stuMap.get(String(r.personId)) : tchMap.get(String(r.personId));
      return mapCorrection(r, name || 'Unknown');
    });
    res.json({ corrections });
  }));

  router.post('/corrections', auth, admin, wrap(async (req, res) => {
    const targetType = str(req.body?.targetType, 10) === 'staff' ? 'staff' : 'student';
    const personId = str(req.body?.personId, 100);
    const date = str(req.body?.date, 20);
    const requestedStatus = str(req.body?.requestedStatus, 20);
    const reason = str(req.body?.reason, 400);
    const validStatuses: readonly string[] = targetType === 'staff' ? STAFF_ATTENDANCE_STATUSES_LIST : STUDENT_ATTENDANCE_STATUSES;

    if (!personId || !validDate(date) || !reason) {
      return res.status(400).json({ error: 'Person, date, and reason are required.' });
    }
    if (!validStatuses.includes(requestedStatus)) {
      return res.status(400).json({ error: `Invalid requested status. Allowed: ${validStatuses.join(', ')}.` });
    }

    const existing = targetType === 'student'
      ? await pool.query('SELECT status FROM attendance WHERE "studentId"=$1 AND date=$2', [personId, date])
      : await pool.query('SELECT status FROM staff_attendance WHERE "teacherId"=$1 AND date=$2', [personId, date]);
    const originalStatus = existing.rows[0]?.status ? String(existing.rows[0].status) : 'Unmarked';

    const actor = req.user?.email || req.user?.name || 'admin';
    const inserted = await pool.query(
      `INSERT INTO attendance_corrections (id,"targetType","personId",date,"originalStatus","requestedStatus",reason,status,"requestedBy")
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Pending',$8) RETURNING *`,
      [randomUUID(), targetType, personId, date, originalStatus, requestedStatus, reason, actor]
    );
    res.status(201).json({ correction: mapCorrection(inserted.rows[0]) });
  }));

  router.post('/corrections/:id/decision', auth, admin, wrap(async (req, res) => {
    const decision = str(req.body?.decision, 20);
    const reviewNote = str(req.body?.reviewNote, 300);
    if (decision !== 'Approve' && decision !== 'Reject') {
      return res.status(400).json({ error: 'Decision must be Approve or Reject.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const curRes = await client.query('SELECT * FROM attendance_corrections WHERE id=$1 FOR UPDATE', [req.params.id]);
      const corr = curRes.rows[0];
      if (!corr) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Correction request not found.' }); }
      if (corr.status !== 'Pending') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'This correction has already been processed.' }); }

      const newStatus = decision === 'Approve' ? 'Approved' : 'Rejected';
      const actor = req.user?.email || req.user?.name || 'admin';
      const reviewedAt = new Date().toISOString();

      if (decision === 'Approve') {
        if (corr.targetType === 'student') {
          await client.query(
            'INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO UPDATE SET status=EXCLUDED.status',
            [randomUUID(), corr.personId, corr.date, corr.requestedStatus]
          );
        } else {
          await client.query(
            'INSERT INTO staff_attendance (id,"teacherId",date,status,notes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("teacherId",date) DO UPDATE SET status=EXCLUDED.status, notes=EXCLUDED.notes',
            [randomUUID(), corr.personId, corr.date, corr.requestedStatus, `Corrected: ${String(corr.reason)}`]
          );
        }
      }
      const updated = await client.query(
        'UPDATE attendance_corrections SET status=$1,"reviewedBy"=$2,"reviewNote"=$3,"reviewedAt"=$4 WHERE id=$5 RETURNING *',
        [newStatus, actor, reviewNote, reviewedAt, req.params.id]
      );
      await client.query('COMMIT');
      res.json({ correction: mapCorrection(updated.rows[0]) });
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }));

  router.delete('/corrections/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM attendance_corrections WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Correction not found.' });
    res.json({ ok: true });
  }));

  // ── Monthly Attendance Reports & Percentages ──
  router.get('/reports/monthly-students', auth, admin, wrap(async (req, res) => {
    const month = str(req.query.month, 10) || dateKey().slice(0, 7);
    const classId = str(req.query.classId, 100);
    if (!validMonth(month)) return res.status(400).json({ error: 'Month must use YYYY-MM format.' });
    const settings = await getSettings();
    const [stuRes, attRes] = await Promise.all([
      classId
        ? pool.query('SELECT id,name,"admissionNo","classId",phone,"fatherPhone","motherPhone",status FROM students WHERE "classId"=$1 ORDER BY name', [classId])
        : pool.query('SELECT id,name,"admissionNo","classId",phone,"fatherPhone","motherPhone",status FROM students ORDER BY name'),
      pool.query('SELECT "studentId",date,status FROM attendance WHERE date LIKE $1', [`${month}-%`])
    ]);
    const attByStu = new Map<string, { date: string; status: string }[]>();
    for (const a of attRes.rows) {
      const k = String(a.studentId);
      const list = attByStu.get(k) || [];
      list.push({ date: String(a.date), status: String(a.status) });
      attByStu.set(k, list);
    }
    const rows = stuRes.rows.map(s => {
      const records = attByStu.get(String(s.id)) || [];
      const daily: Record<string, string> = {};
      for (const rec of records) daily[rec.date] = rec.status;
      const stats = computeAttendanceStats(records.map(r => r.status), settings);
      return {
        studentId: String(s.id),
        studentName: String(s.name),
        admissionNo: String(s.admissionNo || ''),
        classId: String(s.classId),
        contact: String(s.fatherPhone || s.motherPhone || s.phone || ''),
        stats,
        daily
      };
    });
    res.json({ month, settings, rows });
  }));

  router.get('/reports/monthly-staff', auth, admin, wrap(async (req, res) => {
    const month = str(req.query.month, 10) || dateKey().slice(0, 7);
    const staffType = str(req.query.staffType, 30);
    if (!validMonth(month)) return res.status(400).json({ error: 'Month must use YYYY-MM format.' });
    const settings = await getSettings();
    const [tchRes, attRes] = await Promise.all([
      pool.query('SELECT id,name,"employeeId","staffType",designation FROM teachers ORDER BY name'),
      pool.query('SELECT "teacherId",date,status FROM staff_attendance WHERE date LIKE $1', [`${month}-%`])
    ]);
    const attByTch = new Map<string, { date: string; status: string }[]>();
    for (const a of attRes.rows) {
      const k = String(a.teacherId);
      const list = attByTch.get(k) || [];
      list.push({ date: String(a.date), status: String(a.status) });
      attByTch.set(k, list);
    }
    const rows = tchRes.rows
      .filter(t => !staffType || String(t.staffType || 'Teaching') === staffType)
      .map(t => {
        const records = attByTch.get(String(t.id)) || [];
        const daily: Record<string, string> = {};
        for (const rec of records) daily[rec.date] = rec.status;
        const stats = computeAttendanceStats(records.map(r => r.status), settings);
        return {
          teacherId: String(t.id),
          teacherName: String(t.name),
          employeeId: String(t.employeeId || ''),
          staffType: String(t.staffType || 'Teaching'),
          designation: String(t.designation || 'Teacher'),
          stats,
          daily
        };
      });
    res.json({ month, settings, rows });
  }));

  // ── Low Attendance Alerts ──
  router.get('/alerts', auth, admin, wrap(async (req, res) => {
    const month = str(req.query.month, 10);
    const classId = str(req.query.classId, 100);
    const settings = await getSettings();
    const thresholdRaw = Number(req.query.threshold);
    const threshold = Number.isFinite(thresholdRaw) && thresholdRaw > 0 && thresholdRaw <= 100
      ? thresholdRaw
      : settings.lowAttendanceThreshold;

    const [stuRes, attRes] = await Promise.all([
      classId
        ? pool.query('SELECT id,name,"admissionNo","classId",phone,"fatherName","fatherPhone","motherName","motherPhone",email FROM students WHERE "classId"=$1 AND status=\'Active\' ORDER BY name', [classId])
        : pool.query('SELECT id,name,"admissionNo","classId",phone,"fatherName","fatherPhone","motherName","motherPhone",email FROM students WHERE status=\'Active\' ORDER BY name'),
      month && validMonth(month)
        ? pool.query('SELECT "studentId",status FROM attendance WHERE date LIKE $1', [`${month}-%`])
        : pool.query('SELECT "studentId",status FROM attendance')
    ]);
    const attByStu = new Map<string, string[]>();
    for (const a of attRes.rows) {
      const k = String(a.studentId);
      const list = attByStu.get(k) || [];
      list.push(String(a.status));
      attByStu.set(k, list);
    }

    const alerts = stuRes.rows
      .map(s => {
        const stats = computeAttendanceStats(attByStu.get(String(s.id)) || [], settings);
        return {
          studentId: String(s.id),
          studentName: String(s.name),
          admissionNo: String(s.admissionNo || ''),
          classId: String(s.classId),
          parentName: String(s.fatherName || s.motherName || 'Parent / Guardian'),
          phone: String(s.fatherPhone || s.motherPhone || s.phone || ''),
          email: String(s.email || ''),
          stats
        };
      })
      .filter(a => a.stats.total > 0 && a.stats.percentage < threshold)
      .sort((a, b) => a.stats.percentage - b.stats.percentage);

    res.json({ threshold, month: month || 'all', settings, alerts });
  }));

  // ── Parent SMS Notifications (Recorded & Logged locally) ──
  router.get('/sms', auth, admin, wrap(async (_req, res) => {
    const [smsRes, stuRes] = await Promise.all([
      pool.query('SELECT * FROM sms_notifications ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id, name FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(r => [String(r.id), String(r.name)]));
    res.json({ notifications: smsRes.rows.map(r => mapSms(r, r.studentId ? stuMap.get(String(r.studentId)) || 'Student' : '')) });
  }));

  router.post('/sms/send', auth, admin, wrap(async (req, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [req.body];
    if (!rawItems.length || rawItems.length > 500) {
      return res.status(400).json({ error: 'Provide between 1 and 500 SMS messages.' });
    }
    const actor = req.user?.email || req.user?.name || 'admin';
    const created: Record<string, unknown>[] = [];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of rawItems) {
        const studentId = str(item?.studentId, 100) || null;
        const recipientName = str(item?.recipientName, 140) || 'Parent / Guardian';
        const phone = str(item?.phone, 40) || 'Not on file';
        const categoryRaw = str(item?.category, 30);
        const category = SMS_CATEGORIES.includes(categoryRaw as never) ? categoryRaw : 'General';
        const message = str(item?.message, 600);
        if (!message) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'SMS message body cannot be empty.' });
        }
        const status = phone === 'Not on file' ? 'Queued' : 'Sent';
        const r = await client.query(
          `INSERT INTO sms_notifications (id,"studentId","recipientName",phone,category,message,provider,status,"sentBy")
           VALUES ($1,$2,$3,$4,$5,$6,'Simulated (Log)',$7,$8) RETURNING *`,
          [randomUUID(), studentId, recipientName, phone, category, message, status, actor]
        );
        created.push(r.rows[0]);
      }
      await client.query('COMMIT');
      res.status(201).json({ sent: created.length, notifications: created.map(r => mapSms(r)) });
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }));

  // ── Biometric Device Integration ──
  router.get('/biometric/devices', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM biometric_devices ORDER BY "createdAt" DESC');
    res.json({ devices: r.rows.map(mapDevice) });
  }));

  router.post('/biometric/devices', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 120);
    const deviceCode = str(req.body?.deviceCode, 60).toUpperCase();
    const location = str(req.body?.location, 120);
    const targetType = str(req.body?.targetType, 20) || 'both';
    if (!name || !deviceCode) return res.status(400).json({ error: 'Device name and device code are required.' });
    if (!DEVICE_TARGET_TYPES.includes(targetType as never)) return res.status(400).json({ error: 'Invalid target type.' });
    const apiKey = `bio_${randomBytes(18).toString('hex')}`;
    const apiKeyHash = hashApiKey(apiKey);
    const apiKeyPreview = `${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`;
    const r = await pool.query(
      `INSERT INTO biometric_devices (id,name,"deviceCode",location,"targetType","apiKeyHash","apiKeyPreview",status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Active') RETURNING *`,
      [randomUUID(), name, deviceCode, location, targetType, apiKeyHash, apiKeyPreview]
    );
    res.status(201).json({ device: mapDevice(r.rows[0]), apiKey });
  }));

  router.patch('/biometric/devices/:id', auth, admin, wrap(async (req, res) => {
    const cur = await pool.query('SELECT * FROM biometric_devices WHERE id=$1', [req.params.id]);
    if (!cur.rows[0]) return res.status(404).json({ error: 'Device not found.' });
    const status = req.body?.status === 'Inactive' ? 'Inactive' : req.body?.status === 'Active' ? 'Active' : String(cur.rows[0].status);
    const name = str(req.body?.name, 120) || String(cur.rows[0].name);
    const location = req.body?.location !== undefined ? str(req.body.location, 120) : String(cur.rows[0].location);
    const r = await pool.query(
      'UPDATE biometric_devices SET name=$1,location=$2,status=$3 WHERE id=$4 RETURNING *',
      [name, location, status, req.params.id]
    );
    res.json({ device: mapDevice(r.rows[0]) });
  }));

  router.delete('/biometric/devices/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM biometric_devices WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Device not found.' });
    res.json({ ok: true });
  }));

  router.get('/biometric/logs', auth, admin, wrap(async (_req, res) => {
    const [logsRes, stuRes, tchRes] = await Promise.all([
      pool.query('SELECT * FROM biometric_logs ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id, name FROM students'),
      pool.query('SELECT id, name FROM teachers')
    ]);
    const stuMap = new Map(stuRes.rows.map(r => [String(r.id), String(r.name)]));
    const tchMap = new Map(tchRes.rows.map(r => [String(r.id), String(r.name)]));
    const logs = logsRes.rows.map(r => {
      const pName = r.userType === 'student' ? stuMap.get(String(r.personId)) : r.userType === 'staff' ? tchMap.get(String(r.personId)) : '';
      return mapBioLog(r, pName || '');
    });
    res.json({ logs });
  }));

  // Webhook/Batch ingest: authenticated by EITHER x-device-key header OR admin session
  router.post('/biometric/punch', wrap(async (req, res, next) => {
    const deviceKey = str(req.headers['x-device-key'], 200);
    if (deviceKey) {
      const hash = hashApiKey(deviceKey);
      const dev = await pool.query('SELECT * FROM biometric_devices WHERE "apiKeyHash"=$1 AND status=\'Active\'', [hash]);
      if (!dev.rows[0]) return res.status(401).json({ error: 'Invalid or inactive biometric device key.' });
      res.locals.biometricDevice = dev.rows[0];
      return next();
    }
    return auth(req, res, (err?: unknown) => {
      if (err) return next(err);
      return admin(req, res, next);
    });
  }), wrap(async (req, res) => {
    const authDevice = res.locals.biometricDevice as Record<string, unknown> | undefined;
    const rawPunches = Array.isArray(req.body?.punches) ? req.body.punches : [req.body];
    if (!rawPunches.length || rawPunches.length > 500) {
      return res.status(400).json({ error: 'Provide between 1 and 500 punches.' });
    }
    const settings = await getSettings();
    let device = authDevice || null;
    if (!device && req.body?.deviceCode) {
      const dRes = await pool.query('SELECT * FROM biometric_devices WHERE upper("deviceCode")=upper($1)', [str(req.body.deviceCode, 60)]);
      device = dRes.rows[0] || null;
    }
    const targetHint = (device?.targetType as 'student' | 'staff' | 'both' | undefined) || 'both';
    let processed = 0, unmatched = 0;
    const results: Record<string, unknown>[] = [];

    for (const p of rawPunches) {
      const personCode = str(p?.personCode || p?.badgeCode || p?.code, 100);
      if (!personCode) continue;
      const direction = str(p?.direction, 10).toUpperCase() === 'OUT' ? 'OUT' : 'IN';
      const punchedAtRaw = str(p?.punchedAt, 40) || new Date().toISOString();
      const parsedDate = new Date(punchedAtRaw);
      const validTs = !Number.isNaN(parsedDate.getTime()) ? parsedDate : new Date();
      const attendanceDate = validDate(str(p?.date, 20)) ? str(p.date, 20) : dateKey(validTs);
      const punchTime = str(p?.time, 10) || `${String(validTs.getHours()).padStart(2, '0')}:${String(validTs.getMinutes()).padStart(2, '0')}`;
      const devCode = String(device?.deviceCode || str(p?.deviceCode, 60) || 'MANUAL');

      const resolved = await resolvePerson(personCode, targetHint);
      if (!resolved) {
        unmatched++;
        const lr = await pool.query(
          `INSERT INTO biometric_logs (id,"deviceId","deviceCode","personCode","userType","personId",direction,"punchedAt","attendanceDate","markedStatus","matchStatus",note)
           VALUES ($1,$2,$3,$4,'unknown',NULL,$5,$6,$7,'','Unmatched','No matching admissionNo, employeeId, email, or ID found.') RETURNING *`,
          [randomUUID(), device ? String(device.id) : null, devCode, personCode, direction, validTs.toISOString(), attendanceDate]
        );
        results.push(mapBioLog(lr.rows[0], ''));
        continue;
      }

      const markedStatus = direction === 'IN' ? statusFromPunchTime(punchTime, settings.lateCutoffTime) : '';
      if (direction === 'IN') {
        if (resolved.userType === 'student') {
          await pool.query(
            'INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO UPDATE SET status=EXCLUDED.status',
            [randomUUID(), resolved.id, attendanceDate, markedStatus]
          );
        } else {
          await pool.query(
            'INSERT INTO staff_attendance (id,"teacherId",date,status,notes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("teacherId",date) DO UPDATE SET status=EXCLUDED.status, notes=EXCLUDED.notes',
            [randomUUID(), resolved.id, attendanceDate, markedStatus, `Biometric (${devCode}) at ${punchTime}`]
          );
        }
      }
      processed++;
      const lr = await pool.query(
        `INSERT INTO biometric_logs (id,"deviceId","deviceCode","personCode","userType","personId",direction,"punchedAt","attendanceDate","markedStatus","matchStatus",note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Processed',$11) RETURNING *`,
        [randomUUID(), device ? String(device.id) : null, devCode, personCode, resolved.userType, resolved.id, direction, validTs.toISOString(), attendanceDate, markedStatus, direction === 'OUT' ? `Check-out at ${punchTime}` : `Marked ${markedStatus} at ${punchTime}`]
      );
      results.push(mapBioLog(lr.rows[0], resolved.name));
    }

    if (device) {
      await pool.query('UPDATE biometric_devices SET "lastSyncAt"=$1 WHERE id=$2', [new Date().toISOString(), device.id]);
    }
    res.status(201).json({ processed, unmatched, logs: results });
  }));

  // ── QR Code Attendance ──
  router.get('/qr/sessions', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM qr_sessions ORDER BY "createdAt" DESC LIMIT 50');
    res.json({ sessions: r.rows.map(mapQrSession) });
  }));

  router.post('/qr/sessions', auth, admin, wrap(async (req, res) => {
    const classId = str(req.body?.classId, 100);
    const date = str(req.body?.date, 20) || dateKey();
    const hoursValid = Math.max(1, Math.min(24, Number(req.body?.hoursValid) || 4));
    if (!classId || !validDate(date)) return res.status(400).json({ error: 'Select a class and valid date.' });
    const token = randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + hoursValid * 3600 * 1000).toISOString();
    const actor = req.user?.email || req.user?.name || 'admin';
    const r = await pool.query(
      'INSERT INTO qr_sessions (id,token,"classId",date,"expiresAt","createdBy",active) VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING *',
      [randomUUID(), token, classId, date, expiresAt, actor]
    );
    res.status(201).json({ session: mapQrSession(r.rows[0]) });
  }));

  router.patch('/qr/sessions/:id', auth, admin, wrap(async (req, res) => {
    const active = Boolean(req.body?.active);
    const r = await pool.query('UPDATE qr_sessions SET active=$1 WHERE id=$2 RETURNING *', [active, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'QR session not found.' });
    res.json({ session: mapQrSession(r.rows[0]) });
  }));

  router.get('/qr/logs', auth, admin, wrap(async (_req, res) => {
    const [logsRes, stuRes, tchRes] = await Promise.all([
      pool.query('SELECT * FROM qr_attendance_logs ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id, name FROM students'),
      pool.query('SELECT id, name FROM teachers')
    ]);
    const stuMap = new Map(stuRes.rows.map(r => [String(r.id), String(r.name)]));
    const tchMap = new Map(tchRes.rows.map(r => [String(r.id), String(r.name)]));
    const logs = logsRes.rows.map(r => {
      const pName = r.userType === 'student' ? stuMap.get(String(r.personId)) : tchMap.get(String(r.personId));
      return mapQrLog(r, pName || 'Unknown');
    });
    res.json({ logs });
  }));

  router.post('/qr/scan', auth, admin, wrap(async (req, res) => {
    const rawPayload = str(req.body?.payload || req.body?.code, 200);
    const sessionToken = str(req.body?.sessionToken, 60);
    const sourceRaw = str(req.body?.source, 20);
    const source = sourceRaw === 'Camera' ? 'Camera' : sourceRaw === 'Manual' ? 'Manual' : 'QR Scanner';
    const overrideDate = str(req.body?.date, 20);
    const attendanceDate = validDate(overrideDate) ? overrideDate : dateKey();

    if (!rawPayload) return res.status(400).json({ error: 'Scan or enter a QR code payload.' });
    const parsed = parseQrPayload(rawPayload);
    if (parsed.kind === 'session') {
      return res.status(400).json({ error: 'That is a class session QR code. Scan a student or staff badge QR to mark attendance.' });
    }

    let sessionId: string | null = null;
    if (sessionToken) {
      const sRes = await pool.query('SELECT * FROM qr_sessions WHERE token=$1', [sessionToken.toUpperCase()]);
      const ses = sRes.rows[0];
      if (!ses || !ses.active) return res.status(400).json({ error: 'Selected QR session is inactive or not found.' });
      if (new Date(ses.expiresAt).getTime() < Date.now()) return res.status(400).json({ error: 'Selected QR session has expired.' });
      sessionId = String(ses.id);
    }

    const hint = parsed.kind === 'student' ? 'student' : parsed.kind === 'staff' ? 'staff' : 'raw';
    const resolved = await resolvePerson(parsed.code, hint);
    if (!resolved) {
      return res.status(404).json({ error: `No student or staff member matched "${parsed.code}". Use Admission No, Employee ID, or Email.` });
    }

    const settings = await getSettings();
    const markedStatus = statusFromPunchTime(nowHHMM(), settings.lateCutoffTime);
    const actor = req.user?.email || req.user?.name || 'admin';

    if (resolved.userType === 'student') {
      await pool.query(
        'INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO UPDATE SET status=EXCLUDED.status',
        [randomUUID(), resolved.id, attendanceDate, markedStatus]
      );
    } else {
      await pool.query(
        'INSERT INTO staff_attendance (id,"teacherId",date,status,notes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("teacherId",date) DO UPDATE SET status=EXCLUDED.status, notes=EXCLUDED.notes',
        [randomUUID(), resolved.id, attendanceDate, markedStatus, `QR check-in (${source}) at ${nowHHMM()}`]
      );
    }

    const logRes = await pool.query(
      `INSERT INTO qr_attendance_logs (id,"sessionId","userType","personId",code,"attendanceDate","markedStatus","scannedBy",source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [randomUUID(), sessionId, resolved.userType, resolved.id, rawPayload, attendanceDate, markedStatus, actor, source]
    );

    res.status(201).json({
      log: mapQrLog(logRes.rows[0], resolved.name),
      person: resolved,
      status: markedStatus
    });
  }));

  return router;
}
