import { supabase, logAccessAudit } from '../lib/supabase';
import { OFFICIAL_AREAS_FALLBACK } from './seedCoursesData';
import {
  dedupeInFlight,
  setCachedAreas,
  setCachedPublishedCourses,
  setCachedCourse,
  getCachedCourseOutline,
  setCachedCourseOutline,
  getCachedLessonContent,
  setCachedLessonContent,
  invalidateLessonContentCache,
  setCachedStudentLearning,
  setCachedStudioCourses,
  updateCourseFavoriteInCache,
  invalidateStudentLearningCache,
  invalidateCourseCache,
  invalidateAreasCache,
  type CourseOutlineResult,
} from './apiCache';
import type {
  AdminAreaBreakdownItem,
  AdminCourseItem,
  AdminDashboardSummary,
  AdminUserItem,
  AreaRecord,
  CourseRecord,
  CourseStudentGradeItem,
  DirectMessageRecord,
  EnrollmentRecord,
  LessonAttachment,
  LessonAttachmentInput,
  LessonProgressRecord,
  LessonRecord,
  MessageThreadRecord,
  SectionRecord,
  SocialProfileRecord,
  UserRecord,
} from '../types/database';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class SupabaseSessionRequiredError extends Error {
  readonly code = 'AUTH_SESSION_REQUIRED';

  constructor(
    message = 'Tu sesión en Supabase expiró o no está activa. Vuelve a iniciar sesión para guardar favoritos y progreso.'
  ) {
    super(message);
    this.name = 'SupabaseSessionRequiredError';
  }
}

export function isAuthSessionRequiredError(err: unknown): err is SupabaseSessionRequiredError {
  return (
    err instanceof SupabaseSessionRequiredError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { code?: string }).code === 'AUTH_SESSION_REQUIRED')
  );
}

function clearGhostSessionInClient(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('openlms_active_user_session');
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('openlms:auth-expired'));
    }
  } catch {
    // Entorno no navegador
  }
}

/**
 * Regla estricta de identidad para TODAS las escrituras en Supabase.
 * Verifica `supabase.auth.getSession()` (refrescando si falta o expira en < 60 s).
 * Nunca permite mutaciones usando un user_id fantasma de localStorage sin JWT real.
 */
export async function requireSupabaseAuthUid(): Promise<string> {
  const {
    data: { session: initialSession },
    error: sessionErr,
  } = await supabase.auth.getSession();

  let session = initialSession;
  const nowSec = Math.floor(Date.now() / 1000);
  const isExpiringSoon =
    Boolean(session?.expires_at) && Number(session!.expires_at) - nowSec < 60;

  if (sessionErr || !session?.access_token || !session?.user?.id || isExpiringSoon) {
    const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
    if (!refreshErr && refreshed.session?.user?.id && refreshed.session.access_token) {
      session = refreshed.session;
    } else if (!session?.access_token || !session?.user?.id || isExpiringSoon) {
      session = null;
    }
  }

  const authUid = session?.user?.id;
  if (!authUid || !session?.access_token) {
    console.warn(
      '[OpenLMS Auth Guard] Mutación interceptada: no hay sesión JWT activa en supabase.auth.'
    );
    clearGhostSessionInClient();
    throw new SupabaseSessionRequiredError();
  }

  return authUid;
}

interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

/**
 * Registra de forma estructurada y lanza un error claro cuando Supabase falla
 * (red, RLS 42501, clave foránea 23503, etc.) sin ocultar el fallo con mocks.
 */
function logAndThrowSupabaseError(context: string, error: SupabaseErrorLike): never {
  console.error(`[OpenLMS Supabase Error] ${context}`, {
    code: error.code || 'UNKNOWN',
    message: error.message || 'Error desconocido en base de datos',
    details: error.details || null,
    hint: error.hint || null,
  });

  if (error.code === '42501') {
    throw new Error(
      `Permiso denegado por política RLS en ${context} (${error.message || '42501'}). Verifica tu sesión activa y las políticas en Supabase.`
    );
  }
  if (error.code === '23503') {
    throw new Error(
      `Error de integridad referencial (clave foránea) en ${context}: ${error.details || error.message || 'registro padre no encontrado en Supabase'}.`
    );
  }
  throw new Error(error.message || `Error al comunicarse con Supabase en ${context}.`);
}

/**
 * Obtiene el catálogo oficial de Áreas Temáticas directamente desde public.areas en Supabase.
 * Retorna únicamente registros reales con UUIDs existentes en base de datos (sin remapeo falso).
 */
export async function fetchAreas(): Promise<AreaRecord[]> {
  return dedupeInFlight('areas', async () => {
    const { data, error } = await supabase
      .from('areas')
      .select('id, name, slug, description, icon_name, created_at')
      .order('name', { ascending: true });

    if (error) {
      logAndThrowSupabaseError('public.areas (SELECT)', error);
    }

    const dbAreas = (data || []) as AreaRecord[];
    const officialOrder = new Map<string, number>(
      OFFICIAL_AREAS_FALLBACK.map((a, idx) => [a.slug, idx])
    );

    // Priorizar las áreas tecnológicas oficiales en su orden editorial, usando exclusivamente los UUIDs reales de Supabase
    const techAreas = dbAreas
      .filter((a) => officialOrder.has(a.slug))
      .sort((a, b) => (officialOrder.get(a.slug) ?? 99) - (officialOrder.get(b.slug) ?? 99));

    const areasList = techAreas.length > 0 ? techAreas : dbAreas;
    setCachedAreas(areasList);
    return areasList;
  });
}

/**
 * Enriquece una lista de cursos reales de public.courses con áreas, docente,
 * secciones/lecciones, conteo de inscritos y marca de favorito del usuario autenticado.
 * Por defecto (includeFullLessons = false) evita transferir columnas pesadas (content_url, content_markdown, image_urls).
 */
async function enrichCoursesFromDb(
  rawCourses: Record<string, unknown>[],
  currentUserId?: string | null,
  includeFullLessons = false
): Promise<CourseRecord[]> {
  if (!rawCourses || rawCourses.length === 0) return [];

  const courseIds = rawCourses.map((c) => String(c.id));
  const instructorIds = Array.from(
    new Set(rawCourses.map((c) => String(c.instructor_id)).filter(Boolean))
  );

  const sectionSelect = includeFullLessons
    ? 'id, course_id, title, sort_order, created_at, lessons(id, section_id, title, lesson_type, duration_seconds, is_free_preview, sort_order)'
    : 'id, course_id, title, sort_order, created_at, lessons(id, section_id, duration_seconds, is_free_preview, sort_order)';

  const [
    areasRes,
    usersRes,
    profilesRes,
    sectionsRes,
    favsRes,
    enrollsRes,
  ] = await Promise.all([
    supabase.from('areas').select('id, name, slug, description, icon_name'),
    instructorIds.length > 0
      ? supabase
          .from('users')
          .select('id, email, full_name, auth_provider, is_instructor, created_at, updated_at')
          .in('id', instructorIds)
      : Promise.resolve({ data: [] as UserRecord[], error: null }),
    instructorIds.length > 0
      ? supabase
          .from('social_profiles')
          .select(
            'user_id, headline, bio, avatar_url, avatar_archivo_id, website_url, github_url, social_links, updated_at'
          )
          .in('user_id', instructorIds)
      : Promise.resolve({ data: [] as SocialProfileRecord[], error: null }),
    supabase
      .from('sections')
      .select(sectionSelect)
      .in('course_id', courseIds)
      .order('sort_order', { ascending: true }),
    currentUserId
      ? supabase
          .from('course_favorites')
          .select('course_id')
          .eq('user_id', currentUserId)
      : Promise.resolve({ data: [] as Array<{ course_id: string }>, error: null }),
    supabase.from('enrollments').select('course_id').in('course_id', courseIds),
  ]);

  if (areasRes.error) {
    console.error('[OpenLMS Supabase Error] enrichCoursesFromDb -> areas:', areasRes.error);
  }
  if (usersRes.error) {
    console.error('[OpenLMS Supabase Error] enrichCoursesFromDb -> users:', usersRes.error);
  }
  if (profilesRes.error) {
    console.error(
      '[OpenLMS Supabase Error] enrichCoursesFromDb -> social_profiles:',
      profilesRes.error
    );
  }
  if (sectionsRes.error) {
    console.error(
      '[OpenLMS Supabase Error] enrichCoursesFromDb -> sections/lessons:',
      sectionsRes.error
    );
  }
  if (favsRes.error) {
    console.error(
      '[OpenLMS Supabase Error] enrichCoursesFromDb -> course_favorites:',
      favsRes.error
    );
  }
  if (enrollsRes.error) {
    console.error(
      '[OpenLMS Supabase Error] enrichCoursesFromDb -> enrollments:',
      enrollsRes.error
    );
  }

  const areaMap = new Map<string, AreaRecord>();
  ((areasRes.data || []) as AreaRecord[]).forEach((a) => {
    areaMap.set(String(a.id), a);
    areaMap.set(a.slug, a);
  });

  const userMap = new Map<string, UserRecord>(
    ((usersRes.data || []) as UserRecord[]).map((u) => [u.id, u])
  );
  const profileMap = new Map<string, SocialProfileRecord>(
    ((profilesRes.data || []) as SocialProfileRecord[]).map((p) => [p.user_id, p])
  );
  const favSet = new Set<string>(
    ((favsRes.data || []) as Array<{ course_id: string }>).map((f) => f.course_id)
  );

  const enrollCountMap = new Map<string, number>();
  for (const e of (enrollsRes.data || []) as Array<{ course_id: string }>) {
    const cid = String(e.course_id);
    enrollCountMap.set(cid, (enrollCountMap.get(cid) || 0) + 1);
  }

  const sectionsByCourse = new Map<string, SectionRecord[]>();
  for (const s of (sectionsRes.data || []) as SectionRecord[]) {
    const sortedLessons = [...(s.lessons || [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
    );
    const secWithLessons: SectionRecord = { ...s, lessons: sortedLessons };
    const list = sectionsByCourse.get(s.course_id) || [];
    list.push(secWithLessons);
    sectionsByCourse.set(s.course_id, list);
  }

  return rawCourses.map((c) => {
    const cid = String(c.id);
    const instId = String(c.instructor_id);
    const secs = sectionsByCourse.get(cid) || [];
    let totalLessons = 0;
    let previewCount = 0;
    let totalDurationSeconds = 0;
    for (const s of secs) {
      for (const l of s.lessons || []) {
        totalLessons++;
        if (l.is_free_preview) previewCount++;
        totalDurationSeconds += Number(l.duration_seconds || 0);
      }
    }

    const instUser = userMap.get(instId);
    const instProfile = profileMap.get(instId) || null;
    const areaRecord = c.area_id ? areaMap.get(String(c.area_id)) : undefined;

    return {
      id: cid,
      instructor_id: instId,
      area_id: String(c.area_id || ''),
      title: c.title ? String(c.title) : 'Curso sin título',
      slug: c.slug ? String(c.slug) : `curso-${cid}`,
      description: c.description ? String(c.description) : null,
      thumbnail_url: c.thumbnail_url ? String(c.thumbnail_url) : null,
      thumbnail_archivo_id: c.thumbnail_archivo_id ? String(c.thumbnail_archivo_id) : null,
      is_published: Boolean(c.is_published),
      created_at: String(c.created_at || new Date().toISOString()),
      updated_at: String(c.updated_at || c.created_at || new Date().toISOString()),
      area: areaRecord,
      instructor: instUser
        ? { ...instUser, social_profile: instProfile }
        : {
            id: instId,
            email: 'docente@openlms.edu',
            full_name: 'Docente Titular OpenLMS',
            auth_provider: 'local',
            is_instructor: true,
            created_at: String(c.created_at || new Date().toISOString()),
            updated_at: String(c.created_at || new Date().toISOString()),
            social_profile: instProfile,
          },
      sections: includeFullLessons ? secs : [],
      sections_count: secs.length,
      lessons_count: totalLessons,
      free_preview_count: previewCount,
      total_duration_seconds: totalDurationSeconds,
      enrolled_count: enrollCountMap.get(cid) || 0,
      is_favorite: favSet.has(cid),
    };
  });
}

interface CatalogSummaryRow {
  id: string;
  instructor_id: string;
  area_id: string;
  title: string;
  slug: string;
  description: string | null;
  thumbnail_url: string | null;
  thumbnail_archivo_id: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  area_name: string | null;
  area_slug: string | null;
  area_icon_name: string | null;
  instructor_name: string | null;
  instructor_email: string | null;
  instructor_avatar_url: string | null;
  instructor_avatar_archivo_id: string | null;
  sections_count: number | null;
  lessons_count: number | null;
  preview_lessons_count: number | null;
  total_duration_seconds: number | null;
  enrolled_count: number | null;
  is_favorite: boolean | null;
}

function mapCatalogSummaryToCourse(row: CatalogSummaryRow): CourseRecord {
  const createdAt = String(row.created_at || new Date().toISOString());
  const updatedAt = String(row.updated_at || createdAt);
  return {
    id: row.id,
    instructor_id: row.instructor_id,
    area_id: row.area_id,
    title: row.title || 'Curso sin título',
    slug: row.slug || `curso-${row.id}`,
    description: row.description ?? null,
    thumbnail_url: row.thumbnail_url ?? null,
    thumbnail_archivo_id: row.thumbnail_archivo_id ?? null,
    is_published: Boolean(row.is_published),
    created_at: createdAt,
    updated_at: updatedAt,
    area: row.area_name
      ? {
          id: row.area_id,
          name: row.area_name,
          slug: row.area_slug || '',
          description: null,
          icon_name: row.area_icon_name || null,
        }
      : undefined,
    instructor: {
      id: row.instructor_id,
      email: row.instructor_email || 'docente@openlms.edu',
      full_name: row.instructor_name || 'Docente OpenLMS',
      auth_provider: 'local',
      is_instructor: true,
      created_at: createdAt,
      updated_at: updatedAt,
      social_profile:
        row.instructor_avatar_url || row.instructor_avatar_archivo_id
          ? {
              user_id: row.instructor_id,
              headline: null,
              bio: null,
              avatar_url: row.instructor_avatar_url,
              avatar_archivo_id: row.instructor_avatar_archivo_id,
              website_url: null,
              github_url: null,
              social_links: {},
              updated_at: updatedAt,
            }
          : null,
    },
    sections: [],
    sections_count: Number(row.sections_count ?? 0),
    lessons_count: Number(row.lessons_count ?? 0),
    free_preview_count: Number(row.preview_lessons_count ?? 0),
    total_duration_seconds: Number(row.total_duration_seconds ?? 0),
    enrolled_count: Number(row.enrolled_count ?? 0),
    is_favorite: Boolean(row.is_favorite),
  };
}

/**
 * Obtiene todos los cursos publicados directamente desde Supabase en UNA sola consulta ligera
 * mediante la función RPC `public.get_catalog_summary()` (0 consultas N+1, sin content_url/markdown/BYTEA).
 * Si la RPC aún no ha sido creada en Supabase, usa la consulta ligera equivalente sin columnas pesadas.
 */
export async function fetchPublishedCourses(params?: {
  areaId?: string;
  searchQuery?: string;
  currentUserId?: string | null;
}): Promise<CourseRecord[]> {
  const { areaId, searchQuery = '', currentUserId } = params || {};
  const cacheKey = `catalog:${currentUserId || 'anon'}`;

  const allPublished = await dedupeInFlight<CourseRecord[]>(cacheKey, async () => {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_catalog_summary');

    if (!rpcErr && Array.isArray(rpcData)) {
      const mapped = (rpcData as CatalogSummaryRow[]).map(mapCatalogSummaryToCourse);
      setCachedPublishedCourses(currentUserId, mapped);
      return mapped;
    }

    // Si el error NO es "función inexistente" (PGRST202 / 42883), propagarlo con detalle real
    if (rpcErr && rpcErr.code !== 'PGRST202' && rpcErr.code !== '42883') {
      logAndThrowSupabaseError('public.get_catalog_summary (RPC)', rpcErr);
    }

    // Respaldo relacional ligero (sin descargar content_url/content_markdown/image_urls) mientras se ejecuta el SQL
    const { data: dbCourses, error } = await supabase
      .from('courses')
      .select(
        'id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at'
      )
      .eq('is_published', true)
      .order('created_at', { ascending: false });

    if (error) {
      logAndThrowSupabaseError('public.courses (SELECT publicados)', error);
    }

    const enriched = await enrichCoursesFromDb(
      (dbCourses || []) as Record<string, unknown>[],
      currentUserId,
      false
    );
    setCachedPublishedCourses(currentUserId, enriched);
    return enriched;
  });

  let filtered = allPublished;
  if (areaId && areaId !== 'all') {
    filtered = filtered.filter((c) => c.area_id === areaId || c.area?.slug === areaId);
  }

  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    filtered = filtered.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q)) ||
        (c.instructor?.full_name && c.instructor.full_name.toLowerCase().includes(q)) ||
        (c.area?.name && c.area.name.toLowerCase().includes(q))
    );
  }

  return filtered;
}

