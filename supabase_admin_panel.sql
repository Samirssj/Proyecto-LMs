-- =============================================================================
-- OPENLMS — MÓDULO DE ADMINISTRADOR GENERAL (RBAC ESTRICTO + RPCS EJECUTIVAS)
-- Archivo: supabase_admin_panel.sql
--
-- 100% IDEMPOTENTE · SIN DEBILITAR RLS · POSTGRESQL 16 / SUPABASE
--
-- Qué hace este script:
--   1. Agrega `public.users.is_admin` (BOOLEAN NOT NULL DEFAULT FALSE), crea
--      índice parcial `idx_users_is_admin` y asigna como administrador inicial
--      a `samircenfe17@gmail.com`.
--   2. Crea la función auxiliar SECURITY DEFINER `public.is_current_user_admin()`
--      optimizada con initPlan (`(SELECT auth.uid())`) y sin recursión RLS.
--   3. Crea el trigger `trg_protect_user_admin_flag` (BEFORE INSERT OR UPDATE
--      ON public.users) que bloquea con ERRCODE '42501' cualquier intento de
--      auto-escalada de privilegios vía PostgREST / cliente autenticado.
--   4. Añade políticas RLS administrativas sobre `public.areas`, `public.courses`,
--      `public.sections`, `public.lessons`, `public.lesson_attachments` y
--      `storage.objects` (bucket `course-media`) sin debilitar las políticas
--      existentes de estudiantes ni docentes.
--   5. Crea 8 RPCs ligeras y estrictamente protegidas (ERRCODE '42501' para no
--      administradores) sin modificar get_catalog_summary(), get_course_outline(),
--      get_lesson_content() ni get_instructor_studio_summary().
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. COLUMNA `is_admin`, ÍNDICE PARCIAL Y ASIGNACIÓN INICIAL
-- -----------------------------------------------------------------------------
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_users_is_admin
  ON public.users (id)
  WHERE is_admin = TRUE;

UPDATE public.users
SET is_admin = TRUE,
    updated_at = NOW()
WHERE LOWER(email) = 'samircenfe17@gmail.com';

-- -----------------------------------------------------------------------------
-- 2. FUNCIÓN AUXILIAR OPTIMIZADA (initPlan, SIN RECURSIÓN RLS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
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
      AND u.is_admin = TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. TRIGGER ANTI-ESCALADA DE PRIVILEGIOS EN public.users
--    Impide que un estudiante o docente se auto-asigne is_admin = TRUE mediante
--    INSERT o UPDATE desde la API cliente (PostgREST).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_user_admin_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := (SELECT auth.uid());
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_admin, FALSE) = TRUE
       AND v_caller_uid IS NOT NULL
       AND NOT public.is_current_user_admin() THEN
      RAISE EXCEPTION 'Permiso denegado: no puedes crear un usuario con privilegios de administrador.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.is_admin IS DISTINCT FROM OLD.is_admin
       AND v_caller_uid IS NOT NULL
       AND NOT public.is_current_user_admin() THEN
      RAISE EXCEPTION 'Permiso denegado: solo un Administrador General puede modificar el campo is_admin.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_admin_flag ON public.users;

CREATE TRIGGER trg_protect_user_admin_flag
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_admin_flag();

-- -----------------------------------------------------------------------------
-- 4. POLÍTICAS RLS ADMINISTRATIVAS (SIN DEBILITAR LAS DE USUARIOS NORMALES)
-- -----------------------------------------------------------------------------

-- 4.1 public.areas (SELECT, INSERT, UPDATE, DELETE para administradores)
GRANT INSERT, UPDATE, DELETE ON public.areas TO authenticated;

DROP POLICY IF EXISTS "rls_areas_admin_select" ON public.areas;
DROP POLICY IF EXISTS "rls_areas_admin_insert" ON public.areas;
DROP POLICY IF EXISTS "rls_areas_admin_update" ON public.areas;
DROP POLICY IF EXISTS "rls_areas_admin_delete" ON public.areas;

CREATE POLICY "rls_areas_admin_select"
  ON public.areas FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

CREATE POLICY "rls_areas_admin_insert"
  ON public.areas FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

CREATE POLICY "rls_areas_admin_update"
  ON public.areas FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

CREATE POLICY "rls_areas_admin_delete"
  ON public.areas FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- 4.2 public.courses (SELECT, UPDATE, DELETE para moderación administrativa)
