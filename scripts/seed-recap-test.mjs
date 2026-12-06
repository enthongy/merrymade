// TEST-DATA seeder: fill NOEL-WNFF with leaderboard + announcement so the
// recap page can be verified with populated data. Labelled test data, no AI.
// Run: node scripts/seed-recap-test.mjs <code>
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
const code = process.argv[2] ?? 'NOEL-WNFF';

const members = await db.collection(`groups/${code}/members`).get();
const byNick = new Map(members.docs.map((d) => [d.data().nickname, d.id]));

await db.doc(`groups/${code}/blueprint/doc`).set({
  groupTitle: 'TEST recap blueprint (seeded, not AI)',
  schedule: [], potluck: [],
  challenges: [{ title: 'a', description: 'b', type: 'trivia' }],
  specialRecommendation: 'test', generatedAt: Date.now(),
});
await db.doc(`groups/${code}/leaderboard/doc`).set({
  standings: [
    { memberUid: byNick.get('erin'), points: 25 },
    { memberUid: byNick.get('dave'), points: 20 },
    { memberUid: byNick.get('finn'), points: 10 },
  ],
  updatedAt: Date.now(),
});
await db.doc(`groups/${code}/announcement/doc`).set({
  lines: ['TEST line one: what a party!', 'TEST line two: erin ruled the roost.'],
  awards: [
    { member: 'erin', title: 'TEST Empress of Chaos' },
    { member: 'dave', title: 'TEST Duke of Defaults' },
    { member: 'finn', title: 'TEST Quiet Storm' },
  ],
  generatedAt: Date.now(),
});
console.log('seeded recap test data into', code, '(TEST DATA, not AI output)');
