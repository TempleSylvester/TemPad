import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  Link2,
  Mail,
  MessageCircle,
  Paperclip,
  Phone,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  EXAMPLE_BRANDING_CHECKLIST,
  JOB_PRIORITIES,
  JOB_STATUSES,
  PAYMENT_STATUSES,
  type AttachmentMeta,
  type ChecklistItem,
  type Job,
  type JobPriority,
  type JobStatus,
  type PaymentStatus,
} from '../types/tempad';
import {
  SAFE_RASTER_IMAGE_MIME_TYPES,
  formatCurrency,
  formatDateTimeValue,
  formatDateValue,
  formatWhatsAppLink,
  generateId,
  getDeadlineIndicator,
  sanitizeEmailHref,
  sanitizeHttpUrl,
  sanitizeImageDataUrl,
  sanitizePhoneHref,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface JobWorkspaceProps {
  job: Job;
  onBack: () => void;
  onEdit: (job: Job) => void;
  onScheduleReminder: (prefill: { jobId: string; jobName: string; title: string; type: string }) => void;
}

export const JobWorkspace: React.FC<JobWorkspaceProps> = ({
  job,
  onBack,
  onEdit,
  onScheduleReminder,
}) => {
  const {
    updateJob,
    deleteJob,
    activity,
    preferences,
    showToast,
  } = useTemPad();

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemTitle, setEditItemTitle] = useState('');
  const [editItemDesc, setEditItemDesc] = useState('');

  const [notesDraft, setNotesDraft] = useState(job.notes || '');
  const [notesDirty, setNotesDirty] = useState(false);

  const [quoted, setQuoted] = useState(String(job.payment?.quotedAmount ?? 0));
  const [agreed, setAgreed] = useState(String(job.payment?.agreedAmount ?? 0));
  const [paid, setPaid] = useState(String(job.payment?.amountPaid ?? 0));
  const [payStatus, setPayStatus] = useState<PaymentStatus>(job.payment?.status || 'Not Paid');
  const [payNotes, setPayNotes] = useState(job.payment?.notes || '');
  const [paymentDirty, setPaymentDirty] = useState(false);

  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [attachDesc, setAttachDesc] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setNotesDraft(job.notes || '');
    setNotesDirty(false);
    setQuoted(String(job.payment?.quotedAmount ?? 0));
    setAgreed(String(job.payment?.agreedAmount ?? 0));
    setPaid(String(job.payment?.amountPaid ?? 0));
    setPayStatus(job.payment?.status || 'Not Paid');
    setPayNotes(job.payment?.notes || '');
    setPaymentDirty(false);
  }, [job.id]);

  useEffect(() => {
    if (!notesDirty) {
      setNotesDraft(job.notes || '');
    }
  }, [job.notes, notesDirty]);

  useEffect(() => {
    if (!paymentDirty) {
      setQuoted(String(job.payment?.quotedAmount ?? 0));
      setAgreed(String(job.payment?.agreedAmount ?? 0));
      setPaid(String(job.payment?.amountPaid ?? 0));
      setPayStatus(job.payment?.status || 'Not Paid');
      setPayNotes(job.payment?.notes || '');
    }
  }, [job.payment, paymentDirty]);

  const checklist = job.checklist || [];
  const totalTasks = checklist.length;
  const completedTasks = checklist.filter((c) => c.completed).length;
  const remainingTasks = totalTasks - completedTasks;
  const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const jobActivity = activity.filter((a) => a.jobId === job.id);
  const deadlineInfo = getDeadlineIndicator(job.deadline, job.status === 'Completed');

  const agreedNum = Math.max(0, Number(agreed) || 0);
  const paidNum = Math.max(0, Number(paid) || 0);
  const balanceNum = Math.max(0, agreedNum - paidNum);

  const handleStatusChange = async (nextStatus: JobStatus) => {
    if (nextStatus === job.status) return;
    await updateJob(
      job.id,
      { status: nextStatus },
      {
        action: nextStatus === 'Completed' ? 'Job completed' : job.status === 'Completed' ? 'Job reopened' : 'Status changed',
        detail: `${job.clientName} status updated to ${nextStatus}`,
      }
    );
    showToast({ type: 'success', title: `Status: ${nextStatus}` });
  };

  const handlePriorityChange = async (nextPriority: JobPriority) => {
    if (nextPriority === job.priority) return;
    await updateJob(
      job.id,
      { priority: nextPriority },
      {
        action: 'Priority changed',
        detail: `${job.clientName} priority changed to ${nextPriority}`,
      }
    );
  };

  const handleDeadlineChange = async (nextDeadline: string) => {
    await updateJob(
      job.id,
      { deadline: nextDeadline },
      {
        action: 'Deadline changed',
        detail: nextDeadline
          ? `${job.clientName} deadline set to ${formatDateValue(nextDeadline, preferences.dateFormat)}`
          : `Deadline cleared for ${job.clientName}`,
      }
    );
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const item: ChecklistItem = {
      id: generateId('chk'),
      title: newTaskTitle.trim().slice(0, 160),
      description: newTaskDesc.trim().slice(0, 300),
      completed: false,
      dueDate: newTaskDue,
    };
    const nextList = [...checklist, item];
    await updateJob(
      job.id,
      { checklist: nextList },
      { action: 'Checklist item added', detail: `Added "${item.title}"` }
    );
    setNewTaskTitle('');
    setNewTaskDesc('');
    setNewTaskDue('');
  };

  const handleApplyBrandingTemplate = async () => {
    const items: ChecklistItem[] = EXAMPLE_BRANDING_CHECKLIST.map((title) => ({
      id: generateId('chk'),
      title,
      description: '',
      completed: false,
      dueDate: '',
    }));
    await updateJob(
      job.id,
      { checklist: [...checklist, ...items] },
      { action: 'Checklist template applied', detail: 'Added branding workflow checklist' }
    );
  };

  const handleToggleChecklistItem = async (itemId: string) => {
    const target = checklist.find((c) => c.id === itemId);
    const nextList = checklist.map((c) =>
      c.id === itemId ? { ...c, completed: !c.completed } : c
    );
    await updateJob(
      job.id,
      { checklist: nextList },
      target && !target.completed
        ? { action: 'Checklist item completed', detail: `Completed "${target.title}"` }
        : undefined
    );
  };

  const handleMoveChecklistItem = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= checklist.length) return;
    const copy = [...checklist];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    await updateJob(job.id, { checklist: copy });
  };

  const handleSaveEditChecklistItem = async (itemId: string) => {
    if (!editItemTitle.trim()) return;
    const nextList = checklist.map((c) =>
      c.id === itemId
        ? { ...c, title: editItemTitle.trim().slice(0, 160), description: editItemDesc.trim().slice(0, 300) }
        : c
    );
    await updateJob(job.id, { checklist: nextList });
    setEditingItemId(null);
  };

  const handleDeleteChecklistItem = async (itemId: string) => {
    const nextList = checklist.filter((c) => c.id !== itemId);
    await updateJob(job.id, { checklist: nextList });
  };

  const handleSaveNotes = async () => {
    await updateJob(
      job.id,
      { notes: notesDraft },
      { action: 'Note added', detail: `Updated project notes for ${job.clientName}` }
    );
    setNotesDirty(false);
    showToast({ type: 'success', title: 'Project notes saved' });
  };

  const handleSavePayment = async () => {
    const quotedNum = Math.max(0, Number(quoted) || 0);
    await updateJob(
      job.id,
      {
        payment: {
          quotedAmount: quotedNum,
          agreedAmount: agreedNum,
          amountPaid: paidNum,
          status: payStatus,
          notes: payNotes.trim(),
        },
      },
      { action: 'Payment updated', detail: `Updated payment status (${payStatus})` }
    );
    setPaymentDirty(false);
    showToast({ type: 'success', title: 'Payment details saved' });
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    const safeUrl = sanitizeHttpUrl(linkUrl);
    if (!safeUrl) {
      showToast({
        type: 'error',
        title: 'Invalid link URL',
        description: 'Please enter a valid http:// or https:// web address.',
      });
      return;
    }
    const nextLinks = [
      ...(job.referenceLinks || []),
      {
        id: generateId('lnk'),
        label: linkLabel.trim().slice(0, 120) || safeUrl.slice(0, 120),
        url: safeUrl,
      },
    ];
    await updateJob(job.id, { referenceLinks: nextLinks });
    setLinkLabel('');
    setLinkUrl('');
  };

  const handleFileMetadataAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    let previewDataUrl: string | undefined;
    if (SAFE_RASTER_IMAGE_MIME_TYPES.has(file.type) && file.size <= 150 * 1024) {
      const rawDataUrl = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
      const validated = sanitizeImageDataUrl(rawDataUrl);
      previewDataUrl = validated || undefined;
    }

    const entry: AttachmentMeta = {
      id: generateId('att'),
      name: file.name.slice(0, 140),
      description: attachDesc.trim().slice(0, 240) || 'Local file reference',
      type: file.type || 'file',
      sizeBytes: file.size,
      ...(previewDataUrl ? { previewDataUrl } : {}),
    };

    await updateJob(job.id, {
      attachments: [...(job.attachments || []), entry],
    });
    setAttachDesc('');
    e.target.value = '';
    showToast({
      type: 'info',
      title: 'File reference added',
      description: previewDataUrl
        ? 'Thumbnail preview saved with project metadata.'
        : 'File metadata recorded (raw binary files stay on your device).',
    });
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Jobs
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => updateJob(job.id, { pinned: !job.pinned })}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
              job.pinned
                ? 'border-[#299E49] dark:border-[#62E66B] text-[#299E49] dark:text-[#62E66B] bg-[#299E49]/10 dark:bg-[#62E66B]/10'
                : 'border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] text-[#65716A] dark:text-[#A5ADA7]'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            {job.pinned ? 'Pinned' : 'Pin'}
          </button>

          <button
            type="button"
            onClick={() => onEdit(job)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit
          </button>

          <button
            type="button"
            onClick={() =>
              handleStatusChange(job.status === 'Completed' ? 'In Progress' : 'Completed')
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition cursor-pointer"
          >
            {job.status === 'Completed' ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                Reopen Job
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complete Job
              </>
            )}
          </button>
        </div>
      </div>

      {/* Job Overview Header Card */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
              {job.category}
              {deadlineInfo ? ` · ${deadlineInfo.label}` : ''}
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
              {job.clientName}
            </h1>
            {job.jobTitle && (
              <p className="mt-1 text-sm sm:text-base text-[#65716A] dark:text-[#A5ADA7]">
                {job.jobTitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div>
              <label className="block text-[10px] text-[#929D95] dark:text-[#737D76] mb-1">
                Status
              </label>
              <select
                value={job.status}
                onChange={(e) => handleStatusChange(e.target.value as JobStatus)}
                className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2]"
              >
                {JOB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] text-[#929D95] dark:text-[#737D76] mb-1">
                Priority
              </label>
              <select
                value={job.priority}
                onChange={(e) => handlePriorityChange(e.target.value as JobPriority)}
                className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2]"
              >
                {JOB_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] text-[#929D95] dark:text-[#737D76] mb-1">
                Deadline
              </label>
              <input
                type="date"
                value={job.deadline}
                onChange={(e) => handleDeadlineChange(e.target.value)}
                className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
          </div>
        </div>

        {job.description && (
          <p className="text-sm text-[#18211B] dark:text-[#F2F5F2]/90 leading-relaxed border-t border-[#DCE3DE] dark:border-[#343B36] pt-4">
            {job.description}
          </p>
        )}

        {/* Contact & Follow-up Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DCE3DE] dark:border-[#343B36]">
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const phoneHref = sanitizePhoneHref(job.clientPhone);
              const emailHref = sanitizeEmailHref(job.clientEmail);
              const waHref = formatWhatsAppLink(job.whatsapp);
              return (
                <>
                  {phoneHref && (
                    <a
                      href={phoneHref}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B]"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                      Call {job.clientPhone}
                    </a>
                  )}
                  {emailHref && (
                    <a
                      href={emailHref}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B]"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                      {job.clientEmail}
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                      WhatsApp
                    </a>
                  )}
                </>
              );
            })()}
          </div>

          <button
            type="button"
            onClick={() =>
              onScheduleReminder({
                jobId: job.id,
                jobName: job.clientName,
                title:
                  job.status === 'Awaiting Client'
                    ? `Follow up with ${job.clientName} on approval`
                    : `Reminder: ${job.clientName}`,
                type:
                  job.status === 'Awaiting Client'
                    ? 'Following up with a client'
                    : 'Completing a task',
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
            Add Reminder
          </button>
        </div>

        {/* Awaiting Client Follow-Up Helper */}
        {job.status === 'Awaiting Client' && (
          <div className="rounded-xl bg-amber-500/8 border border-amber-500/30 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              Awaiting Client — Schedule a quick follow-up reminder:
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                'Follow up on design approval',
                'Ask for feedback',
                'Request outstanding payment',
                'Confirm project details',
              ].map((template) => (
                <button
                  key={template}
                  type="button"
                  onClick={() =>
                    onScheduleReminder({
                      jobId: job.id,
                      jobName: job.clientName,
                      title: `${job.clientName}: ${template}`,
                      type: 'Following up with a client',
                    })
                  }
                  className="rounded-lg bg-white dark:bg-[#141715] border border-amber-500/30 px-2.5 py-1 text-[11px] font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-amber-500 transition cursor-pointer"
                >
                  + {template}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Progress & Task Checklist */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
              Task Checklist &amp; Progress
            </h2>
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] font-mono-num">
              {completedTasks} of {totalTasks} completed · {remainingTasks} remaining · {progressPct}%
            </p>
          </div>
          {totalTasks === 0 && (
            <button
              type="button"
              onClick={handleApplyBrandingTemplate}
              className="text-xs font-medium text-[#299E49] dark:text-[#62E66B] hover:underline text-left cursor-pointer"
            >
              + Load 10-step branding checklist
            </button>
          )}
        </div>

        <div className="h-2 rounded-full bg-[#F6F8F6] dark:bg-[#222824] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#299E49] dark:bg-[#62E66B] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Checklist Items */}
        {checklist.length > 0 && (
          <div className="divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
            {checklist.map((item, idx) => (
              <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                {editingItemId === item.id ? (
                  <div className="flex-1 space-y-2">
                    <input
                      type="text"
                      value={editItemTitle}
                      onChange={(e) => setEditItemTitle(e.target.value)}
                      className="w-full rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                    <input
                      type="text"
                      value={editItemDesc}
                      onChange={(e) => setEditItemDesc(e.target.value)}
                      placeholder="Optional description"
                      className="w-full rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveEditChecklistItem(item.id)}
                        className="rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1 text-xs font-semibold text-white dark:text-[#080B09]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingItemId(null)}
                        className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1 text-xs text-[#65716A]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => handleToggleChecklistItem(item.id)}
                        className="mt-0.5 h-4 w-4 rounded accent-[#299E49] dark:accent-[#62E66B]"
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium ${
                            item.completed
                              ? 'line-through text-[#929D95] dark:text-[#737D76]'
                              : 'text-[#18211B] dark:text-[#F2F5F2]'
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.description && (
                          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
                            {item.description}
                          </p>
                        )}
                        {item.dueDate && (
                          <p className="text-[11px] font-mono-num text-[#929D95] dark:text-[#737D76] mt-0.5">
                            Due {formatDateValue(item.dueDate, preferences.dateFormat)}
                          </p>
                        )}
                      </div>
                    </label>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveChecklistItem(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 text-[#929D95] hover:text-[#18211B] dark:hover:text-[#F2F5F2] disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveChecklistItem(idx, 1)}
                        disabled={idx === checklist.length - 1}
                        className="p-1 text-[#929D95] hover:text-[#18211B] dark:hover:text-[#F2F5F2] disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItemId(item.id);
                          setEditItemTitle(item.title);
                          setEditItemDesc(item.description || '');
                        }}
                        className="p-1 text-[#929D95] hover:text-[#18211B] dark:hover:text-[#F2F5F2]"
                        title="Edit item"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteChecklistItem(item.id)}
                        className="p-1 text-[#929D95] hover:text-red-500"
                        title="Delete item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Add Subtask Form */}
        <form onSubmit={handleAddChecklistItem} className="pt-2 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a subtask..."
              className="flex-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
            />
            <input
              type="date"
              value={newTaskDue}
              onChange={(e) => setNewTaskDue(e.target.value)}
              className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
          {newTaskTitle.trim() && (
            <input
              type="text"
              value={newTaskDesc}
              onChange={(e) => setNewTaskDesc(e.target.value)}
              placeholder="Optional subtask description..."
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs text-[#18211B] dark:text-[#F2F5F2]"
            />
          )}
        </form>
      </section>

      {/* Two-Column Split: Notes + Payment Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Project Notes */}
        <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3 flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
              Project Notes
            </h2>
            {notesDirty && (
              <button
                type="button"
                onClick={handleSaveNotes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Save Notes
              </button>
            )}
          </div>
          <textarea
            rows={7}
            maxLength={10000}
            value={notesDraft}
            onChange={(e) => {
              setNotesDraft(e.target.value);
              setNotesDirty(true);
            }}
            placeholder="Write client feedback, brand colour hex codes, deliverable specs, or meeting notes..."
            className="w-full flex-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3 text-xs text-[#18211B] dark:text-[#F2F5F2] leading-relaxed focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
          />
        </section>

        {/* Payment Tracker */}
        <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
              Payment Tracker ({preferences.currency})
            </h2>
            <button
              type="button"
              onClick={() =>
                onScheduleReminder({
                  jobId: job.id,
                  jobName: job.clientName,
                  title: `Collect payment from ${job.clientName} (${formatCurrency(balanceNum, preferences.currency)})`,
                  type: 'Collecting payment',
                })
              }
              className="text-xs font-medium text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
            >
              + Payment Reminder
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Quoted
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={quoted}
                onChange={(e) => {
                  setQuoted(e.target.value);
                  setPaymentDirty(true);
                }}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Agreed
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={agreed}
                onChange={(e) => {
                  setAgreed(e.target.value);
                  setPaymentDirty(true);
                }}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Amount Paid
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={paid}
                onChange={(e) => {
                  setPaid(e.target.value);
                  setPaymentDirty(true);
                }}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2.5 text-xs">
            <span className="text-[#65716A] dark:text-[#A5ADA7]">Outstanding Balance</span>
            <span className="font-mono-num text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
              {formatCurrency(balanceNum, preferences.currency)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Payment Status
              </label>
              <select
                value={payStatus}
                onChange={(e) => {
                  setPayStatus(e.target.value as PaymentStatus);
                  setPaymentDirty(true);
                }}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              >
                {PAYMENT_STATUSES.map((ps) => (
                  <option key={ps} value={ps}>
                    {ps}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Payment Notes
              </label>
              <input
                type="text"
                maxLength={500}
                value={payNotes}
                onChange={(e) => {
                  setPayNotes(e.target.value);
                  setPaymentDirty(true);
                }}
                placeholder="e.g. 50% deposit via transfer"
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSavePayment}
            className="w-full rounded-xl border border-[#DCE3DE] dark:border-[#343B36] py-2 text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
          >
            Save Payment Record
          </button>
        </section>
      </div>

      {/* Attachments & Reference Links */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
          <Link2 className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
          References &amp; File Metadata
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Reference Links */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#65716A] dark:text-[#A5ADA7]">
              Reference Links
            </p>
            <form onSubmit={handleAddLink} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Label"
                className="sm:w-1/3 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
              />
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="flex-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
              >
                Add
              </button>
            </form>

            {(job.referenceLinks || []).length === 0 ? (
              <p className="text-xs text-[#929D95] dark:text-[#737D76]">
                No reference links attached.
              </p>
            ) : (
              <div className="space-y-1.5">
                {job.referenceLinks.map((lnk) => {
                  const safeHref = sanitizeHttpUrl(lnk.url);
                  return (
                    <div
                      key={lnk.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3 py-2 text-xs"
                    >
                      {safeHref ? (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 text-[#299E49] dark:text-[#62E66B] hover:underline truncate"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{lnk.label}</span>
                        </a>
                      ) : (
                        <span className="flex items-center gap-2 text-[#65716A] dark:text-[#A5ADA7] truncate">
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{lnk.label}</span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          updateJob(job.id, {
                            referenceLinks: job.referenceLinks.filter((r) => r.id !== lnk.id),
                          })
                        }
                        className="text-[#929D95] hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Local File Metadata */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#65716A] dark:text-[#A5ADA7]">
              File References &amp; Small Previews
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={attachDesc}
                onChange={(e) => setAttachDesc(e.target.value)}
                placeholder="Description (e.g. Final vector export)"
                className="flex-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
              />
              <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer">
                <Paperclip className="h-3.5 w-3.5" />
                Select File
                <input type="file" onChange={handleFileMetadataAttach} className="hidden" />
              </label>
            </div>
            <p className="text-[11px] text-[#929D95] dark:text-[#737D76]">
              Records file name &amp; description in Firestore (and previews for images under 150 KB). Large deliverables can be linked via Google Drive or cloud links.
            </p>

            {(job.attachments || []).length > 0 && (
              <div className="space-y-2">
                {job.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {(() => {
                        const safePreview = sanitizeImageDataUrl(att.previewDataUrl);
                        return safePreview ? (
                          <img
                            src={safePreview}
                            alt={att.name}
                            className="h-10 w-10 rounded-lg object-cover shrink-0 border border-[#DCE3DE] dark:border-[#343B36]"
                          />
                        ) : null;
                      })()}
                      <div className="min-w-0">
                        <p className="font-medium text-[#18211B] dark:text-[#F2F5F2] truncate">
                          {att.name}
                        </p>
                        <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] truncate">
                          {att.description}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateJob(job.id, {
                          attachments: job.attachments.filter((a) => a.id !== att.id),
                        })
                      }
                      className="text-[#929D95] hover:text-red-500 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Activity Timeline & Danger Actions */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
            Activity Timeline
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await updateJob(
                  job.id,
                  { archived: !job.archived },
                  {
                    action: job.archived ? 'Job restored' : 'Job archived',
                    detail: job.clientName,
                  }
                );
                onBack();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2] cursor-pointer"
            >
              <Archive className="h-3.5 w-3.5" />
              {job.archived ? 'Restore' : 'Archive'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-500 hover:bg-red-500/10 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>

        {jobActivity.length === 0 ? (
          <p className="text-xs text-[#929D95] dark:text-[#737D76]">
            No activity recorded yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {jobActivity.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-4 border-b border-[#DCE3DE]/60 dark:border-[#343B36]/60 pb-2.5 last:border-0 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                    {entry.action}
                  </span>
                  {entry.detail && (
                    <span className="text-[#65716A] dark:text-[#A5ADA7]"> — {entry.detail}</span>
                  )}
                </div>
                <span className="font-mono-num text-[11px] text-[#929D95] dark:text-[#737D76] shrink-0">
                  {formatDateTimeValue(
                    entry.createdAtMs,
                    preferences.dateFormat,
                    preferences.timeFormat
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Permanently Delete Job?"
        description={`This will permanently remove "${job.clientName}" and its checklist, notes, and payment records.`}
        confirmLabel="Delete Forever"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          deleteJob(job.id);
          onBack();
        }}
      />
    </div>
  );
};
