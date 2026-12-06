import type {
  ActivityEntry,
  ConnectedDevice,
  Job,
  QuickTask,
  Reminder,
  StickyNote,
  UserPreferences,
  UserProfile,
} from '../types/tempad';

export type SyncCollection =
  | 'profile'
  | 'preferences'
  | 'jobs'
  | 'tasks'
  | 'notes'
  | 'reminders'
  | 'activity'
  | 'devices';

export type SyncOpKind = 'create' | 'update' | 'delete';

export interface PendingSyncOp {
  key: string; // `${collection}:${docId}`
  collection: SyncCollection;
  docId: string;
  kind: SyncOpKind;
  patch?: Record<string, unknown>;
  updatedAt: number;
}

export interface OfflineSessionUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  isLocalOnly?: boolean;
}

export interface WorkspaceSnapshot {
  profile: UserProfile | null;
  preferences: UserPreferences | null;
  jobs: Job[];
  tasks: QuickTask[];
  notes: StickyNote[];
  reminders: Reminder[];
  activity: ActivityEntry[];
  devices: ConnectedDevice[];
  pendingOps: PendingSyncOp[];
  lastSyncedAt: number | null;
}

const DB_NAME = 'tempad_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';
const LAST_USER_KEY = 'tempad_last_session_user';
const EXPLICIT_SIGNOUT_KEY = 'tempad_explicit_signout';
const FALLBACK_PREFIX = 'tempad_ws_fallback_';

export const LOCAL_OFFLINE_UID = 'local_offline';

