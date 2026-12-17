import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { User } from '@app/core/auth/models/user.interface';
import { UserService } from '@app/core/auth/state/user.service';
import { TestCaseRepository } from '@app/features/test-cases/data-access/test-case.repository';
import { TestCase, TestCaseInput } from '@app/features/test-cases/models/test-case.interface';

export function canManageArchive(record: TestCase, viewer: User): boolean {
  return viewer.role === UserRole.ADMIN || record.createdBy === viewer.id;
}

@Injectable({ providedIn: 'root' })
export class TestCaseService {
  private readonly repository = inject(TestCaseRepository);
  private readonly users = inject(UserService);

  private async viewer(): Promise<User> {
    const user = await firstValueFrom(this.users.getCurrentUser());
    if (!user?.isActive || (user.role !== UserRole.ADMIN && user.role !== UserRole.QA_TESTER)) {
      throw new Error('Test case access requires an active QA or administrator account.');
    }
    return user;
  }

  async list(archived: boolean): Promise<{ records: TestCase[]; viewer: User }> {
    const viewer = await this.viewer();
    return { records: await this.repository.list(archived, viewer), viewer };
  }

  getById(id: string): Promise<TestCase | null> {
    return this.repository.getById(id);
  }

  async create(id: string, input: TestCaseInput): Promise<void> {
    await this.repository.create(id, input, (await this.viewer()).id);
  }

  async update(id: string, input: TestCaseInput, expectedUpdatedAt: TestCase['updatedAt']): Promise<void> {
    await this.repository.update(id, input, expectedUpdatedAt, (await this.viewer()).id);
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    await this.repository.setArchived(id, archived, (await this.viewer()).id);
  }
}
