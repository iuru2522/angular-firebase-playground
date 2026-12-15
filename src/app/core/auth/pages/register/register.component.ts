import { ErrorStateMatcher } from '@angular/material/core';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { ReactiveFormsModule, FormGroup, FormControl, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '@app/core/auth/auth.service';
import { firstValueFrom } from 'rxjs';
interface RegisterForm {
  email: FormControl<string>;
  password: FormControl<string>;
  confirmPassword: FormControl<string>;
  displayName: FormControl<string>;
}
@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule],
  templateUrl: './register.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RegisterComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly showPassword = signal(false);
  readonly toggleVisibility = (visible: boolean) => !visible;
  readonly showConfirmation = signal(false);
  readonly confirmationErrors: ErrorStateMatcher = {
    isErrorState: (control, form) =>
      !!control && (control.touched || !!form?.submitted) &&
      (control.invalid || !!control.parent?.hasError('passwordMismatch')),
  };
  readonly isSubmitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  registerForm = new FormGroup<RegisterForm>({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email]
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6)]
    }),
    confirmPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required]
    }),
    displayName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)]
    })
  }, { validators: this.passwordMatchValidator });

  async onSubmit(): Promise<void> {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    if (!this.isSubmitting() && !this.successMessage()) {
      const { email, password } = this.registerForm.getRawValue();

      this.isSubmitting.set(true);
      this.error.set(null);
      this.successMessage.set(null);

      try {
        await firstValueFrom(this.authService.registerWithEmail(email, password));
        this.successMessage.set('Registration successful! Redirecting...');

        setTimeout(() => {
          this.router.navigate(['/']);
        }, 1500);

      } catch (error: unknown) {
        this.error.set(this.getErrorMessage(error));
      } finally {
        this.isSubmitting.set(false);
      }
    }
  }

  async onGoogleSignIn(): Promise<void> {
    if (this.isSubmitting() || this.successMessage()) return;
    try {
      this.isSubmitting.set(true);
      this.error.set(null);
      await this.authService.loginWithGoogle();
      this.router.navigate(['/']);
    } catch (error: unknown) {
      console.error('Google sign-in failed:', error);
      this.error.set(this.getErrorMessage(error));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
    const password = control.get('password')?.value;
    const confirmPassword = control.get('confirmPassword')?.value;
    
    return password === confirmPassword ? null : { passwordMismatch: true };
  }

  private getErrorMessage(error: unknown): string {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    switch (code) {
      case 'auth/email-already-in-use':
        return 'This email is already registered. Please use a different email or try signing in.';
      case 'auth/weak-password':
        return 'Password is too weak. Please use at least 6 characters.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/operation-not-allowed':
        return 'Email/password registration is not enabled. Please contact support.';
      default:
        return 'Registration failed. Please try again.';
    }
  }


}
