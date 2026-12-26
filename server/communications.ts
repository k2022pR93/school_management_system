import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import { dateKey, type User } from '../shared/model';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const CHANNELS = ['SMS', 'Email', 'WhatsApp', 'Push'] as const;
const CATEGORIES = ['General', 'Birthday', 'Fee Reminder', 'Attendance', 'Examination', 'Holiday', 'Homework', 'Notice', 'Bulk Campaign'] as const;

function str(v: unknown, max = 500): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function providerFor(channel: string): string {
  if (channel === 'Email') return 'Simulated (SMTP Log)';
  if (channel === 'WhatsApp') return 'WhatsApp Ready (Log)';
  if (channel === 'Push') return 'In-App Push';
  return 'Simulated (SMS Log)';
}

export function createCommunicationsRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  // ── Delivery Logs ──
  router.get('/logs', auth, admin, wrap(async (req, res) => {
    const channel = str(req.query.channel, 20);
    const category = str(req.query.category, 30);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (channel) { values.push(channel); clauses.push(`channel=$${values.length}`); }
    if (category) { values.push(category); clauses.push(`category=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const r = await pool.query(`SELECT * FROM communication_logs ${where} ORDER BY "createdAt" DESC LIMIT 300`, values);
    res.json({
      logs: r.rows.map(row => ({ ...row, createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : '' }))
    });
  }));

  // ── Single Send (SMS / Email / WhatsApp / Push) ──
  router.post('/send', auth, admin, wrap(async (req, res) => {
    const channel = CHANNELS.includes(str(req.body?.channel, 20) as never) ? str(req.body.channel, 20) : 'SMS';
    const category = CATEGORIES.includes(str(req.body?.category, 30) as never) ? str(req.body.category, 30) : 'General';
    const recipientType = ['student', 'parent', 'teacher', 'group'].includes(str(req.body?.recipientType, 20)) ? str(req.body.recipientType, 20) : 'parent';
    const recipientId = str(req.body?.recipientId, 100) || null;
    const recipientName = str(req.body?.recipientName, 140) || 'Recipient';
    const destination = str(req.body?.destination, 160) || (channel === 'Push' ? 'In-App' : 'Not on file');
    const subject = str(req.body?.subject, 180);
    const message = str(req.body?.message, 1500);
    if (!message) return res.status(400).json({ error: 'Message body is required.' });
    const status = destination === 'Not on file' ? 'Queued' : 'Sent';
    const r = await pool.query(
      `INSERT INTO communication_logs (id,channel,category,audience,"recipientType","recipientId","recipientName",destination,subject,message,provider,status,"sentBy")
       VALUES ($1,$2,$3,'Individual',$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [randomUUID(), channel, category, recipientType, recipientId, recipientName, destination, subject, message, providerFor(channel), status, req.user?.email || req.user?.name || 'admin']
    );
    res.status(201).json({ log: r.rows[0] });
  }));

  // ── Birthdays Today & This Month (Students + Teachers) ──
  router.get('/birthdays', auth, admin, wrap(async (_req, res) => {
    const today = dateKey();
    const mmdd = today.slice(5, 10);
    const mm = today.slice(5, 7);
    const [stuRes, tchRes] = await Promise.all([
      pool.query('SELECT id,name,"dateOfBirth",email,phone,"fatherName","fatherPhone","fatherEmail","classId" FROM students WHERE "dateOfBirth"<>\'\' AND status=\'Active\''),
      pool.query('SELECT id,name,"dateOfBirth",email,phone,designation FROM teachers WHERE "dateOfBirth"<>\'\' AND status=\'Active\'')
    ]);
    const list: Record<string, unknown>[] = [];
    for (const s of stuRes.rows) {
      const dob = String(s.dateOfBirth || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) continue;
      if (dob.slice(5, 7) === mm) {
        list.push({
          id: String(s.id), type: 'student', name: String(s.name), dateOfBirth: dob,
          isToday: dob.slice(5, 10) === mmdd,
          phone: String(s.fatherPhone || s.phone || ''), email: String(s.fatherEmail || s.email || ''),
          meta: 'Student'
        });
      }
    }
    for (const t of tchRes.rows) {
      const dob = String(t.dateOfBirth || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) continue;
      if (dob.slice(5, 7) === mm) {
        list.push({
          id: String(t.id), type: 'teacher', name: String(t.name), dateOfBirth: dob,
          isToday: dob.slice(5, 10) === mmdd,
          phone: String(t.phone || ''), email: String(t.email || ''),
          meta: String(t.designation || 'Teacher')
        });
      }
    }
    list.sort((a, b) => Number(b.isToday) - Number(a.isToday) || String(a.dateOfBirth).slice(5).localeCompare(String(b.dateOfBirth).slice(5)));
    res.json({ today: mmdd, month: mm, birthdays: list });
  }));

  // ── Pending Fee Reminders Preview ──
  router.get('/fee-reminders', auth, admin, wrap(async (_req, res) => {
    const [stuRes, feeRes] = await Promise.all([
      pool.query('SELECT id,name,"classId","fatherName","fatherPhone","fatherEmail",phone,email FROM students WHERE status=\'Active\''),
      pool.query('SELECT "studentId",amount,date FROM fees WHERE status<>\'Paid\'')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));
    const totals = new Map<string, { amount: number; count: number; earliestDue: string }>();
    for (const f of feeRes.rows) {
      const sid = String(f.studentId);
      const cur = totals.get(sid) || { amount: 0, count: 0, earliestDue: String(f.date) };
      cur.amount += Number(f.amount || 0);
      cur.count += 1;
      if (String(f.date) < cur.earliestDue) cur.earliestDue = String(f.date);
      totals.set(sid, cur);
    }
    const reminders = Array.from(totals.entries())
      .map(([sid, info]) => {
        const s = stuMap.get(sid);
        if (!s) return null;
        return {
          studentId: sid, studentName: String(s.name), classId: String(s.classId),
          parentName: String(s.fatherName || 'Parent / Guardian'),
          phone: String(s.fatherPhone || s.phone || ''), email: String(s.fatherEmail || s.email || ''),
          pendingAmount: Number(info.amount.toFixed(2)), pendingItems: info.count, earliestDue: info.earliestDue
        };
      })
      .filter(Boolean)
      .sort((a, b) => Number(b!.pendingAmount) - Number(a!.pendingAmount));
    res.json({ reminders });
  }));

  // ── Holidays for Broadcast ──
  router.get('/holidays', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM school_holidays ORDER BY "startDate" ASC LIMIT 50');
    res.json({ holidays: r.rows });
  }));

  // ── Bulk SMS / Email / WhatsApp / Push Campaign ──
  router.post('/bulk', auth, admin, wrap(async (req, res) => {
    const channel = CHANNELS.includes(str(req.body?.channel, 20) as never) ? str(req.body.channel, 20) : 'SMS';
    const category = CATEGORIES.includes(str(req.body?.category, 30) as never) ? str(req.body.category, 30) : 'Bulk Campaign';
    const audience = str(req.body?.audience, 60) || 'All Parents';
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 180);
    const message = str(req.body?.message, 1500);
    if (!message) return res.status(400).json({ error: 'Campaign message is required.' });

    let recipients: { type: 'student' | 'parent' | 'teacher'; id: string; name: string; phone: string; email: string }[] = [];
    if (audience === 'All Teachers') {
      const r = await pool.query('SELECT id,name,phone,email FROM teachers WHERE status=\'Active\'');
      recipients = r.rows.map(t => ({ type: 'teacher', id: String(t.id), name: String(t.name), phone: String(t.phone || ''), email: String(t.email || '') }));
    } else if (audience === 'Pending Fee Parents') {
      const r = await pool.query('SELECT DISTINCT s.id,s.name,s."fatherName",s."fatherPhone",s."fatherEmail",s.phone,s.email FROM students s JOIN fees f ON f."studentId"=s.id WHERE f.status<>\'Paid\' AND s.status=\'Active\'');
      recipients = r.rows.map(s => ({ type: 'parent', id: String(s.id), name: String(s.fatherName || `${s.name}'s Parent`), phone: String(s.fatherPhone || s.phone || ''), email: String(s.fatherEmail || s.email || '') }));
    } else if (audience === 'Specific Class' && classId) {
      const r = await pool.query('SELECT id,name,"fatherName","fatherPhone","fatherEmail",phone,email FROM students WHERE "classId"=$1 AND status=\'Active\'', [classId]);
      recipients = r.rows.map(s => ({ type: 'parent', id: String(s.id), name: String(s.fatherName || `${s.name}'s Parent`), phone: String(s.fatherPhone || s.phone || ''), email: String(s.fatherEmail || s.email || '') }));
    } else if (audience === 'All Students') {
      const r = await pool.query('SELECT id,name,phone,email FROM students WHERE status=\'Active\'');
      recipients = r.rows.map(s => ({ type: 'student', id: String(s.id), name: String(s.name), phone: String(s.phone || ''), email: String(s.email || '') }));
    } else {
      const r = await pool.query('SELECT id,name,"fatherName","fatherPhone","fatherEmail",phone,email FROM students WHERE status=\'Active\'');
      recipients = r.rows.map(s => ({ type: 'parent', id: String(s.id), name: String(s.fatherName || `${s.name}'s Parent`), phone: String(s.fatherPhone || s.phone || ''), email: String(s.fatherEmail || s.email || '') }));
    }

    if (!recipients.length) return res.status(400).json({ error: 'No matching active recipients found.' });
    const actor = req.user?.email || req.user?.name || 'admin';
    const provider = providerFor(channel);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const rec of recipients) {
        const dest = channel === 'Email' ? (rec.email || 'Not on file') : channel === 'Push' ? 'In-App' : (rec.phone || 'Not on file');
        const status = dest === 'Not on file' ? 'Queued' : 'Sent';
        const personalized = message.replace(/\{\{name\}\}/gi, rec.name);
        await client.query(
          `INSERT INTO communication_logs (id,channel,category,audience,"recipientType","recipientId","recipientName",destination,subject,message,provider,status,"sentBy")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [randomUUID(), channel, category, audience, rec.type, rec.id, rec.name, dest, subject, personalized, provider, status, actor]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ sent: recipients.length, channel, audience });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  return router;
}
