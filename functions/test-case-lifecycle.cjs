const { createHash } = require('node:crypto');
const { Timestamp } = require('firebase-admin/firestore');

const archiveRetentionSeconds = 90 * 24 * 60 * 60;
const batchSize = 200;
const actorFields = ['createdBy', 'updatedBy', 'archivedBy', 'restoredBy'];

async function ensureArchiveDeadline(db, ref) {
  return db.runTransaction(async (transaction) => {
    const record = (await transaction.get(ref)).data();
    if (!record?.isArchived || !(record.archivedAt instanceof Timestamp)) return false;

    const deadline = new Timestamp(
      record.archivedAt.seconds + archiveRetentionSeconds,
      record.archivedAt.nanoseconds,
    );
    if (record.purgeAt instanceof Timestamp && deadline.isEqual(record.purgeAt)) return false;
    transaction.update(ref, { purgeAt: deadline });
    return true;
  });
}

async function recoverArchiveDeadlines(db) {
  const query = db.collection('testCases').where('isArchived', '==', true).where('purgeAt', '==', null);
  const page = await query.limit(batchSize).get();
  let repaired = 0;
  for (const doc of page.docs) {
    if (await ensureArchiveDeadline(db, doc.ref)) repaired++;
  }
  return { scanned: page.size, repaired };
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
