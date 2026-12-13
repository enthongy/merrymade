// POST /api/blueprint -- owner-only. Input: { code, request? } (free-text
// party request; falls back to the group's stored request if omitted).
// Reads member data from Firestore, asks ILMU AI for a JSON blueprint,
// validates, retries once, rate-limits, saves to groups/{code}/blueprint.
import { getDb, requireUid, HttpError, json, errorResponse } from './_lib.js';
import { ilmuConfigured, callIlmu } from './ilmu.js';

const RATE_LIMIT_MS = 60 * 1000; // 1 regeneration per minute per group

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { uid } = await requireUid(req);
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;
    const code = str(body?.code).trim().toUpperCase();
    const request = str(body?.request).trim().slice(0, 300);
    if (!code) throw new HttpError(400, 'invite code required');
    if (!ilmuConfigured()) throw new HttpError(503, 'AI not configured on server (ILMU_* env vars)');

    const db = await getDb();
    const groupRef = db.doc(`groups/${code}`);
    const groupSnap = await groupRef.get();
    if (!groupSnap.exists) throw new HttpError(404, 'invalid invite code');
    const group = groupSnap.data();
    if (group.ownerId !== uid) throw new HttpError(403, 'only the group owner can generate the blueprint');

    // Rate limit: credit saver for regenerate spam.
    const existing = await groupRef.collection('blueprint').doc('doc').get();
    if (existing.exists) {
      const last = existing.data().generatedAt ?? 0;
      if (Date.now() - last < RATE_LIMIT_MS) {
        const wait = Math.ceil((RATE_LIMIT_MS - (Date.now() - last)) / 1000);
        throw new HttpError(429, `rate limited: try again in ${wait}s`);
      }
    }

    const membersSnap = await groupRef.collection('members').get();
    const members = membersSnap.docs.map((d) => d.data());

    const facts = {
      groupName: group.name,
      eventDate: group.eventDate,
      budget: group.budget,
      memberCount: members.length,
      members: members.map((m) => ({
        nickname: m.nickname,
        interests: m.interests ?? [],
        food: m.food ?? '',
      })),
    };
    const userRequest = request || str(group.request).slice(0, 300);

    // Short prompt, low tokens: serverless time limits + credit limits.
    const prompt = [
      'You are a christmas party planner. Reply with ONLY JSON, no prose, no code fences.',
      `Plan a party for this group: ${JSON.stringify(facts)}`,
      userRequest ? `Extra request from the group: "${userRequest}"` : '',
      'JSON schema (exactly):',
      '{"groupTitle":string, "schedule":[{"time":string,"activity":string}],',
      ' "potluck":[{"member":string,"dish":string,"category":string}],',
      ' "challenges":[{"title":string,"description":string,"type":"trivia"|"creative"|"act"}], exactly 3,',
      ' "specialRecommendation":string}',
      'Assign every member exactly one potluck dish. Keep all strings under 80 chars.',
    ]
      .filter(Boolean)
      .join('\n');

    // One retry on invalid JSON; never fake a response.
    let lastError = null;
    let parsed = null;
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      let text;
      try {
        text = await callIlmu(prompt, { maxTokens: 600 });
      } catch (e) {
        lastError = e;
        continue;
      }
      try {
        parsed = validateBlueprint(parseJsonBlock(text), members);
      } catch (e) {
        lastError = e;
      }
    }
    if (!parsed) {
      throw new HttpError(502, `AI blueprint failed after retry: ${lastError?.message ?? 'unknown'}`);
    }

    const blueprint = { ...parsed, request: userRequest, generatedAt: Date.now() };
    await groupRef.collection('blueprint').doc('doc').set(blueprint);
    return json(res, 200, { ok: true, blueprint });
  } catch (err) {
    return errorResponse(res, err);
  }
}

// Strip markdown code fences and parse the first JSON object in the text.
function parseJsonBlock(text) {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('no JSON object in AI reply');
  return JSON.parse(t.slice(start, end + 1));
}

function validateBlueprint(bp, members) {
  if (!bp || typeof bp !== 'object') throw new Error('blueprint not an object');
  const req = (v) => typeof v === 'string' && v.trim();
  if (!req(bp.groupTitle)) throw new Error('missing groupTitle');
  if (!Array.isArray(bp.schedule) || bp.schedule.length === 0) throw new Error('missing schedule');
  for (const s of bp.schedule) {
    if (!req(s?.time) || !req(s?.activity)) throw new Error('bad schedule item');
  }
  if (!Array.isArray(bp.potluck) || bp.potluck.length === 0) throw new Error('missing potluck');
  const nicknames = new Set(members.map((m) => m.nickname));
  for (const p of bp.potluck) {
    if (!req(p?.member) || !req(p?.dish)) throw new Error('bad potluck item');
    if (!nicknames.has(p.member)) throw new Error(`potluck member "${p.member}" not in group`);
  }
  if (!Array.isArray(bp.challenges) || bp.challenges.length !== 3) throw new Error('need exactly 3 challenges');
  for (const c of bp.challenges) {
    if (!req(c?.title) || !req(c?.description)) throw new Error('bad challenge');
    if (!['trivia', 'creative', 'act'].includes(c.type)) throw new Error('bad challenge type');
  }
  if (!req(bp.specialRecommendation)) throw new Error('missing specialRecommendation');
  // Trim all strings defensively.
  const trim = (s) => String(s).trim().slice(0, 120);
  return {
    groupTitle: trim(bp.groupTitle),
    schedule: bp.schedule.map((s) => ({ time: trim(s.time), activity: trim(s.activity) })),
    potluck: bp.potluck.map((p) => ({ member: trim(p.member), dish: trim(p.dish), category: trim(p.category ?? '') })),
    challenges: bp.challenges.map((c) => ({ title: trim(c.title), description: trim(c.description), type: c.type })),
    specialRecommendation: trim(bp.specialRecommendation),
  };
}

function str(v) {
  return typeof v === 'string' ? v : '';
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
