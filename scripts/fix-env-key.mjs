// One-off: rewrite .env.local with the service-account key stored as a single
// line with literal \n sequences. Reads the key body from a scratch file
// scripts/key-body.txt (gitignored, deleted after use).
// Run: node scripts/fix-env-key.mjs
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';

const body = readFileSync(new URL('./key-body.txt', import.meta.url), 'utf8').trim();
const key = `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`;
createPrivateKey(key); // validate; throws if malformed

const escaped = key.replaceAll('\n', '\\n');

const raw = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
const vites = raw.split(/\r?\n/).filter((l) => l.startsWith('VITE_'));

writeFileSync(
  new URL('../.env.local', import.meta.url),
  [
    ...vites,
    '',
    `FIREBASE_PROJECT_ID=merrymade-f0a5e`,
    `FIREBASE_CLIENT_EMAIL=firebase-adminsdk-fbsvc@merrymade-f0a5e.iam.gserviceaccount.com`,
    `FIREBASE_PRIVATE_KEY=${escaped}`,
    '',
    `ILMU_API_BASE=https://api.ilmu.ai/v1/chat/completions`,
    `ILMU_API_KEY=sk-6cd367b22323f5d213a2a6dbb435ea0d0d404ee64ff2bf6e`,
    `ILMU_MODEL=ilmu-mini-v3.3`,
    '',
  ].join('\n')
);
console.log('key validated + .env.local rewritten (single-line escaped)');

if (existsSync(new URL('./key-body.txt', import.meta.url))) {
  unlinkSync(new URL('./key-body.txt', import.meta.url));
  console.log('scratch key-body.txt deleted');
}
