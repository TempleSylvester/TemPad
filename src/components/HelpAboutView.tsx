import React from 'react';
import { Cloud, Lock, Smartphone, Zap } from 'lucide-react';

const LOGO_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png`;

export const HelpAboutView: React.FC = () => {
  return (
    <div className="space-y-6 max-w-3xl">
      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <img
          src={LOGO_URL}
          alt="TemPad logo"
          className="h-16 w-16 rounded-2xl object-contain shrink-0"
        />
        <div>
          <h1 className="font-display text-2xl font-bold text-[#18211B] dark:text-[#F2F5F2]">
            TemPad
          </h1>
          <p className="text-sm text-[#65716A] dark:text-[#A5ADA7]">
            Your work. Your clients. Your space.
          </p>
          <p className="mt-1.5 text-xs text-[#65716A] dark:text-[#737D76]">
            Personal client management, project checklists, reminders, sticky notes, and payment tracking designed for creative professionals.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          {
            icon: Zap,
            title: 'Fast Client Capture',
            body: 'Create a new job with just a client or project name, then expand checklists, notes, contact shortcuts, and payments whenever needed.',
          },
          {
            icon: Cloud,
            title: 'Real-Time & Offline Sync',
            body: 'Changes save locally in IndexedDB when offline and automatically synchronize to Cloud Firestore across your PC and phone when connectivity returns.',
          },
          {
            icon: Smartphone,
            title: 'Installable Workspace (PWA)',
            body: 'Install TemPad as a standalone desktop app on Windows (Chrome/Edge) or add it to your Android or iOS home screen from Settings.',
          },
          {
            icon: Lock,
            title: 'Private Account Isolation',
            body: 'Every client, job, note, reminder, and payment record is strictly scoped to your authenticated Google UID via Firestore Security Rules.',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-2"
            >
              <Icon className="h-5 w-5 text-[#299E49] dark:text-[#62E66B]" />
              <h2 className="font-display text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
                {card.title}
              </h2>
              <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">
                {card.body}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
