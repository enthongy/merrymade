// GET /api/status -- resolve the caller's current group + own member profile.
// Rules deny client list queries, so membership is resolved server-side.
import { adminDb, requireUid, json, errorResponse, HttpError } from './_lib.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const db = adminDb();

    const snap = await db
      .collectionGroup('members')
      .where('uid', '==', uid)
      .limit(1)
      .get();

    if (snap.empty) return json(res, 200, { ok: true, code: null, member: null });

    const memberRef = snap.docs[0].ref; // groups/{code}/members/{uid}
    const code = memberRef.parent.parent.id;
    const member = snap.docs[0].data();
    return json(res, 200, { ok: true, code, member: { uid, nickname: member.nickname, owner: !!member.owner } });
  } catch (err) {
    return errorResponse(res, err);
  }
}
