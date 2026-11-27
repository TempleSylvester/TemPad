import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Edit3,
  Flame,
  LayoutGrid,
  List,
  MoreVertical,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Briefcase,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  JOB_PRIORITIES,
  type Job,
  type JobPriority,
  type JobSortOption,
} from '../types/tempad';
import {
  getDeadlineIndicator,
  getTimeGreeting,
  priorityRank,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

type JobFilter = 'All' | 'Active' | 'Not Started' | 'In Progress' | 'Awaiting Client' | 'Completed';

interface JobsViewProps {
  onAddJob: () => void;
  onEditJob: (job: Job) => void;
}

export const JobsView: React.FC<JobsViewProps> = ({ onAddJob, onEditJob }) => {
  const {
    profile,
    jobs,
    dataLoading,
    globalSearch,
    setGlobalSearch,
    preferences,
    updatePreferences,
    updateJob,
    deleteJob,
    duplicateJob,
    setSelectedJobId,
    showToast,
  } = useTemPad();

  const [filter, setFilter] = useState<JobFilter>('Active');
  const [sortBy, setSortBy] = useState<JobSortOption>(preferences.defaultSort || 'recent');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Job | null>(null);

  const greeting = getTimeGreeting(profile?.displayName);
  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const nonArchivedJobs = useMemo(() => jobs.filter((j) => !j.archived), [jobs]);

  const filteredJobs = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return nonArchivedJobs
      .filter((job) => {
        if (filter === 'Active') return job.status !== 'Completed';
        if (filter === 'Not Started') return job.status === 'Not Started';
        if (filter === 'In Progress') return job.status === 'In Progress';
        if (filter === 'Awaiting Client') return job.status === 'Awaiting Client';
        if (filter === 'Completed') return job.status === 'Completed';
        return true;
      })
      .filter((job) => {
        if (!q) return true;
        return (
          job.clientName.toLowerCase().includes(q) ||
          job.jobTitle.toLowerCase().includes(q) ||
          job.category.toLowerCase().includes(q) ||
          job.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        switch (sortBy) {
          case 'deadline': {
            const da = a.deadline ? Date.parse(a.deadline) : Number.MAX_SAFE_INTEGER;
            const db = b.deadline ? Date.parse(b.deadline) : Number.MAX_SAFE_INTEGER;
            return da - db;
          }
          case 'priority':
            return priorityRank(b.priority) - priorityRank(a.priority);
          case 'client':
            return a.clientName.localeCompare(b.clientName);
          case 'updated':
            return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
          case 'recent':
          default:
            return (b.createdAtMs || 0) - (a.createdAtMs || 0);
        }
      });
  }, [nonArchivedJobs, filter, globalSearch, sortBy]);

  const filters: JobFilter[] = [
    'All',
    'Active',
    'Not Started',
    'In Progress',
    'Awaiting Client',
    'Completed',
  ];

  const handleToggleComplete = async (job: Job) => {
    const nextStatus = job.status === 'Completed' ? 'In Progress' : 'Completed';
    await updateJob(
      job.id,
      { status: nextStatus },
      {
        action: nextStatus === 'Completed' ? 'Job completed' : 'Job reopened',
        detail: `${job.clientName} marked as ${nextStatus}`,
      }
    );
    showToast({
      type: 'success',
      title: nextStatus === 'Completed' ? 'Marked completed' : 'Job reopened',
    });
  };

  const handleCyclePriority = async (job: Job, nextPriority: JobPriority) => {
    await updateJob(
      job.id,
      { priority: nextPriority },
      { action: 'Priority changed', detail: `${job.clientName} set to ${nextPriority}` }
    );
    setOpenMenuId(null);
  };

  return (
    <div className="space-y-5">
      {/* Greeting & Main Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">{todayFormatted}</p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            {greeting}
          </h1>
        </div>

        <button
          type="button"
          onClick={onAddJob}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 active:scale-[0.99] transition shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add New Job</span>
        </button>
      </div>

      {/* Search, Filter Tabs & Sort */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#929D95] dark:text-[#737D76]" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search by client name, project, or category..."
              className="w-full rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] pl-9 pr-4 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] placeholder:text-[#929D95] dark:placeholder:text-[#737D76] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Sort jobs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as JobSortOption)}
              className="rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
            >
              <option value="recent">Sort: Recently added</option>
              <option value="deadline">Sort: Deadline</option>
              <option value="priority">Sort: Priority</option>
              <option value="client">Sort: Client name</option>
              <option value="updated">Sort: Last updated</option>
            </select>

            <div className="flex items-center rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1">
              <button
                type="button"
                onClick={() => updatePreferences({ defaultJobView: 'list' })}
                title="List view"
                className={`rounded-lg p-1.5 transition ${
                  preferences.defaultJobView === 'list'
                    ? 'bg-[#F6F8F6] dark:bg-[#222824] text-[#299E49] dark:text-[#62E66B]'
                    : 'text-[#65716A] dark:text-[#A5ADA7]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updatePreferences({ defaultJobView: 'grid' })}
                title="Grid view"
                className={`rounded-lg p-1.5 transition ${
                  preferences.defaultJobView === 'grid'
                    ? 'bg-[#F6F8F6] dark:bg-[#222824] text-[#299E49] dark:text-[#62E66B]'
                    : 'text-[#65716A] dark:text-[#A5ADA7]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1">
            {filters.map((f) => {
              const active = filter === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                    active
                      ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                      : 'text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2]'
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Job List / Grid */}
      {dataLoading && jobs.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-20 rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] animate-pulse"
            />
          ))}
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] text-[#299E49] dark:text-[#62E66B]">
            <Briefcase className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            {globalSearch
              ? 'No matching client jobs found'
              : filter === 'Active'
                ? 'No active jobs yet. Add your first client to get started.'
                : `No jobs in "${filter}".`}
          </p>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Capture a client name in seconds and build out project details whenever you are ready.
          </p>
          {!globalSearch && (
            <button
              type="button"
              onClick={onAddJob}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add First Client
            </button>
          )}
        </div>
      ) : (
        <div
          className={
            preferences.defaultJobView === 'grid'
              ? 'grid grid-cols-1 md:grid-cols-2 gap-3'
              : 'space-y-2.5'
          }
        >
          {filteredJobs.map((job) => {
            const totalChecklist = job.checklist?.length || 0;
            const doneChecklist = job.checklist?.filter((c) => c.completed).length || 0;
            const pct = totalChecklist > 0 ? Math.round((doneChecklist / totalChecklist) * 100) : 0;
            const deadlineInfo = getDeadlineIndicator(job.deadline, job.status === 'Completed');
            const isMenuOpen = openMenuId === job.id;

            return (
              <div
                key={job.id}
                className="group relative rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] hover:border-[#299E49]/60 dark:hover:border-[#62E66B]/50 transition p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedJobId(job.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {job.pinned && (
                        <Pin className="h-3.5 w-3.5 shrink-0 text-[#299E49] dark:text-[#62E66B]" />
                      )}
                      <h3 className="font-display text-base font-semibold text-[#18211B] dark:text-[#F2F5F2] truncate">
                        {job.clientName}
                      </h3>
                    </div>

                    {job.jobTitle && (
                      <p className="mt-0.5 text-sm text-[#65716A] dark:text-[#A5ADA7] truncate">
                        {job.jobTitle}
                      </p>
                    )}

                    {/* Clean Unboxed Metadata */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#65716A] dark:text-[#737D76]">
                      <span>{job.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          job.status === 'Completed'
                            ? 'text-[#299E49] dark:text-[#62E66B] font-medium'
                            : job.status === 'Awaiting Client'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : ''
                        }
                      >
                        {job.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          job.priority === 'Urgent'
                            ? 'text-red-500 font-medium'
                            : job.priority === 'High'
                              ? 'text-amber-500 font-medium'
                              : ''
                        }`}
                      >
                        {(job.priority === 'Urgent' || job.priority === 'High') && (
                          <Flame className="h-3 w-3" />
                        )}
                        {job.priority}
                      </span>
                      {deadlineInfo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              deadlineInfo.tone === 'danger'
                                ? 'text-red-500 font-medium'
                                : deadlineInfo.tone === 'warning'
                                  ? 'text-amber-600 dark:text-amber-400 font-medium'
                                  : ''
                            }
                          >
                            {deadlineInfo.label}
                          </span>
                        </>
                      )}
                    </div>

                    {totalChecklist > 0 && (
                      <div className="mt-3 flex items-center gap-2.5 max-w-xs">
                        <div className="flex-1 h-1.5 rounded-full bg-[#F6F8F6] dark:bg-[#222824] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#299E49] dark:bg-[#62E66B] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono-num text-[11px] text-[#65716A] dark:text-[#A5ADA7]">
                          {doneChecklist}/{totalChecklist} ({pct}%)
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Desktop Hover Quick Actions + Mobile/Always Three-Dot Menu */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(job)}
                      title={job.status === 'Completed' ? 'Reopen job' : 'Mark completed'}
                      className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] hover:text-[#299E49] dark:hover:text-[#62E66B] transition"
                    >
                      {job.status === 'Completed' ? (
                        <RotateCcw className="h-4 w-4" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateJob(job.id, { pinned: !job.pinned })
                      }
                      title={job.pinned ? 'Unpin job' : 'Pin job'}
                      className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition"
                    >
                      <Pin className={`h-4 w-4 ${job.pinned ? 'text-[#299E49] dark:text-[#62E66B]' : ''}`} />
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(isMenuOpen ? null : job.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition cursor-pointer"
                        aria-label={`Actions for ${job.clientName}`}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {isMenuOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-20"
                            onClick={() => setOpenMenuId(null)}
                          />
                          <div className="absolute right-0 top-full mt-1 z-30 w-48 rounded-xl bg-white dark:bg-[#222824] border border-[#DCE3DE] dark:border-[#343B36] shadow-xl py-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setSelectedJobId(job.id);
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] text-[#18211B] dark:text-[#F2F5F2]"
                            >
                              Open Workspace
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                onEditJob(job);
                              }}
                              className="w-full text-left px-3.5 py-2 flex items-center gap-2 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] text-[#18211B] dark:text-[#F2F5F2]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit Details
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                handleToggleComplete(job);
                              }}
                              className="w-full text-left px-3.5 py-2 flex items-center gap-2 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] text-[#18211B] dark:text-[#F2F5F2]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {job.status === 'Completed' ? 'Reopen Job' : 'Mark Completed'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                updateJob(job.id, { pinned: !job.pinned });
                              }}
                              className="w-full text-left px-3.5 py-2 flex items-center gap-2 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] text-[#18211B] dark:text-[#F2F5F2]"
                            >
                              <Pin className="h-3.5 w-3.5" />
                              {job.pinned ? 'Unpin' : 'Pin to Top'}
                            </button>

                            <div className="my-1 border-t border-[#DCE3DE] dark:border-[#343B36] px-3.5 pt-1.5 pb-1">
                              <span className="text-[10px] text-[#929D95] dark:text-[#737D76] block mb-1">
                                Change Priority
                              </span>
                              <div className="flex items-center gap-1">
                                {JOB_PRIORITIES.map((p) => (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => handleCyclePriority(job, p)}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                      job.priority === p
                                        ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                                        : 'bg-[#F6F8F6] dark:bg-[#1B201D] text-[#65716A] dark:text-[#A5ADA7]'
                                    }`}
                                  >
                                    {p}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                duplicateJob(job);
                              }}
                              className="w-full text-left px-3.5 py-2 flex items-center gap-2 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] text-[#18211B] dark:text-[#F2F5F2]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              Duplicate
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                updateJob(
                                  job.id,
                                  { archived: true },
                                  { action: 'Job archived', detail: `${job.clientName} moved to Archive` }
                                );
                                showToast({ type: 'info', title: 'Job archived' });
                              }}
                              className="w-full text-left px-3.5 py-2 flex items-center gap-2 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] text-[#18211B] dark:text-[#F2F5F2]"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeleteTarget(job);
                              }}
                              className="w-full text-left px-3.5 py-2 flex items-center gap-2 hover:bg-red-500/10 text-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Job?"
        description={`Are you sure you want to permanently delete "${deleteTarget?.clientName}"? This cannot be undone.`}
        confirmLabel="Delete Job"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteJob(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
