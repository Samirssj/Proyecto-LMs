import React, { useEffect, useMemo, useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

function formatSuspendedUntil(iso: string | null): string {
  if (!iso) return 'Fecha no especificada';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Fecha no especificada';
  const datePart = date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `Hasta el ${datePart} a las ${timePart}`;
}

function formatRemainingTime(iso: string | null, nowMs: number): string {
  if (!iso) return '—';
  const targetMs = new Date(iso).getTime();
  if (Number.isNaN(targetMs)) return '—';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'Suspensión finalizada — pulsa Verificar estado';

  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} día${days === 1 ? '' : 's'}`);
  if (hours > 0) parts.push(`${hours} hora${hours === 1 ? '' : 's'}`);
  if (minutes > 0 || parts.length === 0) {
    parts.push(`${minutes} minuto${minutes === 1 ? '' : 's'}`);
  }
  return parts.join(', ');
}

export const SuspendedAccountScreen: React.FC = () => {
  const { user, suspendedUntil, suspensionReason, refreshProfile, signOut } = useAuth();
  const [checking, setChecking] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const untilLabel = useMemo(() => formatSuspendedUntil(suspendedUntil), [suspendedUntil]);
  const remainingLabel = useMemo(
    () => formatRemainingTime(suspendedUntil, nowMs),
    [suspendedUntil, nowMs]
  );

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      await refreshProfile();
      setNowMs(Date.now());
    } finally {
      setChecking(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
  };

  return (
    <div className="min-h-[100dvh] pwa-safe-top pwa-safe-bottom pwa-safe-x bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center px-3 py-6 sm:p-6 overflow-x-clip">
      <div className="w-full max-w-lg glass-card rounded-3xl p-5 sm:p-8 border border-[var(--border-subtle)] shadow-2xl space-y-6">
        {/* Encabezado */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl status-badge-error flex items-center justify-center shrink-0">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-wider px-3 py-1 rounded-full status-badge-warning">
              Acceso Restringido
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] text-balance">
              Tu cuenta se encuentra suspendida temporalmente
            </h1>
            {user?.email && (
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] break-all">
                {user.full_name} · {user.email}
              </p>
            )}
          </div>
        </div>

        {/* Motivo y Vigencia */}
        <div className="space-y-3">
          <div className="rounded-2xl openlms-surface-2 p-4 space-y-1.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Motivo de la suspensión
            </h2>
            <p className="text-sm text-[var(--text-primary)] leading-relaxed break-words">
              {suspensionReason ||
                'Tu cuenta fue suspendida por el equipo de administración por incumplimiento de las normas de la comunidad.'}
            </p>
          </div>

          <div className="rounded-2xl openlms-surface-2 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Vigencia de la suspensión</span>
            </div>
            <p className="text-sm font-bold text-[var(--text-primary)] break-words">
              {untilLabel}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Tiempo restante: <strong className="text-[var(--text-primary)]">{remainingLabel}</strong>
            </p>
          </div>
        </div>

        {/* Acciones */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheckStatus}
            className="touch-target flex-1 py-2.5 px-5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Verificando...' : 'Verificar estado'}</span>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="touch-target flex-1 py-2.5 px-5 rounded-full apple-btn-secondary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    </div>
  );
};