interface CourseOutlineRpcPayload {
  course: {
    id: string;
    instructor_id: string;
    area_id: string;
    title: string;
    slug: string;
    description: string | null;
    thumbnail_url: string | null;
    thumbnail_archivo_id: string | null;
    is_published: boolean;
    created_at: string;
    updated_at: string;
    enrolled_count: number | null;
    is_favorite: boolean | null;
  };
  area: AreaRecord | null;
  instructor: (UserRecord & { social_profile?: SocialProfileRecord | null }) | null;
  enrollment: EnrollmentRecord | null;
  sections: Array<{
    id: string;
    course_id: string;
    title: string;
    sort_order: number;
    created_at: string;
    lessons: Array<{
      id: string;
      section_id: string;
      title: string;
      lesson_type: LessonRecord['lesson_type'];
      duration_seconds: number;
      is_free_preview: boolean;
      sort_order: number;
    }>;
  }>;
}

function mapCourseOutlinePayload(payload: CourseOutlineRpcPayload): CourseOutlineResult {
  const c = payload.course;
  const sections: SectionRecord[] = (payload.sections || []).map((s) => ({
    id: s.id,
    course_id: s.course_id,
    title: s.title,
    sort_order: Number(s.sort_order ?? 0),
    created_at: s.created_at || c.created_at,
    lessons: (s.lessons || []).map((l) => ({
      id: l.id,
      section_id: l.section_id,
      title: l.title,
      lesson_type: l.lesson_type || 'video',
      content_url: null,
      recurso_archivo_id: null,
      content_markdown: null,
      image_urls: [],
      duration_seconds: Number(l.duration_seconds ?? 0),
      is_free_preview: Boolean(l.is_free_preview),
      sort_order: Number(l.sort_order ?? 0),
      created_at: s.created_at || c.created_at,
      updated_at: c.updated_at || c.created_at,
    })),
  }));

  let totalLessons = 0;
  let previewCount = 0;
  let totalDurationSeconds = 0;
  for (const s of sections) {
    for (const l of s.lessons || []) {
      totalLessons++;
      if (l.is_free_preview) previewCount++;
      totalDurationSeconds += Number(l.duration_seconds || 0);
    }
  }

  const course: CourseRecord = {
    id: c.id,
    instructor_id: c.instructor_id,
    area_id: c.area_id,
    title: c.title || 'Curso sin título',
    slug: c.slug || `curso-${c.id}`,
    description: c.description ?? null,
    thumbnail_url: c.thumbnail_url ?? null,
    thumbnail_archivo_id: c.thumbnail_archivo_id ?? null,
    is_published: Boolean(c.is_published),
    created_at: c.created_at,
    updated_at: c.updated_at || c.created_at,
    area: payload.area || undefined,
    instructor: payload.instructor || {
      id: c.instructor_id,
      email: 'docente@openlms.edu',
      full_name: 'Docente Titular OpenLMS',
      auth_provider: 'local',
      is_instructor: true,
      created_at: c.created_at,
      updated_at: c.updated_at || c.created_at,
      social_profile: null,
    },
    sections,
    sections_count: sections.length,
    lessons_count: totalLessons,
    free_preview_count: previewCount,
    total_duration_seconds: totalDurationSeconds,
    enrolled_count: Number(c.enrolled_count ?? 0),
    is_favorite: Boolean(c.is_favorite),
  };

  const enrollment: EnrollmentRecord | null = payload.enrollment
    ? {
        ...payload.enrollment,
        progress_percent: Number(payload.enrollment.progress_percent ?? 0),
      }
    : null;

  return { course, enrollment };
}

/**
 * Obtiene en UNA sola consulta ligera (< 150 ms) el detalle del curso, perfil del docente,
 * matrícula/favorito y temario (secciones + lecciones SIN content_url/markdown/image_urls).
 * Usa la RPC `public.get_course_outline(p_slug_or_id)` con fallback relacional ligero.
 */
export async function fetchCourseOutline(
  slugOrId: string,
  currentUserId?: string | null
): Promise<CourseOutlineResult | null> {
  return dedupeInFlight(`outline:${slugOrId}:${currentUserId || 'anon'}`, async () => {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_course_outline', {
      p_slug_or_id: slugOrId,
    });

    if (!rpcErr) {
      if (!rpcData) return null;
      const mapped = mapCourseOutlinePayload(rpcData as CourseOutlineRpcPayload);
      setCachedCourseOutline(mapped, currentUserId);
      return mapped;
    }

    if (rpcErr.code !== 'PGRST202' && rpcErr.code !== '42883') {
      logAndThrowSupabaseError('public.get_course_outline (RPC)', rpcErr);
    }

    // Fallback relacional 100% ligero (CERO SELECT * sobre lessons) mientras se ejecuta el SQL
    const courseCols =
      'id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at';

    const { data: bySlug, error: slugErr } = await supabase
      .from('courses')
      .select(courseCols)
      .eq('slug', slugOrId)
      .maybeSingle();

    if (slugErr) {
      logAndThrowSupabaseError('public.courses (SELECT por slug)', slugErr);
    }

    let rawCourse = bySlug;
    if (!rawCourse && UUID_REGEX.test(slugOrId)) {
      const { data: byId, error: idErr } = await supabase
        .from('courses')
        .select(courseCols)
        .eq('id', slugOrId)
        .maybeSingle();

      if (idErr) {
        logAndThrowSupabaseError('public.courses (SELECT por id)', idErr);
      }
      rawCourse = byId;
    }

    if (!rawCourse) return null;

    const [enriched, enrollmentRes, rpcCountRes] = await Promise.all([
      enrichCoursesFromDb([rawCourse as Record<string, unknown>], currentUserId, true),
      currentUserId
        ? supabase
            .from('enrollments')
            .select('*')
            .eq('course_id', rawCourse.id)
            .eq('student_id', currentUserId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.rpc('count_enrolled', { p_course_id: rawCourse.id }),
    ]);

    const course = enriched[0] || null;
    if (!course) return null;

    if (
      !rpcCountRes.error &&
      typeof rpcCountRes.data === 'number' &&
      rpcCountRes.data > (course.enrolled_count || 0)
    ) {
      course.enrolled_count = rpcCountRes.data;
    }

    const result: CourseOutlineResult = {
      course,
      enrollment: enrollmentRes.data
        ? ({
            ...(enrollmentRes.data as EnrollmentRecord),
            progress_percent: Number(enrollmentRes.data.progress_percent ?? 0),
          } as EnrollmentRecord)
        : null,
    };
    setCachedCourseOutline(result, currentUserId);
    return result;
  });
}

