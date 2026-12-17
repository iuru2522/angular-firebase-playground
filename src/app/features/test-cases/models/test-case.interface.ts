import type { Timestamp } from 'firebase/firestore';

export const TEST_CASE_ID = /^TC-\d+$/;
export const TEST_CASE_STATUSES = ['Draft', 'Ready', 'In Progress', 'Passed', 'Failed', 'Blocked', 'Skipped'] as const;
export const TEST_CASE_TYPES = ['unit', 'integration', 'system', 'acceptance', 'regression', 'smoke'] as const;
export const TEST_CASE_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type TestCaseStatus = typeof TEST_CASE_STATUSES[number];

export interface TestCaseInput {
  title: string;
  description: string;
  testType: typeof TEST_CASE_TYPES[number];
  priority: typeof TEST_CASE_PRIORITIES[number];
  status: TestCaseStatus;
}

export interface TestCase extends TestCaseInput {
  id: string;
  createdAt: Date;
  updatedAt: Timestamp;
  createdBy: string | null;
  updatedBy: string | null;
  isArchived: boolean;
  archivedAt: Date | null;
  archivedBy: string | null;
  restoredAt: Date | null;
  restoredBy: string | null;
  purgeAt: Date | null;
}

export function isTestCaseId(id: string): boolean {
  return id.length <= 100 && TEST_CASE_ID.test(id);
}
