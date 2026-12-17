import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  FileText,
  Lock,
  Maximize2,
  MessageSquare,
  MonitorPlay,
  Presentation,
  Send,
  UserMinus,
} from 'lucide-react';
import { HybridImage } from '../components/common/HybridImage';
import { AnimatedIcon } from '../components/common/AnimatedIcon';
import { LessonAttachmentsPanel } from '../components/lessons/LessonAttachmentsPanel';
import { RichTextContent } from '../components/ui/RichTextContent';
import { isLikelyHtml, stripHtmlToPlainText } from '../utils/richText';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchLessonImagesWithBlobs,
  getStreamingEmbedUrl,
  resolveLessonVideoUrl,
} from '../services/hybridFileService';
import {
  enrollInCourseFree,
  fetchCourseOutline,
  fetchLessonContent,
  fetchLessonProgressMap,
  saveLessonProgress,
  sendCourseDirectMessage,
  unenrollFromCourse,
} from '../services/openLmsApi';
import {
  getCachedCourse,
  getCachedCourseOutline,
  getCachedLessonContent,
} from '../services/apiCache';
import type {
  CourseRecord,
  EnrollmentRecord,
  LessonProgressRecord,
  LessonRecord,
} from '../types/database';

export const CoursePlayerPage: React.FC = () => {
  const { courseSlug = '' } = useParams<{ courseSlug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const navigate = useNavigate();

  const cachedOutline = useMemo(
    () => getCachedCourseOutline(courseSlug, user?.id),
    [courseSlug, user?.id]
  );
  const cachedCourse = useMemo(
    () => cachedOutline?.course || getCachedCourse(courseSlug, user?.id),
    [cachedOutline, courseSlug, user?.id]
  );

  const [course, setCourse] = useState<CourseRecord | null>(cachedCourse);
  const [enrollment, setEnrollment] = useState<EnrollmentRecord | null>(
    cachedOutline?.enrollment || null
  );
  const [progressMap, setProgressMap] = useState<Record<string, LessonProgressRecord>>({});
  const [activeLesson, setActiveLesson] = useState<LessonRecord | null>(() => {
    if (!cachedCourse?.sections?.[0]?.lessons?.[0]) return null;
    const requestedId = searchParams.get('lesson');
    if (requestedId) {
      for (const s of cachedCourse.sections) {
        for (const l of s.lessons || []) {
          if (l.id === requestedId) {
            return getCachedLessonContent(l.id) || l;
          }
        }
      }
    }
    const first = cachedCourse.sections[0].lessons[0];
    return getCachedLessonContent(first.id) || first;
  });
  const [loadingLessonContent, setLoadingLessonContent] = useState(false);
  const [lessonBinaryImages, setLessonBinaryImages] = useState<
    Array<{ archivoId: string; caption: string; blobUrl: string }>
  >([]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [mobileTab, setMobileTab] = useState<'syllabus' | 'notes' | 'chat'>('syllabus');

  // Mensajería rápida al docente desde el Aula Virtual
  const [quickMessage, setQuickMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [msgFeedback, setMsgFeedback] = useState<string | null>(null);

  // SWR: Si el curso ya está en caché, no mostramos skeleton
  const [loading, setLoading] = useState<boolean>(!cachedCourse);
  const [savingProgress, setSavingProgress] = useState(false);
  const [resumedSecondNotice, setResumedSecondNotice] = useState<number | null>(null);

  // Resolución reactiva de videos (soporta IndexedDB local, BYTEA y URLs públicas)
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState<string | null>(null);
  const [resolvingVideo, setResolvingVideo] = useState(false);
  const [unenrolling, setUnenrolling] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const presentationRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef<number>(0);

  // Detección de enlaces externos embebibles (YouTube, Vimeo)
  const streamingEmbed = useMemo(
    () => getStreamingEmbedUrl(activeLesson?.content_url || resolvedVideoUrl),
    [activeLesson?.content_url, resolvedVideoUrl]
  );

  // Lista plana de todas las lecciones del curso
  const allLessons = useMemo(() => {
    if (!course?.sections) return [];
    const list: LessonRecord[] = [];
    for (const s of course.sections) {
      for (const l of s.lessons || []) {
        list.push(l);
      }
    }
    return list;
  }, [course]);

  // Descarga bajo demanda del contenido de la lección activa (cacheado en memoria -> 0 ms al alternar)
  const activeLessonId = activeLesson?.id || null;
  useEffect(() => {
    if (!activeLessonId) return;
    const cachedFull = getCachedLessonContent(activeLessonId);
    if (cachedFull) {
      setActiveLesson((prev) =>
        prev &&
        prev.id === cachedFull.id &&
        prev.content_url === cachedFull.content_url &&
        prev.content_markdown === cachedFull.content_markdown
          ? prev
          : cachedFull
      );
      setLoadingLessonContent(false);
      return;
    }

    let isMounted = true;
    setLoadingLessonContent(true);

    fetchLessonContent(activeLessonId)
      .then((fullLesson) => {
        if (!isMounted) return;
        setActiveLesson((prev) => (prev?.id === fullLesson.id ? fullLesson : prev));
      })
      .catch((err) => {
        console.warn('[OpenLMS CoursePlayerPage] Error cargando contenido de lección:', err);
      })
      .finally(() => {
        if (isMounted) setLoadingLessonContent(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeLessonId]);

  // Resolver automáticamente la URL de video cada vez que cambia la lección
  useEffect(() => {
    if (!activeLesson || activeLesson.lesson_type !== 'video') {
      setResolvedVideoUrl(null);
      return;
    }
    if (loadingLessonContent && !activeLesson.content_url && !activeLesson.recurso_archivo_id) {
      setResolvingVideo(true);
      return;
    }

    let isMounted = true;
    setResolvingVideo(true);

    resolveLessonVideoUrl({
      content_url: activeLesson.content_url,
      recurso_archivo_id: activeLesson.recurso_archivo_id,
    })
      .then((url) => {
        if (isMounted) {
          setResolvedVideoUrl(url);
          setResolvingVideo(false);
        }
      })
      .catch((err) => {
        console.warn('Error resolviendo video:', err);
        if (isMounted) {
          setResolvedVideoUrl(
            'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
          );
          setResolvingVideo(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [
    activeLesson?.id,
    activeLesson?.lesson_type,
    activeLesson?.content_url,
    activeLesson?.recurso_archivo_id,
    loadingLessonContent,
  ]);

  const handleUnenrollCourse = async () => {
    if (!course || !user) return;
    const confirmed = window.confirm(
      `¿Estás seguro de que deseas desmatricularte del curso "${stripHtmlToPlainText(course.title)}"?\n\nSe eliminará tu inscripción activa y el registro de tu progreso en este curso.`
    );
    if (!confirmed) return;

    setUnenrolling(true);
    try {
      await unenrollFromCourse({
        courseId: course.id,
        studentId: user.id,
      });
      navigate('/my-learning');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al desmatricularse');
    } finally {
      setUnenrolling(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (!cachedCourse) {
      setLoading(true);
    }

    fetchCourseOutline(courseSlug, user?.id)
      .then(async (outline) => {
        if (!active || !outline?.course) return;
        const courseData = outline.course;
        setCourse(courseData);

        const flat: LessonRecord[] = [];
        for (const s of courseData.sections || []) {
          for (const l of s.lessons || []) flat.push(l);
        }

        let currentEnrollment: EnrollmentRecord | null = outline.enrollment;
        let progMap: Record<string, LessonProgressRecord> = {};

        if (user) {
          const isCourseOwner = courseData.instructor_id === user.id;
          // Si el usuario autenticado NO es el docente titular y entra al aula virtual sin matrícula previa,
          // aseguramos su matrícula gratuita (RN01). El docente nunca se auto-matricula en su propio curso.
          if (!currentEnrollment && !isCourseOwner) {
            const enrolledRes = await enrollInCourseFree({
              courseId: courseData.id,
              studentId: user.id,
            });
            currentEnrollment = enrolledRes.enrollment;
          }

          if (currentEnrollment) {
            progMap = await fetchLessonProgressMap(currentEnrollment.id);
          }
        }

        if (!active) return;
        setEnrollment(currentEnrollment);
        setProgressMap(progMap);

        const requestedLessonId = searchParams.get('lesson');
        const resumeLessonId = currentEnrollment?.last_lesson_id;

        const chosen =
          flat.find((l) => l.id === requestedLessonId) ||
          flat.find((l) => l.id === resumeLessonId) ||
          flat[0] ||
          null;

        setActiveLesson(chosen ? getCachedLessonContent(chosen.id) || chosen : null);
      })
      .catch((err) => {
        console.error('[OpenLMS CoursePlayerPage] Error cargando curso o matrícula:', err);
        if (active) {
          setMsgFeedback(
            err instanceof Error
              ? err.message
              : 'Error al sincronizar el aula virtual con Supabase.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [courseSlug, user?.id]);

  // Cargar imágenes binarias BYTEA cuando cambia la lección activa
  useEffect(() => {
    if (!activeLesson) return;
    setSlideIndex(0);
    setResumedSecondNotice(null);

    fetchLessonImagesWithBlobs(activeLesson.id).then((imgs) => {
      setLessonBinaryImages(imgs);
    });

    const saved = progressMap[activeLesson.id]?.last_position_seconds || 0;
    lastSavedSecRef.current = saved;
    if (saved > 3 && activeLesson.lesson_type === 'video') {
      setResumedSecondNotice(saved);
    }
  }, [activeLesson?.id]);

  const handleVideoLoadedMetadata = () => {
    if (!videoRef.current || !activeLesson) return;
    const savedSec = progressMap[activeLesson.id]?.last_position_seconds || 0;
    if (savedSec > 2 && savedSec < (videoRef.current.duration || 99999) - 3) {
      videoRef.current.currentTime = savedSec;
    }
  };

  /**
   * RF06 CA2 — Sincroniza periódicamente el segundo exacto del video en public.lesson_progress
   */
  const handleVideoTimeUpdate = async () => {
    if (!videoRef.current || !activeLesson || !enrollment || !course) return;
    const currentSec = Math.floor(videoRef.current.currentTime);
    if (Math.abs(currentSec - lastSavedSecRef.current) >= 5) {
      lastSavedSecRef.current = currentSec;
      try {
        const res = await saveLessonProgress({
          enrollmentId: enrollment.id,
          courseId: course.id,
          lessonId: activeLesson.id,
          lastPositionSeconds: currentSec,
          totalCourseLessonsCount: allLessons.length,
        });
        setProgressMap((prev) => ({
          ...prev,
          [activeLesson.id]: res.lessonProgress,
        }));
      } catch (err) {
        console.error('[OpenLMS CoursePlayerPage] Error guardando segundo de video:', err);
      }
    }
  };

  /**
   * RF06 CA1 & CA3 — Marca o desmarca la lección como completada y recalcula progress_percent (0..100%)
   */
  const handleToggleComplete = async () => {
    if (!activeLesson || !enrollment || !course) {
      navigate('/auth');
      return;
    }
    setSavingProgress(true);
    try {
      const currentlyCompleted = Boolean(progressMap[activeLesson.id]?.is_completed);
      const currentSec = videoRef.current
        ? Math.floor(videoRef.current.currentTime)
        : progressMap[activeLesson.id]?.last_position_seconds || 0;

      const res = await saveLessonProgress({
        enrollmentId: enrollment.id,
        courseId: course.id,
        lessonId: activeLesson.id,
        isCompleted: !currentlyCompleted,
        lastPositionSeconds: currentSec,
        totalCourseLessonsCount: allLessons.length,
      });

      setProgressMap((prev) => ({
        ...prev,
        [activeLesson.id]: res.lessonProgress,
      }));
      setEnrollment((prev) =>
        prev ? { ...prev, progress_percent: res.updatedProgressPercent } : prev
      );
    } catch (err) {
      console.error('[OpenLMS CoursePlayerPage] Error guardando avance de lección:', err);
      alert(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el progreso en Supabase.'
      );
    } finally {
      setSavingProgress(false);
    }
  };

  const handleSelectLesson = (lesson: LessonRecord) => {
    if (!enrollment && !lesson.is_free_preview) {
      navigate('/auth');
      return;
    }
    setActiveLesson(lesson);
    setSearchParams({ lesson: lesson.id });
  };

  const handleSendQuickMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !course || !quickMessage.trim()) return;
    setSendingMsg(true);
    setMsgFeedback(null);
    try {
      await sendCourseDirectMessage({
        courseId: course.id,
        senderId: user.id,
        receiverId: course.instructor_id,
        messageText: quickMessage,
      });
      setQuickMessage('');
      setMsgFeedback('Mensaje enviado al docente titular. Puedes ver el hilo en /messages.');
    } catch (err) {
      setMsgFeedback(
        err instanceof Error ? err.message : 'Error al enviar mensaje'
      );
    } finally {
      setSendingMsg(false);
    }
  };

  const formatTime = (sec: number) => {
    const m = Math.floor((sec || 0) / 60);
    const s = Math.floor((sec || 0) % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Renderizador de Markdown técnico con soporte de bloques de código
  const renderMarkdownContent = (md: string | null) => {
    if (!md) return null;
    if (isLikelyHtml(md)) {
      return (
        <RichTextContent
          html={md}
          className="text-sm leading-relaxed text-[var(--text-primary)]"
        />
      );
    }
    const parts = md.split(/(```[\s\S]*?```)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        const lines = part.slice(3, -3).trim().split('\n');
        const firstLine = lines[0]?.trim() || '';
        const hasLang = /^[a-zA-Z0-9_-]+$/.test(firstLine);
        const code = hasLang ? lines.slice(1).join('\n') : lines.join('\n');
        return (
          <div
            key={idx}
            className="my-4 rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-deep)]"
          >
            {hasLang && (
              <div className="px-4 py-1.5 bg-[var(--bg-surface-2)] border-b border-[var(--border-subtle)] text-[11px] font-mono uppercase text-[var(--text-secondary)]">
                {firstLine}
              </div>
            )}
            <pre className="p-4 text-xs sm:text-sm font-mono text-emerald-300 overflow-x-auto leading-relaxed">
              <code>{code}</code>
            </pre>
          </div>
        );
      }

      return (
        <div key={idx} className="space-y-3">
          {part.split('\n\n').map((para, pIdx) => {
            const trimmed = para.trim();
            if (!trimmed) return null;
            if (trimmed.startsWith('# ')) {
              return (
                <h2 key={pIdx} className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] pt-2">
                  {trimmed.slice(2)}
                </h2>
              );
            }
            if (trimmed.startsWith('## ')) {
              return (
                <h3 key={pIdx} className="text-lg font-bold text-[var(--text-primary)] pt-2">
                  {trimmed.slice(3)}
                </h3>
              );
            }
            if (trimmed.startsWith('### ')) {
              return (
                <h4 key={pIdx} className="text-base font-semibold text-[var(--text-primary)] pt-1">
                  {trimmed.slice(4)}
                </h4>
              );
            }
            return (
              <p
                key={pIdx}
                className="text-sm sm:text-base text-[var(--text-primary)]/90 leading-relaxed whitespace-pre-line"
              >
                {trimmed}
              </p>
            );
          })}
        </div>
      );
    });
  };

  if (loading && !course) {
    return (
      <div className="max-w-[1440px] mx-auto p-6 space-y-6">
        <div className="h-96 rounded-3xl bg-white/[0.04] animate-pulse" />
      </div>
    );
  }

  if (!course || !activeLesson) {
    return (
      <div className="max-w-4xl mx-auto p-12 text-center space-y-4">
        <h1 className="text-2xl font-bold">Aula Virtual no disponible</h1>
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

  const isCurrentCompleted = Boolean(progressMap[activeLesson.id]?.is_completed);
  const currentIndex = allLessons.findIndex((l) => l.id === activeLesson.id);
  const prevLesson = currentIndex > 0 ? allLessons[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < allLessons.length - 1
      ? allLessons[currentIndex + 1]
      : null;

  // Combinar imágenes BYTEA y URLs para presentaciones / artículos
  const combinedImages = [
    ...lessonBinaryImages.map((b) => ({ url: b.blobUrl, caption: b.caption })),
    ...(activeLesson.image_urls || []).map((u) => ({
      url: u,
      caption: stripHtmlToPlainText(activeLesson.title),
    })),
  ];

  return (
    <div className="max-w-[1360px] mx-auto px-0 sm:px-2 py-2 sm:py-4 space-y-4 sm:space-y-6">
      {/* Barra superior del Aula Virtual */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-3 sm:pb-4 border-b border-black/10 dark:border-white/[0.08]">
        <div className="space-y-1 min-w-0">
          <Link
            to={`/courses/${course.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              Detalle del Curso: <RichTextContent html={course.title} inline />
            </span>
          </Link>
          <h1 className="text-lg sm:text-xl font-bold truncate text-[var(--text-primary)]">
            <RichTextContent html={activeLesson.title} inline />
          </h1>
        </div>

        {/* Barra de Progreso y Acciones del Estudiante */}
        <div className="flex items-center gap-3 shrink-0">
          {enrollment && (
            <div className="flex items-center gap-4 glass-pill px-4 py-2.5 rounded-full shadow-sm">
              <div className="w-32 sm:w-40">
                <div className="flex items-center justify-between text-[11px] font-medium mb-1">
                  <span className="text-[var(--text-secondary)]">Progreso</span>
                  <span className="text-[var(--text-primary)] font-bold tabular-nums">
                    {Math.round(enrollment.progress_percent)}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[var(--cta-bg)] transition-all duration-300 rounded-full"
                    style={{ width: `${enrollment.progress_percent}%` }}
                  />
                </div>
              </div>
              {enrollment.progress_percent >= 100 && (
                <span className="px-2.5 py-0.5 rounded-full status-badge-success text-xs font-bold">
                  ¡100%!
                </span>
              )}
            </div>
          )}

          {user && (
            <button
              type="button"
              disabled={unenrolling}
              onClick={handleUnenrollCourse}
              className="touch-target px-4 py-2 rounded-full glass-action-btn text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:border-[var(--status-error-border)] transition flex items-center gap-1.5 shadow-sm"
              title="Cancelar mi matrícula en este curso"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {unenrolling ? 'Desmatriculando...' : 'Desmatricularme'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* VISTA DIVIDIDA (72% Reproductor Polimórfico / 28% Temario Lateral en Desktop; Reproductor Sticky + Pestañas en Móvil/Tablet) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* COLUMNA CENTRAL: REPRODUCTOR POLIMÓRFICO (8 columnas en Desktop) */}
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          {/* 1) MODO VIDEO (Fijo arriba en móvil/plegable para ver mientras navegas Temario/Notas) */}
          {activeLesson.lesson_type === 'video' && (
            <div className="space-y-3">
              <div className="sticky top-[3.6rem] sm:top-[4.15rem] z-20 xl:static space-y-2.5 bg-[var(--bg-canvas)]/95 xl:bg-transparent backdrop-blur-md xl:backdrop-blur-none pb-1 xl:pb-0 -mx-3 px-3 sm:mx-0 sm:px-0">
              {resumedSecondNotice !== null && (
                <div className="px-4 py-2 rounded-full glass-pill flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[var(--text-secondary)] font-medium">
                    <Clock className="w-4 h-4 text-[var(--text-primary)]" />
                    <span>
                      Reanudado en el segundo (
                      <strong className="tabular-nums text-[var(--text-primary)]">
                        {formatTime(resumedSecondNotice)}
                      </strong>
                      )
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) videoRef.current.currentTime = 0;
                      setResumedSecondNotice(null);
                    }}
                    className="text-[var(--text-primary)] hover:underline font-medium text-[11px]"
                  >
                    Reiniciar a 0:00
                  </button>
                </div>
              )}

              {/* Badge indicador si el video es de plataforma externa */}
              {streamingEmbed && (
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold tracking-wide border flex items-center gap-1.5 shadow-sm ${
                      streamingEmbed.type === 'youtube'
                        ? 'status-badge-error'
                        : 'glass-pill text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full animate-pulse bg-current" />
                    <span>
                      {streamingEmbed.type === 'youtube'
                        ? 'Video de YouTube (Streaming Oficial)'
                        : 'Video de Vimeo (Streaming Oficial)'}
                    </span>
                  </span>
                </div>
              )}

              <div className="rounded-3xl overflow-hidden bg-black border border-[var(--border-subtle)] shadow-2xl aspect-video relative flex items-center justify-center">
                {resolvingVideo ? (
                  <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <AnimatedIcon name="exito-subida-archivo" className="w-12 h-12" />
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Sincronizando y cargando video...
                    </span>
                  </div>
                ) : streamingEmbed ? (
                  <iframe
                    key={`${activeLesson.id}-${streamingEmbed.embedUrl}`}
                    src={streamingEmbed.embedUrl}
                    title={stripHtmlToPlainText(activeLesson.title)}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : (
                  <video
                    key={`${activeLesson.id}-${resolvedVideoUrl}`}
                    ref={videoRef}
                    src={
                      resolvedVideoUrl ||
                      activeLesson.content_url ||
                      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
                    }
                    controls
                    playsInline
                    preload="auto"
                    onLoadedMetadata={handleVideoLoadedMetadata}
                    onTimeUpdate={handleVideoTimeUpdate}
                    onPause={handleVideoTimeUpdate}
                    onError={() => {
                      console.warn('Fallo al reproducir archivo de video, activando fallback estándar.');
                      setResolvedVideoUrl(
                        'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
                      );
                    }}
                    className="w-full h-full object-contain bg-black"
                  />
                )}
              </div>
              </div>

              {/* Pestañas táctiles debajo del reproductor en Móvil / Plegable / Tablet (< 1280px) */}
              <div className="xl:hidden overflow-x-auto scrollbar-none">
                <div className="segmented-control w-full grid grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setMobileTab('syllabus')}
                    className={`segmented-pill justify-center text-xs px-2 py-2 truncate ${
                      mobileTab === 'syllabus'
                        ? 'segmented-pill-active'
                        : 'segmented-pill-inactive'
                    }`}
                  >
                    Temario
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileTab('notes')}
                    className={`segmented-pill justify-center text-xs px-2 py-2 truncate ${
                      mobileTab === 'notes'
                        ? 'segmented-pill-active'
                        : 'segmented-pill-inactive'
                    }`}
                  >
                    Notas y Materiales
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileTab('chat')}
                    className={`segmented-pill justify-center text-xs px-2 py-2 truncate ${
                      mobileTab === 'chat'
                        ? 'segmented-pill-active'
                        : 'segmented-pill-inactive'
                    }`}
                  >
                    Docente
                  </button>
                </div>
              </div>

              {activeLesson.content_markdown && (
                <div
                  className={`${
                    mobileTab === 'notes' ? 'block' : 'hidden xl:block'
                  } openlms-card rounded-2xl p-4 sm:p-6 space-y-3`}
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Notas Técnicas de la Videoclase
                  </h3>
                  {renderMarkdownContent(activeLesson.content_markdown)}
                </div>
              )}
            </div>
          )}

          {/* 2) MODO PRESENTACIÓN (SLIDES / PDF EMBEBIDO CON PANTALLA COMPLETA) */}
          {activeLesson.lesson_type === 'presentation' && (
            <div
              ref={presentationRef}
              className="openlms-card rounded-3xl overflow-hidden border border-[var(--border-subtle)]"
            >
              <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--status-warning)]">
                  <Presentation className="w-4 h-4" />
                  <span>VISOR INTERACTIVO DE PRESENTACIÓN</span>
                </div>
                <div className="flex items-center gap-2">
                  {combinedImages.length > 1 && (
                    <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                      Diapositiva {slideIndex + 1} de {combinedImages.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (presentationRef.current?.requestFullscreen) {
                        presentationRef.current.requestFullscreen();
                      }
                    }}
                    className="touch-target px-3.5 py-1.5 rounded-full glass-action-btn text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 transition"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Pantalla Completa</span>
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-5 bg-[var(--bg-surface-1)]">
                {combinedImages.length > 0 ? (
                  <div className="space-y-4">
                    <div className="rounded-2xl overflow-hidden border border-white/10 bg-white/[0.05] flex items-center justify-center min-h-[360px] max-h-[520px]">
                      <HybridImage
                        fallbackUrl={combinedImages[slideIndex]?.url}
                        placeholderText={`Diapositiva ${slideIndex + 1}`}
                        className="w-full h-[420px] object-contain"
                      />
                    </div>
                    {combinedImages.length > 1 && (
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          disabled={slideIndex === 0}
                          onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                          className="touch-target px-4 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-semibold text-white disabled:opacity-40 flex items-center gap-1.5"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          <span>Diapositiva Anterior</span>
                        </button>
                        <button
                          type="button"
                          disabled={slideIndex >= combinedImages.length - 1}
                          onClick={() =>
                            setSlideIndex((i) =>
                              Math.min(combinedImages.length - 1, i + 1)
                            )
                          }
                          className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5"
                        >
                          <span>Siguiente Diapositiva</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : activeLesson.content_url ? (
                  <iframe
                    src={activeLesson.content_url}
                    title={stripHtmlToPlainText(activeLesson.title)}
                    className="w-full h-[480px] rounded-2xl border border-white/10 bg-white"
                  />
                ) : null}

                {activeLesson.content_markdown && (
                  <div className="p-5 rounded-2xl bg-white/[0.05] border border-white/10">
                    {renderMarkdownContent(activeLesson.content_markdown)}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3) MODO ARTÍCULO EDITORIAL MARKDOWN + IMÁGENES BINARIAS BYTEA */}
          {activeLesson.lesson_type === 'article' && (
            <div className="openlms-card rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-emerald-600 dark:text-emerald-400">
                <FileText className="w-4 h-4" />
                <span>LECTOR EDITORIAL MARKDOWN + GALERÍA BINARIA BYTEA</span>
              </div>

              <div className="space-y-4">
                {renderMarkdownContent(activeLesson.content_markdown)}
              </div>

              {combinedImages.length > 0 && (
                <div className="pt-4 border-t border-white/10 space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Figuras y Diagramas Técnicos de la Lección ({combinedImages.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {combinedImages.map((img, i) => (
                      <figure
                        key={i}
                        className="rounded-2xl overflow-hidden border border-white/10 bg-white/[0.05]"
                      >
                        <HybridImage
                          fallbackUrl={img.url}
                          placeholderText={img.caption || `Figura ${i + 1}`}
                          className="w-full h-56 object-cover"
                        />
                        {img.caption && (
                          <figcaption className="px-3.5 py-2 text-xs text-[var(--text-secondary)]">
                            {img.caption}
                          </figcaption>
                        )}
                      </figure>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pestañas táctiles para Presentación o Artículo en Móvil / Plegable / Tablet (< 1280px) */}
          {activeLesson.lesson_type !== 'video' && (
            <div className="xl:hidden overflow-x-auto scrollbar-none">
              <div className="segmented-control w-full grid grid-cols-3">
                <button
                  type="button"
                  onClick={() => setMobileTab('syllabus')}
                  className={`segmented-pill justify-center text-xs px-2 py-2 truncate ${
                    mobileTab === 'syllabus'
                      ? 'segmented-pill-active'
                      : 'segmented-pill-inactive'
                  }`}
                >
                  Temario
                </button>
                <button
                  type="button"
                  onClick={() => setMobileTab('notes')}
                  className={`segmented-pill justify-center text-xs px-2 py-2 truncate ${
                    mobileTab === 'notes'
                      ? 'segmented-pill-active'
                      : 'segmented-pill-inactive'
                  }`}
                >
                  Notas y Materiales
                </button>
                <button
                  type="button"
                  onClick={() => setMobileTab('chat')}
                  className={`segmented-pill justify-center text-xs px-2 py-2 truncate ${
                    mobileTab === 'chat'
                      ? 'segmented-pill-active'
                      : 'segmented-pill-inactive'
                  }`}
                >
                  Docente
                </button>
              </div>
            </div>
          )}

          {/* MATERIALES Y RECURSOS ADJUNTOS DE LA LECCIÓN (PDF, PPT, WORD, VIDEO, EXCEL, ZIP) */}
          {activeLesson.attachments && activeLesson.attachments.length > 0 && (
            <div className={mobileTab === 'notes' ? 'block' : 'hidden xl:block'}>
              <LessonAttachmentsPanel
                attachments={activeLesson.attachments}
                isLight={isLight}
              />
            </div>
          )}

          {/* Mensaje informativo en pestaña Notas móvil si la lección de video no tiene notas ni adjuntos */}
          {mobileTab === 'notes' &&
            activeLesson.lesson_type === 'video' &&
            !activeLesson.content_markdown &&
            (!activeLesson.attachments || activeLesson.attachments.length === 0) && (
              <div className="xl:hidden openlms-card rounded-2xl p-5 text-center text-xs text-[var(--text-secondary)]">
                Esta lección no tiene notas técnicas ni materiales adjuntos adicionales.
              </div>
            )}

          {/* BARRA DE ACCIONES DE PROGRESO Y NAVEGACIÓN ENTRE LECCIONES (RF06 CA1 & CA3) */}
          <div className="glass-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 shadow-xl">
            <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
              <button
                type="button"
                disabled={!prevLesson}
                onClick={() => prevLesson && handleSelectLesson(prevLesson)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs disabled:opacity-30 flex items-center gap-1.5 shadow-sm"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={!nextLesson}
                onClick={() => nextLesson && handleSelectLesson(nextLesson)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs disabled:opacity-30 flex items-center gap-1.5 shadow-sm"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={savingProgress}
              onClick={handleToggleComplete}
              className={`touch-target w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition shadow-sm ${
                isCurrentCompleted
                  ? 'status-badge-success'
                  : 'apple-btn-primary'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {savingProgress
                  ? 'Sincronizando...'
                  : isCurrentCompleted
                  ? 'Lección Completada ✓ (Desmarcar)'
                  : 'Marcar lección como completada'}
              </span>
            </button>
          </div>
        </div>

        {/* COLUMNA LATERAL DERECHA: TEMARIO Y MENSAJERÍA CON EL DOCENTE (4 columnas en Desktop; controlada por pestañas en < 1280px) */}
        <div
          className={`xl:col-span-4 space-y-4 min-w-0 ${
            mobileTab === 'notes' ? 'hidden xl:block' : 'block'
          }`}
        >
          {/* Selector Segmentado Estilo Apple (Desktop >= 1280px) */}
          <div className="hidden xl:flex w-full justify-center">
            <div className="segmented-control w-full grid grid-cols-2">
              <button
                type="button"
                onClick={() => setMobileTab('syllabus')}
                className={`segmented-pill justify-center ${
                  mobileTab !== 'chat'
                    ? 'segmented-pill-active'
                    : 'segmented-pill-inactive'
                }`}
              >
                Temario ({allLessons.length})
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('chat')}
                className={`segmented-pill justify-center gap-1.5 ${
                  mobileTab === 'chat'
                    ? 'segmented-pill-active'
                    : 'segmented-pill-inactive'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Mensaje al Docente</span>
              </button>
            </div>
          </div>

          {mobileTab !== 'chat' ? (
            <div className="glass-card rounded-3xl overflow-hidden divide-y divide-black/5 dark:divide-white/[0.06] shadow-xl max-h-[680px] overflow-y-auto">
              {(course.sections || []).map((section, sIdx) => (
                <div key={section.id}>
                  <div className="px-4 py-2.5 bg-black/[0.02] dark:bg-white/[0.03] text-xs font-semibold text-[var(--text-secondary)]">
                    Sección {sIdx + 1}: <RichTextContent html={section.title} inline />
                  </div>
                  <div className="divide-y divide-black/5 dark:divide-white/[0.04]">
                    {(section.lessons || []).map((lesson) => {
                      const isDone = Boolean(progressMap[lesson.id]?.is_completed);
                      const savedSec = Number(progressMap[lesson.id]?.last_position_seconds || 0);
                      const isCurrent = activeLesson.id === lesson.id;
                      const isLocked = !enrollment && !lesson.is_free_preview;

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => handleSelectLesson(lesson)}
                          className={`touch-target w-full text-left px-4 py-3.5 transition flex items-start gap-3 ${
                            isCurrent
                              ? 'bg-black/[0.06] dark:bg-white/[0.09] ring-1 ring-inset ring-black/15 dark:ring-white/20'
                              : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {isDone ? (
                              <CheckCircle2 className="w-4 h-4 text-[var(--status-success)]" />
                            ) : isLocked ? (
                              <Lock className="w-4 h-4 text-[var(--status-warning)]" />
                            ) : (
                              <Circle className="w-4 h-4 text-[var(--text-secondary)]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-xs sm:text-sm font-semibold leading-snug text-[var(--text-primary)]">
                              <RichTextContent html={lesson.title} inline />
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)] tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                {lesson.lesson_type === 'video' ? (
                                  <MonitorPlay className="w-3 h-3 text-[var(--text-secondary)]" />
                                ) : lesson.lesson_type === 'presentation' ? (
                                  <Presentation className="w-3 h-3 text-[var(--status-warning)]" />
                                ) : (
                                  <FileText className="w-3 h-3 text-[var(--status-success)]" />
                                )}
                                {lesson.lesson_type}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatTime(lesson.duration_seconds)}
                              </span>
                              {savedSec > 0 && !isDone && (
                                <span className="font-medium text-[var(--text-primary)]">
                                  En {formatTime(savedSec)}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Pestaña de Mensajería Contextual Privada (RN05, RF07) */
            user && course.instructor_id === user.id ? (
              <div className="openlms-card rounded-2xl p-5 space-y-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
                    Docente Titular del Curso
                  </span>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                    Bandeja de Estudiantes
                  </h3>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Eres el docente creador de este curso. Para responder dudas privadas de tus alumnos matriculados, abre tu bandeja en la pestaña <strong className="text-[var(--text-primary)]">Mis Estudiantes</strong>.
                </p>
                <Link
                  to={`/messages?tab=instructor&courseId=${course.id}`}
                  className="touch-target w-full py-2.5 px-4 rounded-full apple-btn-primary text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ir a Mensajes con Mis Estudiantes</span>
                </Link>
              </div>
            ) : (
            <div className="openlms-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <HybridImage
                  archivoId={
                    course.instructor?.social_profile?.avatar_archivo_id
                  }
                  fallbackUrl={course.instructor?.social_profile?.avatar_url}
                  placeholderText={
                    course.instructor?.full_name?.slice(0, 2) || 'DO'
                  }
                  className="w-10 h-10 rounded-xl object-cover"
                />
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
                    Consulta Directa al Docente
                  </span>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {course.instructor?.full_name || 'Docente Titular'}
                  </h3>
                </div>
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Envía una duda sobre{' '}
                <strong className="text-[var(--text-primary)]">
                  <RichTextContent html={activeLesson.title} inline />
                </strong>
                .
                El docente recibirá tu mensaje en tiempo real en su bandeja de mensajería.
              </p>

              <form onSubmit={handleSendQuickMessage} className="space-y-3">
                <textarea
                  rows={4}
                  required
                  value={quickMessage}
                  onChange={(e) => setQuickMessage(e.target.value)}
                  placeholder="Escribe tu consulta técnica al docente..."
                  className="w-full p-3 rounded-xl bg-white/[0.05] border border-white/10 text-xs sm:text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/30"
                />
                {msgFeedback && (
                  <p className="text-xs status-badge-success p-2.5 rounded-xl">
                    {msgFeedback}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to={`/messages?courseId=${course.id}`}
                    className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                  >
                    Abrir chat completo →
                  </Link>
                  <button
                    type="submit"
                    disabled={sendingMsg}
                    className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingMsg ? 'Enviando...' : 'Enviar'}</span>
                  </button>
                </div>
              </form>
            </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};

