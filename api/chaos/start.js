// POST /api/chaos/start -- owner only. Opens ONE challenge at a time from the
// saved blueprint (no AI call). Body: { code, n } where n is 1-based challenge
// index. Writes groups/{code}/chaos/{n}: { title, description, type, status:'open' }.
import { getDb, requireUid, HttpError, json, errorResponse } from '../_lib.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;
    const code = str(body?.code).trim().toUpperCase();
    const n = Number(body?.n);
    if (!code) throw new HttpError(400, 'invite code required');
    if (!Number.isInteger(n) || n < 1 || n > 3) throw new HttpError(400, 'round must be 1..3');

    const db = await getDb();
    const groupRef = db.doc(`groups/${code}`);
    const groupSnap = await groupRef.get();
    if (!groupSnap.exists) throw new HttpError(404, 'invalid invite code');
    if (groupSnap.data().ownerId !== uid) throw new HttpError(403, 'only the group owner can start rounds');

    const bpSnap = await groupRef.collection('blueprint').doc('doc').get();
    if (!bpSnap.exists) throw new HttpError(400, 'no blueprint yet: generate one first');
    const challenge = bpSnap.data().challenges?.[n - 1];
    if (!challenge) throw new HttpError(400, `challenge ${n} missing from blueprint`);

    const roundRef = groupRef.collection('chaos').doc(String(n));
    const existing = await roundRef.get();
    if (existing.exists) throw new HttpError(409, `round ${n} already started (status: ${existing.data().status})`);

    await roundRef.set({
      n,
      title: challenge.title,
      description: challenge.description,
      type: challenge.type,
      status: 'open',
      startedAt: Date.now(),
    });
    return json(res, 200, { ok: true });
  } catch (err) {
    return errorResponse(res, err);
  }
}

function str(v) {
  return typeof v === 'string' ? v : '';
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
