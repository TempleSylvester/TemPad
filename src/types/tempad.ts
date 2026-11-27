export type ThemeMode = 'dark' | 'light' | 'system';

export type JobPriority = 'Low' | 'Normal' | 'High' | 'Urgent';

export type JobStatus = 'Not Started' | 'In Progress' | 'Awaiting Client' | 'Completed';

export type PaymentStatus = 'Not Paid' | 'Deposit Paid' | 'Partially Paid' | 'Fully Paid';

export type StickyColor = 'yellow' | 'blue' | 'green' | 'pink' | 'lavender' | 'cream';

export type NavSectionId =
  | 'overview'
  | 'jobs'
  | 'priority'
  | 'upcoming'
  | 'reminders'
  | 'notes'
  | 'tasks'
  | 'completed'
  | 'archive';

export type AppView = NavSectionId | 'settings' | 'devices' | 'help';

export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'EUR' | 'CAD' | 'AUD' | 'GHS' | 'KES' | 'ZAR';

export type DateFormatOption = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

export type TimeFormatOption = '12h' | '24h';

export type JobSortOption = 'recent' | 'deadline' | 'priority' | 'client' | 'updated';

export interface ChecklistItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  dueDate: string;
}

export interface ReferenceLink {
  id: string;
  label: string;
  url: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  description: string;
  type: string;
  sizeBytes?: number;
  previewDataUrl?: string;
}

export interface JobPayment {
  quotedAmount: number;
  agreedAmount: number;
  amountPaid: number;
  status: PaymentStatus;
  notes: string;
}

