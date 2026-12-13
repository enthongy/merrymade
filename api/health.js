// GET /api/health -- MINIMAL boot diagnostic with ZERO imports: tells us if
// ANY function can boot, and what the env looks like. TEMPORARY.
export default async function handler(req, res) {
  const env = {
    FIREBASE_PROJECT_ID: Boolean(process.env.FIREBASE_PROJECT_ID),
    FIREBASE_CLIENT_EMAIL: Boolean(process.env.FIREBASE_CLIENT_EMAIL),
    FIREBASE_PRIVATE_KEY: Boolean(process.env.FIREBASE_PRIVATE_KEY),
    PK_HAS_REAL_NEWLINES: (process.env.FIREBASE_PRIVATE_KEY || '').includes('\n'),
    PK_HAS_ESCAPED_NEWLINES: (process.env.FIREBASE_PRIVATE_KEY || '').includes('\\n'),
    ILMU_API_BASE: Boolean(process.env.ILMU_API_BASE),
    ILMU_API_KEY: Boolean(process.env.ILMU_API_KEY),
    ILMU_MODEL: Boolean(process.env.ILMU_MODEL),
    node: process.version,
  };
  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ ok: true, env }));
}
