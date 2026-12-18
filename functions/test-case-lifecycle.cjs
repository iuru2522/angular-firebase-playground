const { createHash } = require('node:crypto');
const { FieldPath, Timestamp } = require('firebase-admin/firestore');

const archiveRetentionSeconds = 90 * 24 * 60 * 60;
const batchSize = 200;
const actorFields = ['createdBy', 'updatedBy', 'archivedBy', 'restoredBy'];

async function ensureArchiveDeadline(db, ref) {
  return db.runTransaction(async (transaction) => {
    const record = (await transaction.get(ref)).data();
    if (record?.isArchived !== true) return 'unchanged';
    if (!(record.archivedAt instanceof Timestamp)) return 'invalid';

    const deadline = new Timestamp(
      record.archivedAt.seconds + archiveRetentionSeconds,
      record.archivedAt.nanoseconds,
    );
    if (record.purgeAt instanceof Timestamp && deadline.isEqual(record.purgeAt)) return 'unchanged';
    transaction.update(ref, { purgeAt: deadline });
    return 'repaired';
  });
}

async function recoverArchiveDeadlines(db) {
  const cursorRef = db.doc('maintenance/testCaseRetention');
  const checkpoint = await cursorRef.get();
  const lastId = checkpoint.get('lastId');
  const archives = db.collection('testCases').where('isArchived', '==', true);
  const documentId = FieldPath.documentId();
  const endId = checkpoint.get('endId')
    ?? (await archives.orderBy(documentId, 'desc').limit(1).get()).docs[0]?.id;
  if (!endId) return { scanned: 0, repaired: 0, invalid: 0 };

  // A fixed upper bound lets the scan wrap even while higher IDs are being added.
  const ordered = archives.orderBy(documentId).endAt(endId);
  const query = lastId ? ordered.startAfter(lastId) : ordered;
  const page = await query.limit(batchSize).get();
  let repaired = 0;
  let invalid = 0;
  for (const doc of page.docs) {
    if (doc.get('purgeAt') instanceof Timestamp) continue;
    const result = await ensureArchiveDeadline(db, doc.ref);
    if (result === 'repaired') repaired++;
    if (result === 'invalid') invalid++;
  }

  const finalId = page.docs.at(-1)?.id;
  const hasNextPage = page.size === batchSize && finalId !== endId;
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(cursorRef);
    // A retry or overlapping run must not overwrite progress made since this page was read.
    if (current.exists !== checkpoint.exists ||
        (current.exists && !current.updateTime.isEqual(checkpoint.updateTime))) return;
    transaction.set(cursorRef, hasNextPage ? { lastId: finalId, endId } : { lastId: null, endId: null });
  });
  return { scanned: page.size, repaired, invalid };
}

async function clearTestCaseAttribution(db, uid) {
  // Prevent cached credentials from writing this UID back while cleanup is in progress.
  const uidHash = createHash('sha256').update(uid).digest('hex');
  await db.collection('deletedTestCaseAccounts').doc(uidHash).set({ revoked: true });

  let changed = 0;
  for (const field of actorFields) {
    const matches = db.collection('testCases').where(field, '==', uid).limit(batchSize);
    let count;
    do {
      count = await db.runTransaction(async (transaction) => {
        const page = await transaction.get(matches);
        for (const doc of page.docs) {
          const record = doc.data();
          const cleared = Object.fromEntries(
            actorFields.filter((key) => record[key] === uid).map((key) => [key, null]),
          );
          transaction.update(doc.ref, cleared);
        }
        return page.size;
      });
      changed += count;
    } while (count === batchSize);
  }
  return changed;
}

async function oldestOverdueArchive(db, graceMilliseconds) {
  const cutoff = Timestamp.fromMillis(Date.now() - graceMilliseconds);
  const overdue = await db.collection('testCases').where('purgeAt', '<=', cutoff).orderBy('purgeAt').limit(1).get();
  return overdue.docs[0]?.get('purgeAt') ?? null;
}

module.exports = { ensureArchiveDeadline, recoverArchiveDeadlines, clearTestCaseAttribution, oldestOverdueArchive };