DROP POLICY IF EXISTS "rls_courses_admin_select" ON public.courses;
DROP POLICY IF EXISTS "rls_courses_admin_update" ON public.courses;
DROP POLICY IF EXISTS "rls_courses_admin_delete" ON public.courses;

CREATE POLICY "rls_courses_admin_select"
  ON public.courses FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

CREATE POLICY "rls_courses_admin_update"
  ON public.courses FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

CREATE POLICY "rls_courses_admin_delete"
  ON public.courses FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- 4.3 Moderación en cascada sobre sections, lessons y lesson_attachments
DROP POLICY IF EXISTS "rls_sections_admin_all" ON public.sections;
CREATE POLICY "rls_sections_admin_all"
  ON public.sections FOR ALL
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "rls_lessons_admin_all" ON public.lessons;
CREATE POLICY "rls_lessons_admin_all"
  ON public.lessons FOR ALL
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'lesson_attachments'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS "rls_lesson_attachments_admin_all" ON public.lesson_attachments';
    EXECUTE '
      CREATE POLICY "rls_lesson_attachments_admin_all"
        ON public.lesson_attachments FOR ALL
        TO authenticated
        USING (public.is_current_user_admin())
        WITH CHECK (public.is_current_user_admin())
    ';
  END IF;
END $$;

-- 4.4 Permiso de eliminación de archivos en Supabase Storage (course-media) para administradores
DROP POLICY IF EXISTS "openlms_course_media_delete_admin" ON storage.objects;
CREATE POLICY "openlms_course_media_delete_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'course-media'
    AND public.is_current_user_admin()
  );

-- -----------------------------------------------------------------------------
-- 5. RPCS LIGERAS EXCLUSIVAS PARA EL ADMINISTRADOR GENERAL
-- -----------------------------------------------------------------------------

