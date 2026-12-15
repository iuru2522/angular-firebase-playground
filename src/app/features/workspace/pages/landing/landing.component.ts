import { MatButtonModule } from '@angular/material/button';
import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, EMPTY } from 'rxjs';
import { UserService } from '@app/core/auth/state/user.service';
import { WorkspaceComponent } from '../workspace/workspace.component';

@Component({
  selector: 'app-landing',
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, WorkspaceComponent],
})
export class LandingComponent {
  protected readonly user = toSignal(inject(UserService).getCurrentUserState().pipe(
    // The app shell handles authentication errors through its offline fallback.
    catchError(() => EMPTY),
  ));
}
