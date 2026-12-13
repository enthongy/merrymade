// POST /api/lock -- owner locks the group: status -> 'drawn' (no more joins).
import { getDb, requireUid, HttpError, json, errorResponse } from './_lib.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;
    const code = str(body?.code).trim().toUpperCase();
    if (!code) throw new HttpError(400, 'invite code required');

    const db = await getDb();
    const groupRef = db.doc(`groups/${code}`);
    const groupSnap = await groupRef.get();
    if (!groupSnap.exists) throw new HttpError(404, 'invalid invite code');

    const group = groupSnap.data();
    if (group.ownerId !== uid) throw new HttpError(403, 'only the group owner can lock');
    if (group.status === 'drawn') throw new HttpError(409, 'group already locked');

    await groupRef.update({ status: 'drawn', lockedAt: Date.now() });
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
