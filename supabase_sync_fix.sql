-- =============================================================================
-- OPENLMS — SCRIPT DE SINCRONIZACIÓN RELACIONAL Y POLÍTICAS RLS (PostgreSQL 16)
-- Archivo: supabase_sync_fix.sql
-- Propósito:
--   1. Completar las 9 Áreas Temáticas oficiales en public.areas.
--   2. Registrar los 6 Docentes Institucionales oficiales en auth.users,
--      public.users, public.social_profiles y public.instructor_teaching_areas.
--   3. Materializar los 9 Cursos Iniciales del catálogo en public.courses,
--      public.sections y public.lessons con integridad referencial 100% real.
--   4. Asegurar políticas Row-Level Security (RLS) limpias e idempotentes.
--   5. Limpiar cualquier metadato temporal previo en social_profiles.social_links.
-- 100% IDEMPOTENTE: Seguro de ejecutar múltiples veces en Supabase SQL Editor.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. ÁREAS TEMÁTICAS OFICIALES (9 categorías tecnológicas exactas)
-- -----------------------------------------------------------------------------
INSERT INTO public.areas (id, name, slug, description, icon_name)
VALUES
  (
    '267488c8-c14b-4770-a809-4ce77163b274',
    'Seguridad Informática (Hacking)',
    'seguridad-informatica',
    'Pentesting, hacking ético, auditoría de redes, criptografía y defensa cibernética.',
    'Shield'
  ),
  (
    'cdd09021-cfea-4097-b4fa-43ba3dfce651',
    'Inteligencia Artificial',
    'inteligencia-artificial',
    'Machine Learning, Deep Learning, LLMs, visión artificial y ciencia de datos.',
    'Cpu'
  ),
  (
    'b895cb78-775d-45f9-b413-81ab33ebd865',
    'Ingeniería de Sistemas y Software',
    'ingenieria-sistemas-software',
    'Arquitectura de software, desarrollo web full-stack, bases de datos y DevOps.',
    'Code'
  ),
  (
    'a1000000-0000-4000-8000-000000000004',
    'Programación',
    'programacion',
    'Python, desarrollo de aplicaciones, algoritmos, lógica de código y automatización.',
    'Terminal'
  ),
  (
    'a1000000-0000-4000-8000-000000000005',
    'Redes',
    'redes',
    'Infraestructura de redes, protocolos TCP/IP, enrutamiento, switches y conectividad.',
    'Network'
  ),
  (
    'a1000000-0000-4000-8000-000000000006',
    'Ciencia de Datos',
    'ciencia-de-datos',
    'Análisis de datos, Big Data, visualización estadística, machine learning y business intelligence.',
    'BarChart3'
  ),
  (
    'a1000000-0000-4000-8000-000000000007',
    'Sistemas Operativos',
    'sistemas-operativos',
    'Linux, Windows Server, administración de servidores, virtualización y kernels.',
    'Layers'
  ),
  (
    'a1000000-0000-4000-8000-000000000008',
    'Internet de las cosas',
    'internet-de-las-cosas',
    'IoT, microcontroladores, sensores inteligentes, domótica y hardware embebido.',
    'Radio'
  ),
  (
    'a1000000-0000-4000-8000-000000000009',
    'Ofimática',
    'ofimatica',
    'Herramientas ofimáticas, Excel avanzado, productividad corporativa y gestión digital.',
    'FileSpreadsheet'
  )
ON CONFLICT (slug) DO UPDATE SET
  name        = EXCLUDED.name,
  description = EXCLUDED.description,
  icon_name   = EXCLUDED.icon_name;

