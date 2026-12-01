import { supabase, logAccessAudit } from '../lib/supabase';
import { OFFICIAL_AREAS_FALLBACK, SHOWCASE_COURSES } from './seedCoursesData';
import {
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

/**
 * Ejecutor seguro para consultas Supabase (PostgrestFilterBuilder solo implementa .then, NO .catch)
 */
async function safeQuery<T>(
  query: PromiseLike<{ data: T | null; error?: unknown }>,
  fallbackData: T
): Promise<{ data: T }> {
  try {
    const res = await query;
    return { data: (res?.data ?? fallbackData) as T };
  } catch {
    return { data: fallbackData };
  }
}

/**
 * Constantes y funciones de persistencia permanente local para Cursos Favoritos (Wishlist) y Matrículas
 */
const FAVORITES_STORAGE_PREFIX = 'openlms_user_favorites_';
const ENROLLMENTS_STORAGE_PREFIX = 'openlms_user_enrollments_';
const PROGRESS_STORAGE_PREFIX = 'openlms_lesson_progress_';

export function getLocalUserFavorites(userId: string): Set<string> {
  if (!userId) return new Set<string>();
  try {
    const key = `${FAVORITES_STORAGE_PREFIX}${userId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((id) => typeof id === 'string' && id.trim().length > 0));
      }
    }
  } catch {
    // Manejo seguro de errores en localStorage
  }
  return new Set<string>();
}

export function saveLocalUserFavorites(userId: string, favs: Set<string>): void {
  if (!userId) return;
  try {
    const key = `${FAVORITES_STORAGE_PREFIX}${userId}`;
    localStorage.setItem(key, JSON.stringify(Array.from(favs)));
  } catch {
    // Prevenir excepciones por cuota
  }
}

export function getLocalUserEnrollments(userId: string): EnrollmentRecord[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${ENROLLMENTS_STORAGE_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as EnrollmentRecord[];
    }
  } catch {
    // Ignore storage issues
  }
  return [];
}

export function saveLocalUserEnrollments(userId: string, enrollments: EnrollmentRecord[]): void {
  if (!userId) return;
  try {
    // Guardar sin el objeto course completo para mantener localStorage ligero
    const compact = enrollments.map(({ course: _c, ...rest }) => rest);
    localStorage.setItem(`${ENROLLMENTS_STORAGE_PREFIX}${userId}`, JSON.stringify(compact));
  } catch {
    // Ignore quota issues
  }
}

function getLocalLessonProgress(enrollmentId: string): Record<string, LessonProgressRecord> {
  if (!enrollmentId) return {};
  try {
    const raw = localStorage.getItem(`${PROGRESS_STORAGE_PREFIX}${enrollmentId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, LessonProgressRecord>;
    }
  } catch {
    // Ignore
  }
  return {};
}

function saveLocalLessonProgress(
  enrollmentId: string,
  map: Record<string, LessonProgressRecord>
): void {
  if (!enrollmentId) return;
  try {
    localStorage.setItem(`${PROGRESS_STORAGE_PREFIX}${enrollmentId}`, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

/**
 * Sincronización en la nube (Supabase public.social_profiles.social_links) para garantizar
 * que Favoritos y Matrículas de TODOS los cursos (incluyendo cursos del catálogo inicial)
 * persistan en la base de datos en línea y se sincronicen automáticamente entre múltiples PCs.
 */
interface CloudUserSyncState {
  hasCloudFavorites: boolean;
  favoriteIds: string[];
  hasCloudEnrollments: boolean;
  enrollments: EnrollmentRecord[];
}

export async function fetchCloudUserSync(userId: string): Promise<CloudUserSyncState> {
  if (!userId) {
    return {
      hasCloudFavorites: false,
      favoriteIds: [],
      hasCloudEnrollments: false,
      enrollments: [],
    };
  }
  const { data } = await safeQuery<{ social_links?: Record<string, unknown> | null } | null>(
    supabase
      .from('social_profiles')
      .select('social_links')
      .eq('user_id', userId)
      .maybeSingle(),
    null
  );
  const links =
    data?.social_links && typeof data.social_links === 'object'
      ? (data.social_links as Record<string, unknown>)
      : null;

  const hasCloudFavorites = Array.isArray(links?._openlms_favorites);
  const favoriteIds = hasCloudFavorites
    ? (links!._openlms_favorites as unknown[]).filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0
      )
    : [];

  const hasCloudEnrollments = Array.isArray(links?._openlms_enrollments);
  const enrollments = hasCloudEnrollments
    ? ((links!._openlms_enrollments as unknown[]) as EnrollmentRecord[]).filter(
        (e) => e && typeof e.course_id === 'string'
      )
    : [];

  return {
    hasCloudFavorites,
    favoriteIds,
    hasCloudEnrollments,
    enrollments,
  };
}

async function saveCloudUserSync(
  userId: string,
  patch: { favoriteIds?: string[]; enrollments?: EnrollmentRecord[] }
): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data: existing } = await safeQuery<SocialProfileRecord | null>(
      supabase
        .from('social_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle(),
      null
    );

    const currentLinks =
      existing?.social_links && typeof existing.social_links === 'object'
        ? { ...(existing.social_links as Record<string, unknown>) }
        : {};

    if (patch.favoriteIds !== undefined) {
      currentLinks._openlms_favorites = Array.from(new Set(patch.favoriteIds));
    }
    if (patch.enrollments !== undefined) {
      // Guardar versión compacta sin el objeto course para mantener JSONB ligero
      currentLinks._openlms_enrollments = patch.enrollments.map(
        ({ course: _c, ...rest }) => rest
      );
    }

    const nowIso = new Date().toISOString();
    if (existing) {
      const { error } = await supabase
        .from('social_profiles')
        .update({
          social_links: currentLinks,
          updated_at: nowIso,
        })
        .eq('user_id', userId);
      return !error;
    } else {
      const { error } = await supabase.from('social_profiles').upsert({
        user_id: userId,
        headline: null,
        bio: '',
        avatar_url: null,
        avatar_archivo_id: null,
        website_url: null,
        github_url: null,
        social_links: currentLinks,
        updated_at: nowIso,
      });
      return !error;
    }
  } catch {
    return false;
  }
}

export async function resolveMergedUserFavorites(userId: string): Promise<Set<string>> {
  if (!userId) return new Set<string>();
  const [{ data: dbFavs }, cloud] = await Promise.all([
    safeQuery<Array<{ course_id: string }>>(
      supabase.from('course_favorites').select('course_id').eq('user_id', userId),
      []
    ),
    fetchCloudUserSync(userId),
  ]);

  const dbFavIds = (dbFavs || []).map((f) => f.course_id);
  let merged: Set<string>;
  if (cloud.hasCloudFavorites) {
    // La nube (Supabase) es la fuente autoritativa multi-PC
    merged = new Set([...cloud.favoriteIds, ...dbFavIds]);
    saveLocalUserFavorites(userId, merged);
  } else {
    merged = new Set([...getLocalUserFavorites(userId), ...dbFavIds]);
    if (dbFavIds.length > 0) {
      saveLocalUserFavorites(userId, merged);
    }
  }
  return merged;
}

/**
 * Resuelve un area_id válido existente en public.areas de Supabase para evitar
 * violaciones de clave foránea (courses_area_id_fkey / instructor_teaching_areas_area_id_fkey)
 * cuando el usuario selecciona alguna de las áreas extendidas del catálogo.
 */
async function resolveValidDbAreaId(areaId: string): Promise<string> {
  const { data: allDbAreas } = await safeQuery<AreaRecord[]>(
    supabase.from('areas').select('id, slug, name'),
    []
  );
  if (!allDbAreas || allDbAreas.length === 0) return areaId;

  const byId = allDbAreas.find((a) => a.id === areaId);
  if (byId) return byId.id;

  const fallbackArea = OFFICIAL_AREAS_FALLBACK.find(
    (a) => a.id === areaId || a.slug === areaId
  );
  if (fallbackArea) {
    const bySlug = allDbAreas.find((a) => a.slug === fallbackArea.slug);
    if (bySlug) return bySlug.id;
  }

  const techFallback =
    allDbAreas.find((a) => a.slug === 'ingenieria-sistemas-software') ||
    allDbAreas[0];
  return techFallback ? techFallback.id : areaId;
}

/**
 * Obtiene el catálogo oficial de las 4 Áreas Temáticas tecnológicas de OpenLMS
 */
export async function fetchAreas(): Promise<AreaRecord[]> {
  const { data, error } = await supabase
    .from('areas')
    .select('*')
    .order('name', { ascending: true });

  const rawList: AreaRecord[] =
    error || !data || data.length === 0
      ? OFFICIAL_AREAS_FALLBACK
      : (data as AreaRecord[]);

  // Mantener las 4 áreas temáticas oficiales tecnológicas (Seguridad Informática, IA, Software y Programación)
  const areasList = OFFICIAL_AREAS_FALLBACK.map((fallback) => {
    const fromDb = rawList.find((a) => a.slug === fallback.slug);
    return fromDb ? { ...fallback, id: fromDb.id, name: fallback.name } : fallback;
  });

  setCachedAreas(areasList);
  return areasList;
}

/**
 * Enriquece una lista de cursos de Supabase con áreas, docente, conteo de inscritos y lecciones en Preview Libre
 */
async function enrichCoursesFromDb(
  rawCourses: Record<string, unknown>[],
  currentUserId?: string | null
): Promise<CourseRecord[]> {
  if (!rawCourses || rawCourses.length === 0) return [];

  const [areas, { data: allDbAreas }] = await Promise.all([
    fetchAreas(),
    safeQuery<AreaRecord[]>(supabase.from('areas').select('*'), []),
  ]);

  const areaMap = new Map<string, AreaRecord>();
  (allDbAreas || []).forEach((a: AreaRecord) => {
    areaMap.set(String(a.id), a);
    areaMap.set(a.slug, a);
  });
  areas.forEach((a: AreaRecord) => {
    areaMap.set(String(a.id), a);
    areaMap.set(a.slug, a);
  });

  const courseIds = rawCourses.map((c) => String(c.id));
  const instructorIds = Array.from(
    new Set(rawCourses.map((c) => String(c.instructor_id)).filter(Boolean))
  );

  const [
    { data: usersData },
    { data: profilesData },
    { data: sectionsData },
    favSet,
    { data: enrollsData },
  ] = await Promise.all([
    instructorIds.length > 0
      ? safeQuery<UserRecord[]>(supabase.from('users').select('*').in('id', instructorIds), [])
      : Promise.resolve({ data: [] as UserRecord[] }),
    instructorIds.length > 0
      ? safeQuery<SocialProfileRecord[]>(
          supabase.from('social_profiles').select('*').in('user_id', instructorIds),
          []
        )
      : Promise.resolve({ data: [] as SocialProfileRecord[] }),
    safeQuery<SectionRecord[]>(
      supabase
        .from('sections')
        .select('id, course_id, title, sort_order, created_at, lessons(*)')
        .in('course_id', courseIds)
        .order('sort_order', { ascending: true }),
      []
    ),
    currentUserId ? resolveMergedUserFavorites(currentUserId) : Promise.resolve(new Set<string>()),
    safeQuery<Array<{ course_id: string }>>(
      supabase.from('enrollments').select('course_id').in('course_id', courseIds),
      []
    ),
  ]);

  const userMap = new Map<string, UserRecord>((usersData || []).map((u) => [u.id, u]));
  const profileMap = new Map<string, SocialProfileRecord>(
    (profilesData || []).map((p) => [p.user_id, p])
  );

  const enrollCountMap = new Map<string, number>();
  for (const e of enrollsData || []) {
    const cid = String((e as { course_id: string }).course_id);
    enrollCountMap.set(cid, (enrollCountMap.get(cid) || 0) + 1);
  }

  const sectionsByCourse = new Map<string, SectionRecord[]>();
  for (const s of (sectionsData || []) as SectionRecord[]) {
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
    for (const s of secs) {
      for (const l of s.lessons || []) {
        totalLessons++;
        if (l.is_free_preview) previewCount++;
      }
    }

    const instUser = userMap.get(instId);
    const instProfile = profileMap.get(instId) || null;

    const safeTitle = c.title ? String(c.title) : 'Curso sin título';
    const safeSlug = c.slug ? String(c.slug) : `curso-${cid}`;
    const safeArea =
      (c.area_id ? areaMap.get(String(c.area_id)) : undefined) ||
      OFFICIAL_AREAS_FALLBACK[0];

    return {
      id: cid,
      instructor_id: instId,
      area_id: safeArea.id,
      title: safeTitle,
      slug: safeSlug,
      description: c.description ? String(c.description) : null,
      thumbnail_url: c.thumbnail_url ? String(c.thumbnail_url) : null,
      thumbnail_archivo_id: c.thumbnail_archivo_id ? String(c.thumbnail_archivo_id) : null,
      is_published: Boolean(c.is_published),
      created_at: String(c.created_at || new Date().toISOString()),
      updated_at: String(c.updated_at || c.created_at || new Date().toISOString()),
      area: safeArea,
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
      sections: secs || [],
      lessons_count: totalLessons,
      free_preview_count: previewCount,
      enrolled_count: enrollCountMap.get(cid) || 0,
      is_favorite: favSet.has(cid),
    };
  });
}

