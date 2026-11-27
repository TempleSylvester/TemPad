import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase/config';
import {
  CURRENCIES,
  DEFAULT_NAV_ORDER,
  DEFAULT_PREFERENCES,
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
  generateId,
  getDeviceInfo,
  isValidDocId,
  safeParseJson,
  sanitizeHttpUrl,
  sanitizeImageDataUrl,
  toTimestampMs,
} from '../utils/formatters';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { getInitialLocalTheme, useThemeEffect } from '../hooks/useTheme';
import { useReminderNotifications, type LocalNotificationSettings } from '../hooks/useNotifications';

export type SyncStatus = 'online-synced' | 'syncing' | 'offline' | 'error';

const ALLOWED_STICKY_COLORS: StickyColor[] = ['yellow', 'blue', 'green', 'pink', 'lavender', 'cream'];
const ALLOWED_THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const ALLOWED_DATE_FORMATS: DateFormatOption[] = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];
const ALLOWED_TIME_FORMATS: TimeFormatOption[] = ['12h', '24h'];
const ALLOWED_JOB_VIEWS: ('list' | 'grid')[] = ['list', 'grid'];
const ALLOWED_SORTS: JobSortOption[] = ['recent', 'deadline', 'priority', 'client', 'updated'];
const ALLOWED_CURRENCIES = new Set<CurrencyCode>(CURRENCIES.map((c) => c.code));
const ALLOWED_NAV_IDS = new Set<NavSectionId>(DEFAULT_NAV_ORDER);
const MAX_BACKUP_TEXT_CHARS = 5 * 1024 * 1024;
const MAX_IMPORT_ITEMS_PER_COLLECTION = 500;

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

function sanitizeChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 100)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: isValidDocId(item.id) ? item.id : generateId('chk'),
      title: clampString(item.title, 160) || 'Subtask',
      description: clampString(item.description, 300),
      completed: Boolean(item.completed),
      dueDate: clampString(item.dueDate, 40),
    }));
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
  return results;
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
  return results;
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

interface TemPadContextValue {
  user: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  profile: UserProfile | null;
  needsOnboarding: boolean;
  preferences: UserPreferences;
  resolvedTheme: 'dark' | 'light';
  isOnline: boolean;
  syncStatus: SyncStatus;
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
  signInWithGoogle: () => Promise<void>;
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
  completeReminder: (reminder: Reminder) => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
  exportBackupJSON: () => Promise<void>;
  importBackupJSON: (jsonText: string, mode: 'merge' | 'replace') => Promise<{ importedCount: number }>;
  clearLocalCache: () => Promise<void>;
  deleteAccountAndData: () => Promise<void>;
  notifications: {
    localSettings: LocalNotificationSettings;
    updateLocalSettings: (patch: Partial<LocalNotificationSettings>) => void;
    permission: NotificationPermission;
    requestPermission: () => Promise<NotificationPermission>;
    activeAlerts: Reminder[];
    dismissAlert: (id: string) => void;
    isSupported: boolean;
  };
}

const TemPadContext = createContext<TemPadContextValue | null>(null);

