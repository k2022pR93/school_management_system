import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pool, hashPassword, checkPassword } from './db';
import { LOG_FILE_PATH } from './api-logger';
import type { User } from '../shared/model';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const ROLES = ['admin', 'teacher', 'student', 'parent'] as const;
const MODULES = ['students', 'teachers', 'academic', 'attendance', 'exams', 'homework', 'materials', 'fees', 'library', 'transport', 'admissions', 'inventory', 'communications', 'reports', 'system'] as const;

function str(v: unknown, max = 400): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }

async function recordAudit(user: User | undefined, action: string, target: string, details: string) {
  await pool.query(
    'INSERT INTO audit_logs (id,"actorId","actorEmail","actorRole",action,target,details) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [randomUUID(), user?.id || null, user?.email || 'system', user?.role || 'system', action, target, details]
  ).catch(() => {});
}

export async function recordLoginEvent(opts: {
  userId?: string | null; email: string; role: string; outcome: 'Success' | 'Failed';
  ip: string; userAgent: string; reason?: string;
}) {
  await pool.query(
    'INSERT INTO login_history (id,"userId",email,role,outcome,"ipAddress","userAgent",reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [randomUUID(), opts.userId || null, opts.email, opts.role, opts.outcome, opts.ip.slice(0, 80), opts.userAgent.slice(0, 240), opts.reason || '']
  ).catch(() => {});
}

async function ensureDefaultPermissions() {
  for (const role of ROLES) {
    for (const mod of MODULES) {
      const canView = role === 'admin'
        || (role === 'teacher' && ['students', 'academic', 'attendance', 'exams', 'homework', 'materials', 'library'].includes(mod))
        || ((role === 'student' || role === 'parent') && ['attendance', 'exams', 'homework', 'materials', 'fees', 'library', 'transport'].includes(mod));
      const canWrite = role === 'admin' || (role === 'teacher' && ['attendance', 'exams', 'homework', 'materials'].includes(mod));
      await pool.query(
        'INSERT INTO role_permissions (id,role,module,"canView","canCreate","canEdit","canDelete") VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (role,module) DO NOTHING',
        [`perm-${role}-${mod}`, role, mod, canView, canWrite, canWrite, role === 'admin']
      );
    }
  }
}

