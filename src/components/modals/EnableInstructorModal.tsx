import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  GraduationCap,
  Search,
  X,
  Shield,
  Cpu,
  Code,
  Briefcase,
  HeartPulse,
  Brain,
  Stethoscope,
  Scale,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { fetchAreas } from '../../services/openLmsApi';
import type { AreaRecord } from '../../types/database';
import { AnimatedIcon } from '../common/AnimatedIcon';

export const EnableInstructorModal: React.FC = () => {
  const {
    user,
    teachingAreaIds,
    isTeachingModalOpen,
    closeTeachingModal,
    enableInstructorRole,
  } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const navigate = useNavigate();

  const [areas, setAreas] = useState<AreaRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isTeachingModalOpen) {
      fetchAreas().then((list) => {
        setAreas(list);
      });
      setSelectedIds(teachingAreaIds.length > 0 ? teachingAreaIds : []);
      setErrorMsg(null);
    }
  }, [isTeachingModalOpen, teachingAreaIds]);

  const filteredAreas = useMemo(() => {
    if (!query.trim()) return areas;
    const q = query.trim().toLowerCase();
    return areas.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description && a.description.toLowerCase().includes(q))
    );
  }, [areas, query]);

  if (!isTeachingModalOpen) return null;

  const toggleArea = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const renderAreaIcon = (iconName: string | null) => {
    switch (iconName) {
      case 'Shield':
        return <Shield className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'Cpu':
        return <Cpu className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'Code':
        return <Code className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'Briefcase':
        return <Briefcase className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'HeartPulse':
        return <HeartPulse className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'Brain':
        return <Brain className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'Stethoscope':
        return <Stethoscope className="w-5 h-5 text-[var(--text-primary)]" />;
      case 'Scale':
        return <Scale className="w-5 h-5 text-[var(--text-primary)]" />;
      default:
        return <GraduationCap className="w-5 h-5 text-[#32D74B]" />;
    }
  };

  const handleConfirm = async () => {
    if (!user) {
      closeTeachingModal();
      navigate('/auth');
      return;
    }
    if (selectedIds.length === 0) {
      setErrorMsg('Selecciona al menos un Área de Enseñanza para continuar.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await enableInstructorRole(selectedIds);
      closeTeachingModal();
      navigate('/studio');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al activar el rol docente');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-teaching-title"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] rounded-2xl sm:rounded-3xl glass-canvas-panel shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className={`p-4 sm:p-6 border-b flex items-start justify-between gap-3 sm:gap-4 shrink-0 ${isLight ? 'border-black/5 bg-black/[0.01]' : 'border-white/[0.08] bg-white/[0.02]'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl glass-pill flex items-center justify-center p-1.5 shrink-0 shadow-sm">
              <AnimatedIcon name="acceso" className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold mb-0.5 text-[var(--text-secondary)]">
                <span>Habilitar Rol Docente</span>
              </div>
              <h2 id="modal-teaching-title" className="text-base sm:text-xl font-bold text-[var(--text-primary)] leading-snug">
                Enseñar en la Plataforma OpenLMS
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTeachingModal}
            className="touch-target flex items-center justify-center rounded-full p-2 glass-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition shrink-0"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 flex-1 overflow-y-auto">
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Activa tu acceso a <strong className="text-[var(--text-primary)]">Course Studio</strong> conservando
            íntegramente tu historial y cursos como estudiante. Busca y selecciona una o varias{' '}
            <strong className="text-[var(--text-primary)]">Áreas de Enseñanza</strong> de tu especialidad:
          </p>

          {/* Buscador con autocompletado */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar área temática (ej. Ciberseguridad, IA, Programación)..."
              className="w-full pl-10 pr-4 py-3 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
            />
          </div>

          {/* Grid de áreas seleccionables */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredAreas.map((area) => {
              const isSelected = selectedIds.includes(area.id);
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => toggleArea(area.id)}
                  className={`touch-target text-left p-3.5 rounded-2xl border transition flex items-start gap-3 ${
                    isSelected
                      ? isLight
                        ? 'bg-black/5 border-black/20 text-[#1D1D1F] shadow-sm'
                        : 'bg-white/10 border-white/20 text-[#F5F5F7] shadow-sm'
                      : 'glass-pill hover:glass-hover text-[var(--text-primary)] border-transparent'
                  }`}
                >
                  <div className="mt-0.5 p-2 rounded-xl glass-pill shrink-0">
                    {renderAreaIcon(area.icon_name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[var(--text-primary)] truncate">
                        {area.name}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                          isSelected
                            ? isLight
                              ? 'bg-[#1D1D1F] border-[#1D1D1F] text-white'
                              : 'bg-[#F5F5F7] border-[#F5F5F7] text-[#1D1D1F]'
                            : 'border-white/20'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-tertiary)] line-clamp-2 mt-1">
                      {area.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-[#FF453A]/15 border border-[#FF453A]/30 text-sm text-[#FF453A] flex items-center gap-2.5">
              <AnimatedIcon name="alerta" className="w-5 h-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`p-6 border-t flex flex-col sm:flex-row items-center justify-between gap-4 ${isLight ? 'border-black/5 bg-black/[0.01]' : 'border-white/[0.08] bg-white/[0.01]'}`}>
          <span className="text-xs text-[var(--text-secondary)] font-medium">
            {selectedIds.length} área(s) seleccionada(s)
          </span>
          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={closeTeachingModal}
              className="touch-target px-5 py-2.5 rounded-full apple-btn-secondary text-xs sm:text-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className="touch-target px-6 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold shadow-sm disabled:opacity-50"
            >
              {submitting
                ? 'Activando Course Studio...'
                : user?.is_instructor
                ? 'Actualizar Áreas e Ir a Studio'
                : 'Activar Modo Docente Ahora'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

