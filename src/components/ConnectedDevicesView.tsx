import React, { useState } from 'react';
import { Cloud, CloudOff, Laptop, LogOut, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatDateTimeValue, getDeviceInfo } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

export const ConnectedDevicesView: React.FC = () => {
  const {
    devices,
    currentDeviceId,
    syncStatus,
    hasPendingSync,
    needsCloudSignIn,
    isOnline,
    syncErrorMessage,
    retrySync,
    signInWithGoogle,
    lastSyncedAt,
    preferences,
    revokeDevice,
    signOut,
  } = useTemPad();

  const { isInstalled } = usePWAInstall();
  const currentInfo = getDeviceInfo();
  const [revokeTargetId, setRevokeTargetId] = useState<string | null>(null);

  const DeviceIcon = ({ type }: { type: string }) => {
    if (type.toLowerCase().includes('mobile')) return <Smartphone className="h-4 w-4" />;
    if (type.toLowerCase().includes('tablet')) return <Tablet className="h-4 w-4" />;
    return <Laptop className="h-4 w-4" />;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
          Connected Devices
        </h1>
        <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
          Everything you create stays saved on this device offline. Connect with Google whenever you are online to sync across devices.
        </p>
      </div>

      {/* Current Device Card */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#299E49]/50 dark:border-[#62E66B]/45 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#299E49]/12 dark:bg-[#62E66B]/14 text-[#299E49] dark:text-[#62E66B] flex items-center justify-center">
              <DeviceIcon type={currentInfo.deviceType} />
            </div>
            <div>
              <p className="text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
                This Device — {currentInfo.deviceName}
              </p>
              <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
                {currentInfo.deviceType} · {currentInfo.os} · {currentInfo.browser}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            {needsCloudSignIn && isOnline ? (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
              >
                <Cloud className="h-3.5 w-3.5" />
                Sign in to Sync
              </button>
            ) : isOnline ? (
              <button
                type="button"
                onClick={() => void retrySync()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#299E49]/40 dark:border-[#62E66B]/40 bg-[#299E49]/10 dark:bg-[#62E66B]/12 px-3 py-1.5 text-xs font-semibold text-[#299E49] dark:text-[#62E66B] hover:bg-[#299E49]/15 dark:hover:bg-[#62E66B]/20 transition cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
            ) : null}
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out Here
            </button>
          </div>
        </div>
        {syncErrorMessage && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
            {syncErrorMessage}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#DCE3DE] dark:border-[#343B36] text-xs">
          <div>
            <span className="text-[#929D95] dark:text-[#737D76] block">Connection Status</span>
            <span className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-[#18211B] dark:text-[#F2F5F2]">
              {syncStatus === 'offline' ? (
                <CloudOff className="h-3.5 w-3.5 text-amber-500" />
              ) : syncStatus === 'syncing' ? (
                <RefreshCw className="h-3.5 w-3.5 text-amber-500 animate-spin" />
              ) : (
                <Cloud className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
              )}
              {syncStatus === 'online-synced'
                ? 'Synced across devices'
                : syncStatus === 'syncing'
                  ? 'Syncing...'
                  : needsCloudSignIn && isOnline
                    ? 'Local only · Sign in to sync'
                    : hasPendingSync
                      ? 'Offline · Saved locally'
                      : 'Offline · Ready'}
            </span>
          </div>

          <div>
            <span className="text-[#929D95] dark:text-[#737D76] block">Last Synchronization</span>
            <span className="mt-0.5 font-mono-num font-medium text-[#18211B] dark:text-[#F2F5F2]">
              {lastSyncedAt
                ? formatDateTimeValue(
                    lastSyncedAt,
                    preferences.dateFormat,
                    preferences.timeFormat
                  )
                : 'Waiting for cloud sync'}
            </span>
          </div>

          <div>
            <span className="text-[#929D95] dark:text-[#737D76] block">Installation Status</span>
            <span className="mt-0.5 font-medium text-[#18211B] dark:text-[#F2F5F2]">
              {isInstalled ? 'Installed App (Standalone)' : 'Browser Tab'}
            </span>
          </div>
        </div>
      </section>

      {/* Synced Sessions */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3">
        <h2 className="font-display text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
          Registered Browser Sessions ({devices.length})
        </h2>

        {devices.length === 0 ? (
          <p className="text-xs text-[#929D95] dark:text-[#737D76]">
            No other device sessions recorded yet. Sign in with the same Google account on another phone or PC to see it here.
          </p>
        ) : (
          <div className="divide-y divide-[#DCE3DE]/70 dark:divide-[#343B36]/70">
            {devices.map((dev) => {
              const isCurrent = dev.id === currentDeviceId;
              return (
                <div
                  key={dev.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] flex items-center justify-center text-[#65716A] dark:text-[#A5ADA7]">
                      <DeviceIcon type={dev.deviceType} />
                    </div>
                    <div>
                      <p className="font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                        {dev.deviceName}{' '}
                        {isCurrent && (
                          <span className="text-[#299E49] dark:text-[#62E66B] font-normal">
                            (Current)
                          </span>
                        )}
                      </p>
                      <p className="text-[#65716A] dark:text-[#A5ADA7]">
                        {dev.deviceType} · Last active{' '}
                        <span className="font-mono-num">
                          {formatDateTimeValue(
                            dev.lastSyncAtMs,
                            preferences.dateFormat,
                            preferences.timeFormat
                          )}
                        </span>
                      </p>
                    </div>
                  </div>

                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => setRevokeTargetId(dev.id)}
                      className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-500 hover:bg-red-500/10 self-start cursor-pointer"
                    >
                      Remove Session
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(revokeTargetId)}
        title="Remove Device Session?"
        description="This removes the device record from your connected devices list. Note: to revoke Google session tokens across devices, you can also sign out from Google Account security settings."
        confirmLabel="Remove"
        destructive
        onCancel={() => setRevokeTargetId(null)}
        onConfirm={() => {
          if (revokeTargetId) revokeDevice(revokeTargetId);
          setRevokeTargetId(null);
        }}
      />
    </div>
  );
};