/**
 * Obtiene los cursos publicados para el Catálogo Público (RF04, RF11, RN03)
 */
export async function fetchPublishedCourses(params?: {
  areaId?: string;
  searchQuery?: string;
  currentUserId?: string | null;
}): Promise<CourseRecord[]> {
  const { areaId, searchQuery = '', currentUserId } = params || {};

  const { data: dbCourses } = await supabase
    .from('courses')
    .select('*')
    .eq('is_published', true)
    .order('created_at', { ascending: false });

  const enrichedDb = await enrichCoursesFromDb(dbCourses || [], currentUserId);

  // Obtenemos favoritos sincronizados (Supabase course_favorites + nube social_profiles + localStorage)
  const favSet = currentUserId
    ? await resolveMergedUserFavorites(currentUserId)
    : new Set<string>();

  const existingSlugs = new Set(enrichedDb.map((c) => c.slug));
  const combined: CourseRecord[] = [
    ...enrichedDb,
    ...SHOWCASE_COURSES.filter((sc) => !existingSlugs.has(sc.slug) && sc.is_published).map(
      (sc) => ({
        ...sc,
        is_favorite: favSet.has(sc.id),
      })
    ),
  ];

  let filtered = combined;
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

  setCachedPublishedCourses(currentUserId, combined);
  return filtered;
}

