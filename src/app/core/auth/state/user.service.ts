import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { concat, from, Observable, of, Subject } from 'rxjs';
import { filter, switchMap, map, shareReplay, startWith, tap } from 'rxjs/operators';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';

import { FirebaseInitService } from '@app/core/firebase/firebase-init.service';
import { User as AppUser } from '@app/core/auth/models/user.interface';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { UserRepository } from '@app/core/auth/data-access/user.repository';

@Injectable({ providedIn: 'root' })
export class UserService {
    private readonly firebase = inject(FirebaseInitService);
    private readonly platformId = inject(PLATFORM_ID);
    private readonly users = inject(UserRepository);
    private currentUserShared$: Observable<AppUser | null | undefined> | null = null;
    private readonly currentUserRefresh = new Subject<void>();

    getCurrentUserState(): Observable<AppUser | null | undefined> {
        if (!isPlatformBrowser(this.platformId)) return of(null);
        if (!this.currentUserShared$) {
            this.currentUserShared$ = new Observable<FirebaseUser | null>(subscriber => {
                return onAuthStateChanged(this.firebase.auth, user => subscriber.next(user));
            }).pipe(
                switchMap((authUser: FirebaseUser | null) => {
                    if (!authUser) return of(null);
                    return this.currentUserRefresh.pipe(
                        startWith(undefined),
                        switchMap(() => concat(
                            of(undefined),
                            from(this.users.getById(authUser.uid)).pipe(
                                switchMap((userDoc: AppUser | null) => {
                                    if (userDoc) return of(userDoc);
                                    const now = new Date();
                                    const newUser: AppUser = {
                                        id: authUser.uid,
                                        email: authUser.email ?? '',
                                        displayName: authUser.displayName ?? '',
                                        role: UserRole.REPORTER,
                                        isActive: true,
                                        createdAt: now,
                                        updatedAt: now
                                    };

                                    if (authUser.photoURL) {
                                        newUser.photoURL = authUser.photoURL;
                                    }
                                    return from(this.users.create(newUser)).pipe(
                                        switchMap(() => from(this.users.getById(authUser.uid)))
                                    );
                                }),
                                map(user => user ? { ...user, email: authUser.email ?? user.email } : null)
                            )
                        ))
                    );
                }),
                shareReplay({ bufferSize: 1, refCount: false })
            );
        }
        return this.currentUserShared$;
    }

    getCurrentUser(): Observable<AppUser | null> {
        return this.getCurrentUserState().pipe(
            filter((user): user is AppUser | null => user !== undefined)
        );
    }

    updateUserDocument(uid: string, data: Partial<AppUser>): Observable<void> {
        return from(this.users.update(uid, data)).pipe(tap(() => this.currentUserRefresh.next()));
    }

    hasRole(role: UserRole): Observable<boolean> {
        return this.getCurrentUser().pipe(
            map(user => user?.role === role || false)
        );
    }

    hasAnyRole(roles: UserRole[]): Observable<boolean> {
        return this.getCurrentUser().pipe(
            map(user => user ? roles.includes(user.role) : false)
        );
    }

}
