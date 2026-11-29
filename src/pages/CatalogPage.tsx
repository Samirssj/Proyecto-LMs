import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Filter,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { CourseCard } from '../components/catalog/CourseCard';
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

export const CatalogPage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [searchParams, setSearchParams] = useSearchParams();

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

  // Ref para el Carrusel Editorial Horizontal con desplazamiento fluido Apple
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    if (courses.length === 0) {
      setLoading(true);
    }

    Promise.all([
      fetchAreas(),
      fetchPublishedCourses({ currentUserId: user?.id }),
      user
        ? fetchStudentLearningState(user.id)
        : Promise.resolve({ enrollments: [], favoriteCourses: [] }),
    ])
      .then(([areasList, publishedList, learningState]) => {
        if (!active) return;
        setAreas(areasList);
        setCourses(publishedList);
        setMyEnrollments(learningState.enrollments);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const filteredCourses = useMemo(() => {
    let list = courses.filter((c) => c.is_published);
    if (selectedAreaId !== 'all') {
      list = list.filter(
        (c) => c.area_id === selectedAreaId || c.area?.slug === selectedAreaId
      );
    }
    if (urlQuery.trim()) {
      const q = urlQuery.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.description && c.description.toLowerCase().includes(q)) ||
          (c.instructor?.full_name &&
            c.instructor.full_name.toLowerCase().includes(q)) ||
          (c.area?.name && c.area.name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [courses, selectedAreaId, urlQuery]);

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
    updateCourseFavoriteInCache(courseId, nextFav);
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, is_favorite: nextFav } : c))
    );
  };

  const handleScrollCarousel = (direction: 'left' | 'right') => {
    if (!carouselRef.current) return;
    const scrollAmount = 360;
    carouselRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  return (
    <div className="space-y-8">
      {/* 1. HERO COMPACTO Y EQUILIBRADO ESTILO APPLE (280px-320px) */}
      <section className="relative overflow-hidden rounded-[28px] glass-card p-6 sm:p-8 lg:p-10 shadow-xl border border-black/5 dark:border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Columna Izquierda: Mensaje Editorial y Propuesta de Valor */}
          <div className="lg:col-span-8 space-y-4">
            {/* Pill Minimalista de Valor en Línea */}
            <div className="inline-flex items-center gap-2 rounded-full glass-pill px-3.5 py-1 text-xs font-semibold text-[var(--text-secondary)] shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-[#FF9F0A]" />
              <span>100% Gratuito</span>
              <span>•</span>
              <span>Preview Libre</span>
              <span>•</span>
              <span>Sin Costos Ocultos</span>
            </div>

            {/* H1 Principal con Degradado Metálico Apple Titanium */}
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">
              Desarrolla tus habilidades tecnológicas{' '}
              <span className="block apple-titanium-gradient">
                y construye tu futuro
              </span>
            </h1>

            {/* Descripción Corta y Concisa */}
            <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
              Accede a cursos prácticos en ciberseguridad, inteligencia artificial, programación y software. Aprende a tu ritmo con lecciones multimedia, previsualización libre y sin barreras de entrada.
            </p>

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
          </div>

          {/* Columna Derecha: Mascota Laptop Graduada Integrada */}
          <div className="hidden lg:flex lg:col-span-4 items-center justify-center">
            <div className="relative flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-white/[0.04] dark:bg-white/[0.03] blur-2xl transform scale-110 pointer-events-none" />
              <img
                src="/logo.png"
                alt="OpenLMS Mascota"
                className="w-36 h-36 xl:w-40 xl:h-40 object-contain animate-mascot-float drop-shadow-md select-none cursor-pointer"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. BARRA DE FILTROS POR ÁREA TEMÁTICA (UNA SOLA VEZ, SIN REPETICIÓN NI CORTES) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            <Filter className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <span>Filtrar por Área Temática</span>
          </div>

          {urlQuery && (
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
            >
              Limpiar búsqueda: "{urlQuery}"
            </button>
          )}
        </div>

        {/* Fila de Píldoras Táctiles con estilo Apple Pro Monocromático */}
        <div className="flex items-center gap-2 flex-wrap py-1">
          <button
            type="button"
            onClick={() => setSelectedAreaId('all')}
            className={`touch-target px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all ${
              selectedAreaId === 'all'
                ? 'apple-chip-active'
                : 'glass-pill hover:glass-hover text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span>Todas las Áreas ({courses.length})</span>
          </button>

          {areas.map((area) => {
            const isSelected = selectedAreaId === area.id || selectedAreaId === area.slug;
            return (
              <button
                key={area.id}
                type="button"
                onClick={() => setSelectedAreaId(area.id)}
                className={`touch-target px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all ${
                  isSelected
                    ? 'apple-chip-active'
                    : 'glass-pill hover:glass-hover text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{area.name}</span>
              </button>
            );
          })}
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

        {/* Carrusel Desplazable Horizontalmente */}
        {loading && filteredCourses.length === 0 ? (
          <div className="flex gap-6 overflow-hidden py-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="shrink-0 w-[300px] sm:w-[330px] h-80 rounded-[24px] glass-card animate-pulse"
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
          <div
            ref={carouselRef}
            className="flex gap-6 overflow-x-auto pb-4 pt-1 snap-x snap-mandatory scroll-smooth"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                className="snap-start shrink-0 w-[290px] sm:w-[320px] md:w-[340px]"
              >
                <CourseCard
                  course={course}
                  onFavoriteToggled={handleFavoriteToggled}
                />
              </div>
            ))}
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
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
