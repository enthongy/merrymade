// GET /api/health -- boot diagnostic: reports which server env vars are
// present and whether firebase-admin initializes. TEMPORARY; remove after
// the live deploy is verified.
import { json } from './_lib.js';

export default async function handler(req, res) {
  const env = {
    FIREBASE_PROJECT_ID: Boolean(process.env.FIREBASE_PROJECT_ID),
    FIREBASE_CLIENT_EMAIL: Boolean(process.env.FIREBASE_CLIENT_EMAIL),
    FIREBASE_PRIVATE_KEY: Boolean(process.env.FIREBASE_PRIVATE_KEY),
    FIREBASE_PRIVATE_KEY_HAS_NEWLINES: (process.env.FIREBASE_PRIVATE_KEY || '').includes('\n'),
    FIREBASE_PRIVATE_KEY_HAS_ESCAPED: (process.env.FIREBASE_PRIVATE_KEY || '').includes('\\n'),
    ILMU_API_BASE: Boolean(process.env.ILMU_API_BASE),
    ILMU_API_KEY: Boolean(process.env.ILMU_API_KEY),
    ILMU_MODEL: Boolean(process.env.ILMU_MODEL),
    node: process.version,
  };
  let adminInit = 'not attempted';
  try {
    const { admin } = await import('./_lib.js');
    admin();
    adminInit = 'ok';
  } catch (e) {
    adminInit = String(e?.message ?? e).slice(0, 200);
  }
  return json(res, 200, { ok: true, env, adminInit });
}
