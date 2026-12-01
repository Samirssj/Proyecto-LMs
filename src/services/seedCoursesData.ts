import type { AreaRecord, CourseRecord } from '../types/database';

export const OFFICIAL_AREAS_FALLBACK: AreaRecord[] = [
  {
    id: '267488c8-c14b-4770-a809-4ce77163b274',
    name: 'Seguridad Informática (Hacking)',
    slug: 'seguridad-informatica',
    description: 'Pentesting, hacking ético, auditoría de redes, criptografía y defensa cibernética.',
    icon_name: 'Shield',
  },
  {
    id: 'cdd09021-cfea-4097-b4fa-43ba3dfce651',
    name: 'Inteligencia Artificial',
    slug: 'inteligencia-artificial',
    description: 'Machine Learning, Deep Learning, LLMs, visión artificial y ciencia de datos.',
    icon_name: 'Cpu',
  },
  {
    id: 'b895cb78-775d-45f9-b413-81ab33ebd865',
    name: 'Ingeniería de Sistemas y Software',
    slug: 'ingenieria-sistemas-software',
    description: 'Arquitectura de software, desarrollo web full-stack, bases de datos y DevOps.',
    icon_name: 'Code',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000004',
    name: 'Programación',
    slug: 'programacion',
    description: 'Python, desarrollo de aplicaciones, algoritmos, lógica de código y automatización.',
    icon_name: 'Terminal',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000005',
    name: 'Redes',
    slug: 'redes',
    description: 'Infraestructura de redes, protocolos TCP/IP, enrutamiento, switches y conectividad.',
    icon_name: 'Network',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000006',
    name: 'Ciencia de Datos',
    slug: 'ciencia-de-datos',
    description: 'Análisis de datos, Big Data, visualización estadística, machine learning y business intelligence.',
    icon_name: 'BarChart3',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000007',
    name: 'Sistemas Operativos',
    slug: 'sistemas-operativos',
    description: 'Linux, Windows Server, administración de servidores, virtualización y kernels.',
    icon_name: 'Layers',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000008',
    name: 'Internet de las cosas',
    slug: 'internet-de-las-cosas',
    description: 'IoT, microcontroladores, sensores inteligentes, domótica y hardware embebido.',
    icon_name: 'Radio',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000009',
    name: 'Ofimática',
    slug: 'ofimatica',
    description: 'Herramientas ofimáticas, Excel avanzado, productividad corporativa y gestión digital.',
    icon_name: 'FileSpreadsheet',
  },
];

