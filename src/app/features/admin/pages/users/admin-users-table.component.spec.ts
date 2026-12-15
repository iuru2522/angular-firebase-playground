import { signal } from '@angular/core';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, map } from 'rxjs';
import { routes } from '@app/app.routes';
import { User, UserRole } from '@app/models';
import { UserService } from '@app/core/auth/state/user.service';
import { AdminUsersStore } from '@app/features/admin/state/admin-users.store';

describe('Administration workflows', () => {
  const admin: User = {
    id: 'admin', email: 'admin@example.test', displayName: 'Alex Morgan', isActive: true,
    role: UserRole.ADMIN, createdAt: new Date(0), updatedAt: new Date(0),
  };
  const developer: User = { ...admin, id: 'dev', displayName: 'Jamie Park', email: 'jamie@example.test', role: UserRole.DEVELOPER };
  const inactive: User = { ...developer, id: 'inactive', displayName: 'Sam Rivera', email: 'sam@example.test', isActive: false };
  let current: BehaviorSubject<User>;
  let service: jasmine.SpyObj<UserService>;
  let store: jasmine.SpyObj<AdminUsersStore>;

  beforeEach(() => {
    current = new BehaviorSubject(admin);
    service = jasmine.createSpyObj<UserService>('UserService', ['getCurrentUser', 'hasAnyRole']);
    service.getCurrentUser.and.returnValue(current);
    service.hasAnyRole.and.callFake((roles) => current.pipe(map((user) => roles.includes(user.role))));
    store = jasmine.createSpyObj<AdminUsersStore>('AdminUsersStore', ['load', 'updateRole', 'updateStatus'], {
      users: signal([admin, developer, inactive]),
    });
    store.load.and.resolveTo();
    store.updateRole.and.callFake(async (id, role) => {
      store.users.update((users) => users.map((user) => user.id === id ? { ...user, role } : user));
    });
    store.updateStatus.and.callFake(async (id, isActive) => {
      store.users.update((users) => users.map((user) => user.id === id ? { ...user, isActive } : user));
    });
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter(routes.filter((route) => route.path?.startsWith('admin/') || route.path === 'unauthorized')),
        { provide: UserService, useValue: service },
        { provide: AdminUsersStore, useValue: store },
      ],
    });
  });

  async function confirm(harness: RouterTestingHarness, action: string): Promise<string> {
    await harness.fixture.whenStable();
    harness.detectChanges();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const text = overlay.textContent ?? '';
    const button = Array.from(overlay.querySelectorAll('button')).find((item) => item.textContent?.trim() === action);
    expect(button).toBeTruthy();
    button?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return text;
  }

  it('uses one protected user-management route and redirects the legacy route', async () => {
    const harness = await RouterTestingHarness.create('/admin/users');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('User Management');
    await harness.navigateByUrl('/admin/users-table');
    expect(TestBed.inject(Router).url).toBe('/admin/users');
    current.next(developer);
    await harness.navigateByUrl('/unauthorized');
    for (const path of ['/admin/users', '/admin/users-table']) {
      await harness.navigateByUrl(path);
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/unauthorized');
    }
  });

  it('combines name or email search with account status and prevents self role edits', async () => {
    const harness = await RouterTestingHarness.create('/admin/users');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const host = harness.routeNativeElement!;
    expect(host.querySelector('mat-select[aria-label="New role for Alex Morgan"]')).toBeNull();
    const search = host.querySelector<HTMLInputElement>('#user-search')!;
    search.value = 'sam@';
    search.dispatchEvent(new Event('input'));
    host.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.click();
    harness.detectChanges();
    expect(host.textContent).toContain('No users match');
    Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Inactive')!.click();
    harness.detectChanges();
    expect(host.querySelector('.directory')?.textContent).toContain('Sam Rivera');
    expect(host.querySelector('.directory')?.textContent).not.toContain('Jamie Park');
    search.value = 'Rivera';
    search.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(host.querySelector('.directory')?.textContent).toContain('Sam Rivera');
  });

  it('confirms the proposed role, preserves the current role on failure, and allows retry', async () => {
    const harness = await RouterTestingHarness.create('/admin/users');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const host = harness.routeNativeElement!;
    const role = host.querySelector<HTMLElement>('#role-dev')!;
    const select = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(MatSelectHarness.with({ selector: '#role-dev' }));
    const update = host.querySelector<HTMLButtonElement>('button[aria-label="Update role for Jamie Park"]')!;
    expect(await select.getValueText()).toBe('Developer');
    expect(update.disabled).toBeTrue();
    await select.open();
    await select.clickOptions({ text: 'QA Tester' });
    harness.detectChanges();
    store.updateRole.and.rejectWith(new Error('Denied'));
    update.click();
    const dialog = await confirm(harness, 'Confirm change');
    expect(dialog).toContain('Current role: Developer');
    expect(dialog).toContain('New role: QA Tester');
    expect(role.closest('li')?.textContent).toContain('Current role: Developer');
    expect(role.closest('li')?.querySelector('[role="alert"]')?.textContent).toContain('Could not update role');
    store.updateRole.and.callFake(async (id, role) => {
      store.users.update((users) => users.map((user) => user.id === id ? { ...user, role } : user));
    });
    update.click();
    await confirm(harness, 'Confirm change');
    expect(store.updateRole.calls.allArgs()).toEqual([['dev', UserRole.QA_TESTER], ['dev', UserRole.QA_TESTER]]);
    expect(role.closest('li')?.textContent).toContain('Current role: QA Tester');
  });

  it('cancels deactivation and saves each confirmed account status change once', async () => {
    const harness = await RouterTestingHarness.create('/admin/users');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const host = harness.routeNativeElement!;
    const button = (name: string) => host.querySelector<HTMLButtonElement>('button[aria-label="' + name + '"]')!;
    button('Deactivate Jamie Park').click();
    await confirm(harness, 'Cancel');
    expect(store.updateStatus).not.toHaveBeenCalled();
    button('Deactivate Jamie Park').click();
    await confirm(harness, 'Deactivate');
    expect(button('Reactivate Jamie Park').closest('li')?.textContent).toContain('Account deactivated.');
    button('Reactivate Jamie Park').click();
    await confirm(harness, 'Reactivate');
    expect(button('Deactivate Jamie Park').closest('li')?.textContent).toContain('Account reactivated.');
    expect(store.updateStatus.calls.allArgs()).toEqual([['dev', false], ['dev', true]]);
  });

  it('blocks repeated status updates while saving and keeps the account active on failure', async () => {
    let reject!: (error: Error) => void;
    store.updateStatus.and.returnValue(new Promise<void>((_resolve, fail) => { reject = fail; }));
    const harness = await RouterTestingHarness.create('/admin/users');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const button = harness.routeNativeElement!.querySelector<HTMLButtonElement>('button[aria-label="Deactivate Jamie Park"]')!;
    button.click();
    await confirm(harness, 'Deactivate');
    const row = button.closest('li')!;
    expect(row.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBeTrue();
    button.click();
    expect(store.updateStatus).toHaveBeenCalledOnceWith('dev', false);
    reject(new Error('Permission denied'));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(row.querySelector('.status-chip')?.textContent).toBe('Active');
    expect(row.querySelector('[role="alert"]')?.textContent).toContain('Could not update account status');
    expect(button.disabled).toBeFalse();
  });
});
