-- =============================================================================
-- OPENLMS — OPTIMIZACIÓN DE RENDIMIENTO, RLS (initPlan), ÍNDICES Y RPC LIGERA
-- Archivo: supabase_performance_fix.sql
-- Propósito:
--   1. Eliminar TODAS las políticas RLS duplicadas (antiguas en español y openlms_*).
--   2. Crear funciones SECURITY DEFINER STABLE sin recursión cruzada RLS.
--   3. Recrear políticas RLS limpias usando (SELECT auth.uid()) (initPlan).
--   4. Crear índices compuestos para RLS y Catálogo + ANALYZE.
--   5. Crear la función RPC ligera public.get_catalog_summary() que devuelve el
--      catálogo completo en 1 sola consulta (< 250 ms) sin content_url/markdown/BYTEA.
-- 100% IDEMPOTENTE: Seguro de ejecutar múltiples veces en Supabase SQL Editor.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. LIMPIEZA TOTAL DE POLÍTICAS RLS DUPLICADAS EN TODAS LAS TABLAS PRINCIPALES
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_pol RECORD;
BEGIN
  FOR v_pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'areas',
        'users',
        'social_profiles',
        'courses',
        'sections',
        'lessons',
        'enrollments',
        'course_favorites',
        'lesson_progress',
        'instructor_teaching_areas',
        'direct_messages',
        'archivos',
        'archivo_contenido'
      )
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I;',
      v_pol.policyname,
      v_pol.schemaname,
      v_pol.tablename
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. FUNCIONES AUXILIARES SECURITY DEFINER STABLE (SIN RECURSIÓN RLS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_current_user_instructor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = (SELECT auth.uid())
      AND u.is_instructor = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_course_instructor(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = p_course_id
      AND c.instructor_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_course_published(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = p_course_id
      AND c.is_published = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_enrolled_in_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.course_id = p_course_id
      AND e.student_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_enrollment(p_enrollment_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.id = p_enrollment_id
      AND e.student_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_lesson(p_section_id UUID, p_is_free_preview BOOLEAN)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sections s
    JOIN public.courses c ON c.id = s.course_id
    WHERE s.id = p_section_id
      AND (
        c.instructor_id = (SELECT auth.uid())
        OR (
          c.is_published = TRUE
          AND (
            p_is_free_preview = TRUE
            OR EXISTS (
              SELECT 1
              FROM public.enrollments e
              WHERE e.course_id = c.id
                AND e.student_id = (SELECT auth.uid())
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_section_instructor(p_section_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sections s
    JOIN public.courses c ON c.id = s.course_id
    WHERE s.id = p_section_id
      AND c.instructor_id = (SELECT auth.uid())
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_current_user_instructor() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_course_instructor(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_course_published(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_enrolled_in_course(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owns_enrollment(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_lesson(UUID, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_section_instructor(UUID) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. RECREAR POLÍTICAS RLS OPTIMIZADAS CON initPlan ((SELECT auth.uid()))
-- -----------------------------------------------------------------------------

-- 3.1 public.areas
ALTER TABLE public.areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_areas_select"
  ON public.areas FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- 3.2 public.users
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_users_select"
  ON public.users FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "rls_users_insert_self"
  ON public.users FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "rls_users_update_self"
  ON public.users FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- 3.3 public.social_profiles
ALTER TABLE public.social_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_social_profiles_select"
  ON public.social_profiles FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "rls_social_profiles_insert_self"
  ON public.social_profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "rls_social_profiles_update_self"
  ON public.social_profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 3.4 public.courses
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_courses_select"
  ON public.courses FOR SELECT
  TO anon, authenticated
  USING (is_published = TRUE OR instructor_id = (SELECT auth.uid()));

CREATE POLICY "rls_courses_insert_instructor"
  ON public.courses FOR INSERT
  TO authenticated
  WITH CHECK (
    instructor_id = (SELECT auth.uid())
    AND public.is_current_user_instructor()
  );

CREATE POLICY "rls_courses_update_instructor"
  ON public.courses FOR UPDATE
  TO authenticated
  USING (instructor_id = (SELECT auth.uid()))
  WITH CHECK (instructor_id = (SELECT auth.uid()));

CREATE POLICY "rls_courses_delete_instructor"
  ON public.courses FOR DELETE
  TO authenticated
  USING (instructor_id = (SELECT auth.uid()));

-- 3.5 public.sections (sin recursión sobre courses)
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_sections_select"
  ON public.sections FOR SELECT
  TO anon, authenticated
  USING (
    public.is_course_published(course_id)
    OR public.is_course_instructor(course_id)
  );

CREATE POLICY "rls_sections_insert_instructor"
  ON public.sections FOR INSERT
  TO authenticated
  WITH CHECK (public.is_course_instructor(course_id));

CREATE POLICY "rls_sections_update_instructor"
  ON public.sections FOR UPDATE
  TO authenticated
  USING (public.is_course_instructor(course_id))
  WITH CHECK (public.is_course_instructor(course_id));

CREATE POLICY "rls_sections_delete_instructor"
  ON public.sections FOR DELETE
  TO authenticated
  USING (public.is_course_instructor(course_id));

-- 3.6 public.lessons (sin recursión cruzada entre courses/sections/enrollments)
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_lessons_select"
  ON public.lessons FOR SELECT
  TO anon, authenticated
  USING (public.can_access_lesson(section_id, is_free_preview));

CREATE POLICY "rls_lessons_insert_instructor"
  ON public.lessons FOR INSERT
  TO authenticated
  WITH CHECK (public.is_section_instructor(section_id));

CREATE POLICY "rls_lessons_update_instructor"
  ON public.lessons FOR UPDATE
  TO authenticated
  USING (public.is_section_instructor(section_id))
  WITH CHECK (public.is_section_instructor(section_id));

CREATE POLICY "rls_lessons_delete_instructor"
  ON public.lessons FOR DELETE
  TO authenticated
  USING (public.is_section_instructor(section_id));

-- 3.7 public.course_favorites
-- Garantiza DEFAULT auth.uid() sin relajar en absoluto la política RLS estricta
ALTER TABLE public.course_favorites
  ALTER COLUMN user_id SET DEFAULT auth.uid();

ALTER TABLE public.course_favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_course_favorites_select_self"
  ON public.course_favorites FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "rls_course_favorites_insert_self"
  ON public.course_favorites FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "rls_course_favorites_update_self"
  ON public.course_favorites FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "rls_course_favorites_delete_self"
  ON public.course_favorites FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 3.8 public.enrollments (sin recursión hacia courses)
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_enrollments_select"
  ON public.enrollments FOR SELECT
  TO authenticated
  USING (
    student_id = (SELECT auth.uid())
    OR public.is_course_instructor(course_id)
  );

CREATE POLICY "rls_enrollments_insert_self"
  ON public.enrollments FOR INSERT
  TO authenticated
  WITH CHECK (student_id = (SELECT auth.uid()));

CREATE POLICY "rls_enrollments_update_self"
  ON public.enrollments FOR UPDATE
  TO authenticated
  USING (student_id = (SELECT auth.uid()))
  WITH CHECK (student_id = (SELECT auth.uid()));

CREATE POLICY "rls_enrollments_delete_self"
  ON public.enrollments FOR DELETE
  TO authenticated
  USING (student_id = (SELECT auth.uid()));

-- 3.9 public.lesson_progress
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_lesson_progress_select_self"
  ON public.lesson_progress FOR SELECT
  TO authenticated
  USING (public.owns_enrollment(enrollment_id));

CREATE POLICY "rls_lesson_progress_insert_self"
  ON public.lesson_progress FOR INSERT
  TO authenticated
  WITH CHECK (public.owns_enrollment(enrollment_id));

CREATE POLICY "rls_lesson_progress_update_self"
  ON public.lesson_progress FOR UPDATE
  TO authenticated
  USING (public.owns_enrollment(enrollment_id))
  WITH CHECK (public.owns_enrollment(enrollment_id));

CREATE POLICY "rls_lesson_progress_delete_self"
  ON public.lesson_progress FOR DELETE
  TO authenticated
  USING (public.owns_enrollment(enrollment_id));

-- 3.10 public.instructor_teaching_areas
ALTER TABLE public.instructor_teaching_areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_teaching_areas_select"
  ON public.instructor_teaching_areas FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "rls_teaching_areas_insert_self"
  ON public.instructor_teaching_areas FOR INSERT
  TO authenticated
  WITH CHECK (instructor_id = (SELECT auth.uid()));

CREATE POLICY "rls_teaching_areas_update_self"
  ON public.instructor_teaching_areas FOR UPDATE
  TO authenticated
  USING (instructor_id = (SELECT auth.uid()))
  WITH CHECK (instructor_id = (SELECT auth.uid()));

CREATE POLICY "rls_teaching_areas_delete_self"
  ON public.instructor_teaching_areas FOR DELETE
  TO authenticated
  USING (instructor_id = (SELECT auth.uid()));

-- 3.11 public.direct_messages
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rls_direct_messages_select_participants"
  ON public.direct_messages FOR SELECT
  TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    OR receiver_id = (SELECT auth.uid())
  );

CREATE POLICY "rls_direct_messages_insert_sender"
  ON public.direct_messages FOR INSERT
  TO authenticated
  WITH CHECK (sender_id = (SELECT auth.uid()));

CREATE POLICY "rls_direct_messages_update_receiver"
  ON public.direct_messages FOR UPDATE
  TO authenticated
  USING (receiver_id = (SELECT auth.uid()))
  WITH CHECK (receiver_id = (SELECT auth.uid()));

-- 3.12 public.archivos y public.archivo_contenido (si existen en la instancia)
DO $$
BEGIN
  IF to_regclass('public.archivos') IS NOT NULL THEN
    ALTER TABLE public.archivos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "rls_archivos_select"
      ON public.archivos FOR SELECT
      TO anon, authenticated
      USING (TRUE);
    CREATE POLICY "rls_archivos_insert_auth"
      ON public.archivos FOR INSERT
      TO authenticated
      WITH CHECK (usuario_id IS NULL OR usuario_id = (SELECT auth.uid()));
    CREATE POLICY "rls_archivos_update_self"
      ON public.archivos FOR UPDATE
      TO authenticated
      USING (usuario_id = (SELECT auth.uid()))
      WITH CHECK (usuario_id = (SELECT auth.uid()));
    CREATE POLICY "rls_archivos_delete_self"
      ON public.archivos FOR DELETE
      TO authenticated
      USING (usuario_id = (SELECT auth.uid()));
  END IF;

  IF to_regclass('public.archivo_contenido') IS NOT NULL THEN
    ALTER TABLE public.archivo_contenido ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "rls_archivo_contenido_select"
      ON public.archivo_contenido FOR SELECT
      TO anon, authenticated
      USING (TRUE);
    CREATE POLICY "rls_archivo_contenido_insert_auth"
      ON public.archivo_contenido FOR INSERT
      TO authenticated
      WITH CHECK (TRUE);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. ÍNDICES COMPUESTOS PARA RLS Y CATÁLOGO + ANALYZE
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_enrollments_course_student
  ON public.enrollments (course_id, student_id);

CREATE INDEX IF NOT EXISTS idx_enrollments_student_course
  ON public.enrollments (student_id, course_id);

CREATE INDEX IF NOT EXISTS idx_course_favorites_user_course
  ON public.course_favorites (user_id, course_id);

CREATE INDEX IF NOT EXISTS idx_lessons_section_preview
  ON public.lessons (section_id, is_free_preview);

CREATE INDEX IF NOT EXISTS idx_sections_course_sort
  ON public.sections (course_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_courses_published_created
  ON public.courses (is_published, created_at DESC)
  WHERE is_published = TRUE;

-- -----------------------------------------------------------------------------
-- 5. FUNCIÓN RPC LIGERA DEL CATÁLOGO: public.get_catalog_summary()
--    Devuelve en 1 sola consulta todos los cursos publicados con sus conteos,
--    área, docente y estado favorito, SIN transferir content_url/markdown/BYTEA.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_catalog_summary()
RETURNS TABLE (
  id                           UUID,
  instructor_id                UUID,
  area_id                      UUID,
  title                        TEXT,
  slug                         TEXT,
  description                  TEXT,
  thumbnail_url                TEXT,
  thumbnail_archivo_id         UUID,
  is_published                 BOOLEAN,
  created_at                   TIMESTAMPTZ,
  updated_at                   TIMESTAMPTZ,
  area_name                    TEXT,
  area_slug                    TEXT,
  area_icon_name               TEXT,
  instructor_name              TEXT,
  instructor_email             TEXT,
  instructor_avatar_url        TEXT,
  instructor_avatar_archivo_id UUID,
  sections_count               INTEGER,
  lessons_count                INTEGER,
  preview_lessons_count        INTEGER,
  total_duration_seconds       INTEGER,
  enrolled_count               INTEGER,
  is_favorite                  BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH current_uid AS (
    SELECT auth.uid() AS uid
  ),
  sec_stats AS (
    SELECT
      s.course_id,
      COUNT(DISTINCT s.id)::INTEGER AS sections_count,
      COUNT(l.id)::INTEGER AS lessons_count,
      COUNT(l.id) FILTER (WHERE l.is_free_preview = TRUE)::INTEGER AS preview_lessons_count,
      COALESCE(SUM(COALESCE(l.duration_seconds, 0)), 0)::INTEGER AS total_duration_seconds
    FROM public.sections s
    LEFT JOIN public.lessons l ON l.section_id = s.id
    GROUP BY s.course_id
  ),
  enr_stats AS (
    SELECT
      e.course_id,
      COUNT(*)::INTEGER AS enrolled_count
    FROM public.enrollments e
    GROUP BY e.course_id
  )
  SELECT
    c.id,
    c.instructor_id,
    c.area_id,
    c.title::TEXT,
    c.slug::TEXT,
    c.description::TEXT,
    c.thumbnail_url::TEXT,
    c.thumbnail_archivo_id,
    c.is_published,
    c.created_at,
    c.updated_at,
    a.name::TEXT                                   AS area_name,
    a.slug::TEXT                                   AS area_slug,
    a.icon_name::TEXT                              AS area_icon_name,
    COALESCE(u.full_name, 'Docente OpenLMS')::TEXT AS instructor_name,
    COALESCE(u.email, 'docente@openlms.edu')::TEXT AS instructor_email,
    sp.avatar_url::TEXT                            AS instructor_avatar_url,
    sp.avatar_archivo_id                           AS instructor_avatar_archivo_id,
    COALESCE(ss.sections_count, 0)                 AS sections_count,
    COALESCE(ss.lessons_count, 0)                  AS lessons_count,
    COALESCE(ss.preview_lessons_count, 0)          AS preview_lessons_count,
    COALESCE(ss.total_duration_seconds, 0)         AS total_duration_seconds,
    COALESCE(es.enrolled_count, 0)                 AS enrolled_count,
    CASE
      WHEN cu.uid IS NULL THEN FALSE
      ELSE EXISTS (
        SELECT 1
        FROM public.course_favorites cf
        WHERE cf.user_id = cu.uid
          AND cf.course_id = c.id
      )
    END AS is_favorite
  FROM public.courses c
  CROSS JOIN current_uid cu
  LEFT JOIN public.areas a            ON a.id = c.area_id
  LEFT JOIN public.users u            ON u.id = c.instructor_id
  LEFT JOIN public.social_profiles sp ON sp.user_id = c.instructor_id
  LEFT JOIN sec_stats ss              ON ss.course_id = c.id
  LEFT JOIN enr_stats es              ON es.course_id = c.id
  WHERE c.is_published = TRUE
  ORDER BY c.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_catalog_summary() TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. PERMISOS EXPLÍCITOS (GRANT) PARA ROLES anon Y authenticated
--    Sin debilitar RLS: cada operación sigue protegida por sus políticas estrictas.
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON
  public.areas,
  public.users,
  public.social_profiles,
  public.courses,
  public.sections,
  public.lessons,
  public.instructor_teaching_areas
TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.course_favorites,
  public.enrollments,
  public.lesson_progress,
  public.instructor_teaching_areas,
  public.direct_messages,
  public.courses,
  public.sections,
  public.lessons,
  public.users,
  public.social_profiles
TO authenticated;

DO $$
BEGIN
  IF to_regclass('public.archivos') IS NOT NULL THEN
    GRANT SELECT ON public.archivos TO anon, authenticated;
    GRANT INSERT, UPDATE, DELETE ON public.archivos TO authenticated;
  END IF;
  IF to_regclass('public.archivo_contenido') IS NOT NULL THEN
    GRANT SELECT ON public.archivo_contenido TO anon, authenticated;
    GRANT INSERT ON public.archivo_contenido TO authenticated;
  END IF;
  IF to_regclass('public.lesson_images') IS NOT NULL THEN
    GRANT SELECT ON public.lesson_images TO anon, authenticated;
    GRANT INSERT, UPDATE, DELETE ON public.lesson_images TO authenticated;
  END IF;
END $$;

-- Actualizar estadísticas del planificador de PostgreSQL
ANALYZE public.areas;
ANALYZE public.users;
ANALYZE public.social_profiles;
ANALYZE public.courses;
ANALYZE public.sections;
ANALYZE public.lessons;
ANALYZE public.enrollments;
ANALYZE public.course_favorites;
ANALYZE public.lesson_progress;
ANALYZE public.instructor_teaching_areas;
ANALYZE public.direct_messages;

COMMIT;
