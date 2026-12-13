// POST /api/chaos/announce -- owner only. ONE short AI call: takes the final
// leaderboard + winning answers, returns a funny 2-3 line kaomoji announcement
// plus one playful award title per member. Validated, retry once, saved to
// groups/{code}/announcement. On failure the owner can retry (never faked).
import { getDb, requireUid, HttpError, json, errorResponse } from '../_lib.js';
import { ilmuConfigured, callIlmu } from '../ilmu.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;
    const code = str(body?.code).trim().toUpperCase();
    if (!code) throw new HttpError(400, 'invite code required');
    if (!ilmuConfigured()) throw new HttpError(503, 'AI not configured on server (ILMU_* env vars)');

    const db = await getDb();
    const groupRef = db.doc(`groups/${code}`);
    const groupSnap = await groupRef.get();
    if (!groupSnap.exists) throw new HttpError(404, 'invalid invite code');
    if (groupSnap.data().ownerId !== uid) throw new HttpError(403, 'only the group owner can trigger the announcement');

    const lbSnap = await groupRef.collection('leaderboard').doc('doc').get();
    if (!lbSnap.exists) throw new HttpError(400, 'leaderboard not ready: close a round first');

    // Nicknames + best answer per member (for the AI's material).
    const membersSnap = await groupRef.collection('members').get();
    const nickByUid = new Map(membersSnap.docs.map((d) => [d.id, d.data().nickname]));

    const submissionsByRound = [];
    for (let r = 1; r <= 3; r++) {
      const rs = await groupRef.collection('chaos').doc(String(r)).collection('submissions').get();
      const answers = rs.docs
        .filter((d) => nickByUid.has(d.id))
        .map((d) => ({ member: nickByUid.get(d.id), answer: String(d.data().answer ?? '').slice(0, 120) }));
      submissionsByRound.push({ round: r, answers });
    }

    const facts = {
      leaderboard: lbSnap.data().standings.map((s) => ({
        member: nickByUid.get(s.memberUid) ?? 'unknown',
        points: s.points,
      })),
      answers: submissionsByRound,
    };

    const prompt = [
      'You are a cheeky christmas party host (a kaomoji elf). Reply with ONLY JSON, no prose, no fences.',
      `Here are the results: ${JSON.stringify(facts)}`,
      'JSON schema exactly:',
      '{"lines":[string, string, ...2-3 funny announcement lines],',
      ' "awards":[{"member":string,"title":string}] - exactly one per member in the leaderboard}',
      'Keep every string under 90 chars. Be playful, never mean.',
    ].join('\n');

    const nicknames = new Set(facts.leaderboard.map((l) => l.member));
    let parsed = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      let text;
      try {
        text = await callIlmu(prompt, { maxTokens: 350 });
      } catch (e) {
        lastError = e;
        continue;
      }
      try {
        parsed = validateAnnouncement(parseJsonBlock(text), nicknames);
      } catch (e) {
        lastError = e;
      }
    }
    if (!parsed) {
      throw new HttpError(502, `AI announcement failed after retry: ${lastError?.message ?? 'unknown'}`);
    }

    const announcement = { ...parsed, generatedAt: Date.now() };
    await groupRef.collection('announcement').doc('doc').set(announcement);
    return json(res, 200, { ok: true, announcement });
  } catch (err) {
    return errorResponse(res, err);
  }
}

function parseJsonBlock(text) {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('no JSON object in AI reply');
  return JSON.parse(t.slice(start, end + 1));
}

function validateAnnouncement(bp, nicknames) {
  if (!bp || typeof bp !== 'object') throw new Error('not an object');
  if (!Array.isArray(bp.lines) || bp.lines.length < 2 || bp.lines.length > 3) {
    throw new Error('need 2-3 lines');
  }
  if (!Array.isArray(bp.awards) || bp.awards.length !== nicknames.size) {
    throw new Error('awards must cover every member exactly');
  }
  const seen = new Set();
  for (const a of bp.awards) {
    if (!nicknames.has(a?.member)) throw new Error(`award for unknown member "${a?.member}"`);
    if (seen.has(a.member)) throw new Error('duplicate award member');
    seen.add(a.member);
    if (typeof a?.title !== 'string' || !a.title.trim()) throw new Error('bad award title');
  }
  const trim = (s) => String(s).trim().slice(0, 120);
  return {
    lines: bp.lines.map(trim),
    awards: bp.awards.map((a) => ({ member: a.member, title: trim(a.title) })),
  };
}

function str(v) {
  return typeof v === 'string' ? v : '';
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
