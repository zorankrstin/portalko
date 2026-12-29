import React, { useEffect, useState, useCallback } from 'react';
import { Bell, BellOff, BellRing, CheckCircle2, AlertTriangle, Smartphone, Download, Send, Loader2 } from 'lucide-react';
import {
  getSuperAdminPushStatus,
  subscribeSuperAdminDevice,
  unsubscribeSuperAdminDevice,
  sendSuperAdminTestPush,
  PushStatus,
} from '../../services/pushNotificationService';

interface SuperAdminPushCardProps {
  userId?: string;
  pendingCount: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function SuperAdminPushCard({ userId, pendingCount }: SuperAdminPushCardProps) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await getSuperAdminPushStatus();
      setStatus(next);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      refreshStatus();
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [refreshStatus]);

  const handleEnable = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const result = await subscribeSuperAdminDevice(userId);
      await refreshStatus();
      if (result.subscribed) {
        setFeedback({
          type: 'success',
          message: 'Potisna obvestila so vklopljena tudi v ozadju za to napravo (namizje ali Android).',
        });
      } else if (result.permission === 'granted' && result.error) {
        setFeedback({
          type: 'warning',
          message: result.error,
        });
      } else if (result.permission === 'granted' && !result.serverConfigured) {
        setFeedback({
          type: 'warning',
          message: 'Obvestila v brskalniku so vklopljena. Za dostavo pri zaprti aplikaciji nastavite VAPID ključa na strežniku.',
        });
      } else if (result.error) {
        setFeedback({ type: 'error', message: result.error });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisable = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await unsubscribeSuperAdminDevice();
      await refreshStatus();
      if (res.success) {
        setFeedback({ type: 'success', message: 'Naročnina za obvestila v ozadju na tej napravi je odstranjena.' });
      } else if (res.error) {
        setFeedback({ type: 'error', message: res.error });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setFeedback(null);
    try {
      const res = await sendSuperAdminTestPush(Math.max(pendingCount, 1));
      setFeedback({
        type: res.success ? 'success' : 'warning',
        message: res.message,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
    } catch {
      // ignore dismissed install dialog
    }
  };

  if (isLoading || !status) return null;

  const isActiveBackground = status.permission === 'granted' && status.subscribed;
  const isActiveForeground = status.permission === 'granted' && !status.subscribed;
  const isBlocked = status.permission === 'denied';

  return (
    <div className="p-3.5 sm:p-4 rounded-xl bg-surface-container-low/80 border border-surface-container flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isActiveBackground
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : isActiveForeground
                ? 'bg-primary/15 text-primary'
                : isBlocked
                ? 'bg-error/15 text-error'
                : 'bg-surface-container text-on-surface-variant'
            }`}
          >
            {isActiveBackground || isActiveForeground ? (
              <BellRing className="w-4.5 h-4.5" />
            ) : isBlocked ? (
              <BellOff className="w-4.5 h-4.5" />
            ) : (
              <Bell className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <h4 className="font-headline-sm text-sm font-bold text-on-surface">
                Potisna obvestila za verifikacije
              </h4>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  isActiveBackground
                    ? 'bg-emerald-600 text-white'
                    : isActiveForeground
                    ? 'bg-primary/15 text-primary'
                    : isBlocked
                    ? 'bg-error/15 text-error'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                }`}
              >
                {isActiveBackground
                  ? 'Aktivno (namizje in ozadje)'
                  : isActiveForeground
                  ? 'Aktivno v brskalniku'
                  : isBlocked
                  ? 'Blokirano'
                  : 'Ni vklopljeno'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
              Prejemajte takojšnja obvestila na namizju in na ikoni aplikacije Portalko na telefonu (Android), ko uporabnik pošlje prošnjo za verifikacijo.
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 shrink-0">
          {!status.supported ? (
            <span className="text-xs text-outline">Ta brskalnik ne podpira potisnih obvestil.</span>
          ) : (
            <>
              {!isActiveBackground && !isBlocked && (
                <button
                  type="button"
                  onClick={handleEnable}
                  disabled={isBusy}
                  className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
                  <span>{isActiveForeground ? 'Poveži za ozadje' : 'Vklopi obvestila'}</span>
                </button>
              )}

              {(isActiveBackground || isActiveForeground) && (
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={isTesting}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-lowest hover:bg-surface-container border border-surface-container text-on-surface text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Testiraj</span>
                </button>
              )}

              {isActiveBackground && (
                <button
                  type="button"
                  onClick={handleDisable}
                  disabled={isBusy}
                  className="px-2.5 py-1.5 rounded-lg text-outline hover:text-error hover:bg-error/10 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  Izklopi
                </button>
              )}

              {installPrompt && !status.isStandalonePwa && (
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Namesti na telefon</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {!status.serverConfigured && status.supported && (
        <div className="flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Obvestila v odprtem brskalniku in značka na ikoni delujejo takoj. Za potisna obvestila pri popolnoma zaprti aplikaciji dodajte strežniški spremenljivki <code>VAPID_PUBLIC_KEY</code> in <code>VAPID_PRIVATE_KEY</code>.
          </span>
        </div>
      )}

      {!status.isStandalonePwa && status.supported && (
        <div className="flex items-start gap-2 text-[11px] text-on-surface-variant">
          <Smartphone className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
          <span>
            Za številko/pikico na ikoni aplikacije na Androidu odprite Portalko v Chrome → <strong>Namesti aplikacijo</strong> (ne samo bližnjica), nato v <strong>Nastavitve → Aplikacije → Portalko → Obvestila</strong> vklopite <strong>Dovoli pikico obvestila</strong> (na Samsung One UI še: <strong>Začetni zaslon → Značke ikon → Številka</strong>). Opomba: Chrome na Androidu šteje aktivna obvestila v vrstici; Pixel Launcher prikazuje le pikico.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/25'
              : feedback.type === 'warning'
              ? 'bg-amber-500/10 text-amber-900 dark:text-amber-200 border border-amber-500/25'
              : 'bg-error/10 text-error border border-error/25'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}
    </div>
  );
}
