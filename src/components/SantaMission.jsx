import { useEffect, useState } from 'react';
import { onSnapshot, doc } from 'firebase/firestore';
import AsciiBox from './AsciiBox.jsx';
import Loading from './Loading.jsx';
import { db } from '../lib/firebase.js';
import { api } from '../lib/api.js';

const FACES = ['( x_x )', '( o_o )', '( •̀∀•́ )'];

// Secret santa mission: realtime own-doc listener, reveal animation,
// AI gift ideas (labelled suggestions, not purchases).
export default function SantaMission({ code, uid, budget }) {
  const [mission, setMission] = useState(undefined); // undefined = loading, null = none
  const [revealed, setRevealed] = useState(false);
  const [anim, setAnim] = useState(0);
  const [ideas, setIdeas] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!code || !uid) return undefined;
    return onSnapshot(
      doc(db, 'groups', code, 'santa', uid),
      (snap) => setMission(snap.exists() ? snap.data() : null),
      () => setMission(null)
    );
  }, [code, uid]);

  useEffect(() => {
    if (!revealed) return undefined;
    const t = setInterval(() => setAnim((a) => a + 1), 450);
    return () => clearInterval(t);
  }, [revealed]);

  if (mission === undefined) return <Loading text="checking your mission" />;
  if (mission === null) {
    return (
      <AsciiBox title="secret santa">
        <p className="loading">no mission yet... waiting for the draw<span className="cursor" /></p>
      </AsciiBox>
    );
  }

  const animDone = anim >= 2;

  async function getIdeas() {
    setBusy(true);
    setError(null);
    try {
      const data = await api('santa/suggestions', { code });
      setIdeas(data.ideas);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AsciiBox title="your secret santa mission">
        {!revealed ? (
          <>
            <p>your mission is sealed. ready to peek?</p>
            <button className="btn" onClick={() => { setRevealed(true); setAnim(0); }}>
              reveal my mission
            </button>
          </>
        ) : (
          <>
            <p className="host-face">{FACES[Math.min(anim, 2)]}</p>
            {animDone && (
              <>
                <p>
                  you are santa for: <span className="accent-gold">{mission.recipientNickname}</span>
                </p>
                <p>interests: {mission.recipientInterests?.join(', ') || '(none listed)'}</p>
                <p>wishlist: {mission.recipientWishlist || '(none listed)'}</p>
                <p className="loading">budget: ${budget} per gift</p>
              </>
            )}
          </>
        )}
      </AsciiBox>

      {revealed && animDone && (
        <AsciiBox title="gift ideas (suggestions, not purchases)">
          {ideas ? (
            <>
              {ideas.map((i, idx) => (
                <p key={idx}>
                  <span className="accent-gold">{i.title}</span> — {i.why}
                </p>
              ))}
              <button className="btn" onClick={getIdeas} disabled={busy}>
                re-roll ideas (30s cooldown)
              </button>
            </>
          ) : (
            <button className="btn" onClick={getIdeas} disabled={busy}>
              {busy ? 'asking the elves' : 'ask the AI for 3 ideas'}
            </button>
          )}
          {busy && <Loading text="asking the elves" />}
          {error && <p className="error">error&gt; {error}</p>}
        </AsciiBox>
      )}
    </>
  );
}
