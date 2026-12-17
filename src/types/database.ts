export type AuthProviderType = 'local' | 'google' | 'microsoft';

export type ArchivoEntidadEnum =
  | 'avatar'
  | 'course_thumbnail'
  | 'lesson_image'
  | 'lesson_presentation'
  | 'lesson_video'
  | 'general';

export type LessonTypeEnum = 'video' | 'presentation' | 'article';

export interface UserRecord {
  id: string;
  email: string;
  full_name: string;
  auth_provider: AuthProviderType;
  is_instructor: boolean;
  is_admin: boolean;
  suspended_until?: string | null;
  suspension_reason?: string | null;
  suspended_at?: string | null;
  is_suspended?: boolean;
  created_at: string;
  updated_at: string;
}

export interface SocialLinks {
  linkedin?: string;
  twitter?: string;
  youtube?: string;
  [key: string]: string | undefined;
}

export interface SocialProfileRecord {
  user_id: string;
  headline: string | null;
  bio: string | null;
  avatar_url: string | null;
  avatar_archivo_id: string | null;
  website_url: string | null;
  github_url: string | null;
  social_links: SocialLinks;
  updated_at: string;
}

export interface ArchivoRecord {
  id: string;
  usuario_id: string | null;
  titulo: string;
  descripcion: string | null;
  tipo: string;
  tipo_entidad: ArchivoEntidadEnum;
  nombre_original: string;
  nombre_unico: string;
  url_relativa: string;
  en_disco_local: boolean;
  tiene_contenido_binario: boolean;
  created_at: string;
  updated_at: string;
}

export interface ArchivoContenidoRecord {
  archivo_id: string;
  datos_binarios: string; // hex string \x...
  mime_type: string;
  tamano_bytes: number;
  sha256_hash: string | null;
  created_at: string;
}

export interface AreaRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon_name: string | null;
  created_at?: string;
}

export interface InstructorTeachingAreaRecord {
  instructor_id: string;
  area_id: string;
  assigned_at: string;
  area?: AreaRecord;
}

export interface CourseRecord {
  id: string;
  instructor_id: string;
  area_id: string;
  title: string;
  slug: string;
  description: string | null;
  thumbnail_url: string | null;
  thumbnail_archivo_id: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  // Enriched joined fields
  area?: AreaRecord;
  instructor?: (Omit<UserRecord, 'is_admin'> & { is_admin?: boolean }) & {
    social_profile?: SocialProfileRecord | null;
  };
  enrolled_count?: number;
  free_preview_count?: number;
  lessons_count?: number;
  sections_count?: number;
  total_duration_seconds?: number;
  is_favorite?: boolean;
  sections?: SectionRecord[];
}

export interface SectionRecord {
  id: string;
  course_id: string;
  title: string;
  sort_order: number;
  created_at: string;
  lessons?: LessonRecord[];
}

export interface LessonImageRecord {
  lesson_id: string;
  archivo_id: string;
  sort_order: number;
  caption: string | null;
  archivo?: ArchivoRecord;
}

export type LessonAttachmentCategory =
  | 'video'
  | 'pdf'
  | 'presentation'
  | 'document'
  | 'spreadsheet'
  | 'archive'
  | 'image'
  | 'other';

export interface LessonAttachment {
  id: string;
  lesson_id: string;
  file_name: string;
  file_url: string;
  storage_path: string;
  mime_type: string;
  file_category: LessonAttachmentCategory;
  file_size_bytes: number;
  sort_order: number;
  created_at: string;
}

export interface LessonAttachmentInput {
  file_name: string;
  file_url: string;
  storage_path: string;
  mime_type: string;
  file_category: LessonAttachmentCategory;
  file_size_bytes: number;
  sort_order?: number;
}

export interface LessonRecord {
  id: string;
  section_id: string;
  title: string;
  lesson_type: LessonTypeEnum;
  content_url: string | null;
  recurso_archivo_id: string | null;
  content_markdown: string | null;
  image_urls: string[] | null;
  duration_seconds: number;
  is_free_preview: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  lesson_images?: LessonImageRecord[];
  attachments?: LessonAttachment[];
}

export type Lesson = LessonRecord;

export interface EnrollmentRecord {
  id: string;
  student_id: string;
  course_id: string;
  is_favorite: boolean;
  progress_percent: number;
  last_lesson_id: string | null;
  enrolled_at: string;
  last_activity_at: string;
  completed_at: string | null;
  final_score?: number | null;
  grade_feedback?: string | null;
  graded_by?: string | null;
  graded_at?: string | null;
  course?: CourseRecord;
}