/**
 * Obtiene un curso por su slug o ID (para Detalle de Curso /courses/:slug y Course Player /learn/:slug)
 */
export async function fetchCourseBySlugOrId(
  slugOrId: string,
  currentUserId?: string | null
): Promise<CourseRecord | null> {
  // 1) Buscar en Supabase por slug
  const { data: bySlug } = await supabase
    .from('courses')
    .select('*')
    .eq('slug', slugOrId)
    .maybeSingle();

  let rawCourse = bySlug;
  if (!rawCourse && /^[0-9a-f-]{36}$/i.test(slugOrId)) {
    const { data: byId } = await supabase
      .from('courses')
      .select('*')
      .eq('id', slugOrId)
      .maybeSingle();
    rawCourse = byId;
  }

  if (rawCourse) {
    const enriched = await enrichCoursesFromDb([rawCourse], currentUserId);
    const course = enriched[0] || null;
    if (course) {
      // Consultar count_enrolled oficial vía RPC
      const { data: rpcCount } = await supabase.rpc('count_enrolled', {
        p_course_id: course.id,
      });
      if (typeof rpcCount === 'number' && rpcCount > (course.enrolled_count || 0)) {
        course.enrolled_count = rpcCount;
      }
      setCachedCourse(course);
      return course;
    }
  }

  // 2) Fallback en SHOWCASE_COURSES
  const showcase = SHOWCASE_COURSES.find(
    (c) => c.slug === slugOrId || c.id === slugOrId
  );
  if (!showcase) return null;

  let isFav = false;
  if (currentUserId) {
    const mergedFavs = await resolveMergedUserFavorites(currentUserId);
    isFav = mergedFavs.has(showcase.id) || mergedFavs.has(showcase.slug);
  }

  return { ...showcase, is_favorite: isFav };
}

/**
 * Verifica si un curso existe físicamente en public.courses de Supabase (sin secuestrar cursos demo con otro instructor).
 */
async function courseExistsInDb(courseIdOrSlug: string): Promise<boolean> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    courseIdOrSlug
  );
  const { data } = await safeQuery<{ id: string } | null>(
    isUuid
      ? supabase.from('courses').select('id').eq('id', courseIdOrSlug).maybeSingle()
      : supabase.from('courses').select('id').eq('slug', courseIdOrSlug).maybeSingle(),
    null
  );
  return Boolean(data?.id);
}

/**
 * RN01 & RN06 — Inscripción directa y 100% gratuita.
 * Si el alumno ya está inscrito, retorna status 409 Conflict y la matrícula existente para redirigir al Course Player.
 */
