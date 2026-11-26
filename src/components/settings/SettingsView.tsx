import {
  ChevronDown,
  ChevronUp,
  Columns3,
  Lock,
  Monitor,
  Moon,
  Palette,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import type React from 'react';
import { useState } from 'react';
import { AddColumnModal } from '@/components/kanban/AddColumnModal';
import { Button } from '@/components/ui/Button';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  useColumnsQuery,
  useDeleteColumnMutation,
  useReorderColumnsMutation,
} from '@/hooks/useColumns';
import { useTasksQuery } from '@/hooks/useTasks';
import { cn, isAdminRole } from '@/lib/utils';
import { type ThemeMode, useThemeStore } from '@/store/useThemeStore';
import type { BoardColumn } from '@/types';

const STATIC_COLUMN_IDS = new Set(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']);

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'light',
    label: 'Light',
    description: 'Clean bright workspace for daytime clarity.',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Reduced glare surface for low-light focus.',
    icon: Moon,
  },
  {
    id: 'system',
    label: 'System',
    description: 'Automatically matches your OS appearance.',
    icon: Monitor,
  },
];

export const SettingsView: React.FC = () => {
  const { data: session } = useSession();
  const isAdmin = isAdminRole(session?.user);
  const { theme, setTheme } = useThemeStore();

  const { data: columns = [], isLoading: isColumnsLoading } = useColumnsQuery();
  const { data: tasks = [] } = useTasksQuery();
  const reorderColumnsMutation = useReorderColumnsMutation();
  const deleteColumnMutation = useDeleteColumnMutation();

  const [isAddColumnOpen, setIsAddColumnOpen] = useState(false);
  const [columnToDelete, setColumnToDelete] = useState<BoardColumn | null>(null);

  const handleMoveColumn = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= columns.length) return;

    const newColumnIds = columns.map((c) => c.id);
    const temp = newColumnIds[index];
    newColumnIds[index] = newColumnIds[targetIndex];
    newColumnIds[targetIndex] = temp;

    reorderColumnsMutation.mutate(newColumnIds);
  };

  const columnTaskCount = columnToDelete
    ? tasks.filter((t) => t.status === columnToDelete.id).length
    : 0;

  const handleConfirmDelete = () => {
    if (!columnToDelete) return;
    deleteColumnMutation.mutate(columnToDelete.id, {
      onSuccess: () => setColumnToDelete(null),
      onError: () => setColumnToDelete(null),
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-8">
      {/* Page Header */}
      <div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Customize your workspace appearance and manage board workflow stages.
        </p>
      </div>

      {/* Appearance / Theme Section (All Users) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100 shrink-0">
            <Palette className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Appearance</h2>
            <p className="text-xs text-slate-500">
              Choose how TaskFlow looks for your account on this device.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEME_OPTIONS.map(({ id, label, description, icon: Icon }) => {
            const isSelected = theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                className={cn(
                  'flex flex-col items-start text-left p-3.5 rounded-xl border transition-all cursor-pointer',
                  isSelected
                    ? 'bg-indigo-50/70 border-indigo-500 ring-1 ring-indigo-500/30 shadow-xs'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100',
                )}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={cn(
                      'w-8 h-8 rounded-lg flex items-center justify-center border',
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200',
                    )}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  {isSelected && (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                      Active
                    </span>
                  )}
                </div>
                <span className="text-xs font-bold text-slate-900">{label}</span>
                <span className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  {description}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Board Workflow / Columns Section (Admin Only) */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100 shrink-0">
                <Columns3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Board Workflow Columns</h2>
                <p className="text-xs text-slate-500">
                  Add, reorder, or remove custom workflow stages on the Task Board.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setIsAddColumnOpen(true)}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add Column
            </Button>
          </div>

          {isColumnsLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {columns.map((col, index) => {
                const isStatic = STATIC_COLUMN_IDS.has(col.id.toUpperCase());
                const count = tasks.filter((t) => t.status === col.id).length;

                return (
                  <div
                    key={col.id}
                    className="flex items-center justify-between px-4 py-3 bg-white hover:bg-slate-50 transition-colors gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={cn(
                          'w-2.5 h-2.5 rounded-full shrink-0',
                          col.dotColor || 'bg-slate-900',
                        )}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 uppercase tracking-wider truncate">
                          {col.title}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {count} {count === 1 ? 'task' : 'tasks'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {isStatic ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          <Lock className="w-2.5 h-2.5" />
                          Default
                        </span>
                      ) : (
                        <>
                          <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                            Custom
                          </span>
                          <div className="flex items-center gap-1.5">
                            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                              <button
                                type="button"
                                onClick={() => handleMoveColumn(index, 'up')}
                                disabled={index === 0}
                                title={
                                  index === 0 ? 'Already first' : `Move "${col.title}" left/up`
                                }
                                className={cn(
                                  'p-1 rounded-md transition-colors',
                                  index > 0
                                    ? 'text-slate-600 hover:text-indigo-600 hover:bg-white cursor-pointer'
                                    : 'text-slate-300 cursor-not-allowed opacity-40',
                                )}
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveColumn(index, 'down')}
                                disabled={index === columns.length - 1}
                                title={
                                  index === columns.length - 1
                                    ? 'Already last'
                                    : `Move "${col.title}" right/down`
                                }
                                className={cn(
                                  'p-1 rounded-md transition-colors',
                                  index < columns.length - 1
                                    ? 'text-slate-600 hover:text-indigo-600 hover:bg-white cursor-pointer'
                                    : 'text-slate-300 cursor-not-allowed opacity-40',
                                )}
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => setColumnToDelete(col)}
                              title={`Delete custom column ${col.title}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <AddColumnModal isOpen={isAddColumnOpen} onClose={() => setIsAddColumnOpen(false)} />

      <ConfirmModal
        isOpen={Boolean(columnToDelete)}
        title={
          columnTaskCount > 0
            ? `Cannot Delete "${columnToDelete?.title}" Column`
            : `Delete "${columnToDelete?.title}" Column?`
        }
        description={
          columnTaskCount > 0
            ? `This column currently has ${columnTaskCount} task(s). You cannot delete a column that contains tasks. Please move all tasks to another column first, then delete it.`
            : `Are you sure you want to delete the "${columnToDelete?.title}" column? This action will remove the column from the board.`
        }
        confirmText="Delete Column"
        cancelText={columnTaskCount > 0 ? 'Got it' : 'Cancel'}
        hideConfirm={columnTaskCount > 0}
        isLoading={deleteColumnMutation.isPending}
        onConfirm={handleConfirmDelete}
        onClose={() => setColumnToDelete(null)}
      />
    </div>
  );
};
