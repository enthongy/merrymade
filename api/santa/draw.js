// POST /api/santa/draw -- owner only. Deterministic code (NOT the LLM):
// random single-cycle assignment, no self-assignment, optional exclusion
// pairs validated up-front. Idempotent: re-draw after a draw is an error.
// Writes groups/{code}/santa/{giverUid} + sets group status 'drawn' (locks joins).
import { getDb, requireUid, HttpError, json, errorResponse, findUserGroup } from '../_lib.js';

const MAX_SHUFFLE_ATTEMPTS = 200;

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
    if (group.ownerId !== uid) throw new HttpError(403, 'only the group owner can run the draw');
    if (group.status === 'drawn') throw new HttpError(409, 'already drawn: assignments are sealed');

    const membersSnap = await groupRef.collection('members').get();
    const members = membersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
    if (members.length < 3) throw new HttpError(400, `need at least 3 members (have ${members.length})`);

    // Exclusion pairs: array of [nicknameA, nicknameB]; symmetric.
    const exclusions = parseExclusions(body?.exclusions, members);

    const byUid = new Map(members.map((m) => [m.uid, m]));
    const assignment = findCycle(members.map((m) => m.uid), exclusions, byUid);
    if (!assignment) {
      throw new HttpError(400, 'no valid santa circle exists with these exclusions — relax them and try again');
    }

    // Write all santa docs + group status in one transaction.
    const now = Date.now();
    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(groupRef);
      if (fresh.data().status === 'drawn') throw new HttpError(409, 'already drawn: assignments are sealed');
      for (const [giverUid, recipientUid] of assignment) {
        const r = byUid.get(recipientUid);
        tx.set(groupRef.collection('santa').doc(giverUid), {
          recipientUid,
          recipientNickname: r.nickname,
          recipientInterests: r.interests ?? [],
          recipientWishlist: r.wishlist ?? '',
          drawnAt: now,
        });
      }
      tx.update(groupRef, { status: 'drawn', drawnAt: now });
    });

    return json(res, 200, { ok: true, count: assignment.length });
  } catch (err) {
    return errorResponse(res, err);
  }
}

// exclusions: [[a, b], ...] by nickname, symmetric.
function parseExclusions(raw, members) {
  if (!Array.isArray(raw)) return [];
  const nickToUid = new Map(members.map((m) => [m.nickname.toLowerCase(), m.uid]));
  const pairs = [];
  for (const pair of raw.slice(0, 20)) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new HttpError(400, 'exclusions must be [nicknameA, nicknameB] pairs');
    const a = nickToUid.get(String(pair[0]).trim().toLowerCase());
    const b = nickToUid.get(String(pair[1]).trim().toLowerCase());
    if (!a || !b) throw new HttpError(400, `unknown nickname in exclusions: ${JSON.stringify(pair)}`);
    if (a === b) throw new HttpError(400, 'cannot exclude someone from themself');
    pairs.push([a, b]);
  }
  return pairs;
}

// Random single-cycle assignment honoring exclusions; retries up to N times.
function findCycle(uids, exclusions, byUid) {
  const banned = new Map(); // giverUid -> Set(notAllowedRecipients)
  for (const u of uids) banned.set(u, new Set([u])); // never self
  for (const [a, b] of exclusions) {
    banned.get(a).add(b);
    banned.get(b).add(a);
  }
  // Quick feasibility check: everyone must have at least one allowed recipient.
  for (const u of uids) {
    if (banned.get(u).size >= uids.length) return null;
  }
  for (let attempt = 0; attempt < MAX_SHUFFLE_ATTEMPTS; attempt++) {
    const shuffled = fisherYates(uids);
    // giver uids[i] -> recipient shuffled[i]; single cycle iff valid permutation
    // with no banned edges. A valid derangement-style match can still form
    // sub-cycles, so verify connectivity.
    let ok = true;
    for (let i = 0; i < uids.length; i++) {
      if (banned.get(uids[i]).has(shuffled[i])) { ok = false; break; }
    }
    if (!ok) continue;
    if (isSingleCycle(uids, shuffled)) {
      return uids.map((giver, i) => [giver, shuffled[i]]);
    }
  }
  return null;
}

function fisherYates(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isSingleCycle(givers, recipients) {
  const next = new Map(givers.map((g, i) => [g, recipients[i]]));
  const start = givers[0];
  let cur = next.get(start);
  let steps = 1;
  while (cur !== start && steps <= givers.length) {
    cur = next.get(cur);
    steps++;
  }
  return cur === start && steps === givers.length;
}

function str(v) {
  return typeof v === 'string' ? v : '';
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
