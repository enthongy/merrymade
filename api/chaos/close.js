// POST /api/chaos/close -- owner only. Closes round N for submissions, then
// computes scores SERVER-SIDE and writes groups/{code}/leaderboard.
// Scoring: +10 per submission, +5 per vote received. Votes live in
// chaos/{n}/votes/{voterUid} = { forUid } (client writes own vote doc only;
// validity rules are enforced here in code before scoring).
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
    if (groupSnap.data().ownerId !== uid) throw new HttpError(403, 'only the group owner can close rounds');

    const roundRef = groupRef.collection('chaos').doc(String(n));
    const roundSnap = await roundRef.get();
    if (!roundSnap.exists) throw new HttpError(404, `round ${n} not started`);
    const membersSnap = await groupRef.collection('members').get();
    const memberUids = new Set(membersSnap.docs.map((d) => d.id));

    // --- server-side vote validation before scoring ---
    const votesSnap = await roundRef.collection('votes').get();
    const voteCounts = new Map(); // forUid -> count
    for (const v of votesSnap.docs) {
      const vote = v.data();
      // invalid votes are ignored (not deleted -- audit trail stays)
      if (!memberUids.has(v.id)) continue; // non-member vote
      if (!memberUids.has(vote.forUid)) continue; // voted for a non-member
      if (v.id === vote.forUid) continue; // self-vote
      voteCounts.set(vote.forUid, (voteCounts.get(vote.forUid) ?? 0) + 1);
    }

    // --- compute scores across ALL rounds (leaderboard is cumulative) ---
    const scores = new Map(); // uid -> points
    for (const u of memberUids) scores.set(u, 0);

    for (let r = 1; r <= 3; r++) {
      const rs = await groupRef.collection('chaos').doc(String(r)).collection('submissions').get();
      for (const s of rs.docs) {
        if (!memberUids.has(s.id)) continue; // only members score
        scores.set(s.id, (scores.get(s.id) ?? 0) + 10); // participation
      }
      // Vote points for THIS round's recipients (independent of submitting).
      if (r === n) {
        for (const [forUid, count] of voteCounts) {
          scores.set(forUid, (scores.get(forUid) ?? 0) + 5 * count);
        }
      }
    }

    const standings = [...scores.entries()]
      .map(([memberUid, points]) => ({ memberUid, points }))
      .sort((a, b) => b.points - a.points);

    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(roundRef);
      // First call closes the round; later calls re-score (vote points may
      // have arrived after close -- the UI collects votes once closed).
      if (fresh.data().status !== 'closed') {
        tx.update(roundRef, { status: 'closed', closedAt: Date.now() });
      }
      tx.set(groupRef.collection('leaderboard').doc('doc'), {
        standings,
        updatedAt: Date.now(),
      }, { merge: true });
    });

    return json(res, 200, { ok: true, standings });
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
