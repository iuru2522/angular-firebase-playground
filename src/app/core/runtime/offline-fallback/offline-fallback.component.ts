import { MatButtonModule } from '@angular/material/button';
import { Component, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-offline-fallback',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule],
  templateUrl: './offline-fallback.component.html'
})
export class OfflineFallbackComponent {
  private readonly location = inject(Location);

  retry(): void {
    const state = this.location.getState() as { retryUrl?: unknown } | null;
    if (typeof state?.retryUrl === 'string' && state.retryUrl.startsWith('/')) {
      const target = this.location.prepareExternalUrl(state.retryUrl);
      if (target.startsWith('/')) {
        window.location.replace(window.location.origin + target);
        return;
      }
    }
    window.location.reload();
  }
}
