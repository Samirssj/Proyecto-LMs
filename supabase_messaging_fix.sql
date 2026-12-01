-- =============================================================================
-- OPENLMS — MENSAJERÍA 1-A-1 MULTIUSUARIO REAL (ROL DUAL) + INTEGRIDAD RLS
-- Archivo: supabase_messaging_fix.sql
--
-- 100% IDEMPOTENTE · SIN DEBILITAR RLS · POSTGRESQL 16 / SUPABASE
--
-- Qué resuelve este script:
--   1. Limpia mensajes propios (sender_id = receiver_id) y agrega CHECK estricto
--      chk_direct_messages_no_self.
--   2. Limpia auto-matrículas accidentales (docente matriculado en su propio
--      curso) y agrega trigger trg_prevent_instructor_self_enrollment.
--   3. Reemplaza / asegura trg_validate_direct_message en public.direct_messages
--      permitiendo ambos sentidos válidos (Estudiante <-> Docente) y bloqueando
--      no matriculados o auto-mensajes (RN05, 42501).
--   4. Crea la RPC ligera public.get_user_message_threads() (< 200 ms) que
--      devuelve hilos 1-a-1 separados por (course_id, counterpart_id) con datos
--      reales de public.users, public.social_profiles y public.areas.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. LIMPIEZA Y CHECK CONTRA AUTO-MENSAJES EN public.direct_messages
-- -----------------------------------------------------------------------------
DELETE FROM public.direct_messages
WHERE sender_id = receiver_id;

ALTER TABLE public.direct_messages
  DROP CONSTRAINT IF EXISTS chk_direct_messages_no_self;

ALTER TABLE public.direct_messages
  ADD CONSTRAINT chk_direct_messages_no_self
  CHECK (sender_id <> receiver_id);

-- -----------------------------------------------------------------------------
-- 2. LIMPIEZA Y PREVENCIÓN DE AUTO-MATRÍCULA DEL DOCENTE EN SU PROPIO CURSO
-- -----------------------------------------------------------------------------
DELETE FROM public.lesson_progress lp
USING public.enrollments e
JOIN public.courses c ON c.id = e.course_id
WHERE lp.enrollment_id = e.id
  AND e.student_id = c.instructor_id;

DELETE FROM public.enrollments e
USING public.courses c
WHERE e.course_id = c.id
  AND e.student_id = c.instructor_id;

CREATE OR REPLACE FUNCTION public.fn_prevent_instructor_self_enrollment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_instructor_id UUID;
BEGIN
  SELECT c.instructor_id
  INTO v_instructor_id
  FROM public.courses c
  WHERE c.id = NEW.course_id;

  IF v_instructor_id IS NOT NULL AND NEW.student_id = v_instructor_id THEN
    RAISE EXCEPTION 'Eres el docente titular de este curso; ya tienes acceso completo desde Course Studio.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_instructor_self_enrollment ON public.enrollments;

CREATE TRIGGER trg_prevent_instructor_self_enrollment
  BEFORE INSERT OR UPDATE OF student_id, course_id
  ON public.enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_prevent_instructor_self_enrollment();

-- -----------------------------------------------------------------------------
-- 3. TRIGGER BIDIRECCIONAL ESTRICTO: trg_validate_direct_message (RN05)
--    Permite:
--      a) Estudiante matriculado -> Docente titular del curso
--      b) Docente titular del curso -> Estudiante matriculado
--    Bloquea (42501):
--      - sender_id = receiver_id (auto-chat)
--      - Cualquier remitente/destinatario sin matrícula activa en el curso
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_validate_direct_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_instructor_id UUID;
  v_student_enrolled BOOLEAN := FALSE;
