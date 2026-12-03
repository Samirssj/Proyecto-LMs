import type {
  AreaRecord,
  CourseRecord,
  EnrollmentRecord,
  LessonRecord,
} from '../types/database';

export interface StudentLearningCache {
  enrollments: EnrollmentRecord[];
  favoriteCourses: CourseRecord[];
}

export interface CourseOutlineResult {
  course: CourseRecord;
  enrollment: EnrollmentRecord | null;
}

/**
 * CLIENT-SIDE IN-MEMORY READ CACHE (SWR)
 * Caché temporal en memoria únicamente para lecturas rápidas durante la navegación SPA.
 * Supabase es la única fuente de verdad (Single Source of Truth): esta caché se sobrescribe
 * con cada respuesta confirmada de Supabase y se invalida al autenticar, cerrar sesión o mutar datos.
 */

let cachedAreas: AreaRecord[] = [];
const cachedPublishedCourses: Map<string, CourseRecord[]> = new Map();
const cachedStudentLearning: Map<string, StudentLearningCache> = new Map();
const cachedCoursesBySlugOrId: Map<string, CourseRecord> = new Map();
const cachedCourseOutlines: Map<string, CourseOutlineResult> = new Map();
const cachedLessonContent: Map<string, LessonRecord> = new Map();
const cachedStudioCourses: Map<string, CourseRecord[]> = new Map();
const inFlightRequests: Map<string, Promise<unknown>> = new Map();

/**
 * Deduplicación de promesas en vuelo: evita disparar múltiples peticiones HTTP idénticas
 * en paralelo cuando AuthContext, CatalogPage y MyLearningPage se montan simultáneamente.
 */
export function dedupeInFlight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const promise = fetcher().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export function getCachedAreas(): AreaRecord[] {
  return cachedAreas;
}

export function setCachedAreas(areas: AreaRecord[]): void {
  cachedAreas = areas;
}

export function invalidateAreasCache(): void {
  cachedAreas = [];
}

export function getCachedPublishedCourses(userId?: string | null): CourseRecord[] {
  const key = userId || 'anon';
  return cachedPublishedCourses.get(key) || [];
}

export function setCachedPublishedCourses(
  userId: string | null | undefined,
  courses: CourseRecord[]
): void {
  const key = userId || 'anon';
  cachedPublishedCourses.set(key, courses);
  courses.forEach((c) => {
    cachedCoursesBySlugOrId.set(c.slug, c);
    cachedCoursesBySlugOrId.set(c.id, c);
  });
}

export function getCachedStudentLearning(userId: string): StudentLearningCache | null {
  return cachedStudentLearning.get(userId) || null;
}

export function setCachedStudentLearning(userId: string, data: StudentLearningCache): void {
  cachedStudentLearning.set(userId, data);
}

export function getCachedCourse(slugOrId: string, _userId?: string | null): CourseRecord | null {
  return cachedCoursesBySlugOrId.get(slugOrId) || null;
}

export function setCachedCourse(course: CourseRecord): void {
  if (!course) return;
  cachedCoursesBySlugOrId.set(course.slug, course);
  cachedCoursesBySlugOrId.set(course.id, course);
}

export function getCachedCourseOutline(
  slugOrId: string,
  userId?: string | null
): CourseOutlineResult | null {
  const key = `${slugOrId}::${userId || 'anon'}`;
  return cachedCourseOutlines.get(key) || null;
}

export function setCachedCourseOutline(
  outline: CourseOutlineResult,
  userId?: string | null
): void {
  if (!outline?.course) return;
  const uid = userId || 'anon';
  cachedCourseOutlines.set(`${outline.course.slug}::${uid}`, outline);
  cachedCourseOutlines.set(`${outline.course.id}::${uid}`, outline);
  setCachedCourse(outline.course);
}

export function getCachedLessonContent(lessonId: string): LessonRecord | null {
  return cachedLessonContent.get(lessonId) || null;
}

export function setCachedLessonContent(lesson: LessonRecord): void {
  if (!lesson?.id) return;
  cachedLessonContent.set(lesson.id, lesson);
}

export function invalidateLessonContentCache(lessonId?: string): void {
  if (lessonId) {
    cachedLessonContent.delete(lessonId);
  } else {
    cachedLessonContent.clear();
  }
}

export function getCachedStudioCourses(instructorId: string): CourseRecord[] | null {
  return cachedStudioCourses.get(instructorId) || null;
}

export function setCachedStudioCourses(instructorId: string, courses: CourseRecord[]): void {
  cachedStudioCourses.set(instructorId, courses);
}

export function updateCourseFavoriteInCache(
  courseId: string,
  isFav: boolean,
  userId?: string
): void {
  const current = cachedCoursesBySlugOrId.get(courseId);
  if (current) {
    const updated = { ...current, is_favorite: isFav };
    cachedCoursesBySlugOrId.set(current.slug, updated);
    cachedCoursesBySlugOrId.set(current.id, updated);
  }

  cachedCourseOutlines.forEach((outline, key) => {
    if (outline.course.id === courseId) {
      cachedCourseOutlines.set(key, {
        ...outline,
        course: { ...outline.course, is_favorite: isFav },
      });
    }
  });

  cachedPublishedCourses.forEach((list, key) => {
    cachedPublishedCourses.set(
      key,
      list.map((c) => (c.id === courseId ? { ...c, is_favorite: isFav } : c))
    );
  });

  if (userId) {
    const learning = cachedStudentLearning.get(userId);
    if (learning) {
      const nextFavorites = !isFav
        ? learning.favoriteCourses.filter((c) => c.id !== courseId)
        : learning.favoriteCourses.some((c) => c.id === courseId)
          ? learning.favoriteCourses
          : current
            ? [{ ...current, is_favorite: true }, ...learning.favoriteCourses]
            : learning.favoriteCourses;

      cachedStudentLearning.set(userId, {
        ...learning,
        favoriteCourses: nextFavorites,
      });
    }
  }
}

export function invalidateStudentLearningCache(userId: string): void {
  cachedStudentLearning.delete(userId);
  // También invalidar outlines cacheados de este usuario para reflejar cambios de matrícula
  for (const key of Array.from(cachedCourseOutlines.keys())) {
    if (key.endsWith(`::${userId}`)) {
      cachedCourseOutlines.delete(key);
    }
  }
}

export function invalidateCourseCache(courseId?: string): void {
  if (courseId) {
    const existing = cachedCoursesBySlugOrId.get(courseId);
    if (existing) {
      cachedCoursesBySlugOrId.delete(existing.slug);
      cachedCoursesBySlugOrId.delete(existing.id);
    } else {
      cachedCoursesBySlugOrId.delete(courseId);
    }
    for (const [key, val] of Array.from(cachedCourseOutlines.entries())) {
      if (val.course.id === courseId) {
        cachedCourseOutlines.delete(key);
      }
    }
  } else {
    cachedCourseOutlines.clear();
  }
  cachedStudioCourses.clear();
  cachedPublishedCourses.clear();
}

export function invalidateAllCache(): void {
  cachedAreas = [];
  cachedPublishedCourses.clear();
  cachedStudentLearning.clear();
  cachedCoursesBySlugOrId.clear();
  cachedCourseOutlines.clear();
  cachedLessonContent.clear();
  cachedStudioCourses.clear();
  inFlightRequests.clear();
}
