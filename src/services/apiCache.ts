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

export function getCachedPublishedCourses(userId?: string | null): CourseRecord[] {
  const key = userId || 'anon';
  const cached = cachedPublishedCourses.get(key) || cachedPublishedCourses.get('anon');
  return cached && cached.length > 0 ? cached : SHOWCASE_COURSES;
}

export function setCachedPublishedCourses(
  userId: string | null | undefined,
  courses: CourseRecord[]
): void {
  if (!courses || courses.length === 0) return;
  const key = userId || 'anon';
  cachedPublishedCourses.set(key, courses);
  // Sincronizar siempre con 'anon' para que visitantes y usuarios no autenticados
  // en cualquier dispositivo tengan acceso inmediato a los cursos publicados más recientes
  cachedPublishedCourses.set('anon', courses);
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

export function updateCourseFavoriteInCache(courseId: string, isFav: boolean): void {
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

