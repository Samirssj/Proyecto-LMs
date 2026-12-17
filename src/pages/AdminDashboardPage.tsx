import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GraduationCap,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { HybridImage } from '../components/common/HybridImage';
import { RichTextContent } from '../components/ui/RichTextContent';
import { stripHtmlToPlainText } from '../utils/richText';
import {
  adminDeleteArea,
  adminDeleteCourse,
  adminDeleteUser,
  adminSuspendUser,
  adminToggleCoursePublish,
  adminUnsuspendUser,
  adminUpdateUserRoles,
  adminUpsertArea,
  fetchAdminCourses,
  fetchAdminDashboardSummary,
  fetchAdminUsers,
  fetchAreas,
} from '../services/openLmsApi';
import {
  exportAdminGlobalAuditExcel,
  exportAdminGlobalAuditPdf,
} from '../services/reportExportService';
import type {
  AdminCourseItem,
  AdminDashboardSummary,
  AdminUserItem,
  AreaRecord,
} from '../types/database';

type AdminTab = 'overview' | 'users' | 'courses' | 'areas';
type UserRoleFilter = 'all' | 'admins' | 'instructors' | 'students' | 'suspended';
type CourseStatusFilter = 'all' | 'published' | 'draft';

const ICON_OPTIONS = [
  'BookOpen',
  'Shield',
  'Cpu',
  'Code2',
  'Terminal',
  'Network',
  'Database',
  'Cloud',
  'Layers',
  'Smartphone',
  'Brain',
  'Globe',
];

