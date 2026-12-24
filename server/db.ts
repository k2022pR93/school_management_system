import 'dotenv/config';
import pg from 'pg';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export function hashPassword(password: string) {
 const salt = randomBytes(16).toString('hex');
 return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function checkPassword(password: string, stored: string) {
 const [salt, hash] = stored.split(':');
 if (!salt || !hash) return false;
 const actual = scryptSync(password, salt, 64), expected = Buffer.from(hash,'hex');
 return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function tokenHash(token: string) { return createHash('sha256').update(token).digest('hex'); }