BEGIN
  IF NEW.sender_id = NEW.receiver_id THEN
    RAISE EXCEPTION 'No puedes enviarte mensajes directos a ti mismo.'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.instructor_id
  INTO v_instructor_id
  FROM public.courses c
  WHERE c.id = NEW.course_id;

  IF v_instructor_id IS NULL THEN
    RAISE EXCEPTION 'El curso especificado no existe.'
      USING ERRCODE = '23503';
  END IF;

  -- Sentido 1: Estudiante matriculado -> Docente titular
  IF NEW.receiver_id = v_instructor_id THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.enrollments e
      WHERE e.course_id = NEW.course_id
        AND e.student_id = NEW.sender_id
    )
    INTO v_student_enrolled;

    IF NOT v_student_enrolled THEN
      RAISE EXCEPTION '403 Forbidden: Solo los estudiantes matriculados en este curso pueden enviar mensajes directos al docente titular (RN05).'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  -- Sentido 2: Docente titular -> Estudiante matriculado
  IF NEW.sender_id = v_instructor_id THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.enrollments e
      WHERE e.course_id = NEW.course_id
        AND e.student_id = NEW.receiver_id
    )
    INTO v_student_enrolled;

    IF NOT v_student_enrolled THEN
      RAISE EXCEPTION '403 Forbidden: Solo puedes responder a estudiantes matriculados en este curso (RN05).'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  -- Ninguno de los participantes es el docente titular del curso
  RAISE EXCEPTION '403 Forbidden: La mensajería directa del curso solo está permitida entre el docente titular y sus estudiantes matriculados (RN05).'
    USING ERRCODE = '42501';
END;
$$;

-- Eliminar posibles triggers previos de validación para evitar duplicidad o reglas obsoletas
DO $$
DECLARE
  trig RECORD;
BEGIN
  FOR trig IN
    SELECT tgname
    FROM pg_trigger
    WHERE tgrelid = 'public.direct_messages'::regclass
      AND NOT tgisinternal
      AND (
        tgname ILIKE '%validate%direct_message%'
        OR tgname ILIKE '%direct_message%validate%'
        OR tgname = 'trg_validate_direct_message'
      )
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.direct_messages;', trig.tgname);
  END LOOP;
END $$;

CREATE TRIGGER trg_validate_direct_message
  BEFORE INSERT
  ON public.direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_validate_direct_message();

-- -----------------------------------------------------------------------------
-- 4. RPC LIGERA MULTIUSUARIO: public.get_user_message_threads()
--    Devuelve en 1 sola consulta (< 200 ms) los hilos 1-a-1 del usuario activo:
--      - 'student_to_instructor': cursos de OTROS docentes donde está inscrito
--      - 'instructor_to_student': cada estudiante distinto inscrito o con chat
--        en cualquiera de los cursos donde es docente titular
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_user_message_threads();

