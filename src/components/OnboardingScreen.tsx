import React, { useState } from 'react';
import { ArrowRight, UserCheck, LogOut } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { sanitizeHttpUrl } from '../utils/formatters';

const LOGO_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png`;

export const OnboardingScreen: React.FC = () => {
  const { user, saveOnboardingProfile, signOut } = useTemPad();
  const [displayName, setDisplayName] = useState(
    user?.displayName?.split(' ')[0] || user?.displayName || ''
  );
  const [photoURL, setPhotoURL] = useState(user?.photoURL || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = displayName.trim();
    if (!clean) {
      setError('Please enter the name you want TemPad to call you.');
      return;
    }
    const rawPhoto = photoURL.trim();
    const safePhoto = rawPhoto ? sanitizeHttpUrl(rawPhoto) : '';
    if (rawPhoto && !safePhoto) {
      setError('Profile picture URL must start with https:// or http://.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await saveOnboardingProfile(clean, safePhoto);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile.');
      setSaving(false);
    }
  };

  const safePreviewUrl = sanitizeHttpUrl(photoURL);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F1F5F2] dark:bg-[#080B09] text-[#18211B] dark:text-[#F2F5F2] p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-7 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={LOGO_URL} alt="TemPad" className="h-9 w-9 rounded-xl object-contain" />
            <span className="font-display font-bold text-base">TemPad Setup</span>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1.5 text-xs text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch account
          </button>
        </div>

        <h1 className="mt-6 font-display text-2xl font-bold tracking-tight">
          Personalize your space
        </h1>
        <p className="mt-1.5 text-sm text-[#65716A] dark:text-[#A5ADA7]">
          Signed in as <span className="font-medium text-[#18211B] dark:text-[#F2F5F2]">{user?.email}</span>. What name should TemPad use?
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="flex items-center gap-4">
            {safePreviewUrl ? (
              <img
                src={safePreviewUrl}
                alt="Profile preview"
                referrerPolicy="no-referrer"
                onError={() => setPhotoURL('')}
                className="h-14 w-14 rounded-full object-cover border border-[#DCE3DE] dark:border-[#343B36]"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] flex items-center justify-center text-lg font-semibold text-[#299E49] dark:text-[#62E66B]">
                {(displayName.trim()[0] || 'T').toUpperCase()}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Profile Picture URL (optional)
              </label>
              <input
                type="url"
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                maxLength={1000}
                placeholder="https://..."
                className="w-full rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="onboarding-name" className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1.5">
              Preferred Display Name *
            </label>
            <input
              id="onboarding-name"
              type="text"
              required
              autoFocus
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Alex, Tunde, Studio Maya"
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2.5 text-sm text-[#18211B] dark:text-[#F2F5F2] focus:outline-none focus:border-[#299E49] dark:focus:border-[#62E66B]"
            />
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-3 text-sm font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition disabled:opacity-60 cursor-pointer"
          >
            <UserCheck className="h-4 w-4" />
            <span>{saving ? 'Preparing workspace...' : 'Open My Workspace'}</span>
            {!saving && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>
  );
};
