import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code,
  Compass,
  Cpu,
  FileSpreadsheet,
  Filter,
  Layers,
  Network,
  Radio,
  RotateCw,
  Shield,
  Sparkles,
  Terminal,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { CourseCard } from '../components/catalog/CourseCard';
import { HybridImage } from '../components/common/HybridImage';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  getCachedAreas,
  getCachedPublishedCourses,
  getCachedStudentLearning,
  updateCourseFavoriteInCache,
} from '../services/apiCache';
import {
  fetchAreas,
  fetchPublishedCourses,
  fetchStudentLearningState,
} from '../services/openLmsApi';
import type { AreaRecord, CourseRecord, EnrollmentRecord } from '../types/database';

const MOTIVATIONAL_PHRASES = [
  'Domina la Ciberseguridad y Hacking Ético',
  'Crea Agentes de Inteligencia Artificial',
  'Construye Arquitectura de Software y Cloud',
  'Aprende Programación Python desde Cero',
  'Conviértete en Docente y Comparte tu Talento',
];

interface TerminalQuote {
  quote: string;
  author: string;
}

const TERMINAL_QUOTES: TerminalQuote[] = [
  {
    quote: 'Cualquiera puede inventar un sistema de seguridad tan ingenioso que él mismo no sepa cómo romperlo.',
    author: 'Bruce Schneier',
  },
  {
    quote: 'Talk is cheap. Show me the code.',
    author: 'Linus Torvalds',
  },
  {
    quote: 'La simplicidad es el requisito previo para la máxima confiabilidad.',
    author: 'Edsger W. Dijkstra',
  },
  {
    quote: 'El único modo de hacer un gran trabajo es amar lo que construyes.',
    author: 'Steve Jobs',
  },
  {
    quote: 'Primero resuelve el problema. Luego, escribe el código limpio.',
    author: 'John Johnson',
  },
  {
    quote: 'En ciberseguridad, no hay botón mágico: la disciplina y la ética lo son todo.',
    author: 'Kevin Mitnick',
  },
  {
    quote: 'Byte: Aprende tecnología hoy a tu propio ritmo, libre y sin límites.',
    author: 'OpenLMS Core v2.4',
  },
];

