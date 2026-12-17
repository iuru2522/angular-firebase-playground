import { FirebaseError } from 'firebase/app';
import { getDocFromServer, runTransaction } from 'firebase/firestore';
import type { DocumentData, DocumentReference, Firestore, WithFieldValue } from 'firebase/firestore';
import type { TestCase } from '@app/features/test-cases/models/test-case.interface';

export class DuplicateTestCaseIdError extends Error {}

export async function createTestCase(
  db: Firestore,
  reservation: DocumentReference<DocumentData>,
  record: DocumentReference<TestCase>,
  data: WithFieldValue<TestCase>,
): Promise<void> {
  try {
    await runTransaction(db, async (transaction) => {
      if ((await transaction.get(reservation)).exists()) throw new DuplicateTestCaseIdError('Duplicate test case ID');
      transaction.set(record, data);
      transaction.set(reservation, { reserved: true });
    });
  } catch (error) {
    // A concurrent winner can make the commit fail its create-only rules before Firestore retries.
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      const existing = await getDocFromServer(reservation).catch(() => null);
      if (existing?.exists()) throw new DuplicateTestCaseIdError('Duplicate test case ID');
    }
    throw error;
  }
}
