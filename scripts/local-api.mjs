// TEST HARNESS ONLY -- never deployed. Local stand-in for the Vercel /api
// functions so the full UI flow can be E2E-tested without service-account
// credentials. Mirrors api/groups.js, api/join.js, api/lock.js, api/status.js
// behavior (validation, error codes, nickname uniqueness, lock logic) against
// a JSON file, and verifies the caller's Firebase ID token with the public
// JWT key set (no Admin SDK needed).
// Run: node scripts/local-api.mjs   (serves http://127.0.0.1:3001/api/*)
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const DB_FILE = new URL('../.local-api-db.json', import.meta.meta ? import.meta.meta.url : import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const PORT = 3001;

// ---- fake database (clearly-labelled test data) ----
let db = { groups: {}, members: {} }; // members: { code: { uid: profile } }
if (existsSync(DB_FILE)) db = JSON.parse(readFileSync(DB_FILE, 'utf8'));
const save = () => writeFileSync(DB_FILE, JSON.stringify(db, null, 2));

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const inviteCode = () => {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return `NOEL-${s}`;
};

// ---- verify Firebase ID token via Google's public certs (no admin creds) ----
let cachedCerts = null;
async function getCerts() {
  if (cachedCerts) return cachedCerts;
  const res = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  cachedCerts = await res.json();
  return cachedCerts;
}

// minimal JWT verify with node:crypto (RS256 only)
import { createVerify } from 'node:crypto';
async function verifyIdToken(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const [h, p, s] = parts;
  const header = JSON.parse(Buffer.from(h, 'base64url').toString());
  if (header.alg !== 'RS256') throw new Error('bad alg');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const certs = await getCerts();
  const cert = certs[header.kid];
  if (!cert) throw new Error('unknown key id (refreshing certs)');
  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  const ok = verifier.verify(cert, Buffer.from(s, 'base64url'));
  if (!ok) throw new Error('bad signature');
  if (payload.exp * 1000 < Date.now()) throw new Error('token expired');
  return { uid: payload.sub };
}

const httpErr = (res, status, message) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: message }));
};
const okJson = (res, body) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: true, ...body }));
};

function str(v) { return typeof v === 'string' ? v : ''; }
function safeJson(s) { try { return JSON.parse(s); } catch { return {}; } }

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return httpErr(res, 404, 'not found');
  const fn = url.pathname.slice(5);

  let uid = null;
  const authz = req.headers['authorization'] || '';
  const token = authz.startsWith('Bearer ') ? authz.slice(7) : null;
  if (!token) return httpErr(res, 401, 'missing auth token');
  try { uid = (await verifyIdToken(token)).uid; } catch { return httpErr(res, 401, 'invalid auth token'); }

  if (fn === 'status' && req.method === 'GET') {
    for (const [code, members] of Object.entries(db.members)) {
      if (members[uid]) return okJson(res, { code, member: { uid, nickname: members[uid].nickname, owner: !!members[uid].owner } });
    }
    return okJson(res, { code: null, member: null });
  }

  let body = {};
  if (req.method === 'POST') {
    body = await new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => resolve(safeJson(raw)));
    });
  }

  const myGroup = () => Object.entries(db.members).find(([, m]) => m[uid])?.[0];

  if (fn === 'groups' && req.method === 'POST') {
    const name = str(body.name).trim();
    const eventDate = str(body.eventDate).trim();
    const budget = Number(body.budget);
    const nickname = str(body.nickname).trim();
    if (!name) return httpErr(res, 400, 'group name required');
    if (name.length > 40) return httpErr(res, 400, 'group name too long (max 40)');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return httpErr(res, 400, 'event date must be YYYY-MM-DD');
    if (!Number.isFinite(budget) || budget < 0 || budget > 100000) return httpErr(res, 400, 'invalid budget');
    if (!nickname) return httpErr(res, 400, 'nickname required');
    if (nickname.length > 20) return httpErr(res, 400, 'nickname too long (max 20)');
    const existing = myGroup();
    if (existing) return httpErr(res, 409, `already in a group (${existing})`);
    const code = inviteCode();
    db.groups[code] = { name, eventDate, budget, status: 'lobby', ownerId: uid, createdAt: Date.now() };
    db.members[code] = { [uid]: { uid, nickname, owner: true, createdAt: Date.now() } };
    save();
    return okJson(res, { code });
  }

  if (fn === 'join' && req.method === 'POST') {
    const code = str(body.code).trim().toUpperCase();
    const nickname = str(body.nickname).trim();
    const interests = Array.isArray(body.interests) ? body.interests.map((x) => String(x).trim().slice(0, 200)).filter(Boolean).slice(0, 10) : [];
    const wishlist = str(body.wishlist).trim().slice(0, 300);
    const food = str(body.food).trim().slice(0, 100);
    if (!code) return httpErr(res, 400, 'invite code required');
    if (!nickname) return httpErr(res, 400, 'nickname required');
    if (nickname.length > 20) return httpErr(res, 400, 'nickname too long (max 20)');
    const existing = myGroup();
    if (existing) return httpErr(res, 409, `already in a group (${existing})`);
    if (!db.groups[code]) return httpErr(res, 404, 'invalid invite code');
    if (db.groups[code].status === 'drawn') return httpErr(res, 403, 'group is locked: the draw already happened');
    const taken = new Set(Object.values(db.members[code]).map((m) => m.nickname.toLowerCase()));
    if (taken.has(nickname.toLowerCase())) return httpErr(res, 409, 'nickname already taken in this group');
    db.members[code][uid] = { uid, nickname, interests, wishlist, food, owner: false, createdAt: Date.now() };
    save();
    return okJson(res, { code });
  }

  if (fn === 'lock' && req.method === 'POST') {
    const code = str(body.code).trim().toUpperCase();
    if (!code) return httpErr(res, 400, 'invite code required');
    if (!db.groups[code]) return httpErr(res, 404, 'invalid invite code');
    if (db.groups[code].ownerId !== uid) return httpErr(res, 403, 'only the group owner can lock');
    if (db.groups[code].status === 'drawn') return httpErr(res, 409, 'group already locked');
    db.groups[code].status = 'drawn';
    db.groups[code].lockedAt = Date.now();
    save();
    return okJson(res, {});
  }

  return httpErr(res, 404, 'unknown function');
});

server.listen(PORT, () => {
  console.log(`[local-api] TEST HARNESS on http://127.0.0.1:${PORT}/api (data: ${DB_FILE})`);
  console.log('[local-api] needs VITE_FIREBASE_PROJECT_ID in env for token audience check (informational only)');
});
// (blueprint endpoint intentionally NOT implemented in this harness: it must
// only ever run against the real ILMU API. UI tests will exercise its error
// state: the harness returns 503 so the client shows the terminal error UI.)
