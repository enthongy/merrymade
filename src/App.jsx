import { useCallback, useEffect, useState } from 'react';
import AsciiBox from './components/AsciiBox.jsx';
import Host from './components/Host.jsx';
import Loading from './components/Loading.jsx';
import MusicPlayer from './components/MusicPlayer.jsx';
import Snow from './components/Snow.jsx';
import HomePage from './pages/HomePage.jsx';
import LobbyPage from './pages/LobbyPage.jsx';
import { TREE } from './constants/art.js';
import { ensureAuth, initError, auth, signOutAndSignIn } from './lib/firebase.js';

const CHARS = ['*', 'o'];

// TEMP diagnostic: surface boot errors in the DOM (remove after deploy fix).
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => {
    document.body.setAttribute('data-boot-error', String(e.message).slice(0, 300));
  });
  window.addEventListener('unhandledrejection', (e) => {
    document.body.setAttribute('data-boot-rejection', String(e.reason?.message ?? e.reason).slice(0, 300));
  });
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('mm-theme') ?? 'green');
  const [authState, setAuthState] = useState('loading');
  const [authError, setAuthError] = useState(null);
  const [uid, setUid] = useState(null);
  const [page, setPage] = useState('loading'); // 'loading' | 'home' | 'lobby'
  const [groupCode, setGroupCode] = useState(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mm-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (initError) {
      setAuthState('error');
      setAuthError(initError);
      return;
    }
    let cancelled = false;
    ensureAuth()
      .then(async (user) => {
        if (cancelled) return;
        setUid(user.uid);
        setAuthState('ok');
        // Resolve existing membership so a returning user sees their group.
        const token = await user.getIdToken();
        const res = await fetch('/api/status', {
          headers: { authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (data.ok && data.code) {
          setGroupCode(data.code);
          setPage('lobby');
        } else {
          setPage('home');
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setAuthState('error');
        setAuthError(e?.message ?? 'unknown error');
        setPage('home');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onJoined = useCallback((code) => {
    setGroupCode(code);
    setPage('lobby');
  }, []);

  // Dev-only: fresh anonymous identity, then re-resolve membership.
  async function switchSession() {
    setPage('loading');
    const user = await signOutAndSignIn();
    setUid(user.uid);
    const token = await user.getIdToken();
    const res = await fetch('/api/status', { headers: { authorization: `Bearer ${token}` } });
    const data = await res.json().catch(() => ({}));
    if (data.ok && data.code) {
      setGroupCode(data.code);
      setPage('lobby');
    } else {
      setGroupCode(null);
      setPage('home');
    }
  }

  return (
    <>
      <Snow />
      <div className="app">
        <div className="topbar">
          <span>merrymade v0.1</span>
          <div className="topbar-right">
            <MusicPlayer />
            {import.meta.env.DEV && (
              <button onClick={switchSession}>[ new session ]</button>
            )}
            <button onClick={() => setTheme(theme === 'green' ? 'paper' : 'green')}>
              [ theme: {theme === 'green' ? 'terminal' : 'paper'} ]
            </button>
          </div>
        </div>

        <header className="hero">
          <pre className="ascii">{TREE}</pre>
          <h1>MERRYMADE</h1>
          <p>your ASCII AI christmas host</p>
        </header>

        {authState === 'error' && <p className="error">error&gt; {authError}</p>}

        {page === 'loading' && <Loading text="booting host, signing you in" />}

        {page === 'home' && (
          authState === 'error' ? (
            <AsciiBox title="status">
              <p className="error">auth failed. check the firebase config.</p>
            </AsciiBox>
          ) : (
            <HomePage onDone={onJoined} />
          )
        )}

        {page === 'lobby' && groupCode && uid && (
          <LobbyPage code={groupCode} uid={uid} />
        )}

        <footer className="footer">
          <p>
            [ {CHARS[0]} ] retro terminal christmas &middot; hackathon build &middot;{' '}
            {new Date().getFullYear()}
          </p>
        </footer>
      </div>
    </>
  );
}
