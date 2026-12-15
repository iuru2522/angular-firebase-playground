import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { User as FirebaseUser } from 'firebase/auth';
import { of, throwError } from 'rxjs';
import { User, UserRole } from '@app/models';
import { AuthService } from '@app/core/auth/auth.service';
import { UserService } from '@app/core/auth/state/user.service';
import { ProfileService, ProfileValues } from './profile.service';

describe('ProfileService', () => {
  const user: User = { id: 'alex', displayName: 'Alex', email: 'alex@example.com', role: UserRole.REPORTER, isActive: true, createdAt: new Date(), updatedAt: new Date() };
  const values: ProfileValues = { displayName: ' Alex Morgan ', email: user.email, timeZone: 'Europe/Kyiv', language: 'uk' };
  let service: ProfileService;
  let users: jasmine.SpyObj<UserService>;
  let auth: jasmine.SpyObj<AuthService>;
  const identity = signal<FirebaseUser | null>(null);
  beforeEach(() => {
    identity.set({ uid: user.id, email: user.email } as FirebaseUser);
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['reloadCurrentUser', 'requestEmailChange', 'updateUserProfile'], { currentUser: identity });
    auth.reloadCurrentUser.and.resolveTo();
    auth.requestEmailChange.and.returnValue(of(undefined));
    auth.updateUserProfile.and.returnValue(of(undefined));
    users = jasmine.createSpyObj<UserService>('UserService', ['getCurrentUser', 'updateUserDocument']);
    users.getCurrentUser.and.returnValue(of(user));
    users.updateUserDocument.and.returnValue(of(undefined));
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }, { provide: UserService, useValue: users }] });
    service = TestBed.inject(ProfileService);
  });

  it('reloads Auth and uses its verified email when loading an existing profile', async () => {
    identity.set({ uid: user.id, email: 'verified@example.com' } as FirebaseUser);
    expect((await service.load()).email).toBe('verified@example.com');
    expect(auth.reloadCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('persists only editable profile fields for the current account and synchronizes the display name', async () => {
    const result = await service.save(user, values);
    expect(auth.updateUserProfile).toHaveBeenCalledOnceWith('Alex Morgan');
    expect(auth.requestEmailChange).not.toHaveBeenCalled();
    expect(users.updateUserDocument).toHaveBeenCalledOnceWith(user.id, {
      displayName: 'Alex Morgan', email: user.email, timeZone: 'Europe/Kyiv', language: 'uk', updatedAt: jasmine.any(Date),
    });
    expect(result.verificationEmail).toBeNull();
  });

  it('sends verification for a new email and keeps the verified address in Firestore', async () => {
    const result = await service.save(user, { ...values, email: 'new@example.com' });
    expect(auth.requestEmailChange).toHaveBeenCalledOnceWith('new@example.com');
    expect(result.verificationEmail).toBe('new@example.com');
    expect(result.user.email).toBe(user.email);
    expect(users.updateUserDocument.calls.mostRecent().args[1].email).toBe(user.email);
  });

  it('stops before updating the profile when email verification requires a recent login', async () => {
    auth.requestEmailChange.and.returnValue(throwError(() => ({ code: 'auth/requires-recent-login' })));
    await expectAsync(service.save(user, { ...values, email: 'new@example.com' })).toBeRejected();
    expect(auth.updateUserProfile).not.toHaveBeenCalled();
    expect(users.updateUserDocument).not.toHaveBeenCalled();
  });

  it('rejects saves if the signed-in account changes during an email request', async () => {
    auth.requestEmailChange.and.callFake(() => { identity.set(null); return of(undefined); });
    await expectAsync(service.save(user, { ...values, email: 'new@example.com' })).toBeRejected();
    expect(auth.updateUserProfile).not.toHaveBeenCalled();
    expect(users.updateUserDocument).not.toHaveBeenCalled();
  });

  it('propagates Firestore failures so the screen can retain and retry the draft', async () => {
    users.updateUserDocument.and.returnValue(throwError(() => new Error('Offline')));
    await expectAsync(service.save(user, values)).toBeRejectedWithError('Offline');
  });
});
