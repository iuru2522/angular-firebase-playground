import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, TemplateRef } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { User, UserRole, USER_ROLE_DESCRIPTIONS, USER_ROLE_LABELS } from '@app/models';
import { UserService } from '@app/core/auth/state/user.service';
import { AdminUsersStore } from '@app/features/admin/state/admin-users.store';
import { AccountStatusFilter, AdminDirectoryFiltersComponent } from '@app/features/admin/ui/admin-directory-filters.component';
import { AdminRoleOverviewComponent } from '@app/features/admin/ui/admin-role-overview.component';

type AccountChange =
  | { kind: 'role'; user: User; role: UserRole }
  | { kind: 'status'; user: User; active: boolean };

interface RowFeedback {
  kind: 'pending' | 'success' | 'error';
  message: string;
}

@Component({
  selector: 'app-admin-users-table',
  templateUrl: './admin-users-table.component.html',
  styleUrls: ['../../ui/admin-shell.css', './admin-users-table.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatSelectModule, MatDialogModule, AdminDirectoryFiltersComponent, AdminRoleOverviewComponent],
})
export class AdminUsersTableComponent {
  private readonly userService = inject(UserService);
  private readonly store = inject(AdminUsersStore);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly currentUser = toSignal(this.userService.getCurrentUser());
  private readonly drafts = signal<ReadonlyMap<string, UserRole>>(new Map());

  protected readonly search = signal('');
  protected readonly status = signal<AccountStatusFilter>('all');
  protected readonly directoryState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly feedback = signal<ReadonlyMap<string, RowFeedback>>(new Map());
  protected readonly filters: readonly AccountStatusFilter[] = ['all', 'active', 'inactive'];
  protected readonly roles = Object.values(UserRole);
  protected readonly roleLabels = USER_ROLE_LABELS;
  protected readonly roleDescriptions = USER_ROLE_DESCRIPTIONS;
  protected readonly visibleUsers = computed(() => {
    const query = this.search().trim().toLowerCase();
    const status = this.status();
    return this.store.users().filter((user) =>
      (status === 'all' || !!user.isActive === (status === 'active')) &&
      [user.displayName, user.email].some((value) => value?.toLowerCase().includes(query)),
    );
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.directoryState.set('loading');
    try {
      await this.store.load();
      this.directoryState.set('ready');
    } catch {
      this.directoryState.set('error');
    }
  }

  protected isSelf(user: User): boolean {
    return this.currentUser()?.id === user.id;
  }

  protected canEditRole(user: User): boolean {
    return this.currentUser()?.role === UserRole.ADMIN && !this.isSelf(user);
  }

  protected canEditStatus(): boolean {
    return this.currentUser()?.role === UserRole.ADMIN;
  }

  protected roleDraft(user: User): UserRole {
    return this.drafts().get(user.id) ?? user.role;
  }

  protected roleLabel(role: UserRole): string {
    return this.roleLabels[role];
  }

  protected selectRole(user: User, value: string): void {
    const role = this.roles.find((option) => option === value);
    if (role) this.drafts.update((drafts) => new Map(drafts).set(user.id, role));
  }

  protected confirmRole(template: TemplateRef<{ $implicit: AccountChange }>, user: User): void {
    const role = this.roleDraft(user);
    if (role !== user.role) this.confirm(template, { kind: 'role', user, role });
  }

  protected confirmStatus(template: TemplateRef<{ $implicit: AccountChange }>, user: User): void {
    this.confirm(template, { kind: 'status', user, active: !user.isActive });
  }

  private confirm(template: TemplateRef<{ $implicit: AccountChange }>, change: AccountChange): void {
    const id = 'confirm-account-change';
    if (this.dialog.getDialogById(id) || !this.canApply(change)) return;

    this.dialog.open<{ $implicit: AccountChange }, AccountChange, boolean>(template, {
      id,
      data: change,
      width: '28rem',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((confirmed) => {
      if (confirmed) void this.apply(change);
    });
  }

  private canApply(change: AccountChange): boolean {
    return this.feedback().get(change.user.id)?.kind !== 'pending' &&
      (change.kind === 'role' ? this.canEditRole(change.user) : this.canEditStatus());
  }

  private async apply(change: AccountChange): Promise<void> {
    if (!this.canApply(change)) return;
    const { id } = change.user;
    const subject = change.kind === 'role' ? 'role' : 'account status';
    this.setFeedback(id, { kind: 'pending', message: 'Updating ' + subject + '...' });
    try {
      if (change.kind === 'role') await this.store.updateRole(id, change.role);
      else await this.store.updateStatus(id, change.active);
      this.setFeedback(id, {
        kind: 'success',
        message: change.kind === 'role' ? 'Role updated to ' + this.roleLabels[change.role] + '.'
          : change.active ? 'Account reactivated.' : 'Account deactivated.',
      });
    } catch {
      this.setFeedback(id, { kind: 'error', message: 'Could not update ' + subject + '. Try again.' });
    }
  }

  private setFeedback(id: string, feedback: RowFeedback): void {
    this.feedback.update((rows) => new Map(rows).set(id, feedback));
  }
}
