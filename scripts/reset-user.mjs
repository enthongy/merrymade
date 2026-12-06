// TEST-DATA cleanup: clear a user's membership so they can re-join a fresh
// test group (for UI testing). Run: node scripts/reset-user.mjs <uid|owner-of:CODE>
import { readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  process.env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}

initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replaceAll('\\n', '\n'),
  }),
});
const db = getFirestore();

const arg = process.argv[2];
let uid = arg;
let code = null;
if (arg.startsWith('owner-of:')) {
  code = arg.slice('owner-of:'.length);
  const g = await db.doc(`groups/${code}`).get();
  if (!g.exists) throw new Error('no such group');
  uid = g.data().ownerId;
}

await db.doc(`groupsByUser/${uid}`).delete();
if (code) await db.doc(`groups/${code}/members/${uid}`).delete();
console.log('cleared membership for uid', uid, code ? `(was owner of ${code})` : '');
