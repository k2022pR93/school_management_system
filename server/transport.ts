import express, { type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { pool } from './db';
import { dateKey, type User } from '../shared/model';
import {
  BUS_ALERT_CATEGORIES, DRIVER_STATUSES, VEHICLE_STATUSES, VEHICLE_TYPES
} from '../shared/transport';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

const UPLOADS_ROOT = resolve('uploads', 'transport');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIMES: Record<string, string> = {
  'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'
};

function str(v: unknown, max = 300): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function posNum(v: unknown, fallback = 0): number { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : fallback; }
function posInt(v: unknown, fallback = 0): number { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? n : fallback; }
function validDate(d: string): boolean { return !d || /^\d{4}-\d{2}-\d{2}$/.test(d); }
function hashKey(k: string): string { return createHash('sha256').update(k).digest('hex'); }

function safePath(vehicleId: string, storedName: string): string {
  const full = resolve(UPLOADS_ROOT, vehicleId.replace(/[^a-zA-Z0-9_-]/g, ''), basename(storedName));
  if (!full.startsWith(UPLOADS_ROOT + sep)) throw new Error('Invalid path.');
  return full;
}

function verifyMagic(buffer: Buffer, mime: string): boolean {
  if (mime === 'image/png') return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50;
  if (mime === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8;
  if (mime === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF';
  if (mime === 'application/pdf') return buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-';
  return false;
}

export function createTransportRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = express.Router();
  const largeJson = express.json({ limit: '8mb' });

  // ── Student / Parent read-only assigned transport summary ──
  router.get('/my', auth, wrap(async (req, res) => {
    const ids = req.user!.studentIds;
    if (!ids.length) return res.json({ assignments: [] });
    const [aRes, rRes, sRes, vRes, dRes] = await Promise.all([
      pool.query('SELECT * FROM transport_assignments WHERE "studentId" = ANY($1::text[])', [ids]),
      pool.query('SELECT * FROM transport_routes'),
      pool.query('SELECT * FROM transport_stops'),
      pool.query('SELECT id,"vehicleNo","vehicleType",model,"lastLat","lastLng","lastSpeed","lastGpsAt",status FROM transport_vehicles'),
      pool.query('SELECT id,name,phone FROM transport_drivers')
    ]);
    const rMap = new Map(rRes.rows.map(r => [String(r.id), r]));
    const sMap = new Map(sRes.rows.map(s => [String(s.id), s]));
    const vMap = new Map(vRes.rows.map(v => [String(v.id), v]));
    const dMap = new Map(dRes.rows.map(d => [String(d.id), d]));
    const assignments = aRes.rows.map(a => {
      const route = rMap.get(String(a.routeId));
      const stop = a.stopId ? sMap.get(String(a.stopId)) : undefined;
      const vehicle = route?.vehicleId ? vMap.get(String(route.vehicleId)) : undefined;
      const driver = route?.driverId ? dMap.get(String(route.driverId)) : undefined;
      return {
        id: String(a.id),
        status: String(a.status),
        monthlyFee: Number(a.monthlyFee || 0),
        routeName: String(route?.routeName || 'Route'),
        routeCode: String(route?.routeCode || ''),
        stopName: String(stop?.stopName || '—'),
        pickupTime: String(stop?.pickupTime || route?.morningTime || ''),
        dropTime: String(stop?.dropTime || route?.afternoonTime || ''),
        vehicleNo: String(vehicle?.vehicleNo || '—'),
        driverName: String(driver?.name || '—'),
        driverPhone: String(driver?.phone || ''),
        lastLat: vehicle?.lastLat !== null && vehicle?.lastLat !== undefined ? Number(vehicle.lastLat) : null,
        lastLng: vehicle?.lastLng !== null && vehicle?.lastLng !== undefined ? Number(vehicle.lastLng) : null,
        lastGpsAt: String(vehicle?.lastGpsAt || '')
      };
    });
    res.json({ assignments });
  }));

  // ── Drivers ──
  router.get('/drivers', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT * FROM transport_drivers ORDER BY name ASC');
    res.json({ drivers: r.rows });
  }));

  router.post('/drivers', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 120);
    const phone = str(req.body?.phone, 40);
    const licenseNo = str(req.body?.licenseNo, 60).toUpperCase();
    const licenseExpiry = str(req.body?.licenseExpiry, 20);
    const status = DRIVER_STATUSES.includes(str(req.body?.status, 20) as never) ? str(req.body.status, 20) : 'Active';
    if (!name || !phone || !licenseNo || !validDate(licenseExpiry)) {
      return res.status(400).json({ error: 'Name, phone, and license number are required.' });
    }
    const r = await pool.query(
      'INSERT INTO transport_drivers (id,name,phone,"licenseNo","licenseExpiry","emergencyContact",address,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [randomUUID(), name, phone, licenseNo, licenseExpiry, str(req.body?.emergencyContact, 80), str(req.body?.address, 240), status]
    );
    res.status(201).json({ driver: r.rows[0] });
  }));

  router.patch('/drivers/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    if (!DRIVER_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const r = await pool.query('UPDATE transport_drivers SET status=$1 WHERE id=$2 RETURNING *', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Driver not found.' });
    res.json({ driver: r.rows[0] });
  }));

  router.delete('/drivers/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_drivers WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Driver not found.' });
    res.json({ ok: true });
  }));

  // ── Vehicles ──
  router.get('/vehicles', auth, admin, wrap(async (_req, res) => {
    const r = await pool.query('SELECT id,"vehicleNo","vehicleType",model,year,capacity,"gpsDeviceId","gpsKeyPreview","assignedDriverId",status,"lastLat","lastLng","lastSpeed","lastGpsAt","createdAt" FROM transport_vehicles ORDER BY "vehicleNo" ASC');
    res.json({
      vehicles: r.rows.map(v => ({
        ...v,
        capacity: Number(v.capacity || 0),
        lastLat: v.lastLat !== null && v.lastLat !== undefined ? Number(v.lastLat) : null,
        lastLng: v.lastLng !== null && v.lastLng !== undefined ? Number(v.lastLng) : null,
        lastSpeed: v.lastSpeed !== null && v.lastSpeed !== undefined ? Number(v.lastSpeed) : null
      }))
    });
  }));

  router.post('/vehicles', auth, admin, wrap(async (req, res) => {
    const vehicleNo = str(req.body?.vehicleNo, 40).toUpperCase();
    const vehicleType = VEHICLE_TYPES.includes(str(req.body?.vehicleType, 20) as never) ? str(req.body.vehicleType, 20) : 'Bus';
    const capacity = Math.max(1, posInt(req.body?.capacity, 30));
    const status = VEHICLE_STATUSES.includes(str(req.body?.status, 20) as never) ? str(req.body.status, 20) : 'Active';
    if (!vehicleNo) return res.status(400).json({ error: 'Vehicle number is required.' });
    const gpsKey = `gps_${randomBytes(16).toString('hex')}`;
    const r = await pool.query(
      `INSERT INTO transport_vehicles (id,"vehicleNo","vehicleType",model,year,capacity,"gpsDeviceId","gpsKeyHash","gpsKeyPreview","assignedDriverId",status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id,"vehicleNo","vehicleType",model,year,capacity,"gpsDeviceId","gpsKeyPreview","assignedDriverId",status,"lastLat","lastLng","lastSpeed","lastGpsAt"`,
      [
        randomUUID(), vehicleNo, vehicleType, str(req.body?.model, 80), str(req.body?.year, 10),
        capacity, str(req.body?.gpsDeviceId, 80), hashKey(gpsKey), `${gpsKey.slice(0, 8)}...${gpsKey.slice(-4)}`,
        str(req.body?.assignedDriverId, 100) || null, status
      ]
    );
    res.status(201).json({ vehicle: r.rows[0], gpsApiKey: gpsKey });
  }));

  router.patch('/vehicles/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    if (!VEHICLE_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid status.' });
    const r = await pool.query('UPDATE transport_vehicles SET status=$1 WHERE id=$2 RETURNING id,status', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Vehicle not found.' });
    res.json({ vehicle: r.rows[0] });
  }));

  router.delete('/vehicles/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_vehicles WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Vehicle not found.' });
    res.json({ ok: true });
  }));

  // ── Vehicle Documents ──
  router.get('/documents', auth, admin, wrap(async (req, res) => {
    const vehicleId = str(req.query.vehicleId, 100);
    const [dRes, vRes] = await Promise.all([
      vehicleId
        ? pool.query('SELECT * FROM transport_documents WHERE "vehicleId"=$1 ORDER BY "expiryDate" ASC', [vehicleId])
        : pool.query('SELECT * FROM transport_documents ORDER BY "expiryDate" ASC'),
      pool.query('SELECT id,"vehicleNo" FROM transport_vehicles')
    ]);
    const vMap = new Map(vRes.rows.map(v => [String(v.id), String(v.vehicleNo)]));
    res.json({ documents: dRes.rows.map(d => ({ ...d, vehicleNo: vMap.get(String(d.vehicleId)) || '—', fileSize: Number(d.fileSize || 0) })) });
  }));

  router.post('/documents', auth, admin, largeJson, wrap(async (req, res) => {
    const vehicleId = str(req.body?.vehicleId, 100);
    const docType = str(req.body?.docType, 40) || 'Other';
    const docNumber = str(req.body?.docNumber, 80);
    const issueDate = str(req.body?.issueDate, 20);
    const expiryDate = str(req.body?.expiryDate, 20);
    if (!vehicleId || !validDate(issueDate) || !validDate(expiryDate)) {
      return res.status(400).json({ error: 'Vehicle and valid dates are required.' });
    }
    let fileName = '', storedName = '', mimeType = '', fileSize = 0;
    if (typeof req.body?.contentBase64 === 'string' && req.body.contentBase64 && req.body?.mimeType) {
      mimeType = str(req.body.mimeType, 100);
      const ext = ALLOWED_MIMES[mimeType];
      if (!ext) return res.status(400).json({ error: 'Allowed file types: PDF, JPG, PNG, WEBP.' });
      const cleaned = req.body.contentBase64.includes(',') ? req.body.contentBase64.split(',').pop() : req.body.contentBase64;
      const buf = Buffer.from(cleaned, 'base64');
      if (!buf.length || buf.length > MAX_UPLOAD_BYTES || !verifyMagic(buf, mimeType)) {
        return res.status(400).json({ error: 'Invalid or oversized document file (max 5 MB).' });
      }
      fileName = basename(str(req.body.fileName, 160) || 'document');
      storedName = `${randomUUID()}${ext}`;
      fileSize = buf.length;
      await mkdir(join(UPLOADS_ROOT, vehicleId.replace(/[^a-zA-Z0-9_-]/g, '')), { recursive: true });
      await writeFile(safePath(vehicleId, storedName), buf);
    }
    const r = await pool.query(
      'INSERT INTO transport_documents (id,"vehicleId","docType","docNumber","issueDate","expiryDate","fileName","storedName","mimeType","fileSize",notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
      [randomUUID(), vehicleId, docType, docNumber, issueDate, expiryDate, fileName, storedName, mimeType, fileSize, str(req.body?.notes, 240)]
    );
    res.status(201).json({ document: r.rows[0] });
  }));

  router.get('/documents/:id/download', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('SELECT * FROM transport_documents WHERE id=$1', [req.params.id]);
    const doc = r.rows[0];
    if (!doc || !doc.storedName) return res.status(404).json({ error: 'Document file not found.' });
    const buf = await readFile(safePath(String(doc.vehicleId), String(doc.storedName)));
    res.setHeader('Content-Type', String(doc.mimeType));
    res.setHeader('Content-Disposition', `attachment; filename="${String(doc.fileName).replace(/"/g, '')}"`);
    res.send(buf);
  }));

  router.delete('/documents/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_documents WHERE id=$1 RETURNING "vehicleId","storedName"', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Document not found.' });
    if (r.rows[0].storedName) await unlink(safePath(String(r.rows[0].vehicleId), String(r.rows[0].storedName))).catch(() => {});
    res.json({ ok: true });
  }));

  // ── Vehicle Maintenance ──
  router.get('/maintenance', auth, admin, wrap(async (_req, res) => {
    const [mRes, vRes] = await Promise.all([
      pool.query('SELECT * FROM transport_maintenance ORDER BY "serviceDate" DESC LIMIT 200'),
      pool.query('SELECT id,"vehicleNo" FROM transport_vehicles')
    ]);
    const vMap = new Map(vRes.rows.map(v => [String(v.id), String(v.vehicleNo)]));
    res.json({
      records: mRes.rows.map(m => ({ ...m, vehicleNo: vMap.get(String(m.vehicleId)) || '—', cost: Number(m.cost || 0), odometerKm: Number(m.odometerKm || 0) }))
    });
  }));

  router.post('/maintenance', auth, admin, wrap(async (req, res) => {
    const vehicleId = str(req.body?.vehicleId, 100);
    const serviceDate = str(req.body?.serviceDate, 20) || dateKey();
    const description = str(req.body?.description, 300);
    if (!vehicleId || !description || !validDate(serviceDate)) return res.status(400).json({ error: 'Vehicle, date, and description are required.' });
    const status = req.body?.status === 'Scheduled' ? 'Scheduled' : 'Completed';
    const r = await pool.query(
      'INSERT INTO transport_maintenance (id,"vehicleId","serviceDate","maintenanceType",description,vendor,cost,"odometerKm","nextServiceDate",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
      [randomUUID(), vehicleId, serviceDate, str(req.body?.maintenanceType, 40) || 'Routine Service', description, str(req.body?.vendor, 120), posNum(req.body?.cost), posInt(req.body?.odometerKm), str(req.body?.nextServiceDate, 20), status]
    );
    res.status(201).json({ record: r.rows[0] });
  }));

  router.delete('/maintenance/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_maintenance WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Maintenance record not found.' });
    res.json({ ok: true });
  }));

  // ── Routes & Stops ──
  router.get('/routes', auth, admin, wrap(async (_req, res) => {
    const [rRes, sRes, aRes] = await Promise.all([
      pool.query('SELECT * FROM transport_routes ORDER BY "routeName" ASC'),
      pool.query('SELECT "routeId", count(*)::int AS cnt FROM transport_stops GROUP BY "routeId"'),
      pool.query('SELECT "routeId", count(*)::int AS cnt FROM transport_assignments WHERE status=\'Active\' GROUP BY "routeId"')
    ]);
    const stopMap = new Map(sRes.rows.map(s => [String(s.routeId), Number(s.cnt)]));
    const asgMap = new Map(aRes.rows.map(a => [String(a.routeId), Number(a.cnt)]));
    res.json({
      routes: rRes.rows.map(r => ({ ...r, monthlyFee: Number(r.monthlyFee || 0), stopCount: stopMap.get(String(r.id)) || 0, assignedCount: asgMap.get(String(r.id)) || 0 }))
    });
  }));

  router.post('/routes', auth, admin, wrap(async (req, res) => {
    const routeName = str(req.body?.routeName, 120);
    const routeCode = str(req.body?.routeCode, 40).toUpperCase();
    if (!routeName || !routeCode) return res.status(400).json({ error: 'Route name and code are required.' });
    const r = await pool.query(
      'INSERT INTO transport_routes (id,"routeName","routeCode","vehicleId","driverId","startPoint","endPoint","morningTime","afternoonTime","monthlyFee",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,\'Active\') RETURNING *',
      [
        randomUUID(), routeName, routeCode, str(req.body?.vehicleId, 100) || null, str(req.body?.driverId, 100) || null,
        str(req.body?.startPoint, 120), str(req.body?.endPoint, 120),
        str(req.body?.morningTime, 10) || '07:30', str(req.body?.afternoonTime, 10) || '14:30',
        posNum(req.body?.monthlyFee, 0)
      ]
    );
    res.status(201).json({ route: { ...r.rows[0], monthlyFee: Number(r.rows[0].monthlyFee || 0) } });
  }));

  router.delete('/routes/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_routes WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Route not found.' });
    res.json({ ok: true });
  }));

  router.get('/stops', auth, admin, wrap(async (req, res) => {
    const routeId = str(req.query.routeId, 100);
    const r = routeId
      ? await pool.query('SELECT * FROM transport_stops WHERE "routeId"=$1 ORDER BY "stopOrder" ASC', [routeId])
      : await pool.query('SELECT * FROM transport_stops ORDER BY "routeId", "stopOrder" ASC');
    res.json({ stops: r.rows.map(s => ({ ...s, stopOrder: Number(s.stopOrder || 1), monthlyFee: s.monthlyFee !== null && s.monthlyFee !== undefined ? Number(s.monthlyFee) : null })) });
  }));

  router.post('/stops', auth, admin, wrap(async (req, res) => {
    const routeId = str(req.body?.routeId, 100);
    const stopName = str(req.body?.stopName, 120);
    if (!routeId || !stopName) return res.status(400).json({ error: 'Route and stop name are required.' });
    const monthlyFee = req.body?.monthlyFee !== '' && req.body?.monthlyFee !== null && req.body?.monthlyFee !== undefined ? posNum(req.body.monthlyFee) : null;
    const r = await pool.query(
      'INSERT INTO transport_stops (id,"routeId","stopName","pickupTime","dropTime",landmark,"stopOrder","monthlyFee") VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [randomUUID(), routeId, stopName, str(req.body?.pickupTime, 10) || '07:45', str(req.body?.dropTime, 10) || '14:45', str(req.body?.landmark, 160), Math.max(1, posInt(req.body?.stopOrder, 1)), monthlyFee]
    );
    res.status(201).json({ stop: r.rows[0] });
  }));

  router.delete('/stops/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_stops WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Stop not found.' });
    res.json({ ok: true });
  }));

  // ── Student Assignments & Transport Fees ──
  router.get('/assignments', auth, admin, wrap(async (_req, res) => {
    const [aRes, stuRes, rRes, sRes] = await Promise.all([
      pool.query('SELECT * FROM transport_assignments ORDER BY "createdAt" DESC'),
      pool.query('SELECT id,name,"classId","fatherName","motherName","fatherPhone","motherPhone",phone FROM students'),
      pool.query('SELECT id,"routeName" FROM transport_routes'),
      pool.query('SELECT id,"stopName","pickupTime","dropTime" FROM transport_stops')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));
    const rMap = new Map(rRes.rows.map(r => [String(r.id), String(r.routeName)]));
    const sMap = new Map(sRes.rows.map(s => [String(s.id), s]));
    res.json({
      assignments: aRes.rows.map(a => {
        const stu = stuMap.get(String(a.studentId));
        const stop = a.stopId ? sMap.get(String(a.stopId)) : undefined;
        return {
          ...a,
          monthlyFee: Number(a.monthlyFee || 0),
          studentName: String(stu?.name || 'Student'),
          classId: String(stu?.classId || ''),
          parentName: String(stu?.fatherName || stu?.motherName || 'Parent / Guardian'),
          phone: String(stu?.fatherPhone || stu?.motherPhone || stu?.phone || ''),
          routeName: rMap.get(String(a.routeId)) || 'Route',
          stopName: String(stop?.stopName || '—'),
          pickupTime: String(stop?.pickupTime || ''),
          dropTime: String(stop?.dropTime || '')
        };
      })
    });
  }));

  router.post('/assignments', auth, admin, wrap(async (req, res) => {
    const studentId = str(req.body?.studentId, 100);
    const routeId = str(req.body?.routeId, 100);
    const stopId = str(req.body?.stopId, 100) || null;
    const startDate = str(req.body?.startDate, 20) || dateKey();
    if (!studentId || !routeId || !validDate(startDate)) return res.status(400).json({ error: 'Student, route, and start date are required.' });
    let fee = posNum(req.body?.monthlyFee, -1);
    if (fee < 0) {
      if (stopId) {
        const st = await pool.query('SELECT "monthlyFee" FROM transport_stops WHERE id=$1', [stopId]);
        if (st.rows[0]?.monthlyFee !== null && st.rows[0]?.monthlyFee !== undefined) fee = Number(st.rows[0].monthlyFee);
      }
      if (fee < 0) {
        const rt = await pool.query('SELECT "monthlyFee" FROM transport_routes WHERE id=$1', [routeId]);
        fee = Number(rt.rows[0]?.monthlyFee || 0);
      }
    }
    const r = await pool.query(
      `INSERT INTO transport_assignments (id,"studentId","routeId","stopId","monthlyFee","startDate",status)
       VALUES ($1,$2,$3,$4,$5,$6,'Active')
       ON CONFLICT ("studentId") DO UPDATE SET
         "routeId"=EXCLUDED."routeId","stopId"=EXCLUDED."stopId","monthlyFee"=EXCLUDED."monthlyFee","startDate"=EXCLUDED."startDate",status='Active'
       RETURNING *`,
      [randomUUID(), studentId, routeId, stopId, Math.max(0, fee), startDate]
    );
    res.status(201).json({ assignment: r.rows[0] });
  }));

  router.delete('/assignments/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM transport_assignments WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Assignment not found.' });
    res.json({ ok: true });
  }));

  router.get('/fees', auth, admin, wrap(async (req, res) => {
    const month = str(req.query.month, 10);
    const [fRes, stuRes] = await Promise.all([
      month ? pool.query('SELECT * FROM transport_fee_ledger WHERE month=$1 ORDER BY status DESC', [month])
        : pool.query('SELECT * FROM transport_fee_ledger ORDER BY month DESC LIMIT 200'),
      pool.query('SELECT id,name FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    res.json({ fees: fRes.rows.map(f => ({ ...f, amount: Number(f.amount || 0), studentName: stuMap.get(String(f.studentId)) || 'Student' })) });
  }));

  router.post('/fees/generate', auth, admin, wrap(async (req, res) => {
    const month = str(req.body?.month, 10) || dateKey().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'Month must use YYYY-MM.' });
    const [aRes, rRes] = await Promise.all([
      pool.query('SELECT * FROM transport_assignments WHERE status=\'Active\''),
      pool.query('SELECT id,"routeName" FROM transport_routes')
    ]);
    const rMap = new Map(rRes.rows.map(r => [String(r.id), String(r.routeName)]));
    let generated = 0;
    for (const a of aRes.rows) {
      const ins = await pool.query(
        'INSERT INTO transport_fee_ledger (id,"assignmentId","studentId","routeName",month,amount,status) VALUES ($1,$2,$3,$4,$5,$6,\'Pending\') ON CONFLICT ("studentId",month) DO NOTHING',
        [randomUUID(), a.id, a.studentId, rMap.get(String(a.routeId)) || 'Route', month, Number(a.monthlyFee || 0)]
      );
      generated += ins.rowCount || 0;
    }
    res.status(201).json({ generated, month });
  }));

  router.patch('/fees/:id/pay', auth, admin, wrap(async (req, res) => {
    const paidDate = str(req.body?.paidDate, 20) || dateKey();
    const paymentMode = str(req.body?.paymentMode, 20) || 'Cash';
    const receiptRef = str(req.body?.receiptRef, 60) || `TRN-${paidDate.replace(/-/g, '')}`;
    const r = await pool.query('UPDATE transport_fee_ledger SET status=\'Paid\',"paidDate"=$1,"paymentMode"=$2,"receiptRef"=$3 WHERE id=$4 RETURNING *', [paidDate, paymentMode, receiptRef, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Transport fee record not found.' });
    res.json({ fee: r.rows[0] });
  }));

  // ── GPS Tracking Webhook & Logs ──
  router.get('/gps/logs', auth, admin, wrap(async (req, res) => {
    const vehicleId = str(req.query.vehicleId, 100);
    const [gRes, vRes] = await Promise.all([
      vehicleId
        ? pool.query('SELECT * FROM transport_gps_logs WHERE "vehicleId"=$1 ORDER BY "recordedAt" DESC LIMIT 100', [vehicleId])
        : pool.query('SELECT * FROM transport_gps_logs ORDER BY "recordedAt" DESC LIMIT 100'),
      pool.query('SELECT id,"vehicleNo" FROM transport_vehicles')
    ]);
    const vMap = new Map(vRes.rows.map(v => [String(v.id), String(v.vehicleNo)]));
    res.json({
      logs: gRes.rows.map(g => ({ ...g, vehicleNo: vMap.get(String(g.vehicleId)) || '—', latitude: Number(g.latitude), longitude: Number(g.longitude), speedKmh: Number(g.speedKmh || 0) }))
    });
  }));

  router.post('/gps/update', wrap(async (req, res, next) => {
    const key = str(req.headers['x-device-key'], 200);
    if (key) {
      const v = await pool.query('SELECT * FROM transport_vehicles WHERE "gpsKeyHash"=$1', [hashKey(key)]);
      if (!v.rows[0]) return res.status(401).json({ error: 'Invalid GPS device key.' });
      res.locals.gpsVehicle = v.rows[0];
      return next();
    }
    return auth(req, res, (err?: unknown) => err ? next(err) : admin(req, res, next));
  }), wrap(async (req, res) => {
    const authVehicle = res.locals.gpsVehicle as Record<string, unknown> | undefined;
    const vehicleId = authVehicle ? String(authVehicle.id) : str(req.body?.vehicleId, 100);
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const speedKmh = posNum(req.body?.speedKmh, 0);
    const statusNote = str(req.body?.statusNote, 160);
    if (!vehicleId || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Valid vehicleId, latitude (-90..90), and longitude (-180..180) are required.' });
    }
    const ts = new Date().toISOString();
    await pool.query('UPDATE transport_vehicles SET "lastLat"=$1,"lastLng"=$2,"lastSpeed"=$3,"lastGpsAt"=$4 WHERE id=$5', [latitude, longitude, speedKmh, ts, vehicleId]);
    const ins = await pool.query(
      'INSERT INTO transport_gps_logs (id,"vehicleId",latitude,longitude,"speedKmh","statusNote","recordedAt") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [randomUUID(), vehicleId, latitude, longitude, speedKmh, statusNote, ts]
    );
    res.status(201).json({ log: ins.rows[0] });
  }));

  // ── Parent Bus Notifications ──
  router.get('/notifications', auth, admin, wrap(async (_req, res) => {
    const [nRes, stuRes] = await Promise.all([
      pool.query('SELECT * FROM transport_notifications ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    res.json({
      notifications: nRes.rows.map(n => ({ ...n, studentName: n.studentId ? stuMap.get(String(n.studentId)) || 'Student' : 'Route Broadcast' }))
    });
  }));

  router.post('/notifications/send', auth, admin, wrap(async (req, res) => {
    const routeId = str(req.body?.routeId, 100) || null;
    const studentId = str(req.body?.studentId, 100) || null;
    const category = BUS_ALERT_CATEGORIES.includes(str(req.body?.category, 30) as never) ? str(req.body.category, 30) : 'General';
    const message = str(req.body?.message, 600);
    if (!message || (!routeId && !studentId)) return res.status(400).json({ error: 'Select a route or student and enter a message.' });
    const actor = req.user?.email || req.user?.name || 'admin';

    let targets: { studentId: string; name: string; phone: string }[] = [];
    if (studentId) {
      const s = await pool.query('SELECT id,"fatherName","motherName","fatherPhone","motherPhone",phone FROM students WHERE id=$1', [studentId]);
      if (s.rows[0]) {
        const x = s.rows[0];
        targets = [{ studentId: String(x.id), name: String(x.fatherName || x.motherName || 'Parent / Guardian'), phone: String(x.fatherPhone || x.motherPhone || x.phone || 'Not on file') }];
      }
    } else if (routeId) {
      const s = await pool.query(
        'SELECT s.id,s."fatherName",s."motherName",s."fatherPhone",s."motherPhone",s.phone FROM transport_assignments a JOIN students s ON s.id=a."studentId" WHERE a."routeId"=$1 AND a.status=\'Active\'',
        [routeId]
      );
      targets = s.rows.map(x => ({ studentId: String(x.id), name: String(x.fatherName || x.motherName || 'Parent / Guardian'), phone: String(x.fatherPhone || x.motherPhone || x.phone || 'Not on file') }));
    }
    if (!targets.length) return res.status(400).json({ error: 'No active student transport assignments found for notification.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const t of targets) {
        const status = t.phone === 'Not on file' ? 'Queued' : 'Sent';
        await client.query(
          'INSERT INTO transport_notifications (id,"routeId","studentId","recipientName",phone,category,message,provider,status,"sentBy") VALUES ($1,$2,$3,$4,$5,$6,$7,\'Simulated (Log)\',$8,$9)',
          [randomUUID(), routeId, t.studentId, t.name, t.phone, category, message, status, actor]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ sent: targets.length });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  return router;
}
