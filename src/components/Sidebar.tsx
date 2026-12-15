import React from 'react';
import {
  Archive,
  Bell,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Flame,
  HelpCircle,
  LayoutDashboard,
  Laptop,
  Briefcase,
  RefreshCw,
  Search,
  Settings,
  StickyNote,
  X,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  DEFAULT_NAV_ORDER,
  NAV_LABELS,
  type AppView,
  type NavSectionId,
} from '../types/tempad';
import { sanitizeHttpUrl } from '../utils/formatters';

const LOGO_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png`;

const NAV_ICONS: Record<NavSectionId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  jobs: Briefcase,
  priority: Flame,
  upcoming: CalendarClock,
  reminders: Bell,
  notes: StickyNote,
  tasks: CheckSquare,
  completed: CheckCircle2,
  archive: Archive,
};

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const {
    profile,
    user,
    preferences,
    activeView,
    setActiveView,
    setSelectedJobId,
    globalSearch,
    setGlobalSearch,
    syncStatus,
    hasPendingSync,
    isLocalOfflineSession,
    needsCloudSignIn,
    isOnline,
    signInWithGoogle,
    jobs,
    tasks,
    notes,
    reminders,
  } = useTemPad();

  const orderedItems = (
    preferences.navOrder?.length ? preferences.navOrder : DEFAULT_NAV_ORDER
  ).filter((id) => !preferences.hiddenNavItems?.includes(id));

  const counts: Partial<Record<NavSectionId, number>> = {
    jobs: jobs.filter((j) => !j.archived && j.status !== 'Completed').length,
    priority: jobs.filter(
      (j) => !j.archived && j.status !== 'Completed' && (j.priority === 'Urgent' || j.priority === 'High')
    ).length,
    reminders: reminders.filter((r) => !r.completed).length,
    notes: notes.filter((n) => !n.archived && !n.completed).length,
    tasks: tasks.filter((t) => !t.completed).length,
    completed: jobs.filter((j) => !j.archived && j.status === 'Completed').length,
    archive: jobs.filter((j) => j.archived).length,
  };

  const navigate = (view: AppView) => {
    setActiveView(view);
    setSelectedJobId(null);
    onCloseMobile();
  };

  const displayName = profile?.displayName || user?.displayName || 'Creator';
  const avatarUrl = sanitizeHttpUrl(profile?.photoURL || user?.photoURL || '');

  const renderContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col bg-white dark:bg-[#141715] border-r border-[#DCE3DE] dark:border-[#343B36] select-none">
        {/* Top Brand Row */}
        <div
          className={`flex items-center ${
            isCompact ? 'justify-center px-2' : 'justify-between px-4'
          } h-15 border-b border-[#DCE3DE] dark:border-[#343B36] shrink-0`}
        >
          <button
            type="button"
            onClick={() => navigate('jobs')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <img
              src={LOGO_URL}
              alt="TemPad"
              className="h-8 w-8 rounded-lg object-contain shrink-0"
            />
            {!isCompact && (
              <span className="font-display text-base font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2] truncate">
                TemPad
              </span>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-2 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {isCompact && !isMobileDrawer && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Profile Section */}
        <div className={`px-3 py-3 border-b border-[#DCE3DE] dark:border-[#343B36] shrink-0`}>
          <div
            className={`flex items-center ${
              isCompact ? 'justify-center' : 'justify-between gap-2'
            } rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] p-2`}
          >
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              title={`${displayName} — Open Settings`}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-full object-cover shrink-0 border border-[#DCE3DE] dark:border-[#343B36]"
                />
              ) : (
                <div className="h-8 w-8 rounded-full bg-[#299E49]/15 dark:bg-[#62E66B]/15 text-[#299E49] dark:text-[#62E66B] flex items-center justify-center text-xs font-bold shrink-0">
                  {displayName[0]?.toUpperCase() || 'T'}
                </div>
              )}
              {!isCompact && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] truncate">
                    {displayName}
                  </p>
                  <p className="text-[11px] text-[#65716A] dark:text-[#737D76] truncate">
                    Personal Space
                  </p>
                </div>
              )}
            </button>
            {!isCompact && (
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-white dark:hover:bg-[#222824] transition shrink-0"
                title="Settings"
                aria-label="Open Settings"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Search */}
          {!isCompact && (
            <div className="mt-2.5 relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#929D95] dark:text-[#737D76]" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search clients, jobs, tasks..."
                className="w-full rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] pl-8 pr-7 py-1.5 text-xs text-[#18211B] dark:text-[#F2F5F2] placeholder:text-[#929D95] dark:placeholder:text-[#737D76] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#929D95] hover:text-[#18211B] dark:hover:text-[#F2F5F2]"
                  aria-label="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Main Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Primary navigation">
          {orderedItems.map((itemId) => {
            const Icon = NAV_ICONS[itemId];
            const isActive = activeView === itemId;
            const count = counts[itemId];

            return (
              <button
                key={itemId}
                type="button"
                onClick={() => navigate(itemId)}
                title={NAV_LABELS[itemId]}
                className={`w-full flex items-center ${
                  isCompact ? 'justify-center px-2' : 'justify-between px-3'
                } py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-[#299E49]/12 dark:bg-[#62E66B]/14 text-[#299E49] dark:text-[#62E66B]'
                    : 'text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] hover:text-[#18211B] dark:hover:text-[#F2F5F2]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!isCompact && <span className="truncate">{NAV_LABELS[itemId]}</span>}
                </span>
                {!isCompact && typeof count === 'number' && count > 0 && (
                  <span className="font-mono-num text-[11px] text-[#929D95] dark:text-[#737D76]">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Utility Links & Real Sync Indicator */}
        <div className="px-2.5 py-3 border-t border-[#DCE3DE] dark:border-[#343B36] space-y-0.5 shrink-0">
          {(
            [
              { id: 'settings', label: 'Settings', icon: Settings },
              { id: 'devices', label: 'Connected Devices', icon: Laptop },
              { id: 'help', label: 'Help / About', icon: HelpCircle },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                title={item.label}
                className={`w-full flex items-center ${
                  isCompact ? 'justify-center px-2' : 'gap-2.5 px-3'
                } py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-[#299E49]/12 dark:bg-[#62E66B]/14 text-[#299E49] dark:text-[#62E66B]'
                    : 'text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] hover:text-[#18211B] dark:hover:text-[#F2F5F2]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isCompact && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

          {/* Background Sync State */}
          <div
            className={`mt-2 flex items-center ${
              isCompact ? 'justify-center px-1' : 'gap-2 px-3'
            } py-1.5 text-[11px] text-[#65716A] dark:text-[#737D76]`}
            title={
              syncStatus === 'online-synced'
                ? 'Synced across devices'
                : syncStatus === 'syncing'
                  ? 'Syncing changes in the background'
                  : needsCloudSignIn && isOnline
                    ? 'Working locally on this device — sign in with Google to sync across devices'
                    : hasPendingSync
                      ? 'Offline — saved on this device and will sync automatically when online'
                      : 'Offline ready — create and edit tasks anytime without internet'
            }
          >
            {syncStatus === 'online-synced' && (
              <Cloud className="h-3.5 w-3.5 shrink-0 text-[#299E49] dark:text-[#62E66B]" />
            )}
            {syncStatus === 'syncing' && (
              <RefreshCw className="h-3.5 w-3.5 shrink-0 text-amber-500 animate-spin" />
            )}
            {syncStatus === 'offline' && (
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            )}
            {!isCompact && (
              <span className="truncate">
                {syncStatus === 'online-synced'
                  ? 'Synced'
                  : syncStatus === 'syncing'
                    ? 'Syncing...'
                    : needsCloudSignIn && isOnline
                      ? isLocalOfflineSession
                        ? 'Local · Not synced'
                        : 'Sign in to sync'
                      : hasPendingSync
                        ? 'Offline · Saved locally'
                        : 'Offline · Ready'}
              </span>
            )}
          </div>
          {needsCloudSignIn && isOnline && !isCompact && (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="mt-1 w-full rounded-lg border border-[#299E49]/40 dark:border-[#62E66B]/40 px-3 py-1.5 text-[11px] font-medium text-[#299E49] dark:text-[#62E66B] hover:bg-[#299E49]/10 dark:hover:bg-[#62E66B]/10 transition cursor-pointer text-left"
            >
              Sign in to sync across devices
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
