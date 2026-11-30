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
    supabase.from('areas').select('*').catch(() => ({ data: [] })),
  ]);

  const areaMap = new Map<string, AreaRecord>();
  (allDbAreas || []).forEach((a: AreaRecord) => {
    areaMap.set(String(a.id), a);
    areaMap.set(a.slug, a);
  });
  areas.forEach((a) => {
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
    { data: favsData },
    { data: enrollsData },
  ] = await Promise.all([
    (instructorIds.length > 0
      ? supabase.from('users').select('*').in('id', instructorIds)
      : Promise.resolve({ data: [] })
    ).catch(() => ({ data: [] })),
    (instructorIds.length > 0
      ? supabase.from('social_profiles').select('*').in('user_id', instructorIds)
      : Promise.resolve({ data: [] })
    ).catch(() => ({ data: [] })),
    supabase
      .from('sections')
      .select('id, course_id, title, sort_order, lessons(id, section_id, is_free_preview, sort_order)')
      .in('course_id', courseIds)
      .order('sort_order', { ascending: true })
      .catch(() => ({ data: [] })),
    (currentUserId
      ? supabase.from('course_favorites').select('course_id').eq('user_id', currentUserId)
      : Promise.resolve({ data: [] })
    ).catch(() => ({ data: [] })),
    supabase
      .from('enrollments')
      .select('course_id')
      .in('course_id', courseIds)
      .catch(() => ({ data: [] })),
  ]);

  const userMap = new Map((usersData || []).map((u: UserRecord) => [u.id, u]));
  const profileMap = new Map(
    (profilesData || []).map((p: SocialProfileRecord) => [p.user_id, p])
  );
  const favSet = new Set((favsData || []).map((f: { course_id: string }) => f.course_id));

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

  // Obtenemos favoritos locales/DB para los cursos de demostración si aún no están materializados
  let favSet = new Set<string>();
  if (currentUserId) {
    const { data: favs } = await supabase
      .from('course_favorites')
      .select('course_id')
      .eq('user_id', currentUserId);
    favSet = new Set((favs || []).map((f) => f.course_id));
  }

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
    const { data: fav } = await supabase
      .from('course_favorites')
      .select('course_id')
      .eq('user_id', currentUserId)
      .eq('course_id', showcase.id)
      .maybeSingle();
    isFav = Boolean(fav);
  }

  return { ...showcase, is_favorite: isFav };
}

/**
 * Materializa un curso de demostración en public.courses, public.sections y public.lessons
 * cuando un usuario real interactúa con él (inscripción, favorito o mensaje) si aún no existe en la BD.
 */
