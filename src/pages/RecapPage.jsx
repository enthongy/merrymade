import { useEffect, useState } from 'react';
import { onSnapshot, doc } from 'firebase/firestore';
import AsciiBox from '../components/AsciiBox.jsx';
import Loading from '../components/Loading.jsx';
import Host from '../components/Host.jsx';
import { TREE } from '../constants/art.js';
import { db } from '../lib/firebase.js';

// Read-only recap: winner, awards, blueprint title, member list.
// Reads only existing data (leaderboard + announcement + blueprint) -- no AI.
// Share link is just the lobby URL with the invite code (read-only by rules:
// non-members can't read anything).
export default function RecapPage({ code, group, members, onBackToLobby }) {
  const [standings, setStandings] = useState(undefined);
  const [announcement, setAnnouncement] = useState(undefined);
  const [blueprint, setBlueprint] = useState(undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!code) return undefined;
    const unsubs = [
      onSnapshot(doc(db, 'groups', code, 'leaderboard', 'doc'),
        (s) => setStandings(s.exists() ? s.data().standings : null), () => setStandings(null)),
      onSnapshot(doc(db, 'groups', code, 'announcement', 'doc'),
        (s) => setAnnouncement(s.exists() ? s.data() : null), () => setAnnouncement(null)),
      onSnapshot(doc(db, 'groups', code, 'blueprint', 'doc'),
        (s) => setBlueprint(s.exists() ? s.data() : null), () => setBlueprint(null)),
    ];
    return () => unsubs.forEach((u) => u());
  }, [code]);

  if (standings === undefined || announcement === undefined || blueprint === undefined) {
    return <Loading text="wrapping up the recap" />;
  }

  const nickByUid = new Map(members.map((m) => [m.uid, m.nickname]));
  const winner = standings?.[0]
    ? { nickname: nickByUid.get(standings[0].memberUid) ?? '??', points: standings[0].points }
    : null;
  const shareUrl = `${window.location.origin}/?join=${code}`;

  async function copyShare() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <header className="hero">
        <pre className="ascii">{TREE}</pre>
        <h1>christmas recap</h1>
        <p>{group.name}</p>
      </header>

      <Host
        line={
          winner
            ? `what a party! ${winner.nickname} takes the crown with ${winner.points} points.`
            : 'the party has ended. here is how it all went down!'
        }
      />

      <AsciiBox title="the party">
        <p>plan: <span className="accent-gold">{blueprint?.groupTitle ?? '(no blueprint)'}</span></p>
        <p>event date: {group.eventDate} · budget: ${group.budget}</p>
        <p>invite code: <span className="invite-code">{code}</span></p>
      </AsciiBox>

      <AsciiBox title="final leaderboard">
        {standings?.length ? (
          standings.map((s, i) => (
            <p key={s.memberUid}>
              {i + 1}. {nickByUid.get(s.memberUid) ?? '??'} — {s.points} pts
              {i === 0 && s.points > 0 ? ' ★' : ''}
            </p>
          ))
        ) : (
          <p className="loading">no scores were recorded<span className="cursor" /></p>
        )}
      </AsciiBox>

      {announcement && (
        <AsciiBox title="the host's farewell">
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

      <AsciiBox title={`members (${members.length})`}>
        <ul className="member-list">
          {members.map((m) => (
            <li key={m.uid}>
              <span className="prompt">&gt;</span> {m.nickname}
              {m.owner ? ' <owner>' : ''}
            </li>
          ))}
        </ul>
      </AsciiBox>

      <AsciiBox title="share + play again">
        <p className="loading">{shareUrl}</p>
        <div className="actions">
          <button className="btn" onClick={copyShare}>
            {copied ? 'copied!' : 'copy share link'}
          </button>
          <button className="btn" onClick={onBackToLobby}>
            back to lobby
          </button>
        </div>
        <p className="loading">the link only shows the lobby; data stays members-only.</p>
      </AsciiBox>
    </>
  );
}
