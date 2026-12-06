// Unit tests for the santa assignment cycle logic.
// Run: node scripts/test-santa-cycle.mjs
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../api/santa/draw.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export default[\s\S]*?^}/m, '')
  .replace(/^export /gm, '');
const mod = await import(
  'data:text/javascript,' + encodeURIComponent(src + '\nexport { findCycle, fisherYates, isSingleCycle };')
);
const { findCycle, fisherYates, isSingleCycle } = mod;

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); console.log('PASS', name); pass++; }
  catch (e) { console.log('FAIL', name, '-', e.message); fail++; }
};
const throws = (fn) => { fn(); };

t('3 members produce a single cycle with no self', () => {
  const uids = ['a', 'b', 'c'];
  const byUid = new Map(uids.map((u) => [u, { uid: u, nickname: u }]));
  for (let i = 0; i < 50; i++) {
    const asg = findCycle(uids, [], byUid);
    if (!asg) throw new Error('no assignment found');
    const next = new Map(asg);
    if (next.get('a') === 'a' || next.get('b') === 'b' || next.get('c') === 'c') throw new Error('self assigned');
    // single cycle check
    let cur = next.get('a'), steps = 1;
    while (cur !== 'a') { cur = next.get(cur); steps++; }
    if (steps !== 3) throw new Error('not a single cycle: ' + steps);
  }
});

t('5 members over many draws: always single cycle, no self', () => {
  const uids = ['a', 'b', 'c', 'd', 'e'];
  const byUid = new Map(uids.map((u) => [u, { uid: u, nickname: u }]));
  for (let i = 0; i < 100; i++) {
    const asg = findCycle(uids, [], byUid);
    if (!asg) throw new Error('no assignment');
    const next = new Map(asg);
    for (const u of uids) if (next.get(u) === u) throw new Error('self assigned');
    let cur = next.get('a'), steps = 1;
    while (cur !== 'a') { cur = next.get(cur); steps++; }
    if (steps !== 5) throw new Error('sub-cycle detected');
  }
});

t('exclusion pair is honored', () => {
  const uids = ['a', 'b', 'c'];
  const byUid = new Map(uids.map((u) => [u, { uid: u, nickname: u }]));
  for (let i = 0; i < 50; i++) {
    const asg = findCycle(uids, [['a', 'b']], byUid);
    const next = new Map(asg);
    if (next.get('a') === 'b') throw new Error('exclusion violated');
    if (next.get('b') === 'a') throw new Error('exclusion violated (reverse)');
  }
});

t('impossible exclusions return null', () => {
  const uids = ['a', 'b', 'c'];
  const byUid = new Map(uids.map((u) => [u, { uid: u, nickname: u }]));
  // ban everyone from everyone = impossible
  const ex = [['a','b'],['b','c'],['a','c']];
  const asg = findCycle(uids, ex, byUid);
  if (asg !== null) throw new Error('should be null');
});

t('exclusion-heavy 4 members still solvable', () => {
  const uids = ['a', 'b', 'c', 'd'];
  const byUid = new Map(uids.map((u) => [u, { uid: u, nickname: u }]));
  const asg = findCycle(uids, [['a','b'],['c','d']], byUid);
  if (!asg) throw new Error('should be solvable');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