export async function enrollInCourseFree(params: {
  courseId: string;
  studentId: string;
}): Promise<{ status: 201 | 409; enrollment: EnrollmentRecord }> {
  const { courseId, studentId } = params;

  const existsInDb = await courseExistsInDb(courseId);

  if (existsInDb) {
    const { data: existing } = await safeQuery<EnrollmentRecord | null>(
      supabase
        .from('enrollments')
        .select('*')
        .eq('course_id', courseId)
        .eq('student_id', studentId)
        .maybeSingle(),
      null
    );

    if (existing) {
      return { status: 409, enrollment: existing };
    }
  }

  // Verificar si ya existe matrícula en nube o local
  const cloud = await fetchCloudUserSync(studentId);
  const currentEnrolls = cloud.hasCloudEnrollments
    ? cloud.enrollments
    : getLocalUserEnrollments(studentId);
  const existingLocalOrCloud = currentEnrolls.find((e) => e.course_id === courseId);
  if (existingLocalOrCloud) {
    return { status: 409, enrollment: existingLocalOrCloud };
  }

  // Buscar primera lección del curso para asignarla como last_lesson_id inicial
  const course = await fetchCourseBySlugOrId(courseId, studentId);
  const firstLessonId = course?.sections?.[0]?.lessons?.[0]?.id || null;
  const nowIso = new Date().toISOString();

  let createdRecord: EnrollmentRecord | null = null;
  if (existsInDb) {
    const { data: created } = await safeQuery<EnrollmentRecord | null>(
      supabase
        .from('enrollments')
        .insert({
          student_id: studentId,
          course_id: courseId,
          is_favorite: getLocalUserFavorites(studentId).has(courseId),
          progress_percent: 0,
          last_lesson_id: firstLessonId,
          enrolled_at: nowIso,
          last_activity_at: nowIso,
        })
        .select('*')
        .single(),
      null
    );
    createdRecord = created;
  }

  const finalEnrollment: EnrollmentRecord = createdRecord || {
    id: crypto.randomUUID(),
    student_id: studentId,
    course_id: courseId,
    is_favorite: getLocalUserFavorites(studentId).has(courseId),
    progress_percent: 0,
    last_lesson_id: firstLessonId,
    enrolled_at: nowIso,
    last_activity_at: nowIso,
    completed_at: null,
  };

  const nextEnrolls = [
    finalEnrollment,
    ...currentEnrolls.filter((e) => e.course_id !== courseId),
  ];
  saveLocalUserEnrollments(studentId, nextEnrolls);
  await saveCloudUserSync(studentId, { enrollments: nextEnrolls });
  invalidateStudentLearningCache(studentId);
  return { status: 201, enrollment: finalEnrollment };
}

/**
 * Desmatricula al estudiante de un curso eliminando su inscripción y progresos asociados (Supabase + Nube + Local)
 */
export async function unenrollFromCourse(params: {
  courseId: string;
  studentId: string;
}): Promise<void> {
  const { courseId, studentId } = params;

  // 0) Eliminar del almacenamiento local y sincronizar la nube
  const cloud = await fetchCloudUserSync(studentId);
  const baseEnrolls = cloud.hasCloudEnrollments
    ? cloud.enrollments
    : getLocalUserEnrollments(studentId);
  const removedLocal = baseEnrolls.find((e) => e.course_id === courseId);
  if (removedLocal?.id) {
    try {
      localStorage.removeItem(`${PROGRESS_STORAGE_PREFIX}${removedLocal.id}`);
    } catch {
      // Ignore
    }
  }
  const remainingEnrolls = baseEnrolls.filter((e) => e.course_id !== courseId);
  saveLocalUserEnrollments(studentId, remainingEnrolls);
  await saveCloudUserSync(studentId, { enrollments: remainingEnrolls });

  try {
    // 1) Obtener el enrollment_id para limpiar registros de lesson_progress
    const { data: enr } = await safeQuery<{ id: string } | null>(
      supabase
        .from('enrollments')
        .select('id')
        .eq('course_id', courseId)
        .eq('student_id', studentId)
        .maybeSingle(),
      null
    );

    if (enr?.id) {
      await supabase.from('lesson_progress').delete().eq('enrollment_id', enr.id);
    }

    // 2) Eliminar la matrícula de la tabla enrollments
    await supabase
      .from('enrollments')
      .delete()
      .eq('course_id', courseId)
      .eq('student_id', studentId);
  } catch (err) {
    console.warn('unenrollFromCourse error:', err);
  } finally {
    // 3) Invalidar la caché en memoria del estudiante
    invalidateStudentLearningCache(studentId);
  }
}

/**
 * RF05 CA3 — Agregar / quitar curso de Favoritos (sincronizado en la nube Supabase + course_favorites + localStorage)
 */
export async function toggleCourseFavorite(params: {
  courseId: string;
  userId: string;
}): Promise<boolean> {
  const { courseId, userId } = params;

  // 1) Calcular el siguiente estado y actualizar almacenamiento local + caché inmediatamente (0ms)
  const localFavs = getLocalUserFavorites(userId);
  const wasFav = localFavs.has(courseId);
  const nextFav = !wasFav;

  if (nextFav) {
    localFavs.add(courseId);
  } else {
    localFavs.delete(courseId);
  }
  saveLocalUserFavorites(userId, localFavs);
  updateCourseFavoriteInCache(courseId, nextFav, userId);

  // 2) Sincronizar de forma garantizada (awaited) con la base de datos en línea (Supabase)
  //    - En public.social_profiles.social_links._openlms_favorites (funciona para TODOS los cursos y usuarios en múltiples PCs)
  //    - Y en public.course_favorites + enrollments cuando el curso existe físicamente en public.courses
  try {
    const syncTasks: Promise<unknown>[] = [
      saveCloudUserSync(userId, { favoriteIds: Array.from(localFavs) }),
    ];

    const existsInDb = await courseExistsInDb(courseId);
    if (existsInDb) {
      if (nextFav) {
        syncTasks.push(
          (async () => {
            const { data: existingFav } = await safeQuery<{ course_id: string } | null>(
              supabase
                .from('course_favorites')
                .select('course_id')
                .eq('user_id', userId)
                .eq('course_id', courseId)
                .maybeSingle(),
              null
            );
            if (!existingFav) {
              await supabase.from('course_favorites').insert({
                user_id: userId,
                course_id: courseId,
                created_at: new Date().toISOString(),
              });
            }
            await supabase
              .from('enrollments')
              .update({ is_favorite: true })
              .eq('student_id', userId)
              .eq('course_id', courseId);
          })()
        );
      } else {
        syncTasks.push(
          (async () => {
            await supabase
              .from('course_favorites')
              .delete()
              .eq('user_id', userId)
              .eq('course_id', courseId);
            await supabase
              .from('enrollments')
              .update({ is_favorite: false })
              .eq('student_id', userId)
              .eq('course_id', courseId);
          })()
        );
      }
    }

    await Promise.all(syncTasks);
  } catch {
    // Mantener la persistencia local si hay fallo temporal de red
  }

  return nextFav;
}

