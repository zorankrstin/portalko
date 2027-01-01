import React, { useState, useEffect, useCallback } from 'react';
import { KeyRound, ShieldCheck, AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2, Lock, LogIn } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchMasterPasswordStatus,
  setupSuperAdminMasterPassword,
  changeSuperAdminMasterPassword,
  MasterPasswordStatusResponse,
} from '../../services/masterAuthClientService';

export function SuperAdminMasterPasswordCard() {
  const { signInWithGoogleFirebase } = useAuth();
  const [status, setStatus] = useState<MasterPasswordStatusResponse | null>(null);
  const [requiresFirebaseAuth, setRequiresFirebaseAuth] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchMasterPasswordStatus();
      if (res.requiresFirebaseAuth) {
        setRequiresFirebaseAuth(true);
        setStatus(null);
      } else if (res.ok && res.status) {
        setRequiresFirebaseAuth(false);
        setStatus(res.status);
      } else {
        setStatus(null);
        if (res.error) {
          setFeedback({ type: 'error', message: res.error });
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        loadStatus();
      }
    });
    return () => unsub();
  }, [loadStatus]);

  const handleGoogleVerify = async () => {
    setIsSigningInGoogle(true);
    setFeedback(null);
    try {
      const res = await signInWithGoogleFirebase();
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Prijava z Google računom ni uspela.' });
        return;
      }
      await loadStatus();
    } finally {
      setIsSigningInGoogle(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const minLength = status?.minLength || 10;
    if (newPassword.trim().length < minLength) {
      setFeedback({ type: 'error', message: `Glavno geslo mora vsebovati vsaj ${minLength} znakov.` });
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setFeedback({ type: 'error', message: 'Novi glavni gesli se ne ujemata.' });
      return;
    }

    setIsSaving(true);
    try {
      const result =
        status?.source === 'setup'
          ? await changeSuperAdminMasterPassword(newPassword, currentPassword)
          : await setupSuperAdminMasterPassword(newPassword);

      if (!result.success) {
        setFeedback({ type: 'error', message: result.error || 'Shranjevanje ni uspelo.' });
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsFormOpen(false);
      await loadStatus();
      setFeedback({
        type: 'success',
        message:
          status?.source === 'setup'
            ? 'Glavno geslo superadmina je bilo uspešno posodobljeno.'
            : 'Glavno geslo superadmina je bilo varno nastavljeno na strežniku.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return null;

  const isConfigured = status?.configured === true;
  const isEnvControlled = status?.source === 'env';
  const isEnvRequired = status?.source === 'env_required';

  return (
    <div className="p-3.5 sm:p-4 rounded-xl bg-surface-container-low/80 border border-surface-container flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isConfigured
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
            }`}
          >
            {isConfigured ? <ShieldCheck className="w-4.5 h-4.5" /> : <KeyRound className="w-4.5 h-4.5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <h4 className="font-headline-sm text-sm font-bold text-on-surface">
                Glavno geslo superadmina
              </h4>
              {!requiresFirebaseAuth && status && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isEnvControlled
                      ? 'bg-emerald-600 text-white'
                      : isConfigured
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {isEnvControlled
                    ? 'Aktivno (strežniška spremenljivka)'
                    : isConfigured
                    ? 'Aktivno (varno shranjeno)'
                    : 'Še ni nastavljeno'}
                </span>
              )}
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
              Omogoča prijavo v kateri koli aktiven uporabniški račun z e-pošto uporabnika in vašim tajnim glavnim geslom, medtem ko vsi uporabniki še naprej uporabljajo svoja gesla.
            </p>
          </div>
        </div>

        {!requiresFirebaseAuth && status && !isEnvControlled && !isEnvRequired && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsFormOpen((v) => !v);
                setFeedback(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{isFormOpen ? 'Prekliči' : isConfigured ? 'Zamenjaj geslo' : 'Nastavi geslo'}</span>
            </button>
          </div>
        )}
      </div>

      {requiresFirebaseAuth && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px] text-amber-900 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2.5">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Za nastavitev ali spremembo glavnega gesla v tej plošči potrdite svojo sejo z Google/Firebase računom superadmina (ali nastavite strežniško spremenljivko <code>SUPERADMIN_MASTER_PASSWORD</code>).
            </span>
          </div>
          <button
            type="button"
            onClick={handleGoogleVerify}
            disabled={isSigningInGoogle}
            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
          >
            {isSigningInGoogle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
            <span>{isSigningInGoogle ? 'Potrjevanje...' : 'Potrdi z Google'}</span>
          </button>
        </div>
      )}

      {isEnvRequired && (
        <div className="flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Na produkcijskem gostovanju (Netlify) nastavite tajno okoljsko spremenljivko <code>SUPERADMIN_MASTER_PASSWORD</code> v <strong>Netlify → Site configuration → Environment variables</strong> in nato ponovno objavite stran (Trigger deploy). Tako geslo ostane shranjeno izključno na strežniku.
          </span>
        </div>
      )}

      {isEnvControlled && (
        <div className="flex items-start gap-2 text-[11px] text-emerald-900 dark:text-emerald-200 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            Glavno geslo nadzoruje zaščitena strežniška spremenljivka <code>SUPERADMIN_MASTER_PASSWORD</code> in se nikoli ne shranjuje ali pošilja v brskalnik.
          </span>
        </div>
      )}

      {isFormOpen && !isEnvControlled && !isEnvRequired && !requiresFirebaseAuth && status && (
        <form onSubmit={handleSubmit} className="pt-2 border-t border-surface-container flex flex-col gap-2.5">
          {status.source === 'setup' && (
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-on-surface-variant">
                Trenutno glavno geslo
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none"
                placeholder="Vnesite trenutno glavno geslo"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-on-surface-variant">
                Novo glavno geslo (vsaj {status.minLength} znakov)
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={status.minLength}
                autoComplete="new-password"
                className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none"
                placeholder="Močno tajno geslo"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-on-surface-variant">
                Potrdite novo glavno geslo
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={status.minLength}
                autoComplete="new-password"
                className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none"
                placeholder="Ponovite geslo"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="text-[11px] font-semibold text-outline hover:text-on-surface flex items-center gap-1 cursor-pointer"
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPasswords ? 'Skrij gesla' : 'Prikaži gesla'}</span>
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{status.source === 'setup' ? 'Posodobi geslo' : 'Shrani glavno geslo'}</span>
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/25'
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
