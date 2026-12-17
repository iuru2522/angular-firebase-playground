import { of } from 'rxjs';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { User } from '@app/core/auth/models/user.interface';
import {
  DuplicateTestCaseIdError, TestCaseRepository,
} from '@app/features/test-cases/data-access/test-case.repository';
import { TestCase, TestCaseInput } from '@app/features/test-cases/models/test-case.interface';

const timestamp = new Date(0);
export const qaUser: User = {
  id: 'qa', role: UserRole.QA_TESTER, isActive: true, displayName: 'QA Tester', email: 'qa@example.test',
  createdAt: timestamp, updatedAt: timestamp,
};

export function stubTestCaseUsers(user: User | null = qaUser) {
  return {
    getCurrentUser: () => of(user),
    hasAnyRole: (roles: UserRole[]) => of(!!user && roles.includes(user.role)),
  };
}

export function testCaseFixture(id: string, title: string, overrides: Partial<TestCase> = {}): TestCase {
  return {
    id, title, status: 'Ready', description: 'Verify the expected result.', testType: 'regression', priority: 'medium',
    createdAt: timestamp, updatedAt: timestamp, createdBy: qaUser.id, updatedBy: qaUser.id,
    isArchived: false, archivedAt: null, archivedBy: null, restoredAt: null, restoredBy: null, purgeAt: null,
    ...overrides,
  };
}

export function stubTestCaseRepository() {
  const records = new Map<string, TestCase>();
  const repository = {
    async list(archived: boolean, viewer: User) {
      return [...records.values()].filter((record) =>
        record.isArchived === archived && (!archived || viewer.role === UserRole.ADMIN || record.createdBy === viewer.id));
    },
    async getById(id: string) {
      return records.get(id) ?? null;
    },
    async create(id: string, input: TestCaseInput, uid: string) {
      if (records.has(id)) throw new DuplicateTestCaseIdError();
      records.set(id, testCaseFixture(id, input.title, { ...input, createdBy: uid }));
    },
    async update(id: string, input: TestCaseInput, uid: string) {
      const record = records.get(id);
      if (!record) throw new Error('Missing fixture');
      records.set(id, { ...record, ...input, updatedBy: uid });
    },
    async setArchived(id: string, archived: boolean) {
      const record = records.get(id);
      if (!record) throw new Error('Missing fixture');
      records.set(id, { ...record, isArchived: archived });
    },
  } satisfies Pick<TestCaseRepository, 'list' | 'getById' | 'create' | 'update' | 'setArchived'>;
  return { records, repository };
}
