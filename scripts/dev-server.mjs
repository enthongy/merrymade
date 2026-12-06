// Local dev server that runs the real /api functions (Node) with .env.local,
// bypassing `vercel dev` login. Serves /api/* from api/*.js and static files
// from the vite dev server proxy. Run: node scripts/dev-server.mjs
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const env = {};
for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
for (const [k, v] of Object.entries(env)) {
  if (k.startsWith('FIREBASE_') || k.startsWith('ILMU_')) {
    // .env.local stores the private key as one line with literal \n sequences.
    process.env[k] = k === 'FIREBASE_PRIVATE_KEY' ? v.replaceAll('\\n', '\n') : v;
  }
}

const PORT = 3001;
const routes = {
  'santa/draw': () => import(new URL('../api/santa/draw.js', import.meta.url).href),
  'santa/suggestions': () => import(new URL('../api/santa/suggestions.js', import.meta.url).href),
  groups: () => import(new URL('../api/groups.js', import.meta.url).href),
  join: () => import(new URL('../api/join.js', import.meta.url).href),
  lock: () => import(new URL('../api/lock.js', import.meta.url).href),
  status: () => import(new URL('../api/status.js', import.meta.url).href),
  blueprint: () => import(new URL('../api/blueprint.js', import.meta.url).href),
  'chaos/start': () => import(new URL('../api/chaos/start.js', import.meta.url).href),
  'chaos/close': () => import(new URL('../api/chaos/close.js', import.meta.url).href),
  'chaos/announce': () => import(new URL('../api/chaos/announce.js', import.meta.url).href),
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const name = url.pathname.replace(/^\/api\//, '');
  const loader = routes[name];
  if (!loader) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'unknown function' }));
    return;
  }
  // Buffer the body (vercel-style req.body parsing)
  const body = await new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => resolve(raw));
  });
  req.body = body;
  const mod = await loader();
  try {
    await mod.default(req, res);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: e.message }));
  }
});
server.listen(PORT, () => console.log(`[dev-api] real functions on :${PORT}`));
