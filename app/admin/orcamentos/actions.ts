"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { dbError, toNumber } from "@/lib/forms";
import { formatDate } from "@/lib/format";
import { gerarPdfOrcamento, type Empresa, type Item } from "@/lib/orcamento-pdf";
import { documentoValido, telefoneE164, UUID } from "@/lib/validar";
import { enviarDocumento, enviarTemplate, garantirConversa, janelaAberta, WhatsAppErro } from "@/lib/whatsapp";

function erro(path: string, msg: string): never {
  redirect(`${path}?erro=${encodeURIComponent(msg)}`);
}

const TIPOS = ["equipamento", "material", "servico"];

function lerItens(form: FormData): Item[] {
  const tipos = form.getAll("item_tipo").map(String);
  const desc = form.getAll("item_descricao").map(String);
  const qtd = form.getAll("item_quantidade").map(String);
  const val = form.getAll("item_valor").map(String);
  const itens: Item[] = [];
  desc.forEach((d, i) => {
    const descricao = d.trim();
    if (!descricao && !qtd[i]?.trim() && !val[i]?.trim()) return; // linha vazia
    const quantidade = toNumber(qtd[i] ?? "");
    const valor = toNumber(val[i] ?? "");
    if (!descricao) throw new Error(`Item ${i + 1}: informe a descrição.`);
    if (quantidade === null || quantidade <= 0) throw new Error(`Item ${i + 1}: quantidade inválida.`);
    if (valor === null || valor < 0) throw new Error(`Item ${i + 1}: valor unitário inválido.`);
    itens.push({ tipo: TIPOS.includes(tipos[i]) ? tipos[i] : "servico", descricao: descricao.slice(0, 500), quantidade, valor_unitario: Math.round(valor * 100) / 100 });
  });
  return itens;
}

const dinheiro = (form: FormData, k: string) => {
  const n = toNumber(String(form.get(k) ?? ""));
  if (n !== null && n < 0) throw new Error("Valores não podem ser negativos.");
  return n ?? 0;
};