/**
 * Prefetch silencioso del temario ligero de un curso al pasar el mouse sobre CourseCard.
 */
export function prefetchCourseOutline(
  slugOrId: string,
  currentUserId?: string | null
): void {
  if (!slugOrId) return;
  if (getCachedCourseOutline(slugOrId, currentUserId)) return;
  fetchCourseOutline(slugOrId, currentUserId).catch(() => {
    // Silencioso en prefetch
  });
}

/**
 * Descarga bajo demanda el contenido completo de UNA sola lección (content_url,
 * content_markdown, image_urls, recurso_archivo_id, attachments) y lo cachea en memoria (0 ms en re-visitas).
 */
export async function fetchLessonContent(lessonId: string): Promise<LessonRecord> {
  const cached = getCachedLessonContent(lessonId);
  if (cached) return cached;

  return dedupeInFlight(`lesson-content:${lessonId}`, async () => {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_lesson_content', {
      p_lesson_id: lessonId,
    });

    if (!rpcErr && rpcData) {
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (row) {
        const rawRow = row as LessonRecord & { attachments?: unknown };
        let attachments: LessonAttachment[] = Array.isArray(rawRow.attachments)
          ? (rawRow.attachments as LessonAttachment[])
          : [];

        // Si la RPC todavía no incluye la columna `attachments` (antes de ejecutar supabase_lesson_attachments.sql),
        // consultamos la tabla relacional solo si existe sin fallar.
        if (rawRow.attachments === undefined) {
          const { data: attRows, error: attErr } = await supabase
            .from('lesson_attachments')
            .select(
              'id, lesson_id, file_name, file_url, storage_path, mime_type, file_category, file_size_bytes, sort_order, created_at'
            )
            .eq('lesson_id', lessonId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
          if (!attErr && Array.isArray(attRows)) {
            attachments = attRows as LessonAttachment[];
          }
        }

        const lesson: LessonRecord = {
          ...rawRow,
          image_urls: Array.isArray(rawRow.image_urls) ? rawRow.image_urls : [],
          attachments,
        };
        setCachedLessonContent(lesson);
        return lesson;
      }
    }

    if (
      rpcErr &&
      rpcErr.code !== 'PGRST202' &&
      rpcErr.code !== '42883' &&
      rpcErr.code !== '42804'
    ) {
      logAndThrowSupabaseError('public.get_lesson_content (RPC)', rpcErr);
    }

    // Fallback directo a 1 sola fila en public.lessons + sus adjuntos
    const [lessonRes, attRes] = await Promise.all([
      supabase
        .from('lessons')
        .select(
          'id, section_id, title, lesson_type, content_url, recurso_archivo_id, content_markdown, image_urls, duration_seconds, is_free_preview, sort_order, created_at, updated_at'
        )
        .eq('id', lessonId)
        .single(),
      supabase
        .from('lesson_attachments')
        .select(
          'id, lesson_id, file_name, file_url, storage_path, mime_type, file_category, file_size_bytes, sort_order, created_at'
        )
        .eq('lesson_id', lessonId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    ]);

    if (lessonRes.error || !lessonRes.data) {
      logAndThrowSupabaseError(
        'public.lessons (SELECT contenido de lección)',
        lessonRes.error || { message: 'No se encontró el contenido de la lección.' }
      );
    }

    const lesson: LessonRecord = {
      ...(lessonRes.data as LessonRecord),
      image_urls: Array.isArray(lessonRes.data.image_urls) ? lessonRes.data.image_urls : [],
      attachments: !attRes.error && Array.isArray(attRes.data)
        ? (attRes.data as LessonAttachment[])
        : [],
    };
    setCachedLessonContent(lesson);
    return lesson;
  });
}

/**
 * Persiste múltiples archivos adjuntos (ya subidos a Supabase Storage 'course-media')
 * en la tabla relacional public.lesson_attachments, validando JWT activo y CERO Base64.
 */
export async function saveLessonAttachments(
  lessonId: string,
  attachments: LessonAttachmentInput[]
): Promise<LessonAttachment[]> {
  await requireSupabaseAuthUid();
  if (!attachments || attachments.length === 0) return [];

  const sanitizedRows = attachments.map((att, index) => {
    const cleanUrl = (att.file_url || '').trim();
    if (!cleanUrl || cleanUrl.startsWith('data:') || cleanUrl.startsWith('blob:')) {
      throw new Error(
        `El adjunto "${att.file_name}" no tiene una URL válida de Supabase Storage (no se permite Base64/blob).`
      );
    }
    return {
      lesson_id: lessonId,
      file_name: att.file_name.trim(),
      file_url: cleanUrl,
      storage_path: att.storage_path.trim(),
      mime_type: att.mime_type || 'application/octet-stream',
      file_category: att.file_category || 'other',
      file_size_bytes: Math.max(0, Math.round(Number(att.file_size_bytes || 0))),
      sort_order: att.sort_order ?? index + 1,
    };
  });

  const { data, error } = await supabase
    .from('lesson_attachments')
    .insert(sanitizedRows)
    .select(
      'id, lesson_id, file_name, file_url, storage_path, mime_type, file_category, file_size_bytes, sort_order, created_at'
    );

  if (error) {
    logAndThrowSupabaseError('public.lesson_attachments (INSERT)', error);
  }

  const inserted = (data || []) as LessonAttachment[];
  const cached = getCachedLessonContent(lessonId);
  if (cached) {
    setCachedLessonContent({
      ...cached,
      attachments: [...(cached.attachments || []), ...inserted],
    });
  } else {
    invalidateLessonContentCache(lessonId);
  }

  return inserted;
}

/**
 * Elimina un archivo adjunto tanto de public.lesson_attachments como de Supabase Storage ('course-media').
 */
export async function deleteLessonAttachment(
  attachmentId: string,
  storagePath?: string | null,
  lessonId?: string
): Promise<void> {
  await requireSupabaseAuthUid();

  const { error } = await supabase
    .from('lesson_attachments')
    .delete()
    .eq('id', attachmentId);

  if (error) {
    logAndThrowSupabaseError('public.lesson_attachments (DELETE)', error);
  }

  if (storagePath && storagePath.trim()) {
    const { error: stErr } = await supabase.storage
      .from('course-media')
      .remove([storagePath.trim()]);
    if (stErr) {
      console.warn(
        '[OpenLMS Storage] No se pudo borrar archivo físico en course-media:',
        stErr.message
      );
    }
  }

  if (lessonId) {
    const cached = getCachedLessonContent(lessonId);
    if (cached) {
      setCachedLessonContent({
        ...cached,
        attachments: (cached.attachments || []).filter((a) => a.id !== attachmentId),
      });
    } else {
      invalidateLessonContentCache(lessonId);
    }
  } else {
    invalidateLessonContentCache();
  }
}

/**
 * Obtiene un curso con su temario ligero (sin content_url/markdown/image_urls).
 * Delega en `fetchCourseOutline` para garantizar 0 descargas de columnas pesadas.
 */
export async function fetchCourseBySlugOrId(
  slugOrId: string,
  currentUserId?: string | null
): Promise<CourseRecord | null> {
  const outline = await fetchCourseOutline(slugOrId, currentUserId);
  return outline?.course || null;
}

/**
 * RN01 & RN06 — Inscripción directa y 100% gratuita exclusivamente en public.enrollments.
 * Si el alumno ya está inscrito, retorna status 409 Conflict y la matrícula existente.
 */
export async function enrollInCourseFree(params: {
  courseId: string;
  studentId?: string;
}): Promise<{ status: 201 | 409; enrollment: EnrollmentRecord }> {
  const { courseId } = params;
  const authUid = await requireSupabaseAuthUid();

  // Verificar autoría del curso: un docente titular no puede matricularse como estudiante en su propio curso
  const course = await fetchCourseBySlugOrId(courseId, authUid);
  if (course && course.instructor_id === authUid) {
    throw new Error(
      'Eres el docente titular de este curso; ya tienes acceso completo desde Course Studio.'
    );
  }

  const { data: existing, error: checkErr } = await supabase
    .from('enrollments')
    .select('*')
    .eq('course_id', courseId)
    .eq('student_id', authUid)
    .maybeSingle();

  if (checkErr) {
    logAndThrowSupabaseError('public.enrollments (SELECT verificación)', checkErr);
  }

  if (existing) {
    return { status: 409, enrollment: existing as EnrollmentRecord };
  }

  // Verificar si el curso ya está marcado como favorito en public.course_favorites
  const { data: favRow } = await supabase
    .from('course_favorites')
    .select('course_id')
    .eq('user_id', authUid)
    .eq('course_id', courseId)
    .maybeSingle();

  // Buscar primera lección del curso para asignarla como last_lesson_id inicial
  const firstLessonId = course?.sections?.[0]?.lessons?.[0]?.id || null;
  const nowIso = new Date().toISOString();

  const { data: created, error: insertErr } = await supabase
    .from('enrollments')
    .insert({
      student_id: authUid,
      course_id: courseId,
      is_favorite: Boolean(favRow),
      progress_percent: 0,
      last_lesson_id: firstLessonId,
      enrolled_at: nowIso,
      last_activity_at: nowIso,
    })
    .select('*')
    .single();

  if (insertErr || !created) {
    logAndThrowSupabaseError(
      'public.enrollments (INSERT)',
      insertErr || { message: 'No se pudo crear la matrícula en Supabase.' }
    );
  }

  invalidateStudentLearningCache(authUid);
  return { status: 201, enrollment: created as EnrollmentRecord };
}

/**
 * Desmatricula al estudiante eliminando su progreso y su matrícula en Supabase.
 */
export async function unenrollFromCourse(params: {
  courseId: string;
  studentId?: string;
}): Promise<void> {
  const { courseId } = params;
  const authUid = await requireSupabaseAuthUid();

  const { data: enr, error: findErr } = await supabase
    .from('enrollments')
    .select('id')
    .eq('course_id', courseId)
    .eq('student_id', authUid)
    .maybeSingle();

  if (findErr) {
    logAndThrowSupabaseError('public.enrollments (SELECT para desmatricular)', findErr);
  }

  if (enr?.id) {
    const { error: progDelErr } = await supabase
      .from('lesson_progress')
      .delete()
      .eq('enrollment_id', enr.id);

    if (progDelErr) {
      logAndThrowSupabaseError('public.lesson_progress (DELETE)', progDelErr);
    }
  }

  const { data: deletedRows, error: delErr } = await supabase
    .from('enrollments')
    .delete()
    .eq('course_id', courseId)
    .eq('student_id', authUid)
    .select('id');

  if (delErr) {
    logAndThrowSupabaseError('public.enrollments (DELETE)', delErr);
  }

  if (enr?.id && (!deletedRows || deletedRows.length === 0)) {
    logAndThrowSupabaseError('public.enrollments (DELETE)', {
      code: '42501',
      message:
        'La política RLS de public.enrollments bloqueó la eliminación. Ejecuta supabase_performance_fix.sql en Supabase.',
    });
  }

  invalidateStudentLearningCache(authUid);
}

/**
 * RF05 CA3 — Agregar / quitar curso de Favoritos exclusivamente en public.course_favorites
 * usando obligatoriamente el `auth.uid()` del JWT real de Supabase Auth.
 */
