import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Heart,
  Lock,
  MessageSquare,
  MonitorPlay,
  Play,
  Presentation,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { HybridImage } from '../components/common/HybridImage';
import { AnimatedIcon } from '../components/common/AnimatedIcon';
import { LessonAttachmentsPanel } from '../components/lessons/LessonAttachmentsPanel';
import { RichTextContent } from '../components/ui/RichTextContent';
import { stripHtmlToPlainText } from '../utils/richText';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  getCachedCourse,
  getCachedCourseOutline,
  getCachedStudentLearning,
} from '../services/apiCache';
import {
  getStreamingEmbedUrl,
  resolveLessonVideoUrl,
} from '../services/hybridFileService';
import {
  enrollInCourseFree,
  fetchCourseOutline,
  fetchLessonContent,
  isAuthSessionRequiredError,
  toggleCourseFavorite,
  unenrollFromCourse,
} from '../services/openLmsApi';
import type { CourseRecord, EnrollmentRecord, LessonRecord } from '../types/database';

export const CourseDetailPage: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const navigate = useNavigate();

  const cachedOutline = useMemo(
    () => getCachedCourseOutline(slug, user?.id),
    [slug, user?.id]
  );
  const cachedCourse = useMemo(
    () => cachedOutline?.course || getCachedCourse(slug, user?.id),
    [cachedOutline, slug, user?.id]
  );
  const cachedLearning = useMemo(() => (user ? getCachedStudentLearning(user.id) : null), [user?.id]);
  const cachedEnrollment = useMemo(() => {
    if (cachedOutline?.enrollment) return cachedOutline.enrollment;
    if (!cachedLearning || !cachedCourse) return null;
    return cachedLearning.enrollments.find((e) => e.course_id === cachedCourse.id) ?? null;
  }, [cachedOutline, cachedLearning, cachedCourse]);

  const [course, setCourse] = useState<CourseRecord | null>(cachedCourse);
  const [myEnrollment, setMyEnrollment] = useState<EnrollmentRecord | null>(cachedEnrollment);
  const [isFavorite, setIsFavorite] = useState(Boolean(cachedCourse?.is_favorite));
  // SWR: Si el curso ya está en caché (ej. prefetch en hover), no bloqueamos la UI con skeleton
  const [loading, setLoading] = useState<boolean>(!cachedCourse);
  const [enrolling, setEnrolling] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    const initMap: Record<string, boolean> = {};
    if (cachedCourse?.sections) {
      cachedCourse.sections.forEach((s) => {
        initMap[s.id] = true;
      });
    }
    return initMap;
  });
  const [previewModalLesson, setPreviewModalLesson] = useState<LessonRecord | null>(null);
  const [loadingPreviewLesson, setLoadingPreviewLesson] = useState(false);
  const [previewResolvedVideoUrl, setPreviewResolvedVideoUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const handleOpenPreviewLesson = async (lesson: LessonRecord) => {
    setPreviewModalLesson(lesson);
    setPreviewError(null);
    setPreviewResolvedVideoUrl(null);
    setLoadingPreviewLesson(true);
    try {
      const fullLesson = await fetchLessonContent(lesson.id);
      setPreviewModalLesson(fullLesson);
      if (fullLesson.lesson_type === 'video') {
        const videoUrl = await resolveLessonVideoUrl({
          content_url: fullLesson.content_url,
          recurso_archivo_id: fullLesson.recurso_archivo_id,
        });
        setPreviewResolvedVideoUrl(videoUrl);
      }
    } catch (err) {
      setPreviewError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el contenido de la previsualización.'
      );
    } finally {
      setLoadingPreviewLesson(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (!cachedCourse) {
      setLoading(true);
    }

    fetchCourseOutline(slug, user?.id)
      .then((outline) => {
        if (!active) return;
        const courseData = outline?.course || null;
        setCourse(courseData);
        setIsFavorite(Boolean(courseData?.is_favorite));
        setMyEnrollment(outline?.enrollment || null);

        if (courseData?.sections) {
          const initMap: Record<string, boolean> = {};
          courseData.sections.forEach((s) => {
            initMap[s.id] = true;
          });
          setExpandedSections(initMap);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, user?.id]);

  const formatDuration = (sec: number) => {
    const mins = Math.floor((sec || 0) / 60);
    const rem = (sec || 0) % 60;
    return `${mins}:${rem.toString().padStart(2, '0')} min`;
  };

  const isCourseOwner = Boolean(user && course && course.instructor_id === user.id);

  /**
   * RN01 & RN06 — Inscripción gratuita inmediata.
   * Si ya está inscrito (409 Conflict), redirige directamente al Course Player.
   * Si es el docente titular, abre la vista previa del aula sin auto-matricularse.
   */
  const handleFreeEnroll = async () => {
    if (!course) return;
    if (!user) {
      navigate('/auth');
      return;
    }
    if (isCourseOwner || myEnrollment) {
      navigate(`/learn/${course.slug}`);
      return;
    }

    setEnrolling(true);
    try {
      const res = await enrollInCourseFree({
        courseId: course.id,
        studentId: user.id,
      });
      setMyEnrollment(res.enrollment);
      navigate(`/learn/${course.slug}`);
    } catch (err) {
      console.error('[OpenLMS CourseDetailPage] Error al inscribirse:', err);
      alert(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la inscripción en Supabase.'
      );
      if (isAuthSessionRequiredError(err)) {
        navigate('/auth');
      }
    } finally {
      setEnrolling(false);
    }
  };

  const handleToggleFav = async () => {
    if (!course) return;
    if (!user) {
      navigate('/auth');
      return;
    }
    try {
      const next = await toggleCourseFavorite({
        courseId: course.id,
        userId: user.id,
      });
      setIsFavorite(next);
    } catch (err) {
      console.error('[OpenLMS CourseDetailPage] Error guardando favorito:', err);
      alert(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el favorito en Supabase.'
      );
      if (isAuthSessionRequiredError(err)) {
        navigate('/auth');
      }
    }
  };

  const handleUnenroll = async () => {
    if (!course || !user) return;
    const confirmed = window.confirm(
      `¿Estás seguro de que deseas desmatricularte del curso "${stripHtmlToPlainText(course.title)}"?\n\nEsta acción eliminará tu progreso y tu matrícula activa.`
    );
    if (!confirmed) return;

    try {
      await unenrollFromCourse({
        courseId: course.id,
        studentId: user.id,
      });
      setMyEnrollment(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al desmatricularse');
    }
  };

  const renderLessonTypeBadge = (type: LessonRecord['lesson_type']) => {
    if (type === 'video') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/[0.06] dark:bg-white/[0.08] text-[var(--text-secondary)] text-[11px] font-medium">
          <MonitorPlay className="w-3 h-3" /> Video
        </span>
      );
    }
    if (type === 'presentation') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400 text-[11px] font-medium">
          <Presentation className="w-3 h-3" /> Presentación
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
        <FileText className="w-3 h-3" /> Artículo
      </span>
    );
  };

  if (loading && !course) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-10 space-y-6">
        <div className="h-72 rounded-3xl openlms-surface-1 animate-pulse" />
        <div className="h-96 rounded-3xl openlms-surface-1 animate-pulse" />
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <AnimatedIcon name="alerta" className="w-16 h-16 mx-auto drop-shadow-md" />
        <h1 className="text-2xl font-bold">Curso no encontrado</h1>
        <Link
          to="/catalog"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full apple-btn-primary text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Catálogo</span>
        </Link>
      </div>
    );
  }

  const instProfile = course.instructor?.social_profile;

  return (
    <div className="max-w-[1360px] mx-auto px-0 sm:px-2 py-2 sm:py-4 pb-20 lg:pb-6 space-y-6 sm:space-y-8">
      {/* Enlace de regreso */}
      <div>
        <Link
          to="/catalog"
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Catálogo Público</span>
        </Link>
      </div>

      {/* CABECERA DEL CURSO + PANEL DE INSCRIPCIÓN GRATUITA (RN01, RN06) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Columna Izquierda: Información del Curso y Temario (8 cols) */}
        <div className="lg:col-span-8 space-y-6 sm:space-y-8 min-w-0">
          <div className="glass-card rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4 sm:space-y-5 border border-black/5 dark:border-white/10 shadow-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full glass-pill text-xs font-semibold text-[var(--text-primary)]">
                {course.area?.name || 'Área General'}
              </span>
              <span className="px-3 py-1 rounded-full glass-pill text-xs font-semibold text-[var(--status-success)] flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                <span>{course.free_preview_count ?? 0} lecciones en Preview Libre</span>
              </span>
              <span className="px-3 py-1 rounded-full glass-pill text-xs font-medium flex items-center gap-1.5 text-[var(--text-secondary)]">
                <Users className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>{course.enrolled_count ?? 0} estudiantes inscritos</span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight text-[var(--text-primary)]">
              <RichTextContent html={course.title} inline />
            </h1>

            <RichTextContent
              html={course.description}
              className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]"
            />

            {/* Tarjeta del Docente Autor */}
            <div className={`pt-4 border-t ${isLight ? 'border-black/[0.06]' : 'border-white/[0.08]'} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
              <div className="flex items-center gap-3.5">
                <HybridImage
                  archivoId={instProfile?.avatar_archivo_id}
                  fallbackUrl={instProfile?.avatar_url}
                  placeholderText={course.instructor?.full_name?.slice(0, 2) || 'DO'}
                  className="w-12 h-12 rounded-full object-cover ring-1 ring-white/15 dark:ring-white/15 light:ring-black/10 shrink-0 shadow-sm"
                />
                <div>
                  <span className="text-[11px] font-semibold tracking-wide block text-[var(--text-secondary)]">
                    Docente Titular del Curso
                  </span>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {course.instructor?.full_name || 'Docente OpenLMS'}
                  </h3>
                  {instProfile?.headline && (
                    <p className="text-xs text-[var(--text-tertiary)]">{instProfile.headline}</p>
                  )}
                </div>
              </div>

              {/* Enlaces sociales del docente */}
              <div className="flex items-center gap-2">
                {instProfile?.github_url && (
                  <a
                    href={instProfile.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="touch-target px-3.5 py-1.5 rounded-full glass-pill hover:glass-hover text-xs font-medium flex items-center gap-1.5 transition text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Code2 className="w-4 h-4" />
                    <span>GitHub</span>
                  </a>
                )}
                {instProfile?.website_url && (
                  <a
                    href={instProfile.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="touch-target px-3.5 py-1.5 rounded-full glass-pill hover:glass-hover text-xs font-medium flex items-center gap-1.5 transition text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Globe className="w-4 h-4" />
                    <span>Web</span>
                    <ExternalLink className="w-3 h-3 text-[var(--text-secondary)]" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* ACORDEÓN DE SECCIONES Y LECCIONES (RF09 CA2 & RN04) */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  Temario Interactivo y Previsualización Libre
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Las lecciones marcadas con <strong className="text-[var(--status-success)]">Preview Libre</strong>{' '}
                  se pueden reproducir ahora mismo sin cuenta ni matrícula.
                </p>
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                {course.sections?.length || 0} secciones · {course.lessons_count || 0}{' '}
                lecciones
              </span>
            </div>

            <div className="space-y-3">
              {(course.sections || []).map((section, idx) => {
                const isOpen = expandedSections[section.id] ?? true;
                return (
                  <div
                    key={section.id}
                    className="glass-regular rounded-2xl overflow-hidden shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSections((prev) => ({
                          ...prev,
                          [section.id]: !isOpen,
                        }))
                      }
                      className={`touch-target w-full px-5 py-4 flex items-center justify-between gap-4 transition text-left ${
                        isLight
                          ? 'hover:bg-black/[0.03]'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-full text-xs font-semibold tabular-nums flex items-center justify-center shrink-0 glass-ultra-thin text-[var(--text-primary)]">
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-sm sm:text-base truncate text-[var(--text-primary)]">
                          <RichTextContent html={section.title} inline />
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                          {section.lessons?.length || 0} lecciones
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-[var(--text-secondary)]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[var(--text-secondary)]" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className={`divide-y ${isLight ? 'divide-black/[0.05]' : 'divide-white/[0.05]'}`}>
                        {(section.lessons || []).map((lesson) => {
                          const canPlayFree = Boolean(lesson.is_free_preview);
                          return (
                            <div
                              key={lesson.id}
                              className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                                isLight ? 'hover:bg-black/[0.02]' : 'hover:bg-white/[0.02]'
                              }`}
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  {renderLessonTypeBadge(lesson.lesson_type)}
                                  <span className="text-xs tabular-nums inline-flex items-center gap-1 text-[var(--text-secondary)]">
                                    <Clock className="w-3 h-3" />
                                    {formatDuration(lesson.duration_seconds)}
                                  </span>
                                  {canPlayFree && (
                                    <span className="px-2.5 py-0.5 rounded-full status-badge-success text-[11px] font-semibold">
                                      Preview Libre
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm font-semibold text-[var(--text-primary)]">
                                  <RichTextContent html={lesson.title} inline />
                                </p>
                              </div>

                              <div className="shrink-0 flex items-center gap-2">
                                {canPlayFree ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPreviewLesson(lesson)}
                                    className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5 shadow-md transition"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>Reproducir Demo</span>
                                  </button>
                                ) : isCourseOwner || myEnrollment ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(
                                        `/learn/${course.slug}?lesson=${lesson.id}`
                                      )
                                    }
                                    className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold flex items-center gap-1.5 transition"
                                  >
                                    <Play className="w-3.5 h-3.5" />
                                    <span>{isCourseOwner ? 'Vista Previa' : 'Ir a Lección'}</span>
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full glass-ultra-thin text-xs text-[var(--text-secondary)]">
                                    <Lock className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                                    <span>Inscríbete gratis para desbloquear</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Columna Derecha: Tarjeta Fija de Inscripción Gratuita (4 cols — Cero Precios RN01) */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
          <div className="glass-regular rounded-3xl overflow-hidden shadow-2xl border border-white/[0.12] dark:border-white/[0.12] light:border-black/[0.08]">
            <div className="relative h-52 bg-zinc-900 m-2 rounded-2xl overflow-hidden">
              <HybridImage
                archivoId={course.thumbnail_archivo_id}
                fallbackUrl={course.thumbnail_url}
                placeholderText={stripHtmlToPlainText(course.title)}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end p-4">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-badge-overlay text-white text-xs font-semibold shadow-sm">
                  <CheckCircle2 className="w-4 h-4 text-[var(--status-success)]" />
                  <span>Acceso 100% Gratuito</span>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {isCourseOwner ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl glass-ultra-thin border border-white/15 space-y-1">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Eres el docente titular de este curso
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Tienes acceso completo al aula y a los mensajes de tus estudiantes sin necesidad de matricularte.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('/studio')}
                    className="touch-target w-full py-3.5 px-6 rounded-full apple-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Gestionar en Course Studio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/learn/${course.slug}`)}
                    className="touch-target w-full py-2.5 px-4 rounded-full apple-btn-secondary text-xs font-semibold flex items-center justify-center gap-2 transition"
                  >
                    <Play className="w-4 h-4" />
                    <span>Abrir Vista Previa del Aula</span>
                  </button>

                  <Link
                    to="/messages?tab=instructor"
                    className="touch-target w-full py-2.5 px-4 rounded-full apple-btn-secondary text-xs font-semibold flex items-center justify-center gap-2 transition"
                  >
                    <MessageSquare className="w-4 h-4 text-[var(--text-secondary)]" />
                    <span>Ver Mensajes de Mis Estudiantes</span>
                  </Link>
                </div>
              ) : myEnrollment ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl glass-ultra-thin border border-emerald-500/30 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-emerald-500 dark:text-emerald-400">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Ya estás matriculado
                      </span>
                      <span className="tabular-nums font-semibold">
                        {Math.round(myEnrollment.progress_percent)}% completado
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[var(--cta-bg)] transition-all duration-300"
                        style={{ width: `${myEnrollment.progress_percent}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/learn/${course.slug}`)}
                    className="touch-target w-full py-3.5 px-6 rounded-full apple-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Continuar Curso en Aula Virtual</span>
                  </button>

                  <Link
                    to={`/messages?courseId=${course.id}`}
                    className="touch-target w-full py-2.5 px-4 rounded-full apple-btn-secondary text-xs font-semibold transition flex items-center justify-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4 text-[var(--text-secondary)]" />
                    <span>Enviar Mensaje Directo al Docente</span>
                  </Link>

                  <button
                    type="button"
                    onClick={handleUnenroll}
                    className="touch-target w-full py-2 px-3 rounded-full border border-rose-500/30 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition flex items-center justify-center gap-1.5"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Desmatricularme de este curso</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={enrolling}
                    onClick={handleFreeEnroll}
                    className="touch-target w-full py-3.5 px-6 rounded-full apple-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>
                      {enrolling ? 'Inscribiendo...' : 'Inscribirme Gratis'}
                    </span>
                  </button>
                  <p className="text-[11px] text-center text-[var(--text-secondary)]">
                    Matrícula directa e instantánea sin pasarelas de pago ni tarjetas.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={handleToggleFav}
                className={`touch-target w-full py-2.5 px-4 rounded-full border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  isFavorite
                    ? 'status-badge-error'
                    : 'apple-btn-secondary'
                }`}
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                <span>
                  {isFavorite ? 'Guardado en Mis Favoritos' : 'Guardar en Favoritos'}
                </span>
              </button>

              <div className="pt-4 border-t border-[var(--border-subtle)] text-[var(--text-secondary)] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>Formato Multimedia:</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    Video · Slides · Artículo
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Sincronización de Segundo:</span>
                  <span className="font-medium text-[var(--status-success)]">Automática</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Chat Privado con Docente:</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    Incluido al inscribirte
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA INFERIOR STICKY PARA MÓVIL / PLEGABLE / TABLET VERTICAL (< 1024px) */}
      <div className="lg:hidden fixed inset-x-0 bottom-[calc(4.35rem+env(safe-area-inset-bottom))] md:bottom-3 z-30 px-3 sm:px-6 pointer-events-none">
        <div className="pointer-events-auto max-w-xl mx-auto rounded-2xl glass-thick border border-[var(--border-subtle)] shadow-2xl px-3 py-2.5 flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[var(--text-primary)] truncate">
              <RichTextContent html={course.title} inline />
            </p>
            <p className="text-[10px] font-semibold text-[var(--status-success)] truncate">
              {isCourseOwner
                ? 'Docente titular'
                : myEnrollment
                ? `${Math.round(myEnrollment.progress_percent)}% completado`
                : 'Acceso 100% Gratuito'}
            </p>
          </div>
          {isCourseOwner ? (
            <button
              type="button"
              onClick={() => navigate('/studio')}
              className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Course Studio</span>
            </button>
          ) : myEnrollment ? (
            <button
              type="button"
              onClick={() => navigate(`/learn/${course.slug}`)}
              className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Continuar Curso</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={enrolling}
              onClick={handleFreeEnroll}
              className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{enrolling ? 'Inscribiendo...' : 'Inscribirme Gratis'}</span>
            </button>
          )}
        </div>
      </div>

      {/* VISOR MODAL DE PREVISUALIZACIÓN LIBRE (RN04, RF09 — Sin exigir sesión) */}
      {previewModalLesson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl rounded-2xl sm:rounded-3xl openlms-surface-1 border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 bg-[var(--bg-surface-2)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full status-badge-success text-[11px] font-semibold">
                    MODO DEMO PÚBLICO · PREVIEW LIBRE
                  </span>
                  {renderLessonTypeBadge(previewModalLesson.lesson_type)}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate mt-1">
                  <RichTextContent html={previewModalLesson.title} inline />
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalLesson(null)}
                className="touch-target p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 bg-[var(--bg-surface-1)]">
              {loadingPreviewLesson ? (
                <div className="aspect-video rounded-2xl openlms-surface-2 flex flex-col items-center justify-center gap-3 animate-pulse">
                  <div className="w-8 h-8 rounded-full border-2 border-[var(--text-primary)] border-t-transparent animate-spin" />
                  <span className="text-xs text-[var(--text-secondary)]">
                    Cargando contenido de la lección bajo demanda...
                  </span>
                </div>
              ) : previewError ? (
                <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/30 text-sm text-red-300">
                  {previewError}
                </div>
              ) : previewModalLesson.lesson_type === 'video' ? (
                (() => {
                  const rawUrl = previewResolvedVideoUrl || previewModalLesson.content_url;
                  const streamingEmbed = getStreamingEmbedUrl(rawUrl);
                  return (
                    <div className="rounded-2xl overflow-hidden border border-white/10 bg-black aspect-video relative">
                      {streamingEmbed ? (
                        <iframe
                          src={streamingEmbed.embedUrl}
                          title={stripHtmlToPlainText(previewModalLesson.title)}
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      ) : (
                        <video
                          src={
                            rawUrl ||
                            'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
                          }
                          controls
                          autoPlay
                          preload="metadata"
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                  );
                })()
              ) : previewModalLesson.lesson_type === 'presentation' ? (
                <div className="space-y-4">
                  {previewModalLesson.image_urls &&
                  previewModalLesson.image_urls.length > 0 ? (
                    <div className="grid grid-cols-1 gap-4">
                      {previewModalLesson.image_urls.map((imgUrl, i) => (
                        <HybridImage
                          key={i}
                          fallbackUrl={imgUrl}
                          placeholderText={`Diapositiva ${i + 1}`}
                          className="w-full max-h-[420px] object-contain rounded-2xl border border-white/10 bg-white/[0.04]"
                        />
                      ))}
                    </div>
                  ) : null}
                  <div className="p-5 rounded-2xl openlms-surface-2 text-sm text-[var(--text-primary)]">
                    <RichTextContent
                      html={previewModalLesson.content_markdown}
                      fallback="Presentación interactiva en modo de previsualización libre."
                    />
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-2xl openlms-surface-2 space-y-4">
                  <RichTextContent
                    html={previewModalLesson.content_markdown}
                    className="text-sm leading-relaxed text-[var(--text-primary)]"
                  />
                  {previewModalLesson.image_urls &&
                    previewModalLesson.image_urls.map((url, idx) => (
                      <HybridImage
                        key={idx}
                        fallbackUrl={url}
                        placeholderText="Imagen técnica del artículo"
                        className="w-full max-h-96 object-cover rounded-xl border border-white/10"
                      />
                    ))}
                </div>
              )}

              {/* Materiales y recursos adjuntos en modo Preview Libre */}
              {!loadingPreviewLesson &&
                !previewError &&
                previewModalLesson.attachments &&
                previewModalLesson.attachments.length > 0 && (
                  <LessonAttachmentsPanel
                    attachments={previewModalLesson.attachments}
                    isLight={false}
                    compact
                  />
                )}
            </div>

            <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-2)] flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-[var(--text-secondary)]">
                ¿Te gustó esta lección? Inscríbete gratis para desbloquear todo el curso y
                guardar tu progreso.
              </span>
              <button
                type="button"
                onClick={() => {
                  setPreviewModalLesson(null);
                  handleFreeEnroll();
                }}
                className="touch-target px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold"
              >
                {isCourseOwner
                  ? 'Abrir Vista Previa del Aula'
                  : myEnrollment
                  ? 'Ir al Aula Virtual Completa'
                  : 'Inscribirme Gratis al Curso'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
