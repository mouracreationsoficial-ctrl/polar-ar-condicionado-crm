"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { dbError } from "@/lib/forms";
import { localParaISO } from "@/lib/format";
import { UUID } from "@/lib/validar";

function erro(path: string, msg: string): never {
  redirect(
    `${path}${path.includes("?") ? "&" : "?"}erro=${encodeURIComponent(msg)}`,
  );
}

const TIPOS = ["ligacao", "whatsapp", "email", "visita", "reuniao", "nota"];

/** Registra ligação, mensagem, visita ou nota no histórico de um lead ou cliente. */
export async function registrarContato(
  alvo: "lead" | "cliente",
  id: string,
  form: FormData,
) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const volta =
    alvo === "lead" ? `/admin/leads/${id}` : `/admin/clientes/${id}`;
  const tipo = String(form.get("tipo") ?? "");
  const resumo = String(form.get("resumo") ?? "").trim();
  const resultado = String(form.get("resultado") ?? "").trim() || null;
  const direcao = String(form.get("direcao") ?? "") || null;
  if (!TIPOS.includes(tipo)) erro(volta, "Escolha o tipo de contato.");
  if (!resumo) erro(volta, "Descreva o contato.");
  if (direcao && !["enviada", "recebida"].includes(direcao))
    erro(volta, "Direção inválida.");

  const { supabase } = await requireMembro();
  const { error } = await supabase.from("interacoes").insert({
    [alvo === "lead" ? "lead_id" : "cliente_id"]: id,
    tipo,
    resumo,
    resultado,
    direcao,
  });
  if (error) erro(volta, dbError(error.message));

  // Próxima ação comercial (opcional) junto com o registro.
  const proxima = String(form.get("proxima_acao") ?? "").trim();
  const quando = String(form.get("proxima_acao_em") ?? "");
  if (alvo === "lead" && (proxima || quando)) {
    const iso = quando ? localParaISO(quando) : null;
    if (quando && !iso) erro(volta, "Data da próxima ação inválida.");
    const upd: Record<string, unknown> = {
      proxima_acao: proxima || null,
      proxima_acao_em: iso,
    };
    const { data: lead } = await supabase
      .from("leads")
      .select("etapa")
      .eq("id", id)
      .single();
    if (lead && ["novo", "identificada"].includes(lead.etapa))
      upd.etapa = "primeiro_contato";
    const { error: e2 } = await supabase.from("leads").update(upd).eq("id", id);
    if (e2) erro(volta, dbError(e2.message));
  }
  revalidatePath(volta);
  redirect(`${volta}?ok=contato`);
}

/** Lead → cliente (copia os dados, liga os dois e move o lead para "Cliente fechado"). */
export async function converterLead(id: string) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const { supabase } = await requireMembro();
  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", id)
    .single();
  if (!lead) erro(`/admin/leads/${id}`, "Lead não encontrado.");
  if (lead.cliente_id) redirect(`/admin/clientes/${lead.cliente_id}`);

  let endereco: string | null = null;
  let cep: string | null = null;
  if (lead.cnpj) {
    const { data: e } = await supabase
      .from("empresas_rfb")
      .select(
        "tipo_logradouro, logradouro, numero, complemento, cep, razao_social",
      )
      .eq("cnpj", lead.cnpj)
      .maybeSingle();
    if (e) {
      endereco =
        [e.tipo_logradouro, e.logradouro, e.numero, e.complemento]
          .filter(Boolean)
          .join(" ") || null;
      cep = e.cep;
    }
  }
  // Se já existe cliente com o mesmo CNPJ, só liga.
  let clienteId: string | null = null;
  if (lead.cnpj) {
    const { data: existe } = await supabase
      .from("clientes")
      .select("id")
      .eq("documento", lead.cnpj)
      .maybeSingle();
    clienteId = existe?.id ?? null;
  }
  if (!clienteId) {
    const { data: cliente, error } = await supabase
      .from("clientes")
      .insert({
        nome: lead.nome,
        tipo_pessoa: "pj",
        documento: lead.cnpj,
        empresa: lead.nome,
        telefone: lead.telefone,
        whatsapp: lead.whatsapp,
        email: lead.email,
        bairro: lead.bairro,
        endereco,
        cep,
        empresa_rfb_cnpj: lead.cnpj,
        origem: `Lead (${lead.origem})`,
        consentimento_whatsapp: lead.consentimento_whatsapp,
        opt_out_whatsapp: lead.opt_out_whatsapp,
        observacoes: lead.notas,
      })
      .select("id")
      .single();
    if (error) erro(`/admin/leads/${id}`, dbError(error.message));
    clienteId = cliente.id;
  }
  await supabase
    .from("leads")
    .update({ etapa: "fechado", cliente_id: clienteId })
    .eq("id", id);
  await supabase
    .from("interacoes")
    .update({ cliente_id: clienteId })
    .eq("lead_id", id);
  await supabase
    .from("orcamentos")
    .update({ cliente_id: clienteId })
    .eq("lead_id", id)
    .is("cliente_id", null);
  revalidatePath("/admin");
  redirect(`/admin/clientes/${clienteId}?ok=convertido`);
}