export async function toggleCourseFavorite(params: {
  courseId: string;
  userId?: string;
}): Promise<boolean> {
  const { courseId } = params;
  const authUid = await requireSupabaseAuthUid();

  const { data: existing, error: selectErr } = await supabase
    .from('course_favorites')
    .select('course_id')
    .eq('user_id', authUid)
    .eq('course_id', courseId)
    .maybeSingle();

  if (selectErr) {
    logAndThrowSupabaseError('public.course_favorites (SELECT)', selectErr);
  }

  let nextFav: boolean;
  if (existing) {
    const { error: delErr } = await supabase
      .from('course_favorites')
      .delete()
      .eq('user_id', authUid)
      .eq('course_id', courseId);

    if (delErr) {
      logAndThrowSupabaseError('public.course_favorites (DELETE)', delErr);
    }

    const { error: enrErr } = await supabase
      .from('enrollments')
      .update({ is_favorite: false })
      .eq('student_id', authUid)
      .eq('course_id', courseId);

    if (enrErr) {
      console.error('[OpenLMS Supabase Error] enrollments.is_favorite (false):', enrErr);
    }

    nextFav = false;
  } else {
    const { error: insErr } = await supabase.from('course_favorites').upsert(
      {
        user_id: authUid,
        course_id: courseId,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,course_id', ignoreDuplicates: true }
    );

    if (insErr) {
      logAndThrowSupabaseError('public.course_favorites (INSERT)', insErr);
    }

    const { error: enrErr } = await supabase
      .from('enrollments')
      .update({ is_favorite: true })
      .eq('student_id', authUid)
      .eq('course_id', courseId);

    if (enrErr) {
      console.error('[OpenLMS Supabase Error] enrollments.is_favorite (true):', enrErr);
    }

    nextFav = true;
  }

  updateCourseFavoriteInCache(courseId, nextFav, authUid);
  invalidateStudentLearningCache(authUid);
  return nextFav;
}

/**
 * Obtiene matrículas (public.enrollments) y favoritos (public.course_favorites) del estudiante
 * directamente desde Supabase (Single Source of Truth).
 */
export async function fetchStudentLearningState(studentId: string): Promise<{
  enrollments: EnrollmentRecord[];
  favoriteCourses: CourseRecord[];
}> {
  return dedupeInFlight(`learning:${studentId}`, async () => {
    const [enrollsRes, favsRes, publishedCourses] = await Promise.all([
      supabase
        .from('enrollments')
        .select('*')
        .eq('student_id', studentId)
        .order('last_activity_at', { ascending: false }),
      supabase
        .from('course_favorites')
        .select('course_id')
        .eq('user_id', studentId)
        .order('created_at', { ascending: false }),
      fetchPublishedCourses({ currentUserId: studentId }),
    ]);

    if (enrollsRes.error) {
      logAndThrowSupabaseError('public.enrollments (SELECT)', enrollsRes.error);
    }
    if (favsRes.error) {
      logAndThrowSupabaseError('public.course_favorites (SELECT)', favsRes.error);
    }

    const courseMap = new Map(publishedCourses.map((c) => [c.id, c]));

    const missingCourseIds = new Set<string>();
    for (const e of (enrollsRes.data || []) as EnrollmentRecord[]) {
      if (!courseMap.has(e.course_id)) missingCourseIds.add(e.course_id);
    }
    for (const f of (favsRes.data || []) as Array<{ course_id: string }>) {
      if (!courseMap.has(f.course_id)) missingCourseIds.add(f.course_id);
    }

    // Carga ligera por lote solo si hay cursos inscritos/favoritos no publicados aún
    if (missingCourseIds.size > 0) {
      const { data: missingRaw } = await supabase
        .from('courses')
        .select(
          'id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at'
        )
        .in('id', Array.from(missingCourseIds));

      if (missingRaw && missingRaw.length > 0) {
        const enrichedMissing = await enrichCoursesFromDb(
          missingRaw as Record<string, unknown>[],
          studentId,
          false
        );
        for (const c of enrichedMissing) {
          courseMap.set(c.id, c);
        }
      }
    }

    const enrollments: EnrollmentRecord[] = ((enrollsRes.data || []) as EnrollmentRecord[]).map(
      (e) => ({
        ...e,
        progress_percent: Number(e.progress_percent ?? 0),
        final_score:
          e.final_score !== null && e.final_score !== undefined
            ? Number(e.final_score)
            : null,
        grade_feedback: e.grade_feedback ? String(e.grade_feedback) : null,
        graded_by: e.graded_by ? String(e.graded_by) : null,
        graded_at: e.graded_at ? String(e.graded_at) : null,
        course: courseMap.get(e.course_id),
      })
    );

    const favIds = new Set<string>(
      ((favsRes.data || []) as Array<{ course_id: string }>).map((f) => f.course_id)
    );
    for (const e of enrollments) {
      if (e.is_favorite) favIds.add(e.course_id);
    }

    const favoriteCourses: CourseRecord[] = [];
    for (const cid of favIds) {
      const c = courseMap.get(cid);
      if (c) {
        favoriteCourses.push({ ...c, is_favorite: true });
      }
    }

    const state = { enrollments, favoriteCourses };
    setCachedStudentLearning(studentId, state);
    return state;
  });
}

/**
 * Obtiene el progreso por lección de una matrícula directamente desde public.lesson_progress.
 */
export async function fetchLessonProgressMap(
  enrollmentId: string
): Promise<Record<string, LessonProgressRecord>> {
  const { data, error } = await supabase
    .from('lesson_progress')
    .select('*')
    .eq('enrollment_id', enrollmentId);

  if (error) {
    logAndThrowSupabaseError('public.lesson_progress (SELECT)', error);
  }

  const map: Record<string, LessonProgressRecord> = {};
  for (const row of (data || []) as LessonProgressRecord[]) {
    map[row.lesson_id] = row;
  }
  return map;
}

/**
 * RF06 CA1, CA2 & CA3 — Guarda el segundo exacto del video (last_position_seconds) o marca la lección como completada
 * exclusivamente en public.lesson_progress. Deja que el trigger PostgreSQL `trg_recalculate_progress`
 * recalcule `progress_percent` en public.enrollments y lee de vuelta el porcentaje oficial.
 */
export async function saveLessonProgress(params: {
  enrollmentId: string;
  courseId: string;
  lessonId: string;
  isCompleted?: boolean;
  lastPositionSeconds?: number;
  totalCourseLessonsCount: number;
}): Promise<{
  lessonProgress: LessonProgressRecord;
  updatedProgressPercent: number;
}> {
  const {
    enrollmentId,
    lessonId,
    isCompleted,
    lastPositionSeconds,
    totalCourseLessonsCount,
  } = params;

  const authUid = await requireSupabaseAuthUid();

  const { data: existing, error: selErr } = await supabase
    .from('lesson_progress')
    .select('*')
    .eq('enrollment_id', enrollmentId)
    .eq('lesson_id', lessonId)
    .maybeSingle();

  if (selErr) {
    logAndThrowSupabaseError('public.lesson_progress (SELECT)', selErr);
  }

  const nextCompleted =
    isCompleted !== undefined ? isCompleted : Boolean(existing?.is_completed);
  const nextPosition =
    lastPositionSeconds !== undefined
      ? Math.max(0, Math.floor(lastPositionSeconds))
      : Number(existing?.last_position_seconds ?? 0);
  const nowIso = new Date().toISOString();

  const { data: savedRow, error: upsertErr } = await supabase
    .from('lesson_progress')
    .upsert(
      {
        enrollment_id: enrollmentId,
        lesson_id: lessonId,
        is_completed: nextCompleted,
        last_position_seconds: nextPosition,
        completed_at: nextCompleted ? existing?.completed_at || nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: 'enrollment_id,lesson_id' }
    )
    .select('*')
    .single();

  if (upsertErr || !savedRow) {
    logAndThrowSupabaseError(
      'public.lesson_progress (UPSERT)',
      upsertErr || { message: 'No se pudo guardar el progreso de la lección.' }
    );
  }

  // Actualizar la última lección visitada y marca de actividad (el trigger trg_recalculate_progress actualiza progress_percent)
  const { data: updatedEnrollment, error: enrUpdateErr } = await supabase
    .from('enrollments')
    .update({
      last_lesson_id: lessonId,
      last_activity_at: nowIso,
    })
    .eq('id', enrollmentId)
    .select('progress_percent, student_id')
    .single();

  if (enrUpdateErr) {
    logAndThrowSupabaseError('public.enrollments (UPDATE last_lesson_id)', enrUpdateErr);
  }

  let authoritativePct = Number(updatedEnrollment?.progress_percent ?? 0);

  // Verificación de respaldo solo si el trigger aún no estuviera instalado en una instancia nueva
  if (nextCompleted && authoritativePct === 0 && totalCourseLessonsCount > 0) {
    const { count: completedCount } = await supabase
      .from('lesson_progress')
      .select('*', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId)
      .eq('is_completed', true);

    if (typeof completedCount === 'number' && completedCount > 0) {
      const computedPct = Math.min(
        100,
        Math.round((completedCount / Math.max(1, totalCourseLessonsCount)) * 100)
      );
      if (computedPct !== authoritativePct) {
        await supabase
          .from('enrollments')
          .update({
            progress_percent: computedPct,
            completed_at: computedPct >= 100 ? nowIso : null,
          })
          .eq('id', enrollmentId);
        authoritativePct = computedPct;
      }
    }
  }

  invalidateStudentLearningCache(authUid);

  return {
    lessonProgress: savedRow as LessonProgressRecord,
    updatedProgressPercent: authoritativePct,
  };
}

/**
 * RN02, RF02, RF12 — Activa el rol Docente y asigna las Áreas de Enseñanza seleccionadas
 * usando directamente los UUIDs reales de public.areas (sin remapeo) y el auth.uid() del JWT activo.
 */
export async function activateInstructorWithAreas(params: {
  userId?: string;
  areaIds: string[];
}): Promise<void> {
  const { areaIds } = params;
  if (!areaIds || areaIds.length === 0) {
    throw new Error('Debes seleccionar al menos un Área de Enseñanza.');
  }

  const authUid = await requireSupabaseAuthUid();

  const { error: rpcErr } = await supabase.rpc('enable_instructor_role_with_areas', {
    p_area_ids: areaIds,
  });

  if (rpcErr) {
    const { error: userErr } = await supabase
      .from('users')
      .update({ is_instructor: true, updated_at: new Date().toISOString() })
      .eq('id', authUid);

    if (userErr) {
      logAndThrowSupabaseError('public.users (activar rol docente)', userErr);
    }

    const { error: delErr } = await supabase
      .from('instructor_teaching_areas')
      .delete()
      .eq('instructor_id', authUid);

    if (delErr) {
      logAndThrowSupabaseError('public.instructor_teaching_areas (DELETE)', delErr);
    }

    const rows = areaIds.map((aid) => ({
      instructor_id: authUid,
      area_id: aid,
      assigned_at: new Date().toISOString(),
    }));
    const { error: insErr } = await supabase
      .from('instructor_teaching_areas')
      .insert(rows);

    if (insErr) {
      logAndThrowSupabaseError('public.instructor_teaching_areas (INSERT)', insErr);
    }
  }
}

/**
 * Obtiene las Áreas de Enseñanza declaradas por un docente (public.instructor_teaching_areas).
 */
export async function fetchInstructorTeachingAreas(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('instructor_teaching_areas')
    .select('area_id')
    .eq('instructor_id', userId);

  if (error) {
    console.error('[OpenLMS Supabase Error] instructor_teaching_areas (SELECT):', error);
    return [];
  }

  return (data || []).map((r: { area_id: string }) => r.area_id);
}

interface StudioSummaryRow {
  id: string;
  instructor_id: string;
  area_id: string;
  title: string;
  slug: string;
  description: string | null;
  thumbnail_url: string | null;
  thumbnail_archivo_id: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  area_name: string | null;
  area_slug: string | null;
  area_icon_name: string | null;
  sections_count: number | null;
  lessons_count: number | null;
  preview_lessons_count: number | null;
  total_duration_seconds: number | null;
  enrolled_count: number | null;
}

/**
 * RF08, RF14 — Obtiene los cursos (Borrador y Publicados) en Course Studio en 1 sola consulta ligera (< 150 ms)
 * mediante la RPC `public.get_instructor_studio_summary()`, SIN descargar secciones, lecciones ni reportes.
 */
export async function fetchStudioCoursesSummary(
  instructorId: string
): Promise<CourseRecord[]> {
  return dedupeInFlight(`studio-summary:${instructorId}`, async () => {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'get_instructor_studio_summary'
    );

    if (!rpcErr && Array.isArray(rpcData)) {
      const mapped: CourseRecord[] = (rpcData as StudioSummaryRow[]).map((row) => {
        const createdAt = String(row.created_at || new Date().toISOString());
        const updatedAt = String(row.updated_at || createdAt);
        return {
          id: row.id,
          instructor_id: row.instructor_id,
          area_id: row.area_id,
          title: row.title || 'Curso sin título',
          slug: row.slug || `curso-${row.id}`,
          description: row.description ?? null,
          thumbnail_url: row.thumbnail_url ?? null,
          thumbnail_archivo_id: row.thumbnail_archivo_id ?? null,
          is_published: Boolean(row.is_published),
          created_at: createdAt,
          updated_at: updatedAt,
          area: row.area_name
            ? {
                id: row.area_id,
                name: row.area_name,
                slug: row.area_slug || '',
                description: null,
                icon_name: row.area_icon_name || null,
              }
            : undefined,
          sections: [],
          sections_count: Number(row.sections_count ?? 0),
          lessons_count: Number(row.lessons_count ?? 0),
          free_preview_count: Number(row.preview_lessons_count ?? 0),
          total_duration_seconds: Number(row.total_duration_seconds ?? 0),
          enrolled_count: Number(row.enrolled_count ?? 0),
        };
      });
      setCachedStudioCourses(instructorId, mapped);
      return mapped;
    }

    if (rpcErr && rpcErr.code !== 'PGRST202' && rpcErr.code !== '42883') {
      logAndThrowSupabaseError('public.get_instructor_studio_summary (RPC)', rpcErr);
    }

    // Respaldo relacional ligero (CERO SELECT * sobre lessons) mientras se ejecuta el SQL
    const { data: rawCourses, error } = await supabase
      .from('courses')
      .select(
        'id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at'
      )
      .eq('instructor_id', instructorId)
      .order('created_at', { ascending: false });

    if (error) {
      logAndThrowSupabaseError('public.courses (SELECT Course Studio)', error);
    }

    const result = await enrichCoursesFromDb(
      (rawCourses || []) as Record<string, unknown>[],
      instructorId,
      false
    );
    setCachedStudioCourses(instructorId, result);
    return result;
  });
}

