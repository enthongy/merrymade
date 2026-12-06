// Loads .env.local with proper escape handling and validates:
// 1) the service-account private key parses,
// 2) Admin SDK can read Firestore,
// 3) ILMU API responds to a minimal chat completion.
// Run: node scripts/env-test.mjs
import { readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const env = {};
for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}

// --- 1) private key ---
const key = env.FIREBASE_PRIVATE_KEY.includes('\\n')
  ? env.FIREBASE_PRIVATE_KEY.replaceAll('\\n', '\n')
  : env.FIREBASE_PRIVATE_KEY;
console.log('key looks right:', key.startsWith('-----BEGIN PRIVATE KEY-----') && key.endsWith('-----END PRIVATE KEY-----\n'));

// --- 2) admin sdk ---
initializeApp({
  credential: cert({
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    privateKey: key,
  }),
});
const db = getFirestore();
const snap = await db.collection('groups').limit(1).get();
console.log('ADMIN SDK OK; groups visible:', snap.size);

// --- 3) ILMU API ---
const res = await fetch(env.ILMU_API_BASE, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${env.ILMU_API_KEY}`,
  },
  body: JSON.stringify({
    model: env.ILMU_MODEL,
    messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
    max_tokens: 10,
  }),
});
console.log('ILMU status:', res.status);
const data = await res.json();
console.log('ILMU reply:', JSON.stringify(data?.choices?.[0]?.message?.content ?? data).slice(0, 200));
