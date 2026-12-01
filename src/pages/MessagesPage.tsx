import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCheck,
  GraduationCap,
  MessageSquare,
  Send,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { HybridImage } from '../components/common/HybridImage';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  fetchDirectMessagesForThread,
  fetchUserMessageThreads,
  markThreadMessagesAsRead,
  sendCourseDirectMessage,
} from '../services/openLmsApi';
import type { DirectMessageRecord, MessageThreadRecord } from '../types/database';

function makeThreadKey(thread: Pick<MessageThreadRecord, 'thread_role' | 'course_id' | 'counterpart_id'>): string {
  return `${thread.thread_role}::${thread.course_id}::${thread.counterpart_id}`;
}

export const MessagesPage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [searchParams] = useSearchParams();
  const initialCourseId = searchParams.get('courseId') || '';
  const initialTabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<'student' | 'instructor'>(() =>
    initialTabParam === 'instructor' ? 'instructor' : 'student'
  );
  const [threads, setThreads] = useState<MessageThreadRecord[]>([]);
  const [loadingThreads, setLoadingThreads] = useState<boolean>(true);
  const [selectedThreadKey, setSelectedThreadKey] = useState<string>('');
  const [mobileChatOpen, setMobileChatOpen] = useState<boolean>(() => Boolean(initialCourseId));
  const [messages, setMessages] = useState<DirectMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [forbiddenAlert, setForbiddenAlert] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(async () => {
    if (!user) return;
    try {
      const list = await fetchUserMessageThreads();
      // Garantía adicional: nunca mostrar un hilo consigo mismo
      const safeList = list.filter((t) => t.counterpart_id !== user.id);
      setThreads(safeList);
    } catch (err) {
      console.error('[OpenLMS MessagesPage] Error cargando hilos 1-a-1:', err);
    } finally {
      setLoadingThreads(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setLoadingThreads(false);
      return;
    }
    setLoadingThreads(true);
    void loadThreads();
  }, [user?.id, loadThreads]);

  const studentThreads = useMemo(
    () => threads.filter((t) => t.thread_role === 'student_to_instructor'),
    [threads]
  );

  const instructorThreads = useMemo(
    () => threads.filter((t) => t.thread_role === 'instructor_to_student'),
    [threads]
  );

  const showInstructorTab = Boolean(user?.is_instructor || instructorThreads.length > 0);

  const visibleThreads = useMemo(
    () => (activeTab === 'instructor' ? instructorThreads : studentThreads),
    [activeTab, instructorThreads, studentThreads]
  );

  const studentUnreadTotal = useMemo(
    () => studentThreads.reduce((acc, t) => acc + (t.unread_count || 0), 0),
    [studentThreads]
  );

  const instructorUnreadTotal = useMemo(
    () => instructorThreads.reduce((acc, t) => acc + (t.unread_count || 0), 0),
    [instructorThreads]
  );

  // Selección inicial inteligente (respeta ?courseId= y ?tab=instructor, o cambia a pestaña con hilos si la actual está vacía)
  useEffect(() => {
    if (loadingThreads) return;

    if (initialCourseId) {
      const targetMatch =
        threads.find(
          (t) =>
            t.course_id === initialCourseId &&
            (initialTabParam === 'instructor'
              ? t.thread_role === 'instructor_to_student'
              : t.thread_role === 'student_to_instructor')
        ) || threads.find((t) => t.course_id === initialCourseId);

      if (targetMatch && !selectedThreadKey) {
        setActiveTab(
          targetMatch.thread_role === 'instructor_to_student' ? 'instructor' : 'student'
        );
        setSelectedThreadKey(makeThreadKey(targetMatch));
        return;
      }
    }

    if (
      activeTab === 'student' &&
      studentThreads.length === 0 &&
      showInstructorTab &&
      instructorThreads.length > 0 &&
      !selectedThreadKey
    ) {
      setActiveTab('instructor');
      setSelectedThreadKey(makeThreadKey(instructorThreads[0]));
      return;
    }

    const existsInVisible = visibleThreads.some(
      (t) => makeThreadKey(t) === selectedThreadKey
    );
    if (!existsInVisible) {
      setSelectedThreadKey(visibleThreads.length > 0 ? makeThreadKey(visibleThreads[0]) : '');
    }
  }, [
    loadingThreads,
    threads,
    studentThreads,
    instructorThreads,
    visibleThreads,
    activeTab,
    showInstructorTab,
    selectedThreadKey,
    initialCourseId,
    initialTabParam,
  ]);

  const activeThread = useMemo(
    () => threads.find((t) => makeThreadKey(t) === selectedThreadKey) || null,
    [threads, selectedThreadKey]
  );

  // Cargar últimos 50 mensajes estrictamente para el par (course_id, counterpart_id) + Realtime filtrado
  useEffect(() => {
    if (!user || !activeThread) {
      setMessages([]);
      return;
    }

    const { course_id: courseId, counterpart_id: counterpartId } = activeThread;
    let active = true;
    setLoadingMessages(true);
    setForbiddenAlert(null);

    const syncPairMessages = async () => {
      try {
        const list = await fetchDirectMessagesForThread(courseId, counterpartId, 50);
        if (!active) return;
        setMessages(list);

        const hasUnreadFromCounterpart = list.some(
          (m) =>
            m.sender_id === counterpartId &&
            m.receiver_id === user.id &&
            !m.is_read
        );
        if (hasUnreadFromCounterpart) {
          await markThreadMessagesAsRead(courseId, counterpartId);
          if (!active) return;
          setMessages((prev) =>
            prev.map((m) =>
              m.sender_id === counterpartId && m.receiver_id === user.id
                ? { ...m, is_read: true }
                : m
            )
          );
          setThreads((prev) =>
            prev.map((t) =>
              t.course_id === courseId && t.counterpart_id === counterpartId
                ? { ...t, unread_count: 0 }
                : t
            )
          );
        }
      } catch (err) {
        console.error('[OpenLMS MessagesPage] Error cargando hilo:', err);
      } finally {
        if (active) setLoadingMessages(false);
      }
    };

    void syncPairMessages();

    const channel = supabase
      .channel(`openlms_dm_pair_${courseId}_${counterpartId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'direct_messages',
          filter: `course_id=eq.${courseId}`,
        },
        (payload) => {
          const rec = (payload.new || payload.old) as Partial<DirectMessageRecord> | null;
          if (!rec) return;
          const matchesPair =
            (rec.sender_id === user.id && rec.receiver_id === counterpartId) ||
            (rec.sender_id === counterpartId && rec.receiver_id === user.id);
          if (matchesPair) {
            void syncPairMessages();
          } else {
            // Refrescar contadores de otros hilos del mismo curso sin mezclar mensajes
            void loadThreads();
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id, activeThread?.course_id, activeThread?.counterpart_id, loadThreads]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedThreadKey]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeThread || !text.trim()) return;
    if (activeThread.counterpart_id === user.id) {
      setForbiddenAlert('No puedes enviarte mensajes directos a ti mismo.');
      return;
    }

    setSending(true);
    setForbiddenAlert(null);

    try {
      const created = await sendCourseDirectMessage({
        courseId: activeThread.course_id,
        senderId: user.id,
        receiverId: activeThread.counterpart_id,
        messageText: text,
      });

      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created]
      );
      setThreads((prev) =>
        prev.map((t) =>
          makeThreadKey(t) === makeThreadKey(activeThread)
            ? {
                ...t,
                last_message_text: created.message_text,
                last_message_at: created.sent_at,
              }
            : t
        )
      );
      setText('');
    } catch (err) {
      setForbiddenAlert(
        err instanceof Error
          ? err.message
          : '403 Forbidden: No tienes permiso para enviar mensajes en este hilo.'
      );
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-3xl glass-pill mx-auto flex items-center justify-center text-[var(--text-primary)]">
          <MessageSquare className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Inicia sesión para usar la Mensajería Directa
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Comunícate en privado 1 a 1 con el docente titular de cada curso en el que estés
          matriculado o con los estudiantes inscritos en tus cursos.
        </p>
        <Link
          to="/auth"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full apple-btn-primary text-sm font-semibold shadow-sm"
        >
          <span>Iniciar Sesión</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-0 sm:px-2 py-2 sm:py-4 space-y-4 sm:space-y-6">
      {/* Cabecera estilo Apple Graphite & Titanium Glass (Oculta en móvil cuando un chat está abierto a pantalla completa) */}
      <div
        className={`${
          mobileChatOpen ? 'hidden md:flex' : 'flex'
        } flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4`}
      >
        <div className="min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Mensajería en Tiempo Real · Hilos Privados 1 a 1
          </span>
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] mt-1">
            Mensajería Directa Estudiante ↔ Docente
          </h1>
        </div>

        {/* Selector de Rol Dual (Apple Segmented Control con scroll táctil seguro) */}
        <div className="overflow-x-auto scrollbar-none max-w-full self-start md:self-auto">
          <div
            className={`p-1 rounded-full border inline-flex items-center gap-1 ${
              isLight
                ? 'bg-black/[0.05] border-black/[0.08]'
                : 'bg-white/[0.05] border-white/[0.1]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('student');
                setMobileChatOpen(false);
                setForbiddenAlert(null);
              }}
              className={`px-3 sm:px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-all ${
                activeTab === 'student'
                  ? isLight
                    ? 'bg-[#1D1D1F] text-white shadow-sm'
                    : 'bg-[#F5F5F7] text-[#1D1D1F] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 shrink-0" />
              <span>Mis Docentes ({studentThreads.length})</span>
              {studentUnreadTotal > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    activeTab === 'student'
                      ? isLight
                        ? 'bg-white/20 text-white'
                        : 'bg-black/15 text-[#1D1D1F]'
                      : isLight
                      ? 'bg-[#1D1D1F] text-white'
                      : 'bg-[#F5F5F7] text-[#1D1D1F]'
                  }`}
                >
                  {studentUnreadTotal}
                </span>
              )}
            </button>

            {showInstructorTab && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('instructor');
                  setMobileChatOpen(false);
                  setForbiddenAlert(null);
                }}
                className={`px-3 sm:px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-all ${
                  activeTab === 'instructor'
                    ? isLight
                      ? 'bg-[#1D1D1F] text-white shadow-sm'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Mis Estudiantes ({instructorThreads.length})</span>
                {instructorUnreadTotal > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      activeTab === 'instructor'
                        ? isLight
                          ? 'bg-white/20 text-white'
                          : 'bg-black/15 text-[#1D1D1F]'
                        : isLight
                        ? 'bg-[#1D1D1F] text-white'
                        : 'bg-[#F5F5F7] text-[#1D1D1F]'
                    }`}
                  >
                    {instructorUnreadTotal}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* PATRÓN MASTER–DETAIL NATIVO EN MÓVIL/PLEGABLE (< 768px) Y 2 COLUMNAS EN >= 768px */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 min-h-[calc(100dvh-15rem)] md:min-h-[580px]">
        {/* Columna Izquierda: Lista de Hilos 1-a-1 (Master) */}
        <div
          className={`${
            mobileChatOpen ? 'hidden md:flex' : 'flex'
          } md:col-span-5 lg:col-span-4 glass-card rounded-2xl sm:rounded-3xl overflow-hidden flex-col shadow-sm min-w-0`}
        >
          <div className="p-3.5 sm:p-4 border-b border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              {activeTab === 'instructor'
                ? `Mis Estudiantes (${instructorThreads.length})`
                : `Mis Docentes (${studentThreads.length})`}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {activeTab === 'instructor'
                ? 'Conversaciones privadas independientes por alumno y curso'
                : 'Cursos de otros docentes en los que estás matriculado'}
            </p>
          </div>

          <div className="flex-1 divide-y divide-black/5 dark:divide-white/[0.06] overflow-y-auto">
            {loadingThreads ? (
              <div className="p-4 space-y-3 animate-pulse">
                <div className="h-16 rounded-2xl bg-black/[0.05] dark:bg-white/[0.05]" />
                <div className="h-16 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
              </div>
            ) : visibleThreads.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {activeTab === 'instructor'
                    ? 'Aún no hay estudiantes matriculados en tus cursos. Cuando un alumno se inscriba o te escriba, aparecerá aquí como un hilo privado individual.'
                    : 'Aún no estás matriculado en cursos de otros docentes. Inscríbete gratis en el catálogo para habilitar el chat con su docente.'}
                </p>
                <Link
                  to={activeTab === 'instructor' ? '/studio' : '/catalog'}
                  className="inline-block px-5 py-2.5 rounded-full apple-btn-primary text-xs font-semibold shadow-sm"
                >
                  {activeTab === 'instructor' ? 'Ir a Course Studio' : 'Explorar Catálogo'}
                </Link>
              </div>
            ) : (
              visibleThreads.map((thread) => {
                const key = makeThreadKey(thread);
                const isSelected = key === selectedThreadKey;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedThreadKey(key);
                      setMobileChatOpen(true);
                      setForbiddenAlert(null);
                    }}
                    className={`touch-target w-full text-left p-3.5 sm:p-4 transition flex items-start gap-3 ${
                      isSelected
                        ? isLight
                          ? 'bg-black/[0.06] ring-1 ring-inset ring-black/15'
                          : 'bg-white/[0.09] ring-1 ring-inset ring-white/20'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <HybridImage
                      archivoId={thread.counterpart_avatar_archivo_id}
                      fallbackUrl={thread.counterpart_avatar_url}
                      placeholderText={thread.counterpart_name.slice(0, 2).toUpperCase()}
                      className="w-10 h-10 rounded-2xl object-cover shrink-0 shadow-sm border border-black/5 dark:border-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                          {thread.counterpart_name}
                        </span>
                        {thread.unread_count > 0 && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isLight
                                ? 'bg-[#1D1D1F] text-white'
                                : 'bg-[#F5F5F7] text-[#1D1D1F]'
                            }`}
                          >
                            {thread.unread_count}
                          </span>
                        )}
                      </div>

                      <p className="text-xs font-medium text-[var(--text-secondary)] line-clamp-1 mt-0.5">
                        {thread.course_title}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="text-[11px] text-[var(--text-tertiary)] truncate">
                          {thread.area_name}
                        </span>
                        {thread.last_message_at && (
                          <span className="text-[10px] text-[var(--text-tertiary)] shrink-0">
                            {new Date(thread.last_message_at).toLocaleDateString('es-ES', {
                              day: '2-digit',
                              month: 'short',
                            })}
                          </span>
                        )}
                      </div>

                      {thread.last_message_text && (
                        <p className="text-[11px] text-[var(--text-tertiary)] line-clamp-1 mt-1">
                          {thread.last_message_text}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Columna Derecha: Hilo de Chat 1 a 1 en Tiempo Real (Detail — altura 100dvh en móvil) */}
        <div
          className={`${
            mobileChatOpen ? 'flex h-[calc(100dvh-10.5rem)] md:h-auto' : 'hidden md:flex'
          } md:col-span-7 lg:col-span-8 glass-canvas-panel rounded-2xl sm:rounded-3xl overflow-hidden flex-col shadow-lg border border-black/5 dark:border-white/10 min-w-0`}
        >
          {activeThread ? (
            <>
              {/* Cabecera del Hilo con Botón "← Volver" en Móvil */}
              <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] flex items-center justify-between gap-2.5 sm:gap-4 shrink-0">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileChatOpen(false)}
                    className="md:hidden touch-target px-2 py-1.5 rounded-full glass-pill text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0"
                    aria-label="Volver a la lista de conversaciones"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span className="hidden min-[340px]:inline">Volver</span>
                  </button>
                  <HybridImage
                    archivoId={activeThread.counterpart_avatar_archivo_id}
                    fallbackUrl={activeThread.counterpart_avatar_url}
                    placeholderText={activeThread.counterpart_name.slice(0, 2).toUpperCase()}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl object-cover shrink-0 shadow-sm border border-black/5 dark:border-white/10"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <h3 className="text-xs sm:text-base font-semibold text-[var(--text-primary)] truncate">
                        {activeThread.counterpart_name}
                      </h3>
                      <span
                        className={`hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isLight
                            ? 'bg-black/[0.05] border-black/10 text-[#6E6E73]'
                            : 'bg-white/[0.07] border-white/15 text-[#A1A1AA]'
                        }`}
                      >
                        {activeThread.thread_role === 'instructor_to_student'
                          ? 'Estudiante'
                          : 'Docente Titular'}
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] truncate mt-0.5">
                      {activeThread.course_title}
                      <span className="hidden sm:inline text-[var(--text-tertiary)]">
                        {' '}· {activeThread.area_name}
                      </span>
                    </p>
                  </div>
                </div>

                <Link
                  to={`/courses/${activeThread.course_slug}`}
                  className="text-[11px] sm:text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline shrink-0"
                >
                  Ver Curso →
                </Link>
              </div>

              {/* Lista de Mensajes (Scroll interno fluido) */}
              <div className="flex-1 min-h-0 p-3.5 sm:p-6 space-y-3 sm:space-y-4 overflow-y-auto md:max-h-[460px] bg-black/[0.02] dark:bg-black/25">
                {loadingMessages ? (
                  <div className="py-12 text-center text-xs text-[var(--text-secondary)] animate-pulse">
                    Cargando conversación privada...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <MessageSquare className="w-8 h-8 text-[var(--text-secondary)] mx-auto opacity-70" />
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {activeThread.thread_role === 'instructor_to_student'
                        ? `Conversación privada con ${activeThread.counterpart_name}`
                        : `Inicia la conversación con ${activeThread.counterpart_name}`}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                      Este hilo 1 a 1 es completamente privado entre ustedes sobre{' '}
                      <strong className="text-[var(--text-primary)]">
                        {activeThread.course_title}
                      </strong>
                      .
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id === user.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-3 space-y-1 shadow-sm ${
                            isMine
                              ? 'bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]'
                              : 'glass-pill text-[var(--text-primary)]'
                          }`}
                        >
                          <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                            {msg.message_text}
                          </p>
                          <div className="flex items-center justify-end gap-1.5 text-[10px] opacity-75">
                            <span>
                              {new Date(msg.sent_at).toLocaleTimeString('es-ES', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMine && (
                              <CheckCheck
                                className={`w-3.5 h-3.5 ${
                                  msg.is_read ? 'text-[#32D74B]' : 'opacity-70'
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

              {/* Alerta de Rechazo 403 Forbidden (RN05) */}
              {forbiddenAlert && (
                <div className="mx-6 mt-3 p-4 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs sm:text-sm text-[#EF4444] flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">{forbiddenAlert}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      La mensajería directa está protegida por RN05 y RLS de Supabase.
                    </p>
                  </div>
                </div>
              )}

              {/* Formulario de Envío (Sticky y cómodo con teclado virtual móvil) */}
              <form
                onSubmit={handleSend}
                className="p-3 sm:p-4 border-t border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] flex items-center gap-2 sm:gap-3 shrink-0"
              >
                <input
                  type="text"
                  required
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Mensaje a ${activeThread.counterpart_name}...`}
                  className="flex-1 min-w-0 px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-white/25 focus:ring-1 focus:ring-white/15"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="touch-target px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 shrink-0 shadow-sm disabled:opacity-50"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span className="hidden min-[360px]:inline">{sending ? 'Enviando...' : 'Enviar'}</span>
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
                  Tus conversaciones privadas 1 a 1
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {activeTab === 'instructor'
                    ? 'Selecciona a un estudiante en la lista lateral para responder sus consultas sobre tus cursos.'
                    : 'Selecciona un curso en la lista lateral para escribir en privado a su docente titular.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
