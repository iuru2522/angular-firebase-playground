const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { setTimeout: delay } = require('node:timers/promises');
const { after, before, test } = require('node:test');
const { assertFails, initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, getDoc, serverTimestamp, updateDoc } = require('firebase/firestore');
const requireAdmin = createRequire(require.resolve('../functions/package.json'));
const { deleteApp, initializeApp } = requireAdmin('firebase-admin/app');
const { getAuth } = requireAdmin('firebase-admin/auth');
const { getFirestore, Timestamp } = requireAdmin('firebase-admin/firestore');
const {
  ensureArchiveDeadline, recoverArchiveDeadlines, clearTestCaseAttribution, oldestOverdueArchive,
} = require('../functions/test-case-lifecycle.cjs');

const projectId = 'demo-angular-firebase-playground';
assert(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
  'Run lifecycle tests with the Functions, Auth, and Firestore emulators.');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const cases = db.collection('testCases');
const days = (n) => n * 24 * 60 * 60;

async function eventually(verify) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      await verify();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(250);
    }
  }
}

let environment;
before(async () => {
  environment = await initializeTestEnvironment({ projectId });
  await environment.clearFirestore();
});
after(async () => {
  await environment?.cleanup();
  await deleteApp(app);
});

test('archive trigger sets a 90-day deadline, restore clears it, and rearchive renews it', async () => {
  const ref = cases.doc('TC-501');
  const archiveTime = Timestamp.now();
  const expected = (time) => new Timestamp(time.seconds + days(90), time.nanoseconds);
  await ref.set({ isArchived: false, purgeAt: null });
  await ref.update({ isArchived: true, archivedAt: archiveTime });
  await eventually(async () => assert(expected(archiveTime).isEqual((await ref.get()).get('purgeAt'))));

  await ref.update({ isArchived: false, purgeAt: null });
  assert.equal(await ensureArchiveDeadline(db, ref), 'unchanged');
  assert.equal((await ref.get()).get('purgeAt'), null);

  const rearchiveTime = new Timestamp(archiveTime.seconds + days(2), archiveTime.nanoseconds);
  await ref.update({ isArchived: true, archivedAt: rearchiveTime });
  await eventually(async () => assert(expected(rearchiveTime).isEqual((await ref.get()).get('purgeAt'))));
  assert.equal(await ensureArchiveDeadline(db, ref), 'unchanged');
});

test('retention reconciliation backfills existing archives and detects overdue TTL deletions', async () => {
  const archivedAt = new Timestamp(Timestamp.now().seconds - days(93), 0);
  const legacy = cases.doc('TC-502');
  const missingField = cases.doc('TC-503');
  await legacy.set({ isArchived: true, archivedAt, purgeAt: null });
  await missingField.set({ isArchived: true, archivedAt });
  const { repaired, invalid } = await recoverArchiveDeadlines(db);
  assert.equal(repaired, 2);
  assert.equal(invalid, 0);
  const deadline = (await legacy.get()).get('purgeAt');
  assert.equal(deadline.seconds, archivedAt.seconds + days(90));
  assert((await missingField.get()).get('purgeAt').isEqual(deadline));
  assert((await oldestOverdueArchive(db, days(1) * 1000)).seconds <= deadline.seconds);
  assert.equal((await recoverArchiveDeadlines(db)).repaired, 0);
});

test('retention reconciliation does not flag a case restored after the archive page was read', async () => {
  const uid = 'restoring-qa';
  const record = cases.doc('TC-504');
  await db.collection('users').doc(uid).set({ isActive: true, role: 'qa_tester' });
  await record.set({ isArchived: true, archivedAt: Timestamp.now(), createdBy: uid, purgeAt: null });
  const client = environment.authenticatedContext(uid).firestore();
  let restored = false;
  const dbWithConcurrentRestore = {
    collection: db.collection.bind(db),
    doc: db.doc.bind(db),
    async runTransaction(update) {
      if (!restored) {
        // The monitor has listed the archive but has not read its current state in the transaction yet.
        await updateDoc(doc(client, 'testCases', record.id), {
          isArchived: false,
          restoredAt: serverTimestamp(),
          restoredBy: uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
          purgeAt: null,
        });
        restored = true;
      }
      return db.runTransaction(update);
    },
  };

  const result = await recoverArchiveDeadlines(dbWithConcurrentRestore);
  assert.equal(restored, true);
  assert.equal(result.repaired, 0);
  assert.equal(result.invalid, 0);
  const current = await record.get();
  assert.equal(current.get('isArchived'), false);
  assert.equal(current.get('purgeAt'), null);
});