export const SHOWCASE_COURSES: CourseRecord[] = [
  {
    id: 'c1000000-0000-4000-8000-000000000001',
    instructor_id: '00000000-0000-4000-8000-000000000101',
    area_id: '267488c8-c14b-4770-a809-4ce77163b274',
    title: 'Pentesting Avanzado y Arquitectura Zero Trust en Red Corporativa',
    slug: 'pentesting-avanzado-zero-trust',
    description:
      'Domina auditorías ofensivas de seguridad, análisis de vulnerabilidades OWASP Top 10, endurecimiento de infraestructura Linux/Cloud y diseño de arquitecturas Zero Trust de extremo a extremo.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-08T14:30:00Z',
    enrolled_count: 148,
    free_preview_count: 2,
    lessons_count: 4,
    area: OFFICIAL_AREAS_FALLBACK[0],
    instructor: {
      id: '00000000-0000-4000-8000-000000000101',
      email: 'dr.alejandro.vega@openlms.edu',
      full_name: 'Dr. Alejandro Vega',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000101',
        headline: 'Principal Security Researcher & CISO Advisor (OSCP, CISSP)',
        bio: 'Investigador en ciberseguridad ofensiva y criptografía aplicada con 14 años liderando equipos Red Team en banca e infraestructura crítica.',
        avatar_url:
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        avatar_archivo_id: null,
        website_url: 'https://openlms-sec.dev',
        github_url: 'https://github.com/openlms-security',
        social_links: {
          linkedin: 'https://linkedin.com',
          twitter: 'https://x.com',
        },
        updated_at: '2026-10-15T00:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000001',
        course_id: 'c1000000-0000-4000-8000-000000000001',
        title: 'Módulo 1: Fundamentos de Reconocimiento y Superficie de Ataque',
        sort_order: 1,
        created_at: '2026-11-01T10:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000001',
            section_id: 'd1000000-0000-4000-8000-000000000001',
            title: '1.1 Introducción al Modelo Zero Trust y Superficie de Exposición (Demo)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            recurso_archivo_id: null,
            content_markdown:
              '### Resumen de la Lección\nEn esta sesión introductoria analizamos el paradigma **Zero Trust ("Never Trust, Always Verify")**, la microsegmentación de red y cómo auditar el perímetro externo sin comprometer la disponibilidad.',
            image_urls: [],
            duration_seconds: 915,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-01T10:00:00Z',
            updated_at: '2026-11-01T10:00:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000002',
            section_id: 'd1000000-0000-4000-8000-000000000001',
            title: '1.2 Guía Técnica: Auditoría de Tokens JWT, RBAC y Prevención de Escalada',
            lesson_type: 'article',
            content_url: null,
            recurso_archivo_id: null,
            content_markdown: `# Auditoría de Tokens JWT y Control RBAC Estricto

En arquitecturas modernas desacopladas (React SPA + Java Spring Boot + PostgreSQL RLS), la validación de autorización debe ser **stateless, determinista y auditada**.

## 1. Verificación Criptográfica de Firmas
Nunca confíes en el algoritmo declarado en el header sin validarlo contra una lista blanca estricta (\`RS256\` o \`ES256\`):

\`\`\`java
public boolean verifyRbacAccess(User user, String endpoint) {
    if (user == null || !user.isInstructor()) {
        auditoriaDAO.registrarAccesoDenegado(
            user != null ? user.getId() : null,
            endpoint,
            "GET",
            403,
            "RBAC: Intento de acceso a Course Studio sin rol docente activo"
        );
        return false;
    }
    return true;
}
\`\`\`

## 2. Defensa en Profundidad con Row-Level Security (RLS)
Además del filtro \`RbacSecurityFilter\` en la capa de aplicación Java (que rechaza peticiones no autorizadas en \`< 30 ms\`), PostgreSQL 16 aplica políticas a nivel de fila garantizando integridad total.`,
            image_urls: [
              'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 720,
            is_free_preview: true,
            sort_order: 2,
            created_at: '2026-11-01T10:10:00Z',
            updated_at: '2026-11-01T10:10:00Z',
          },
        ],
      },
      {
        id: 'd1000000-0000-4000-8000-000000000002',
        course_id: 'c1000000-0000-4000-8000-000000000001',
        title: 'Módulo 2: Explotación Controlada y Endurecimiento de Servidores',
        sort_order: 2,
        created_at: '2026-11-01T11:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000003',
            section_id: 'd1000000-0000-4000-8000-000000000002',
            title: '2.1 Presentación: Matriz MITRE ATT&CK y Respuesta a Incidentes SOC',
            lesson_type: 'presentation',
            content_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
            recurso_archivo_id: null,
            content_markdown:
              'Diapositivas ejecutivas sobre clasificación de tácticas, técnicas y procedimientos (TTPs) bajo el estándar MITRE ATT&CK v15.',
            image_urls: [
              'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80',
              'https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 1080,
            is_free_preview: false,
            sort_order: 1,
            created_at: '2026-11-01T11:00:00Z',
            updated_at: '2026-11-01T11:00:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000004',
            section_id: 'd1000000-0000-4000-8000-000000000002',
            title: '2.2 Laboratorio en Video: Mitigación de Inyección SQL y Protección ACID',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
            recurso_archivo_id: null,
            content_markdown:
              'Demostración práctica de consultas parametrizadas con `PreparedStatement` en Java 21 y funciones transaccionales PL/pgSQL.',
            image_urls: [],
            duration_seconds: 1420,
            is_free_preview: false,
            sort_order: 2,
            created_at: '2026-11-01T11:30:00Z',
            updated_at: '2026-11-01T11:30:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000002',
    instructor_id: '00000000-0000-4000-8000-000000000102',
    area_id: 'cdd09021-cfea-4097-b4fa-43ba3dfce651',
    title: 'Ingeniería de LLMs, Agentes Autónomos y Sistemas RAG en Producción',
    slug: 'ingenieria-llms-agentes-rag',
    description:
      'Construye arquitecturas de Inteligencia Artificial Generativa con búsqueda vectorial en PostgreSQL (pgvector), evaluación sistemática de alucinaciones y orquestación multi-agente.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-03T09:00:00Z',
    updated_at: '2026-11-08T16:00:00Z',
    enrolled_count: 215,
    free_preview_count: 2,
    lessons_count: 3,
    area: OFFICIAL_AREAS_FALLBACK[1],
    instructor: {
      id: '00000000-0000-4000-8000-000000000102',
      email: 'valeria.montes@openlms.edu',
      full_name: 'Dra. Valeria Montes',
      auth_provider: 'google',
      is_instructor: true,
      created_at: '2026-10-05T00:00:00Z',
      updated_at: '2026-10-05T00:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000102',
        headline: 'Lead AI Scientist & PhD en Aprendizaje Profundo',
        bio: 'Especialista en modelos fundacionales multimodales, inferencia distribuida y recuperación densa de información.',
        avatar_url:
          'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
        avatar_archivo_id: null,
        website_url: 'https://valeriamontes.ai',
        github_url: 'https://github.com/valeria-ai',
        social_links: {
          linkedin: 'https://linkedin.com',
          youtube: 'https://youtube.com',
        },
        updated_at: '2026-10-15T00:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000003',
        course_id: 'c1000000-0000-4000-8000-000000000002',
        title: 'Módulo 1: Arquitectura Transformer y Embeddings Semánticos',
        sort_order: 1,
        created_at: '2026-11-03T09:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000005',
            section_id: 'd1000000-0000-4000-8000-000000000003',
            title: '1.1 Atención Multi-Cabeza y Contexto Extendido en Modelos 2026 (Demo Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
            recurso_archivo_id: null,
            content_markdown:
              'Exploración visual del mecanismo de atención escalada por producto punto y optimización FlashAttention-3.',
            image_urls: [],
            duration_seconds: 840,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-03T09:00:00Z',
            updated_at: '2026-11-03T09:00:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000006',
            section_id: 'd1000000-0000-4000-8000-000000000003',
            title: '1.2 Implementación de Búsqueda Híbrida (BM25 + Vectores) en PostgreSQL 16',
            lesson_type: 'article',
            content_url: null,
            recurso_archivo_id: null,
            content_markdown: `# Búsqueda Híbrida Semántica y Léxica en PostgreSQL 16

Combinar similitud coseno con **Reciprocal Rank Fusion (RRF)** mejora sustancialmente el recall en dominios técnicos.

\`\`\`sql
SELECT id, title,
       1 - (embedding <=> $1::vector) AS semantic_score
FROM knowledge_chunks
ORDER BY embedding <=> $1::vector
LIMIT 10;
\`\`\`

### Buenas Prácticas de Chunking
1. Preservar encabezados jerárquicos Markdown.
2. Mantener un solapamiento semántico del 12% al 15%.
3. Adjuntar metadatos verificables para trazabilidad de citas.`,
            image_urls: [
              'https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 960,
            is_free_preview: true,
            sort_order: 2,
            created_at: '2026-11-03T09:30:00Z',
            updated_at: '2026-11-03T09:30:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000007',
            section_id: 'd1000000-0000-4000-8000-000000000003',
            title: '1.3 Evaluación Automatizada (LLM-as-a-Judge) y Guardrails en Producción',
            lesson_type: 'presentation',
            content_url: null,
            recurso_archivo_id: null,
            content_markdown:
              'Métricas de fidelidad, relevancia de respuesta y latencia P99 en pipelines empresariales.',
            image_urls: [
              'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 1100,
            is_free_preview: false,
            sort_order: 3,
            created_at: '2026-11-03T10:00:00Z',
            updated_at: '2026-11-03T10:00:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000003',
    instructor_id: '00000000-0000-4000-8000-000000000103',
    area_id: 'b895cb78-775d-45f9-b413-81ab33ebd865',
    title: 'Arquitectura Hexagonal con Java 21, Spring Boot 3, React 19 y PostgreSQL 16',
    slug: 'arquitectura-hexagonal-java21-react19',
    description:
      'Diseña sistemas empresariales desacoplados aplicando Clean Architecture, POO pura, Virtual Threads (Project Loom), HikariCP y almacenamiento híbrido transaccional BYTEA.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-05T08:00:00Z',
    updated_at: '2026-11-08T18:00:00Z',
    enrolled_count: 189,
    free_preview_count: 2,
    lessons_count: 3,
    area: OFFICIAL_AREAS_FALLBACK[2],
    instructor: {
      id: '00000000-0000-4000-8000-000000000103',
      email: 'carlos.mendoza@openlms.edu',
      full_name: 'Ing. Carlos Mendoza',
      auth_provider: 'microsoft',
      is_instructor: true,
      created_at: '2026-10-10T00:00:00Z',
      updated_at: '2026-10-10T00:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000103',
        headline: 'Principal Java & Distributed Systems Architect',
        bio: 'Arquitecto de software enfocado en sistemas de misión crítica, JVM de baja latencia y bases de datos relacionales.',
        avatar_url:
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
        avatar_archivo_id: null,
        website_url: 'https://carlosmendoza.dev',
        github_url: 'https://github.com/cmendoza-arch',
        social_links: {
          linkedin: 'https://linkedin.com',
        },
        updated_at: '2026-10-15T00:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000004',
        course_id: 'c1000000-0000-4000-8000-000000000003',
        title: 'Módulo 1: Dominio Rico en POO y Persistencia Transaccional ACID',
        sort_order: 1,
        created_at: '2026-11-05T08:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000008',
            section_id: 'd1000000-0000-4000-8000-000000000004',
            title: '1.1 Separación de Capas: Domain, Application, Infrastructure y Presentation (Demo)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
            recurso_archivo_id: null,
            content_markdown:
              'Cómo aislar las entidades del negocio (`Course`, `Lesson`, `Enrollment`) de los detalles de transporte HTTP y JDBC.',
            image_urls: [],
            duration_seconds: 760,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-05T08:00:00Z',
            updated_at: '2026-11-05T08:00:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000009',
            section_id: 'd1000000-0000-4000-8000-000000000004',
            title: '1.2 Almacenamiento Híbrido BYTEA + Caché Local con Triggers Diferidos',
            lesson_type: 'article',
            content_url: null,
            recurso_archivo_id: null,
            content_markdown: `# Persistencia Híbrida de Archivos Binarios (PostgreSQL BYTEA + Disco Local)

Para evitar enlaces rotos cuando un contenedor efímero se reinicia, **OpenLMS** persiste cada imagen de forma atómica en \`public.archivos\` y \`public.archivo_contenido\`.

\`\`\`sql
-- Función transaccional atómica
SELECT * FROM public.guardar_archivo_binario_atomico(
  p_usuario_id,
  p_titulo,
  p_descripcion,
  p_tipo,
  p_tipo_entidad,
  p_nombre_original,
  p_nombre_unico,
  p_url_relativa,
  p_en_disco_local,
  p_datos_binarios,
  p_mime_type
);
\`\`\`

Si la inserción de \`datos_binarios\` falla, el \`CONSTRAINT TRIGGER\` diferido \`trg_exigir_archivo_contenido\` aborta la transacción garantizando consistencia 100% ACID.`,
            image_urls: [
              'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 650,
            is_free_preview: true,
            sort_order: 2,
            created_at: '2026-11-05T08:20:00Z',
            updated_at: '2026-11-05T08:20:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000010',
            section_id: 'd1000000-0000-4000-8000-000000000004',
            title: '1.3 Optimización del Pool HikariCP y Virtual Threads en Java 21',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4',
            recurso_archivo_id: null,
            content_markdown: 'Configuración de pool de conexiones sobre SSL hacia Supabase PostgreSQL 16.',
            image_urls: [],
            duration_seconds: 980,
            is_free_preview: false,
            sort_order: 3,
            created_at: '2026-11-05T09:00:00Z',
            updated_at: '2026-11-05T09:00:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000004',
    instructor_id: '00000000-0000-4000-8000-000000000104',
    area_id: 'a1000000-0000-4000-8000-000000000004',
    title: 'Python desde Cero: Programación, Algoritmos y Automatización',
    slug: 'python-desde-cero',
    description:
      'Aprende a programar desde las bases con Python: variables, estructuras de control, funciones, listas, diccionarios y desarrollo de scripts prácticos de automatización.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1526379095098-d400fd0bf935?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-06T12:00:00Z',
    updated_at: '2026-11-08T19:00:00Z',
    enrolled_count: 240,
    free_preview_count: 2,
    lessons_count: 4,
    area: OFFICIAL_AREAS_FALLBACK[3],
    instructor: {
      id: '00000000-0000-4000-8000-000000000104',
      email: 'mateo.silva@openlms.edu',
      full_name: 'Ing. Mateo Silva',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-10-12T00:00:00Z',
      updated_at: '2026-10-12T00:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000104',
        headline: 'Tech Lead Python & Especialista en Automatización de Software',
        bio: 'Desarrollador senior con más de 10 años creando herramientas de automatización, APIs RESTful y pipelines de datos en Python.',
        avatar_url:
          'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80',
        avatar_archivo_id: null,
        website_url: 'https://mateosilva.dev',
        github_url: 'https://github.com/mateosilva-dev',
        social_links: {
          linkedin: 'https://linkedin.com',
          twitter: 'https://x.com',
        },
        updated_at: '2026-10-15T00:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000005',
        course_id: 'c1000000-0000-4000-8000-000000000004',
        title: 'Módulo 1: Fundamentos de Programación y Sintaxis',
        sort_order: 1,
        created_at: '2026-11-06T12:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000011',
            section_id: 'd1000000-0000-4000-8000-000000000005',
            title: '1.1 Instalación, Entorno Virtual y Primer Script en Python (Preview Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            recurso_archivo_id: null,
            content_markdown: `### Introducción a Python 3

Python es uno de los lenguajes de programación más demandados y versátiles del mundo, utilizado en:
- **Desarrollo Web y APIs** (FastAPI, Django, Flask)
- **Ciberseguridad y Hacking Ético** (scripting de reconocimiento, explotación, escaneo de puertos)
- **Inteligencia Artificial y Machine Learning** (PyTorch, TensorFlow, Pandas)
- **Automatización de Infraestructura y DevOps**

En esta primera sesión preparamos el entorno local con Python 3.12 y ejecutamos nuestro primer script interactivo.`,
            image_urls: [],
            duration_seconds: 750,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-06T12:00:00Z',
            updated_at: '2026-11-06T12:00:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000012',
            section_id: 'd1000000-0000-4000-8000-000000000005',
            title: '1.2 Variables, Tipos de Datos y Control de Flujo Condicional',
            lesson_type: 'article',
            content_url: null,
            recurso_archivo_id: null,
            content_markdown: `# Variables y Estructuras de Control en Python

En Python el tipado es dinámico y fuertemente tipado. No requieres declarar tipos estáticos, pero las operaciones se validan con rigor en tiempo de ejecución.

## 1. Tipos Primitivos y Asignación

\`\`\`python
curso = "Python desde Cero"   # str
horas_duracion = 12            # int
tasa_aprobacion = 98.5         # float
es_activo = True               # bool
\`\`\`

## 2. Decisiones Lógicas con If-Elif-Else

\`\`\`python
def evaluar_acceso(rol: str, nivel_seguridad: int) -> bool:
    if rol == "admin" and nivel_seguridad >= 3:
        print("Acceso total al servidor corporativo concedido.")
        return True
    elif rol == "desarrollador":
        print("Acceso limitado a entorno de pruebas (Staging).")
        return True
    else:
        print("Acceso denegado por política Zero Trust.")
        return False
\`\`\`

## 3. Bucles y Recorridos de Colecciones

\`\`\`python
servidores = ["web-prod-01", "db-prod-01", "api-gateway"]

for srv in servidores:
    print(f"Verificando estado de salud de {srv}...")
\`\`\``,
            image_urls: [
              'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 600,
            is_free_preview: true,
            sort_order: 2,
            created_at: '2026-11-06T12:30:00Z',
            updated_at: '2026-11-06T12:30:00Z',
          },
        ],
      },
      {
        id: 'd1000000-0000-4000-8000-000000000006',
        course_id: 'c1000000-0000-4000-8000-000000000004',
        title: 'Módulo 2: Estructuras de Datos y Automatización',
        sort_order: 2,
        created_at: '2026-11-06T13:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000013',
            section_id: 'd1000000-0000-4000-8000-000000000006',
            title: '2.1 Colecciones Clave: Listas, Tuplas, Sets y Diccionarios',
            lesson_type: 'presentation',
            content_url: null,
            recurso_archivo_id: null,
            content_markdown:
              'Presentación interactiva sobre estructuras de datos nativas en Python y complejidades algorítmicas Big-O.',
            image_urls: [
              'https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=900&q=80',
            ],
            duration_seconds: 840,
            is_free_preview: false,
            sort_order: 1,
            created_at: '2026-11-06T13:00:00Z',
            updated_at: '2026-11-06T13:00:00Z',
          },
          {
            id: 'e1000000-0000-4000-8000-000000000014',
            section_id: 'd1000000-0000-4000-8000-000000000006',
            title: '2.2 Scripting: Automatización de Archivos y Consumo de APIs REST',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
            recurso_archivo_id: null,
            content_markdown:
              'Construcción de un script en Python para procesar registros masivos y consultar endpoints HTTP con la librería requests.',
            image_urls: [],
            duration_seconds: 1100,
            is_free_preview: false,
            sort_order: 2,
            created_at: '2026-11-06T13:30:00Z',
            updated_at: '2026-11-06T13:30:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000005',
    instructor_id: '00000000-0000-4000-8000-000000000105',
    area_id: 'a1000000-0000-4000-8000-000000000005',
    title: 'Redes Cisco y Enrutamiento TCP/IP en Infraestructura Corporativa',
    slug: 'redes-cisco-enrutamiento-tcpip',
    description:
      'Aprende diseño de redes empresariales, protocolos IPv4/IPv6, switches, VLANs, enrutamiento dinámico OSPF y seguridad perimetral de extremo a extremo.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-06T14:00:00Z',
    updated_at: '2026-11-06T14:00:00Z',
    enrolled_count: 164,
    lessons_count: 1,
    free_preview_count: 1,
    area: OFFICIAL_AREAS_FALLBACK[4],
    instructor: {
      id: '00000000-0000-4000-8000-000000000105',
      email: 'rodrigo.paz@openlms.edu',
      full_name: 'Ing. Rodrigo Paz',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-11-06T14:00:00Z',
      updated_at: '2026-11-06T14:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000105',
        avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        headline: 'Especialista en Telecomunicaciones y Cisco CCNA/CCNP',
        bio: 'Especialista en Telecomunicaciones y Certificado Cisco CCNA/CCNP.',
        website_url: null,
        github_url: null,
        avatar_archivo_id: null,
        social_links: {},
        updated_at: '2026-11-06T14:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000007',
        course_id: 'c1000000-0000-4000-8000-000000000005',
        title: 'Módulo 1: Fundamentos de Enrutamiento y Conmutación',
        sort_order: 1,
        created_at: '2026-11-06T14:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000015',
            section_id: 'd1000000-0000-4000-8000-000000000007',
            title: '1.1 Modelo OSI, TCP/IP y Subnetting VLSM (Preview Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            recurso_archivo_id: null,
            content_markdown: 'Comprende el flujo de paquetes, cabeceras IP, direccionamiento y cálculo de subredes.',
            image_urls: [],
            duration_seconds: 900,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-06T14:00:00Z',
            updated_at: '2026-11-06T14:00:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000006',
    instructor_id: '00000000-0000-4000-8000-000000000102',
    area_id: 'a1000000-0000-4000-8000-000000000006',
    title: 'Ciencia de Datos Aplicada, Análisis Estadístico y Machine Learning',
    slug: 'ciencia-de-datos-analisis-estadistico',
    description:
      'Domina el ciclo de vida de los datos: extracción, limpieza con Pandas, análisis exploratorio estadístico y construcción de modelos predictivos.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-06T15:00:00Z',
    updated_at: '2026-11-06T15:00:00Z',
    enrolled_count: 230,
    lessons_count: 1,
    free_preview_count: 1,
    area: OFFICIAL_AREAS_FALLBACK[5],
    instructor: {
      id: '00000000-0000-4000-8000-000000000102',
      email: 'valeria.montes@openlms.edu',
      full_name: 'Dra. Valeria Montes',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-11-06T15:00:00Z',
      updated_at: '2026-11-06T15:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000102',
        avatar_url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
        headline: 'Investigadora en Machine Learning y Big Data',
        bio: 'Doctora en Ciencias de la Computación, investigadora en Machine Learning y Big Data.',
        website_url: null,
        github_url: null,
        avatar_archivo_id: null,
        social_links: {},
        updated_at: '2026-11-06T15:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000008',
        course_id: 'c1000000-0000-4000-8000-000000000006',
        title: 'Módulo 1: Análisis Exploratorio de Datos (EDA)',
        sort_order: 1,
        created_at: '2026-11-06T15:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000016',
            section_id: 'd1000000-0000-4000-8000-000000000008',
            title: '1.1 Manipulación de Datasets y Métricas Estadísticas (Preview Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
            recurso_archivo_id: null,
            content_markdown: 'Carga de datasets, detección de outliers y visualización con Seaborn y Matplotlib.',
            image_urls: [],
            duration_seconds: 960,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-06T15:00:00Z',
            updated_at: '2026-11-06T15:00:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000007',
    instructor_id: '00000000-0000-4000-8000-000000000103',
    area_id: 'a1000000-0000-4000-8000-000000000007',
    title: 'Administración Avanzada de Linux y Servidores Empresariales',
    slug: 'administracion-linux-servidores',
    description:
      'Administración práctica de distribuciones Linux (Ubuntu/Debian, RHEL), gestión de servicios systemd, seguridad SSH y virtualización de servidores.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1629654297299-c8506221ca97?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-06T16:00:00Z',
    updated_at: '2026-11-06T16:00:00Z',
    enrolled_count: 178,
    lessons_count: 1,
    free_preview_count: 1,
    area: OFFICIAL_AREAS_FALLBACK[6],
    instructor: {
      id: '00000000-0000-4000-8000-000000000103',
      email: 'carlos.mendoza@openlms.edu',
      full_name: 'Ing. Carlos Mendoza',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-11-06T16:00:00Z',
      updated_at: '2026-11-06T16:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000103',
        avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
        headline: 'Arquitecto Cloud y SysAdmin Linux',
        bio: 'Arquitecto Cloud y Administrador de Sistemas Linux con 12 años de experiencia.',
        website_url: null,
        github_url: null,
        avatar_archivo_id: null,
        social_links: {},
        updated_at: '2026-11-06T16:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000009',
        course_id: 'c1000000-0000-4000-8000-000000000007',
        title: 'Módulo 1: Control de Procesos y Hardening de Seguridad',
        sort_order: 1,
        created_at: '2026-11-06T16:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000017',
            section_id: 'd1000000-0000-4000-8000-000000000009',
            title: '1.1 Permisos POSIX, ACLs y Gestión de Usuarios (Preview Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
            recurso_archivo_id: null,
            content_markdown: 'Aprende comandos esenciales para auditar y endurecer privilegios en Linux.',
            image_urls: [],
            duration_seconds: 780,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-06T16:00:00Z',
            updated_at: '2026-11-06T16:00:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000008',
    instructor_id: '00000000-0000-4000-8000-000000000104',
    area_id: 'a1000000-0000-4000-8000-000000000008',
    title: 'Internet de las Cosas (IoT) con ESP32, Sensores y Protocolo MQTT',
    slug: 'iot-esp32-sensores-mqtt',
    description:
      'Construye soluciones conectadas: programa microcontroladores ESP32, integra sensores analógicos y digitales, y transmite telemetría en tiempo real por MQTT.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-06T17:00:00Z',
    updated_at: '2026-11-06T17:00:00Z',
    enrolled_count: 142,
    lessons_count: 1,
    free_preview_count: 1,
    area: OFFICIAL_AREAS_FALLBACK[7],
    instructor: {
      id: '00000000-0000-4000-8000-000000000104',
      email: 'mateo.silva@openlms.edu',
      full_name: 'Ing. Mateo Silva',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-11-06T17:00:00Z',
      updated_at: '2026-11-06T17:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000104',
        avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80',
        headline: 'Ingeniero Electrónico y Firmware IoT',
        bio: 'Ingeniero Electrónico y Desarrollador de Firmware para dispositivos embebidos.',
        website_url: null,
        github_url: null,
        avatar_archivo_id: null,
        social_links: {},
        updated_at: '2026-11-06T17:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000010',
        course_id: 'c1000000-0000-4000-8000-000000000008',
        title: 'Módulo 1: Arquitectura IoT y Conectividad WiFi',
        sort_order: 1,
        created_at: '2026-11-06T17:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000018',
            section_id: 'd1000000-0000-4000-8000-000000000010',
            title: '1.1 Setup de ESP32 y Conexión a Broker MQTT (Preview Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyBlazes.mp4',
            recurso_archivo_id: null,
            content_markdown: 'Configura el entorno de desarrollo y envía tus primeros paquetes de telemetría.',
            image_urls: [],
            duration_seconds: 720,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-06T17:00:00Z',
            updated_at: '2026-11-06T17:00:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'c1000000-0000-4000-8000-000000000009',
    instructor_id: '00000000-0000-4000-8000-000000000106',
    area_id: 'a1000000-0000-4000-8000-000000000009',
    title: 'Excel Empresarial Avanzado, Power Query y Automatización de Reportes',
    slug: 'excel-empresarial-power-query',
    description:
      'Optimiza tu productividad: domina funciones complejas, modelado de datos, tablas dinámicas avanzadas, Power Query y dashboards ejecutivos de alto impacto.',
    thumbnail_url:
      'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1000&q=80',
    thumbnail_archivo_id: null,
    is_published: true,
    created_at: '2026-11-06T18:00:00Z',
    updated_at: '2026-11-06T18:00:00Z',
    enrolled_count: 310,
    lessons_count: 1,
    free_preview_count: 1,
    area: OFFICIAL_AREAS_FALLBACK[8],
    instructor: {
      id: '00000000-0000-4000-8000-000000000106',
      email: 'mariana.cordero@openlms.edu',
      full_name: 'Lic. Mariana Cordero',
      auth_provider: 'local',
      is_instructor: true,
      created_at: '2026-11-06T18:00:00Z',
      updated_at: '2026-11-06T18:00:00Z',
      social_profile: {
        user_id: '00000000-0000-4000-8000-000000000106',
        avatar_url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80',
        headline: 'Especialista en Automatización y BI',
        bio: 'Especialista en Automatización de Procesos de Negocio y Business Intelligence.',
        website_url: null,
        github_url: null,
        avatar_archivo_id: null,
        social_links: {},
        updated_at: '2026-11-06T18:00:00Z',
      },
    },
    sections: [
      {
        id: 'd1000000-0000-4000-8000-000000000011',
        course_id: 'c1000000-0000-4000-8000-000000000009',
        title: 'Módulo 1: Fórmulas Dinámicas y Modelado de Datos',
        sort_order: 1,
        created_at: '2026-11-06T18:00:00Z',
        lessons: [
          {
            id: 'e1000000-0000-4000-8000-000000000019',
            section_id: 'd1000000-0000-4000-8000-000000000011',
            title: '1.1 Funciones Matriciales: BUSCARX, FILTRAR y UNIRCADENAS (Preview Libre)',
            lesson_type: 'video',
            content_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
            recurso_archivo_id: null,
            content_markdown: 'Domina las fórmulas modernas de Excel para transformar y cruzar información en segundos.',
            image_urls: [],
            duration_seconds: 840,
            is_free_preview: true,
            sort_order: 1,
            created_at: '2026-11-06T18:00:00Z',
            updated_at: '2026-11-06T18:00:00Z',
          },
        ],
      },
    ],
  },
];

