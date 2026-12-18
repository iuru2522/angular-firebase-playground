import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { routes } from '@app/app.routes';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { UserService } from '@app/core/auth/state/user.service';
import { TestCaseRepository } from '@app/features/test-cases/data-access/test-case.repository';
import { qaUser, stubTestCaseRepository, stubTestCaseUsers, testCaseFixture } from '../../testing/test-case-stub';

import { TestCasesComponent } from './test-cases.component';

describe('TestCasesComponent', () => {
  let component: TestCasesComponent;
  let fixture: ComponentFixture<TestCasesComponent>;
  let stub: ReturnType<typeof stubTestCaseRepository>;

  beforeEach(async () => {
    stub = stubTestCaseRepository();
    await TestBed.configureTestingModule({
      imports: [TestCasesComponent],
      providers: [
        provideRouter(routes.filter((route) => route.path?.startsWith('test-cases'))),
        provideNoopAnimations(),
        { provide: UserService, useValue: stubTestCaseUsers({ ...qaUser, role: UserRole.ADMIN }) },
        { provide: TestCaseRepository, useValue: stub.repository },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(TestCasesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders the empty list and routes directly to seeded details, edit, and missing states', async () => {
    const harness = await RouterTestingHarness.create('/test-cases');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No test cases yet');
    stub.records.set('TC-001', testCaseFixture('TC-001', 'Password reset'));
    await harness.navigateByUrl('/test-cases/TC-001');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Password reset');
    await harness.navigateByUrl('/test-cases-form/TC-001');
    expect(harness.routeNativeElement?.querySelector<HTMLInputElement>('#title')?.value).toBe('Password reset');
    expect(harness.routeNativeElement?.querySelector<HTMLInputElement>('#testCaseId')?.disabled).toBeTrue();
    await harness.navigateByUrl('/test-cases-form/TC-999');
    expect(harness.routeNativeElement?.textContent).toContain('Test case not found');
    await harness.navigateByUrl('/test-cases/TC-999');
    expect(harness.routeNativeElement?.querySelector('a[href="/test-cases"]')).toBeTruthy();
  });

  it('distinguishes loading from a failed list request and supports retry', fakeAsync(() => {
    let fail!: (reason: Error) => void;
    const pending = new Promise<never>((_resolve, reject) => { fail = reject; });
    const original = stub.repository.list.bind(stub.repository);
    const list = spyOn(stub.repository, 'list').and.returnValue(pending);
    let harness!: RouterTestingHarness;
    void RouterTestingHarness.create('/test-cases').then((created) => { harness = created; });
    tick();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Loading test cases');
    expect(harness.routeNativeElement?.textContent).not.toContain('No test cases yet');
    fail(new Error('Unavailable'));
    tick();
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain('Could not load');
    list.and.callFake(original);
    harness.routeNativeElement?.querySelector<HTMLButtonElement>('button')?.click();
    tick();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No test cases yet');
  }));

  it('cancels, archives, and restores the same record from the archive view', async () => {
    stub.records.set('TC-001', testCaseFixture('TC-001', 'Password reset'));
    stub.records.set('TC-002', testCaseFixture('TC-002', 'Navigation'));
    const harness = await RouterTestingHarness.create('/test-cases');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const overlays = TestBed.inject(OverlayContainer).getContainerElement();
    const click = async (button: HTMLButtonElement | null | undefined) => {
      expect(button).toBeTruthy();
      button?.click();
      harness.detectChanges();
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    for (const decision of ['Cancel', 'Archive']) {
      await click(harness.routeNativeElement?.querySelector('button[aria-label="Actions for Password reset"]'));
      await click(Array.from(overlays.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Archive test case'));
      await click(Array.from(overlays.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === decision));
      expect(stub.records.get('TC-001')?.isArchived).toBe(decision === 'Archive');
    }
    expect(harness.routeNativeElement?.textContent).not.toContain('Password reset');
    await harness.navigateByUrl('/test-cases/archive');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Creator UID');
    await click(harness.routeNativeElement?.querySelector('button[aria-label="Actions for Password reset"]'));
    await click(Array.from(overlays.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Restore test case'));
    await click(Array.from(overlays.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Restore'));
    expect(stub.records.get('TC-001')?.isArchived).toBeFalse();
    expect(harness.routeNativeElement?.textContent).toContain('No archived test cases');
  });

  it('replaces Restore with an expiry message at the 90-day deadline even without purgeAt', async () => {
    const archivedAt = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    stub.records.set('TC-001', testCaseFixture('TC-001', 'Expired test case', { isArchived: true, archivedAt }));
    const harness = await RouterTestingHarness.create('/test-cases/archive');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(page.textContent).toContain('Restore period expired');
    expect(page.querySelector('button[aria-label="Actions for Expired test case"]')).toBeNull();
    expect(page.querySelector('a[href="/test-cases/TC-001"]')).toBeTruthy();
  });

  it('disables an open restore confirmation when the archive expires', fakeAsync(() => {
    const archivedAt = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000 + 2000);
    stub.records.set('TC-001', testCaseFixture('TC-001', 'Expiring test case', { isArchived: true, archivedAt }));
    const restore = spyOn(stub.repository, 'setArchived').and.callThrough();
    let harness!: RouterTestingHarness;
    void RouterTestingHarness.create('/test-cases/archive').then((created) => { harness = created; });
    tick();
    harness.detectChanges();

    const overlays = TestBed.inject(OverlayContainer).getContainerElement();
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('button[aria-label="Actions for Expiring test case"]')!.click();
    tick(200);
    harness.detectChanges();
    overlays.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    tick(200);
    harness.detectChanges();
    const dialog = overlays.querySelector('mat-dialog-container');
    const confirm = dialog?.querySelector<HTMLButtonElement>('button[mat-flat-button]');
    expect(confirm?.disabled).toBeFalse();

    tick(1600);
    harness.detectChanges();
    expect(confirm?.disabled).toBeTrue();
    expect(overlays.textContent).toContain('Restore period expired');
    expect(restore).not.toHaveBeenCalled();
  }));
});