export interface CourseStudentGradeItem {
  enrollment_id: string;
  course_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  student_avatar_url: string | null;
  student_avatar_archivo_id: string | null;
  progress_percent: number;
  enrolled_at: string;
  last_activity_at: string;
  completed_at: string | null;
  final_score: number | null;
  grade_feedback: string | null;
  graded_by: string | null;
  graded_at: string | null;
}

export interface CourseFavoriteRecord {
  user_id: string;
  course_id: string;
  created_at: string;
}

export interface LessonProgressRecord {
  id: string;
  enrollment_id: string;
  lesson_id: string;
  is_completed: boolean;
  last_position_seconds: number;
  completed_at: string | null;
  updated_at: string;
}

export interface DirectMessageRecord {
  id: string;
  course_id: string;
  sender_id: string;
  receiver_id: string;
  message_text: string;
  is_read: boolean;
  sent_at: string;
  sender?: UserRecord;
  receiver?: UserRecord;
  course?: Pick<CourseRecord, 'id' | 'title' | 'slug'>;
}

export type MessageThreadRole = 'student_to_instructor' | 'instructor_to_student';

export interface MessageThreadRecord {
  thread_role: MessageThreadRole;
  course_id: string;
  course_title: string;
  course_slug: string;
  area_name: string;
  counterpart_id: string;
  counterpart_name: string;
  counterpart_avatar_url: string | null;
  counterpart_avatar_archivo_id: string | null;
  last_message_text: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface AccessAuditLogRecord {
  id: string;
  user_id: string | null;
  ip_address: string | null;
  endpoint: string;
  http_method: string;
  http_status: 401 | 403 | number;
  reason: string;
  occurred_at: string;
}

/* Report Views (Tabla 19 ERS) */
export interface VwRp01StudentProgress {
  enrollment_id?: string;
  student_id: string;
  student_name?: string;
  course_id: string;
  course_title: string;
  area_name?: string;
  progress_percent: number;
  completed_lessons?: number;
  total_lessons?: number;
  status?: string;
  last_activity_at: string;
  enrolled_at?: string;
  completed_at?: string | null;
}

export interface VwRp02EnrolledAndFavorites {
  user_id: string;
  course_id: string;
  course_title: string;
  instructor_name: string;
  area_name: string;
  progress_percent: number;
  is_enrolled: boolean;
  is_favorite: boolean;
  status: string;
  last_activity_at?: string | null;
}

export interface VwRp03EnrolledByCourse {
  enrollment_id?: string;
  course_id: string;
  course_title: string;
  instructor_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  enrolled_at: string;
  progress_percent: number;
  last_activity_at: string | null;
  completed_at: string | null;
}

export interface VwRp04InstructorCoursesStatus {
  course_id: string;
  instructor_id: string;
  course_title: string;
  slug?: string;
  area_id?: string;
  area_name: string;
  is_published: boolean;
  status_label?: string;
  enrolled_count: number;
  free_preview_lessons_count: number;
  total_lessons_count?: number;
  created_at: string;
  updated_at?: string;
}

export interface VwRp05AccessAuditLogs {
  log_id?: string;
  id?: string;
  user_id: string | null;
  user_email?: string | null;
  ip_address: string | null;
  endpoint: string;
  http_method: string;
  http_status: number;
  reason: string;
  occurred_at: string;
}

/* Módulo de Administrador General (RBAC PostgreSQL) */
export interface AdminAreaBreakdownItem {
  area_id: string;
  area_name: string;
  area_slug: string;
  courses_count: number;
  published_courses_count: number;
  enrollments_count: number;
}

export interface AdminDashboardSummary {
  total_users: number;
  total_instructors: number;
  total_students: number;
  total_admins: number;
  suspended_users: number;
  total_courses: number;
  published_courses: number;
  draft_courses: number;
  total_enrollments: number;
  completed_enrollments: number;
  total_areas: number;
  total_lessons: number;
  total_attachments: number;
  total_messages: number;
  areas_breakdown: AdminAreaBreakdownItem[];
}

export interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  auth_provider: AuthProviderType | string;
  is_instructor: boolean;
  is_admin: boolean;
  created_at: string;
  updated_at: string;
  avatar_url: string | null;
  avatar_archivo_id: string | null;
  courses_created_count: number;
  enrollments_count: number;
  suspended_until?: string | null;
  suspension_reason?: string | null;
  suspended_at?: string | null;
  is_suspended?: boolean;
}

export interface AdminCourseItem {
  id: string;
  instructor_id: string;
  instructor_name: string;
  instructor_email: string;
  area_id: string;
  area_name: string;
  area_slug: string;
  title: string;
  slug: string;
  thumbnail_url: string | null;
  thumbnail_archivo_id: string | null;
  is_published: boolean;
  sections_count: number;
  lessons_count: number;
  enrolled_count: number;
  created_at: string;
  updated_at: string;
}

