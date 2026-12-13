// GET /api/health -- staged diagnostic: finds exactly which import/init step
// crashes on Vercel. TEMPORARY.
export default async function handler(req, res) {
  const steps = [];
  const tryStep = async (name, fn) => {
    try {
      steps.push({ name, result: await fn() ?? 'ok' });
    } catch (e) {
      steps.push({ name, error: String(e?.message ?? e).slice(0, 200) });
    }
  };

  await tryStep('import firebase-admin/app', async () => {
    await import('firebase-admin/app');
    return 'imported';
  });
  await tryStep('initializeApp+cert', async () => {
    const { initializeApp, cert } = await import('firebase-admin/app');
    const pk = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: pk,
      }),
    });
    return 'initialized';
  });
  await tryStep('import firebase-admin/firestore', async () => {
    await import('firebase-admin/firestore');
    return 'imported';
  });
  await tryStep('getFirestore+read', async () => {
    const { getFirestore } = await import('firebase-admin/firestore');
    const app2 = (await import('firebase-admin/app')).getApps()[0];
    const snap = await getFirestore(app2).collection('groups').limit(1).get();
    return `read ok, docs: ${snap.size}`;
  });

  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ ok: true, node: process.version, steps }, null, 1));
}
