import { DatePipe, NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, TemplateRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { User } from '@app/core/auth/models/user.interface';
import { TestCase } from '@app/features/test-cases/models/test-case.interface';
import { canManageArchive, TestCaseService } from '@app/features/test-cases/state/test-case.service';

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
  protected readonly archived = inject(ActivatedRoute).snapshot.data['archived'] === true;
  protected readonly testCases = signal<TestCase[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly viewer = signal<User | null>(null);
  protected readonly adminRole = UserRole.ADMIN;
  protected readonly pending = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly feedback = signal(inject(Router).currentNavigation()?.extras.state?.['testCaseFeedback'] as string | undefined);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.actionError.set(null);
    try {
      const { records, viewer } = await this.service.list(this.archived);
      this.testCases.set(records);
      this.viewer.set(viewer);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected canArchive(record: TestCase): boolean {
    const viewer = this.viewer();
    return !!viewer && canManageArchive(record, viewer);
  }

  protected confirmArchive(template: TemplateRef<{ $implicit: TestCase }>, testCase: TestCase): void {
    if (this.pending() || !this.canArchive(testCase)) return;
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
    this.pending.set(true);
    this.feedback.set(undefined);
    this.actionError.set(null);
    try {
      await this.service.setArchived(testCase.id, !testCase.isArchived);
      this.testCases.update((records) => records.filter((record) => record.id !== testCase.id));
      this.feedback.set(testCase.isArchived ? 'Test case restored.' : 'Test case archived.');
    } catch {
      this.actionError.set(testCase.isArchived
        ? 'Could not restore this test case. Refresh the list and try again.'
        : 'Could not archive this test case. Refresh the list and try again.');
    } finally {
      this.pending.set(false);
    }
  }
}
