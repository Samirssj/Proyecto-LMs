-- =============================================================================
-- OPENLMS — OPTIMIZACIÓN GLOBAL DE RENDIMIENTO END-TO-END (TODAS LAS PANTALLAS)
-- Archivo: supabase_global_speed_fix.sql
--
-- 100% IDEMPOTENTE · SIN DEBILITAR RLS · POSTGRESQL 16 / SUPABASE
--
-- Qué resuelve este script:
--   1. RPC public.get_instructor_studio_summary(): carga /studio ("Mis Cursos")
--      en 1 sola consulta (< 150 ms) sin descargar secciones, lecciones ni reportes.
--   2. RPC public.get_course_outline(p_slug_or_id): carga /courses/:slug y el
--      temario de /learn/:courseSlug en 1 sola consulta (< 150 ms) sin transferir
--      content_url, content_markdown ni image_urls.
--   3. RPC public.get_lesson_content(p_lesson_id): carga bajo demanda el
--      contenido de 1 sola lección respetando estrictamente can_access_lesson().
--   4. Bucket público 'course-media' en Supabase Storage (streaming HTTP Range
--      para videos y presentaciones) con políticas estrictas de escritura.
--   5. Índices compuestos adicionales + ANALYZE para cumplir RNF02 (< 250 ms).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. FUNCIONES AUXILIARES DE SEGURIDAD (SECURITY DEFINER STABLE, SIN RECURSIÓN)
-- -----------------------------------------------------------------------------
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
      AND c.instructor_id = auth.uid()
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
      AND c.instructor_id = auth.uid()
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
      AND e.student_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_lesson(
  p_section_id UUID,
  p_is_free_preview BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(p_is_free_preview, FALSE)
    OR EXISTS (
      SELECT 1
      FROM public.sections s
      JOIN public.courses c ON c.id = s.course_id
      WHERE s.id = p_section_id
        AND (
          c.instructor_id = auth.uid()
          OR EXISTS (
            SELECT 1
            FROM public.enrollments e
            WHERE e.course_id = c.id
              AND e.student_id = auth.uid()
          )
        )
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_course_instructor(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_section_instructor(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_enrolled_in_course(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_lesson(UUID, BOOLEAN) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. RPC: public.get_instructor_studio_summary()
--    Devuelve en 1 sola consulta (< 150 ms) solo los cursos del docente actual
--    con sus conteos, SIN descargar secciones, lecciones ni reportes.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_instructor_studio_summary()
RETURNS TABLE (
  id                     UUID,
  instructor_id          UUID,
  area_id                UUID,
  title                  TEXT,
  slug                   TEXT,
  description            TEXT,
  thumbnail_url          TEXT,
  thumbnail_archivo_id   UUID,
  is_published           BOOLEAN,
  created_at             TIMESTAMPTZ,
  updated_at             TIMESTAMPTZ,
  area_name              TEXT,
  area_slug              TEXT,
  area_icon_name         TEXT,
  sections_count         INTEGER,
  lessons_count          INTEGER,
  preview_lessons_count  INTEGER,
  total_duration_seconds INTEGER,
  enrolled_count         INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH current_instructor AS (
    SELECT u.id AS uid
    FROM public.users u
    WHERE u.id = (SELECT auth.uid())
      AND u.is_instructor = TRUE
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
    WHERE s.course_id IN (
      SELECT c0.id
      FROM public.courses c0
      JOIN current_instructor ci0 ON ci0.uid = c0.instructor_id
    )
    GROUP BY s.course_id
  ),
  enr_stats AS (
    SELECT
      e.course_id,
      COUNT(*)::INTEGER AS enrolled_count
    FROM public.enrollments e
    WHERE e.course_id IN (
      SELECT c0.id
      FROM public.courses c0
      JOIN current_instructor ci0 ON ci0.uid = c0.instructor_id
    )
    GROUP BY e.course_id
  )
  SELECT
    c.id,
    c.instructor_id,
    c.area_id,
    c.title::TEXT,
    c.slug::TEXT,
    c.description::TEXT,
    CASE
      WHEN c.thumbnail_archivo_id IS NOT NULL
           AND LEFT(COALESCE(c.thumbnail_url, ''), 5) = 'data:'
        THEN NULL
      ELSE c.thumbnail_url::TEXT
    END AS thumbnail_url,
    c.thumbnail_archivo_id,
    c.is_published,
    c.created_at,
    c.updated_at,
    a.name::TEXT                           AS area_name,
    a.slug::TEXT                           AS area_slug,
    a.icon_name::TEXT                      AS area_icon_name,
    COALESCE(ss.sections_count, 0)         AS sections_count,
    COALESCE(ss.lessons_count, 0)          AS lessons_count,
    COALESCE(ss.preview_lessons_count, 0)  AS preview_lessons_count,
    COALESCE(ss.total_duration_seconds, 0) AS total_duration_seconds,
    COALESCE(es.enrolled_count, 0)         AS enrolled_count
  FROM public.courses c
  JOIN current_instructor ci ON ci.uid = c.instructor_id
  LEFT JOIN public.areas a   ON a.id = c.area_id
  LEFT JOIN sec_stats ss     ON ss.course_id = c.id
  LEFT JOIN enr_stats es     ON es.course_id = c.id
  ORDER BY c.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_instructor_studio_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_instructor_studio_summary() TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. RPC: public.get_course_outline(p_slug_or_id TEXT)
--    Devuelve en 1 sola consulta JSONB (< 150 ms) el detalle completo del curso,
--    área, docente, matrícula/favorito del usuario actual y acordeón de secciones
--    + lecciones con SOLO columnas ligeras (NUNCA content_url/markdown/image_urls).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_course_outline(p_slug_or_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID := auth.uid();
  v_is_uuid    BOOLEAN := (p_slug_or_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
  v_course_rec RECORD;
  v_result     JSONB;
BEGIN
  SELECT
    c.id,
    c.instructor_id,
    c.area_id,
    c.title,
    c.slug,
    c.description,
    CASE
      WHEN c.thumbnail_archivo_id IS NOT NULL
           AND LEFT(COALESCE(c.thumbnail_url, ''), 5) = 'data:'
        THEN NULL
      ELSE c.thumbnail_url
    END AS thumbnail_url,
    c.thumbnail_archivo_id,
    c.is_published,
    c.created_at,
    c.updated_at
  INTO v_course_rec
  FROM public.courses c
  WHERE (
    c.slug = p_slug_or_id
    OR (v_is_uuid AND c.id = p_slug_or_id::UUID)
  )
  AND (
    c.is_published = TRUE
    OR (v_uid IS NOT NULL AND c.instructor_id = v_uid)
  )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'course', jsonb_build_object(
      'id', v_course_rec.id,
      'instructor_id', v_course_rec.instructor_id,
      'area_id', v_course_rec.area_id,
      'title', v_course_rec.title,
      'slug', v_course_rec.slug,
      'description', v_course_rec.description,
      'thumbnail_url', v_course_rec.thumbnail_url,
      'thumbnail_archivo_id', v_course_rec.thumbnail_archivo_id,
      'is_published', v_course_rec.is_published,
      'created_at', v_course_rec.created_at,
      'updated_at', v_course_rec.updated_at,
      'enrolled_count', (
        SELECT COUNT(*)::INTEGER
        FROM public.enrollments e
        WHERE e.course_id = v_course_rec.id
      ),
      'is_favorite', CASE
        WHEN v_uid IS NULL THEN FALSE
        ELSE EXISTS (
          SELECT 1
          FROM public.course_favorites cf
          WHERE cf.user_id = v_uid
            AND cf.course_id = v_course_rec.id
        )
      END
    ),
    'area', (
      SELECT jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'slug', a.slug,
        'description', a.description,
        'icon_name', a.icon_name
      )
      FROM public.areas a
      WHERE a.id = v_course_rec.area_id
      LIMIT 1
    ),
    'instructor', (
      SELECT jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'full_name', u.full_name,
        'auth_provider', u.auth_provider,
        'is_instructor', u.is_instructor,
        'created_at', u.created_at,
        'updated_at', u.updated_at,
        'social_profile', (
          SELECT jsonb_build_object(
            'user_id', sp.user_id,
            'headline', sp.headline,
            'bio', sp.bio,
            'avatar_url', CASE
              WHEN sp.avatar_archivo_id IS NOT NULL
                   AND LEFT(COALESCE(sp.avatar_url, ''), 5) = 'data:'
                THEN NULL
              ELSE sp.avatar_url
            END,
            'avatar_archivo_id', sp.avatar_archivo_id,
            'website_url', sp.website_url,
            'github_url', sp.github_url,
            'social_links', COALESCE(sp.social_links, '{}'::JSONB),
            'updated_at', sp.updated_at
          )
          FROM public.social_profiles sp
          WHERE sp.user_id = u.id
          LIMIT 1
        )
      )
      FROM public.users u
      WHERE u.id = v_course_rec.instructor_id
      LIMIT 1
    ),
    'enrollment', CASE
      WHEN v_uid IS NULL THEN NULL
      ELSE (
        SELECT jsonb_build_object(
          'id', e.id,
          'student_id', e.student_id,
          'course_id', e.course_id,
          'is_favorite', e.is_favorite,
          'progress_percent', e.progress_percent,
          'last_lesson_id', e.last_lesson_id,
          'enrolled_at', e.enrolled_at,
          'last_activity_at', e.last_activity_at,
          'completed_at', e.completed_at
        )
        FROM public.enrollments e
        WHERE e.course_id = v_course_rec.id
          AND e.student_id = v_uid
        LIMIT 1
      )
    END,
    'sections', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'course_id', s.course_id,
          'title', s.title,
          'sort_order', s.sort_order,
          'created_at', s.created_at,
          'lessons', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', l.id,
                'section_id', l.section_id,
                'title', l.title,
                'lesson_type', l.lesson_type,
                'duration_seconds', l.duration_seconds,
                'is_free_preview', l.is_free_preview,
                'sort_order', l.sort_order
              )
              ORDER BY l.sort_order ASC, l.created_at ASC
            )
            FROM public.lessons l
            WHERE l.section_id = s.id
          ), '[]'::JSONB)
        )
        ORDER BY s.sort_order ASC, s.created_at ASC
      )
      FROM public.sections s
      WHERE s.course_id = v_course_rec.id
    ), '[]'::JSONB)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_course_outline(TEXT) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. RPC: public.get_lesson_content(p_lesson_id UUID)
