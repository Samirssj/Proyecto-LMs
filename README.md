# OpenLMS — Plataforma Educativa Multimedia

Plataforma de gestión de aprendizaje (LMS) moderna, modular y de alto rendimiento, diseñada con una experiencia de usuario inspirada en **Apple Liquid Glass & Minimalismo Cromático**, arquitectura **React 19 + TypeScript + Vite + Tailwind CSS v4**, base de datos y autenticación **Supabase**, y microservicio backend en **Java Spring Boot**.

---

## Características Principales

- **Diseño Apple Liquid Glass:**
  - Materiales translúcidos multicapa con desenfoque (`backdrop-blur-2xl`), gradientes ambientales de malla y bordes especulares sutiles.
  - Paleta minimalista inspirada en Titanio Natural y Grafito (eliminando saturaciones excesivas y contrastes rígidos).
  - Modo Oscuro y Modo Claro integrados con transiciones fluidas.
  - Navegación superior unificada con buscador Spotlight (`⌘K`) y menú de perfil.

- **Reproductor Multimedia Polimórfico (Course Player):**
  - Soporte para streaming de videos de **YouTube** (watch, shorts, youtu.be) y **Vimeo** mediante reproductores embebidos oficiales.
  - Almacenamiento híbrido para archivos multimedia locales (`BYTEA`, Supabase Storage e IndexedDB para offline/alta velocidad).
  - Lecciones interactivas en Video, Presentaciones (PDF/PPT) y Artículos con formato Markdown enriquecido.
  - Vista previa libre (*Free Preview*) para lecciones públicas antes de matricularse.

- **Course Studio para Docentes:**
  - Panel integral de gestión de cursos: creación, edición, borrador, publicación y despublicación.
  - Estructuración dinámica de secciones y lecciones con reordenamiento y subida de archivos multimedia.
  - Eliminación segura en cascada (FK-safe) que preserva la consistencia de la base de datos.

- **Módulo de Reportes y Analíticas (RP01 – RP05):**
  - **RP01:** Catálogo de cursos publicados con filtros por área temática y búsqueda textual.
  - **RP02:** Avance de aprendizaje del estudiante con porcentaje de completitud.
  - **RP03:** Estudiantes inscritos por curso para docentes.
  - **RP04:** Estado de cursos del instructor (Borrador vs. Publicado, inscritos y lecciones).
  - **RP05:** Registro de auditoría de accesos denegados (401/403).
  - Exportación instantánea de reportes a **Excel (.xlsx)** y **PDF** con diseño corporativo.

- **Rendimiento Ultrarrápido:**
  - División de código por rutas (*Route Code-Splitting*) con `React.lazy()` y `<Suspense>`: bundle inicial reducido en más de un 94% (~85 kB).
  - Caché en memoria client-side (SWR) para navegación a 0 ms.
  - DNS prefetching y preconnect hacia Supabase.

---

## Tecnologías Utilizadas

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide React.
- **Backend:** Java 17+, Spring Boot, Maven, PostgreSQL / Supabase.
- **Reportes:** jsPDF, XLSX (SheetJS), html2canvas, DOMPurify.
- **Almacenamiento:** Híbrido (Supabase Storage + PostgreSQL BYTEA + IndexedDB).

---

## Requisitos Previos

- [Node.js](https://nodejs.org/) v18+ o superior.
- [npm](https://www.npmjs.com/) o [pnpm](https://pnpm.io/).
- [Java JDK 17+](https://adoptium.net/) (opcional, para el backend Spring Boot local).

---

## Instalación y Puesta en Marcha

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/Samirssj/Proyecto-LMs.git
   cd Proyecto-LMs
   ```

2. **Instalar dependencias:**
   ```bash
   npm install
   ```

3. **Configurar variables de entorno:**
   Copia el archivo `.env.example` a `.env`:
   ```bash
   cp .env.example .env
   ```

4. **Iniciar el servidor de desarrollo:**
   ```bash
   npm run dev
   ```
   La aplicación estará disponible en `http://localhost:5173`.

5. **Compilar para producción:**
   ```bash
   npm run build
   ```

---

## Licencia

Distribuido bajo la licencia MIT. Consulta el archivo `LICENSE` para más información.
