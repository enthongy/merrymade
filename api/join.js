// POST /api/join -- join a group by invite code.
// Body: { code, nickname, interests, wishlist, food }
// Enforces: valid code, no duplicate nickname, group still in 'lobby',
// and one group per user.
import { adminDb, requireUid, HttpError, json, errorResponse } from './_lib.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;

    const code = str(body?.code).trim().toUpperCase();
    const nickname = str(body?.nickname).trim();
    const interests = cleanList(body?.interests, 200);
    const wishlist = str(body?.wishlist).trim().slice(0, 300);
    const food = str(body?.food).trim().slice(0, 100);

    if (!code) throw new HttpError(400, 'invite code required');
    if (!nickname) throw new HttpError(400, 'nickname required');
    if (nickname.length > 20) throw new HttpError(400, 'nickname too long (max 20)');

    const db = adminDb();

    const existing = await db.collectionGroup('members').where('uid', '==', uid).limit(1).get();
    if (!existing.empty) {
      const ref = existing.docs[0].ref;
      throw new HttpError(409, `already in a group (${ref.parent.parent.id})`);
    }

    const groupRef = db.doc(`groups/${code}`);
    const groupSnap = await groupRef.get();
    if (!groupSnap.exists) throw new HttpError(404, 'invalid invite code');
    const group = groupSnap.data();
    if (group.status === 'drawn') throw new HttpError(403, 'group is locked: the draw already happened');

    const members = await groupRef.collection('members').get();
    const taken = new Set(members.docs.map(d => d.data().nickname?.toLowerCase()));
    if (taken.has(nickname.toLowerCase())) throw new HttpError(409, 'nickname already taken in this group');

    await groupRef.collection('members').doc(uid).set({
      uid,
      nickname,
      interests,
      wishlist,
      food,
      owner: false,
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

function cleanList(v, maxLen) {
  if (!Array.isArray(v)) return [];
  return v
    .map(x => String(x).trim())
    .filter(Boolean)
    .map(x => x.slice(0, maxLen))
    .slice(0, 10);
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
