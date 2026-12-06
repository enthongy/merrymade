import { useEffect, useState } from 'react';
import AsciiBox from './components/AsciiBox.jsx';
import Host from './components/Host.jsx';
import Snow from './components/Snow.jsx';
import { TREE } from './constants/art.js';
import { ensureAuth, initError } from './lib/firebase.js';

const CHARS = ['*', 'o'];

export default function App() {
  const [theme, setTheme] = useState(() =>
    localStorage.getItem('mm-theme') ?? 'green'
  );
  const [authState, setAuthState] = useState('loading');
  const [authError, setAuthError] = useState(null);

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
    ensureAuth()
      .then(() => setAuthState('ok'))
      .catch((e) => {
        setAuthState('error');
        setAuthError(e?.message ?? 'unknown error');
      });
  }, []);

  return (
    <>
      <Snow />
      <div className="app">
        <div className="topbar">
          <span>merrymade v0.1</span>
          <button onClick={() => setTheme(theme === 'green' ? 'paper' : 'green')}>
            [ theme: {theme === 'green' ? 'terminal' : 'paper'} ]
          </button>
        </div>

        <header className="hero">
          <pre className="ascii">{TREE}</pre>
          <h1>MERRYMADE</h1>
          <p>your ASCII AI christmas host</p>
        </header>

        <Host
          line={
            authState === 'loading'
              ? 'booting host, signing you in...'
              : authState === 'error'
                ? 'connection to the north pole failed. check config.'
                : 'ho ho hello! i am your party host. make a group or join one to begin.'
          }
        />

        {authError && <p className="error">error&gt; {authError}</p>}

        <AsciiBox title="status">
          <p>
            auth: {authState === 'ok' ? 'signed in (anonymous)' : authState}
            <span className="cursor" />
          </p>
          <p>groups: coming in milestone 2</p>
          <p>ai blueprint: milestone 3</p>
        </AsciiBox>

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
