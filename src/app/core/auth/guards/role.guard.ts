import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, RedirectCommand, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Observable, of, timeout, catchError } from 'rxjs';
import { map, take } from 'rxjs/operators';
import { UserService } from '@app/core/auth/state/user.service';
import { UserRole } from '@app/core/auth/models/user-role.enum';

@Injectable({
  providedIn: 'root'
})
export class RoleGuard implements CanActivate {
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): Observable<boolean | UrlTree | RedirectCommand> {
    const requiredRoles = route.data?.['roles'] as UserRole[];

    return this.userService.getCurrentUser().pipe(
      take(1),
      timeout({ first: 10_000 }),
      map(user => {
        if (!user) return this.router.createUrlTree(['/']);
        if (!user.isActive) return this.router.createUrlTree(['/account-deactivated']);
        if (requiredRoles?.length && !requiredRoles.includes(user.role)) {
          return this.router.createUrlTree(['/unauthorized']);
        }
        return true;
      }),
      catchError(() => of(new RedirectCommand(this.router.createUrlTree(['/offline']), {
        state: { retryUrl: state.url },
      }))),
    );
  }
}