test('retention reconciliation resumes past a full page of invalid archives', async () => {
  const batch = db.batch();
  for (let i = 2000; i < 2200; i++) {
    batch.set(cases.doc(`TC-${i}`), { isArchived: true, archivedAt: null, purgeAt: null });
  }
  const archivedAt = Timestamp.now();
  const valid = cases.doc('TC-9000');
  batch.set(valid, { isArchived: true, archivedAt });
  await batch.commit();

  assert.deepEqual(await recoverArchiveDeadlines(db), { scanned: 200, repaired: 0, invalid: 200 });
  assert.equal((await valid.get()).get('purgeAt'), undefined);
  // The cursor remains usable if TTL or an operator deletes its anchor before the next run.
  await cases.doc('TC-2199').delete();
  const higherId = cases.doc('TC-9001');
  await higherId.set({ isArchived: true, archivedAt });

  const second = await recoverArchiveDeadlines(db);
  assert.equal(second.repaired, 1);
  assert.equal(second.invalid, 0);
  assert.equal((await valid.get()).get('purgeAt').seconds, archivedAt.seconds + days(90));
  assert.equal((await higherId.get()).get('purgeAt'), undefined);

  // The next sweep starts at the beginning and includes IDs added during the previous one.
  assert.equal((await recoverArchiveDeadlines(db)).invalid, 199);
  assert.equal((await recoverArchiveDeadlines(db)).repaired, 1);
  assert.equal((await higherId.get()).get('purgeAt').seconds, archivedAt.seconds + days(90));
});

test('permanent Auth deletion clears attribution beyond 500 records and safely retries', async () => {
  const uid = 'deleted-lifecycle-qa';
  const auth = getAuth(app);
  await auth.createUser({ uid });
  await db.collection('users').doc(uid).set({ isActive: true, role: 'qa_tester' });

  const content = {
    title: 'Shared test case', description: 'Keep this content after account deletion.',
    isArchived: false, createdBy: uid, updatedBy: 'another-qa', archivedBy: uid, restoredBy: uid,
  };
  for (let offset = 0; offset < 501; offset += 200) {
    const batch = db.batch();
    for (let i = offset; i < Math.min(offset + 200, 501); i++) {
      batch.set(cases.doc(`TC-${1000 + i}`), { ...content, updatedBy: i === 500 ? uid : 'another-qa' });
    }
    await batch.commit();
  }

  await auth.deleteUser(uid);
  const marker = db.collection('deletedTestCaseAccounts').doc(createHash('sha256').update(uid).digest('hex'));
  await eventually(async () => {
    assert((await marker.get()).exists);
    for (const field of ['createdBy', 'updatedBy', 'archivedBy', 'restoredBy']) {
      assert((await cases.where(field, '==', uid).limit(1).get()).empty);
    }
  });
  assert.equal(await clearTestCaseAttribution(db, uid), 0);
  const kept = await cases.where('title', '==', content.title).get();
  assert.equal(kept.size, 501);
  for (const snapshot of kept.docs) {
    assert.deepEqual(snapshot.data(), {
      ...content, createdBy: null, archivedBy: null, restoredBy: null,
      updatedBy: snapshot.id === 'TC-1500' ? null : 'another-qa',
    });
  }

  const staleAuth = environment.authenticatedContext(uid).firestore();
  await assertFails(getDoc(doc(staleAuth, 'testCases', 'TC-1000')));
});
