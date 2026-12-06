import { onSnapshot, doc, collection } from 'firebase/firestore';
import { db, initError } from './firebase.js';

// Realtime: listen to a group doc + its members.
// cb({ group, members, error }) on every change; returns unsubscribe.
export function watchGroup(code, cb) {
  if (initError) {
    cb({ group: null, members: [], error: initError });
    return () => {};
  }

  const groupRef = doc(db, 'groups', code);
  const membersRef = collection(groupRef, 'members');
  const unsubs = [];
  let groupData = null;
  let membersData = [];
  let memberError = null;

  const emit = () => {
    if (groupData) cb({ group: groupData, members: membersData, error: memberError });
  };

  unsubs.push(
    onSnapshot(
      groupRef,
      (snap) => {
        if (snap.exists) {
          groupData = snap.data();
          emit();
        } else {
          cb({ group: null, members: [], error: 'group not found' });
        }
      },
      (err) => cb({ group: null, members: [], error: err?.code ?? 'group listen failed' })
    )
  );

  unsubs.push(
    onSnapshot(
      membersRef,
      (snap) => {
        membersData = snap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
        memberError = null;
        emit();
      },
      (err) => {
        memberError = err?.code ?? 'members listen failed';
        emit();
      }
    )
  );

  return () => unsubs.forEach((u) => u());
}

// Realtime: listen to the group's blueprint doc (groups/{code}/blueprint/doc).
// cb(blueprint | null); returns unsubscribe.
export function watchBlueprint(code, cb) {
  if (initError) {
    cb(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'groups', code, 'blueprint', 'doc'),
    (snap) => cb(snap.exists ? snap.data() : null),
    () => cb(null)
  );
}
