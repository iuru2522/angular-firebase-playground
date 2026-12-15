import { inject, Injectable, signal } from '@angular/core';
import { BehaviorSubject, firstValueFrom, Observable, of } from 'rxjs';
import { UserService } from '@app/core/auth/state/user.service';
import { Bug } from '@app/features/bugs/models/bug.interface';
import { BugReportInput, BugRepository } from '@app/features/bugs/data-access/bug.repository';

@Injectable({ providedIn: 'root' })
export class BugService {
  private readonly repository = inject(BugRepository);
  private readonly userService = inject(UserService);
  private readonly bugsSubject = new BehaviorSubject<Bug[]>([]);
  readonly bugs$ = this.bugsSubject.asObservable();
  private readonly bugsSignal = signal<Bug[]>([]);
  readonly bugs = this.bugsSignal.asReadonly();

  addBug(bugData: Partial<Bug>): Observable<Bug> {
    const now = new Date();
    const newBug: Bug = {
      id: this.generateBugId(),
      title: bugData.title || '',
      description: bugData.description || '',
      severity: bugData.severity || 'medium',
      status: 'open',
      reporter: bugData.reporter || 'Current User',
      createdAt: now,
      updatedAt: now,
      ...bugData,
    };

    this.setBugs([...this.bugsSignal(), newBug]);
    return of(newBug);
  }

  getAllBugs(): Observable<Bug[]> {
    return of(this.bugsSignal());
  }

  async submitBug(bugData: BugReportInput): Promise<void> {
    const currentUser = await firstValueFrom(this.userService.getCurrentUser());
    if (!currentUser) throw new Error('User must be logged in to submit bugs.');
    await this.repository.create(bugData, {
      name: currentUser.displayName,
      email: currentUser.email,
    });
  }

  async loadBugs(): Promise<void> {
    this.setBugs(await this.repository.getAll());
  }

  getBugById(bugId: string): Promise<Bug | null> {
    return this.repository.getById(bugId);
  }

  async updateBug(bugId: string, bugData: BugReportInput): Promise<void> {
    await this.repository.update(bugId, bugData);
    this.setBugs(this.bugsSignal().map((bug) => bug.id === bugId
      ? { ...bug, ...bugData, updatedAt: new Date() }
      : bug));
  }

  private setBugs(bugs: Bug[]): void {
    this.bugsSubject.next(bugs);
    this.bugsSignal.set(bugs);
  }

  private generateBugId(): string {
    return 'BUG-' + Date.now().toString(36).toLowerCase();
  }
}
