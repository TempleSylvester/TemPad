import React, { useState } from 'react';
import { ShieldCheck, Sun, Moon, Monitor, ArrowRight } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';

const LOGO_URL = '/assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png';

export const AuthScreen: React.FC = () => {
  const { signInWithGoogle, preferences, updatePreferences } = useTemPad();
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSignIn = async () => {
    setErrorMsg('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to sign in with Google. Please try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F1F5F2] dark:bg-[#080B09] text-[#18211B] dark:text-[#F2F5F2] px-4 py-6 sm:px-8">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <img
            src={LOGO_URL}
            alt="TemPad logo"
            className="h-9 w-9 rounded-xl object-contain"
          />
          <span className="font-display text-lg font-bold tracking-tight">TemPad</span>
        </div>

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
      </div>

      <main className="my-auto flex items-center justify-center py-10">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-7 sm:p-9 shadow-sm">
          <div className="flex flex-col items-center text-center">
            <img
              src={LOGO_URL}
              alt="TemPad"
              className="h-20 w-20 rounded-2xl object-contain shadow-md"
            />
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome to TemPad
            </h1>
            <p className="mt-2 text-sm text-[#65716A] dark:text-[#A5ADA7] max-w-xs leading-relaxed">
              Your work. Your clients. Your space. Organize creative projects, deadlines, reminders, and notes across every device.
            </p>
          </div>

          {errorMsg && (
            <div className="mt-5 rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="mt-7 w-full flex items-center justify-center gap-3 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-3 text-sm font-semibold text-white dark:text-[#080B09] hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{signingIn ? 'Connecting to Google...' : 'Continue with Google'}</span>
            {!signingIn && <ArrowRight className="h-4 w-4" />}
          </button>

          <div className="mt-6 pt-5 border-t border-[#DCE3DE] dark:border-[#343B36] flex items-start gap-2.5 text-xs text-[#65716A] dark:text-[#737D76]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#299E49] dark:text-[#62E66B] mt-0.5" />
            <p className="leading-relaxed">
              Private workspace isolation. Your clients, jobs, notes, and payment records are linked exclusively to your authenticated Google account and synced securely via Cloud Firestore.
            </p>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs text-[#929D95] dark:text-[#737D76]">
        TemPad Personal Creative Workspace
      </footer>
    </div>
  );
};