/**
 * Alias retrocompatible que garantiza carga 100% ligera en Course Studio.
 */
export async function fetchStudioCourses(instructorId: string): Promise<CourseRecord[]> {
  return fetchStudioCoursesSummary(instructorId);
}

/**
 * RF08 CA4 & RN03 — Crea o actualiza un curso en Course Studio usando el UUID real del área elegida.
 */
export async function saveCourseInStudio(params: {
  courseId?: string;
  instructorId?: string;
  areaId: string;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl?: string | null;
  thumbnailArchivoId?: string | null;
}): Promise<CourseRecord> {
  const {
    courseId,
    areaId,
    title,
    slug,
    description,
    thumbnailUrl,
    thumbnailArchivoId,
  } = params;

  const authUid = await requireSupabaseAuthUid();

  let validArchivoId: string | null = null;
  if (thumbnailArchivoId && thumbnailArchivoId.trim() && UUID_REGEX.test(thumbnailArchivoId.trim())) {
    const { data: arch } = await supabase
      .from('archivos')
      .select('id')
      .eq('id', thumbnailArchivoId.trim())
      .maybeSingle();
    if (arch?.id) {
      validArchivoId = arch.id;
    }
  }

  // Prohibir guardar Base64 gigante (> 50 KB) o blob: efímero dentro de public.courses.thumbnail_url
  let safeThumbnailUrl: string | null = thumbnailUrl ? thumbnailUrl.trim() : null;
  if (
    safeThumbnailUrl &&
    (safeThumbnailUrl.startsWith('blob:') ||
      (safeThumbnailUrl.startsWith('data:') && safeThumbnailUrl.length > 50 * 1024))
  ) {
    safeThumbnailUrl = validArchivoId ? `/descargar-archivo?id=${validArchivoId}` : null;
  }

  if (courseId) {
    const { data, error } = await supabase
      .from('courses')
      .update({
        area_id: areaId,
        title,
        slug,
        description,
        thumbnail_url: safeThumbnailUrl,
        thumbnail_archivo_id: validArchivoId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', courseId)
      .eq('instructor_id', authUid)
      .select(
        'id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at'
      )
      .single();

    if (error || !data) {
      logAndThrowSupabaseError(
        'public.courses (UPDATE)',
        error || { message: 'No se pudo actualizar el curso.' }
      );
    }
    invalidateCourseCache(courseId);
    const enriched = await enrichCoursesFromDb([data as Record<string, unknown>], authUid, true);
    return enriched[0];
  } else {
    const { data, error } = await supabase
      .from('courses')
      .insert({
        instructor_id: authUid,
        area_id: areaId,
        title,
        slug,
        description,
        thumbnail_url: safeThumbnailUrl,
        thumbnail_archivo_id: validArchivoId,
        is_published: false,
      })
      .select(
        'id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at'
      )
      .single();

    if (error || !data) {
      logAndThrowSupabaseError(
        'public.courses (INSERT)',
        error || { message: 'No se pudo crear el curso.' }
      );
    }
    invalidateCourseCache(data.id);
    const enriched = await enrichCoursesFromDb([data as Record<string, unknown>], authUid, true);
    return enriched[0];
  }
}

/**
 * Publica un curso (is_published = true).
 */
export async function publishCourseInStudio(courseId: string): Promise<void> {
  const authUid = await requireSupabaseAuthUid();
  const { error } = await supabase
    .from('courses')
    .update({ is_published: true, updated_at: new Date().toISOString() })
    .eq('id', courseId)
    .eq('instructor_id', authUid);

  if (error) {
    logAndThrowSupabaseError('public.courses (publicar)', error);
  }
  invalidateCourseCache(courseId);
}

/**
 * RF14 — Despublica un curso invocando la RPC `unpublish_course({ p_course_id })`.
 */
export async function unpublishCourseInStudio(courseId: string): Promise<void> {
  const authUid = await requireSupabaseAuthUid();
  const { error: rpcErr } = await supabase.rpc('unpublish_course', {
    p_course_id: courseId,
  });

  if (rpcErr) {
    const { error } = await supabase
      .from('courses')
      .update({ is_published: false, updated_at: new Date().toISOString() })
      .eq('id', courseId)
      .eq('instructor_id', authUid);
    if (error) {
      logAndThrowSupabaseError('public.courses (despublicar)', error);
    }
  }
  invalidateCourseCache(courseId);
}

/**
 * Elimina un curso y sus dependencias relacionales en cascada estricta (FK-safe).
 */
export async function deleteCourseInStudio(courseId: string): Promise<void> {
  const authUid = await requireSupabaseAuthUid();
  const { data: sections } = await supabase
    .from('sections')
    .select('id')
    .eq('course_id', courseId);
  const sectionIds = (sections || []).map((s) => s.id);

  let lessonIds: string[] = [];
  if (sectionIds.length > 0) {
    const { data: lessons } = await supabase
      .from('lessons')
      .select('id')
      .in('section_id', sectionIds);
    lessonIds = (lessons || []).map((l) => l.id);
  }

  const { data: enrollments } = await supabase
    .from('enrollments')
    .select('id')
    .eq('course_id', courseId);
  const enrollmentIds = (enrollments || []).map((e) => e.id);

  if (enrollmentIds.length > 0) {
    await supabase.from('lesson_progress').delete().in('enrollment_id', enrollmentIds);
  }
  if (lessonIds.length > 0) {
    await supabase.from('lesson_progress').delete().in('lesson_id', lessonIds);
    await supabase.from('lesson_images').delete().in('lesson_id', lessonIds);
  }

  await supabase.from('direct_messages').delete().eq('course_id', courseId);
  await supabase.from('course_favorites').delete().eq('course_id', courseId);
  await supabase.from('enrollments').delete().eq('course_id', courseId);

  if (sectionIds.length > 0) {
    await supabase.from('lessons').delete().in('section_id', sectionIds);
  }

  await supabase.from('sections').delete().eq('course_id', courseId);

  const { error } = await supabase
    .from('courses')
    .delete()
    .eq('id', courseId)
    .eq('instructor_id', authUid);
  if (error) {
    logAndThrowSupabaseError('public.courses (DELETE)', error);
  }

  invalidateCourseCache(courseId);
}

/**
 * Crea una sección dentro de un curso en Course Studio.
 */
export async function createSectionInStudio(params: {
  courseId: string;
  title: string;
  sortOrder: number;
}): Promise<SectionRecord> {
  await requireSupabaseAuthUid();
  const { data, error } = await supabase
    .from('sections')
    .insert({
      course_id: params.courseId,
      title: params.title,
      sort_order: params.sortOrder,
    })
    .select('*')
    .single();

  if (error || !data) {
    logAndThrowSupabaseError(
      'public.sections (INSERT)',
      error || { message: 'No se pudo crear la sección.' }
    );
  }
  invalidateCourseCache(params.courseId);
  return { ...(data as SectionRecord), lessons: [] };
}

/**
 * Actualiza el título y orden de una sección en Course Studio.
 */
export async function updateSectionInStudio(params: {
  sectionId: string;
  title: string;
  sortOrder?: number;
}): Promise<SectionRecord> {
  await requireSupabaseAuthUid();
  const updatePayload: Record<string, unknown> = {
    title: params.title,
  };
  if (typeof params.sortOrder === 'number') {
    updatePayload.sort_order = params.sortOrder;
  }

  const { data, error } = await supabase
    .from('sections')
    .update(updatePayload)
    .eq('id', params.sectionId)
    .select('*')
    .single();

  if (error || !data) {
    logAndThrowSupabaseError(
      'public.sections (UPDATE)',
      error || { message: 'No se pudo actualizar la sección.' }
    );
  }
  invalidateCourseCache();
  return data as SectionRecord;
}

/**
 * Elimina una sección y sus lecciones asociadas en Course Studio.
 */
export async function deleteSectionInStudio(sectionId: string): Promise<void> {
  await requireSupabaseAuthUid();
  const { data: lessons } = await supabase
    .from('lessons')
    .select('id')
    .eq('section_id', sectionId);
  const lessonIds = (lessons || []).map((l) => l.id);

  if (lessonIds.length > 0) {
    await supabase.from('lesson_progress').delete().in('lesson_id', lessonIds);
    await supabase.from('lesson_images').delete().in('lesson_id', lessonIds);
    await supabase.from('lessons').delete().in('id', lessonIds);
  }

  const { error } = await supabase.from('sections').delete().eq('id', sectionId);
  if (error) {
    logAndThrowSupabaseError('public.sections (DELETE)', error);
  }
  invalidateCourseCache();
}

/**
 * Elimina una lección individual en Course Studio.
 */
export async function deleteLessonInStudio(lessonId: string): Promise<void> {
  await requireSupabaseAuthUid();
  // Limpiar archivos físicos en Supabase Storage de los adjuntos de esta lección
  const { data: attRows } = await supabase
    .from('lesson_attachments')
    .select('storage_path')
    .eq('lesson_id', lessonId);
  const paths = (attRows || [])
    .map((r: { storage_path?: string | null }) => r.storage_path)
    .filter((p): p is string => typeof p === 'string' && p.length > 0);
  if (paths.length > 0) {
    await supabase.storage.from('course-media').remove(paths);
  }

  await supabase.from('lesson_progress').delete().eq('lesson_id', lessonId);
  await supabase.from('lesson_images').delete().eq('lesson_id', lessonId);

  const { error } = await supabase.from('lessons').delete().eq('id', lessonId);
  if (error) {
    logAndThrowSupabaseError('public.lessons (DELETE)', error);
  }
  invalidateLessonContentCache(lessonId);
  invalidateCourseCache();
}

/**
 * Crea o actualiza una lección polimórfica ('video' | 'presentation' | 'article') en Course Studio.
 */
export async function saveLessonInStudio(params: {
  lessonId?: string;
  sectionId: string;
  title: string;
  lessonType: 'video' | 'presentation' | 'article';
  contentUrl?: string | null;
  recursoArchivoId?: string | null;
  contentMarkdown?: string | null;
  imageUrls?: string[];
  durationSeconds: number;
  isFreePreview: boolean;
  sortOrder: number;
  binaryImageArchivoIds?: Array<{ archivoId: string; caption: string }>;
}): Promise<LessonRecord> {
  await requireSupabaseAuthUid();
  let validRecursoArchivoId: string | null = null;
  if (params.recursoArchivoId && UUID_REGEX.test(params.recursoArchivoId.trim())) {
    const { data: arch } = await supabase
      .from('archivos')
      .select('id')
      .eq('id', params.recursoArchivoId.trim())
      .maybeSingle();
    if (arch?.id) validRecursoArchivoId = arch.id;
  }

  const cleanContentUrl = (params.contentUrl || '').trim();
  if (cleanContentUrl.startsWith('data:')) {
    throw new Error(
      'No se permite almacenar videos ni archivos en formato Base64 (data:) dentro de PostgreSQL. Sube el archivo a Supabase Storage o pega un enlace HTTPS.'
    );
  }
  if (cleanContentUrl.startsWith('blob:')) {
    throw new Error(
      'La URL temporal blob: no puede guardarse en base de datos. Vuelve a subir el archivo al bucket course-media de Supabase Storage.'
    );
  }

  const cleanImageUrls = (params.imageUrls || []).filter(
    (u) =>
      typeof u === 'string' &&
      u.trim().length > 0 &&
      !u.startsWith('blob:') &&
      !(u.startsWith('data:') && u.length > 50 * 1024)
  );

  const payload = {
    section_id: params.sectionId,
    title: params.title.trim(),
    lesson_type: params.lessonType,
    content_url: cleanContentUrl || null,
    recurso_archivo_id: validRecursoArchivoId,
    content_markdown: params.contentMarkdown || null,
    image_urls: cleanImageUrls,
    duration_seconds: params.durationSeconds || 600,
    is_free_preview: params.isFreePreview,
    sort_order: params.sortOrder,
    updated_at: new Date().toISOString(),
  };

  let savedLesson: LessonRecord;
  if (params.lessonId) {
    const { data, error } = await supabase
      .from('lessons')
      .update(payload)
      .eq('id', params.lessonId)
      .select('*')
      .single();
    if (error || !data) {
      logAndThrowSupabaseError(
        'public.lessons (UPDATE)',
        error || { message: 'No se pudo actualizar la lección.' }
      );
    }
    savedLesson = data as LessonRecord;
  } else {
    const { data, error } = await supabase
      .from('lessons')
      .insert(payload)
      .select('*')
      .single();
    if (error || !data) {
      logAndThrowSupabaseError(
        'public.lessons (INSERT)',
        error || { message: 'No se pudo crear la lección.' }
      );
    }
    savedLesson = data as LessonRecord;
  }

  if (params.binaryImageArchivoIds && params.binaryImageArchivoIds.length > 0) {
    for (let i = 0; i < params.binaryImageArchivoIds.length; i++) {
      const img = params.binaryImageArchivoIds[i];
      if (img.archivoId && UUID_REGEX.test(img.archivoId)) {
        const { error: imgErr } = await supabase.from('lesson_images').upsert({
          lesson_id: savedLesson.id,
          archivo_id: img.archivoId,
          sort_order: i + 1,
          caption: img.caption || '',
        });
        if (imgErr) {
          console.error('[OpenLMS Supabase Error] lesson_images (UPSERT):', imgErr);
        }
      }
    }
  }

  const prevCached = getCachedLessonContent(savedLesson.id);
  setCachedLessonContent({
    ...savedLesson,
    attachments: prevCached?.attachments || [],
  });
  invalidateCourseCache();
  return savedLesson;
}

/**
 * RF09 — Activa o desactiva en tiempo real el switch `is_free_preview` de una lección.
 */
export async function toggleLessonFreePreview(
  lessonId: string,
  isFreePreview: boolean
): Promise<void> {
  await requireSupabaseAuthUid();
  const { error } = await supabase
    .from('lessons')
    .update({ is_free_preview: isFreePreview, updated_at: new Date().toISOString() })
    .eq('id', lessonId);

  if (error) {
    logAndThrowSupabaseError('public.lessons (toggle preview)', error);
  }
  invalidateLessonContentCache(lessonId);
  invalidateCourseCache();
}

/**
 * Obtiene todos los hilos de mensajería 1-a-1 válidos para el usuario autenticado
 * en 1 sola consulta ligera (< 200 ms) usando `public.get_user_message_threads()`.
 * Nunca devuelve hilos donde counterpart_id === auth.uid().
 */
export async function fetchUserMessageThreads(): Promise<MessageThreadRecord[]> {
  const authUid = await requireSupabaseAuthUid();

  return dedupeInFlight(`msg-threads:${authUid}`, async () => {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'get_user_message_threads'
    );

    if (!rpcErr && Array.isArray(rpcData)) {
      return (rpcData as MessageThreadRecord[]).filter(
        (t) => t.counterpart_id && t.counterpart_id !== authUid
      );
    }

    if (rpcErr && rpcErr.code !== 'PGRST202' && rpcErr.code !== '42883') {
      logAndThrowSupabaseError('public.get_user_message_threads (RPC)', rpcErr);
    }

    // Respaldo relacional multiusuario si aún no se ejecutó supabase_messaging_fix.sql
    const [myEnrollsRes, myOwnedCoursesRes, myMessagesRes, areasRes] = await Promise.all([
      supabase
        .from('enrollments')
        .select('course_id, enrolled_at')
        .eq('student_id', authUid),
      supabase
        .from('courses')
        .select('id, title, slug, area_id, instructor_id, created_at')
        .eq('instructor_id', authUid),
      supabase
        .from('direct_messages')
        .select('id, course_id, sender_id, receiver_id, message_text, is_read, sent_at')
        .or(`sender_id.eq.${authUid},receiver_id.eq.${authUid}`)
        .order('sent_at', { ascending: false })
        .limit(300),
      supabase.from('areas').select('id, name'),
    ]);

    const areaMap = new Map<string, string>(
      ((areasRes.data || []) as Array<{ id: string; name: string }>).map((a) => [
        a.id,
        a.name,
      ])
    );

    const enrolledCourseIds = Array.from(
      new Set((myEnrollsRes.data || []).map((e) => String(e.course_id)))
    );
    const ownedCourses = (myOwnedCoursesRes.data || []) as Array<{
      id: string;
      title: string;
      slug: string;
      area_id: string;
      instructor_id: string;
      created_at: string;
    }>;
    const ownedCourseIds = ownedCourses.map((c) => c.id);

    const [enrolledCoursesRes, studentsEnrollsRes] = await Promise.all([
      enrolledCourseIds.length > 0
        ? supabase
            .from('courses')
            .select('id, title, slug, area_id, instructor_id, created_at')
            .in('id', enrolledCourseIds)
        : Promise.resolve({ data: [] as typeof ownedCourses, error: null }),
      ownedCourseIds.length > 0
        ? supabase
            .from('enrollments')
            .select('course_id, student_id, enrolled_at')
            .in('course_id', ownedCourseIds)
        : Promise.resolve({
            data: [] as Array<{ course_id: string; student_id: string; enrolled_at: string }>,
            error: null,
          }),
    ]);

    const allMsgs = (myMessagesRes.data || []) as DirectMessageRecord[];
    const enrolledCourseMap = new Map(
      (enrolledCoursesRes.data || []).map((c) => [c.id, c])
    );
    const ownedCourseMap = new Map(ownedCourses.map((c) => [c.id, c]));

    type RawThreadSeed = {
      thread_role: MessageThreadRecord['thread_role'];
      course_id: string;
      course_title: string;
      course_slug: string;
      area_id: string;
      counterpart_id: string;
      sort_anchor_at: string;
    };

    const threadMap = new Map<string, RawThreadSeed>();

    // 1) Hilos como Estudiante -> Docente (solo cursos de OTROS docentes)
    for (const e of myEnrollsRes.data || []) {
      const c = enrolledCourseMap.get(String(e.course_id));
      if (!c || c.instructor_id === authUid) continue;
      const key = `student_to_instructor::${c.id}::${c.instructor_id}`;
      threadMap.set(key, {
        thread_role: 'student_to_instructor',
        course_id: c.id,
        course_title: c.title,
        course_slug: c.slug,
        area_id: c.area_id,
        counterpart_id: c.instructor_id,
        sort_anchor_at: e.enrolled_at || c.created_at,
      });
    }

    // 2) Hilos como Docente -> Estudiantes distintos (agrupados por course_id + student_id)
    for (const se of studentsEnrollsRes.data || []) {
      if (se.student_id === authUid) continue;
      const c = ownedCourseMap.get(String(se.course_id));
      if (!c) continue;
      const key = `instructor_to_student::${c.id}::${se.student_id}`;
      threadMap.set(key, {
        thread_role: 'instructor_to_student',
        course_id: c.id,
        course_title: c.title,
        course_slug: c.slug,
        area_id: c.area_id,
        counterpart_id: se.student_id,
        sort_anchor_at: se.enrolled_at || c.created_at,
      });
    }
    for (const m of allMsgs) {
      const c = ownedCourseMap.get(m.course_id);
      if (!c) continue;
      const counterpart = m.sender_id === authUid ? m.receiver_id : m.sender_id;
      if (!counterpart || counterpart === authUid) continue;
      const key = `instructor_to_student::${c.id}::${counterpart}`;
      if (!threadMap.has(key)) {
        threadMap.set(key, {
          thread_role: 'instructor_to_student',
          course_id: c.id,
          course_title: c.title,
          course_slug: c.slug,
          area_id: c.area_id,
          counterpart_id: counterpart,
          sort_anchor_at: m.sent_at,
        });
      }
    }

    const seeds = Array.from(threadMap.values());
    const counterpartIds = Array.from(new Set(seeds.map((s) => s.counterpart_id)));

    const [usersRes, profilesRes] = await Promise.all([
      counterpartIds.length > 0
        ? supabase.from('users').select('id, full_name, email').in('id', counterpartIds)
        : Promise.resolve({
            data: [] as Array<{ id: string; full_name: string | null; email: string | null }>,
            error: null,
          }),
      counterpartIds.length > 0
        ? supabase
            .from('social_profiles')
            .select('user_id, avatar_url, avatar_archivo_id')
            .in('user_id', counterpartIds)
        : Promise.resolve({
            data: [] as Array<{
              user_id: string;
              avatar_url: string | null;
              avatar_archivo_id: string | null;
            }>,
            error: null,
          }),
    ]);

    const userMap = new Map((usersRes.data || []).map((u) => [u.id, u]));
    const profMap = new Map((profilesRes.data || []).map((p) => [p.user_id, p]));

    const result: MessageThreadRecord[] = seeds.map((s) => {
      const u = userMap.get(s.counterpart_id);
      const p = profMap.get(s.counterpart_id);
      const pairMsgs = allMsgs.filter(
        (m) =>
          m.course_id === s.course_id &&
          ((m.sender_id === authUid && m.receiver_id === s.counterpart_id) ||
            (m.sender_id === s.counterpart_id && m.receiver_id === authUid))
      );
      const latest = pairMsgs[0] || null;
      const unread = pairMsgs.filter(
        (m) => m.sender_id === s.counterpart_id && m.receiver_id === authUid && !m.is_read
      ).length;

      const displayName =
        u?.full_name?.trim() ||
        (u?.email ? u.email.split('@')[0] : '') ||
        'Usuario';

      return {
        thread_role: s.thread_role,
        course_id: s.course_id,
        course_title: s.course_title,
        course_slug: s.course_slug,
        area_name: areaMap.get(s.area_id) || 'General',
        counterpart_id: s.counterpart_id,
        counterpart_name: displayName,
        counterpart_avatar_url: p?.avatar_url || null,
        counterpart_avatar_archivo_id: p?.avatar_archivo_id || null,
        last_message_text: latest?.message_text || null,
        last_message_at: latest?.sent_at || null,
        unread_count: unread,
      };
    });

    result.sort((a, b) => {
      const ta = new Date(a.last_message_at || 0).getTime();
      const tb = new Date(b.last_message_at || 0).getTime();
      return tb - ta;
    });

    return result;
  });
}

/**
 * Carga únicamente los últimos 50 mensajes de un par 1-a-1 específico (course_id, counterpart_id).
 */
export async function fetchDirectMessagesForThread(
  courseId: string,
  counterpartId: string,
  limit = 50
): Promise<DirectMessageRecord[]> {
  const authUid = await requireSupabaseAuthUid();
  if (!courseId || !counterpartId || counterpartId === authUid) {
    return [];
  }

  const { data, error } = await supabase
    .from('direct_messages')
    .select('id, course_id, sender_id, receiver_id, message_text, is_read, sent_at')
    .eq('course_id', courseId)
    .or(
      `and(sender_id.eq.${authUid},receiver_id.eq.${counterpartId}),and(sender_id.eq.${counterpartId},receiver_id.eq.${authUid})`
    )
    .order('sent_at', { ascending: false })
    .limit(limit);

  if (error) {
    logAndThrowSupabaseError('public.direct_messages (SELECT hilo 1-a-1)', error);
  }

  return ((data || []) as DirectMessageRecord[]).reverse();
}

/**
 * Marca como leídos únicamente los mensajes recibidos de una contraparte específica en un curso.
 */
export async function markThreadMessagesAsRead(
  courseId: string,
  counterpartId: string
): Promise<void> {
  const authUid = await requireSupabaseAuthUid();
  if (!courseId || !counterpartId || counterpartId === authUid) return;

  const { error } = await supabase
    .from('direct_messages')
    .update({ is_read: true })
    .eq('course_id', courseId)
    .eq('sender_id', counterpartId)
    .eq('receiver_id', authUid)
    .eq('is_read', false);

  if (error) {
    console.warn('[OpenLMS Messages] Error marcando mensajes como leídos:', error.message);
  }
}

/**
 * RN05 & RF07 — Envía un mensaje directo 1-a-1 en public.direct_messages,
 * prohibiendo auto-mensajes (sender_id === receiver_id) y validando matrícula activa en ambos sentidos.
 */
export async function sendCourseDirectMessage(params: {
  courseId: string;
  senderId?: string;
  receiverId: string;
  messageText: string;
}): Promise<DirectMessageRecord> {
  const { courseId, receiverId, messageText } = params;
  const authUid = await requireSupabaseAuthUid();

  if (!receiverId || receiverId === authUid) {
    throw new Error('No puedes enviarte mensajes directos a ti mismo.');
  }

  const course = await fetchCourseBySlugOrId(courseId, authUid);
  if (!course) {
    throw new Error('No se encontró el curso especificado.');
  }

  const isCourseInstructor = course.instructor_id === authUid;

  if (isCourseInstructor) {
    // Docente -> Estudiante: verificar que el destinatario esté matriculado en este curso
    const { data: studentEnrollment, error: enrErr } = await supabase
      .from('enrollments')
      .select('id')
      .eq('course_id', courseId)
      .eq('student_id', receiverId)
      .maybeSingle();

    if (enrErr) {
      logAndThrowSupabaseError('public.enrollments (verificación RN05 docente)', enrErr);
    }

    if (!studentEnrollment) {
      await logAccessAudit({
        userId: authUid,
        endpoint: `/api/v1/messages`,
        httpMethod: 'POST',
        httpStatus: 403,
        reason: 'RN05: Intento de envío de mensaje directo a usuario sin matrícula activa en el curso',
      });
      const err = new Error(
        '403 Forbidden: Solo puedes responder a estudiantes matriculados en este curso (RN05).'
      );
      (err as Error & { status?: number }).status = 403;
      throw err;
    }
  } else {
    // Estudiante -> Docente titular: verificar receptor y matrícula activa
    if (receiverId !== course.instructor_id) {
      const err = new Error(
        '403 Forbidden: Como estudiante solo puedes enviar mensajes directos al docente titular del curso (RN05).'
      );
      (err as Error & { status?: number }).status = 403;
      throw err;
    }

    const { data: enrollment, error: enrErr } = await supabase
      .from('enrollments')
      .select('id')
      .eq('course_id', courseId)
      .eq('student_id', authUid)
      .maybeSingle();

    if (enrErr) {
      logAndThrowSupabaseError('public.enrollments (verificación RN05)', enrErr);
    }

    if (!enrollment) {
      await logAccessAudit({
        userId: authUid,
        endpoint: `/api/v1/messages`,
        httpMethod: 'POST',
        httpStatus: 403,
        reason: 'RN05: Intento de envío de mensaje directo sin matrícula activa en el curso',
      });
      const err = new Error(
        '403 Forbidden: Solo los estudiantes matriculados en este curso pueden enviar mensajes directos al docente titular (RN05).'
      );
      (err as Error & { status?: number }).status = 403;
      throw err;
    }
  }

  const { data, error } = await supabase
    .from('direct_messages')
    .insert({
      course_id: courseId,
      sender_id: authUid,
      receiver_id: receiverId,
      message_text: messageText.trim(),
      is_read: false,
      sent_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error || !data) {
    logAndThrowSupabaseError(
      'public.direct_messages (INSERT)',
      error || { message: 'No se pudo enviar el mensaje directo.' }
    );
  }

  return data as DirectMessageRecord;
}

/* ============================================================================
 * MÓDULO DE ADMINISTRADOR GENERAL (RBAC ESTRICTO EN SUPABASE)
 * ============================================================================ */

/**
 * Obtiene los KPIs globales y distribución por área temática vía RPC protegida
 * `public.get_admin_dashboard_summary()`.
 */
export async function fetchAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('get_admin_dashboard_summary');
  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC get_admin_dashboard_summary',
      error || { message: 'No se pudo obtener el resumen administrativo.' }
    );
  }

  const raw = data as Record<string, unknown>;
  const rawBreakdown = Array.isArray(raw.areas_breakdown) ? raw.areas_breakdown : [];

  const areas_breakdown: AdminAreaBreakdownItem[] = rawBreakdown.map((item) => {
    const r = item as Record<string, unknown>;
    return {
      area_id: String(r.area_id || ''),
      area_name: String(r.area_name || 'General'),
      area_slug: String(r.area_slug || ''),
      courses_count: Number(r.courses_count ?? 0),
      published_courses_count: Number(r.published_courses_count ?? 0),
      enrollments_count: Number(r.enrollments_count ?? 0),
    };
  });

  return {
    total_users: Number(raw.total_users ?? 0),
    total_instructors: Number(raw.total_instructors ?? 0),
    total_students: Number(raw.total_students ?? 0),
    total_admins: Number(raw.total_admins ?? 0),
    suspended_users: Number(raw.suspended_users ?? 0),
    total_courses: Number(raw.total_courses ?? 0),
    published_courses: Number(raw.published_courses ?? 0),
    draft_courses: Number(raw.draft_courses ?? 0),
    total_enrollments: Number(raw.total_enrollments ?? 0),
    completed_enrollments: Number(raw.completed_enrollments ?? 0),
    total_areas: Number(raw.total_areas ?? 0),
    total_lessons: Number(raw.total_lessons ?? 0),
    total_attachments: Number(raw.total_attachments ?? 0),
    total_messages: Number(raw.total_messages ?? 0),
    areas_breakdown,
  };
}

