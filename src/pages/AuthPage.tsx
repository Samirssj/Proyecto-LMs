import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AnimatedIcon } from '../components/common/AnimatedIcon';

export const AuthPage: React.FC = () => {
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuthProvider,
    sendPasswordReset,
  } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoverySent, setRecoverySent] = useState(false);

  // Estado del Selector OAuth 2.0 Federado (Google / Microsoft)
  const [oauthModalProvider, setOauthModalProvider] = useState<
    'google' | 'azure' | null
  >(null);
  const [oauthEmail, setOauthEmail] = useState('');
  const [oauthFullName, setOauthFullName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Fortaleza de contraseña para Crear Cuenta
  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, label: 'Sin contraseña', color: 'bg-slate-700' };
    let s = 0;
    if (password.length >= 8) s++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) s++;
    if (/\d/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;

    if (s <= 1) return { score: 25, label: 'Débil', color: 'bg-[#EF4444]' };
    if (s === 2) return { score: 50, label: 'Moderada', color: 'bg-[#F59E0B]' };
    if (s === 3) return { score: 75, label: 'Segura', color: 'bg-[#8E8E93]' };
    return { score: 100, label: 'Fuerte (Nivel OWASP)', color: 'bg-[#30D158]' };
  }, [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      if (activeTab === 'login') {
        await signInWithEmail(email, password);
        navigate('/catalog');
      } else {
        if (!fullName.trim()) {
          throw new Error('Ingresa tu Nombre y Apellidos.');
        }
        if (password.length < 6) {
          throw new Error('La contraseña debe tener al menos 6 caracteres.');
        }
        await signUpWithEmail(fullName, email, password);
        setSuccessMessage(
          'Cuenta creada e iniciada exitosamente como Estudiante (is_instructor = false). Redirigiendo...'
        );
        setTimeout(() => navigate('/catalog'), 600);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Error de autenticación (401 Unauthorized)'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthClick = async (provider: 'google' | 'azure') => {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await signInWithOAuthProvider(provider);
      if (res.needsAccountPrompt) {
        setOauthModalProvider(provider);
        setOauthEmail('');
        setOauthFullName('');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : `Error al iniciar flujo OAuth 2.0 con ${provider}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmFederatedOAuth = async (
    e: React.FormEvent,
    preset?: { email: string; fullName: string }
  ) => {
    e.preventDefault();
    if (!oauthModalProvider) return;

    const targetEmail = (preset?.email ?? oauthEmail).trim().toLowerCase();
    const targetName =
      (preset?.fullName ?? oauthFullName).trim() || targetEmail.split('@')[0];

    if (!targetEmail || !targetEmail.includes('@')) {
      setErrorMessage('Ingresa un correo electrónico válido.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await signInWithOAuthProvider(oauthModalProvider, {
        email: targetEmail,
        fullName: targetName,
      });
      setOauthModalProvider(null);
      navigate('/catalog');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Error al autenticar con el proveedor federado'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!recoveryEmail.trim()) return;
    setSubmitting(true);
    try {
      await sendPasswordReset(recoveryEmail);
      setRecoverySent(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo enviar el enlace de recuperación'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`min-h-[100dvh] pwa-safe-top pwa-safe-bottom relative overflow-x-clip flex items-center justify-center px-3 py-5 sm:p-6 lg:p-10 transition-colors ${
      isLight ? 'bg-[#F5F5F7] text-[#1D1D1F]' : 'bg-[#111113] text-[#F5F5F7]'
    }`}>
      {/* Esferas ambientales difusas multicapa estilo Apple Titanium */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden select-none" aria-hidden="true">
        {isLight ? (
          <>
            <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] rounded-full bg-[#E5E5EA] opacity-60 blur-[130px]" />
            <div className="absolute top-1/3 -right-20 w-[460px] h-[460px] rounded-full bg-[#EFECE6] opacity-50 blur-[130px]" />
            <div className="absolute -bottom-24 left-1/3 w-[560px] h-[560px] rounded-full bg-[#F1F5F9] opacity-70 blur-[140px]" />
          </>
        ) : (
          <>
            <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] rounded-full bg-[#9A9AA0] opacity-[0.07] blur-[140px]" />
            <div className="absolute top-1/3 -right-20 w-[460px] h-[460px] rounded-full bg-[#BFA88F] opacity-[0.06] blur-[140px]" />
            <div className="absolute -bottom-24 left-1/3 w-[560px] h-[560px] rounded-full bg-[#D4D4D8] opacity-[0.05] blur-[140px]" />
          </>
        )}
      </div>

      <div className="relative z-10 w-full max-w-5xl">
        {/* Barra superior de retorno al Catálogo Público */}
        <div className="mb-4 flex items-center justify-between">
          <Link
            to="/catalog"
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Explorar Catálogo Público y Demos sin cuenta</span>
          </Link>
        </div>

        {/* Tarjeta dividida de 12 columnas estilo Apple Liquid Glass */}
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl sm:rounded-3xl overflow-hidden glass-canvas-panel shadow-2xl">
          {/* PANEL IZQUIERDO HERO (5 COLUMNAS) */}
          <div className="lg:col-span-5 p-5 sm:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-black/5 dark:border-white/[0.1] bg-black/[0.01] dark:bg-white/[0.02]">
            <div className="space-y-6">
              {/* Logo OpenLMS */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 select-none">
                  <img
                    src="/logo.png"
                    alt="Mascota OpenLMS"
                    className="w-12 h-12 object-contain animate-mascot-float drop-shadow-lg"
                  />
                  <div>
                    <span className="font-bold text-lg tracking-tight text-[var(--text-primary)] block leading-none">
                      OpenLMS
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      Plataforma LMS Abierta Multimedia
                    </span>
                  </div>
                </div>
              </div>

              {/* Badge Ecosistema Abierto */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-pill text-xs font-semibold text-[var(--text-primary)] shadow-sm">
                <span className="w-2 h-2 rounded-full bg-[#32D74B]" />
                <span>Ecosistema Abierto 2026</span>
              </div>

              {/* Título y Descripción */}
              <div className="space-y-4 pt-2">
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                  Aprende a tu ritmo. Enseña sin límites.
                </h1>
                <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                  Formación abierta, interactiva y 100% libre de pagos en{' '}
                  <span className="text-[var(--text-primary)] font-medium">
                    ciberseguridad, inteligencia artificial, ingeniería de software y
                    ciencias
                  </span>
                  . Activa tu rol docente cuando quieras y comparte conocimiento sin
                  barreras.
                </p>
              </div>
            </div>

            {/* Pie del panel con los dos indicadores obligatorios */}
            <div className="pt-8 mt-8 border-t border-black/5 dark:border-white/[0.08] space-y-3.5">
              <div className="flex items-center gap-3 text-xs sm:text-sm text-[var(--text-secondary)]">
                <ShieldCheck className="w-5 h-5 text-[var(--text-primary)] shrink-0" />
                <span>Autenticación federada segura y stateless</span>
              </div>
              <div className="flex items-center gap-3 text-xs sm:text-sm text-[var(--text-secondary)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#30D158] animate-pulse shrink-0 ml-1 mr-1" />
                <span>Previsualización libre en lecciones introductorias</span>
              </div>
            </div>
          </div>

          {/* PANEL DERECHO DE FORMULARIO (7 COLUMNAS) */}
          <div className="lg:col-span-7 p-5 sm:p-10 bg-white/[0.01] flex flex-col justify-center min-w-0">
            {!showRecoveryModal ? (
              <div className="max-w-md mx-auto w-full space-y-5 sm:space-y-6">
                {/* Control Segmentado Superior Estilo Apple macOS / iOS (100% Ancho Simétrico 50/50) */}
                <div className="w-full p-1 rounded-full bg-black/10 dark:bg-black/40 border border-black/5 dark:border-white/10 grid grid-cols-2 gap-1 backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('login');
                      setErrorMessage(null);
                    }}
                    className={`touch-target w-full py-2.5 px-2.5 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center justify-center ${
                      activeTab === 'login'
                        ? 'bg-white text-[#1D1D1F] dark:bg-white/15 dark:text-white shadow-sm border border-black/5 dark:border-white/20'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    Iniciar Sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('register');
                      setErrorMessage(null);
                    }}
                    className={`touch-target w-full py-2.5 px-2.5 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center justify-center ${
                      activeTab === 'register'
                        ? 'bg-white text-[#1D1D1F] dark:bg-white/15 dark:text-white shadow-sm border border-black/5 dark:border-white/20'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    Crear Cuenta
                  </button>
                </div>

                {/* Botones OAuth 2.0 Oficiales (1 col en plegables ultra-estrechos, 2 cols desde 340px, altura táctil >= 44px) */}
                <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => handleOAuthClick('google')}
                    className="touch-target min-h-[44px] flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-2xl glass-pill hover:glass-hover text-sm font-semibold text-[var(--text-primary)] transition shadow-sm"
                  >
                    {/* SVG Oficial Multicolor de Google */}
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 5c1.617 0 3.082.556 4.236 1.647l3.178-3.178C17.46 1.692 14.97 0.75 12 0.75 7.602 0.75 3.802 3.272 1.964 6.955l3.7 2.87C6.536 7.213 9.045 5 12 5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.49 12.275c0-.818-.073-1.604-.21-2.36H12v4.51h6.44c-.278 1.49-1.12 2.753-2.385 3.598l3.71 2.878c2.168-2 3.725-4.946 3.725-8.626z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.664 14.175A6.968 6.968 0 0 1 5.29 12c0-.758.133-1.493.374-2.175l-3.7-2.87A11.203 11.203 0 0 0 .75 12c0 1.815.435 3.53 1.214 5.045l3.7-2.87z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23.25c3.24 0 5.96-1.073 7.946-2.91l-3.71-2.878c-1.075.72-2.45 1.148-4.236 1.148-2.955 0-5.464-2.213-6.336-5.185l-3.7 2.87C3.802 20.728 7.602 23.25 12 23.25z"
                      />
                    </svg>
                    <span>Google</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOAuthClick('azure')}
                    className="touch-target min-h-[44px] flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-2xl glass-pill hover:glass-hover text-sm font-semibold text-[var(--text-primary)] transition shadow-sm"
                  >
                    {/* SVG Oficial Multicolor de Microsoft */}
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 23 23" aria-hidden="true">
                      <path fill="#f35325" d="M1 1h10v10H1z" />
                      <path fill="#81bc06" d="M12 1h10v10H12z" />
                      <path fill="#05a6f0" d="M1 12h10v10H1z" />
                      <path fill="#ffba08" d="M12 12h10v10H12z" />
                    </svg>
                    <span>Microsoft</span>
                  </button>
                </div>

                {/* Separador "O con tu correo" */}
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-black/5 dark:border-white/[0.08]" />
                  <span className="flex-shrink mx-4 text-xs font-medium text-[var(--text-tertiary)]">
                    O con tu correo
                  </span>
                  <div className="flex-grow border-t border-black/5 dark:border-white/[0.08]" />
                </div>

                {/* Formulario Principal */}
                <form onSubmit={handleSubmit} className="space-y-4">
                  {activeTab === 'register' && (
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                        Nombre y Apellidos
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Ej. Dra. Sofía Ramírez"
                          className="w-full pl-10 pr-4 py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/10"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                      Correo Electrónico
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu.correo@universidad.edu"
                        className="w-full pl-10 pr-4 py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/10"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Contraseña
                      </label>
                      {activeTab === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryEmail(email);
                            setRecoverySent(false);
                            setShowRecoveryModal(true);
                          }}
                          className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full pl-10 pr-11 py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="touch-target absolute right-1 top-1/2 -translate-y-1/2 px-2.5 text-[#A1A1AA] hover:text-white"
                        aria-label={
                          showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    {/* Indicador visual de seguridad de contraseña en Crear Cuenta */}
                    {activeTab === 'register' && (
                      <div className="mt-2.5 space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-white/[0.05] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${passwordStrength.color}`}
                            style={{ width: `${passwordStrength.score}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                          <span>Seguridad de contraseña:</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {passwordStrength.label}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {errorMessage && (
                    <div className="p-3.5 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs sm:text-sm text-[#EF4444] flex items-start gap-2.5">
                      <AnimatedIcon name="error" className="w-5 h-5 shrink-0 mt-0.5" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && (
                    <div className="p-3.5 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 text-xs sm:text-sm text-[#10B981] flex items-start gap-2.5">
                      <AnimatedIcon name="exito-curso" className="w-5 h-5 shrink-0 mt-0.5" />
                      <span>{successMessage}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="touch-target w-full py-3.5 px-6 rounded-full apple-btn-primary font-semibold text-sm shadow-lg transition disabled:opacity-50"
                  >
                    {submitting
                      ? 'Procesando...'
                      : activeTab === 'login'
                      ? 'Acceder al Sistema'
                      : 'Crear Cuenta Gratuita'}
                  </button>
                </form>
              </div>
            ) : (
              /* VISTA / MODAL DE RECUPERACIÓN DE CONTRASEÑA (RF13) */
              <div className="max-w-md mx-auto w-full space-y-6">
                <button
                  type="button"
                  onClick={() => setShowRecoveryModal(false)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Volver a Iniciar Sesión</span>
                </button>

                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    RECUPERACIÓN DE ACCESO
                  </span>
                  <h2 className="text-2xl font-bold text-[var(--text-primary)] mt-1">
                    Restablecer Contraseña
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)] mt-1">
                    Ingresa el correo electrónico asociado a tu cuenta y te enviaremos un
                    enlace temporal de recuperación.
                  </p>
                </div>

                {recoverySent ? (
                  <div className="p-5 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 space-y-3">
                    <div className="flex items-center gap-2.5 text-[#10B981] font-semibold text-sm">
                      <AnimatedIcon name="exito-subida-archivo" className="w-6 h-6 shrink-0" />
                      <span>Enlace temporal enviado</span>
                    </div>
                    <p className="text-xs text-[var(--text-primary)]/90 leading-relaxed">
                      Hemos enviado las instrucciones de recuperación a{' '}
                      <strong className="font-semibold">{recoveryEmail}</strong>. Revisa tu
                      bandeja de entrada o spam.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handlePasswordRecovery} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                        Correo Electrónico Registrado
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={recoveryEmail}
                          onChange={(e) => setRecoveryEmail(e.target.value)}
                          placeholder="tu.correo@universidad.edu"
                          className="w-full pl-10 pr-4 py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/25"
                        />
                      </div>
                    </div>

                    {errorMessage && (
                      <div className="p-3 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs text-[#EF4444]">
                        {errorMessage}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="touch-target w-full py-3.5 px-6 rounded-full apple-btn-primary font-semibold text-sm transition"
                    >
                      {submitting
                        ? 'Enviando enlace...'
                        : 'Enviar Enlace de Recuperación'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL INTERACTIVO DE ACCESO FEDERADO OAUTH 2.0 (GOOGLE / MICROSOFT) */}
      {oauthModalProvider && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-white/[0.05] border border-white/10 shadow-2xl overflow-hidden">
            {/* Cabecera del Proveedor */}
            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-[#1E1F20]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center">
                  {oauthModalProvider === 'google' ? (
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 5c1.617 0 3.082.556 4.236 1.647l3.178-3.178C17.46 1.692 14.97 0.75 12 0.75 7.602 0.75 3.802 3.272 1.964 6.955l3.7 2.87C6.536 7.213 9.045 5 12 5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.49 12.275c0-.818-.073-1.604-.21-2.36H12v4.51h6.44c-.278 1.49-1.12 2.753-2.385 3.598l3.71 2.878c2.168-2 3.725-4.946 3.725-8.626z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.664 14.175A6.968 6.968 0 0 1 5.29 12c0-.758.133-1.493.374-2.175l-3.7-2.87A11.203 11.203 0 0 0 .75 12c0 1.815.435 3.53 1.214 5.045l3.7-2.87z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23.25c3.24 0 5.96-1.073 7.946-2.91l-3.71-2.878c-1.075.72-2.45 1.148-4.236 1.148-2.955 0-5.464-2.213-6.336-5.185l-3.7 2.87C3.802 20.728 7.602 23.25 12 23.25z"
                      />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" viewBox="0 0 23 23" aria-hidden="true">
                      <path fill="#f35325" d="M1 1h10v10H1z" />
                      <path fill="#81bc06" d="M12 1h10v10H12z" />
                      <path fill="#05a6f0" d="M1 12h10v10H1z" />
                      <path fill="#ffba08" d="M12 12h10v10H12z" />
                    </svg>
                  )}
                </div>
                <div>
                  <span className="text-[11px] font-semibold tracking-wider text-[#A1A1AA] uppercase block">
                    OAUTH 2.0 FEDERADO · SUPABASE AUTH
                  </span>
                  <h3 className="text-base font-bold text-white">
                    Continuar con{' '}
                    {oauthModalProvider === 'google' ? 'Google' : 'Microsoft'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOauthModalProvider(null)}
                className="p-2 rounded-lg text-[#A1A1AA] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cuerpo del Modal OAuth */}
            <form onSubmit={handleConfirmFederatedOAuth} className="p-6 space-y-4 bg-[#18191C]">
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Ingresa tu cuenta de{' '}
                <strong className="text-white">
                  {oauthModalProvider === 'google'
                    ? 'Google (@gmail.com o Workspace)'
                    : 'Microsoft (@outlook.com, @hotmail.com o Entra ID)'}
                </strong>{' '}
                para iniciar sesión o vincular tu perfil automáticamente en OpenLMS:
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                  Nombre Completo de la Cuenta
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={oauthFullName}
                    onChange={(e) => setOauthFullName(e.target.value)}
                    placeholder={
                      oauthModalProvider === 'google'
                        ? 'Ej. Valeria Montes'
                        : 'Ej. Carlos Mendoza'
                    }
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.05] border border-white/15 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                  Correo de{' '}
                  {oauthModalProvider === 'google' ? 'Google' : 'Microsoft'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={oauthEmail}
                    onChange={(e) => setOauthEmail(e.target.value)}
                    placeholder={
                      oauthModalProvider === 'google'
                        ? 'tu.cuenta@gmail.com'
                        : 'tu.cuenta@outlook.com'
                    }
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.05] border border-white/15 text-sm text-white"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setOauthModalProvider(null)}
                  className="px-4 py-2.5 rounded-full border border-white/15 text-xs font-semibold text-[#A1A1AA] hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full bg-[#F5F5F7] hover:bg-white text-xs font-semibold text-[#1D1D1F] shadow-sm transition disabled:opacity-50"
                >
                  {submitting
                    ? 'Autenticando...'
                    : `Acceder con ${
                        oauthModalProvider === 'google' ? 'Google' : 'Microsoft'
                      }`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