export async function salvarOrcamento(id: string | null, form: FormData) {
  if (id && !UUID.test(id)) throw new Error("id inválido");
  const volta = id ? `/admin/orcamentos/${id}` : "/admin/orcamentos/novo";
  const { supabase } = await requireMembro();

  let row: Record<string, unknown>;
  try {
    const nome = String(form.get("cliente_nome") ?? "").trim();
    if (!nome) throw new Error("Informe o nome do cliente.");
    const doc = String(form.get("cliente_documento") ?? "").trim();
    if (doc && !documentoValido(doc)) throw new Error("CPF ou CNPJ do cliente inválido.");
    const email = String(form.get("cliente_email") ?? "").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail do cliente inválido.");
    const emissao = String(form.get("data_emissao") ?? "");
    const validade = String(form.get("validade") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(emissao) || !/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw new Error("Datas de emissão e validade são obrigatórias.");
    const itens = lerItens(form);
    if (!itens.length && !dinheiro(form, "mao_de_obra")) throw new Error("Inclua pelo menos um item ou o valor da mão de obra.");
    const ref = (k: string) => { const v = String(form.get(k) ?? ""); return UUID.test(v) ? v : null; };
    row = {
      cliente_id: ref("cliente_id"), lead_id: ref("lead_id"), modelo_id: ref("modelo_id"), atendimento_id: ref("atendimento_id"),
      cliente_nome: nome, cliente_documento: doc || null, cliente_telefone: String(form.get("cliente_telefone") ?? "").trim() || null,
      cliente_email: email || null, cliente_endereco: String(form.get("cliente_endereco") ?? "").trim() || null,
      data_emissao: emissao, validade, descricao_servico: String(form.get("descricao_servico") ?? "").trim() || null,
      itens, mao_de_obra: dinheiro(form, "mao_de_obra"), deslocamento: dinheiro(form, "deslocamento"), desconto: dinheiro(form, "desconto"),
      condicoes_pagamento: String(form.get("condicoes_pagamento") ?? "").trim() || null,
      prazo_execucao: String(form.get("prazo_execucao") ?? "").trim() || null,
      observacoes: String(form.get("observacoes") ?? "").trim() || null,
    };
  } catch (e) {
    erro(volta, (e as Error).message);
  }

  let salvoId = id;
  if (id) {
    const { data: atual } = await supabase.from("orcamentos").select("status").eq("id", id).single();
    if (atual && ["aprovado", "rejeitado"].includes(atual.status)) erro(volta, "Orçamento já respondido pelo cliente: crie um novo para alterar valores.");
    const { error } = await supabase.from("orcamentos").update({ ...row, pdf_path: null }).eq("id", id);
    if (error) erro(volta, dbError(error.message));
  } else {
    const { data, error } = await supabase.from("orcamentos").insert(row).select("id").single();
    if (error) erro(volta, dbError(error.message));
    salvoId = data.id;
    if (row.lead_id) await supabase.from("leads").update({ etapa: "orcamento_enviado" }).eq("id", row.lead_id).in("etapa", ["novo", "identificada", "primeiro_contato", "negociacao", "visita_agendada"]);
    if (row.atendimento_id) await supabase.from("atendimentos").update({ status: "aguardando_orcamento" }).eq("id", row.atendimento_id).in("status", ["aguardando", "agendado", "em_andamento"]);
  }
  revalidatePath("/admin/orcamentos");
  redirect(`/admin/orcamentos/${salvoId}?ok=salvo`);
}

const TRANSICOES: Record<string, string[]> = {
  rascunho: ["enviado"],
  enviado: ["aprovado", "rejeitado", "expirado", "rascunho"],
  expirado: ["enviado"],
  aprovado: [],
  rejeitado: [],
};

export async function mudarStatus(id: string, status: string, form?: FormData) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const volta = `/admin/orcamentos/${id}`;
  const { supabase } = await requireMembro();
  const { data: o } = await supabase.from("orcamentos").select("status, lead_id, cliente_id, numero").eq("id", id).single();
  if (!o) erro(volta, "Orçamento não encontrado.");
  if (!TRANSICOES[o.status]?.includes(status)) erro(volta, "Mudança de status não permitida.");
  const motivo = form ? String(form.get("motivo") ?? "").trim() || null : null;
  const { error } = await supabase.from("orcamentos").update({ status, ...(status === "rejeitado" ? { motivo_rejeicao: motivo } : {}) }).eq("id", id);
  if (error) erro(volta, dbError(error.message));
  if (o.lead_id) {
    const etapa = status === "aprovado" ? "fechado" : status === "rejeitado" ? "perdido" : status === "enviado" ? "aguardando_aprovacao" : null;
    if (etapa) await supabase.from("leads").update({ etapa, ...(status === "rejeitado" ? { motivo_perda: motivo ?? `Orçamento ${o.numero} rejeitado` } : {}) }).eq("id", o.lead_id);
  }
  const alvo = o.cliente_id ? { cliente_id: o.cliente_id } : o.lead_id ? { lead_id: o.lead_id } : null;
  if (alvo && status !== "rascunho")
    await supabase.from("interacoes").insert({ ...alvo, tipo: "nota", resumo: `Orçamento ${o.numero}: ${status}${motivo ? ` (${motivo})` : ""}` });
  revalidatePath("/admin/orcamentos");
  revalidatePath("/admin");
  redirect(`${volta}?ok=${status}`);
}

async function dadosEmpresa(supabase: Awaited<ReturnType<typeof requireMembro>>["supabase"]) {
  const { data } = await supabase.from("configuracoes").select("chave, valor").in("chave", ["empresa", "orcamento", "whatsapp"]);
  const m = Object.fromEntries((data ?? []).map((c) => [c.chave, c.valor as Record<string, unknown>]));
  return { empresa: (m.empresa ?? {}) as Empresa, rodape: String(m.orcamento?.rodape ?? ""), wa: (m.whatsapp ?? {}) as Record<string, string> };
}

