import { Injectable, signal } from '@angular/core';
import { Bug } from '@app/features/bugs/models/bug.interface';

@Injectable({ providedIn: 'root' })
export class BugListState {
  readonly search = signal('');
  readonly severity = signal<Bug['severity'] | ''>('');
  position: [number, number] = [0, 0];
}
