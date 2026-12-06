// Unit tests for the blueprint JSON parsing/validation (pure functions).
// Run: node scripts/test-blueprint-parse.mjs
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../api/blueprint.js', import.meta.url), 'utf8');
const stripped = src
  .replace(/^import .*$/gm, '')
  .replace(/^export default[\s\S]*?^\}/m, '')
  .replace(/^export /gm, '');
const mod = await import(
  'data:text/javascript,' + encodeURIComponent(stripped + '\nexport { parseJsonBlock, validateBlueprint };')
);
const { parseJsonBlock, validateBlueprint } = mod;

const members = [{ nickname: 'elf_boss' }];
const good = {
  groupTitle: 'Hackers Xmas',
  schedule: [{ time: '19:00', activity: 'arrive & mulled wine' }],
  potluck: [{ member: 'elf_boss', dish: 'ginger cookies', category: 'dessert' }],
  challenges: [
    { title: 't1', description: 'd1', type: 'trivia' },
    { title: 't2', description: 'd2', type: 'creative' },
    { title: 't3', description: 'd3', type: 'act' },
  ],
  specialRecommendation: 'white elephant swap',
};

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); console.log('PASS', name); pass++; }
  catch (e) { console.log('FAIL', name, '-', e.message); fail++; }
};
const throws = (fn) => {
  try { fn(); } catch { return; }
  throw new Error('expected throw');
};

t('clean JSON validates', () => {
  const bp = validateBlueprint(structuredClone(good), members);
  if (bp.groupTitle !== 'Hackers Xmas') throw new Error('title lost');
});

t('code fences stripped', () => {
  const p = parseJsonBlock('```json\n' + JSON.stringify(good) + '\n```');
  if (p.groupTitle !== 'Hackers Xmas') throw new Error('fence not stripped');
});

t('surrounding prose tolerated', () => {
  const p = parseJsonBlock('sure! ' + JSON.stringify(good) + ' hope it helps');
  if (p.groupTitle !== 'Hackers Xmas') throw new Error('prose not tolerated');
});

t('no JSON -> rejected', () => throws(() => parseJsonBlock('lorem ipsum')));
t('missing title -> rejected', () => throws(() => validateBlueprint({ schedule: [] }, members)));
t('unknown potluck member -> rejected', () =>
  throws(() => validateBlueprint({ ...structuredClone(good), potluck: [{ member: 'ghost', dish: 'x' }] }, members)));
t('only 2 challenges -> rejected', () =>
  throws(() => validateBlueprint({ ...structuredClone(good), challenges: good.challenges.slice(0, 2) }, members)));
t('bad challenge type -> rejected', () =>
  throws(() => validateBlueprint({ ...structuredClone(good), challenges: [...good.challenges.slice(0, 2), { title: 'x', description: 'y', type: 'sport' }] }, members)));
t('empty schedule -> rejected', () =>
  throws(() => validateBlueprint({ ...structuredClone(good), schedule: [] }, members)));
t('long strings trimmed', () => {
  const g = structuredClone(good);
  g.groupTitle = 'x'.repeat(500);
  const bp = validateBlueprint(g, members);
  if (bp.groupTitle.length > 120) throw new Error('not trimmed');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