function slugifyArea(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatShortDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const AdminDashboardPage: React.FC = () => {
  const { user, refreshProfile } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [courses, setCourses] = useState<AdminCourseItem[]>([]);
  const [areas, setAreas] = useState<AreaRecord[]>([]);

  // Filtros de Usuarios
  const [userQuery, setUserQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<UserRoleFilter>('all');

  // Filtros de Cursos
  const [courseQuery, setCourseQuery] = useState('');
  const [courseStatusFilter, setCourseStatusFilter] = useState<CourseStatusFilter>('all');
  const [courseAreaFilter, setCourseAreaFilter] = useState<string>('all');

  // Estados de acción / modales de confirmación
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    target: AdminUserItem;
    nextIsInstructor: boolean;
    nextIsAdmin: boolean;
    summaryText: string;
  } | null>(null);
  const [pendingCourseDelete, setPendingCourseDelete] = useState<AdminCourseItem | null>(null);
  const [pendingAreaDelete, setPendingAreaDelete] = useState<AreaRecord | null>(null);

  // Modales de moderación de usuarios (suspensión temporal / reactivación / eliminación permanente)
  const [pendingSuspendUser, setPendingSuspendUser] = useState<AdminUserItem | null>(null);
  const [suspendUntilLocal, setSuspendUntilLocal] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [pendingUnsuspendUser, setPendingUnsuspendUser] = useState<AdminUserItem | null>(null);
  const [pendingUserDelete, setPendingUserDelete] = useState<AdminUserItem | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Formulario CRUD de Áreas
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [areaName, setAreaName] = useState('');
  const [areaSlug, setAreaSlug] = useState('');
  const [areaSlugTouched, setAreaSlugTouched] = useState(false);
  const [areaDescription, setAreaDescription] = useState('');
  const [areaIconName, setAreaIconName] = useState('BookOpen');
  const [savingArea, setSavingArea] = useState(false);

  // Exportación PDF / Excel
  const [exportingType, setExportingType] = useState<'pdf' | 'xlsx' | null>(null);

  const loadAllAdminData = useCallback(async (isSilentRefresh = false) => {
    setErrorMessage(null);
    if (isSilentRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [summaryRes, usersRes, coursesRes, areasRes] = await Promise.all([
        fetchAdminDashboardSummary(),
        fetchAdminUsers(),
        fetchAdminCourses(),
        fetchAreas(),
      ]);
      setSummary(summaryRes);
      setUsers(usersRes);
      setCourses(coursesRes);
      setAreas(areasRes);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la información del Panel de Administrador.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData(false);
  }, [loadAllAdminData]);

  const showToast = (msg: string) => {
    setFeedbackMessage(msg);
    setErrorMessage(null);
  };

  // Estadísticas derivadas
  const completionRate = useMemo(() => {
    if (!summary || summary.total_enrollments <= 0) return 0;
    return Math.round((summary.completed_enrollments / summary.total_enrollments) * 100);
  }, [summary]);

  const maxAreaCourses = useMemo(() => {
    if (!summary || summary.areas_breakdown.length === 0) return 1;
    return Math.max(1, ...summary.areas_breakdown.map((a) => a.courses_count));
  }, [summary]);

  const areaStatsMap = useMemo(() => {
    const map = new Map<string, { courses: number; published: number; enrollments: number }>();
    for (const item of summary?.areas_breakdown || []) {
      map.set(item.area_id, {
        courses: item.courses_count,
        published: item.published_courses_count,
        enrollments: item.enrollments_count,
      });
    }
    return map;
  }, [summary]);

  const activeAdminsCount = useMemo(
    () => users.filter((u) => u.is_admin).length,
    [users]
  );

  const suspendedUsersCount = useMemo(
    () => users.filter((u) => Boolean(u.is_suspended)).length,
    [users]
  );

  // Usuarios filtrados
  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter === 'admins' && !u.is_admin) return false;
      if (userRoleFilter === 'instructors' && !u.is_instructor) return false;
      if (userRoleFilter === 'students' && (u.is_instructor || u.is_admin)) return false;
      if (userRoleFilter === 'suspended' && !u.is_suspended) return false;
      if (q) {
        return (
          u.full_name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, userQuery, userRoleFilter]);

  // Cursos filtrados
  const filteredCourses = useMemo(() => {
    const q = courseQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (courseStatusFilter === 'published' && !c.is_published) return false;
      if (courseStatusFilter === 'draft' && c.is_published) return false;
      if (courseAreaFilter !== 'all' && c.area_id !== courseAreaFilter) return false;
      if (q) {
        return (
          stripHtmlToPlainText(c.title).toLowerCase().includes(q) ||
          c.instructor_name.toLowerCase().includes(q) ||
          c.instructor_email.toLowerCase().includes(q) ||
          c.area_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [courses, courseQuery, courseStatusFilter, courseAreaFilter]);

  // Acciones de Usuarios
  const handleConfirmRoleChange = async () => {
    if (!pendingRoleChange) return;
    const { target, nextIsInstructor, nextIsAdmin } = pendingRoleChange;
    setBusyKey(`role:${target.id}`);
    setErrorMessage(null);
    try {
      await adminUpdateUserRoles({
        targetUserId: target.id,
        isInstructor: nextIsInstructor,
        isAdmin: nextIsAdmin,
      });
      setPendingRoleChange(null);
      showToast(`Roles actualizados correctamente para ${target.full_name}.`);
      if (user?.id === target.id) {
        await refreshProfile();
      }
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudieron actualizar los roles.'
      );
      setPendingRoleChange(null);
    } finally {
      setBusyKey(null);
    }
  };

  const openSuspendModal = (target: AdminUserItem) => {
    const defaultUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setPendingSuspendUser(target);
    setSuspendUntilLocal(toDatetimeLocalValue(defaultUntil));
    setSuspendReason('');
    setErrorMessage(null);
  };

  const applySuspendPreset = (hours: number) => {
    const targetDate = new Date(Date.now() + hours * 60 * 60 * 1000);
    setSuspendUntilLocal(toDatetimeLocalValue(targetDate));
  };

  const handleConfirmSuspendUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSuspendUser) return;
    const parsedDate = new Date(suspendUntilLocal);
    if (!suspendUntilLocal || Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
      setErrorMessage('Selecciona una fecha y hora de término posterior al momento actual.');
      return;
    }
    if (!suspendReason.trim()) {
      setErrorMessage('Ingresa un motivo claro para la suspensión temporal.');
      return;
    }

    const target = pendingSuspendUser;
    setBusyKey(`suspend:${target.id}`);
    setErrorMessage(null);
    try {
      await adminSuspendUser(target.id, parsedDate.toISOString(), suspendReason.trim());
      setPendingSuspendUser(null);
      setSuspendReason('');
      showToast(
        `Cuenta de ${target.full_name} suspendida hasta ${formatShortDateTime(
          parsedDate.toISOString()
        )}.`
      );
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo suspender la cuenta.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmUnsuspendUser = async () => {
    if (!pendingUnsuspendUser) return;
    const target = pendingUnsuspendUser;
    setBusyKey(`unsuspend:${target.id}`);
    setErrorMessage(null);
    try {
      await adminUnsuspendUser(target.id);
      setPendingUnsuspendUser(null);
      showToast(`Suspensión levantada. ${target.full_name} ya puede acceder nuevamente.`);
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo levantar la suspensión.'
      );
      setPendingUnsuspendUser(null);
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmUserDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUserDelete) return;
    if (deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR') return;

    const target = pendingUserDelete;
    setBusyKey(`delete-user:${target.id}`);
    setErrorMessage(null);
    try {
      const res = await adminDeleteUser(target.id);
      setPendingUserDelete(null);
      setDeleteConfirmText('');
      const extras: string[] = [];
      if (res.deletedCoursesCount > 0) {
        extras.push(`${res.deletedCoursesCount} curso(s) eliminado(s)`);
      }
      if (res.removedStorageCount > 0) {
        extras.push(`${res.removedStorageCount} archivo(s) limpiado(s) en Storage`);
      }
      showToast(
        `Cuenta "${target.email}" eliminada permanentemente${
          extras.length > 0 ? ` (${extras.join(', ')})` : ''
        }.`
      );
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo eliminar la cuenta del usuario.'
      );
      setPendingUserDelete(null);
      setDeleteConfirmText('');
    } finally {
      setBusyKey(null);
    }
  };

  // Acciones de Cursos
  const handleToggleCoursePublish = async (course: AdminCourseItem) => {
    const nextState = !course.is_published;
    setBusyKey(`publish:${course.id}`);
    setErrorMessage(null);
    try {
      const plainCourseTitle = stripHtmlToPlainText(course.title);
      await adminToggleCoursePublish(course.id, nextState);
      showToast(
        nextState
          ? `Curso "${plainCourseTitle}" publicado en el catálogo.`
          : `Curso "${plainCourseTitle}" movido a borrador.`
      );
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo cambiar el estado del curso.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmCourseDelete = async () => {
    if (!pendingCourseDelete) return;
    const target = pendingCourseDelete;
    setBusyKey(`delete-course:${target.id}`);
    setErrorMessage(null);
    try {
      const res = await adminDeleteCourse(target.id);
      setPendingCourseDelete(null);
      showToast(
        `Curso "${stripHtmlToPlainText(target.title)}" eliminado permanentemente${
          res.removedStorageCount > 0
            ? ` (${res.removedStorageCount} archivo(s) limpiado(s) en Storage)`
            : ''
        }.`
      );
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo eliminar el curso.'
      );
      setPendingCourseDelete(null);
    } finally {
      setBusyKey(null);
    }
  };

  // Acciones CRUD de Áreas
  const resetAreaForm = () => {
    setEditingAreaId(null);
    setAreaName('');
    setAreaSlug('');
    setAreaSlugTouched(false);
    setAreaDescription('');
    setAreaIconName('BookOpen');
  };

  const startEditArea = (area: AreaRecord) => {
    setEditingAreaId(area.id);
    setAreaName(area.name);
    setAreaSlug(area.slug);
    setAreaSlugTouched(true);
    setAreaDescription(area.description || '');
    setAreaIconName(area.icon_name || 'BookOpen');
  };

  const handleSaveArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!areaName.trim()) {
      setErrorMessage('El nombre del área temática es obligatorio.');
      return;
    }
    const finalSlug = (areaSlug.trim() || slugifyArea(areaName)).toLowerCase();
    setSavingArea(true);
    setErrorMessage(null);
    try {
      await adminUpsertArea({
        id: editingAreaId,
        name: areaName.trim(),
        slug: finalSlug,
        description: areaDescription.trim() || null,
        iconName: areaIconName,
      });
      showToast(
        editingAreaId
          ? `Área temática "${areaName.trim()}" actualizada.`
          : `Área temática "${areaName.trim()}" creada correctamente.`
      );
      resetAreaForm();
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo guardar el área temática.'
      );
    } finally {
      setSavingArea(false);
    }
  };

  const handleConfirmAreaDelete = async () => {
    if (!pendingAreaDelete) return;
    const target = pendingAreaDelete;
    setBusyKey(`delete-area:${target.id}`);
    setErrorMessage(null);
    try {
      await adminDeleteArea(target.id);
      setPendingAreaDelete(null);
      if (editingAreaId === target.id) resetAreaForm();
      showToast(`Área temática "${target.name}" eliminada.`);
      await loadAllAdminData(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo eliminar el área temática.'
      );
      setPendingAreaDelete(null);
    } finally {
      setBusyKey(null);
    }
  };

  // Exportación Auditoría Global
  const handleExportAudit = async (format: 'pdf' | 'xlsx') => {
    if (!summary) return;
    setExportingType(format);
    setErrorMessage(null);
    try {
      if (format === 'pdf') {
        await exportAdminGlobalAuditPdf({
          summary,
          users,
          courses,
          generatedBy: `${user?.full_name || 'Administrador'} (${user?.email || ''})`,
        });
        showToast('Auditoría Global exportada en PDF.');
      } else {
        await exportAdminGlobalAuditExcel({
          summary,
          users,
          courses,
        });
        showToast('Auditoría Global exportada en Excel (.xlsx).');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el archivo de auditoría global.'
      );
    } finally {
      setExportingType(null);
    }
  };

  const tabs: { id: AdminTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    {
      id: 'overview',
      label: 'Resumen Global',
      shortLabel: 'Resumen',
      icon: <Layers className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'users',
      label: `Usuarios (${users.length})`,
      shortLabel: 'Usuarios',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'courses',
      label: `Cursos (${courses.length})`,
      shortLabel: 'Cursos',
      icon: <BookOpen className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'areas',
      label: `Áreas y Auditoría`,
      shortLabel: 'Áreas',
      icon: <FolderKanban className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="space-y-6 min-w-0 max-w-full overflow-x-clip">
      {/* Encabezado Ejecutivo del Panel Administrador */}
      <section className="glass-card rounded-3xl p-4 sm:p-6 lg:p-7 border border-[var(--border-subtle)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full openlms-surface-2 text-[11px] font-semibold text-[var(--text-secondary)]">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--text-primary)] shrink-0" />
              <span>Administrador General · RBAC Verificado</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Panel Ejecutivo de Administración
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              Supervisa métricas globales, gestiona roles de docentes y administradores, modera cursos publicados y administra las áreas temáticas de OpenLMS.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => loadAllAdminData(true)}
              disabled={refreshing || loading}
              className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center gap-2 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Control Segmentado de 4 Pestañas Estilo Apple */}
        <div
          role="tablist"
          aria-label="Secciones del panel de administración"
          className="p-1 rounded-2xl sm:rounded-full openlms-surface-2 grid grid-cols-2 sm:grid-cols-4 gap-1"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`touch-target min-h-[42px] px-2.5 sm:px-4 py-2 rounded-xl sm:rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all min-w-0 ${
                  isActive
                    ? 'bg-[var(--bg-surface-1)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.icon}
                <span className="truncate hidden sm:inline">{tab.label}</span>
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Alertas de Error y Confirmación */}
      {errorMessage && (
        <div
          role="alert"
          className="status-badge-error rounded-2xl p-3.5 sm:p-4 flex items-start justify-between gap-3 text-xs sm:text-sm"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Cerrar error"
            className="p-1 rounded-full hover:opacity-80 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {feedbackMessage && (
        <div
          role="status"
          className="status-badge-success rounded-2xl p-3.5 sm:p-4 flex items-start justify-between gap-3 text-xs sm:text-sm"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{feedbackMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="Cerrar aviso"
            className="p-1 rounded-full hover:opacity-80 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Estado de Carga Inicial */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 rounded-3xl openlms-surface-1 border border-[var(--border-subtle)]"
            />
          ))}
        </div>
      ) : (
        <>
          {/* ============================================================== */}
          {/* PESTAÑA 1: RESUMEN GLOBAL                                      */}
          {/* ============================================================== */}
          {activeTab === 'overview' && summary && (
            <div className="space-y-6">
              {/* Tarjetas KPI Sobrias */}
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
                <article className="glass-card rounded-2xl p-4 sm:p-5 space-y-2 min-w-0">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="text-xs font-semibold">Usuarios Totales</span>
                    <Users className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                      {summary.total_users}
                    </p>
                    {summary.suspended_users > 0 && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full status-badge-warning">
                        {summary.suspended_users} suspendida{summary.suspended_users === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {summary.total_instructors} docentes · {summary.total_students} estudiantes · {summary.total_admins} admin
                    {summary.suspended_users === 0 ? ' · 0 suspendidos' : ''}
                  </p>
                </article>

                <article className="glass-card rounded-2xl p-4 sm:p-5 space-y-2 min-w-0">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="text-xs font-semibold">Cursos</span>
                    <BookOpen className="w-4 h-4 shrink-0" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                    {summary.total_courses}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {summary.published_courses} publicados · {summary.draft_courses} borradores
                  </p>
                </article>

                <article className="glass-card rounded-2xl p-4 sm:p-5 space-y-2 min-w-0">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="text-xs font-semibold">Matrículas</span>
                    <GraduationCap className="w-4 h-4 shrink-0" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                    {summary.total_enrollments}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {summary.completed_enrollments} completadas ({completionRate}%)
                  </p>
                </article>

                <article className="glass-card rounded-2xl p-4 sm:p-5 space-y-2 min-w-0">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="text-xs font-semibold">Lecciones y Recursos</span>
                    <Layers className="w-4 h-4 shrink-0" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                    {summary.total_lessons}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {summary.total_areas} áreas · {summary.total_attachments} adjuntos
                  </p>
                </article>

                <article className="glass-card rounded-2xl p-4 sm:p-5 space-y-2 min-w-0 min-[380px]:col-span-2 lg:col-span-1">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="text-xs font-semibold">Mensajería 1-a-1</span>
                    <MessageSquare className="w-4 h-4 shrink-0" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                    {summary.total_messages}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    Mensajes directos registrados
                  </p>
                </article>
              </div>

              {/* Distribución de Cursos e Inscritos por Área Temática */}
              <section className="glass-card rounded-3xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                      Distribución por Área Temática
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Cursos creados, publicados y matrículas acumuladas por especialidad.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {summary.areas_breakdown.length} áreas activas
                  </span>
                </div>

                {summary.areas_breakdown.length === 0 ? (
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] py-6 text-center">
                    No hay áreas temáticas registradas todavía.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {summary.areas_breakdown.map((area) => {
                      const pct = Math.max(
                        4,
                        Math.round((area.courses_count / maxAreaCourses) * 100)
                      );
                      return (
                        <div key={area.area_id} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--text-primary)] truncate">
                              {area.area_name}
                            </span>
                            <span className="text-[var(--text-secondary)] shrink-0">
                              {area.courses_count} curso(s) ({area.published_courses_count} pub.) · {area.enrollments_count} matrícula(s)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-500"
                              style={{ width: `${area.courses_count > 0 ? pct : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* PESTAÑA 2: GESTIÓN DE USUARIOS Y ROLES                         */}
          {/* ============================================================== */}
          {activeTab === 'users' && (
            <section className="glass-card rounded-3xl p-4 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Buscar por nombre o correo..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-full text-xs sm:text-sm openlms-input"
                  />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'admins', label: 'Administradores' },
                      { id: 'instructors', label: 'Docentes' },
                      { id: 'students', label: 'Estudiantes' },
                      {
                        id: 'suspended',
                        label:
                          suspendedUsersCount > 0
                            ? `Suspendidos (${suspendedUsersCount})`
                            : 'Suspendidos',
                      },
                    ] as { id: UserRoleFilter; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setUserRoleFilter(f.id)}
                      className={`touch-target px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                        userRoleFilter === f.id
                          ? 'apple-btn-primary'
                          : 'apple-btn-secondary'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="py-10 text-center text-xs sm:text-sm text-[var(--text-secondary)]">
                  No se encontraron usuarios con los criterios seleccionados.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredUsers.map((item) => {
                    const isSelf = user?.id === item.id;
                    const isOnlyAdmin = item.is_admin && activeAdminsCount <= 1;
                    const isSuspendedUser = Boolean(item.is_suspended);
                    const canModerateUser = !isSelf && !item.is_admin;
                    const rowBusy =
                      busyKey === `role:${item.id}` ||
                      busyKey === `suspend:${item.id}` ||
                      busyKey === `unsuspend:${item.id}` ||
                      busyKey === `delete-user:${item.id}`;

                    return (
                      <div
                        key={item.id}
                        className="py-4 first:pt-1 last:pb-1 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 min-w-0"
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                          <HybridImage
                            archivoId={item.avatar_archivo_id}
                            fallbackUrl={item.avatar_url}
                            placeholderText={item.full_name.slice(0, 2)}
                            className="w-10 h-10 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-[var(--text-primary)] truncate max-w-full">
                                {item.full_name}
                              </span>
                              {isSelf && (
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full status-badge-success">
                                  Tú
                                </span>
                              )}
                              {item.is_admin && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full openlms-surface-2 text-[var(--text-primary)]">
                                  Administrador
                                </span>
                              )}
                              {item.is_instructor && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full openlms-surface-2 text-[var(--text-secondary)]">
                                  Docente
                                </span>
                              )}
                              {!item.is_admin && !item.is_instructor && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full openlms-surface-2 text-[var(--text-secondary)]">
                                  Estudiante
                                </span>
                              )}
                              {isSuspendedUser && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full status-badge-error inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>
                                    Suspendido hasta {formatShortDateTime(item.suspended_until)}
                                  </span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] truncate">
                              {item.email}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] flex items-center gap-x-2.5 gap-y-0.5 flex-wrap">
                              <span>Proveedor: {item.auth_provider}</span>
                              <span>·</span>
                              <span>{item.courses_created_count} curso(s)</span>
                              <span>·</span>
                              <span>{item.enrollments_count} matrícula(s)</span>
                              <span>·</span>
                              <span>Alta: {formatShortDate(item.created_at)}</span>
                            </p>
                            {isSuspendedUser && item.suspension_reason && (
                              <div className="mt-1.5 rounded-xl openlms-surface-2 px-3 py-2 text-[11px] text-[var(--text-secondary)] break-words">
                                <strong className="text-[var(--text-primary)]">Motivo:</strong>{' '}
                                {item.suspension_reason}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() =>
                              setPendingRoleChange({
                                target: item,
                                nextIsInstructor: !item.is_instructor,
                                nextIsAdmin: item.is_admin,
                                summaryText: item.is_instructor
                                  ? `Revocar el rol de Docente a ${item.full_name}`
                                  : `Conceder el rol de Docente a ${item.full_name}`,
                              })
                            }
                            className={`touch-target px-3 py-2 rounded-full text-xs font-semibold transition inline-flex items-center gap-1.5 disabled:opacity-50 ${
                              item.is_instructor ? 'apple-btn-primary' : 'apple-btn-secondary'
                            }`}
                          >
                            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.is_instructor ? 'Quitar Docente' : 'Hacer Docente'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={rowBusy || (isSelf && isOnlyAdmin)}
                            title={
                              isSelf && isOnlyAdmin
                                ? 'No puedes revocarte el rol siendo el único administrador activo.'
                                : undefined
                            }
                            onClick={() =>
                              setPendingRoleChange({
                                target: item,
                                nextIsInstructor: item.is_instructor,
                                nextIsAdmin: !item.is_admin,
                                summaryText: item.is_admin
                                  ? `Revocar permisos de Administrador General a ${item.full_name}`
                                  : `Promover a ${item.full_name} como Administrador General`,
                              })
                            }
                            className={`touch-target px-3 py-2 rounded-full text-xs font-semibold transition inline-flex items-center gap-1.5 disabled:opacity-50 ${
                              item.is_admin ? 'apple-btn-primary' : 'apple-btn-secondary'
                            }`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.is_admin ? 'Quitar Admin' : 'Hacer Admin'}</span>
                          </button>

                          {canModerateUser &&
                            (isSuspendedUser ? (
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => setPendingUnsuspendUser(item)}
                                className="touch-target px-3 py-2 rounded-full status-badge-success text-xs font-semibold transition inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                              >
                                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>Quitar suspensión</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => openSuspendModal(item)}
                                className="touch-target px-3 py-2 rounded-full status-badge-warning text-xs font-semibold transition inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                              >
                                <Ban className="w-3.5 h-3.5 shrink-0" />
                                <span>Suspender</span>
                              </button>
                            ))}

                          {canModerateUser && (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => {
                                setPendingUserDelete(item);
                                setDeleteConfirmText('');
                              }}
                              className="touch-target px-3 py-2 rounded-full status-badge-error text-xs font-semibold transition inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Eliminar cuenta</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ============================================================== */}
          {/* PESTAÑA 3: MODERACIÓN DE CURSOS                                */}
          {/* ============================================================== */}
          {activeTab === 'courses' && (
            <section className="glass-card rounded-3xl p-4 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={courseQuery}
                    onChange={(e) => setCourseQuery(e.target.value)}
                    placeholder="Buscar curso, docente o área..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-full text-xs sm:text-sm openlms-input"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    aria-label="Filtrar cursos por área temática"
                    value={courseAreaFilter}
                    onChange={(e) => setCourseAreaFilter(e.target.value)}
                    className="touch-target px-3.5 py-2 rounded-full text-xs font-semibold openlms-input"
                  >
                    <option value="all">Todas las áreas</option>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>

                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'published', label: 'Publicados' },
                      { id: 'draft', label: 'Borradores' },
                    ] as { id: CourseStatusFilter; label: string }[]
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setCourseStatusFilter(st.id)}
                      className={`touch-target px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                        courseStatusFilter === st.id
                          ? 'apple-btn-primary'
                          : 'apple-btn-secondary'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredCourses.length === 0 ? (
                <div className="py-10 text-center text-xs sm:text-sm text-[var(--text-secondary)]">
                  No se encontraron cursos con los filtros actuales.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredCourses.map((course) => {
                    const isPublishing = busyKey === `publish:${course.id}`;
                    const isDeleting = busyKey === `delete-course:${course.id}`;

                    return (
                      <div
                        key={course.id}
                        className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 min-w-0"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-16 h-12 sm:w-20 sm:h-14 rounded-xl overflow-hidden border border-[var(--border-subtle)] shrink-0">
                            <HybridImage
                              archivoId={course.thumbnail_archivo_id}
                              fallbackUrl={course.thumbnail_url}
                              placeholderText={course.area_name}
                              className="w-full h-full object-cover"
                            />
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-[var(--text-primary)] break-words">
                                <RichTextContent html={course.title} inline />
                              </h3>
                              <span
                                className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
                                  course.is_published
                                    ? 'status-badge-success'
                                    : 'status-badge-warning'
                                }`}
                              >
                                {course.is_published ? 'Publicado' : 'Borrador'}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] truncate">
                              {course.instructor_name} · {course.area_name}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] flex items-center gap-x-2.5 gap-y-0.5 flex-wrap">
                              <span>{course.sections_count} secciones</span>
                              <span>·</span>
                              <span>{course.lessons_count} lecciones</span>
                              <span>·</span>
                              <span>{course.enrolled_count} inscritos</span>
                              <span>·</span>
                              <span>Creado: {formatShortDate(course.created_at)}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <Link
                            to={`/courses/${course.slug || course.id}`}
                            className="touch-target px-3.5 py-2 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center gap-1.5 transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>Ver Curso</span>
                          </Link>

                          <button
                            type="button"
                            disabled={isPublishing || isDeleting}
                            onClick={() => handleToggleCoursePublish(course)}
                            className="touch-target px-3.5 py-2 rounded-full apple-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                          >
                            {isPublishing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : course.is_published ? (
                              <EyeOff className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{course.is_published ? 'Despublicar' : 'Publicar'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isPublishing || isDeleting}
                            onClick={() => setPendingCourseDelete(course)}
                            className="touch-target px-3.5 py-2 rounded-full status-badge-error text-xs font-semibold inline-flex items-center gap-1.5 transition hover:opacity-90 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ============================================================== */}
          {/* PESTAÑA 4: ÁREAS TEMÁTICAS Y AUDITORÍA GLOBAL                  */}
          {/* ============================================================== */}
          {activeTab === 'areas' && (
            <div className="space-y-6">
              {/* Tarjeta de Exportación de Auditoría Global */}
              <section className="glass-card rounded-3xl p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <Download className="w-3.5 h-3.5" />
                    <span>Auditoría Global Ejecutiva</span>
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                    Exportar Reporte Completo de la Plataforma
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    Genera bajo demanda un reporte consolidado con KPIs, áreas temáticas, cursos y usuarios registrados.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                  <button
                    type="button"
                    disabled={exportingType !== null || !summary}
                    onClick={() => handleExportAudit('pdf')}
                    className="touch-target px-4 py-2.5 rounded-full apple-btn-primary text-xs font-semibold inline-flex items-center gap-2 transition disabled:opacity-50"
                  >
                    {exportingType === 'pdf' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                    <span>Auditoría PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingType !== null || !summary}
                    onClick={() => handleExportAudit('xlsx')}
                    className="touch-target px-4 py-2.5 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center gap-2 transition disabled:opacity-50"
                  >
                    {exportingType === 'xlsx' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="w-4 h-4" />
                    )}
                    <span>Auditoría Excel</span>
                  </button>
                </div>
              </section>

              {/* CRUD de Áreas Temáticas */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Formulario Crear / Editar Área */}
                <form
                  onSubmit={handleSaveArea}
                  className="lg:col-span-5 glass-card rounded-3xl p-4 sm:p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      {editingAreaId ? 'Editar Área Temática' : 'Nueva Área Temática'}
                    </h2>
                    {editingAreaId && (
                      <button
                        type="button"
                        onClick={resetAreaForm}
                        className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Cancelar edición
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-area-name"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Nombre del área
                    </label>
                    <input
                      id="admin-area-name"
                      type="text"
                      required
                      value={areaName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAreaName(val);
                        if (!areaSlugTouched) {
                          setAreaSlug(slugifyArea(val));
                        }
                      }}
                      placeholder="Ej. Arquitectura de Datos"
                      className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-area-slug"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Slug (URL amigable)
                    </label>
                    <input
                      id="admin-area-slug"
                      type="text"
                      required
                      value={areaSlug}
                      onChange={(e) => {
                        setAreaSlugTouched(true);
                        setAreaSlug(slugifyArea(e.target.value));
                      }}
                      placeholder="arquitectura-de-datos"
                      className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-area-icon"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Icono del catálogo
                    </label>
                    <select
                      id="admin-area-icon"
                      value={areaIconName}
                      onChange={(e) => setAreaIconName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input"
                    >
                      {ICON_OPTIONS.map((ic) => (
                        <option key={ic} value={ic}>
                          {ic}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-area-desc"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Descripción
                    </label>
                    <textarea
                      id="admin-area-desc"
                      rows={3}
                      value={areaDescription}
                      onChange={(e) => setAreaDescription(e.target.value)}
                      placeholder="Resumen breve de las competencias cubiertas en esta área..."
                      className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingArea}
                    className="touch-target w-full py-2.5 px-5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
                  >
                    {savingArea ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : editingAreaId ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>{editingAreaId ? 'Guardar Cambios' : 'Crear Área Temática'}</span>
                  </button>
                </form>

                {/* Listado de Áreas */}
                <div className="lg:col-span-7 glass-card rounded-3xl p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      Áreas Temáticas Registradas ({areas.length})
                    </h2>
                  </div>

                  {areas.length === 0 ? (
                    <p className="py-8 text-center text-xs sm:text-sm text-[var(--text-secondary)]">
                      No hay áreas temáticas configuradas.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {areas.map((area) => {
                        const stats = areaStatsMap.get(area.id) || {
                          courses: 0,
                          published: 0,
                          enrollments: 0,
                        };
                        const hasCourses = stats.courses > 0;

                        return (
                          <div
                            key={area.id}
                            className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                                  {area.name}
                                </span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full openlms-surface-2 text-[var(--text-secondary)]">
                                  {area.slug}
                                </span>
                              </div>
                              {area.description && (
                                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                                  {area.description}
                                </p>
                              )}
                              <p className="text-[11px] text-[var(--text-secondary)]">
                                {stats.courses} curso(s) · {stats.enrollments} matrícula(s) · Icono: {area.icon_name || 'BookOpen'}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <button
                                type="button"
                                onClick={() => startEditArea(area)}
                                className="touch-target px-3 py-1.5 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center gap-1.5 transition"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                disabled={hasCourses || busyKey === `delete-area:${area.id}`}
                                title={
                                  hasCourses
                                    ? 'No se puede eliminar un área con cursos asociados.'
                                    : 'Eliminar área temática'
                                }
                                onClick={() => setPendingAreaDelete(area)}
                                className="touch-target px-3 py-1.5 rounded-full status-badge-error text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-45"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Eliminar</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================================================================== */}
      {/* MODAL DE CONFIRMACIÓN: CAMBIO DE ROLES                             */}
      {/* ================================================================== */}
      {pendingRoleChange && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--bg-canvas)]/75 backdrop-blur-md"
          onClick={() => setPendingRoleChange(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-role-title"
            className="w-full max-w-md rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="modal-role-title" className="text-base font-bold text-[var(--text-primary)]">
                Confirmar cambio de permisos
              </h2>
              <button
                type="button"
                onClick={() => setPendingRoleChange(null)}
                aria-label="Cerrar diálogo"
                className="p-1.5 rounded-full apple-btn-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {pendingRoleChange.summaryText} ({pendingRoleChange.target.email}). Este cambio se aplicará inmediatamente en PostgreSQL mediante RBAC.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingRoleChange(null)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleConfirmRoleChange}
                className="touch-target px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirmar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL DE CONFIRMACIÓN: ELIMINACIÓN DE CURSO                        */}
      {/* ================================================================== */}
      {pendingCourseDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--bg-canvas)]/75 backdrop-blur-md"
          onClick={() => setPendingCourseDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-course-del-title"
            className="w-full max-w-md rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="modal-course-del-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Eliminar curso permanentemente
              </h2>
              <button
                type="button"
                onClick={() => setPendingCourseDelete(null)}
                aria-label="Cerrar diálogo"
                className="p-1.5 rounded-full apple-btn-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              ¿Deseas eliminar <strong className="text-[var(--text-primary)]">"{stripHtmlToPlainText(pendingCourseDelete.title)}"</strong>? Se borrarán sus secciones, lecciones, adjuntos en Storage, matrículas y mensajes asociados. Esta acción no se puede deshacer.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingCourseDelete(null)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleConfirmCourseDelete}
                className="touch-target px-4 py-2 rounded-full status-badge-error text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Eliminar curso</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL DE CONFIRMACIÓN: ELIMINACIÓN DE ÁREA TEMÁTICA                */}
      {/* ================================================================== */}
      {pendingAreaDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--bg-canvas)]/75 backdrop-blur-md"
          onClick={() => setPendingAreaDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-area-del-title"
            className="w-full max-w-md rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="modal-area-del-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Eliminar área temática
              </h2>
              <button
                type="button"
                onClick={() => setPendingAreaDelete(null)}
                aria-label="Cerrar diálogo"
                className="p-1.5 rounded-full apple-btn-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              ¿Confirmas eliminar el área temática <strong className="text-[var(--text-primary)]">"{pendingAreaDelete.name}"</strong>?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingAreaDelete(null)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleConfirmAreaDelete}
                className="touch-target px-4 py-2 rounded-full status-badge-error text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Eliminar área</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: SUSPENDER USUARIO TEMPORALMENTE                             */}
      {/* ================================================================== */}
      {pendingSuspendUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--bg-canvas)]/75 backdrop-blur-md"
          onClick={() => setPendingSuspendUser(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-suspend-title"
            onSubmit={handleConfirmSuspendUser}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2
                  id="modal-suspend-title"
                  className="text-base font-bold text-[var(--text-primary)]"
                >
                  Suspender cuenta temporalmente
                </h2>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {pendingSuspendUser.full_name} · {pendingSuspendUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingSuspendUser(null)}
                aria-label="Cerrar diálogo de suspensión"
                className="p-1.5 rounded-full apple-btn-secondary shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                Duración rápida
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { label: '24 horas', hours: 24 },
                  { label: '3 días', hours: 72 },
                  { label: '7 días', hours: 168 },
                  { label: '30 días', hours: 720 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applySuspendPreset(preset.hours)}
                    className="touch-target px-2.5 py-2 rounded-xl apple-btn-secondary text-xs font-semibold transition"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-suspend-until"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Fecha y hora exacta de término
              </label>
              <input
                id="admin-suspend-until"
                type="datetime-local"
                required
                min={toDatetimeLocalValue(new Date(Date.now() + 60 * 1000))}
                value={suspendUntilLocal}
                onChange={(e) => setSuspendUntilLocal(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-suspend-reason"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Motivo de la suspensión (visible para el usuario)
              </label>
              <textarea
                id="admin-suspend-reason"
                required
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Explica brevemente el motivo que verá el usuario en pantalla..."
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => setPendingSuspendUser(null)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyKey !== null || !suspendReason.trim() || !suspendUntilLocal}
                className="touch-target px-4 py-2 rounded-full status-badge-warning text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Aplicar suspensión</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: QUITAR SUSPENSIÓN ANTICIPADAMENTE                           */}
      {/* ================================================================== */}
      {pendingUnsuspendUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--bg-canvas)]/75 backdrop-blur-md"
          onClick={() => setPendingUnsuspendUser(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-unsuspend-title"
            className="w-full max-w-md rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="modal-unsuspend-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Levantar suspensión anticipadamente
              </h2>
              <button
                type="button"
                onClick={() => setPendingUnsuspendUser(null)}
                aria-label="Cerrar diálogo"
                className="p-1.5 rounded-full apple-btn-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              ¿Deseas reactivar inmediatamente la cuenta de{' '}
              <strong className="text-[var(--text-primary)]">
                {pendingUnsuspendUser.full_name}
              </strong>{' '}
              ({pendingUnsuspendUser.email})? Podrá volver a iniciar sesión y usar OpenLMS de inmediato.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => setPendingUnsuspendUser(null)}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleConfirmUnsuspendUser}
                className="touch-target px-4 py-2 rounded-full status-badge-success text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Quitar suspensión</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: ELIMINACIÓN PERMANENTE DE CUENTA (CONFIRMACIÓN ESTRICTA)    */}
      {/* ================================================================== */}
      {pendingUserDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--bg-canvas)]/75 backdrop-blur-md"
          onClick={() => {
            setPendingUserDelete(null);
            setDeleteConfirmText('');
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-user-del-title"
            onSubmit={handleConfirmUserDelete}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl glass-dropdown p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="modal-user-del-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Eliminar cuenta permanentemente
              </h2>
              <button
                type="button"
                onClick={() => {
                  setPendingUserDelete(null);
                  setDeleteConfirmText('');
                }}
                aria-label="Cerrar diálogo de eliminación"
                className="p-1.5 rounded-full apple-btn-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed break-words">
              Esta acción borrará de forma definitiva la cuenta de{' '}
              <strong className="text-[var(--text-primary)]">
                {pendingUserDelete.full_name}
              </strong>{' '}
              ({pendingUserDelete.email}) tanto de la plataforma como de Supabase Auth.
            </p>

            {pendingUserDelete.courses_created_count > 0 && (
              <div className="rounded-2xl status-badge-error p-3.5 text-xs leading-relaxed">
                <strong>Atención (Docente):</strong> Esta cuenta tiene{' '}
                <strong>{pendingUserDelete.courses_created_count} curso(s)</strong> publicado(s) o en borrador que también se eliminarán en cascada junto con sus secciones, lecciones, matrículas y archivos en Storage.
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="admin-delete-confirm-word"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Escribe <strong className="text-[var(--text-primary)]">ELIMINAR</strong> para confirmar
              </label>
              <input
                id="admin-delete-confirm-word"
                type="text"
                autoComplete="off"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="ELIMINAR"
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm openlms-input"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setPendingUserDelete(null);
                  setDeleteConfirmText('');
                }}
                className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  busyKey !== null ||
                  deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'
                }
                className="touch-target px-4 py-2 rounded-full status-badge-error text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                {busyKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Eliminar cuenta</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