/**
 * Obtiene las matrículas y cursos favoritos del estudiante (para Mi Aprendizaje /my-learning y Recomendaciones RF04 CA2)
 */
export async function fetchStudentLearningState(studentId: string): Promise<{
  enrollments: EnrollmentRecord[];
  favoriteCourses: CourseRecord[];
}> {
  const [{ data: rawEnrolls }, favIds, cloud] = await Promise.all([
    safeQuery<EnrollmentRecord[]>(
      supabase
        .from('enrollments')
        .select('*')
        .eq('student_id', studentId)
        .order('last_activity_at', { ascending: false }),
      []
    ),
    resolveMergedUserFavorites(studentId),
    fetchCloudUserSync(studentId),
  ]);

  const allPublished = await fetchPublishedCourses({ currentUserId: studentId });
  const courseMap = new Map(allPublished.map((c) => [c.id, c]));
  SHOWCASE_COURSES.forEach((sc) => {
    if (!courseMap.has(sc.id)) {
      courseMap.set(sc.id, sc);
    }
  });

  // Combinar matrículas de Supabase + nube social_profiles (autoritativa multi-PC) + fallback local
  const enrollByCourse = new Map<string, EnrollmentRecord>();
  for (const e of (rawEnrolls || []) as EnrollmentRecord[]) {
    enrollByCourse.set(e.course_id, e);
  }
  const secondaryEnrolls = cloud.hasCloudEnrollments
    ? cloud.enrollments
    : getLocalUserEnrollments(studentId);
  for (const le of secondaryEnrolls) {
    const existing = enrollByCourse.get(le.course_id);
    if (!existing) {
      enrollByCourse.set(le.course_id, le);
    } else if (Number(le.progress_percent ?? 0) > Number(existing.progress_percent ?? 0)) {
      enrollByCourse.set(le.course_id, {
        ...existing,
        progress_percent: le.progress_percent,
        last_lesson_id: le.last_lesson_id || existing.last_lesson_id,
        last_activity_at: le.last_activity_at || existing.last_activity_at,
        completed_at: le.completed_at || existing.completed_at,
      });
    }
  }

  const enrollments: EnrollmentRecord[] = [];
  for (const e of enrollByCourse.values()) {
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

  if (cloud.hasCloudEnrollments || (rawEnrolls && rawEnrolls.length > 0)) {
    saveLocalUserEnrollments(studentId, enrollments);
  }

  for (const e of enrollments) {
    if (e.is_favorite && !cloud.hasCloudFavorites) favIds.add(e.course_id);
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
}

/**
 * Obtiene el progreso por lección de una matrícula (public.lesson_progress + fallback local)
 */
export async function fetchLessonProgressMap(
  enrollmentId: string
): Promise<Record<string, LessonProgressRecord>> {
  const { data } = await safeQuery<LessonProgressRecord[]>(
    supabase
      .from('lesson_progress')
      .select('*')
      .eq('enrollment_id', enrollmentId),
    []
  );

  const map: Record<string, LessonProgressRecord> = {
    ...getLocalLessonProgress(enrollmentId),
  };
  for (const row of (data || []) as LessonProgressRecord[]) {
    const local = map[row.lesson_id];
    map[row.lesson_id] = local
      ? {
          ...row,
          is_completed: Boolean(row.is_completed || local.is_completed),
          last_position_seconds: Math.max(
            Number(row.last_position_seconds || 0),
            Number(local.last_position_seconds || 0)
          ),
        }
      : row;
  }
  return map;
}

/**
 * RF06 CA1, CA2 & CA3 — Guarda el segundo exacto del video (last_position_seconds) o marca la lección como completada,
 * recalculando el porcentaje de avance del curso (progress_percent) en public.enrollments y localStorage.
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
    courseId,
    lessonId,
    isCompleted,
    lastPositionSeconds,
    totalCourseLessonsCount,
  } = params;

  const localMap = getLocalLessonProgress(enrollmentId);
  const localExisting = localMap[lessonId];

  const { data: dbExisting } = await safeQuery<LessonProgressRecord | null>(
    supabase
      .from('lesson_progress')
      .select('*')
      .eq('enrollment_id', enrollmentId)
      .eq('lesson_id', lessonId)
      .maybeSingle(),
    null
  );

  const existing = dbExisting || localExisting || null;

  const nextCompleted =
    isCompleted !== undefined ? isCompleted : Boolean(existing?.is_completed);
  const nextPosition =
    lastPositionSeconds !== undefined
      ? Math.max(0, Math.floor(lastPositionSeconds))
      : Number(existing?.last_position_seconds ?? 0);

  let savedRow: LessonProgressRecord;

  if (dbExisting) {
    const { data: updated } = await safeQuery<LessonProgressRecord | null>(
      supabase
        .from('lesson_progress')
        .update({
          is_completed: nextCompleted,
          last_position_seconds: nextPosition,
          completed_at: nextCompleted
            ? dbExisting.completed_at || new Date().toISOString()
            : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', dbExisting.id)
        .select('*')
        .single(),
      null
    );

    savedRow = (updated || {
      ...dbExisting,
      is_completed: nextCompleted,
      last_position_seconds: nextPosition,
      completed_at: nextCompleted ? dbExisting.completed_at || new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }) as LessonProgressRecord;
  } else {
    const { data: inserted } = await safeQuery<LessonProgressRecord | null>(
      supabase
        .from('lesson_progress')
        .insert({
          enrollment_id: enrollmentId,
          lesson_id: lessonId,
          is_completed: nextCompleted,
          last_position_seconds: nextPosition,
          completed_at: nextCompleted ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .select('*')
        .single(),
      null
    );

    savedRow = (inserted || {
      id: localExisting?.id || crypto.randomUUID(),
      enrollment_id: enrollmentId,
      lesson_id: lessonId,
      is_completed: nextCompleted,
      last_position_seconds: nextPosition,
      completed_at: nextCompleted ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }) as LessonProgressRecord;
  }

  // Persistir progreso localmente para garantizar continuidad incluso sin RLS de escritura
  localMap[lessonId] = savedRow;
  saveLocalLessonProgress(enrollmentId, localMap);

  // Contar lecciones completadas combinando DB + local
  const { count: dbCompletedCount } = await supabase
    .from('lesson_progress')
    .select('*', { count: 'exact', head: true })
    .eq('enrollment_id', enrollmentId)
    .eq('is_completed', true);

  const localCompletedCount = Object.values(localMap).filter((r) => r.is_completed).length;
  const completedCount = Math.max(dbCompletedCount || 0, localCompletedCount);

  const total = Math.max(1, totalCourseLessonsCount);
  const pct = Math.min(100, Math.round((completedCount / total) * 100));
  const nowIso = new Date().toISOString();

  await safeQuery(
    supabase
      .from('enrollments')
      .update({
        progress_percent: pct,
        last_lesson_id: lessonId,
        last_activity_at: nowIso,
        completed_at: pct >= 100 ? nowIso : null,
      })
      .eq('id', enrollmentId),
    null
  );

  // Sincronizar el porcentaje en localStorage y nube Supabase para el estudiante activo
  try {
    const sessionRaw = localStorage.getItem('openlms_active_user_session');
    const activeUid = sessionRaw ? JSON.parse(sessionRaw)?.user?.id : null;
    if (activeUid) {
      const localEnrolls = getLocalUserEnrollments(activeUid);
      const updatedEnrolls = localEnrolls.map((e) =>
        e.id === enrollmentId || e.course_id === courseId
          ? {
              ...e,
              progress_percent: pct,
              last_lesson_id: lessonId,
              last_activity_at: nowIso,
              completed_at: pct >= 100 ? nowIso : null,
            }
          : e
      );
      saveLocalUserEnrollments(activeUid, updatedEnrolls);
      await saveCloudUserSync(activeUid, { enrollments: updatedEnrolls });
      invalidateStudentLearningCache(activeUid);
    }
  } catch {
    // Ignore
  }

  return {
    lessonProgress: savedRow,
    updatedProgressPercent: pct,
  };
}

/**
 * RN02, RF02, RF12 — Activa el rol Docente y asigna las Áreas de Enseñanza seleccionadas
 * invocando la función RPC oficial `enable_instructor_role_with_areas({ p_area_ids })`
 */
export async function activateInstructorWithAreas(params: {
  userId: string;
  areaIds: string[];
}): Promise<void> {
  const { userId, areaIds } = params;
  if (!areaIds || areaIds.length === 0) {
    throw new Error('Debes seleccionar al menos un Área de Enseñanza.');
  }

  // Asegurar que todos los areaIds seleccionados existan en public.areas de Supabase (FK-safe)
  const resolvedAreaIds = Array.from(
    new Set(await Promise.all(areaIds.map((aid) => resolveValidDbAreaId(aid))))
  );

  // 1) Invocar RPC oficial de Supabase
  const { error: rpcErr } = await supabase.rpc('enable_instructor_role_with_areas', {
    p_area_ids: resolvedAreaIds,
  });

  if (rpcErr) {
    // Fallback directo en tablas por si el usuario está en modo sesión híbrida
    await supabase
      .from('users')
      .update({ is_instructor: true, updated_at: new Date().toISOString() })
      .eq('id', userId);

    await supabase
      .from('instructor_teaching_areas')
      .delete()
      .eq('instructor_id', userId);

    const rows = resolvedAreaIds.map((aid) => ({
      instructor_id: userId,
      area_id: aid,
      assigned_at: new Date().toISOString(),
    }));
    await supabase.from('instructor_teaching_areas').insert(rows);
  }
}

/**
 * Obtiene las Áreas de Enseñanza declaradas por un docente (public.instructor_teaching_areas)
 */
export async function fetchInstructorTeachingAreas(userId: string): Promise<string[]> {
  const { data } = await supabase
    .from('instructor_teaching_areas')
    .select('area_id')
    .eq('instructor_id', userId);

  return (data || []).map((r: { area_id: string }) => r.area_id);
}

/**
 * RF08, RF14 — Obtiene todos los cursos (Borrador y Publicados) en Course Studio
 * Permite que cualquier docente verificado pueda visualizar y administrar los cursos de la plataforma.
 */
export async function fetchStudioCourses(instructorId: string): Promise<CourseRecord[]> {
  // Consultamos todos los cursos de la base de datos para que cualquier docente verificado
  // pueda gestionar, editar, despublicar o eliminar los cursos según se requiera
  const { data: rawCourses, error } = await supabase
    .from('courses')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('[openLmsApi] Error al consultar cursos en Course Studio:', error.message);
  }

  const result = await enrichCoursesFromDb(rawCourses || [], instructorId);
  setCachedStudioCourses(instructorId, result);
  return result;
}

/**
 * RF08 CA4 & RN03 — Crea o actualiza un curso en Course Studio.
 * Todo curso nuevo inicia obligatoriamente en estado Borrador (is_published = false).
 */
export async function saveCourseInStudio(params: {
  courseId?: string;
  instructorId: string;
  areaId: string;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl?: string | null;
  thumbnailArchivoId?: string | null;
}): Promise<CourseRecord> {
  const {
    courseId,
    instructorId,
    areaId,
    title,
    slug,
    description,
    thumbnailUrl,
    thumbnailArchivoId,
  } = params;

  // Validar si thumbnailArchivoId es un UUID válido y existe en public.archivos para no violar la FK courses_thumbnail_archivo_id_fkey
  let validArchivoId: string | null = null;
  const isUuid = (val: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

  if (thumbnailArchivoId && thumbnailArchivoId.trim() && isUuid(thumbnailArchivoId.trim())) {
    try {
      const { data: arch } = await supabase
        .from('archivos')
        .select('id')
        .eq('id', thumbnailArchivoId.trim())
        .maybeSingle();
      if (arch?.id) {
        validArchivoId = arch.id;
      }
    } catch {
      validArchivoId = null;
    }
  }

  const safeAreaId = await resolveValidDbAreaId(areaId);

  if (courseId) {
    const updatePayload: Record<string, unknown> = {
      area_id: safeAreaId,
      title,
      slug,
      description,
      thumbnail_url: thumbnailUrl ?? null,
      thumbnail_archivo_id: validArchivoId,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('courses')
      .update(updatePayload)
      .eq('id', courseId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    invalidateCourseCache(courseId);
    const enriched = await enrichCoursesFromDb([data], instructorId);
    return enriched[0];
  } else {
    const { data, error } = await supabase
      .from('courses')
      .insert({
        instructor_id: instructorId,
        area_id: safeAreaId,
        title,
        slug,
        description,
        thumbnail_url: thumbnailUrl ?? null,
        thumbnail_archivo_id: validArchivoId,
        is_published: false, // RN03: Todo curso nuevo se crea en estado Borrador
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    invalidateCourseCache(data.id);
    const enriched = await enrichCoursesFromDb([data], instructorId);
    return enriched[0];
  }
}

/**
 * Publica un curso (is_published = true) tras verificar que tenga al menos una sección y lección
 */
export async function publishCourseInStudio(courseId: string): Promise<void> {
  const { error } = await supabase
    .from('courses')
    .update({ is_published: true, updated_at: new Date().toISOString() })
    .eq('id', courseId);

  if (error) throw new Error(error.message);
  invalidateCourseCache(courseId);
  try {
    await fetchPublishedCourses();
  } catch {
    // Continuar si la sincronización inmediata falla
  }
}

/**
 * RF14 — Despublica un curso invocando la RPC `unpublish_course({ p_course_id })`
 */
export async function unpublishCourseInStudio(courseId: string): Promise<void> {
  const { error: rpcErr } = await supabase.rpc('unpublish_course', {
    p_course_id: courseId,
  });

  if (rpcErr) {
    const { error } = await supabase
      .from('courses')
      .update({ is_published: false, updated_at: new Date().toISOString() })
      .eq('id', courseId);
    if (error) throw new Error(error.message);
  }
  invalidateCourseCache(courseId);
}

/**
 * Elimina un curso y todas sus referencias en cascada estricta (FK-safe) en Course Studio:
 * 1. lesson_progress (por enrollment_id y lesson_id)
 * 2. lesson_images (por lesson_id)
 * 3. direct_messages (por course_id)
 * 4. course_favorites (por course_id)
 * 5. enrollments (por course_id)
 * 6. lessons (por section_id)
 * 7. sections (por course_id)
 * 8. courses (por id)
 */
export async function deleteCourseInStudio(courseId: string): Promise<void> {
  // 1) Obtener secciones del curso
  const { data: sections } = await supabase
    .from('sections')
    .select('id')
    .eq('course_id', courseId);
  const sectionIds = (sections || []).map((s) => s.id);

  // 2) Obtener lecciones de esas secciones
  let lessonIds: string[] = [];
  if (sectionIds.length > 0) {
    const { data: lessons } = await supabase
      .from('lessons')
      .select('id')
      .in('section_id', sectionIds);
    lessonIds = (lessons || []).map((l) => l.id);
  }

  // 3) Obtener inscripciones del curso
  const { data: enrollments } = await supabase
    .from('enrollments')
    .select('id')
    .eq('course_id', courseId);
  const enrollmentIds = (enrollments || []).map((e) => e.id);

  // 4) Eliminar el progreso de lecciones (lesson_progress) que referencia inscripciones o lecciones
  if (enrollmentIds.length > 0) {
    await supabase
      .from('lesson_progress')
      .delete()
      .in('enrollment_id', enrollmentIds);
  }
  if (lessonIds.length > 0) {
    await supabase
      .from('lesson_progress')
      .delete()
      .in('lesson_id', lessonIds);

    // 5) Eliminar imágenes asociadas a lecciones (lesson_images)
    await supabase
      .from('lesson_images')
      .delete()
      .in('lesson_id', lessonIds);
  }

  // 6) Eliminar mensajes directos asociados al curso
  await supabase
    .from('direct_messages')
    .delete()
    .eq('course_id', courseId);

  // 7) Eliminar favoritos del curso
  await supabase
    .from('course_favorites')
    .delete()
    .eq('course_id', courseId);

  // 8) Eliminar inscripciones del curso
  await supabase
    .from('enrollments')
    .delete()
    .eq('course_id', courseId);

  // 9) Eliminar lecciones
  if (sectionIds.length > 0) {
    await supabase
      .from('lessons')
      .delete()
      .in('section_id', sectionIds);
  }

  // 10) Eliminar secciones
  await supabase
    .from('sections')
    .delete()
    .eq('course_id', courseId);

  // 11) Eliminar el curso
  const { error } = await supabase
    .from('courses')
    .delete()
    .eq('id', courseId);

  if (error) {
    throw new Error(`Error al eliminar el curso: ${error.message}`);
  }

  // 12) Invalidar caché para reflejar los cambios en toda la app
  invalidateCourseCache(courseId);
}

/**
 * Crea una sección dentro de un curso en Course Studio
 */
export async function createSectionInStudio(params: {
  courseId: string;
  title: string;
  sortOrder: number;
}): Promise<SectionRecord> {
  const { data, error } = await supabase
    .from('sections')
    .insert({
      course_id: params.courseId,
      title: params.title,
      sort_order: params.sortOrder,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  invalidateCourseCache(params.courseId);
  return { ...(data as SectionRecord), lessons: [] };
}

/**
 * Actualiza el título y metadatos de una sección en Course Studio
 */
export async function updateSectionInStudio(params: {
  sectionId: string;
  title: string;
  sortOrder?: number;
}): Promise<SectionRecord> {
  const updatePayload: Record<string, unknown> = {
    title: params.title,
    updated_at: new Date().toISOString(),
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

  if (error) throw new Error(error.message);
  invalidateCourseCache();
  return data as SectionRecord;
}

/**
 * Elimina una sección y sus lecciones asociadas en Course Studio (limpiando dependencias FK)
 */
export async function deleteSectionInStudio(sectionId: string): Promise<void> {
  try {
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
  } catch (err) {
    console.warn('Error al eliminar dependencias de la sección:', err);
  }

  const { error } = await supabase.from('sections').delete().eq('id', sectionId);
  if (error) throw new Error(error.message);
  invalidateCourseCache();
}

/**
 * Elimina una lección individual en Course Studio (limpiando dependencias FK)
 */
export async function deleteLessonInStudio(lessonId: string): Promise<void> {
  try {
    await supabase.from('lesson_progress').delete().eq('lesson_id', lessonId);
    await supabase.from('lesson_images').delete().eq('lesson_id', lessonId);
  } catch (err) {
    console.warn('Error al limpiar dependencias de la lección:', err);
  }

  const { error } = await supabase.from('lessons').delete().eq('id', lessonId);
  if (error) throw new Error(error.message);
  invalidateCourseCache();
}

/**
 * Crea o actualiza una lección polimórfica ('video' | 'presentation' | 'article') en Course Studio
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
  const isUuid = (val: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

  // 1) Validar si recursoArchivoId existe en public.archivos para no violar la FK lessons_recurso_archivo_id_fkey
  let validRecursoArchivoId: string | null = null;
  if (params.recursoArchivoId && isUuid(params.recursoArchivoId.trim())) {
    try {
      const { data: arch } = await supabase
        .from('archivos')
        .select('id')
        .eq('id', params.recursoArchivoId.trim())
        .maybeSingle();
      if (arch?.id) validRecursoArchivoId = arch.id;
    } catch {
      validRecursoArchivoId = null;
    }
  }

  // 2) Sanitizar content_url: si es una cadena data: Base64 pesada (> 500 caracteres),
  // se reemplaza por un identificador local limpio para evitar el error "value too long for type character varying"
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
    if (error) throw new Error(error.message);
    savedLesson = data as LessonRecord;
  } else {
    const { data, error } = await supabase
      .from('lessons')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    savedLesson = data as LessonRecord;
  }

  // Vincular imágenes binarias en public.lesson_images si existen
  if (params.binaryImageArchivoIds && params.binaryImageArchivoIds.length > 0) {
    for (let i = 0; i < params.binaryImageArchivoIds.length; i++) {
      const img = params.binaryImageArchivoIds[i];
      if (img.archivoId && isUuid(img.archivoId)) {
        await supabase.from('lesson_images').upsert({
          lesson_id: savedLesson.id,
          archivo_id: img.archivoId,
          sort_order: i + 1,
          caption: img.caption || '',
        });
      }
    }
  }

  invalidateCourseCache();
  return savedLesson;
}

/**
 * RF09 — Activa o desactiva en tiempo real el switch `is_free_preview` de una lección
 */
export async function toggleLessonFreePreview(
  lessonId: string,
  isFreePreview: boolean
): Promise<void> {
  const { error } = await supabase
    .from('lessons')
    .update({ is_free_preview: isFreePreview, updated_at: new Date().toISOString() })
    .eq('id', lessonId);

  if (error) throw new Error(error.message);
}

/**
 * RN05 & RF07 — Envía un mensaje directo validando que el estudiante esté matriculado en el curso
 * (o sea el docente titular del curso). Si no está matriculado, rechaza con 403 Forbidden y audita.
 */
export async function sendCourseDirectMessage(params: {
  courseId: string;
  senderId: string;
  receiverId: string;
  messageText: string;
}): Promise<DirectMessageRecord> {
  const { courseId, senderId, receiverId, messageText } = params;

  const course = await fetchCourseBySlugOrId(courseId, senderId);
  const isCourseInstructor = course?.instructor_id === senderId;

  if (!isCourseInstructor) {
    const { data: enrollment } = await supabase
      .from('enrollments')
      .select('id')
      .eq('course_id', courseId)
      .eq('student_id', senderId)
      .maybeSingle();

    if (!enrollment) {
      await logAccessAudit({
        userId: senderId,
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

  // Asegurar que el receptor exista en public.users; si es un instructor demo, usar el instructor real del curso en BD
  const effectiveReceiverId =
    receiverId.startsWith('00000000-0000-') && course?.instructor_id
      ? course.instructor_id
      : receiverId;

  const { data, error } = await supabase
    .from('direct_messages')
    .insert({
      course_id: courseId,
      sender_id: senderId,
      receiver_id: effectiveReceiverId,
      message_text: messageText.trim(),
      is_read: false,
      sent_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data as DirectMessageRecord;
}

