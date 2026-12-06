// Real end-to-end AI test: 1 actual ILMU call -> parse -> validate.
// Run: node scripts/test-real-blueprint.mjs   (uses .env.local)
import { readFileSync } from 'node:fs';

const env = {};
for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
process.env.ILMU_API_BASE = env.ILMU_API_BASE;
process.env.ILMU_API_KEY = env.ILMU_API_KEY;
process.env.ILMU_MODEL = env.ILMU_MODEL;

const { callIlmu } = await import(new URL('../api/ilmu.js', import.meta.url).href);
const { parseJsonBlock, validateBlueprint } = await import(
  'data:text/javascript,' +
  encodeURIComponent(
    readFileSync(new URL('../api/blueprint.js', import.meta.url), 'utf8')
      .replace(/^import .*$/gm, '')
      .replace(/export default async function handler[\s\S]*?^}/m, '')
      .replace(/^export /gm, '') + '\nexport { parseJsonBlock, validateBlueprint };'
  )
);

const facts = {
  groupName: "santa's little hackers",
  eventDate: '2026-12-25',
  budget: 30,
  memberCount: 3,
  members: [
    { nickname: 'elf_boss', interests: ['coffee', 'code'], food: 'none' },
    { nickname: 'jingle_jenny', interests: ['cats', 'puzzles'], food: 'vegetarian' },
    { nickname: 'tinsel_tom', interests: ['gaming', 'ramen'], food: 'halal' },
  ],
};
const prompt = [
  'You are a christmas party planner. Reply with ONLY JSON, no prose, no code fences.',
  `Plan a party for this group: ${JSON.stringify(facts)}`,
  'Extra request from the group: "80s movies vibe"',
  'JSON schema (exactly):',
  '{"groupTitle":string, "schedule":[{"time":string,"activity":string}],',
  ' "potluck":[{"member":string,"dish":string,"category":string}],',
  ' "challenges":[{"title":string,"description":string,"type":"trivia"|"creative"|"act"}], exactly 3,',
  ' "specialRecommendation":string}',
  'Assign every member exactly one potluck dish. Keep all strings under 80 chars.',
].join('\n');

const t0 = Date.now();
const text = await callIlmu(prompt, { maxTokens: 600 });
const ms = Date.now() - t0;
console.log(`AI call ok in ${ms}ms (1 call)`);

const bp = validateBlueprint(parseJsonBlock(text), facts.members.map((m) => ({ nickname: m.nickname })));
console.log('VALIDATED blueprint:');
console.log(JSON.stringify(bp, null, 1));
