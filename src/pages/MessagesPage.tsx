import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCheck,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { HybridImage } from '../components/common/HybridImage';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  fetchPublishedCourses,
  fetchStudentLearningState,
  fetchStudioCoursesSummary,
  sendCourseDirectMessage,
} from '../services/openLmsApi';
import type { CourseRecord, DirectMessageRecord } from '../types/database';

export const MessagesPage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [searchParams] = useSearchParams();
  const initialCourseId = searchParams.get('courseId') || '';

  const [enrolledCourses, setEnrolledCourses] = useState<CourseRecord[]>([]);
  const [allCatalogCourses, setAllCatalogCourses] = useState<CourseRecord[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(initialCourseId);
  const [messages, setMessages] = useState<DirectMessageRecord[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [forbiddenAlert, setForbiddenAlert] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      fetchStudentLearningState(user.id),
      user.is_instructor ? fetchStudioCoursesSummary(user.id) : Promise.resolve([]),
      fetchPublishedCourses({ currentUserId: user.id }),
    ]).then(([studentState, instructorCourses, catalogList]) => {
      if (!active) return;
      const map = new Map<string, CourseRecord>();
      for (const e of studentState.enrollments) {
        if (e.course) map.set(e.course.id, e.course);
      }
      for (const ic of instructorCourses) {
        map.set(ic.id, ic);
      }
      const list = Array.from(map.values());
      setEnrolledCourses(list);
      setAllCatalogCourses(catalogList);

      if (!selectedCourseId && list.length > 0) {
        setSelectedCourseId(list[0].id);
      }
    });

    return () => {
      active = false;
    };
  }, [user?.id, user?.is_instructor]);

  // Cargar mensajes paginados (últimos 50) únicamente del canal seleccionado + Realtime filtrado por curso
  useEffect(() => {
    if (!user || !selectedCourseId) {
      setMessages([]);
      return;
    }

    let active = true;

    const loadChannelMessages = async () => {
      const { data } = await supabase
        .from('direct_messages')
        .select('id, course_id, sender_id, receiver_id, message_text, is_read, sent_at')
        .eq('course_id', selectedCourseId)
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .order('sent_at', { ascending: false })
        .limit(50);

      if (active && data) {
        setMessages((data as DirectMessageRecord[]).reverse());
      }
    };

    loadChannelMessages();

    const channel = supabase
      .channel(`openlms_dm_${selectedCourseId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'direct_messages',
          filter: `course_id=eq.${selectedCourseId}`,
        },
        () => {
          loadChannelMessages();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id, selectedCourseId]);

  // Marcar mensajes recibidos en el curso seleccionado como leídos (is_read = true)
  useEffect(() => {
    if (!user || !selectedCourseId) return;
    const unreadIds = messages
      .filter(
        (m) =>
          m.course_id === selectedCourseId &&
          m.receiver_id === user.id &&
          !m.is_read
      )
      .map((m) => m.id);

    if (unreadIds.length > 0) {
      supabase
        .from('direct_messages')
        .update({ is_read: true })
        .in('id', unreadIds)
        .then(() => {
          setMessages((prev) =>
            prev.map((m) =>
              unreadIds.includes(m.id) ? { ...m, is_read: true } : m
            )
          );
        });
    }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedCourseId, messages.length, user]);

  const activeCourse = useMemo(() => {
    return (
      enrolledCourses.find((c) => c.id === selectedCourseId) ||
      allCatalogCourses.find((c) => c.id === selectedCourseId) ||
      null
    );
  }, [enrolledCourses, allCatalogCourses, selectedCourseId]);

  const threadMessages = useMemo(() => {
    return messages.filter((m) => m.course_id === selectedCourseId);
  }, [messages, selectedCourseId]);

  const unreadCountByCourse = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!user) return counts;
    for (const m of messages) {
      if (m.receiver_id === user.id && !m.is_read) {
        counts[m.course_id] = (counts[m.course_id] || 0) + 1;
      }
    }
    return counts;
  }, [messages, user]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeCourse || !text.trim()) return;

    setSending(true);
    setForbiddenAlert(null);

    try {
      // Determinar el receptor: si el usuario actual es el docente del curso, responde al último estudiante; si es estudiante, envía al docente titular
      const lastStudentSender = threadMessages
        .slice()
        .reverse()
        .find((m) => m.sender_id !== user.id)?.sender_id;

      const receiverId =
        activeCourse.instructor_id === user.id
          ? lastStudentSender || user.id
          : activeCourse.instructor_id;

      const created = await sendCourseDirectMessage({
        courseId: activeCourse.id,
        senderId: user.id,
        receiverId,
        messageText: text,
      });

      setMessages((prev) => [...prev, created]);
      setText('');
    } catch (err) {
      setForbiddenAlert(
        err instanceof Error
          ? err.message
          : '403 Forbidden: No estás matriculado en este curso.'
      );
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <MessageSquare className="w-12 h-12 text-[#0071E3] dark:text-[#2997FF] mx-auto" />
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Inicia sesión para usar la Mensajería Directa
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Comunícate en privado con el docente titular de cada curso en el que estés
          matriculado.
        </p>
        <Link
          to="/auth"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full apple-btn-primary text-sm font-semibold text-white shadow-sm"
        >
          <span>Iniciar Sesión</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#0071E3] dark:text-[#0A84FF]">
            <span>Mensajería en Tiempo Real</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Mensajería Directa Estudiante ↔ Docente
          </h1>
        </div>

        {/* Selector compacto para móvil (en Desktop se usa la lista lateral estilo Apple Messages) */}
        <div className="flex items-center gap-2 lg:hidden">
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            Canal:
          </label>
          <select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setForbiddenAlert(null);
            }}
            className="px-3.5 py-2 rounded-2xl glass-pill text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#0071E3] dark:focus:ring-[#0A84FF]"
            style={{
              colorScheme: theme === 'dark' ? 'dark' : 'light',
              backgroundColor: theme === 'dark' ? '#181B24' : '#FFFFFF',
              color: theme === 'dark' ? '#F5F5F7' : '#1D1D1F',
            }}
          >
            <option value="">Seleccionar curso...</option>
            {allCatalogCourses.map((c) => {
              const isEnrolled = enrolledCourses.some((ec) => ec.id === c.id);
              return (
                <option key={c.id} value={c.id}>
                  {isEnrolled ? '✓ [Matriculado] ' : '🔒 [No Matriculado] '}
                  {c.title}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[600px]">
        {/* Columna Izquierda: Lista de Conversaciones por Curso Matriculado (4 cols) */}
        <div className="lg:col-span-4 glass-card rounded-3xl overflow-hidden flex flex-col shadow-sm">
          <div className="p-4 border-b border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.04]">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Mis Canales por Curso ({enrolledCourses.length})
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Solo cursos con matrícula activa
            </p>
          </div>

          <div className="flex-1 divide-y divide-black/5 dark:divide-white/5 overflow-y-auto">
            {enrolledCourses.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  Aún no estás matriculado en ningún curso. Inscríbete gratis en el
                  catálogo para habilitar el chat con su docente.
                </p>
                <Link
                  to="/catalog"
                  className="inline-block px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold text-white shadow-sm"
                >
                  Ir al Catálogo
                </Link>
              </div>
            ) : (
              enrolledCourses.map((course) => {
                const isSelected = course.id === selectedCourseId;
                const unread = unreadCountByCourse[course.id] || 0;
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => {
                      setSelectedCourseId(course.id);
                      setForbiddenAlert(null);
                    }}
                    className={`touch-target w-full text-left p-4 transition flex items-start gap-3 ${
                      isSelected
                        ? 'bg-[#0071E3]/15 dark:bg-[#0A84FF]/20 border-l-4 border-[#0071E3] dark:border-[#0A84FF]'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <HybridImage
                      archivoId={
                        course.instructor?.social_profile?.avatar_archivo_id
                      }
                      fallbackUrl={course.instructor?.social_profile?.avatar_url}
                      placeholderText={
                        course.instructor?.full_name?.slice(0, 2) || 'DO'
                      }
                      className="w-10 h-10 rounded-2xl object-cover shrink-0 shadow-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] truncate">
                          {course.instructor?.full_name || 'Docente Titular'}
                        </span>
                        {unread > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#0071E3] dark:bg-[#0A84FF] text-[10px] font-bold text-white shadow-sm">
                            {unread} nuevo(s)
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] line-clamp-1 mt-0.5">
                        {course.title}
                      </p>
                      <span className="text-[11px] text-[var(--text-tertiary)]">
                        {course.area?.name || 'General'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Columna Derecha: Hilo de Chat 1 a 1 en Tiempo Real (8 cols) con Mayor Profundidad */}
        <div className="lg:col-span-8 glass-canvas-panel rounded-3xl overflow-hidden flex flex-col shadow-lg border border-white/10 dark:border-white/10 light:border-black/5">
          {activeCourse ? (
            <>
              {/* Cabecera del Hilo */}
              <div className="px-6 py-4 border-b border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.04] flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <HybridImage
                    archivoId={
                      activeCourse.instructor?.social_profile?.avatar_archivo_id
                    }
                    fallbackUrl={
                      activeCourse.instructor?.social_profile?.avatar_url
                    }
                    placeholderText={
                      activeCourse.instructor?.full_name?.slice(0, 2) || 'DO'
                    }
                    className="w-10 h-10 rounded-2xl object-cover shrink-0 shadow-sm"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                      {activeCourse.title}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      Docente Titular:{' '}
                      <strong className="text-[var(--text-primary)]">
                        {activeCourse.instructor?.full_name || 'Docente OpenLMS'}
                      </strong>
                    </p>
                  </div>
                </div>

                <Link
                  to={`/courses/${activeCourse.slug}`}
                  className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline shrink-0"
                >
                  Ver Curso →
                </Link>
              </div>

              {/* Lista de Mensajes */}
              <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[420px] bg-black/[0.02] dark:bg-black/25">
                {threadMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <MessageSquare className="w-8 h-8 text-[var(--text-secondary)] mx-auto opacity-70" />
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Inicia la conversación con el docente titular
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                      Tus mensajes se envían de forma privada y se sincronizan en tiempo real con el docente.
                    </p>
                  </div>
                ) : (
                  threadMessages.map((msg) => {
                    const isMine = msg.sender_id === user.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-3 space-y-1 shadow-sm ${
                            isMine
                              ? 'bg-[#1D1D1F] text-white dark:bg-white/20 dark:border dark:border-white/15'
                              : 'glass-pill text-[var(--text-primary)]'
                          }`}
                        >
                          <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                            {msg.message_text}
                          </p>
                          <div className="flex items-center justify-end gap-1.5 text-[10px] font-mono opacity-80">
                            <span>
                              {new Date(msg.sent_at).toLocaleTimeString('es-ES', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMine && (
                              <CheckCheck
                                className={`w-3.5 h-3.5 ${
                                  msg.is_read ? 'text-[#32D74B]' : 'text-white/70'
                                }`}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Alerta de Rechazo 403 Forbidden si no está matriculado (RN05) */}
              {forbiddenAlert && (
                <div className="mx-6 mt-3 p-4 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444] text-xs sm:text-sm text-[#EF4444] flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">{forbiddenAlert}</p>
                    <p className="text-xs text-[var(--text-primary)]/80">
                      Solo los estudiantes matriculados pueden enviar consultas al docente del curso.
                    </p>
                  </div>
                </div>
              )}

              {/* Formulario de Envío */}
              <form
                onSubmit={handleSend}
                className="p-4 border-t border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] flex items-center gap-3"
              >
                <input
                  type="text"
                  required
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Escribe un mensaje directo al docente..."
                  className="flex-1 px-4 py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/10"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="touch-target px-5 py-3 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold flex items-center gap-2 shrink-0 shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  <span>{sending ? 'Enviando...' : 'Enviar'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-4">
              <div className="w-16 h-16 rounded-3xl glass-pill flex items-center justify-center text-[var(--text-secondary)] shadow-sm">
                <MessageSquare className="w-8 h-8 opacity-80" />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Tus conversaciones privadas
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Selecciona uno de tus canales en la lista lateral para leer y enviar consultas en tiempo real a tu docente titular.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

