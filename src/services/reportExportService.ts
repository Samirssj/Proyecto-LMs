import { supabase } from '../lib/supabase';
import { stripHtmlToPlainText } from '../utils/richText';
import type {
  AdminCourseItem,
  AdminDashboardSummary,
  AdminUserItem,
  VwRp01StudentProgress,
  VwRp02EnrolledAndFavorites,
  VwRp03EnrolledByCourse,
  VwRp04InstructorCoursesStatus,
  VwRp05AccessAuditLogs,
} from '../types/database';

/**
 * RP01 — Progreso del Estudiante (public.vw_rp01_student_progress)
 */
export async function fetchRp01StudentProgress(params: {
  studentId: string;
  courseId?: string;
  statusFilter?: 'all' | 'in_progress' | 'completed';
}): Promise<VwRp01StudentProgress[]> {
  const { studentId, courseId, statusFilter = 'all' } = params;

  const { data: viewData, error: viewErr } = await supabase
    .from('vw_rp01_student_progress')
    .select('*')
    .eq('student_id', studentId);

  let rows: VwRp01StudentProgress[] = [];

  if (!viewErr && viewData && viewData.length > 0) {
    rows = viewData.map((r: Record<string, unknown>) => ({
      enrollment_id: String(r.enrollment_id || r.id || ''),
      student_id: String(r.student_id || studentId),
      student_name: String(r.student_name || r.full_name || 'Estudiante'),
      course_id: String(r.course_id || ''),
      course_title: String(r.course_title || r.title || 'Curso'),
      area_name: String(r.area_name || 'General'),
      progress_percent: Number(r.progress_percent ?? 0),
      completed_lessons: Number(r.completed_lessons ?? r.lessons_completed ?? 0),
      total_lessons: Number(r.total_lessons ?? 0),
      status:
        Number(r.progress_percent ?? 0) >= 100
          ? 'Completado'
          : String(r.status || 'En curso'),
      last_activity_at: String(r.last_activity_at || r.enrolled_at || new Date().toISOString()),
      enrolled_at: String(r.enrolled_at || ''),
      completed_at: r.completed_at ? String(r.completed_at) : null,
    }));
  } else {
    // Fallback relacional directo desde enrollments + courses + lesson_progress
    const { data: enrolls } = await supabase
      .from('enrollments')
      .select('*, courses(id, title, area_id, areas(name))')
      .eq('student_id', studentId);

    if (enrolls) {
      for (const e of enrolls) {
        const { count: completedCount } = await supabase
          .from('lesson_progress')
          .select('*', { count: 'exact', head: true })
          .eq('enrollment_id', e.id)
          .eq('is_completed', true);

        const cObj = e.courses as Record<string, unknown> | null;
        const areaObj = cObj?.areas as Record<string, unknown> | null;
        const pct = Number(e.progress_percent ?? 0);

        rows.push({
          enrollment_id: e.id,
          student_id: e.student_id,
          course_id: e.course_id,
          course_title: String(cObj?.title || 'Curso OpenLMS'),
          area_name: String(areaObj?.name || 'General'),
          progress_percent: pct,
          completed_lessons: completedCount || 0,
          status: pct >= 100 ? 'Completado' : 'En curso',
          last_activity_at: e.last_activity_at || e.enrolled_at,
          enrolled_at: e.enrolled_at,
          completed_at: e.completed_at,
        });
      }
    }
  }

  if (courseId && courseId !== 'all') {
    rows = rows.filter((r) => r.course_id === courseId);
  }
  if (statusFilter === 'completed') {
    rows = rows.filter((r) => Number(r.progress_percent) >= 100);
  } else if (statusFilter === 'in_progress') {
    rows = rows.filter((r) => Number(r.progress_percent) < 100);
  }

  return rows;
}

/**
 * RP02 — Cursos Inscritos y Favoritos (public.vw_rp02_enrolled_and_favorites)
 */
