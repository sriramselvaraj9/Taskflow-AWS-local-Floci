import {
  CheckCircle2,
  CircleDashed,
  Clock,
  Columns3,
  Eye,
  Plus,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import type React from 'react';
import { useState } from 'react';
import { useColumnsQuery } from '@/hooks/useColumns';
import { useProjectsQuery } from '@/hooks/useProjects';
import { useUpdateTaskMutation } from '@/hooks/useTasks';
import { cn, isAdminRole, validateStatusTransition } from '@/lib/utils';
import { useTaskStore } from '@/store/useTaskStore';
import { toast } from '@/store/useToastStore';
import type { Task, TaskStatus } from '@/types';
import { TaskCard } from './TaskCard';

interface KanbanColumnProps {
  id: TaskStatus;
  title: string;
  tasks: Task[];
  accentColor?: string;
  dotColor?: string;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  canMoveLeft?: boolean;
  canMoveRight?: boolean;
}

const COLUMN_STATUS_ICON: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  TODO: {
    icon: CircleDashed,
    className: 'bg-slate-100 text-slate-600 border-slate-200/80',
  },
  IN_PROGRESS: {
    icon: Clock,
    className: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
  },
  IN_REVIEW: {
    icon: Eye,
    className: 'bg-amber-50 text-amber-600 border-amber-200/80',
  },
  DONE: {
    icon: CheckCircle2,
    className: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
  },
};

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  id,
  title,
  tasks,
}) => {
  const { data: session } = useSession();
  const [isDragOver, setIsDragOver] = useState(false);
  const { setCreateTaskOpen, openRestrictionModal } = useTaskStore();
  const updateTaskMutation = useUpdateTaskMutation();
  const { data: columns = [] } = useColumnsQuery();
  const { data: projects = [] } = useProjectsQuery();

  const isAdmin = isAdminRole(session?.user);
  const statusMeta = COLUMN_STATUS_ICON[id.toUpperCase()] ?? {
    icon: Columns3,
    className: 'bg-slate-100 text-slate-600 border-slate-200/80',
  };
  const StatusIcon = statusMeta.icon;

  const getStatusName = (st: string | null) => {
    if (!st) return '';
    return columns.find((c) => c.id === st)?.title || st.replace('_', ' ');
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);

    const rawPayload = e.dataTransfer.getData('application/x-taskflow-task');
    if (!rawPayload) return;

    let droppedTask: { id: string; status: TaskStatus; title: string; projectId?: string };
    try {
      droppedTask = JSON.parse(rawPayload);
    } catch {
      return;
    }

    if (!droppedTask?.id || droppedTask.status === id) return;

    const project = projects.find((p) => p.id === droppedTask.projectId);
    const validation = validateStatusTransition(droppedTask.status, id, columns);
    if (!validation.allowed) {
      openRestrictionModal({
        taskTitle: droppedTask.title,
        taskId: droppedTask.id,
        projectKey: project?.key || 'TASK',
        fromStatus: getStatusName(droppedTask.status),
        toStatus: getStatusName(id),
        remarks: validation.reason,
      });
      return;
    }

    updateTaskMutation.mutate(
      {
        id: droppedTask.id,
        updates: { status: id },
      },
      {
        onSuccess: () => {
          toast.success(`Moved "${droppedTask.title}" to ${title}`);
        },
        onError: (err: any) => {
          if (
            err.message?.toLowerCase().includes('restrict') ||
            err.message?.toLowerCase().includes('todo to done')
          ) {
            openRestrictionModal({
              taskTitle: droppedTask.title,
              taskId: droppedTask.id,
              projectKey: project?.key || 'TASK',
              fromStatus: getStatusName(droppedTask.status),
              toStatus: title,
              remarks: err.message,
            });
          } else {
            toast.error(err.message || 'Failed to move task');
          }
        },
      },
    );
  };

  return (
      <div
        onDragOver={handleDragOver}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col min-w-[270px] sm:min-w-[290px] flex-1 rounded-2xl bg-slate-200/50 border border-slate-200/80 transition-all duration-200 min-h-[520px] shrink-0',
          isDragOver && 'ring-2 ring-indigo-500/60 border-indigo-400 bg-indigo-50/40',
        )}
      >
        {/* Column header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200/60">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={cn(
                'w-6 h-6 rounded-md border flex items-center justify-center shrink-0',
                statusMeta.className,
              )}
            >
              <StatusIcon className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider truncate">
              {title}
            </span>
            <span className="text-xs text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded-full font-bold shrink-0">
              {tasks.length}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setCreateTaskOpen(true)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                title={`Add task to ${title}`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Cards list */}
        <div className="flex-1 flex flex-col gap-2.5 p-3 overflow-y-auto">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
          {tasks.length === 0 && (
            <div className="flex-1 flex items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-6 text-center">
              <p className="text-xs font-medium text-slate-400">No tasks in this column</p>
            </div>
          )}
        </div>
      </div>
  );
};
