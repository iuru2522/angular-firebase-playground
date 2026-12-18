const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const functions = require('firebase-functions/v1');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { logger } = require('firebase-functions');
const {
  ensureArchiveDeadline, recoverArchiveDeadlines, clearTestCaseAttribution, oldestOverdueArchive,
} = require('./test-case-lifecycle.cjs');

initializeApp();
const db = getFirestore();

exports.setTestCaseArchiveDeadline = functions.runWith({ failurePolicy: true })
  .firestore.document('testCases/{id}').onUpdate(async (change) => {
    const before = change.before.data();
    const after = change.after.data();
    if (!after.isArchived || before.isArchived) return;
    try {
      await ensureArchiveDeadline(db, change.after.ref);
    } catch (error) {
      logger.error('Could not set test case archive deadline', { testCaseId: change.after.id, error });
      throw error;
    }
  });

exports.clearDeletedTestCaseAccount = functions.runWith({ failurePolicy: true, timeoutSeconds: 540 })
  .auth.user().onDelete(async (user, context) => {
    try {
      const changed = await clearTestCaseAttribution(db, user.uid);
      logger.info('Cleared deleted account test-case attribution', { eventId: context.eventId, changed });
    } catch (error) {
      logger.error('Test-case account cleanup failed', { eventId: context.eventId, code: error.code });
      throw error;
    }
  });

exports.monitorTestCaseRetention = onSchedule({
  schedule: 'every 30 minutes',
  retryCount: 3,
  minBackoffSeconds: 60,
  maxBackoffSeconds: 300,
  timeoutSeconds: 300,
}, async () => {
  const { scanned, repaired } = await recoverArchiveDeadlines(db);
  if (scanned) logger.info('Reconciled missing test case archive deadlines', { scanned, repaired });
  if (scanned !== repaired) logger.error('Some archived test cases still need a valid deadline', { scanned, repaired });

  const oldest = await oldestOverdueArchive(db, 24 * 60 * 60 * 1000);
  if (oldest) logger.error('Firestore test case TTL deletion is overdue', { expiredAt: oldest.toDate().toISOString() });
});