/**
 * Obtiene el listado ligero de todos los usuarios para el Panel Administrativo.
 */
export async function fetchAdminUsers(): Promise<AdminUserItem[]> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('get_admin_users_list');
  if (error) {
    logAndThrowSupabaseError('RPC get_admin_users_list', error);
  }

  return ((data || []) as Record<string, unknown>[]).map((r) => {
    const suspendedUntil = r.suspended_until ? String(r.suspended_until) : null;
    const isSuspended =
      r.is_suspended !== undefined
        ? Boolean(r.is_suspended)
        : Boolean(suspendedUntil && new Date(suspendedUntil).getTime() > Date.now());
    return {
      id: String(r.id || ''),
      email: String(r.email || ''),
      full_name: String(r.full_name || 'Usuario OpenLMS'),
      auth_provider: String(r.auth_provider || 'local'),
      is_instructor: Boolean(r.is_instructor),
      is_admin: Boolean(r.is_admin),
      created_at: String(r.created_at || ''),
      updated_at: String(r.updated_at || r.created_at || ''),
      avatar_url: r.avatar_url ? String(r.avatar_url) : null,
      avatar_archivo_id: r.avatar_archivo_id ? String(r.avatar_archivo_id) : null,
      courses_created_count: Number(r.courses_created_count ?? 0),
      enrollments_count: Number(r.enrollments_count ?? 0),
      suspended_until: suspendedUntil,
      suspension_reason: r.suspension_reason ? String(r.suspension_reason) : null,
      suspended_at: r.suspended_at ? String(r.suspended_at) : null,
      is_suspended: isSuspended,
    };
  });
}

