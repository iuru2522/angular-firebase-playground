import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UserRole } from '@app/core/auth/models/user-role.enum';

@Component({
  selector: 'app-admin-role-overview',
  templateUrl: './admin-role-overview.component.html',
  styleUrl: './admin-role-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminRoleOverviewComponent {
  readonly roles = input.required<readonly UserRole[]>();
  readonly labels = input.required<Readonly<Record<UserRole, string>>>();
  readonly descriptions = input.required<Readonly<Record<UserRole, string>>>();
}
