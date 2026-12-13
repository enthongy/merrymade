import { useEffect, useState } from 'react';
import { onSnapshot, doc, collection, setDoc, serverTimestamp } from 'firebase/firestore';
import AsciiBox from './AsciiBox.jsx';
import Loading from './Loading.jsx';
import Field from './Field.jsx';
import { db } from '../lib/firebase.js';
import { api } from '../lib/api.js';

// Christmas Chaos: rounds from the blueprint, submissions, peer voting,
// code-computed leaderboard (realtime), AI winner announcement.
// Round doc statuses: (missing) -> 'open' -> 'closed'.
export default function Chaos({ code, uid, members, isOwner, hasBlueprint, onChaosState }) {
  const [rounds, setRounds] = useState(undefined); // undefined = loading
  const [standings, setStandings] = useState(null);
  const [announcement, setAnnouncement] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState({}); // n -> text
  const [votes, setVotes] = useState({}); // n -> forUid
  const [counts, setCounts] = useState({}); // n -> { subs, votes }

  useEffect(() => {
    if (!code) return undefined;
    const unsubs = [1, 2, 3].map((n) =>
      onSnapshot(
        doc(db, 'groups', code, 'chaos', String(n)),
        (snap) => {
          setRounds((prev) => {
            const next = { ...(prev ?? {}), [n]: snap.exists() ? snap.data() : null };
            return next;
          });
        },
        () => setRounds((prev) => ({ ...(prev ?? {}), [n]: null }))
      )
    );
    // realtime submission + vote counts per round (for X of N indicators)
    for (const n of [1, 2, 3]) {
      unsubs.push(
        onSnapshot(
          collection(db, 'groups', code, 'chaos', String(n), 'submissions'),
          (snap) => setCounts((c) => ({ ...c, [n]: { ...(c[n] ?? {}), subs: snap.size } })),
          () => {}
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'groups', code, 'chaos', String(n), 'votes'),
          (snap) => setCounts((c) => ({ ...c, [n]: { ...(c[n] ?? {}), votes: snap.size } })),
          () => {}
        )
      );
    }
    unsubs.push(
      onSnapshot(
        doc(db, 'groups', code, 'leaderboard', 'doc'),
        (snap) => setStandings(snap.exists() ? snap.data().standings : null),
        () => setStandings(null)
      )
    );
    unsubs.push(
      onSnapshot(
        doc(db, 'groups', code, 'announcement', 'doc'),
        (snap) => setAnnouncement(snap.exists() ? snap.data() : null),
        () => setAnnouncement(null)
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [code]);

  // Let the lobby host react to chaos state (round opened/closed, announcement).
  // Self-contained so hook order stays consistent regardless of early returns.
  useEffect(() => {
    if (rounds === undefined) return;
    const anyOpen = Object.values(rounds).some((r) => r?.status === 'open');
    const allClosed = [1, 2, 3].every((n) => rounds[n]?.status === 'closed');
    const openRound = [1, 2, 3].find((n) => rounds[n]?.status === 'open') ?? null;
    onChaosState?.({ anyOpen, allClosed, openRound, hasAnnouncement: Boolean(announcement) });
  }, [rounds, announcement, onChaosState]);

  if (rounds === undefined) return <Loading text="checking chaos rounds" />;

  if (!hasBlueprint) {
    return (
      <AsciiBox title="christmas chaos">
        <p className="loading">chaos needs a blueprint with challenges first<span className="cursor" /></p>
      </AsciiBox>
    );
  }

  const nickByUid = new Map(members.map((m) => [m.uid, m.nickname]));
  const anyOpen = Object.values(rounds).some((r) => r?.status === 'open');
  const allClosed = [1, 2, 3].every((n) => rounds[n]?.status === 'closed');
  const openRound = [1, 2, 3].find((n) => rounds[n]?.status === 'open') ?? null;

  async function startRound(n) {
    setBusy(true);
    setError(null);
    try {
      await api('chaos/start', { code, n });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function closeRound(n) {
    setBusy(true);
    setError(null);
    try {
      await api('chaos/close', { code, n });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitAnswer(n) {
    setBusy(true);
    setError(null);
    try {
      await setDoc(doc(db, 'groups', code, 'chaos', String(n), 'submissions', uid), {
        uid,
        answer: (answers[n] ?? '').slice(0, 200),
        submittedAt: Date.now(),
      });
      setAnswers((a) => ({ ...a, [n]: '' }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function vote(n, forUid) {
    setBusy(true);
    setError(null);
    try {
      await setDoc(doc(db, 'groups', code, 'chaos', String(n), 'votes', uid), {
        forUid,
        votedAt: Date.now(),
      });
      setVotes((v) => ({ ...v, [n]: forUid }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function announce() {
    setBusy(true);
    setError(null);
    try {
      // announce() writes server-side; the realtime listener picks it up.
      await api('chaos/announce', { code });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AsciiBox title="christmas chaos">
        {[1, 2, 3].map((n) => {
          const round = rounds[n];
          if (!round) {
            return isOwner ? (
              <p key={n}>
                <button className="btn" onClick={() => startRound(n)} disabled={busy}>
                  start round {n}
                </button>
              </p>
            ) : (
              <p key={n} className="loading">round {n}: not started yet</p>
            );
          }
          const open = round.status === 'open';
          const myVote = votes[n];
          return (
            <div key={n} className="round">
              <p>
                <span className="accent-gold">round {n} [{round.type}]</span> {round.title}{' '}
                ({round.status})
              </p>
              <p className="loading">{round.description}</p>
              {open && (
                <>
                  <p className="loading">
                    {counts[n]?.subs ?? 0} of {members.length} submitted · votes open after close
                  </p>
                  <Field
                    label="your answer (max 200 chars)"
                    value={answers[n] ?? ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [n]: e.target.value }))}
                    maxLength={200}
                    placeholder="your most chaotic entry..."
                  />
                  <button className="btn" onClick={() => submitAnswer(n)} disabled={busy || !(answers[n] ?? '').trim()}>
                    submit answer
                  </button>
                  {isOwner && (
                    <>
                      <button className="btn btn--red" onClick={() => closeRound(n)} disabled={busy}>
                        close round {n} + score
                      </button>
                      {(counts[n]?.votes ?? 0) >= members.length && (
                        <p className="loading">everyone has voted — safe to close!</p>
                      )}
                    </>
                  )}
                </>
              )}
              {!open && (
                <>
                  <p className="loading">
                    &gt; vote for your favourite answer (not your own) — {counts[n]?.votes ?? 0} of {members.length} voted
                  </p>
                  {members
                    .filter((m) => m.uid !== uid)
                    .map((m) => (
                      <button
                        key={m.uid}
                        className="btn"
                        onClick={() => vote(n, m.uid)}
                        disabled={busy || myVote === m.uid}
                      >
                        vote {myVote === m.uid ? '[x] ' : ''}{m.nickname}
                      </button>
                    ))}
                  {myVote && <p className="loading">your vote is locked in</p>}
                  {isOwner && (
                    <button className="btn" onClick={() => closeRound(n)} disabled={busy}>
                      score round {n} now (count latest votes)
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
        {error && <p className="error">error&gt; {error}</p>}
      </AsciiBox>

      <AsciiBox title="leaderboard">
        {standings ? (
          standings.map((s, i) => (
            <p key={s.memberUid}>
              {i + 1}. {nickByUid.get(s.memberUid) ?? '??'} — {s.points} pts
            </p>
          ))
        ) : (
          <p className="loading">no scores yet... close a round<span className="cursor" /></p>
        )}
        {isOwner && allClosed && (
          <>
            <button className="btn" onClick={announce} disabled={busy}>
              {busy ? 'consulting the elves' : announcement ? 're-roll announcement' : 'announce winners'}
            </button>
            {!announcement && <p className="loading">hint: finish all rounds first — the button only appears then</p>}
          </>
        )}
      </AsciiBox>

      {announcement && (
        <AsciiBox title="the host announces">
          {announcement.lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
          <h3>awards</h3>
          {announcement.awards.map((a) => (
            <p key={a.member}>
              <span className="accent-gold">{a.member}</span> — “{a.title}”
            </p>
          ))}
        </AsciiBox>
      )}
    </>
  );
}