/**
 * Obtiene el listado ligero de todos los cursos (publicados y borradores) para moderación.
 */
export async function fetchAdminCourses(): Promise<AdminCourseItem[]> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('get_admin_courses_list');
  if (error) {
    logAndThrowSupabaseError('RPC get_admin_courses_list', error);
  }

  return ((data || []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id || ''),
    instructor_id: String(r.instructor_id || ''),
    instructor_name: String(r.instructor_name || 'Docente OpenLMS'),
    instructor_email: String(r.instructor_email || ''),
    area_id: String(r.area_id || ''),
    area_name: String(r.area_name || 'General'),
    area_slug: String(r.area_slug || ''),
    title: String(r.title || 'Curso sin título'),
    slug: String(r.slug || ''),
    thumbnail_url: r.thumbnail_url ? String(r.thumbnail_url) : null,
    thumbnail_archivo_id: r.thumbnail_archivo_id ? String(r.thumbnail_archivo_id) : null,
    is_published: Boolean(r.is_published),
    sections_count: Number(r.sections_count ?? 0),
    lessons_count: Number(r.lessons_count ?? 0),
    enrolled_count: Number(r.enrolled_count ?? 0),
    created_at: String(r.created_at || ''),
    updated_at: String(r.updated_at || r.created_at || ''),
  }));
}

/**
 * Actualiza los roles `is_instructor` e `is_admin` de un usuario vía RPC protegida.
 */
export async function adminUpdateUserRoles(params: {
  targetUserId: string;
  isInstructor: boolean;
  isAdmin: boolean;
}): Promise<{ id: string; is_instructor: boolean; is_admin: boolean }> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('admin_update_user_roles', {
    p_target_user_id: params.targetUserId,
    p_is_instructor: params.isInstructor,
    p_is_admin: params.isAdmin,
  });

  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC admin_update_user_roles',
      error || { message: 'No se pudieron actualizar los roles del usuario.' }
    );
  }

  const row = data as Record<string, unknown>;
  return {
    id: String(row.id || params.targetUserId),
    is_instructor: Boolean(row.is_instructor),
    is_admin: Boolean(row.is_admin),
  };
}

