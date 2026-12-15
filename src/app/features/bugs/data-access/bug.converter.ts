import { FirestoreDataConverter, Timestamp, WithFieldValue } from 'firebase/firestore';
import { Bug } from '@app/features/bugs/models/bug.interface';

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  throw new Error('Invalid bug document date.');
}

export const bugConverter: FirestoreDataConverter<Bug> = {
  toFirestore(bug: WithFieldValue<Bug>) {
    const { id, ...data } = bug;
    return data;
  },
  fromFirestore(snapshot, options): Bug {
    const data = snapshot.data(options) as Record<string, unknown>;
    const severities = ['critical', 'high', 'medium', 'low'];
    const statuses = ['open', 'in-progress', 'resolved', 'closed'];
    if (
      typeof data['title'] !== 'string' ||
      typeof data['description'] !== 'string' ||
      typeof data['severity'] !== 'string' ||
      !severities.includes(data['severity']) ||
      typeof data['status'] !== 'string' ||
      !statuses.includes(data['status']) ||
      typeof data['reporter'] !== 'string'
    ) {
      throw new Error('Invalid bug document.');
    }

    return {
      id: snapshot.id,
      title: data['title'],
      description: data['description'],
      severity: data['severity'] as Bug['severity'],
      status: data['status'] as Bug['status'],
      reporter: data['reporter'],
      ...(typeof data['reportEmail'] === 'string' ? { reportEmail: data['reportEmail'] } : {}),
      ...(typeof data['assignee'] === 'string' ? { assignee: data['assignee'] } : {}),
      createdAt: toDate(data['createdAt']),
      updatedAt: toDate(data['updatedAt']),
    };
  },
};
