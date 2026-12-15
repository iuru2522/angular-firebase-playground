import { inject, Injectable } from '@angular/core';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { FirebaseInitService } from '@app/core/firebase/firebase-init.service';
import { Bug } from '@app/features/bugs/models/bug.interface';
import { bugConverter } from './bug.converter';

export type BugReportInput = Pick<Bug, 'title' | 'description' | 'severity'>;

@Injectable({ providedIn: 'root' })
export class BugRepository {
  private readonly firebase = inject(FirebaseInitService);
  private readonly bugs = collection(this.firebase.firestore, 'bugs').withConverter(bugConverter);

  async create(input: BugReportInput, reporter: { name: string; email: string }): Promise<void> {
    const now = new Date();
    await addDoc(this.bugs, {
      id: '',
      ...input,
      status: 'open',
      reporter: reporter.name,
      reportEmail: reporter.email,
      createdAt: now,
      updatedAt: now,
    });
  }

  async getAll(): Promise<Bug[]> {
    const snapshot = await getDocs(query(this.bugs, orderBy('createdAt', 'desc')));
    return snapshot.docs.map((bug) => bug.data());
  }

  async getById(id: string): Promise<Bug | null> {
    const snapshot = await getDoc(doc(this.bugs, id));
    return snapshot.exists() ? snapshot.data() : null;
  }

  async update(id: string, input: BugReportInput): Promise<void> {
    await updateDoc(doc(this.bugs, id), { ...input, updatedAt: new Date() });
  }
}
