import { Routes } from '@angular/router';
import { LandingComponent } from './landing/landing.component';
import { SigninComponent } from './signin/signin.component';
import { AdminUsersComponent } from './admin/admin-users/admin-users.component';
import { UnauthorizedComponent } from './unauthorized/unauthorized.component';
import { RequireAuthComponent } from './require-auth/require-auth.component';
import { OfflineFallbackComponent } from './offline-fallback/offline-fallback.component';
import { FileBugComponent } from './file-bug/file-bug.component';
import { BugListComponent } from './bug-list/bug-list.component';
import { BugDetailsComponent } from './bug-details/bug-details.component';
import { authGuard, guestOnlyGuard } from './auth.guard';
import { RoleGuard } from './guards/role.guard';
import { UserRole } from './models';
import { AdminUsersTableComponent } from './admin/admin-users-table/admin-users-table.component';
import { TestCasesComponent } from './test-cases/test-cases.component';
import { TestCaseFormComponent } from './test-case-form/test-case-form.component';
import { TestCaseDetailsComponent } from './test-cases/test-case-details.component';
import { Settings } from './settings/settings';
import { RegisterComponent } from './register/register.component';
import { ForgotPasswordComponent } from './forgot-password/forgot-password.component';
import { AccountDeactivatedComponent } from './account-deactivated/account-deactivated.component';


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
    component: AdminUsersComponent,
    canActivate: [authGuard, RoleGuard],
    data: { roles: [UserRole.ADMIN] }
  },
  {
    path: 'admin/users-table',
    component: AdminUsersTableComponent,
    canActivate: [authGuard, RoleGuard],
    data: { roles: [UserRole.ADMIN] }
  },
  { path: 'settings', component: Settings, canActivate: [authGuard], canDeactivate: [(component: Settings) => component.canLeave()] },
  {
    path: 'test-cases',
    component: TestCasesComponent,
    canActivate: [authGuard]
  },
  {
    path: 'test-cases-form',
    component: TestCaseFormComponent,
    canActivate: [authGuard],
    canDeactivate: [(form: TestCaseFormComponent) => form.canLeave()]
  },
  {
    path: 'test-cases-form/:id',
    component: TestCaseFormComponent,
    canActivate: [authGuard],
    canDeactivate: [(form: TestCaseFormComponent) => form.canLeave()]
  },
  { path: 'test-cases/:id', component: TestCaseDetailsComponent, canActivate: [authGuard] },
  {
    path: 'require-auth',
    component: RequireAuthComponent,
    canActivate: [authGuard]
  },
  { path: 'register', component: RegisterComponent },
  { path: '**', redirectTo: '' }
];
