export interface Bug {
  id: string;
  title: string;
  description: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'in-progress' | 'resolved' | 'closed';
  reporter: string;
  reportEmail?: string;
  assignee?: string;
  createdAt: Date;
  updatedAt: Date;
}
