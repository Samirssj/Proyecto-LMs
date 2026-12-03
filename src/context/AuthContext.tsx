import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, logAccessAudit } from '../lib/supabase';
import { dedupeInFlight, invalidateAllCache } from '../services/apiCache';
import {
  activateInstructorWithAreas,
  fetchInstructorTeachingAreas,
  requireSupabaseAuthUid,
} from '../services/openLmsApi';
import type {
  AuthProviderType,
  SocialProfileRecord,
  UserRecord,
} from '../types/database';

export type ActiveRoleMode = 'student' | 'studio';

interface AuthContextValue {
  user: UserRecord | null;
  socialProfile: SocialProfileRecord | null;
  teachingAreaIds: string[];
  activeMode: ActiveRoleMode;
  loading: boolean;
  isSuspended: boolean;
  suspendedUntil: string | null;
  suspensionReason: string | null;
  isTeachingModalOpen: boolean;
  openTeachingModal: () => void;
  closeTeachingModal: () => void;
  setActiveMode: (mode: ActiveRoleMode) => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  signInWithOAuthProvider: (
    provider: 'google' | 'azure',
    federatedAccount?: { email: string; fullName: string; avatarUrl?: string }
  ) => Promise<{ needsAccountPrompt?: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  changeLocalPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  enableInstructorRole: (areaIds: string[]) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateUserAndSocialProfile: (params: {
    fullName: string;
    headline: string;
    bio: string;
    websiteUrl: string;
    githubUrl: string;
    socialLinks: { linkedin?: string; twitter?: string; youtube?: string };
    avatarUrl?: string | null;
    avatarArchivoId?: string | null;
  }) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const DEMO_STORAGE_KEY = 'openlms_active_user_session';

/**
 * Comprueba si existe un token de sesión real de Supabase Auth en localStorage
 * y devuelve el `user.id` de ese token (o null si no existe).
 * Esto evita hidratar una "sesión fantasma" desde caché cuando el JWT fue limpiado
 * o el usuario cambió de dominio (ej. localhost -> ngrok).
 */
function getPersistedSupabaseTokenUid(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const token =
        parsed?.access_token ||
        parsed?.currentSession?.access_token ||
        parsed?.session?.access_token;
      const uid =
        parsed?.user?.id ||
        parsed?.currentSession?.user?.id ||
        parsed?.session?.user?.id;
      if (typeof token === 'string' && token.length > 20 && typeof uid === 'string' && uid) {
        return uid;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function readVerifiedCachedAuth(): {
  user: UserRecord;
  socialProfile: SocialProfileRecord | null;
  teachingAreaIds: string[];
} | null {
  try {
    const tokenUid = getPersistedSupabaseTokenUid();
    if (!tokenUid) {
      localStorage.removeItem(DEMO_STORAGE_KEY);
      return null;
    }
    const cached = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    if (parsed?.user?.id && parsed.user.id === tokenUid) {
      const suspendedUntil = parsed.user.suspended_until ? String(parsed.user.suspended_until) : null;
      const isSuspendedNow = Boolean(
        suspendedUntil && new Date(suspendedUntil).getTime() > Date.now()
      );
      const normalizedUser: UserRecord = {
        ...(parsed.user as UserRecord),
        is_instructor: Boolean(parsed.user.is_instructor),
        is_admin: Boolean(parsed.user.is_admin),
        suspended_until: suspendedUntil,
        suspension_reason: parsed.user.suspension_reason ? String(parsed.user.suspension_reason) : null,
        suspended_at: parsed.user.suspended_at ? String(parsed.user.suspended_at) : null,
        is_suspended: isSuspendedNow,
      };
      return {
        user: normalizedUser,
        socialProfile: (parsed.socialProfile as SocialProfileRecord) || null,
        teachingAreaIds: Array.isArray(parsed.teachingAreaIds) ? parsed.teachingAreaIds : [],
      };
    }
    // El UUID cacheado no coincide con el JWT real de Supabase -> descartar caché
    localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // ignore
  }
  return null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialVerifiedCache = readVerifiedCachedAuth();

  const [user, setUser] = useState<UserRecord | null>(initialVerifiedCache?.user ?? null);
  const [socialProfile, setSocialProfile] = useState<SocialProfileRecord | null>(
    initialVerifiedCache?.socialProfile ?? null
  );
  const [teachingAreaIds, setTeachingAreaIds] = useState<string[]>(
    initialVerifiedCache?.teachingAreaIds ?? []
  );
  const [activeMode, setActiveModeState] = useState<ActiveRoleMode>(() => {
    return (localStorage.getItem('openlms_role_mode') as ActiveRoleMode) || 'student';
  });
  const [loading, setLoading] = useState<boolean>(() => !initialVerifiedCache);
  const [isTeachingModalOpen, setIsTeachingModalOpen] = useState(false);
  const lastSyncedUserIdRef = useRef<string | null>(initialVerifiedCache?.user?.id || null);

  const setActiveMode = useCallback((mode: ActiveRoleMode) => {
    setActiveModeState(mode);
    localStorage.setItem('openlms_role_mode', mode);
  }, []);

  const clearLocalAuthState = useCallback(() => {
    try {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (lastSyncedUserIdRef.current !== null) {
      invalidateAllCache();
      lastSyncedUserIdRef.current = null;
    }
    setUser(null);
    setSocialProfile(null);
    setTeachingAreaIds([]);
    setActiveMode('student');
  }, [setActiveMode]);

  const syncUserRecordFromSupabase = useCallback(
    async (authUser: {
      id: string;
      email?: string;
      user_metadata?: Record<string, unknown>;
      app_metadata?: Record<string, unknown>;
    }) => {
      const email = (authUser.email || 'usuario@openlms.edu').trim().toLowerCase();
      const rawProvider = String(
        authUser.user_metadata?.auth_provider ||
          authUser.app_metadata?.provider ||
          'local'
      ).toLowerCase();
      const authProvider: AuthProviderType =
        rawProvider === 'google'
          ? 'google'
          : rawProvider === 'azure' || rawProvider === 'microsoft'
          ? 'microsoft'
          : 'local';

      const fullName = String(
        authUser.user_metadata?.full_name ||
          authUser.user_metadata?.name ||
          email.split('@')[0]
      );

      return dedupeInFlight(`auth-sync:${authUser.id}`, async () => {
        // Consultar public.users (por PK exacta = auth.uid()), social_profiles e instructor_teaching_areas en paralelo
        const [{ data: existingUser }, { data: existingProfile }, areas] = await Promise.all([
          supabase.from('users').select('*').eq('id', authUser.id).maybeSingle(),
          supabase.from('social_profiles').select('*').eq('user_id', authUser.id).maybeSingle(),
          fetchInstructorTeachingAreas(authUser.id),
        ]);

        let userRecord: UserRecord;
        if (existingUser) {
          const rawExisting = existingUser as Record<string, unknown>;
          const suspendedUntil = rawExisting.suspended_until
            ? String(rawExisting.suspended_until)
            : null;
          const suspensionReason = rawExisting.suspension_reason
            ? String(rawExisting.suspension_reason)
            : null;
          const suspendedAt = rawExisting.suspended_at
            ? String(rawExisting.suspended_at)
            : null;
          const isSuspendedNow = Boolean(
            suspendedUntil && new Date(suspendedUntil).getTime() > Date.now()
          );
          userRecord = {
            ...(existingUser as UserRecord),
            id: authUser.id,
            is_instructor: Boolean(existingUser.is_instructor),
            is_admin: Boolean(existingUser.is_admin),
            suspended_until: suspendedUntil,
            suspension_reason: suspensionReason,
            suspended_at: suspendedAt,
            is_suspended: isSuspendedNow,
          };
        } else {
          // Verificar si ya existe otro registro con el mismo email pero distinto UUID (desfase histórico)
          const { data: emailMatch } = await supabase
            .from('users')
            .select('id, email')
            .ilike('email', email)
            .maybeSingle();

          if (emailMatch && emailMatch.id !== authUser.id) {
            console.warn(
              '[OpenLMS Auth] Conflicto detectado en public.users: el email ya existe con otro UUID. Se mantendrá estrictamente session.user.id como identidad activa.',
              {
                sessionUserId: authUser.id,
                publicUsersId: emailMatch.id,
                email,
              }
            );
          }

          const newRow: UserRecord = {
            id: authUser.id,
            email,
            full_name: fullName,
            auth_provider: authProvider,
            is_instructor: false,
            is_admin: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          const { data: inserted, error: userUpsertErr } = await supabase
            .from('users')
            .upsert(newRow, { onConflict: 'id' })
            .select('*')
            .maybeSingle();

          if (userUpsertErr) {
            console.warn(
              '[OpenLMS Auth] No se pudo sincronizar public.users con session.user.id:',
              userUpsertErr
            );
          }
          userRecord = inserted
            ? {
                ...(inserted as UserRecord),
                id: authUser.id,
                is_instructor: Boolean(inserted.is_instructor),
                is_admin: Boolean(inserted.is_admin),
              }
            : newRow;
        }

        let profileRecord: SocialProfileRecord;
        if (existingProfile) {
          profileRecord = { ...(existingProfile as SocialProfileRecord), user_id: authUser.id };
        } else {
          const defaultProfile: SocialProfileRecord = {
            user_id: authUser.id,
            headline:
              authProvider === 'google'
                ? 'Estudiante e Investigador (Google OAuth 2.0)'
                : authProvider === 'microsoft'
                ? 'Estudiante e Investigador (Microsoft Entra ID)'
                : 'Estudiante e Investigador en OpenLMS',
            bio: '',
            avatar_url: authUser.user_metadata?.avatar_url
              ? String(authUser.user_metadata.avatar_url)
              : null,
            avatar_archivo_id: null,
            website_url: null,
            github_url: null,
            social_links: {},
            updated_at: new Date().toISOString(),
          };
          const { data: insProf, error: profUpsertErr } = await supabase
            .from('social_profiles')
            .upsert(defaultProfile, { onConflict: 'user_id' })
            .select('*')
            .maybeSingle();
          if (profUpsertErr) {
            console.warn(
              '[OpenLMS Auth] No se pudo crear social_profiles inicial:',
              profUpsertErr
            );
          }
          profileRecord = insProf
            ? { ...(insProf as SocialProfileRecord), user_id: authUser.id }
            : defaultProfile;
        }

        // Solo invalidar caché si cambió el usuario autenticado (no en recargas F5 del mismo usuario)
        if (lastSyncedUserIdRef.current !== authUser.id) {
          invalidateAllCache();
          lastSyncedUserIdRef.current = authUser.id;
        }

        setUser((prev) =>
          prev &&
          prev.id === userRecord.id &&
          prev.full_name === userRecord.full_name &&
          prev.is_instructor === userRecord.is_instructor &&
          prev.is_admin === userRecord.is_admin &&
          prev.suspended_until === userRecord.suspended_until &&
          prev.suspension_reason === userRecord.suspension_reason &&
          prev.updated_at === userRecord.updated_at
            ? prev
            : userRecord
        );
        setSocialProfile(profileRecord);
        setTeachingAreaIds(areas);
        localStorage.setItem(
          DEMO_STORAGE_KEY,
          JSON.stringify({
            user: userRecord,
            socialProfile: profileRecord,
            teachingAreaIds: areas,
          })
        );
      });
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    try {
      const {
        data: { session: initialSession },
      } = await supabase.auth.getSession();

      let activeSession = initialSession;

      // Si no hay access_token o está próximo a expirar, intentar refrescar antes de cerrar sesión local
      const nowSec = Math.floor(Date.now() / 1000);
      const needsRefresh =
        !activeSession?.user ||
        !activeSession?.access_token ||
        (Boolean(activeSession.expires_at) && Number(activeSession.expires_at) - nowSec < 60);

      if (needsRefresh && (activeSession?.refresh_token || getPersistedSupabaseTokenUid())) {
        const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
        if (!refreshErr && refreshed.session?.user && refreshed.session.access_token) {
          activeSession = refreshed.session;
        } else if (!activeSession?.access_token || !activeSession?.user) {
          activeSession = null;
        }
      }

      if (activeSession?.user && activeSession.access_token) {
        await syncUserRecordFromSupabase(activeSession.user);
        return;
      }

      // Nunca mantener una "sesión fantasma" en React sin un JWT real de Supabase Auth
      clearLocalAuthState();
    } catch (err) {
      console.warn('refreshProfile error:', err);
    }
  }, [clearLocalAuthState, syncUserRecordFromSupabase]);

  useEffect(() => {
    let mounted = true;
    refreshProfile().finally(() => {
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Evitar doble ejecución con refreshProfile() en INITIAL_SESSION al refrescar con F5
      if (event === 'INITIAL_SESSION') return;

      if (event === 'SIGNED_OUT' || !session?.user || !session.access_token) {
        clearLocalAuthState();
        return;
      }

      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        syncUserRecordFromSupabase(session.user);
      } else if (
        event === 'TOKEN_REFRESHED' &&
        lastSyncedUserIdRef.current !== session.user.id
      ) {
        syncUserRecordFromSupabase(session.user);
      }
    });

    const handleAuthExpired = () => {
      clearLocalAuthState();
    };
    window.addEventListener('openlms:auth-expired', handleAuthExpired);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      window.removeEventListener('openlms:auth-expired', handleAuthExpired);
    };
  }, [clearLocalAuthState, refreshProfile, syncUserRecordFromSupabase]);

  const signInWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.user || !data.session?.access_token) {
      await logAccessAudit({
        userId: null,
        endpoint: '/api/v1/auth/login',
        httpMethod: 'POST',
        httpStatus: 401,
        reason: `401 Unauthorized: Credenciales inválidas para ${cleanEmail} (${
          error?.message || 'Auth error'
        })`,
      });
      throw new Error(
        '401 Unauthorized: Correo electrónico o contraseña incorrectos. El incidente fue registrado en auditoría.'
      );
    }

    await syncUserRecordFromSupabase(data.user);
  };

  const signUpWithEmail = async (fullName: string, email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();

    // Provisionar cuenta confirmada en Supabase PostgreSQL para evitar bloqueos por límite de correo
    const { error: rpcErr } = await supabase.rpc('provision_oauth_or_local_user', {
      p_email: cleanEmail,
      p_password: password,
      p_full_name: fullName.trim(),
      p_provider: 'local',
      p_avatar_url: null,
    });

    if (rpcErr) {
      // Fallback al signUp estándar
      const { error: signUpErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            auth_provider: 'local',
          },
        },
      });
      if (signUpErr) throw new Error(signUpErr.message);
    }

