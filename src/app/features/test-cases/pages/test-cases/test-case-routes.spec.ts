import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '@app/app.routes';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { UserService } from '@app/core/auth/state/user.service';
import { TestCaseFormComponent } from '../test-case-form/test-case-form.component';
import { TestCaseDetailsComponent } from './test-case-details.component';
import { TestCasesComponent } from './test-cases.component';

@Component({ template: '' })
class RedirectPage {}

describe('Test Cases route access', () => {
  const protectedRoutes = [
    { url: '/test-cases', component: TestCasesComponent },
    { url: '/test-cases-form', component: TestCaseFormComponent },
    { url: '/test-cases/TC-001', component: TestCaseDetailsComponent },
    { url: '/test-cases-form/TC-001', component: TestCaseFormComponent },
  ];

  function setup(user: { isActive: boolean; role: UserRole } | null) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: RedirectPage },
          { path: 'account-deactivated', component: RedirectPage },
          ...routes.filter((route) => route.path?.startsWith('test-cases')),
        ]),
        { provide: UserService, useValue: { getCurrentUser: () => of(user) } },
      ],
    });
  }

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

    it(`loads ${url} for an active account`, async () => {
      setup({ isActive: true, role: UserRole.REPORTER });
      const harness = await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(component);
    });
  }
});
