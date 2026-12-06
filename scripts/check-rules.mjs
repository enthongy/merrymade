// Debug: read NOEL-WNFF/blueprint/doc as dave via custom token.
import { readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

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
const auth = getAuth();
const custom = await auth.createCustomToken('u3Uo29X1WXTwUvoXvyAaRYqAQck1');
const tr = await fetch(
  'https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + process.env.VITE_FIREBASE_API_KEY,
  { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) }
);
const tj = await tr.json();
if (!tj.idToken) throw new Error('custom token exchange failed: ' + JSON.stringify(tj).slice(0, 200));

const url = `https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/groups/NOEL-WNFF/blueprint/doc`;
const res = await fetch(url, { headers: { authorization: `Bearer ${tj.idToken}` } });
console.log('member blueprint read:', res.status, res.status === 200 ? 'OK - rules allow' : (await res.text()).slice(0, 200));

const lbUrl = `https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/groups/NOEL-WNFF/leaderboard/doc`;
const res2 = await fetch(lbUrl, { headers: { authorization: `Bearer ${tj.idToken}` } });
console.log('member leaderboard read:', res2.status);
