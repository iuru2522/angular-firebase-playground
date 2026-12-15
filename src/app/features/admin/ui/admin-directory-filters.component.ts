import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

export type AccountStatusFilter = 'all' | 'active' | 'inactive';

@Component({
  selector: 'app-admin-directory-filters',
  imports: [MatButtonModule],
  templateUrl: './admin-directory-filters.component.html',
  styleUrl: './admin-directory-filters.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDirectoryFiltersComponent {
  readonly search = input.required<string>();
  readonly status = input.required<AccountStatusFilter>();
  readonly filters = input.required<readonly AccountStatusFilter[]>();
  readonly searchChange = output<string>();
  readonly statusChange = output<AccountStatusFilter>();

  onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.searchChange.emit(event.target.value);
  }
}
