import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDocFromServer,
  getDocs,
  onSnapshot,
  onSnapshotsInSync,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase/config';
import {
  computeNextRecurrenceIso,
  CURRENCIES,
  DEFAULT_NAV_ORDER,
  DEFAULT_PREFERENCES,
  isDayBasedRecurrence,
  JOB_PRIORITIES,
  JOB_STATUSES,
  PAYMENT_STATUSES,
  type ActivityEntry,
  type AppView,
  type AttachmentMeta,
  type ChecklistItem,
  type ConnectedDevice,
  type CurrencyCode,
  type DateFormatOption,
  type Job,
  type JobPayment,
  type JobPriority,
  type JobSortOption,
  type JobStatus,
  type NavSectionId,
  type PaymentStatus,
  type QuickTask,
  type ReferenceLink,
  type Reminder,
  type StickyColor,
  type StickyNote,
  type ThemeMode,
  type TimeFormatOption,
  type ToastMessage,
  type UserPreferences,
  type UserProfile,
} from '../types/tempad';
import {
  clampString,
  formatDateTimeValue,
  generateId,
  getDeviceInfo,
  isValidDocId,
  safeParseJson,
  sanitizeHttpUrl,
  sanitizeImageDataUrl,
  toTimestampMs,
} from '../utils/formatters';
import {
  deleteWorkspaceSnapshot,
  enqueueSyncOp,
  getExplicitSignOut,
  getStoredSessionUser,
  LOCAL_OFFLINE_UID,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  setExplicitSignOut,
  setStoredSessionUser,
  type OfflineSessionUser,
  type PendingSyncOp,
  type SyncCollection,
  type WorkspaceSnapshot,
} from '../utils/offlineStore';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { getInitialLocalTheme, useThemeEffect } from '../hooks/useTheme';
import { useReminderNotifications } from '../hooks/useNotifications';

export type SyncStatus = 'online-synced' | 'syncing' | 'offline';

const ALLOWED_STICKY_COLORS: StickyColor[] = ['yellow', 'blue', 'green', 'pink', 'lavender', 'cream'];
const ALLOWED_THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const ALLOWED_DATE_FORMATS: DateFormatOption[] = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];
const ALLOWED_TIME_FORMATS: TimeFormatOption[] = ['12h', '24h'];
const ALLOWED_JOB_VIEWS: ('list' | 'grid')[] = ['list', 'grid'];
const ALLOWED_SORTS: JobSortOption[] = ['recent', 'deadline', 'priority', 'client', 'updated'];
const ALLOWED_CURRENCIES = new Set<CurrencyCode>(CURRENCIES.map((c) => c.code));
const ALLOWED_NAV_IDS = new Set<NavSectionId>(DEFAULT_NAV_ORDER);
const MAX_BACKUP_TEXT_CHARS = 25 * 1024 * 1024;

function sanitizePriority(val: unknown): JobPriority {
  return typeof val === 'string' && JOB_PRIORITIES.includes(val as JobPriority)
    ? (val as JobPriority)
    : 'Normal';
}

function sanitizeJobStatus(val: unknown): JobStatus {
  return typeof val === 'string' && JOB_STATUSES.includes(val as JobStatus)
    ? (val as JobStatus)
    : 'Not Started';
}

function sanitizePaymentStatus(val: unknown): PaymentStatus {
  return typeof val === 'string' && PAYMENT_STATUSES.includes(val as PaymentStatus)
    ? (val as PaymentStatus)
    : 'Not Paid';
}

function sanitizeStickyColor(val: unknown): StickyColor {
  return typeof val === 'string' && ALLOWED_STICKY_COLORS.includes(val as StickyColor)
    ? (val as StickyColor)
    : 'yellow';
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    seen.set(item.id, item);
  }
  return Array.from(seen.values());
}

function sanitizeChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const list = raw
    .slice(0, 100)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: isValidDocId(item.id) ? item.id : generateId('chk'),
      title: clampString(item.title, 160) || 'Subtask',
      description: clampString(item.description, 300),
      completed: Boolean(item.completed),
      dueDate: clampString(item.dueDate, 40),
    }));
  return dedupeById(list);
}

function sanitizeReferenceLinks(raw: unknown): ReferenceLink[] {
  if (!Array.isArray(raw)) return [];
  const results: ReferenceLink[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const safeUrl = sanitizeHttpUrl(rec.url);
    if (!safeUrl) continue;
    results.push({
      id: isValidDocId(rec.id) ? rec.id : generateId('lnk'),
      label: clampString(rec.label, 120) || safeUrl.slice(0, 120),
      url: clampString(safeUrl, 1000),
    });
  }
  return dedupeById(results);
}

function sanitizeAttachments(raw: unknown): AttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  const results: AttachmentMeta[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = clampString(rec.name, 140);
    if (!name) continue;
    const safePreview = sanitizeImageDataUrl(rec.previewDataUrl);
    const sizeNum = Number(rec.sizeBytes);
    results.push({
      id: isValidDocId(rec.id) ? rec.id : generateId('att'),
      name,
      description: clampString(rec.description, 240) || 'Local file reference',
      type: clampString(rec.type, 100) || 'file',
      ...(Number.isFinite(sizeNum) && sizeNum >= 0 ? { sizeBytes: Math.round(sizeNum) } : {}),
      ...(safePreview ? { previewDataUrl: safePreview } : {}),
    });
  }
  return dedupeById(results);
}

function sanitizePayment(raw: unknown): JobPayment {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const quoted = Number(rec.quotedAmount);
  const agreed = Number(rec.agreedAmount);
  const paid = Number(rec.amountPaid);
  return {
    quotedAmount: Number.isFinite(quoted) && quoted >= 0 ? quoted : 0,
    agreedAmount: Number.isFinite(agreed) && agreed >= 0 ? agreed : 0,
    amountPaid: Number.isFinite(paid) && paid >= 0 ? paid : 0,
    status: sanitizePaymentStatus(rec.status),
    notes: clampString(rec.notes, 500),
  };
}

function sanitizePreferencesPatch(
  patch: Partial<Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'>>
): Partial<Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'>> {
  const clean: Partial<Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'>> = {};

  if (patch.theme !== undefined && ALLOWED_THEMES.includes(patch.theme)) {
    clean.theme = patch.theme;
  }
  if (patch.currency !== undefined && ALLOWED_CURRENCIES.has(patch.currency)) {
    clean.currency = patch.currency;
  }
  if (patch.dateFormat !== undefined && ALLOWED_DATE_FORMATS.includes(patch.dateFormat)) {
    clean.dateFormat = patch.dateFormat;
  }
  if (patch.timeFormat !== undefined && ALLOWED_TIME_FORMATS.includes(patch.timeFormat)) {
    clean.timeFormat = patch.timeFormat;
  }
  if (patch.defaultJobView !== undefined && ALLOWED_JOB_VIEWS.includes(patch.defaultJobView)) {
    clean.defaultJobView = patch.defaultJobView;
  }
  if (patch.defaultSort !== undefined && ALLOWED_SORTS.includes(patch.defaultSort)) {
    clean.defaultSort = patch.defaultSort;
  }
  if (Array.isArray(patch.navOrder)) {
    const filtered = patch.navOrder.filter((id): id is NavSectionId => ALLOWED_NAV_IDS.has(id));
    if (filtered.length > 0) clean.navOrder = Array.from(new Set(filtered)).slice(0, 15);
  }
  if (Array.isArray(patch.hiddenNavItems)) {
    clean.hiddenNavItems = Array.from(
      new Set(
        patch.hiddenNavItems.filter(
          (id): id is NavSectionId => ALLOWED_NAV_IDS.has(id) && id !== 'jobs'
        )
      )
    ).slice(0, 15);
  }
  if (patch.installPromptDismissed !== undefined) {
    clean.installPromptDismissed = Boolean(patch.installPromptDismissed);
  }
  if (patch.installPromptDisabled !== undefined) {
    clean.installPromptDisabled = Boolean(patch.installPromptDisabled);
  }
  if (patch.defaultSnoozeMinutes !== undefined) {
    const mins = Number(patch.defaultSnoozeMinutes);
    if (Number.isFinite(mins)) {
      clean.defaultSnoozeMinutes = Math.min(10080, Math.max(1, Math.round(mins)));
    }
  }
  if (patch.quietHoursEnabled !== undefined) {
    clean.quietHoursEnabled = Boolean(patch.quietHoursEnabled);
  }
  if (patch.quietHoursStart !== undefined && typeof patch.quietHoursStart === 'string') {
    clean.quietHoursStart = clampString(patch.quietHoursStart, 10);
  }
  if (patch.quietHoursEnd !== undefined && typeof patch.quietHoursEnd === 'string') {
    clean.quietHoursEnd = clampString(patch.quietHoursEnd, 10);
  }
  if (patch.backupReminderDays !== undefined) {
    const days = Number(patch.backupReminderDays);
    if (Number.isFinite(days)) {
      clean.backupReminderDays = Math.min(365, Math.max(0, Math.round(days)));
    }
  }
  if (patch.lastBackupAt !== undefined) {
    clean.lastBackupAt =
      patch.lastBackupAt === null ? null : clampString(patch.lastBackupAt, 50) || null;
  }

  return clean;
}

export interface AuthErrorInfo {
  code: string;
  title: string;
  message: string;
}

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

function formatAuthError(err: unknown): AuthErrorInfo {
  const code = getFirebaseErrorCode(err);
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      title: 'Domain not authorized for Google Sign-In',
      message: `"${host}" is not listed under Firebase Authorized Domains yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains, then try again.`,
    };
  }
  if (code === 'auth/popup-blocked') {
    const inIframe = typeof window !== 'undefined' && window.self !== window.top;
    return {
      code,
      title: 'Sign-in popup was blocked',
      message: inIframe
        ? 'The embedded preview window blocked the Google Sign-In popup. Click "Open in new tab to sign in" below, or allow popups for this site.'
        : 'Your browser blocked the Google Sign-In popup. Allow popups for this site or use full-page redirect sign-in below.',
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      title: 'Sign-in cancelled',
      message: 'The Google Sign-In window closed before finishing. Click "Continue with Google" to try again.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      code,
      title: 'Offline right now',
      message: 'Could not reach Google servers. You can continue offline and sync later when internet is back.',
    };
  }

  return {
    code: code || 'auth/unknown',
    title: 'Google sign-in failed',
    message: err instanceof Error ? err.message : 'Unable to sign in with Google. Please try again.',
  };
}

function mergeRemoteCollection<T extends { id: string }>(
  remoteItems: T[],
  localItems: T[],
  pendingOps: PendingSyncOp[],
  collectionName: SyncCollection
): T[] {
  const pendingForCol = pendingOps.filter((op) => op.collection === collectionName);
  if (pendingForCol.length === 0) {
    return remoteItems;
  }

  const deletedIds = new Set(
    pendingForCol.filter((op) => op.kind === 'delete').map((op) => op.docId)
  );
  const localById = new Map(localItems.map((item) => [item.id, item]));
  const mergedMap = new Map<string, T>();

  for (const item of remoteItems) {
    if (!deletedIds.has(item.id)) {
      mergedMap.set(item.id, item);
    }
  }

  for (const op of pendingForCol) {
    if (op.kind === 'delete') continue;
    const localItem = localById.get(op.docId);
    if (localItem) {
      mergedMap.set(op.docId, localItem);
    }
  }

  return Array.from(mergedMap.values());
}

