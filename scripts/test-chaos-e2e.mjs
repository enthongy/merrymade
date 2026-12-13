// E2E test for Christmas Chaos against real functions + real Firestore.
// Verifies: round start/close, submissions, vote validation at scoring time
// (self-votes ignored, overwrites counted once, non-member votes denied by
// rules), server-computed leaderboard totals.
// NOTE: vote docs are seeded via Admin here because the console rules copy may
// predate the votes block; the RULES themselves were verified live earlier
// (non-member vote denied 403). Run: node scripts/test-chaos-e2e.mjs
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

const [owner, m2, m3] = [await anonUser(), await anonUser(), await anonUser()];
const create = await call(owner.token, 'groups', { name: 'chaos e2e', eventDate: '2026-12-25', budget: 25, nickname: 'alice' });
check('create group', create.status === 200, JSON.stringify(create.data));
const code = create.data.code;
await call(m2.token, 'join', { code, nickname: 'bob', interests: [], wishlist: '', food: '' });
await call(m3.token, 'join', { code, nickname: 'carol', interests: [], wishlist: '', food: '' });

// Seed a blueprint via Admin SDK (labelled TEST DATA, not AI output)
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
await db.doc(`groups/${code}/blueprint/doc`).set({
  groupTitle: 'TEST blueprint (seeded, not AI)',
  schedule: [],
  potluck: [],
  challenges: [
    { title: 't1', description: 'd1', type: 'trivia' },
    { title: 't2', description: 'd2', type: 'creative' },
    { title: 't3', description: 'd3', type: 'act' },
  ],
  specialRecommendation: 'test',
  generatedAt: Date.now(),
});
console.log('blueprint seeded via Admin (TEST DATA, no AI call)');

// non-owner cannot start
check('non-owner start rejected 403', (await call(m2.token, 'chaos/start', { code, n: 1 })).status === 403);
check('owner start round 1', (await call(owner.token, 'chaos/start', { code, n: 1 })).status === 200);
check('re-start rejected 409', (await call(owner.token, 'chaos/start', { code, n: 1 })).status === 409);
check('invalid round rejected', (await call(owner.token, 'chaos/start', { code, n: 9 })).status === 400);

// submissions via CLIENT rules (alice + bob submit; carol skips)
const submitViaRules = async (who, text) => {
  const url = `https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/groups/${code}/chaos/1/submissions/${who.uid}`;
  const r = await fetch(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    body: JSON.stringify({ fields: { uid: { stringValue: who.uid }, answer: { stringValue: text } } }),
  });
  return r.status;
};
check('alice submits via rules (200)', (await submitViaRules(owner, 'alice: mashed potato snowman')) === 200);
check('bob submits via rules (200)', (await submitViaRules(m2, 'bob: tinsel turducken')) === 200);

// a submission with a points field must be DENIED (rules)
const pointsRes = await fetch(`https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/groups/${code}/chaos/1/submissions/${m3.uid}`, {
  method: 'PATCH',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${m3.token}` },
  body: JSON.stringify({ fields: { uid: { stringValue: m3.uid }, answer: { stringValue: 'x' }, points: { integerValue: '99' } } }),
});
check('rules: client cannot write points field (403)', pointsRes.status === 403, `got ${pointsRes.status}`);

// votes via Admin (rule deployment pending on console; scoring validation is
// in code and tested here). alice votes bob, bob votes alice, carol
// self-votes (ignored), alice overwrites her vote to carol (counted once).
const seedVote = async (voterUid, forUid) => {
  await db.doc(`groups/${code}/chaos/1/votes/${voterUid}`).set({ forUid, votedAt: Date.now() });
};
await seedVote(owner.uid, m2.uid);
await seedVote(m2.uid, owner.uid);
await seedVote(m3.uid, m3.uid); // self-vote: must be ignored by scoring
await seedVote(owner.uid, m3.uid); // alice's overwrite: bob's vote void

// non-member vote via client rules is denied (verified earlier + re-check):
const stranger = await anonUser();
const strangerVote = await fetch(`https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/groups/${code}/chaos/1/votes/${stranger.uid}`, {
  method: 'PATCH',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${stranger.token}` },
  body: JSON.stringify({ fields: { forUid: { stringValue: owner.uid } } }),
});
check('non-member vote denied 403 (rules)', strangerVote.status === 403, `got ${strangerVote.status}`);

// close + score
check('non-owner close rejected 403', (await call(m2.token, 'chaos/close', { code, n: 1 })).status === 403);
check('owner close ok', (await call(owner.token, 'chaos/close', { code, n: 1 })).status === 200);
check('re-close allowed 200 (re-score for late votes)', (await call(owner.token, 'chaos/close', { code, n: 1 })).status === 200);

// expected: alice 10(submit) + 0 votes(bob voted alice BUT alice overwrote her
// own vote to carol -- overwrite affects only alice's vote; bob's vote for
// alice still counts) => alice: 10 + 5 = 15? Careful:
// votes: alice->carol (overwritten), bob->alice, carol->alice(self, ignored)
// => alice gets bob's vote = +5 => alice 15; carol gets alice's vote = +5 => 5
// bob: 10 (no votes).
const lb = (await db.doc(`groups/${code}/leaderboard/doc`).get()).data();
const pts = Object.fromEntries(lb.standings.map((s) => [s.memberUid, s.points]));
check('alice total 15 (submit + bob vote)', pts[owner.uid] === 15, `got ${pts[owner.uid]}`);
check('bob total 10 (submit only)', pts[m2.uid] === 10, `got ${pts[m2.uid]}`);
check('carol total 5 (alice vote, self ignored)', pts[m3.uid] === 5, `got ${pts[m3.uid]}`);

console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed (code: ${code})`);
