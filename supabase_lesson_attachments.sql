-- =============================================================================
-- OPENLMS — MÚLTIPLES ARCHIVOS ADJUNTOS POR LECCIÓN (SUPABASE STORAGE + RLS)
-- Archivo: supabase_lesson_attachments.sql
--
-- 100% IDEMPOTENTE · CERO BASE64 · SIN DEBILITAR RLS · POSTGRESQL 16 / SUPABASE
--
-- Qué hace este script:
--   1. Amplía los tipos MIME permitidos del bucket 'course-media' (Video, PDF,
--      PowerPoint, Word, Excel, CSV, ZIP/RAR/7z, Texto/Markdown/JSON, Imágenes).
--   2. Crea la tabla relacional public.lesson_attachments con ON DELETE CASCADE,
--      índice compuesto y políticas RLS estrictas basadas en can_access_lesson()
--      e is_section_instructor().
--   3. Actualiza public.get_lesson_content(p_lesson_id UUID) para devolver la
--      columna `attachments JSONB` ordenada bajo demanda (sin tocar /catalog,
--      /studio ni get_course_outline).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. AMPLIAR ALLOWED_MIME_TYPES DEL BUCKET 'course-media' EN SUPABASE STORAGE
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
  524288000, -- 500 MB por archivo
  ARRAY[
    -- Videos
    'video/mp4',
    'video/webm',
    'video/ogg',
    'video/quicktime',
    -- PDF
    'application/pdf',
    -- PowerPoint
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    -- Word
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    -- Excel / CSV
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    -- Comprimidos y Texto / Código
    'application/zip',
    'application/x-zip-compressed',
    'application/vnd.rar',
    'application/x-7z-compressed',
    'text/plain',
    'text/markdown',
    'application/json',
    -- Imágenes
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    -- Genérico seguro para archivos .rar/.7z/.md enviados sin MIME específico por el navegador
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public             = TRUE,
  file_size_limit    = 524288000,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Asegurar políticas del bucket course-media (idempotente)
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
-- 2. TABLA RELACIONAL: public.lesson_attachments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_attachments (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id       UUID        NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  file_name       TEXT        NOT NULL,
  file_url        TEXT        NOT NULL,
  storage_path    TEXT        NOT NULL,
  mime_type       TEXT        NOT NULL,
  file_category   TEXT        NOT NULL CHECK (
    file_category IN (
      'video',
      'pdf',
      'presentation',
      'document',
      'spreadsheet',
      'archive',
      'image',
      'other'
    )
  ),
  file_size_bytes BIGINT      NOT NULL DEFAULT 0,
  sort_order      INTEGER     NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lesson_attachments_lesson_sort
  ON public.lesson_attachments (lesson_id, sort_order, created_at);

-- Políticas RLS estrictas (heredan can_access_lesson e is_section_instructor)
ALTER TABLE public.lesson_attachments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lesson_attachments'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.lesson_attachments;', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "rls_lesson_attachments_select"
  ON public.lesson_attachments FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lessons l
      WHERE l.id = lesson_attachments.lesson_id
        AND public.can_access_lesson(l.section_id, l.is_free_preview)
    )
  );

CREATE POLICY "rls_lesson_attachments_insert_instructor"
  ON public.lesson_attachments FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.lessons l
      WHERE l.id = lesson_attachments.lesson_id
        AND public.is_section_instructor(l.section_id)
    )
  );

CREATE POLICY "rls_lesson_attachments_update_instructor"
  ON public.lesson_attachments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lessons l
      WHERE l.id = lesson_attachments.lesson_id
        AND public.is_section_instructor(l.section_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.lessons l
      WHERE l.id = lesson_attachments.lesson_id
        AND public.is_section_instructor(l.section_id)
    )
  );

CREATE POLICY "rls_lesson_attachments_delete_instructor"
  ON public.lesson_attachments FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lessons l
      WHERE l.id = lesson_attachments.lesson_id
        AND public.is_section_instructor(l.section_id)
    )
  );

GRANT SELECT ON public.lesson_attachments TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.lesson_attachments TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. ACTUALIZAR RPC: public.get_lesson_content(p_lesson_id UUID)
--    Agrega `attachments JSONB` ordenado bajo demanda sin tocar /catalog,
--    /studio ni get_course_outline.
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
  updated_at         TIMESTAMPTZ,
  attachments        JSONB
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
    l.updated_at,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'lesson_id', a.lesson_id,
          'file_name', a.file_name,
          'file_url', a.file_url,
          'storage_path', a.storage_path,
          'mime_type', a.mime_type,
          'file_category', a.file_category,
          'file_size_bytes', a.file_size_bytes,
          'sort_order', a.sort_order,
          'created_at', a.created_at
        )
        ORDER BY a.sort_order ASC, a.created_at ASC
      )
      FROM public.lesson_attachments a
      WHERE a.lesson_id = l.id
    ), '[]'::JSONB) AS attachments
  FROM public.lessons l
  WHERE l.id = p_lesson_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_lesson_content(UUID) TO anon, authenticated;

ANALYZE public.lesson_attachments;

COMMIT;
