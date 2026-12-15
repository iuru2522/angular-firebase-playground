import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { User, UserLanguage } from '@app/core/auth/models/user.interface';
import { AuthService } from '@app/core/auth/auth.service';
import { UserService } from '@app/core/auth/state/user.service';

export interface ProfileValues {
  displayName: string;
  email: string;
  timeZone: string;
  language: UserLanguage;
}

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);

  async load(): Promise<User> {
    await this.auth.reloadCurrentUser();
    const user = await firstValueFrom(this.users.getCurrentUser());
    const identity = this.auth.currentUser();
    if (!user || !identity || identity.uid !== user.id) throw new Error('Your session has ended. Sign in again.');
    return { ...user, email: identity.email ?? user.email };
  }

  async save(user: User, values: ProfileValues): Promise<{ user: User; verificationEmail: string | null }> {
    const identity = this.auth.currentUser();
    if (!identity || identity.uid !== user.id) throw new Error('Your session has ended. Sign in again.');
    const email = values.email.trim();
    const verificationEmail = email !== (identity.email ?? user.email) ? email : null;
    if (verificationEmail) await firstValueFrom(this.auth.requestEmailChange(verificationEmail));
    if (this.auth.currentUser()?.uid !== user.id) throw new Error('Your session has ended. Sign in again.');
    await firstValueFrom(this.auth.updateUserProfile(values.displayName.trim()));
    if (this.auth.currentUser()?.uid !== user.id) throw new Error('Your session has ended. Sign in again.');
    const update = {
      displayName: values.displayName.trim(),
      email: identity.email ?? user.email,
      timeZone: values.timeZone,
      language: values.language,
      updatedAt: new Date(),
    };
    await firstValueFrom(this.users.updateUserDocument(user.id, update));
    return { user: { ...user, ...update }, verificationEmail };
  }
}
