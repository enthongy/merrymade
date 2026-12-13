import { useEffect, useState } from 'react';
import AsciiBox from './AsciiBox.jsx';
import Loading from './Loading.jsx';
import { watchBlueprint } from '../lib/session.js';
import { api } from '../lib/api.js';

// AI-generated party plan, rendered in ASCII style. Owner can generate/regenerate.
export default function Blueprint({ code, isOwner }) {
  const [blueprint, setBlueprint] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [request, setRequest] = useState('');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const unsub = watchBlueprint(code, (bp) => {
      setBlueprint(bp);
      setLoaded(true);
    });
    return unsub;
  }, [code]);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const data = await api('blueprint', { code, request });
      setBlueprint(data.blueprint);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <Loading text="checking for a blueprint" />;
  if (busy) {
    return isOwner ? (
      <Loading text="generating" />
    ) : (
      <Loading text="the host is planning" />
    );
  }

  return (
    <>
      {blueprint ? (
        <AsciiBox title={`blueprint: ${blueprint.groupTitle}`}>
          <h3>schedule</h3>
          {blueprint.schedule.map((s, i) => (
            <p key={i}>
              <span className="accent-gold">{s.time}</span> {s.activity}
            </p>
          ))}
          <h3>potluck</h3>
          {blueprint.potluck.map((p, i) => (
            <p key={i}>
              <span className="accent-gold">{p.member}</span> brings {p.dish}
              {p.category ? ` (${p.category})` : ''}
            </p>
          ))}
          <h3>challenges</h3>
          {blueprint.challenges.map((c, i) => (
            <p key={i}>
              [{c.type}] <span className="accent-gold">{c.title}</span> — {c.description}
            </p>
          ))}
          <h3>special recommendation</h3>
          <p>{blueprint.specialRecommendation}</p>
        </AsciiBox>
      ) : (
        <AsciiBox title="blueprint">
          <p className="loading">
            {isOwner
              ? 'no blueprint yet... ask the AI host to plan your party'
              : 'no plan yet... waiting for the host to plan the party'}
            <span className="cursor" />
          </p>
        </AsciiBox>
      )}

      {isOwner && (
        <AsciiBox title={blueprint ? 'regenerate' : 'generate'}>
          {!blueprint && (
            <div className="field">
              <label>any requests? (optional, free text)</label>
              <div className="input-wrap">
                <input
                  value={request}
                  onChange={(e) => setRequest(e.target.value)}
                  maxLength={300}
                  placeholder="80s movies theme, no seafood..."
                />
              </div>
            </div>
          )}
          {confirming ? (
            <>
              <p className="error">regenerate? the current plan will be replaced.</p>
              <div className="actions">
                <button className="btn btn--red" onClick={generate}>yes, regenerate</button>
                <button className="btn" onClick={() => setConfirming(false)}>cancel</button>
              </div>
            </>
          ) : (
            <button
              className="btn"
              onClick={() => (blueprint ? setConfirming(true) : generate())}
              disabled={busy}
            >
              {blueprint ? 'regenerate (1/min)' : 'ask the host to plan'}
            </button>
          )}
          {error && (
            <p className="error">
              error&gt; {error}
              <br />
              <button className="btn" onClick={() => setError(null)}>dismiss</button>
            </p>
          )}
        </AsciiBox>
      )}
    </>
  );
}
