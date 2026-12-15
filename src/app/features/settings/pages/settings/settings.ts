import { ChangeDetectionStrategy, Component, computed, HostListener, inject, signal, TemplateRef, viewChild } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSelectModule } from '@angular/material/select';
import { map, Observable } from 'rxjs';
import { User, UserLanguage } from '@app/core/auth/models/user.interface';
import { ThemePreference, ThemeService } from '@app/features/settings/state/theme.service';
import { ProfileService } from '../../state/profile.service';

const timeZoneChoices = ['UTC', 'America/Toronto', 'America/New_York', 'Europe/Kyiv', 'Europe/Paris'];
function validTimeZone(value: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return !!value; } catch { return false; }
}
function defaultTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

@Component({
  selector: 'app-settings',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, MatSelectModule],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  private readonly profiles = inject(ProfileService);
  private readonly dialog = inject(MatDialog);
  private readonly discardDialog = viewChild<TemplateRef<unknown>>('discardDialog');
  protected readonly theme = inject(ThemeService);
  protected readonly section = signal<'profile' | 'appearance' | 'account'>('appearance');
  protected readonly loadState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  protected readonly profileNotice = signal('');
  protected readonly profileError = signal('');
  protected readonly themeNotice = signal('');
  private readonly user = signal<User | null>(null);
  protected readonly themes: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
  ];
  protected readonly languages: { value: UserLanguage; label: string }[] = [
    { value: 'en', label: 'English' }, { value: 'uk', label: 'Ukrainian' }, { value: 'fr', label: 'French' },
  ];
  protected readonly timeZones = computed(() => {
    const saved = this.user()?.timeZone;
    return saved && validTimeZone(saved) && !timeZoneChoices.includes(saved) ? [...timeZoneChoices, saved] : timeZoneChoices;
  });
  protected readonly form = new FormGroup({
    displayName: new FormControl('', { nonNullable: true, validators: [
      Validators.required, Validators.maxLength(120),
      (control: AbstractControl<string>) => control.value.trim() ? null : { required: true },
    ] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
    timeZone: new FormControl('UTC', { nonNullable: true, validators: control => validTimeZone(control.value) ? null : { timeZone: true } }),
    language: new FormControl<UserLanguage>('en', { nonNullable: true, validators: control => ['en', 'uk', 'fr'].includes(control.value) ? null : { language: true } }),
  });

  constructor() { void this.loadProfile(); }

  protected async loadProfile(): Promise<void> {
    this.loadState.set('loading');
    try {
      const user = await this.profiles.load();
      const timeZone = user.timeZone && validTimeZone(user.timeZone) ? user.timeZone : defaultTimeZone();
      this.user.set({ ...user, timeZone });
      this.form.reset({ displayName: user.displayName, email: user.email, timeZone,
        language: this.languages.some(language => language.value === user.language) ? user.language! : 'en' });
      this.loadState.set('ready');
    } catch {
      this.loadState.set('error');
    }
  }

  protected selectSection(section: 'profile' | 'appearance' | 'account'): void { this.section.set(section); }

  protected setTheme(preference: ThemePreference): void {
    const stored = this.theme.setPreference(preference);
    this.themeNotice.set(stored ? 'Theme preference saved on this device.' : 'Theme applied for this session. Your browser could not save the preference.');
  }

  protected async saveProfile(): Promise<void> {
    if (this.saving() || this.loadState() !== 'ready') return;
    this.profileNotice.set('');
    this.profileError.set('');
    this.form.markAllAsTouched();
    const user = this.user();
    if (this.form.invalid || !user) return;
    const values = this.form.getRawValue();
    this.saving.set(true);
    this.form.disable({ emitEvent: false });
    try {
      const result = await this.profiles.save(user, values);
      this.user.set(result.user);
      this.form.reset({ ...values, displayName: result.user.displayName, email: result.verificationEmail ?? result.user.email });
      this.profileNotice.set(result.verificationEmail
        ? `Profile saved. Check ${result.verificationEmail} to verify your new email address. Your sign-in email changes after verification.`
        : 'Profile saved.');
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
      this.profileError.set(code === 'auth/requires-recent-login'
        ? 'Sign out and sign in again before changing your email address. Your changes are still here.'
        : code === 'auth/email-already-in-use' ? 'This email address is already in use. Choose another address.'
        : code === 'auth/too-many-requests' ? 'Too many attempts. Wait a moment, then try again.'
        : 'Could not save your profile. Your changes are still here. Try again.');
    } finally {
      this.form.enable({ emitEvent: false });
      this.saving.set(false);
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.form.dirty || this.saving()) { event.preventDefault(); event.returnValue = ''; }
  }

  canLeave(): boolean | Observable<boolean> {
    if (this.saving()) return false;
    if (this.form.pristine) return true;
    const template = this.discardDialog();
    if (!template) return false;
    const id = 'discard-profile-changes';
    const dialog = this.dialog.getDialogById(id) ?? this.dialog.open<unknown, unknown, boolean>(template, {
      id, width: '28rem', autoFocus: 'first-tabbable', closeOnNavigation: false,
    });
    return dialog.afterClosed().pipe(map(discard => discard === true));
  }

}
