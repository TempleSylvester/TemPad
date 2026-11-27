import React, { useState } from 'react';
import { ArchiveRestore, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import type { Job } from '../types/tempad';
import { formatDateValue } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface CompletedArchiveViewProps {
  mode: 'completed' | 'archive';
}

export const CompletedArchiveView: React.FC<CompletedArchiveViewProps> = ({ mode }) => {
  const {
    jobs,
    preferences,
    updateJob,
    deleteJob,
    setActiveView,
    setSelectedJobId,
    globalSearch,
    showToast,
  } = useTemPad();

  const [localSearch, setLocalSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Job | null>(null);

  const q = (localSearch || globalSearch).trim().toLowerCase();

  const list = jobs
    .filter((j) =>
      mode === 'completed'
        ? !j.archived && j.status === 'Completed'
        : j.archived
    )
    .filter((j) => {
      if (!q) return true;
      return (
        j.clientName.toLowerCase().includes(q) ||
        j.jobTitle.toLowerCase().includes(q) ||
        j.category.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
          {mode === 'completed' ? 'Completed Jobs' : 'Archived Jobs'}
        </h1>
        <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
          {mode === 'completed'
            ? 'Review finished client projects, reopen them anytime, or inspect project history.'
            : 'Restorable projects moved out of your active workspace.'}
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#929D95]" />
        <input
          type="text"
          value={localSearch}
          onChange={(e) => setLocalSearch(e.target.value)}
          placeholder={`Search ${mode === 'completed' ? 'completed' : 'archived'} jobs...`}
          className="w-full rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] pl-8 pr-3 py-2 text-xs"
        />
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-10 text-center">
          <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            {mode === 'completed' ? 'No completed jobs yet' : 'Archive is empty'}
          </p>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            {mode === 'completed'
              ? 'Finished client work stays safely preserved here.'
              : 'Jobs you archive appear here and can be restored anytime.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((job) => (
            <div
              key={job.id}
              className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => {
                  setActiveView('jobs');
                  setSelectedJobId(job.id);
                }}
                className="text-left min-w-0 flex-1 cursor-pointer"
              >
                <h3 className="font-display text-base font-semibold text-[#18211B] dark:text-[#F2F5F2] truncate hover:text-[#299E49] dark:hover:text-[#62E66B]">
                  {job.clientName}
                </h3>
                <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] mt-0.5">
                  {job.jobTitle ? `${job.jobTitle} · ` : ''}
                  {job.category} · Updated{' '}
                  {formatDateValue(job.updatedAtMs, preferences.dateFormat)}
                </p>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {mode === 'completed' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await updateJob(
                        job.id,
                        { status: 'In Progress' },
                        { action: 'Job reopened', detail: `${job.clientName} reopened` }
                      );
                      showToast({ type: 'success', title: 'Job reopened' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reopen
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await updateJob(
                        job.id,
                        { archived: false },
                        { action: 'Job restored', detail: `${job.clientName} restored from Archive` }
                      );
                      showToast({ type: 'success', title: 'Job restored to workspace' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    Restore
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDeleteTarget(job)}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Permanently Delete Job?"
        description={`Delete "${deleteTarget?.clientName}" permanently? This action cannot be undone.`}
        confirmLabel="Delete Forever"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteJob(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
