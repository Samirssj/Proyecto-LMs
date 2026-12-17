import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  Loader2,
  MonitorPlay,
  Paperclip,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { HybridImage } from '../components/common/HybridImage';
import { AnimatedIcon } from '../components/common/AnimatedIcon';
import { getAttachmentCategoryMeta } from '../components/lessons/LessonAttachmentsPanel';
import { RichTextEditor } from '../components/ui/RichTextEditor';
import { RichTextContent } from '../components/ui/RichTextContent';
import {
  normalizeInlineRichOutput,
  sanitizeRichHtml,
  stripHtmlToPlainText,
} from '../utils/richText';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { logAccessAudit } from '../lib/supabase';
import { getCachedAreas, getCachedStudioCourses } from '../services/apiCache';
import {
  deleteStorageFile,
  detectAttachmentCategory,
  formatFileSizeBytes,
  getStreamingEmbedUrl,
  isSupportedImageFile,
  uploadCourseMediaWithSignedUrl,
  uploadHybridBinaryFile,
  uploadLessonAttachmentToStorage,
} from '../services/hybridFileService';
import {
  createSectionInStudio,
  deleteCourseInStudio,
  deleteLessonAttachment,
  deleteLessonInStudio,
  deleteSectionInStudio,
  fetchAreas,
  fetchCourseOutline,
  fetchInstructorCourseGrades,
  fetchLessonContent,
  fetchStudioCoursesSummary,
  gradeStudentEnrollment,
  publishCourseInStudio,
  saveCourseInStudio,
  saveLessonAttachments,
  saveLessonInStudio,
  toggleLessonFreePreview,
  unpublishCourseInStudio,
  updateSectionInStudio,
} from '../services/openLmsApi';
import {
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
  fetchRp03EnrolledByCourse,
  fetchRp04InstructorCoursesStatus,
  fetchRp05AccessAuditLogs,
} from '../services/reportExportService';
import type {
  AreaRecord,
  CourseRecord,
  CourseStudentGradeItem,
  LessonAttachmentCategory,
  LessonAttachmentInput,
  LessonRecord,
  LessonTypeEnum,
  VwRp03EnrolledByCourse,
  VwRp04InstructorCoursesStatus,
  VwRp05AccessAuditLogs,
} from '../types/database';

interface StudioAttachmentItem {
  localKey: string;
  persistedId?: string;
  file?: File;
  file_name: string;
  file_url?: string;
  storage_path?: string;
  mime_type: string;
  file_category: LessonAttachmentCategory;
  file_size_bytes: number;
  status: 'uploading' | 'uploaded' | 'saved' | 'error';
  progress: number;
  error?: string;
}

