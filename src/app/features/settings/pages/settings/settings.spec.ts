import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatSelectHarness } from '@angular/material/select/testing';
import { firstValueFrom } from 'rxjs';
import { User, UserRole } from '@app/models';
import { ThemeService } from '@app/features/settings/state/theme.service';
import { ProfileService, ProfileValues } from '../../state/profile.service';
import { Settings } from './settings';

describe('Settings', () => {
  let component: Settings;
  let fixture: ComponentFixture<Settings>;
  let profiles: jasmine.SpyObj<ProfileService>;
  let previousTheme: string | null;
  const user: User = {
    id: 'alex', displayName: 'Alex Morgan', email: 'alex@example.com', timeZone: 'America/Toronto', language: 'en',
    role: UserRole.REPORTER, isActive: true, createdAt: new Date(), updatedAt: new Date(),
  };

  beforeEach(async () => {
    previousTheme = localStorage.getItem('app-theme');
    localStorage.removeItem('app-theme');
    profiles = jasmine.createSpyObj<ProfileService>('ProfileService', ['load', 'save']);
    profiles.load.and.resolveTo(user);
    profiles.save.and.callFake(async (account, values) => ({ user: { ...account, ...values }, verificationEmail: null }));
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [provideNoopAnimations(), { provide: ProfileService, useValue: profiles }],
    })
    .compileComponents();

  });

  afterEach(() => {
    if (previousTheme === null) localStorage.removeItem('app-theme');
    else localStorage.setItem('app-theme', previousTheme);
    document.documentElement.dataset['theme'] = previousTheme === 'light' ? 'light' : 'dark';
    document.documentElement.style.colorScheme = previousTheme === 'light' ? 'light' : 'dark';
  });

  async function start(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement;
  }
  async function settle(): Promise<void> { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); }
  async function profile(host: HTMLElement): Promise<void> { host.querySelector<HTMLButtonElement>('.settings-nav button')!.click(); await settle(); }
  function input(host: HTMLElement, selector: string, value: string): void {
    const field = host.querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  function submit(host: HTMLElement): void { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }

  it('opens Appearance and persists all theme choices, including System', async () => {
    const host = await start();
    const theme = TestBed.inject(ThemeService);
    expect(host.querySelector('.settings-nav .selected')?.textContent).toContain('Appearance');
    const buttons = host.querySelectorAll<HTMLButtonElement>('.theme-options button');
    for (const [index, preference] of [[1, 'light'], [2, 'dark'], [0, 'system']] as const) {
      buttons[index].click(); await settle();
      expect(theme.preference()).toBe(preference);
      expect(buttons[index].getAttribute('aria-pressed')).toBe('true');
      expect(localStorage.getItem('app-theme')).toBe(preference === 'system' ? null : preference);
    }
    expect(host.textContent).toContain('Theme preference saved on this device.');
  });

  it('reports when storage is unavailable while still applying the theme', async () => {
    const host = await start();
    spyOn(Storage.prototype, 'setItem').and.throwError('Storage blocked');
    host.querySelectorAll<HTMLButtonElement>('.theme-options button')[1].click(); await settle();
    expect(TestBed.inject(ThemeService).resolvedTheme()).toBe('light');
    expect(host.textContent).toContain('Theme applied for this session.');
    expect(host.textContent).not.toContain('Theme preference saved on this device.');
  });

  it('loads the profile, selects dropdown options, and saves the submitted values', async () => {
    const host = await start(); await profile(host);
    expect(host.querySelector<HTMLInputElement>('#profile-full-name')!.value).toBe(user.displayName);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const language = await loader.getHarness(MatSelectHarness.with({ selector: '#profile-language' }));
    await language.open();
    expect(await Promise.all((await language.getOptions()).map(option => option.getText()))).toEqual(['English', 'Ukrainian', 'French']);
    await language.clickOptions({ text: 'Ukrainian' });
    const zone = await loader.getHarness(MatSelectHarness.with({ selector: '#profile-timezone' }));
    await zone.open(); await zone.clickOptions({ text: 'Europe/Kyiv' });
    input(host, '#profile-full-name', 'Alex Rivera');
    submit(host); await settle();
    expect(profiles.save).toHaveBeenCalledOnceWith(user, { displayName: 'Alex Rivera', email: user.email, language: 'uk', timeZone: 'Europe/Kyiv' });
    expect(host.textContent).toContain('Profile saved.');
    expect(component.canLeave()).toBeTrue();
  });

  it('rejects blank names and invalid email addresses before saving', async () => {
    const host = await start(); await profile(host);
    input(host, '#profile-full-name', '   '); input(host, '#profile-email', 'invalid');
    submit(host); await settle();
    expect(profiles.save).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Enter your full name');
    expect(host.textContent).toContain('Enter a valid email address.');
  });

  it('prevents duplicate submissions, retains failed input, and supports retry', async () => {
    let rejectSave!: (reason: Error) => void;
    profiles.save.and.returnValue(new Promise((_, reject) => { rejectSave = reject; }));
    const host = await start(); await profile(host);
    input(host, '#profile-full-name', 'Updated name');
    submit(host); submit(host); fixture.detectChanges();
    expect(profiles.save).toHaveBeenCalledTimes(1);
    expect(host.querySelector<HTMLInputElement>('#profile-full-name')!.disabled).toBeTrue();
    expect(component.canLeave()).toBeFalse();
    rejectSave(new Error('Offline')); await settle();
    expect(host.querySelector<HTMLInputElement>('#profile-full-name')!.value).toBe('Updated name');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not save your profile');
    profiles.save.and.callFake(async (account, values) => ({ user: { ...account, ...values }, verificationEmail: null }));
    submit(host); await settle();
    expect(host.textContent).toContain('Profile saved.');
    expect(component.canLeave()).toBeTrue();
  });

  it('shows profile load errors and retries without affecting Appearance', async () => {
    profiles.load.and.rejectWith(new Error('Offline'));
    const host = await start();
    expect(host.textContent).toContain('Appearance');
    await profile(host);
    expect(host.textContent).toContain('Could not load your profile.');
    profiles.load.and.resolveTo(user);
    host.querySelector<HTMLButtonElement>('.profile-state button')!.click(); await settle();
    expect(host.querySelector<HTMLInputElement>('#profile-email')!.value).toBe(user.email);
  });

  it('preserves drafts between sections and confirms leaving an unsaved profile', async () => {
    const host = await start(); await profile(host);
    input(host, '#profile-full-name', 'Draft name');
    host.querySelectorAll<HTMLButtonElement>('.settings-nav button')[1].click(); await settle();
    await profile(host);
    expect(host.querySelector<HTMLInputElement>('#profile-full-name')!.value).toBe('Draft name');
    const overlays = TestBed.inject(OverlayContainer).getContainerElement();
    for (const [label, expected] of [['Keep editing', false], ['Discard changes', true]] as const) {
      const decision = firstValueFrom(component.canLeave() as Exclude<ReturnType<Settings['canLeave']>, boolean>);
      await settle();
      Array.from(overlays.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.trim() === label)!.click();
      expect(await decision).toBe(expected);
      await settle();
    }
  });

  it('explains email verification and handles a recent-login requirement', async () => {
    const host = await start(); await profile(host);
    input(host, '#profile-email', 'new@example.com');
    profiles.save.and.rejectWith({ code: 'auth/requires-recent-login' });
    submit(host); await settle();
    expect(host.textContent).toContain('Sign out and sign in again');
    expect(host.querySelector<HTMLInputElement>('#profile-email')!.value).toBe('new@example.com');
    profiles.save.and.resolveTo({ user, verificationEmail: 'new@example.com' });
    submit(host); await settle();
    expect(host.textContent).toContain('Check new@example.com');
    expect(host.textContent).toContain('Your sign-in email changes after verification.');
  });
});