export async function fetchRp02EnrolledAndFavorites(params: {
  userId: string;
  areaName?: string;
  statusFilter?: 'all' | 'enrolled' | 'favorites' | 'completed';
}): Promise<VwRp02EnrolledAndFavorites[]> {
  const { userId, areaName, statusFilter = 'all' } = params;

  const { data: viewData, error: viewErr } = await supabase
    .from('vw_rp02_enrolled_and_favorites')
    .select('*')
    .eq('user_id', userId);

  let rows: VwRp02EnrolledAndFavorites[] = [];

  if (!viewErr && viewData && viewData.length > 0) {
    rows = viewData.map((r: Record<string, unknown>) => ({
      user_id: String(r.user_id || userId),
      course_id: String(r.course_id || ''),
      course_title: String(r.course_title || r.title || 'Curso'),
      instructor_name: String(r.instructor_name || 'Docente OpenLMS'),
      area_name: String(r.area_name || 'General'),
      progress_percent: Number(r.progress_percent ?? 0),
      is_enrolled: Boolean(r.is_enrolled ?? true),
      is_favorite: Boolean(r.is_favorite ?? false),
      status: String(
        r.status || (Number(r.progress_percent ?? 0) >= 100 ? 'Completado' : 'En curso')
      ),
      last_activity_at: r.last_activity_at ? String(r.last_activity_at) : null,
    }));
  } else {
    // Fallback combinando enrollments y course_favorites
    const [{ data: enrolls }, { data: favs }] = await Promise.all([
      supabase
        .from('enrollments')
        .select('*, courses(id, title, instructor_id, users!courses_instructor_id_fkey(full_name), areas(name))')
        .eq('student_id', userId),
      supabase
        .from('course_favorites')
        .select('*, courses(id, title, instructor_id, users!courses_instructor_id_fkey(full_name), areas(name))')
        .eq('user_id', userId),
    ]);

    const map = new Map<string, VwRp02EnrolledAndFavorites>();
    const favCourseIds = new Set((favs || []).map((f) => f.course_id));

    for (const e of enrolls || []) {
      const c = e.courses as Record<string, unknown> | null;
      const inst = c?.users as Record<string, unknown> | null;
      const area = c?.areas as Record<string, unknown> | null;
      const pct = Number(e.progress_percent ?? 0);
      map.set(e.course_id, {
        user_id: userId,
        course_id: e.course_id,
        course_title: String(c?.title || 'Curso OpenLMS'),
        instructor_name: String(inst?.full_name || 'Docente Titular'),
        area_name: String(area?.name || 'General'),
        progress_percent: pct,
        is_enrolled: true,
        is_favorite: Boolean(e.is_favorite || favCourseIds.has(e.course_id)),
        status: pct >= 100 ? 'Completado' : 'En curso',
        last_activity_at: e.last_activity_at,
      });
    }

    for (const f of favs || []) {
      if (!map.has(f.course_id)) {
        const c = f.courses as Record<string, unknown> | null;
        const inst = c?.users as Record<string, unknown> | null;
        const area = c?.areas as Record<string, unknown> | null;
        map.set(f.course_id, {
          user_id: userId,
          course_id: f.course_id,
          course_title: String(c?.title || 'Curso OpenLMS'),
          instructor_name: String(inst?.full_name || 'Docente Titular'),
          area_name: String(area?.name || 'General'),
          progress_percent: 0,
          is_enrolled: false,
          is_favorite: true,
          status: 'Favorito (Wishlist)',
          last_activity_at: f.created_at,
        });
      }
    }

    rows = Array.from(map.values());
  }

  if (areaName && areaName !== 'all') {
    rows = rows.filter((r) => r.area_name === areaName);
  }
  if (statusFilter === 'enrolled') {
    rows = rows.filter((r) => r.is_enrolled);
  } else if (statusFilter === 'favorites') {
    rows = rows.filter((r) => r.is_favorite);
  } else if (statusFilter === 'completed') {
    rows = rows.filter((r) => Number(r.progress_percent) >= 100);
  }

  return rows;
}

/**
 * RP03 — Inscritos por Curso (public.vw_rp03_enrolled_by_course)
 */
