import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, setDoc, Timestamp, updateDoc,
} from 'firebase/firestore';

const projectId = 'demo-angular-firebase-playground';
const now = Timestamp.fromMillis(1000);
const later = Timestamp.fromMillis(2000);
const aliceEmail = 'alice@example.test';
const inactiveEmail = 'inactive@example.test';
const bug = {
  title: 'Password reset fails',
  description: 'The link opens a blank page',
  severity: 'high',
  status: 'open',
  reporter: 'Alice',
  reportEmail: aliceEmail,
  createdAt: now,
  updatedAt: now,
};
let environment;
let anonymous;
let alice;
let bob;
let admin;
let inactive;
let newcomer;

function profile(id, role = 'reporter', isActive = true) {
  return {
    id, displayName: id, email: `${id}@example.test`, role, isActive, createdAt: now, updatedAt: now,
  };
}

before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Run these tests through firebase emulators:exec.');
  }
  environment = await initializeTestEnvironment({ projectId });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, 'users', 'alice'), profile('alice')),
      setDoc(doc(db, 'users', 'bob'), profile('bob', 'qa_tester')),
      setDoc(doc(db, 'users', 'admin'), profile('admin', 'admin')),
      setDoc(doc(db, 'users', 'inactive'), profile('inactive', 'admin', false)),
      setDoc(doc(db, 'bugs', 'shared'), bug),
      setDoc(doc(db, 'testCases', 'TC-001'), { ownerId: 'alice' }),
    ]);
  });
  anonymous = environment.unauthenticatedContext().firestore();
  alice = environment.authenticatedContext('alice', { email: aliceEmail }).firestore();
  bob = environment.authenticatedContext('bob').firestore();
  admin = environment.authenticatedContext('admin').firestore();
  inactive = environment.authenticatedContext('inactive', { email: inactiveEmail }).firestore();
  newcomer = environment.authenticatedContext('newcomer').firestore();
});

after(async () => {
  await environment?.cleanup();
});

test('self-service profiles allow registration and Settings while protecting roles and status', async () => {
  const newProfile = doc(newcomer, 'users', 'newcomer');
  await assertSucceeds(getDoc(newProfile));
  await assertFails(setDoc(newProfile, profile('newcomer', 'admin')));
  await assertFails(setDoc(newProfile, profile('someone-else')));
  await assertSucceeds(setDoc(newProfile, { ...profile('newcomer'), photoURL: 'https://example.test/avatar' }));
  await assertSucceeds(getDoc(newProfile));

  const own = doc(alice, 'users', 'alice');
  await assertSucceeds(getDoc(own));
  await assertSucceeds(updateDoc(own, {
    displayName: 'Alice', email: aliceEmail, timeZone: 'America/Toronto', language: 'en', updatedAt: later,
  }));
  await assertFails(updateDoc(own, { role: 'admin' }));
  await assertFails(updateDoc(own, { isActive: false }));
  await assertFails(deleteDoc(own));
  await assertFails(getDoc(doc(alice, 'users', 'bob')));
  await assertFails(getDocs(collection(alice, 'users')));
  await assertFails(updateDoc(doc(alice, 'users', 'bob'), { role: 'admin' }));
  await assertFails(getDoc(doc(anonymous, 'users', 'alice')));
  await assertFails(setDoc(doc(anonymous, 'users', 'guest'), profile('guest')));
});

test('active admins can list users, assign roles, and change account status', async () => {
  const target = doc(admin, 'users', 'bob');
  await assertSucceeds(getDocs(collection(admin, 'users')));
  await assertSucceeds(getDoc(target));
  await assertFails(updateDoc(target, { role: 'invalid', updatedAt: later }));
  await assertFails(updateDoc(target, { email: 'changed@example.test', updatedAt: later }));
  await assertSucceeds(updateDoc(target, { role: 'developer', updatedAt: later }));
  const ownProfile = doc(bob, 'users', 'bob');
  const profileUpdate = { displayName: 'Bob', updatedAt: later };
  await assertSucceeds(updateDoc(target, { isActive: false, updatedAt: later }));
  await assertSucceeds(getDoc(ownProfile));
  await assertFails(updateDoc(ownProfile, { isActive: true }));
  await assertFails(updateDoc(ownProfile, profileUpdate));
  await assertFails(getDoc(doc(bob, 'bugs', 'shared')));
  await assertSucceeds(updateDoc(target, { isActive: true, updatedAt: later }));
  await assertSucceeds(updateDoc(ownProfile, profileUpdate));
  await assertSucceeds(getDoc(doc(bob, 'bugs', 'shared')));
  await assertSucceeds(getDoc(doc(inactive, 'users', 'inactive')));
  await assertFails(getDocs(collection(inactive, 'users')));
});

test('active users can file, list, view, and edit shared bugs', async () => {
  await assertSucceeds(addDoc(collection(alice, 'bugs'), bug));
  await assertSucceeds(getDocs(query(collection(alice, 'bugs'), orderBy('createdAt', 'desc'))));
  const shared = doc(bob, 'bugs', 'shared');
  await assertSucceeds(getDoc(shared));
  await assertSucceeds(updateDoc(shared, {
    title: 'Updated title', description: 'New details', severity: 'low', updatedAt: later,
  }));
  await assertFails(updateDoc(shared, { reporter: 'Bob' }));
  await assertFails(updateDoc(shared, { status: 'closed' }));
  await assertFails(deleteDoc(shared));
  await assertFails(addDoc(collection(alice, 'bugs'), { ...bug, reportEmail: 'someone-else@example.test' }));
});

test('anonymous and inactive users cannot access bugs and unmatched paths stay closed', async () => {
  for (const { db, reportEmail } of [
    { db: anonymous, reportEmail: '' },
    { db: inactive, reportEmail: inactiveEmail },
  ]) {
    await assertFails(getDocs(collection(db, 'bugs')));
    await assertFails(getDoc(doc(db, 'bugs', 'shared')));
    await assertFails(addDoc(collection(db, 'bugs'), { ...bug, reportEmail }));
    await assertFails(updateDoc(doc(db, 'bugs', 'shared'), { title: 'Denied' }));
  }
  const testCase = doc(alice, 'testCases', 'TC-001');
  await assertFails(getDoc(testCase));
  await assertFails(getDocs(collection(alice, 'testCases')));
  await assertFails(setDoc(testCase, { ownerId: 'alice' }));
  await assertFails(setDoc(doc(admin, 'users', 'alice', 'private', 'nested'), { value: true }));
});