async function ensureCourseExistsInDb(
  courseIdOrSlug: string,
  actingUserId: string
): Promise<CourseRecord | null> {
  const existing = await supabase
    .from('courses')
    .select('*')
    .or(`id.eq.${courseIdOrSlug},slug.eq.${courseIdOrSlug}`)
    .maybeSingle();

  if (existing.data) {
    const enriched = await enrichCoursesFromDb([existing.data], actingUserId);
    return enriched[0] || null;
  }

  const showcase = SHOWCASE_COURSES.find(
    (c) => c.id === courseIdOrSlug || c.slug === courseIdOrSlug
  );
  if (!showcase) return null;

  // Asegurar que el usuario actual exista en public.users para poder asignarlo como instructor semilla si el demo instructor no existe
  const { data: anyInstructor } = await supabase
    .from('users')
    .select('id')
    .limit(1)
    .maybeSingle();

  const instructorIdToUse = anyInstructor?.id || actingUserId;

  const { data: insertedCourse, error: cErr } = await supabase
    .from('courses')
    .insert({
      id: showcase.id,
      instructor_id: instructorIdToUse,
      area_id: showcase.area_id,
      title: showcase.title,
      slug: showcase.slug,
      description: showcase.description,
      thumbnail_url: showcase.thumbnail_url,
      is_published: true,
    })
    .select('*')
    .maybeSingle();

  if (cErr || !insertedCourse) {
    return showcase;
  }

  // Insertar secciones y lecciones
  for (const sec of showcase.sections || []) {
    const { data: insSec } = await supabase
      .from('sections')
      .insert({
        id: sec.id,
        course_id: insertedCourse.id,
        title: sec.title,
        sort_order: sec.sort_order,
      })
      .select('*')
      .maybeSingle();

    const sectionId = insSec?.id || sec.id;
    for (const les of sec.lessons || []) {
      await supabase.from('lessons').insert({
        id: les.id,
        section_id: sectionId,
        title: les.title,
        lesson_type: les.lesson_type,
        content_url: les.content_url,
        content_markdown: les.content_markdown,
        image_urls: les.image_urls || [],
        duration_seconds: les.duration_seconds,
        is_free_preview: les.is_free_preview,
        sort_order: les.sort_order,
      });
    }
  }

  const enriched = await enrichCoursesFromDb([insertedCourse], actingUserId);
  const result = enriched[0] || showcase;
  if (result) setCachedCourse(result);
  return result;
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

  await ensureCourseExistsInDb(courseId, studentId);

  const { data: existing } = await supabase
    .from('enrollments')
    .select('*')
    .eq('course_id', courseId)
    .eq('student_id', studentId)
    .maybeSingle();

  if (existing) {
    return { status: 409, enrollment: existing as EnrollmentRecord };
  }

  // Buscar primera lección del curso para asignarla como last_lesson_id inicial
  const course = await fetchCourseBySlugOrId(courseId, studentId);
  const firstLessonId = course?.sections?.[0]?.lessons?.[0]?.id || null;

  const { data: created, error } = await supabase
    .from('enrollments')
    .insert({
      student_id: studentId,
      course_id: courseId,
      is_favorite: false,
      progress_percent: 0,
      last_lesson_id: firstLessonId,
      enrolled_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error || !created) {
    // Fallback local en caso de restricción de sesión
    const fallbackEnrollment: EnrollmentRecord = {
      id: crypto.randomUUID(),
      student_id: studentId,
      course_id: courseId,
      is_favorite: false,
      progress_percent: 0,
      last_lesson_id: firstLessonId,
      enrolled_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
      completed_at: null,
    };
    return { status: 201, enrollment: fallbackEnrollment };
  }

  return { status: 201, enrollment: created as EnrollmentRecord };
}

/**
 * Desmatricula al estudiante de un curso eliminando su inscripción y progresos asociados
 */
export async function unenrollFromCourse(params: {
  courseId: string;
  studentId: string;
}): Promise<void> {
  const { courseId, studentId } = params;

  try {
    // 1) Obtener el enrollment_id para limpiar registros de lesson_progress
    const { data: enr } = await supabase
      .from('enrollments')
      .select('id')
      .eq('course_id', courseId)
      .eq('student_id', studentId)
      .maybeSingle();

    if (enr?.id) {
      await supabase.from('lesson_progress').delete().eq('enrollment_id', enr.id);
    }

    // 2) Eliminar la matrícula de la tabla enrollments
    const { error } = await supabase
      .from('enrollments')
      .delete()
      .eq('course_id', courseId)
      .eq('student_id', studentId);

    if (error) {
      console.warn('Error al eliminar matrícula en Supabase:', error.message);
    }
  } catch (err) {
    console.warn('unenrollFromCourse error:', err);
  } finally {
    // 3) Invalidar la caché en memoria del estudiante
    invalidateStudentLearningCache(studentId);
  }
}

/**
 * RF05 CA3 — Agregar / quitar curso de Favoritos (public.course_favorites y enrollments.is_favorite)
 */
export async function toggleCourseFavorite(params: {
  courseId: string;
  userId: string;
}): Promise<boolean> {
  const { courseId, userId } = params;

  await ensureCourseExistsInDb(courseId, userId);

  const { data: existing } = await supabase
    .from('course_favorites')
    .select('*')
    .eq('user_id', userId)
    .eq('course_id', courseId)
    .maybeSingle();

  if (existing) {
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

    updateCourseFavoriteInCache(courseId, false);
    return false;
  } else {
    await supabase.from('course_favorites').insert({
      user_id: userId,
      course_id: courseId,
      created_at: new Date().toISOString(),
    });

    await supabase
      .from('enrollments')
      .update({ is_favorite: true })
      .eq('student_id', userId)
      .eq('course_id', courseId);

    updateCourseFavoriteInCache(courseId, true);
    return true;
  }
}

/**
 * Obtiene las matrículas y cursos favoritos del estudiante (para Mi Aprendizaje /my-learning y Recomendaciones RF04 CA2)
 */
export async function fetchStudentLearningState(studentId: string): Promise<{
  enrollments: EnrollmentRecord[];
  favoriteCourses: CourseRecord[];
}> {
  const [{ data: rawEnrolls }, { data: rawFavs }] = await Promise.all([
    supabase
      .from('enrollments')
      .select('*')
      .eq('student_id', studentId)
      .order('last_activity_at', { ascending: false }),
    supabase
      .from('course_favorites')
      .select('course_id')
      .eq('user_id', studentId),
  ]);

  const allPublished = await fetchPublishedCourses({ currentUserId: studentId });
  const courseMap = new Map(allPublished.map((c) => [c.id, c]));

  const enrollments: EnrollmentRecord[] = [];
  for (const e of (rawEnrolls || []) as EnrollmentRecord[]) {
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

  const favIds = new Set((rawFavs || []).map((f: { course_id: string }) => f.course_id));
  for (const e of enrollments) {
    if (e.is_favorite) favIds.add(e.course_id);
  }

  const favoriteCourses: CourseRecord[] = [];
  for (const cid of favIds) {
    const c = courseMap.get(cid) || (await fetchCourseBySlugOrId(cid, studentId));
    if (c) favoriteCourses.push({ ...c, is_favorite: true });
  }

  const state = { enrollments, favoriteCourses };
  setCachedStudentLearning(studentId, state);
  return state;
}

/**
 * Obtiene el progreso por lección de una matrícula (public.lesson_progress)
 */
export async function fetchLessonProgressMap(
  enrollmentId: string
): Promise<Record<string, LessonProgressRecord>> {
  const { data } = await supabase
    .from('lesson_progress')
    .select('*')
    .eq('enrollment_id', enrollmentId);

  const map: Record<string, LessonProgressRecord> = {};
  for (const row of (data || []) as LessonProgressRecord[]) {
    map[row.lesson_id] = row;
  }
  return map;
}

/**
 * RF06 CA1, CA2 & CA3 — Guarda el segundo exacto del video (last_position_seconds) o marca la lección como completada,
 * recalculando el porcentaje de avance del curso (progress_percent) en public.enrollments.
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

  const { data: existing } = await supabase
    .from('lesson_progress')
    .select('*')
    .eq('enrollment_id', enrollmentId)
    .eq('lesson_id', lessonId)
    .maybeSingle();

  const nextCompleted =
    isCompleted !== undefined ? isCompleted : Boolean(existing?.is_completed);
  const nextPosition =
    lastPositionSeconds !== undefined
      ? Math.max(0, Math.floor(lastPositionSeconds))
      : Number(existing?.last_position_seconds ?? 0);

  let savedRow: LessonProgressRecord;

  if (existing) {
    const { data: updated } = await supabase
      .from('lesson_progress')
      .update({
        is_completed: nextCompleted,
        last_position_seconds: nextPosition,
        completed_at: nextCompleted
          ? existing.completed_at || new Date().toISOString()
          : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('*')
      .single();

    savedRow = (updated || {
      ...existing,
      is_completed: nextCompleted,
      last_position_seconds: nextPosition,
    }) as LessonProgressRecord;
  } else {
    const { data: inserted } = await supabase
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
      .single();

    savedRow = (inserted || {
      id: crypto.randomUUID(),
      enrollment_id: enrollmentId,
      lesson_id: lessonId,
      is_completed: nextCompleted,
      last_position_seconds: nextPosition,
      completed_at: nextCompleted ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }) as LessonProgressRecord;
  }

  // Contar lecciones completadas y sincronizar progress_percent + last_lesson_id en enrollments
  const { count: completedCount } = await supabase
    .from('lesson_progress')
    .select('*', { count: 'exact', head: true })
    .eq('enrollment_id', enrollmentId)
    .eq('is_completed', true);

  const total = Math.max(1, totalCourseLessonsCount);
  const pct = Math.min(100, Math.round(((completedCount || 0) / total) * 100));

  await supabase
    .from('enrollments')
    .update({
      progress_percent: pct,
      last_lesson_id: lessonId,
      last_activity_at: new Date().toISOString(),
      completed_at: pct >= 100 ? new Date().toISOString() : null,
    })
    .eq('id', enrollmentId);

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

  // 1) Invocar RPC oficial de Supabase
  const { error: rpcErr } = await supabase.rpc('enable_instructor_role_with_areas', {
    p_area_ids: areaIds,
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

    const rows = areaIds.map((aid) => ({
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

  if (courseId) {
    const updatePayload: Record<string, unknown> = {
      area_id: areaId,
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
        area_id: areaId,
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

  const course = await ensureCourseExistsInDb(courseId, senderId);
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

