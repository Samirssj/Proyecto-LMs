import React, { Suspense, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { AlertCircle, X } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { SuspendedAccountScreen } from './components/auth/SuspendedAccountScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AnimatedIcon } from './components/common/AnimatedIcon';
import { invalidateAllCache } from './services/apiCache';
import { consumeOAuthErrorFromUrl } from './lib/supabase';

// Lazy loading de rutas para acelerar radicalmente la carga inicial (Code-Splitting)
const AuthPage = React.lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const CatalogPage = React.lazy(() =>
  import('./pages/CatalogPage').then((m) => ({ default: m.CatalogPage }))
);
const CourseDetailPage = React.lazy(() =>
  import('./pages/CourseDetailPage').then((m) => ({ default: m.CourseDetailPage }))
);
const CoursePlayerPage = React.lazy(() =>
  import('./pages/CoursePlayerPage').then((m) => ({ default: m.CoursePlayerPage }))
);
const CourseStudioPage = React.lazy(() =>
  import('./pages/CourseStudioPage').then((m) => ({ default: m.CourseStudioPage }))
);
const MessagesPage = React.lazy(() =>
  import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage }))
);
const MyLearningPage = React.lazy(() =>
  import('./pages/MyLearningPage').then((m) => ({ default: m.MyLearningPage }))
);
const ProfilePage = React.lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const AdminDashboardPage = React.lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

/**
 * Skeleton de carga translúcido con desenfoque de vidrio estilo Apple
 */
const RouteLoadingSkeleton: React.FC = () => (
  <div className="max-w-7xl mx-auto px-6 py-12 space-y-8 animate-pulse select-none" aria-busy="true">
    <div className="h-9 w-64 rounded-2xl bg-white/[0.08] dark:bg-white/[0.06]" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div className="h-64 rounded-3xl bg-white/[0.05] dark:bg-white/[0.03] border border-white/5" />
      <div className="h-64 rounded-3xl bg-white/[0.05] dark:bg-white/[0.03] border border-white/5" />
      <div className="h-64 rounded-3xl bg-white/[0.05] dark:bg-white/[0.03] border border-white/5" />
    </div>
  </div>
);

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  isInner?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Unhandled UI error in OpenLMS:', error, errorInfo);
  }

  handleResetAndClearCache = () => {
    try {
      invalidateAllCache();
    } catch {
      // ignore
    }
    this.setState({ hasError: false, error: undefined });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className={`${
            this.props.isInner ? 'py-16 px-6' : 'min-h-screen'
          } flex flex-col items-center justify-center p-6 text-center space-y-4`}
        >
          <div className="p-4 rounded-3xl bg-red-500/10 border border-red-500/20 backdrop-blur-xl">
            <AnimatedIcon name="error" className="w-14 h-14 shrink-0 drop-shadow-lg" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            {this.props.fallbackTitle || 'Ocurrió un inconveniente al cargar la vista'}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] max-w-md">
            Hemos protegido la aplicación. Puedes reintentar cargar esta sección, limpiar la caché temporal o navegar libremente por el catálogo.
          </p>

          {this.state.error && (
            <details
              open
              className="text-left text-xs bg-black/40 border border-white/10 rounded-2xl p-4 max-w-xl w-full text-slate-300 overflow-x-auto shadow-inner"
            >
              <summary className="cursor-pointer font-semibold text-red-400 hover:text-red-300 outline-none">
                Detalle del reporte técnico
              </summary>
              <pre className="mt-2.5 text-[11px] font-mono text-red-300 whitespace-pre-wrap leading-relaxed">
                {this.state.error.message || 'Error desconocido de renderizado'}
              </pre>
            </details>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleResetAndClearCache}
              className="touch-target px-5 py-2.5 rounded-full apple-btn-primary font-semibold text-xs transition active:scale-[0.98]"
            >
              Reintentar vista
            </button>
            <button
              type="button"
              onClick={() => {
                this.handleResetAndClearCache();
                window.location.reload();
              }}
              className="touch-target px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[var(--text-primary)] font-semibold text-xs transition active:scale-[0.98]"
            >
              Recargar página
            </button>
            <a
              href="/catalog"
              onClick={this.handleResetAndClearCache}
              className="touch-target px-5 py-2.5 rounded-full bg-black/10 dark:bg-white/5 border border-black/10 dark:border-white/10 text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-semibold text-xs transition active:scale-[0.98]"
            >
              Ir al Catálogo
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <RouteLoadingSkeleton />;
  }
  if (!user || user.is_admin !== true) {
    return <Navigate to="/catalog" replace />;
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  const { user, isSuspended } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isAuthRoute = location.pathname.startsWith('/auth');
  const [oauthErrorBanner, setOauthErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthRoute) return;
    const oauthErr = consumeOAuthErrorFromUrl();
    if (oauthErr) {
      setOauthErrorBanner(oauthErr.message);
    }
  }, [isAuthRoute, location.search, location.hash]);

  if (user && isSuspended) {
    return <SuspendedAccountScreen />;
  }

  if (isAuthRoute) {
    return (
      <Suspense fallback={<RouteLoadingSkeleton />}>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <AppShell>
      {oauthErrorBanner && (
        <div role="alert" className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="status-badge-error rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed break-words">{oauthErrorBanner}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => {
                  setOauthErrorBanner(null);
                  navigate('/auth');
                }}
                className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold transition"
              >
                Reintentar acceso
              </button>
              <button
                type="button"
                onClick={() => setOauthErrorBanner(null)}
                aria-label="Cerrar alerta de autenticación"
                className="touch-target p-2 rounded-full apple-btn-secondary transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
      <ErrorBoundary isInner>
        <Suspense fallback={<RouteLoadingSkeleton />}>
          <Routes>
            <Route path="/" element={<CatalogPage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/courses/:slug" element={<CourseDetailPage />} />
            <Route path="/learn/:courseSlug" element={<CoursePlayerPage />} />
            <Route path="/my-learning" element={<MyLearningPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/studio" element={<CourseStudioPage />} />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route path="*" element={<Navigate to="/catalog" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;

