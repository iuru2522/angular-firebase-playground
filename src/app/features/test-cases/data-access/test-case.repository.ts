import { inject, Injectable } from '@angular/core';
import {
  collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, serverTimestamp, where,
} from 'firebase/firestore';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { User } from '@app/core/auth/models/user.interface';
import { FirebaseInitService } from '@app/core/firebase/firebase-init.service';
import { isTestCaseId, TestCase, TestCaseInput } from '@app/features/test-cases/models/test-case.interface';
import { testCaseConverter } from './test-case.converter';
import { createTestCase } from './create-test-case';

export { DuplicateTestCaseIdError } from './create-test-case';
export class MissingTestCaseError extends Error {}
export class TestCaseStateChangedError extends Error {}
export class TestCaseEditConflictError extends Error {}

@Injectable({ providedIn: 'root' })
export class TestCaseRepository {
  private readonly db = inject(FirebaseInitService).firestore;
  private readonly cases = collection(this.db, 'testCases').withConverter(testCaseConverter);
  private readonly ids = collection(this.db, 'testCaseIds');

  async list(archived: boolean, viewer: User): Promise<TestCase[]> {
    const constraints = [where('isArchived', '==', archived)];
    if (archived && viewer.role !== UserRole.ADMIN) constraints.push(where('createdBy', '==', viewer.id));
    const snapshot = await getDocsFromServer(query(this.cases, ...constraints));
    return snapshot.docs.map((record) => record.data())
      .sort((a, b) => b.updatedAt.toMillis() - a.updatedAt.toMillis() || a.id.localeCompare(b.id));
  }

  async getById(id: string): Promise<TestCase | null> {
    if (!isTestCaseId(id)) return null;
    const snapshot = await getDocFromServer(doc(this.cases, id));
    return snapshot.exists() ? snapshot.data() : null;
  }

  async create(id: string, input: TestCaseInput, uid: string): Promise<void> {
    if (!isTestCaseId(id)) throw new Error('Invalid test case ID.');
    // The reservation reveals only ID availability, even for a private archive.
    await createTestCase(this.db, doc(this.ids, id), doc(this.cases, id), {
      id, ...input, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      createdBy: uid, updatedBy: uid, isArchived: false, archivedAt: null, archivedBy: null,
      restoredAt: null, restoredBy: null, purgeAt: null,
    });
  }

  async update(id: string, input: TestCaseInput, expectedUpdatedAt: TestCase['updatedAt'], uid: string): Promise<void> {
    const record = doc(this.cases, id);
    await runTransaction(this.db, async (transaction) => {
      const snapshot = await transaction.get(record);
      if (!snapshot.exists()) throw new MissingTestCaseError();
      const current = snapshot.data();
      if (current.isArchived) throw new TestCaseStateChangedError();
      if (!current.updatedAt.isEqual(expectedUpdatedAt)) throw new TestCaseEditConflictError();
      transaction.update(record, { ...input, updatedAt: serverTimestamp(), updatedBy: uid });
    });
  }

  async setArchived(id: string, archived: boolean, uid: string): Promise<void> {
    const record = doc(this.cases, id);
    await runTransaction(this.db, async (transaction) => {
      const snapshot = await transaction.get(record);
      if (!snapshot.exists()) throw new MissingTestCaseError();
      if (snapshot.data().isArchived === archived) throw new TestCaseStateChangedError();
      const attribution = archived
        ? { archivedAt: serverTimestamp(), archivedBy: uid }
        : { restoredAt: serverTimestamp(), restoredBy: uid, purgeAt: null };
      transaction.update(record, {
        ...attribution, isArchived: archived, updatedAt: serverTimestamp(), updatedBy: uid,
      });
    });
  }
}
