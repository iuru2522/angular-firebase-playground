import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp,
  setDoc, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { createTestCase, DuplicateTestCaseIdError } from '../src/app/features/test-cases/data-access/create-test-case.ts';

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
let otherQa;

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
      setDoc(doc(db, 'users', 'other-qa'), profile('other-qa', 'qa_tester')),
      setDoc(doc(db, 'users', 'admin'), profile('admin', 'admin')),
      setDoc(doc(db, 'users', 'inactive'), profile('inactive', 'admin', false)),
      setDoc(doc(db, 'bugs', 'shared'), bug),
    ]);
  });
  anonymous = environment.unauthenticatedContext().firestore();
  alice = environment.authenticatedContext('alice', { email: aliceEmail }).firestore();
  bob = environment.authenticatedContext('bob').firestore();
  admin = environment.authenticatedContext('admin').firestore();
  inactive = environment.authenticatedContext('inactive', { email: inactiveEmail }).firestore();
  newcomer = environment.authenticatedContext('newcomer').firestore();
  otherQa = environment.authenticatedContext('other-qa').firestore();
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
  await assertFails(setDoc(doc(admin, 'users', 'alice', 'private', 'nested'), { value: true }));
});

const testCaseContent = {
  title: 'Reset password', description: 'Verify the password reset form.',
  priority: 'medium', testType: 'regression', status: 'Ready',
};
const caseRef = (db, id) => doc(db, 'testCases', id);
const idRef = (db, id) => doc(db, 'testCaseIds', id);
const editor = (uid) => ({ updatedBy: uid, updatedAt: serverTimestamp() });
const newCase = (uid) => ({
  ...testCaseContent, ...editor(uid), createdAt: serverTimestamp(), createdBy: uid,
  isArchived: false, archivedAt: null, archivedBy: null, restoredAt: null, restoredBy: null, purgeAt: null,
});
const createCase = (db, id, uid) => createTestCase(db, idRef(db, id), caseRef(db, id), newCase(uid));
const archive = (uid) => ({ ...editor(uid), isArchived: true, archivedAt: serverTimestamp(), archivedBy: uid });
const restore = (uid) => ({ ...editor(uid), isArchived: false, restoredAt: serverTimestamp(), restoredBy: uid, purgeAt: null });
const queryCases = (db, ...filters) => getDocs(query(collection(db, 'testCases'), ...filters));

test('active QA and administrators share active cases and can only change permitted fields', async () => {
  await assertSucceeds(updateDoc(doc(admin, 'users', 'bob'), { role: 'qa_tester', updatedAt: later }));
  await assertSucceeds(createCase(bob, 'TC-101', 'bob'));
  await assertSucceeds(createCase(admin, 'TC-102', 'admin'));
  assert.equal((await assertSucceeds(getDoc(caseRef(otherQa, 'TC-999')))).exists(), false);
  await assertSucceeds(queryCases(otherQa, where('isArchived', '==', false)));
  await assertFails(queryCases(otherQa));
  await assertFails(getDocs(collection(otherQa, 'testCaseIds')));
  await assertSucceeds(updateDoc(caseRef(otherQa, 'TC-101'), { ...editor('other-qa'), status: 'Passed' }));
  const edited = await assertSucceeds(getDoc(caseRef(admin, 'TC-101')));
  assert.equal(edited.data().status, 'Passed');
  assert.equal(edited.data().createdBy, 'bob');
  assert.equal(edited.data().updatedBy, 'other-qa');
  for (const invalid of [
    { createdBy: 'other-qa' }, { createdAt: now }, { status: 'Unknown' }, { testType: 'unknown' },
    { priority: 'unknown' }, { updatedBy: 'bob' }, { updatedAt: now }, { purgeAt: now }, { history: [] },
  ]) {
    await assertFails(updateDoc(caseRef(otherQa, 'TC-101'), { ...editor('other-qa'), ...invalid }));
  }
  await assertFails(deleteDoc(caseRef(admin, 'TC-101')));
  await assertFails(deleteDoc(idRef(admin, 'TC-101')));
  await assertFails(setDoc(caseRef(bob, 'TC-103'), newCase('bob')));
  await assertFails(setDoc(idRef(bob, 'TC-103'), { reserved: true }));
  for (const [id, invalid] of [['bad-id', {}], ['TC-103', { title: 'x' }], ['TC-104', { createdBy: 'admin' }]]) {
    const batch = writeBatch(bob);
    batch.set(caseRef(bob, id), { ...newCase('bob'), ...invalid });
    batch.set(idRef(bob, id), { reserved: true });
    await assertFails(batch.commit());
  }
});

