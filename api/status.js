// GET /api/status -- resolve the caller's current group + own member profile.
import { getDb, requireUid, json, errorResponse, HttpError, findUserGroup } from './_lib.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const db = await getDb();

    const code = await findUserGroup(db, uid);
    if (!code) return json(res, 200, { ok: true, code: null, member: null });

    const memberSnap = await db.doc(`groups/${code}/members/${uid}`).get();
    if (!memberSnap.exists) {
      // Stale mapping; treat as no group.
      return json(res, 200, { ok: true, code: null, member: null });
    }
    const member = memberSnap.data();
    return json(res, 200, {
      ok: true,
      code,
      member: { uid, nickname: member.nickname, owner: !!member.owner },
    });
  } catch (err) {
    return errorResponse(res, err);
  }
}
