import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import type { User } from '../shared/model';
import { assignRanks, DEFAULT_GRADE_SCALES, resolveGrade, round2, type ExamMarkRow, type StudentResultRow } from '../shared/exams';
import { computeInclusiveDays, STUDENT_LEAVE_TYPES } from '../shared/portal';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(v: unknown, max = 500): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function validDate(d: string): boolean { return /^\d{4}-\d{2}-\d{2}$/.test(d); }

export function createPortalRouter(auth: RequestHandler, _admin: RequestHandler) {
  const router = Router();

  // ── Scoped Fee Payment Receipts for Parents/Students ──
  router.get('/fee-receipts', auth, wrap(async (req, res) => {
    const user = req.user!;
    const ids = user.role === 'admin' ? null : user.studentIds;
    if (ids && !ids.length) return res.json({ payments: [] });
    const r = ids
      ? await pool.query('SELECT * FROM fee_payments WHERE "studentId" = ANY($1::text[]) ORDER BY "paidDate" DESC, "createdAt" DESC', [ids])
      : await pool.query('SELECT * FROM fee_payments ORDER BY "paidDate" DESC, "createdAt" DESC LIMIT 200');
    res.json({
      payments: r.rows.map(p => ({
        ...p,
        amount: Number(p.amount || 0),
        discountAmount: Number(p.discountAmount || 0),
        fineAmount: Number(p.fineAmount || 0),
        netAmount: Number(p.netAmount || 0),
        createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : ''
      }))
    });
  }));

  // ── Scoped Published Exam Results & Marksheets for Parents/Students ──
  router.get('/results', auth, wrap(async (req, res) => {
    const user = req.user!;
    const ids = user.role === 'admin' ? null : user.studentIds;
    if (ids && !ids.length) return res.json({ items: [], scales: DEFAULT_GRADE_SCALES });

    const [examsRes, scalesRes, marksRes, stuRes] = await Promise.all([
      pool.query('SELECT * FROM exams WHERE status=\'Published\' ORDER BY "createdAt" DESC'),
      pool.query('SELECT * FROM grade_scales ORDER BY "minPercent" DESC'),
      pool.query('SELECT * FROM exam_marks ORDER BY subject ASC'),
      pool.query('SELECT id,name,"admissionNo","classId","fatherName","motherName","fatherPhone","motherPhone",phone FROM students')
    ]);
    const scales = scalesRes.rows.length
      ? scalesRes.rows.map(r => ({
          id: String(r.id), label: String(r.label), minPercent: Number(r.minPercent),
          maxPercent: Number(r.maxPercent), gradePoint: Number(r.gradePoint),
          isPass: Boolean(r.isPass), remarks: String(r.remarks || ''), sortOrder: Number(r.sortOrder || 1)
        }))
      : DEFAULT_GRADE_SCALES;
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));

    const items: { exam: Record<string, unknown>; result: StudentResultRow }[] = [];
    for (const ex of examsRes.rows) {
      const exMarks = marksRes.rows.filter(m => String(m.examId) === String(ex.id));
      const byStu = new Map<string, ExamMarkRow[]>();
      for (const m of exMarks) {
        const sid = String(m.studentId);
        const list = byStu.get(sid) || [];
        list.push({
          id: String(m.id), examId: String(m.examId), scheduleId: m.scheduleId ? String(m.scheduleId) : null,
          studentId: sid, classId: String(m.classId), subject: String(m.subject),
          theoryMarks: Number(m.theoryMarks || 0), theoryMax: Number(m.theoryMax || 0),
          practicalMarks: Number(m.practicalMarks || 0), practicalMax: Number(m.practicalMax || 0),
          internalMarks: Number(m.internalMarks || 0), internalMax: Number(m.internalMax || 0),
          totalObtained: Number(m.totalObtained || 0), totalMax: Number(m.totalMax || 0),
          passMarks: Number(m.passMarks || 0), percentage: Number(m.percentage || 0),
          grade: String(m.grade || ''), gradePoint: Number(m.gradePoint || 0),
          passed: Boolean(m.passed), isAbsent: Boolean(m.isAbsent),
          remarks: String(m.remarks || ''), enteredBy: String(m.enteredBy || ''), updatedAt: ''
        });
        byStu.set(sid, list);
      }

      const passPct = Number(ex.passPercentage ?? 40);
      const classRows: StudentResultRow[] = [];
      for (const [sid, subjects] of byStu.entries()) {
        const s = stuMap.get(sid);
        const totalObtained = round2(subjects.reduce((n, x) => n + x.totalObtained, 0));
        const totalMax = round2(subjects.reduce((n, x) => n + x.totalMax, 0));
        const percentage = totalMax > 0 ? round2((totalObtained / totalMax) * 100) : 0;
        const allAbsent = subjects.every(x => x.isAbsent);
        const absentSubjects = subjects.filter(x => x.isAbsent).map(x => x.subject);
        const failedSubjects = subjects.filter(x => !x.isAbsent && !x.passed).map(x => x.subject);
        const band = resolveGrade(percentage, scales);
        const gpa = subjects.length ? round2(subjects.reduce((n, x) => n + x.gradePoint, 0) / subjects.length) : 0;
        const passed = !allAbsent && failedSubjects.length === 0 && absentSubjects.length === 0 && percentage >= passPct && band.isPass;
        classRows.push({
          studentId: sid, studentName: String(s?.name || 'Student'), admissionNo: String(s?.admissionNo || ''),
          classId: String(subjects[0]?.classId || s?.classId || ''),
          parentName: String(s?.fatherName || s?.motherName || 'Parent / Guardian'),
          phone: String(s?.fatherPhone || s?.motherPhone || s?.phone || ''),
          subjects, totalObtained, totalMax, percentage, grade: allAbsent ? 'AB' : band.label,
          gpa, passed, resultStatus: allAbsent ? 'ABSENT' : passed ? 'PASS' : 'FAIL',
          failedSubjects, absentSubjects, rank: 0,
          remarks: allAbsent ? 'Absent' : band.remarks
        });
      }
      const ranked = assignRanks(classRows);
      for (const r of ranked) {
        if (!ids || ids.includes(r.studentId)) {
          items.push({ exam: { ...ex, passPercentage: passPct }, result: r });
        }
      }
    }
    res.json({ items, scales });
  }));

  // ── Unified School Notifications Inbox ──
  router.get('/notifications', auth, wrap(async (req, res) => {
    const user = req.user!;
    const ids = user.studentIds;
    const stuRes = await pool.query('SELECT id,name FROM students');
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    const audience = user.role === 'parent' ? 'Parents' : user.role === 'student' ? 'Students' : 'Teachers';

    const annRes = await pool.query(
      'SELECT id,title,body,date,audience FROM announcements WHERE audience IN (\'Everyone\',$1) ORDER BY date DESC LIMIT 40',
      [audience]
    );
    const list: Record<string, unknown>[] = annRes.rows.map(a => ({
      id: `ann-${a.id}`, source: 'Announcement', title: String(a.title), message: String(a.body),
      studentName: 'School-wide', status: String(a.audience), createdAt: String(a.date)
    }));

    if (ids.length) {
      const [attRes, hwRes, exRes, trRes] = await Promise.all([
        pool.query('SELECT id,"studentId",category,message,status,"createdAt" FROM sms_notifications WHERE "studentId" = ANY($1::text[]) ORDER BY "createdAt" DESC LIMIT 40', [ids]),
        pool.query('SELECT id,"studentId",message,status,"createdAt" FROM homework_notifications WHERE "studentId" = ANY($1::text[]) ORDER BY "createdAt" DESC LIMIT 40', [ids]),
        pool.query('SELECT id,"studentId",message,status,"createdAt" FROM result_notifications WHERE "studentId" = ANY($1::text[]) ORDER BY "createdAt" DESC LIMIT 40', [ids]),
        pool.query('SELECT id,"studentId",category,message,status,"createdAt" FROM transport_notifications WHERE "studentId" = ANY($1::text[]) ORDER BY "createdAt" DESC LIMIT 40', [ids])
      ]);
      for (const a of attRes.rows) list.push({ id: `att-${a.id}`, source: 'Attendance', title: String(a.category), message: String(a.message), studentName: stuMap.get(String(a.studentId)) || 'Student', status: String(a.status), createdAt: new Date(a.createdAt).toISOString() });
      for (const h of hwRes.rows) list.push({ id: `hw-${h.id}`, source: 'Homework', title: 'Homework Alert', message: String(h.message), studentName: stuMap.get(String(h.studentId)) || 'Student', status: String(h.status), createdAt: new Date(h.createdAt).toISOString() });
      for (const e of exRes.rows) list.push({ id: `ex-${e.id}`, source: 'Exam Result', title: 'Exam Result Published', message: String(e.message), studentName: stuMap.get(String(e.studentId)) || 'Student', status: String(e.status), createdAt: new Date(e.createdAt).toISOString() });
      for (const t of trRes.rows) list.push({ id: `tr-${t.id}`, source: 'Transport', title: `Bus Alert: ${String(t.category)}`, message: String(t.message), studentName: stuMap.get(String(t.studentId)) || 'Student', status: String(t.status), createdAt: new Date(t.createdAt).toISOString() });
    }

    const pushRes = await pool.query(
      `SELECT id,category,subject,message,status,"recipientId","recipientType","createdAt" FROM communication_logs
       WHERE channel='Push' AND ("recipientType"='group' OR "recipientId" = ANY($1::text[]) OR "recipientId"=$2)
       ORDER BY "createdAt" DESC LIMIT 40`,
      [ids, user.teacherId || '']
    ).catch(() => ({ rows: [] as Record<string, unknown>[] }));
    for (const p of pushRes.rows) {
      list.push({
        id: `push-${p.id}`, source: 'Announcement', title: String(p.subject || p.category || 'School Notice'),
        message: String(p.message), studentName: p.recipientId ? (stuMap.get(String(p.recipientId)) || 'Personal') : 'All',
        status: String(p.status), createdAt: new Date(String(p.createdAt)).toISOString()
      });
    }

    list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ notifications: list });
  }));

  // ── Student Leave Applications (Parent/Student apply, Teacher/Admin approve) ──
  router.get('/leaves', auth, wrap(async (req, res) => {
    const user = req.user!;
    const [lRes, stuRes] = await Promise.all([
      pool.query('SELECT * FROM student_leaves ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name,"classId" FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));

    let teacherClasses: string[] = [];
    if (user.role === 'teacher' && user.teacherId) {
      const tc = await pool.query('SELECT DISTINCT "classId" FROM lessons WHERE "teacherId"=$1', [user.teacherId]);
      teacherClasses = tc.rows.map(r => String(r.classId));
    }

    const leaves = lRes.rows
      .filter(l => {
        const s = stuMap.get(String(l.studentId));
        if (user.role === 'admin') return true;
        if (user.role === 'teacher') return s && teacherClasses.includes(String(s.classId));
        return user.studentIds.includes(String(l.studentId));
      })
      .map(l => {
        const s = stuMap.get(String(l.studentId));
        return {
          ...l,
          days: Number(l.days || 1),
          studentName: String(s?.name || 'Student'),
          classId: String(s?.classId || ''),
          createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : ''
        };
      });
    res.json({ leaves });
  }));

  router.post('/leaves', auth, wrap(async (req, res) => {
    const user = req.user!;
    const studentId = str(req.body?.studentId, 100) || (user.studentId || '');
    const leaveType = STUDENT_LEAVE_TYPES.includes(str(req.body?.leaveType, 30) as never) ? str(req.body.leaveType, 30) : 'Sick Leave';
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20) || startDate;
    const reason = str(req.body?.reason, 500);

    if (!studentId || !validDate(startDate) || !validDate(endDate) || endDate < startDate || !reason) {
      return res.status(400).json({ error: 'Student, valid date range, and reason are required.' });
    }
    if ((user.role === 'parent' || user.role === 'student') && !user.studentIds.includes(studentId)) {
      return res.status(403).json({ error: 'You can only apply leave for your linked child.' });
    }
    const days = computeInclusiveDays(startDate, endDate);
    const r = await pool.query(
      'INSERT INTO student_leaves (id,"studentId","leaveType","startDate","endDate",days,reason,status,"appliedBy") VALUES ($1,$2,$3,$4,$5,$6,$7,\'Pending\',$8) RETURNING *',
      [randomUUID(), studentId, leaveType, startDate, endDate, days, reason, user.email || user.name]
    );
    res.status(201).json({ leave: r.rows[0] });
  }));

  router.post('/leaves/:id/decision', auth, wrap(async (req, res) => {
    const user = req.user!;
    if (user.role !== 'admin' && user.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers or admins can approve or reject leave.' });
    }
    const decision = str(req.body?.decision, 20);
    if (decision !== 'Approve' && decision !== 'Reject') return res.status(400).json({ error: 'Decision must be Approve or Reject.' });
    const status = decision === 'Approve' ? 'Approved' : 'Rejected';
    const r = await pool.query(
      'UPDATE student_leaves SET status=$1,"reviewedBy"=$2,"reviewNote"=$3,"reviewedAt"=$4 WHERE id=$5 RETURNING *',
      [status, user.email || user.name, str(req.body?.reviewNote, 300), new Date().toISOString(), req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error: 'Leave request not found.' });
    res.json({ leave: r.rows[0] });
  }));

  // ── Parent ↔ Teacher Messaging ──
  router.get('/messages', auth, wrap(async (req, res) => {
    const user = req.user!;
    const [mRes, stuRes, tchRes] = await Promise.all([
      pool.query('SELECT * FROM parent_messages ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name FROM students'),
      pool.query('SELECT id,name FROM teachers')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    const tchMap = new Map(tchRes.rows.map(t => [String(t.id), String(t.name)]));
    const messages = mRes.rows
      .filter(m => {
        if (user.role === 'admin') return true;
        if (user.role === 'teacher') return String(m.teacherId) === user.teacherId;
        return user.studentIds.includes(String(m.studentId));
      })
      .map(m => ({
        ...m,
        studentName: stuMap.get(String(m.studentId)) || 'Student',
        teacherName: tchMap.get(String(m.teacherId)) || 'Teacher',
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : ''
      }));
    res.json({ messages });
  }));

  router.post('/messages', auth, wrap(async (req, res) => {
    const user = req.user!;
    const studentId = str(req.body?.studentId, 100) || (user.studentId || '');
    const teacherId = str(req.body?.teacherId, 100) || (user.teacherId || '');
    const subject = str(req.body?.subject, 160);
    const body = str(req.body?.body, 1500);
    if (!studentId || !teacherId || !subject || !body) {
      return res.status(400).json({ error: 'Student, teacher, subject, and message are required.' });
    }
    if ((user.role === 'parent' || user.role === 'student') && !user.studentIds.includes(studentId)) {
      return res.status(403).json({ error: 'You can only message teachers regarding your linked child.' });
    }
    const r = await pool.query(
      'INSERT INTO parent_messages (id,"studentId","teacherId","senderRole","senderId","senderName",subject,body) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [randomUUID(), studentId, teacherId, user.role, user.id, user.name, subject, body]
    );
    res.status(201).json({ message: r.rows[0] });
  }));

  return router;
}
