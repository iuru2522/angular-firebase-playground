import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Timestamp } from 'firebase/firestore';
import { firstValueFrom } from 'rxjs';
import { routes } from '@app/app.routes';
import { TestCaseRepository } from '@app/features/test-cases/data-access/test-case.repository';
import { UserService } from '@app/core/auth/state/user.service';
import { stubTestCaseRepository, stubTestCaseUsers, testCaseFixture } from '../../testing/test-case-stub';

import { TestCaseFormComponent } from './test-case-form.component';

describe('TestCaseFormComponent', () => {
  let component: TestCaseFormComponent;
  let fixture: ComponentFixture<TestCaseFormComponent>;
  let stub: ReturnType<typeof stubTestCaseRepository>;

  beforeEach(async () => {
    stub = stubTestCaseRepository();
    await TestBed.configureTestingModule({
      imports: [TestCaseFormComponent],
      providers: [
        provideRouter(routes.filter((route) => route.path?.startsWith('test-cases'))),
        { provide: UserService, useValue: stubTestCaseUsers() },
        { provide: TestCaseRepository, useValue: stub.repository },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(TestCaseFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  for (const url of ['/test-cases-form', '/test-cases-form/TC-001']) {
    it(`prompts before leaving the dirty form at ${url}`, async () => {
      stub.records.set('TC-001', testCaseFixture('TC-001', 'Existing test'));
      const harness = await RouterTestingHarness.create(url);
      const field = harness.routeNativeElement!.querySelector<HTMLInputElement>('#title')!;
      field.value = 'Unsaved title';
      field.dispatchEvent(new Event('input'));

      const router = TestBed.inject(Router);
      const dialogs = TestBed.inject(MatDialog);
      const overlay = TestBed.inject(OverlayContainer).getContainerElement();
      const leave = async (decision: string) => {
        const opened = firstValueFrom(dialogs.afterOpened);
        const leaving = router.navigateByUrl('/test-cases');
        await opened;
        harness.detectChanges();
        expect(overlay.querySelector('h2')?.textContent).toContain('Discard changes?');
        Array.from(overlay.querySelectorAll('button')).find((button) => button.textContent.trim() === decision)!.click();
        return leaving;
      };

      expect(await leave('Keep editing')).toBeFalse();
      expect(router.url).toBe(url);
      expect(field.value).toBe('Unsaved title');
      expect(await leave('Discard changes')).toBeTrue();
      expect(router.url).toBe('/test-cases');
    });
  }

  it('rejects a duplicate without losing the form, then creates and edits the new record', async () => {
    stub.records.set('TC-001', testCaseFixture('TC-001', 'Existing test'));
    const harness = await RouterTestingHarness.create('/test-cases-form');
    const set = (id: string, value: string) => {
      const field = harness.routeNativeElement!.querySelector<HTMLInputElement | HTMLSelectElement>('#' + id)!;
      field.value = value;
      field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input'));
    };
    const submit = async () => {
      harness.routeNativeElement!.querySelector('form')!.dispatchEvent(new Event('submit'));
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    set('title', 'New test case');
    set('testCaseId', 'TC-001');
    set('description', 'Verify the password reset flow.');
    const type = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(MatSelectHarness.with({ selector: '#testType' }));
    await type.open();
    await type.clickOptions({ text: 'Regression' });
    await submit();
    expect(harness.routeNativeElement?.textContent).toContain('This test case ID already exists');
    expect(harness.routeNativeElement?.querySelector<HTMLInputElement>('#title')?.value).toBe('New test case');
    expect(stub.records.size).toBe(1);

    set('testCaseId', 'TC-002');
    const create = spyOn(stub.repository, 'create');
    create.and.callFake(async () => { throw new Error('Unavailable'); });
    await submit();
    expect(harness.routeNativeElement?.textContent).toContain('Could not save');
    expect(harness.routeNativeElement?.querySelector<HTMLInputElement>('#testCaseId')?.value).toBe('TC-002');
    expect(harness.routeNativeElement?.querySelector<HTMLTextAreaElement>('#description')?.value)
      .toBe('Verify the password reset flow.');
    create.and.callThrough();
    await submit();
    expect(harness.routeNativeElement?.textContent).toContain('Test case created.');
    const createdAt = stub.records.get('TC-002')?.createdAt;
    await harness.navigateByUrl('/test-cases-form/TC-002');
    set('title', 'Updated test case');
    await submit();
    expect(stub.records.get('TC-002')?.title).toBe('Updated test case');
    expect(stub.records.get('TC-002')?.createdAt).toBe(createdAt);
    expect(stub.records.get('TC-001')?.title).toBe('Existing test');
  });

  it('locks the classification dropdowns while saving and unlocks them for a retry', async () => {
    const record = testCaseFixture('TC-001', 'Existing test case');
    stub.records.set(record.id, record);
    let failSave!: (error: Error) => void;
    const pending = new Promise<void>((_, reject) => { failSave = reject; });
    const update = spyOn(stub.repository, 'update').and.returnValue(pending);
    const harness = await RouterTestingHarness.create('/test-cases-form/TC-001');
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const dropdowns = await loader.getAllHarnesses(MatSelectHarness);
    const form = harness.routeNativeElement!.querySelector('form')!;
    const editor: TestCaseFormComponent = harness.routeDebugElement!.componentInstance;

    const save = editor['save']();
    for (const dropdown of dropdowns) {
      expect(await dropdown.isDisabled()).toBeTrue();
    }
    expect(update).toHaveBeenCalledTimes(1);

    failSave(new Error('Unavailable'));
    await save;
    harness.detectChanges();
    expect(form.querySelector('[role="alert"]')?.textContent).toContain('Could not save');
    expect(form.querySelector<HTMLInputElement>('#testCaseId')?.disabled).toBeTrue();
    for (const dropdown of dropdowns) {
      expect(await dropdown.isDisabled()).toBeFalse();
    }

    update.and.callThrough();
    const priority = await loader.getHarness(MatSelectHarness.with({ selector: '#priority' }));
    await priority.open();
    await priority.clickOptions({ text: 'High' });
    await editor['save']();
    expect(stub.records.get(record.id)?.priority).toBe('high');
  });

  it('rejects whitespace-only fields before saving and accepts text with whitespace', async () => {
    const record = testCaseFixture('TC-001', 'Existing test case');
    stub.records.set(record.id, record);
    const update = spyOn(stub.repository, 'update').and.callThrough();
    const harness = await RouterTestingHarness.create('/test-cases-form/TC-001');
    const form = harness.routeNativeElement!.querySelector('form')!;
    const title = form.querySelector<HTMLInputElement>('#title')!;
    const description = form.querySelector<HTMLTextAreaElement>('#description')!;
    const submit = async () => {
      title.dispatchEvent(new Event('input'));
      description.dispatchEvent(new Event('input'));
      form.dispatchEvent(new Event('submit'));
      await harness.fixture.whenStable();
      harness.detectChanges();
    };

    title.value = '   \t';
    await submit();
    expect(form.querySelector('#title-error')?.textContent).toContain('Enter a title with some text.');
    expect(update).not.toHaveBeenCalled();

    title.value = '  Updated title  ';
    description.value = '\u00a0\u2003\n\t '.repeat(3);
    await submit();
    expect(form.querySelector('#description-error')?.textContent).toContain('Enter a description with some text.');
    expect(update).not.toHaveBeenCalled();

    description.value = 'First step.\nSecond step.';
    await submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(stub.records.get(record.id)?.description).toBe('First step.\nSecond step.');
  });

  it('preserves the draft and offers the latest version when another tester saves first', async () => {
    const original = testCaseFixture('TC-001', 'Existing test', { updatedAt: new Timestamp(10, 1000) });
    stub.records.set(original.id, original);
    const harness = await RouterTestingHarness.create('/test-cases-form/TC-001');
    const form = harness.routeNativeElement!.querySelector('form')!;
    const description = form.querySelector<HTMLTextAreaElement>('#description')!;
    description.value = 'Unsaved changes from this tester.';
    description.dispatchEvent(new Event('input'));

    const latest = { ...original, title: 'Title from another tester', updatedAt: new Timestamp(10, 2000) };
    stub.records.set(original.id, latest);
    form.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
    harness.detectChanges();

    const alert = form.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('This test case changed since you opened it.');
    expect(alert.querySelector('a')?.getAttribute('href')).toBe('/test-cases-form/TC-001');
    expect(alert.querySelector('a')?.target).toBe('_blank');
    expect(description.value).toBe('Unsaved changes from this tester.');
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBeTrue();
    expect(stub.records.get(original.id)).toBe(latest);
  });
});
