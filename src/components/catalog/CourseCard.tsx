import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Gift, Heart, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  isAuthSessionRequiredError,
  prefetchCourseOutline,
  toggleCourseFavorite,
} from '../../services/openLmsApi';
import type { CourseRecord } from '../../types/database';
import { stripHtmlToPlainText } from '../../utils/richText';
import { HybridImage } from '../common/HybridImage';
import { RichTextContent } from '../ui/RichTextContent';

interface CourseCardProps {
  course: CourseRecord;
  onFavoriteToggled?: (courseId: string, nextFavorite: boolean) => void;
  onFavoriteError?: (message: string) => void;
}

export const CourseCard: React.FC<CourseCardProps> = ({
  course,
  onFavoriteToggled,
  onFavoriteError,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isFavorite, setIsFavorite] = useState(Boolean(course.is_favorite));
  const [toggling, setToggling] = useState(false);
  const [favError, setFavError] = useState<string | null>(null);
  const [requiresLogin, setRequiresLogin] = useState(false);

  useEffect(() => {
    setIsFavorite(Boolean(course.is_favorite));
  }, [course.is_favorite, course.id]);

  const handleFavoriteClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate('/auth');
      return;
    }
    if (toggling) return;
    setToggling(true);
    setFavError(null);
    setRequiresLogin(false);
    const optimistic = !isFavorite;
    setIsFavorite(optimistic);
    try {
      const nextState = await toggleCourseFavorite({
        courseId: course.id,
        userId: user.id,
      });
      setIsFavorite(nextState);
      onFavoriteToggled?.(course.id, nextState);
    } catch (err) {
      setIsFavorite(!optimistic);
      const sessionExpired = isAuthSessionRequiredError(err);
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el favorito en Supabase.';
      console.error('[OpenLMS CourseCard] Error guardando favorito:', err);
      if (onFavoriteError) {
        onFavoriteError(msg);
      } else {
        setFavError(msg);
        setRequiresLogin(sessionExpired);
      }
    } finally {
      setToggling(false);
    }
  };

  // Calcular duración total a partir del resumen ligero de la RPC o de las secciones cargadas
  const formattedDuration = useMemo(() => {
    let totalSec = Number(course.total_duration_seconds || 0);
    if (totalSec <= 0 && course.sections && course.sections.length > 0) {
      course.sections.forEach((s) => {
        (s.lessons || []).forEach((l) => {
          totalSec += l.duration_seconds || 0;
        });
      });
    }

    if (totalSec <= 0) {
      const count = course.lessons_count || 6;
      totalSec = count * 1250;
    }

    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);

    if (hours > 0 && minutes > 0) {
      return `${hours} h ${minutes} min`;
    } else if (hours > 0) {
      return `${hours} h`;
    } else {
      return `${Math.max(1, minutes)} min`;
    }
  }, [course.total_duration_seconds, course.sections, course.lessons_count]);

  const lessonCount = useMemo(() => {
    if (typeof course.lessons_count === 'number' && course.lessons_count > 0) {
      return course.lessons_count;
    }
    if (course.sections && course.sections.length > 0) {
      const sum = course.sections.reduce((acc, s) => acc + (s.lessons?.length || 0), 0);
      if (sum > 0) return sum;
    }
    return 6;
  }, [course.lessons_count, course.sections]);

  const enrolledCount = course.enrolled_count ?? 1;

  return (
    <Link
      to={`/courses/${course.slug}`}
      onMouseEnter={() => prefetchCourseOutline(course.slug, user?.id)}
      onFocus={() => prefetchCourseOutline(course.slug, user?.id)}
      className="group block rounded-[24px] overflow-hidden glass-card glass-hover shadow-lg flex flex-col justify-between transition-all"
    >
      <div>
        {/* Portada 16:9 Superior con Zoom Suave en Hover y Badges de Vidrio Oscurecido */}
        <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-zinc-800/80 via-zinc-900/90 to-zinc-950 flex flex-col justify-between p-3.5">
          {/* Imagen de fondo nítida y clara */}
          {(course.thumbnail_archivo_id || course.thumbnail_url) && (
            <div className="absolute inset-0">
              <HybridImage
                archivoId={course.thumbnail_archivo_id}
                fallbackUrl={course.thumbnail_url}
                placeholderText={course.area?.name || stripHtmlToPlainText(course.title)}
                alt={stripHtmlToPlainText(course.title)}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/30" />
            </div>
          )}

          {/* Fila Superior: Badges en Píldoras de Vidrio Oscurecido */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide glass-badge-overlay text-white">
                {course.area?.name || 'Tecnología'}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide glass-badge-overlay text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)] mr-1.5" />
                Preview Libre
              </span>
            </div>

            {/* Botón Circular de Favoritos (Wishlist) */}
            <button
              type="button"
              onClick={handleFavoriteClick}
              className={`touch-target w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 active:scale-95 ${
                isFavorite
                  ? 'bg-rose-500 border border-rose-400 text-white shadow-sm'
                  : 'glass-badge-overlay hover:bg-white/20 text-white'
              }`}
              title={isFavorite ? 'Quitar de Favoritos' : 'Guardar en Favoritos'}
              aria-label={isFavorite ? 'Quitar de Favoritos' : 'Guardar en Favoritos'}
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current text-white' : 'text-white'}`} />
            </button>
          </div>

          {/* Fila Inferior de la Portada: Duración estimada discreta */}
          <div className="relative z-10 flex items-center justify-between text-[11px] text-white/90 font-medium">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full glass-badge-overlay text-[10px]">
              <Clock className="w-3 h-3" />
              <span>{formattedDuration}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full glass-badge-overlay text-[10px]">
              <Users className="w-3 h-3" />
              <span>{enrolledCount} alumnos</span>
            </span>
          </div>
        </div>

        {/* Cuerpo de la Tarjeta */}
        <div className="p-4 sm:p-5 space-y-2.5 min-w-0">
          {favError && (
            <div className="px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-[11px] text-red-400 leading-snug flex flex-col gap-1.5">
              <span>{favError}</span>
              {requiresLogin && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    navigate('/auth');
                  }}
                  className="self-start px-2.5 py-1 rounded-full apple-btn-primary font-semibold text-[11px] hover:opacity-90 transition"
                >
                  Iniciar sesión
                </button>
              )}
            </div>
          )}
          {/* Título Principal en 2 líneas máximo */}
          <h3 className="text-base font-semibold leading-snug line-clamp-2 text-[var(--text-primary)] group-hover:opacity-80 transition-opacity">
            <RichTextContent html={course.title} inline />
          </h3>

          {/* Docente / Instructor con Avatar Circular */}
          <div className="flex items-center gap-2 pt-0.5">
            <div className="w-5 h-5 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center text-[10px] font-semibold text-[var(--text-secondary)]">
              {course.instructor?.full_name?.charAt(0) || 'D'}
            </div>
            <p className="text-xs font-medium text-[var(--text-secondary)] truncate">
              {course.instructor?.full_name || 'Docente OpenLMS'}
            </p>
          </div>

          {/* Descripción en 2 líneas (texto plano limpio sin etiquetas HTML) */}
          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
            {stripHtmlToPlainText(course.description) ||
              'Domina las habilidades y conceptos fundamentales con lecciones prácticas y recursos multimedia.'}
          </p>
        </div>
      </div>

      {/* Pie de la Tarjeta: Estado Minimalista */}
      <div className="px-5 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)] font-medium">
        <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
          <BookOpen className="w-3.5 h-3.5" />
          <span>{lessonCount} lecciones</span>
        </span>

        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-success)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)]" />
          <span>Acceso gratuito</span>
        </span>
      </div>
    </Link>
  );
};
