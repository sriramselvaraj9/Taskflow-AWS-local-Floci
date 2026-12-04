import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  CircleDashed,
  Clock,
  Eye,
  FolderKanban,
  UserPlus,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import type React from 'react';
import { PriorityBadge, StatusBadge } from '@/components/ui/Badge';
import { useDashboardStatsQuery } from '@/hooks/useDashboard';
import { useProjectsQuery } from '@/hooks/useProjects';
import { useTasksQuery } from '@/hooks/useTasks';
import { cn, formatDate, isAdminRole } from '@/lib/utils';
import { useTaskStore } from '@/store/useTaskStore';

const TASK_STATUS_ICON: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  DONE: {
    icon: CheckCircle2,
    className: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
  },
  IN_PROGRESS: {
    icon: Clock,
    className: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
  },
  IN_REVIEW: {
    icon: Eye,
    className: 'bg-amber-50 text-amber-600 border-amber-200/80',
  },
  TODO: {
    icon: CircleDashed,
    className: 'bg-slate-100 text-slate-500 border-slate-200/80',
  },
};

export const DashboardOverview: React.FC = () => {
  const { data: session } = useSession();
  const {
    selectedProjectId,
    setSelectedTaskId,
    setInviteMemberOpen,
    setSelectedProjectIdForDetail,
  } = useTaskStore();

  // clientSide rendering to avoid session and stats mismatch on loading
  const { data: stats, isLoading } = useDashboardStatsQuery(selectedProjectId);
  const { data: projects = [] } = useProjectsQuery();
  const { data: allTasks = [] } = useTasksQuery();
  const { data: tasks = [] } = useTasksQuery({ projectId: selectedProjectId });

  const isAdmin = isAdminRole(session?.user);

  const userName = session?.user?.name || 'User';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning,' : hour < 17 ? 'Good afternoon,' : 'Good evening,';

  if (isLoading) {
    return (
      <div className="space-y-4 sm:space-y-6 animate-pulse">
        <div className="h-10 w-48 sm:w-64 bg-slate-200 rounded-xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 sm:h-32 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  const effectiveTasks = selectedProjectId && selectedProjectId !== 'ALL' ? tasks : allTasks;
  const userAssignedTasks = session?.user?.id
    ? effectiveTasks.filter((t) => t.assigneeId === session.user.id)
    : [];
  const assignedToMe = session?.user?.id ? userAssignedTasks.length : (stats?.totalTasks ?? 0);
  const openAssignedTasksCount = userAssignedTasks.filter((t) => t.status !== 'DONE').length;
  const overdueCount = stats?.overdueCount ?? 0;
  const activeProjectsCount = projects.filter((p) => p.status === 'ACTIVE').length;

  const totalEffectiveTasks = effectiveTasks.length;
  const completedCount = effectiveTasks.filter((t) => t.status === 'DONE').length;
  const completionPercentage =
    totalEffectiveTasks > 0 ? Math.round((completedCount / totalEffectiveTasks) * 100) : 0;

  return (
    <div className="space-y-4 sm:space-y-6 max-w-7xl">
      {/* Header Greeting + Admin Invite Member Button */}
      <div className="flex flex-row items-center justify-between gap-3">
        <div>
          <span className="text-xs sm:text-sm font-medium text-slate-500">{greeting}</span>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-1.5 sm:gap-2 mt-0.5">
            {userName} 👋
          </h1>
          <div className="text-[11px] sm:text-xs text-slate-400 font-medium mt-0.5 sm:mt-1">
            Workspace <span className="text-slate-300">/</span> Dashboard
          </div>
        </div>

        {/* Invite Member Action (Admin Only) */}
        {isAdmin && (
          <button
            onClick={() => setInviteMemberOpen(true)}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 bg-[#4f46e5] hover:bg-[#4338ca] text-white text-xs font-bold rounded-xl transition-all shadow-sm active:scale-[0.98] cursor-pointer shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="hidden xs:inline">Invite Member</span>
            <span className="xs:hidden">Invite</span>
          </button>
        )}
      </div>

      {/* 4 KPI Cards Grid: 2 Columns in a Row on Mobile/Tablets, 4 Columns on Desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4.5">
        {/* Card 1: Assigned to Me */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 shadow-card hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
              <CheckSquare className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="text-[10px] sm:text-xs font-semibold text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 sm:px-2.5 py-0.5 rounded-full">
              Tasks
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {assignedToMe}
            </div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-800 mt-0.5 sm:mt-1 truncate">
              Assigned to Me
            </div>
            <div className="text-[10px] sm:text-xs text-slate-400 font-medium mt-0.5 truncate">
              {openAssignedTasksCount} open tasks
            </div>
          </div>
        </div>

        {/* Card 2: Overdue Items */}
        <div className="bg-white border border-rose-200 rounded-2xl p-3.5 sm:p-5 shadow-card hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center border border-rose-100">
              <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="text-[10px] sm:text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 px-2 sm:px-2.5 py-0.5 rounded-full">
              Alert
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-rose-600 tracking-tight">
              {overdueCount}
            </div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-800 mt-0.5 sm:mt-1 truncate">
              Overdue Items
            </div>
            <div className="text-[10px] sm:text-xs text-slate-400 font-medium mt-0.5 truncate">
              Need attention
            </div>
          </div>
        </div>

        {/* Card 3: Active Projects */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 shadow-card hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
              <FolderKanban className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="text-[10px] sm:text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 sm:px-2.5 py-0.5 rounded-full">
              Active
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {activeProjectsCount}
            </div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-800 mt-0.5 sm:mt-1 truncate">
              Active Projects
            </div>
            <div className="text-[10px] sm:text-xs text-slate-400 font-medium mt-0.5 truncate">
              Across all teams
            </div>
          </div>
        </div>

        {/* Card 4: Completion Rate */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 shadow-card hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center border border-violet-100">
              <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="text-[10px] sm:text-xs font-semibold text-violet-600 bg-violet-50 border border-violet-100 px-2 sm:px-2.5 py-0.5 rounded-full">
              Progress
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {completionPercentage}%
            </div>
            <div className="text-[11px] sm:text-xs font-bold text-slate-800 mt-0.5 sm:mt-1 truncate">
              Completion Rate
            </div>
            <div className="text-[10px] sm:text-xs text-slate-400 font-medium mt-0.5 truncate">
              {completedCount} of {totalEffectiveTasks} completed
            </div>
          </div>
        </div>
      </div>

      {/* Recent Tasks & Active Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Left 2 Cols: Recent Tasks */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-card">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h3 className="text-sm font-bold text-slate-900">Recent Tasks</h3>
            <span className="text-[11px] sm:text-xs text-slate-400 font-medium">
              Latest {effectiveTasks.slice(0, 5).length} items
            </span>
          </div>

          <div className="flex flex-col gap-2.5 sm:gap-3">
            {effectiveTasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                No recent tasks in this workspace.
              </div>
            ) : (
              effectiveTasks.slice(0, 5).map((task) => {
                const statusMeta = TASK_STATUS_ICON[task.status] ?? TASK_STATUS_ICON.TODO;
                const StatusIcon = statusMeta.icon;
                return (
                <div
                  key={task.id}
                  onClick={() => setSelectedTaskId(task.id)}
                  className="group p-3 sm:p-3.5 bg-slate-50/80 hover:bg-slate-100/90 border border-slate-200/80 hover:border-slate-300 rounded-xl cursor-pointer transition-all duration-150 flex items-center justify-between gap-3 shadow-xs hover:shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-lg border flex items-center justify-center shrink-0',
                        statusMeta.className,
                      )}
                    >
                      <StatusIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-indigo-600 transition-colors truncate"
                        title={task.title}
                      >
                        {task.title}
                      </div>
                      <div className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5">
                        Due {formatDate(task.dueDate)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                    <div className="w-[78px] sm:w-[86px] flex justify-center">
                      <PriorityBadge
                        priority={task.priority}
                        className="w-full justify-center whitespace-nowrap px-1.5 py-0.5 text-[10px] sm:text-xs"
                      />
                    </div>
                    <div className="w-[92px] sm:w-[102px] flex justify-center">
                      <StatusBadge
                        status={task.status}
                        className="w-full justify-center whitespace-nowrap px-1.5 py-0.5 text-[10px] sm:text-xs"
                      />
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right 1 Col: Active Projects */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-card">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h3 className="text-sm font-bold text-slate-900">Active Projects</h3>
            <span className="text-[11px] sm:text-xs text-slate-400 font-medium">
              {projects.length} total
            </span>
          </div>

          <div className="flex flex-col gap-2.5 sm:gap-3">
            {projects.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                No active projects found.
              </div>
            ) : (
              projects.map((proj) => {
                const projectTaskCount = effectiveTasks.filter(
                  (t) => t.projectId === proj.id,
                ).length;
                return (
                  <div
                    key={proj.id}
                    onClick={() => setSelectedProjectIdForDetail(proj.id)}
                    className="group p-3 sm:p-3.5 bg-slate-50/80 hover:bg-slate-100/90 border border-slate-200/80 hover:border-slate-300 rounded-xl cursor-pointer transition-all duration-150 flex items-center justify-between gap-3 shadow-xs hover:shadow-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200/80 flex items-center justify-center shrink-0">
                        <FolderKanban className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-indigo-600 transition-colors truncate"
                          title={proj.name}
                        >
                          {proj.name}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5">
                          {projectTaskCount} {projectTaskCount === 1 ? 'task' : 'tasks'}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] sm:text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-white text-slate-700 border border-slate-200/90 shadow-xs shrink-0 group-hover:border-slate-300">
                      {proj.key}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
