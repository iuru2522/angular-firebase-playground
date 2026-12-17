import { Component } from '@angular/core';
import { Location } from '@angular/common';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, Observable, throwError } from 'rxjs';
import { routes } from '@app/app.routes';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { User } from '@app/core/auth/models/user.interface';
import { UserService } from '@app/core/auth/state/user.service';
import { TestCaseRepository } from '@app/features/test-cases/data-access/test-case.repository';
import { qaUser, stubTestCaseRepository, stubTestCaseUsers } from '../../testing/test-case-stub';
import { TestCaseFormComponent } from '../test-case-form/test-case-form.component';
import { TestCaseDetailsComponent } from './test-case-details.component';
import { TestCasesComponent } from './test-cases.component';

@Component({ template: '' })
class RedirectPage {}

describe('Test Cases route access', () => {
  const protectedRoutes = [
    { url: '/test-cases', component: TestCasesComponent },
    { url: '/test-cases/archive', component: TestCasesComponent },
    { url: '/test-cases-form', component: TestCaseFormComponent },
    { url: '/test-cases/TC-001', component: TestCaseDetailsComponent },
    { url: '/test-cases-form/TC-001', component: TestCaseFormComponent },
  ];

  function setup(user: { isActive: boolean; role: UserRole } | null, profile?: Observable<User | null>) {
    const users = stubTestCaseUsers(user ? { ...qaUser, ...user } : null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: RedirectPage },
          { path: 'account-deactivated', component: RedirectPage },
          { path: 'unauthorized', component: RedirectPage },
          ...routes.filter((route) => route.path === 'offline'),
          ...routes.filter((route) => route.path?.startsWith('test-cases')),
        ]),
        { provide: UserService, useValue: { ...users, getCurrentUser: profile ? () => profile : users.getCurrentUser } },
        { provide: TestCaseRepository, useValue: stubTestCaseRepository().repository },
      ],
    });
  }

  it('offers Retry for the original URL when the account lookup times out', fakeAsync(() => {
    const url = '/test-cases-form/TC-001?source=list#description';
    setup(qaUser, NEVER);
    const router = TestBed.inject(Router);
    let harness: RouterTestingHarness | undefined;
    void RouterTestingHarness.create(url).then(result => { harness = result; });
    tick(9_999);
    expect(harness).toBeUndefined();

    tick(1);
    expect(router.url).toBe('/offline');
    expect(harness?.routeNativeElement?.querySelector('button')?.textContent).toContain('Retry');
    expect(TestBed.inject(Location).getState()).toEqual(jasmine.objectContaining({ retryUrl: url }));
  }));

  it('offers Retry when the account lookup fails', async () => {
    setup(qaUser, throwError(() => new Error('Profile lookup unavailable')));
    const harness = await RouterTestingHarness.create('/test-cases');
    expect(TestBed.inject(Router).url).toBe('/offline');
    expect(harness.routeNativeElement?.textContent).toContain('Connection unavailable');
  });

  for (const { url, component } of protectedRoutes) {
    it(`redirects a signed-out user on initial navigation to ${url}`, async () => {
      setup(null);
      const harness = await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe('/');
      expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(RedirectPage);
    });

    it(`redirects a deactivated user on initial navigation to ${url}`, async () => {
      setup({ isActive: false, role: UserRole.QA_TESTER });
      await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe('/account-deactivated');
    });

    it(`denies an active reporter on initial navigation to ${url}`, async () => {
      setup({ isActive: true, role: UserRole.REPORTER });
      const harness = await RouterTestingHarness.create(url);
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/unauthorized');
    });

    it(`loads ${url} for an active QA tester`, async () => {
      setup({ isActive: true, role: UserRole.QA_TESTER });
      const harness = await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(component);
    });
  }
});
