import { FirestoreDataConverter, Timestamp, WithFieldValue } from 'firebase/firestore';
import { User } from '@app/core/auth/models/user.interface';
import { UserRole } from '@app/core/auth/models/user-role.enum';

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  throw new Error('Invalid user document date.');
}

export const userConverter: FirestoreDataConverter<User> = {
  toFirestore(user: WithFieldValue<User>) {
    const { id, ...data } = user;
    return data;
  },
  fromFirestore(snapshot, options): User {
    const data = snapshot.data(options) as Record<string, unknown>;
    const roles = Object.values(UserRole);
    if (
      typeof data['email'] !== 'string' ||
      typeof data['displayName'] !== 'string' ||
      typeof data['role'] !== 'string' ||
      !roles.includes(data['role'] as UserRole) ||
      typeof data['isActive'] !== 'boolean'
    ) {
      throw new Error('Invalid user document.');
    }

    return {
      id: snapshot.id,
      email: data['email'],
      displayName: data['displayName'],
      role: data['role'] as UserRole,
      isActive: data['isActive'],
      ...(typeof data['photoURL'] === 'string' ? { photoURL: data['photoURL'] } : {}),
      ...(typeof data['timeZone'] === 'string' ? { timeZone: data['timeZone'] } : {}),
      ...(typeof data['language'] === 'string' ? { language: data['language'] as User['language'] } : {}),
      createdAt: toDate(data['createdAt']),
      updatedAt: toDate(data['updatedAt']),
    };
  },
};
