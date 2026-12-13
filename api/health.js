// GET /api/health -- TEMPORARY: verify a fresh ID token live and show the
// project id the functions see. Diagnoses 'invalid auth token' on live.
export default async function handler(req, res) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const header = req.headers['authorization'] || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  const out = { projectId, tokenProvided: Boolean(token) };
  if (token) {
    try {
      const { initializeApp, cert, getApps, deleteApp } = await import('firebase-admin/app');
      const { getAuth } = await import('firebase-admin/auth');
      const pk = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
      const app = getApps().length ? getApps()[0] : initializeApp({
        credential: cert({ projectId, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: pk }),
      });
      const decoded = await getAuth(app).verifyIdToken(token);
      out.verify = 'ok';
      out.tokenAud = decoded.aud;
      out.tokenUid = decoded.uid;
    } catch (e) {
      out.verify = 'FAILED';
      out.verifyError = String(e?.message ?? e).slice(0, 900);
      out.verifyCode = e?.code ?? null;
    }
  }
  // clean up the temp app
  try {
    const { getApps, deleteApp } = await import('firebase-admin/app');
    for (const a of getApps()) await deleteApp(a);
  } catch { /* ignore */ }

  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ ok: true, ...out }));
}
