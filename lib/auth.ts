import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Papel = "admin" | "comercial" | "tecnico" | "financeiro";

/** Sessão válida + MFA (aal2) + membro ativo da equipe. */
export async function requireMembro() {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/login/mfa");

  const { data: papel } = await supabase.rpc("meu_papel");
  if (!papel) {
    await supabase.auth.signOut();
    redirect("/login?erro=acesso");
  }
  return { supabase, user: userData.user, papel: papel as Papel };
}

export function pode(papel: Papel, permitidos: Papel[]) {
  return papel === "admin" || permitidos.includes(papel);
}

/** Exige um dos papéis (admin passa sempre). */
export async function requirePapel(permitidos: Papel[]) {
  const ctx = await requireMembro();
  if (!pode(ctx.papel, permitidos)) redirect("/admin?erro=permissao");
  return ctx;
}