CREATE OR REPLACE FUNCTION public.get_user_message_threads()
RETURNS TABLE (
  thread_role                  TEXT,
  course_id                    UUID,
  course_title                 TEXT,
  course_slug                  TEXT,
  area_name                    TEXT,
  counterpart_id               UUID,
  counterpart_name             TEXT,
  counterpart_avatar_url       TEXT,
  counterpart_avatar_archivo_id UUID,
  last_message_text            TEXT,
  last_message_at              TIMESTAMPTZ,
  unread_count                 INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH me AS (
    SELECT (SELECT auth.uid()) AS uid
  ),
  -- Hilos como Estudiante (cursos de OTROS docentes donde estoy matriculado)
  student_threads AS (
    SELECT
      'student_to_instructor'::TEXT AS thread_role,
      c.id                          AS course_id,
      c.title::TEXT                 AS course_title,
      c.slug::TEXT                  AS course_slug,
      c.area_id,
      c.instructor_id               AS counterpart_id,
      e.enrolled_at                 AS sort_anchor_at
    FROM public.enrollments e
    JOIN me ON me.uid IS NOT NULL AND e.student_id = me.uid
    JOIN public.courses c ON c.id = e.course_id
    WHERE c.instructor_id <> me.uid
  ),
  -- Pares (course_id, student_id) distintos para cursos donde soy Docente titular
  instructor_pairs AS (
    SELECT
      c.id          AS course_id,
      e.student_id  AS student_id,
      e.enrolled_at AS sort_anchor_at
    FROM public.courses c
    JOIN me ON me.uid IS NOT NULL AND c.instructor_id = me.uid
    JOIN public.enrollments e ON e.course_id = c.id
    WHERE e.student_id <> me.uid

    UNION

    SELECT
      c.id AS course_id,
      CASE
        WHEN dm.sender_id = me.uid THEN dm.receiver_id
        ELSE dm.sender_id
      END AS student_id,
      MAX(dm.sent_at) AS sort_anchor_at
    FROM public.courses c
    JOIN me ON me.uid IS NOT NULL AND c.instructor_id = me.uid
    JOIN public.direct_messages dm
      ON dm.course_id = c.id
     AND (dm.sender_id = me.uid OR dm.receiver_id = me.uid)
    WHERE (
      CASE
        WHEN dm.sender_id = me.uid THEN dm.receiver_id
        ELSE dm.sender_id
      END
    ) <> me.uid
    GROUP BY c.id,
      CASE
        WHEN dm.sender_id = me.uid THEN dm.receiver_id
        ELSE dm.sender_id
      END
  ),
  instructor_threads AS (
    SELECT
      'instructor_to_student'::TEXT AS thread_role,
      c.id                          AS course_id,
      c.title::TEXT                 AS course_title,
      c.slug::TEXT                  AS course_slug,
      c.area_id,
      ip.student_id                 AS counterpart_id,
      MAX(ip.sort_anchor_at)        AS sort_anchor_at
    FROM instructor_pairs ip
    JOIN public.courses c ON c.id = ip.course_id
    GROUP BY c.id, c.title, c.slug, c.area_id, ip.student_id
  ),
  all_threads AS (
    SELECT * FROM student_threads
    UNION ALL
    SELECT * FROM instructor_threads
  )
  SELECT
    t.thread_role,
    t.course_id,
    t.course_title,
    t.course_slug,
    COALESCE(a.name, 'General')::TEXT AS area_name,
    t.counterpart_id,
    COALESCE(
      NULLIF(TRIM(u.full_name), ''),
      NULLIF(SPLIT_PART(COALESCE(u.email, ''), '@', 1), ''),
      'Usuario'
    )::TEXT AS counterpart_name,
    CASE
      WHEN sp.avatar_archivo_id IS NOT NULL
           AND LEFT(COALESCE(sp.avatar_url, ''), 5) = 'data:'
        THEN NULL
      ELSE sp.avatar_url::TEXT
    END AS counterpart_avatar_url,
    sp.avatar_archivo_id AS counterpart_avatar_archivo_id,
    lm.message_text::TEXT AS last_message_text,
    lm.sent_at            AS last_message_at,
    COALESCE(uc.unread_count, 0)::INTEGER AS unread_count
  FROM all_threads t
  CROSS JOIN me
  LEFT JOIN public.areas a            ON a.id = t.area_id
  LEFT JOIN public.users u            ON u.id = t.counterpart_id
  LEFT JOIN public.social_profiles sp ON sp.user_id = t.counterpart_id
  LEFT JOIN LATERAL (
    SELECT dm.message_text, dm.sent_at
    FROM public.direct_messages dm
    WHERE dm.course_id = t.course_id
      AND (
        (dm.sender_id = me.uid AND dm.receiver_id = t.counterpart_id)
        OR (dm.sender_id = t.counterpart_id AND dm.receiver_id = me.uid)
      )
    ORDER BY dm.sent_at DESC
    LIMIT 1
  ) lm ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS unread_count
    FROM public.direct_messages dm
    WHERE dm.course_id = t.course_id
      AND dm.sender_id = t.counterpart_id
      AND dm.receiver_id = me.uid
      AND dm.is_read = FALSE
  ) uc ON TRUE
  WHERE t.counterpart_id <> me.uid
  ORDER BY COALESCE(lm.sent_at, t.sort_anchor_at) DESC;
$$;

REVOKE ALL ON FUNCTION public.get_user_message_threads() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_message_threads() TO authenticated;

-- Índice compuesto adicional para consultas rápidas por par (course_id, sender_id, receiver_id)
CREATE INDEX IF NOT EXISTS idx_direct_messages_course_participants_sent
  ON public.direct_messages (course_id, sender_id, receiver_id, sent_at DESC);

ANALYZE public.enrollments;
ANALYZE public.direct_messages;

COMMIT;
