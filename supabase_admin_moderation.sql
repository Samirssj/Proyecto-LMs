-- =============================================================================
-- OPENLMS — MODERACIÓN AVANZADA DE USUARIOS (SUSPENSIÓN TEMPORAL + ELIMINACIÓN)
-- Archivo: supabase_admin_moderation.sql
--
-- 100% IDEMPOTENTE · SIN DEBILITAR RLS · POSTGRESQL 16 / SUPABASE
-- Prerrequisito: haber ejecutado previamente `supabase_admin_panel.sql`.
--
-- Qué hace este script:
--   1. Añade columnas de suspensión en `public.users` (`suspended_until`,
--      `suspension_reason`, `suspended_at`, `suspended_by`) + índice parcial.
--   2. Refuerza `public.protect_user_admin_flag()` para impedir que cualquier
--      no-administrador modifique `is_admin` o las columnas de suspensión vía
--      PostgREST (`ERRCODE = '42501'`).
--   3. Crea `public.is_current_user_suspended()` y triggers de bloqueo real de
--      escrituras (`courses`, `enrollments`, `direct_messages`, `course_favorites`)
--      para cuentas suspendidas, manteniendo intacta la lectura de su propia
--      fila en `public.users`.
--   4. Actualiza `get_admin_users_list()` y `get_admin_dashboard_summary()` y
--      crea las RPCs `admin_suspend_user`, `admin_unsuspend_user` y
--      `admin_delete_user` (borrando en cascada segura + `auth.users`).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. COLUMNAS DE SUSPENSIÓN EN public.users E ÍNDICE PARCIAL
-- -----------------------------------------------------------------------------
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS suspended_until   TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT        NULL,
  ADD COLUMN IF NOT EXISTS suspended_at      TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS suspended_by      UUID        NULL REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_users_suspended_until
  ON public.users (suspended_until)
  WHERE suspended_until IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. BLINDAJE ANTI-MANIPULACIÓN EN public.users (`trg_protect_user_admin_flag`)
--    Impide que un usuario no administrador altere `is_admin` o cualquier campo
--    de suspensión desde la API cliente (`ERRCODE = '42501'`).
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
    IF (
      COALESCE(NEW.is_admin, FALSE) = TRUE
      OR NEW.suspended_until IS NOT NULL
      OR NEW.suspension_reason IS NOT NULL
      OR NEW.suspended_at IS NOT NULL
      OR NEW.suspended_by IS NOT NULL
    )
    AND v_caller_uid IS NOT NULL
    AND NOT public.is_current_user_admin() THEN
      RAISE EXCEPTION 'Permiso denegado: no puedes asignar privilegios de administrador ni estado de suspensión.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.is_admin IS DISTINCT FROM OLD.is_admin
      OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until
      OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
      OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
      OR NEW.suspended_by IS DISTINCT FROM OLD.suspended_by
    )
    AND v_caller_uid IS NOT NULL
    AND NOT public.is_current_user_admin() THEN
      RAISE EXCEPTION 'Permiso denegado: solo un Administrador General puede modificar el campo is_admin o el estado de suspensión.'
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
-- 3. FUNCIÓN AUXILIAR Y BLOQUEO REAL EN BD PARA CUENTAS SUSPENDIDAS
--    Bloquea escrituras en courses, enrollments, direct_messages y
--    course_favorites para usuarios con `suspended_until > NOW()`, permitiendo
--    siempre leer su propia fila en `public.users`.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_current_user_suspended()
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
      AND u.suspended_until IS NOT NULL
      AND u.suspended_until > NOW()
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_suspended() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_suspended() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.block_suspended_user_writes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := (SELECT auth.uid());
BEGIN
  IF v_caller_uid IS NOT NULL
     AND NOT public.is_current_user_admin()
     AND public.is_current_user_suspended() THEN
    RAISE EXCEPTION 'Cuenta suspendida temporalmente: no puedes realizar operaciones de escritura hasta que finalice tu suspensión.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_suspended_courses_writes ON public.courses;
CREATE TRIGGER trg_block_suspended_courses_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.block_suspended_user_writes();

DROP TRIGGER IF EXISTS trg_block_suspended_enrollments_writes ON public.enrollments;
CREATE TRIGGER trg_block_suspended_enrollments_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.block_suspended_user_writes();

DROP TRIGGER IF EXISTS trg_block_suspended_messages_writes ON public.direct_messages;
CREATE TRIGGER trg_block_suspended_messages_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.block_suspended_user_writes();

