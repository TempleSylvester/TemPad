import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { formatDateValue, getDeadlineIndicator } from '../utils/formatters';

export const UpcomingView: React.FC = () => {
  const { jobs, preferences, updateJob, setActiveView, setSelectedJobId } = useTemPad();
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const scheduledJobs = useMemo(
    () =>
      jobs
        .filter((j) => !j.archived && j.status !== 'Completed' && Boolean(j.deadline))
        .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline)),
    [jobs]
  );

  const buckets = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const oneDay = 24 * 60 * 60 * 1000;

    const overdue: typeof scheduledJobs = [];
    const today: typeof scheduledJobs = [];
    const tomorrow: typeof scheduledJobs = [];
    const thisWeek: typeof scheduledJobs = [];
    const later: typeof scheduledJobs = [];

    scheduledJobs.forEach((job) => {
      const target = new Date(`${job.deadline}T00:00:00`);
      const targetMs = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
      const diffDays = Math.round((targetMs - startOfToday) / oneDay);

      if (diffDays < 0) overdue.push(job);
      else if (diffDays === 0) today.push(job);
      else if (diffDays === 1) tomorrow.push(job);
      else if (diffDays <= 7) thisWeek.push(job);
      else later.push(job);
    });

    return [
      { key: 'Overdue', items: overdue, tone: 'text-red-500' },
      { key: 'Today', items: today, tone: 'text-amber-500' },
      { key: 'Tomorrow', items: tomorrow, tone: 'text-amber-600 dark:text-amber-400' },
      { key: 'This Week', items: thisWeek, tone: 'text-[#299E49] dark:text-[#62E66B]' },
      { key: 'Later', items: later, tone: 'text-[#65716A] dark:text-[#A5ADA7]' },
    ];
  }, [scheduledJobs]);

  const monthCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    return cells;
  }, [calendarMonth]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            Upcoming &amp; Deadlines
          </h1>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Track approaching client deliveries and reschedule dates directly.
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1 self-start">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'list'
                ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                : 'text-[#65716A] dark:text-[#A5ADA7]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'calendar'
                ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                : 'text-[#65716A] dark:text-[#A5ADA7]'
            }`}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            Calendar
          </button>
        </div>
      </div>

      {viewMode === 'list' ? (
        scheduledJobs.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-10 text-center">
            <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
              No scheduled deadlines yet
            </p>
            <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
              Add a deadline to any job to see it organized by Today, Tomorrow, This Week, and Later.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {buckets.map((bucket) =>
              bucket.items.length === 0 ? null : (
                <section
                  key={bucket.key}
                  className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className={`font-display text-sm font-bold ${bucket.tone}`}>
                      {bucket.key}
                    </h2>
                    <span className="font-mono-num text-xs text-[#929D95] dark:text-[#737D76]">
                      {bucket.items.length}
                    </span>
                  </div>

                  <div className="divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
                    {bucket.items.map((job) => {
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
                            className="text-left min-w-0 flex-1 cursor-pointer"
                          >
                            <p className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2] truncate hover:text-[#299E49] dark:hover:text-[#62E66B]">
                              {job.clientName}
                            </p>
                            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
                              {job.jobTitle || job.category} · {job.priority}
                              {ind ? ` · ${ind.label}` : ''}
                            </p>
                          </button>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] text-[#929D95] dark:text-[#737D76]">
                              Reschedule:
                            </span>
                            <input
                              type="date"
                              value={job.deadline}
                              onChange={(e) =>
                                updateJob(
                                  job.id,
                                  { deadline: e.target.value },
                                  {
                                    action: 'Deadline rescheduled',
                                    detail: `${job.clientName} moved to ${formatDateValue(e.target.value, preferences.dateFormat)}`,
                                  }
                                )
                              }
                              className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )
            )}
          </div>
        )
      ) : (
        <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
              {calendarMonth.toLocaleDateString(undefined, {
                month: 'long',
                year: 'numeric',
              })}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                  )
                }
                className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] p-1.5 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                  )
                }
                className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] p-1.5 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((dateObj, idx) => {
              if (!dateObj) {
                return <div key={`empty-${idx}`} className="min-h-[76px] rounded-xl bg-transparent" />;
              }
              const iso = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
              const dayJobs = scheduledJobs.filter((j) => j.deadline === iso);
              const isToday = iso === new Date().toISOString().slice(0, 10);

              return (
                <div
                  key={iso}
                  className={`min-h-[82px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                    isToday
                      ? 'border-[#299E49] dark:border-[#62E66B] bg-[#299E49]/5 dark:bg-[#62E66B]/5'
                      : 'border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6]/60 dark:bg-[#1B201D]/60'
                  }`}
                >
                  <span
                    className={`font-mono-num text-[11px] font-semibold ${
                      isToday
                        ? 'text-[#299E49] dark:text-[#62E66B]'
                        : 'text-[#65716A] dark:text-[#A5ADA7]'
                    }`}
                  >
                    {dateObj.getDate()}
                  </span>
                  <div className="space-y-1 overflow-y-auto">
                    {dayJobs.map((job) => (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => {
                          setActiveView('jobs');
                          setSelectedJobId(job.id);
                        }}
                        className="w-full text-left rounded-md bg-white dark:bg-[#222824] border border-[#DCE3DE] dark:border-[#343B36] px-1.5 py-0.5 text-[10px] font-medium text-[#18211B] dark:text-[#F2F5F2] truncate hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
                        title={job.clientName}
                      >
                        {job.clientName}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