export async function fetchRp03EnrolledByCourse(params: {
  instructorId: string;
  courseId?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<VwRp03EnrolledByCourse[]> {
  const { instructorId, courseId, fromDate, toDate } = params;

  const { data: viewData, error: viewErr } = await supabase
    .from('vw_rp03_enrolled_by_course')
    .select('*')
    .eq('instructor_id', instructorId);

  let rows: VwRp03EnrolledByCourse[] = [];

  if (!viewErr && viewData && viewData.length > 0) {
    rows = viewData.map((r: Record<string, unknown>) => ({
      enrollment_id: String(r.enrollment_id || r.id || ''),
      course_id: String(r.course_id || ''),
      course_title: String(r.course_title || r.title || 'Curso'),
      instructor_id: String(r.instructor_id || instructorId),
      student_id: String(r.student_id || ''),
      student_name: String(r.student_name || r.full_name || 'Estudiante'),
      student_email: String(r.student_email || r.email || ''),
      enrolled_at: String(r.enrolled_at || new Date().toISOString()),
      progress_percent: Number(r.progress_percent ?? 0),
      last_activity_at: r.last_activity_at ? String(r.last_activity_at) : null,
      completed_at: r.completed_at ? String(r.completed_at) : null,
    }));
  } else {
    // Fallback relacional
    const { data: myCourses } = await supabase
      .from('courses')
      .select('id, title')
      .eq('instructor_id', instructorId);

    const courseMap = new Map((myCourses || []).map((c) => [c.id, c.title]));
    const courseIds = Array.from(courseMap.keys());

    if (courseIds.length > 0) {
      const { data: enrolls } = await supabase
        .from('enrollments')
        .select('*, users!enrollments_student_id_fkey(id, full_name, email)')
        .in('course_id', courseIds);

      for (const e of enrolls || []) {
        const stu = e.users as Record<string, unknown> | null;
        rows.push({
          enrollment_id: e.id,
          course_id: e.course_id,
          course_title: courseMap.get(e.course_id) || 'Curso',
          instructor_id: instructorId,
          student_id: e.student_id,
          student_name: String(stu?.full_name || 'Estudiante OpenLMS'),
          student_email: String(stu?.email || ''),
          enrolled_at: e.enrolled_at,
          progress_percent: Number(e.progress_percent ?? 0),
          last_activity_at: e.last_activity_at,
          completed_at: e.completed_at,
        });
      }
    }
  }

  if (courseId && courseId !== 'all') {
    rows = rows.filter((r) => r.course_id === courseId);
  }
  if (fromDate) {
    const fromTs = new Date(fromDate).getTime();
    rows = rows.filter((r) => new Date(r.enrolled_at).getTime() >= fromTs);
  }
  if (toDate) {
    const toTs = new Date(toDate + 'T23:59:59').getTime();
    rows = rows.filter((r) => new Date(r.enrolled_at).getTime() <= toTs);
  }

  return rows;
}

/**
 * RP04 — Estado de Mis Cursos (public.vw_rp04_instructor_courses_status)
 */
export async function fetchRp04InstructorCoursesStatus(params: {
  instructorId: string;
  statusFilter?: 'all' | 'published' | 'draft';
  areaName?: string;
}): Promise<VwRp04InstructorCoursesStatus[]> {
  const { instructorId, statusFilter = 'all', areaName } = params;

  const { data: viewData, error: viewErr } = await supabase
    .from('vw_rp04_instructor_courses_status')
    .select('*')
    .eq('instructor_id', instructorId);

  let rows: VwRp04InstructorCoursesStatus[] = [];

  if (!viewErr && viewData && viewData.length > 0) {
    rows = viewData.map((r: Record<string, unknown>) => ({
      course_id: String(r.course_id || r.id || ''),
      instructor_id: String(r.instructor_id || instructorId),
      course_title: String(r.course_title || r.title || 'Curso'),
      slug: String(r.slug || ''),
      area_name: String(r.area_name || 'General'),
      is_published: Boolean(r.is_published),
      status_label: r.is_published ? 'Publicado' : 'Borrador',
      enrolled_count: Number(r.enrolled_count ?? r.total_enrolled ?? 0),
      free_preview_lessons_count: Number(
        r.free_preview_lessons_count ?? r.preview_lessons_count ?? 0
      ),
      total_lessons_count: Number(r.total_lessons_count ?? r.lessons_count ?? 0),
      created_at: String(r.created_at || new Date().toISOString()),
    }));
  } else {
    // Fallback relacional
    const { data: courses } = await supabase
      .from('courses')
      .select('*, areas(name), sections(id, lessons(id, is_free_preview))')
      .eq('instructor_id', instructorId);

    for (const c of courses || []) {
      const { data: countData } = await supabase.rpc('count_enrolled', { p_course_id: c.id });
      const areaObj = c.areas as Record<string, unknown> | null;
      const secs = (c.sections as Array<{ lessons?: Array<{ is_free_preview: boolean }> }>) || [];
      let totalLessons = 0;
      let previewLessons = 0;
      for (const s of secs) {
        for (const l of s.lessons || []) {
          totalLessons++;
          if (l.is_free_preview) previewLessons++;
        }
      }
      rows.push({
        course_id: c.id,
        instructor_id: c.instructor_id,
        course_title: c.title,
        slug: c.slug,
        area_name: String(areaObj?.name || 'General'),
        is_published: Boolean(c.is_published),
        status_label: c.is_published ? 'Publicado' : 'Borrador',
        enrolled_count: Number(countData ?? 0),
        free_preview_lessons_count: previewLessons,
        total_lessons_count: totalLessons,
        created_at: c.created_at,
      });
    }
  }

  if (statusFilter === 'published') {
    rows = rows.filter((r) => r.is_published);
  } else if (statusFilter === 'draft') {
    rows = rows.filter((r) => !r.is_published);
  }
  if (areaName && areaName !== 'all') {
    rows = rows.filter((r) => r.area_name === areaName);
  }

  return rows;
}

/**
 * RP05 — Auditoría de Accesos Denegados 401/403 (public.vw_rp05_access_audit_logs)
 */
export async function fetchRp05AccessAuditLogs(params: {
  httpStatus?: 'all' | '401' | '403';
  endpointQuery?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<VwRp05AccessAuditLogs[]> {
  const { httpStatus = 'all', endpointQuery = '', fromDate, toDate } = params;

  const { data: viewData, error: viewErr } = await supabase
    .from('vw_rp05_access_audit_logs')
    .select('*')
    .order('occurred_at', { ascending: false })
    .limit(200);

  let rows: VwRp05AccessAuditLogs[] = [];

  if (!viewErr && viewData && viewData.length > 0) {
    rows = viewData.map((r: Record<string, unknown>) => ({
      id: String(r.id || r.log_id || crypto.randomUUID()),
      user_id: r.user_id ? String(r.user_id) : null,
      user_email: r.user_email ? String(r.user_email) : null,
      ip_address: r.ip_address ? String(r.ip_address) : '127.0.0.1',
      endpoint: String(r.endpoint || '/'),
      http_method: String(r.http_method || 'GET'),
      http_status: Number(r.http_status || 403),
      reason: String(r.reason || 'Acceso denegado'),
      occurred_at: String(r.occurred_at || new Date().toISOString()),
    }));
  } else {
    const { data: rawLogs } = await supabase
      .from('access_audit_logs')
      .select('*')
      .order('occurred_at', { ascending: false })
      .limit(200);

    rows = (rawLogs || []).map((r) => ({
      id: r.id,
      user_id: r.user_id,
      ip_address: r.ip_address || '127.0.0.1',
      endpoint: r.endpoint,
      http_method: r.http_method,
      http_status: Number(r.http_status),
      reason: r.reason || 'Acceso denegado',
      occurred_at: r.occurred_at,
    }));
  }

  if (httpStatus !== 'all') {
    rows = rows.filter((r) => String(r.http_status) === httpStatus);
  }
  if (endpointQuery.trim()) {
    const q = endpointQuery.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.endpoint.toLowerCase().includes(q) ||
        (r.reason && r.reason.toLowerCase().includes(q))
    );
  }
  if (fromDate) {
    const fromTs = new Date(fromDate).getTime();
    rows = rows.filter((r) => new Date(r.occurred_at).getTime() >= fromTs);
  }
  if (toDate) {
    const toTs = new Date(toDate + 'T23:59:59').getTime();
    rows = rows.filter((r) => new Date(r.occurred_at).getTime() <= toTs);
  }

  return rows;
}

/**
 * Exportación Oficial en PDF con identidad visual de OpenLMS (#1E1F20 / #00BCFF)
 * Carga dinámicamente jspdf y jspdf-autotable solo cuando el usuario hace clic en exportar PDF.
 */
export async function exportReportToPdf(params: {
  reportCode: 'RP01' | 'RP02' | 'RP03' | 'RP04' | 'RP05';
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
}): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const { reportCode, title, subtitle, headers, rows, fileName } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  // Banner superior oscuro (#1E1F20)
  doc.setFillColor(30, 31, 32);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 76, 'F');

  // Badge OpenLMS (#00BCFF)
  doc.setFillColor(0, 188, 255);
  doc.roundedRect(36, 18, 72, 22, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`OpenLMS ${reportCode}`, 44, 33);

  doc.setFontSize(16);
  doc.text(title, 120, 34);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 200, 255);
  doc.text(
    `${subtitle}  |  Generado: ${new Date().toLocaleString('es-ES')}`,
    36,
    58
  );

  autoTable(doc, {
    startY: 96,
    head: [headers],
    body: rows.length > 0 ? rows : [['Sin registros para los filtros seleccionados']],
    styles: {
      fontSize: 9,
      cellPadding: 7,
    },
    headStyles: {
      fillColor: [0, 188, 255],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [244, 247, 254],
    },
  });

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

/**
 * Exportación Oficial en Excel (.xlsx)
 * Carga dinámicamente SheetJS (xlsx) únicamente al pulsar Exportar Excel.
 */
export async function exportReportToExcel(params: {
  sheetName: string;
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
}): Promise<void> {
  const XLSX = await import('xlsx');
  const { sheetName, headers, rows, fileName } = params;
  const worksheetData = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(
    workbook,
    fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`
  );
}

/**
 * Exportación Oficial en CSV (.csv) con BOM UTF-8 para compatibilidad total con Excel
 */
export function exportReportToCsv(params: {
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
}): void {
  const { headers, rows, fileName } = params;
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join(
      '\r\n'
    );

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName.endsWith('.csv') ? fileName : `${fileName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Auditoría Global del Panel Administrador en PDF (carga dinámica de jspdf + autotable)
 */
export async function exportAdminGlobalAuditPdf(params: {
  summary: AdminDashboardSummary;
  users: AdminUserItem[];
  courses: AdminCourseItem[];
  generatedBy: string;
}): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const { summary, users, courses, generatedBy } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const completionRate =
    summary.total_enrollments > 0
      ? Math.round((summary.completed_enrollments / summary.total_enrollments) * 100)
      : 0;

  // Cabecera sobria Apple Graphite
  doc.setFillColor(26, 26, 30);
  doc.rect(0, 0, pageWidth, 78, 'F');

  doc.setFillColor(245, 245, 247);
  doc.roundedRect(36, 18, 96, 22, 4, 4, 'F');
  doc.setTextColor(26, 26, 30);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('OpenLMS ADMIN', 46, 32.5);

  doc.setTextColor(245, 245, 247);
  doc.setFontSize(15);
  doc.text('Auditoría Global Ejecutiva de la Plataforma', 146, 34);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 180, 188);
  doc.text(
    `Emitido por: ${generatedBy}  |  Fecha: ${new Date().toLocaleString('es-ES')}`,
    36,
    58
  );

  // Tabla 1: KPIs globales
  autoTable(doc, {
    startY: 94,
    head: [['Indicador Global', 'Valor', 'Detalle']],
    body: [
      [
        'Usuarios Registrados',
        summary.total_users,
        `${summary.total_admins} admin · ${summary.total_instructors} docentes · ${summary.total_students} estudiantes · ${summary.suspended_users} suspendidos`,
      ],
      [
        'Cursos en Plataforma',
        summary.total_courses,
        `${summary.published_courses} publicados · ${summary.draft_courses} borradores`,
      ],
      [
        'Matrículas Totales',
        summary.total_enrollments,
        `${summary.completed_enrollments} completadas (${completionRate}% de finalización)`,
      ],
      [
        'Contenido y Recursos',
        summary.total_lessons,
        `${summary.total_areas} áreas temáticas · ${summary.total_attachments} adjuntos · ${summary.total_messages} mensajes`,
      ],
    ],
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [36, 36, 41], textColor: [245, 245, 247], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 247] },
  });

  // Tabla 2: Distribución por Área Temática
  const afterKpisY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 220) + 18;

  autoTable(doc, {
    startY: afterKpisY,
    head: [['Área Temática', 'Slug', 'Cursos Totales', 'Publicados', 'Matrículas']],
    body:
      summary.areas_breakdown.length > 0
        ? summary.areas_breakdown.map((a) => [
            a.area_name,
            a.area_slug,
            a.courses_count,
            a.published_courses_count,
            a.enrollments_count,
          ])
        : [['Sin áreas temáticas registradas', '-', 0, 0, 0]],
    styles: { fontSize: 8.5, cellPadding: 5.5 },
    headStyles: { fillColor: [36, 36, 41], textColor: [245, 245, 247], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 247] },
  });

  // Página 2: Cursos
  doc.addPage();
  doc.setTextColor(29, 29, 31);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(`Catálogo Global de Cursos (${courses.length})`, 36, 42);

  autoTable(doc, {
    startY: 54,
    head: [['Curso', 'Docente', 'Área', 'Estado', 'Secciones', 'Lecciones', 'Inscritos']],
    body:
      courses.length > 0
        ? courses.map((c) => [
            stripHtmlToPlainText(c.title),
            c.instructor_name,
            c.area_name,
            c.is_published ? 'Publicado' : 'Borrador',
            c.sections_count,
            c.lessons_count,
            c.enrolled_count,
          ])
        : [['Sin cursos registrados', '-', '-', '-', 0, 0, 0]],
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [36, 36, 41], textColor: [245, 245, 247], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 247] },
  });

  // Página 3: Usuarios y Roles
  doc.addPage();
  doc.setTextColor(29, 29, 31);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(`Directorio de Usuarios y Roles (${users.length})`, 36, 42);

  autoTable(doc, {
    startY: 54,
    head: [['Nombre', 'Correo', 'Proveedor', 'Roles', 'Cursos Creados', 'Matrículas']],
    body:
      users.length > 0
        ? users.map((u) => {
            const roles = [
              u.is_admin ? 'Administrador' : null,
              u.is_instructor ? 'Docente' : 'Estudiante',
            ]
              .filter(Boolean)
              .join(' · ');
            return [
              u.full_name,
              u.email,
              u.auth_provider,
              roles,
              u.courses_created_count,
              u.enrollments_count,
            ];
          })
        : [['Sin usuarios registrados', '-', '-', '-', 0, 0]],
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [36, 36, 41], textColor: [245, 245, 247], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 247] },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`openlms_auditoria_global_${stamp}.pdf`);
}

