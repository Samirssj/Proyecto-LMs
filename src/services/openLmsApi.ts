import { supabase, logAccessAudit } from '../lib/supabase';
import { OFFICIAL_AREAS_FALLBACK } from './seedCoursesData';
import {
  dedupeInFlight,
  setCachedAreas,
  setCachedPublishedCourses,
  setCachedCourse,
  setCachedStudentLearning,
  setCachedStudioCourses,
  updateCourseFavoriteInCache,
  invalidateStudentLearningCache,
  invalidateCourseCache,
} from './apiCache';
import type {
  AreaRecord,
  CourseRecord,
  DirectMessageRecord,
  EnrollmentRecord,
  LessonProgressRecord,
  LessonRecord,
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
    ? 'id, course_id, title, sort_order, created_at, lessons(*)'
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

/**
 * Obtiene un curso completo con sus secciones y lecciones bajo demanda (para CourseDetailPage y CoursePlayerPage).
 */
export async function fetchCourseBySlugOrId(
  slugOrId: string,
  currentUserId?: string | null
): Promise<CourseRecord | null> {
  return dedupeInFlight(`course:${slugOrId}:${currentUserId || 'anon'}`, async () => {
    const { data: bySlug, error: slugErr } = await supabase
      .from('courses')
      .select('*')
      .eq('slug', slugOrId)
      .maybeSingle();

    if (slugErr) {
      logAndThrowSupabaseError('public.courses (SELECT por slug)', slugErr);
    }

    let rawCourse = bySlug;
    if (!rawCourse && UUID_REGEX.test(slugOrId)) {
      const { data: byId, error: idErr } = await supabase
        .from('courses')
        .select('*')
        .eq('id', slugOrId)
        .maybeSingle();

      if (idErr) {
        logAndThrowSupabaseError('public.courses (SELECT por id)', idErr);
      }
      rawCourse = byId;
    }

    if (!rawCourse) return null;

    const enriched = await enrichCoursesFromDb(
      [rawCourse as Record<string, unknown>],
      currentUserId,
      true
    );
    const course = enriched[0] || null;
    if (!course) return null;

    const { data: rpcCount, error: rpcErr } = await supabase.rpc('count_enrolled', {
      p_course_id: course.id,
    });
    if (!rpcErr && typeof rpcCount === 'number' && rpcCount > (course.enrolled_count || 0)) {
      course.enrolled_count = rpcCount;
    }

    setCachedCourse(course);
    return course;
  });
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
  const course = await fetchCourseBySlugOrId(courseId, authUid);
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

    const enrollments: EnrollmentRecord[] = [];
    for (const e of (enrollsRes.data || []) as EnrollmentRecord[]) {
      let course = courseMap.get(e.course_id);
      if (!course) {
        course = (await fetchCourseBySlugOrId(e.course_id, studentId)) || undefined;
      }
      enrollments.push({
        ...e,
        progress_percent: Number(e.progress_percent ?? 0),
        course,
      });
    }

    const favIds = new Set<string>(
      ((favsRes.data || []) as Array<{ course_id: string }>).map((f) => f.course_id)
    );
    for (const e of enrollments) {
      if (e.is_favorite) favIds.add(e.course_id);
    }

    const favoriteCourses: CourseRecord[] = [];
    for (const cid of favIds) {
      let c = courseMap.get(cid);
      if (!c) {
        c = (await fetchCourseBySlugOrId(cid, studentId)) || undefined;
      }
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

/**
 * RF08, RF14 — Obtiene los cursos (Borrador y Publicados) en Course Studio directamente desde public.courses.
 */
export async function fetchStudioCourses(instructorId: string): Promise<CourseRecord[]> {
  return dedupeInFlight(`studio:${instructorId}`, async () => {
    const { data: rawCourses, error } = await supabase
      .from('courses')
      .select('*')
      .eq('instructor_id', instructorId)
      .order('created_at', { ascending: false });

    if (error) {
      logAndThrowSupabaseError('public.courses (SELECT Course Studio)', error);
    }

    const result = await enrichCoursesFromDb(
      (rawCourses || []) as Record<string, unknown>[],
      instructorId,
      true
    );
    setCachedStudioCourses(instructorId, result);
    return result;
  });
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

  if (courseId) {
    const { data, error } = await supabase
      .from('courses')
      .update({
        area_id: areaId,
        title,
        slug,
        description,
        thumbnail_url: thumbnailUrl ?? null,
        thumbnail_archivo_id: validArchivoId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', courseId)
      .eq('instructor_id', authUid)
      .select('*')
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
        thumbnail_url: thumbnailUrl ?? null,
        thumbnail_archivo_id: validArchivoId,
        is_published: false,
      })
      .select('*')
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
  await supabase.from('lesson_progress').delete().eq('lesson_id', lessonId);
  await supabase.from('lesson_images').delete().eq('lesson_id', lessonId);

  const { error } = await supabase.from('lessons').delete().eq('id', lessonId);
  if (error) {
    logAndThrowSupabaseError('public.lessons (DELETE)', error);
  }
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

  let cleanContentUrl = (params.contentUrl || '').trim();
  if (cleanContentUrl.startsWith('data:') && cleanContentUrl.length > 500) {
    const key = `vid_${crypto.randomUUID()}`;
    cleanContentUrl = `local://media/${key}`;
  }

  const payload = {
    section_id: params.sectionId,
    title: params.title.trim(),
    lesson_type: params.lessonType,
    content_url: cleanContentUrl || null,
    recurso_archivo_id: validRecursoArchivoId,
    content_markdown: params.contentMarkdown || null,
    image_urls: params.imageUrls || [],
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
  invalidateCourseCache();
}

/**
 * RN05 & RF07 — Envía un mensaje directo exclusivamente en public.direct_messages,
 * validando que el emisor esté matriculado en el curso o sea el docente titular.
 */
export async function sendCourseDirectMessage(params: {
  courseId: string;
  senderId?: string;
  receiverId: string;
  messageText: string;
}): Promise<DirectMessageRecord> {
  const { courseId, receiverId, messageText } = params;
  const authUid = await requireSupabaseAuthUid();

  const course = await fetchCourseBySlugOrId(courseId, authUid);
  const isCourseInstructor = course?.instructor_id === authUid;

  if (!isCourseInstructor) {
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
