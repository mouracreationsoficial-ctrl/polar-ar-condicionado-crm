import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { brl, formatDate, hojeISO } from "@/lib/format";
import { periodo, type Relatorio } from "@/lib/relatorio";
import { ETAPAS_LEAD, FORMAS_PAGAMENTO, TIPOS_ATENDIMENTO } from "@/lib/resources";
import { BarrasH, GraficoBarras, rotuloMes } from "@/components/Graficos";

const rot = (lista: readonly (readonly [string, string])[], v: string) => lista.find(([k]) => k === v)?.[1] ?? v.replace(/_/g, " ");
const somaDias = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default async function Relatorios({ searchParams }: { searchParams: Promise<{ inicio?: string; fim?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireMembro();
  const hoje = hojeISO();
  const { inicio, fim } = periodo(sp, hoje);
  const { data, error } = await supabase.rpc("relatorio", { p_inicio: inicio, p_fim: fim });
  const r = data as Relatorio | null;
  const q = `inicio=${inicio}&fim=${fim}`;
  const atalhos: [string, string, string][] = [
    ["Este mês", `${hoje.slice(0, 7)}-01`, hoje],
    ["Últimos 30 dias", somaDias(hoje, -29), hoje],
    ["Últimos 90 dias", somaDias(hoje, -89), hoje],
    ["Este ano", `${hoje.slice(0, 4)}-01-01`, hoje],
  ];

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Relatórios</h1>
          <p className="muted">Calculados direto dos dados do CRM no período escolhido: {formatDate(inicio)} a {formatDate(fim)}.</p>
        </div>
        <div className="head-actions">
          <a className="btn small" href={`/api/relatorio?${q}&formato=pdf`}>Exportar PDF</a>
          <a className="btn small" href={`/api/relatorio?${q}&formato=xlsx`}>Exportar Excel</a>
          <a className="btn small" href={`/api/relatorio?${q}&formato=csv`}>Exportar CSV</a>
        </div>
      </header>

      <form method="get" className="card filtros">
        <label className="inline small">De <input type="date" name="inicio" defaultValue={inicio} max={hoje} /></label>
        <label className="inline small">Até <input type="date" name="fim" defaultValue={fim} /></label>
        <button className="btn primary">Aplicar</button>
        {atalhos.map(([l, i, f]) => <Link key={l} className="btn small ghost" href={`?inicio=${i}&fim=${f}`}>{l}</Link>)}
      </form>
      {error && <p className="alert">Erro ao gerar o relatório: {error.message}</p>}

      {r && (
        <>
          <div className="stats">
            <div className="card stat"><span className="stat-label">Empresas da Receita importadas</span><span className="stat-value">{r.empresas_cadastradas}</span></div>
            <div className="card stat"><span className="stat-label">Leads convertidos</span><span className="stat-value">{r.leads_convertidos}</span></div>
            <div className="card stat"><span className="stat-label">Orçamentos enviados</span><span className="stat-value">{r.orcamentos_enviados}</span></div>
            <div className="card stat"><span className="stat-label">Orçamentos aprovados</span><span className="stat-value">{r.orcamentos_aprovados}</span></div>
            <div className="card stat"><span className="stat-label">Taxa de conversão</span><span className="stat-value">{r.taxa_conversao == null ? "—" : `${String(r.taxa_conversao).replace(".", ",")}%`}</span><span className="stat-nota">aprovados ÷ enviados</span></div>
            <div className="card stat"><span className="stat-label">Serviços pendentes (hoje)</span><span className="stat-value">{r.servicos_pendentes}</span></div>
            {r.financeiro_visivel && <>
              <div className="card stat"><span className="stat-label">Recebido</span><span className="stat-value">{brl(r.total_recebido)}</span></div>
              <div className="card stat"><span className="stat-label">Despesas</span><span className="stat-value">{brl(r.total_despesas)}</span></div>
              <div className="card stat"><span className="stat-label">Resultado estimado</span><span className="stat-value">{brl(r.lucro_estimado)}</span><span className="stat-nota">gerencial, sem valor fiscal</span></div>
            </>}
          </div>

          {r.financeiro_visivel && (
            <section className="card">
              <h2>Faturamento por mês</h2>
              {r.faturamento_por_mes?.length
                ? <GraficoBarras titulo="Recebido e despesas por mês" serie2="Despesas" dados={r.faturamento_por_mes.map((f) => ({ rotulo: rotuloMes(f.mes), valor: Number(f.recebido), valor2: Number(f.despesas) }))} />
                : <p className="muted small">Sem recebimentos ou despesas no período.</p>}
            </section>
          )}

          <div className="grid-2 mt">
            <section className="card"><h2>Prospecção por mês (leads criados)</h2>
              {r.prospeccao_por_mes.length
                ? <GraficoBarras dinheiro={false} titulo="Leads criados por mês" serie2="Com CNPJ da Receita" dados={r.prospeccao_por_mes.map((p) => ({ rotulo: rotuloMes(p.mes), valor: p.leads, valor2: p.da_receita }))} />
                : <p className="muted small">Nenhum lead criado no período.</p>}
            </section>
            <section className="card"><h2>Leads por etapa (situação atual)</h2>
              <BarrasH itens={ETAPAS_LEAD.filter(([k]) => r.leads_por_etapa[k]).map(([k, l]) => ({ rotulo: l, valor: r.leads_por_etapa[k] }))} />
            </section>
            <section className="card"><h2>Serviços mais realizados</h2>
              <BarrasH itens={r.servicos_mais_vendidos.map((s) => ({ rotulo: rot(TIPOS_ATENDIMENTO, s.tipo), valor: s.quantidade }))} />
            </section>
            <section className="card"><h2>Atendimentos por técnico</h2>
              {r.atendimentos_por_tecnico.length ? (
                <table><thead><tr><th>Técnico</th><th>Agendados</th><th>Finalizados</th></tr></thead>
                  <tbody>{r.atendimentos_por_tecnico.map((t) => <tr key={t.tecnico}><td>{t.tecnico}</td><td>{t.total}</td><td>{t.finalizados}</td></tr>)}</tbody></table>
              ) : <p className="muted small">Sem atendimentos no período.</p>}
            </section>
            <section className="card"><h2>Clientes recorrentes</h2>
              {r.clientes_recorrentes.length ? (
                <ul className="lista-simples">{r.clientes_recorrentes.map((c) => <li key={c.id}><Link href={`/admin/clientes/${c.id}`}>{c.cliente}</Link> <span className="muted small">· {c.servicos} serviços</span></li>)}</ul>
              ) : <p className="muted small">Nenhum cliente com mais de um serviço finalizado no período.</p>}
            </section>
            <section className="card"><h2>Manutenção preventiva prevista</h2>
              {r.clientes_manutencao.length ? (
                <ul className="lista-simples">{r.clientes_manutencao.slice(0, 30).map((c) => <li key={c.id}><Link href={`/admin/clientes/${c.id}`}>{c.cliente}</Link> <span className="muted small">· {formatDate(c.proxima)}</span></li>)}</ul>
              ) : <p className="muted small">Nenhuma manutenção prevista até 30 dias após o período.</p>}
            </section>
            {r.financeiro_visivel && <>
              <section className="card"><h2>Recebido por forma de pagamento</h2>
                <BarrasH dinheiro itens={Object.entries(r.recebido_por_forma ?? {}).map(([k, v]) => ({ rotulo: rot(FORMAS_PAGAMENTO, k), valor: Number(v) }))} />
              </section>
              <section className="card"><h2>Despesas por categoria</h2>
                <BarrasH dinheiro itens={Object.entries(r.despesas_por_categoria ?? {}).map(([k, v]) => ({ rotulo: k.replace(/_/g, " "), valor: Number(v) }))} />
              </section>
            </>}
          </div>
        </>
      )}
    </>
  );
}
