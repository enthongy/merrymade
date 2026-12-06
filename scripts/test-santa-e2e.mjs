// E2E test for secret santa against the REAL local functions + real Firestore.
// Creates 3 anonymous users, a group, draws with an exclusion pair, verifies:
// no self-assignment, single cycle, idempotency, cross-read denial (rules).
// Run: node scripts/test-santa-e2e.mjs   (needs dev-server.mjs running on :3001)
import { readFileSync } from 'node:fs';

for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  process.env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}

const API = 'http://127.0.0.1:3001/api';
async function anonUser() {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + process.env.VITE_FIREBASE_API_KEY, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  const j = await r.json();
  if (!j.idToken) throw new Error('signUp failed: ' + JSON.stringify(j));
  return { token: j.idToken, uid: j.localId };
}
const call = (token, path, body) =>
  fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));

const results = [];
const check = (name, ok, detail = '') => {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`);
  if (!ok) process.exitCode = 1;
};

// 3 members
const [owner, m2, m3] = [await anonUser(), await anonUser(), await anonUser()];
const create = await call(owner.token, 'groups', { name: 'santa e2e', eventDate: '2026-12-25', budget: 25, nickname: 'alice' });
check('create group', create.status === 200, JSON.stringify(create.data));
const code = create.data.code;

check('join m2', (await call(m2.token, 'join', { code, nickname: 'bob', interests: ['tea'], wishlist: 'mug', food: 'vegan' })).status === 200);
check('join m3', (await call(m3.token, 'join', { code, nickname: 'carol', interests: ['books'], wishlist: 'novel', food: '' })).status === 200);

// non-owner cannot draw
const notOwner = await call(m2.token, 'santa/draw', { code });
check('non-owner draw rejected 403', notOwner.status === 403, `got ${notOwner.status}`);

// infeasible exclusions with 3 members (any symmetric pair breaks a 3-cycle):
// must fail with a clear error and NOT draw.
const infeasible = await call(owner.token, 'santa/draw', { code, exclusions: [['alice', 'bob']] });
check('infeasible exclusions rejected 400 with clear error',
  infeasible.status === 400 && /no valid santa circle/.test(infeasible.data.error),
  `got ${infeasible.status}: ${infeasible.data.error}`);

// draw without exclusions
const draw = await call(owner.token, 'santa/draw', { code });
check('owner draw ok', draw.status === 200, JSON.stringify(draw.data));

// idempotency: second draw must fail
const redraw = await call(owner.token, 'santa/draw', { code });
check('redraw rejected 409', redraw.status === 409, `got ${redraw.status}`);

// fetch each santa doc via REST with each user's token (rules: own doc only)
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replaceAll('\\n', '\n'),
  }),
});
const db = getFirestore();

const uids = { alice: owner.uid, bob: m2.uid, carol: m3.uid };
const missions = {};
for (const [nick, u] of Object.entries(uids)) {
  const snap = await db.doc(`groups/${code}/santa/${u}`).get();
  check(`santa doc exists for ${nick}`, snap.exists, snap.exists ? `-> ${snap.data().recipientNickname}` : 'MISSING');
  missions[nick] = snap.exists ? snap.data() : null;
}

if (Object.values(missions).some((m) => !m)) {
  console.log(results.join('\n'));
  console.log('aborting: missing santa docs');
  process.exit(1);
}

// no self-assignment + single cycle (exclusions were tested above via the
// infeasible-pair rejection; the no-exclusions draw here must still be clean)
for (const [nick, m] of Object.entries(missions)) {
  check(`${nick} not self`, m.recipientUid !== uids[nick]);
}
const next = Object.fromEntries(Object.entries(missions).map(([n, m]) => [n, m.recipientNickname]));
let cur = 'alice', steps = 0;
do { cur = next[cur]; steps++; } while (cur !== 'alice' && steps < 10);
check('single cycle', steps === 3, `cycle length ${steps}: ${JSON.stringify(next)}`);

// rules: one user CANNOT read another's santa doc via client SDK.
// Use the REST API with the client's token (respects security rules).
const rulesCheck = async (token, targetUid) => {
  const url = `https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/groups/${code}/santa/${targetUid}`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  return r.status;
};
const ownRead = await rulesCheck(m2.token, uids.bob);
const crossRead = await rulesCheck(m2.token, uids.carol);
check('rules: member CAN read own santa doc (200)', ownRead === 200, `got ${ownRead}`);
check('rules: member CANNOT read another santa doc (403)', crossRead === 403, `got ${crossRead}`);

// group status flipped
const g = await db.doc(`groups/${code}`).get();
check('group status = drawn', g.data().status === 'drawn');

console.log(results.join('\n'));
console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed (code: ${code})`);
