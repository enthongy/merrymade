import { useState } from 'react';
import AsciiBox from '../components/AsciiBox.jsx';
import Field from '../components/Field.jsx';
import Loading from '../components/Loading.jsx';
import Host from '../components/Host.jsx';
import { api } from '../lib/api.js';

// Today's date as YYYY-MM-DD (local time) for the date input's min.
function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function HomePage({ onDone }) {
  const [mode, setMode] = useState(null); // null | 'create' | 'join'
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [name, setName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [budget, setBudget] = useState('');
  const [nickname, setNickname] = useState('');

  const [code, setCode] = useState('');
  const [joinNickname, setJoinNickname] = useState('');
  const [interests, setInterests] = useState('');
  const [wishlist, setWishlist] = useState('');
  const [food, setFood] = useState('');

  async function createGroup() {
    setBusy(true);
    setError(null);
    try {
      const data = await api('groups', { name, eventDate, budget: Number(budget), nickname });
      onDone(data.code);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function joinGroup() {
    setBusy(true);
    setError(null);
    try {
      const data = await api('join', {
        code,
        nickname: joinNickname,
        interests: interests.split(',').map((s) => s.trim()).filter(Boolean),
        wishlist,
        food,
      });
      onDone(data.code);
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
          mode === null
            ? 'make a new group, or join a friend\'s with their invite code.'
            : mode === 'create'
              ? 'name your party, set the date and gift budget.'
              : 'enter the invite code and introduce yourself!'
        }
      />

      {mode === null && (
        <div className="actions">
          <button className="btn" onClick={() => setMode('create')}>
            create group
          </button>
          <button className="btn" onClick={() => setMode('join')}>
            join with code
          </button>
        </div>
      )}

      {mode === 'create' && (
        <AsciiBox title="new group">
          <Field label="group name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <Field label="party date" type="date" min={todayISO()} value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          <Field label="gift budget (per person)" type="number" min="0" step="1" inputMode="numeric" placeholder="e.g. 20" value={budget} onChange={(e) => setBudget(e.target.value)} />
          <Field label="your nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} />
          <div className="actions">
            <button className="btn" onClick={createGroup} disabled={busy}>
              {busy ? 'creating' : 'create'}
            </button>
            <button className="btn" onClick={() => { setMode(null); setError(null); }} disabled={busy}>
              back
            </button>
          </div>
        </AsciiBox>
      )}

      {mode === 'join' && (
        <AsciiBox title="join group">
          <Field label="invite code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="NOEL-XXXX" maxLength={12} />
          <Field label="nickname" value={joinNickname.trim()} onChange={(e) => setJoinNickname(e.target.value)} maxLength={20} />
          <Field label="interests (comma separated — helps gift ideas)" value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="coffee, board games, sci-fi" />
          <Field label="gift wishlist" textarea rows={3} value={wishlist} onChange={(e) => setWishlist(e.target.value)} maxLength={300} placeholder="things you'd love to receive" />
          <Field label="food preference" value={food} onChange={(e) => setFood(e.target.value)} maxLength={100} placeholder="vegetarian, no nuts, ..." />
          <div className="actions">
            <button className="btn" onClick={joinGroup} disabled={busy}>
              {busy ? 'joining' : 'join'}
            </button>
            <button className="btn" onClick={() => { setMode(null); setError(null); }} disabled={busy}>
              back
            </button>
          </div>
        </AsciiBox>
      )}

      {busy && mode && <Loading text={mode === 'create' ? 'creating group' : 'joining group'} />}
      {error && (
        <p className="error">
          error&gt; {error}
          <br />
          <button className="btn" onClick={() => setError(null)}>retry</button>
        </p>
      )}
    </>
  );
}