export interface Job {
  id: string;
  uid: string;
  clientName: string;
  jobTitle: string;
  description: string;
  category: string;
  priority: JobPriority;
  status: JobStatus;
  startDate: string;
  deadline: string;
  reminderAt: string;
  clientPhone: string;
  clientEmail: string;
  whatsapp: string;
  notes: string;
  pinned: boolean;
  archived: boolean;
  checklist: ChecklistItem[];
  referenceLinks: ReferenceLink[];
  attachments: AttachmentMeta[];
  payment: JobPayment;
  completedAt?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface QuickTask {
  id: string;
  uid: string;
  title: string;
  category: string;
  priority: JobPriority;
  completed: boolean;
  deadline: string;
  reminderAt: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface StickyNote {
  id: string;
  uid: string;
  title: string;
  content: string;
  color: StickyColor;
  pinned: boolean;
  archived: boolean;
  completed: boolean;
  reminderAt: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface Reminder {
  id: string;
  uid: string;
  title: string;
  description: string;
  type: string;
  jobId: string;
  jobName: string;
  triggerAt: string;
  repeatIntervalMinutes: number;
  repeatEnabled: boolean;
  snoozedUntil: string;
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ActivityEntry {
  id: string;
  uid: string;
  jobId: string;
  jobName: string;
  action: string;
  detail: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface ConnectedDevice {
  id: string;
  uid: string;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  revoked: boolean;
  lastSyncAt?: unknown;
  lastSyncAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  onboardingComplete: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPreferences {
  uid: string;
  theme: ThemeMode;
  currency: CurrencyCode;
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
  defaultJobView: 'list' | 'grid';
  defaultSort: JobSortOption;
  navOrder: NavSectionId[];
  hiddenNavItems: NavSectionId[];
  installPromptDismissed: boolean;
  installPromptDisabled: boolean;
  defaultSnoozeMinutes: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  backupReminderDays: number;
  lastBackupAt?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const JOB_CATEGORIES = [
  'Logo Design',
  'Brand Identity',
  'Flyer Design',
  'Social Media Design',
  'Website Design',
  'UI/UX',
  'Printing',
  'Photo Editing',
  'Motion Graphics',
  'Video Editing',
  'Other',
] as const;

export const TASK_CATEGORIES = [
  'Portfolio',
  'Client Follow-up',
  'Admin & Billing',
  'Research',
  'Social & Publishing',
  'Personal',
  'Other',
] as const;

export const JOB_PRIORITIES: JobPriority[] = ['Low', 'Normal', 'High', 'Urgent'];

export const JOB_STATUSES: JobStatus[] = [
  'Not Started',
  'In Progress',
  'Awaiting Client',
  'Completed',
];

export const PAYMENT_STATUSES: PaymentStatus[] = [
  'Not Paid',
  'Deposit Paid',
  'Partially Paid',
  'Fully Paid',
];

export const REMINDER_TYPES = [
  'Starting a project',
  'Meeting a deadline',
  'Following up with a client',
  'Collecting payment',
  'Sending a design',
  'Making revisions',
  'Completing a task',
  'Custom activity',
] as const;

export const REPEAT_INTERVALS = [
  { label: 'Do not repeat', minutes: 0 },
  { label: 'Every 30 minutes', minutes: 30 },
  { label: 'Every 1 hour', minutes: 60 },
  { label: 'Every 2 hours', minutes: 120 },
  { label: 'Every 3 hours', minutes: 180 },
  { label: 'Every 6 hours', minutes: 360 },
] as const;

export const SNOOZE_OPTIONS = [
  { label: '10 minutes', minutes: 10 },
  { label: '30 minutes', minutes: 30 },
  { label: '1 hour', minutes: 60 },
  { label: '3 hours', minutes: 180 },
  { label: 'Tomorrow morning', minutes: -1 },
] as const;

export const CURRENCIES: { code: CurrencyCode; symbol: string; name: string }[] = [
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GHS', symbol: '₵', name: 'Ghanaian Cedi' },
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling' },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand' },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
];

export const DEFAULT_NAV_ORDER: NavSectionId[] = [
  'overview',
  'jobs',
  'priority',
  'upcoming',
  'reminders',
  'notes',
  'tasks',
  'completed',
  'archive',
];

export const NAV_LABELS: Record<NavSectionId, string> = {
  overview: 'Overview',
  jobs: 'My Jobs',
  priority: 'Priority',
  upcoming: 'Upcoming',
  reminders: 'Reminders',
  notes: 'Sticky Notes',
  tasks: 'Quick Tasks',
  completed: 'Completed',
  archive: 'Archive',
};

export const STICKY_COLOR_STYLES: Record<
  StickyColor,
  { label: string; bg: string; border: string; swatch: string }
> = {
  yellow: {
    label: 'Pastel Yellow',
    bg: 'bg-[#FEF9C3] dark:bg-[#2E2A14]',
    border: 'border-[#FDE047]/60 dark:border-[#6B5E1E]',
    swatch: '#FDE047',
  },
  blue: {
    label: 'Soft Blue',
    bg: 'bg-[#DBEAFE] dark:bg-[#152334]',
    border: 'border-[#93C5FD]/60 dark:border-[#294B70]',
    swatch: '#93C5FD',
  },
  green: {
    label: 'Soft Green',
    bg: 'bg-[#DCFCE7] dark:bg-[#14291C]',
    border: 'border-[#86EFAC]/60 dark:border-[#245938]',
    swatch: '#86EFAC',
  },
  pink: {
    label: 'Light Pink',
    bg: 'bg-[#FCE7F3] dark:bg-[#2F1826]',
    border: 'border-[#F9A8D4]/60 dark:border-[#6A2D4F]',
    swatch: '#F9A8D4',
  },
  lavender: {
    label: 'Lavender',
    bg: 'bg-[#EDE9FE] dark:bg-[#231D38]',
    border: 'border-[#C4B5FD]/60 dark:border-[#493D75]',
    swatch: '#C4B5FD',
  },
  cream: {
    label: 'Cream',
    bg: 'bg-[#FEF3C7]/75 dark:bg-[#27231A]',
    border: 'border-[#FCD34D]/50 dark:border-[#594E34]',
    swatch: '#FDE68A',
  },
};

export const EXAMPLE_BRANDING_CHECKLIST = [
  'Research',
  'Moodboard',
  'Logo concepts',
  'Logo refinement',
  'Colour selection',
  'Typography',
  'Mockups',
  'Presentation',
  'Client approval',
  'Final delivery',
];

export const DEFAULT_PREFERENCES: Omit<UserPreferences, 'uid' | 'createdAt' | 'updatedAt'> = {
  theme: 'dark',
  currency: 'NGN',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
  defaultJobView: 'list',
  defaultSort: 'recent',
  navOrder: [...DEFAULT_NAV_ORDER],
  hiddenNavItems: [],
  installPromptDismissed: false,
  installPromptDisabled: false,
  defaultSnoozeMinutes: 30,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  backupReminderDays: 14,
  lastBackupAt: null,
};

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