DROP TRIGGER IF EXISTS trg_block_suspended_favorites_writes ON public.course_favorites;
CREATE TRIGGER trg_block_suspended_favorites_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.course_favorites
  FOR EACH ROW
  EXECUTE FUNCTION public.block_suspended_user_writes();

-- -----------------------------------------------------------------------------
-- 4. ACTUALIZAR RPCS DE LECTURA ADMINISTRATIVA (INCLUYE SUSPENDIDOS)
-- -----------------------------------------------------------------------------

-- 4.1 public.get_admin_dashboard_summary() -> añade `suspended_users`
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
  v_suspended_users       INTEGER := 0;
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
    COUNT(*) FILTER (WHERE is_admin = TRUE)::INTEGER,
    COUNT(*) FILTER (WHERE suspended_until IS NOT NULL AND suspended_until > NOW())::INTEGER
  INTO
    v_total_users,
    v_total_instructors,
    v_total_students,
    v_total_admins,
    v_suspended_users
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
    'suspended_users', v_suspended_users,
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

-- 4.2 public.get_admin_users_list() -> incluye campos de suspensión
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
  enrollments_count     INTEGER,
  suspended_until       TIMESTAMPTZ,
  suspension_reason     TEXT,
  suspended_at          TIMESTAMPTZ,
  is_suspended          BOOLEAN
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
    COALESCE(es.cnt, 0) AS enrollments_count,
    u.suspended_until,
    u.suspension_reason::TEXT,
    u.suspended_at,
    (u.suspended_until IS NOT NULL AND u.suspended_until > NOW()) AS is_suspended
  FROM public.users u
  LEFT JOIN public.social_profiles sp ON sp.user_id = u.id
  LEFT JOIN created_stats cs ON cs.instructor_id = u.id
  LEFT JOIN enr_stats es ON es.student_id = u.id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_users_list() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_users_list() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. NUEVAS RPCS ADMINISTRATIVAS: SUSPENDER, REACTIVAR Y ELIMINAR USUARIO
-- -----------------------------------------------------------------------------

