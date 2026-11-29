import React, { Suspense, lazy, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Menu,
  Monitor,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { TemPadProvider, useTemPad } from './context/TemPadContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ContextPanel } from './components/ContextPanel';
import { JobsView } from './components/JobsView';
import { ActiveReminderBanner } from './components/ActiveReminderBanner';
import { QuickCaptureButton } from './components/QuickCaptureButton';
import { ToastContainer } from './components/ToastContainer';
import { useSEO } from './hooks/useSEO';
import type { Job, Reminder, StickyNote } from './types/tempad';

const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const OnboardingScreen = lazy(() =>
  import('./components/OnboardingScreen').then((m) => ({ default: m.OnboardingScreen }))
);
const JobModal = lazy(() =>
  import('./components/JobModal').then((m) => ({ default: m.JobModal }))
);
const JobWorkspace = lazy(() =>
  import('./components/JobWorkspace').then((m) => ({ default: m.JobWorkspace }))
);
const OverviewView = lazy(() =>
  import('./components/OverviewView').then((m) => ({ default: m.OverviewView }))
);
const PriorityView = lazy(() =>
  import('./components/PriorityView').then((m) => ({ default: m.PriorityView }))
);
const UpcomingView = lazy(() =>
  import('./components/UpcomingView').then((m) => ({ default: m.UpcomingView }))
);
const RemindersView = lazy(() =>
  import('./components/RemindersView').then((m) => ({ default: m.RemindersView }))
);
const ReminderModal = lazy(() =>
  import('./components/RemindersView').then((m) => ({ default: m.ReminderModal }))
);
const StickyNotesView = lazy(() =>
  import('./components/StickyNotesView').then((m) => ({ default: m.StickyNotesView }))
);
const StickyNoteModal = lazy(() =>
  import('./components/StickyNotesView').then((m) => ({ default: m.StickyNoteModal }))
);
const QuickTasksView = lazy(() =>
  import('./components/QuickTasksView').then((m) => ({ default: m.QuickTasksView }))
);
const CompletedArchiveView = lazy(() =>
  import('./components/CompletedArchiveView').then((m) => ({ default: m.CompletedArchiveView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const ConnectedDevicesView = lazy(() =>
  import('./components/ConnectedDevicesView').then((m) => ({ default: m.ConnectedDevicesView }))
);
const HelpAboutView = lazy(() =>
  import('./components/HelpAboutView').then((m) => ({ default: m.HelpAboutView }))
);
const InstallPromptModal = lazy(() =>
  import('./components/InstallPromptModal').then((m) => ({ default: m.InstallPromptModal }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center py-16">
    <div className="h-5 w-5 rounded-full border-2 border-[#299E49]/30 dark:border-[#62E66B]/30 border-t-[#299E49] dark:border-t-[#62E66B] animate-spin" />
  </div>
);

const ScreenLoadingFallback: React.FC = () => (
  <div className="min-h-screen flex flex-col items-center justify-center bg-[#F1F5F2] dark:bg-[#080B09] text-[#18211B] dark:text-[#F2F5F2] gap-4">
    <div className="h-6 w-6 rounded-full border-2 border-[#299E49]/30 dark:border-[#62E66B]/30 border-t-[#299E49] dark:border-t-[#62E66B] animate-spin" />
  </div>
);

const LOGO_URL = '/assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png';

const WorkspaceShell: React.FC = () => {
  const {
    user,
    authLoading,
    needsOnboarding,
    preferences,
    updatePreferences,
    syncStatus,
    hasPendingSync,
    syncErrorMessage,
    retrySync,
    activeView,
    setActiveView,
    selectedJobId,
    setSelectedJobId,
    jobs,
    exportBackupJSON,
  } = useTemPad();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [contextPanelOpen, setContextPanelOpen] = useState(true);

  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<StickyNote | null>(null);

  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [reminderPrefill, setReminderPrefill] = useState<{
    jobId?: string;
    jobName?: string;
    title?: string;
    type?: string;
  } | null>(null);

  const [installSessionDismissed, setInstallSessionDismissed] = useState(false);
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);

  useSEO({
    isAuthenticated: Boolean(user),
    activeView,
    hasSelectedJob: Boolean(selectedJobId),
  });

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F1F5F2] dark:bg-[#080B09] text-[#18211B] dark:text-[#F2F5F2] gap-4">
        <img
          src={LOGO_URL}
          alt="TemPad"
          width={56}
          height={56}
          decoding="async"
          className="h-14 w-14 rounded-2xl object-contain"
        />
        <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">Loading TemPad workspace...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <AuthScreen />
      </Suspense>
    );
  }

  if (needsOnboarding) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <OnboardingScreen />
      </Suspense>
    );
  }

  const selectedJob = selectedJobId ? jobs.find((j) => j.id === selectedJobId) || null : null;

  // Check optional backup reminder
  const showBackupReminder = (() => {
    if (backupBannerDismissed || !preferences.backupReminderDays || jobs.length === 0) return false;
    if (!preferences.lastBackupAt) return jobs.length >= 3;
    const daysSince = (Date.now() - Date.parse(preferences.lastBackupAt)) / (1000 * 60 * 60 * 24);
    return daysSince >= preferences.backupReminderDays;
  })();

  const openNewJob = () => {
    setEditingJob(null);
    setJobModalOpen(true);
  };

  const openEditJob = (job: Job) => {
    setEditingJob(job);
    setJobModalOpen(true);
  };

  const openNewNote = () => {
    setEditingNote(null);
    setNoteModalOpen(true);
  };

  const openNewReminder = (prefill?: {
    jobId?: string;
    jobName?: string;
    title?: string;
    type?: string;
  }) => {
    setEditingReminder(null);
    setReminderPrefill(prefill || null);
    setReminderModalOpen(true);
  };

  const handleQuickContextAction = (
    action: 'job' | 'task' | 'note' | 'reminder',
    prefillJobId?: string
  ) => {
    if (action === 'job') openNewJob();
    else if (action === 'note') openNewNote();
    else if (action === 'task') {
      setSelectedJobId(null);
      setActiveView('tasks');
    } else if (action === 'reminder') {
      const targetJob = prefillJobId ? jobs.find((j) => j.id === prefillJobId) : null;
      openNewReminder(
        targetJob
          ? {
              jobId: targetJob.id,
              jobName: targetJob.clientName,
              title: `Reminder: ${targetJob.clientName}`,
              type: 'Following up with a client',
            }
          : undefined
      );
    }
  };

  const cycleTheme = () => {
    const order: ('dark' | 'light' | 'system')[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(preferences.theme) + 1) % order.length];
    updatePreferences({ theme: next });
  };

  const renderMainContent = () => {
    if (selectedJob) {
      return (
        <JobWorkspace
          job={selectedJob}
          onBack={() => setSelectedJobId(null)}
          onEdit={openEditJob}
          onScheduleReminder={(prefill) => openNewReminder(prefill)}
        />
      );
    }

    switch (activeView) {
      case 'overview':
        return <OverviewView />;
      case 'jobs':
        return <JobsView onAddJob={openNewJob} onEditJob={openEditJob} />;
      case 'priority':
        return <PriorityView />;
      case 'upcoming':
        return <UpcomingView />;
      case 'reminders':
        return (
          <RemindersView
            onNewReminder={() => openNewReminder()}
            onEditReminder={(rem) => {
              setEditingReminder(rem);
              setReminderPrefill(null);
              setReminderModalOpen(true);
            }}
          />
        );
      case 'notes':
        return (
          <StickyNotesView
            onNewNote={openNewNote}
            onEditNote={(note) => {
              setEditingNote(note);
              setNoteModalOpen(true);
            }}
          />
        );
      case 'tasks':
        return <QuickTasksView />;
      case 'completed':
        return <CompletedArchiveView mode="completed" />;
      case 'archive':
        return <CompletedArchiveView mode="archive" />;
      case 'settings':
        return <SettingsView onResetInstallDismissal={() => setInstallSessionDismissed(false)} />;
      case 'devices':
        return <ConnectedDevicesView />;
      case 'help':
        return <HelpAboutView />;
      default:
        return <JobsView onAddJob={openNewJob} onEditJob={openEditJob} />;
    }
  };

  return (
    <div className="h-screen flex overflow-hidden bg-[#F1F5F2] dark:bg-[#080B09] text-[#18211B] dark:text-[#F2F5F2]">
      {/* Left Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Central Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Compact Top Bar */}
        <header className="h-15 shrink-0 px-4 sm:px-6 flex items-center justify-between gap-3 bg-white/80 dark:bg-[#141715]/80 backdrop-blur-md border-b border-[#DCE3DE] dark:border-[#343B36]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden rounded-lg p-2 -ml-1 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src={LOGO_URL}
              alt="TemPad"
              width={28}
              height={28}
              decoding="async"
              className="h-7 w-7 rounded-lg object-contain md:hidden"
            />
            <nav aria-label="Breadcrumb" className="min-w-0">
              {selectedJob ? (
                <ol className="flex items-center gap-1.5 text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] truncate">
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedJobId(null);
                        setActiveView('jobs');
                      }}
                      className="hover:text-[#18211B] dark:hover:text-[#F2F5F2] cursor-pointer"
                    >
                      My Jobs
                    </button>
                  </li>
                  <li aria-hidden="true">/</li>
                  <li className="truncate text-[#18211B] dark:text-[#F2F5F2]" aria-current="page">
                    {selectedJob.clientName}
                  </li>
                </ol>
              ) : (
                <span className="text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] truncate">
                  Personal Workspace
                </span>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {syncStatus === 'error' ? (
              <button
                type="button"
                onClick={retrySync}
                title={syncErrorMessage || 'Sync failed — click to retry'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15 transition cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Sync Failed · Retry</span>
              </button>
            ) : syncStatus === 'offline' ? (
              <span
                title={
                  hasPendingSync
                    ? 'Offline — changes saved locally and queued to sync automatically'
                    : 'Offline — all local data remains accessible'
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400"
              >
                <CloudOff className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {hasPendingSync ? 'Offline · Saved locally' : 'Offline'}
                </span>
              </span>
            ) : syncStatus === 'syncing' ? (
              <span
                title="Synchronizing changes with cloud database..."
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span className="hidden sm:inline">Syncing...</span>
              </span>
            ) : (
              <span
                title="Online and synced with Cloud Firestore"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] px-2.5 py-1 text-xs font-medium text-[#299E49] dark:text-[#62E66B]"
              >
                <Cloud className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Synced</span>
              </span>
            )}

            <button
              type="button"
              onClick={cycleTheme}
              title={`Theme: ${preferences.theme} (click to switch)`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
            >
              {preferences.theme === 'dark' ? (
                <Moon className="h-3.5 w-3.5" />
              ) : preferences.theme === 'light' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Monitor className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline capitalize">{preferences.theme}</span>
            </button>

            <button
              type="button"
              onClick={() => setContextPanelOpen((o) => !o)}
              title={contextPanelOpen ? 'Hide context panel' : 'Show context panel'}
              aria-label="Toggle context panel"
              className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2] transition cursor-pointer"
            >
              {contextPanelOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6 pb-24 md:pb-10">
          <div className="max-w-5xl mx-auto">
            <ActiveReminderBanner />

            {showBackupReminder && (
              <div className="mb-4 rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <p className="text-[#65716A] dark:text-[#A5ADA7]">
                  Friendly backup reminder: export a JSON snapshot of your TemPad workspace to keep an offline copy.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={exportBackupJSON}
                    className="rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 font-semibold text-white dark:text-[#080B09] cursor-pointer"
                  >
                    Export Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupBannerDismissed(true)}
                    className="text-[#929D95] hover:text-[#18211B] dark:hover:text-[#F2F5F2] px-2 py-1"
                  >
                    Later
                  </button>
                </div>
              </div>
            )}

            <Suspense fallback={<ViewLoadingFallback />}>{renderMainContent()}</Suspense>
          </div>
        </main>
      </div>

      {/* Right Contextual Panel */}
      <ContextPanel
        open={contextPanelOpen}
        onClose={() => setContextPanelOpen(false)}
        onQuickAction={handleQuickContextAction}
      />

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav onOpenMenu={() => setMobileMenuOpen(true)} />

      {/* Quick Capture Button */}
      <QuickCaptureButton
        onCaptureJob={openNewJob}
        onCaptureNote={openNewNote}
        onCaptureReminder={() => openNewReminder()}
      />

      {/* Modals */}
      <Suspense fallback={null}>
        {jobModalOpen && (
          <JobModal
            key={editingJob?.id || 'new-job'}
            open={jobModalOpen}
            editingJob={editingJob}
            onClose={() => {
              setJobModalOpen(false);
              setEditingJob(null);
            }}
          />
        )}

        {noteModalOpen && (
          <StickyNoteModal
            key={editingNote?.id || 'new-note'}
            open={noteModalOpen}
            editingNote={editingNote}
            onClose={() => {
              setNoteModalOpen(false);
              setEditingNote(null);
            }}
          />
        )}

        {reminderModalOpen && (
          <ReminderModal
            key={editingReminder?.id || reminderPrefill?.jobId || 'new-reminder'}
            open={reminderModalOpen}
            editingReminder={editingReminder}
            prefill={reminderPrefill}
            onClose={() => {
              setReminderModalOpen(false);
              setEditingReminder(null);
              setReminderPrefill(null);
            }}
          />
        )}

        {/* First-Time PWA Install Prompt */}
        <InstallPromptModal
          sessionDismissed={installSessionDismissed}
          onSessionDismiss={() => setInstallSessionDismissed(true)}
        />
      </Suspense>

      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <TemPadProvider>
        <WorkspaceShell />
      </TemPadProvider>
    </ErrorBoundary>
  );
}
