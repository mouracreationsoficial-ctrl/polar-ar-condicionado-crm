"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePapel } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { dbError } from "@/lib/forms";
import { cnpjValido, telefoneE164, UUID } from "@/lib/validar";

const volta = (q: string, ancora = "") => redirect(`/admin/configuracoes?${q}${ancora}`);
const erro = (msg: string, ancora = ""): never => volta(`erro=${encodeURIComponent(msg)}`, ancora);
const txt = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const NOME_TEMPLATE = /^[a-z0-9_]{0,512}$/;
const LOGO_TIPOS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg" };

async function gravar(chave: string, novo: Record<string, unknown>) {
  const { supabase } = await requirePapel([]); // só admin
  const { data: atual } = await supabase.from("configuracoes").select("valor").eq("chave", chave).maybeSingle();
  const valor = { ...((atual?.valor ?? {}) as Record<string, unknown>), ...novo };
  const { error } = await supabase.from("configuracoes").upsert({ chave, valor });
  if (error) erro(dbError(error.message), `#${chave}`);
  revalidatePath("/admin", "layout");
}

export async function salvarEmpresa(form: FormData) {
  const { supabase } = await requirePapel([]);
  const nome = txt(form, "nome", 120);
  if (!nome) erro("Informe o nome da empresa.", "#empresa");
  const cnpj = txt(form, "cnpj", 20).toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (cnpj && !cnpjValido(cnpj)) erro("CNPJ da empresa inválido.", "#empresa");
  const email = txt(form, "email", 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erro("E-mail inválido.", "#empresa");
  const whatsapp = telefoneE164(txt(form, "whatsapp", 30));
  if (txt(form, "whatsapp", 30) && !whatsapp) erro("WhatsApp inválido.", "#empresa");

  const novo: Record<string, unknown> = {
    nome, telefone: txt(form, "telefone", 30), whatsapp: whatsapp ?? "", endereco: txt(form, "endereco", 300),
    cnpj, email, cidade: txt(form, "cidade", 80),
  };
  const logo = form.get("logo");
  if (logo instanceof File && logo.size > 0) {
    const ext = LOGO_TIPOS[logo.type];
    if (!ext) erro("O logotipo deve ser PNG ou JPG (os formatos aceitos no PDF).", "#empresa");
    if (logo.size > 2 * 1024 * 1024) erro("O logotipo deve ter até 2 MB.", "#empresa");
    const bytes = new Uint8Array(await logo.arrayBuffer());
    const assinaturaOk = ext === "png" ? bytes[0] === 0x89 && bytes[1] === 0x50 : bytes[0] === 0xff && bytes[1] === 0xd8;
    if (!assinaturaOk) erro("Arquivo de imagem inválido.", "#empresa");
    const caminho = `marca/logo.${ext}`;
    const up = await supabase.storage.from("polar").upload(caminho, bytes, { contentType: logo.type, upsert: true });
    if (up.error) erro(`Falha ao enviar o logotipo: ${up.error.message}`, "#empresa");
    novo.logo = caminho;
  }
  if (form.get("remover_logo") === "on") novo.logo = null;
  await gravar("empresa", novo);
  volta("ok=empresa", "#empresa");
}

export async function salvarOrcamentoCfg(form: FormData) {
  const dias = Number(txt(form, "validade_dias", 4));
  if (!Number.isInteger(dias) || dias < 1 || dias > 365) erro("Validade deve ser de 1 a 365 dias.", "#orcamento");
  await gravar("orcamento", { validade_dias: dias, condicoes_pagamento: txt(form, "condicoes_pagamento", 2000), rodape: txt(form, "rodape", 500) });
  volta("ok=orcamento", "#orcamento");
}

export async function salvarWhatsapp(form: FormData) {
  const inicio = txt(form, "inicio", 5), fim = txt(form, "fim", 5), sab = txt(form, "sabado_fim", 5);
  if (!HORA.test(inicio) || !HORA.test(fim) || (sab && !HORA.test(sab))) erro("Horários devem estar no formato HH:MM.", "#whatsapp");
  if (fim <= inicio) erro("O fim do expediente deve ser depois do início.", "#whatsapp");
  const templates: Record<string, string> = {};
  for (const k of ["template_orcamento", "template_retorno_orcamento", "template_lembrete", "template_confirmacao_visita"]) {
    const v = txt(form, k, 512);
    if (!NOME_TEMPLATE.test(v)) erro("Nome de modelo (template) da Meta: só letras minúsculas, números e _.", "#whatsapp");
    templates[k] = v;
  }
  const dias = form.getAll("dias_uteis").map(Number).filter((d) => d >= 1 && d <= 6);
  await gravar("whatsapp", {
    boas_vindas_ativa: form.get("boas_vindas_ativa") === "on", boas_vindas_texto: txt(form, "boas_vindas_texto", 1000),
    fora_horario_ativo: form.get("fora_horario_ativo") === "on", fora_horario_texto: txt(form, "fora_horario_texto", 1000),
    horario: { dias_uteis: dias, inicio, fim, sabado_fim: sab },
    ...templates,
  });
  volta("ok=whatsapp", "#whatsapp");
}

export async function salvarManutencao(form: FormData) {
  const dias = Number(txt(form, "avisar_dias_antes", 3));
  const hora = txt(form, "hora_envio", 5);
  if (!Number.isInteger(dias) || dias < 1 || dias > 60) erro("Aviso deve ser de 1 a 60 dias antes.", "#manutencao");
  if (!HORA.test(hora)) erro("Hora de envio inválida.", "#manutencao");
  await gravar("manutencao", { avisar_dias_antes: dias, hora_envio: hora });
  volta("ok=manutencao", "#manutencao");
}

const PAPEIS = ["admin", "comercial", "tecnico", "financeiro"];

/** Cria a conta de um membro da equipe (só admin). No 1º acesso a pessoa cadastra o MFA. */
export async function criarMembro(form: FormData) {
  await requirePapel([]);
  const nome = txt(form, "nome", 120);
  const email = txt(form, "email", 200).toLowerCase();
  const senha = String(form.get("senha") ?? "");
  const papel = txt(form, "papel", 20);
  if (!nome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erro("Informe nome e e-mail válidos.", "#equipe");
  if (senha.length < 12) erro("A senha provisória deve ter pelo menos 12 caracteres.", "#equipe");
  if (!PAPEIS.includes(papel)) erro("Papel inválido.", "#equipe");
  let admin;
  try { admin = adminClient(); } catch (e) { erro((e as Error).message, "#equipe"); }
  const { data, error } = await admin!.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
  if (error || !data.user) erro(error?.message?.includes("already") ? "Já existe uma conta com este e-mail." : `Falha ao criar a conta: ${error?.message}`, "#equipe");
  const { error: e2 } = await admin!.from("equipe").insert({ user_id: data!.user!.id, nome, papel });
  if (e2) {
    await admin!.auth.admin.deleteUser(data!.user!.id);
    erro(dbError(e2.message), "#equipe");
  }
  volta("ok=equipe", "#equipe");
}

export async function atualizarMembro(userId: string, form: FormData) {
  if (!UUID.test(userId)) throw new Error("id inválido");
  const { supabase, user } = await requirePapel([]);
  const papel = txt(form, "papel", 20);
  const ativo = form.get("ativo") === "on";
  if (!PAPEIS.includes(papel)) erro("Papel inválido.", "#equipe");
  if (userId === user.id && (papel !== "admin" || !ativo)) erro("Você não pode remover o seu próprio acesso de administrador.", "#equipe");
  const { error } = await supabase.from("equipe").update({ papel, ativo }).eq("user_id", userId);
  if (error) erro(dbError(error.message), "#equipe");
  volta("ok=equipe", "#equipe");
}
