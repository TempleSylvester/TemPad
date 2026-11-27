import React from 'react';
import {
  Bell,
  Calendar,
  Clock,
  Flame,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  StickyNote,
  CheckSquare,
  X,
  Briefcase,
  Lightbulb,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  formatCurrency,
  formatDateValue,
  formatTimeValue,
  formatWhatsAppLink,
  getDeadlineIndicator,
  priorityRank,
  sanitizeEmailHref,
  sanitizePhoneHref,
} from '../utils/formatters';

interface ContextPanelProps {
  open: boolean;
  onClose: () => void;
  onQuickAction: (action: 'job' | 'task' | 'note' | 'reminder', prefillJobId?: string) => void;
}

export const ContextPanel: React.FC<ContextPanelProps> = ({
  open,
  onClose,
  onQuickAction,
}) => {
  const {
    jobs,
    reminders,
    activity,
    preferences,
    selectedJobId,
    setSelectedJobId,
    setActiveView,
  } = useTemPad();

  if (!open) return null;

  const selectedJob = selectedJobId ? jobs.find((j) => j.id === selectedJobId) : null;

  const activeJobs = jobs.filter((j) => !j.archived && j.status !== 'Completed');
  const priorityJobs = [...activeJobs]
    .filter((j) => j.priority === 'Urgent' || j.priority === 'High')
    .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority))
    .slice(0, 4);

  const upcomingDeadlines = [...activeJobs]
    .filter((j) => Boolean(j.deadline))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .slice(0, 4);

  const pendingReminders = reminders
    .filter((r) => !r.completed)
    .sort((a, b) => Date.parse(a.snoozedUntil || a.triggerAt) - Date.parse(b.snoozedUntil || b.triggerAt))
    .slice(0, 4);

  const recentActivity = (
    selectedJob
      ? activity.filter((a) => a.jobId === selectedJob.id)
      : activity
  ).slice(0, 5);

  const renderPanelBody = () => (
    <div className="flex h-full flex-col bg-white dark:bg-[#141715] border-l border-[#DCE3DE] dark:border-[#343B36]">
      <div className="flex items-center justify-between px-4 h-15 border-b border-[#DCE3DE] dark:border-[#343B36] shrink-0">
        <span className="text-xs font-semibold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
          {selectedJob ? 'Project Context' : 'Workspace Context'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
          title="Collapse context panel"
          aria-label="Close context panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {selectedJob ? (
          <>
            {/* Selected Job Summary */}
            <section className="space-y-2">
              <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                Selected Client
              </p>
              <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 space-y-2">
                <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                  {selectedJob.clientName}
                </p>
                {selectedJob.jobTitle && (
                  <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
                    {selectedJob.jobTitle}
                  </p>
                )}
                <div className="pt-1 flex items-center justify-between text-xs text-[#65716A] dark:text-[#A5ADA7]">
                  <span>{selectedJob.status}</span>
                  <span className="font-mono-num">{selectedJob.priority}</span>
                </div>
              </div>
            </section>

            {/* Quick Contact Shortcuts */}
            {(() => {
              const phoneHref = sanitizePhoneHref(selectedJob.clientPhone);
              const emailHref = sanitizeEmailHref(selectedJob.clientEmail);
              const waHref = formatWhatsAppLink(selectedJob.whatsapp);
              if (!phoneHref && !emailHref && !waHref) return null;
              return (
                <section className="space-y-2">
                  <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                    Client Shortcuts
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {phoneHref && (
                      <a
                        href={phoneHref}
                        className="flex flex-col items-center justify-center gap-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-2.5 text-[11px] font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition"
                      >
                        <Phone className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                        Call
                      </a>
                    )}
                    {emailHref && (
                      <a
                        href={emailHref}
                        className="flex flex-col items-center justify-center gap-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-2.5 text-[11px] font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition"
                      >
                        <Mail className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                        Email
                      </a>
                    )}
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex flex-col items-center justify-center gap-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-2.5 text-[11px] font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                        WhatsApp
                      </a>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* Payment Snapshot */}
            <section className="space-y-2">
              <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                Payment Snapshot
              </p>
              <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#65716A] dark:text-[#A5ADA7]">Agreed</span>
                  <span className="font-mono-num font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                    {formatCurrency(selectedJob.payment.agreedAmount, preferences.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#65716A] dark:text-[#A5ADA7]">Paid</span>
                  <span className="font-mono-num text-[#299E49] dark:text-[#62E66B]">
                    {formatCurrency(selectedJob.payment.amountPaid, preferences.currency)}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-[#DCE3DE] dark:border-[#343B36] flex justify-between">
                  <span className="text-[#65716A] dark:text-[#A5ADA7]">Balance</span>
                  <span className="font-mono-num font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                    {formatCurrency(
                      Math.max(0, selectedJob.payment.agreedAmount - selectedJob.payment.amountPaid),
                      preferences.currency
                    )}
                  </span>
                </div>
              </div>
            </section>

            <button
              type="button"
              onClick={() => onQuickAction('reminder', selectedJob.id)}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
              Schedule Job Reminder
            </button>
          </>
        ) : (
          <>
            {/* Quick Tools */}
            <section className="space-y-2">
              <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                Quick Tools
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onQuickAction('job')}
                  className="flex items-center gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
                >
                  <Briefcase className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                  New Job
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAction('task')}
                  className="flex items-center gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                  Quick Task
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAction('note')}
                  className="flex items-center gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
                >
                  <StickyNote className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                  Sticky Note
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAction('reminder')}
                  className="flex items-center gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                  Reminder
                </button>
              </div>
            </section>

            {/* Priority Focus */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                  Priority Focus
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobId(null);
                    setActiveView('priority');
                  }}
                  className="text-[11px] text-[#299E49] dark:text-[#62E66B] hover:underline"
                >
                  View all
                </button>
              </div>
              {priorityJobs.length === 0 ? (
                <p className="text-xs text-[#929D95] dark:text-[#737D76]">
                  No urgent or high priority jobs right now.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {priorityJobs.map((job) => (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => {
                        setActiveView('jobs');
                        setSelectedJobId(job.id);
                      }}
                      className="w-full text-left rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] truncate">
                          {job.clientName}
                        </span>
                        <span
                          className={`text-[11px] font-medium shrink-0 flex items-center gap-1 ${
                            job.priority === 'Urgent' ? 'text-red-500' : 'text-amber-500'
                          }`}
                        >
                          <Flame className="h-3 w-3" />
                          {job.priority}
                        </span>
                      </div>
                      {job.jobTitle && (
                        <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] truncate mt-0.5">
                          {job.jobTitle}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Upcoming Deadlines */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                  Upcoming Deadlines
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobId(null);
                    setActiveView('upcoming');
                  }}
                  className="text-[11px] text-[#299E49] dark:text-[#62E66B] hover:underline"
                >
                  Calendar
                </button>
              </div>
              {upcomingDeadlines.length === 0 ? (
                <p className="text-xs text-[#929D95] dark:text-[#737D76]">
                  No deadlines scheduled.
                </p>
              ) : (
                <div className="space-y-1.5">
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
                        className="w-full text-left flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] truncate">
                            {job.clientName}
                          </p>
                          <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] font-mono-num">
                            {formatDateValue(job.deadline, preferences.dateFormat)}
                          </p>
                        </div>
                        {ind && (
                          <span
                            className={`text-[11px] shrink-0 ${
                              ind.tone === 'danger'
                                ? 'text-red-500 font-medium'
                                : ind.tone === 'warning'
                                  ? 'text-amber-500 font-medium'
                                  : 'text-[#929D95] dark:text-[#737D76]'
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

            {/* Quick Reminders */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
                  Active Reminders
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobId(null);
                    setActiveView('reminders');
                  }}
                  className="text-[11px] text-[#299E49] dark:text-[#62E66B] hover:underline"
                >
                  Manage
                </button>
              </div>
              {pendingReminders.length === 0 ? (
                <p className="text-xs text-[#929D95] dark:text-[#737D76]">
                  No active reminders.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {pendingReminders.map((rem) => (
                    <div
                      key={rem.id}
                      className="rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] px-3 py-2 text-xs"
                    >
                      <p className="font-medium text-[#18211B] dark:text-[#F2F5F2] truncate">
                        {rem.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#65716A] dark:text-[#A5ADA7] font-mono-num">
                        <Clock className="h-3 w-3" />
                        {formatDateValue(rem.snoozedUntil || rem.triggerAt, preferences.dateFormat)} ·{' '}
                        {formatTimeValue(rem.snoozedUntil || rem.triggerAt, preferences.timeFormat)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Recent Activity */}
        <section className="space-y-2">
          <p className="text-[11px] font-medium text-[#65716A] dark:text-[#737D76]">
            Recent Activity
          </p>
          {recentActivity.length === 0 ? (
            <p className="text-xs text-[#929D95] dark:text-[#737D76]">
              Activity will appear as you work.
            </p>
          ) : (
            <div className="space-y-2">
              {recentActivity.map((act) => (
                <div key={act.id} className="text-xs border-b border-[#DCE3DE]/60 dark:border-[#343B36]/60 pb-2 last:border-0">
                  <p className="font-medium text-[#18211B] dark:text-[#F2F5F2]">{act.action}</p>
                  <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] truncate">
                    {act.detail}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Workspace Tip */}
        {!selectedJob && (
          <section className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3 text-xs text-[#65716A] dark:text-[#A5ADA7] flex items-start gap-2.5">
            <Lightbulb className="h-4 w-4 shrink-0 text-[#299E49] dark:text-[#62E66B] mt-0.5" />
            <p className="leading-relaxed">
              Tip: You can add a new client with just their name and fill in deadlines, checklists, and payment details later.
            </p>
          </section>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Panel */}
      <aside className="hidden xl:block w-[308px] shrink-0">
        {renderPanelBody()}
      </aside>

      {/* Tablet / Mobile Slide-In Drawer */}
      <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          onClick={onClose}
        />
        <aside className="relative z-10 w-[320px] max-w-[90vw] h-full shadow-2xl">
          {renderPanelBody()}
        </aside>
      </div>
    </>
  );
};
