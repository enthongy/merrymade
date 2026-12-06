// POST /api/groups -- create a group. Body: { name, eventDate, budget, nickname }
// The creator becomes the owner and first member. Returns { code }.
import { adminDb, requireUid, inviteCode, HttpError, json, errorResponse } from './_lib.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;

    const name = str(body?.name).trim();
    const eventDate = str(body?.eventDate).trim();
    const budget = Number(body?.budget);
    const nickname = str(body?.nickname).trim();

    if (!name) throw new HttpError(400, 'group name required');
    if (name.length > 40) throw new HttpError(400, 'group name too long (max 40)');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) throw new HttpError(400, 'event date must be YYYY-MM-DD');
    if (!Number.isFinite(budget) || budget < 0 || budget > 100000) throw new HttpError(400, 'invalid budget');
    if (!nickname) throw new HttpError(400, 'nickname required');
    if (nickname.length > 20) throw new HttpError(400, 'nickname too long (max 20)');

    const db = adminDb();

    // One live group per user: check for an existing membership doc keyed by uid.
    const existing = await db.collectionGroup('members').where('uid', '==', uid).limit(1).get();
    if (!existing.empty) {
      const ref = existing.docs[0].ref; // groups/{code}/members/{uid}
      throw new HttpError(409, `already in a group (${ref.parent.parent.id})`);
    }

    // Retry a few times in case of a code collision.
    let code = null;
    for (let i = 0; i < 5; i++) {
      const candidate = inviteCode();
      const snap = await db.doc(`groups/${candidate}`).get();
      if (!snap.exists) { code = candidate; break; }
    }
    if (!code) throw new HttpError(500, 'could not generate invite code');

    const groupRef = db.doc(`groups/${code}`);
    await groupRef.set({
      name,
      eventDate,
      budget,
      status: 'lobby',
      ownerId: uid,
      createdAt: Date.now(),
    });
    await groupRef.collection('members').doc(uid).set({
      uid,
      nickname,
      owner: true,
      createdAt: Date.now(),
    });

    return json(res, 200, { ok: true, code });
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
