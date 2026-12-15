import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../app.routes';
import { clientAuthPaths } from '../client-auth-paths';
import { UserRole } from '../models';
import { UserService } from '../services/user.service';
import { TestCaseFormComponent } from '../test-case-form/test-case-form.component';
import { TestCaseDetailsComponent } from './test-case-details.component';
import { TestCasesComponent } from './test-cases.component';

@Component({ template: '' })
class RedirectPage {}

describe('Test Cases route access', () => {
  const protectedRoutes = [
    { path: 'test-cases', url: '/test-cases', component: TestCasesComponent },
    { path: 'test-cases-form', url: '/test-cases-form', component: TestCaseFormComponent },
    { path: 'test-cases/:id', url: '/test-cases/TC-001', component: TestCaseDetailsComponent },
    { path: 'test-cases-form/:id', url: '/test-cases-form/TC-001', component: TestCaseFormComponent },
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

  for (const { path, url, component } of protectedRoutes) {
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
      expect(clientAuthPaths).toContain(path);
      const harness = await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(component);
    });
  }
});
