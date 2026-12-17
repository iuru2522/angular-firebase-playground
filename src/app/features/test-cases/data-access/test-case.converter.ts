import { FirestoreDataConverter, Timestamp, WithFieldValue } from 'firebase/firestore';
import {
  isTestCaseId, TEST_CASE_PRIORITIES, TEST_CASE_STATUSES, TEST_CASE_TYPES, TestCase,
} from '@app/features/test-cases/models/test-case.interface';

function isOption<T extends string>(value: unknown, options: readonly T[]): value is T {
  return options.some((option) => option === value);
}

function timestamp(value: unknown): Timestamp {
  if (value instanceof Timestamp) return value;
  throw new Error('Invalid test-case timestamp.');
}

function date(value: unknown): Date {
  return timestamp(value).toDate();
}

function optionalDate(value: unknown): Date | null {
  return value === null ? null : date(value);
}

function actor(value: unknown): string | null {
  if (value === null || (typeof value === 'string' && value.length)) return value;
  throw new Error('Invalid test-case actor.');
}

export const testCaseConverter: FirestoreDataConverter<TestCase> = {
  toFirestore(record: WithFieldValue<TestCase>) {
    const { id, ...data } = record;
    return data;
  },
  fromFirestore(snapshot, options): TestCase {
    const data = snapshot.data(options);
    const { title, description, testType, priority, status, isArchived } = data;
    if (!isTestCaseId(snapshot.id) || typeof title !== 'string' || title.length < 3 ||
        typeof description !== 'string' || description.length < 10 ||
        !isOption(testType, TEST_CASE_TYPES) || !isOption(priority, TEST_CASE_PRIORITIES) ||
        !isOption(status, TEST_CASE_STATUSES) || typeof isArchived !== 'boolean') {
      throw new Error('Invalid test-case document.');
    }
    return {
      id: snapshot.id, title, description, testType, priority, status, isArchived,
      createdAt: date(data['createdAt']), updatedAt: timestamp(data['updatedAt']),
      createdBy: actor(data['createdBy']), updatedBy: actor(data['updatedBy']),
      archivedAt: optionalDate(data['archivedAt']), archivedBy: actor(data['archivedBy']),
      restoredAt: optionalDate(data['restoredAt']), restoredBy: actor(data['restoredBy']),
      purgeAt: optionalDate(data['purgeAt']),
    };
  },
};
