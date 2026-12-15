import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

const LOGO_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png`;

interface InstallPromptModalProps {
  sessionDismissed: boolean;
  onSessionDismiss: () => void;
}

export const InstallPromptModal: React.FC<InstallPromptModalProps> = ({
  sessionDismissed,
  onSessionDismiss,
}) => {
  const { preferences, updatePreferences, showToast } = useTemPad();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (
    isInstalled ||
    sessionDismissed ||
    preferences.installPromptDisabled ||
    preferences.installPromptDismissed ||
    (!isInstallable && !isIOS)
  ) {
    return null;
  }

  const handleInstall = async () => {
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    const outcome = await install();
    if (outcome === 'accepted') {
      showToast({
        type: 'success',
        title: 'TemPad installed',
        description: 'You can now launch TemPad directly from your device.',
      });
      onSessionDismiss();
    } else if (outcome === 'dismissed') {
      onSessionDismiss();
    }
  };

  const handleMaybeLater = async () => {
    onSessionDismiss();
    await updatePreferences({ installPromptDismissed: true });
  };

  const handleDontShowAgain = async () => {
    onSessionDismiss();
    await updatePreferences({
      installPromptDismissed: true,
      installPromptDisabled: true,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={LOGO_URL}
              alt="TemPad"
              className="h-12 w-12 rounded-xl object-contain shrink-0"
            />
            <div>
              <h2 className="font-display text-lg font-bold text-[#18211B] dark:text-[#F2F5F2]">
                Keep TemPad Close.
              </h2>
              <p className="mt-0.5 text-xs text-[#65716A] dark:text-[#A5ADA7]">
                Install TemPad on your device for quick access to your personal workspace.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleMaybeLater}
            className="rounded-lg p-1.5 text-[#65716A] dark:text-[#A5ADA7] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
            aria-label="Close installation prompt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {showIOSGuide && (
          <div className="mt-4 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 text-xs text-[#18211B] dark:text-[#F2F5F2] space-y-1.5">
            <p className="font-semibold flex items-center gap-1.5">
              <Share className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
              Install on iPhone or iPad
            </p>
            <p className="text-[#65716A] dark:text-[#A5ADA7]">
              1. Tap the Share button in Safari&apos;s toolbar.
            </p>
            <p className="text-[#65716A] dark:text-[#A5ADA7]">
              2. Scroll down and tap &ldquo;Add to Home Screen&rdquo;.
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={handleInstall}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Install App</span>
          </button>
          <button
            type="button"
            onClick={handleMaybeLater}
            className="flex-1 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] transition cursor-pointer"
          >
            Maybe Later
          </button>
        </div>

        <button
          type="button"
          onClick={handleDontShowAgain}
          className="mt-3 w-full text-center text-xs text-[#929D95] dark:text-[#737D76] hover:text-[#18211B] dark:hover:text-[#A5ADA7] py-1 transition"
        >
          Don&apos;t Show Again
        </button>
      </div>
    </div>
  );
};
