import { randomUUID } from 'node:crypto';
import express, { type Request, type Response, type NextFunction, type Router } from 'express';
import { academicYear as currentAcademicYear, dateKey, type User } from '../shared/model';
import { weekday } from '../shared/timetable';
import {
  ACADEMIC_YEAR_STATUSES,
  AUDIENCES,
  ENROLLMENT_STATUSES,
  EVENT_TYPES,
  HOLIDAY_TYPES,
  LESSON_PLAN_STATUSES,
  SUBJECT_TYPES,
  SUBSTITUTE_STATUSES,
  SYLLABUS_STATUSES
} from '../shared/academic';
import { pool } from './db';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
type Middleware = (req: Request, res: Response, next: NextFunction) => void;

const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(val: unknown, max = 500): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function validDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function validTime(val: string): boolean {
  return /^\d{2}:\d{2}$/.test(val);
}

function validYear(val: string): boolean {
  return /^\d{4}-\d{4}$/.test(val) && Number(val.slice(5)) === Number(val.slice(0, 4)) + 1;
}

export function createAcademicRouter(auth: Middleware, admin: Middleware): Router {
  const router = express.Router();

  // ── 1. Academic Year Management ──
  router.get('/years', auth, admin, wrap(async (_req, res) => {
    const count = await pool.query('SELECT count(*)::int AS c FROM academic_years');
    if ((count.rows[0]?.c || 0) === 0) {
      const ay = currentAcademicYear();
      const start = ay.slice(0, 4);
      await pool.query(
        `INSERT INTO academic_years (id, name, "startDate", "endDate", status, "isCurrent")
         VALUES ($1,$2,$3,$4,'Active',true) ON CONFLICT (name) DO NOTHING`,
        [randomUUID(), ay, `${start}-07-01`, `${Number(start) + 1}-06-30`]
      );
    }
    const result = await pool.query('SELECT id,name,"startDate","endDate",status,"isCurrent" FROM academic_years ORDER BY name DESC');
    res.json({ years: result.rows });
  }));

  router.post('/years', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 20);
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20);
    const status = str(req.body?.status, 20) || 'Upcoming';
    const isCurrent = Boolean(req.body?.isCurrent);
    if (!validYear(name) || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      return res.status(400).json({ error: 'Provide a valid academic year (e.g. 2026-2027) and start/end dates.' });
    }
    if (!ACADEMIC_YEAR_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (isCurrent) await client.query('UPDATE academic_years SET "isCurrent"=false');
      const result = await client.query(
        'INSERT INTO academic_years (id,name,"startDate","endDate",status,"isCurrent") VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,name,"startDate","endDate",status,"isCurrent"',
        [randomUUID(), name, startDate, endDate, status, isCurrent]
      );
      await client.query('COMMIT');
      res.status(201).json({ year: result.rows[0] });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.put('/years/:id', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 20);
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20);
    const status = str(req.body?.status, 20) || 'Active';
    const isCurrent = Boolean(req.body?.isCurrent);
    if (!validYear(name) || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      return res.status(400).json({ error: 'Provide a valid academic year and dates.' });
    }
    if (!ACADEMIC_YEAR_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (isCurrent) await client.query('UPDATE academic_years SET "isCurrent"=false');
      const result = await client.query(
        'UPDATE academic_years SET name=$1,"startDate"=$2,"endDate"=$3,status=$4,"isCurrent"=$5 WHERE id=$6 RETURNING id,name,"startDate","endDate",status,"isCurrent"',
        [name, startDate, endDate, status, isCurrent, req.params.id]
      );
      if (!result.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Academic year not found.' }); }
      await client.query('COMMIT');
      res.json({ year: result.rows[0] });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.delete('/years/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM academic_years WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Academic year not found.' });
    res.json({ ok: true });
  }));

  // ── 2. Section Management ──
  router.get('/sections', auth, admin, wrap(async (_req, res) => {
    const count = await pool.query('SELECT count(*)::int AS c FROM sections');
    if ((count.rows[0]?.c || 0) === 0) {
      const cls = await pool.query('SELECT id,section,room FROM classes');
      for (const c of cls.rows) {
        if (!c.section) continue;
        await pool.query(
          'INSERT INTO sections (id,"classId",name,room,capacity,status) VALUES ($1,$2,$3,$4,40,\'Active\') ON CONFLICT DO NOTHING',
          [randomUUID(), c.id, c.section, c.room || '']
        );
      }
    }
    const result = await pool.query('SELECT id,"classId",name,room,capacity,status FROM sections ORDER BY "classId", name');
    res.json({ sections: result.rows });
  }));

  router.post('/sections', auth, admin, wrap(async (req, res) => {
    const classId = str(req.body?.classId, 100);
    const name = str(req.body?.name, 40);
    const room = str(req.body?.room, 40);
    const capacity = Math.max(1, Math.min(500, Number(req.body?.capacity) || 40));
    const status = str(req.body?.status, 20) === 'Inactive' ? 'Inactive' : 'Active';
    if (!classId || !name) return res.status(400).json({ error: 'Class and section name are required.' });
    const result = await pool.query(
      'INSERT INTO sections (id,"classId",name,room,capacity,status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,"classId",name,room,capacity,status',
      [randomUUID(), classId, name, room, capacity, status]
    );
    res.status(201).json({ section: result.rows[0] });
  }));

  router.put('/sections/:id', auth, admin, wrap(async (req, res) => {
    const classId = str(req.body?.classId, 100);
    const name = str(req.body?.name, 40);
    const room = str(req.body?.room, 40);
    const capacity = Math.max(1, Math.min(500, Number(req.body?.capacity) || 40));
    const status = str(req.body?.status, 20) === 'Inactive' ? 'Inactive' : 'Active';
    if (!classId || !name) return res.status(400).json({ error: 'Class and section name are required.' });
    const result = await pool.query(
      'UPDATE sections SET "classId"=$1,name=$2,room=$3,capacity=$4,status=$5 WHERE id=$6 RETURNING id,"classId",name,room,capacity,status',
      [classId, name, room, capacity, status, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Section not found.' });
    res.json({ section: result.rows[0] });
  }));

  router.delete('/sections/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM sections WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Section not found.' });
    res.json({ ok: true });
  }));

  // ── 3. Subject Management (Master Catalog) ──
  router.get('/subjects', auth, admin, wrap(async (_req, res) => {
    const count = await pool.query('SELECT count(*)::int AS c FROM subjects');
    if ((count.rows[0]?.c || 0) === 0) {
      const existing = await pool.query('SELECT DISTINCT trim(name) AS name FROM class_subjects WHERE trim(name)<>\'\' ORDER BY trim(name)');
      for (const s of existing.rows) {
        const name = String(s.name);
        await pool.query(
          'INSERT INTO subjects (id,name,code,type,description,status) VALUES ($1,$2,$3,\'Core\',\'\',\'Active\') ON CONFLICT DO NOTHING',
          [randomUUID(), name, name.slice(0, 4).toUpperCase()]
        );
      }
    }
    const result = await pool.query('SELECT id,name,code,type,description,status FROM subjects ORDER BY name');
    res.json({ subjects: result.rows });
  }));

  router.post('/subjects', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 100);
    const code = str(req.body?.code, 30);
    const type = str(req.body?.type, 20) || 'Core';
    const description = str(req.body?.description, 400);
    const status = str(req.body?.status, 20) === 'Inactive' ? 'Inactive' : 'Active';
    if (!name) return res.status(400).json({ error: 'Subject name is required.' });
    if (!SUBJECT_TYPES.includes(type as never)) return res.status(400).json({ error: 'Invalid subject type.' });
    const result = await pool.query(
      'INSERT INTO subjects (id,name,code,type,description,status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,name,code,type,description,status',
      [randomUUID(), name, code, type, description, status]
    );
    res.status(201).json({ subject: result.rows[0] });
  }));

  router.put('/subjects/:id', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 100);
    const code = str(req.body?.code, 30);
    const type = str(req.body?.type, 20) || 'Core';
    const description = str(req.body?.description, 400);
    const status = str(req.body?.status, 20) === 'Inactive' ? 'Inactive' : 'Active';
    if (!name) return res.status(400).json({ error: 'Subject name is required.' });
    if (!SUBJECT_TYPES.includes(type as never)) return res.status(400).json({ error: 'Invalid subject type.' });
    const result = await pool.query(
      'UPDATE subjects SET name=$1,code=$2,type=$3,description=$4,status=$5 WHERE id=$6 RETURNING id,name,code,type,description,status',
      [name, code, type, description, status, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Subject not found.' });
    res.json({ subject: result.rows[0] });
  }));

  router.delete('/subjects/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM subjects WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Subject not found.' });
    res.json({ ok: true });
  }));

  // ── 4. Class Teacher Assignment (reuses teacher_classes) ──
  router.get('/class-teachers', auth, admin, wrap(async (_req, res) => {
    const result = await pool.query('SELECT id,"teacherId","classId","academicYear","isClassTeacher" FROM teacher_classes ORDER BY "academicYear" DESC, "isClassTeacher" DESC');
    res.json({ assignments: result.rows });
  }));

  // ── 5. Student Enrollment ──
  router.get('/enrollments', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const classId = str(req.query.classId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (ay) { values.push(ay); clauses.push(`"academicYear"=$${values.length}`); }
    if (classId) { values.push(classId); clauses.push(`"classId"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT id,"studentId","academicYear","classId",section,"rollNo",status,"enrolledDate" FROM student_enrollments ${where} ORDER BY "academicYear" DESC, "rollNo", "enrolledDate" DESC`, values);
    res.json({ enrollments: result.rows });
  }));

  router.post('/enrollments', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.body?.studentId, 100);
    const ay = str(req.body?.academicYear, 20);
    const classId = str(req.body?.classId, 100);
    const section = str(req.body?.section, 40);
    const rollNo = str(req.body?.rollNo, 30);
    const status = str(req.body?.status, 20) || 'Active';
    const enrolledDate = str(req.body?.enrolledDate, 20) || dateKey();
    if (!studentId || !validYear(ay) || !classId || !validDate(enrolledDate)) {
      return res.status(400).json({ error: 'Student, academic year, class, and enrollment date are required.' });
    }
    if (!ENROLLMENT_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid enrollment status.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO student_enrollments (id,"studentId","academicYear","classId",section,"rollNo",status,"enrolledDate")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT ("studentId","academicYear") DO UPDATE SET
          "classId"=EXCLUDED."classId", section=EXCLUDED.section, "rollNo"=EXCLUDED."rollNo",
          status=EXCLUDED.status, "enrolledDate"=EXCLUDED."enrolledDate"
         RETURNING id,"studentId","academicYear","classId",section,"rollNo",status,"enrolledDate"`,
        [randomUUID(), studentId, ay, classId, section, rollNo, status, enrolledDate]
      );
      if (status === 'Active') {
        await client.query('UPDATE students SET "classId"=$1, section=CASE WHEN $2<>\'\' THEN $2 ELSE section END, "academicYear"=$3 WHERE id=$4', [classId, section, ay, studentId]);
      }
      await client.query('COMMIT');
      res.status(201).json({ enrollment: result.rows[0] });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.delete('/enrollments/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM student_enrollments WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Enrollment not found.' });
    res.json({ ok: true });
  }));

  // ── 6. Syllabus Management ──
  router.get('/syllabi', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const classId = str(req.query.classId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (ay) { values.push(ay); clauses.push(`"academicYear"=$${values.length}`); }
    if (classId) { values.push(classId); clauses.push(`"classId"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT id,"academicYear","classId",subject,"unitTitle",description,"estimatedPeriods","completedPeriods","targetDate",status FROM syllabi ${where} ORDER BY "classId", subject, "createdAt"`, values);
    res.json({ syllabi: result.rows });
  }));

  router.post('/syllabi', auth, admin, wrap(async (req, res) => {
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 100);
    const unitTitle = str(req.body?.unitTitle, 160);
    const description = str(req.body?.description, 600);
    const estimatedPeriods = Math.max(1, Math.min(500, Number(req.body?.estimatedPeriods) || 1));
    const completedPeriods = Math.max(0, Math.min(estimatedPeriods, Number(req.body?.completedPeriods) || 0));
    const targetDate = str(req.body?.targetDate, 20);
    const status = str(req.body?.status, 20) || 'Planned';
    if (!validYear(ay) || !classId || !subject || !unitTitle) return res.status(400).json({ error: 'Year, class, subject, and unit title are required.' });
    if (targetDate && !validDate(targetDate)) return res.status(400).json({ error: 'Target date must be YYYY-MM-DD.' });
    if (!SYLLABUS_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const result = await pool.query(
      'INSERT INTO syllabi (id,"academicYear","classId",subject,"unitTitle",description,"estimatedPeriods","completedPeriods","targetDate",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,"academicYear","classId",subject,"unitTitle",description,"estimatedPeriods","completedPeriods","targetDate",status',
      [randomUUID(), ay, classId, subject, unitTitle, description, estimatedPeriods, completedPeriods, targetDate, status]
    );
    res.status(201).json({ syllabus: result.rows[0] });
  }));

  router.put('/syllabi/:id', auth, admin, wrap(async (req, res) => {
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 100);
    const unitTitle = str(req.body?.unitTitle, 160);
    const description = str(req.body?.description, 600);
    const estimatedPeriods = Math.max(1, Math.min(500, Number(req.body?.estimatedPeriods) || 1));
    const completedPeriods = Math.max(0, Math.min(estimatedPeriods, Number(req.body?.completedPeriods) || 0));
    const targetDate = str(req.body?.targetDate, 20);
    const status = str(req.body?.status, 20) || (completedPeriods >= estimatedPeriods ? 'Completed' : completedPeriods > 0 ? 'In Progress' : 'Planned');
    if (!validYear(ay) || !classId || !subject || !unitTitle) return res.status(400).json({ error: 'Year, class, subject, and unit title are required.' });
    if (targetDate && !validDate(targetDate)) return res.status(400).json({ error: 'Target date must be YYYY-MM-DD.' });
    if (!SYLLABUS_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const result = await pool.query(
      'UPDATE syllabi SET "academicYear"=$1,"classId"=$2,subject=$3,"unitTitle"=$4,description=$5,"estimatedPeriods"=$6,"completedPeriods"=$7,"targetDate"=$8,status=$9 WHERE id=$10 RETURNING id,"academicYear","classId",subject,"unitTitle",description,"estimatedPeriods","completedPeriods","targetDate",status',
      [ay, classId, subject, unitTitle, description, estimatedPeriods, completedPeriods, targetDate, status, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Syllabus unit not found.' });
    res.json({ syllabus: result.rows[0] });
  }));

  router.delete('/syllabi/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM syllabi WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Syllabus unit not found.' });
    res.json({ ok: true });
  }));

  // ── 7. Lesson Planning ──
  router.get('/lesson-plans', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const classId = str(req.query.classId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (ay) { values.push(ay); clauses.push(`"academicYear"=$${values.length}`); }
    if (classId) { values.push(classId); clauses.push(`"classId"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await pool.query(`SELECT id,"academicYear","classId",subject,"teacherId","syllabusId",title,objectives,"plannedDate","durationMinutes",status,notes FROM lesson_plans ${where} ORDER BY "plannedDate" DESC`, values);
    res.json({ plans: result.rows });
  }));

  router.post('/lesson-plans', auth, admin, wrap(async (req, res) => {
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 100);
    const teacherId = str(req.body?.teacherId, 100) || null;
    const syllabusId = str(req.body?.syllabusId, 100) || null;
    const title = str(req.body?.title, 180);
    const objectives = str(req.body?.objectives, 600);
    const plannedDate = str(req.body?.plannedDate, 20) || dateKey();
    const durationMinutes = Math.max(10, Math.min(300, Number(req.body?.durationMinutes) || 45));
    const status = str(req.body?.status, 20) || 'Planned';
    const notes = str(req.body?.notes, 600);
    if (!validYear(ay) || !classId || !subject || !title || !validDate(plannedDate)) {
      return res.status(400).json({ error: 'Class, subject, title, and planned date are required.' });
    }
    if (!LESSON_PLAN_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const result = await pool.query(
      'INSERT INTO lesson_plans (id,"academicYear","classId",subject,"teacherId","syllabusId",title,objectives,"plannedDate","durationMinutes",status,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,"academicYear","classId",subject,"teacherId","syllabusId",title,objectives,"plannedDate","durationMinutes",status,notes',
      [randomUUID(), ay, classId, subject, teacherId, syllabusId, title, objectives, plannedDate, durationMinutes, status, notes]
    );
    res.status(201).json({ plan: result.rows[0] });
  }));

  router.put('/lesson-plans/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20) || 'Planned';
    if (!LESSON_PLAN_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const result = await pool.query(
      'UPDATE lesson_plans SET title=$1,objectives=$2,"plannedDate"=$3,"durationMinutes"=$4,status=$5,notes=$6 WHERE id=$7 RETURNING id,"academicYear","classId",subject,"teacherId","syllabusId",title,objectives,"plannedDate","durationMinutes",status,notes',
      [str(req.body?.title, 180), str(req.body?.objectives, 600), str(req.body?.plannedDate, 20) || dateKey(), Math.max(10, Math.min(300, Number(req.body?.durationMinutes) || 45)), status, str(req.body?.notes, 600), req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Lesson plan not found.' });
    res.json({ plan: result.rows[0] });
  }));

  router.delete('/lesson-plans/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM lesson_plans WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Lesson plan not found.' });
    res.json({ ok: true });
  }));

  // ── 8. Academic Calendar ──
  router.get('/events', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const result = ay
      ? await pool.query('SELECT id,"academicYear",title,"eventType","startDate","endDate",description,audience FROM academic_events WHERE "academicYear"=$1 ORDER BY "startDate"', [ay])
      : await pool.query('SELECT id,"academicYear",title,"eventType","startDate","endDate",description,audience FROM academic_events ORDER BY "startDate"');
    res.json({ events: result.rows });
  }));

  router.post('/events', auth, admin, wrap(async (req, res) => {
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const title = str(req.body?.title, 180);
    const eventType = str(req.body?.eventType, 30) || 'Event';
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20) || startDate;
    const description = str(req.body?.description, 600);
    const audience = str(req.body?.audience, 20) || 'Everyone';
    if (!title || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      return res.status(400).json({ error: 'Title and valid start/end dates are required.' });
    }
    if (!EVENT_TYPES.includes(eventType as never) || !AUDIENCES.includes(audience as never)) {
      return res.status(400).json({ error: 'Invalid event type or audience.' });
    }
    const result = await pool.query(
      'INSERT INTO academic_events (id,"academicYear",title,"eventType","startDate","endDate",description,audience) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,"academicYear",title,"eventType","startDate","endDate",description,audience',
      [randomUUID(), ay, title, eventType, startDate, endDate, description, audience]
    );
    res.status(201).json({ event: result.rows[0] });
  }));

  router.delete('/events/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM academic_events WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Event not found.' });
    res.json({ ok: true });
  }));

  // ── 9. School Holidays ──
  router.get('/holidays', auth, admin, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const result = ay
      ? await pool.query('SELECT id,"academicYear",name,"startDate","endDate","holidayType",description FROM school_holidays WHERE "academicYear"=$1 ORDER BY "startDate"', [ay])
      : await pool.query('SELECT id,"academicYear",name,"startDate","endDate","holidayType",description FROM school_holidays ORDER BY "startDate"');
    res.json({ holidays: result.rows });
  }));

  router.post('/holidays', auth, admin, wrap(async (req, res) => {
    const ay = str(req.body?.academicYear, 20) || currentAcademicYear();
    const name = str(req.body?.name, 160);
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20) || startDate;
    const holidayType = str(req.body?.holidayType, 30) || 'Festival';
    const description = str(req.body?.description, 400);
    if (!name || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      return res.status(400).json({ error: 'Holiday name and valid start/end dates are required.' });
    }
    if (!HOLIDAY_TYPES.includes(holidayType as never)) return res.status(400).json({ error: 'Invalid holiday type.' });
    const result = await pool.query(
      'INSERT INTO school_holidays (id,"academicYear",name,"startDate","endDate","holidayType",description) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,"academicYear",name,"startDate","endDate","holidayType",description',
      [randomUUID(), ay, name, startDate, endDate, holidayType, description]
    );
    res.status(201).json({ holiday: result.rows[0] });
  }));

  router.delete('/holidays/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM school_holidays WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Holiday not found.' });
    res.json({ ok: true });
  }));

  // ── 10. Period Management (Bell Schedule) ──
  router.get('/periods', auth, admin, wrap(async (_req, res) => {
    const result = await pool.query('SELECT id,name,"startTime","endTime","periodOrder","isBreak" FROM bell_periods ORDER BY "periodOrder", "startTime"');
    res.json({ periods: result.rows });
  }));

  router.post('/periods', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 80);
    const startTime = str(req.body?.startTime, 10);
    const endTime = str(req.body?.endTime, 10);
    const periodOrder = Math.max(1, Math.min(50, Number(req.body?.periodOrder) || 1));
    const isBreak = Boolean(req.body?.isBreak);
    if (!name || !validTime(startTime) || !validTime(endTime) || endTime <= startTime) {
      return res.status(400).json({ error: 'Enter period name and valid start/end times (HH:MM).' });
    }
    const result = await pool.query(
      'INSERT INTO bell_periods (id,name,"startTime","endTime","periodOrder","isBreak") VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,name,"startTime","endTime","periodOrder","isBreak"',
      [randomUUID(), name, startTime, endTime, periodOrder, isBreak]
    );
    res.status(201).json({ period: result.rows[0] });
  }));

  router.delete('/periods/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM bell_periods WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Period not found.' });
    res.json({ ok: true });
  }));

  // ── 11. Substitute Teacher Assignment ──
  router.get('/substitutes', auth, admin, wrap(async (req, res) => {
    const date = str(req.query.date, 20);
    const result = date
      ? await pool.query('SELECT id,date,"classId",subject,"periodTime","originalTeacherId","substituteTeacherId","lessonId",reason,status FROM substitute_assignments WHERE date=$1 ORDER BY "periodTime"', [date])
      : await pool.query('SELECT id,date,"classId",subject,"periodTime","originalTeacherId","substituteTeacherId","lessonId",reason,status FROM substitute_assignments ORDER BY date DESC, "periodTime" LIMIT 200');
    res.json({ substitutes: result.rows });
  }));

  router.post('/substitutes', auth, admin, wrap(async (req, res) => {
    const date = str(req.body?.date, 20);
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 100);
    const periodTime = str(req.body?.periodTime, 10);
    const originalTeacherId = str(req.body?.originalTeacherId, 100) || null;
    const substituteTeacherId = str(req.body?.substituteTeacherId, 100);
    const lessonId = str(req.body?.lessonId, 100) || null;
    const reason = str(req.body?.reason, 400);
    if (!validDate(date) || !classId || !subject || !validTime(periodTime) || !substituteTeacherId) {
      return res.status(400).json({ error: 'Date, class, subject, time, and substitute teacher are required.' });
    }
    if (originalTeacherId && originalTeacherId === substituteTeacherId) {
      return res.status(400).json({ error: 'Substitute teacher must be different from the original teacher.' });
    }

    // Check clash with existing lessons on the same weekday & time OR existing substitute assignment on that date & time.
    const day = weekday(date);
    const lessons = await pool.query('SELECT date, time FROM lessons WHERE "teacherId"=$1 AND time=$2', [substituteTeacherId, periodTime]);
    const hasLessonClash = lessons.rows.some(l => weekday(String(l.date)) === day && currentAcademicYear(String(l.date)) === currentAcademicYear(date));
    const subClash = await pool.query('SELECT 1 FROM substitute_assignments WHERE date=$1 AND "periodTime"=$2 AND "substituteTeacherId"=$3 AND status<>\'Cancelled\'', [date, periodTime, substituteTeacherId]);
    if (subClash.rowCount) {
      return res.status(409).json({ error: 'This substitute teacher is already assigned another period at the same date and time.' });
    }

    const result = await pool.query(
      'INSERT INTO substitute_assignments (id,date,"classId",subject,"periodTime","originalTeacherId","substituteTeacherId","lessonId",reason,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,\'Assigned\') RETURNING id,date,"classId",subject,"periodTime","originalTeacherId","substituteTeacherId","lessonId",reason,status',
      [randomUUID(), date, classId, subject, periodTime, originalTeacherId, substituteTeacherId, lessonId, reason]
    );
    res.status(201).json({
      substitute: result.rows[0],
      warning: hasLessonClash ? 'Note: this substitute teacher has a regular timetable lesson at the same weekday and time.' : ''
    });
  }));

  router.patch('/substitutes/:id/status', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    if (!SUBSTITUTE_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const result = await pool.query(
      'UPDATE substitute_assignments SET status=$1 WHERE id=$2 RETURNING id,date,"classId",subject,"periodTime","originalTeacherId","substituteTeacherId","lessonId",reason,status',
      [status, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Substitute assignment not found.' });
    res.json({ substitute: result.rows[0] });
  }));

  router.delete('/substitutes/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM substitute_assignments WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Substitute assignment not found.' });
    res.json({ ok: true });
  }));

  return router;
}
