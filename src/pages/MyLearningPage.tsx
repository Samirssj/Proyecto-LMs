import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Heart,
  Play,
  UserMinus,
} from 'lucide-react';
import { CourseCard } from '../components/catalog/CourseCard';
import { HybridImage } from '../components/common/HybridImage';
import { AnimatedIcon } from '../components/common/AnimatedIcon';
import { RichTextContent } from '../components/ui/RichTextContent';
import { stripHtmlToPlainText } from '../utils/richText';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  getCachedAreas,
  getCachedStudentLearning,
} from '../services/apiCache';
import {
  fetchAreas,
  fetchStudentLearningState,
  unenrollFromCourse,
} from '../services/openLmsApi';
import {
  exportReportToCsv,
  exportReportToPdf,
  fetchRp01StudentProgress,
  fetchRp02EnrolledAndFavorites,
} from '../services/reportExportService';
import type {
  AreaRecord,
  CourseRecord,
  EnrollmentRecord,
  VwRp01StudentProgress,
  VwRp02EnrolledAndFavorites,
} from '../types/database';

export const MyLearningPage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<
    'in_progress' | 'completed' | 'grades' | 'favorites' | 'reports'
  >('in_progress');

  const cachedLearning = useMemo(() => (user ? getCachedStudentLearning(user.id) : null), [user?.id]);
  const cachedAreas = useMemo(() => getCachedAreas(), []);

  const [enrollments, setEnrollments] = useState<EnrollmentRecord[]>(
    cachedLearning?.enrollments ?? []
  );
  const [favoriteCourses, setFavoriteCourses] = useState<CourseRecord[]>(
    cachedLearning?.favoriteCourses ?? []
  );
  const [areas, setAreas] = useState<AreaRecord[]>(cachedAreas);
  // SWR: Si ya hay datos en caché, no mostramos skeletons bloqueantes
  const [loading, setLoading] = useState<boolean>(!cachedLearning);

  // Estado para Reporte RP01 (vw_rp01_student_progress)
  const [rp01CourseFilter, setRp01CourseFilter] = useState('all');
  const [rp01StatusFilter, setRp01StatusFilter] = useState<
    'all' | 'in_progress' | 'completed'
  >('all');
  const [rp01Rows, setRp01Rows] = useState<VwRp01StudentProgress[]>([]);

  // Estado para Reporte RP02 (vw_rp02_enrolled_and_favorites)
  const [rp02AreaFilter, setRp02AreaFilter] = useState('all');
  const [rp02StatusFilter, setRp02StatusFilter] = useState<
    'all' | 'enrolled' | 'favorites' | 'completed'
  >('all');
  const [rp02Rows, setRp02Rows] = useState<VwRp02EnrolledAndFavorites[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    setErrorBanner(null);
    const latestCached = getCachedStudentLearning(user.id);
    if (latestCached) {
      setEnrollments(latestCached.enrollments);
      setFavoriteCourses(latestCached.favoriteCourses);
      setLoading(false);
    } else {
      setLoading(true);
    }

    Promise.all([fetchStudentLearningState(user.id), fetchAreas()])
      .then(([state, areasList]) => {
        if (!active) return;
        setEnrollments(state.enrollments);
        setFavoriteCourses(state.favoriteCourses);
        setAreas(areasList);
      })
      .catch((err) => {
        if (!active) return;
        console.error('[OpenLMS MyLearningPage] Error cargando estado de aprendizaje:', err);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo sincronizar Mi Aprendizaje con Supabase.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, reloadTick]);

  const handleUnenroll = async (courseId: string, courseTitle: string) => {
    if (!user) return;
    const confirmed = window.confirm(
      `¿Estás seguro de que deseas desmatricularte del curso "${stripHtmlToPlainText(courseTitle)}"?\n\nEsta acción removerá el curso de tu lista activa y borrará tu avance actual.`
    );
    if (!confirmed) return;

    try {
      await unenrollFromCourse({ courseId, studentId: user.id });
      const updated = await fetchStudentLearningState(user.id);
      setEnrollments(updated.enrollments);
      setFavoriteCourses(updated.favoriteCourses);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al desmatricularse');
    }
  };

  // Cargar vistas RP01 y RP02 bajo demanda (SOLO cuando el usuario abre la pestaña de Reportes / Exportar PDF)
  useEffect(() => {
    if (!user || activeTab !== 'reports') return;
    fetchRp01StudentProgress({
      studentId: user.id,
      courseId: rp01CourseFilter,
      statusFilter: rp01StatusFilter,
    }).then(setRp01Rows);
  }, [user?.id, rp01CourseFilter, rp01StatusFilter, enrollments.length, activeTab]);

  useEffect(() => {
    if (!user || activeTab !== 'reports') return;
    fetchRp02EnrolledAndFavorites({
      userId: user.id,
      areaName: rp02AreaFilter,
      statusFilter: rp02StatusFilter,
    }).then(setRp02Rows);
  }, [
    user?.id,
    rp02AreaFilter,
    rp02StatusFilter,
    enrollments.length,
    favoriteCourses.length,
    activeTab,
  ]);

  const inProgressEnrollments = useMemo(
    () => enrollments.filter((e) => Number(e.progress_percent) < 100),
    [enrollments]
  );

  const completedEnrollments = useMemo(
    () => enrollments.filter((e) => Number(e.progress_percent) >= 100),
    [enrollments]
  );

  const handleExportRp01Pdf = () => {
    exportReportToPdf({
      reportCode: 'RP01',
      title: 'Reporte de Progreso Académico del Estudiante',
      subtitle: `Estudiante: ${user?.full_name || ''} (${user?.email || ''})`,
      headers: [
        'Curso',
        'Área Temática',
        '% Avance',
        'Lecciones Completadas',
        'Estado',
        'Última Actividad',
      ],
      rows: rp01Rows.map((r) => [
        stripHtmlToPlainText(r.course_title),
        r.area_name || 'General',
        `${Math.round(r.progress_percent)}%`,
        String(r.completed_lessons ?? 0),
        r.status || (r.progress_percent >= 100 ? 'Completado' : 'En curso'),
        new Date(r.last_activity_at).toLocaleString('es-ES'),
      ]),
      fileName: `OpenLMS_RP01_Progreso_${new Date().toISOString().slice(0, 10)}.pdf`,
    });
  };

  const handleExportRp02Pdf = () => {
    exportReportToPdf({
      reportCode: 'RP02',
      title: 'Reporte de Cursos Inscritos y Favoritos',
      subtitle: `Estudiante: ${user?.full_name || ''}`,
      headers: [
        'Curso',
        'Docente Titular',
        'Área Temática',
        '% Avance',
        'Inscrito',
        'Favorito',
        'Estado',
      ],
      rows: rp02Rows.map((r) => [
        stripHtmlToPlainText(r.course_title),
        r.instructor_name,
        r.area_name,
        `${Math.round(r.progress_percent)}%`,
        r.is_enrolled ? 'Sí' : 'No',
        r.is_favorite ? '★ Favorito' : 'No',
        r.status,
      ]),
      fileName: `OpenLMS_RP02_Inscritos_Favoritos_${new Date()
        .toISOString()
        .slice(0, 10)}.pdf`,
    });
  };

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl glass-pill flex items-center justify-center mx-auto text-[var(--text-primary)]">
          <BookOpen className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Inicia sesión para ver Mi Aprendizaje</h1>
        <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
          Guarda tu progreso lección por lección, marca tus cursos favoritos y descarga
          tus reportes oficiales en PDF.
        </p>
        <Link
          to="/auth"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full apple-btn-primary text-sm font-semibold"
        >
          <span>Iniciar Sesión o Crear Cuenta Gratis</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-0 sm:px-2 py-2 sm:py-4 space-y-6 sm:space-y-8">
      {errorBanner && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-400 flex items-center justify-between gap-3 flex-wrap"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="px-3 py-1 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold text-xs transition"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Cabecera */}
      <div className="glass-card rounded-2xl sm:rounded-3xl p-4 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6 shadow-xl">
        <div className="space-y-2 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            <span>Panel del Estudiante</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-[var(--text-primary)] break-words">
            Mi Aprendizaje — {user.full_name}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Continúa tus cursos exactamente en la lección y segundo donde los dejaste o
            exporta tus reportes académicos en PDF.
          </p>
        </div>

        {/* Métricas rápidas como Mini-Tarjetas de Vidrio Elegantes */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0 w-full lg:w-auto">
          <div className="p-2.5 sm:p-4 rounded-2xl text-center glass-pill shadow-sm min-w-0">
            <span className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] block tabular-nums">
              {inProgressEnrollments.length}
            </span>
            <span className="text-[10px] sm:text-xs font-medium text-[var(--text-secondary)] truncate block">En Curso</span>
          </div>
          <div className="p-2.5 sm:p-4 rounded-2xl text-center glass-pill shadow-sm min-w-0">
            <span className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--status-success)] block tabular-nums">
              {completedEnrollments.length}
            </span>
            <span className="text-[10px] sm:text-xs font-medium text-[var(--text-secondary)] truncate block">Completados</span>
          </div>
          <div className="p-2.5 sm:p-4 rounded-2xl text-center glass-pill shadow-sm min-w-0">
            <span className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--status-error)] block tabular-nums">
              {favoriteCourses.length}
            </span>
            <span className="text-[10px] sm:text-xs font-medium text-[var(--text-secondary)] truncate block">Favoritos</span>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Acción Separada de Exportar PDF */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        {/* Control Segmentado exclusivo para filtrar vistas (scroll horizontal táctil en pantallas estrechas) */}
        <div className="overflow-x-auto scrollbar-none max-w-full">
          <div className="segmented-control w-max">
            <button
              type="button"
              onClick={() => setActiveTab('in_progress')}
              className={`segmented-pill whitespace-nowrap ${
                activeTab === 'in_progress'
                  ? 'segmented-pill-active'
                  : 'segmented-pill-inactive'
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>En Curso ({inProgressEnrollments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('completed')}
              className={`segmented-pill whitespace-nowrap ${
                activeTab === 'completed'
                  ? 'segmented-pill-active'
                  : 'segmented-pill-inactive'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span>Completados ({completedEnrollments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('grades')}
              className={`segmented-pill whitespace-nowrap ${
                activeTab === 'grades'
                  ? 'segmented-pill-active'
                  : 'segmented-pill-inactive'
              }`}
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>
                Calificaciones (
                {
                  enrollments.filter(
                    (e) => e.final_score !== null && e.final_score !== undefined
                  ).length
                }
                )
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('favorites')}
              className={`segmented-pill whitespace-nowrap ${
                activeTab === 'favorites'
                  ? 'segmented-pill-active'
                  : 'segmented-pill-inactive'
              }`}
            >
              <Heart className="w-4 h-4 shrink-0" />
              <span>Favoritos ({favoriteCourses.length})</span>
            </button>
          </div>
        </div>

        {/* Botón Independiente de Vidrio para Exportar Reportes PDF */}
        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className={`touch-target px-4 py-2 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all ${
            activeTab === 'reports'
              ? 'apple-btn-primary shadow-sm'
              : 'apple-btn-secondary text-[var(--text-primary)] hover:glass-hover'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Exportar Reportes PDF</span>
        </button>
      </div>

      {/* CONTENIDO DE PESTAÑAS */}
      {loading && enrollments.length === 0 && favoriteCourses.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-72 rounded-2xl openlms-surface-1 animate-pulse"
            />
          ))}
        </div>
      ) : activeTab === 'in_progress' || activeTab === 'completed' ? (
        (() => {
          const list =
            activeTab === 'in_progress'
              ? inProgressEnrollments
              : completedEnrollments;

          if (list.length === 0) {
            return (
              <div className="openlms-card rounded-3xl p-12 text-center space-y-4">
                <AnimatedIcon
                  name={activeTab === 'in_progress' ? 'exito-curso' : 'exito-subida-archivo'}
                  className="w-16 h-16 mx-auto mb-1 drop-shadow-md"
                />
                <p className="text-base font-semibold">
                  {activeTab === 'in_progress'
                    ? 'Aún no tienes cursos activos en progreso.'
                    : 'Aún no has completado ningún curso al 100%.'}
                </p>
                <Link
                  to="/catalog"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold"
                >
                  <span>Explorar Catálogo Público Gratis</span>
                </Link>
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {list.map((enr) => {
                const c = enr.course;
                const slug = c?.slug || enr.course_id;
                const resumeUrl = enr.last_lesson_id
                  ? `/learn/${slug}?lesson=${enr.last_lesson_id}`
                  : `/learn/${slug}`;

                return (
                  <div
                    key={enr.id}
                    className="glass-card rounded-3xl overflow-hidden flex flex-col justify-between shadow-lg"
                  >
                    <div>
                      <div className="relative h-44 bg-white/[0.05]">
                        <HybridImage
                          archivoId={c?.thumbnail_archivo_id}
                          fallbackUrl={c?.thumbnail_url}
                          placeholderText={stripHtmlToPlainText(c?.title) || 'Curso'}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                        <span className="absolute top-3 left-3 px-3 py-1 rounded-full glass-badge-overlay text-[11px] font-semibold text-white">
                          {c?.area?.name || 'General'}
                        </span>
                      </div>

                      <div className="p-5 space-y-3">
                        <h3 className="text-base font-bold leading-snug line-clamp-2 text-[var(--text-primary)]">
                          <RichTextContent html={c?.title || 'Curso OpenLMS'} inline />
                        </h3>

                        {/* Barra de progreso (progress_percent) */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-medium">
                            <span className="text-[var(--text-secondary)]">Avance del curso</span>
                            <span
                              className={
                                enr.progress_percent >= 100
                                  ? 'text-[var(--status-success)] font-semibold'
                                  : 'text-[var(--text-primary)] font-semibold'
                              }
                            >
                              {Math.round(enr.progress_percent)}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 rounded-full ${
                                enr.progress_percent >= 100
                                  ? 'bg-[var(--status-success)]'
                                  : 'bg-[var(--text-primary)]'
                              }`}
                              style={{ width: `${enr.progress_percent}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          <Clock className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          <span>
                            Última actividad:{' '}
                            {new Date(
                              enr.last_activity_at || enr.enrolled_at
                            ).toLocaleDateString('es-ES')}
                          </span>
                        </div>

                        {enr.final_score !== null && enr.final_score !== undefined && (
                          <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[var(--text-secondary)]">Calificación</span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold tabular-nums ${
                                Number(enr.final_score) >= 70
                                  ? 'status-badge-success'
                                  : 'status-badge-error'
                              }`}
                            >
                              {enr.final_score}/100 ·{' '}
                              {Number(enr.final_score) >= 70 ? 'Aprobado' : 'No aprobado'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(resumeUrl)}
                        className="touch-target flex-1 py-2.5 px-5 rounded-full apple-btn-primary text-xs font-semibold flex items-center justify-center gap-2 shadow-sm"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Continuar donde lo dejé</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUnenroll(c?.id || enr.course_id, c?.title || 'este curso')}
                        className="touch-target p-2.5 rounded-full glass-action-btn text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:border-[var(--status-error-border)] transition shrink-0"
                        title="Desmatricularme de este curso"
                        aria-label="Desmatricularme de este curso"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()
      ) : activeTab === 'grades' ? (
        (() => {
          const gradedList = enrollments.filter(
            (e) => e.final_score !== null && e.final_score !== undefined
          );
          const passedList = gradedList.filter((e) => Number(e.final_score) >= 70);
          const avgScore =
            gradedList.length > 0
              ? Math.round(
                  (gradedList.reduce((acc, e) => acc + Number(e.final_score || 0), 0) /
                    gradedList.length) *
                    10
                ) / 10
              : null;

          return (
            <section className="glass-card rounded-3xl p-4 sm:p-6 lg:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
                <div className="space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Registro Académico · Solo Lectura
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                    Calificaciones y Retroalimentación Global
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    Consulta las calificaciones oficiales asignadas por tus docentes en cada curso matriculado.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0">
                  <div className="p-3 rounded-2xl glass-pill text-center min-w-0">
                    <span className="text-base sm:text-xl font-extrabold text-[var(--text-primary)] block tabular-nums">
                      {avgScore !== null ? `${avgScore}` : '—'}
                    </span>
                    <span className="text-[10px] sm:text-xs text-[var(--text-secondary)] block truncate">
                      Promedio
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl glass-pill text-center min-w-0">
                    <span className="text-base sm:text-xl font-extrabold text-[var(--text-primary)] block tabular-nums">
                      {gradedList.length}/{enrollments.length}
                    </span>
                    <span className="text-[10px] sm:text-xs text-[var(--text-secondary)] block truncate">
                      Evaluados
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl glass-pill text-center min-w-0">
                    <span className="text-base sm:text-xl font-extrabold text-[var(--status-success)] block tabular-nums">
                      {passedList.length}
                    </span>
                    <span className="text-[10px] sm:text-xs text-[var(--text-secondary)] block truncate">
                      Aprobados
                    </span>
                  </div>
                </div>
              </div>

              {enrollments.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Aún no estás matriculado en ningún curso.
                  </p>
                  <Link
                    to="/catalog"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold"
                  >
                    <span>Explorar Catálogo Público</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {enrollments.map((enr) => {
                    const c = enr.course;
                    const isGraded =
                      enr.final_score !== null && enr.final_score !== undefined;
                    const isPassed = isGraded && Number(enr.final_score) >= 70;

                    return (
                      <article
                        key={enr.id}
                        className="rounded-2xl openlms-surface-1 p-4 sm:p-5 space-y-3 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-14 h-10 sm:w-16 sm:h-12 rounded-xl overflow-hidden border border-[var(--border-subtle)] shrink-0">
                              <HybridImage
                                archivoId={c?.thumbnail_archivo_id}
                                fallbackUrl={c?.thumbnail_url}
                                placeholderText={c?.area?.name || 'Curso'}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <Link
                                to={`/courses/${c?.slug || enr.course_id}`}
                                className="text-sm font-bold text-[var(--text-primary)] hover:underline break-words block"
                              >
                                <RichTextContent html={c?.title || 'Curso OpenLMS'} inline />
                              </Link>
                              <p className="text-xs text-[var(--text-secondary)] truncate">
                                {c?.instructor?.full_name || 'Docente Titular'} · Avance{' '}
                                {Math.round(enr.progress_percent)}%
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1.5 shrink-0">
                            <span className="text-lg sm:text-xl font-extrabold text-[var(--text-primary)] tabular-nums">
                              {isGraded ? `${enr.final_score} / 100` : 'Pendiente'}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${
                                !isGraded
                                  ? 'status-badge-warning'
                                  : isPassed
                                  ? 'status-badge-success'
                                  : 'status-badge-error'
                              }`}
                            >
                              {!isGraded
                                ? 'Sin evaluar'
                                : isPassed
                                ? 'Aprobado'
                                : 'No aprobado'}
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl openlms-surface-2 px-3.5 py-2.5 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-secondary)]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              Retroalimentación del docente
                            </span>
                            {enr.graded_at && (
                              <span>
                                Evaluado el{' '}
                                {new Date(enr.graded_at).toLocaleDateString('es-ES', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </span>
                            )}
                          </div>
                          <p className="text-[var(--text-secondary)] leading-relaxed break-words">
                            {enr.grade_feedback ||
                              (isGraded
                                ? 'El docente registró tu calificación sin comentarios adicionales.'
                                : 'Tu docente aún no ha registrado una calificación para este curso.')}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()
      ) : activeTab === 'favorites' ? (
        favoriteCourses.length === 0 ? (
          <div className="openlms-card rounded-3xl p-12 text-center space-y-4">
            <AnimatedIcon name="alerta" className="w-16 h-16 mx-auto mb-1 drop-shadow-md" />
            <p className="text-base font-semibold">
              No tienes cursos guardados en tu lista de Favoritos (Wishlist).
            </p>
            <Link
              to="/catalog"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold"
            >
              <span>Explorar Cursos y Marcar Favoritos</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {favoriteCourses.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                onFavoriteToggled={(cid, next) => {
                  if (!next) {
                    setFavoriteCourses((prev) => prev.filter((c) => c.id !== cid));
                  }
                }}
                onFavoriteError={(msg) => setErrorBanner(msg)}
              />
            ))}
          </div>
        )
      ) : (
        /* MÓDULO DE EXPORTACIÓN DE REPORTES DEL ESTUDIANTE (RP01 Y RP02 — TABLA 19 ERS) */
        <div className="space-y-8">
          {/* REPORTE RP01 */}
          <div className="openlms-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  REPORTE ACADÉMICO
                </span>
                <h2 className="text-xl font-bold mt-0.5 text-[var(--text-primary)]">
                  Progreso del Estudiante
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Filtra por curso y estado académico, y exporta el documento oficial en
                  PDF o CSV.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={rp01CourseFilter}
                  onChange={(e) => setRp01CourseFilter(e.target.value)}
                  className="px-3.5 py-2 rounded-xl text-xs openlms-input"
                >
                  <option value="all">Todos mis cursos inscritos</option>
                  {enrollments.map((e) => (
                    <option key={e.course_id} value={e.course_id}>
                      {stripHtmlToPlainText(e.course?.title) || e.course_id}
                    </option>
                  ))}
                </select>

                <select
                  value={rp01StatusFilter}
                  onChange={(e) =>
                    setRp01StatusFilter(
                      e.target.value as 'all' | 'in_progress' | 'completed'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs openlms-input"
                >
                  <option value="all">Todos los estados</option>
                  <option value="in_progress">En curso (&lt; 100%)</option>
                  <option value="completed">Completado (100%)</option>
                </select>

                <button
                  type="button"
                  onClick={handleExportRp01Pdf}
                  className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportReportToCsv({
                      headers: [
                        'Curso',
                        'Área',
                        '% Avance',
                        'Lecciones Completadas',
                        'Estado',
                        'Última Actividad',
                      ],
                      rows: rp01Rows.map((r) => [
                        stripHtmlToPlainText(r.course_title),
                        r.area_name || 'General',
                        r.progress_percent,
                        r.completed_lessons ?? 0,
                        r.status || 'En curso',
                        r.last_activity_at,
                      ]),
                      fileName: 'OpenLMS_RP01_Progreso.csv',
                    })
                  }
                  className="touch-target px-3.5 py-2 rounded-full apple-btn-secondary text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Curso</th>
                    <th className="py-3 px-4">Área</th>
                    <th className="py-3 px-4">% Avance</th>
                    <th className="py-3 px-4">Lecciones Completadas</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Última Actividad</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {rp01Rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--text-secondary)]">
                        No hay registros de progreso para el filtro actual.
                      </td>
                    </tr>
                  ) : (
                    rp01Rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-semibold">
                          <RichTextContent html={row.course_title} inline />
                        </td>
                        <td className="py-3 px-4 text-[var(--text-secondary)]">
                          {row.area_name || 'General'}
                        </td>
                        <td className="py-3 px-4 tabular-nums font-semibold">
                          {Math.round(row.progress_percent)}%
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          {row.completed_lessons ?? 0}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              row.progress_percent >= 100
                                ? 'status-badge-success'
                                : 'status-badge-warning'
                            }`}
                          >
                            {row.progress_percent >= 100 ? 'Completado' : 'En curso'}
                          </span>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                          {row.last_activity_at
                            ? new Date(row.last_activity_at).toLocaleString('es-ES')
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* REPORTE RP02 */}
          <div className="openlms-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  REPORTE DE CURSOS
                </span>
                <h2 className="text-xl font-bold mt-0.5 text-[var(--text-primary)]">
                  Cursos Inscritos y Favoritos
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Filtra por área temática y estado de relación (inscrito / favorito) y
                  exporta en PDF.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={rp02AreaFilter}
                  onChange={(e) => setRp02AreaFilter(e.target.value)}
                  className="px-3.5 py-2 rounded-xl text-xs openlms-input"
                >
                  <option value="all">Todas las áreas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name}
                    </option>
                  ))}
                </select>

                <select
                  value={rp02StatusFilter}
                  onChange={(e) =>
                    setRp02StatusFilter(
                      e.target.value as 'all' | 'enrolled' | 'favorites' | 'completed'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs openlms-input"
                >
                  <option value="all">Todos (Inscritos + Favoritos)</option>
                  <option value="enrolled">Solo Inscritos</option>
                  <option value="favorites">Solo Favoritos (Wishlist)</option>
                  <option value="completed">Completados (100%)</option>
                </select>

                <button
                  type="button"
                  onClick={handleExportRp02Pdf}
                  className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Curso</th>
                    <th className="py-3 px-4">Docente</th>
                    <th className="py-3 px-4">Área Temática</th>
                    <th className="py-3 px-4">% Avance</th>
                    <th className="py-3 px-4">Marca Favorito</th>
                    <th className="py-3 px-4">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {rp02Rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--text-secondary)]">
                        No hay registros para el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    rp02Rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-semibold">
                          <RichTextContent html={row.course_title} inline />
                        </td>
                        <td className="py-3 px-4 text-[var(--text-secondary)]">
                          {row.instructor_name}
                        </td>
                        <td className="py-3 px-4 text-[var(--text-secondary)]">{row.area_name}</td>
                        <td className="py-3 px-4 tabular-nums">
                          {Math.round(row.progress_percent)}%
                        </td>
                        <td className="py-3 px-4">
                          {row.is_favorite ? (
                            <span className="text-[var(--status-error)] font-semibold">
                              ♥ Favorito
                            </span>
                          ) : (
                            <span className="text-[var(--text-secondary)]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/[0.1] text-[var(--text-primary)]">
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

