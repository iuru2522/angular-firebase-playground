import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService } from '@app/core/auth/auth.service';
import { SigninComponent } from './signin.component';

describe('SigninComponent', () => {
  it('shows a pending state and announces invalid credentials', async () => {
    const login = new Subject<never>();
    TestBed.configureTestingModule({
      imports: [SigninComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: { login: () => login } }],
    });
    const fixture = TestBed.createComponent(SigninComponent);
    const component = fixture.componentInstance;
    component.signinForm.setValue({ email: 'alex@example.com', password: 'invalid-password' });

    const request = component.onSubmit();
    expect(component.isSubmitting()).toBeTrue();
    login.error({ code: 'auth/invalid-credential' });
    await request;
    fixture.detectChanges();

    expect(component.isSubmitting()).toBeFalse();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent)
      .toContain('Email or password is incorrect');
  });

  it('shows a clear message when the Google popup is cancelled', async () => {
    TestBed.configureTestingModule({
      imports: [SigninComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            login: () => new Subject<never>(),
            loginWithGoogle: () => Promise.reject({ code: 'auth/popup-closed-by-user' }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SigninComponent);
    const component = fixture.componentInstance;

    await component.onGoogleSignIn();
    fixture.detectChanges();

    expect(component.isSubmitting()).toBeFalse();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent)
      .toContain('Google sign-in was cancelled');
  });

  it('navigates home after successful Google sign-in', async () => {
    TestBed.configureTestingModule({
      imports: [SigninComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            login: () => new Subject<never>(),
            loginWithGoogle: () => Promise.resolve({ uid: 'google-user' }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SigninComponent);
    const component = fixture.componentInstance;
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    await component.onGoogleSignIn();

    expect(router.navigate).toHaveBeenCalledWith(['/']);
    expect(component.error()).toBeNull();
  });
});