test('test case creates and edits reject whitespace-only titles and descriptions', async () => {
  const id = 'TC-110';
  await assertSucceeds(createCase(otherQa, id, 'other-qa'));
  for (const field of ['title', 'description']) {
    for (const value of [' \t\n\r\f\v  '.repeat(3), '\u00a0\u2003\u2028\u3000\ufeff'.repeat(3)]) {
      const batch = writeBatch(otherQa);
      batch.set(caseRef(otherQa, 'TC-111'), { ...newCase('other-qa'), [field]: value });
      batch.set(idRef(otherQa, 'TC-111'), { reserved: true });
      await assertFails(batch.commit());
      await assertFails(updateDoc(caseRef(otherQa, id), { ...editor('other-qa'), [field]: value }));
    }
  }
  await assertSucceeds(updateDoc(caseRef(otherQa, id), {
    ...editor('other-qa'),
    title: '  Reset password  ',
    description: 'First step.\nSecond step.',
  }));
});

test('archives are visible and restorable only by their QA creator or an active administrator', async () => {
  const id = 'TC-201';
  await assertSucceeds(createCase(bob, id, 'bob'));
  await assertSucceeds(createCase(otherQa, 'TC-202', 'other-qa'));
  await assertFails(updateDoc(caseRef(otherQa, id), archive('other-qa')));
  await assertFails(updateDoc(caseRef(bob, id), { ...archive('bob'), title: 'Edited during archive' }));
  await assertSucceeds(updateDoc(caseRef(bob, id), archive('bob')));
  await assertSucceeds(updateDoc(caseRef(admin, 'TC-202'), archive('admin')));
  await assertSucceeds(getDoc(caseRef(bob, id)));
  await assertFails(getDoc(caseRef(otherQa, id)));
  await assertFails(queryCases(bob, where('isArchived', '==', true)));
  const own = await assertSucceeds(queryCases(bob, where('isArchived', '==', true), where('createdBy', '==', 'bob')));
  assert.deepEqual(own.docs.map((record) => record.id), [id]);
  const global = await assertSucceeds(queryCases(admin, where('isArchived', '==', true)));
  assert.deepEqual(global.docs.map((record) => record.id).sort(), [id, 'TC-202']);
  assert.equal(global.docs.find((record) => record.id === id).data().createdBy, 'bob');
  await assertFails(updateDoc(caseRef(otherQa, id), restore('other-qa')));
  await assertFails(updateDoc(caseRef(bob, id), { ...editor('bob'), title: 'Editing archived' }));
  await assert.rejects(createCase(otherQa, id, 'other-qa'), /Duplicate test case ID/);
  await assertSucceeds(updateDoc(caseRef(bob, id), restore('bob')));
  await assertSucceeds(updateDoc(caseRef(admin, 'TC-202'), restore('admin')));
  const restored = await assertSucceeds(getDoc(caseRef(otherQa, id)));
  assert.equal(restored.data().isArchived, false);
  assert.equal(restored.data().restoredBy, 'bob');
  assert.equal(restored.data().purgeAt, null);
});

test('clients cannot set archive deadlines or restore expired archived cases', async () => {
  await assertSucceeds(createCase(otherQa, 'TC-211', 'other-qa'));
  await assertFails(updateDoc(caseRef(otherQa, 'TC-211'), { ...archive('other-qa'), purgeAt: now }));
  await environment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(caseRef(context.firestore(), 'TC-211'), {
      isArchived: true, archivedAt: now, archivedBy: 'other-qa',
    });
  });
  await assertFails(updateDoc(caseRef(otherQa, 'TC-211'), restore('other-qa')));
  await assertFails(updateDoc(caseRef(admin, 'TC-211'), restore('admin')));
});

test('signed-out, inactive, non-QA, and unprovisioned accounts cannot access test cases', async () => {
  for (const [db, uid] of [[anonymous, 'anonymous'], [inactive, 'inactive'], [alice, 'alice'],
    [newcomer, 'newcomer'], [environment.authenticatedContext('unprovisioned').firestore(), 'unprovisioned']]) {
    await assertFails(getDoc(caseRef(db, 'TC-101')));
    await assertFails(getDoc(idRef(db, 'TC-101')));
    await assertFails(queryCases(db, where('isArchived', '==', false)));
    await assertFails(updateDoc(caseRef(db, 'TC-101'), { ...editor(uid), status: 'Draft' }));
    const batch = writeBatch(db);
    batch.set(caseRef(db, 'TC-301'), newCase(uid));
    batch.set(idRef(db, 'TC-301'), { reserved: true });
    await assertFails(batch.commit());
  }
});

test('concurrent creates of the same ID allow exactly one transaction to commit', async () => {
  const id = 'TC-401';
  const results = await Promise.allSettled([createCase(bob, id, 'bob'), createCase(otherQa, id, 'other-qa')]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert(results.find((result) => result.status === 'rejected').reason instanceof DuplicateTestCaseIdError);
  const saved = await assertSucceeds(getDoc(caseRef(admin, id)));
  assert.equal(saved.data().createdBy, results[0].status === 'fulfilled' ? 'bob' : 'other-qa');
});
