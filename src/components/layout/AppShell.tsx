import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  Compass,
  Download,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Search,
  Share,
  ShieldCheck,
  Sun,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { fetchPublishedCourses } from '../../services/openLmsApi';
import type { CourseRecord } from '../../types/database';
import { HybridImage } from '../common/HybridImage';
import { EnableInstructorModal } from '../modals/EnableInstructorModal';
import { RichTextContent } from '../ui/RichTextContent';
import { stripHtmlToPlainText } from '../../utils/richText';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    user,
    socialProfile,
    activeMode,
    setActiveMode,
    openTeachingModal,
    signOut,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    canInstall,
    showIosGuide,
    setShowIosGuide,
    promptInstall,
  } = usePwaInstall();
  const navigate = useNavigate();
  const location = useLocation();

  // Estado de conectividad offline (PWA Fallback amigable)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Menú móvil / tablet estilo Apple sheet
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Buscador expandible en móviles y plegables (< 640px)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  // Menú desplegable del Perfil de Usuario
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileDropdownRef = useRef<HTMLDivElement>(null);

  // Buscador predictivo Spotlight con autocompletado en tiempo real (RF11)
  const [searchQuery, setSearchQuery] = useState('');
  const [allPublishedCourses, setAllPublishedCourses] = useState<CourseRecord[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    fetchPublishedCourses({ currentUserId: user?.id })
      .then(setAllPublishedCourses)
      .catch(() => {
        // Silencioso en modo offline; conserva cursos en caché si existían
      });
  }, [user?.id, location.pathname]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
    setMobileSearchOpen(false);
    setShowSuggestions(false);
  }, [location.pathname]);

  useEffect(() => {
    if (mobileSearchOpen) {
      setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setShowSuggestions(false);
      }
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const suggestions = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    return (allPublishedCourses || [])
      .filter(
        (c) =>
          c &&
          c.is_published &&
          ((c.title && stripHtmlToPlainText(c.title).toLowerCase().includes(q)) ||
            (c.instructor?.full_name &&
              c.instructor.full_name.toLowerCase().includes(q)) ||
            (c.area?.name && c.area.name.toLowerCase().includes(q)))
      )
      .slice(0, 6);
  }, [allPublishedCourses, searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    setMobileSearchOpen(false);
    navigate(`/catalog?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const handleInstallClick = async () => {
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
    await promptInstall();
  };

  const isLight = theme === 'light';

  return (
    <div className="min-h-[100dvh] relative flex flex-col transition-colors duration-300 pwa-safe-x bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* ATMÓSFERA AMBIENTAL REFRACCIÓN VIDRIO APPLE (TOKENS NEUTROS GRAFITO Y PORCELANA) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10 select-none" aria-hidden="true">
        <div
          className="absolute -top-32 left-1/4 w-[540px] h-[540px] rounded-full blur-[140px]"
          style={{ background: 'var(--ambient-orb-1)' }}
        />
        <div
          className="absolute top-1/3 -right-20 w-[480px] h-[480px] rounded-full blur-[140px]"
          style={{ background: 'var(--ambient-orb-2)' }}
        />
        <div
          className="absolute -bottom-24 left-1/3 w-[560px] h-[560px] rounded-full blur-[140px]"
          style={{ background: 'var(--ambient-orb-3)' }}
        />
      </div>

      {/* HEADER ÚNICO FLOTANTE DE VIDRIO ESMERILADO (CON SOPORTE SAFE-AREA PWA) */}
      <header className="sticky top-0 z-50 w-full glass-thick border-b border-black/[0.05] dark:border-white/[0.08] transition-colors pwa-safe-top">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* 1. Izquierda: Marca y Logotipo Oficial */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            {/* Botón Hamburguesa en Mobile / Tablet */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden touch-target p-2 rounded-full glass-pill text-[var(--text-primary)] hover:glass-hover transition flex items-center justify-center"
              aria-label="Abrir menú de navegación"
            >
              <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <Link
              to="/catalog"
              className="flex items-center gap-2 sm:gap-2.5 select-none group min-w-0"
              aria-label="Ir al Catálogo de OpenLMS"
            >
              <img
                src="/logo.png"
                alt="OpenLMS Mascota"
                className="w-7 h-7 sm:w-9 sm:h-9 object-contain animate-mascot-float drop-shadow-sm transition-transform group-hover:scale-105 shrink-0"
              />
              <span className="font-semibold text-sm sm:text-lg tracking-tight text-[var(--text-primary)] truncate">
                OpenLMS
              </span>
            </Link>
          </div>

          {/* 2. Centro: Navegación Principal Fusionada (Desktop >= 1024px) */}
          <nav className="hidden lg:flex items-center gap-1.5 text-sm font-medium shrink-0">
            <NavLink
              to="/catalog"
              className={({ isActive }) =>
                `px-3.5 py-1.5 rounded-full whitespace-nowrap transition-all duration-200 ${
                  isActive
                    ? 'glass-nav-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`
              }
            >
              Explorar
            </NavLink>

            <NavLink
              to="/my-learning"
              className={({ isActive }) =>
                `px-3.5 py-1.5 rounded-full whitespace-nowrap transition-all duration-200 ${
                  isActive
                    ? 'glass-nav-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`
              }
            >
              Mi Aprendizaje
            </NavLink>

            <NavLink
              to="/messages"
              className={({ isActive }) =>
                `px-3.5 py-1.5 rounded-full whitespace-nowrap transition-all duration-200 ${
                  isActive
                    ? 'glass-nav-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`
              }
            >
              Mensajes
            </NavLink>

            {user?.is_instructor ? (
              <NavLink
                to="/studio"
                className={({ isActive }) =>
                  `px-3.5 py-1.5 rounded-full whitespace-nowrap inline-flex items-center gap-1.5 transition-all duration-200 ${
                    isActive
                      ? 'glass-nav-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`
                }
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Course Studio</span>
              </NavLink>
            ) : (
              <button
                type="button"
                onClick={openTeachingModal}
                className="px-3.5 py-1.5 rounded-full whitespace-nowrap inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all duration-200"
              >
                <GraduationCap className="w-3.5 h-3.5 opacity-80" />
                <span>Enseñar</span>
              </button>
            )}

            {user?.is_admin === true && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `px-3.5 py-1.5 rounded-full whitespace-nowrap inline-flex items-center gap-1.5 transition-all duration-200 ${
                    isActive
                      ? 'glass-nav-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`
                }
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin</span>
              </NavLink>
            )}
          </nav>

          {/* 3. Derecha: Utilidades Compactas (Spotlight Search + Theme Toggle + Perfil) */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Botón Buscador Expandible para Móviles y Plegables (< 640px) */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              className="sm:hidden touch-target p-2 rounded-full glass-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:glass-hover transition flex items-center justify-center shrink-0"
              aria-label={mobileSearchOpen ? 'Cerrar buscador' : 'Buscar cursos'}
              aria-expanded={mobileSearchOpen}
            >
              {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {/* Buscador Tipo Spotlight Apple (>= 640px) */}
            <div ref={searchContainerRef} className="hidden sm:block relative sm:w-52 md:w-64 lg:w-60 xl:w-72">
              <form onSubmit={handleSearchSubmit} className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-secondary)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Buscar..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-full text-xs sm:text-sm glass-pill text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-all focus:outline-none focus:border-[var(--border-strong)]"
                />
              </form>

              {/* Autocompletado Spotlight Flotante con Desenfoque Opaco */}
              {showSuggestions && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl glass-dropdown shadow-2xl overflow-hidden z-50">
                  <div className="px-3.5 py-1.5 border-b border-black/[0.05] dark:border-white/[0.08] flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                    <span>Sugerencias Spotlight</span>
                    <span>{suggestions.length} resultado(s)</span>
                  </div>
                  {suggestions.length === 0 ? (
                    <div className="p-3 text-xs text-[var(--text-secondary)] text-center">
                      No se encontraron cursos para "{searchQuery}"
                    </div>
                  ) : (
                    <div className="divide-y divide-black/[0.04] dark:divide-white/[0.05] max-h-72 overflow-y-auto">
                      {suggestions.map((course) => (
                        <button
                          key={course.id}
                          type="button"
                          onClick={() => {
                            setShowSuggestions(false);
                            navigate(`/courses/${course.slug}`);
                          }}
                          className="w-full text-left px-3.5 py-2.5 transition flex items-center gap-3 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                        >
                          <HybridImage
                            archivoId={course.thumbnail_archivo_id}
                            fallbackUrl={course.thumbnail_url}
                            placeholderText={course.area?.name || 'Curso'}
                            className="w-10 h-7 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold truncate text-[var(--text-primary)]">
                              <RichTextContent html={course.title} inline />
                            </p>
                            <p className="text-[11px] truncate text-[var(--text-secondary)]">
                              {course.instructor?.full_name || 'Docente OpenLMS'}
                            </p>
                          </div>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full status-badge-success shrink-0">
                            Gratis
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Toggle Dark / Light Mode Apple Minimalista */}
            <button
              type="button"
              onClick={toggleTheme}
              className="touch-target p-2 rounded-full glass-pill text-[var(--text-primary)] hover:glass-hover transition flex items-center justify-center shrink-0"
              title={theme === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
              aria-label="Conmutar tema"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Menú de Perfil (Avatar Dropdown) o Botón Acceder */}
            {user ? (
              <div ref={profileDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  className="touch-target flex items-center gap-1.5 sm:gap-2 p-1 sm:pl-1 sm:pr-2.5 rounded-full glass-pill hover:glass-hover transition cursor-pointer"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="true"
                  aria-label="Menú de perfil"
                >
                  <HybridImage
                    archivoId={socialProfile?.avatar_archivo_id}
                    fallbackUrl={socialProfile?.avatar_url}
                    placeholderText={user.full_name.slice(0, 2)}
                    className="w-7 h-7 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/20 shadow-sm"
                  />
                  <span className="hidden sm:inline text-xs font-medium max-w-[100px] truncate text-[var(--text-primary)]">
                    {user.full_name.split(' ')[0]}
                  </span>
                  <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-[var(--text-secondary)]" />
                </button>

                {/* Dropdown de Vidrio Esmerilado Opaco */}
                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl glass-dropdown shadow-2xl p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                    {/* Encabezado del usuario */}
                    <div className="px-3 py-2.5 border-b border-black/[0.05] dark:border-white/[0.08]">
                      <p className="text-xs font-semibold truncate text-[var(--text-primary)]">
                        {user.full_name}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate">
                        {user.email}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        {user.is_admin === true && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface-2)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Administrador</span>
                          </span>
                        )}
                        <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[var(--text-secondary)]">
                          {user.is_instructor ? 'Docente Verificado' : 'Estudiante'}
                        </span>
                      </div>
                    </div>

                    {/* Enlaces y Acciones */}
                    <div className="py-1 space-y-0.5 text-xs">
                      {user.is_admin === true && (
                        <Link
                          to="/admin"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition font-medium"
                        >
                          <ShieldCheck className="w-4 h-4 text-[var(--text-secondary)]" />
                          <span>Admin</span>
                        </Link>
                      )}

                      <Link
                        to="/profile"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition"
                      >
                        <User className="w-4 h-4 text-[var(--text-secondary)]" />
                        <span>Mi Perfil y Seguridad</span>
                      </Link>

                      {user.is_instructor ? (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            if (activeMode === 'studio') {
                              setActiveMode('student');
                              navigate('/my-learning');
                            } else {
                              setActiveMode('studio');
                              navigate('/studio');
                            }
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition text-left"
                        >
                          <span className="flex items-center gap-2.5">
                            <LayoutDashboard className="w-4 h-4 text-[var(--text-secondary)]" />
                            <span>
                              {activeMode === 'studio' ? 'Modo Estudiante' : 'Course Studio'}
                            </span>
                          </span>
                          <span className="text-[10px] text-[var(--text-tertiary)]">Alternar</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            openTeachingModal();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition text-left"
                        >
                          <GraduationCap className="w-4 h-4 text-[var(--text-secondary)]" />
                          <span>Enseñar en la Plataforma</span>
                        </button>
                      )}

                      {canInstall && (
                        <button
                          type="button"
                          onClick={handleInstallClick}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition text-left"
                        >
                          <Download className="w-4 h-4 text-[var(--text-secondary)]" />
                          <span>Instalar App</span>
                        </button>
                      )}
                    </div>

                    {/* Cerrar Sesión */}
                    <div className="pt-1 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          signOut();
                          navigate('/auth');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--status-error)] hover:bg-[var(--status-error-bg)] transition text-left text-xs font-medium"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Cerrar Sesión</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to="/auth"
                className="touch-target px-3 sm:px-4 py-1.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden min-[340px]:inline">Acceder</span>
              </Link>
            )}
          </div>
        </div>

        {/* Barra de Búsqueda Expandible para Móviles y Plegables (< 640px) */}
        {mobileSearchOpen && (
          <div className="sm:hidden px-3 pb-3 pt-1 border-t border-black/[0.05] dark:border-white/[0.08] animate-in fade-in slide-in-from-top-1 duration-150">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-secondary)]" />
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cursos, áreas o docentes..."
                className="w-full pl-9 pr-4 py-2 rounded-full text-xs glass-pill text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--border-strong)]"
              />
            </form>
            {searchQuery.trim().length > 0 && (
              <div className="mt-2 rounded-2xl glass-dropdown shadow-xl overflow-hidden max-h-60 overflow-y-auto">
                {suggestions.length === 0 ? (
                  <div className="p-3 text-xs text-[var(--text-secondary)] text-center">
                    No se encontraron cursos para "{searchQuery}"
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                    {suggestions.map((course) => (
                      <button
                        key={course.id}
                        type="button"
                        onClick={() => {
                          setMobileSearchOpen(false);
                          navigate(`/courses/${course.slug}`);
                        }}
                        className="w-full text-left px-3 py-2.5 transition flex items-center gap-2.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                      >
                        <HybridImage
                          archivoId={course.thumbnail_archivo_id}
                          fallbackUrl={course.thumbnail_url}
                          placeholderText={course.area?.name || 'Curso'}
                          className="w-9 h-6 rounded-md object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate text-[var(--text-primary)]">
                            <RichTextContent html={course.title} inline />
                          </p>
                          <p className="text-[10px] truncate text-[var(--text-secondary)]">
                            {course.instructor?.full_name || 'Docente OpenLMS'}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* AVISO DISCRETO OFFLINE (PWA SIN CONEXIÓN) */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="w-full px-3 py-2 text-center text-xs font-medium border-b border-[var(--border-subtle)] glass-thick flex items-center justify-center gap-2 text-[var(--text-secondary)]"
        >
          <WifiOff className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
          <span>Sin conexión — reconectando con OpenLMS...</span>
        </div>
      )}

      {/* OVERLAY / SHEET MÓVIL ESTILO APPLE (< 1024px) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-full max-h-[88dvh] glass-dropdown border-b border-black/10 dark:border-white/10 rounded-b-3xl p-4 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] flex flex-col z-10 shadow-2xl overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt="OpenLMS Mascota"
                  className="w-8 h-8 object-contain animate-mascot-float"
                />
                <span className="font-semibold text-lg text-[var(--text-primary)]">OpenLMS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="touch-target p-2 rounded-full glass-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                aria-label="Cerrar menú"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="py-4 space-y-1.5">
              <NavLink
                to="/catalog"
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition ${
                    isActive
                      ? 'glass-nav-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`
                }
              >
                <Compass className="w-5 h-5 shrink-0" />
                <span>Explorar Catálogo</span>
              </NavLink>

              <NavLink
                to="/my-learning"
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition ${
                    isActive
                      ? 'glass-nav-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`
                }
              >
                <BookOpen className="w-5 h-5 shrink-0" />
                <span>Mi Aprendizaje</span>
              </NavLink>

              <NavLink
                to="/messages"
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition ${
                    isActive
                      ? 'glass-nav-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`
                }
              >
                <MessageSquare className="w-5 h-5 shrink-0" />
                <span>Mensajes Directos</span>
              </NavLink>

              {user?.is_instructor ? (
                <NavLink
                  to="/studio"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition ${
                      isActive
                        ? 'glass-nav-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`
                  }
                >
                  <LayoutDashboard className="w-5 h-5 shrink-0" />
                  <span>Course Studio (Docente)</span>
                </NavLink>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openTeachingModal();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition text-left"
                >
                  <GraduationCap className="w-5 h-5 opacity-80 shrink-0" />
                  <span>Enseñar en la Plataforma</span>
                </button>
              )}

              {user?.is_admin === true && (
                <NavLink
                  to="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition ${
                      isActive
                        ? 'glass-nav-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`
                  }
                >
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <span>Admin</span>
                </NavLink>
              )}

              {user && (
                <NavLink
                  to="/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition ${
                      isActive
                        ? 'glass-nav-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`
                  }
                >
                  <User className="w-5 h-5 shrink-0" />
                  <span>Mi Perfil y Seguridad</span>
                </NavLink>
              )}

              {canInstall && (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium glass-pill text-[var(--text-primary)] hover:glass-hover transition text-left mt-2"
                >
                  <Download className="w-5 h-5 text-[var(--text-secondary)] shrink-0" />
                  <span>Instalar App</span>
                </button>
              )}
            </nav>

            {user ? (
              <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <HybridImage
                    archivoId={socialProfile?.avatar_archivo_id}
                    fallbackUrl={socialProfile?.avatar_url}
                    placeholderText={user.full_name.slice(0, 2)}
                    className="w-8 h-8 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/20 shrink-0"
                  />
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {user.full_name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    signOut();
                    navigate('/auth');
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[var(--status-error)] hover:bg-[var(--status-error-bg)] transition shrink-0"
                >
                  Cerrar Sesión
                </button>
              </div>
            ) : (
              <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                <Link
                  to="/auth"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-3 rounded-full apple-btn-primary text-center text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Acceder al Sistema</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTENIDO PRINCIPAL (PADDING COMPACTO EN PLEGABLES Y MARGEN INFERIOR PARA NAV MÓVIL) */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12">
        {children}
      </main>

      {/* BARRA DE NAVEGACIÓN INFERIOR FLOTANTE ESTILO iOS (< 768px) */}
      <nav
        aria-label="Navegación principal móvil"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden pointer-events-none px-2.5 sm:px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div
          className={`pointer-events-auto max-w-md mx-auto rounded-2xl glass-thick border border-black/10 dark:border-white/15 shadow-2xl px-1 py-1 grid ${
            user?.is_admin === true ? 'grid-cols-5' : 'grid-cols-4'
          } gap-0.5`}
        >
          <NavLink
            to="/catalog"
            className={({ isActive }) =>
              `min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all min-w-0 ${
                isActive
                  ? 'glass-nav-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`
            }
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-medium truncate max-w-full">Explorar</span>
          </NavLink>

          <NavLink
            to="/my-learning"
            className={({ isActive }) =>
              `min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all min-w-0 ${
                isActive
                  ? 'glass-nav-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`
            }
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-medium truncate max-w-full">Aprendizaje</span>
          </NavLink>

          <NavLink
            to="/messages"
            className={({ isActive }) =>
              `min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all min-w-0 ${
                isActive
                  ? 'glass-nav-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`
            }
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-medium truncate max-w-full">Mensajes</span>
          </NavLink>

          {user?.is_instructor ? (
            <NavLink
              to="/studio"
              className={({ isActive }) =>
                `min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all min-w-0 ${
                  isActive
                    ? 'glass-nav-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-medium truncate max-w-full">Studio</span>
            </NavLink>
          ) : (
            <NavLink
              to={user ? '/profile' : '/auth'}
              className={({ isActive }) =>
                `min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all min-w-0 ${
                  isActive
                    ? 'glass-nav-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <User className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-medium truncate max-w-full">
                {user ? 'Perfil' : 'Acceder'}
              </span>
            </NavLink>
          )}

          {user?.is_admin === true && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all min-w-0 ${
                  isActive
                    ? 'glass-nav-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-medium truncate max-w-full">Admin</span>
            </NavLink>
          )}
        </div>
      </nav>

      {/* GUÍA BREVE DE INSTALACIÓN PARA iOS SAFARI (SOLO BAJO SOLICITUD DEL USUARIO) */}
      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img src="/icons/icon-192x192.png" alt="OpenLMS" className="w-9 h-9 rounded-xl" />
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">Instalar OpenLMS</h2>
                  <p className="text-[11px] text-[var(--text-secondary)]">iOS y iPadOS (Safari)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="p-2 rounded-full glass-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                aria-label="Cerrar guía"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl glass-pill text-xs text-[var(--text-primary)] leading-relaxed flex items-start gap-2.5">
              <Share className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
              <span>
                Toca <strong>Compartir</strong> en la barra de Safari y selecciona{' '}
                <strong>«Añadir a pantalla de inicio»</strong> para usar OpenLMS como aplicación nativa.
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="touch-target w-full py-2.5 rounded-full apple-btn-primary text-xs font-semibold"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Modal Global de Activación de Rol Docente */}
      <EnableInstructorModal />
    </div>
  );
};
