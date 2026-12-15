import { Component, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '@app/core/auth/auth.service';
import { GoogleSsoDirective } from '../../ui/google-sso.directive';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  standalone: true,
  imports: [CommonModule, GoogleSsoDirective]
})
export class LoginComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      this.authService.authState$.subscribe((user: any) => {
        if (user) {
          this.router.navigate(['/']);
        }
      });
    });
  }
}