/** Converte empresas selecionadas na prospecção em leads (sem duplicar). */
export async function empresasParaLeads(form: FormData) {
  const cnpjs = form
    .getAll("cnpj")
    .map(String)
    .filter((c) => /^[0-9A-Z]{12}\d{2}$/.test(c));
  const volta = String(form.get("__voltar") ?? "/admin/prospeccao");
  const destino = volta.startsWith("/admin/prospeccao")
    ? volta
    : "/admin/prospeccao";
  if (!cnpjs.length) erro(destino, "Selecione pelo menos uma empresa.");
  const { supabase } = await requireMembro();
  const { data, error } = await supabase.rpc("empresas_para_leads", {
    p_cnpjs: cnpjs,
  });
  if (error) erro(destino, dbError(error.message));
  const r = (data as { criados: number; ja_existiam: number }[])[0];
  revalidatePath("/admin/leads");
  redirect(
    `${destino}${destino.includes("?") ? "&" : "?"}criados=${r.criados}&existentes=${r.ja_existiam}`,
  );
}

/** Atendimento rápido a partir de um lead/cliente (ex.: agendar visita técnica). */
export async function agendarVisita(
  alvo: "lead" | "cliente",
  id: string,
  form: FormData,
) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const volta =
    alvo === "lead" ? `/admin/leads/${id}` : `/admin/clientes/${id}`;
  const quando = localParaISO(String(form.get("inicio") ?? ""));
  if (!quando) erro(volta, "Informe a data e o horário da visita.");
  const tecnico = String(form.get("tecnico_id") ?? "");
  const { supabase } = await requireMembro();
  const tabela = alvo === "lead" ? "leads" : "clientes";
  const { data: r } = await supabase
    .from(tabela)
    .select("*")
    .eq("id", id)
    .single();
  if (!r) erro(volta, "Registro não encontrado.");
  const { data: at, error } = await supabase
    .from("atendimentos")
    .insert({
      [alvo === "lead" ? "lead_id" : "cliente_id"]: id,
      contato_nome: r.contato_nome ?? r.nome,
      telefone: r.whatsapp ?? r.telefone,
      empresa: r.nome,
      tipo: "visita_tecnica",
      servico_solicitado: String(form.get("servico") || "Visita técnica"),
      tecnico_id: UUID.test(tecnico) ? tecnico : null,
      inicio: quando,
      status: "agendado",
      endereco: r.endereco ?? r.bairro ?? null,
    })
    .select("id")
    .single();
  if (error) erro(volta, dbError(error.message));
  if (alvo === "lead")
    await supabase
      .from("leads")
      .update({ etapa: "visita_agendada" })
      .eq("id", id);
  revalidatePath("/admin/agenda");
  redirect(`/admin/servicos/${at.id}?ok=1`);
}
