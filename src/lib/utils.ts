import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { TaskPriority, TaskStatus } from '@/types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return dateString;
  }
}

export function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return 'just now';
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
    if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d ago`;
    return formatDate(dateString);
  } catch {
    return dateString;
  }
}

export function isOverdue(dueDateString: string, status: TaskStatus): boolean {
  if (status === 'DONE') return false;
  try {
    const dueDate = new Date(dueDateString);
    const now = new Date();
    return dueDate.getTime() < now.getTime();
  } catch {
    return false;
  }
}

export function getPriorityBadgeColor(priority: TaskPriority): {
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  switch (priority) {
    case 'HIGH':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        border: 'border-amber-100',
        dot: 'bg-amber-500',
      };
    case 'MEDIUM':
      return {
        bg: 'bg-indigo-50',
        text: 'text-indigo-600',
        border: 'border-indigo-100',
        dot: 'bg-indigo-500',
      };
    case 'LOW':
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-600',
        border: 'border-slate-200',
        dot: 'bg-slate-400',
      };
  }
}

export function getStatusBadgeDetails(status: TaskStatus): {
  label: string;
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  switch (status) {
    case 'TODO':
      return {
        label: 'TODO',
        bg: 'bg-slate-100',
        text: 'text-slate-900 font-bold',
        border: 'border-slate-300',
        dot: 'bg-slate-900 shadow-[0_0_6px_rgba(15,23,42,0.6)]',
      };
    case 'IN_PROGRESS':
      return {
        label: 'In Progress',
        bg: 'bg-indigo-50',
        text: 'text-indigo-600',
        border: 'border-indigo-100',
        dot: 'bg-indigo-500',
      };
    case 'IN_REVIEW':
      return {
        label: 'In Review',
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        border: 'border-amber-100',
        dot: 'bg-amber-500',
      };
    case 'DONE':
      return {
        label: 'Done',
        bg: 'bg-emerald-50',
        text: 'text-emerald-700',
        border: 'border-emerald-100',
        dot: 'bg-emerald-500',
      };
    default:
      return {
        label: String(status).replace(/_/g, ' '),
        bg: 'bg-purple-50',
        text: 'text-purple-700',
        border: 'border-purple-200',
        dot: 'bg-purple-500',
      };
  }
}

export function getUserInitials(name: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(' ');
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

/**
 * Validates step-by-step task status progression:
 * TODO -> IN_PROGRESS -> IN_REVIEW -> DONE
 */
export function validateStatusTransition(
  fromStatus: string | null | undefined,
  toStatus: string | null | undefined,
  columns?: { id: string; title?: string; order?: number }[],
): { allowed: boolean; reason?: string } {
  if (!fromStatus || !toStatus) return { allowed: true };

  const from = fromStatus.toUpperCase();
  const to = toStatus.toUpperCase();

  if (from === to) return { allowed: true };

  // Dynamic sequential workflow based on board column order (0 -> 1 -> 2 -> ...)
  if (columns && columns.length > 0) {
    const ordered = [...columns].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const fromIdx = ordered.findIndex((c) => c.id.toUpperCase() === from);
    const toIdx = ordered.findIndex((c) => c.id.toUpperCase() === to);

    if (fromIdx !== -1 && toIdx !== -1) {
      if (toIdx > fromIdx + 1) {
        const fromLabel = ordered[fromIdx].title || from;
        const toLabel = ordered[toIdx].title || to;
        const nextCol = ordered[fromIdx + 1];
        const nextLabel = nextCol.title || nextCol.id;
        return {
          allowed: false,
          reason: `Workflow rule restricts skipping steps: cannot move directly from ${fromLabel} to ${toLabel}. Tasks must move one step at a time (next step: ${nextLabel}).`,
        };
      }
      return { allowed: true };
    }
  }

  // Fallback step-by-step workflow: TODO -> IN_PROGRESS -> IN_REVIEW -> DONE
  if (from === 'TODO') {
    if (to === 'DONE') {
      return {
        allowed: false,
        reason:
          'Workflow rule restricts skipping steps: cannot move directly from TO DO to DONE. Tasks must move step-by-step: To Do → In Progress → In Review → Done.',
      };
    }
    if (to === 'IN_REVIEW') {
      return {
        allowed: false,
        reason:
          'Workflow rule restricts skipping steps: cannot move directly from TO DO to IN REVIEW. Tasks must first move to IN PROGRESS.',
      };
    }
  }

  if (from === 'IN_PROGRESS') {
    if (to === 'DONE') {
      return {
        allowed: false,
        reason:
          'Workflow rule restricts skipping steps: cannot move directly from IN PROGRESS to DONE. Tasks must first move to IN REVIEW for verification before marking as DONE.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Robustly checks if a user session or user object has administrative privileges,
 * handling case-insensitivity, master admin emails, and undefined properties.
 */
export function isAdminRole(
  userOrRole?: { role?: string; email?: string; id?: string } | string | null,
): boolean {
  if (!userOrRole) return false;
  if (typeof userOrRole === 'string') {
    return userOrRole.toUpperCase() === 'ADMIN';
  }
  return Boolean(userOrRole.role && String(userOrRole.role).toUpperCase() === 'ADMIN');
}