/** Gera o PDF, guarda no Storage (bucket privado) e envia pelo WhatsApp oficial. */
export async function enviarWhatsApp(id: string) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const volta = `/admin/orcamentos/${id}`;
  const { supabase, user } = await requireMembro();
  const { data: o } = await supabase.from("orcamentos").select("*").eq("id", id).single();
  if (!o) erro(volta, "Orçamento não encontrado.");
  if (["aprovado", "rejeitado"].includes(o.status)) erro(volta, "Orçamento já respondido.");
  const telefone = telefoneE164(o.cliente_telefone);
  if (!telefone) erro(volta, "Telefone/WhatsApp do cliente ausente ou inválido.");

  // Respeita opt-out e consentimento.
  const [{ data: conv }, { data: cli }, { data: lead }] = await Promise.all([
    supabase.from("wa_conversas").select("opt_out, ultima_recebida_em").eq("telefone", telefone).maybeSingle(),
    o.cliente_id ? supabase.from("clientes").select("opt_out_whatsapp").eq("id", o.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
    o.lead_id ? supabase.from("leads").select("opt_out_whatsapp").eq("id", o.lead_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (conv?.opt_out || cli?.opt_out_whatsapp || lead?.opt_out_whatsapp) erro(volta, "Este contato pediu para não receber mensagens pelo WhatsApp.");

  const { empresa, rodape, wa } = await dadosEmpresa(supabase);
  const bytes = await gerarPdfOrcamento(supabase, o, empresa, rodape);
  const caminho = `orcamentos/${o.numero}.pdf`;
  const up = await supabase.storage.from("polar").upload(caminho, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error) erro(volta, `Falha ao guardar o PDF: ${up.error.message}`);
  const { data: link, error: eLink } = await supabase.storage.from("polar").createSignedUrl(caminho, 7 * 24 * 3600, { download: `${o.numero}.pdf` });
  if (eLink || !link) erro(volta, "Falha ao gerar o link do PDF.");

  const legenda = `Olá! Segue o orçamento ${o.numero} da ${empresa.nome ?? "Polar Ar Condicionado"}, no valor de ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(o.total)}, válido até ${formatDate(o.validade)}.`;
  await garantirConversa(supabase, telefone, { cliente_id: o.cliente_id, lead_id: o.lead_id });
  const { data: msg } = await supabase.from("wa_mensagens").insert({ telefone, direcao: "enviada", tipo: "document", conteudo: legenda, status: "pendente", enviada_por: user.id }).select("id").single();
  try {
    let r;
    if (janelaAberta(conv?.ultima_recebida_em)) r = await enviarDocumento(telefone, link.signedUrl, `${o.numero}.pdf`, legenda);
    else if (wa.template_orcamento) r = await enviarTemplate(telefone, wa.template_orcamento, "pt_BR", [o.cliente_nome, o.numero], { link: link.signedUrl, nome: `${o.numero}.pdf` });
    else throw new WhatsAppErro("Fora da janela de 24 h: cadastre em Configurações o modelo aprovado para envio de orçamentos (template_orcamento).");
    await supabase.from("wa_mensagens").update({ wa_message_id: r.waId, status: "enviada" }).eq("id", msg!.id);
  } catch (e) {
    await supabase.from("wa_mensagens").update({ status: "falhou", erro: (e as Error).message }).eq("id", msg!.id);
    erro(volta, (e as Error).message);
  }
  await supabase.from("orcamentos").update({ pdf_path: caminho, enviado_whatsapp_em: new Date().toISOString(), ...(o.status === "rascunho" ? { status: "enviado" } : {}) }).eq("id", id);
  if (o.lead_id) await supabase.from("leads").update({ etapa: "aguardando_aprovacao" }).eq("id", o.lead_id);
  const alvo = o.cliente_id ? { cliente_id: o.cliente_id } : o.lead_id ? { lead_id: o.lead_id } : null;
  if (alvo) await supabase.from("interacoes").insert({ ...alvo, tipo: "whatsapp", direcao: "enviada", resumo: `Orçamento ${o.numero} enviado pelo WhatsApp.` });
  revalidatePath(volta);
  redirect(`${volta}?ok=whatsapp`);
}

/** Agenda o retorno do orçamento na fila de mensagens. */
export async function agendarRetorno(id: string, form: FormData) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const volta = `/admin/orcamentos/${id}`;
  const dias = Math.min(30, Math.max(1, Number(form.get("dias")) || 3));
  const { supabase } = await requireMembro();
  const { data: o } = await supabase.from("orcamentos").select("numero, cliente_nome, cliente_telefone, cliente_id, lead_id").eq("id", id).single();
  const tel = telefoneE164(o?.cliente_telefone);
  if (!o || !tel) erro(volta, "Telefone do cliente ausente ou inválido.");
  const { empresa, wa } = await dadosEmpresa(supabase);
  const quando = new Date(Date.now() + dias * 24 * 3600_000);
  quando.setUTCHours(12, 0, 0, 0); // 9h em Fortaleza
  const { error } = await supabase.from("mensagens_programadas").insert({
    telefone: tel, nome: o.cliente_nome, tipo: "retorno_orcamento", orcamento_id: id, cliente_id: o.cliente_id, lead_id: o.lead_id,
    agendada_para: quando.toISOString(), template_nome: wa.template_retorno_orcamento || null, parametros: [o.cliente_nome, o.numero],
    texto: `Olá, ${o.cliente_nome}! Conseguiu avaliar o orçamento ${o.numero} da ${empresa.nome ?? "Polar Ar Condicionado"}? Ficamos à disposição para tirar dúvidas.`,
  });
  if (error) erro(volta, dbError(error.message));
  redirect(`${volta}?ok=retorno`);
}
