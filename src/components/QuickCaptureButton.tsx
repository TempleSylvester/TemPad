import React, { useState } from 'react';
import { Bell, Briefcase, CheckSquare, Plus, StickyNote, X } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';

interface QuickCaptureButtonProps {
  onCaptureJob: () => void;
  onCaptureNote: () => void;
  onCaptureReminder: () => void;
}

export const QuickCaptureButton: React.FC<QuickCaptureButtonProps> = ({
  onCaptureJob,
  onCaptureNote,
  onCaptureReminder,
}) => {
  const { createTask } = useTemPad();
  const [menuOpen, setMenuOpen] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');

  const handleQuickTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim()) return;
    await createTask({ title: quickTaskTitle.trim() });
    setQuickTaskTitle('');
    setTaskModalOpen(false);
  };

  return (
    <>
      <div className="fixed bottom-20 md:bottom-6 right-5 z-40">
        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={() => setMenuOpen(false)}
            />
            <div className="relative z-20 mb-3 w-52 rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] shadow-2xl p-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCaptureJob();
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
              >
                <Briefcase className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
                Add Client Job
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setTaskModalOpen(true);
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
              >
                <CheckSquare className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
                Add Quick Task
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCaptureNote();
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
              >
                <StickyNote className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
                Add Sticky Note
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCaptureReminder();
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
              >
                <Bell className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
                Add Reminder
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Quick Capture"
          title="Quick Capture"
          className="h-12 w-12 rounded-2xl bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09] shadow-lg flex items-center justify-center hover:opacity-95 active:scale-95 transition cursor-pointer ml-auto"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
        </button>
      </div>

      {/* Inline Quick Task Capture Modal */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
                Add Quick Task
              </h2>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="p-1 text-[#65716A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleQuickTaskSubmit} className="space-y-3">
              <input
                type="text"
                autoFocus
                required
                maxLength={240}
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="What needs to get done?"
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2.5 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
