"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function entrar(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("senha") ?? "");
  if (!email || !password) redirect("/login?erro=campos");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?erro=credenciais");
  redirect("/login/mfa");
}

export async function verificarMfa(formData: FormData) {
  const factorId = String(formData.get("factorId") ?? "");
  const code = String(formData.get("codigo") ?? "").replace(/\s/g, "");
  if (!factorId || !/^\d{6}$/.test(code)) redirect("/login/mfa?erro=codigo");

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code,
  });
  if (error) redirect("/login/mfa?erro=codigo");
  redirect("/admin");
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Pede o e-mail de recuperação. A resposta é sempre a mesma, exista ou não a conta. */
export async function pedirRecuperacao(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) redirect("/login/recuperar?erro=campos");

  const h = await headers();
  const origem = h.get("origin") ?? `https://${h.get("host")}`;
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origem}/auth/callback?next=/login/nova-senha`,
  });
  redirect("/login/recuperar?enviado=1");
}

/** Define a nova senha. Com MFA ativo, exige o código do autenticador antes de mudar. */
export async function definirNovaSenha(formData: FormData) {
  const senha = String(formData.get("senha") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "");
  const code = String(formData.get("codigo") ?? "").replace(/\s/g, "");
  if (senha.length < 12) redirect("/login/nova-senha?erro=curta");
  if (senha !== confirmar) redirect("/login/nova-senha?erro=diferentes");

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login?erro=link");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const fator = factors?.totp.find((f) => f.status === "verified");
  if (fator) {
    if (!/^\d{6}$/.test(code)) redirect("/login/nova-senha?erro=codigo");
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: fator.id,
      code,
    });
    if (error) redirect("/login/nova-senha?erro=codigo");
  }

  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) redirect("/login/nova-senha?erro=falhou");
  await supabase.auth.signOut();
  redirect("/login?ok=senha");
}
