// TEMP (TEST): mint id tokens for two live-smoke members so they can act
// through the same client paths the UI uses. Writes .live-tokens.tmp.json
// (gitignored). Run: node scripts/mint-live-tokens.mjs NOEL-PF24
import { readFileSync, writeFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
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
const code = process.argv[2];
const members = await db.collection(`groups/${code}/members`).get();
const out = {};
for (const d of members.docs) {
  const nick = d.data().nickname;
  if (nick === 'smoke_bob' || nick === 'smoke_carol') {
    const custom = await getAuth().createCustomToken(d.id);
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + process.env.VITE_FIREBASE_API_KEY, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    });
    const j = await r.json();
    out[nick] = { uid: d.id, idToken: j.idToken };
  }
}
writeFileSync(new URL('../.live-tokens.tmp.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('minted tokens for:', Object.keys(out));
