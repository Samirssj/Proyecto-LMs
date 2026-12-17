import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Camera,
  Check,
  CheckCircle2,
  Code2,
  Globe,
  GraduationCap,
  Lock,
  Search,
  ShieldCheck,
  UploadCloud,
  User,
} from 'lucide-react';
import { HybridImage } from '../components/common/HybridImage';
import { RichTextContent } from '../components/ui/RichTextContent';
import { AnimatedIcon } from '../components/common/AnimatedIcon';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getCachedAreas, getCachedStudentLearning } from '../services/apiCache';
import {
  isSupportedImageFile,
  uploadHybridBinaryFile,
} from '../services/hybridFileService';
import { fetchAreas, fetchStudentLearningState } from '../services/openLmsApi';
import type { AreaRecord, EnrollmentRecord } from '../types/database';

function isValidHttpUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const ProfilePage: React.FC = () => {
  const {
    user,
    socialProfile,
    teachingAreaIds,
    updateUserAndSocialProfile,
    enableInstructorRole,
    changeLocalPassword,
  } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === 'light';

  // Tarjeta 1: Perfil Público
  const [fullName, setFullName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [twitterUrl, setTwitterUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarArchivoId, setAvatarArchivoId] = useState<string | null>(null);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState(0);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  // Tarjeta 2: Rol Docente y Áreas de Enseñanza
  const [areas, setAreas] = useState<AreaRecord[]>(() => getCachedAreas());
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [areaSearch, setAreaSearch] = useState('');
  const [savingAreas, setSavingAreas] = useState(false);
  const [areasMessage, setAreasMessage] = useState<string | null>(null);

  // Tarjeta 3: Seguridad y Contraseña Condicional (RF13)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Registro global de calificaciones del estudiante (solo lectura)
  const [studentEnrollments, setStudentEnrollments] = useState<EnrollmentRecord[]>(
    () => (user ? getCachedStudentLearning(user.id)?.enrollments ?? [] : [])
  );
  const [loadingStudentGrades, setLoadingStudentGrades] = useState<boolean>(false);

  useEffect(() => {
    if (areas.length > 0) return;
    fetchAreas().then(setAreas);
  }, [areas.length]);

  useEffect(() => {
    if (!user?.id) {
      setStudentEnrollments([]);
      return;
    }
    let active = true;
    const cached = getCachedStudentLearning(user.id);
    if (cached) {
      setStudentEnrollments(cached.enrollments);
    } else {
      setLoadingStudentGrades(true);
    }
    fetchStudentLearningState(user.id)
      .then((res) => {
        if (active) setStudentEnrollments(res.enrollments);
      })
      .catch(() => {
        // Silencioso en perfil si no hay conectividad
      })
      .finally(() => {
        if (active) setLoadingStudentGrades(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || '');
    }
    if (socialProfile) {
      setHeadline(socialProfile.headline || '');
      setBio(socialProfile.bio || '');
      setWebsiteUrl(socialProfile.website_url || '');
      setGithubUrl(socialProfile.github_url || '');
      setLinkedinUrl(socialProfile.social_links?.linkedin || '');
      setTwitterUrl(socialProfile.social_links?.twitter || '');
      setYoutubeUrl(socialProfile.social_links?.youtube || '');
      setAvatarUrl(socialProfile.avatar_url || null);
      setAvatarArchivoId(socialProfile.avatar_archivo_id || null);
    }
    setSelectedAreas(teachingAreaIds);
  }, [user, socialProfile, teachingAreaIds]);

  const filteredAreas = useMemo(() => {
    if (!areaSearch.trim()) return areas;
    const q = areaSearch.trim().toLowerCase();
    return areas.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description && a.description.toLowerCase().includes(q))
    );
  }, [areas, areaSearch]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith('image/') && !isSupportedImageFile(file)) {
      setProfileError(
        'Selecciona un archivo de imagen válido (PNG, JPG, JPEG, WEBP, GIF, AVIF o BMP).'
      );
      e.target.value = '';
      return;
    }

    setUploadingAvatar(true);
    setProfileError(null);
    setAvatarUploadProgress(10);

    try {
      const uploaded = await uploadHybridBinaryFile({
        file,
        usuarioId: user.id,
        titulo: `Avatar de ${user.full_name}`,
        descripcion: 'Fotografía de perfil público almacenada en BYTEA',
        tipo: 'imagen',
        tipoEntidad: 'avatar',
        onProgress: setAvatarUploadProgress,
      });

      setAvatarArchivoId(uploaded.archivoId);
      setAvatarUrl(uploaded.urlRelativa);
      setProfileSuccess(
        `Avatar optimizado (${Math.round(uploaded.tamanoBytes / 1024)} KB) y persistido en PostgreSQL BYTEA (ID: ${uploaded.archivoId.slice(
          0,
          8
        )}...)`
      );
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Error al subir avatar en BYTEA'
      );
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  /**
   * RF03 CA2 — Valida formato de todas las URLs antes de guardar en public.social_profiles
   */
  const handleSavePublicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    const urlChecks = [
      { label: 'Sitio Web Personal', val: websiteUrl },
      { label: 'Repositorio GitHub', val: githubUrl },
      { label: 'LinkedIn', val: linkedinUrl },
      { label: 'X / Twitter', val: twitterUrl },
      { label: 'YouTube', val: youtubeUrl },
    ];

    for (const item of urlChecks) {
      if (!isValidHttpUrl(item.val)) {
        setProfileError(
          `La URL ingresada en "${item.label}" no es válida. Debe iniciar con https:// o http://.`
        );
        return;
      }
    }

    setSavingProfile(true);
    try {
      await updateUserAndSocialProfile({
        fullName,
        headline,
        bio,
        websiteUrl,
        githubUrl,
        socialLinks: {
          linkedin: linkedinUrl.trim() || undefined,
          twitter: twitterUrl.trim() || undefined,
          youtube: youtubeUrl.trim() || undefined,
        },
        avatarUrl,
        avatarArchivoId,
      });
      setProfileSuccess(
        'Perfil público y enlaces sociales guardados correctamente.'
      );
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Error al actualizar el perfil'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveTeachingAreas = async () => {
    if (selectedAreas.length === 0) {
      setAreasMessage('Selecciona al menos un Área de Enseñanza.');
      return;
    }
    setSavingAreas(true);
    setAreasMessage(null);
    try {
      await enableInstructorRole(selectedAreas);
      setAreasMessage(
        'Rol Docente y Áreas de Enseñanza guardadas correctamente.'
      );
    } catch (err) {
      setAreasMessage(
        err instanceof Error ? err.message : 'Error al guardar áreas de enseñanza'
      );
    } finally {
      setSavingAreas(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 6) {
      setPasswordError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('La confirmación de la nueva contraseña no coincide.');
      return;
    }

    setSavingPassword(true);
    try {
      await changeLocalPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess(
        'Contraseña actualizada exitosamente en Supabase Auth. Las sesiones previas han sido renovadas.'
      );
    } catch (err) {
      setPasswordError(
        err instanceof Error
          ? err.message
          : '400 Bad Request: La contraseña actual es incorrecta.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold">Inicia sesión para gestionar tu Perfil</h1>
        <Link
          to="/auth"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full apple-btn-primary text-sm font-semibold"
        >
          <span>Ir a Autenticación</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-0 sm:px-2 py-2 sm:py-4 space-y-6 sm:space-y-8">
      <div>
        <span className="text-xs font-semibold text-[var(--text-secondary)] tracking-wide">
          Gestión de Perfil y Seguridad
        </span>
        <h1 className="text-xl sm:text-3xl font-extrabold mt-1 text-[var(--text-primary)]">
          Perfil Público, Áreas de Enseñanza y Seguridad
        </h1>
      </div>

      {/* TARJETA 1: PERFIL PÚBLICO Y AVATAR */}
      <section
        className="glass-card rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-6 shadow-xl transition-all"
      >
        <div className={`flex items-center gap-3 border-b pb-4 ${isLight ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
          <div className="w-10 h-10 rounded-2xl glass-pill flex items-center justify-center text-[var(--text-secondary)]">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              1. Perfil Público y Fotografía
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Personaliza tu foto de perfil e información pública visible para la comunidad.
            </p>
          </div>
        </div>

        {/* Subida de Avatar - Limpio y Elegante sin cajas anidadas redundantes */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 py-2">
          <div className="relative shrink-0">
            <HybridImage
              archivoId={avatarArchivoId}
              fallbackUrl={avatarUrl}
              placeholderText={user.full_name.slice(0, 2)}
              className="w-20 h-20 rounded-full object-cover ring-2 ring-white/20 dark:ring-white/20 light:ring-black/10 shadow-md"
            />
          </div>

          <div className="space-y-1.5 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="touch-target px-5 py-2.5 rounded-full apple-btn-secondary text-xs font-semibold cursor-pointer inline-flex items-center gap-2 shadow-sm">
                <UploadCloud className="w-4 h-4" />
                <span>
                  {uploadingAvatar
                    ? `Subiendo (${avatarUploadProgress}%)...`
                    : 'Subir Fotografía'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
              {avatarArchivoId && (
                <span className="text-xs font-semibold text-[var(--status-success)] inline-flex items-center gap-1">
                  ✓ Foto cargada correctamente
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Formatos recomendados: PNG, JPG o WebP. Tamaño máximo 5MB.
            </p>
          </div>
        </div>

        {/* Formulario de datos y redes sociales */}
        <form onSubmit={handleSavePublicProfile} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Nombre completo
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Titular profesional
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Ej. Arquitecto de Software & Docente en Ciberseguridad"
                className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Biografía académica y profesional
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Comparte tu experiencia técnica, líneas de investigación y certificaciones..."
              className="w-full p-4 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Sitio web personal
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://mi-sitio.dev"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Perfil de GitHub
              </label>
              <div className="relative">
                <Code2 className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/usuario"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                LinkedIn
              </label>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                X (Twitter)
              </label>
              <input
                type="url"
                value={twitterUrl}
                onChange={(e) => setTwitterUrl(e.target.value)}
                placeholder="https://x.com/..."
                className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                YouTube
              </label>
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtube.com/@..."
                className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 border border-black/10 dark:border-white/10 shadow-sm"
              />
            </div>
          </div>

          {profileError && (
            <div className="p-3.5 rounded-2xl status-badge-error text-xs sm:text-sm flex items-center gap-2.5">
              <AnimatedIcon name="error" className="w-5 h-5 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          {profileSuccess && (
            <div className="p-3.5 rounded-2xl status-badge-success text-xs sm:text-sm flex items-center gap-2.5">
              <AnimatedIcon name="exito-subida-archivo" className="w-5 h-5 shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="touch-target px-6 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold shadow-sm"
            >
              {savingProfile ? 'Guardando Perfil...' : 'Guardar Perfil'}
            </button>
          </div>
        </form>
      </section>

      {/* TARJETA 2: ROL DOCENTE Y MIS ÁREAS DE ENSEÑANZA */}
      <section
        className="glass-card rounded-3xl p-6 sm:p-8 space-y-5 shadow-xl transition-all"
      >
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4 ${isLight ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl glass-pill flex items-center justify-center text-[var(--text-primary)]">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                2. Rol Docente y Mis Áreas de Enseñanza
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Estado actual:{' '}
                <strong
                  className={
                    user.is_instructor ? 'text-[var(--status-success)]' : 'text-[var(--status-warning)]'
                  }
                >
                  {user.is_instructor
                    ? 'Docente Activo'
                    : 'Estudiante'}
                </strong>
              </p>
            </div>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={areaSearch}
            onChange={(e) => setAreaSearch(e.target.value)}
            placeholder="Buscar y filtrar áreas de enseñanza..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl glass-pill text-sm transition focus:outline-none text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] border border-black/10 dark:border-white/10 focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {filteredAreas.map((area) => {
            const isSelected = selectedAreas.includes(area.id);
            return (
              <button
                key={area.id}
                type="button"
                onClick={() =>
                  setSelectedAreas((prev) =>
                    prev.includes(area.id)
                      ? prev.filter((id) => id !== area.id)
                      : [...prev, area.id]
                  )
                }
                className={`touch-target p-3.5 rounded-2xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition ${
                  isSelected
                    ? 'bg-[var(--cta-bg)] border-[var(--cta-bg)] text-[var(--cta-fg)] shadow-sm'
                    : 'glass-pill hover:glass-hover text-[var(--text-primary)] border-transparent'
                }`}
              >
                <span className="truncate">{area.name}</span>
                {isSelected && <Check className="w-4 h-4 shrink-0 stroke-[2.5]" />}
              </button>
            );
          })}
        </div>

        {areasMessage && (
          <div className="p-3.5 rounded-2xl status-badge-success text-xs font-semibold">
            {areasMessage}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={savingAreas}
            onClick={handleSaveTeachingAreas}
            className="touch-target px-6 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold shadow-sm"
          >
            {savingAreas
              ? 'Sincronizando...'
              : user.is_instructor
              ? 'Actualizar Mis Áreas de Enseñanza'
              : 'Activar Rol Docente con Áreas Seleccionadas'}
          </button>
        </div>
      </section>

      {/* TARJETA 3: SEGURIDAD Y CONTRASEÑA */}
      <section
        className="glass-card rounded-3xl p-6 sm:p-8 space-y-5 shadow-xl transition-all"
      >
        <div className={`flex items-center gap-3 border-b pb-4 ${isLight ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
          <div className="w-10 h-10 rounded-2xl glass-pill flex items-center justify-center text-[var(--text-primary)]">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              3. Seguridad y Contraseña
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Método de acceso:{' '}
              <span className="font-semibold text-[var(--text-primary)]">
                {user.auth_provider === 'local' ? 'Correo y Contraseña' : user.auth_provider}
              </span>
            </p>
          </div>
        </div>

        {user.auth_provider === 'local' ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-xl">
            <p className="text-xs text-[var(--text-secondary)]">
              Para cambiar tu contraseña, ingresa primero tu contraseña actual y luego define tu nueva clave de acceso.
            </p>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Contraseña actual
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 shadow-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  Nueva contraseña
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 shadow-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  Confirmar nueva contraseña
                </label>
                <input
                  type="password"
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Repite la nueva contraseña"
                  className="w-full px-4 py-2.5 rounded-2xl glass-pill text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20 shadow-sm"
                />
              </div>
            </div>

            {passwordError && (
              <div className="p-3.5 rounded-2xl status-badge-error text-xs sm:text-sm">
                {passwordError}
              </div>
            )}

            {passwordSuccess && (
              <div className="p-3.5 rounded-2xl status-badge-success text-xs sm:text-sm">
                {passwordSuccess}
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingPassword}
                className="touch-target px-6 py-2.5 rounded-full apple-btn-primary text-xs sm:text-sm font-semibold shadow-sm"
              >
                {savingPassword ? 'Actualizando...' : 'Actualizar Contraseña'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 rounded-2xl bg-slate-50 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-black/50 border border-slate-200 dark:border-white/10 shadow-sm flex items-center justify-center shrink-0">
              {user.auth_provider === 'google' ? (
                <svg className="w-6 h-6" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.617 0 3.082.556 4.236 1.647l3.178-3.178C17.46 1.692 14.97 0.75 12 0.75 7.602 0.75 3.802 3.272 1.964 6.955l3.7 2.87C6.536 7.213 9.045 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.275c0-.818-.073-1.604-.21-2.36H12v4.51h6.44c-.278 1.49-1.12 2.753-2.385 3.598l3.71 2.878c2.168-2 3.725-4.946 3.725-8.626z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.664 14.175A6.968 6.968 0 0 1 5.29 12c0-.758.133-1.493.374-2.175l-3.7-2.87A11.203 11.203 0 0 0 .75 12c0 1.815.435 3.53 1.214 5.045l3.7-2.87z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.25c3.24 0 5.96-1.073 7.946-2.91l-3.71-2.878c-1.075.72-2.45 1.148-4.236 1.148-2.955 0-5.464-2.213-6.336-5.185l-3.7 2.87C3.802 20.728 7.602 23.25 12 23.25z"
                  />
                </svg>
              ) : (
                <svg className="w-6 h-6" viewBox="0 0 23 23" aria-hidden="true">
                  <path fill="#f35325" d="M1 1h10v10H1z" />
                  <path fill="#81bc06" d="M12 1h10v10H12z" />
                  <path fill="#05a6f0" d="M1 12h10v10H1z" />
                  <path fill="#ffba08" d="M12 12h10v10H12z" />
                </svg>
              )}
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <ShieldCheck className="w-4 h-4 text-[var(--status-success)]" />
                <span>
                  Cuenta Protegida por Identidad Federada (
                  {user.auth_provider === 'google' ? 'Google' : 'Microsoft'})
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Tu autenticación y credenciales son administradas directamente por tu
                proveedor de identidad federada ({user.email}). No necesitas configurar
                una contraseña local en OpenLMS.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* TARJETA 4: REGISTRO GLOBAL DE CALIFICACIONES (SOLO LECTURA) */}
      <section className="glass-card rounded-3xl p-6 sm:p-8 space-y-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl glass-pill flex items-center justify-center text-[var(--text-primary)] shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                4. Registro Global de Calificaciones
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Historial académico en modo solo lectura con notas y retroalimentación de tus docentes.
              </p>
            </div>
          </div>

          <Link
            to="/my-learning"
            className="touch-target px-4 py-2 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center justify-center shrink-0"
          >
            Ir a Mi Aprendizaje
          </Link>
        </div>

        {loadingStudentGrades && studentEnrollments.length === 0 ? (
          <div className="space-y-2.5 animate-pulse">
            <div className="h-16 rounded-2xl openlms-surface-2" />
            <div className="h-16 rounded-2xl openlms-surface-2" />
          </div>
        ) : studentEnrollments.length === 0 ? (
          <div className="rounded-2xl openlms-surface-2 p-5 text-center space-y-2">
            <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)]">
              Aún no tienes cursos inscritos con calificaciones registradas.
            </p>
            <Link
              to="/catalog"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full apple-btn-primary text-xs font-semibold"
            >
              Explorar Catálogo
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {studentEnrollments.map((enr) => {
              const isGraded =
                enr.final_score !== null && enr.final_score !== undefined;
              const isPassed = isGraded && Number(enr.final_score) >= 70;
              return (
                <article
                  key={enr.id}
                  className="rounded-2xl openlms-surface-2 p-4 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/courses/${enr.course?.slug || enr.course_id}`}
                        className="text-sm font-bold text-[var(--text-primary)] hover:underline break-words block"
                      >
                        <RichTextContent html={enr.course?.title || 'Curso OpenLMS'} inline />
                      </Link>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Progreso: {Math.round(enr.progress_percent)}%
                        {enr.graded_at
                          ? ` · Evaluado el ${new Date(enr.graded_at).toLocaleDateString('es-ES')}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums">
                        {isGraded ? `${enr.final_score}/100` : 'Pendiente'}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${
                          !isGraded
                            ? 'status-badge-warning'
                            : isPassed
                            ? 'status-badge-success'
                            : 'status-badge-error'
                        }`}
                      >
                        {!isGraded ? 'Sin evaluar' : isPassed ? 'Aprobado' : 'No aprobado'}
                      </span>
                    </div>
                  </div>

                  {enr.grade_feedback && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1 border-t border-[var(--border-subtle)] break-words">
                      <strong className="text-[var(--text-primary)]">Retroalimentación:</strong>{' '}
                      {enr.grade_feedback}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
