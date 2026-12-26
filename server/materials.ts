import express, { type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { pool } from './db';
import type { User } from '../shared/model';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const MATERIAL_TYPES = ['Notes', 'Worksheet', 'Syllabus', 'Reference', 'Video Link', 'Question Bank', 'Other'] as const;
const UPLOADS_ROOT = resolve('uploads', 'materials');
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
function safePath(storedName: string): string {
  const full = resolve(UPLOADS_ROOT, basename(storedName));
  if (!full.startsWith(UPLOADS_ROOT + sep)) throw new Error('Invalid file path.');
  return full;
}
function verifyMagic(buffer: Buffer, mime: string): boolean {
  if (mime === 'image/png') return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50;
  if (mime === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8;
  if (mime === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF';
  if (mime === 'application/pdf') return buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-';
  return true;
}

function staffOnly(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin' && req.user?.role !== 'teacher') {
    return res.status(403).json({ error: 'Admin or teacher access required.' });
  }
  next();
}

export function createMaterialsRouter(auth: RequestHandler, _admin: RequestHandler) {
  const router = express.Router();
  const largeJson = express.json({ limit: '8mb' });

  router.get('/', auth, wrap(async (req, res) => {
    const user = req.user!;
    const classFilter = str(req.query.classId, 100);
    const subjectFilter = str(req.query.subject, 120).toLowerCase();

    let allowedClasses: string[] | null = null;
    if (user.role === 'student' || user.role === 'parent') {
      if (user.studentIds.length) {
        const sr = await pool.query('SELECT DISTINCT "classId" FROM students WHERE id = ANY($1::text[])', [user.studentIds]);
        allowedClasses = sr.rows.map(r => String(r.classId));
      } else {
        allowedClasses = [];
      }
    }

    const r = await pool.query('SELECT id,title,description,"classId",subject,"materialType","externalUrl","fileName","mimeType","fileSize","uploadedBy","createdAt" FROM study_materials ORDER BY "createdAt" DESC LIMIT 300');
    const materials = r.rows
      .filter(m => {
        if (allowedClasses !== null && m.classId && !allowedClasses.includes(String(m.classId))) return false;
        if (classFilter && String(m.classId || '') !== classFilter) return false;
        if (subjectFilter && String(m.subject).toLowerCase() !== subjectFilter) return false;
        return true;
      })
      .map(m => ({ ...m, fileSize: Number(m.fileSize || 0), createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : '' }));
    res.json({ materials });
  }));

  router.post('/', auth, staffOnly, largeJson, wrap(async (req, res) => {
    const title = str(req.body?.title, 180);
    const subject = str(req.body?.subject, 120);
    const classId = str(req.body?.classId, 100) || null;
    const materialType = MATERIAL_TYPES.includes(str(req.body?.materialType, 40) as never) ? str(req.body.materialType, 40) : 'Notes';
    const externalUrl = str(req.body?.externalUrl, 400);
    const description = str(req.body?.description, 1000);

    if (!title || !subject) return res.status(400).json({ error: 'Title and subject are required.' });
    if (externalUrl && !/^https?:\/\//i.test(externalUrl)) return res.status(400).json({ error: 'External URL must start with http:// or https://.' });

    let fileName = '', storedName = '', mimeType = '', fileSize = 0;
    if (typeof req.body?.contentBase64 === 'string' && req.body.contentBase64 && req.body?.mimeType) {
      mimeType = str(req.body.mimeType, 120);
      const ext = ALLOWED_MIMES[mimeType];
      if (!ext) return res.status(400).json({ error: 'Allowed file types: PDF, JPG, PNG, WEBP, TXT, DOC, DOCX.' });
      const cleaned = req.body.contentBase64.includes(',') ? req.body.contentBase64.split(',').pop() : req.body.contentBase64;
      const buf = Buffer.from(cleaned, 'base64');
      if (!buf.length || buf.length > MAX_UPLOAD_BYTES || !verifyMagic(buf, mimeType)) {
        return res.status(400).json({ error: 'Invalid or oversized file (max 5 MB).' });
      }
      fileName = basename(str(req.body.fileName, 160) || 'material');
      storedName = `${randomUUID()}${ext}`;
      fileSize = buf.length;
      await mkdir(UPLOADS_ROOT, { recursive: true });
      await writeFile(safePath(storedName), buf);
    }

    const r = await pool.query(
      'INSERT INTO study_materials (id,title,description,"classId",subject,"materialType","externalUrl","fileName","storedName","mimeType","fileSize","uploadedBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *',
      [randomUUID(), title, description, classId, subject, materialType, externalUrl, fileName, storedName, mimeType, fileSize, req.user?.email || req.user?.name || 'staff']
    );
    res.status(201).json({ material: r.rows[0] });
  }));

  router.get('/:id/download', auth, wrap(async (req, res) => {
    const r = await pool.query('SELECT * FROM study_materials WHERE id=$1', [req.params.id]);
    const mat = r.rows[0];
    if (!mat || !mat.storedName) return res.status(404).json({ error: 'File not found.' });
    const buf = await readFile(safePath(String(mat.storedName)));
    res.setHeader('Content-Type', String(mat.mimeType));
    res.setHeader('Content-Disposition', `attachment; filename="${String(mat.fileName).replace(/"/g, '')}"`);
    res.send(buf);
  }));

  router.delete('/:id', auth, staffOnly, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM study_materials WHERE id=$1 RETURNING "storedName"', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Study material not found.' });
    if (r.rows[0].storedName) await unlink(safePath(String(r.rows[0].storedName))).catch(() => {});
    res.json({ ok: true });
  }));

  return router;
}