function slugifyText(input: string): string {
  return stripHtmlToPlainText(input)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export const CourseStudioPage: React.FC = () => {
  const { user, openTeachingModal, loading: authLoading } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const auditLoggedRef = useRef(false);

  const [activeStudioTab, setActiveStudioTab] = useState<
    'my_courses' | 'builder' | 'grading' | 'reports'
  >('my_courses');

  const cachedAreas = useMemo(() => getCachedAreas(), []);
  const cachedStudio = useMemo(
    () => (user ? getCachedStudioCourses(user.id) : null),
    [user?.id]
  );

  const [areas, setAreas] = useState<AreaRecord[]>(cachedAreas);
  const [studioCourses, setStudioCourses] = useState<CourseRecord[]>(
    cachedStudio ?? []
  );
  // SWR: Solo loading si no hay datos en caché
  const [loading, setLoading] = useState<boolean>(!cachedStudio);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Estado del Constructor de Curso (RF08, RN03, RN07)
  const [editingCourseId, setEditingCourseId] = useState<string | undefined>(
    undefined
  );
  const [editingCourseOutline, setEditingCourseOutline] = useState<CourseRecord | null>(
    null
  );
  const [loadingOutline, setLoadingOutline] = useState(false);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseSlug, setCourseSlug] = useState('');
  const [courseAreaId, setCourseAreaId] = useState('');
  const [courseDescription, setCourseDescription] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [thumbnailArchivoId, setThumbnailArchivoId] = useState<string | null>(null);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [thumbProgress, setThumbProgress] = useState(0);
  const [savingCourse, setSavingCourse] = useState(false);

  // Estado de Secciones y Lecciones Polimórficas
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [editingLessonId, setEditingLessonId] = useState<string | undefined>(undefined);
  const [editingLessonSortOrder, setEditingLessonSortOrder] = useState<number | undefined>(
    undefined
  );
  const [loadingLessonEdit, setLoadingLessonEdit] = useState(false);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonType, setLessonType] = useState<LessonTypeEnum>('video');
  const [lessonDurationSec, setLessonDurationSec] = useState(600);
  const [lessonIsFreePreview, setLessonIsFreePreview] = useState(true);
  const [lessonContentUrl, setLessonContentUrl] = useState('');
  const [lessonRecursoArchivoId, setLessonRecursoArchivoId] = useState<
    string | null
  >(null);
  const [lessonMarkdown, setLessonMarkdown] = useState('');
  const [lessonBinaryImages, setLessonBinaryImages] = useState<
    Array<{ archivoId: string; caption: string; blobUrl: string }>
  >([]);

  // Materiales y Recursos Adjuntos Múltiples (Supabase Storage 'course-media')
  const [lessonAttachmentsQueue, setLessonAttachmentsQueue] = useState<
    StudioAttachmentItem[]
  >([]);
  const [isDraggingAttachments, setIsDraggingAttachments] = useState(false);
  const draftLessonKeyRef = useRef<string>(`draft_${crypto.randomUUID().slice(0, 8)}`);

  // Subida multimedia con barra de progreso y botón "Reintentar subida" (RF08 CA3)
  const [pendingMediaFile, setPendingMediaFile] = useState<File | null>(null);
  const [mediaUploadProgress, setMediaUploadProgress] = useState(0);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [savingLesson, setSavingLesson] = useState(false);

  // Estado de Reportes Docentes (RP03, RP04, RP05)
  const [rp03CourseId, setRp03CourseId] = useState('all');
  const [rp03FromDate, setRp03FromDate] = useState('');
  const [rp03ToDate, setRp03ToDate] = useState('');
  const [rp03Rows, setRp03Rows] = useState<VwRp03EnrolledByCourse[]>([]);

  const [rp04Status, setRp04Status] = useState<'all' | 'published' | 'draft'>('all');
  const [rp04Area, setRp04Area] = useState('all');
  const [rp04Rows, setRp04Rows] = useState<VwRp04InstructorCoursesStatus[]>([]);

  const [rp05HttpStatus, setRp05HttpStatus] = useState<'all' | '401' | '403'>('all');
  const [rp05EndpointQuery, setRp05EndpointQuery] = useState('');
  const [rp05FromDate, setRp05FromDate] = useState('');
  const [rp05ToDate, setRp05ToDate] = useState('');
  const [rp05Rows, setRp05Rows] = useState<VwRp05AccessAuditLogs[]>([]);

  // Estado de Evaluación y Calificaciones por Curso (Docente)
  const [gradingCourseId, setGradingCourseId] = useState<string>('');
  const [gradingStudents, setGradingStudents] = useState<CourseStudentGradeItem[]>([]);
  const [loadingGrades, setLoadingGrades] = useState<boolean>(false);
  const [gradingSearch, setGradingSearch] = useState<string>('');
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { score: string; feedback: string }>
  >({});
  const [savingGradeId, setSavingGradeId] = useState<string | null>(null);

  /**
   * GUARDIA RBAC ESTRICTO (< 30 ms — EAC-02, RF08 CA1):
   * Si un usuario no autenticado o con is_instructor = false intenta entrar a /studio,
   * bloquea el acceso con estado 403 Forbidden e inserta el registro en public.access_audit_logs.
   */
  useEffect(() => {
    if (authLoading) return;
    if ((!user || !user.is_instructor) && !auditLoggedRef.current) {
      auditLoggedRef.current = true;
      logAccessAudit({
        userId: user?.id || null,
        endpoint: '/studio',
        httpMethod: 'GET',
        httpStatus: 403,
        reason:
          'EAC-02 / RF08 CA1: Acceso denegado 403 Forbidden a Course Studio (is_instructor = false)',
      });
    }
  }, [user, authLoading]);

  const loadEditingCourseOutline = async (courseId: string) => {
    if (!user?.id || !courseId) return;
    setLoadingOutline(true);
    try {
      const outline = await fetchCourseOutline(courseId, user.id);
      if (outline?.course) {
        setEditingCourseOutline(outline.course);
        setSelectedSectionId((prev) =>
          prev && outline.course.sections?.some((s) => s.id === prev)
            ? prev
            : outline.course.sections?.[0]?.id || ''
        );
      }
    } catch (err) {
      console.warn('[CourseStudioPage] Error cargando temario ligero:', err);
    } finally {
      setLoadingOutline(false);
    }
  };

  const reloadStudioData = async (refreshOutlineCourseId?: string) => {
    if (!user || !user.is_instructor) {
      setLoading(false);
      return;
    }
    if (studioCourses.length === 0) {
      setLoading(true);
    }
    try {
      const [areasList, myCourses] = await Promise.all([
        fetchAreas(),
        fetchStudioCoursesSummary(user.id),
      ]);
      setAreas(areasList);
      setStudioCourses(myCourses);
      if (!courseAreaId && areasList.length > 0) {
        setCourseAreaId(areasList[0].id);
      }
      const targetOutlineId = refreshOutlineCourseId ?? editingCourseId;
      if (targetOutlineId && activeStudioTab === 'builder') {
        await loadEditingCourseOutline(targetOutlineId);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id && user?.is_instructor) {
      const cached = getCachedStudioCourses(user.id);
      if (cached && cached.length > 0) {
        setStudioCourses(cached);
        setLoading(false);
      }
      reloadStudioData();
    }
  }, [user?.id, user?.is_instructor]);

  // Cargar reportes RP03, RP04 y RP05 bajo demanda (SOLO cuando el docente abre la pestaña 'reports')
  useEffect(() => {
    if (!user || !user.is_instructor || activeStudioTab !== 'reports') return;
    fetchRp03EnrolledByCourse({
      instructorId: user.id,
      courseId: rp03CourseId,
      fromDate: rp03FromDate || undefined,
      toDate: rp03ToDate || undefined,
    }).then(setRp03Rows).catch((err) => console.warn('RP03 error:', err));
  }, [user?.id, rp03CourseId, rp03FromDate, rp03ToDate, studioCourses?.length, activeStudioTab]);

  useEffect(() => {
    if (!user || !user.is_instructor || activeStudioTab !== 'reports') return;
    fetchRp04InstructorCoursesStatus({
      instructorId: user.id,
      statusFilter: rp04Status,
      areaName: rp04Area,
    }).then(setRp04Rows).catch((err) => console.warn('RP04 error:', err));
  }, [user?.id, rp04Status, rp04Area, studioCourses?.length, activeStudioTab]);

  useEffect(() => {
    if (!user || !user.is_instructor || activeStudioTab !== 'reports') return;
    fetchRp05AccessAuditLogs({
      httpStatus: rp05HttpStatus,
      endpointQuery: rp05EndpointQuery,
      fromDate: rp05FromDate || undefined,
      toDate: rp05ToDate || undefined,
    }).then(setRp05Rows).catch((err) => console.warn('RP05 error:', err));
  }, [user?.id, rp05HttpStatus, rp05EndpointQuery, rp05FromDate, rp05ToDate, activeStudioTab]);

  // Seleccionar automáticamente un curso al abrir la pestaña Evaluación y Calificaciones
  useEffect(() => {
    if (!gradingCourseId && studioCourses.length > 0) {
      setGradingCourseId(editingCourseId || studioCourses[0].id);
    }
  }, [gradingCourseId, studioCourses, editingCourseId]);

  const loadCourseGradesList = async (courseId: string) => {
    if (!courseId) {
      setGradingStudents([]);
      return;
    }
    setLoadingGrades(true);
    try {
      const list = await fetchInstructorCourseGrades(courseId);
      setGradingStudents(list);
      setGradeDrafts((prev) => {
        const next: Record<string, { score: string; feedback: string }> = { ...prev };
        for (const item of list) {
          next[item.enrollment_id] = {
            score:
              item.final_score !== null && item.final_score !== undefined
                ? String(item.final_score)
                : '',
            feedback: item.grade_feedback || '',
          };
        }
        return next;
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la lista de estudiantes matriculados para evaluar.',
      });
    } finally {
      setLoadingGrades(false);
    }
  };

  useEffect(() => {
    if (!user || !user.is_instructor || activeStudioTab !== 'grading' || !gradingCourseId) {
      return;
    }
    void loadCourseGradesList(gradingCourseId);
  }, [user?.id, activeStudioTab, gradingCourseId]);

  const filteredGradingStudents = useMemo(() => {
    const q = gradingSearch.trim().toLowerCase();
    if (!q) return gradingStudents;
    return gradingStudents.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) ||
        s.student_email.toLowerCase().includes(q)
    );
  }, [gradingStudents, gradingSearch]);

  const gradingSummary = useMemo(() => {
    const graded = gradingStudents.filter(
      (s) => s.final_score !== null && s.final_score !== undefined
    );
    const passed = graded.filter((s) => Number(s.final_score) >= 70);
    const avg =
      graded.length > 0
        ? Math.round(
            (graded.reduce((sum, s) => sum + Number(s.final_score || 0), 0) / graded.length) *
              10
          ) / 10
        : null;
    return {
      total: gradingStudents.length,
      gradedCount: graded.length,
      passedCount: passed.length,
      average: avg,
    };
  }, [gradingStudents]);

  const handleSaveStudentGrade = async (student: CourseStudentGradeItem) => {
    const draft = gradeDrafts[student.enrollment_id] || { score: '', feedback: '' };
    const rawScore = draft.score.trim();
    if (!rawScore) {
      setFeedback({
        type: 'error',
        text: `Ingresa una calificación numérica (0–100) para ${student.student_name}.`,
      });
      return;
    }
    const parsed = Number(rawScore.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      setFeedback({
        type: 'error',
        text: 'La calificación debe estar comprendida entre 0 y 100.',
      });
      return;
    }

    setSavingGradeId(student.enrollment_id);
    setFeedback(null);
    try {
      const saved = await gradeStudentEnrollment(
        student.enrollment_id,
        parsed,
        draft.feedback
      );
      setGradingStudents((prev) =>
        prev.map((row) =>
          row.enrollment_id === student.enrollment_id
            ? {
                ...row,
                final_score: saved.final_score,
                grade_feedback: saved.grade_feedback,
                graded_at: saved.graded_at,
                graded_by: user?.id || row.graded_by,
              }
            : row
        )
      );
      setFeedback({
        type: 'success',
        text: `Calificación guardada para ${student.student_name}: ${saved.final_score}/100.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo guardar la calificación del estudiante.',
      });
    } finally {
      setSavingGradeId(null);
    }
  };

  // Estado de carga inicial de autenticación
  if (authLoading && !user) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 animate-pulse space-y-6">
        <div className="h-10 w-72 rounded-2xl bg-white/10" />
        <div className="h-96 rounded-3xl bg-white/[0.04]" />
      </div>
    );
  }

  // Si el usuario no está autenticado o no tiene rol docente, mostrar pantalla informativa con acciones precisas
  if (!user || !user.is_instructor) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14">
        <div className="openlms-card rounded-3xl p-8 border border-[var(--status-error-border)] space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl status-badge-error flex items-center justify-center shrink-0 p-2">
              <AnimatedIcon name="acceso" className="w-10 h-10 shrink-0" />
            </div>
            <div>
              <span className="text-xs font-semibold tracking-wider text-[var(--status-error)] uppercase">
                ACCESO RESTRINGIDO · PANEL DE DOCENTES
              </span>
              <h1 className="text-2xl font-extrabold text-[var(--text-primary)] mt-0.5">
                Acceso Restringido a Course Studio
              </h1>
            </div>
          </div>

          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {!user
              ? 'No has iniciado sesión en la plataforma. Inicia sesión con tu cuenta para acceder a tu panel de Course Studio.'
              : 'Tu cuenta actual no tiene habilitado el rol docente. Para acceder al panel de creación y gestión de cursos, activa tus áreas de enseñanza haciendo clic en el botón inferior.'}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!user ? (
              <Link
                to="/auth"
                className="touch-target px-6 py-3 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold flex items-center gap-2"
              >
                <GraduationCap className="w-4 h-4" />
                <span>Iniciar Sesión Ahora</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={openTeachingModal}
                className="touch-target px-6 py-3 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold flex items-center gap-2"
              >
                <GraduationCap className="w-4 h-4" />
                <span>Activar Rol Docente Ahora ("Enseñar en la Plataforma")</span>
              </button>
            )}
            <Link
              to="/catalog"
              className="touch-target px-5 py-3 rounded-full apple-btn-secondary text-xs sm:text-sm font-semibold transition"
            >
              Volver al Catálogo Público
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeEditingCourse = useMemo(() => {
    const base = studioCourses.find((c) => c.id === editingCourseId);
    if (editingCourseOutline && editingCourseOutline.id === editingCourseId) {
      return base
        ? { ...base, sections: editingCourseOutline.sections }
        : editingCourseOutline;
    }
    return base;
  }, [studioCourses, editingCourseId, editingCourseOutline]);

  const handleStartCreateNewCourse = () => {
    setEditingCourseId(undefined);
    setEditingCourseOutline(null);
    setCourseTitle('');
    setCourseSlug('');
    setCourseDescription('');
    setThumbnailUrl(null);
    setThumbnailArchivoId(null);
    setSelectedSectionId('');
    setActiveStudioTab('builder');
  };

  const handleStartEditCourse = (course: CourseRecord) => {
    setEditingCourseId(course.id);
    setEditingCourseOutline(null);
    setCourseTitle(course.title);
    setCourseSlug(course.slug);
    setCourseAreaId(course.area_id);
    setCourseDescription(course.description || '');
    setThumbnailUrl(course.thumbnail_url);
    setThumbnailArchivoId(course.thumbnail_archivo_id);
    setSelectedSectionId(course.sections?.[0]?.id || '');
    setActiveStudioTab('builder');
    void loadEditingCourseOutline(course.id);
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && !isSupportedImageFile(file)) {
      setFeedback({
        type: 'error',
        text: 'Selecciona un archivo de imagen válido (PNG, JPG, JPEG, WEBP, GIF, AVIF o BMP).',
      });
      e.target.value = '';
      return;
    }
    setUploadingThumb(true);
    setThumbProgress(10);
    setFeedback(null);
    try {
      const res = await uploadHybridBinaryFile({
        file,
        usuarioId: user.id,
        titulo: `Portada: ${stripHtmlToPlainText(courseTitle) || file.name}`,
        descripcion: 'Imagen de portada de curso comprimida y persistida en BYTEA',
        tipo: 'imagen',
        tipoEntidad: 'course_thumbnail',
        onProgress: setThumbProgress,
      });
      setThumbnailArchivoId(res.archivoId);
      setThumbnailUrl(res.urlRelativa);
      setFeedback({
        type: 'success',
        text: `Portada optimizada (${Math.round(res.tamanoBytes / 1024)} KB) y cargada exitosamente.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al subir portada',
      });
    } finally {
      setUploadingThumb(false);
      e.target.value = '';
    }
  };

  const handleSaveCourseMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    const plainCourseTitle = stripHtmlToPlainText(courseTitle);
    if (!plainCourseTitle || !courseAreaId) {
      setFeedback({
        type: 'error',
        text: 'Ingresa un título de curso y selecciona un área temática antes de guardar.',
      });
      return;
    }
    if (!stripHtmlToPlainText(courseDescription)) {
      setFeedback({
        type: 'error',
        text: 'Ingresa una descripción del curso antes de guardar.',
      });
      return;
    }

    setSavingCourse(true);
    setFeedback(null);
    try {
      const normalizedTitle = normalizeInlineRichOutput(courseTitle);
      const finalSlug =
        courseSlug.trim() ||
        `${slugifyText(plainCourseTitle)}-${Math.floor(100 + Math.random() * 900)}`;

      const saved = await saveCourseInStudio({
        courseId: editingCourseId,
        instructorId: user.id,
        areaId: courseAreaId,
        title: normalizedTitle,
        slug: finalSlug,
        description: sanitizeRichHtml(courseDescription),
        thumbnailUrl,
        thumbnailArchivoId,
      });

      setEditingCourseId(saved.id);
      setCourseSlug(saved.slug);
      await reloadStudioData(saved.id);
      setFeedback({
        type: 'success',
        text: editingCourseId
          ? 'Metadatos del curso actualizados correctamente.'
          : 'Curso creado en estado Borrador. Ahora agrega secciones y lecciones.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar curso',
      });
    } finally {
      setSavingCourse(false);
    }
  };

  const handleAddSection = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const plainSectionTitle = stripHtmlToPlainText(newSectionTitle);
    if (!editingCourseId || !plainSectionTitle) {
      if (editingCourseId) {
        setFeedback({
          type: 'error',
          text: 'Ingresa el título de la nueva sección antes de agregarla.',
        });
      }
      return;
    }
    const nextOrder = (activeEditingCourse?.sections?.length || 0) + 1;
    try {
      const created = await createSectionInStudio({
        courseId: editingCourseId,
        title: normalizeInlineRichOutput(newSectionTitle),
        sortOrder: nextOrder,
      });
      setNewSectionTitle('');
      setSelectedSectionId(created.id);
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: `Sección "${stripHtmlToPlainText(created.title)}" agregada al curso.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al crear sección',
      });
    }
  };

  // Estado para edición en línea de secciones
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionTitle, setEditingSectionTitle] = useState('');
  const [savingSection, setSavingSection] = useState(false);

  const handleStartEditSection = (sec: { id: string; title: string }) => {
    setEditingSectionId(sec.id);
    setEditingSectionTitle(sec.title);
  };

  const handleUpdateSection = async (sectionId: string) => {
    if (!stripHtmlToPlainText(editingSectionTitle)) return;
    setSavingSection(true);
    setFeedback(null);
    try {
      await updateSectionInStudio({
        sectionId,
        title: normalizeInlineRichOutput(editingSectionTitle),
      });
      setEditingSectionId(null);
      setEditingSectionTitle('');
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: 'Sección actualizada correctamente.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al actualizar sección',
      });
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteSection = async (sec: { id: string; title: string }) => {
    const plainTitle = stripHtmlToPlainText(sec.title);
    const confirmed = window.confirm(
      `¿Estás seguro de que deseas eliminar la sección "${plainTitle}" y todas sus lecciones?\n\nEsta acción no se puede deshacer.`
    );
    if (!confirmed) return;

    setFeedback(null);
    try {
      await deleteSectionInStudio(sec.id);
      if (selectedSectionId === sec.id) {
        setSelectedSectionId('');
      }
      if (editingSectionId === sec.id) {
        setEditingSectionId(null);
      }
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: `La sección "${plainTitle}" fue eliminada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al eliminar sección',
      });
    }
  };

  const handleDeleteLesson = async (lessonId: string, title: string) => {
    const plainTitle = stripHtmlToPlainText(title);
    const confirmed = window.confirm(
      `¿Estás seguro de que deseas eliminar la lección "${plainTitle}"?\n\nEsta acción no se puede deshacer.`
    );
    if (!confirmed) return;

    setFeedback(null);
    try {
      await deleteLessonInStudio(lessonId);
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: `La lección "${plainTitle}" fue eliminada correctamente.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al eliminar lección',
      });
    }
  };

  /**
   * RF08 CA3 — Subida de video / presentación con barra de progreso y soporte para "Reintentar subida"
   */
  const executeLessonMediaUpload = async (fileToUpload: File) => {
    setPendingMediaFile(fileToUpload);
    setUploadingMedia(true);
    setMediaUploadError(null);
    setMediaUploadProgress(10);

    try {
      const result = await uploadCourseMediaWithSignedUrl({
        file: fileToUpload,
        usuarioId: user.id,
        courseId: editingCourseId || 'studio',
        tipoEntidad:
          lessonType === 'video' ? 'lesson_video' : 'lesson_presentation',
        onProgress: setMediaUploadProgress,
      });

      setLessonContentUrl(result.contentUrl);
      setLessonRecursoArchivoId(result.archivoId);
      setFeedback({
        type: 'success',
        text: 'Archivo multimedia subido a Supabase Storage (streaming HTTP Range) correctamente.',
      });
    } catch (err) {
      setMediaUploadError(
        err instanceof Error
          ? err.message
          : 'La conexión se interrumpió durante la subida multimedia.'
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleUploadArticleBinaryImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && !isSupportedImageFile(file)) {
      setFeedback({
        type: 'error',
        text: 'Selecciona un archivo de imagen válido (PNG, JPG, JPEG, WEBP, GIF, AVIF o BMP).',
      });
      e.target.value = '';
      return;
    }
    try {
      const uploaded = await uploadHybridBinaryFile({
        file,
        usuarioId: user.id,
        titulo: file.name,
        descripcion: 'Imagen técnica de artículo guardada en BYTEA',
        tipo: 'imagen',
        tipoEntidad: 'lesson_image',
      });
      setLessonBinaryImages((prev) => [
        ...prev,
        {
          archivoId: uploaded.archivoId,
          caption: file.name,
          blobUrl: uploaded.blobUrl,
        },
      ]);
      setFeedback({
        type: 'success',
        text: `Imagen adjuntada correctamente (${file.name}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al subir imagen',
      });
    } finally {
      e.target.value = '';
    }
  };

  const resetLessonForm = () => {
    setEditingLessonId(undefined);
    setEditingLessonSortOrder(undefined);
    setLessonTitle('');
    setLessonType('video');
    setLessonDurationSec(600);
    setLessonIsFreePreview(true);
    setLessonContentUrl('');
    setLessonRecursoArchivoId(null);
    setLessonMarkdown('');
    setLessonBinaryImages([]);
    setLessonAttachmentsQueue([]);
    setPendingMediaFile(null);
    setMediaUploadError(null);
    draftLessonKeyRef.current = `draft_${crypto.randomUUID().slice(0, 8)}`;
  };

  const handleStartEditLesson = async (les: LessonRecord, sectionId: string) => {
    setSelectedSectionId(sectionId);
    setEditingLessonId(les.id);
    setEditingLessonSortOrder(les.sort_order);
    setLessonTitle(les.title);
    setLessonType(les.lesson_type || 'video');
    setLessonDurationSec(les.duration_seconds || 600);
    setLessonIsFreePreview(Boolean(les.is_free_preview));
    setLessonContentUrl('');
    setLessonRecursoArchivoId(null);
    setLessonMarkdown('');
    setLessonBinaryImages([]);
    setLessonAttachmentsQueue([]);
    setPendingMediaFile(null);
    setMediaUploadError(null);
    setLoadingLessonEdit(true);

    try {
      const fullLesson = await fetchLessonContent(les.id);
      setLessonContentUrl(fullLesson.content_url || '');
      setLessonRecursoArchivoId(fullLesson.recurso_archivo_id || null);
      setLessonMarkdown(fullLesson.content_markdown || '');
      setLessonAttachmentsQueue(
        (fullLesson.attachments || []).map((att) => ({
          localKey: att.id,
          persistedId: att.id,
          file_name: att.file_name,
          file_url: att.file_url,
          storage_path: att.storage_path,
          mime_type: att.mime_type,
          file_category: att.file_category,
          file_size_bytes: att.file_size_bytes,
          status: 'saved',
          progress: 100,
        }))
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el contenido completo de la lección.',
      });
    } finally {
      setLoadingLessonEdit(false);
    }
  };

  const uploadSingleAttachment = async (localKey: string, file: File) => {
    setLessonAttachmentsQueue((prev) =>
      prev.map((item) =>
        item.localKey === localKey
          ? { ...item, status: 'uploading', progress: 10, error: undefined }
          : item
      )
    );

    try {
      const targetLessonKey = editingLessonId || draftLessonKeyRef.current;
      const uploaded = await uploadLessonAttachmentToStorage(
        file,
        editingCourseId || 'studio',
        targetLessonKey,
        (pct) => {
          setLessonAttachmentsQueue((prev) =>
            prev.map((item) =>
              item.localKey === localKey ? { ...item, progress: pct } : item
            )
          );
        }
      );

      // Si estamos editando una lección existente, persistir inmediatamente en public.lesson_attachments
      if (editingLessonId) {
        const currentCount = lessonAttachmentsQueue.filter(
          (a) => a.status === 'saved' || a.status === 'uploaded'
        ).length;
        const [savedRow] = await saveLessonAttachments(editingLessonId, [
          { ...uploaded, sort_order: currentCount + 1 },
        ]);

        setLessonAttachmentsQueue((prev) =>
          prev.map((item) =>
            item.localKey === localKey
              ? {
                  ...item,
                  persistedId: savedRow?.id,
                  file_url: uploaded.file_url,
                  storage_path: uploaded.storage_path,
                  mime_type: uploaded.mime_type,
                  file_category: uploaded.file_category,
                  file_size_bytes: uploaded.file_size_bytes,
                  status: 'saved',
                  progress: 100,
                  error: undefined,
                }
              : item
          )
        );
      } else {
        setLessonAttachmentsQueue((prev) =>
          prev.map((item) =>
            item.localKey === localKey
              ? {
                  ...item,
                  file_url: uploaded.file_url,
                  storage_path: uploaded.storage_path,
                  mime_type: uploaded.mime_type,
                  file_category: uploaded.file_category,
                  file_size_bytes: uploaded.file_size_bytes,
                  status: 'uploaded',
                  progress: 100,
                  error: undefined,
                }
              : item
          )
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `No se pudo subir "${file.name}".`;
      setLessonAttachmentsQueue((prev) =>
        prev.map((item) =>
          item.localKey === localKey
            ? { ...item, status: 'error', error: message }
            : item
        )
      );
    }
  };

  const handleAddAttachmentFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const newItems: StudioAttachmentItem[] = files.map((file) => ({
      localKey: `att_${crypto.randomUUID()}`,
      file,
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      file_category: detectAttachmentCategory(file.name, file.type),
      file_size_bytes: file.size,
      status: 'uploading',
      progress: 5,
    }));

    setLessonAttachmentsQueue((prev) => [...prev, ...newItems]);
    newItems.forEach((item) => {
      if (item.file) {
        void uploadSingleAttachment(item.localKey, item.file);
      }
    });
  };

  const handleRetryAttachment = (item: StudioAttachmentItem) => {
    if (!item.file) return;
    void uploadSingleAttachment(item.localKey, item.file);
  };

  const handleRemoveAttachment = async (item: StudioAttachmentItem) => {
    try {
      if (item.persistedId) {
        await deleteLessonAttachment(
          item.persistedId,
          item.storage_path,
          editingLessonId
        );
      } else if (item.storage_path) {
        await deleteStorageFile(item.storage_path);
      }
      setLessonAttachmentsQueue((prev) =>
        prev.filter((a) => a.localKey !== item.localKey)
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo eliminar el archivo adjunto.',
      });
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSectionId || !stripHtmlToPlainText(lessonTitle)) {
      setFeedback({
        type: 'error',
        text: 'Selecciona una sección e ingresa el título de la lección.',
      });
      return;
    }

    if (lessonAttachmentsQueue.some((a) => a.status === 'uploading')) {
      setFeedback({
        type: 'error',
        text: 'Espera a que finalice la subida de todos los archivos adjuntos antes de guardar la lección.',
      });
      return;
    }

    const sec = activeEditingCourse?.sections?.find(
      (s) => s.id === selectedSectionId
    );
    const nextOrder = editingLessonId
      ? editingLessonSortOrder ?? 1
      : (sec?.lessons?.length || 0) + 1;

    setSavingLesson(true);
    setFeedback(null);
    try {
      const savedLesson = await saveLessonInStudio({
        lessonId: editingLessonId,
        sectionId: selectedSectionId,
        title: normalizeInlineRichOutput(lessonTitle),
        lessonType,
        contentUrl: lessonContentUrl || null,
        recursoArchivoId: lessonRecursoArchivoId,
        contentMarkdown: sanitizeRichHtml(lessonMarkdown) || null,
        imageUrls: lessonBinaryImages.map((img) => img.blobUrl),
        durationSeconds: Number(lessonDurationSec) || 600,
        isFreePreview: lessonIsFreePreview,
        sortOrder: nextOrder,
        binaryImageArchivoIds: lessonBinaryImages.map((img) => ({
          archivoId: img.archivoId,
          caption: img.caption,
        })),
      });

      const pendingAttachments: LessonAttachmentInput[] = lessonAttachmentsQueue
        .filter(
          (a) =>
            a.status === 'uploaded' &&
            !a.persistedId &&
            a.file_url &&
            a.storage_path
        )
        .map((a, idx) => ({
          file_name: a.file_name,
          file_url: a.file_url!,
          storage_path: a.storage_path!,
          mime_type: a.mime_type,
          file_category: a.file_category,
          file_size_bytes: a.file_size_bytes,
          sort_order: idx + 1,
        }));

      if (pendingAttachments.length > 0) {
        await saveLessonAttachments(savedLesson.id, pendingAttachments);
      }

      const wasEditing = Boolean(editingLessonId);
      resetLessonForm();
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: wasEditing
          ? 'Lección y sus recursos adjuntos actualizados correctamente.'
          : pendingAttachments.length > 0
          ? `Lección guardada con ${pendingAttachments.length} archivo(s) adjunto(s) en Supabase Storage.`
          : 'Lección guardada exitosamente en la sección.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar lección',
      });
    } finally {
      setSavingLesson(false);
    }
  };

  const handlePublishCourse = async (course: CourseRecord) => {
    try {
      await publishCourseInStudio(course.id);
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: `Curso "${stripHtmlToPlainText(course.title)}" publicado exitosamente en el catálogo.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al publicar curso',
      });
    }
  };

  const handleUnpublishCourse = async (course: CourseRecord) => {
    try {
      await unpublishCourseInStudio(course.id);
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: `Curso "${stripHtmlToPlainText(course.title)}" cambiado a estado Borrador.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al despublicar curso',
      });
    }
  };

  const [deletingCourse, setDeletingCourse] = useState(false);

  const handleDeleteCourse = async (course: CourseRecord) => {
    const plainTitle = stripHtmlToPlainText(course.title);
    const confirmed = window.confirm(
      `¿Estás seguro de que deseas eliminar permanentemente el curso "${plainTitle}"?\n\nEsta acción borrará todas sus secciones y lecciones, y no se podrá deshacer.`
    );
    if (!confirmed) return;

    setDeletingCourse(true);
    setFeedback(null);
    try {
      await deleteCourseInStudio(course.id);
      if (editingCourseId === course.id) {
        handleStartCreateNewCourse();
      }
      await reloadStudioData();
      setFeedback({
        type: 'success',
        text: `El curso "${plainTitle}" fue eliminado exitosamente.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al eliminar el curso',
      });
    } finally {
      setDeletingCourse(false);
    }
  };

  const handleTogglePreviewSwitch = async (
    lessonId: string,
    currentVal: boolean
  ) => {
    try {
      await toggleLessonFreePreview(lessonId, !currentVal);
      await reloadStudioData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error al cambiar estado de Preview Libre',
      });
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-0 sm:px-2 py-2 sm:py-4 space-y-6 sm:space-y-8">
      {/* Cabecera de Course Studio */}
      <div className="glass-card rounded-2xl sm:rounded-3xl p-4 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6 border border-black/5 dark:border-white/10 shadow-xl">
        <div className="space-y-2 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            <span>Course Studio · Panel Docente</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
            Course Studio — Panel de Creación y Auditoría Docente
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Crea cursos en Borrador, sube contenido multimedia, activa{' '}
            <strong className="text-[var(--status-success)]">Preview Libre</strong> por lección y
            exporta tus reportes de gestión y rendimiento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleStartCreateNewCourse}
            className="touch-target px-5 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Crear Nuevo Curso (Borrador)</span>
          </button>
        </div>
      </div>

      {/* Control Segmentado de Pestañas de Course Studio (Scroll táctil horizontal en pantallas estrechas) */}
      <div className="flex items-center overflow-x-auto scrollbar-none pb-1 max-w-full">
        <div className="segmented-control w-max">
          <button
            type="button"
            onClick={() => setActiveStudioTab('my_courses')}
            className={`segmented-pill whitespace-nowrap ${
              activeStudioTab === 'my_courses'
                ? 'segmented-pill-active'
                : 'segmented-pill-inactive'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span>1. Mis Cursos ({studioCourses.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStudioTab('builder')}
            className={`segmented-pill whitespace-nowrap ${
              activeStudioTab === 'builder'
                ? 'segmented-pill-active'
                : 'segmented-pill-inactive'
            }`}
          >
            <Edit3 className="w-4 h-4 shrink-0" />
            <span>2. Constructor de Curso y Lecciones Polimórficas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStudioTab('grading')}
            className={`segmented-pill whitespace-nowrap ${
              activeStudioTab === 'grading'
                ? 'segmented-pill-active'
                : 'segmented-pill-inactive'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span>3. Evaluación y Calificaciones</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStudioTab('reports')}
            className={`segmented-pill whitespace-nowrap ${
              activeStudioTab === 'reports'
                ? 'segmented-pill-active'
                : 'segmented-pill-inactive'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>4. Reportes Docentes y Auditoría</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'status-badge-success'
              : 'status-badge-error'
          }`}
        >
          <span className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              feedback.text.toLowerCase().includes('archivo') ||
              feedback.text.toLowerCase().includes('imagen') ||
              feedback.text.toLowerCase().includes('portada') ||
              feedback.text.toLowerCase().includes('multimedia') ? (
                <AnimatedIcon name="exito-subida-archivo" className="w-6 h-6 shrink-0" />
              ) : (
                <AnimatedIcon name="exito-curso" className="w-6 h-6 shrink-0" />
              )
            ) : feedback.text.toLowerCase().includes('interrump') ||
              feedback.text.toLowerCase().includes('conexión') ||
              feedback.text.toLowerCase().includes('reintent') ? (
              <AnimatedIcon name="fallo" className="w-6 h-6 shrink-0" />
            ) : (
              <AnimatedIcon name="error" className="w-6 h-6 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* PESTAÑA 1: MIS CURSOS (RF14) */}
      {activeStudioTab === 'my_courses' && (
        <div className="space-y-6">
          {loading && (studioCourses || []).length === 0 ? (
            <div className="h-64 rounded-3xl bg-white/[0.04] animate-pulse" />
          ) : (studioCourses || []).length === 0 ? (
            <div className="openlms-card rounded-3xl p-12 text-center space-y-4">
              <AnimatedIcon name="exito-curso" className="w-16 h-16 mx-auto mb-1 drop-shadow-md" />
              <p className="text-base font-bold">
                Aún no has creado cursos en tu cuenta docente.
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                Todo curso nuevo se crea en estado Borrador (`is_published = false`) para
                que puedas estructurar sus secciones y lecciones antes de publicarlo.
              </p>
              <button
                type="button"
                onClick={handleStartCreateNewCourse}
                className="touch-target px-6 py-3 rounded-full apple-btn-primary text-xs font-semibold inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Crear Mi Primer Curso Ahora</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {(studioCourses || []).map((course) => (
                <div
                  key={course.id}
                  className="openlms-card rounded-2xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="relative h-44 bg-white/[0.05]">
                      <HybridImage
                        archivoId={course.thumbnail_archivo_id}
                        fallbackUrl={course.thumbnail_url}
                        placeholderText={stripHtmlToPlainText(course.title)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/30" />

                      {/* Badge Estado sobrio: Publicado vs Borrador */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-lg glass-badge-overlay text-[11px] font-semibold text-white">
                          {course.area?.name || 'Área Única'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-badge-overlay text-[11px] font-semibold tracking-wider text-white">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              course.is_published
                                ? 'bg-[var(--status-success)]'
                                : 'bg-[var(--status-warning)]'
                            }`}
                          />
                          {course.is_published ? 'PUBLICADO' : 'BORRADOR'}
                        </span>
                      </div>
                    </div>

                    <div className="p-5 space-y-3">
                      <h3 className="text-base font-bold line-clamp-2 text-[var(--text-primary)]">
                        <RichTextContent html={course.title} inline />
                      </h3>
                      <div className="grid grid-cols-2 gap-2 text-xs font-medium text-[var(--text-secondary)]">
                        <div className="p-2.5 rounded-2xl glass-pill flex items-center gap-2 tabular-nums">
                          <Users className="w-4 h-4 text-[var(--text-primary)]" />
                          <span>{course.enrolled_count ?? 0} inscritos</span>
                        </div>
                        <div className="p-2.5 rounded-2xl glass-pill flex items-center gap-2 tabular-nums">
                          <Eye className="w-4 h-4 text-[var(--status-success)]" />
                          <span>{course.free_preview_count ?? 0} en Preview</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Barra de Acciones de Vidrio Minimalista y Uniforme (Apple Clean Style) */}
                  <div className="px-5 pb-5 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartEditCourse(course)}
                      className="touch-target flex-1 py-2 px-3 rounded-full glass-action-btn text-xs font-medium flex items-center justify-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                      <span>Editar</span>
                    </button>

                    {course.is_published ? (
                      <button
                        type="button"
                        onClick={() => handleUnpublishCourse(course)}
                        className="touch-target flex-1 py-2 px-3 rounded-full glass-action-btn hover:border-[var(--status-warning-border)] text-xs font-medium transition flex items-center justify-center gap-1.5"
                      >
                        <EyeOff className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                        <span>Despublicar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handlePublishCourse(course)}
                        className="touch-target flex-1 py-2 px-3 rounded-full apple-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Publicar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={deletingCourse}
                      onClick={() => handleDeleteCourse(course)}
                      className="touch-target py-2 px-3.5 rounded-full glass-action-btn text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:border-[var(--status-error-border)] transition flex items-center justify-center gap-1.5"
                      title="Eliminar curso permanentemente"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[var(--status-error)]" />
                      <span className="hidden sm:inline">Borrar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 2: CONSTRUCTOR DE CURSO Y EDITOR POLIMÓRFICO DE LECCIONES (RF08, RF09) */}
      {activeStudioTab === 'builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Columna Izquierda: Metadatos del Curso + Portada (5 cols) */}
          <div className="lg:col-span-5 openlms-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-5 min-w-0">
            <div className={`flex items-center justify-between border-b pb-3 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
              <div>
                <span className="text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  1. Información del Curso
                </span>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  {editingCourseId ? 'Editar Curso' : 'Nuevo Curso (Borrador)'}
                </h2>
              </div>
              {editingCourseId && (
                <button
                  type="button"
                  onClick={handleStartCreateNewCourse}
                  className="text-xs font-semibold text-[var(--text-primary)] hover:underline"
                >
                  + Crear Nuevo
                </button>
              )}
            </div>

            <form onSubmit={handleSaveCourseMetadata} className="space-y-4">
              <div>
                <label
                  htmlFor="studio-course-title"
                  className="block text-xs font-semibold uppercase mb-1.5 text-[var(--text-secondary)]"
                >
                  Título del Curso
                </label>
                <RichTextEditor
                  id="studio-course-title"
                  variant="inline"
                  ariaLabel="Título del Curso"
                  value={courseTitle}
                  onChange={(nextTitle) => {
                    setCourseTitle(nextTitle);
                    if (!editingCourseId) {
                      setCourseSlug(slugifyText(stripHtmlToPlainText(nextTitle)));
                    }
                  }}
                  placeholder="Ej. Programación en Python y Hacking Ético"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase mb-1.5 text-[var(--text-secondary)]">
                    Enlace Permanente (Slug)
                  </label>
                  <input
                    type="text"
                    required
                    value={courseSlug}
                    onChange={(e) => setCourseSlug(slugifyText(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl openlms-input text-xs font-mono transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase mb-1.5 text-[var(--text-secondary)]">
                    Área Temática
                  </label>
                  <select
                    required
                    value={courseAreaId}
                    onChange={(e) => setCourseAreaId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl openlms-input text-xs transition"
                  >
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="studio-course-description"
                  className="block text-xs font-semibold uppercase mb-1.5 text-[var(--text-secondary)]"
                >
                  Descripción del Curso
                </label>
                <RichTextEditor
                  id="studio-course-description"
                  ariaLabel="Descripción del Curso"
                  value={courseDescription}
                  onChange={setCourseDescription}
                  placeholder="Objetivos de aprendizaje, temario y tecnologías..."
                  minHeightClassName="min-h-[120px]"
                />
              </div>

              {/* Subida de Portada */}
              <div className="p-4 rounded-2xl openlms-surface-2 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Portada del Curso
                  </span>
                  {thumbnailUrl && (
                    <span className="text-[11px] font-medium text-[var(--status-success)] flex items-center gap-1.5">
                      <AnimatedIcon name="exito-subida-archivo" className="w-4 h-4 shrink-0" />
                      <span>Imagen lista</span>
                    </span>
                  )}
                </div>

                {thumbnailUrl && (
                  <HybridImage
                    archivoId={thumbnailArchivoId}
                    fallbackUrl={thumbnailUrl}
                    placeholderText={stripHtmlToPlainText(courseTitle) || 'Portada'}
                    className="w-full h-36 rounded-xl object-cover border border-[var(--border-subtle)] shadow-sm"
                  />
                )}

                <label className="touch-target w-full py-2.5 px-4 rounded-full apple-btn-secondary text-xs font-semibold cursor-pointer flex items-center justify-center gap-2 transition">
                  <UploadCloud className="w-4 h-4" />
                  <span>
                    {uploadingThumb
                      ? `Subiendo imagen (${thumbProgress}%)...`
                      : 'Subir Imagen de Portada'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleThumbnailUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={savingCourse}
                  className="touch-target w-full py-3 px-6 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold shadow-sm"
                >
                  {savingCourse
                    ? 'Guardando curso...'
                    : editingCourseId
                    ? 'Actualizar Curso'
                    : 'Crear Curso en Estado Borrador'}
                </button>

                {editingCourseId && activeEditingCourse && (
                  <div className="flex items-center gap-2 pt-1">
                    {activeEditingCourse.is_published ? (
                      <button
                        type="button"
                        onClick={() => handleUnpublishCourse(activeEditingCourse)}
                        className="touch-target flex-1 py-2.5 px-3 rounded-full glass-action-btn hover:border-[var(--status-warning-border)] text-xs font-medium transition flex items-center justify-center gap-1.5"
                      >
                        <EyeOff className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                        <span>Despublicar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handlePublishCourse(activeEditingCourse)}
                        className="touch-target flex-1 py-2.5 px-3 rounded-full apple-btn-primary text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Publicar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={deletingCourse}
                      onClick={() => handleDeleteCourse(activeEditingCourse)}
                      className="touch-target flex-1 py-2.5 px-3 rounded-full glass-action-btn text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:border-[var(--status-error-border)] transition flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[var(--status-error)]" />
                      <span>{deletingCourse ? 'Eliminando...' : 'Eliminar Curso'}</span>
                    </button>
                  </div>
                )}
              </div>
            </form>
          </div>

          {/* Columna Derecha: Creador de Secciones, Lecciones Polimórficas y Switch Preview Libre (7 cols) */}
          <div className="lg:col-span-7 space-y-6 min-w-0">
            {!editingCourseId ? (
              <div className="openlms-card rounded-2xl sm:rounded-3xl p-6 sm:p-10 text-center space-y-3">
                <FolderPlus className="w-10 h-10 text-[var(--text-secondary)] mx-auto" />
                <h3 className="text-lg font-bold text-[var(--text-primary)]">
                  Guarda primero los datos básicos del curso
                </h3>
                <p className="text-xs max-w-md mx-auto text-[var(--text-secondary)]">
                  Una vez creado el curso en estado Borrador, podrás estructurar sus secciones,
                  subir lecciones en video, diapositivas o artículos y activar la vista previa libre.
                </p>
              </div>
            ) : (
              <>
                {/* Creador de Secciones */}
                <div className="openlms-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    Paso 2: Estructura de Secciones
                  </h3>
                  <form onSubmit={handleAddSection} className="flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-3">
                    <div className="flex-1 min-w-0">
                      <RichTextEditor
                        id="studio-new-section-title"
                        variant="inline"
                        ariaLabel="Título de nueva sección"
                        value={newSectionTitle}
                        onChange={setNewSectionTitle}
                        onSubmitEnter={() => void handleAddSection()}
                        placeholder="Ej. Módulo 1: Fundamentos y Arquitectura"
                      />
                    </div>
                    <button
                      type="submit"
                      className="touch-target px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Agregar Sección</span>
                    </button>
                  </form>

                  {/* Lista de Secciones y Lecciones existentes con Switch Preview Libre en Tiempo Real (RF09) */}
                  {loadingOutline && !activeEditingCourse?.sections?.length && (
                    <div className="space-y-3 pt-2 animate-pulse">
                      <div className="h-14 rounded-2xl bg-white/[0.06]" />
                      <div className="h-14 rounded-2xl bg-white/[0.04]" />
                    </div>
                  )}
                  {activeEditingCourse?.sections &&
                    activeEditingCourse.sections.length > 0 && (
                      <div className="space-y-3 pt-2">
                        {activeEditingCourse.sections.map((sec, idx) => {
                          if (!sec) return null;
                          const isEditingThisSection = editingSectionId === sec.id;
                          const isSelected = selectedSectionId === sec.id;
                          return (
                            <div
                              key={sec.id}
                              className={`rounded-2xl border overflow-hidden transition ${
                                isSelected
                                  ? isLight
                                    ? 'border-black/30 ring-1 ring-black/15 bg-white'
                                    : 'border-white/35 ring-1 ring-white/20 bg-white/[0.05]'
                                  : isLight
                                  ? 'border-slate-200 bg-white'
                                  : 'border-white/10 bg-white/[0.04]'
                              }`}
                            >
                              <div
                                className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.05] border-white/10'
                                }`}
                              >
                                {isEditingThisSection ? (
                                  <div className="flex items-start gap-2 flex-1 min-w-[200px]">
                                    <div className="flex-1 min-w-0">
                                      <RichTextEditor
                                        id={`studio-edit-section-${sec.id}`}
                                        variant="inline"
                                        ariaLabel="Editar título de la sección"
                                        value={editingSectionTitle}
                                        onChange={setEditingSectionTitle}
                                        onSubmitEnter={() => void handleUpdateSection(sec.id)}
                                        onEscapeKey={() => setEditingSectionId(null)}
                                        placeholder="Título de la sección..."
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      disabled={savingSection}
                                      onClick={() => handleUpdateSection(sec.id)}
                                      className="p-2 rounded-lg apple-btn-primary text-xs font-bold transition flex items-center justify-center shrink-0"
                                      title="Guardar nombre"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingSectionId(null)}
                                      className="p-2 rounded-lg apple-btn-secondary text-xs font-bold transition flex items-center justify-center shrink-0"
                                      title="Cancelar"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <span className="text-xs font-semibold text-[var(--text-secondary)] shrink-0">
                                      Sección {idx + 1}:
                                    </span>
                                    <span className="text-xs font-semibold truncate text-[var(--text-primary)]">
                                      <RichTextContent html={sec.title} inline />
                                    </span>
                                    {isSelected && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full shrink-0 font-semibold border openlms-surface-2 text-[var(--text-primary)]">
                                        Activa
                                      </span>
                                    )}
                                  </div>
                                )}

                                {!isEditingThisSection && (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[11px] tabular-nums text-[var(--text-secondary)] mr-1">
                                      {sec.lessons?.length || 0} lecc.
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedSectionId(sec.id)}
                                      className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                                        isSelected
                                          ? 'bg-[var(--cta-bg)] text-[var(--cta-fg)]'
                                          : 'glass-action-btn'
                                      }`}
                                      title="Seleccionar para agregar lecciones"
                                    >
                                      {isSelected ? 'Activa' : 'Elegir'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditSection(sec)}
                                      className={`p-1.5 rounded-lg transition ${
                                        isLight
                                          ? 'hover:bg-slate-200 text-slate-600'
                                          : 'hover:bg-white/10 text-slate-400 hover:text-white'
                                      }`}
                                      title="Editar título de la sección"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSection(sec)}
                                      className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/20 hover:text-red-300 transition"
                                      title="Eliminar sección"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                              <div className={isLight ? 'divide-y divide-black/5' : 'divide-y divide-white/5'}>
                                {(sec.lessons || []).map((les) => {
                                  if (!les) return null;
                                  return (
                                    <div
                                      key={les.id}
                                      className="px-4 py-3 flex items-center justify-between gap-3"
                                    >
                                      <div className="min-w-0">
                                        <p className="text-xs sm:text-sm font-semibold truncate text-[var(--text-primary)]">
                                          <RichTextContent html={les.title} inline />
                                        </p>
                                        <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                                          Tipo: {les.lesson_type} · {les.duration_seconds}s
                                        </span>
                                      </div>

                                        {/* Interruptor Preview Libre, Editar y Eliminar Lección */}
                                        <div className="flex items-center gap-2 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleStartEditLesson(les, sec.id)
                                            }
                                            className={`p-1.5 rounded-lg transition ${
                                              editingLessonId === les.id
                                                ? 'bg-[var(--cta-bg)] text-[var(--cta-fg)]'
                                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10'
                                            }`}
                                            title="Editar lección y gestionar adjuntos"
                                          >
                                            <Edit3 className="w-3.5 h-3.5" />
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleTogglePreviewSwitch(
                                                les.id,
                                                les.is_free_preview
                                              )
                                            }
                                            className={`touch-target px-3 py-1.5 rounded-full border text-xs font-semibold transition flex items-center gap-1.5 ${
                                              les.is_free_preview
                                                ? 'status-badge-success'
                                                : 'glass-pill text-[var(--text-secondary)]'
                                            }`}
                                            title="Conmutar Preview Libre"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                            <span>
                                              {les.is_free_preview
                                                ? 'Preview Libre: SÍ'
                                                : 'Preview Libre: NO'}
                                            </span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => handleDeleteLesson(les.id, les.title)}
                                            className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/20 hover:text-red-300 transition"
                                            title="Eliminar lección"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>

                {/* Creador / Editor de Lecciones Polimórficas — Apple Graphite & Titanium Glass */}
                <div className="openlms-card rounded-3xl p-4 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-semibold tracking-wider uppercase text-[var(--text-secondary)]">
                        3. Editor de Lecciones
                      </span>
                      <h3 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--text-primary)] mt-0.5">
                        {editingLessonId
                          ? 'Editar Lección y Recursos Adjuntos'
                          : 'Agregar Lección (Video, Presentación o Artículo)'}
                      </h3>
                    </div>

                    {editingLessonId && (
                      <button
                        type="button"
                        onClick={resetLessonForm}
                        className="px-3.5 py-1.5 rounded-full apple-btn-secondary text-xs font-semibold transition"
                      >
                        Cancelar edición (Crear nueva)
                      </button>
                    )}
                  </div>

                  {loadingLessonEdit && (
                    <div className="p-3.5 rounded-2xl openlms-surface-2 text-xs text-[var(--text-secondary)] animate-pulse">
                      Cargando contenido y archivos adjuntos de la lección seleccionada...
                    </div>
                  )}

                  <form onSubmit={handleSaveLesson} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold mb-1.5 text-[var(--text-secondary)]">
                          Sección destino
                        </label>
                        <select
                          required
                          value={selectedSectionId}
                          onChange={(e) => setSelectedSectionId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl openlms-input text-xs transition"
                        >
                          <option value="">Seleccionar sección...</option>
                          {(activeEditingCourse?.sections || []).map((s) => (
                            <option key={s.id} value={s.id}>
                              {stripHtmlToPlainText(s.title)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="studio-lesson-title"
                          className="block text-xs font-semibold mb-1.5 text-[var(--text-secondary)]"
                        >
                          Título de la lección
                        </label>
                        <RichTextEditor
                          id="studio-lesson-title"
                          variant="inline"
                          ariaLabel="Título de la lección"
                          value={lessonTitle}
                          onChange={setLessonTitle}
                          placeholder="Ej. 1.1 Configuración de Firewall Zero Trust"
                        />
                      </div>
                    </div>

                    {/* Segmented Control estilo Apple Graphite & Titanium Glass */}
                    <div className="p-1 rounded-2xl openlms-surface-2 grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => setLessonType('video')}
                        className={`touch-target py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                          lessonType === 'video'
                            ? 'bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <MonitorPlay className="w-4 h-4" />
                        <span>Video</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLessonType('presentation')}
                        className={`touch-target py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                          lessonType === 'presentation'
                            ? 'bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Presentation className="w-4 h-4" />
                        <span>Presentación</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLessonType('article')}
                        className={`touch-target py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                          lessonType === 'article'
                            ? 'bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <FileText className="w-4 h-4" />
                        <span>Artículo</span>
                      </button>
                    </div>

                    {/* Campos condicionales según lesson_type */}
                    {(lessonType === 'video' || lessonType === 'presentation') && (
                      <div className="p-4 rounded-2xl openlms-surface-2 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <label className="block text-xs font-semibold uppercase text-[var(--text-secondary)]">
                            URL del Recurso o Subida de Archivo Multimedia
                          </label>
                          {lessonType === 'video' && (
                            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                              Soporta YouTube, Vimeo, Supabase Storage o BYTEA
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={lessonContentUrl}
                          onChange={(e) => setLessonContentUrl(e.target.value)}
                          placeholder={
                            lessonType === 'video'
                              ? 'Pega enlace de YouTube (watch/shorts/youtu.be), Vimeo o sube un archivo'
                              : 'https://... o sube un archivo desde tu equipo'
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl openlms-input text-xs transition"
                        />

                        {/* Indicador inteligente de tipo de streaming */}
                        {lessonType === 'video' && lessonContentUrl && (() => {
                          const embed = getStreamingEmbedUrl(lessonContentUrl);
                          if (embed?.type === 'youtube') {
                            return (
                              <div className="p-2.5 rounded-xl status-badge-error flex items-center gap-2 text-xs font-medium">
                                <span className="w-2 h-2 rounded-full bg-[var(--status-error)] animate-pulse" />
                                <span>Enlace de YouTube verificado: se reproducirá mediante el reproductor embebido oficial.</span>
                              </div>
                            );
                          }
                          if (embed?.type === 'vimeo') {
                            return (
                              <div className="p-2.5 rounded-xl glass-pill flex items-center gap-2 text-xs text-[var(--text-primary)] font-medium">
                                <span className="w-2 h-2 rounded-full bg-[var(--status-success)] animate-pulse" />
                                <span>Enlace de Vimeo verificado: se reproducirá mediante el reproductor embebido oficial.</span>
                              </div>
                            );
                          }
                          if (
                            lessonContentUrl.startsWith('blob:') ||
                            lessonContentUrl.startsWith('data:') ||
                            lessonContentUrl.startsWith('local://media/') ||
                            lessonContentUrl.includes('/descargar-archivo')
                          ) {
                            return (
                              <div className="p-2.5 rounded-xl status-badge-success flex items-center gap-2 text-xs font-medium">
                                <span className="w-2 h-2 rounded-full bg-[var(--status-success)]" />
                                <span>Archivo multimedia verificado (almacenamiento local BYTEA / IndexedDB).</span>
                              </div>
                            );
                          }
                          if (lessonContentUrl.includes('supabase.co/storage')) {
                            return (
                              <div className="p-2.5 rounded-xl status-badge-success flex items-center gap-2 text-xs font-medium">
                                <span className="w-2 h-2 rounded-full bg-[var(--status-success)]" />
                                <span>Video alojado en Supabase Storage (streaming directo por HTTP).</span>
                              </div>
                            );
                          }
                          return null;
                        })()}

                        <div className="flex flex-wrap items-center gap-3">
                          <label className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold cursor-pointer inline-flex items-center gap-2 transition">
                            <UploadCloud className="w-4 h-4" />
                            <span>
                              {uploadingMedia
                                ? `Subiendo (${mediaUploadProgress}%)...`
                                : 'Subir Archivo Multimedia'}
                            </span>
                            <input
                              type="file"
                              accept={
                                lessonType === 'video'
                                  ? 'video/*'
                                  : '.pdf,image/*,.ppt,.pptx'
                              }
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) executeLessonMediaUpload(f);
                              }}
                              className="hidden"
                            />
                          </label>

                          {/* Botón "Reintentar subida" (RF08 CA3) */}
                          {(mediaUploadError || pendingMediaFile) && (
                            <button
                              type="button"
                              onClick={() =>
                                pendingMediaFile &&
                                executeLessonMediaUpload(pendingMediaFile)
                              }
                              className="touch-target px-3.5 py-2 rounded-full status-badge-warning text-xs font-semibold flex items-center gap-1.5"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Reintentar subida</span>
                            </button>
                          )}
                        </div>

                        {uploadingMedia && (
                          <div className="h-2 w-full rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[var(--cta-bg)] transition-all"
                              style={{ width: `${mediaUploadProgress}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Contenido y notas de la lección */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[var(--text-secondary)]">
                          Contenido y notas de la lección
                        </label>
                        <label className="px-3 py-1.5 rounded-full apple-btn-secondary text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>+ Adjuntar imagen de artículo</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleUploadArticleBinaryImage}
                            className="hidden"
                          />
                        </label>
                      </div>

                      <RichTextEditor
                        id="studio-lesson-content"
                        ariaLabel="Contenido y notas de la lección"
                        value={lessonMarkdown}
                        onChange={setLessonMarkdown}
                        placeholder="Escribe explicaciones detalladas, resumen de la clase, pasos prácticos o listas..."
                        minHeightClassName="min-h-[180px]"
                      />

                      {lessonBinaryImages.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {lessonBinaryImages.map((img, i) => (
                            <span
                              key={i}
                              className="px-2.5 py-1 rounded-lg status-badge-success text-[11px] font-medium"
                            >
                              Imagen #{i + 1}: {img.caption}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Materiales y Recursos Adjuntos (Múltiples Archivos -> Supabase Storage 'course-media') */}
                    <div
                      className={`p-4 sm:p-5 rounded-2xl border space-y-4 transition ${
                        isDraggingAttachments
                          ? 'bg-[var(--bg-surface-2)] border-[var(--border-strong)]'
                          : 'openlms-surface-2'
                      }`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingAttachments(true);
                      }}
                      onDragLeave={() => setIsDraggingAttachments(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingAttachments(false);
                        if (e.dataTransfer.files?.length) {
                          handleAddAttachmentFiles(e.dataTransfer.files);
                        }
                      }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl glass-pill flex items-center justify-center text-[var(--text-primary)]">
                            <Paperclip className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                              Materiales y Recursos Adjuntos (Múltiples Archivos)
                            </h4>
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              Arrastra varios archivos aquí o selecciónalos: PDF, PowerPoint, Word, Video, Excel, ZIP o Imágenes
                            </p>
                          </div>
                        </div>

                        <label className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-2 transition shrink-0">
                          <UploadCloud className="w-4 h-4" />
                          <span>+ Agregar Archivos (PDF, PPT, Word, Video, Excel, ZIP)</span>
                          <input
                            type="file"
                            multiple
                            accept="image/*,.mp4,.webm,.mov,.pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.zip,.rar,.7z,.txt,.md,.json"
                            onChange={(e) => {
                              if (e.target.files?.length) {
                                handleAddAttachmentFiles(e.target.files);
                              }
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {lessonAttachmentsQueue.length === 0 ? (
                        <div className="py-5 px-4 rounded-xl border border-dashed border-[var(--border-strong)] text-center text-xs text-[var(--text-secondary)]">
                          Aún no has adjuntado archivos complementarios a esta lección. Puedes subir varios a la vez (ej. PDF + .pptx + .docx + .zip).
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {lessonAttachmentsQueue.map((att) => {
                            const meta = getAttachmentCategoryMeta(
                              att.file_category,
                              att.file_name
                            );
                            const Icon = meta.Icon;
                            return (
                              <div
                                key={att.localKey}
                                className="p-3 rounded-xl openlms-surface-1 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div
                                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                                    >
                                      <Icon className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                        {att.file_name}
                                      </p>
                                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                        <span
                                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase ${meta.badgeClass}`}
                                        >
                                          {meta.label}
                                        </span>
                                        <span className="text-[11px] text-[var(--text-secondary)]">
                                          {formatFileSizeBytes(att.file_size_bytes)}
                                        </span>
                                        {att.status === 'uploading' && (
                                          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                                            Subiendo ({att.progress}%)...
                                          </span>
                                        )}
                                        {att.status === 'saved' && (
                                          <span className="text-[11px] font-medium text-[var(--status-success)]">
                                            Guardado en Supabase Storage
                                          </span>
                                        )}
                                        {att.status === 'uploaded' && (
                                          <span className="text-[11px] font-medium text-[var(--status-success)]">
                                            Listo para vincular al guardar lección
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {att.status === 'error' && att.file && (
                                      <button
                                        type="button"
                                        onClick={() => handleRetryAttachment(att)}
                                        className="px-2.5 py-1.5 rounded-lg status-badge-warning text-[11px] font-semibold inline-flex items-center gap-1"
                                      >
                                        <RefreshCw className="w-3 h-3" />
                                        <span>Reintentar</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={att.status === 'uploading'}
                                      onClick={() => handleRemoveAttachment(att)}
                                      className="p-1.5 rounded-lg text-[var(--status-error)] hover:bg-[var(--status-error-bg)] transition disabled:opacity-40"
                                      title="Eliminar archivo adjunto"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {att.status === 'uploading' && (
                                  <div className="h-1.5 w-full rounded-full bg-black/20 dark:bg-white/10 overflow-hidden">
                                    <div
                                      className="h-full bg-[var(--status-success)] transition-all duration-200"
                                      style={{ width: `${att.progress}%` }}
                                    />
                                  </div>
                                )}

                                {att.status === 'error' && att.error && (
                                  <p className="text-[11px] text-[var(--status-error)]">{att.error}</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-[var(--text-secondary)] mb-1">
                          Duración Estimada (Segundos)
                        </label>
                        <input
                          type="number"
                          min={60}
                          value={lessonDurationSec}
                          onChange={(e) =>
                            setLessonDurationSec(Number(e.target.value))
                          }
                          className="w-full px-3.5 py-2 rounded-xl openlms-input text-sm tabular-nums transition"
                        />
                      </div>

                      {/* Switch Preview Libre al crear lección (RF09) */}
                      <div className="pt-4">
                        <button
                          type="button"
                          onClick={() => setLessonIsFreePreview((p) => !p)}
                          className={`touch-target w-full py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-between transition ${
                            lessonIsFreePreview
                              ? 'status-badge-success'
                              : 'openlms-input text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span>Habilitar Preview Libre (Demo Público)</span>
                          <span>{lessonIsFreePreview ? 'ACTIVO' : 'INACTIVO'}</span>
                        </button>
                      </div>
                    </div>

                    {feedback && (
                      <div
                        className={`p-3.5 rounded-2xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
                          feedback.type === 'success'
                            ? 'status-badge-success'
                            : 'status-badge-error'
                        }`}
                      >
                        <span className="font-semibold">{feedback.text}</span>
                        <button
                          type="button"
                          onClick={() => setFeedback(null)}
                          className="text-xs font-bold hover:underline shrink-0"
                        >
                          Cerrar
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingLesson}
                      className="touch-target w-full py-3.5 px-6 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                    >
                      {savingLesson && <RefreshCw className="w-4 h-4 animate-spin" />}
                      <span>
                        {savingLesson
                          ? 'Guardando lección...'
                          : editingLessonId
                          ? 'Actualizar Lección y Adjuntos'
                          : 'Guardar Lección en la Sección'}
                      </span>
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* PESTAÑA 3: EVALUACIÓN Y CALIFICACIONES POR CURSO (DOCENTE) */}
      {activeStudioTab === 'grading' && (
        <section className="glass-card rounded-3xl p-4 sm:p-6 lg:p-8 space-y-6 min-w-0">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
            <div className="space-y-1 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Panel Docente · Evaluación Académica
              </span>
              <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                Evaluación y Calificaciones
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Selecciona uno de tus cursos para revisar el avance de cada estudiante, asignar su calificación (0–100) y escribir retroalimentación.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <select
                aria-label="Seleccionar curso para calificar"
                value={gradingCourseId}
                onChange={(e) => setGradingCourseId(e.target.value)}
                disabled={studioCourses.length === 0}
                className="touch-target px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-medium openlms-input min-w-0 sm:max-w-xs"
              >
                {studioCourses.length === 0 ? (
                  <option value="">Sin cursos creados</option>
                ) : (
                  studioCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {stripHtmlToPlainText(c.title)}
                    </option>
                  ))
                )}
              </select>

              <button
                type="button"
                disabled={!gradingCourseId || loadingGrades}
                onClick={() => void loadCourseGradesList(gradingCourseId)}
                className="touch-target px-4 py-2.5 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingGrades ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
            </div>
          </div>

          {studioCourses.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Crea y publica un curso para evaluar estudiantes matriculados.
              </p>
              <button
                type="button"
                onClick={handleStartCreateNewCourse}
                className="touch-target px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold"
              >
                Crear mi primer curso
              </button>
            </div>
          ) : (
            <>
              {/* Resumen numérico del curso seleccionado */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl openlms-surface-2 p-3.5 sm:p-4 space-y-1 min-w-0">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] block truncate">
                    Inscritos
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {gradingSummary.total}
                  </span>
                </div>
                <div className="rounded-2xl openlms-surface-2 p-3.5 sm:p-4 space-y-1 min-w-0">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] block truncate">
                    Evaluados
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {gradingSummary.gradedCount} / {gradingSummary.total}
                  </span>
                </div>
                <div className="rounded-2xl openlms-surface-2 p-3.5 sm:p-4 space-y-1 min-w-0">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] block truncate">
                    Aprobados (≥ 70)
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-[var(--status-success)] tabular-nums">
                    {gradingSummary.passedCount}
                  </span>
                </div>
                <div className="rounded-2xl openlms-surface-2 p-3.5 sm:p-4 space-y-1 min-w-0">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] block truncate">
                    Promedio del curso
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {gradingSummary.average !== null ? `${gradingSummary.average}/100` : '—'}
                  </span>
                </div>
              </div>

              {/* Buscador de estudiantes */}
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={gradingSearch}
                  onChange={(e) => setGradingSearch(e.target.value)}
                  placeholder="Buscar estudiante por nombre o correo..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-full text-xs sm:text-sm openlms-input"
                />
              </div>

              {/* Listado de estudiantes matriculados con formulario de nota */}
              {loadingGrades ? (
                <div className="space-y-3 animate-pulse">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-32 rounded-2xl openlms-surface-2"
                    />
                  ))}
                </div>
              ) : filteredGradingStudents.length === 0 ? (
                <div className="py-10 text-center space-y-2 rounded-2xl openlms-surface-2 px-4">
                  <Users className="w-8 h-8 mx-auto text-[var(--text-secondary)]" />
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {gradingStudents.length === 0
                      ? 'Todavía no hay estudiantes matriculados en este curso.'
                      : 'Ningún estudiante coincide con tu búsqueda.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredGradingStudents.map((st) => {
                    const draft = gradeDrafts[st.enrollment_id] || {
                      score:
                        st.final_score !== null && st.final_score !== undefined
                          ? String(st.final_score)
                          : '',
                      feedback: st.grade_feedback || '',
                    };
                    const isGraded =
                      st.final_score !== null && st.final_score !== undefined;
                    const isPassed = isGraded && Number(st.final_score) >= 70;
                    const isSaving = savingGradeId === st.enrollment_id;

                    return (
                      <article
                        key={st.enrollment_id}
                        className="rounded-2xl openlms-surface-1 p-4 sm:p-5 space-y-4 min-w-0"
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <HybridImage
                              archivoId={st.student_avatar_archivo_id}
                              fallbackUrl={st.student_avatar_url}
                              placeholderText={st.student_name.slice(0, 2)}
                              className="w-10 h-10 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                                  {st.student_name}
                                </h3>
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
                                    ? 'Pendiente de evaluación'
                                    : isPassed
                                    ? `Aprobado (${st.final_score}/100)`
                                    : `No aprobado (${st.final_score}/100)`}
                                </span>
                              </div>
                              <p className="text-xs text-[var(--text-secondary)] truncate">
                                {st.student_email}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 flex-wrap text-xs text-[var(--text-secondary)] shrink-0">
                            <div className="flex items-center gap-2">
                              <span>Avance:</span>
                              <div className="w-24 h-2 rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--text-primary)] transition-all"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, Math.round(st.progress_percent)))}%`,
                                  }}
                                />
                              </div>
                              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                                {Math.round(st.progress_percent)}%
                              </span>
                            </div>
                            {st.graded_at && (
                              <span className="text-[11px]">
                                Evaluado: {new Date(st.graded_at).toLocaleDateString('es-ES')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start pt-2 border-t border-[var(--border-subtle)]">
                          <div className="lg:col-span-3 space-y-1">
                            <label
                              htmlFor={`grade-score-${st.enrollment_id}`}
                              className="block text-xs font-semibold text-[var(--text-secondary)]"
                            >
                              Calificación (0–100)
                            </label>
                            <input
                              id={`grade-score-${st.enrollment_id}`}
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={draft.score}
                              onChange={(e) =>
                                setGradeDrafts((prev) => ({
                                  ...prev,
                                  [st.enrollment_id]: {
                                    score: e.target.value,
                                    feedback: draft.feedback,
                                  },
                                }))
                              }
                              placeholder="0 - 100"
                              className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm openlms-input tabular-nums"
                            />
                          </div>

                          <div className="lg:col-span-6 space-y-1">
                            <label
                              htmlFor={`grade-feedback-${st.enrollment_id}`}
                              className="block text-xs font-semibold text-[var(--text-secondary)]"
                            >
                              Retroalimentación del docente
                            </label>
                            <textarea
                              id={`grade-feedback-${st.enrollment_id}`}
                              rows={2}
                              value={draft.feedback}
                              onChange={(e) =>
                                setGradeDrafts((prev) => ({
                                  ...prev,
                                  [st.enrollment_id]: {
                                    score: draft.score,
                                    feedback: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Observaciones sobre desempeño, proyecto o áreas de mejora..."
                              className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm openlms-input resize-none"
                            />
                          </div>

                          <div className="lg:col-span-3 flex lg:flex-col justify-end lg:pt-5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleSaveStudentGrade(st)}
                              className="touch-target w-full px-4 py-2.5 rounded-full apple-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
                            >
                              {isSaving ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Award className="w-3.5 h-3.5" />
                              )}
                              <span>{isGraded ? 'Actualizar nota' : 'Guardar nota'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* PESTAÑA 4: REPORTES DOCENTES Y AUDITORÍA (RP03, RP04 y RP05 — TABLA 19 ERS) */}
      {activeStudioTab === 'reports' && (
        <div className="space-y-8">
          {/* REPORTE RP03 — INSCRITOS POR CURSO (vw_rp03_enrolled_by_course) */}
          <div className="openlms-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  REPORTE DE ESTUDIANTES
                </span>
                <h2 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  Estudiantes Inscritos por Curso
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Filtra por curso y rango de fechas de matrícula. Exportable en Excel
                  (.xlsx), CSV y PDF.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={rp03CourseId}
                  onChange={(e) => setRp03CourseId(e.target.value)}
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                >
                  <option value="all">Todos mis cursos</option>
                  {(studioCourses || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {stripHtmlToPlainText(c.title)}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  value={rp03FromDate}
                  onChange={(e) => setRp03FromDate(e.target.value)}
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                  title="Fecha desde"
                />
                <input
                  type="date"
                  value={rp03ToDate}
                  onChange={(e) => setRp03ToDate(e.target.value)}
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                  title="Fecha hasta"
                />

                <button
                  type="button"
                  onClick={() =>
                    exportReportToExcel({
                      sheetName: 'RP03_Inscritos',
                      headers: [
                        'Curso',
                        'Estudiante',
                        'Correo',
                        'Fecha Inscripción',
                        '% Avance',
                      ],
                      rows: rp03Rows.map((r) => [
                        stripHtmlToPlainText(r.course_title),
                        r.student_name,
                        r.student_email,
                        new Date(r.enrolled_at).toLocaleString('es-ES'),
                        `${Math.round(r.progress_percent)}%`,
                      ]),
                      fileName: 'OpenLMS_RP03_Inscritos_Por_Curso.xlsx',
                    })
                  }
                  className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportReportToPdf({
                      reportCode: 'RP03',
                      title: 'Reporte de Estudiantes Inscritos por Curso',
                      subtitle: `Docente: ${user.full_name}`,
                      headers: [
                        'Curso',
                        'Estudiante',
                        'Correo Electrónico',
                        'Fecha de Inscripción',
                        '% Avance',
                      ],
                      rows: rp03Rows.map((r) => [
                        stripHtmlToPlainText(r.course_title),
                        r.student_name,
                        r.student_email,
                        new Date(r.enrolled_at).toLocaleString('es-ES'),
                        `${Math.round(r.progress_percent)}%`,
                      ]),
                      fileName: 'OpenLMS_RP03_Inscritos_Por_Curso.pdf',
                    })
                  }
                  className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/10 text-[var(--text-secondary)] text-xs font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Curso</th>
                    <th className="py-3 px-4">Estudiante</th>
                    <th className="py-3 px-4">Correo</th>
                    <th className="py-3 px-4">Fecha Inscripción</th>
                    <th className="py-3 px-4">% Avance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {rp03Rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        Sin registros para este filtro.
                      </td>
                    </tr>
                  ) : (
                    rp03Rows.map((r, i) => (
                      <tr key={i} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                          <RichTextContent html={r.course_title} inline />
                        </td>
                        <td className="py-3 px-4 text-[var(--text-primary)]">{r.student_name}</td>
                        <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                          {r.student_email}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                          {new Date(r.enrolled_at).toLocaleString('es-ES')}
                        </td>
                        <td className="py-3 px-4 tabular-nums font-semibold text-[var(--text-primary)]">
                          {Math.round(r.progress_percent)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* REPORTE RP04 — ESTADO DE MIS CURSOS (vw_rp04_instructor_courses_status) */}
          <div className="openlms-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  ESTADO DE CURSOS
                </span>
                <h2 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  Estado de Mis Cursos
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Filtra por estado (Borrador / Publicado) y Área Temática. Exportable en
                  Excel y PDF.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={rp04Status}
                  onChange={(e) =>
                    setRp04Status(e.target.value as 'all' | 'published' | 'draft')
                  }
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                >
                  <option value="all">Todos los estados</option>
                  <option value="published">Publicados</option>
                  <option value="draft">En Borrador</option>
                </select>

                <select
                  value={rp04Area}
                  onChange={(e) => setRp04Area(e.target.value)}
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                >
                  <option value="all">Todas las áreas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    exportReportToExcel({
                      sheetName: 'RP04_Estado_Cursos',
                      headers: [
                        'Título del Curso',
                        'Área Temática',
                        'Estado',
                        'Total Inscritos',
                        'Lecciones en Preview Libre',
                        'Fecha Creación',
                      ],
                      rows: rp04Rows.map((r) => [
                        stripHtmlToPlainText(r.course_title),
                        r.area_name,
                        r.is_published ? 'Publicado' : 'Borrador',
                        r.enrolled_count,
                        r.free_preview_lessons_count,
                        new Date(r.created_at).toLocaleDateString('es-ES'),
                      ]),
                      fileName: 'OpenLMS_RP04_Estado_Mis_Cursos.xlsx',
                    })
                  }
                  className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportReportToPdf({
                      reportCode: 'RP04',
                      title: 'Reporte de Estado de Mis Cursos en Course Studio',
                      subtitle: `Docente: ${user.full_name}`,
                      headers: [
                        'Curso',
                        'Área Temática',
                        'Estado',
                        'Inscritos',
                        'Lecciones Preview Libre',
                        'Creación',
                      ],
                      rows: rp04Rows.map((r) => [
                        stripHtmlToPlainText(r.course_title),
                        r.area_name,
                        r.is_published ? 'Publicado' : 'Borrador',
                        String(r.enrolled_count),
                        String(r.free_preview_lessons_count),
                        new Date(r.created_at).toLocaleDateString('es-ES'),
                      ]),
                      fileName: 'OpenLMS_RP04_Estado_Mis_Cursos.pdf',
                    })
                  }
                  className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/10 text-[var(--text-secondary)] text-xs font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Curso</th>
                    <th className="py-3 px-4">Área Única</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Inscritos</th>
                    <th className="py-3 px-4">Lecciones Preview</th>
                    <th className="py-3 px-4">Creado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {rp04Rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--text-secondary)]">
                        Sin registros para el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    rp04Rows.map((r, i) => (
                      <tr key={i} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                          <RichTextContent html={r.course_title} inline />
                        </td>
                        <td className="py-3 px-4 text-[var(--text-secondary)]">{r.area_name}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              r.is_published
                                ? 'status-badge-success'
                                : 'status-badge-warning'
                            }`}
                          >
                            {r.is_published ? 'Publicado' : 'Borrador'}
                          </span>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-[var(--text-primary)]">{r.enrolled_count}</td>
                        <td className="py-3 px-4 tabular-nums text-[var(--text-primary)]">
                          {r.free_preview_lessons_count}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                          {new Date(r.created_at).toLocaleDateString('es-ES')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* REPORTE RP05 — AUDITORÍA DE ACCESOS DENEGADOS 401/403 (vw_rp05_access_audit_logs) */}
          <div className="openlms-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-[var(--status-error)] uppercase">
                  AUDITORÍA DE ACCESOS
                </span>
                <h2 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  Auditoría de Accesos Denegados (HTTP 401 y 403)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Filtra por código HTTP (401/403), endpoint y fecha. Exportable en CSV.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={rp05HttpStatus}
                  onChange={(e) =>
                    setRp05HttpStatus(e.target.value as 'all' | '401' | '403')
                  }
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                >
                  <option value="all">401 y 403 (Todos)</option>
                  <option value="401">HTTP 401 Unauthorized</option>
                  <option value="403">HTTP 403 Forbidden</option>
                </select>

                <input
                  type="text"
                  value={rp05EndpointQuery}
                  onChange={(e) => setRp05EndpointQuery(e.target.value)}
                  placeholder="Filtrar endpoint (/studio, /auth)..."
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                />

                <input
                  type="date"
                  value={rp05FromDate}
                  onChange={(e) => setRp05FromDate(e.target.value)}
                  className="px-3 py-2 rounded-xl openlms-input text-xs transition"
                />

                <button
                  type="button"
                  onClick={() =>
                    exportReportToCsv({
                      headers: [
                        'Fecha y Hora',
                        'Código HTTP',
                        'Método',
                        'Endpoint',
                        'Usuario ID / IP',
                        'Motivo de Rechazo',
                      ],
                      rows: rp05Rows.map((r) => [
                        new Date(r.occurred_at).toLocaleString('es-ES'),
                        r.http_status,
                        r.http_method,
                        r.endpoint,
                        r.user_id || r.ip_address || 'Anónimo',
                        r.reason,
                      ]),
                      fileName: 'OpenLMS_RP05_Auditoria_Accesos_401_403.csv',
                    })
                  }
                  className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/10 text-[var(--text-secondary)] text-xs font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Fecha / Hora</th>
                    <th className="py-3 px-4">HTTP</th>
                    <th className="py-3 px-4">Endpoint</th>
                    <th className="py-3 px-4">Usuario / IP</th>
                    <th className="py-3 px-4">Motivo Registrado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {rp05Rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        No hay incidentes registrados para el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    rp05Rows.map((r, i) => (
                      <tr key={i} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                          {new Date(r.occurred_at).toLocaleString('es-ES')}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-xs font-bold ${
                              r.http_status === 401
                                ? 'status-badge-warning'
                                : 'status-badge-error'
                            }`}
                          >
                            {r.http_status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[var(--text-primary)]">
                          {r.http_method} {r.endpoint}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[var(--text-secondary)]">
                          {r.user_id ? r.user_id.slice(0, 12) + '...' : r.ip_address}
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--text-primary)]">{r.reason}</td>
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

