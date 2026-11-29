import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://fwcusczcthoyhvdhaypu.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_xJmJI_Ln2r30wx6_2wbmXw_bmsus9W7';
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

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

