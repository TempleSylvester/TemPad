import { useEffect } from 'react';
import type { AppView } from '../types/tempad';

interface ViewSEOConfig {
  title: string;
  description: string;
}

const PUBLIC_SEO: ViewSEOConfig = {
  title: 'TemPad – Client & Project Workspace for Creatives',
  description:
    'Manage clients, creative projects, task checklists, deadlines, reminders, sticky notes, and payments in one offline-ready workspace with TemPad.',
};

const VIEW_SEO: Record<AppView, ViewSEOConfig> = {
  overview: {
    title: 'Workspace Overview – TemPad',
    description:
      'Review active client projects, priority tasks, upcoming deadlines, and payment balances across your TemPad workspace.',
  },
  jobs: {
    title: 'My Jobs & Clients – TemPad',
    description:
      'Track active creative client jobs, project checklists, deadlines, reference links, and payment milestones in TemPad.',
  },
  priority: {
    title: 'Priority Queue – TemPad',
    description:
      'Focus on urgent and high-priority client projects and time-sensitive deliverables in your TemPad workspace.',
  },
  upcoming: {
    title: 'Upcoming Deadlines – TemPad',
    description:
      'View upcoming project due dates and scheduled deliverables chronologically in TemPad.',
  },
  reminders: {
    title: 'Smart Reminders – TemPad',
    description:
      'Manage project follow-ups, client check-ins, payment reminders, and snooze schedules in TemPad.',
  },
  notes: {
    title: 'Sticky Notes – TemPad',
    description:
      'Capture creative briefs, client feedback, color codes, and quick ideas on color-coded sticky notes in TemPad.',
  },
  tasks: {
    title: 'Quick Tasks – TemPad',
    description:
      'Organize lightweight daily tasks and convert standalone items into full client projects anytime.',
  },
  completed: {
    title: 'Completed Projects – TemPad',
    description:
      'Review finished client deliverables and completed creative projects in your TemPad history.',
  },
  archive: {
    title: 'Archived Jobs – TemPad',
    description:
      'Browse and restore archived client jobs and past creative projects in TemPad.',
  },
  settings: {
    title: 'Workspace Settings & Backups – TemPad',
    description:
      'Customize themes, currency, notifications, desktop or mobile installation, and JSON backups in TemPad.',
  },
  devices: {
    title: 'Connected Devices – TemPad',
    description:
      'View and manage browsers and devices synced to your personal TemPad cloud workspace.',
  },
  help: {
    title: 'Help & About TemPad – Client & Project Workspace',
    description:
      'Learn how TemPad organizes creative client projects, offline sync, PWA installation, and private Google account isolation.',
  },
};

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

const OFFICIAL_APP_ORIGIN = 'https://tem-pad.vercel.app';

export function useSEO(options: {
  isAuthenticated: boolean;
  activeView: AppView;
  hasSelectedJob: boolean;
}) {
  const { isAuthenticated, activeView, hasSelectedJob } = options;

  useEffect(() => {
    const basePath = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    const canonicalPath =
      basePath !== '/' && window.location.pathname.startsWith(basePath)
        ? `/${window.location.pathname.slice(basePath.length)}`
        : window.location.pathname;
    const canonicalUrl = `${OFFICIAL_APP_ORIGIN}${canonicalPath}`;
    const ogImageUrl = `${OFFICIAL_APP_ORIGIN}/og-image.png`;

    const meta: ViewSEOConfig = !isAuthenticated
      ? PUBLIC_SEO
      : hasSelectedJob
        ? {
            title: 'Project Workspace – TemPad',
            description:
              'Manage project checklists, client contact shortcuts, notes, attachments, and payments in TemPad.',
          }
        : VIEW_SEO[activeView] || PUBLIC_SEO;

    document.title = meta.title;
    upsertLink('canonical', canonicalUrl);
    upsertMeta('name', 'description', meta.description);
    upsertMeta(
      'name',
      'robots',
      isAuthenticated
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    );

    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:title', meta.title);
    upsertMeta('property', 'og:description', meta.description);
    upsertMeta('property', 'og:image', ogImageUrl);

    upsertMeta('name', 'twitter:title', meta.title);
    upsertMeta('name', 'twitter:description', meta.description);
    upsertMeta('name', 'twitter:image', ogImageUrl);
  }, [isAuthenticated, activeView, hasSelectedJob]);
}
