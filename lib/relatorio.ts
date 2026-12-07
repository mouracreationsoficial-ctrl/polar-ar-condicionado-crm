import { brl, formatDate } from "@/lib/format";
import { ETAPAS_LEAD, FORMAS_PAGAMENTO, TIPOS_ATENDIMENTO } from "@/lib/resources";

export type Relatorio = {
  inicio: string; fim: string; financeiro_visivel: boolean;
  prospeccao_por_mes: { mes: string; leads: number; da_receita: number }[];
  empresas_cadastradas: number; leads_convertidos: number; leads_por_etapa: Record<string, number>;
  orcamentos_enviados: number; orcamentos_aprovados: number; taxa_conversao: number | null;
  servicos_mais_vendidos: { tipo: string; quantidade: number }[];
  clientes_recorrentes: { cliente: string; id: string; servicos: number }[];
  atendimentos_por_tecnico: { tecnico: string; total: number; finalizados: number }[];
  servicos_pendentes: number;
  clientes_manutencao: { id: string; cliente: string; proxima: string }[];
  faturamento_por_mes?: { mes: string; recebido: number; despesas: number }[];
  total_recebido?: number; total_pendente?: number; total_despesas?: number; lucro_estimado?: number;
  despesas_por_categoria?: Record<string, number>; recebido_por_forma?: Record<string, number>;
};

const rot = (lista: readonly (readonly [string, string])[], v: string) => lista.find(([k]) => k === v)?.[1] ?? v.replace(/_/g, " ");

/** Período a partir dos parâmetros (padrão: mês corrente até hoje). */
export function periodo(sp: { inicio?: string; fim?: string }, hoje: string) {
  const ok = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "") && !Number.isNaN(new Date(`${s}T12:00:00Z`).getTime());
  let inicio = ok(sp.inicio) ? sp.inicio! : `${hoje.slice(0, 7)}-01`;
  let fim = ok(sp.fim) ? sp.fim! : hoje;
  if (fim < inicio) [inicio, fim] = [fim, inicio];
  return { inicio, fim };
}

/** Relatório em formato longo (seção, item, valor) para CSV, Excel e PDF. */
export function linhasRelatorio(r: Relatorio): [string, string, string][] {
  const L: [string, string, string][] = [];
  const add = (s: string, i: string, v: unknown) => L.push([s, i, String(v)]);
  add("Período", "De", formatDate(r.inicio));
  add("Período", "Até", formatDate(r.fim));
  add("Prospecção", "Empresas da Receita importadas no período", r.empresas_cadastradas);
  for (const p of r.prospeccao_por_mes) add("Prospecção", `Leads criados em ${p.mes}`, `${p.leads} (${p.da_receita} com CNPJ)`);
  add("Leads", "Convertidos (cliente fechado) no período", r.leads_convertidos);
  for (const [k, v] of Object.entries(r.leads_por_etapa)) add("Leads por etapa (hoje)", rot(ETAPAS_LEAD, k), v);
  add("Orçamentos", "Enviados", r.orcamentos_enviados);
  add("Orçamentos", "Aprovados", r.orcamentos_aprovados);
  add("Orçamentos", "Taxa de conversão", r.taxa_conversao == null ? "não disponível (nenhum enviado)" : `${String(r.taxa_conversao).replace(".", ",")}%`);
  for (const s of r.servicos_mais_vendidos) add("Serviços mais realizados", rot(TIPOS_ATENDIMENTO, s.tipo), s.quantidade);
  add("Serviços", "Pendentes (hoje)", r.servicos_pendentes);
  for (const t of r.atendimentos_por_tecnico) add("Atendimentos por técnico", t.tecnico, `${t.total} (${t.finalizados} finalizados)`);
  for (const c of r.clientes_recorrentes) add("Clientes recorrentes", c.cliente, `${c.servicos} serviços`);
  for (const c of r.clientes_manutencao) add("Manutenção preventiva prevista", c.cliente, formatDate(c.proxima));
  if (r.financeiro_visivel) {
    add("Financeiro (gerencial, não fiscal)", "Total recebido", brl(r.total_recebido));
    add("Financeiro (gerencial, não fiscal)", "A receber com vencimento no período", brl(r.total_pendente));
    add("Financeiro (gerencial, não fiscal)", "Despesas", brl(r.total_despesas));
    add("Financeiro (gerencial, não fiscal)", "Resultado estimado (recebido − despesas)", brl(r.lucro_estimado));
    for (const f of r.faturamento_por_mes ?? []) add("Faturamento por mês", f.mes, `recebido ${brl(f.recebido)} · despesas ${brl(f.despesas)}`);
    for (const [k, v] of Object.entries(r.recebido_por_forma ?? {})) add("Recebido por forma de pagamento", rot(FORMAS_PAGAMENTO, k), brl(v));
    for (const [k, v] of Object.entries(r.despesas_por_categoria ?? {})) add("Despesas por categoria", k.replace(/_/g, " "), brl(v));
  }
  return L;
}
