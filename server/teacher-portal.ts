import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import type { User } from '../shared/model';
import { calculateLeaveDays, LEAVE_TYPES } from '../shared/staff';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(v: unknown, max = 400): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function validDate(d: string): boolean { return /^\d{4}-\d{2}-\d{2}$/.test(d); }

export function createTeacherPortalRouter(auth: RequestHandler) {
  const router = Router();

  function teacherOnly(req: AuthRequest, res: Response, next: NextFunction) {
    if (req.user?.role !== 'teacher' || !req.user.teacherId) {
      return res.status(403).json({ error: 'Teacher account required.' });
    }
    next();
  }

  router.get('/my', auth, teacherOnly, wrap(async (req, res) => {
    const teacherId = req.user!.teacherId!;
    const [tRes, lRes, tcRes, tsRes, leavesRes] = await Promise.all([
      pool.query('SELECT id,name,email,subject,"employeeId",designation,department,"staffType",phone FROM teachers WHERE id=$1', [teacherId]),
      pool.query('SELECT DISTINCT "classId", subject FROM lessons WHERE "teacherId"=$1', [teacherId]),
      pool.query('SELECT tc.*, c.name AS "className", c.section, c.room FROM teacher_classes tc JOIN classes c ON c.id=tc."classId" WHERE tc."teacherId"=$1 ORDER BY tc."academicYear" DESC', [teacherId]),
      pool.query('SELECT * FROM teacher_subjects WHERE "teacherId"=$1 ORDER BY subject ASC', [teacherId]),
      pool.query('SELECT * FROM staff_leaves WHERE "teacherId"=$1 ORDER BY "createdAt" DESC LIMIT 100', [teacherId])
    ]);

    const classIds = Array.from(new Set([...lRes.rows.map(r => String(r.classId)), ...tcRes.rows.map(r => String(r.classId))]));
    const classes = classIds.length
      ? (await pool.query('SELECT * FROM classes WHERE id = ANY($1::text[]) ORDER BY name', [classIds])).rows
      : [];

    const subjectSet = new Map<string, { subject: string; classId: string | null; source: string }>();
    for (const s of tsRes.rows) {
      const key = `${String(s.subject).toLowerCase()}|${s.classId || ''}`;
      subjectSet.set(key, { subject: String(s.subject), classId: s.classId ? String(s.classId) : null, source: 'Assigned' });
    }
    for (const l of lRes.rows) {
      const key = `${String(l.subject).toLowerCase()}|${String(l.classId)}`;
      if (!subjectSet.has(key)) subjectSet.set(key, { subject: String(l.subject), classId: String(l.classId), source: 'Timetable' });
    }

    res.json({
      teacher: tRes.rows[0] || null,
      classes: classes.map(c => ({
        ...c,
        isClassTeacher: tcRes.rows.some(tc => String(tc.classId) === String(c.id) && Boolean(tc.isClassTeacher))
      })),
      subjects: Array.from(subjectSet.values()),
      leaves: leavesRes.rows.map(l => ({
        ...l,
        days: Number(l.days || 1),
        createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : ''
      }))
    });
  }));

  router.post('/leaves', auth, teacherOnly, wrap(async (req, res) => {
    const teacherId = req.user!.teacherId!;
    const leaveType = LEAVE_TYPES.includes(str(req.body?.leaveType, 30) as never) ? str(req.body.leaveType, 30) : 'Casual';
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20) || startDate;
    const reason = str(req.body?.reason, 400);
    if (!validDate(startDate) || !validDate(endDate) || endDate < startDate || !reason) {
      return res.status(400).json({ error: 'Valid date range and reason are required.' });
    }
    const days = calculateLeaveDays(startDate, endDate);
    const r = await pool.query(
      'INSERT INTO staff_leaves (id,"teacherId","leaveType","startDate","endDate",days,reason,status) VALUES ($1,$2,$3,$4,$5,$6,$7,\'Pending\') RETURNING *',
      [randomUUID(), teacherId, leaveType, startDate, endDate, days, reason]
    );
    res.status(201).json({ leave: r.rows[0] });
  }));

  return router;
}
