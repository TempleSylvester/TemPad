import {
  CURRENCIES,
  type CurrencyCode,
  type DateFormatOption,
  type JobPriority,
  type TimeFormatOption,
} from '../types/tempad';

export function generateId(prefix = 'tp'): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

export function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function getTimeGreeting(name?: string): string {
  const hour = new Date().getHours();
  const base =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const cleanName = name?.trim();
  return cleanName ? `${base}, ${cleanName}.` : `${base}.`;
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'NGN'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];
  try {
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: safeAmount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(safeAmount);
    return `${meta.symbol}${formatted}`;
  } catch {
    return `${meta.symbol}${safeAmount.toFixed(0)}`;
  }
}

export function formatDateValue(
  value: string | number | Date | null | undefined,
  dateFormat: DateFormatOption = 'DD/MM/YYYY'
): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  if (dateFormat === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
  if (dateFormat === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

export function formatTimeValue(
  value: string | number | Date | null | undefined,
  timeFormat: TimeFormatOption = '12h'
): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';

  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });
}

export function formatDateTimeValue(
  value: string | number | Date | null | undefined,
  dateFormat: DateFormatOption = 'DD/MM/YYYY',
  timeFormat: TimeFormatOption = '12h'
): string {
  if (!value) return '';
  const datePart = formatDateValue(value, dateFormat);
  const timePart = formatTimeValue(value, timeFormat);
  return timePart ? `${datePart} · ${timePart}` : datePart;
}

export function getDeadlineIndicator(
  deadlineStr: string,
  isCompleted = false
): { label: string; tone: 'muted' | 'success' | 'warning' | 'danger' } | null {
  if (isCompleted) {
    return { label: 'Completed', tone: 'success' };
  }
  if (!deadlineStr) return null;

  const now = new Date();
  const target = deadlineStr.includes('T')
    ? new Date(deadlineStr)
    : new Date(`${deadlineStr}T23:59:59`);

  if (Number.isNaN(target.getTime())) return null;

  const diffMs = target.getTime() - now.getTime();
  if (diffMs < 0) {
    return { label: 'Overdue', tone: 'danger' };
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / (1000 * 60 * 60 * 24));

  const hoursDiff = Math.ceil(diffMs / (1000 * 60 * 60));
  if (dayDiff === 0) {
    if (hoursDiff <= 6 && deadlineStr.includes('T')) {
      return {
        label: hoursDiff <= 1 ? 'Due in 1 hour' : `Due in ${hoursDiff} hours`,
        tone: 'warning',
      };
    }
    return { label: 'Due today', tone: 'warning' };
  }
  if (dayDiff === 1) {
    return { label: 'Due tomorrow', tone: 'warning' };
  }
  if (dayDiff <= 7) {
    return { label: `Due in ${dayDiff} days`, tone: 'muted' };
  }
  return { label: `Due ${formatDateValue(target)}`, tone: 'muted' };
}

export function priorityRank(priority: JobPriority): number {
  switch (priority) {
    case 'Urgent':
      return 4;
    case 'High':
      return 3;
    case 'Normal':
      return 2;
    case 'Low':
      return 1;
    default:
      return 0;
  }
}

export function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
    if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  }
  return 0;
}

export function getDeviceInfo(): {
  deviceId: string;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
} {
  let deviceId = '';
  try {
    deviceId = localStorage.getItem('tempad_device_id') || '';
    if (!deviceId || !/^[a-zA-Z0-9_\-]+$/.test(deviceId)) {
      deviceId = generateId('dev');
      localStorage.setItem('tempad_device_id', deviceId);
    }
  } catch {
    deviceId = 'dev_browser';
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let os = 'Unknown OS';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const isMobile = /Android|iPhone|iPod|Mobile/i.test(ua);
  const isTablet = /iPad|Tablet/i.test(ua);
  const deviceType = isTablet ? 'Tablet' : isMobile ? 'Mobile Phone' : 'Desktop / Laptop';
  const deviceName = `${os} · ${browser}`;

  return { deviceId, deviceName, deviceType, browser, os };
}

export function isValidDocId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(id);
}

export function sanitizeHttpUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const cleaned = url.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return '';

  // Reject any explicit scheme other than http:// or https://
  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
    return '';
  }

  const candidate = schemeMatch ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.username || parsed.password) {
      return '';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      // Allow localhost for local development links only
      if (parsed.hostname !== 'localhost') return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeUrl(url: unknown): string {
  return sanitizeHttpUrl(url);
}

export const SAFE_RASTER_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function sanitizeImageDataUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 250000) return '';
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function sanitizePhoneHref(phone: unknown): string {
  if (typeof phone !== 'string') return '';
  const cleaned = phone.replace(/[^\d+]/g, '');
  const normalized = cleaned.startsWith('+')
    ? `+${cleaned.slice(1).replace(/\+/g, '')}`
    : cleaned.replace(/\+/g, '');
  const digitsOnly = normalized.replace(/\D/g, '');
  if (digitsOnly.length < 3 || digitsOnly.length > 20) return '';
  return `tel:${normalized}`;
}

export function sanitizeEmailHref(email: unknown): string {
  if (typeof email !== 'string') return '';
  const trimmed = email.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed || trimmed.length > 160) return '';
  if (!/^[^\s@?&#<>]+@[^\s@?&#<>]+\.[^\s@?&#<>]+$/.test(trimmed)) return '';
  return `mailto:${trimmed}`;
}

export function formatWhatsAppLink(phoneOrHandle: unknown): string {
  if (typeof phoneOrHandle !== 'string') return '';
  const digits = phoneOrHandle.replace(/[^\d+]/g, '').replace(/\+/g, '');
  if (digits.length < 5 || digits.length > 20) return '';
  return `https://wa.me/${digits}`;
}

export function safeParseJson<T = unknown>(jsonText: string): T {
  return JSON.parse(jsonText, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  }) as T;
}

