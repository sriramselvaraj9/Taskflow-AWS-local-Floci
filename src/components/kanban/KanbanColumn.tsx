import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useSession } from 'next-auth/react';
import type React from 'react';
import { useState } from 'react';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { useDeleteColumnMutation } from '@/hooks/useColumns';
import { cn, isAdminRole } from '@/lib/utils';
import { useTaskStore } from '@/store/useTaskStore';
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

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  id,
  title,
  tasks,
  dotColor = 'bg-slate-900 shadow-[0_0_6px_rgba(15,23,42,0.6)]',
  onMoveLeft,
  onMoveRight,
  canMoveLeft = false,
  canMoveRight = false,
}) => {
  const { data: session } = useSession();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const { setCreateTaskOpen } = useTaskStore();
  const deleteColumnMutation = useDeleteColumnMutation();

  const isAdmin = isAdminRole(session?.user);
  const isStaticColumn = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'].includes(id.toUpperCase());

  const handleDeleteConfirm = () => {
    deleteColumnMutation.mutate(id, {
      onSuccess: () => {
        setIsDeleteModalOpen(false);
      },
      onError: () => {
        setIsDeleteModalOpen(false);
      },
    });
  };

  return (
    <>
      <div className="flex flex-col min-w-[270px] sm:min-w-[290px] flex-1 rounded-2xl bg-slate-200/50 border border-slate-200/80 transition-all duration-200 min-h-[520px] shrink-0">
        {/* Column header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className={cn('w-2.5 h-2.5 rounded-full shrink-0', dotColor)} />
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider truncate">
              {title}
            </span>
            <span className="text-xs text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded-full font-bold shrink-0">
              {tasks.length}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setCreateTaskOpen(true)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                  title={`Add task to ${title}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                {!isStaticColumn && (onMoveLeft || onMoveRight) && (
                  <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg border border-slate-300/60">
                    <button
                      type="button"
                      onClick={onMoveLeft}
                      disabled={!canMoveLeft}
                      className={cn(
                        'p-1 rounded-md transition-colors',
                        canMoveLeft
                          ? 'text-slate-600 hover:text-indigo-600 hover:bg-white cursor-pointer'
                          : 'text-slate-300 cursor-not-allowed opacity-40',
                      )}
                      title={canMoveLeft ? `Move "${title}" left` : 'Already at first position'}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onMoveRight}
                      disabled={!canMoveRight}
                      className={cn(
                        'p-1 rounded-md transition-colors',
                        canMoveRight
                          ? 'text-slate-600 hover:text-indigo-600 hover:bg-white cursor-pointer'
                          : 'text-slate-300 cursor-not-allowed opacity-40',
                      )}
                      title={canMoveRight ? `Move "${title}" right` : 'Already at last position'}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {!isStaticColumn && (
                  <button
                    type="button"
                    onClick={() => setIsDeleteModalOpen(true)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title={`Delete custom column ${title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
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

      {/* Delete Column Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        title={tasks.length > 0 ? `Cannot Delete "${title}" Column` : `Delete "${title}" Column?`}
        description={
          tasks.length > 0
            ? `This column currently has ${tasks.length} task(s). You cannot delete a column that contains tasks. Please move all tasks to another column first, then delete it.`
            : `Are you sure you want to delete the "${title}" column? This action will remove the column from the board.`
        }
        confirmText="Delete Column"
        cancelText={tasks.length > 0 ? 'Got it' : 'Cancel'}
        hideConfirm={tasks.length > 0}
        isLoading={deleteColumnMutation.isPending}
        onConfirm={handleDeleteConfirm}
        onClose={() => setIsDeleteModalOpen(false)}
      />
    </>
  );
};
