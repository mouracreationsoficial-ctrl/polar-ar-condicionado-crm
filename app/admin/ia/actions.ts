"use server";

import { redirect } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { hojeISO } from "@/lib/format";
import { IAErro, perguntarIA } from "@/lib/ia";
import { UUID } from "@/lib/validar";

const falha = (msg: string) => redirect(`/admin/ia?erro=${encodeURIComponent(msg)}`);

/**
 * Gera texto com IA a partir de dados reais do CRM.
 * Só envia agregados e dados públicos de empresas (sem telefones/e-mails de pessoas), em respeito à LGPD.
 */
export async function gerar(form: FormData) {
  const { supabase } = await requireMembro();
  const tipo = String(form.get("tipo") ?? "");
  const hoje = hojeISO();
  let tarefa = "";
  let dados: unknown;

  if (tipo === "resumo") {
    const ini = `${hoje.slice(0, 7)}-01`;
    const [{ data: painel }, { data: rel }] = await Promise.all([
      supabase.rpc("painel", { p_ref: hoje }),
      supabase.rpc("relatorio", { p_inicio: ini, p_fim: hoje }),
    ]);
    dados = { hoje, painel, relatorio_mes: rel };
    tarefa = "Faça um resumo executivo do dia e do mês para o dono da empresa, com no máximo 8 tópicos, e termine com as 3 ações prioritárias para hoje baseadas nos números.";
  } else if (tipo === "lead") {
    const id = String(form.get("lead_id") ?? "");
    if (!UUID.test(id)) falha("Escolha um lead.");
    const { data: l } = await supabase.from("leads").select("nome, segmento, bairro, porte_codigo, etapa, prioridade, pontuacao, proxima_acao, notas, segmentos(nome)").eq("id", id).maybeSingle();
    if (!l) falha("Lead não encontrado.");
    const { data: hist } = await supabase.from("interacoes").select("tipo, direcao, resumo, criado_em").eq("lead_id", id).order("criado_em", { ascending: false }).limit(10);
    dados = { empresa: l, historico: hist ?? [], servicos_oferecidos: ["instalação", "manutenção preventiva", "manutenção corretiva", "higienização", "reparo", "visita técnica", "troca de equipamentos"] };
    tarefa = "Escreva uma mensagem curta de primeiro contato (ou de continuidade, se houver histórico) pelo WhatsApp para esta empresa, oferecendo os serviços da Polar Ar Condicionado de forma relevante para o segmento. Não cite preços nem promessas. Depois, em 2 linhas, sugira a próxima ação comercial.";
  } else if (tipo === "pergunta") {
    const p = String(form.get("pergunta") ?? "").trim().slice(0, 800);
    if (p.length < 5) falha("Escreva a pergunta.");
    const ini = String(form.get("inicio") ?? "") || `${hoje.slice(0, 4)}-01-01`;
    const { data: rel, error } = await supabase.rpc("relatorio", { p_inicio: ini, p_fim: hoje });
    if (error) falha(error.message);
    dados = { hoje, relatorio: rel };
    tarefa = `Responda à pergunta do usuário usando apenas os dados: "${p}"`;
  } else falha("Tipo inválido.");

  let texto = "";
  let modelo = "";
  try {
    ({ texto, modelo } = await perguntarIA(tarefa, dados));
  } catch (e) {
    falha(e instanceof IAErro ? e.message : "Falha inesperada ao chamar a IA.");
  }
  const { data: g, error } = await supabase.from("geracoes_ia").insert({ tipo, entrada: { tarefa }, resposta: texto, modelo }).select("id").single();
  if (error) falha(error.message);
  redirect(`/admin/ia?g=${g!.id}`);
}
