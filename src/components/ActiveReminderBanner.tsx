import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Maximize2,
  VolumeX,
  X,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { SNOOZE_OPTIONS, isDayBasedRecurrence } from '../types/tempad';
import { formatDateTimeValue } from '../utils/formatters';

export const ActiveReminderBanner: React.FC = () => {
  const {
    notifications,
    reminders,
    snoozeReminder,
    completeReminder,
    preferences,
    setActiveView,
    setSelectedJobId,
    showToast,
  } = useTemPad();

  const [showSnoozeOptions, setShowSnoozeOptions] = useState(false);
  const [showCustomSnooze, setShowCustomSnooze] = useState(false);
  const [customSnoozeMins, setCustomSnoozeMins] = useState('15');

  if (notifications.activeAlerts.length === 0) return null;

  const current = notifications.activeAlerts[0];
  const latest = reminders.find((r) => r.id === current.id) || current;
  const isDayRecurring =
    latest.repeatEnabled && isDayBasedRecurrence(latest.repeatIntervalMinutes);

  const clearBannerAlert = () => {
    setShowSnoozeOptions(false);
    setShowCustomSnooze(false);
    notifications.stopRinging();
    notifications.dismissAlert(latest.id);
  };

  const handleDismiss = () => {
    clearBannerAlert();
    showToast({
      type: 'info',
      title: 'Alarm dismissed',
      description: latest.title,
    });
  };

  const handleSnooze = (minutes: number) => {
    clearBannerAlert();
    void snoozeReminder(latest, minutes);
  };

  return (
    <div className="mb-4 rounded-2xl bg-amber-500/12 border border-amber-500/45 p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <BellRing
            className={`h-5 w-5 text-amber-500 shrink-0 mt-0.5 ${
              notifications.isRinging ? 'animate-bounce' : ''
            }`}
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#18211B] dark:text-[#F2F5F2]">
              Reminder: {latest.title}
            </p>
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] truncate">
              {latest.jobName ? `${latest.jobName} · ` : ''}
              {latest.description || latest.type}
              {isDayRecurring
                ? ` · Next: ${formatDateTimeValue(
                    latest.triggerAt,
                    preferences.dateFormat,
                    preferences.timeFormat
                  )}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {notifications.isRinging && (
            <button
              type="button"
              onClick={() => notifications.stopRinging()}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <VolumeX className="h-3.5 w-3.5" />
              Stop Ring
            </button>
          )}

          {notifications.localSettings.fullScreenAlarm && notifications.isOverlayMinimized && (
            <button
              type="button"
              onClick={() => notifications.setIsOverlayMinimized(false)}
              className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] cursor-pointer"
              title="Expand full-screen alarm"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Expand
            </button>
          )}

          {latest.jobId && (
            <button
              type="button"
              onClick={() => {
                clearBannerAlert();
                setActiveView('jobs');
                setSelectedJobId(latest.jobId);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Job
            </button>
          )}

          <div className="inline-flex items-center rounded-lg overflow-hidden border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715]">
            <button
              type="button"
              onClick={() => handleSnooze(preferences.defaultSnoozeMinutes || 30)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" />
              Snooze {preferences.defaultSnoozeMinutes || 30}m
            </button>
            <button
              type="button"
              onClick={() => setShowSnoozeOptions((prev) => !prev)}
              aria-label="Choose snooze duration"
              title="More snooze durations"
              className="border-l border-[#DCE3DE] dark:border-[#343B36] px-1.5 py-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showSnoozeOptions ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Dismiss
          </button>

          {!isDayRecurring && (
            <button
              type="button"
              onClick={() => {
                clearBannerAlert();
                void completeReminder(latest);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Done
            </button>
          )}
        </div>
      </div>

      {showSnoozeOptions && (
        <div className="pt-2 border-t border-amber-500/30 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#65716A] dark:text-[#A5ADA7] mr-1 font-medium">
            Snooze for:
          </span>
          {SNOOZE_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => handleSnooze(opt.minutes)}
              className="rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-1 text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
            >
              {opt.label}
            </button>
          ))}
          {showCustomSnooze ? (
            <span className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={10080}
                value={customSnoozeMins}
                onChange={(e) => setCustomSnoozeMins(e.target.value)}
                aria-label="Custom snooze minutes"
                className="w-14 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-0.5 text-[11px] font-mono-num"
              />
              <button
                type="button"
                onClick={() =>
                  handleSnooze(Math.max(1, Number(customSnoozeMins) || 15))
                }
                className="rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-2 py-0.5 text-white dark:text-[#080B09] font-semibold cursor-pointer"
              >
                Apply
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowCustomSnooze(true)}
              className="rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-1 text-[#65716A] dark:text-[#A5ADA7] cursor-pointer"
            >
              Custom...
            </button>
          )}
        </div>
      )}
    </div>
  );
};
