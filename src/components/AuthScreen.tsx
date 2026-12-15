import React, { useEffect, useState } from 'react';
import { ShieldCheck, Sun, Moon, Monitor, ArrowRight, Copy, Check, ExternalLink, CloudOff } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { firebaseProjectId } from '../firebase/config';

const BASE_URL = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const LOGO_URL = `${BASE_URL}assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png`;

export const AuthScreen: React.FC = () => {
  const { signInWithGoogle, enterOfflineWorkspace, isOnline, authError, preferences, updatePreferences } = useTemPad();
  const [signingIn, setSigningIn] = useState(false);
  const [slowSignIn, setSlowSignIn] = useState(false);
  const [localError, setLocalError] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const displayError = authError?.message || localError;
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`;

  useEffect(() => {
    if (!signingIn) {
      setSlowSignIn(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowSignIn(true), 3500);
    return () => window.clearTimeout(timer);
  }, [signingIn]);

  const handleSignIn = async (useRedirect = false) => {
    setLocalError('');
    setSigningIn(true);
    try {
      await signInWithGoogle(useRedirect ? { useRedirect: true } : undefined);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Unable to sign in with Google. Please try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleCopyHost = async () => {
    if (!currentHost || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard write unavailable
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F1F5F2] dark:bg-[#080B09] text-[#18211B] dark:text-[#F2F5F2] px-4 py-6 sm:px-8">
      <header className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <a href="#top" className="flex items-center gap-3">
          <img
            src={LOGO_URL}
            alt="TemPad logo"
            width={36}
            height={36}
            decoding="async"
            className="h-9 w-9 rounded-xl object-contain"
          />
          <span className="font-display text-lg font-bold tracking-tight">TemPad</span>
        </a>

        <nav aria-label="Landing sections" className="hidden sm:flex items-center gap-5 text-xs font-medium text-[#65716A] dark:text-[#A5ADA7]">
          <a href="#features" className="hover:text-[#18211B] dark:hover:text-[#F2F5F2] transition">
            Features
          </a>
          <a href="#workflow" className="hover:text-[#18211B] dark:hover:text-[#F2F5F2] transition">
            Workflow
          </a>
          <a href="#faq" className="hover:text-[#18211B] dark:hover:text-[#F2F5F2] transition">
            FAQ
          </a>
        </nav>

        <div className="flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1">
          {(
            [
              { id: 'light', icon: Sun, label: 'Light' },
              { id: 'dark', icon: Moon, label: 'Dark' },
              { id: 'system', icon: Monitor, label: 'System' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = preferences.theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => updatePreferences({ theme: item.id })}
                title={`${item.label} theme`}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
                    : 'text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main id="top" className="max-w-5xl w-full mx-auto flex-1 flex flex-col">
        {/* Hero Sign-In Card (Above the Fold) */}
        <section
          aria-labelledby="hero-heading"
          className="min-h-[calc(100vh-9rem)] flex items-center justify-center py-8"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-7 sm:p-9 shadow-sm">
            <div className="flex flex-col items-center text-center">
              <img
                src={LOGO_URL}
                alt="TemPad – Client & Project Workspace icon"
                width={80}
                height={80}
                decoding="async"
                className="h-20 w-20 rounded-2xl object-contain shadow-md"
              />
              <h1 id="hero-heading" className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Welcome to TemPad
              </h1>
              <p className="mt-2 text-sm text-[#65716A] dark:text-[#A5ADA7] max-w-xs leading-relaxed">
                Your work. Your clients. Your space. Organize creative projects, deadlines, reminders, and notes across every device.
              </p>
            </div>

            {displayError && (
              <div
                className={`mt-5 rounded-xl border px-3.5 py-3 text-xs space-y-2.5 ${
                  authError?.code === 'auth/popup-blocked' && isInIframe
                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200'
                    : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                }`}
              >
                <p className="leading-relaxed">{displayError}</p>

                {authError?.code === 'auth/unauthorized-domain' && currentHost && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyHost}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 dark:bg-[#1C211E] border border-red-500/30 px-2.5 py-1 text-[11px] font-medium text-[#18211B] dark:text-[#F2F5F2] hover:opacity-90 cursor-pointer"
                    >
                      {copiedHost ? <Check className="h-3 w-3 text-[#299E49] dark:text-[#62E66B]" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedHost ? 'Copied domain' : `Copy ${currentHost}`}</span>
                    </button>
                    <a
                      href={firebaseAuthSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-2.5 py-1 text-[11px] font-semibold text-white dark:text-[#080B09] hover:opacity-95"
                    >
                      <span>Authorize in Firebase</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}

                {authError?.code === 'auth/popup-blocked' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isInIframe ? (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-2.5 py-1.5 text-[11px] font-semibold text-white dark:text-[#080B09] hover:opacity-95"
                      >
                        <span>Open in new tab to sign in</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSignIn(true)}
                        disabled={signingIn}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-2.5 py-1.5 text-[11px] font-semibold text-white dark:text-[#080B09] hover:opacity-95 cursor-pointer"
                      >
                        <span>Try full-page redirect sign-in</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {!isOnline ? (
              <>
                <button
                  type="button"
                  onClick={() => enterOfflineWorkspace()}
                  className="mt-7 w-full flex items-center justify-center gap-2.5 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-3 text-sm font-semibold text-white dark:text-[#080B09] hover:opacity-95 active:scale-[0.99] transition cursor-pointer"
                >
                  <CloudOff className="h-4 w-4 shrink-0" />
                  <span>Open Offline Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled
                  className="mt-2.5 w-full flex items-center justify-center gap-2.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] px-5 py-2.5 text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] opacity-70 cursor-not-allowed"
                >
                  <span>Sign in with Google to sync (offline right now)</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleSignIn(false)}
                  disabled={signingIn}
                  className="mt-7 w-full flex items-center justify-center gap-3 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-3 text-sm font-semibold text-white dark:text-[#080B09] hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  <span>
                    {signingIn ? 'Connecting to Google...' : 'Continue with Google (Cloud Sync)'}
                  </span>
                  {!signingIn && <ArrowRight className="h-4 w-4" />}
                </button>

                {signingIn && slowSignIn && (
                  <div className="mt-2.5 flex items-center justify-center">
                    {isInIframe ? (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#299E49] dark:text-[#62E66B] hover:underline"
                      >
                        <span>Popup taking long? Open in new tab</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSignIn(true)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
                      >
                        <span>Taking long? Use instant full-page sign-in</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => enterOfflineWorkspace()}
                  className="mt-2.5 w-full flex items-center justify-center gap-2 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] px-5 py-2.5 text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
                >
                  <CloudOff className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                  <span>Use Offline Without Signing In</span>
                </button>
              </>
            )}

            <div className="mt-6 pt-5 border-t border-[#DCE3DE] dark:border-[#343B36] flex items-start gap-2.5 text-xs text-[#65716A] dark:text-[#737D76]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#299E49] dark:text-[#62E66B] mt-0.5" />
              <p className="leading-relaxed">
                TemPad opens and works offline so you can add jobs, tasks, notes, and reminders anytime. Connect with Google whenever you want to sync across your devices and receive background push alerts.
              </p>
            </div>
          </div>
        </section>

        {/* Below-the-Fold SEO Overview for Discoverability */}
        <section id="features" aria-labelledby="features-heading" className="py-10 border-t border-[#DCE3DE]/70 dark:border-[#343B36]/70 space-y-6">
          <div className="max-w-2xl">
            <h2 id="features-heading" className="font-display text-xl font-bold tracking-tight">
              Built for Creative Professionals &amp; Freelancers
            </h2>
            <p className="mt-1.5 text-sm text-[#65716A] dark:text-[#A5ADA7]">
              TemPad replaces scattered spreadsheets and chat threads with a focused client workspace for logo designers, studios, developers, and independent creators.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                title: 'Client & Job Workspaces',
                body: 'Track client briefs, priority levels, deadlines, direct call/email/WhatsApp shortcuts, and reference links in one organized card.',
              },
              {
                title: 'Task Checklists & Progress',
                body: 'Break creative projects into reorderable milestone steps or apply the built-in 10-step branding workflow checklist.',
              },
              {
                title: 'Payment & Balance Tracking',
                body: 'Record quoted prices, agreed amounts, deposits paid, and outstanding balances across NGN, USD, GBP, EUR, and more.',
              },
              {
                title: 'Smart Reminders & Quiet Hours',
                body: 'Schedule client follow-ups and payment reminders with repeating intervals, flexible snooze presets, and quiet-hour muting.',
              },
              {
                title: 'Sticky Notes & Quick Tasks',
                body: 'Capture brand hex codes, revision feedback, and standalone daily tasks, then promote any note or task directly into a client job.',
              },
              {
                title: 'Offline PWA & Multi-Device Sync',
                body: 'Work reliably offline with local IndexedDB persistence and install TemPad on Windows, macOS, Android, or iOS.',
              },
            ].map((item) => (
              <article
                key={item.title}
                className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-1.5"
              >
                <h3 className="font-display text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
                  {item.title}
                </h3>
                <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section id="workflow" aria-labelledby="workflow-heading" className="py-10 border-t border-[#DCE3DE]/70 dark:border-[#343B36]/70 space-y-4">
          <h2 id="workflow-heading" className="font-display text-xl font-bold tracking-tight">
            How TemPad Keeps Projects Moving
          </h2>
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '01',
                title: 'Capture in Seconds',
                text: 'Add a new client job with just a name, or jot down a quick task or sticky note using the quick-capture button.',
              },
              {
                step: '02',
                title: 'Track Milestones & Payments',
                text: 'Check off deliverables, save project notes, attach reference links, and monitor remaining client balances.',
              },
              {
                step: '03',
                title: 'Sync & Back Up Everywhere',
                text: 'Switch easily between your computer and phone with automatic cloud sync and one-click backup downloads.',
              },
            ].map((w) => (
              <li
                key={w.step}
                className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-1.5"
              >
                <span className="font-mono-num text-xs font-semibold text-[#299E49] dark:text-[#62E66B]">
                  STEP {w.step}
                </span>
                <h3 className="font-display text-sm font-bold">{w.title}</h3>
                <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">{w.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="faq" aria-labelledby="faq-heading" className="py-10 border-t border-[#DCE3DE]/70 dark:border-[#343B36]/70 space-y-4">
          <h2 id="faq-heading" className="font-display text-xl font-bold tracking-tight">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                q: 'What is TemPad used for?',
                a: 'TemPad is a personal client management and creative project workspace where designers, freelancers, and studios organize client jobs, checklists, deadlines, reminders, sticky notes, and payment balances.',
              },
              {
                q: 'Does TemPad work offline and sync across devices?',
                a: 'Yes. TemPad stores updates locally via IndexedDB when offline and automatically synchronizes your workspace across desktop and mobile devices signed into your Google account.',
              },
              {
                q: 'Can I install TemPad as a desktop or mobile app?',
                a: 'Yes. TemPad is an installable Progressive Web App (PWA) for Windows, macOS, Android, and iOS with standalone launch and offline access.',
              },
              {
                q: 'How is my client and project data kept private?',
                a: 'Every client job, checklist, note, reminder, and payment record is strictly isolated to your authenticated Google UID through Cloud Firestore security rules.',
              },
            ].map((faq) => (
              <article
                key={faq.q}
                className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-1.5"
              >
                <h3 className="font-display text-sm font-bold">{faq.q}</h3>
                <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">{faq.a}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-6 border-t border-[#DCE3DE]/70 dark:border-[#343B36]/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#929D95] dark:text-[#737D76]">
        <span>TemPad — Personal Client &amp; Project Workspace</span>
        <div className="flex items-center gap-4">
          <a href="#features" className="hover:text-[#18211B] dark:hover:text-[#F2F5F2]">Features</a>
          <a href="#workflow" className="hover:text-[#18211B] dark:hover:text-[#F2F5F2]">Workflow</a>
          <a href="#faq" className="hover:text-[#18211B] dark:hover:text-[#F2F5F2]">FAQ</a>
          <a href={`${BASE_URL}sitemap.xml`} className="hover:text-[#18211B] dark:hover:text-[#F2F5F2]">Sitemap</a>
        </div>
      </footer>
    </div>
  );
};
