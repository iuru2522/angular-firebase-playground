import { DatePipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TestCaseService } from '@app/features/test-cases/state/test-case.service';
import { TestCase } from '@app/features/test-cases/models/test-case.interface';

@Component({
  selector: 'app-test-case-details',
  imports: [DatePipe, TitleCasePipe, MatButtonModule, RouterLink],
  styleUrls: ['./test-case-shell.css'],
  template: `
    <section class="test-page">
      @let result = state();
      @if (result.status === 'loading') {
        <p class="test-panel" role="status">Loading test case…</p>
      } @else if (result.status === 'error') {
        <div class="test-panel">
          <h1 role="alert">Could not load this test case</h1>
          <button mat-stroked-button type="button" (click)="load()">Try again</button>
          <a mat-button routerLink="/test-cases">Back to test cases</a>
        </div>
      } @else if (result.status === 'ready') {
        @let record = result.record;
        <header class="test-header">
          <div><p>Test Cases / {{ record.id }}</p><h1>{{ record.title }}</h1></div>
          <div class="test-actions">
            @if (record.isArchived) {
              <a mat-stroked-button routerLink="/test-cases/archive">Back to archives</a>
            } @else {
              <a mat-stroked-button routerLink="/test-cases">Back to test cases</a>
              <a mat-flat-button [routerLink]="['/test-cases-form', record.id]">Edit test case</a>
            }
          </div>
        </header>
        <article class="test-panel">
          <h2>Description</h2>
          <p class="test-description">{{ record.description || 'No description provided.' }}</p>
          <dl class="test-metadata">
            <div><dt>Type</dt><dd>{{ (record.testType | titlecase) || 'Not set' }}</dd></div>
            <div><dt>Priority</dt><dd>{{ (record.priority | titlecase) || 'Not set' }}</dd></div>
            <div><dt>Status</dt><dd>{{ record.status | titlecase }}</dd></div>
            <div><dt>Created</dt><dd>{{ (record.createdAt | date:'medium') || 'Not set' }}</dd></div>
            <div><dt>Last updated</dt><dd>{{ (record.updatedAt | date:'medium') || 'Not set' }}</dd></div>
            @if (record.isArchived) {
              <div><dt>Archived</dt><dd>{{ record.archivedAt | date:'medium' }}</dd></div>
            }
          </dl>
        </article>
      } @else {
        <div class="test-panel">
          <h1>Test case not found</h1>
          <p>No saved test case matches this ID.</p>
          <a mat-flat-button routerLink="/test-cases">Back to test cases</a>
        </div>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestCaseDetailsComponent {
  private readonly service = inject(TestCaseService);
  private readonly route = inject(ActivatedRoute);
  private request = 0;
  protected readonly state = signal<
    { status: 'loading' | 'missing' | 'error' } | { status: 'ready'; record: TestCase }
  >({ status: 'loading' });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => void this.load());
  }

  protected async load(): Promise<void> {
    const request = ++this.request;
    this.state.set({ status: 'loading' });
    try {
      const record = await this.service.getById(this.route.snapshot.paramMap.get('id') ?? '');
      if (request === this.request) this.state.set(record ? { status: 'ready', record } : { status: 'missing' });
    } catch {
      if (request === this.request) this.state.set({ status: 'error' });
    }
  }
}