export function getExplicitSignOut(): boolean {
  try {
    return localStorage.getItem(EXPLICIT_SIGNOUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setExplicitSignOut(signedOut: boolean): void {
  try {
    if (signedOut) {
      localStorage.setItem(EXPLICIT_SIGNOUT_KEY, '1');
    } else {
      localStorage.removeItem(EXPLICIT_SIGNOUT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function emptyWorkspace(): WorkspaceSnapshot {
  return {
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
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export function getStoredSessionUser(): OfflineSessionUser | null {
  try {
    const raw = localStorage.getItem(LAST_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineSessionUser>;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : 'Creator',
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : '',
      isLocalOnly: Boolean(parsed.isLocalOnly),
    };
  } catch {
    return null;
  }
}

export function setStoredSessionUser(user: OfflineSessionUser | null): void {
  try {
    if (!user) {
      localStorage.removeItem(LAST_USER_KEY);
    } else {
      localStorage.setItem(LAST_USER_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export async function loadWorkspaceSnapshot(uid: string): Promise<WorkspaceSnapshot> {
  if (!uid) return emptyWorkspace();
  try {
    const db = await openDB();
    const result = await new Promise<WorkspaceSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(uid);
      req.onsuccess = () => resolve((req.result as WorkspaceSnapshot | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    if (result) {
      return {
        ...emptyWorkspace(),
        ...result,
        jobs: Array.isArray(result.jobs) ? result.jobs : [],
        tasks: Array.isArray(result.tasks) ? result.tasks : [],
        notes: Array.isArray(result.notes) ? result.notes : [],
        reminders: Array.isArray(result.reminders) ? result.reminders : [],
        activity: Array.isArray(result.activity) ? result.activity : [],
        devices: Array.isArray(result.devices) ? result.devices : [],
        pendingOps: Array.isArray(result.pendingOps) ? result.pendingOps : [],
      };
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(`${FALLBACK_PREFIX}${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
      return {
        ...emptyWorkspace(),
        ...parsed,
        jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
        devices: Array.isArray(parsed.devices) ? parsed.devices : [],
        pendingOps: Array.isArray(parsed.pendingOps) ? parsed.pendingOps : [],
      };
    }
  } catch {
    // Ignore parse errors
  }

  return emptyWorkspace();
}

export async function saveWorkspaceSnapshot(uid: string, snapshot: WorkspaceSnapshot): Promise<void> {
  if (!uid) return;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(snapshot, uid);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Best-effort fallback to localStorage if IndexedDB fails
    try {
      localStorage.setItem(`${FALLBACK_PREFIX}${uid}`, JSON.stringify(snapshot));
    } catch {
      // Ignore quota exceeded on fallback
    }
  }
}

export async function deleteWorkspaceSnapshot(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(uid);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(`${FALLBACK_PREFIX}${uid}`);
  } catch {
    // Ignore
  }
}

export function enqueueSyncOp(
  queue: PendingSyncOp[],
  next: Omit<PendingSyncOp, 'key' | 'updatedAt'>
): PendingSyncOp[] {
  const key = `${next.collection}:${next.docId}`;
  const existingIdx = queue.findIndex((op) => op.key === key);
  const now = Date.now();

  if (existingIdx === -1) {
    return [...queue, { ...next, key, updatedAt: now }];
  }

  const existing = queue[existingIdx];
  const updatedQueue = [...queue];

  if (next.kind === 'delete') {
    if (existing.kind === 'create') {
      // Never reached server — just drop from outbox
      updatedQueue.splice(existingIdx, 1);
      return updatedQueue;
    }
    updatedQueue[existingIdx] = {
      key,
      collection: next.collection,
      docId: next.docId,
      kind: 'delete',
      updatedAt: now,
    };
    return updatedQueue;
  }

  if (next.kind === 'create') {
    updatedQueue[existingIdx] = {
      key,
      collection: next.collection,
      docId: next.docId,
      kind: 'create',
      updatedAt: now,
    };
    return updatedQueue;
  }

  // next.kind === 'update'
  if (existing.kind === 'create') {
    // Keep as create; latest local snapshot already contains the merged edits
    updatedQueue[existingIdx] = {
      ...existing,
      updatedAt: now,
    };
    return updatedQueue;
  }

  updatedQueue[existingIdx] = {
    key,
    collection: next.collection,
    docId: next.docId,
    kind: 'update',
    patch: { ...(existing.patch || {}), ...(next.patch || {}) },
    updatedAt: now,
  };
  return updatedQueue;
}

export interface CustomRingtoneData {
  name: string;
  dataUrl: string;
  updatedAt: number;
}

const CUSTOM_RINGTONE_KEY = '__tempad_custom_ringtone__';

export async function loadCustomRingtoneAudio(): Promise<CustomRingtoneData | null> {
  try {
    const db = await openDB();
    const res = await new Promise<CustomRingtoneData | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CUSTOM_RINGTONE_KEY);
      req.onsuccess = () => resolve((req.result as CustomRingtoneData | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    if (res && typeof res.dataUrl === 'string') return res;
  } catch {
    // Fallback below
  }
  try {
    const raw = localStorage.getItem(CUSTOM_RINGTONE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CustomRingtoneData>;
      if (parsed && typeof parsed.dataUrl === 'string' && typeof parsed.name === 'string') {
        return {
          name: parsed.name,
          dataUrl: parsed.dataUrl,
          updatedAt: Number(parsed.updatedAt) || Date.now(),
        };
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

export async function saveCustomRingtoneAudio(data: CustomRingtoneData): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(data, CUSTOM_RINGTONE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      localStorage.setItem(CUSTOM_RINGTONE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota error
    }
  }
}

export async function clearCustomRingtoneAudio(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(CUSTOM_RINGTONE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(CUSTOM_RINGTONE_KEY);
  } catch {
    // Ignore
  }
}

export interface SWSharedConfig {
  activeUid: string;
  notificationsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  firedTargets: Record<string, string>;
  updatedAt: number;
}

export interface StoredPushCredential {
  subscriptionId: string;
  pushToken: string;
  endpoint: string;
  vapidPublicKey: string;
  updatedAt: number;
}

const SW_CONFIG_KEY = '__tempad_sw_config__';
const PUSH_CRED_KEY = 'tempad_push_credential_v1';

export async function loadSWSharedConfig(): Promise<SWSharedConfig | null> {
  try {
    const db = await openDB();
    const res = await new Promise<SWSharedConfig | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SW_CONFIG_KEY);
      req.onsuccess = () => resolve((req.result as SWSharedConfig | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    return res;
  } catch {
    return null;
  }
}

export async function saveSWSharedConfig(config: SWSharedConfig): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(config, SW_CONFIG_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore if IndexedDB unavailable
  }
}

export function loadPushCredential(): StoredPushCredential | null {
  try {
    const raw = localStorage.getItem(PUSH_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPushCredential>;
    if (
      parsed &&
      typeof parsed.subscriptionId === 'string' &&
      typeof parsed.pushToken === 'string' &&
      typeof parsed.endpoint === 'string'
    ) {
      return {
        subscriptionId: parsed.subscriptionId,
        pushToken: parsed.pushToken,
        endpoint: parsed.endpoint,
        vapidPublicKey: typeof parsed.vapidPublicKey === 'string' ? parsed.vapidPublicKey : '',
        updatedAt: Number(parsed.updatedAt) || Date.now(),
      };
    }
  } catch {
    // Ignore
  }
  return null;
}

export function savePushCredential(cred: StoredPushCredential): void {
  try {
    localStorage.setItem(PUSH_CRED_KEY, JSON.stringify(cred));
  } catch {
    // Ignore
  }
}

export function clearPushCredential(): void {
  try {
    localStorage.removeItem(PUSH_CRED_KEY);
  } catch {
    // Ignore
  }
}