/**
 * Publica o despublica cualquier curso del catálogo por moderación administrativa.
 */
export async function adminToggleCoursePublish(
  courseId: string,
  isPublished: boolean
): Promise<{ id: string; is_published: boolean }> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('admin_toggle_course_publish', {
    p_course_id: courseId,
    p_is_published: isPublished,
  });

  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC admin_toggle_course_publish',
      error || { message: 'No se pudo actualizar el estado de publicación del curso.' }
    );
  }

  invalidateCourseCache(courseId);

  const row = data as Record<string, unknown>;
  return {
    id: String(row.id || courseId),
    is_published: Boolean(row.is_published),
  };
}

/**
 * Elimina un curso como administrador y limpia también sus objetos físicos
 * en el bucket `course-media` de Supabase Storage.
 */
export async function adminDeleteCourse(courseId: string): Promise<{
  deletedCourseId: string;
  removedStorageCount: number;
}> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('admin_delete_course', {
    p_course_id: courseId,
  });

  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC admin_delete_course',
      error || { message: 'No se pudo eliminar el curso.' }
    );
  }

  const payload = data as { deleted_course_id?: string; storage_paths?: unknown };
  const storagePaths = Array.isArray(payload.storage_paths)
    ? payload.storage_paths
        .map((p) => String(p || '').trim())
        .filter((p) => p.length > 0)
    : [];

  let removedStorageCount = 0;
  if (storagePaths.length > 0) {
    // Borrar en lotes de 50 archivos para evitar límites de URL/payload
    for (let i = 0; i < storagePaths.length; i += 50) {
      const batch = storagePaths.slice(i, i + 50);
      const { error: storageErr } = await supabase.storage
        .from('course-media')
        .remove(batch);
      if (storageErr) {
        console.warn(
          '[OpenLMS Admin Storage] No se pudieron limpiar algunos archivos en course-media:',
          storageErr.message
        );
      } else {
        removedStorageCount += batch.length;
      }
    }
  }

  invalidateCourseCache(courseId);

  return {
    deletedCourseId: String(payload.deleted_course_id || courseId),
    removedStorageCount,
  };
}

/**
 * Crea o actualiza un área temática en `public.areas` vía RPC administrativa.
 */
export async function adminUpsertArea(params: {
  id?: string | null;
  name: string;
  slug: string;
  description?: string | null;
  iconName?: string | null;
}): Promise<AreaRecord> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('admin_upsert_area', {
    p_id: params.id || null,
    p_name: params.name.trim(),
    p_slug: params.slug.trim().toLowerCase(),
    p_description: params.description?.trim() || null,
    p_icon_name: params.iconName?.trim() || 'BookOpen',
  });

  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC admin_upsert_area',
      error || { message: 'No se pudo guardar el área temática.' }
    );
  }

  invalidateAreasCache();
  invalidateCourseCache();

  const row = data as Record<string, unknown>;
  return {
    id: String(row.id || ''),
    name: String(row.name || params.name),
    slug: String(row.slug || params.slug),
    description: row.description ? String(row.description) : null,
    icon_name: row.icon_name ? String(row.icon_name) : null,
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

/**
 * Elimina un área temática sin cursos asociados vía RPC administrativa.
 */
export async function adminDeleteArea(areaId: string): Promise<void> {
  await requireSupabaseAuthUid();

  const { error } = await supabase.rpc('admin_delete_area', {
    p_area_id: areaId,
  });

  if (error) {
    logAndThrowSupabaseError('RPC admin_delete_area', error);
  }

  invalidateAreasCache();
  invalidateCourseCache();
}

/**
 * Suspende temporalmente a un usuario (estudiante o docente) con motivo y fecha exacta.
 */
export async function adminSuspendUser(
  targetUserId: string,
  suspendedUntilIso: string,
  reason: string
): Promise<{
  id: string;
  suspended_until: string;
  suspension_reason: string;
}> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('admin_suspend_user', {
    p_target_user_id: targetUserId,
    p_suspended_until: suspendedUntilIso,
    p_reason: reason.trim(),
  });

  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC admin_suspend_user',
      error || { message: 'No se pudo suspender la cuenta del usuario.' }
    );
  }

  const row = data as Record<string, unknown>;
  return {
    id: String(row.id || targetUserId),
    suspended_until: String(row.suspended_until || suspendedUntilIso),
    suspension_reason: String(row.suspension_reason || reason.trim()),
  };
}

/**
 * Levanta anticipadamente la suspensión temporal de un usuario.
 */
export async function adminUnsuspendUser(targetUserId: string): Promise<void> {
  await requireSupabaseAuthUid();

  const { error } = await supabase.rpc('admin_unsuspend_user', {
    p_target_user_id: targetUserId,
  });

  if (error) {
    logAndThrowSupabaseError('RPC admin_unsuspend_user', error);
  }
}

/**
 * Elimina permanentemente la cuenta de un usuario (estudiante o docente),
 * limpia los objetos físicos de sus cursos en `course-media` e invalida cachés.
 */
export async function adminDeleteUser(targetUserId: string): Promise<{
  deletedUserId: string;
  deletedEmail: string;
  deletedCoursesCount: number;
  removedStorageCount: number;
}> {
  await requireSupabaseAuthUid();

  const { data, error } = await supabase.rpc('admin_delete_user', {
    p_target_user_id: targetUserId,
  });

  if (error || !data) {
    logAndThrowSupabaseError(
      'RPC admin_delete_user',
      error || { message: 'No se pudo eliminar la cuenta del usuario.' }
    );
  }

  const payload = data as {
    deleted_user_id?: string;
    deleted_email?: string;
    deleted_courses_count?: number;
    storage_paths?: unknown;
  };

  const storagePaths = Array.isArray(payload.storage_paths)
    ? payload.storage_paths
        .map((p) => String(p || '').trim())
        .filter((p) => p.length > 0)
    : [];

  let removedStorageCount = 0;
  if (storagePaths.length > 0) {
    for (let i = 0; i < storagePaths.length; i += 50) {
      const batch = storagePaths.slice(i, i + 50);
      const { error: storageErr } = await supabase.storage
        .from('course-media')
        .remove(batch);
      if (storageErr) {
        console.warn(
          '[OpenLMS Admin Storage] No se pudieron limpiar algunos archivos del usuario en course-media:',
          storageErr.message
        );
      } else {
        removedStorageCount += batch.length;
      }
    }
  }

  invalidateCourseCache();

  return {
    deletedUserId: String(payload.deleted_user_id || targetUserId),
    deletedEmail: String(payload.deleted_email || ''),
    deletedCoursesCount: Number(payload.deleted_courses_count ?? 0),
    removedStorageCount,
  };
}

/* ============================================================================
 * SISTEMA GLOBAL DE EVALUACIONES Y CALIFICACIONES (DOCENTE Y ESTUDIANTE)
 * ============================================================================ */

/**
 * Consulta los estudiantes matriculados en un curso del docente junto con su
 * progreso actual, calificación final (0–100) y retroalimentación registrada.
 */
export async function fetchInstructorCourseGrades(
  courseId: string
): Promise<CourseStudentGradeItem[]> {
  await requireSupabaseAuthUid();
  if (!courseId) return [];

  const { data: enrolls, error: enrollsErr } = await supabase
    .from('enrollments')
    .select(
      'id, course_id, student_id, progress_percent, enrolled_at, last_activity_at, completed_at, final_score, grade_feedback, graded_by, graded_at'
    )
    .eq('course_id', courseId)
    .order('enrolled_at', { ascending: false });

  if (enrollsErr) {
    logAndThrowSupabaseError('public.enrollments (SELECT calificaciones docente)', enrollsErr);
  }

  const rows = (enrolls || []) as Array<Record<string, unknown>>;
  if (rows.length === 0) return [];

  const studentIds = Array.from(
    new Set(rows.map((r) => String(r.student_id || '')).filter(Boolean))
  );

  const [usersRes, profilesRes] = await Promise.all([
    studentIds.length > 0
      ? supabase.from('users').select('id, full_name, email').in('id', studentIds)
      : Promise.resolve({ data: [], error: null }),
    studentIds.length > 0
      ? supabase
          .from('social_profiles')
          .select('user_id, avatar_url, avatar_archivo_id')
          .in('user_id', studentIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const userMap = new Map<string, { full_name: string; email: string }>();
  for (const u of (usersRes.data || []) as Array<Record<string, unknown>>) {
    userMap.set(String(u.id), {
      full_name: String(u.full_name || 'Estudiante OpenLMS'),
      email: String(u.email || ''),
    });
  }

  const profileMap = new Map<
    string,
    { avatar_url: string | null; avatar_archivo_id: string | null }
  >();
  for (const p of (profilesRes.data || []) as Array<Record<string, unknown>>) {
    profileMap.set(String(p.user_id), {
      avatar_url: p.avatar_url ? String(p.avatar_url) : null,
      avatar_archivo_id: p.avatar_archivo_id ? String(p.avatar_archivo_id) : null,
    });
  }

  return rows.map((r) => {
    const sid = String(r.student_id || '');
    const u = userMap.get(sid);
    const p = profileMap.get(sid);
    return {
      enrollment_id: String(r.id || ''),
      course_id: String(r.course_id || courseId),
      student_id: sid,
      student_name: u?.full_name || 'Estudiante OpenLMS',
      student_email: u?.email || '',
      student_avatar_url: p?.avatar_url || null,
      student_avatar_archivo_id: p?.avatar_archivo_id || null,
      progress_percent: Number(r.progress_percent ?? 0),
      enrolled_at: String(r.enrolled_at || ''),
      last_activity_at: String(r.last_activity_at || r.enrolled_at || ''),
      completed_at: r.completed_at ? String(r.completed_at) : null,
      final_score:
        r.final_score !== null && r.final_score !== undefined
          ? Number(r.final_score)
          : null,
      grade_feedback: r.grade_feedback ? String(r.grade_feedback) : null,
      graded_by: r.graded_by ? String(r.graded_by) : null,
      graded_at: r.graded_at ? String(r.graded_at) : null,
    };
  });
}

/**
 * Asigna o actualiza la calificación (0–100) y retroalimentación de un estudiante
 * invocando la RPC protegida `public.instructor_grade_student`.
 */
export async function gradeStudentEnrollment(
  enrollmentId: string,
  finalScore: number,
  feedback: string
): Promise<{
  enrollment_id: string;
  final_score: number;
  grade_feedback: string | null;
  graded_at: string;
}> {
  const authUid = await requireSupabaseAuthUid();

  if (!enrollmentId) {
    throw new Error('Identificador de matrícula inválido.');
  }
  if (!Number.isFinite(finalScore) || finalScore < 0 || finalScore > 100) {
    throw new Error('La calificación debe ser un número entre 0 y 100.');
  }

  const normalizedScore = Math.round(finalScore * 100) / 100;
  const cleanFeedback = feedback.trim();

  const { data, error } = await supabase.rpc('instructor_grade_student', {
    p_enrollment_id: enrollmentId,
    p_final_score: normalizedScore,
    p_feedback: cleanFeedback || null,
  });

  if (error) {
    logAndThrowSupabaseError('RPC instructor_grade_student', error);
  }

  invalidateStudentLearningCache(authUid);

  const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    enrollment_id: String(row.id || row.enrollment_id || enrollmentId),
    final_score:
      row.final_score !== null && row.final_score !== undefined
        ? Number(row.final_score)
        : normalizedScore,
    grade_feedback:
      row.grade_feedback !== undefined
        ? row.grade_feedback
          ? String(row.grade_feedback)
          : null
        : cleanFeedback || null,
    graded_at: row.graded_at ? String(row.graded_at) : new Date().toISOString(),
  };
}
