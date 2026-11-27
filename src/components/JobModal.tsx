import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  EXAMPLE_BRANDING_CHECKLIST,
  JOB_CATEGORIES,
  JOB_PRIORITIES,
  JOB_STATUSES,
  type Job,
  type JobPriority,
  type JobStatus,
  type ReferenceLink,
} from '../types/tempad';
import { generateId, sanitizeHttpUrl } from '../utils/formatters';

interface JobModalProps {
  open: boolean;
  editingJob?: Job | null;
  onClose: () => void;
  onCreated?: (jobId: string) => void;
}

export const JobModal: React.FC<JobModalProps> = ({
  open,
  editingJob,
  onClose,
  onCreated,
}) => {
  const { createJob, updateJob, preferences, showToast } = useTemPad();

  const [clientName, setClientName] = useState(editingJob?.clientName || '');
  const [jobTitle, setJobTitle] = useState(editingJob?.jobTitle || '');
  const [description, setDescription] = useState(editingJob?.description || '');
  const [category, setCategory] = useState(editingJob?.category || 'Logo Design');
  const [priority, setPriority] = useState<JobPriority>(editingJob?.priority || 'Normal');
  const [status, setStatus] = useState<JobStatus>(editingJob?.status || 'Not Started');
  const [startDate, setStartDate] = useState(editingJob?.startDate || '');
  const [deadline, setDeadline] = useState(editingJob?.deadline || '');
  const [reminderAt, setReminderAt] = useState(editingJob?.reminderAt || '');
  const [clientPhone, setClientPhone] = useState(editingJob?.clientPhone || '');
  const [clientEmail, setClientEmail] = useState(editingJob?.clientEmail || '');
  const [whatsapp, setWhatsapp] = useState(editingJob?.whatsapp || '');
  const [agreedAmount, setAgreedAmount] = useState(
    editingJob?.payment?.agreedAmount ? String(editingJob.payment.agreedAmount) : ''
  );
  const [notes, setNotes] = useState(editingJob?.notes || '');
  const [referenceLinks, setReferenceLinks] = useState<ReferenceLink[]>(
    editingJob?.referenceLinks || []
  );
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [applyBrandingTemplate, setApplyBrandingTemplate] = useState(false);
  const [showOptional, setShowOptional] = useState(Boolean(editingJob));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleAddLink = () => {
    if (!newLinkUrl.trim()) return;
    const safeUrl = sanitizeHttpUrl(newLinkUrl);
    if (!safeUrl) {
      setError('Please enter a valid http:// or https:// reference link.');
      return;
    }
    setError('');
    setReferenceLinks((prev) => [
      ...prev,
      {
        id: generateId('lnk'),
        label: newLinkLabel.trim().slice(0, 120) || safeUrl.slice(0, 120),
        url: safeUrl,
      },
    ]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      setError('Please enter a client or project name.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      const parsedBudget = Math.max(0, Number(agreedAmount) || 0);

      if (editingJob) {
        await updateJob(
          editingJob.id,
          {
            clientName: clientName.trim(),
            jobTitle: jobTitle.trim(),
            description: description.trim(),
            category,
            priority,
            status,
            startDate,
            deadline,
            reminderAt,
            clientPhone: clientPhone.trim(),
            clientEmail: clientEmail.trim(),
            whatsapp: whatsapp.trim(),
            notes: notes.trim(),
            referenceLinks,
            payment: {
              ...editingJob.payment,
              agreedAmount: parsedBudget,
              quotedAmount: editingJob.payment.quotedAmount || parsedBudget,
            },
          },
          { action: 'Job updated', detail: `Updated details for ${clientName.trim()}` }
        );
        showToast({ type: 'success', title: `Updated "${clientName.trim()}"` });
        onClose();
      } else {
        const checklist = applyBrandingTemplate
          ? EXAMPLE_BRANDING_CHECKLIST.map((title) => ({
              id: generateId('chk'),
              title,
              description: '',
              completed: false,
              dueDate: '',
            }))
          : [];

        const newId = await createJob({
          clientName: clientName.trim(),
          jobTitle: jobTitle.trim(),
          description: description.trim(),
          category,
          priority,
          status,
          startDate,
          deadline,
          reminderAt,
          clientPhone: clientPhone.trim(),
          clientEmail: clientEmail.trim(),
          whatsapp: whatsapp.trim(),
          notes: notes.trim(),
          referenceLinks,
          checklist,
          payment: {
            quotedAmount: parsedBudget,
            agreedAmount: parsedBudget,
            amountPaid: 0,
            status: 'Not Paid',
            notes: '',
          },
        });
        onCreated?.(newId);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save job.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE3DE] dark:border-[#343B36] shrink-0">
          <div>
            <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
              {editingJob ? 'Edit Client Job' : 'Add New Job'}
            </h2>
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
              Only a client or project name is required. Everything else is optional.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Core Quick Fields */}
          <div>
            <label className="block text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] mb-1.5">
              Client / Project Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={160}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="e.g. Kora Studio Rebrand, Tunde's Bakery"
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2.5 text-sm font-medium text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Job Title
              </label>
              <input
                type="text"
                maxLength={200}
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Brand Identity & Packaging"
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              >
                {JOB_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as JobPriority)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              >
                {JOB_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as JobStatus)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              >
                {JOB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Deadline
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              />
            </div>
          </div>

          {!editingJob && (
            <label className="flex items-center gap-2.5 text-xs text-[#65716A] dark:text-[#A5ADA7] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={applyBrandingTemplate}
                onChange={(e) => setApplyBrandingTemplate(e.target.checked)}
                className="rounded border-[#DCE3DE] dark:border-[#343B36] accent-[#299E49] dark:accent-[#62E66B]"
              />
              <span>Pre-fill optional 10-step branding checklist</span>
            </label>
          )}

          {/* Expandable Optional Details */}
          <div className="pt-2 border-t border-[#DCE3DE] dark:border-[#343B36]">
            <button
              type="button"
              onClick={() => setShowOptional((v) => !v)}
              className="flex items-center justify-between w-full py-1.5 text-xs font-semibold text-[#299E49] dark:text-[#62E66B] cursor-pointer"
            >
              <span>Additional Details (Dates, Contact, Budget, Notes, Links)</span>
              {showOptional ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showOptional && (
              <div className="mt-3 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    maxLength={4000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Project scope, deliverables, or brief summary..."
                    className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                      Reminder Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      value={reminderAt}
                      onChange={(e) => setReminderAt(e.target.value)}
                      className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                      Budget / Agreed Price ({preferences.currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={agreedAmount}
                      onChange={(e) => setAgreedAmount(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                      Client Phone Number
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="+234..."
                      className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                      Client Email
                    </label>
                    <input
                      type="email"
                      maxLength={160}
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="client@example.com"
                      className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                      WhatsApp Contact
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="+234..."
                      className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                    Project Notes
                  </label>
                  <textarea
                    rows={3}
                    maxLength={10000}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Creative direction, client feedback, file specs..."
                    className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1.5">
                    Reference Links
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newLinkLabel}
                      onChange={(e) => setNewLinkLabel(e.target.value)}
                      placeholder="Label (e.g. Figma Brief)"
                      className="sm:w-1/3 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                    <input
                      type="url"
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
                    />
                    <button
                      type="button"
                      onClick={handleAddLink}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  {referenceLinks.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {referenceLinks.map((lnk) => (
                        <div
                          key={lnk.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] px-3 py-1.5 text-xs"
                        >
                          <span className="truncate text-[#18211B] dark:text-[#F2F5F2]">
                            {lnk.label} — <span className="text-[#65716A]">{lnk.url}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setReferenceLinks((prev) => prev.filter((item) => item.id !== lnk.id))
                            }
                            className="text-[#929D95] hover:text-red-500"
                            aria-label="Remove link"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}
        </form>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] px-4 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:opacity-85 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-2 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : editingJob ? 'Save Changes' : 'Save Job'}
          </button>
        </div>
      </div>
    </div>
  );
};
