"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { dbError } from "@/lib/forms";
import { localParaISO } from "@/lib/format";
import { TIPOS_MSG } from "@/lib/resources";
import { telefoneE164 } from "@/lib/validar";
import { enviarTemplate, enviarTexto, garantirConversa, janelaAberta } from "@/lib/whatsapp";

const TEL = /^\d{10,15}$/;
function volta(tel: string, extra: string): never {
  redirect(`/admin/whatsapp/${tel}?${extra}`);
}

/** Envio manual pelo atendente: texto livre (janela de 24 h) ou modelo aprovado. */
export async function enviarMensagem(telefone: string, form: FormData) {
  if (!TEL.test(telefone)) throw new Error("telefone inválido");
  const { supabase, user } = await requireMembro();
  const texto = String(form.get("texto") ?? "").trim();
  const template = String(form.get("template") ?? "").trim();
  const params = String(form.get("parametros") ?? "").split("|").map((s) => s.trim()).filter(Boolean);
  if (!texto && !template) volta(telefone, "erro=" + encodeURIComponent("Escreva a mensagem ou indique o modelo."));

  const { data: conv } = await supabase.from("wa_conversas").select("ultima_recebida_em, opt_out").eq("telefone", telefone).maybeSingle();
  if (conv?.opt_out && !template) volta(telefone, "erro=" + encodeURIComponent("Este contato pediu para não receber mensagens."));
  await garantirConversa(supabase, telefone);

  const usarTemplate = Boolean(template);
  if (!usarTemplate && !janelaAberta(conv?.ultima_recebida_em))
    volta(telefone, "erro=" + encodeURIComponent("Fora da janela de 24 h: a Meta só permite enviar um modelo (template) aprovado."));

  const conteudo = usarTemplate ? `[modelo ${template}] ${params.join(" | ")}` : texto;
  const { data: msg, error } = await supabase.from("wa_mensagens").insert({
    telefone, direcao: "enviada", tipo: usarTemplate ? "template" : "text", conteudo, template_nome: usarTemplate ? template : null, status: "pendente", enviada_por: user.id,
  }).select("id").single();
  if (error) volta(telefone, "erro=" + encodeURIComponent(dbError(error.message)));
  try {
    const r = usarTemplate ? await enviarTemplate(telefone, template, "pt_BR", params) : await enviarTexto(telefone, texto);
    await supabase.from("wa_mensagens").update({ wa_message_id: r.waId, status: "enviada" }).eq("id", msg.id);
    await supabase.from("wa_conversas").update({ ultima_mensagem_em: new Date().toISOString(), nao_lidas: 0 }).eq("telefone", telefone);
  } catch (e) {
    await supabase.from("wa_mensagens").update({ status: "falhou", erro: (e as Error).message }).eq("id", msg.id);
    volta(telefone, "erro=" + encodeURIComponent((e as Error).message));
  }
  revalidatePath(`/admin/whatsapp/${telefone}`);
  volta(telefone, "ok=enviada");
}

export async function alternarHumano(telefone: string, valor: boolean) {
  if (!TEL.test(telefone)) throw new Error("telefone inválido");
  const { supabase } = await requireMembro();
  await supabase.from("wa_conversas").update({ atendimento_humano: valor }).eq("telefone", telefone);
  revalidatePath(`/admin/whatsapp/${telefone}`);
}

export async function vincularCliente(telefone: string, form: FormData) {
  if (!TEL.test(telefone)) throw new Error("telefone inválido");
  const cliente = String(form.get("cliente_id") ?? "");
  const { supabase } = await requireMembro();
  await supabase.from("wa_conversas").update({ cliente_id: cliente || null }).eq("telefone", telefone);
  revalidatePath(`/admin/whatsapp/${telefone}`);
}

/** Cria um lead a partir de um contato novo do WhatsApp. */
export async function criarLeadDaConversa(telefone: string) {
  if (!TEL.test(telefone)) throw new Error("telefone inválido");
  const { supabase } = await requireMembro();
  const { data: c } = await supabase.from("wa_conversas").select("nome_perfil").eq("telefone", telefone).single();
  const { data: lead, error } = await supabase.from("leads").insert({
    nome: c?.nome_perfil || `Contato ${telefone}`, whatsapp: telefone, origem: "WhatsApp", etapa: "primeiro_contato", consentimento_whatsapp: true,
  }).select("id").single();
  if (error) volta(telefone, "erro=" + encodeURIComponent(dbError(error.message)));
  await supabase.from("wa_conversas").update({ lead_id: lead.id }).eq("telefone", telefone);
  redirect(`/admin/leads/${lead.id}?ok=1`);
}

/** Programa uma mensagem para esta conversa (vai para a fila de envio). */
export async function programarMensagem(form: FormData) {
  const tel = telefoneE164(form.get("telefone"));
  const origem = String(form.get("__voltar") ?? "/admin/whatsapp");
  const destino = origem.startsWith("/admin/") ? origem : "/admin/whatsapp";
  const sep = destino.includes("?") ? "&" : "?";
  if (!tel) redirect(`${destino}${sep}erro=${encodeURIComponent("WhatsApp inválido.")}`);
  const tipo = String(form.get("tipo") ?? "acompanhamento");
  if (!TIPOS_MSG.some(([v]) => v === tipo)) redirect(`${destino}${sep}erro=Tipo inválido`);
  const quando = localParaISO(String(form.get("agendada_para") ?? ""));
  if (!quando) redirect(`${destino}${sep}erro=${encodeURIComponent("Informe data e horário.")}`);
  const texto = String(form.get("texto") ?? "").trim() || null;
  const template = String(form.get("template_nome") ?? "").trim() || null;
  if (!texto && !template) redirect(`${destino}${sep}erro=${encodeURIComponent("Escreva o texto ou indique o modelo aprovado.")}`);
  const { supabase } = await requireMembro();
  const ref = (k: string) => { const v = String(form.get(k) ?? ""); return /^[0-9a-f-]{36}$/i.test(v) ? v : null; };
  const { error } = await supabase.from("mensagens_programadas").insert({
    telefone: tel, nome: String(form.get("nome") || tel).slice(0, 120), tipo, agendada_para: quando, texto, template_nome: template,
    parametros: String(form.get("parametros") ?? "").split("|").map((s) => s.trim()).filter(Boolean),
    cliente_id: ref("cliente_id"), lead_id: ref("lead_id"), orcamento_id: ref("orcamento_id"), atendimento_id: ref("atendimento_id"),
  });
  if (error) redirect(`${destino}${sep}erro=${encodeURIComponent(dbError(error.message))}`);
  revalidatePath("/admin/programadas");
  redirect(`${destino}${sep}ok=programada`);
}
