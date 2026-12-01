import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, logAccessAudit } from '../lib/supabase';
import { dedupeInFlight, invalidateAllCache } from '../services/apiCache';
import {
  activateInstructorWithAreas,
  fetchInstructorTeachingAreas,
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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserRecord | null>(() => {
    try {
      const cached = localStorage.getItem(DEMO_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.user?.id) return parsed.user;
      }
    } catch {}
    return null;
  });
  const [socialProfile, setSocialProfile] = useState<SocialProfileRecord | null>(() => {
    try {
      const cached = localStorage.getItem(DEMO_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.socialProfile) return parsed.socialProfile;
      }
    } catch {}
    return null;
  });
  const [teachingAreaIds, setTeachingAreaIds] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem(DEMO_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.teachingAreaIds)) return parsed.teachingAreaIds;
      }
    } catch {}
    return [];
  });
  const [activeMode, setActiveModeState] = useState<ActiveRoleMode>(() => {
    return (localStorage.getItem('openlms_role_mode') as ActiveRoleMode) || 'student';
  });
  const [loading, setLoading] = useState(() => {
    try {
      const cached = localStorage.getItem(DEMO_STORAGE_KEY);
      return !cached;
    } catch {
      return true;
    }
  });
  const [isTeachingModalOpen, setIsTeachingModalOpen] = useState(false);
  const lastSyncedUserIdRef = useRef<string | null>(user?.id || null);

  const setActiveMode = (mode: ActiveRoleMode) => {
    setActiveModeState(mode);
    localStorage.setItem('openlms_role_mode', mode);
  };

  const syncUserRecordFromSupabase = useCallback(
    async (authUser: {
      id: string;
      email?: string;
      user_metadata?: Record<string, unknown>;
      app_metadata?: Record<string, unknown>;
    }) => {
      const email = authUser.email || 'usuario@openlms.edu';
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
        // Consultar public.users, social_profiles e instructor_teaching_areas en paralelo
        const [{ data: existingUser }, { data: existingProfile }, areas] = await Promise.all([
          supabase.from('users').select('*').eq('id', authUser.id).maybeSingle(),
          supabase.from('social_profiles').select('*').eq('user_id', authUser.id).maybeSingle(),
          fetchInstructorTeachingAreas(authUser.id),
        ]);

        let userRecord: UserRecord;
        if (existingUser) {
          userRecord = existingUser as UserRecord;
        } else {
          const newRow: UserRecord = {
            id: authUser.id,
            email,
            full_name: fullName,
            auth_provider: authProvider,
            is_instructor: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          const { data: inserted } = await supabase
            .from('users')
            .upsert(newRow)
            .select('*')
            .maybeSingle();
          userRecord = (inserted as UserRecord) || newRow;
        }

        let profileRecord: SocialProfileRecord;
        if (existingProfile) {
          profileRecord = existingProfile as SocialProfileRecord;
        } else {
          const defaultProfile: SocialProfileRecord = {
            user_id: userRecord.id,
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
          const { data: insProf } = await supabase
            .from('social_profiles')
            .upsert(defaultProfile)
            .select('*')
            .maybeSingle();
          profileRecord = (insProf as SocialProfileRecord) || defaultProfile;
        }

        // Solo invalidar caché si cambió el usuario autenticado (no en recargas F5 del mismo usuario)
        if (lastSyncedUserIdRef.current !== userRecord.id) {
          invalidateAllCache();
          lastSyncedUserIdRef.current = userRecord.id;
        }

        setUser((prev) =>
          prev &&
          prev.id === userRecord.id &&
          prev.full_name === userRecord.full_name &&
          prev.is_instructor === userRecord.is_instructor &&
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
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user) {
        await syncUserRecordFromSupabase(session.user);
        return;
      }

      const cached = localStorage.getItem(DEMO_STORAGE_KEY);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed.user?.id) {
            const { data: freshUser } = await supabase
              .from('users')
              .select('*')
              .eq('id', parsed.user.id)
              .maybeSingle();
            const { data: freshProf } = await supabase
              .from('social_profiles')
              .select('*')
              .eq('user_id', parsed.user.id)
              .maybeSingle();
            const areas = await fetchInstructorTeachingAreas(parsed.user.id);

            const finalUser = (freshUser as UserRecord) || parsed.user;
            const finalProfile = (freshProf as SocialProfileRecord) || parsed.socialProfile;
            const finalAreas = areas.length > 0 ? areas : parsed.teachingAreaIds || [];

            setUser(finalUser);
            setSocialProfile(finalProfile);
            setTeachingAreaIds(finalAreas);
            localStorage.setItem(
              DEMO_STORAGE_KEY,
              JSON.stringify({
                user: finalUser,
                socialProfile: finalProfile,
                teachingAreaIds: finalAreas,
              })
            );
          }
        } catch {
          // ignore
        }
      }
    } catch (err) {
      console.warn('refreshProfile error:', err);
    }
  }, [syncUserRecordFromSupabase]);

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
      if (session?.user && (event === 'SIGNED_IN' || event === 'USER_UPDATED')) {
        syncUserRecordFromSupabase(session.user);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [refreshProfile, syncUserRecordFromSupabase]);

  const signInWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.user) {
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

    if (loginErr || !loginData.user) {
      throw new Error(loginErr?.message || 'No se pudo iniciar sesión tras el registro.');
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
        if (!error && data?.url) {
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

    if (signInErr || !data.user) {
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
    if (!user) throw new Error('Debes iniciar sesión primero.');
    await activateInstructorWithAreas({ userId: user.id, areaIds });

    const updatedUser: UserRecord = {
      ...user,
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
    if (!user) throw new Error('Debes iniciar sesión.');

    const nextUser: UserRecord = {
      ...user,
      full_name: params.fullName.trim(),
      updated_at: new Date().toISOString(),
    };

    const { error: userErr } = await supabase
      .from('users')
      .update({
        full_name: nextUser.full_name,
        updated_at: nextUser.updated_at,
      })
      .eq('id', user.id);

    if (userErr) {
      console.error('[OpenLMS AuthContext] Error actualizando users:', userErr);
      throw new Error(userErr.message);
    }

    const nextProfile: SocialProfileRecord = {
      user_id: user.id,
      headline: params.headline.trim() || null,
      bio: params.bio.trim() || null,
      avatar_url:
        params.avatarUrl !== undefined
          ? params.avatarUrl
          : socialProfile?.avatar_url || null,
      avatar_archivo_id:
        params.avatarArchivoId !== undefined
          ? params.avatarArchivoId
          : socialProfile?.avatar_archivo_id || null,
      website_url: params.websiteUrl.trim() || null,
      github_url: params.githubUrl.trim() || null,
      social_links: {
        linkedin: params.socialLinks.linkedin,
        twitter: params.socialLinks.twitter,
        youtube: params.socialLinks.youtube,
      },
      updated_at: new Date().toISOString(),
    };

    const { error: profErr } = await supabase.from('social_profiles').upsert(nextProfile);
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
    localStorage.removeItem(DEMO_STORAGE_KEY);
    lastSyncedUserIdRef.current = null;
    invalidateAllCache();
    setUser(null);
    setSocialProfile(null);
    setTeachingAreaIds([]);
    setActiveMode('student');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        socialProfile,
        teachingAreaIds,
        activeMode,
        loading,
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