    const { data: loginData, error: loginErr } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (loginErr || !loginData.user || !loginData.session?.access_token) {
      throw new Error(
        loginErr?.message ||
          'No se pudo obtener una sesión JWT válida en Supabase tras el registro.'
      );
    }

    await syncUserRecordFromSupabase(loginData.user);
  };

  /**
   * Inicia sesión con Google o Microsoft OAuth 2.0.
   * Si el usuario proporciona su cuenta en el selector federado, la provisiona en Supabase PostgreSQL
   * con auth_provider = 'google' | 'microsoft' y emite una sesión JWT real de Supabase Auth.
   */
  const signInWithOAuthProvider = async (
    provider: 'google' | 'azure',
    federatedAccount?: { email: string; fullName: string; avatarUrl?: string }
  ): Promise<{ needsAccountPrompt?: boolean }> => {
    const mappedProvider: AuthProviderType =
      provider === 'google' ? 'google' : 'microsoft';

    if (!federatedAccount) {
      // 1. Comprobar si el proveedor está activado en Supabase Dashboard antes de redirigir
      let isProviderActive = false;
      try {
        const supabaseUrl =
          import.meta.env.VITE_SUPABASE_URL ||
          'https://fwcusczcthoyhvdhaypu.supabase.co';
        const apikey =
          import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
          import.meta.env.VITE_SUPABASE_ANON_KEY ||
          'sb_publishable_xJmJI_Ln2r30wx6_2wbmXw_bmsus9W7';
        const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
          headers: { apikey },
        });
        if (res.ok) {
          const cfg = await res.json();
          isProviderActive = Boolean(cfg?.external?.[provider]);
        }
      } catch (err) {
        console.warn('No se pudo verificar /auth/v1/settings:', err);
      }

      if (isProviderActive) {
        // Redirige directamente a accounts.google.com o login.microsoftonline.com
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: `${window.location.origin}/catalog`,
          },
        });
        if (error) {
          throw new Error(
            `No se pudo iniciar el acceso con ${
              mappedProvider === 'google' ? 'Google' : 'Microsoft'
            }: ${error.message}`
          );
        }
        if (data?.url) {
          window.location.href = data.url;
          return { needsAccountPrompt: false };
        }
      }

      // 2. Si las credenciales no están pegadas en Supabase Dashboard aún, ofrece el asistente sin errores 400
      return { needsAccountPrompt: true };
    }

    const cleanEmail = federatedAccount.email.trim().toLowerCase();
    const cleanName =
      federatedAccount.fullName.trim() || cleanEmail.split('@')[0];
    const federatedTokenSecret = `OAuth2_${mappedProvider}_${cleanEmail}_OpenLMS2026!`;

    const { error: rpcError } = await supabase.rpc('provision_oauth_or_local_user', {
      p_email: cleanEmail,
      p_password: federatedTokenSecret,
      p_full_name: cleanName,
      p_provider: mappedProvider,
      p_avatar_url: federatedAccount.avatarUrl || null,
    });

    if (rpcError) {
      throw new Error(
        `Error al autenticar cuenta de ${
          mappedProvider === 'google' ? 'Google' : 'Microsoft'
        }: ${rpcError.message}`
      );
    }

    const { data, error: signInErr } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: federatedTokenSecret,
    });

    if (signInErr || !data.user || !data.session?.access_token) {
      throw new Error(
        signInErr?.message || 'Error al emitir token JWT para la cuenta federada.'
      );
    }

    await syncUserRecordFromSupabase({
      ...data.user,
      user_metadata: {
        ...data.user.user_metadata,
        full_name: cleanName,
        auth_provider: mappedProvider,
        avatar_url: federatedAccount.avatarUrl || null,
      },
    });

    return { needsAccountPrompt: false };
  };

  const sendPasswordReset = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/profile`,
    });
    if (error) {
      throw new Error(error.message);
    }
  };

  const changeLocalPassword = async (currentPassword: string, newPassword: string) => {
    if (!user) throw new Error('Sesión no iniciada.');
    if (user.auth_provider !== 'local') {
      throw new Error(
        'Tu cuenta utiliza autenticación federada OAuth 2.0. Gestiona tu contraseña desde tu proveedor.'
      );
    }

    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (verifyErr) {
      const badReqError = new Error(
        '400 Bad Request: La contraseña actual ingresada es incorrecta.'
      );
      (badReqError as Error & { status?: number }).status = 400;
      throw badReqError;
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateErr) {
      throw new Error(updateErr.message);
    }
  };

  const enableInstructorRole = async (areaIds: string[]) => {
    const authUid = await requireSupabaseAuthUid();
    await activateInstructorWithAreas({ userId: authUid, areaIds });

    const baseUser: UserRecord = user || {
      id: authUid,
      email: 'docente@openlms.edu',
      full_name: 'Docente OpenLMS',
      auth_provider: 'local',
      is_instructor: true,
      is_admin: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const updatedUser: UserRecord = {
      ...baseUser,
      id: authUid,
      is_instructor: true,
      updated_at: new Date().toISOString(),
    };
    setUser(updatedUser);
    setTeachingAreaIds(areaIds);
    setActiveMode('studio');
    localStorage.setItem(
      DEMO_STORAGE_KEY,
      JSON.stringify({
        user: updatedUser,
        socialProfile,
        teachingAreaIds: areaIds,
      })
    );
  };

  const updateUserAndSocialProfile = async (params: {
    fullName: string;
    headline: string;
    bio: string;
    websiteUrl: string;
    githubUrl: string;
    socialLinks: { linkedin?: string; twitter?: string; youtube?: string };
    avatarUrl?: string | null;
    avatarArchivoId?: string | null;
  }) => {
    const authUid = await requireSupabaseAuthUid();
    if (!user) throw new Error('Debes iniciar sesión.');

    const nextUser: UserRecord = {
      ...user,
      id: authUid,
      full_name: params.fullName.trim(),
      updated_at: new Date().toISOString(),
    };

    const { error: userErr } = await supabase
      .from('users')
      .update({
        full_name: nextUser.full_name,
        updated_at: nextUser.updated_at,
      })
      .eq('id', authUid);

    if (userErr) {
      console.error('[OpenLMS AuthContext] Error actualizando users:', userErr);
      throw new Error(userErr.message);
    }

    const rawAvatarUrl =
      params.avatarUrl !== undefined
        ? params.avatarUrl
        : socialProfile?.avatar_url || null;
    const nextAvatarArchivoId =
      params.avatarArchivoId !== undefined
        ? params.avatarArchivoId
        : socialProfile?.avatar_archivo_id || null;
    const safeAvatarUrl =
      rawAvatarUrl &&
      (rawAvatarUrl.startsWith('blob:') ||
        (rawAvatarUrl.startsWith('data:') && rawAvatarUrl.length > 50 * 1024))
        ? nextAvatarArchivoId
          ? `/descargar-archivo?id=${nextAvatarArchivoId}`
          : null
        : rawAvatarUrl;

    const nextProfile: SocialProfileRecord = {
      user_id: authUid,
      headline: params.headline.trim() || null,
      bio: params.bio.trim() || null,
      avatar_url: safeAvatarUrl,
      avatar_archivo_id: nextAvatarArchivoId,
      website_url: params.websiteUrl.trim() || null,
      github_url: params.githubUrl.trim() || null,
      social_links: {
        linkedin: params.socialLinks.linkedin,
        twitter: params.socialLinks.twitter,
        youtube: params.socialLinks.youtube,
      },
      updated_at: new Date().toISOString(),
    };

    const { error: profErr } = await supabase
      .from('social_profiles')
      .upsert(nextProfile, { onConflict: 'user_id' });
    if (profErr) {
      console.error('[OpenLMS AuthContext] Error actualizando social_profiles:', profErr);
      throw new Error(profErr.message);
    }

    setUser(nextUser);
    setSocialProfile(nextProfile);
    localStorage.setItem(
      DEMO_STORAGE_KEY,
      JSON.stringify({
        user: nextUser,
        socialProfile: nextProfile,
        teachingAreaIds,
      })
    );
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    clearLocalAuthState();
  };

  const suspendedUntil = user?.suspended_until || null;
  const suspensionReason = user?.suspension_reason || null;
  const isSuspended = Boolean(
    suspendedUntil && new Date(suspendedUntil).getTime() > Date.now()
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        socialProfile,
        teachingAreaIds,
        activeMode,
        loading,
        isSuspended,
        suspendedUntil,
        suspensionReason,
        isTeachingModalOpen,
        openTeachingModal: () => setIsTeachingModalOpen(true),
        closeTeachingModal: () => setIsTeachingModalOpen(false),
        setActiveMode,
        signInWithEmail,
        signUpWithEmail,
        signInWithOAuthProvider,
        sendPasswordReset,
        changeLocalPassword,
        enableInstructorRole,
        refreshProfile,
        updateUserAndSocialProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