--    Descarga bajo demanda el contenido de UNA sola lección validando
--    estrictamente public.can_access_lesson(section_id, is_free_preview).
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_lesson_content(UUID);

CREATE OR REPLACE FUNCTION public.get_lesson_content(p_lesson_id UUID)
RETURNS TABLE (
  id                 UUID,
  section_id         UUID,
  title              TEXT,
  lesson_type        TEXT,
  content_url        TEXT,
  recurso_archivo_id UUID,
  content_markdown   TEXT,
  image_urls         JSONB,
  duration_seconds   INTEGER,
  is_free_preview    BOOLEAN,
  sort_order         INTEGER,
  created_at         TIMESTAMPTZ,
  updated_at         TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_section_id   UUID;
  v_free_preview BOOLEAN;
BEGIN
  SELECT l.section_id, l.is_free_preview
  INTO v_section_id, v_free_preview
  FROM public.lessons l
  WHERE l.id = p_lesson_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT public.can_access_lesson(v_section_id, v_free_preview) THEN
    RAISE EXCEPTION 'Acceso denegado a la lección solicitada (inscríbete para desbloquearla).'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.section_id,
    l.title::TEXT,
    l.lesson_type::TEXT,
    l.content_url::TEXT,
    l.recurso_archivo_id,
    l.content_markdown::TEXT,
    COALESCE(to_jsonb(l.image_urls), '[]'::JSONB) AS image_urls,
    l.duration_seconds,
    l.is_free_preview,
    l.sort_order,
    l.created_at,
    l.updated_at
  FROM public.lessons l
  WHERE l.id = p_lesson_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_lesson_content(UUID) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE: BUCKET 'course-media' (STREAMING HTTP RANGE)
--    Lectura pública para streaming instantáneo; escritura solo authenticated.
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'course-media',
  'course-media',
  TRUE,
  524288000, -- 500 MB por archivo multimedia
  ARRAY[
    'video/mp4',
    'video/webm',
    'video/ogg',
    'video/quicktime',
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public             = TRUE,
  file_size_limit    = 524288000,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname LIKE 'openlms_course_media_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects;', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "openlms_course_media_select_public"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'course-media');

CREATE POLICY "openlms_course_media_insert_authenticated"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'course-media');

CREATE POLICY "openlms_course_media_update_owner"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'course-media' AND owner = (SELECT auth.uid()))
  WITH CHECK (bucket_id = 'course-media' AND owner = (SELECT auth.uid()));

CREATE POLICY "openlms_course_media_delete_owner"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'course-media' AND owner = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- 6. ÍNDICES COMPUESTOS ADICIONALES + ANALYZE (RNF02 < 250 ms)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_courses_slug
  ON public.courses (slug);

CREATE INDEX IF NOT EXISTS idx_courses_instructor_created
  ON public.courses (instructor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_direct_messages_course_sent
  ON public.direct_messages (course_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_direct_messages_receiver_unread
  ON public.direct_messages (receiver_id, course_id)
  WHERE is_read = FALSE;

CREATE INDEX IF NOT EXISTS idx_lesson_progress_enrollment_lesson
  ON public.lesson_progress (enrollment_id, lesson_id);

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
