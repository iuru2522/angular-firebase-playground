import { Component } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { defer, map, Observable, of, ReplaySubject, Subject } from 'rxjs';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { authGuard } from '@app/core/auth/auth.guard';
import { LandingComponent } from './features/workspace/pages/landing/landing.component';
import { User } from '@app/core/auth/models/user.interface';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { AuthService } from '@app/core/auth/auth.service';
import { FirebaseDiagnosticService } from '@app/core/firebase/firebase-diagnostic.service';
import { ThemeService } from '@app/features/settings/state/theme.service';
import { UserService } from '@app/core/auth/state/user.service';
import { TestCaseRepository } from '@app/features/test-cases/data-access/test-case.repository';
import { stubTestCaseRepository, testCaseFixture } from '@app/features/test-cases/testing/test-case-stub';

@Component({ template: '' })
class TestPage {}

describe('AppComponent shell', () => {
  const account: User = {
    id: 'reporter',
    email: 'alex@example.com',
    displayName: 'Alex Morgan',
    isActive: true,
    role: UserRole.REPORTER,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };

  let currentUser: ReplaySubject<User | null | undefined>;
  let logout: jasmine.Spy<() => Observable<void>>;
  let testCases: ReturnType<typeof stubTestCaseRepository>;
  let originalPreference: string | null;
  let originalTheme: string | null;
  let originalColorScheme: string;

  beforeEach(() => {
    currentUser = new ReplaySubject<User | null | undefined>(1);
    logout = jasmine.createSpy('logout').and.callFake(() => defer(() => {
      currentUser.next(null);
      return of(undefined);
    }));
    testCases = stubTestCaseRepository();
    const root = document.documentElement;
    originalPreference = localStorage.getItem('app-theme');
    originalTheme = root.getAttribute('data-theme');
    originalColorScheme = root.style.colorScheme;
    localStorage.setItem('app-theme', 'light');

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([
          { path: '', component: LandingComponent },
          { path: 'file-bug', component: TestPage, canActivate: [authGuard] },
          { path: 'settings', component: TestPage, canActivate: [authGuard] },
          ...routes.filter(({ path }) => path === 'test-cases-form/:id'),
        ]),
        {
          provide: UserService,
          useValue: {
            getCurrentUser: () => currentUser.asObservable(),
            getCurrentUserState: () => currentUser.asObservable(),
            hasAnyRole: (roles: UserRole[]) => currentUser.pipe(map((user) => !!user && roles.includes(user.role))),
          },
        },
        { provide: AuthService, useValue: { logout } },
        { provide: TestCaseRepository, useValue: testCases.repository },
        {
          provide: FirebaseDiagnosticService,
          useValue: { diagnoseFirebase: async () => {}, checkFirestoreRules: async () => {} },
        },
      ],
    });
  });

  afterEach(() => {
    if (originalPreference === null) localStorage.removeItem('app-theme');
    else localStorage.setItem('app-theme', originalPreference);
    const root = document.documentElement;
    if (originalTheme === null) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', originalTheme);
    root.style.colorScheme = originalColorScheme;
  });

  function render(user: User | null = null): ComponentFixture<AppComponent> {
    currentUser.next(user);
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    tick(3000);
    fixture.detectChanges();
    return fixture;
  }

  function mountPendingHome(): ComponentFixture<AppComponent> {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    void TestBed.inject(Router).navigateByUrl('/');
    tick(3000);
    fixture.detectChanges();
    return fixture;
  }

  it('keeps guest content hidden while restoring an active account on Home', fakeAsync(() => {
    const fixture = mountPendingHome();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('[role="status"]')?.textContent).toContain('Loading your workspace');
    expect(host.querySelector('#guest-welcome-heading')).toBeNull();
    expect(host.querySelector('a[href="/signin"]')).toBeNull();

    currentUser.next(account);
    fixture.detectChanges();

    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('#guest-welcome-heading')).toBeNull();
    expect(host.querySelector('h1')?.textContent).toContain('Welcome back, Alex Morgan');
  }));

  it('shows the guest landing after Firebase confirms a signed-out session', fakeAsync(() => {
    const fixture = mountPendingHome();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('#guest-welcome-heading')).toBeNull();

    currentUser.next(null);
    fixture.detectChanges();

    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('#guest-welcome-heading')?.textContent).toBe('Welcome to BugTracker');
  }));

  it('hides the guest landing while a signed-in profile is loading', fakeAsync(() => {
    const fixture = mountPendingHome();
    const host: HTMLElement = fixture.nativeElement;

    currentUser.next(null);
    fixture.detectChanges();
    expect(host.querySelector('#guest-welcome-heading')).toBeTruthy();

    currentUser.next(undefined);
    fixture.detectChanges();
    expect(host.querySelector('#guest-welcome-heading')).toBeNull();
    expect(host.querySelector('.landing-loading')?.textContent).toContain('Loading your workspace');
    expect(host.querySelector('.landing-loading__spinner')).toBeTruthy();

    currentUser.next(account);
    fixture.detectChanges();
    expect(host.querySelector('#guest-welcome-heading')).toBeNull();
    expect(host.querySelector('h1')?.textContent).toContain('Welcome back, Alex Morgan');
  }));

  it('shows the offline fallback if the initial account lookup fails', fakeAsync(() => {
    const fixture = mountPendingHome();
    const host: HTMLElement = fixture.nativeElement;

    currentUser.error(new Error('Account lookup failed'));
    fixture.detectChanges();

    expect(host.querySelector('app-offline-fallback')).toBeTruthy();
    expect(host.querySelector('.app-error')?.textContent).toContain('Account lookup failed');
    expect(host.querySelector('.landing-loading')).toBeNull();
  }));

  it('shows guest access links and persists a theme selected from the toolbar', fakeAsync(() => {
    const fixture = render();
    const host: HTMLElement = fixture.nativeElement;
    const theme = host.querySelector<HTMLButtonElement>('.theme-toggle')!;

    expect(host.querySelector('.app-navigation')).toBeNull();
    expect(host.querySelector('a[href="/signin"]')?.textContent).toContain('Sign In');
    expect(host.querySelector('a[href="/register"]')?.textContent).toContain('Sign Up');
    expect(theme.getAttribute('aria-label')).toBe('Switch to dark mode');

    theme.click();
    fixture.detectChanges();

    expect(TestBed.inject(ThemeService).resolvedTheme()).toBe('dark');
    expect(localStorage.getItem('app-theme')).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(theme.getAttribute('aria-label')).toBe('Switch to light mode');
  }));

  it('links Create Issue and Settings and marks the active route', fakeAsync(() => {
    const fixture = render(account);
    const host: HTMLElement = fixture.nativeElement;
    const router = TestBed.inject(Router);
    const nav = host.querySelector('nav[aria-label="Main navigation"]')!;

    void router.navigateByUrl('/?view=home');
    tick();
    fixture.detectChanges();
    expect(nav.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/');

    nav.querySelector<HTMLAnchorElement>('a[href="/file-bug"]')!.click();
    tick();
    fixture.detectChanges();
    expect(router.url).toBe('/file-bug');
    expect(nav.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/file-bug');
    expect(nav.querySelector('a[href="/settings"]')?.textContent).toContain('Settings');
  }));

  it('dismisses the account menu with Escape and restores focus to the avatar', fakeAsync(() => {
    const fixture = render(account);
    const host: HTMLElement = fixture.nativeElement;
    const avatar = host.querySelector<HTMLButtonElement>('button[aria-label="Account menu for Alex Morgan"]')!;
    avatar.focus();
    avatar.click();
    fixture.detectChanges();
    tick(200);

    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.textContent).toContain('alex@example.com');
    expect(menu.querySelector('.account-menu__avatar')?.textContent).toBe('AM');
    expect(menu.querySelector('[role="menuitem"]')?.textContent).toContain('Logout');

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    Object.defineProperty(escape, 'keyCode', { value: 27 });
    menu.dispatchEvent(escape);
    tick(200);
    fixture.detectChanges();

    expect(avatar.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(avatar);

    avatar.click();
    fixture.detectChanges();
    tick(200);
    document.querySelector<HTMLButtonElement>('button[aria-label="Close account menu"]')!.click();
    tick(200);
    fixture.detectChanges();
    expect(avatar.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(avatar);
  }));

  it('logs out through the menu and redirects subsequent attempts to open Settings', fakeAsync(() => {
    const fixture = render(account);
    const router = TestBed.inject(Router);
    const host: HTMLElement = fixture.nativeElement;
    void router.navigateByUrl('/settings');
    tick();
    fixture.detectChanges();
    expect(router.url).toBe('/settings');

    host.querySelector<HTMLButtonElement>('.account-trigger')!.click();
    fixture.detectChanges();
    tick(200);
    document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    tick(200);
    fixture.detectChanges();

    expect(logout).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/');
    expect(host.querySelector('.app-navigation')).toBeNull();

    void router.navigateByUrl('/settings');
    tick();
    expect(router.url).toBe('/');
  }));

  function openDirtyTestCase() {
    testCases.records.set('TC-001', testCaseFixture('TC-001', 'Saved test case'));
    const fixture = render({ ...account, role: UserRole.QA_TESTER });
    const router = TestBed.inject(Router);
    const host: HTMLElement = fixture.nativeElement;
    void router.navigateByUrl('/test-cases-form/TC-001');
    tick();
    fixture.detectChanges();
    const title = host.querySelector<HTMLInputElement>('#title')!;
    title.value = 'Private draft';
    title.dispatchEvent(new Event('input'));
    return { fixture, router, host };
  }

  it('waits for sign-out and leaves a dirty test case editor without a discard prompt', fakeAsync(() => {
    const { fixture, router, host } = openDirtyTestCase();
    const signedOut = new Subject<void>();
    logout.and.returnValue(signedOut);

    void fixture.componentInstance.logout();
    tick();
    fixture.detectChanges();
    expect(fixture.componentInstance.isAuthenticated()).toBeTrue();
    expect(router.url).toBe('/test-cases-form/TC-001');

    currentUser.next(null);
    signedOut.next();
    tick(200);
    fixture.detectChanges();
    expect(router.url).toBe('/');
    expect(host.querySelector('#guest-welcome-heading')).toBeTruthy();
    expect(host.querySelector('#title')).toBeNull();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(testCases.records.get('TC-001')?.title).toBe('Saved test case');
  }));

  it('keeps the editor closed after an in-flight save finishes following sign-out', fakeAsync(() => {
    const { fixture, router, host } = openDirtyTestCase();
    let finishSave!: () => void;
    spyOn(testCases.repository, 'update').and.returnValue(new Promise<void>((resolve) => { finishSave = resolve; }));
    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    tick();
    expect(testCases.repository.update).toHaveBeenCalled();

    void fixture.componentInstance.logout();
    tick(200);
    fixture.detectChanges();
    expect(router.url).toBe('/');
    expect(host.querySelector('#title')).toBeNull();

    const navigate = spyOn(router, 'navigate').and.callThrough();
    finishSave();
    tick();
    expect(navigate).not.toHaveBeenCalled();
    expect(router.url).toBe('/');
  }));
});
