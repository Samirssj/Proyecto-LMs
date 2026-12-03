import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://fwcusczcthoyhvdhaypu.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_xJmJI_Ln2r30wx6_2wbmXw_bmsus9W7';
export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || '').trim() ||
  (import.meta.env.PROD ? '' : 'http://localhost:8080/api/v1');

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});

export interface OAuthCallbackError {
  code: string;
  message: string;
}

/**
 * Detecta parámetros de error de retorno OAuth de Supabase (?error=... o #error=...,
 * por ejemplo `bad_oauth_state`), limpia la barra de direcciones sin tocar el código PKCE
 * y devuelve un mensaje claro en español para el usuario.
 */
export function consumeOAuthErrorFromUrl(): OAuthCallbackError | null {
  if (typeof window === 'undefined') return null;

  const searchParams = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashLooksLikeParams =
    rawHash.includes('error=') ||
    rawHash.includes('error_code=') ||
    rawHash.includes('error_description=');
  const hashParams = hashLooksLikeParams ? new URLSearchParams(rawHash) : null;

  const error = searchParams.get('error') || hashParams?.get('error') || null;
  const errorCode =
    searchParams.get('error_code') || hashParams?.get('error_code') || null;
  const errorDescription =
    searchParams.get('error_description') ||
    hashParams?.get('error_description') ||
    null;

  if (!error && !errorCode && !errorDescription) {
    return null;
  }

  // Limpiar únicamente los parámetros de error en query y/o hash
  searchParams.delete('error');
  searchParams.delete('error_code');
  searchParams.delete('error_description');

  let cleanHash = window.location.hash;
  if (hashParams) {
    hashParams.delete('error');
    hashParams.delete('error_code');
    hashParams.delete('error_description');
    const remainingHash = hashParams.toString();
    cleanHash = remainingHash ? `#${remainingHash}` : '';
  }

  const remainingSearch = searchParams.toString();
  const cleanUrl = `${window.location.pathname}${
    remainingSearch ? `?${remainingSearch}` : ''
  }${cleanHash}`;

  try {
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {
    // Ignorar en entornos restringidos
  }

  const normalizedCode = (errorCode || error || 'oauth_error').toLowerCase();
  const decodedDescription = errorDescription
    ? errorDescription.replace(/\+/g, ' ').trim()
    : '';

  if (
    normalizedCode === 'bad_oauth_state' ||
    /oauth\s*state/i.test(decodedDescription)
  ) {
    return {
      code: 'bad_oauth_state',
      message:
        'La sesión temporal de inicio con proveedor externo expiró o no coincide con esta dirección (bad_oauth_state). Reintenta el acceso desde esta misma URL o verifica la URL de redirección configurada en Supabase.',
    };
  }

  if (normalizedCode === 'access_denied') {
    return {
      code: 'access_denied',
      message:
        'Se canceló o denegó la autorización con el proveedor externo. Puedes reintentar iniciar sesión cuando lo desees.',
    };
  }

  const detailSuffix = decodedDescription ? ` Detalle: ${decodedDescription}.` : '';
  return {
    code: normalizedCode,
    message: `No se pudo completar el inicio de sesión OAuth (${normalizedCode}). Reintenta el acceso o verifica la URL de redirección en Supabase.${detailSuffix}`,
  };
}

/**
 * Registra un evento de acceso denegado (401 Unauthorized o 403 Forbidden)
 * directamente en public.access_audit_logs (RF01 CA3, EAC-02, RP05).
 */
export async function logAccessAudit(params: {
  userId?: string | null;
  endpoint: string;
  httpMethod: string;
  httpStatus: 401 | 403;
  reason: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await supabase.from('access_audit_logs').insert({
      user_id: params.userId || null,
      ip_address: params.ipAddress || '127.0.0.1',
      endpoint: params.endpoint,
      http_method: params.httpMethod,
      http_status: params.httpStatus,
      reason: params.reason,
      occurred_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Error registrando auditoría de acceso:', err);
  }
}

