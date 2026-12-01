import { OFFICIAL_AREAS_FALLBACK, SHOWCASE_COURSES } from './seedCoursesData';
import type {
  AreaRecord,
  CourseRecord,
  EnrollmentRecord,
} from '../types/database';

export interface StudentLearningCache {
  enrollments: EnrollmentRecord[];
  favoriteCourses: CourseRecord[];
}

/**
 * CLIENT-SIDE SWR IN-MEMORY CACHE
 * Permite navegación instantánea (0ms) entre todas las rutas de la SPA OpenLMS
 * sin que las pantallas parpadeen, se recarguen o muestren skeletons grises repetidamente.
 */

// Cache de Áreas Temáticas (pre-cargada con el catálogo oficial)
let cachedAreas: AreaRecord[] = OFFICIAL_AREAS_FALLBACK;

// Cache de Cursos Publicados del Catálogo (pre-cargada con los cursos de demostración oficial)
const cachedPublishedCourses: Map<string, CourseRecord[]> = new Map();
cachedPublishedCourses.set('anon', SHOWCASE_COURSES);

// Cache del Estado de Aprendizaje del Estudiante (enrollments + favoritos)
const cachedStudentLearning: Map<string, StudentLearningCache> = new Map();

// Cache de Detalle de Cursos por Slug y por ID
const cachedCoursesBySlugOrId: Map<string, CourseRecord> = new Map();
SHOWCASE_COURSES.forEach((c) => {
  cachedCoursesBySlugOrId.set(c.slug, c);
  cachedCoursesBySlugOrId.set(c.id, c);
});

// Cache de Cursos de Instructor en Course Studio
const cachedStudioCourses: Map<string, CourseRecord[]> = new Map();

export function getCachedAreas(): AreaRecord[] {
  return cachedAreas && cachedAreas.length > 0 ? cachedAreas : OFFICIAL_AREAS_FALLBACK;
}

export function setCachedAreas(areas: AreaRecord[]): void {
  if (areas && areas.length > 0) {
    cachedAreas = areas;
  }
}

const FAVORITES_STORAGE_PREFIX = 'openlms_user_favorites_';
const ENROLLMENTS_STORAGE_PREFIX = 'openlms_user_enrollments_';

