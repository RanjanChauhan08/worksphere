export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done';
export type Priority = 'low' | 'medium' | 'high';

export interface Project {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'on_hold' | 'completed' | 'archived';
  priority: Priority;
  dueDate: string | null;
  taskCount?: number;
  doneCount?: number;
  version: number;
  createdAt: string;
}

export interface Task {
  id: string;
  key: string;
  number: number;
  projectId: string;
  projectName: string;
  milestoneId: string | null;
  parentTaskId: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: string | null;
  completedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  subtasks?: { id: string; title: string; status: TaskStatus; number: number }[];
  commentCount?: number;
  attachmentCount?: number;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export interface ActivityItem {
  id: number;
  type: string;
  actorName: string | null;
  actorKind: 'user' | 'system' | 'integration';
  payload: Record<string, unknown>;
  createdAt: string;
}
