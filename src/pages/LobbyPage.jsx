import { useEffect, useState } from 'react';
import AsciiBox from '../components/AsciiBox.jsx';
import Blueprint from '../components/Blueprint.jsx';
import SantaMission from '../components/SantaMission.jsx';
import Chaos from '../components/Chaos.jsx';
import RecapPage from './RecapPage.jsx';
import { watchGroup, watchBlueprint } from '../lib/session.js';
import Loading from '../components/Loading.jsx';
import Host from '../components/Host.jsx';
import Field from '../components/Field.jsx';
import { api } from '../lib/api.js';

export default function LobbyPage({ code, uid, onLeft }) {
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [exclusions, setExclusions] = useState('');
  const [page, setPage] = useState('lobby');
  const [copied, setCopied] = useState(false);
  const [chaosState, setChaosState] = useState(null);

  async function shareInvite() {
    const url = `${window.location.origin}/?join=${code}`;
    const text = `Join our christmas party on MERRYMADE! Invite code: ${code} -> ${url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'MERRYMADE invite', text, url });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // user cancelled share; ignore
    }
  }

  useEffect(() => {
    const unsub = watchGroup(code, (data) => setState({ loading: false, ...data }));
    return unsub;
  }, [code]);

  const [hasBlueprint, setHasBlueprint] = useState(false);
  useEffect(() => {
    const unsub = watchBlueprint(code, (bp) => setHasBlueprint(Boolean(bp)));
    return unsub;
  }, [code]);

  if (state.loading) {
    return <Loading text={`connecting to group ${code}`} />;
  }

  if (state.error && !state.group) {
    return (
      <AsciiBox title="error">
        <p className="error">error&gt; {state.error}</p>
        <p className="loading">the group may have been disbanded or the code is wrong.</p>
      </AsciiBox>
    );
  }

  const { group, members } = state;
  const me = members.find((m) => m.uid === uid);
  const isOwner = me?.owner || group.ownerId === uid;
  const locked = group.status === 'drawn';

  // Host line reacts to group state (drawn, round opened/closed, announcement).
  const hostLine = !locked
    ? members.length === 1
      ? 'you made a group! share the invite code below with friends.'
      : `${members.length} elves in the lobby. waiting for everyone...`
    : chaosState?.hasAnnouncement
      ? 'the winners are announced! check the recap for your award.'
      : chaosState?.anyOpen
        ? `round ${chaosState.openRound} is live! submit your answer, then vote when it closes.`
        : chaosState?.allClosed
          ? 'all rounds closed! ready for the grand announcement...'
          : 'the draw is done! check your secret mission below. ho ho ho.';

  async function lockGroup() {
    setBusy(true);
    setError(null);
    try {
      // Optional exclusions "alice-bob, carol-dave" before the santa draw.
      const pairs = exclusions
        .split(',')
        .map((s) => s.trim().split('-').map((p) => p.trim()))
        .filter((p) => p.length === 2 && p[0] && p[1]);
      await api('santa/draw', { code, exclusions: pairs });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Host line={hostLine} />

      <Blueprint code={code} isOwner={isOwner} />

      <AsciiBox title={`group: ${group.name}`}>
        <p>invite code: <span className="invite-code">{code}</span></p>
        <p>event date: {group.eventDate}</p>
        <p>gift budget: ${group.budget} per person</p>
        <p>status: {locked ? 'locked (drawn)' : 'lobby - open to joins'}</p>
        {!locked && (
          <div className="actions">
            <button className="btn" onClick={shareInvite}>
              {copied ? 'copied!' : 'copy invite'}
            </button>
          </div>
        )}
      </AsciiBox>

      <AsciiBox title={`members (${members.length})`}>
        {members.length === 0 ? (
          <p className="loading">no members yet...<span className="cursor" /></p>
        ) : (
          <ul className="member-list">
            {members.map((m) => (
              <li key={m.uid}>
                <span className="prompt">&gt;</span> {m.nickname}
                {m.owner ? ' <owner>' : ''}
                {m.uid === uid ? ' (you)' : ''}
              </li>
            ))}
          </ul>
        )}
      </AsciiBox>

      {isOwner && !locked && (
        <AsciiBox title="owner controls">
          <p>run the secret santa draw (needs 3+ members). no more joins after.</p>
          {members.length >= 3 && (
            <Field
              label="exclusions (optional): nickname-nickname, ..."
              value={exclusions}
              onChange={(e) => setExclusions(e.target.value)}
              placeholder="alice-bob, carol-dave"
              maxLength={100}
            />
          )}
          <button className="btn btn--red" onClick={lockGroup} disabled={busy}>
            {busy ? 'drawing' : `lock group + draw (${members.length} members)`}
          </button>
          {error && <p className="error">error&gt; {error}</p>}
        </AsciiBox>
      )}

      {locked && <SantaMission code={code} uid={uid} budget={group.budget} />}

      <Chaos code={code} uid={uid} members={members} isOwner={isOwner} hasBlueprint={hasBlueprint} onChaosState={setChaosState} />

      <AsciiBox title="recap">
        <p className="loading">want the highlights reel?<span className="cursor" /></p>
        <button className="btn" onClick={() => setPage('recap')}>
          invite friends to the group
        </button>
      </AsciiBox>

      {page === 'recap' && (
        <RecapPage code={code} group={group} members={members} onBackToLobby={() => setPage('lobby')} />
      )}
    </>
  );
}
