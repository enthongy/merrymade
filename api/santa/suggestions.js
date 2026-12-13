// POST /api/santa/suggestions -- ONE short AI call per request, on demand.
// Input: { code }. The giver is the authenticated caller; recipient is read
// from their santa doc (server-side, so no cross-member access possible).
// Returns 3 gift ideas within the group budget; saved to the giver's santa doc.
import { getDb, requireUid, HttpError, json, errorResponse, findUserGroup } from '../_lib.js';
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
    const group = groupSnap.data();
    if (group.status !== 'drawn') throw new HttpError(400, 'the draw has not happened yet');

    const santaRef = groupRef.collection('santa').doc(uid);
    const santaSnap = await santaRef.get();
    if (!santaSnap.exists) throw new HttpError(404, 'no santa assignment found for you');
    const mission = santaSnap.data();

    // Rate limit: one suggestion set per 30s per giver (credit saver).
    const last = mission.suggestionsAt ?? 0;
    if (Date.now() - last < 30 * 1000) {
      throw new HttpError(429, `rate limited: try again in ${Math.ceil((30 * 1000 - (Date.now() - last)) / 1000)}s`);
    }

    const facts = {
      budget: group.budget,
      recipient: {
        nickname: mission.recipientNickname,
        interests: mission.recipientInterests ?? [],
        wishlist: mission.recipientWishlist ?? '',
      },
    };
    const prompt = [
      'You are a gift idea helper. Reply with ONLY JSON, no prose, no code fences.',
      `Suggest 3 christmas gift ideas for: ${JSON.stringify(facts)}`,
      'All ideas must cost less than the budget. JSON schema exactly:',
      '{"ideas":[{"title":string,"why":string}]} - exactly 3 items, strings under 80 chars.',
    ].join('\n');

    let parsed = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      let text;
      try {
        text = await callIlmu(prompt, { maxTokens: 300 });
      } catch (e) {
        lastError = e;
        continue;
      }
      try {
        parsed = validateIdeas(parseJsonBlock(text));
      } catch (e) {
        lastError = e;
      }
    }
    if (!parsed) {
      throw new HttpError(502, `AI suggestions failed after retry: ${lastError?.message ?? 'unknown'}`);
    }

    await santaRef.update({ suggestions: parsed.ideas, suggestionsAt: Date.now() });
    return json(res, 200, { ok: true, ideas: parsed.ideas });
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

function validateIdeas(bp) {
  if (!bp || typeof bp !== 'object' || !Array.isArray(bp.ideas) || bp.ideas.length !== 3) {
    throw new Error('need exactly 3 ideas');
  }
  const trim = (s) => String(s).trim().slice(0, 120);
  return {
    ideas: bp.ideas.map((i) => {
      if (typeof i?.title !== 'string' || !i.title.trim() || typeof i?.why !== 'string') {
        throw new Error('bad idea item');
      }
      return { title: trim(i.title), why: trim(i.why) };
    }),
  };
}

function str(v) {
  return typeof v === 'string' ? v : '';
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
