import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente com service_role: SÓ para rotas sem sessão (webhook do WhatsApp, cron)
 * e para criar contas da equipe. A chave fica em variável de ambiente do servidor.
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
