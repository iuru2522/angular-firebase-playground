import { inject, Injectable } from '@angular/core';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { User } from '@app/core/auth/models/user.interface';
import { UserRole } from '@app/core/auth/models/user-role.enum';
import { FirebaseInitService } from '@app/core/firebase/firebase-init.service';
import { userConverter } from './user.converter';

@Injectable({ providedIn: 'root' })
export class UserRepository {
  private readonly firebase = inject(FirebaseInitService);
  private readonly users = collection(this.firebase.firestore, 'users').withConverter(userConverter);

  async getById(uid: string): Promise<User | null> {
    const snapshot = await getDoc(doc(this.users, uid));
    return snapshot.exists() ? snapshot.data() : null;
  }

  async getAll(): Promise<User[]> {
    const snapshot = await getDocs(this.users);
    return snapshot.docs.map((user) => user.data());
  }

  async create(user: User): Promise<void> {
    await setDoc(doc(this.users, user.id), user);
  }

  async update(uid: string, data: Partial<User>): Promise<void> {
    await updateDoc(doc(this.users, uid), data);
  }

  async updateRole(uid: string, role: UserRole): Promise<void> {
    await this.update(uid, { role, updatedAt: new Date() });
  }

  async updateStatus(uid: string, isActive: boolean): Promise<void> {
    await this.update(uid, { isActive, updatedAt: new Date() });
  }
}