export function createSystemRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  // ── School & System Settings ──
  router.get('/settings', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM school_settings WHERE id=\'default\'');
    res.json({ settings: r.rows[0] || { id: 'default', schoolName: 'Oakridge Academy', currency: 'INR', timezone: 'Asia/Kolkata', currentAcademicYear: '2026-2027' } });
  }));

  router.put('/settings', auth, admin, wrap(async (req, res) => {
    const schoolName = str(req.body?.schoolName, 140) || 'Oakridge Academy';
    const r = await pool.query(
      `INSERT INTO school_settings (id,"schoolName",tagline,email,phone,website,address,currency,timezone,"currentAcademicYear","dateFormat","maintenanceMode","updatedAt")
       VALUES ('default',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())
       ON CONFLICT (id) DO UPDATE SET
         "schoolName"=EXCLUDED."schoolName", tagline=EXCLUDED.tagline, email=EXCLUDED.email, phone=EXCLUDED.phone,
         website=EXCLUDED.website, address=EXCLUDED.address, currency=EXCLUDED.currency, timezone=EXCLUDED.timezone,
         "currentAcademicYear"=EXCLUDED."currentAcademicYear", "dateFormat"=EXCLUDED."dateFormat",
         "maintenanceMode"=EXCLUDED."maintenanceMode", "updatedAt"=now()
       RETURNING *`,
      [
        schoolName, str(req.body?.tagline, 200), str(req.body?.email, 140), str(req.body?.phone, 40),
        str(req.body?.website, 160), str(req.body?.address, 300), str(req.body?.currency, 10) || 'INR',
        str(req.body?.timezone, 60) || 'Asia/Kolkata', str(req.body?.currentAcademicYear, 20) || '2026-2027',
        str(req.body?.dateFormat, 20) || 'YYYY-MM-DD', Boolean(req.body?.maintenanceMode)
      ]
    );
    await recordAudit(req.user, 'SETTINGS_UPDATE', 'school_settings', `Updated profile/settings (${schoolName}).`);
    res.json({ settings: r.rows[0] });
  }));

  // ── Role & Module-wise Permissions ──
  router.get('/permissions', auth, admin, wrap(async (_req, res) => {
    await ensureDefaultPermissions();
    const r = await pool.query('SELECT * FROM role_permissions ORDER BY role, module');
    res.json({ permissions: r.rows, roles: ROLES, modules: MODULES });
  }));

  router.put('/permissions', auth, admin, wrap(async (req, res) => {
    const items = Array.isArray(req.body?.permissions) ? req.body.permissions : [req.body];
    for (const p of items) {
      if (!ROLES.includes(p?.role) || !MODULES.includes(p?.module)) continue;
      await pool.query(
        'UPDATE role_permissions SET "canView"=$1,"canCreate"=$2,"canEdit"=$3,"canDelete"=$4 WHERE role=$5 AND module=$6',
        [Boolean(p.canView), Boolean(p.canCreate), Boolean(p.canEdit), Boolean(p.canDelete), p.role, p.module]
      );
    }
    await recordAudit(req.user, 'PERMISSIONS_UPDATE', 'role_permissions', `Updated ${items.length} role permission rule(s).`);
    res.json({ ok: true });
  }));

  // ── Password Management (Self + Admin Reset) ──
  router.post('/change-password', auth, wrap(async (req, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    const uRes = await pool.query('SELECT id,password FROM users WHERE id=$1', [req.user!.id]);
    const user = uRes.rows[0];
    if (!user || !checkPassword(currentPassword, String(user.password))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    await pool.query('UPDATE users SET password=$1 WHERE id=$2', [hashPassword(newPassword), req.user!.id]);
    await recordAudit(req.user, 'PASSWORD_CHANGED', req.user!.email, 'User changed own password.');
    res.json({ ok: true });
  }));

  router.get('/users', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT id,name,email,role FROM users ORDER BY role, name');
    res.json({ users: r.rows });
  }));

  router.post('/users/:id/reset-password', auth, admin, wrap(async (req, res) => {
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    const r = await pool.query('UPDATE users SET password=$1 WHERE id=$2 RETURNING email', [hashPassword(newPassword), req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'User not found.' });
    await recordAudit(req.user, 'ADMIN_PASSWORD_RESET', String(r.rows[0].email), 'Admin reset user password.');
    res.json({ ok: true });
  }));

  // ── Login History & Audit Logs ──
  router.get('/login-history', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM login_history ORDER BY "createdAt" DESC LIMIT 200');
    res.json({ history: r.rows });
  }));

  router.get('/audit-logs', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM audit_logs ORDER BY "createdAt" DESC LIMIT 200');
    res.json({ logs: r.rows });
  }));

  // ── Error Logs (parsed from sms_logs.log) & SMS / Email Logs ──
  router.get('/logs/errors', auth, admin, wrap(async (_req, res) => {
    let raw = '';
    try { raw = await readFile(LOG_FILE_PATH, 'utf8'); } catch { raw = ''; }
    const blocks = raw.split('================================================================================')
      .map(b => b.trim())
      .filter(b => b && /STATUS:\s*[45]\d\d|OUTCOME:\s*(failed|error)/i.test(b))
      .reverse()
      .slice(0, 100);
    res.json({ errors: blocks });
  }));

  router.get('/logs/messages', auth, admin, wrap(async (req, res) => {
    const channel = str(req.query.channel, 20) === 'Email' ? 'Email' : 'SMS';
    const [commRes, attSms] = await Promise.all([
      pool.query('SELECT id,channel,category,"recipientName",destination,subject,message,provider,status,"sentBy","createdAt" FROM communication_logs WHERE channel=$1 ORDER BY "createdAt" DESC LIMIT 150', [channel]),
      channel === 'SMS'
        ? pool.query('SELECT id,\'SMS\' AS channel,category,"recipientName",phone AS destination,\'\' AS subject,message,provider,status,"sentBy","createdAt" FROM sms_notifications ORDER BY "createdAt" DESC LIMIT 150').catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] })
    ]);
    const logs = [...commRes.rows, ...attSms.rows]
      .sort((a, b) => new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime())
      .slice(0, 200);
    res.json({ logs });
  }));

  // ── API Keys Management ──
  router.get('/api-keys', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT id,name,"keyPrefix",scopes,status,"createdBy","createdAt" FROM api_keys ORDER BY "createdAt" DESC');
    res.json({ keys: r.rows });
  }));

  router.post('/api-keys', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 100);
    const scopes = str(req.body?.scopes, 100) || 'read';
    if (!name) return res.status(400).json({ error: 'API key name is required.' });
    const rawKey = `cmp_${randomBytes(20).toString('hex')}`;
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = `${rawKey.slice(0, 10)}...${rawKey.slice(-4)}`;
    const r = await pool.query(
      'INSERT INTO api_keys (id,name,"keyPrefix","keyHash",scopes,status,"createdBy") VALUES ($1,$2,$3,$4,$5,\'Active\',$6) RETURNING id,name,"keyPrefix",scopes,status,"createdBy","createdAt"',
      [randomUUID(), name, keyPrefix, keyHash, scopes, req.user?.email || 'admin']
    );
    await recordAudit(req.user, 'API_KEY_CREATED', name, `Created API key ${keyPrefix}`);
    res.status(201).json({ apiKey: rawKey, key: r.rows[0] });
  }));

  router.patch('/api-keys/:id', auth, admin, wrap(async (req, res) => {
    const status = req.body?.status === 'Active' ? 'Active' : 'Revoked';
    const r = await pool.query('UPDATE api_keys SET status=$1 WHERE id=$2 RETURNING id,name,status', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'API key not found.' });
    await recordAudit(req.user, 'API_KEY_STATUS', String(r.rows[0].name), `Set status to ${status}`);
    res.json({ key: r.rows[0] });
  }));

  // ── Safe JSON Backup & Restore (excludes passwords & sessions) ──
  router.get('/backup', auth, admin, wrap(async (req, res) => {
    const tables = ['classes', 'students', 'teachers', 'attendance', 'grades', 'fees', 'fee_structures', 'fee_categories', 'lessons', 'announcements', 'school_settings', 'role_permissions'];
    const snapshot: Record<string, unknown[]> = {};
    for (const t of tables) {
      try { snapshot[t] = (await pool.query(`SELECT * FROM "${t}"`)).rows; } catch { snapshot[t] = []; }
    }
    await recordAudit(req.user, 'BACKUP_EXPORTED', 'system', `Exported snapshot (${tables.length} tables).`);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="campusly-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), tables: snapshot }, null, 2));
  }));

  router.post('/restore', auth, admin, wrap(async (req, res) => {
    const tables = req.body?.tables;
    if (!tables || typeof tables !== 'object') {
      return res.status(400).json({ error: 'Provide a valid backup JSON object containing a "tables" field.' });
    }
    let restored = 0;
    if (Array.isArray(tables.school_settings) && tables.school_settings[0]) {
      const s = tables.school_settings[0];
      await pool.query(
        'UPDATE school_settings SET "schoolName"=$1,tagline=$2,email=$3,phone=$4,website=$5,address=$6,currency=$7,timezone=$8,"currentAcademicYear"=$9 WHERE id=\'default\'',
        [str(s.schoolName, 140) || 'Oakridge Academy', str(s.tagline, 200), str(s.email, 140), str(s.phone, 40), str(s.website, 160), str(s.address, 300), str(s.currency, 10) || 'INR', str(s.timezone, 60) || 'Asia/Kolkata', str(s.currentAcademicYear, 20) || '2026-2027']
      );
      restored++;
    }
    if (Array.isArray(tables.role_permissions)) {
      for (const p of tables.role_permissions) {
        if (!ROLES.includes(p?.role) || !MODULES.includes(p?.module)) continue;
        await pool.query(
          'INSERT INTO role_permissions (id,role,module,"canView","canCreate","canEdit","canDelete") VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (role,module) DO UPDATE SET "canView"=EXCLUDED."canView","canCreate"=EXCLUDED."canCreate","canEdit"=EXCLUDED."canEdit","canDelete"=EXCLUDED."canDelete"',
          [`perm-${p.role}-${p.module}`, p.role, p.module, Boolean(p.canView), Boolean(p.canCreate), Boolean(p.canEdit), Boolean(p.canDelete)]
        );
        restored++;
      }
    }
    await recordAudit(req.user, 'BACKUP_RESTORED', 'system', `Safely restored ${restored} configuration record(s).`);
    res.json({ ok: true, restored });
  }));

  return router;
}
