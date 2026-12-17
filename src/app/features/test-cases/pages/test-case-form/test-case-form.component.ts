import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map, Observable } from 'rxjs';
import { SIGN_OUT_NAVIGATION } from '@app/core/auth/auth.service';
import {
  TEST_CASE_ID, TEST_CASE_PRIORITIES, TEST_CASE_STATUSES, TEST_CASE_TYPES, TestCase, TestCaseInput,
} from '@app/features/test-cases/models/test-case.interface';
import {
  DuplicateTestCaseIdError, MissingTestCaseError, TestCaseEditConflictError, TestCaseStateChangedError,
} from '@app/features/test-cases/data-access/test-case.repository';
import { TestCaseService } from '@app/features/test-cases/state/test-case.service';

const defaults = {
  title: '', testCaseId: '', description: '', testType: '' as TestCaseInput['testType'] | '',
  priority: 'medium' as TestCaseInput['priority'], status: 'Draft' as TestCaseInput['status'],
};
const discardDialogId = 'discard-test-case';
const containsNonWhitespace = Validators.pattern(/\S/);

@Component({
  selector: 'app-test-case-form',
  imports: [ReactiveFormsModule, MatButtonModule, MatSelectModule, MatDialogModule, RouterLink, TitleCasePipe],
  templateUrl: './test-case-form.component.html',
  styleUrls: ['../test-cases/test-case-shell.css', './test-case-form.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestCaseFormComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(TestCaseService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly discard = viewChild<TemplateRef<unknown>>('discard');
  protected readonly editId = signal<string | null>(null);
  protected readonly loadState = signal<'ready' | 'loading' | 'missing' | 'archived' | 'error'>('ready');
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly editConflict = signal(false);
  private loadedCase: TestCase | null = null;
  private loadRequest = 0;
  protected readonly types = TEST_CASE_TYPES;
  protected readonly priorities = TEST_CASE_PRIORITIES;
  protected readonly statuses = TEST_CASE_STATUSES;
  protected readonly form = new FormGroup({
    title: new FormControl(defaults.title, {
      nonNullable: true, validators: [Validators.required, containsNonWhitespace, Validators.minLength(3)],
    }),
    testCaseId: new FormControl(defaults.testCaseId, {
      nonNullable: true, validators: [Validators.required, Validators.pattern(TEST_CASE_ID), Validators.maxLength(100)],
    }),
    description: new FormControl(defaults.description, {
      nonNullable: true, validators: [Validators.required, containsNonWhitespace, Validators.minLength(10)],
    }),
    testType: new FormControl(defaults.testType, { nonNullable: true, validators: Validators.required }),
    priority: new FormControl(defaults.priority, { nonNullable: true, validators: Validators.required }),
    status: new FormControl(defaults.status, { nonNullable: true, validators: Validators.required }),
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = params.get('id');
      this.editId.set(id);
      this.saveError.set(null);
      if (id) this.form.controls.testCaseId.disable();
      else this.form.controls.testCaseId.enable();
      void this.load();
    });
  }

  protected async load(): Promise<void> {
    const request = ++this.loadRequest;
    const id = this.editId();
    this.loadedCase = null;
    this.editConflict.set(false);
    if (!id) {
      this.form.reset(defaults);
      this.loadState.set('ready');
      return;
    }
    this.loadState.set('loading');
    try {
      const record = await this.service.getById(id);
      if (request !== this.loadRequest) return;
      if (!record || record.isArchived) {
        this.loadState.set(record ? 'archived' : 'missing');
        return;
      }
      const { title, description, testType, priority, status } = record;
      this.loadedCase = record;
      this.form.reset({ title, testCaseId: record.id, description, testType, priority, status });
      this.loadState.set('ready');
    } catch {
      if (request === this.loadRequest) this.loadState.set('error');
    }
  }

  protected async save(): Promise<void> {
    if (this.saving() || this.editConflict() || this.loadState() !== 'ready') return;
    this.form.markAllAsTouched();
    const values = this.form.getRawValue();
    if (this.form.invalid || !values.testType) return;

    const id = this.editId();
    const loadedCase = this.loadedCase;
    if (id && loadedCase?.id !== id) return;
    const { title, description, testType, priority, status } = values;
    const input: TestCaseInput = { title, description, testType, priority, status };
    const dropdowns = [this.form.controls.testType, this.form.controls.priority, this.form.controls.status];

    this.saving.set(true);
    this.saveError.set(null);
    dropdowns.forEach(control => control.disable({ emitEvent: false }));
    try {
      if (loadedCase) await this.service.update(loadedCase.id, input, loadedCase.updatedAt);
      else await this.service.create(values.testCaseId, input);
    } catch (error) {
      if (error instanceof DuplicateTestCaseIdError) this.form.controls.testCaseId.setErrors({ duplicate: true });
      else if (error instanceof MissingTestCaseError) this.saveError.set('This test case is missing. Your entries are still here.');
      else if (error instanceof TestCaseStateChangedError) this.saveError.set('This test case was archived. Your entries are still here.');
      else if (error instanceof TestCaseEditConflictError) this.editConflict.set(true);
      else this.saveError.set('Could not save. Your entries are still here. Try again.');
      return;
    } finally {
      dropdowns.forEach(control => control.enable({ emitEvent: false }));
      this.saving.set(false);
    }
    if (this.destroyRef.destroyed || this.router.currentNavigation()?.extras.info === SIGN_OUT_NAVIGATION) return;
    this.form.markAsPristine();
    await this.router.navigate(['/test-cases'], {
      state: { testCaseFeedback: id ? 'Test case updated.' : 'Test case created.' },
    });
  }

  canLeave(): boolean | Observable<boolean> {
    if (this.router.currentNavigation()?.extras.info === SIGN_OUT_NAVIGATION) {
      this.dialog.getDialogById(discardDialogId)?.close();
      return true;
    }
    if (this.saving()) return false;
    if (this.form.pristine) return true;
    const template = this.discard();
    if (!template) return false;
    const dialog = this.dialog.getDialogById(discardDialogId) ??
      this.dialog.open(template, { id: discardDialogId, closeOnNavigation: false });
    return dialog.afterClosed().pipe(map((discard) => discard === true));
  }
}