const renderAreaIcon = (area: AreaRecord, isSelected: boolean) => {
  const s = `${area.slug || ''} ${area.name || ''}`.toLowerCase();
  if (s.includes('seguridad') || s.includes('hack')) {
    return (
      <Shield
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#32D74B]'
          }`}
      />
    );
  }
  if (s.includes('intel') || s.includes('ia')) {
    return (
      <Cpu
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#0A84FF]'
          }`}
      />
    );
  }
  if (s.includes('software') || (s.includes('sistemas') && !s.includes('operativo'))) {
    return (
      <Code
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#BF5AF2]'
          }`}
      />
    );
  }
  if (s.includes('prog') || s.includes('python')) {
    return (
      <Terminal
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#FF9F0A]'
          }`}
      />
    );
  }
  if (s.includes('redes') || s.includes('network')) {
    return (
      <Network
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#30D158]'
          }`}
      />
    );
  }
  if (s.includes('dato') || s.includes('data')) {
    return (
      <BarChart3
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#64D2FF]'
          }`}
      />
    );
  }
  if (s.includes('operativo') || s.includes('os') || s.includes('linux')) {
    return (
      <Layers
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#FFD60A]'
          }`}
      />
    );
  }
  if (s.includes('cosas') || s.includes('iot')) {
    return (
      <Radio
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#FF375F]'
          }`}
      />
    );
  }
  if (s.includes('ofimatica') || s.includes('office') || s.includes('excel')) {
    return (
      <FileSpreadsheet
        className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1D1D1F] dark:text-[#111113]' : 'text-[#FF9F0A]'
          }`}
      />
    );
  }
  return <Sparkles className="w-3.5 h-3.5 text-[var(--text-secondary)]" />;
};

export const CatalogPage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [searchParams, setSearchParams] = useSearchParams();

  // Estados interactivos para las animaciones motivacionales
  const [activePhraseIndex, setActivePhraseIndex] = useState(0);

  // Terminal interactiva de frases para la mascota Byte (estilo CLI hacker/dev)
  const [terminalQuoteIndex, setTerminalQuoteIndex] = useState(0);
  const [terminalKey, setTerminalKey] = useState(0);
  const [isByteCollapsed, setIsByteCollapsed] = useState(false);

  const handleNextTerminalQuote = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setTerminalQuoteIndex((prev) => (prev + 1) % TERMINAL_QUOTES.length);
    setTerminalKey((prev) => prev + 1);
  };

  useEffect(() => {
    const phraseTimer = setInterval(() => {
      setActivePhraseIndex((prev) => (prev + 1) % MOTIVATIONAL_PHRASES.length);
    }, 3800);

    const quoteTimer = setInterval(() => {
      setTerminalQuoteIndex((prev) => (prev + 1) % TERMINAL_QUOTES.length);
      setTerminalKey((prev) => prev + 1);
    }, 6500);

    return () => {
      clearInterval(phraseTimer);
      clearInterval(quoteTimer);
    };
  }, []);

  const location = useLocation();
  const initialArea = searchParams.get('area') || 'all';
  const urlQuery = searchParams.get('q') || '';

  const initialCourses = useMemo(() => getCachedPublishedCourses(user?.id), [user?.id]);
  const initialAreas = useMemo(() => getCachedAreas(), []);
  const initialLearning = useMemo(
    () => (user ? getCachedStudentLearning(user.id) : null),
    [user?.id]
  );

  const [areas, setAreas] = useState<AreaRecord[]>(initialAreas);
  const [selectedAreaId, setSelectedAreaId] = useState<string>(initialArea);
  const [courses, setCourses] = useState<CourseRecord[]>(initialCourses);
  const [myEnrollments, setMyEnrollments] = useState<EnrollmentRecord[]>(
    initialLearning?.enrollments ?? []
  );
  // SWR: Solo muestra loading si NO hay datos precargados en caché
  const [loading, setLoading] = useState<boolean>(initialCourses.length === 0);

  // Fondo cinemático ambiental y rotación verdaderamente aleatoria de cursos
  const [bgCourseIndex, setBgCourseIndex] = useState(0);

  const pickRandomCourse = () => {
    if (!courses || courses.length === 0) return;
    if (courses.length === 1) {
      setBgCourseIndex(0);
      return;
    }
    setBgCourseIndex((prev) => {
      let next = Math.floor(Math.random() * courses.length);
      while (next === prev) {
        next = Math.floor(Math.random() * courses.length);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!courses || courses.length === 0) return;
    const bgTimer = setInterval(() => {
      pickRandomCourse();
    }, 6000);
    return () => clearInterval(bgTimer);
  }, [courses]);

  const activeBgCourse = courses && courses.length > 0 ? (courses[bgCourseIndex] || courses[0]) : null;

  // Ref para el Carrusel Editorial Horizontal con desplazamiento fluido Apple
  const carouselRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const currentUserId = user?.id ?? null;

  useEffect(() => {
    let active = true;
    setLoadError(null);
    if (courses.length === 0) {
      setLoading(true);
    }

    // 1) Carga principal en paralelo y sin bloqueos (Áreas + Catálogo ligero en 1 RPC)
    Promise.all([
      fetchAreas(),
      fetchPublishedCourses({ currentUserId }),
    ])
      .then(([areasList, publishedList]) => {
        if (!active) return;
        setAreas(areasList);
        setCourses(publishedList);
      })
      .catch((err) => {
        if (!active) return;
        console.error('[OpenLMS CatalogPage] Error consultando catálogo en Supabase:', err);
        setLoadError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el catálogo desde Supabase.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // 2) Datos secundarios (Recomendaciones por matrículas) cargados en paralelo sin bloquear las tarjetas
    if (currentUserId) {
      fetchStudentLearningState(currentUserId)
        .then((learningState) => {
          if (active) setMyEnrollments(learningState.enrollments);
        })
        .catch((err) => {
          console.error('[OpenLMS CatalogPage] Error cargando estado del estudiante:', err);
        });
    } else {
      setMyEnrollments([]);
    }

    return () => {
      active = false;
    };
  }, [currentUserId, location.key, reloadTick]);

  const filteredCourses = useMemo(() => {
    let list = (courses || []).filter((c) => Boolean(c.is_published));
    if (selectedAreaId !== 'all') {
      const selectedAreaObj = areas.find(
        (a) => a.id === selectedAreaId || a.slug === selectedAreaId
      );
      list = list.filter((c) => {
        const matchesId =
          c.area_id === selectedAreaId || c.area?.id === selectedAreaId;
        const matchesSlug =
          c.area?.slug === selectedAreaId ||
          (selectedAreaObj && c.area?.slug === selectedAreaObj.slug);
        const matchesName =
          selectedAreaObj &&
          c.area?.name?.toLowerCase() === selectedAreaObj.name?.toLowerCase();
        return matchesId || matchesSlug || matchesName;
      });
    }
    if (urlQuery.trim()) {
      const q = urlQuery.trim().toLowerCase();
      list = list.filter(
        (c) =>
          (c.title && c.title.toLowerCase().includes(q)) ||
          (c.description && c.description.toLowerCase().includes(q)) ||
          (c.instructor?.full_name &&
            c.instructor.full_name.toLowerCase().includes(q)) ||
          (c.area?.name && c.area.name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [courses, selectedAreaId, urlQuery, areas]);

  /**
   * RF04 CA2 — Sección "Recomendados para Ti":
   * Si el usuario ha iniciado sesión y tiene cursos inscritos, muestra cursos publicados
   * que pertenecen a las mismas áreas temáticas de sus cursos actuales.
   */
  const recommendedCourses = useMemo(() => {
    if (!user || myEnrollments.length === 0) return [];
    const enrolledCourseIds = new Set(myEnrollments.map((e) => e.course_id));
    const enrolledAreaIds = new Set(
      myEnrollments.map((e) => e.course?.area_id).filter(Boolean)
    );
    const matches = courses.filter(
      (c) =>
        c.is_published &&
        enrolledAreaIds.has(c.area_id) &&
        !enrolledCourseIds.has(c.id)
    );
    if (matches.length > 0) return matches.slice(0, 4);
    return courses.filter((c) => c.is_published && enrolledAreaIds.has(c.area_id)).slice(0, 4);
  }, [user, myEnrollments, courses]);

  const handleFavoriteToggled = (courseId: string, nextFav: boolean) => {
    updateCourseFavoriteInCache(courseId, nextFav, user?.id);
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, is_favorite: nextFav } : c))
    );
  };

  const handleScrollCarousel = (direction: 'left' | 'right') => {
    if (!carouselRef.current) return;
    const scrollAmount = 420;
    carouselRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  return (
    <div className="space-y-8">
      {(loadError || actionError) && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-400 flex items-center justify-between gap-3 flex-wrap shadow-sm"
        >
          <span>{loadError || actionError}</span>
          <div className="flex items-center gap-2">
            {(loadError || actionError)?.toLowerCase().includes('iniciar sesión') && (
              <Link
                to="/auth"
                className="px-3.5 py-1.5 rounded-full apple-btn-primary font-semibold text-xs transition"
              >
                Iniciar sesión
              </Link>
            )}
            {loadError && (
              <button
                type="button"
                onClick={() => setReloadTick((n) => n + 1)}
                className="px-3 py-1 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold text-xs transition"
              >
                Reintentar
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setActionError(null);
              }}
              className="p-1 rounded-full hover:bg-red-500/20 text-red-300 transition"
              aria-label="Cerrar alerta"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. HERO COMPACTO Y DINÁMICO CON FONDO DE CURSOS ALEATORIOS E IMÁGENES NÍTIDAS Y TERMINAL DE BYTE */}
      <section className="relative overflow-hidden rounded-[28px] glass-card p-6 sm:p-8 lg:p-10 shadow-xl border border-black/5 dark:border-white/10">
        {/* FONDO CINEMÁTICO: CURSO ALEATORIO CON IMAGEN DESTACADA Y NÍTIDA */}
        {activeBgCourse && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-[28px] select-none -z-0">
            {/* Imagen del curso aleatorio visible y nítida en el lateral derecho/central */}
            <div
              key={activeBgCourse.id}
              className="absolute right-0 top-0 bottom-0 w-full sm:w-2/3 lg:w-7/12 overflow-hidden transition-all duration-1000 ease-in-out animate-in fade-in"
            >
              <HybridImage
                archivoId={activeBgCourse.thumbnail_archivo_id}
                fallbackUrl={activeBgCourse.thumbnail_url}
                placeholderText={activeBgCourse.title}
                className={`w-full h-full object-cover object-center transition-all duration-1000 ${isLight ? 'opacity-40 saturate-125' : 'opacity-70 saturate-110'
                  }`}
              />
              {/* Degradado lateral suave para asegurar total legibilidad del texto en el lado izquierdo */}
              <div
                className={`absolute inset-0 ${isLight
                  ? 'bg-gradient-to-r from-[#F5F5F7] via-[#F5F5F7]/85 to-transparent'
                  : 'bg-gradient-to-r from-[#111113] via-[#111113]/85 to-transparent'
                  }`}
              />
              <div
                className={`absolute inset-0 ${isLight
                  ? 'bg-gradient-to-t from-[#F5F5F7] via-transparent to-[#F5F5F7]/40'
                  : 'bg-gradient-to-t from-[#111113] via-transparent to-[#111113]/40'
                  }`}
              />
            </div>
          </div>
        )}

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Columna Izquierda: Mensaje Editorial, Animación Motivacional, Botones y Ficha de Curso Aleatorio */}
          <div className="lg:col-span-8 xl:col-span-8 space-y-4">
            {/* H1 Principal con Animación Cíclica de Palabras Motivacionales (2 líneas balanceadas sin recorte) */}
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl lg:text-[2rem] xl:text-[2.25rem] font-extrabold leading-[1.18] tracking-tight text-[var(--text-primary)] text-balance">
                <span className="block">Desarrolla tus habilidades y</span>
                <span className="block mt-1 min-h-[2.4em] sm:min-h-[1.25em]">
                  <span
                    key={activePhraseIndex}
                    className="inline-block apple-titanium-gradient animate-in fade-in slide-in-from-bottom-2 duration-500 font-extrabold pb-0.5"
                  >
                    {MOTIVATIONAL_PHRASES[activePhraseIndex]}
                  </span>
                </span>
              </h1>
            </div>

            {/* Descripción Corta y Concisa */}
            <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
              Accede a formación libre en ciberseguridad, inteligencia artificial, programación y software. Aprende a tu ritmo con lecciones multimedia, previsualización libre y sin barreras de entrada.
            </p>

            {/* Botones de Acción para Visitantes y Estudiantes */}
            <div className="flex items-center gap-3 pt-1 flex-wrap">
              {!user ? (
                <>
                  <Link
                    to="/auth"
                    className="touch-target px-5 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-md hover:scale-[1.02] active:scale-95 transition"
                  >
                    <Sparkles className="w-4 h-4 text-[#FF9F0A]" />
                    <span>Empezar a Aprender Gratis</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => carouselRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="touch-target px-4 py-2.5 rounded-full glass-pill hover:glass-hover text-xs sm:text-sm font-medium text-[var(--text-primary)] transition"
                  >
                    Explorar Cursos
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => carouselRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="touch-target px-5 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-md hover:scale-[1.02] active:scale-95 transition"
                  >
                    <span>Explorar Catálogo</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <Link
                    to="/my-learning"
                    className="touch-target px-4 py-2.5 rounded-full glass-pill hover:glass-hover text-xs sm:text-sm font-medium text-[var(--text-primary)] transition"
                  >
                    Mi Aprendizaje
                  </Link>
                </>
              )}
            </div>

            {/* Badges de Valor Integrados en Línea */}
            <div className="flex items-center gap-4 pt-1 flex-wrap text-xs text-[var(--text-secondary)] font-medium">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                <span>Cursos Abiertos</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#32D74B]" />
                <span>Previsualización sin Cuenta</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#FF9F0A]" />
                <span>Lecciones Multimedia</span>
              </span>
            </div>

            {/* Ficha Visual Interactiva del Curso Aleatorio en Exhibición */}
            {activeBgCourse && (
              <div className="pt-2">
                <Link
                  to={`/courses/${activeBgCourse.slug || activeBgCourse.id}`}
                  className="inline-flex items-center gap-3.5 p-2 pr-4 rounded-2xl glass-card border border-white/20 dark:border-white/10 hover:border-emerald-500/50 hover:scale-[1.02] active:scale-95 transition-all shadow-xl group/preview bg-black/40 backdrop-blur-md"
                  title={`Ver curso: ${activeBgCourse.title}`}
                >
                  <div className="w-16 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-black/50 border border-white/10 shadow-inner">
                    <HybridImage
                      archivoId={activeBgCourse.thumbnail_archivo_id}
                      fallbackUrl={activeBgCourse.thumbnail_url}
                      placeholderText={activeBgCourse.title}
                      className="w-full h-full object-cover group-hover/preview:scale-110 transition-transform duration-500"
                    />
                  </div>
                  <div className="min-w-0 text-left">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>{activeBgCourse.area?.name || 'Tecnología'}</span>
                    </div>
                    <h4 className="text-xs font-bold text-[var(--text-primary)] truncate max-w-[200px] sm:max-w-xs md:max-w-md">
                      {activeBgCourse.title}
                    </h4>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate max-w-[200px] sm:max-w-xs md:max-w-md">
                      {activeBgCourse.instructor?.full_name || 'Docente OpenLMS'}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-emerald-400 group-hover/preview:translate-x-1 transition-transform ml-auto flex-shrink-0" />
                </Link>
              </div>
            )}
          </div>

          {/* Columna Derecha: Vista despejada y luminosa de la portada del curso aleatorio */}
          <div className="hidden lg:flex lg:col-span-4 xl:col-span-4 items-end justify-end pr-2 pb-2 pointer-events-none">
            {activeBgCourse && (
              <Link
                to={`/courses/${activeBgCourse.slug || activeBgCourse.id}`}
                className="pointer-events-auto glass-card bg-black/50 dark:bg-black/60 backdrop-blur-md border border-white/15 rounded-2xl p-3 sm:p-4 text-right max-w-xs shadow-2xl hover:scale-[1.03] transition-all group/hero-focus"
                title={`Explorar curso: ${activeBgCourse.title}`}
              >
                <span className="text-[10px] font-mono text-emerald-400 font-bold uppercase tracking-wider block mb-1">
                  En Portada • {activeBgCourse.area?.name || 'Tecnología'}
                </span>
                <p className="text-xs font-bold text-white line-clamp-2 group-hover/hero-focus:text-emerald-300 transition-colors">
                  {activeBgCourse.title}
                </p>
                <div className="inline-flex items-center gap-1.5 text-[11px] text-[#FF9F0A] font-semibold mt-2">
                  <span>Ver curso completo</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover/hero-focus:translate-x-1 transition-transform" />
                </div>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* 2. CARRUSEL CONTINUO SUAVE E INFINITO DE ÁREAS TEMÁTICAS ESTILO APPLE */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            <Filter className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <span>Áreas</span>

            {selectedAreaId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedAreaId('all')}
                className="inline-flex items-center gap-1 ml-2 text-[11px] font-medium text-[#0A84FF] hover:underline transition"
              >
                <X className="w-3 h-3" />
                <span>Ver todas</span>
              </button>
            )}
          </div>

          {urlQuery && (
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline mr-1"
            >
              Limpiar: "{urlQuery}"
            </button>
          )}
        </div>

        {/* Carrusel con Movimiento Continuo Infinito y Pausa al Hover */}
        <div className="relative overflow-hidden group/areas py-1 select-none">
          {/* Sombras de desvanecimiento suave a la izquierda y derecha para efecto infinito fluido */}
          <div
            className={`pointer-events-none absolute left-0 top-0 bottom-0 w-10 z-10 bg-gradient-to-r hidden sm:block ${isLight
              ? 'from-[#F5F5F7] to-transparent'
              : 'from-[#111113] to-transparent'
              }`}
            aria-hidden="true"
          />
          <div
            className={`pointer-events-none absolute right-0 top-0 bottom-0 w-10 z-10 bg-gradient-to-l hidden sm:block ${isLight
              ? 'from-[#F5F5F7] to-transparent'
              : 'from-[#111113] to-transparent'
              }`}
            aria-hidden="true"
          />

          <div className="openlms-marquee-track flex items-center gap-2.5 w-max">
            {/* Duplicamos el listado para un desplazamiento continuo 100% fluido y sin saltos */}
            {[...areas, ...areas].map((area, idx) => {
              const isSelected = selectedAreaId === area.id || selectedAreaId === area.slug;
              const icon = renderAreaIcon(area, isSelected);

              return (
                <button
                  key={`${area.id}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedAreaId((prev) =>
                      prev === area.id || prev === area.slug ? 'all' : area.id
                    );
                  }}
                  className={`touch-target shrink-0 px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all duration-200 flex items-center gap-2 shadow-sm ${isSelected
                    ? 'apple-chip-active scale-[1.02]'
                    : 'glass-pill hover:glass-hover text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95'
                    }`}
                  title={
                    isSelected
                      ? 'Pulsar para deseleccionar y ver todos los cursos'
                      : `Filtrar por ${area.name}`
                  }
                >
                  {icon}
                  <span>{area.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. CARRUSEL PRINCIPAL DE CURSOS ESTILO EDITORIAL APPLE ("Cursos Destacados y Nuevos") */}
      <section className="space-y-4">
        {/* Cabecera del Carrusel con Título y Controles Apple < y > */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[var(--text-secondary)]" />
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {selectedAreaId === 'all' && !urlQuery
                  ? 'Cursos Destacados y Nuevos en la Plataforma'
                  : 'Cursos Seleccionados'}
              </h2>
              <p className="text-xs text-[var(--text-tertiary)]">
                {filteredCourses.length} curso(s) disponible(s) con acceso inmediato
              </p>
            </div>
          </div>

          {/* Botones Circulares de Vidrio Esmerilado Apple (< y >) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleScrollCarousel('left')}
              className="touch-target w-9 h-9 sm:w-10 sm:h-10 rounded-full glass-pill hover:glass-hover flex items-center justify-center text-[var(--text-primary)] transition active:scale-95 shadow-sm"
              title="Desplazar hacia la izquierda"
              aria-label="Desplazar carrusel hacia la izquierda"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => handleScrollCarousel('right')}
              className="touch-target w-9 h-9 sm:w-10 sm:h-10 rounded-full glass-pill hover:glass-hover flex items-center justify-center text-[var(--text-primary)] transition active:scale-95 shadow-sm"
              title="Desplazar hacia la derecha"
              aria-label="Desplazar carrusel hacia la derecha"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Carrusel Desplazable Horizontalmente Estilo Apple Editorial */}
        {loading && filteredCourses.length === 0 ? (
          <div className="flex gap-6 overflow-hidden py-2 no-scrollbar">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="shrink-0 w-[310px] sm:w-[350px] md:w-[380px] lg:w-[400px] h-84 rounded-[24px] glass-card animate-pulse"
              />
            ))}
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="glass-card rounded-[24px] p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              No se encontraron cursos publicados con este filtro.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedAreaId('all');
                setSearchParams({});
              }}
              className="touch-target px-5 py-2 rounded-full apple-btn-primary text-xs font-semibold"
            >
              Ver todos los cursos
            </button>
          </div>
        ) : (
          <div className="relative group/carousel">
            <div
              ref={carouselRef}
              className="flex gap-6 overflow-x-auto pb-4 pt-1 snap-x snap-mandatory scroll-smooth no-scrollbar"
            >
              {filteredCourses.map((course) => (
                <div
                  key={course.id}
                  className="snap-start shrink-0 w-[310px] sm:w-[350px] md:w-[380px] lg:w-[400px] transition-transform duration-300 hover:scale-[1.01]"
                >
                  <CourseCard
                    course={course}
                    onFavoriteToggled={handleFavoriteToggled}
                    onFavoriteError={(msg) => setActionError(msg)}
                  />
                </div>
              ))}
            </div>

            {/* Sombra de desvanecimiento editorial Apple en el borde derecho (indica carrusel continuo) */}
            <div
              className={`pointer-events-none absolute right-0 top-0 bottom-4 w-12 sm:w-16 bg-gradient-to-l transition-opacity duration-300 hidden sm:block ${isLight
                ? 'from-[#F5F5F7] via-[#F5F5F7]/40 to-transparent'
                : 'from-[#111113] via-[#111113]/40 to-transparent'
                }`}
              aria-hidden="true"
            />
          </div>
        )}
      </section>

      {/* 4. SECCIÓN "RECOMENDADOS PARA TI" (RF04 CA2 - Grilla Adaptable) */}
      {user && recommendedCourses.length > 0 && selectedAreaId === 'all' && !urlQuery && (
        <section className="space-y-4 pt-4 border-t border-black/[0.05] dark:border-white/[0.08]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="w-5 h-5 text-[var(--text-secondary)]" />
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                  Recomendados para Ti
                </h2>
                <p className="text-xs text-[var(--text-tertiary)]">
                  Basado en las áreas temáticas de tus cursos inscritos
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {recommendedCourses.map((course) => (
              <CourseCard
                key={`rec-${course.id}`}
                course={course}
                onFavoriteToggled={handleFavoriteToggled}
                onFavoriteError={(msg) => setActionError(msg)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 5. VISTA DE GRILLA COMPLETA CUANDO SE REALIZA UNA BÚSQUEDA TEXTUAL */}
      {urlQuery && filteredCourses.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-black/[0.05] dark:border-white/[0.08]">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Resultados de Búsqueda ({filteredCourses.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredCourses.map((course) => (
              <CourseCard
                key={`grid-${course.id}`}
                course={course}
                onFavoriteToggled={handleFavoriteToggled}
                onFavoriteError={(msg) => setActionError(msg)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 6. MASCOTA BYTE EN UN CANTO DE LA PÁGINA (WIDGET FLOTANTE COMPACTO Y ADECUADO PARA LA VISTA) */}
      <aside
        aria-label="Asistente Byte"
        className="fixed bottom-5 right-5 z-40 select-none flex flex-col items-end gap-2 group/byte-widget"
      >
        {/* Terminal Speech Bubble de Byte */}
        {!isByteCollapsed && (
          <div
            key={terminalKey}
            onClick={() => handleNextTerminalQuote()}
            className="relative max-w-[280px] sm:max-w-[320px] p-3 sm:p-3.5 rounded-2xl bg-[#0B101E]/95 backdrop-blur-md border border-slate-700/80 shadow-2xl cursor-pointer hover:border-emerald-500/50 hover:scale-[1.02] transition-all duration-300 animate-in fade-in slide-in-from-bottom-2 group/terminal"
            title="Haz clic para ver otra frase motivacional o tip"
          >
            {/* Header de la Terminal: Botón Recargar Naranja y Botón Minimizar */}
            <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#32D74B] animate-pulse" />
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Byte Terminal v2.4
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => handleNextTerminalQuote(e)}
                  className="p-1 rounded-full border border-[#FF9F0A] text-[#FF9F0A] hover:bg-[#FF9F0A]/10 hover:rotate-180 transition-all duration-500 shadow-sm"
                  title="Siguiente frase"
                >
                  <RotateCw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsByteCollapsed(true);
                  }}
                  className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
                  title="Minimizar viñeta"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Contenido Terminal Monospace */}
            <div className="font-mono text-[11px] sm:text-xs text-gray-100 leading-relaxed pr-1">
              <span className="text-[#00FF66] font-bold mr-1.5 select-none">$</span>
              <span className="break-words">
                {TERMINAL_QUOTES[terminalQuoteIndex].quote}
              </span>
              <span className="inline-block w-1.5 h-3.5 bg-[#00FF66] ml-1 animate-pulse align-middle" />
            </div>

            {/* Autor en Comentario de Terminal */}
            <div className="mt-2 font-mono text-[10px] text-slate-400 select-none">
              # {TERMINAL_QUOTES[terminalQuoteIndex].author}
            </div>

            {/* Flecha / Apéndice hacia Byte */}
            <div className="absolute -bottom-1.5 right-6 w-3 h-3 rotate-45 bg-[#0B101E] border-r border-b border-slate-700/80" />
          </div>
        )}

        {/* Mascota Laptop Byte compacta (Tamaño adecuado para lista/vista) */}
        <div
          onClick={() => {
            if (isByteCollapsed) {
              setIsByteCollapsed(false);
            } else {
              handleNextTerminalQuote();
            }
          }}
          className="relative flex items-center justify-center cursor-pointer p-1 group/mascot"
          title={isByteCollapsed ? 'Toca a Byte para abrir consejos y frases' : 'Toca a Byte para interactuar'}
        >
          <div className="absolute inset-0 rounded-full bg-emerald-500/[0.12] dark:bg-emerald-500/[0.08] blur-xl transform scale-125 pointer-events-none group-hover/mascot:scale-150 transition-transform" />
          <img
            src="/logo.png"
            alt="Byte Mascota"
            className="w-16 h-16 sm:w-20 sm:h-20 object-contain animate-mascot-float drop-shadow-2xl group-hover:scale-110 group-active:scale-95 transition-transform duration-200"
          />
          {isByteCollapsed && (
            <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#FF9F0A] border-2 border-[#111113] animate-pulse" />
          )}
        </div>
      </aside>
    </div>
  );
};
