import { DatePipe, NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, NgZone, signal, TemplateRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { User } from '@app/core/auth/models/user.interface';
import { TestCase } from '@app/features/test-cases/models/test-case.interface';
import { canManageArchive, TestCaseService } from '@app/features/test-cases/state/test-case.service';

const archiveRetentionMs = 90 * 24 * 60 * 60 * 1000;
const maxTimeoutMs = 2_147_483_647;

function restoreDeadline(record: TestCase): number | undefined {
  // Firestore rules use archivedAt, which is available before the backend fills purgeAt.
  if (record.archivedAt) return record.archivedAt.getTime() + archiveRetentionMs;
  return undefined;
}

@Component({
  selector: 'app-test-cases',
  imports: [DatePipe, NgTemplateOutlet, TitleCasePipe, MatButtonModule, MatDialogModule, MatMenuModule, RouterLink],
  templateUrl: './test-cases.component.html',
  styleUrls: ['./test-case-shell.css', './test-cases.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestCasesComponent {
  private readonly service = inject(TestCaseService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly now = signal(Date.now());
  private expiryTimer?: ReturnType<typeof setTimeout>;
  protected readonly archived = inject(ActivatedRoute).snapshot.data['archived'] === true;
  protected readonly testCases = signal<TestCase[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly viewer = signal<User | null>(null);
  protected readonly adminRole = UserRole.ADMIN;
  protected readonly pending = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly feedback = signal(inject(Router).currentNavigation()?.extras.state?.['testCaseFeedback'] as string | undefined);

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.expiryTimer));
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.actionError.set(null);
    try {
      const { records, viewer } = await this.service.list(this.archived);
      this.testCases.set(records);
      this.viewer.set(viewer);
      this.scheduleArchiveExpiry();
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected canArchive(record: TestCase): boolean {
    const viewer = this.viewer();
    return !!viewer && canManageArchive(record, viewer);
  }

  protected restoreUnavailableReason(record: TestCase): string | null {
    if (!record.isArchived) return null;
    const deadline = restoreDeadline(record);
    if (deadline === undefined) return 'Restore unavailable';
    return this.now() >= deadline ? 'Restore period expired' : null;
  }

  protected confirmArchive(template: TemplateRef<{ $implicit: TestCase }>, testCase: TestCase): void {
    this.now.set(Date.now());
    if (this.pending() || !this.canArchive(testCase) || this.restoreUnavailableReason(testCase)) return;
    const dialog = this.dialog.open<{ $implicit: TestCase }, TestCase, boolean>(template, {
      data: testCase,
      width: '28rem',
    });
    dialog.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((confirmed) => {
      if (confirmed) void this.changeArchive(testCase);
    });
  }

  private async changeArchive(testCase: TestCase): Promise<void> {
    if (this.pending()) return;
    this.now.set(Date.now());
    const unavailable = this.restoreUnavailableReason(testCase);
    if (unavailable) {
      this.actionError.set(unavailable);
      return;
    }
    this.pending.set(true);
    this.feedback.set(undefined);
    this.actionError.set(null);
    try {
      await this.service.setArchived(testCase.id, !testCase.isArchived);
      this.testCases.update((records) => records.filter((record) => record.id !== testCase.id));
      this.scheduleArchiveExpiry();
      this.feedback.set(testCase.isArchived ? 'Test case restored.' : 'Test case archived.');
    } catch {
      this.now.set(Date.now());
      this.actionError.set(this.restoreUnavailableReason(testCase) ?? (testCase.isArchived
        ? 'Could not restore this test case. Refresh the list and try again.'
        : 'Could not archive this test case. Refresh the list and try again.'));
    } finally {
      this.pending.set(false);
    }
  }

  private scheduleArchiveExpiry(): void {
    if (!this.archived || this.destroyRef.destroyed) return;
    clearTimeout(this.expiryTimer);

    const now = Date.now();
    this.now.set(now);
    let nextDeadline = Infinity;
    for (const record of this.testCases()) {
      const deadline = restoreDeadline(record);
      if (deadline !== undefined && deadline > now) nextDeadline = Math.min(nextDeadline, deadline);
    }
    if (Number.isFinite(nextDeadline)) {
      this.zone.runOutsideAngular(() => {
        this.expiryTimer = setTimeout(() => this.scheduleArchiveExpiry(), Math.min(nextDeadline - now, maxTimeoutMs));
      });
    }
  }
}
