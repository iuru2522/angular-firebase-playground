import { inject, Injectable, signal } from '@angular/core';
import { User } from '@app/core/auth/models/user.interface';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { UserRepository } from '@app/core/auth/data-access/user.repository';

@Injectable({ providedIn: 'root' })
export class AdminUsersStore {
  private readonly repository = inject(UserRepository);
  readonly users = signal<User[]>([]);

  async load(): Promise<void> {
    this.users.set(await this.repository.getAll());
  }

  async updateRole(id: string, role: UserRole): Promise<void> {
    await this.repository.updateRole(id, role);
    this.users.update((users) => users.map((user) => user.id === id
      ? { ...user, role, updatedAt: new Date() }
      : user));
  }

  async updateStatus(id: string, isActive: boolean): Promise<void> {
    await this.repository.updateStatus(id, isActive);
    this.users.update((users) => users.map((user) => user.id === id
      ? { ...user, isActive, updatedAt: new Date() }
      : user));
  }
}
