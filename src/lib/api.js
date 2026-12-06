import { auth, initError } from './firebase.js';

// Thin wrapper for /api serverless calls with the Firebase ID token attached.
export async function api(path, body) {
  if (initError) throw new Error(initError);
  const token = await auth.currentUser.getIdToken();
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data?.error || `request failed (${res.status})`);
  }
  return data;
}