export const TemPadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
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

  const [hasPendingWrites, setHasPendingWrites] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [activeView, setActiveView] = useState<AppView>('jobs');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const isOnline = useOnlineStatus();
  const resolvedTheme = useThemeEffect(preferences.theme);
  const deviceInfo = useMemo(() => getDeviceInfo(), []);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
      if (!firebaseUser) {
        setProfile(null);
        setProfileLoaded(false);
        setJobs([]);
        setTasks([]);
        setNotes([]);
        setReminders([]);
        setActivity([]);
        setDevices([]);
        setSelectedJobId(null);
      }
    });
    return unsub;
  }, []);

  // Register / heartbeat current device once profile exists
  useEffect(() => {
    if (!user || !profile?.onboardingComplete) return;
    const deviceRef = doc(db, 'users', user.uid, 'devices', deviceInfo.deviceId);
    const syncDevice = async () => {
      try {
        const existingSnap = await getDocs(
          query(collection(db, 'users', user.uid, 'devices'), where('uid', '==', user.uid))
        );
        const alreadyExists = existingSnap.docs.some((d) => d.id === deviceInfo.deviceId);
        if (alreadyExists) {
          await updateDoc(deviceRef, {
            deviceName: clampString(deviceInfo.deviceName, 120),
            deviceType: clampString(deviceInfo.deviceType, 60),
            browser: clampString(deviceInfo.browser, 80),
            os: clampString(deviceInfo.os, 80),
            revoked: false,
            lastSyncAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(deviceRef, {
            id: deviceInfo.deviceId,
            uid: user.uid,
            deviceName: clampString(deviceInfo.deviceName, 120),
            deviceType: clampString(deviceInfo.deviceType, 60),
            browser: clampString(deviceInfo.browser, 80),
            os: clampString(deviceInfo.os, 80),
            revoked: false,
            lastSyncAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // non-fatal when offline
      }
    };
    syncDevice();
  }, [user, profile?.onboardingComplete, deviceInfo]);

  // Real-time Firestore listeners scoped strictly to authenticated UID
  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    setDataLoading(true);
    setSyncError(false);

    const profilePath = `users/${uid}`;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        setProfileLoaded(true);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
        } else {
          setProfile(null);
        }
        if (!snap.metadata.fromCache) {
          setLastSyncedAt(Date.now());
        }
        setDataLoading(false);
      },
      (err) => {
        setSyncError(true);
        setDataLoading(false);
        handleFirestoreError(err, OperationType.GET, profilePath);
      }
    );

    const prefPath = `users/${uid}/preferences/main`;
    const unsubPrefs = onSnapshot(
      doc(db, 'users', uid, 'preferences', 'main'),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserPreferences;
          setPreferences({
            ...DEFAULT_PREFERENCES,
            ...data,
            navOrder:
              Array.isArray(data.navOrder) && data.navOrder.length > 0
                ? data.navOrder
                : [...DEFAULT_NAV_ORDER],
            hiddenNavItems: Array.isArray(data.hiddenNavItems) ? data.hiddenNavItems : [],
          });
        }
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.GET, prefPath);
      }
    );

    const jobsPath = `users/${uid}/jobs`;
    const unsubJobs = onSnapshot(
      query(collection(db, 'users', uid, 'jobs'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        setHasPendingWrites(snap.metadata.hasPendingWrites);
        if (!snap.metadata.fromCache) setLastSyncedAt(Date.now());
        const list: Job[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as Job;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        setJobs(list);
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.LIST, jobsPath);
      }
    );

    const tasksPath = `users/${uid}/tasks`;
    const unsubTasks = onSnapshot(
      query(collection(db, 'users', uid, 'tasks'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        const list: QuickTask[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as QuickTask;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        setTasks(list);
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.LIST, tasksPath);
      }
    );

    const notesPath = `users/${uid}/notes`;
    const unsubNotes = onSnapshot(
      query(collection(db, 'users', uid, 'notes'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        const list: StickyNote[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as StickyNote;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        setNotes(list);
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.LIST, notesPath);
      }
    );

    const remindersPath = `users/${uid}/reminders`;
    const unsubReminders = onSnapshot(
      query(collection(db, 'users', uid, 'reminders'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        const list: Reminder[] = snap.docs.map((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as Reminder;
          return {
            ...raw,
            id: d.id,
            createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            updatedAtMs: toTimestampMs(raw.updatedAt) || Date.now(),
          };
        });
        setReminders(list);
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.LIST, remindersPath);
      }
    );

    const activityPath = `users/${uid}/activity`;
    const unsubActivity = onSnapshot(
      query(collection(db, 'users', uid, 'activity'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        const list: ActivityEntry[] = snap.docs
          .map((d) => {
            const raw = d.data({ serverTimestamps: 'estimate' }) as ActivityEntry;
            return {
              ...raw,
              id: d.id,
              createdAtMs: toTimestampMs(raw.createdAt) || Date.now(),
            };
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setActivity(list);
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.LIST, activityPath);
      }
    );

    const devicesPath = `users/${uid}/devices`;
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
      },
      (err) => {
        setSyncError(true);
        handleFirestoreError(err, OperationType.LIST, devicesPath);
      }
    );

    return () => {
      unsubProfile();
      unsubPrefs();
      unsubJobs();
      unsubTasks();
      unsubNotes();
      unsubReminders();
      unsubActivity();
      unsubDevices();
    };
  }, [user]);

  const syncStatus: SyncStatus = useMemo(() => {
    if (syncError) return 'error';
    if (!isOnline) return 'offline';
    if (hasPendingWrites) return 'syncing';
    return 'online-synced';
  }, [syncError, isOnline, hasPendingWrites]);

  const logActivity = useCallback(
    async (jobId: string, jobName: string, action: string, detail: string) => {
      if (!user) return;
      const id = generateId('act');
      const path = `users/${user.uid}/activity/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'activity', id), {
          id,
          uid: user.uid,
          jobId: clampString(jobId, 128),
          jobName: clampString(jobName, 160),
          action: clampString(action, 80) || 'Updated',
          detail: clampString(detail, 300),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Google sign-in failed',
        description: err instanceof Error ? err.message : 'Could not complete sign-in.',
      });
      throw err;
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    showToast({ type: 'info', title: 'Signed out of TemPad' });
  }, [showToast]);

  const saveOnboardingProfile = useCallback(
    async (displayName: string, photoURL?: string) => {
      if (!user) return;
      const cleanName = clampString(displayName, 100) || 'Creator';
      const rawPhoto = photoURL !== undefined ? photoURL : user.photoURL || '';
      const cleanPhoto = clampString(sanitizeHttpUrl(rawPhoto), 1000);
      const userPath = `users/${user.uid}`;
      const prefPath = `users/${user.uid}/preferences/main`;

      try {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          email: clampString(user.email || '', 200),
          displayName: cleanName,
          photoURL: cleanPhoto,
          onboardingComplete: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(doc(db, 'users', user.uid, 'preferences', 'main'), {
          uid: user.uid,
          ...DEFAULT_PREFERENCES,
          theme: getInitialLocalTheme(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        showToast({ type: 'success', title: `Welcome to TemPad, ${cleanName}` });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${userPath} | ${prefPath}`);
      }
    },
    [user, showToast]
  );

  const updateProfile = useCallback(
    async (patch: { displayName?: string; photoURL?: string }) => {
      if (!user || !profile) return;
      const path = `users/${user.uid}`;
      try {
        const nextPhoto =
          patch.photoURL !== undefined
            ? patch.photoURL.trim()
              ? clampString(sanitizeHttpUrl(patch.photoURL), 1000)
              : ''
            : sanitizeHttpUrl(profile.photoURL);
        await updateDoc(doc(db, 'users', user.uid), {
          displayName:
            patch.displayName !== undefined
              ? clampString(patch.displayName, 100) || profile.displayName
              : profile.displayName,
          photoURL: nextPhoto,
          updatedAt: serverTimestamp(),
        });
        showToast({ type: 'success', title: 'Profile updated' });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, profile, showToast]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'>>) => {
      const cleanPatch = sanitizePreferencesPatch(patch);
      if (Object.keys(cleanPatch).length === 0) return;

      // Always apply locally immediately so theme/UI responds instantaneously
      setPreferences((prev) => ({ ...prev, ...cleanPatch }));
      if (!user) return;

      const path = `users/${user.uid}/preferences/main`;
      try {
        const ref = doc(db, 'users', user.uid, 'preferences', 'main');
        const nextPrefs = {
          ...preferences,
          ...cleanPatch,
          uid: user.uid,
        };
        if (preferences.createdAt) {
          await updateDoc(ref, {
            ...cleanPatch,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ...DEFAULT_PREFERENCES,
            ...nextPrefs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, preferences]
  );

  const createReminder = useCallback(
    async (input: Partial<Reminder> & { title: string; triggerAt: string }) => {
      if (!user) return '';
      const id = input.id && /^[a-zA-Z0-9_\-]+$/.test(input.id) ? input.id : generateId('rem');
      const path = `users/${user.uid}/reminders/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'reminders', id), {
          id,
          uid: user.uid,
          title: clampString(input.title, 200) || 'Reminder',
          description: clampString(input.description || '', 1000),
          type: clampString(input.type || 'Custom activity', 60),
          jobId: clampString(input.jobId || '', 128),
          jobName: clampString(input.jobName || '', 160),
          triggerAt: clampString(input.triggerAt, 50),
          repeatIntervalMinutes: Number(input.repeatIntervalMinutes) || 0,
          repeatEnabled: Boolean(input.repeatEnabled && (Number(input.repeatIntervalMinutes) || 0) > 0),
          snoozedUntil: clampString(input.snoozedUntil || '', 50),
          completed: Boolean(input.completed),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const createJob = useCallback(
    async (input: Partial<Job> & { clientName: string }) => {
      if (!user) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('job');
      const path = `users/${user.uid}/jobs/${id}`;
      const status = sanitizeJobStatus(input.status);
      const priority = sanitizePriority(input.priority);
      const safeJobIdForReminder = isValidDocId(id) ? id : '';

      const payload = {
        id,
        uid: user.uid,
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'users', user.uid, 'jobs', id), payload);
        await logActivity(id, payload.clientName, 'Job created', `Created ${payload.clientName}${payload.jobTitle ? ` — ${payload.jobTitle}` : ''}`);
        if (payload.reminderAt) {
          await createReminder({
            title: `Follow up: ${payload.clientName}`,
            description: payload.jobTitle || 'Scheduled job reminder',
            type: 'Starting a project',
            jobId: safeJobIdForReminder,
            jobName: payload.clientName,
            triggerAt: payload.reminderAt,
          });
        }
        showToast({ type: 'success', title: `Added "${payload.clientName}"` });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, logActivity, createReminder, showToast]
  );

  const updateJob = useCallback(
    async (
      jobId: string,
      patch: Partial<Job>,
      activityDetail?: { action: string; detail: string }
    ) => {
      if (!user || !isValidDocId(jobId)) return;
      const existingJob = jobs.find((j) => j.id === jobId);
      const path = `users/${user.uid}/jobs/${jobId}`;

      const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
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

      try {
        await updateDoc(doc(db, 'users', user.uid, 'jobs', jobId), cleanPatch);
        if (activityDetail && existingJob) {
          await logActivity(
            jobId,
            (cleanPatch.clientName as string) || existingJob.clientName,
            activityDetail.action,
            activityDetail.detail
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, jobs, logActivity]
  );

  const deleteJob = useCallback(
    async (jobId: string) => {
      if (!user || !isValidDocId(jobId)) return;
      const target = jobs.find((j) => j.id === jobId);
      const path = `users/${user.uid}/jobs/${jobId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'jobs', jobId));
        if (selectedJobId === jobId) setSelectedJobId(null);
        showToast({
          type: 'info',
          title: `Deleted "${target?.clientName || 'job'}"`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, jobs, selectedJobId, showToast]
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
      if (!user) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('tsk');
      const path = `users/${user.uid}/tasks/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'tasks', id), {
          id,
          uid: user.uid,
          title: clampString(input.title, 240) || 'Untitled Task',
          category: clampString(input.category || 'Personal', 60) || 'Personal',
          priority: sanitizePriority(input.priority),
          completed: Boolean(input.completed),
          deadline: clampString(input.deadline || '', 40),
          reminderAt: clampString(input.reminderAt || '', 40),
          notes: clampString(input.notes || '', 2000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (input.reminderAt) {
          await createReminder({
            title: clampString(input.title, 200),
            description: 'Quick task reminder',
            type: 'Completing a task',
            triggerAt: input.reminderAt,
          });
        }
        showToast({ type: 'success', title: 'Quick task added' });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, createReminder, showToast]
  );

  const updateTask = useCallback(
    async (taskId: string, patch: Partial<QuickTask>) => {
      if (!user || !isValidDocId(taskId)) return;
      const path = `users/${user.uid}/tasks/${taskId}`;
      const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.title !== undefined) cleanPatch.title = clampString(patch.title, 240) || 'Untitled Task';
      if (patch.category !== undefined) cleanPatch.category = clampString(patch.category, 60) || 'Personal';
      if (patch.priority !== undefined) cleanPatch.priority = sanitizePriority(patch.priority);
      if (patch.completed !== undefined) cleanPatch.completed = Boolean(patch.completed);
      if (patch.deadline !== undefined) cleanPatch.deadline = clampString(patch.deadline, 40);
      if (patch.reminderAt !== undefined) cleanPatch.reminderAt = clampString(patch.reminderAt, 40);
      if (patch.notes !== undefined) cleanPatch.notes = clampString(patch.notes, 2000);

      try {
        await updateDoc(doc(db, 'users', user.uid, 'tasks', taskId), cleanPatch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!user || !isValidDocId(taskId)) return;
      const path = `users/${user.uid}/tasks/${taskId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'tasks', taskId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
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
      if (!user) return '';
      const id = isValidDocId(input.id) ? input.id : generateId('nte');
      const path = `users/${user.uid}/notes/${id}`;
      const orderNum = Number(input.order);
      try {
        await setDoc(doc(db, 'users', user.uid, 'notes', id), {
          id,
          uid: user.uid,
          title: clampString(input.title || '', 160),
          content: clampString(input.content || '', 5000),
          color: sanitizeStickyColor(input.color),
          pinned: Boolean(input.pinned),
          archived: Boolean(input.archived),
          completed: Boolean(input.completed),
          reminderAt: clampString(input.reminderAt || '', 40),
          order: Number.isFinite(orderNum) ? orderNum : Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (input.reminderAt) {
          await createReminder({
            title: clampString(input.title || input.content || 'Sticky Note Reminder', 200),
            description: clampString(input.content || '', 500),
            type: 'Custom activity',
            triggerAt: input.reminderAt,
          });
        }
        showToast({ type: 'success', title: 'Sticky note saved' });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, createReminder, showToast]
  );

  const updateNote = useCallback(
    async (noteId: string, patch: Partial<StickyNote>) => {
      if (!user || !isValidDocId(noteId)) return;
      const path = `users/${user.uid}/notes/${noteId}`;
      const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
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

      try {
        await updateDoc(doc(db, 'users', user.uid, 'notes', noteId), cleanPatch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteNote = useCallback(
    async (noteId: string) => {
      if (!user || !isValidDocId(noteId)) return;
      const path = `users/${user.uid}/notes/${noteId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'notes', noteId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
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
      if (!user || !isValidDocId(reminderId)) return;
      const path = `users/${user.uid}/reminders/${reminderId}`;
      const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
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

      try {
        await updateDoc(doc(db, 'users', user.uid, 'reminders', reminderId), cleanPatch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteReminder = useCallback(
    async (reminderId: string) => {
      if (!user || !isValidDocId(reminderId)) return;
      const path = `users/${user.uid}/reminders/${reminderId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'reminders', reminderId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const snoozeReminder = useCallback(
    async (reminder: Reminder, minutes: number) => {
      let targetDate: Date;
      if (minutes === -1) {
        // Tomorrow morning 9:00 AM
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(9, 0, 0, 0);
        targetDate = tomorrow;
      } else {
        targetDate = new Date(Date.now() + minutes * 60 * 1000);
      }
      await updateReminder(reminder.id, {
        snoozedUntil: targetDate.toISOString(),
        triggerAt: targetDate.toISOString(),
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
    async (reminder: Reminder) => {
      await updateReminder(reminder.id, {
        completed: true,
        repeatEnabled: false,
      });
      showToast({ type: 'success', title: 'Reminder marked done' });
    },
    [updateReminder, showToast]
  );

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      if (!user || !isValidDocId(deviceId)) return;
      const path = `users/${user.uid}/devices/${deviceId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'devices', deviceId), {
          revoked: true,
          updatedAt: serverTimestamp(),
        });
        showToast({ type: 'info', title: 'Device session removed from list' });
        if (deviceId === deviceInfo.deviceId) {
          await firebaseSignOut(auth);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, deviceInfo.deviceId, showToast]
  );

  const exportBackupJSON = useCallback(async () => {
    if (!user) return;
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
    URL.revokeObjectURL(url);

    await updatePreferences({ lastBackupAt: new Date().toISOString() });
    showToast({ type: 'success', title: 'Backup exported', description: 'Saved JSON backup file.' });
  }, [user, profile, preferences, jobs, tasks, notes, reminders, updatePreferences, showToast]);

  const importBackupJSON = useCallback(
    async (jsonText: string, mode: 'merge' | 'replace') => {
      if (!user) throw new Error('Not authenticated');
      if (jsonText.length > MAX_BACKUP_TEXT_CHARS) {
        throw new Error('Backup file exceeds the 5 MB safety limit.');
      }

      const parsed = safeParseJson<Record<string, unknown>>(jsonText);
      if (!parsed || typeof parsed !== 'object' || parsed.app !== 'TemPad' || !Array.isArray(parsed.jobs)) {
        throw new Error('Invalid TemPad backup file format.');
      }

      if (mode === 'replace') {
        // Delete existing collections safely in chunks under Firestore's 500-op batch limit
        const collections = ['jobs', 'tasks', 'notes', 'reminders'] as const;
        for (const colName of collections) {
          const snap = await getDocs(
            query(collection(db, 'users', user.uid, colName), where('uid', '==', user.uid))
          );
          for (let i = 0; i < snap.docs.length; i += 400) {
            const batch = writeBatch(db);
            snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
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

      for (const rawJob of parsed.jobs.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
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
        for (const rawTask of parsed.tasks.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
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
        for (const rawNote of parsed.notes.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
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
        for (const rawRem of parsed.reminders.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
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
    [user, updatePreferences, createJob, createTask, createNote, createReminder, showToast]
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
    if (!user) return;
    const uid = user.uid;
    const subcollections = ['jobs', 'tasks', 'notes', 'reminders', 'activity', 'devices', 'preferences'] as const;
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
      await firebaseSignOut(auth);
      showToast({ type: 'info', title: 'Account data deleted' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }
  }, [user, showToast]);

  const notifications = useReminderNotifications(
    reminders,
    preferences,
    Boolean(user && profile?.onboardingComplete)
  );

  const needsOnboarding = Boolean(user && profileLoaded && !profile?.onboardingComplete);

  const value: TemPadContextValue = {
    user,
    authLoading,
    dataLoading,
    profile,
    needsOnboarding,
    preferences,
    resolvedTheme,
    isOnline,
    syncStatus,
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
