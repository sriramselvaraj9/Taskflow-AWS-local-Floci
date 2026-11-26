import { RotateCcw, Search } from 'lucide-react';
import type React from 'react';
import { useColumnsQuery, useReorderColumnsMutation } from '@/hooks/useColumns';
import { useTaskStore } from '@/store/useTaskStore';
import type { Task } from '@/types';
import { KanbanColumn } from './KanbanColumn';

interface KanbanBoardProps {
  tasks: Task[];
  isLoading?: boolean;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({ tasks, isLoading }) => {
  const { searchQuery, setSearchQuery } = useTaskStore();
  const { data: columns = [], isLoading: isColumnsLoading } = useColumnsQuery();
  const reorderColumnsMutation = useReorderColumnsMutation();

  const handleMoveColumn = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= columns.length) return;

    const newColumnIds = columns.map((c) => c.id);
    const temp = newColumnIds[index];
    newColumnIds[index] = newColumnIds[targetIndex];
    newColumnIds[targetIndex] = temp;

    reorderColumnsMutation.mutate(newColumnIds);
  };

  if (isLoading || isColumnsLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 py-4">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-[500px] rounded-2xl bg-surface-base/40 border border-white/8 p-4 animate-pulse space-y-3"
          >
            <div className="h-5 w-28 bg-white/10 rounded-lg mb-4" />
            <div className="h-28 bg-surface-elevated rounded-xl" />
            <div className="h-28 bg-surface-elevated rounded-xl" />
            <div className="h-28 bg-surface-elevated rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-6 pt-1">
      {/* Search No Results alert */}
      {searchQuery && tasks.length === 0 && (
        <div className="p-3.5 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-between text-xs text-slate-700 shadow-xs">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              No tasks found matching <strong>&ldquo;{searchQuery}&rdquo;</strong>.
            </span>
          </div>
          <button
            onClick={() => setSearchQuery('')}
            className="flex items-center gap-1 font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear Search</span>
          </button>
        </div>
      )}

      {/* Active Kanban Columns */}
      <div className="flex gap-4 overflow-x-auto select-none min-h-[calc(100vh-340px)] pb-4 items-stretch">
        {columns.map((col, index) => {
          const columnTasks = tasks.filter((task) => task.status === col.id);
          return (
            <KanbanColumn
              key={col.id}
              id={col.id}
              title={col.title}
              tasks={columnTasks}
              accentColor={col.accentColor}
              dotColor={col.dotColor}
              onMoveLeft={() => handleMoveColumn(index, 'left')}
              onMoveRight={() => handleMoveColumn(index, 'right')}
              canMoveLeft={index > 0}
              canMoveRight={index < columns.length - 1}
            />
          );
        })}
      </div>
    </div>
  );
};