-- 5.1 public.get_admin_dashboard_summary() -> JSONB
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_users           INTEGER := 0;
  v_total_instructors     INTEGER := 0;
  v_total_students        INTEGER := 0;
  v_total_admins          INTEGER := 0;
  v_total_courses         INTEGER := 0;
  v_published_courses     INTEGER := 0;
  v_draft_courses         INTEGER := 0;
  v_total_enrollments     INTEGER := 0;
  v_completed_enrollments INTEGER := 0;
  v_total_areas           INTEGER := 0;
  v_total_lessons         INTEGER := 0;
  v_total_attachments     INTEGER := 0;
  v_total_messages        INTEGER := 0;
  v_areas_breakdown       JSONB   := '[]'::JSONB;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_instructor = TRUE)::INTEGER,
    COUNT(*) FILTER (WHERE is_instructor = FALSE)::INTEGER,
    COUNT(*) FILTER (WHERE is_admin = TRUE)::INTEGER
  INTO
    v_total_users,
    v_total_instructors,
    v_total_students,
    v_total_admins
  FROM public.users;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_published = TRUE)::INTEGER,
    COUNT(*) FILTER (WHERE is_published = FALSE)::INTEGER
  INTO
    v_total_courses,
    v_published_courses,
    v_draft_courses
  FROM public.courses;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (
      WHERE completed_at IS NOT NULL OR COALESCE(progress_percent, 0) >= 100
    )::INTEGER
  INTO
    v_total_enrollments,
    v_completed_enrollments
  FROM public.enrollments;

  SELECT COUNT(*)::INTEGER INTO v_total_areas FROM public.areas;
  SELECT COUNT(*)::INTEGER INTO v_total_lessons FROM public.lessons;
  SELECT COUNT(*)::INTEGER INTO v_total_messages FROM public.direct_messages;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'lesson_attachments'
  ) THEN
    EXECUTE 'SELECT COUNT(*)::INTEGER FROM public.lesson_attachments'
      INTO v_total_attachments;
  END IF;

  WITH course_enr AS (
    SELECT e.course_id, COUNT(*)::INTEGER AS enr_count
    FROM public.enrollments e
    GROUP BY e.course_id
  ),
  area_stats AS (
    SELECT
      a.id AS area_id,
      a.name::TEXT AS area_name,
      a.slug::TEXT AS area_slug,
      COUNT(c.id)::INTEGER AS courses_count,
      COUNT(c.id) FILTER (WHERE c.is_published = TRUE)::INTEGER AS published_courses_count,
      COALESCE(SUM(COALESCE(ce.enr_count, 0)), 0)::INTEGER AS enrollments_count
    FROM public.areas a
    LEFT JOIN public.courses c ON c.area_id = a.id
    LEFT JOIN course_enr ce ON ce.course_id = c.id
    GROUP BY a.id, a.name, a.slug
    ORDER BY courses_count DESC, enrollments_count DESC, a.name ASC
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'area_id', s.area_id,
        'area_name', s.area_name,
        'area_slug', s.area_slug,
        'courses_count', s.courses_count,
        'published_courses_count', s.published_courses_count,
        'enrollments_count', s.enrollments_count
      )
    ),
    '[]'::JSONB
  )
  INTO v_areas_breakdown
  FROM area_stats s;

  RETURN jsonb_build_object(
    'total_users', v_total_users,
    'total_instructors', v_total_instructors,
    'total_students', v_total_students,
    'total_admins', v_total_admins,
    'total_courses', v_total_courses,
    'published_courses', v_published_courses,
    'draft_courses', v_draft_courses,
    'total_enrollments', v_total_enrollments,
    'completed_enrollments', v_completed_enrollments,
    'total_areas', v_total_areas,
    'total_lessons', v_total_lessons,
    'total_attachments', v_total_attachments,
    'total_messages', v_total_messages,
    'areas_breakdown', v_areas_breakdown
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary() TO authenticated;

-- 5.2 public.get_admin_users_list() -> TABLE
DROP FUNCTION IF EXISTS public.get_admin_users_list();

CREATE OR REPLACE FUNCTION public.get_admin_users_list()
RETURNS TABLE (
  id                    UUID,
  email                 TEXT,
  full_name             TEXT,
  auth_provider         TEXT,
  is_instructor         BOOLEAN,
  is_admin              BOOLEAN,
  created_at            TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ,
  avatar_url            TEXT,
  avatar_archivo_id     UUID,
  courses_created_count INTEGER,
  enrollments_count     INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH created_stats AS (
    SELECT c.instructor_id, COUNT(*)::INTEGER AS cnt
    FROM public.courses c
    GROUP BY c.instructor_id
  ),
  enr_stats AS (
    SELECT e.student_id, COUNT(*)::INTEGER AS cnt
    FROM public.enrollments e
    GROUP BY e.student_id
  )
  SELECT
    u.id,
    u.email::TEXT,
    u.full_name::TEXT,
    COALESCE(u.auth_provider::TEXT, 'local') AS auth_provider,
    COALESCE(u.is_instructor, FALSE) AS is_instructor,
    COALESCE(u.is_admin, FALSE) AS is_admin,
    u.created_at,
    u.updated_at,
    CASE
      WHEN sp.avatar_archivo_id IS NOT NULL
           AND LEFT(COALESCE(sp.avatar_url, ''), 5) = 'data:'
        THEN NULL
      ELSE sp.avatar_url::TEXT
    END AS avatar_url,
    sp.avatar_archivo_id,
    COALESCE(cs.cnt, 0) AS courses_created_count,
    COALESCE(es.cnt, 0) AS enrollments_count
  FROM public.users u
  LEFT JOIN public.social_profiles sp ON sp.user_id = u.id
  LEFT JOIN created_stats cs ON cs.instructor_id = u.id
  LEFT JOIN enr_stats es ON es.student_id = u.id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_users_list() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_users_list() TO authenticated;

-- 5.3 public.get_admin_courses_list() -> TABLE (sin columnas pesadas)
DROP FUNCTION IF EXISTS public.get_admin_courses_list();

CREATE OR REPLACE FUNCTION public.get_admin_courses_list()
RETURNS TABLE (
  id                   UUID,
  instructor_id        UUID,
  instructor_name      TEXT,
  instructor_email     TEXT,
  area_id              UUID,
  area_name            TEXT,
  area_slug            TEXT,
  title                TEXT,
  slug                 TEXT,
  thumbnail_url        TEXT,
  thumbnail_archivo_id UUID,
  is_published         BOOLEAN,
  sections_count       INTEGER,
  lessons_count        INTEGER,
  enrolled_count       INTEGER,
  created_at           TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH sec_stats AS (
    SELECT
      s.course_id,
      COUNT(DISTINCT s.id)::INTEGER AS sections_count,
      COUNT(l.id)::INTEGER AS lessons_count
    FROM public.sections s
    LEFT JOIN public.lessons l ON l.section_id = s.id
    GROUP BY s.course_id
  ),
  enr_stats AS (
    SELECT e.course_id, COUNT(*)::INTEGER AS enrolled_count
    FROM public.enrollments e
    GROUP BY e.course_id
  )
  SELECT
    c.id,
    c.instructor_id,
    COALESCE(u.full_name::TEXT, 'Docente OpenLMS') AS instructor_name,
    COALESCE(u.email::TEXT, '') AS instructor_email,
    c.area_id,
    COALESCE(a.name::TEXT, 'General') AS area_name,
    COALESCE(a.slug::TEXT, '') AS area_slug,
    c.title::TEXT,
    c.slug::TEXT,
    CASE
      WHEN c.thumbnail_archivo_id IS NOT NULL
           AND LEFT(COALESCE(c.thumbnail_url, ''), 5) = 'data:'
        THEN NULL
      ELSE c.thumbnail_url::TEXT
    END AS thumbnail_url,
    c.thumbnail_archivo_id,
    COALESCE(c.is_published, FALSE) AS is_published,
    COALESCE(ss.sections_count, 0) AS sections_count,
    COALESCE(ss.lessons_count, 0) AS lessons_count,
    COALESCE(es.enrolled_count, 0) AS enrolled_count,
    c.created_at,
    c.updated_at
  FROM public.courses c
  LEFT JOIN public.users u ON u.id = c.instructor_id
  LEFT JOIN public.areas a ON a.id = c.area_id
  LEFT JOIN sec_stats ss ON ss.course_id = c.id
  LEFT JOIN enr_stats es ON es.course_id = c.id
  ORDER BY c.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_courses_list() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_courses_list() TO authenticated;

-- 5.4 public.admin_update_user_roles(p_target_user_id, p_is_instructor, p_is_admin)
CREATE OR REPLACE FUNCTION public.admin_update_user_roles(
  p_target_user_id UUID,
  p_is_instructor  BOOLEAN,
  p_is_admin       BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid    UUID := (SELECT auth.uid());
  v_target        RECORD;
  v_other_admins  INTEGER := 0;
  v_updated       RECORD;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, is_instructor, is_admin
  INTO v_target
  FROM public.users
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  -- Proteger contra quedarse sin administradores activos (especialmente auto-revocación)
  IF v_target.is_admin = TRUE AND COALESCE(p_is_admin, FALSE) = FALSE THEN
    SELECT COUNT(*)::INTEGER
    INTO v_other_admins
    FROM public.users
    WHERE is_admin = TRUE
      AND id <> p_target_user_id;

    IF v_other_admins = 0 THEN
      IF p_target_user_id = v_caller_uid THEN
        RAISE EXCEPTION 'No puedes quitarte el rol de Administrador porque eres el único administrador activo del sistema.'
          USING ERRCODE = 'P0001';
      ELSE
        RAISE EXCEPTION 'Debe existir al menos un Administrador General activo en la plataforma.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  UPDATE public.users
  SET is_instructor = COALESCE(p_is_instructor, is_instructor),
      is_admin      = COALESCE(p_is_admin, is_admin),
      updated_at    = NOW()
  WHERE id = p_target_user_id
  RETURNING id, email, full_name, is_instructor, is_admin, updated_at
  INTO v_updated;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'email', v_updated.email,
    'full_name', v_updated.full_name,
    'is_instructor', v_updated.is_instructor,
    'is_admin', v_updated.is_admin,
    'updated_at', v_updated.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user_roles(UUID, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user_roles(UUID, BOOLEAN, BOOLEAN) TO authenticated;

-- 5.5 public.admin_toggle_course_publish(p_course_id, p_is_published)
CREATE OR REPLACE FUNCTION public.admin_toggle_course_publish(
  p_course_id   UUID,
  p_is_published BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated RECORD;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.courses
  SET is_published = p_is_published,
      updated_at   = NOW()
  WHERE id = p_course_id
  RETURNING id, title, is_published, updated_at
  INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Curso no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'title', v_updated.title,
    'is_published', v_updated.is_published,
    'updated_at', v_updated.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_toggle_course_publish(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_toggle_course_publish(UUID, BOOLEAN) TO authenticated;

-- 5.6 public.admin_delete_course(p_course_id)
--     Elimina el curso y devuelve los storage_path de lesson_attachments para
--     limpiar también los objetos físicos en el bucket `course-media`.
CREATE OR REPLACE FUNCTION public.admin_delete_course(
  p_course_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_storage_paths TEXT[] := ARRAY[]::TEXT[];
  v_deleted_title TEXT;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  SELECT title INTO v_deleted_title
  FROM public.courses
  WHERE id = p_course_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Curso no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'lesson_attachments'
  ) THEN
    SELECT COALESCE(array_agg(DISTINCT la.storage_path), ARRAY[]::TEXT[])
    INTO v_storage_paths
    FROM public.lesson_attachments la
    JOIN public.lessons l ON l.id = la.lesson_id
    JOIN public.sections s ON s.id = l.section_id
    WHERE s.course_id = p_course_id
      AND NULLIF(TRIM(COALESCE(la.storage_path, '')), '') IS NOT NULL;
  END IF;

  -- Limpieza explícita de dependencias para evitar cualquier bloqueo FK
  DELETE FROM public.lesson_progress
  WHERE lesson_id IN (
    SELECT l.id
    FROM public.lessons l
    JOIN public.sections s ON s.id = l.section_id
    WHERE s.course_id = p_course_id
  )
  OR enrollment_id IN (
    SELECT e.id FROM public.enrollments e WHERE e.course_id = p_course_id
  );

  DELETE FROM public.direct_messages WHERE course_id = p_course_id;
  DELETE FROM public.course_favorites WHERE course_id = p_course_id;
  DELETE FROM public.enrollments WHERE course_id = p_course_id;

  DELETE FROM public.courses WHERE id = p_course_id;

  RETURN jsonb_build_object(
    'deleted_course_id', p_course_id,
    'deleted_title', v_deleted_title,
    'storage_paths', to_jsonb(v_storage_paths)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_course(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_course(UUID) TO authenticated;

-- 5.7 public.admin_upsert_area(p_id, p_name, p_slug, p_description, p_icon_name)
CREATE OR REPLACE FUNCTION public.admin_upsert_area(
  p_id          UUID,
  p_name        TEXT,
  p_slug        TEXT,
  p_description TEXT,
  p_icon_name   TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name        TEXT := TRIM(COALESCE(p_name, ''));
  v_slug        TEXT := LOWER(TRIM(COALESCE(p_slug, '')));
  v_description TEXT := NULLIF(TRIM(COALESCE(p_description, '')), '');
  v_icon_name   TEXT := NULLIF(TRIM(COALESCE(p_icon_name, '')), '');
  v_row         RECORD;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'El nombre del área temática es obligatorio.' USING ERRCODE = '22023';
  END IF;

  IF v_slug = '' THEN
    v_slug := REGEXP_REPLACE(LOWER(v_name), '[^a-z0-9]+', '-', 'g');
    v_slug := TRIM(BOTH '-' FROM v_slug);
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.areas (name, slug, description, icon_name)
    VALUES (v_name, v_slug, v_description, COALESCE(v_icon_name, 'BookOpen'))
    RETURNING id, name, slug, description, icon_name, created_at
    INTO v_row;
  ELSE
    UPDATE public.areas
    SET name        = v_name,
        slug        = v_slug,
        description = v_description,
        icon_name   = COALESCE(v_icon_name, icon_name)
    WHERE id = p_id
    RETURNING id, name, slug, description, icon_name, created_at
    INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Área temática no encontrada.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'slug', v_row.slug,
    'description', v_row.description,
    'icon_name', v_row.icon_name,
    'created_at', v_row.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_area(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_area(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 5.8 public.admin_delete_area(p_area_id)
CREATE OR REPLACE FUNCTION public.admin_delete_area(
  p_area_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_courses_count INTEGER := 0;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.areas WHERE id = p_area_id) THEN
    RAISE EXCEPTION 'Área temática no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_courses_count
  FROM public.courses
  WHERE area_id = p_area_id;

  IF v_courses_count > 0 THEN
    RAISE EXCEPTION 'No se puede eliminar esta área temática porque tiene % curso(s) asociado(s). Reasigna o elimina los cursos primero.', v_courses_count
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.instructor_teaching_areas WHERE area_id = p_area_id;
  DELETE FROM public.areas WHERE id = p_area_id;

  RETURN jsonb_build_object('deleted_area_id', p_area_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_area(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_area(UUID) TO authenticated;

ANALYZE public.users;
ANALYZE public.areas;
ANALYZE public.courses;

COMMIT;
