import { Routes } from '@angular/router';
import { LandingComponent } from '@app/features/workspace/pages/landing/landing.component';
import { SigninComponent } from '@app/core/auth/pages/signin/signin.component';
import { UnauthorizedComponent } from '@app/core/auth/pages/unauthorized/unauthorized.component';
import { RequireAuthComponent } from '@app/core/auth/pages/require-auth/require-auth.component';
import { OfflineFallbackComponent } from '@app/core/runtime/offline-fallback/offline-fallback.component';
import { FileBugComponent } from '@app/features/bugs/pages/file-bug/file-bug.component';
import { BugListComponent } from '@app/features/bugs/pages/bug-list/bug-list.component';
import { BugDetailsComponent } from '@app/features/bugs/pages/bug-details/bug-details.component';
import { authGuard, guestOnlyGuard } from '@app/core/auth/auth.guard';
import { RoleGuard } from '@app/core/auth/guards/role.guard';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { AdminUsersTableComponent } from '@app/features/admin/pages/users/admin-users-table.component';
import { TestCasesComponent } from '@app/features/test-cases/pages/test-cases/test-cases.component';
import { TestCaseFormComponent } from '@app/features/test-cases/pages/test-case-form/test-case-form.component';
import { TestCaseDetailsComponent } from '@app/features/test-cases/pages/test-cases/test-case-details.component';
import { Settings } from '@app/features/settings/pages/settings/settings';
import { RegisterComponent } from '@app/core/auth/pages/register/register.component';
import { ForgotPasswordComponent } from '@app/core/auth/pages/forgot-password/forgot-password.component';
import { AccountDeactivatedComponent } from '@app/core/auth/pages/account-deactivated/account-deactivated.component';


const testCaseAccess = {
  canActivate: [authGuard, RoleGuard],
  data: { roles: [UserRole.QA_TESTER, UserRole.ADMIN] },
};

export const routes: Routes = [
  { path: '', component: LandingComponent },
  { path: 'signin', component: SigninComponent, canActivate: [guestOnlyGuard] },
  { path: 'register', component: RegisterComponent },
  { path: 'forgot-password', component: ForgotPasswordComponent, canActivate: [guestOnlyGuard] },
  { path: 'unauthorized', component: UnauthorizedComponent },
  { path: 'account-deactivated', component: AccountDeactivatedComponent },
  { path: 'offline', component: OfflineFallbackComponent },
  {
    path: 'file-bug',
    component: FileBugComponent,
    canActivate: [authGuard],
    canDeactivate: [(component: FileBugComponent) => component.canLeave()]
  },
  {
    path: 'bug-list',
    component: BugListComponent,
    canActivate: [authGuard]
  },
  {
    path: 'bug-details/:id',
    component: BugDetailsComponent,
    canActivate: [authGuard]
  },
  {
    path: 'bug-edit/:id',
    component: FileBugComponent,
    canActivate: [authGuard],
    canDeactivate: [(component: FileBugComponent) => component.canLeave()]
  },
  {
    path: 'admin/users',
    component: AdminUsersTableComponent,
    canActivate: [authGuard, RoleGuard],
    data: { roles: [UserRole.ADMIN] }
  },
  {
    path: 'admin/users-table',
    redirectTo: '/admin/users',
    pathMatch: 'full'
  },
  { path: 'settings', component: Settings, canActivate: [authGuard], canDeactivate: [(component: Settings) => component.canLeave()] },
  {
    path: 'test-cases',
    component: TestCasesComponent,
    ...testCaseAccess,
  },
  {
    path: 'test-cases/archive',
    component: TestCasesComponent,
    ...testCaseAccess,
    data: { ...testCaseAccess.data, archived: true },
  },
  {
    path: 'test-cases-form',
    component: TestCaseFormComponent,
    ...testCaseAccess,
    canDeactivate: [(form: TestCaseFormComponent) => form.canLeave()]
  },
  {
    path: 'test-cases-form/:id',
    component: TestCaseFormComponent,
    ...testCaseAccess,
    canDeactivate: [(form: TestCaseFormComponent) => form.canLeave()]
  },
  { path: 'test-cases/:id', component: TestCaseDetailsComponent, ...testCaseAccess },
  {
    path: 'require-auth',
    component: RequireAuthComponent,
    canActivate: [authGuard]
  },
  { path: 'register', component: RegisterComponent },
  { path: '**', redirectTo: '' }
];
