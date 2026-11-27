import React, { useState } from 'react';
import { Flame, ArrowUpRight } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { JOB_PRIORITIES, type JobPriority } from '../types/tempad';
import { formatDateValue, getDeadlineIndicator } from '../utils/formatters';

export const PriorityView: React.FC = () => {
  const { jobs, preferences, updateJob, setActiveView, setSelectedJobId, globalSearch } =
    useTemPad();
  const [sortBy, setSortBy] = useState<'deadline' | 'created'>('deadline');

  const q = globalSearch.trim().toLowerCase();
  const activeJobs = jobs
    .filter((j) => !j.archived && j.status !== 'Completed')
    .filter((j) =>
      !q
        ? true
        : j.clientName.toLowerCase().includes(q) || j.jobTitle.toLowerCase().includes(q)
    );

  const orderedPriorities: JobPriority[] = ['Urgent', 'High', 'Normal', 'Low'];

  const sortJobs = (list: typeof activeJobs) =>
    [...list].sort((a, b) => {
      if (sortBy === 'deadline') {
        const da = a.deadline ? Date.parse(a.deadline) : Number.MAX_SAFE_INTEGER;
        const db = b.deadline ? Date.parse(b.deadline) : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            Priority Management
          </h1>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Re-prioritize active client work without leaving this board.
          </p>
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'deadline' | 'created')}
          className="rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
        >
          <option value="deadline">Sort by Deadline</option>
          <option value="created">Sort by Date Created</option>
        </select>
      </div>

      <div className="space-y-5">
        {orderedPriorities.map((level) => {
          const groupJobs = sortJobs(activeJobs.filter((j) => j.priority === level));
          const isUrgent = level === 'Urgent';
          const isHigh = level === 'High';

          return (
            <section
              key={level}
              className={`rounded-2xl bg-white dark:bg-[#141715] border p-4 sm:p-5 space-y-3 ${
                isUrgent
                  ? 'border-red-500/45'
                  : isHigh
                    ? 'border-amber-500/40'
                    : 'border-[#DCE3DE] dark:border-[#343B36]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {(isUrgent || isHigh) && (
                    <Flame
                      className={`h-4 w-4 ${isUrgent ? 'text-red-500' : 'text-amber-500'}`}
                    />
                  )}
                  <h2 className="font-display text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
                    {level} Priority
                  </h2>
                </div>
                <span className="font-mono-num text-xs text-[#929D95] dark:text-[#737D76]">
                  {groupJobs.length}
                </span>
              </div>

              {groupJobs.length === 0 ? (
                <p className="text-xs text-[#929D95] dark:text-[#737D76]">
                  No jobs marked as {level}.
                </p>
              ) : (
                <div className="divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
                  {groupJobs.map((job) => {
                    const ind = getDeadlineIndicator(job.deadline, false);
                    return (
                      <div
                        key={job.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveView('jobs');
                            setSelectedJobId(job.id);
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer group"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2] group-hover:text-[#299E49] dark:group-hover:text-[#62E66B] truncate">
                              {job.clientName}
                            </span>
                            <ArrowUpRight className="h-3.5 w-3.5 text-[#929D95] opacity-0 group-hover:opacity-100 transition" />
                          </div>
                          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] truncate">
                            {job.jobTitle || job.category}
                            {job.deadline
                              ? ` · ${formatDateValue(job.deadline, preferences.dateFormat)}`
                              : ''}
                            {ind ? ` (${ind.label})` : ''}
                          </p>
                        </button>

                        <select
                          aria-label={`Priority for ${job.clientName}`}
                          value={job.priority}
                          onChange={(e) =>
                            updateJob(
                              job.id,
                              { priority: e.target.value as JobPriority },
                              {
                                action: 'Priority changed',
                                detail: `${job.clientName} set to ${e.target.value}`,
                              }
                            )
                          }
                          className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] shrink-0"
                        >
                          {JOB_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