function buildJobFirestorePayload(uid: string, job: Job) {
  return {
    id: job.id,
    uid,
    clientName: clampString(job.clientName, 160) || 'Untitled Client',
    jobTitle: clampString(job.jobTitle, 200),
    description: clampString(job.description, 4000),
    category: clampString(job.category, 60) || 'Other',
    priority: sanitizePriority(job.priority),
    status: sanitizeJobStatus(job.status),
    startDate: clampString(job.startDate, 40),
    deadline: clampString(job.deadline, 40),
    reminderAt: clampString(job.reminderAt, 40),
    clientPhone: clampString(job.clientPhone, 40),
    clientEmail: clampString(job.clientEmail, 160),
    whatsapp: clampString(job.whatsapp, 40),
    notes: clampString(job.notes, 10000),
    pinned: Boolean(job.pinned),
    archived: Boolean(job.archived),
    checklist: sanitizeChecklist(job.checklist),
    referenceLinks: sanitizeReferenceLinks(job.referenceLinks),
    attachments: sanitizeAttachments(job.attachments),
    payment: sanitizePayment(job.payment),
    completedAt: job.completedAt ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildTaskFirestorePayload(uid: string, task: QuickTask) {
  return {
    id: task.id,
    uid,
    title: clampString(task.title, 240) || 'Untitled Task',
    category: clampString(task.category, 60) || 'Personal',
    priority: sanitizePriority(task.priority),
    completed: Boolean(task.completed),
    deadline: clampString(task.deadline, 40),
    reminderAt: clampString(task.reminderAt, 40),
    notes: clampString(task.notes, 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildNoteFirestorePayload(uid: string, note: StickyNote) {
  return {
    id: note.id,
    uid,
    title: clampString(note.title, 160),
    content: clampString(note.content, 5000),
    color: sanitizeStickyColor(note.color),
    pinned: Boolean(note.pinned),
    archived: Boolean(note.archived),
    completed: Boolean(note.completed),
    reminderAt: clampString(note.reminderAt, 40),
    order: Number.isFinite(Number(note.order)) ? Number(note.order) : Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildReminderFirestorePayload(uid: string, rem: Reminder) {
  return {
    id: rem.id,
    uid,
    title: clampString(rem.title, 200) || 'Reminder',
    description: clampString(rem.description, 1000),
    type: clampString(rem.type, 60) || 'Custom activity',
    jobId: isValidDocId(rem.jobId) ? rem.jobId : '',
    jobName: clampString(rem.jobName, 160),
    triggerAt: clampString(rem.triggerAt, 50) || new Date().toISOString(),
    repeatIntervalMinutes: Number.isFinite(Number(rem.repeatIntervalMinutes))
      ? Math.min(43200, Math.max(0, Math.round(Number(rem.repeatIntervalMinutes))))
      : 0,
    repeatEnabled: Boolean(rem.repeatEnabled && Number(rem.repeatIntervalMinutes) > 0),
    snoozedUntil: clampString(rem.snoozedUntil, 50),
    completed: Boolean(rem.completed),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function stripImmutableFields(payload: Record<string, unknown>): Record<string, unknown> {
  const { id: _id, uid: _uid, createdAt: _createdAt, ...editable } = payload;
  return editable;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(Object.assign(new Error(`Sync timeout: ${label}`), { code: 'deadline-exceeded' }));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isTransientSyncError(code: string): boolean {
  return (
    !code ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'resource-exhausted' ||
    code === 'internal' ||
    code === 'unknown' ||
    code === 'cancelled' ||
    code === 'network-request-failed'
  );
}

function buildActivityFirestorePayload(uid: string, act: ActivityEntry) {
  return {
    id: act.id,
    uid,
    jobId: clampString(act.jobId, 128),
    jobName: clampString(act.jobName, 160),
    action: clampString(act.action, 80) || 'Updated',
    detail: clampString(act.detail, 300),
    createdAt: serverTimestamp(),
  };
}

interface TemPadContextValue {
  user: OfflineSessionUser | null;
  isLocalOfflineSession: boolean;
  needsCloudSignIn: boolean;
  authLoading: boolean;
  authError: AuthErrorInfo | null;
  dataLoading: boolean;
  profile: UserProfile | null;
  needsOnboarding: boolean;
  preferences: UserPreferences;
  resolvedTheme: 'dark' | 'light';
  isOnline: boolean;
  syncStatus: SyncStatus;
  hasPendingSync: boolean;
  syncErrorMessage: string | null;
  retrySync: () => Promise<void>;
  lastSyncedAt: number | null;
  jobs: Job[];
  tasks: QuickTask[];
  notes: StickyNote[];
  reminders: Reminder[];
  activity: ActivityEntry[];
  devices: ConnectedDevice[];
  currentDeviceId: string;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  selectedJobId: string | null;
  setSelectedJobId: (id: string | null) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  toasts: ToastMessage[];
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  signInWithGoogle: (options?: { useRedirect?: boolean }) => Promise<void>;
  switchGoogleAccount: () => Promise<void>;
  enterOfflineWorkspace: () => Promise<void>;
  signOut: () => Promise<void>;
  saveOnboardingProfile: (displayName: string, photoURL?: string) => Promise<void>;
  updateProfile: (patch: { displayName?: string; photoURL?: string }) => Promise<void>;
  updatePreferences: (patch: Partial<Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  createJob: (input: Partial<Job> & { clientName: string }) => Promise<string>;
  updateJob: (jobId: string, patch: Partial<Job>, activityDetail?: { action: string; detail: string }) => Promise<void>;
  deleteJob: (jobId: string) => Promise<void>;
  duplicateJob: (job: Job) => Promise<string>;
  createTask: (input: Partial<QuickTask> & { title: string }) => Promise<string>;
  updateTask: (taskId: string, patch: Partial<QuickTask>) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  convertTaskToJob: (task: QuickTask) => Promise<string>;
  createNote: (input: Partial<StickyNote>) => Promise<string>;
  updateNote: (noteId: string, patch: Partial<StickyNote>) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;
  convertNoteToJob: (note: StickyNote) => Promise<string>;
  createReminder: (input: Partial<Reminder> & { title: string; triggerAt: string }) => Promise<string>;
  updateReminder: (reminderId: string, patch: Partial<Reminder>) => Promise<void>;
  deleteReminder: (reminderId: string) => Promise<void>;
  snoozeReminder: (reminder: Reminder, minutes: number) => Promise<void>;
  completeReminder: (reminder: Reminder, endSeries?: boolean) => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
  exportBackupJSON: () => Promise<void>;
  importBackupJSON: (jsonText: string, mode: 'merge' | 'replace') => Promise<{ importedCount: number }>;
  clearLocalCache: () => Promise<void>;
  deleteAccountAndData: () => Promise<void>;
  notifications: ReturnType<typeof useReminderNotifications>;
}

const TemPadContext = createContext<TemPadContextValue | null>(null);

export const TemPadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionUser, setSessionUser] = useState<OfflineSessionUser | null>(() => {
    const stored = getStoredSessionUser();
    if (stored) return stored;
    if (typeof navigator !== 'undefined' && !navigator.onLine && !getExplicitSignOut()) {
      const localSession: OfflineSessionUser = {
        uid: LOCAL_OFFLINE_UID,
        email: '',
        displayName: 'Creator',
        photoURL: '',
        isLocalOnly: true,
      };
      setStoredSessionUser(localSession);
      return localSession;
    }
    return null;
  });
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [preferences, setPreferences] = useState<UserPreferences>(() => ({
    uid: '',
    ...DEFAULT_PREFERENCES,
    theme: getInitialLocalTheme(),
  }));

  const [jobs, setJobs] = useState<Job[]>([]);
  const [tasks, setTasks] = useState<QuickTask[]>([]);
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);

  const [pendingOps, setPendingOps] = useState<PendingSyncOp[]>([]);
  const [pendingCollections, setPendingCollections] = useState<Record<string, boolean>>({});
  const [isReconnectingSync, setIsReconnectingSync] = useState(false);
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [activeView, setActiveView] = useState<AppView>('jobs');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const isOnline = useOnlineStatus();
  const resolvedTheme = useThemeEffect(preferences.theme);
  const deviceInfo = useMemo(() => getDeviceInfo(), []);

  const activeUser = useMemo<OfflineSessionUser | null>(() => {
    if (firebaseUser) {
      return {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: firebaseUser.displayName || 'Creator',
        photoURL: firebaseUser.photoURL || '',
        isLocalOnly: false,
      };
    }
    return sessionUser;
  }, [firebaseUser, sessionUser]);

  const activeUid = activeUser?.uid || '';
  const isLocalOfflineSession = Boolean(activeUser?.isLocalOnly);
  const activeUserRef = useRef<OfflineSessionUser | null>(activeUser);
  activeUserRef.current = activeUser;

  // Live snapshot ref so synchronous/rapid mutations never lose concurrent edits
  const workspaceRef = useRef<WorkspaceSnapshot>({
    profile: null,
    preferences: null,
    jobs: [],
    tasks: [],
    notes: [],
    reminders: [],
    activity: [],
    devices: [],
    pendingOps: [],
    lastSyncedAt: null,
  });

  const flushingRef = useRef(false);
  const flushStartedAtRef = useRef(0);
  const permanentFailCountsRef = useRef<Record<string, number>>({});
  const wasOnlineRef = useRef<boolean>(isOnline);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistWorkspace = useCallback(
    (uid: string, next: WorkspaceSnapshot) => {
      workspaceRef.current = next;
      if (uid) {
        void saveWorkspaceSnapshot(uid, next);
      }
    },
    []
  );

  // Flush queued local changes silently to Cloud Firestore in the background
  const flushOutboxToFirestore = useCallback(async () => {
    if (!firebaseUser || !navigator.onLine) return;
    if (flushingRef.current) {
      // Recover automatically if a previous network call stalled beyond 20s
      if (Date.now() - flushStartedAtRef.current < 20000) {
        return;
      }
      flushingRef.current = false;
    }

    const uid = firebaseUser.uid;
    const currentOps = workspaceRef.current.pendingOps;
    if (currentOps.length === 0) {
      setSyncErrorMessage(null);
      return;
    }

    flushingRef.current = true;
    flushStartedAtRef.current = Date.now();
    setIsReconnectingSync(true);

    const writeCreateOrUpdate = async (
      ref: DocumentReference,
      op: PendingSyncOp,
      createPayload: Record<string, unknown>,
      fullUpdatePayload: Record<string, unknown>,
      patchPayload?: Record<string, unknown>
    ) => {
      if (op.kind === 'create') {
        try {
          await withTimeout(setDoc(ref, createPayload), 12000, op.key);
        } catch (err) {
          if (getFirebaseErrorCode(err) === 'permission-denied') {
            await withTimeout(updateDoc(ref, fullUpdatePayload), 12000, `${op.key}:update-fallback`);
          } else {
            throw err;
          }
        }
      } else {
        const primaryPatch =
          patchPayload && Object.keys(patchPayload).length > 0
            ? { ...patchPayload, updatedAt: serverTimestamp() }
            : fullUpdatePayload;
        try {
          await withTimeout(updateDoc(ref, primaryPatch), 12000, op.key);
        } catch (err) {
          const code = getFirebaseErrorCode(err);
          if (code === 'not-found') {
            await withTimeout(setDoc(ref, createPayload), 12000, `${op.key}:create-fallback`);
          } else if (code === 'permission-denied' && primaryPatch !== fullUpdatePayload) {
            await withTimeout(updateDoc(ref, fullUpdatePayload), 12000, `${op.key}:full-update`);
          } else {
            throw err;
          }
        }
      }
    };

    const completedTimestamps = new Map<string, number>();
    let authBlocked = false;

    try {
      await withTimeout(enableNetwork(db), 5000, 'enableNetwork').catch(() => undefined);

      const snapshot = workspaceRef.current;

      for (const op of currentOps) {
        if (!navigator.onLine) break;
        try {
          if (op.collection === 'profile') {
            const ref = doc(db, 'users', uid);
            const prof = snapshot.profile;
            if (!prof) {
              completedTimestamps.set(op.key, op.updatedAt);
              continue;
            }
            const updatePayload = {
              displayName: clampString(prof.displayName, 100) || 'Creator',
              photoURL: clampString(sanitizeHttpUrl(prof.photoURL), 1000),
              onboardingComplete: Boolean(prof.onboardingComplete),
              updatedAt: serverTimestamp(),
            };
            const createPayload = {
              uid,
              email: clampString(prof.email || firebaseUser.email || '', 200),
              ...updatePayload,
              createdAt: serverTimestamp(),
            };
            await writeCreateOrUpdate(ref, op, createPayload, updatePayload);
            completedTimestamps.set(op.key, op.updatedAt);
          } else if (op.collection === 'preferences') {
            const ref = doc(db, 'users', uid, 'preferences', 'main');
            const prefs = snapshot.preferences || { ...DEFAULT_PREFERENCES, uid };
            const sanitizedFull = {
              ...DEFAULT_PREFERENCES,
              ...sanitizePreferencesPatch(prefs),
            };
            const fullUpdatePayload = {
              ...sanitizedFull,
              updatedAt: serverTimestamp(),
            };
            const createPayload = {
              ...sanitizedFull,
              uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            const patchClean = op.patch
              ? sanitizePreferencesPatch(op.patch as Partial<UserPreferences>)
              : undefined;
            await writeCreateOrUpdate(ref, op, createPayload, fullUpdatePayload, patchClean);
            completedTimestamps.set(op.key, op.updatedAt);
          } else if (op.collection === 'jobs') {
            const ref = doc(db, 'users', uid, 'jobs', op.docId);
            if (op.kind === 'delete') {
              await withTimeout(deleteDoc(ref), 12000, op.key);
              completedTimestamps.set(op.key, op.updatedAt);
            } else {
              const job = snapshot.jobs.find((j) => j.id === op.docId);
              if (!job) {
                completedTimestamps.set(op.key, op.updatedAt);
                continue;
              }
              const createPayload = buildJobFirestorePayload(uid, job);
              const fullUpdatePayload = stripImmutableFields(createPayload);
              await writeCreateOrUpdate(ref, op, createPayload, fullUpdatePayload, op.patch);
              completedTimestamps.set(op.key, op.updatedAt);
            }
          } else if (op.collection === 'tasks') {
            const ref = doc(db, 'users', uid, 'tasks', op.docId);
            if (op.kind === 'delete') {
              await withTimeout(deleteDoc(ref), 12000, op.key);
              completedTimestamps.set(op.key, op.updatedAt);
            } else {
              const task = snapshot.tasks.find((t) => t.id === op.docId);
              if (!task) {
                completedTimestamps.set(op.key, op.updatedAt);
                continue;
              }
              const createPayload = buildTaskFirestorePayload(uid, task);
              const fullUpdatePayload = stripImmutableFields(createPayload);
              await writeCreateOrUpdate(ref, op, createPayload, fullUpdatePayload, op.patch);
              completedTimestamps.set(op.key, op.updatedAt);
            }
          } else if (op.collection === 'notes') {
            const ref = doc(db, 'users', uid, 'notes', op.docId);
            if (op.kind === 'delete') {
              await withTimeout(deleteDoc(ref), 12000, op.key);
              completedTimestamps.set(op.key, op.updatedAt);
            } else {
              const note = snapshot.notes.find((n) => n.id === op.docId);
              if (!note) {
                completedTimestamps.set(op.key, op.updatedAt);
                continue;
              }
              const createPayload = buildNoteFirestorePayload(uid, note);
              const fullUpdatePayload = stripImmutableFields(createPayload);
              await writeCreateOrUpdate(ref, op, createPayload, fullUpdatePayload, op.patch);
              completedTimestamps.set(op.key, op.updatedAt);
            }
          } else if (op.collection === 'reminders') {
            const ref = doc(db, 'users', uid, 'reminders', op.docId);
            if (op.kind === 'delete') {
              await withTimeout(deleteDoc(ref), 12000, op.key);
              completedTimestamps.set(op.key, op.updatedAt);
            } else {
              const rem = snapshot.reminders.find((r) => r.id === op.docId);
              if (!rem) {
                completedTimestamps.set(op.key, op.updatedAt);
                continue;
              }
              const createPayload = buildReminderFirestorePayload(uid, rem);
              const fullUpdatePayload = stripImmutableFields(createPayload);
              await writeCreateOrUpdate(ref, op, createPayload, fullUpdatePayload, op.patch);
              completedTimestamps.set(op.key, op.updatedAt);
            }
          } else if (op.collection === 'activity') {
            const ref = doc(db, 'users', uid, 'activity', op.docId);
            if (op.kind === 'delete') {
              await withTimeout(deleteDoc(ref), 12000, op.key);
              completedTimestamps.set(op.key, op.updatedAt);
            } else {
              const act = snapshot.activity.find((a) => a.id === op.docId);
              if (!act) {
                completedTimestamps.set(op.key, op.updatedAt);
                continue;
              }
              try {
                await withTimeout(setDoc(ref, buildActivityFirestorePayload(uid, act)), 12000, op.key);
              } catch (err) {
                if (getFirebaseErrorCode(err) === 'permission-denied') {
                  const existingSnap = await withTimeout(
                    getDocFromServer(ref),
                    8000,
                    `${op.key}:exists`
                  ).catch(() => null);
                  if (!existingSnap?.exists()) {
                    throw err;
                  }
                } else {
                  throw err;
                }
              }
              completedTimestamps.set(op.key, op.updatedAt);
            }
          } else if (op.collection === 'devices') {
            const ref = doc(db, 'users', uid, 'devices', op.docId);
            if (op.kind === 'update') {
              await withTimeout(
                updateDoc(ref, {
                  ...(op.patch || { revoked: true }),
                  updatedAt: serverTimestamp(),
                }),
                10000,
                op.key
              ).catch((err) => {
                if (getFirebaseErrorCode(err) !== 'not-found') {
                  throw err;
                }
              });
            }
            completedTimestamps.set(op.key, op.updatedAt);
          }

          delete permanentFailCountsRef.current[op.key];
        } catch (err) {
          const code = getFirebaseErrorCode(err);
          console.debug('Background sync deferred for', op.key, code || err);

          if (code === 'unauthenticated' || code === 'auth/user-token-expired') {
            authBlocked = true;
            setSyncErrorMessage('Session expired — please sign in again to sync.');
            break;
          }

          if (!navigator.onLine || isTransientSyncError(code)) {
            continue;
          }

          // Non-transient rule/data error after fallback: allow one more attempt,
          // then retire the unrecoverable poison-pill op so it cannot lock Syncing forever.
          const fails = (permanentFailCountsRef.current[op.key] || 0) + 1;
          permanentFailCountsRef.current[op.key] = fails;
          if (fails >= 2) {
            console.warn('Retiring non-syncable outbox item:', op.key, code || err);
            completedTimestamps.set(op.key, op.updatedAt);
            delete permanentFailCountsRef.current[op.key];
          }
        }
      }

      if (completedTimestamps.size > 0) {
        const remaining = workspaceRef.current.pendingOps.filter((op) => {
          const doneAt = completedTimestamps.get(op.key);
          return doneAt === undefined || op.updatedAt > doneAt;
        });
        const now = Date.now();
        setPendingOps(remaining);
        setLastSyncedAt(now);
        persistWorkspace(uid, {
          ...workspaceRef.current,
          pendingOps: remaining,
          lastSyncedAt: now,
        });
        if (remaining.length === 0 && !authBlocked) {
          setSyncErrorMessage(null);
          await withTimeout(waitForPendingWrites(db), 2500, 'pending-writes').catch(() => undefined);
          setPendingCollections({});
        }
      } else if (!authBlocked && workspaceRef.current.pendingOps.length === 0) {
        setPendingCollections({});
      }
    } finally {
      flushingRef.current = false;
      setIsReconnectingSync(false);
    }

    // If newer edits arrived while flushing, immediately run another pass
    if (!authBlocked && navigator.onLine && completedTimestamps.size > 0 && workspaceRef.current.pendingOps.length > 0) {
      window.setTimeout(() => {
        void flushOutboxToFirestore();
      }, 150);
    }
  }, [firebaseUser, persistWorkspace]);

  // Helper to commit a workspace mutation locally first, then trigger silent background sync
  const commitLocalMutation = useCallback(
    (
      updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot,
      syncOp?: Omit<PendingSyncOp, 'key' | 'updatedAt'>
    ) => {
      const uid = activeUid;
      if (!uid) return;
      const base = workspaceRef.current;
      const updated = updater(base);
      const nextQueue = syncOp ? enqueueSyncOp(updated.pendingOps, syncOp) : updated.pendingOps;
      const finalSnapshot: WorkspaceSnapshot = {
        ...updated,
        pendingOps: nextQueue,
      };
      persistWorkspace(uid, finalSnapshot);
      setPendingOps(nextQueue);

      if (firebaseUser && navigator.onLine) {
        void flushOutboxToFirestore();
      }
    },
    [activeUid, firebaseUser, persistWorkspace, flushOutboxToFirestore]
  );

  const migratingGuestUidRef = useRef<string | null>(null);

  // Auth listener + offline session fallback + non-blocking local-to-cloud migration
  useEffect(() => {
    let mounted = true;
    const REDIRECT_FLAG_KEY = 'tempad_pending_auth_redirect';

    // Pre-warm Firebase Auth initialization so signInWithPopup does not stall waiting on authStateReady
    void auth.authStateReady?.().catch(() => undefined);

    if (navigator.onLine) {
      let hasPendingRedirect = false;
      try {
        hasPendingRedirect = sessionStorage.getItem(REDIRECT_FLAG_KEY) === '1';
        if (hasPendingRedirect) {
          sessionStorage.removeItem(REDIRECT_FLAG_KEY);
        }
      } catch {
        hasPendingRedirect = false;
      }

      const storedUser = getStoredSessionUser();
      if (hasPendingRedirect || !storedUser || storedUser.isLocalOnly) {
        getRedirectResult(auth).catch((err) => {
          if (!mounted || !hasPendingRedirect) return;
          const code = getFirebaseErrorCode(err);
          if (code === 'auth/network-request-failed' || !navigator.onLine) return;
          const formatted = formatAuthError(err);
          setAuthError(formatted);
        });
      }
    }

    const migrateGuestWorkspaceInBackground = async (uid: string, fbUser: User) => {
      if (migratingGuestUidRef.current === uid) return;
      migratingGuestUidRef.current = uid;
      try {
        const localGuest = await loadWorkspaceSnapshot(LOCAL_OFFLINE_UID);
        const hasGuestData =
          Boolean(localGuest.profile) ||
          localGuest.jobs.length > 0 ||
          localGuest.tasks.length > 0 ||
          localGuest.notes.length > 0 ||
          localGuest.reminders.length > 0 ||
          localGuest.activity.length > 0 ||
          Boolean(localGuest.preferences);

        if (!hasGuestData) return;

        const cloudLocal = await loadWorkspaceSnapshot(uid);
        let nextOps = [...cloudLocal.pendingOps];
        const existingJobIds = new Set(cloudLocal.jobs.map((j) => j.id));
        const mergedJobs = [...cloudLocal.jobs];
        for (const j of localGuest.jobs) {
          if (!existingJobIds.has(j.id)) {
            mergedJobs.push({ ...j, uid });
            nextOps = enqueueSyncOp(nextOps, { collection: 'jobs', docId: j.id, kind: 'create' });
          }
        }
        const existingTaskIds = new Set(cloudLocal.tasks.map((t) => t.id));
        const mergedTasks = [...cloudLocal.tasks];
        for (const t of localGuest.tasks) {
          if (!existingTaskIds.has(t.id)) {
            mergedTasks.push({ ...t, uid });
            nextOps = enqueueSyncOp(nextOps, { collection: 'tasks', docId: t.id, kind: 'create' });
          }
        }
        const existingNoteIds = new Set(cloudLocal.notes.map((n) => n.id));
        const mergedNotes = [...cloudLocal.notes];
        for (const n of localGuest.notes) {
          if (!existingNoteIds.has(n.id)) {
            mergedNotes.push({ ...n, uid });
            nextOps = enqueueSyncOp(nextOps, { collection: 'notes', docId: n.id, kind: 'create' });
          }
        }
        const existingRemIds = new Set(cloudLocal.reminders.map((r) => r.id));
        const mergedReminders = [...cloudLocal.reminders];
        for (const r of localGuest.reminders) {
          if (!existingRemIds.has(r.id)) {
            mergedReminders.push({ ...r, uid });
            nextOps = enqueueSyncOp(nextOps, { collection: 'reminders', docId: r.id, kind: 'create' });
          }
        }
        const existingActIds = new Set(cloudLocal.activity.map((a) => a.id));
        const mergedActivity = [...cloudLocal.activity];
        for (const a of localGuest.activity) {
          if (!existingActIds.has(a.id)) {
            mergedActivity.push({ ...a, uid });
            nextOps = enqueueSyncOp(nextOps, { collection: 'activity', docId: a.id, kind: 'create' });
          }
        }
        mergedActivity.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

        let mergedProfile = cloudLocal.profile;
        if (!mergedProfile && localGuest.profile) {
          mergedProfile = {
            ...localGuest.profile,
            uid,
            email: fbUser.email || localGuest.profile.email || '',
            displayName:
              localGuest.profile.displayName && localGuest.profile.displayName !== 'Creator'
                ? localGuest.profile.displayName
                : fbUser.displayName || 'Creator',
            photoURL: localGuest.profile.photoURL || fbUser.photoURL || '',
            onboardingComplete: true,
          };
          nextOps = enqueueSyncOp(nextOps, { collection: 'profile', docId: uid, kind: 'create' });
        }

        let mergedPreferences = cloudLocal.preferences;
        if (!mergedPreferences && localGuest.preferences) {
          mergedPreferences = { ...localGuest.preferences, uid };
          nextOps = enqueueSyncOp(nextOps, { collection: 'preferences', docId: 'main', kind: 'create' });
        }

        const migratedSnap: WorkspaceSnapshot = {
          ...cloudLocal,
          profile: mergedProfile,
          preferences: mergedPreferences,
          jobs: mergedJobs,
          tasks: mergedTasks,
          notes: mergedNotes,
          reminders: mergedReminders,
          activity: mergedActivity,
          pendingOps: nextOps,
        };
        await saveWorkspaceSnapshot(uid, migratedSnap);
        await deleteWorkspaceSnapshot(LOCAL_OFFLINE_UID);

        if (!mounted) return;
        workspaceRef.current = migratedSnap;
        if (mergedProfile) {
          setProfile(mergedProfile);
          setProfileLoaded(true);
        }
        if (mergedPreferences) setPreferences(mergedPreferences);
        setJobs(mergedJobs);
        setTasks(mergedTasks);
        setNotes(mergedNotes);
        setReminders(mergedReminders);
        setActivity(mergedActivity);
        setPendingOps(nextOps);
      } catch (err) {
        console.debug('Offline guest migration deferred:', err);
      }
    };

    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (!mounted) return;

      if (fbUser) {
        setExplicitSignOut(false);
        const nextSession: OfflineSessionUser = {
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || 'Creator',
          photoURL: fbUser.photoURL || '',
          isLocalOnly: false,
        };

        // Transition into workspace immediately without blocking on IndexedDB migration
        setStoredSessionUser(nextSession);
        setSessionUser(nextSession);
        setFirebaseUser(fbUser);
        setAuthError(null);
        setAuthLoading(false);

        void migrateGuestWorkspaceInBackground(fbUser.uid, fbUser);
      } else {
        migratingGuestUidRef.current = null;
        setFirebaseUser(null);
        const stored = getStoredSessionUser();
        // Keep user inside workspace if offline with a previous/local session or using local-only mode
        if (stored && (!navigator.onLine || stored.isLocalOnly)) {
          setSessionUser(stored);
        } else if (!stored && !navigator.onLine && !getExplicitSignOut()) {
          const localSession: OfflineSessionUser = {
            uid: LOCAL_OFFLINE_UID,
            email: '',
            displayName: 'Creator',
            photoURL: '',
            isLocalOnly: true,
          };
          setStoredSessionUser(localSession);
          setSessionUser(localSession);
        } else {
          setSessionUser(null);
          setProfile(null);
          setProfileLoaded(false);
          setJobs([]);
          setTasks([]);
          setNotes([]);
          setReminders([]);
          setActivity([]);
          setDevices([]);
          setPendingOps([]);
          setPendingCollections({});
          setSelectedJobId(null);
          setLastSyncedAt(null);
        }
        setAuthLoading(false);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Hydrate workspace immediately from IndexedDB whenever activeUid changes (works 100% offline)
  useEffect(() => {
    if (!activeUid) return;
    let cancelled = false;
    setDataLoading(true);

    loadWorkspaceSnapshot(activeUid).then((snap) => {
      if (cancelled) return;

      const currentUser = activeUserRef.current;
      // Ensure local-only or offline-cached users always have an operable profile
      let resolvedProfile = snap.profile;
      if (!resolvedProfile && (isLocalOfflineSession || !navigator.onLine)) {
        resolvedProfile = {
          uid: activeUid,
          email: currentUser?.email || '',
          displayName: currentUser?.displayName || 'Creator',
          photoURL: currentUser?.photoURL || '',
          onboardingComplete: true,
        };
      }

      const resolvedPrefs: UserPreferences = {
        ...DEFAULT_PREFERENCES,
        ...(snap.preferences || {}),
        uid: activeUid,
        theme: snap.preferences?.theme || getInitialLocalTheme(),
        navOrder:
          Array.isArray(snap.preferences?.navOrder) && snap.preferences.navOrder.length > 0
            ? snap.preferences.navOrder
            : [...DEFAULT_NAV_ORDER],
        hiddenNavItems: Array.isArray(snap.preferences?.hiddenNavItems)
          ? snap.preferences.hiddenNavItems
          : [],
      };

      const hydratedSnap: WorkspaceSnapshot = {
        ...snap,
        profile: resolvedProfile,
        preferences: resolvedPrefs,
      };
      workspaceRef.current = hydratedSnap;

      setProfile(resolvedProfile);
      // If offline or local-only, mark profileLoaded immediately so app never hangs on loading
      if (!navigator.onLine || isLocalOfflineSession || resolvedProfile) {
        setProfileLoaded(true);
      }
      setPreferences(resolvedPrefs);
      setJobs(snap.jobs);
      setTasks(snap.tasks);
      setNotes(snap.notes);
      setReminders(snap.reminders);
      setActivity(snap.activity);
      setDevices(snap.devices);
      setPendingOps(snap.pendingOps);
      setLastSyncedAt(snap.lastSyncedAt);
      setDataLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [activeUid, isLocalOfflineSession]);

  const lastDeviceSyncAtRef = useRef(0);

  const syncCurrentDevice = useCallback(async (force = false) => {
    if (!firebaseUser || !profile?.onboardingComplete || !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastDeviceSyncAtRef.current < 60000) return;
    lastDeviceSyncAtRef.current = now;
    const deviceRef = doc(db, 'users', firebaseUser.uid, 'devices', deviceInfo.deviceId);
    const deviceUpdate = {
      deviceName: clampString(deviceInfo.deviceName, 120),
      deviceType: clampString(deviceInfo.deviceType, 60),
      browser: clampString(deviceInfo.browser, 80),
      os: clampString(deviceInfo.os, 80),
      revoked: false,
      lastSyncAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await withTimeout(updateDoc(deviceRef, deviceUpdate), 8000, 'device:update');
    } catch (err) {
      if (getFirebaseErrorCode(err) === 'not-found') {
        await withTimeout(
          setDoc(deviceRef, {
            id: deviceInfo.deviceId,
            uid: firebaseUser.uid,
            ...deviceUpdate,
            createdAt: serverTimestamp(),
          }),
          8000,
          'device:create'
        ).catch(() => undefined);
      }
    }
  }, [firebaseUser, profile?.onboardingComplete, deviceInfo]);

  useEffect(() => {
    if (!isOnline || !firebaseUser) return;
    void syncCurrentDevice();
  }, [isOnline, firebaseUser, syncCurrentDevice]);

  // Real-time Firestore listeners (background merge with local IndexedDB store; never blocks or shows error popups)
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;

    const setColPending = (key: string, pending: boolean) => {
      setPendingCollections((prev) =>
        prev[key] === pending ? prev : { ...prev, [key]: pending }
      );
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('profile', snap.metadata.hasPendingWrites);
        setProfileLoaded(true);
        const hasPendingProfileOp = workspaceRef.current.pendingOps.some(
          (op) => op.collection === 'profile'
        );
        if (hasPendingProfileOp && workspaceRef.current.profile) {
          return;
        }
        const remoteProfile = snap.exists() ? (snap.data() as UserProfile) : null;
        if (remoteProfile) {
          setProfile(remoteProfile);
          persistWorkspace(uid, { ...workspaceRef.current, profile: remoteProfile });
        } else if (!snap.metadata.fromCache) {
          setProfile(null);
        }
        setDataLoading(false);
      },
      (err) => {
        setProfileLoaded(true);
        setDataLoading(false);
        console.debug('Profile listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubPrefs = onSnapshot(
      doc(db, 'users', uid, 'preferences', 'main'),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('preferences', snap.metadata.hasPendingWrites);
        const hasPendingPrefOp = workspaceRef.current.pendingOps.some(
          (op) => op.collection === 'preferences'
        );
        if (hasPendingPrefOp) return;

        if (snap.exists()) {
          const data = snap.data() as UserPreferences;
          const mergedPrefs: UserPreferences = {
            ...DEFAULT_PREFERENCES,
            ...data,
            uid,
            navOrder:
              Array.isArray(data.navOrder) && data.navOrder.length > 0
                ? data.navOrder
                : [...DEFAULT_NAV_ORDER],
            hiddenNavItems: Array.isArray(data.hiddenNavItems) ? data.hiddenNavItems : [],
          };
          setPreferences(mergedPrefs);
          persistWorkspace(uid, { ...workspaceRef.current, preferences: mergedPrefs });
        }
      },
      (err) => {
        console.debug('Preferences listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubJobs = onSnapshot(
      query(collection(db, 'users', uid, 'jobs'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('jobs', snap.metadata.hasPendingWrites);
        const remoteList: Job[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as Job;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        const merged = mergeRemoteCollection(
          remoteList,
          workspaceRef.current.jobs,
          workspaceRef.current.pendingOps,
          'jobs'
        );
        setJobs(merged);
        persistWorkspace(uid, { ...workspaceRef.current, jobs: merged });
      },
      (err) => {
        console.debug('Jobs listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'users', uid, 'tasks'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('tasks', snap.metadata.hasPendingWrites);
        const remoteList: QuickTask[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as QuickTask;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        const merged = mergeRemoteCollection(
          remoteList,
          workspaceRef.current.tasks,
          workspaceRef.current.pendingOps,
          'tasks'
        );
        setTasks(merged);
        persistWorkspace(uid, { ...workspaceRef.current, tasks: merged });
      },
      (err) => {
        console.debug('Tasks listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubNotes = onSnapshot(
      query(collection(db, 'users', uid, 'notes'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('notes', snap.metadata.hasPendingWrites);
        const remoteList: StickyNote[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as StickyNote;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        const merged = mergeRemoteCollection(
          remoteList,
          workspaceRef.current.notes,
          workspaceRef.current.pendingOps,
          'notes'
        );
        setNotes(merged);
        persistWorkspace(uid, { ...workspaceRef.current, notes: merged });
      },
      (err) => {
        console.debug('Notes listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubReminders = onSnapshot(
      query(collection(db, 'users', uid, 'reminders'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('reminders', snap.metadata.hasPendingWrites);
        const remoteList: Reminder[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as Reminder;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        const merged = mergeRemoteCollection(
          remoteList,
          workspaceRef.current.reminders,
          workspaceRef.current.pendingOps,
          'reminders'
        );
        setReminders(merged);
        persistWorkspace(uid, { ...workspaceRef.current, reminders: merged });
      },
      (err) => {
        console.debug('Reminders listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubActivity = onSnapshot(
      query(collection(db, 'users', uid, 'activity'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        setColPending('activity', snap.metadata.hasPendingWrites);
        const remoteList: ActivityEntry[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as ActivityEntry;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
          };
        });
        const merged = mergeRemoteCollection(
          remoteList,
          workspaceRef.current.activity,
          workspaceRef.current.pendingOps,
          'activity'
        ).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setActivity(merged);
        persistWorkspace(uid, { ...workspaceRef.current, activity: merged });
      },
      (err) => {
        console.debug('Activity listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubDevices = onSnapshot(
      query(collection(db, 'users', uid, 'devices'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        const list: ConnectedDevice[] = snap.docs
          .map((d) => {
            const raw = d.data({ serverTimestamps: 'estimate' }) as ConnectedDevice;
            return {
              ...raw,
              id: d.id,
              lastSyncAtMs: toTimestampMs(raw.lastSyncAt) || Date.now(),
            };
          })
          .filter((d) => !d.revoked);
        setDevices(list);
        persistWorkspace(uid, { ...workspaceRef.current, devices: list });
      },
      (err) => {
        console.debug('Devices listener deferred:', getFirebaseErrorCode(err) || err);
      }
    );

    const unsubInSync = onSnapshotsInSync(db, () => {
      if (navigator.onLine) {
        setPendingCollections({});
        if (workspaceRef.current.pendingOps.length === 0) {
          const now = Date.now();
          setLastSyncedAt(now);
          persistWorkspace(uid, { ...workspaceRef.current, lastSyncedAt: now });
        }
      }
    });

    return () => {
      unsubProfile();
      unsubPrefs();
      unsubJobs();
      unsubTasks();
      unsubNotes();
      unsubReminders();
      unsubActivity();
      unsubDevices();
      unsubInSync();
    };
  }, [firebaseUser, persistWorkspace]);

  // Automatic silent background sync on reconnect, foreground resume, and periodic retry
  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;

    if (!isOnline || !firebaseUser) return;
    if (cameBackOnline) {
      void enableNetwork(db).catch(() => undefined);
      void syncCurrentDevice(true);
    }
    if (cameBackOnline || pendingOps.length > 0) {
      void flushOutboxToFirestore();
    }
  }, [isOnline, firebaseUser, pendingOps.length, flushOutboxToFirestore, syncCurrentDevice]);

  useEffect(() => {
    if (!firebaseUser) return;
    const handleResumeSync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void enableNetwork(db).catch(() => undefined);
        void flushOutboxToFirestore();
        void syncCurrentDevice();
      }
    };
    const handleFocusSync = () => {
      if (navigator.onLine) {
        void enableNetwork(db).catch(() => undefined);
        void flushOutboxToFirestore();
      }
    };
    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleFocusSync);
    return () => {
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleFocusSync);
    };
  }, [firebaseUser, flushOutboxToFirestore, syncCurrentDevice]);

  // Clear stale pendingCollections if outbox is already empty and network is online
  useEffect(() => {
    if (!isOnline || !firebaseUser || pendingOps.length > 0) return;
    if (!Object.values(pendingCollections).some(Boolean)) return;
    const timer = window.setTimeout(() => {
      void withTimeout(waitForPendingWrites(db), 2500, 'stale-pending-collections')
        .catch(() => undefined)
        .finally(() => {
          if (workspaceRef.current.pendingOps.length === 0) {
            setPendingCollections({});
          }
        });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [isOnline, firebaseUser, pendingOps.length, pendingCollections]);

  useEffect(() => {
    if (!isOnline || !firebaseUser || pendingOps.length === 0) return;
    const timer = window.setInterval(() => {
      void flushOutboxToFirestore();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isOnline, firebaseUser, pendingOps.length, flushOutboxToFirestore]);

  const hasPendingSync = useMemo(() => {
    return (
      pendingOps.length > 0 ||
      Object.values(pendingCollections).some(Boolean)
    );
  }, [pendingOps.length, pendingCollections]);

  const needsCloudSignIn = Boolean(activeUser && !firebaseUser);

  const syncStatus: SyncStatus = useMemo(() => {
    if (!isOnline || isLocalOfflineSession || !firebaseUser) return 'offline';
    if (hasPendingSync || isReconnectingSync) return 'syncing';
    return 'online-synced';
  }, [isOnline, isLocalOfflineSession, firebaseUser, hasPendingSync, isReconnectingSync]);

  const logActivity = useCallback(
    async (jobId: string, jobName: string, action: string, detail: string) => {
      if (!activeUid) return;
      const id = generateId('act');
      const entry: ActivityEntry = {
        id,
        uid: activeUid,
        jobId: clampString(jobId, 128),
        jobName: clampString(jobName, 160),
        action: clampString(action, 80) || 'Updated',
        detail: clampString(detail, 300),
        createdAtMs: Date.now(),
      };
      setActivity((prev) => [entry, ...prev]);
      commitLocalMutation(
        (prev) => ({ ...prev, activity: [entry, ...prev.activity] }),
        { collection: 'activity', docId: id, kind: 'create' }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const signInWithGoogle = useCallback(
    async (options?: { useRedirect?: boolean }) => {
      setAuthError(null);
      if (!navigator.onLine) {
        const offlineMsg = 'You are offline. Use "Open Offline Workspace" to open your workspace right now.';
        setAuthError({
          code: 'auth/network-request-failed',
          title: 'Offline right now',
          message: offlineMsg,
        });
        return;
      }
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      const previousUid = activeUserRef.current?.uid || '';

      // Always prompt the Google account chooser so first-time users, signed-out users,
      // and users switching accounts can freely pick any Google account on the device.
      googleProvider.setCustomParameters({ prompt: 'select_account' });

      const startRedirectSignIn = async () => {
        try {
          sessionStorage.setItem('tempad_pending_auth_redirect', '1');
        } catch {
          // ignore
        }
        await signInWithRedirect(auth, googleProvider);
      };

      try {
        if (options?.useRedirect && !isInIframe) {
          await startRedirectSignIn();
          return;
        }
        const credential = await signInWithPopup(auth, googleProvider);
        const signedInUser = credential?.user;
        if (signedInUser) {
          const switchedAccount = Boolean(
            previousUid && previousUid !== LOCAL_OFFLINE_UID && previousUid !== signedInUser.uid
          );
          if (switchedAccount) {
            workspaceRef.current = {
              profile: null,
              preferences: null,
              jobs: [],
              tasks: [],
              notes: [],
              reminders: [],
              activity: [],
              devices: [],
              pendingOps: [],
              lastSyncedAt: null,
            };
            setProfile(null);
            setProfileLoaded(false);
            setJobs([]);
            setTasks([]);
            setNotes([]);
            setReminders([]);
            setActivity([]);
            setDevices([]);
            setPendingOps([]);
            setPendingCollections({});
            setSelectedJobId(null);
            setLastSyncedAt(null);
          }

          setExplicitSignOut(false);
          const nextSession: OfflineSessionUser = {
            uid: signedInUser.uid,
            email: signedInUser.email || '',
            displayName: signedInUser.displayName || 'Creator',
            photoURL: signedInUser.photoURL || '',
            isLocalOnly: false,
          };
          setStoredSessionUser(nextSession);
          setSessionUser(nextSession);
          setFirebaseUser(signedInUser);
          setAuthError(null);
          setAuthLoading(false);

          if (switchedAccount) {
            showToast({
              type: 'success',
              title: 'Switched Google account',
              description: signedInUser.email || signedInUser.displayName || 'Workspace loaded',
            });
          }
        }
      } catch (err) {
        const code = getFirebaseErrorCode(err);

        if (
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment') &&
          !isInIframe &&
          !options?.useRedirect
        ) {
          try {
            await startRedirectSignIn();
            return;
          } catch (redirectErr) {
            const formattedRedirect = formatAuthError(redirectErr);
            setAuthError(formattedRedirect);
            throw new Error(formattedRedirect.message);
          }
        }

        const formatted = formatAuthError(err);
        setAuthError(formatted);
        throw new Error(formatted.message);
      }
    },
    [showToast]
  );

  const switchGoogleAccount = useCallback(async () => {
    if (!navigator.onLine) {
      showToast({
        type: 'warning',
        title: 'Internet required to switch accounts',
        description: 'Connect to the internet to choose another Google account.',
      });
      return;
    }
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to switch Google account.';
      if (!msg.toLowerCase().includes('closed before finishing')) {
        showToast({ type: 'error', title: 'Could not switch account', description: msg });
      }
    }
  }, [signInWithGoogle, showToast]);

  const retrySync = useCallback(async () => {
    if (!navigator.onLine) {
      showToast({
        type: 'info',
        title: 'Offline mode active',
        description: 'Changes stay saved on this device and sync automatically once internet returns.',
      });
      return;
    }
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setSyncErrorMessage(null);
    permanentFailCountsRef.current = {};
    flushingRef.current = false;
    await enableNetwork(db).catch(() => undefined);
    await flushOutboxToFirestore();
    await withTimeout(waitForPendingWrites(db), 2500, 'manual-retry').catch(() => undefined);
    if (workspaceRef.current.pendingOps.length === 0) {
      setPendingCollections({});
      showToast({ type: 'success', title: 'Workspace synced' });
    }
    void syncCurrentDevice();
  }, [firebaseUser, signInWithGoogle, flushOutboxToFirestore, syncCurrentDevice, showToast]);

  const enterOfflineWorkspace = useCallback(async () => {
    setExplicitSignOut(false);
    const existing = getStoredSessionUser();
    if (existing && !navigator.onLine) {
      setSessionUser(existing);
      setAuthLoading(false);
      return;
    }
    const localSession: OfflineSessionUser = {
      uid: LOCAL_OFFLINE_UID,
      email: '',
      displayName: 'Creator',
      photoURL: '',
      isLocalOnly: true,
    };
    setStoredSessionUser(localSession);
    setSessionUser(localSession);
    setAuthError(null);
    setAuthLoading(false);
  }, []);

  const signOut = useCallback(async () => {
    setExplicitSignOut(true);
    setStoredSessionUser(null);
    setSessionUser(null);
    setFirebaseUser(null);
    if (firebaseUser) {
      await firebaseSignOut(auth).catch(() => undefined);
    }
    workspaceRef.current = {
      profile: null,
      preferences: null,
      jobs: [],
      tasks: [],
      notes: [],
      reminders: [],
      activity: [],
      devices: [],
      pendingOps: [],
      lastSyncedAt: null,
    };
    setProfile(null);
    setProfileLoaded(false);
    setJobs([]);
    setTasks([]);
    setNotes([]);
    setReminders([]);
    setActivity([]);
    setDevices([]);
    setPendingOps([]);
    setPendingCollections({});
    setLastSyncedAt(null);
    setSyncErrorMessage(null);
    setAuthError(null);
    setSelectedJobId(null);
    showToast({ type: 'info', title: 'Signed out of TemPad' });
  }, [firebaseUser, showToast]);

  const saveOnboardingProfile = useCallback(
    async (displayName: string, photoURL?: string) => {
      if (!activeUid) return;
      const cleanName = clampString(displayName, 100) || 'Creator';
      const rawPhoto = photoURL !== undefined ? photoURL : activeUser?.photoURL || '';
      const cleanPhoto = clampString(sanitizeHttpUrl(rawPhoto), 1000);
      const nextProfile: UserProfile = {
        uid: activeUid,
        email: clampString(activeUser?.email || '', 200),
        displayName: cleanName,
        photoURL: cleanPhoto,
        onboardingComplete: true,
      };
      const nextPrefs: UserPreferences = {
        uid: activeUid,
        ...DEFAULT_PREFERENCES,
        theme: getInitialLocalTheme(),
      };

      setProfile(nextProfile);
      setProfileLoaded(true);
      setPreferences(nextPrefs);

      commitLocalMutation(
        (prev) => ({ ...prev, profile: nextProfile }),
        { collection: 'profile', docId: activeUid, kind: 'create' }
      );
      commitLocalMutation(
        (prev) => ({ ...prev, preferences: nextPrefs }),
        { collection: 'preferences', docId: 'main', kind: 'create' }
      );

      showToast({ type: 'success', title: `Welcome to TemPad, ${cleanName}` });
    },
    [activeUid, activeUser, commitLocalMutation, showToast]
  );

  const updateProfile = useCallback(
    async (patch: { displayName?: string; photoURL?: string }) => {
      if (!activeUid || !profile) return;
      const nextPhoto =
        patch.photoURL !== undefined
          ? patch.photoURL.trim()
            ? clampString(sanitizeHttpUrl(patch.photoURL), 1000)
            : ''
          : sanitizeHttpUrl(profile.photoURL);
      const nextProfile: UserProfile = {
        ...profile,
        displayName:
          patch.displayName !== undefined
            ? clampString(patch.displayName, 100) || profile.displayName
            : profile.displayName,
        photoURL: nextPhoto,
      };
      setProfile(nextProfile);
      commitLocalMutation(
        (prev) => ({ ...prev, profile: nextProfile }),
        { collection: 'profile', docId: activeUid, kind: 'update' }
      );
      showToast({ type: 'success', title: 'Profile updated' });
    },
    [activeUid, profile, commitLocalMutation, showToast]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'>>) => {
      const cleanPatch = sanitizePreferencesPatch(patch);
      if (Object.keys(cleanPatch).length === 0) return;

      const nextPrefs: UserPreferences = {
        ...preferences,
        ...cleanPatch,
        uid: activeUid || preferences.uid,
      };
      setPreferences(nextPrefs);

      if (!activeUid) return;
      const kind = workspaceRef.current.preferences?.createdAt ? 'update' : 'create';
      commitLocalMutation(
        (prev) => ({ ...prev, preferences: nextPrefs }),
        { collection: 'preferences', docId: 'main', kind, patch: cleanPatch as Record<string, unknown> }
      );
    },
    [activeUid, preferences, commitLocalMutation]
  );

  const createReminder = useCallback(
    async (input: Partial<Reminder> & { title: string; triggerAt: string }) => {
      if (!activeUid) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('rem');
      const now = Date.now();
      const nextReminder: Reminder = {
        id,
        uid: activeUid,
        title: clampString(input.title, 200) || 'Reminder',
        description: clampString(input.description || '', 1000),
        type: clampString(input.type || 'Custom activity', 60) || 'Custom activity',
        jobId: isValidDocId(input.jobId) ? input.jobId : '',
        jobName: clampString(input.jobName || '', 160),
        triggerAt: clampString(input.triggerAt, 50),
        repeatIntervalMinutes: Number(input.repeatIntervalMinutes) || 0,
        repeatEnabled: Boolean(input.repeatEnabled && (Number(input.repeatIntervalMinutes) || 0) > 0),
        snoozedUntil: clampString(input.snoozedUntil || '', 50),
        completed: Boolean(input.completed),
        createdAtMs: now,
        updatedAtMs: now,
      };

      setReminders((prev) => [...prev, nextReminder]);
      commitLocalMutation(
        (prev) => ({ ...prev, reminders: [...prev.reminders, nextReminder] }),
        { collection: 'reminders', docId: id, kind: 'create' }
      );
      return id;
    },
    [activeUid, commitLocalMutation]
  );

  const createJob = useCallback(
    async (input: Partial<Job> & { clientName: string }) => {
      if (!activeUid) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('job');
      const status = sanitizeJobStatus(input.status);
      const priority = sanitizePriority(input.priority);
      const safeJobIdForReminder = isValidDocId(id) ? id : '';
      const now = Date.now();

      const newJob: Job = {
        id,
        uid: activeUid,
        clientName: clampString(input.clientName, 160) || 'Untitled Client',
        jobTitle: clampString(input.jobTitle || '', 200),
        description: clampString(input.description || '', 4000),
        category: clampString(input.category || 'Other', 60) || 'Other',
        priority,
        status,
        startDate: clampString(input.startDate || '', 40),
        deadline: clampString(input.deadline || '', 40),
        reminderAt: clampString(input.reminderAt || '', 40),
        clientPhone: clampString(input.clientPhone || '', 40),
        clientEmail: clampString(input.clientEmail || '', 160),
        whatsapp: clampString(input.whatsapp || '', 40),
        notes: clampString(input.notes || '', 10000),
        pinned: Boolean(input.pinned),
        archived: Boolean(input.archived),
        checklist: sanitizeChecklist(input.checklist),
        referenceLinks: sanitizeReferenceLinks(input.referenceLinks),
        attachments: sanitizeAttachments(input.attachments),
        payment: sanitizePayment(input.payment),
        completedAt: status === 'Completed' ? new Date().toISOString() : null,
        createdAtMs: now,
        updatedAtMs: now,
      };

      setJobs((prev) => [newJob, ...prev]);
      commitLocalMutation(
        (prev) => ({ ...prev, jobs: [newJob, ...prev.jobs] }),
        { collection: 'jobs', docId: id, kind: 'create' }
      );

      void logActivity(
        id,
        newJob.clientName,
        'Job created',
        `Created ${newJob.clientName}${newJob.jobTitle ? ` — ${newJob.jobTitle}` : ''}`
      );

      if (newJob.reminderAt) {
        void createReminder({
          title: `Follow up: ${newJob.clientName}`,
          description: newJob.jobTitle || 'Scheduled job reminder',
          type: 'Starting a project',
          jobId: safeJobIdForReminder,
          jobName: newJob.clientName,
          triggerAt: newJob.reminderAt,
        });
      }

      showToast({ type: 'success', title: `Added "${newJob.clientName}"` });
      return id;
    },
    [activeUid, commitLocalMutation, logActivity, createReminder, showToast]
  );

  const updateJob = useCallback(
    async (
      jobId: string,
      patch: Partial<Job>,
      activityDetail?: { action: string; detail: string }
    ) => {
      if (!activeUid || !isValidDocId(jobId)) return;
      const existingJob = workspaceRef.current.jobs.find((j) => j.id === jobId);
      if (!existingJob) return;

      const cleanPatch: Record<string, unknown> = {};
      if (patch.clientName !== undefined) cleanPatch.clientName = clampString(patch.clientName, 160) || 'Untitled Client';
      if (patch.jobTitle !== undefined) cleanPatch.jobTitle = clampString(patch.jobTitle, 200);
      if (patch.description !== undefined) cleanPatch.description = clampString(patch.description, 4000);
      if (patch.category !== undefined) cleanPatch.category = clampString(patch.category, 60) || 'Other';
      if (patch.priority !== undefined) cleanPatch.priority = sanitizePriority(patch.priority);
      if (patch.status !== undefined) {
        const nextStatus = sanitizeJobStatus(patch.status);
        cleanPatch.status = nextStatus;
        cleanPatch.completedAt = nextStatus === 'Completed' ? new Date().toISOString() : null;
      }
      if (patch.startDate !== undefined) cleanPatch.startDate = clampString(patch.startDate, 40);
      if (patch.deadline !== undefined) cleanPatch.deadline = clampString(patch.deadline, 40);
      if (patch.reminderAt !== undefined) cleanPatch.reminderAt = clampString(patch.reminderAt, 40);
      if (patch.clientPhone !== undefined) cleanPatch.clientPhone = clampString(patch.clientPhone, 40);
      if (patch.clientEmail !== undefined) cleanPatch.clientEmail = clampString(patch.clientEmail, 160);
      if (patch.whatsapp !== undefined) cleanPatch.whatsapp = clampString(patch.whatsapp, 40);
      if (patch.notes !== undefined) cleanPatch.notes = clampString(patch.notes, 10000);
      if (patch.pinned !== undefined) cleanPatch.pinned = Boolean(patch.pinned);
      if (patch.archived !== undefined) cleanPatch.archived = Boolean(patch.archived);
      if (patch.checklist !== undefined) cleanPatch.checklist = sanitizeChecklist(patch.checklist);
      if (patch.referenceLinks !== undefined) cleanPatch.referenceLinks = sanitizeReferenceLinks(patch.referenceLinks);
      if (patch.attachments !== undefined) cleanPatch.attachments = sanitizeAttachments(patch.attachments);
      if (patch.payment !== undefined) cleanPatch.payment = sanitizePayment(patch.payment);

      const updatedJob: Job = {
        ...existingJob,
        ...(cleanPatch as Partial<Job>),
        updatedAtMs: Date.now(),
      };

      setJobs((prev) => prev.map((j) => (j.id === jobId ? updatedJob : j)));
      commitLocalMutation(
        (prev) => ({
          ...prev,
          jobs: prev.jobs.map((j) => (j.id === jobId ? updatedJob : j)),
        }),
        { collection: 'jobs', docId: jobId, kind: 'update', patch: cleanPatch }
      );

      if (activityDetail) {
        void logActivity(
          jobId,
          updatedJob.clientName,
          activityDetail.action,
          activityDetail.detail
        );
      }
    },
    [activeUid, commitLocalMutation, logActivity]
  );

  const deleteJob = useCallback(
    async (jobId: string) => {
      if (!activeUid || !isValidDocId(jobId)) return;
      const target = workspaceRef.current.jobs.find((j) => j.id === jobId);

      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      commitLocalMutation(
        (prev) => ({
          ...prev,
          jobs: prev.jobs.filter((j) => j.id !== jobId),
        }),
        { collection: 'jobs', docId: jobId, kind: 'delete' }
      );

      if (selectedJobId === jobId) setSelectedJobId(null);
      showToast({
        type: 'info',
        title: `Deleted "${target?.clientName || 'job'}"`,
      });
    },
    [activeUid, selectedJobId, commitLocalMutation, showToast]
  );

  const duplicateJob = useCallback(
    async (job: Job) => {
      return createJob({
        clientName: `${job.clientName} (Copy)`,
        jobTitle: job.jobTitle,
        description: job.description,
        category: job.category,
        priority: job.priority,
        status: 'Not Started',
        startDate: job.startDate,
        deadline: job.deadline,
        clientPhone: job.clientPhone,
        clientEmail: job.clientEmail,
        whatsapp: job.whatsapp,
        notes: job.notes,
        checklist: job.checklist.map((item) => ({
          ...item,
          id: generateId('chk'),
          completed: false,
        })),
        referenceLinks: job.referenceLinks.map((l) => ({ ...l, id: generateId('lnk') })),
        payment: {
          quotedAmount: job.payment.quotedAmount,
          agreedAmount: job.payment.agreedAmount,
          amountPaid: 0,
          status: 'Not Paid',
          notes: job.payment.notes,
        },
      });
    },
    [createJob]
  );

  const createTask = useCallback(
    async (input: Partial<QuickTask> & { title: string }) => {
      if (!activeUid) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('tsk');
      const now = Date.now();
      const newTask: QuickTask = {
        id,
        uid: activeUid,
        title: clampString(input.title, 240) || 'Untitled Task',
        category: clampString(input.category || 'Personal', 60) || 'Personal',
        priority: sanitizePriority(input.priority),
        completed: Boolean(input.completed),
        deadline: clampString(input.deadline || '', 40),
        reminderAt: clampString(input.reminderAt || '', 40),
        notes: clampString(input.notes || '', 2000),
        createdAtMs: now,
        updatedAtMs: now,
      };

      setTasks((prev) => [newTask, ...prev]);
      commitLocalMutation(
        (prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }),
        { collection: 'tasks', docId: id, kind: 'create' }
      );

      if (newTask.reminderAt) {
        void createReminder({
          title: clampString(newTask.title, 200),
          description: 'Quick task reminder',
          type: 'Completing a task',
          triggerAt: newTask.reminderAt,
        });
      }
      showToast({ type: 'success', title: 'Quick task added' });
      return id;
    },
    [activeUid, commitLocalMutation, createReminder, showToast]
  );

  const updateTask = useCallback(
    async (taskId: string, patch: Partial<QuickTask>) => {
      if (!activeUid || !isValidDocId(taskId)) return;
      const existing = workspaceRef.current.tasks.find((t) => t.id === taskId);
      if (!existing) return;

      const cleanPatch: Record<string, unknown> = {};
      if (patch.title !== undefined) cleanPatch.title = clampString(patch.title, 240) || 'Untitled Task';
      if (patch.category !== undefined) cleanPatch.category = clampString(patch.category, 60) || 'Personal';
      if (patch.priority !== undefined) cleanPatch.priority = sanitizePriority(patch.priority);
      if (patch.completed !== undefined) cleanPatch.completed = Boolean(patch.completed);
      if (patch.deadline !== undefined) cleanPatch.deadline = clampString(patch.deadline, 40);
      if (patch.reminderAt !== undefined) cleanPatch.reminderAt = clampString(patch.reminderAt, 40);
      if (patch.notes !== undefined) cleanPatch.notes = clampString(patch.notes, 2000);

      const updated: QuickTask = {
        ...existing,
        ...(cleanPatch as Partial<QuickTask>),
        updatedAtMs: Date.now(),
      };

      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      commitLocalMutation(
        (prev) => ({ ...prev, tasks: prev.tasks.map((t) => (t.id === taskId ? updated : t)) }),
        { collection: 'tasks', docId: taskId, kind: 'update', patch: cleanPatch }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!activeUid || !isValidDocId(taskId)) return;
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      commitLocalMutation(
        (prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }),
        { collection: 'tasks', docId: taskId, kind: 'delete' }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const convertTaskToJob = useCallback(
    async (task: QuickTask) => {
      const jobId = await createJob({
        clientName: task.title,
        jobTitle: task.category !== 'Personal' ? task.category : '',
        priority: task.priority,
        deadline: task.deadline,
        reminderAt: task.reminderAt,
        notes: task.notes,
        status: task.completed ? 'Completed' : 'Not Started',
      });
      await deleteTask(task.id);
      setActiveView('jobs');
      setSelectedJobId(jobId);
      return jobId;
    },
    [createJob, deleteTask]
  );

  const createNote = useCallback(
    async (input: Partial<StickyNote>) => {
      if (!activeUid) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('nte');
      const orderNum = Number(input.order);
      const now = Date.now();
      const newNote: StickyNote = {
        id,
        uid: activeUid,
        title: clampString(input.title || '', 160),
        content: clampString(input.content || '', 5000),
        color: sanitizeStickyColor(input.color),
        pinned: Boolean(input.pinned),
        archived: Boolean(input.archived),
        completed: Boolean(input.completed),
        reminderAt: clampString(input.reminderAt || '', 40),
        order: Number.isFinite(orderNum) ? orderNum : now,
        createdAtMs: now,
        updatedAtMs: now,
      };

      setNotes((prev) => [newNote, ...prev]);
      commitLocalMutation(
        (prev) => ({ ...prev, notes: [newNote, ...prev.notes] }),
        { collection: 'notes', docId: id, kind: 'create' }
      );

      if (newNote.reminderAt) {
        void createReminder({
          title: clampString(newNote.title || newNote.content || 'Sticky Note Reminder', 200),
          description: clampString(newNote.content || '', 500),
          type: 'Custom activity',
          triggerAt: newNote.reminderAt,
        });
      }
      showToast({ type: 'success', title: 'Sticky note saved' });
      return id;
    },
    [activeUid, commitLocalMutation, createReminder, showToast]
  );

  const updateNote = useCallback(
    async (noteId: string, patch: Partial<StickyNote>) => {
      if (!activeUid || !isValidDocId(noteId)) return;
      const existing = workspaceRef.current.notes.find((n) => n.id === noteId);
      if (!existing) return;

      const cleanPatch: Record<string, unknown> = {};
      if (patch.title !== undefined) cleanPatch.title = clampString(patch.title, 160);
      if (patch.content !== undefined) cleanPatch.content = clampString(patch.content, 5000);
      if (patch.color !== undefined) cleanPatch.color = sanitizeStickyColor(patch.color);
      if (patch.pinned !== undefined) cleanPatch.pinned = Boolean(patch.pinned);
      if (patch.archived !== undefined) cleanPatch.archived = Boolean(patch.archived);
      if (patch.completed !== undefined) cleanPatch.completed = Boolean(patch.completed);
      if (patch.reminderAt !== undefined) cleanPatch.reminderAt = clampString(patch.reminderAt, 40);
      if (patch.order !== undefined) {
        const orderNum = Number(patch.order);
        cleanPatch.order = Number.isFinite(orderNum) ? orderNum : 0;
      }

      const updated: StickyNote = {
        ...existing,
        ...(cleanPatch as Partial<StickyNote>),
        updatedAtMs: Date.now(),
      };

      setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
      commitLocalMutation(
        (prev) => ({ ...prev, notes: prev.notes.map((n) => (n.id === noteId ? updated : n)) }),
        { collection: 'notes', docId: noteId, kind: 'update', patch: cleanPatch }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const deleteNote = useCallback(
    async (noteId: string) => {
      if (!activeUid || !isValidDocId(noteId)) return;
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      commitLocalMutation(
        (prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== noteId) }),
        { collection: 'notes', docId: noteId, kind: 'delete' }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const convertNoteToJob = useCallback(
    async (note: StickyNote) => {
      const jobId = await createJob({
        clientName: note.title || note.content.slice(0, 60) || 'Converted Note',
        notes: note.content,
        reminderAt: note.reminderAt,
      });
      await deleteNote(note.id);
      setActiveView('jobs');
      setSelectedJobId(jobId);
      return jobId;
    },
    [createJob, deleteNote]
  );

  const updateReminder = useCallback(
    async (reminderId: string, patch: Partial<Reminder>) => {
      if (!activeUid || !isValidDocId(reminderId)) return;
      const existing = workspaceRef.current.reminders.find((r) => r.id === reminderId);
      if (!existing) return;

      const cleanPatch: Record<string, unknown> = {};
      if (patch.title !== undefined) cleanPatch.title = clampString(patch.title, 200) || 'Reminder';
      if (patch.description !== undefined) cleanPatch.description = clampString(patch.description, 1000);
      if (patch.type !== undefined) cleanPatch.type = clampString(patch.type, 60);
      if (patch.jobId !== undefined) cleanPatch.jobId = isValidDocId(patch.jobId) ? patch.jobId : '';
      if (patch.jobName !== undefined) cleanPatch.jobName = clampString(patch.jobName, 160);
      if (patch.triggerAt !== undefined) cleanPatch.triggerAt = clampString(patch.triggerAt, 50);
      if (patch.repeatIntervalMinutes !== undefined) {
        const mins = Number(patch.repeatIntervalMinutes);
        cleanPatch.repeatIntervalMinutes = Number.isFinite(mins) ? Math.min(43200, Math.max(0, Math.round(mins))) : 0;
      }
      if (patch.repeatEnabled !== undefined) cleanPatch.repeatEnabled = Boolean(patch.repeatEnabled);
      if (patch.snoozedUntil !== undefined) cleanPatch.snoozedUntil = clampString(patch.snoozedUntil, 50);
      if (patch.completed !== undefined) cleanPatch.completed = Boolean(patch.completed);

      const updated: Reminder = {
        ...existing,
        ...(cleanPatch as Partial<Reminder>),
        updatedAtMs: Date.now(),
      };

      setReminders((prev) => prev.map((r) => (r.id === reminderId ? updated : r)));
      commitLocalMutation(
        (prev) => ({ ...prev, reminders: prev.reminders.map((r) => (r.id === reminderId ? updated : r)) }),
        { collection: 'reminders', docId: reminderId, kind: 'update', patch: cleanPatch }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const deleteReminder = useCallback(
    async (reminderId: string) => {
      if (!activeUid || !isValidDocId(reminderId)) return;
      setReminders((prev) => prev.filter((r) => r.id !== reminderId));
      commitLocalMutation(
        (prev) => ({ ...prev, reminders: prev.reminders.filter((r) => r.id !== reminderId) }),
        { collection: 'reminders', docId: reminderId, kind: 'delete' }
      );
    },
    [activeUid, commitLocalMutation]
  );

  const snoozeReminder = useCallback(
    async (reminder: Reminder, minutes: number) => {
      let targetDate: Date;
      if (minutes === -1) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(9, 0, 0, 0);
        targetDate = tomorrow;
      } else {
        targetDate = new Date(Date.now() + minutes * 60 * 1000);
      }
      const isDayRecurring =
        reminder.repeatEnabled && isDayBasedRecurrence(reminder.repeatIntervalMinutes);

      await updateReminder(reminder.id, {
        snoozedUntil: targetDate.toISOString(),
        ...(isDayRecurring ? {} : { triggerAt: targetDate.toISOString() }),
      });
      showToast({
        type: 'info',
        title: 'Reminder snoozed',
        description: minutes === -1 ? 'Rescheduled for tomorrow at 9:00 AM' : `Snoozed for ${minutes} minutes`,
      });
    },
    [updateReminder, showToast]
  );

  const completeReminder = useCallback(
    async (reminder: Reminder, endSeries = false) => {
      if (!endSeries && reminder.repeatEnabled && isDayBasedRecurrence(reminder.repeatIntervalMinutes)) {
        const nextIso = computeNextRecurrenceIso(
          reminder.triggerAt,
          reminder.repeatIntervalMinutes
        );
        await updateReminder(reminder.id, {
          triggerAt: nextIso,
          snoozedUntil: '',
          completed: false,
        });
        showToast({
          type: 'success',
          title: 'Scheduled next occurrence',
          description: formatDateTimeValue(
            nextIso,
            preferences.dateFormat,
            preferences.timeFormat
          ),
        });
        return;
      }

      await updateReminder(reminder.id, {
        completed: true,
        repeatEnabled: false,
        snoozedUntil: '',
      });
      showToast({ type: 'success', title: 'Reminder marked done' });
    },
    [updateReminder, showToast, preferences.dateFormat, preferences.timeFormat]
  );

  const handleAdvanceRecurring = useCallback(
    (reminder: Reminder, nextTriggerAt: string, clearSnoozeOnly: boolean) => {
      void updateReminder(reminder.id, {
        snoozedUntil: '',
        ...(clearSnoozeOnly ? {} : { triggerAt: nextTriggerAt }),
      });
    },
    [updateReminder]
  );

  const handleSWReminderAction = useCallback(
    (action: 'snooze-15' | 'done', reminderId: string) => {
      const target = workspaceRef.current.reminders.find((r) => r.id === reminderId);
      if (!target) return;
      if (action === 'snooze-15') {
        void snoozeReminder(target, 15);
      } else {
        void completeReminder(target);
      }
    },
    [snoozeReminder, completeReminder]
  );

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      if (!activeUid || !isValidDocId(deviceId)) return;
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
      commitLocalMutation(
        (prev) => ({ ...prev, devices: prev.devices.filter((d) => d.id !== deviceId) }),
        { collection: 'devices', docId: deviceId, kind: 'update', patch: { revoked: true } }
      );
      showToast({ type: 'info', title: 'Device session removed from list' });
      if (deviceId === deviceInfo.deviceId) {
        await signOut();
      }
    },
    [activeUid, deviceInfo.deviceId, commitLocalMutation, showToast, signOut]
  );

  const exportBackupJSON = useCallback(async () => {
    if (!activeUid) return;
    const payload = {
      app: 'TemPad',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: profile
        ? { displayName: profile.displayName, email: profile.email, photoURL: profile.photoURL }
        : null,
      preferences: {
        theme: preferences.theme,
        currency: preferences.currency,
        dateFormat: preferences.dateFormat,
        timeFormat: preferences.timeFormat,
        defaultJobView: preferences.defaultJobView,
        defaultSort: preferences.defaultSort,
        navOrder: preferences.navOrder,
        hiddenNavItems: preferences.hiddenNavItems,
        defaultSnoozeMinutes: preferences.defaultSnoozeMinutes,
        quietHoursEnabled: preferences.quietHoursEnabled,
        quietHoursStart: preferences.quietHoursStart,
        quietHoursEnd: preferences.quietHoursEnd,
        backupReminderDays: preferences.backupReminderDays,
      },
      jobs: jobs.map(({ createdAt, updatedAt, createdAtMs, updatedAtMs, ...rest }) => rest),
      tasks: tasks.map(({ createdAt, updatedAt, createdAtMs, updatedAtMs, ...rest }) => rest),
      notes: notes.map(({ createdAt, updatedAt, createdAtMs, updatedAtMs, ...rest }) => rest),
      reminders: reminders.map(({ createdAt, updatedAt, createdAtMs, updatedAtMs, ...rest }) => rest),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tempad-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    await updatePreferences({ lastBackupAt: new Date().toISOString() });
    showToast({
      type: 'success',
      title: 'Backup saved',
      description: 'Your backup copy has been downloaded to your device.',
    });
  }, [activeUid, profile, preferences, jobs, tasks, notes, reminders, updatePreferences, showToast]);

  const importBackupJSON = useCallback(
    async (jsonText: string, mode: 'merge' | 'replace') => {
      if (!activeUid) throw new Error('Not authenticated');
      if (jsonText.length > MAX_BACKUP_TEXT_CHARS) {
        throw new Error('Backup file exceeds the 25 MB safety limit.');
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = safeParseJson<Record<string, unknown>>(jsonText);
      } catch {
        throw new Error('Could not read this file. Make sure it is a valid JSON backup.');
      }
      if (!parsed || typeof parsed !== 'object' || parsed.app !== 'TemPad' || !Array.isArray(parsed.jobs)) {
        throw new Error('Invalid TemPad backup file format.');
      }

      if (mode === 'replace') {
        const current = workspaceRef.current;
        let nextOps = [...current.pendingOps];
        for (const j of current.jobs) {
          nextOps = enqueueSyncOp(nextOps, { collection: 'jobs', docId: j.id, kind: 'delete' });
        }
        for (const t of current.tasks) {
          nextOps = enqueueSyncOp(nextOps, { collection: 'tasks', docId: t.id, kind: 'delete' });
        }
        for (const n of current.notes) {
          nextOps = enqueueSyncOp(nextOps, { collection: 'notes', docId: n.id, kind: 'delete' });
        }
        for (const r of current.reminders) {
          nextOps = enqueueSyncOp(nextOps, { collection: 'reminders', docId: r.id, kind: 'delete' });
        }
        setJobs([]);
        setTasks([]);
        setNotes([]);
        setReminders([]);
        persistWorkspace(activeUid, {
          ...current,
          jobs: [],
          tasks: [],
          notes: [],
          reminders: [],
          pendingOps: nextOps,
        });
      }

      let importedCount = 0;

      if (parsed.preferences && typeof parsed.preferences === 'object') {
        const p = parsed.preferences as Partial<UserPreferences>;
        await updatePreferences(
          sanitizePreferencesPatch({
            theme: p.theme,
            currency: p.currency,
            dateFormat: p.dateFormat,
            timeFormat: p.timeFormat,
            defaultJobView: p.defaultJobView,
            defaultSort: p.defaultSort,
            navOrder: p.navOrder,
            hiddenNavItems: p.hiddenNavItems,
            defaultSnoozeMinutes: p.defaultSnoozeMinutes,
            quietHoursEnabled: p.quietHoursEnabled,
            quietHoursStart: p.quietHoursStart,
            quietHoursEnd: p.quietHoursEnd,
            backupReminderDays: p.backupReminderDays,
          })
        );
      }

      for (const rawJob of parsed.jobs) {
        if (!rawJob || typeof rawJob !== 'object') continue;
        const j = rawJob as Partial<Job>;
        const clientName = clampString(j.clientName, 160);
        if (!clientName) continue;
        await createJob({
          id: mode === 'replace' && isValidDocId(j.id) ? j.id : generateId('job'),
          clientName,
          jobTitle: j.jobTitle,
          description: j.description,
          category: j.category,
          priority: j.priority,
          status: j.status,
          startDate: j.startDate,
          deadline: j.deadline,
          reminderAt: j.reminderAt,
          clientPhone: j.clientPhone,
          clientEmail: j.clientEmail,
          whatsapp: j.whatsapp,
          notes: j.notes,
          pinned: j.pinned,
          archived: j.archived,
          checklist: j.checklist,
          referenceLinks: j.referenceLinks,
          attachments: j.attachments,
          payment: j.payment,
        });
        importedCount++;
      }

      if (Array.isArray(parsed.tasks)) {
        for (const rawTask of parsed.tasks) {
          if (!rawTask || typeof rawTask !== 'object') continue;
          const t = rawTask as Partial<QuickTask>;
          const title = clampString(t.title, 240);
          if (!title) continue;
          await createTask({
            id: mode === 'replace' && isValidDocId(t.id) ? t.id : generateId('tsk'),
            title,
            category: t.category,
            priority: t.priority,
            completed: t.completed,
            deadline: t.deadline,
            reminderAt: t.reminderAt,
            notes: t.notes,
          });
          importedCount++;
        }
      }

      if (Array.isArray(parsed.notes)) {
        for (const rawNote of parsed.notes) {
          if (!rawNote || typeof rawNote !== 'object') continue;
          const n = rawNote as Partial<StickyNote>;
          await createNote({
            id: mode === 'replace' && isValidDocId(n.id) ? n.id : generateId('nte'),
            title: n.title,
            content: n.content,
            color: n.color,
            pinned: n.pinned,
            archived: n.archived,
            completed: n.completed,
            reminderAt: n.reminderAt,
            order: n.order,
          });
          importedCount++;
        }
      }

      if (Array.isArray(parsed.reminders)) {
        for (const rawRem of parsed.reminders) {
          if (!rawRem || typeof rawRem !== 'object') continue;
          const r = rawRem as Partial<Reminder>;
          const title = clampString(r.title, 200);
          const triggerAt = clampString(r.triggerAt, 50);
          if (!title || !triggerAt) continue;
          await createReminder({
            id: mode === 'replace' && isValidDocId(r.id) ? r.id : generateId('rem'),
            title,
            description: r.description,
            type: r.type,
            jobId: isValidDocId(r.jobId) ? r.jobId : '',
            jobName: r.jobName,
            triggerAt,
            repeatIntervalMinutes: r.repeatIntervalMinutes,
            repeatEnabled: r.repeatEnabled,
            snoozedUntil: r.snoozedUntil,
            completed: r.completed,
          });
          importedCount++;
        }
      }

      showToast({
        type: 'success',
        title: 'Backup restored',
        description: `Imported ${importedCount} records into your workspace.`,
      });
      return { importedCount };
    },
    [activeUid, persistWorkspace, updatePreferences, createJob, createTask, createNote, createReminder, showToast]
  );

  const clearLocalCache = useCallback(async () => {
    try {
      localStorage.removeItem('tempad_theme_mode');
      localStorage.removeItem('tempad_local_notif_settings');
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      showToast({ type: 'success', title: 'Local cache cleared' });
    } catch {
      showToast({ type: 'error', title: 'Could not clear all cache' });
    }
  }, [showToast]);

  const deleteAccountAndData = useCallback(async () => {
    if (!activeUid) return;
    if (isLocalOfflineSession) {
      await deleteWorkspaceSnapshot(activeUid);
      setStoredSessionUser(null);
      setSessionUser(null);
      setProfile(null);
      setJobs([]);
      setTasks([]);
      setNotes([]);
      setReminders([]);
      setActivity([]);
      setDevices([]);
      setPendingOps([]);
      showToast({ type: 'info', title: 'Local workspace data cleared' });
      return;
    }

    if (!navigator.onLine || !firebaseUser) {
      showToast({
        type: 'warning',
        title: 'Internet connection required',
        description: 'Connect to the internet to permanently delete your cloud account and data.',
      });
      return;
    }
    const uid = firebaseUser.uid;
    const subcollections = [
      'jobs',
      'tasks',
      'notes',
      'reminders',
      'activity',
      'devices',
      'preferences',
      'pushSubscriptions',
    ] as const;
    try {
      for (const sub of subcollections) {
        const snap = await getDocs(
          query(collection(db, 'users', uid, sub), where('uid', '==', uid))
        );
        for (let i = 0; i < snap.docs.length; i += 400) {
          const batch = writeBatch(db);
          snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
      await deleteDoc(doc(db, 'users', uid));
      await deleteWorkspaceSnapshot(uid);
      setStoredSessionUser(null);
      setSessionUser(null);
      await firebaseSignOut(auth);
      showToast({ type: 'info', title: 'Account data deleted' });
    } catch (err) {
      console.error('Account deletion error:', err);
      showToast({
        type: 'error',
        title: 'Could not delete account data',
        description: 'Please check your connection and try again.',
      });
    }
  }, [activeUid, isLocalOfflineSession, firebaseUser, showToast]);

  const handleNavigateFromNotification = useCallback(
    (view: AppView, jobId?: string | null) => {
      setActiveView(view);
      setSelectedJobId(view === 'jobs' && jobId ? jobId : null);
    },
    []
  );

  const notifications = useReminderNotifications(
    reminders,
    preferences,
    Boolean(activeUser && (profile?.onboardingComplete || isLocalOfflineSession)),
    activeUid,
    handleAdvanceRecurring,
    handleSWReminderAction,
    handleNavigateFromNotification
  );

  const needsOnboarding = Boolean(
    activeUser &&
      !isLocalOfflineSession &&
      Boolean(firebaseUser) &&
      isOnline &&
      profileLoaded &&
      !profile?.onboardingComplete
  );

  const value: TemPadContextValue = {
    user: activeUser,
    isLocalOfflineSession,
    needsCloudSignIn,
    authLoading,
    authError,
    dataLoading,
    profile,
    needsOnboarding,
    preferences,
    resolvedTheme,
    isOnline,
    syncStatus,
    hasPendingSync,
    syncErrorMessage,
    retrySync,
    lastSyncedAt,
    jobs,
    tasks,
    notes,
    reminders,
    activity,
    devices,
    currentDeviceId: deviceInfo.deviceId,
    activeView,
    setActiveView,
    selectedJobId,
    setSelectedJobId,
    globalSearch,
    setGlobalSearch,
    toasts,
    showToast,
    dismissToast,
    signInWithGoogle,
    switchGoogleAccount,
    enterOfflineWorkspace,
    signOut,
    saveOnboardingProfile,
    updateProfile,
    updatePreferences,
    createJob,
    updateJob,
    deleteJob,
    duplicateJob,
    createTask,
    updateTask,
    deleteTask,
    convertTaskToJob,
    createNote,
    updateNote,
    deleteNote,
    convertNoteToJob,
    createReminder,
    updateReminder,
    deleteReminder,
    snoozeReminder,
    completeReminder,
    revokeDevice,
    exportBackupJSON,
    importBackupJSON,
    clearLocalCache,
    deleteAccountAndData,
    notifications,
  };

  return <TemPadContext.Provider value={value}>{children}</TemPadContext.Provider>;
};

export function useTemPad() {
  const ctx = useContext(TemPadContext);
  if (!ctx) throw new Error('useTemPad must be used inside TemPadProvider');
  return ctx;
}
