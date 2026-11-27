import React from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { formatDateValue, getDeadlineIndicator } from '../utils/formatters';

export const OverviewView: React.FC = () => {
  const {
    jobs,
    tasks,
    activity,
    preferences,
    setActiveView,
    setSelectedJobId,
  } = useTemPad();

  const nonArchived = jobs.filter((j) => !j.archived);
  const activeJobs = nonArchived.filter((j) => j.status !== 'Completed');
  const pendingJobs = nonArchived.filter(
    (j) => j.status === 'Not Started' || j.status === 'Awaiting Client'
  );
  const completedJobs = nonArchived.filter((j) => j.status === 'Completed');
  const overdueJobs = activeJobs.filter((j) => {
    const ind = getDeadlineIndicator(j.deadline, false);
    return ind?.label === 'Overdue';
  });

  const upcomingDeadlines = [...activeJobs]
    .filter((j) => Boolean(j.deadline))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .slice(0, 6);

  const todaysTasks = tasks.filter((t) => !t.completed).slice(0, 6);
  const totalNonArchived = nonArchived.length || 1;

  const statusBreakdown = [
    {
      label: 'In Progress',
      count: nonArchived.filter((j) => j.status === 'In Progress').length,
      color: 'bg-[#299E49] dark:bg-[#62E66B]',
    },
    {
      label: 'Awaiting Client',
      count: nonArchived.filter((j) => j.status === 'Awaiting Client').length,
      color: 'bg-amber-500',
    },
    {
      label: 'Not Started',
      count: nonArchived.filter((j) => j.status === 'Not Started').length,
      color: 'bg-slate-400 dark:bg-[#737D76]',
    },
    {
      label: 'Completed',
      count: completedJobs.length,
      color: 'bg-emerald-700 dark:bg-emerald-400/70',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            Overview
          </h1>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            A concise snapshot of your client workload, deadlines, and daily tasks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveView('jobs')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
        >
          Go to My Jobs
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Compact Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Active Jobs', value: activeJobs.length, icon: Briefcase, tone: 'text-[#299E49] dark:text-[#62E66B]' },
          { label: 'Pending / Awaiting', value: pendingJobs.length, icon: Clock, tone: 'text-amber-500' },
          { label: 'Completed', value: completedJobs.length, icon: CheckCircle2, tone: 'text-emerald-600 dark:text-[#62E66B]' },
          { label: 'Overdue', value: overdueJobs.length, icon: AlertCircle, tone: 'text-red-500' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#65716A] dark:text-[#A5ADA7]">{stat.label}</span>
                <Icon className={`h-4 w-4 ${stat.tone}`} />
              </div>
              <p className="mt-2 font-mono-num text-2xl font-bold text-[#18211B] dark:text-[#F2F5F2]">
                {stat.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Simple Workload Distribution Bar */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3">
        <h2 className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
          Workload Distribution
        </h2>
        <div className="h-2.5 w-full rounded-full bg-[#F6F8F6] dark:bg-[#222824] overflow-hidden flex">
          {statusBreakdown.map((item) => {
            const width = `${(item.count / totalNonArchived) * 100}%`;
            return item.count > 0 ? (
              <div key={item.label} className={`${item.color} h-full`} style={{ width }} />
            ) : null;
          })}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#65716A] dark:text-[#A5ADA7]">
          {statusBreakdown.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${item.color}`} />
              {item.label}: <span className="font-mono-num font-semibold text-[#18211B] dark:text-[#F2F5F2]">{item.count}</span>
            </span>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Upcoming Deadlines */}
        <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
              Upcoming Deadlines
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('upcoming')}
              className="text-xs text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
            >
              See schedule
            </button>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <p className="text-xs text-[#929D95] dark:text-[#737D76]">
              No upcoming job deadlines scheduled.
            </p>
          ) : (
            <div className="divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
              {upcomingDeadlines.map((job) => {
                const ind = getDeadlineIndicator(job.deadline, false);
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => {
                      setActiveView('jobs');
                      setSelectedJobId(job.id);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-80 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#18211B] dark:text-[#F2F5F2] truncate">
                        {job.clientName}
                      </p>
                      <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] font-mono-num">
                        {formatDateValue(job.deadline, preferences.dateFormat)}
                      </p>
                    </div>
                    {ind && (
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          ind.tone === 'danger'
                            ? 'text-red-500'
                            : ind.tone === 'warning'
                              ? 'text-amber-500'
                              : 'text-[#65716A] dark:text-[#A5ADA7]'
                        }`}
                      >
                        {ind.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Open Quick Tasks */}
        <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
              Today&apos;s Quick Tasks
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('tasks')}
              className="text-xs text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
            >
              Open Quick Tasks
            </button>
          </div>
          {todaysTasks.length === 0 ? (
            <p className="text-xs text-[#929D95] dark:text-[#737D76]">
              No pending quick tasks.
            </p>
          ) : (
            <div className="divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
              {todaysTasks.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#18211B] dark:text-[#F2F5F2] truncate">
                    {t.title}
                  </span>
                  <span className="text-[#65716A] dark:text-[#737D76] shrink-0">
                    {t.priority}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Activity */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3">
        <h2 className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
          Recent Activity
        </h2>
        {activity.length === 0 ? (
          <p className="text-xs text-[#929D95] dark:text-[#737D76]">
            Workspace activity will appear here automatically.
          </p>
        ) : (
          <div className="space-y-2">
            {activity.slice(0, 8).map((act) => (
              <div
                key={act.id}
                className="flex items-center justify-between gap-3 text-xs border-b border-[#DCE3DE]/60 dark:border-[#343B36]/60 pb-2 last:border-0"
              >
                <p className="text-[#18211B] dark:text-[#F2F5F2] truncate">
                  <span className="font-semibold">{act.action}</span> —{' '}
                  <span className="text-[#65716A] dark:text-[#A5ADA7]">{act.detail}</span>
                </p>
                <span className="font-mono-num text-[11px] text-[#929D95] dark:text-[#737D76] shrink-0">
                  {formatDateValue(act.createdAtMs, preferences.dateFormat)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