/**
 * Auditoría Global del Panel Administrador en Excel (.xlsx, carga dinámica de xlsx)
 */
export async function exportAdminGlobalAuditExcel(params: {
  summary: AdminDashboardSummary;
  users: AdminUserItem[];
  courses: AdminCourseItem[];
}): Promise<void> {
  const XLSX = await import('xlsx');
  const { summary, users, courses } = params;
  const completionRate =
    summary.total_enrollments > 0
      ? Math.round((summary.completed_enrollments / summary.total_enrollments) * 100)
      : 0;

  const wb = XLSX.utils.book_new();

  const kpiSheet = XLSX.utils.aoa_to_sheet([
    ['Métrica', 'Valor'],
    ['Usuarios Totales', summary.total_users],
    ['Administradores', summary.total_admins],
    ['Docentes', summary.total_instructors],
    ['Estudiantes', summary.total_students],
    ['Usuarios Suspendidos', summary.suspended_users],
    ['Cursos Totales', summary.total_courses],
    ['Cursos Publicados', summary.published_courses],
    ['Cursos en Borrador', summary.draft_courses],
    ['Matrículas Totales', summary.total_enrollments],
    ['Matrículas Completadas', summary.completed_enrollments],
    ['Tasa de Finalización (%)', completionRate],
    ['Áreas Temáticas', summary.total_areas],
    ['Lecciones Totales', summary.total_lessons],
    ['Archivos Adjuntos', summary.total_attachments],
    ['Mensajes Directos', summary.total_messages],
  ]);
  XLSX.utils.book_append_sheet(wb, kpiSheet, 'Resumen Global');

  const areasSheet = XLSX.utils.aoa_to_sheet([
    ['Área Temática', 'Slug', 'Cursos Totales', 'Cursos Publicados', 'Matrículas'],
    ...summary.areas_breakdown.map((a) => [
      a.area_name,
      a.area_slug,
      a.courses_count,
      a.published_courses_count,
      a.enrollments_count,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, areasSheet, 'Áreas Temáticas');

  const coursesSheet = XLSX.utils.aoa_to_sheet([
    [
      'ID',
      'Título',
      'Slug',
      'Docente',
      'Correo Docente',
      'Área',
      'Estado',
      'Secciones',
      'Lecciones',
      'Inscritos',
      'Creado',
    ],
    ...courses.map((c) => [
      c.id,
      stripHtmlToPlainText(c.title),
      c.slug,
      c.instructor_name,
      c.instructor_email,
      c.area_name,
      c.is_published ? 'Publicado' : 'Borrador',
      c.sections_count,
      c.lessons_count,
      c.enrolled_count,
      c.created_at,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, coursesSheet, 'Cursos');

  const usersSheet = XLSX.utils.aoa_to_sheet([
    [
      'ID',
      'Nombre',
      'Correo',
      'Proveedor',
      'Administrador',
      'Docente',
      'Cursos Creados',
      'Matrículas',
      'Creado',
    ],
    ...users.map((u) => [
      u.id,
      u.full_name,
      u.email,
      u.auth_provider,
      u.is_admin ? 'Sí' : 'No',
      u.is_instructor ? 'Sí' : 'No',
      u.courses_created_count,
      u.enrollments_count,
      u.created_at,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, usersSheet, 'Usuarios y Roles');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `openlms_auditoria_global_${stamp}.xlsx`);
}

