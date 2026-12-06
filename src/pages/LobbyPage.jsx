import { useEffect, useState } from 'react';
import AsciiBox from '../components/AsciiBox.jsx';
import Blueprint from '../components/Blueprint.jsx';
import Loading from '../components/Loading.jsx';
import Host from '../components/Host.jsx';
import { watchGroup } from '../lib/session.js';
import { api } from '../lib/api.js';

export default function LobbyPage({ code, uid, onLeft }) {
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const unsub = watchGroup(code, (data) => setState({ loading: false, ...data }));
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
  async function lockGroup() {
    setBusy(true);
    setError(null);
    try {
      await api('lock', { code });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Host
        line={
          locked
            ? 'the draw is done! gifting assignments are sealed. ho ho ho.'
            : members.length === 1
              ? 'you made a group! share the invite code below with friends.'
              : `${members.length} elves in the lobby. waiting for everyone...`
        }
      />

      <Blueprint code={code} isOwner={isOwner} />

      <AsciiBox title={`group: ${group.name}`}>
        <p>invite code: <span className="accent-gold">{code}</span></p>
        <p>event date: {group.eventDate}</p>
        <p>gift budget: ${group.budget} per person</p>
        <p>status: {locked ? 'locked (drawn)' : 'lobby - open to joins'}</p>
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
          <p>lock the group to start the secret santa draw. no more joins after locking.</p>
          <button className="btn btn--red" onClick={lockGroup} disabled={busy}>
            {busy ? 'locking' : 'lock group + draw'}
          </button>
          {error && <p className="error">error&gt; {error}</p>}
        </AsciiBox>
      )}

      {locked && <p className="loading">secret santa: milestone 4<span className="cursor" /></p>}    </>
  );
}
