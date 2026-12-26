import { Directive, TemplateRef, ViewContainerRef, DestroyRef, inject, input, effect } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap } from 'rxjs';
import { UserService } from '@app/core/auth/state/user.service';
import { UserRole } from '@app/core/auth/models/user-role.enum';

@Directive({
  selector: '[hasRole]',
  standalone: true
})
export class HasRoleDirective {
  private readonly destroyRef = inject(DestroyRef);
  private readonly roles$ = new Subject<UserRole[]>();

  hasRole = input<UserRole | UserRole[]>([]);

  constructor(
    private templateRef: TemplateRef<any>,
    private viewContainer: ViewContainerRef,
    private userService: UserService
  ) {
    // A single subscription for the directive's lifetime: switchMap drops
    // the previous role check whenever the input changes, instead of
    // stacking a new subscription on every updateView() call.
    this.roles$.pipe(
      switchMap(roles => this.userService.hasAnyRole(roles)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(hasRole => {
      this.viewContainer.clear();
      if (hasRole) {
        this.viewContainer.createEmbeddedView(this.templateRef);
      }
    });

    effect(() => {
      const roles = this.hasRole();
      const roleArray = Array.isArray(roles) ? roles : [roles];
      if (roleArray.length === 0) {
        this.viewContainer.clear();
        return;
      }
      this.roles$.next(roleArray);
    });
  }
}
