import React, { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  ArrowUp,
  Bell,
  Briefcase,
  CheckCircle2,
  Edit3,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  STICKY_COLOR_STYLES,
  type StickyColor,
  type StickyNote,
} from '../types/tempad';
import { formatDateTimeValue } from '../utils/formatters';

interface NoteModalProps {
  open: boolean;
  editingNote?: StickyNote | null;
  onClose: () => void;
}

export const StickyNoteModal: React.FC<NoteModalProps> = ({
  open,
  editingNote,
  onClose,
}) => {
  const { createNote, updateNote, showToast } = useTemPad();
  const [title, setTitle] = useState(editingNote?.title || '');
  const [content, setContent] = useState(editingNote?.content || '');
  const [color, setColor] = useState<StickyColor>(editingNote?.color || 'yellow');
  const [reminderAt, setReminderAt] = useState(editingNote?.reminderAt || '');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    setSaving(true);
    try {
      if (editingNote) {
        await updateNote(editingNote.id, {
          title: title.trim(),
          content: content.trim(),
          color,
          reminderAt,
        });
        showToast({ type: 'success', title: 'Note updated' });
      } else {
        await createNote({
          title: title.trim(),
          content: content.trim(),
          color,
          reminderAt,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE3DE] dark:border-[#343B36]">
          <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
            {editingNote ? 'Edit Sticky Note' : 'New Sticky Note'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#65716A] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
              Title (optional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Idea, quick quote, reminder..."
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
              Note Content
            </label>
            <textarea
              rows={5}
              autoFocus
              maxLength={5000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write anything that comes to mind..."
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3 text-xs text-[#18211B] dark:text-[#F2F5F2]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1.5">
              Colour
            </label>
            <div className="flex items-center gap-2.5">
              {(Object.keys(STICKY_COLOR_STYLES) as StickyColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  title={STICKY_COLOR_STYLES[c].label}
                  className={`h-7 w-7 rounded-full border-2 transition cursor-pointer ${
                    color === c
                      ? 'border-[#18211B] dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: STICKY_COLOR_STYLES[c].swatch }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
              Optional Reminder
            </label>
            <input
              type="datetime-local"
              value={reminderAt}
              onChange={(e) => setReminderAt(e.target.value)}
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface StickyNotesViewProps {
  onNewNote: () => void;
  onEditNote: (note: StickyNote) => void;
}

export const StickyNotesView: React.FC<StickyNotesViewProps> = ({
  onNewNote,
  onEditNote,
}) => {
  const {
    notes,
    preferences,
    updateNote,
    deleteNote,
    convertNoteToJob,
    globalSearch,
    showToast,
  } = useTemPad();

  const [localSearch, setLocalSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'active' | 'completed' | 'archived'>('active');

  const q = (localSearch || globalSearch).trim().toLowerCase();

  const filtered = notes
    .filter((n) => {
      if (filterTab === 'archived') return n.archived;
      if (filterTab === 'completed') return !n.archived && n.completed;
      return !n.archived && !n.completed;
    })
    .filter((n) => {
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.order || 0) - (a.order || 0);
    });

  const handleBringForward = async (note: StickyNote) => {
    await updateNote(note.id, { order: Date.now() });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            Sticky Notes
          </h1>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Capture quick ideas, rough concepts, and reminders outside client folders.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewNote}
          className="inline-flex items-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition self-start cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Sticky Note
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#929D95]" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search sticky notes..."
            className="w-full rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] pl-8 pr-3 py-2 text-xs"
          />
        </div>

        <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1 self-start">
          {(['active', 'completed', 'archived'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterTab(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                filterTab === tab
                  ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                  : 'text-[#65716A] dark:text-[#A5ADA7]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-10 text-center">
          <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            No sticky notes here yet
          </p>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Jot down inspiration, quick client quotes, or rough notes and convert any note into a job later.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((note) => {
            const palette = STICKY_COLOR_STYLES[note.color] || STICKY_COLOR_STYLES.yellow;
            return (
              <div
                key={note.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition ${palette.bg} ${palette.border}`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className={`font-display text-sm font-bold text-[#18211B] dark:text-[#F2F5F2] ${
                        note.completed ? 'line-through opacity-70' : ''
                      }`}
                    >
                      {note.title || 'Quick Note'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => updateNote(note.id, { pinned: !note.pinned })}
                      title={note.pinned ? 'Unpin' : 'Pin'}
                      className={`p-1 rounded-lg ${
                        note.pinned
                          ? 'text-[#299E49] dark:text-[#62E66B]'
                          : 'text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B]'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {note.content && (
                    <p
                      className={`text-xs text-[#18211B]/85 dark:text-[#F2F5F2]/90 whitespace-pre-wrap leading-relaxed ${
                        note.completed ? 'line-through opacity-70' : ''
                      }`}
                    >
                      {note.content}
                    </p>
                  )}

                  {note.reminderAt && (
                    <p className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[#65716A] dark:text-[#A5ADA7]">
                      <Bell className="h-3 w-3" />
                      {formatDateTimeValue(
                        note.reminderAt,
                        preferences.dateFormat,
                        preferences.timeFormat
                      )}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 pt-2 border-t border-black/10 dark:border-white/10">
                  {/* Colour Swatches */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(Object.keys(STICKY_COLOR_STYLES) as StickyColor[]).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateNote(note.id, { color: c })}
                          title={STICKY_COLOR_STYLES[c].label}
                          className={`h-3.5 w-3.5 rounded-full border ${
                            note.color === c
                              ? 'border-[#18211B] dark:border-white scale-115'
                              : 'border-black/20 dark:border-white/20'
                          }`}
                          style={{ backgroundColor: STICKY_COLOR_STYLES[c].swatch }}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await convertNoteToJob(note);
                        showToast({ type: 'success', title: 'Converted note to Client Job' });
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#18211B] dark:text-[#F2F5F2] hover:underline cursor-pointer"
                      title="Convert note into a full client job"
                    >
                      <Briefcase className="h-3 w-3" />
                      To Job
                    </button>
                  </div>

                  {/* Action Row */}
                  <div className="flex items-center justify-between gap-1 text-[#65716A] dark:text-[#A5ADA7]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditNote(note)}
                        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                        title="Edit"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateNote(note.id, { completed: !note.completed })}
                        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                        title={note.completed ? 'Mark active' : 'Mark completed'}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBringForward(note)}
                        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                        title="Move to top"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateNote(note.id, { archived: !note.archived })}
                        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                        title={note.archived ? 'Restore' : 'Archive'}
                      >
                        {note.archived ? (
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteNote(note.id)}
                      className="p-1.5 rounded-lg hover:text-red-500"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