-- -----------------------------------------------------------------------------
-- 2. DOCENTES INSTITUCIONALES OFICIALES (auth.users + public.users + perfiles)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_doc RECORD;
BEGIN
  FOR v_doc IN
    SELECT * FROM (VALUES
      ('00000000-0000-4000-8000-000000000101'::uuid, 'dr.alejandro.vega@openlms.edu', 'Dr. Alejandro Vega', 'email'),
      ('00000000-0000-4000-8000-000000000102'::uuid, 'valeria.montes@openlms.edu',    'Dra. Valeria Montes', 'google'),
      ('00000000-0000-4000-8000-000000000103'::uuid, 'carlos.mendoza@openlms.edu',    'Ing. Carlos Mendoza', 'microsoft'),
      ('00000000-0000-4000-8000-000000000104'::uuid, 'mateo.silva@openlms.edu',       'Ing. Mateo Silva',    'email'),
      ('00000000-0000-4000-8000-000000000105'::uuid, 'rodrigo.paz@openlms.edu',       'Ing. Rodrigo Paz',    'email'),
      ('00000000-0000-4000-8000-000000000106'::uuid, 'mariana.cordero@openlms.edu',   'Lic. Mariana Cordero','email')
    ) AS t(id, email, full_name, provider)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM auth.users WHERE id = v_doc.id OR LOWER(email) = LOWER(v_doc.email)
    ) THEN
      INSERT INTO auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at
      ) VALUES (
        '00000000-0000-0000-0000-000000000000'::uuid,
        v_doc.id,
        'authenticated',
        'authenticated',
        v_doc.email,
        '$2a$10$OpenLmsInstitutionalAccountNoDirectLoginHash00000000000',
        NOW(),
        jsonb_build_object('provider', v_doc.provider, 'providers', jsonb_build_array(v_doc.provider)),
        jsonb_build_object('full_name', v_doc.full_name, 'auth_provider', v_doc.provider),
        NOW(),
        NOW()
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END LOOP;
END $$;

INSERT INTO public.users (id, email, full_name, auth_provider, is_instructor, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000101', 'dr.alejandro.vega@openlms.edu', 'Dr. Alejandro Vega',   'email',     TRUE, '2026-10-01T00:00:00Z', NOW()),
  ('00000000-0000-4000-8000-000000000102', 'valeria.montes@openlms.edu',    'Dra. Valeria Montes',  'google',    TRUE, '2026-10-05T00:00:00Z', NOW()),
  ('00000000-0000-4000-8000-000000000103', 'carlos.mendoza@openlms.edu',    'Ing. Carlos Mendoza',  'microsoft', TRUE, '2026-10-10T00:00:00Z', NOW()),
  ('00000000-0000-4000-8000-000000000104', 'mateo.silva@openlms.edu',       'Ing. Mateo Silva',     'email',     TRUE, '2026-10-12T00:00:00Z', NOW()),
  ('00000000-0000-4000-8000-000000000105', 'rodrigo.paz@openlms.edu',       'Ing. Rodrigo Paz',     'email',     TRUE, '2026-10-14T00:00:00Z', NOW()),
  ('00000000-0000-4000-8000-000000000106', 'mariana.cordero@openlms.edu',   'Lic. Mariana Cordero', 'email',     TRUE, '2026-10-15T00:00:00Z', NOW())
ON CONFLICT (id) DO UPDATE SET
  full_name     = EXCLUDED.full_name,
  is_instructor = TRUE,
  updated_at    = NOW();

INSERT INTO public.social_profiles (user_id, headline, bio, avatar_url, website_url, github_url, social_links, updated_at)
VALUES
  (
    '00000000-0000-4000-8000-000000000101',
    'Principal Security Researcher & CISO Advisor (OSCP, CISSP)',
    'Investigador en ciberseguridad ofensiva y criptografía aplicada con 14 años liderando equipos Red Team en banca e infraestructura crítica.',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    'https://openlms-sec.dev',
    'https://github.com/openlms-security',
    '{"linkedin":"https://linkedin.com","twitter":"https://x.com"}'::jsonb,
    NOW()
  ),
  (
    '00000000-0000-4000-8000-000000000102',
    'Lead AI Scientist & PhD en Aprendizaje Profundo',
    'Especialista en modelos fundacionales multimodales, inferencia distribuida y recuperación densa de información.',
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
    'https://valeriamontes.ai',
    'https://github.com/valeria-ai',
    '{"linkedin":"https://linkedin.com","youtube":"https://youtube.com"}'::jsonb,
    NOW()
  ),
  (
    '00000000-0000-4000-8000-000000000103',
    'Principal Java & Distributed Systems Architect',
    'Arquitecto de software enfocado en sistemas de misión crítica, JVM de baja latencia y bases de datos relacionales.',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
    'https://carlosmendoza.dev',
    'https://github.com/cmendoza-arch',
    '{"linkedin":"https://linkedin.com"}'::jsonb,
    NOW()
  ),
  (
    '00000000-0000-4000-8000-000000000104',
    'Tech Lead Python & Especialista en Automatización e IoT',
    'Desarrollador senior con más de 10 años creando herramientas de automatización, APIs RESTful y firmware para dispositivos embebidos.',
    'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80',
    'https://mateosilva.dev',
    'https://github.com/mateosilva-dev',
    '{"linkedin":"https://linkedin.com","twitter":"https://x.com"}'::jsonb,
    NOW()
  ),
  (
    '00000000-0000-4000-8000-000000000105',
    'Especialista en Telecomunicaciones y Cisco CCNA/CCNP',
    'Especialista en Telecomunicaciones y Certificado Cisco CCNA/CCNP.',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    NULL,
    NULL,
    '{}'::jsonb,
    NOW()
  ),
  (
    '00000000-0000-4000-8000-000000000106',
    'Especialista en Automatización de Procesos y BI',
    'Especialista en Automatización de Procesos de Negocio y Business Intelligence.',
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80',
    NULL,
    NULL,
    '{}'::jsonb,
    NOW()
  )
ON CONFLICT (user_id) DO UPDATE SET
  headline    = EXCLUDED.headline,
  bio         = EXCLUDED.bio,
  avatar_url  = EXCLUDED.avatar_url,
  website_url = EXCLUDED.website_url,
  github_url  = EXCLUDED.github_url,
  updated_at  = NOW();

INSERT INTO public.instructor_teaching_areas (instructor_id, area_id, assigned_at)
VALUES
  ('00000000-0000-4000-8000-000000000101', (SELECT id FROM public.areas WHERE slug = 'seguridad-informatica'),       NOW()),
  ('00000000-0000-4000-8000-000000000102', (SELECT id FROM public.areas WHERE slug = 'inteligencia-artificial'),     NOW()),
  ('00000000-0000-4000-8000-000000000102', (SELECT id FROM public.areas WHERE slug = 'ciencia-de-datos'),            NOW()),
  ('00000000-0000-4000-8000-000000000103', (SELECT id FROM public.areas WHERE slug = 'ingenieria-sistemas-software'),NOW()),
  ('00000000-0000-4000-8000-000000000103', (SELECT id FROM public.areas WHERE slug = 'sistemas-operativos'),         NOW()),
  ('00000000-0000-4000-8000-000000000104', (SELECT id FROM public.areas WHERE slug = 'programacion'),                NOW()),
  ('00000000-0000-4000-8000-000000000104', (SELECT id FROM public.areas WHERE slug = 'internet-de-las-cosas'),       NOW()),
  ('00000000-0000-4000-8000-000000000105', (SELECT id FROM public.areas WHERE slug = 'redes'),                       NOW()),
  ('00000000-0000-4000-8000-000000000106', (SELECT id FROM public.areas WHERE slug = 'ofimatica'),                   NOW())
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. CURSOS INICIALES DEL CATÁLOGO (public.courses, public.sections, public.lessons)
-- -----------------------------------------------------------------------------
INSERT INTO public.courses (
  id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at
)
VALUES
  (
    'c1000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000101',
    (SELECT id FROM public.areas WHERE slug = 'seguridad-informatica'),
    'Pentesting Avanzado y Arquitectura Zero Trust en Red Corporativa',
    'pentesting-avanzado-zero-trust',
    'Domina auditorías ofensivas de seguridad, análisis de vulnerabilidades OWASP Top 10, endurecimiento de infraestructura Linux/Cloud y diseño de arquitecturas Zero Trust de extremo a extremo.',
    'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-01T10:00:00Z', '2026-11-08T14:30:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000102',
    (SELECT id FROM public.areas WHERE slug = 'inteligencia-artificial'),
    'Ingeniería de LLMs, Agentes Autónomos y Sistemas RAG en Producción',
    'ingenieria-llms-agentes-rag',
    'Construye arquitecturas de Inteligencia Artificial Generativa con búsqueda vectorial en PostgreSQL (pgvector), evaluación sistemática de alucinaciones y orquestación multi-agente.',
    'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-03T09:00:00Z', '2026-11-08T16:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000103',
    (SELECT id FROM public.areas WHERE slug = 'ingenieria-sistemas-software'),
    'Arquitectura Hexagonal con Java 21, Spring Boot 3, React 19 y PostgreSQL 16',
    'arquitectura-hexagonal-java21-react19',
    'Diseña sistemas empresariales desacoplados aplicando Clean Architecture, POO pura, Virtual Threads (Project Loom), HikariCP y almacenamiento híbrido transaccional BYTEA.',
    'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-05T08:00:00Z', '2026-11-08T18:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000004',
    '00000000-0000-4000-8000-000000000104',
    (SELECT id FROM public.areas WHERE slug = 'programacion'),
    'Python desde Cero: Programación, Algoritmos y Automatización',
    'python-desde-cero',
    'Aprende a programar desde las bases con Python: variables, estructuras de control, funciones, listas, diccionarios y desarrollo de scripts prácticos de automatización.',
    'https://images.unsplash.com/photo-1526379095098-d400fd0bf935?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-06T12:00:00Z', '2026-11-08T19:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000005',
    '00000000-0000-4000-8000-000000000105',
    (SELECT id FROM public.areas WHERE slug = 'redes'),
    'Redes Cisco y Enrutamiento TCP/IP en Infraestructura Corporativa',
    'redes-cisco-enrutamiento-tcpip',
    'Aprende diseño de redes empresariales, protocolos IPv4/IPv6, switches, VLANs, enrutamiento dinámico OSPF y seguridad perimetral de extremo a extremo.',
    'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-06T14:00:00Z', '2026-11-06T14:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000006',
    '00000000-0000-4000-8000-000000000102',
    (SELECT id FROM public.areas WHERE slug = 'ciencia-de-datos'),
    'Ciencia de Datos Aplicada, Análisis Estadístico y Machine Learning',
    'ciencia-de-datos-analisis-estadistico',
    'Domina el ciclo de vida de los datos: extracción, limpieza con Pandas, análisis exploratorio estadístico y construcción de modelos predictivos.',
    'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-06T15:00:00Z', '2026-11-06T15:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000007',
    '00000000-0000-4000-8000-000000000103',
    (SELECT id FROM public.areas WHERE slug = 'sistemas-operativos'),
    'Administración Avanzada de Linux y Servidores Empresariales',
    'administracion-linux-servidores',
    'Administración práctica de distribuciones Linux (Ubuntu/Debian, RHEL), gestión de servicios systemd, seguridad SSH y virtualización de servidores.',
    'https://images.unsplash.com/photo-1629654297299-c8506221ca97?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-06T16:00:00Z', '2026-11-06T16:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000008',
    '00000000-0000-4000-8000-000000000104',
    (SELECT id FROM public.areas WHERE slug = 'internet-de-las-cosas'),
    'Internet de las Cosas (IoT) con ESP32, Sensores y Protocolo MQTT',
    'iot-esp32-sensores-mqtt',
    'Construye soluciones conectadas: programa microcontroladores ESP32, integra sensores analógicos y digitales, y transmite telemetría en tiempo real por MQTT.',
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-06T17:00:00Z', '2026-11-06T17:00:00Z'
  ),
  (
    'c1000000-0000-4000-8000-000000000009',
    '00000000-0000-4000-8000-000000000106',
    (SELECT id FROM public.areas WHERE slug = 'ofimatica'),
    'Excel Empresarial Avanzado, Power Query y Automatización de Reportes',
    'excel-empresarial-power-query',
    'Optimiza tu productividad: domina funciones complejas, modelado de datos, tablas dinámicas avanzadas, Power Query y dashboards ejecutivos de alto impacto.',
    'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1000&q=80',
    NULL, TRUE, '2026-11-06T18:00:00Z', '2026-11-06T18:00:00Z'
  )
ON CONFLICT (id) DO UPDATE SET
  instructor_id = EXCLUDED.instructor_id,
  area_id       = EXCLUDED.area_id,
  title         = EXCLUDED.title,
  slug          = EXCLUDED.slug,
  description   = EXCLUDED.description,
  thumbnail_url = EXCLUDED.thumbnail_url,
  is_published  = TRUE,
  updated_at    = EXCLUDED.updated_at;

INSERT INTO public.sections (id, course_id, title, sort_order, created_at)
VALUES
  ('d1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'Módulo 1: Fundamentos de Reconocimiento y Superficie de Ataque', 1, '2026-11-01T10:00:00Z'),
  ('d1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000001', 'Módulo 2: Explotación Controlada y Endurecimiento de Servidores', 2, '2026-11-01T11:00:00Z'),
  ('d1000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000002', 'Módulo 1: Arquitectura Transformer y Embeddings Semánticos',      1, '2026-11-03T09:00:00Z'),
  ('d1000000-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000003', 'Módulo 1: Dominio Rico en POO y Persistencia Transaccional ACID', 1, '2026-11-05T08:00:00Z'),
  ('d1000000-0000-4000-8000-000000000005', 'c1000000-0000-4000-8000-000000000004', 'Módulo 1: Fundamentos de Programación y Sintaxis',                1, '2026-11-06T12:00:00Z'),
  ('d1000000-0000-4000-8000-000000000006', 'c1000000-0000-4000-8000-000000000004', 'Módulo 2: Estructuras de Datos y Automatización',                 2, '2026-11-06T13:00:00Z'),
  ('d1000000-0000-4000-8000-000000000007', 'c1000000-0000-4000-8000-000000000005', 'Módulo 1: Fundamentos de Enrutamiento y Conmutación',             1, '2026-11-06T14:00:00Z'),
  ('d1000000-0000-4000-8000-000000000008', 'c1000000-0000-4000-8000-000000000006', 'Módulo 1: Análisis Exploratorio de Datos (EDA)',                  1, '2026-11-06T15:00:00Z'),
  ('d1000000-0000-4000-8000-000000000009', 'c1000000-0000-4000-8000-000000000007', 'Módulo 1: Control de Procesos y Hardening de Seguridad',          1, '2026-11-06T16:00:00Z'),
  ('d1000000-0000-4000-8000-000000000010', 'c1000000-0000-4000-8000-000000000008', 'Módulo 1: Arquitectura IoT y Conectividad WiFi',                  1, '2026-11-06T17:00:00Z'),
  ('d1000000-0000-4000-8000-000000000011', 'c1000000-0000-4000-8000-000000000009', 'Módulo 1: Fórmulas Dinámicas y Modelado de Datos',                1, '2026-11-06T18:00:00Z')
ON CONFLICT (id) DO UPDATE SET
  title      = EXCLUDED.title,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.lessons (
  id, section_id, title, lesson_type, content_url, recurso_archivo_id, content_markdown, image_urls, duration_seconds, is_free_preview, sort_order, created_at, updated_at
)
VALUES
  (
    'e1000000-0000-4000-8000-000000000001',
    'd1000000-0000-4000-8000-000000000001',
    '1.1 Introducción al Modelo Zero Trust y Superficie de Exposición (Demo)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    NULL,
    E'### Resumen de la Lección\nEn esta sesión introductoria analizamos el paradigma **Zero Trust ("Never Trust, Always Verify")**, la microsegmentación de red y cómo auditar el perímetro externo sin comprometer la disponibilidad.',
    '[]'::jsonb, 915, TRUE, 1, '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000002',
    'd1000000-0000-4000-8000-000000000001',
    '1.2 Guía Técnica: Auditoría de Tokens JWT, RBAC y Prevención de Escalada',
    'article'::public.lesson_type_enum,
    NULL,
    NULL,
    E'# Auditoría de Tokens JWT y Control RBAC Estricto\n\nEn arquitecturas modernas desacopladas (React SPA + Java Spring Boot + PostgreSQL RLS), la validación de autorización debe ser **stateless, determinista y auditada**.\n\n## 1. Verificación Criptográfica de Firmas\nNunca confíes en el algoritmo declarado en el header sin validarlo contra una lista blanca estricta (`RS256` o `ES256`).\n\n## 2. Defensa en Profundidad con Row-Level Security (RLS)\nAdemás del filtro `RbacSecurityFilter` en la capa de aplicación Java (que rechaza peticiones no autorizadas en `< 30 ms`), PostgreSQL 16 aplica políticas a nivel de fila garantizando integridad total.',
    '["https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    720, TRUE, 2, '2026-11-01T10:10:00Z', '2026-11-01T10:10:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000003',
    'd1000000-0000-4000-8000-000000000002',
    '2.1 Presentación: Matriz MITRE ATT&CK y Respuesta a Incidentes SOC',
    'presentation'::public.lesson_type_enum,
    'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
    NULL,
    'Diapositivas ejecutivas sobre clasificación de tácticas, técnicas y procedimientos (TTPs) bajo el estándar MITRE ATT&CK v15.',
    '["https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80","https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    1080, FALSE, 1, '2026-11-01T11:00:00Z', '2026-11-01T11:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000004',
    'd1000000-0000-4000-8000-000000000002',
    '2.2 Laboratorio en Video: Mitigación de Inyección SQL y Protección ACID',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    NULL,
    'Demostración práctica de consultas parametrizadas con `PreparedStatement` en Java 21 y funciones transaccionales PL/pgSQL.',
    '[]'::jsonb, 1420, FALSE, 2, '2026-11-01T11:30:00Z', '2026-11-01T11:30:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000005',
    'd1000000-0000-4000-8000-000000000003',
    '1.1 Atención Multi-Cabeza y Contexto Extendido en Modelos 2026 (Demo Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    NULL,
    'Exploración visual del mecanismo de atención escalada por producto punto y optimización FlashAttention-3.',
    '[]'::jsonb, 840, TRUE, 1, '2026-11-03T09:00:00Z', '2026-11-03T09:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000006',
    'd1000000-0000-4000-8000-000000000003',
    '1.2 Implementación de Búsqueda Híbrida (BM25 + Vectores) en PostgreSQL 16',
    'article'::public.lesson_type_enum,
    NULL,
    NULL,
    E'# Búsqueda Híbrida Semántica y Léxica en PostgreSQL 16\n\nCombinar similitud coseno con **Reciprocal Rank Fusion (RRF)** mejora sustancialmente el recall en dominios técnicos.\n\n### Buenas Prácticas de Chunking\n1. Preservar encabezados jerárquicos Markdown.\n2. Mantener un solapamiento semántico del 12% al 15%.\n3. Adjuntar metadatos verificables para trazabilidad de citas.',
    '["https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    960, TRUE, 2, '2026-11-03T09:30:00Z', '2026-11-03T09:30:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000007',
    'd1000000-0000-4000-8000-000000000003',
    '1.3 Evaluación Automatizada (LLM-as-a-Judge) y Guardrails en Producción',
    'presentation'::public.lesson_type_enum,
    NULL,
    NULL,
    'Métricas de fidelidad, relevancia de respuesta y latencia P99 en pipelines empresariales.',
    '["https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    1100, FALSE, 3, '2026-11-03T10:00:00Z', '2026-11-03T10:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000008',
    'd1000000-0000-4000-8000-000000000004',
    '1.1 Separación de Capas: Domain, Application, Infrastructure y Presentation (Demo)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
    NULL,
    'Cómo aislar las entidades del negocio (`Course`, `Lesson`, `Enrollment`) de los detalles de transporte HTTP y JDBC.',
    '[]'::jsonb, 760, TRUE, 1, '2026-11-05T08:00:00Z', '2026-11-05T08:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000009',
    'd1000000-0000-4000-8000-000000000004',
    '1.2 Almacenamiento Híbrido BYTEA + Caché Local con Triggers Diferidos',
    'article'::public.lesson_type_enum,
    NULL,
    NULL,
    E'# Persistencia Híbrida de Archivos Binarios (PostgreSQL BYTEA + Disco Local)\n\nPara evitar enlaces rotos cuando un contenedor efímero se reinicia, **OpenLMS** persiste cada imagen de forma atómica en `public.archivos` y `public.archivo_contenido`.',
    '["https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    650, TRUE, 2, '2026-11-05T08:20:00Z', '2026-11-05T08:20:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000010',
    'd1000000-0000-4000-8000-000000000004',
    '1.3 Optimización del Pool HikariCP y Virtual Threads en Java 21',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4',
    NULL,
    'Configuración de pool de conexiones sobre SSL hacia Supabase PostgreSQL 16.',
    '[]'::jsonb, 980, FALSE, 3, '2026-11-05T09:00:00Z', '2026-11-05T09:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000011',
    'd1000000-0000-4000-8000-000000000005',
    '1.1 Instalación, Entorno Virtual y Primer Script en Python (Preview Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    NULL,
    E'### Introducción a Python 3\n\nPreparamos el entorno local con Python 3.12 y ejecutamos nuestro primer script interactivo.',
    '[]'::jsonb, 750, TRUE, 1, '2026-11-06T12:00:00Z', '2026-11-06T12:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000012',
    'd1000000-0000-4000-8000-000000000005',
    '1.2 Variables, Tipos de Datos y Control de Flujo Condicional',
    'article'::public.lesson_type_enum,
    NULL,
    NULL,
    E'# Variables y Estructuras de Control en Python\n\nEn Python el tipado es dinámico y fuertemente tipado. Aprende a usar condicionales `if/elif/else` y bucles `for` en automatización.',
    '["https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    600, TRUE, 2, '2026-11-06T12:30:00Z', '2026-11-06T12:30:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000013',
    'd1000000-0000-4000-8000-000000000006',
    '2.1 Colecciones Clave: Listas, Tuplas, Sets y Diccionarios',
    'presentation'::public.lesson_type_enum,
    NULL,
    NULL,
    'Presentación interactiva sobre estructuras de datos nativas en Python y complejidades algorítmicas Big-O.',
    '["https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=900&q=80"]'::jsonb,
    840, FALSE, 1, '2026-11-06T13:00:00Z', '2026-11-06T13:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000014',
    'd1000000-0000-4000-8000-000000000006',
    '2.2 Scripting: Automatización de Archivos y Consumo de APIs REST',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    NULL,
    'Construcción de un script en Python para procesar registros masivos y consultar endpoints HTTP con la librería requests.',
    '[]'::jsonb, 1100, FALSE, 2, '2026-11-06T13:30:00Z', '2026-11-06T13:30:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000015',
    'd1000000-0000-4000-8000-000000000007',
    '1.1 Modelo OSI, TCP/IP y Subnetting VLSM (Preview Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    NULL,
    'Comprende el flujo de paquetes, cabeceras IP, direccionamiento y cálculo de subredes.',
    '[]'::jsonb, 900, TRUE, 1, '2026-11-06T14:00:00Z', '2026-11-06T14:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000016',
    'd1000000-0000-4000-8000-000000000008',
    '1.1 Manipulación de Datasets y Métricas Estadísticas (Preview Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    NULL,
    'Carga de datasets, detección de outliers y visualización con Seaborn y Matplotlib.',
    '[]'::jsonb, 960, TRUE, 1, '2026-11-06T15:00:00Z', '2026-11-06T15:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000017',
    'd1000000-0000-4000-8000-000000000009',
    '1.1 Permisos POSIX, ACLs y Gestión de Usuarios (Preview Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
    NULL,
    'Aprende comandos esenciales para auditar y endurecer privilegios en Linux.',
    '[]'::jsonb, 780, TRUE, 1, '2026-11-06T16:00:00Z', '2026-11-06T16:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000018',
    'd1000000-0000-4000-8000-000000000010',
    '1.1 Setup de ESP32 y Conexión a Broker MQTT (Preview Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyBlazes.mp4',
    NULL,
    'Configura el entorno de desarrollo y envía tus primeros paquetes de telemetría.',
    '[]'::jsonb, 720, TRUE, 1, '2026-11-06T17:00:00Z', '2026-11-06T17:00:00Z'
  ),
  (
    'e1000000-0000-4000-8000-000000000019',
    'd1000000-0000-4000-8000-000000000011',
    '1.1 Funciones Matriciales: BUSCARX, FILTRAR y UNIRCADENAS (Preview Libre)',
    'video'::public.lesson_type_enum,
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    NULL,
    'Domina las fórmulas modernas de Excel para transformar y cruzar información en segundos.',
    '[]'::jsonb, 840, TRUE, 1, '2026-11-06T18:00:00Z', '2026-11-06T18:00:00Z'
  )
ON CONFLICT (id) DO UPDATE SET
  title            = EXCLUDED.title,
  lesson_type      = EXCLUDED.lesson_type,
  content_url      = EXCLUDED.content_url,
  content_markdown = EXCLUDED.content_markdown,
  image_urls       = EXCLUDED.image_urls,
  duration_seconds = EXCLUDED.duration_seconds,
  is_free_preview  = EXCLUDED.is_free_preview,
  sort_order       = EXCLUDED.sort_order,
  updated_at       = EXCLUDED.updated_at;

-- -----------------------------------------------------------------------------
-- 4. POLÍTICAS ROW-LEVEL SECURITY (RLS) VERIFICADAS E IDEMPOTENTES
-- -----------------------------------------------------------------------------

-- 4.1 public.areas
ALTER TABLE public.areas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_areas_public_select" ON public.areas;
CREATE POLICY "openlms_areas_public_select"
  ON public.areas FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- 4.2 public.users
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_users_public_select" ON public.users;
CREATE POLICY "openlms_users_public_select"
  ON public.users FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "openlms_users_self_insert" ON public.users;
CREATE POLICY "openlms_users_self_insert"
  ON public.users FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "openlms_users_self_update" ON public.users;
CREATE POLICY "openlms_users_self_update"
  ON public.users FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 4.3 public.social_profiles
ALTER TABLE public.social_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_social_profiles_public_select" ON public.social_profiles;
CREATE POLICY "openlms_social_profiles_public_select"
  ON public.social_profiles FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "openlms_social_profiles_self_insert" ON public.social_profiles;
CREATE POLICY "openlms_social_profiles_self_insert"
  ON public.social_profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "openlms_social_profiles_self_update" ON public.social_profiles;
CREATE POLICY "openlms_social_profiles_self_update"
  ON public.social_profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4.4 public.courses
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_courses_public_select" ON public.courses;
CREATE POLICY "openlms_courses_public_select"
  ON public.courses FOR SELECT
  TO anon, authenticated
  USING (is_published = TRUE OR instructor_id = auth.uid());

DROP POLICY IF EXISTS "openlms_courses_instructor_insert" ON public.courses;
CREATE POLICY "openlms_courses_instructor_insert"
  ON public.courses FOR INSERT
  TO authenticated
  WITH CHECK (
    instructor_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_instructor = TRUE
    )
  );

DROP POLICY IF EXISTS "openlms_courses_instructor_update" ON public.courses;
CREATE POLICY "openlms_courses_instructor_update"
  ON public.courses FOR UPDATE
  TO authenticated
  USING (instructor_id = auth.uid())
  WITH CHECK (instructor_id = auth.uid());

DROP POLICY IF EXISTS "openlms_courses_instructor_delete" ON public.courses;
CREATE POLICY "openlms_courses_instructor_delete"
  ON public.courses FOR DELETE
  TO authenticated
  USING (instructor_id = auth.uid());

-- 4.5 public.sections
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_sections_public_select" ON public.sections;
CREATE POLICY "openlms_sections_public_select"
  ON public.sections FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id AND (c.is_published = TRUE OR c.instructor_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "openlms_sections_instructor_all" ON public.sections;
CREATE POLICY "openlms_sections_instructor_all"
  ON public.sections FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.instructor_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.instructor_id = auth.uid()
    )
  );

-- 4.6 public.lessons
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_lessons_preview_or_enrolled_select" ON public.lessons;
CREATE POLICY "openlms_lessons_preview_or_enrolled_select"
  ON public.lessons FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sections s
      JOIN public.courses c ON c.id = s.course_id
      WHERE s.id = section_id
        AND (
          c.instructor_id = auth.uid()
          OR (
            c.is_published = TRUE
            AND (
              is_free_preview = TRUE
              OR EXISTS (
                SELECT 1 FROM public.enrollments e
                WHERE e.course_id = c.id AND e.student_id = auth.uid()
              )
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS "openlms_lessons_instructor_all" ON public.lessons;
CREATE POLICY "openlms_lessons_instructor_all"
  ON public.lessons FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sections s
      JOIN public.courses c ON c.id = s.course_id
      WHERE s.id = section_id AND c.instructor_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.sections s
      JOIN public.courses c ON c.id = s.course_id
      WHERE s.id = section_id AND c.instructor_id = auth.uid()
    )
  );

-- 4.7 public.course_favorites (CRUD completo propio por auth.uid())
ALTER TABLE public.course_favorites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_course_favorites_self_select" ON public.course_favorites;
CREATE POLICY "openlms_course_favorites_self_select"
  ON public.course_favorites FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "openlms_course_favorites_self_insert" ON public.course_favorites;
CREATE POLICY "openlms_course_favorites_self_insert"
  ON public.course_favorites FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "openlms_course_favorites_self_update" ON public.course_favorites;
CREATE POLICY "openlms_course_favorites_self_update"
  ON public.course_favorites FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "openlms_course_favorites_self_delete" ON public.course_favorites;
CREATE POLICY "openlms_course_favorites_self_delete"
  ON public.course_favorites FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 4.8 public.enrollments (CRUD propio del estudiante + lectura para docente titular en RP03)
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_enrollments_self_or_instructor_select" ON public.enrollments;
CREATE POLICY "openlms_enrollments_self_or_instructor_select"
  ON public.enrollments FOR SELECT
  TO authenticated
  USING (
    auth.uid() = student_id
    OR EXISTS (
      SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.instructor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "openlms_enrollments_self_insert" ON public.enrollments;
CREATE POLICY "openlms_enrollments_self_insert"
  ON public.enrollments FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "openlms_enrollments_self_update" ON public.enrollments;
CREATE POLICY "openlms_enrollments_self_update"
  ON public.enrollments FOR UPDATE
  TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "openlms_enrollments_self_delete" ON public.enrollments;
CREATE POLICY "openlms_enrollments_self_delete"
  ON public.enrollments FOR DELETE
  TO authenticated
  USING (auth.uid() = student_id);

-- 4.9 public.lesson_progress (CRUD propio a través de su matrícula en public.enrollments)
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_lesson_progress_self_select" ON public.lesson_progress;
CREATE POLICY "openlms_lesson_progress_self_select"
  ON public.lesson_progress FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.id = enrollment_id AND e.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "openlms_lesson_progress_self_insert" ON public.lesson_progress;
CREATE POLICY "openlms_lesson_progress_self_insert"
  ON public.lesson_progress FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.id = enrollment_id AND e.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "openlms_lesson_progress_self_update" ON public.lesson_progress;
CREATE POLICY "openlms_lesson_progress_self_update"
  ON public.lesson_progress FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.id = enrollment_id AND e.student_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.id = enrollment_id AND e.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "openlms_lesson_progress_self_delete" ON public.lesson_progress;
CREATE POLICY "openlms_lesson_progress_self_delete"
  ON public.lesson_progress FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.id = enrollment_id AND e.student_id = auth.uid()
    )
  );

-- 4.10 public.instructor_teaching_areas (lectura pública + CRUD propio del docente)
ALTER TABLE public.instructor_teaching_areas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_teaching_areas_public_select" ON public.instructor_teaching_areas;
CREATE POLICY "openlms_teaching_areas_public_select"
  ON public.instructor_teaching_areas FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "openlms_teaching_areas_self_insert" ON public.instructor_teaching_areas;
CREATE POLICY "openlms_teaching_areas_self_insert"
  ON public.instructor_teaching_areas FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = instructor_id);

DROP POLICY IF EXISTS "openlms_teaching_areas_self_update" ON public.instructor_teaching_areas;
CREATE POLICY "openlms_teaching_areas_self_update"
  ON public.instructor_teaching_areas FOR UPDATE
  TO authenticated
  USING (auth.uid() = instructor_id)
  WITH CHECK (auth.uid() = instructor_id);

DROP POLICY IF EXISTS "openlms_teaching_areas_self_delete" ON public.instructor_teaching_areas;
CREATE POLICY "openlms_teaching_areas_self_delete"
  ON public.instructor_teaching_areas FOR DELETE
  TO authenticated
  USING (auth.uid() = instructor_id);

-- 4.11 public.direct_messages (privacidad entre emisor y receptor)
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "openlms_direct_messages_participants_select" ON public.direct_messages;
CREATE POLICY "openlms_direct_messages_participants_select"
  ON public.direct_messages FOR SELECT
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "openlms_direct_messages_sender_insert" ON public.direct_messages;
CREATE POLICY "openlms_direct_messages_sender_insert"
  ON public.direct_messages FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "openlms_direct_messages_receiver_update" ON public.direct_messages;
CREATE POLICY "openlms_direct_messages_receiver_update"
  ON public.direct_messages FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

-- -----------------------------------------------------------------------------
-- 5. LIMPIEZA DE METADATOS TEMPORALES EN social_profiles.social_links
-- -----------------------------------------------------------------------------
UPDATE public.social_profiles
SET
  social_links = social_links - '_openlms_favorites' - '_openlms_enrollments',
  updated_at   = NOW()
WHERE social_links ? '_openlms_favorites'
   OR social_links ? '_openlms_enrollments';

COMMIT;
