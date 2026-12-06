import { initializeApp } from 'firebase/app';
import { signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getAuth as fbGetAuth } from 'firebase/auth';
import { getFirestore as fbGetFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// initError is set (not thrown) when the Firebase env vars are missing, so the
// app can still render a terminal-style error state instead of a blank page.
let initError = null;
let auth = null;
let db = null;

try {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
    throw new Error(
      'firebase config missing: set VITE_FIREBASE_* vars in .env.local (see .env.example)'
    );
  }
  const app = initializeApp(firebaseConfig);
  auth = fbGetAuth(app);
  db = fbGetFirestore(app);
} catch (e) {
  initError = e?.message ?? String(e);
}

export { auth, db, initError };

export async function ensureAuth() {
  if (initError) throw new Error(initError);
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

// Subscribe to auth state; returns unsubscribe.
export function watchAuth(cb) {
  if (initError) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, cb);
}

// Demo affordance: start a fresh anonymous identity (for testing multi-user
// flows on one device). Real auth, no fake data.
export async function signOutAndSignIn() {
  await auth.signOut();
  const cred = await signInAnonymously(auth);
  return cred.user;
}
