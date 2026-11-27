import React, { useState } from 'react';
import { Briefcase, Plus, Search, Trash2, Clock } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  JOB_PRIORITIES,
  TASK_CATEGORIES,
  type JobPriority,
} from '../types/tempad';
import { formatDateValue } from '../utils/formatters';

export const QuickTasksView: React.FC = () => {
  const {
    tasks,
    preferences,
    createTask,
    updateTask,
    deleteTask,
    convertTaskToJob,
    globalSearch,
  } = useTemPad();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(TASK_CATEGORIES[0]);
  const [priority, setPriority] = useState<JobPriority>('Normal');
  const [deadline, setDeadline] = useState('');
  const [reminderAt, setReminderAt] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [localSearch, setLocalSearch] = useState('');
  const [filter, setFilter] = useState<'active' | 'completed' | 'all'>('active');

  const q = (localSearch || globalSearch).trim().toLowerCase();

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await createTask({
      title: title.trim(),
      category,
      priority,
      deadline,
      reminderAt,
    });
    setTitle('');
    setDeadline('');
    setReminderAt('');
  };

  const filtered = tasks
    .filter((t) => {
      if (filter === 'active') return !t.completed;
      if (filter === 'completed') return t.completed;
      return true;
    })
    .filter((t) => {
      if (!q) return true;
      return t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
    })
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
          Quick Tasks
        </h1>
        <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
          Personal responsibilities like portfolio updates, admin bills, or research.
        </p>
      </div>

      {/* Quick Entry Bar */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a personal task (e.g. Update portfolio, Pay invoice)..."
            className="flex-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2.5 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
          />
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#65716A] dark:text-[#A5ADA7]"
          >
            {showAdvanced ? 'Less' : 'Options'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Task
          </button>
        </div>

        {showAdvanced && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as JobPriority)}
              className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
            >
              {JOB_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
              title="Optional deadline"
            />
            <input
              type="datetime-local"
              value={reminderAt}
              onChange={(e) => setReminderAt(e.target.value)}
              className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs"
              title="Optional reminder"
            />
          </div>
        )}
      </form>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#929D95]" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Filter quick tasks..."
            className="w-full rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] pl-8 pr-3 py-2 text-xs"
          />
        </div>

        <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1 self-start">
          {(['active', 'completed', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                filter === f
                  ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                  : 'text-[#65716A] dark:text-[#A5ADA7]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Task List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-10 text-center">
          <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            No quick tasks to show
          </p>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Use the bar above to capture personal to-dos and convert any of them into a full client job if needed.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
          {filtered.map((task) => (
            <div
              key={task.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={task.completed}
                  onChange={() => updateTask(task.id, { completed: !task.completed })}
                  className="mt-0.5 h-4 w-4 rounded accent-[#299E49] dark:accent-[#62E66B]"
                />
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium ${
                      task.completed
                        ? 'line-through text-[#929D95] dark:text-[#737D76]'
                        : 'text-[#18211B] dark:text-[#F2F5F2]'
                    }`}
                  >
                    {task.title}
                  </p>
                  <p className="text-xs text-[#65716A] dark:text-[#737D76] mt-0.5 flex flex-wrap items-center gap-2">
                    <span>{task.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{task.priority}</span>
                    {task.deadline && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDateValue(task.deadline, preferences.dateFormat)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </label>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => convertTaskToJob(task)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
                  title="Convert to full client job"
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  To Job
                </button>
                <button
                  type="button"
                  onClick={() => deleteTask(task.id)}
                  className="p-1.5 text-[#929D95] hover:text-red-500"
                  title="Delete task"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