-- 5.1 public.admin_suspend_user(p_target_user_id, p_suspended_until, p_reason)
CREATE OR REPLACE FUNCTION public.admin_suspend_user(
  p_target_user_id  UUID,
  p_suspended_until TIMESTAMPTZ,
  p_reason          TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := (SELECT auth.uid());
  v_target     RECORD;
  v_reason     TEXT := TRIM(COALESCE(p_reason, ''));
  v_updated    RECORD;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id = v_caller_uid THEN
    RAISE EXCEPTION 'No puedes suspender tu propia cuenta de Administrador.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_suspended_until IS NULL OR p_suspended_until <= NOW() THEN
    RAISE EXCEPTION 'La fecha y hora de término de la suspensión debe ser posterior al momento actual.'
      USING ERRCODE = '22023';
  END IF;

  IF v_reason = '' THEN
    RAISE EXCEPTION 'Debes especificar un motivo claro para la suspensión.'
      USING ERRCODE = '22023';
  END IF;

  SELECT id, email, full_name, is_admin
  INTO v_target
  FROM public.users
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_target.is_admin, FALSE) = TRUE THEN
    RAISE EXCEPTION 'No puedes suspender a otro Administrador General activo. Revoca primero su rol de administrador.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.users
  SET suspended_until   = p_suspended_until,
      suspension_reason = v_reason,
      suspended_at      = NOW(),
      suspended_by      = v_caller_uid,
      updated_at        = NOW()
  WHERE id = p_target_user_id
  RETURNING id, email, full_name, suspended_until, suspension_reason, suspended_at, suspended_by
  INTO v_updated;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'email', v_updated.email,
    'full_name', v_updated.full_name,
    'suspended_until', v_updated.suspended_until,
    'suspension_reason', v_updated.suspension_reason,
    'suspended_at', v_updated.suspended_at,
    'suspended_by', v_updated.suspended_by,
    'is_suspended', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_suspend_user(UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_suspend_user(UUID, TIMESTAMPTZ, TEXT) TO authenticated;

-- 5.2 public.admin_unsuspend_user(p_target_user_id)
CREATE OR REPLACE FUNCTION public.admin_unsuspend_user(
  p_target_user_id UUID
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

  UPDATE public.users
  SET suspended_until   = NULL,
      suspension_reason = NULL,
      suspended_at      = NULL,
      suspended_by      = NULL,
      updated_at        = NOW()
  WHERE id = p_target_user_id
  RETURNING id, email, full_name, updated_at
  INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'email', v_updated.email,
    'full_name', v_updated.full_name,
    'is_suspended', FALSE,
    'updated_at', v_updated.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_unsuspend_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_unsuspend_user(UUID) TO authenticated;

-- 5.3 public.admin_delete_user(p_target_user_id)
CREATE OR REPLACE FUNCTION public.admin_delete_user(
  p_target_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid            UUID := (SELECT auth.uid());
  v_target                RECORD;
  v_deleted_courses_count INTEGER := 0;
  v_storage_paths         TEXT[]  := ARRAY[]::TEXT[];
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: se requiere rol de Administrador General.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id = v_caller_uid THEN
    RAISE EXCEPTION 'No puedes eliminar tu propia cuenta de Administrador.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT id, email, full_name, is_admin
  INTO v_target
  FROM public.users
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_target.is_admin, FALSE) = TRUE THEN
    RAISE EXCEPTION 'No puedes eliminar una cuenta con rol de Administrador General. Revoca primero su rol de administrador.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_deleted_courses_count
  FROM public.courses
  WHERE instructor_id = p_target_user_id;

  -- Recolectar rutas físicas de Storage pertenecientes a los cursos del usuario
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
    JOIN public.courses c ON c.id = s.course_id
    WHERE c.instructor_id = p_target_user_id
      AND NULLIF(TRIM(COALESCE(la.storage_path, '')), '') IS NOT NULL;
  END IF;

  -- 1. Progreso de lecciones (de sus matrículas y de sus cursos)
  DELETE FROM public.lesson_progress
  WHERE enrollment_id IN (
    SELECT e.id
    FROM public.enrollments e
    WHERE e.student_id = p_target_user_id
       OR e.course_id IN (SELECT c.id FROM public.courses c WHERE c.instructor_id = p_target_user_id)
  )
  OR lesson_id IN (
    SELECT l.id
    FROM public.lessons l
    JOIN public.sections s ON s.id = l.section_id
    JOIN public.courses c ON c.id = s.course_id
    WHERE c.instructor_id = p_target_user_id
  );

  -- 2. Mensajes directos (emisor, receptor o cursos propios)
  DELETE FROM public.direct_messages
  WHERE sender_id = p_target_user_id
     OR receiver_id = p_target_user_id
     OR course_id IN (SELECT c.id FROM public.courses c WHERE c.instructor_id = p_target_user_id);

  -- 3. Favoritos (propios o hacia sus cursos)
  DELETE FROM public.course_favorites
  WHERE user_id = p_target_user_id
     OR course_id IN (SELECT c.id FROM public.courses c WHERE c.instructor_id = p_target_user_id);

  -- 4. Matrículas (propias o en sus cursos)
  DELETE FROM public.enrollments
  WHERE student_id = p_target_user_id
     OR course_id IN (SELECT c.id FROM public.courses c WHERE c.instructor_id = p_target_user_id);

  -- 5. Áreas de enseñanza del docente
  DELETE FROM public.instructor_teaching_areas
  WHERE instructor_id = p_target_user_id;

  -- 6. Cursos del docente (cascada a sections, lessons y lesson_attachments)
  DELETE FROM public.courses
  WHERE instructor_id = p_target_user_id;

  -- 7. Perfil social
  DELETE FROM public.social_profiles
  WHERE user_id = p_target_user_id;

  -- 8. Archivos binarios propios (si las tablas existen)
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'archivo_contenido'
  ) AND EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'archivos'
  ) THEN
    EXECUTE '
      DELETE FROM public.archivo_contenido
      WHERE archivo_id IN (
        SELECT id FROM public.archivos WHERE usuario_id = $1
      )
    ' USING p_target_user_id;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'archivos'
  ) THEN
    EXECUTE 'DELETE FROM public.archivos WHERE usuario_id = $1'
      USING p_target_user_id;
  END IF;

  -- 9. Preservar registros de auditoría desvinculando FK si aplica
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'access_audit_logs'
  ) THEN
    EXECUTE 'UPDATE public.access_audit_logs SET user_id = NULL WHERE user_id = $1'
      USING p_target_user_id;
  END IF;

  -- 10. Desvincular referencias de moderación de otras cuentas
  UPDATE public.users
  SET suspended_by = NULL
  WHERE suspended_by = p_target_user_id;

  -- 11. Eliminar perfil en public.users y cuenta definitiva en auth.users
  DELETE FROM public.users WHERE id = p_target_user_id;
  DELETE FROM auth.users WHERE id = p_target_user_id;

  RETURN jsonb_build_object(
    'deleted_user_id', p_target_user_id,
    'deleted_email', v_target.email,
    'deleted_courses_count', v_deleted_courses_count,
    'storage_paths', to_jsonb(v_storage_paths)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated;

ANALYZE public.users;

COMMIT;
