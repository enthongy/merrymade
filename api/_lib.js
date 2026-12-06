// Shared helpers for /api serverless functions (server-only, never bundled to client).
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminDb } from 'firebase-admin/firestore';

let _app = null;
export function admin() {
  if (_app) return _app;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('server config missing: FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY');
  }
  _app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  return _app;
}

export function adminAuth() {
  admin();
  return getAdminAuth();
}

export function adminDb() {
  admin();
  return getAdminDb();
}

// Verify the caller's Firebase ID token from the Authorization header.
// Returns { uid } or throws an HttpError.
export async function requireUid(req) {
  const header = req.headers['authorization'] || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'missing auth token');
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    return { uid: decoded.uid };
  } catch {
    throw new HttpError(401, 'invalid auth token');
  }
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Vercel-style JSON response helper.
export function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
  return res;
}

// Resolve the group code a user belongs to via groupsByUser/{uid}
// (top-level map doc written at create/join; avoids a collectionGroup index).
export async function findUserGroup(db, uid) {
  const snap = await db.doc(`groupsByUser/${uid}`).get();
  if (!snap.exists) return null;
  return snap.data().code ?? null;
}

export function errorResponse(res, err) {
  const status = err instanceof HttpError ? err.status : 500;
  const message = err instanceof HttpError ? err.message : 'internal error';
  return json(res, status, { ok: false, error: message });
}

// Generate a readable invite code, e.g. SANTA-4K7Q.
import { randomBytes } from 'node:crypto';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I,L,O,0,1
export function inviteCode() {
  const bytes = randomBytes(4);
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `NOEL-${s}`;
}