function readStoredFavoriteIds(userId?: string | null): Set<string> {
  if (!userId) return new Set<string>();
  try {
    const raw = localStorage.getItem(`${FAVORITES_STORAGE_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((id) => typeof id === 'string' && id.trim().length > 0));
      }
    }
  } catch {
    // Ignore storage issues
  }
  return new Set<string>();
}

function readStoredEnrollments(userId?: string | null): EnrollmentRecord[] {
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

function hydrateFavoriteCoursesFromIds(favIds: Set<string>): CourseRecord[] {
  const result: CourseRecord[] = [];
  for (const cid of favIds) {
    const found =
      cachedCoursesBySlugOrId.get(cid) ||
      SHOWCASE_COURSES.find((sc) => sc.id === cid || sc.slug === cid);
    if (found) {
      result.push({ ...found, is_favorite: true });
    }
  }
  return result;
}

export function getCachedPublishedCourses(userId?: string | null): CourseRecord[] {
  const key = userId || 'anon';
  const cached = cachedPublishedCourses.get(key) || cachedPublishedCourses.get('anon');
  const base = cached && cached.length > 0 ? cached : SHOWCASE_COURSES;
  if (!userId) return base;
  const favIds = readStoredFavoriteIds(userId);
  return base.map((c) => ({
    ...c,
    is_favorite: Boolean(c.is_favorite || favIds.has(c.id)),
  }));
}

export function setCachedPublishedCourses(
  userId: string | null | undefined,
  courses: CourseRecord[]
): void {
  if (!courses || courses.length === 0) return;
  const key = userId || 'anon';
  cachedPublishedCourses.set(key, courses);
  // Guardar versión neutra para visitantes sin arrastrar favoritos de un usuario específico
  cachedPublishedCourses.set(
    'anon',
    courses.map((c) => ({ ...c, is_favorite: false }))
  );
  courses.forEach((c) => {
    cachedCoursesBySlugOrId.set(c.slug, c);
    cachedCoursesBySlugOrId.set(c.id, c);
  });
}

export function getCachedStudentLearning(userId: string): StudentLearningCache | null {
  const inMem = cachedStudentLearning.get(userId);
  if (inMem) return inMem;

  const favIds = readStoredFavoriteIds(userId);
  const storedEnrollments = readStoredEnrollments(userId);
  if (favIds.size === 0 && storedEnrollments.length === 0) {
    return null;
  }

  const hydrated: StudentLearningCache = {
    enrollments: storedEnrollments.map((e) => ({
      ...e,
      course:
        e.course ||
        cachedCoursesBySlugOrId.get(e.course_id) ||
        SHOWCASE_COURSES.find((sc) => sc.id === e.course_id),
    })),
    favoriteCourses: hydrateFavoriteCoursesFromIds(favIds),
  };
  cachedStudentLearning.set(userId, hydrated);
  return hydrated;
}

export function setCachedStudentLearning(userId: string, data: StudentLearningCache): void {
  cachedStudentLearning.set(userId, data);
}

export function getCachedCourse(slugOrId: string, userId?: string | null): CourseRecord | null {
  const found = cachedCoursesBySlugOrId.get(slugOrId) || null;
  if (!found) return null;
  if (!userId) return found;
  const favIds = readStoredFavoriteIds(userId);
  return {
    ...found,
    is_favorite: Boolean(found.is_favorite || favIds.has(found.id)),
  };
}

export function setCachedCourse(course: CourseRecord): void {
  if (!course) return;
  cachedCoursesBySlugOrId.set(course.slug, course);
  cachedCoursesBySlugOrId.set(course.id, course);
}

export function getCachedStudioCourses(instructorId: string): CourseRecord[] | null {
  const inMem = cachedStudioCourses.get(instructorId);
  if (inMem && inMem.length > 0) return inMem;
  try {
    const raw = sessionStorage.getItem(`openlms_cache_studio_${instructorId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedStudioCourses.set(instructorId, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore storage issues
  }
  return inMem || null;
}

export function setCachedStudioCourses(instructorId: string, courses: CourseRecord[]): void {
  cachedStudioCourses.set(instructorId, courses);
  try {
    sessionStorage.setItem(`openlms_cache_studio_${instructorId}`, JSON.stringify(courses));
  } catch {
    // Ignore storage quota limits
  }
}

export function updateCourseFavoriteInCache(
  courseId: string,
  isFav: boolean,
  userId?: string
): void {
  // Actualizar en mapa de cursos individuales
  const current = cachedCoursesBySlugOrId.get(courseId);
  if (current) {
    const updated = { ...current, is_favorite: isFav };
    cachedCoursesBySlugOrId.set(current.slug, updated);
    cachedCoursesBySlugOrId.set(current.id, updated);
  }

  // Actualizar en colecciones publicadas
  cachedPublishedCourses.forEach((list, key) => {
    cachedPublishedCourses.set(
      key,
      list.map((c) => (c.id === courseId ? { ...c, is_favorite: isFav } : c))
    );
  });

  // Sincronizar en tiempo real el caché de Mi Aprendizaje (StudentLearningCache)
  const targetUserIds = userId
    ? [userId]
    : Array.from(cachedStudentLearning.keys());

  for (const uid of targetUserIds) {
    const existing = cachedStudentLearning.get(uid) || {
      enrollments: readStoredEnrollments(uid),
      favoriteCourses: hydrateFavoriteCoursesFromIds(readStoredFavoriteIds(uid)),
    };
    const nextFavorites = !isFav
      ? existing.favoriteCourses.filter((c) => c.id !== courseId)
      : existing.favoriteCourses.some((c) => c.id === courseId)
        ? existing.favoriteCourses
        : (() => {
            const resolvedCourse =
              cachedCoursesBySlugOrId.get(courseId) ||
              SHOWCASE_COURSES.find((sc) => sc.id === courseId);
            return resolvedCourse
              ? [{ ...resolvedCourse, is_favorite: true }, ...existing.favoriteCourses]
              : existing.favoriteCourses;
          })();
    cachedStudentLearning.set(uid, {
      ...existing,
      favoriteCourses: nextFavorites,
    });
  }
}

export function invalidateStudentLearningCache(userId: string): void {
  cachedStudentLearning.delete(userId);
}

export function invalidateCourseCache(courseId?: string): void {
  if (courseId) {
    cachedCoursesBySlugOrId.delete(courseId);
  }
  cachedStudioCourses.clear();
  cachedPublishedCourses.clear();
}

export function invalidateAllCache(): void {
  cachedPublishedCourses.clear();
  cachedStudentLearning.clear();
  cachedStudioCourses.clear();
}

