import Link from "next/link";
import { requirePapel } from "@/lib/auth";
import { brl, formatDate, hojeISO } from "@/lib/format";
import { FORMAS_PAGAMENTO } from "@/lib/resources";
import { BarrasH, GraficoBarras, rotuloMes } from "@/components/Graficos";
import { darBaixa } from "./actions";

type Rel = {
  total_recebido: number; total_pendente: number; total_despesas: number; lucro_estimado: number;
  recebido_por_forma: Record<string, number>; despesas_por_categoria: Record<string, number>;
  faturamento_por_mes: { mes: string; recebido: number; despesas: number }[];
};
type Receb = { id: string; descricao: string; valor: number; vencimento: string; clientes: { nome: string } | null; orcamentos: { numero: string } | null };

const mesDe = (s?: string) => (/^\d{4}-\d{2}$/.test(s ?? "") ? s! : hojeISO().slice(0, 7));
const ultimoDia = (mes: string) => { const d = new Date(`${mes}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const forma = (k: string) => FORMAS_PAGAMENTO.find(([v]) => v === k)?.[1] ?? "Não informada";

export default async function Faturamento({ searchParams }: { searchParams: Promise<{ mes?: string; erro?: string; ok?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requirePapel(["financeiro"]);
  const mes = mesDe(sp.mes);
  const hoje = hojeISO();
  const ini12 = (() => { const d = new Date(`${mes}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 11); return d.toISOString().slice(0, 10); })();

  const [{ data: rMes, error }, { data: r12 }, { data: pend }] = await Promise.all([
    supabase.rpc("relatorio", { p_inicio: `${mes}-01`, p_fim: ultimoDia(mes) }),
    supabase.rpc("relatorio", { p_inicio: ini12, p_fim: ultimoDia(mes) }),
    supabase.from("recebimentos").select("id, descricao, valor, vencimento, clientes(nome), orcamentos(numero)").eq("status", "pendente").order("vencimento").limit(100),
  ]);
  const m = (rMes ?? {}) as Rel;
  const ano = (r12 ?? {}) as Rel;
  const pendentes = (pend ?? []) as unknown as Receb[];
  const vencidos = pendentes.filter((p) => p.vencimento < hoje);
  const aReceber = pendentes.reduce((t, p) => t + Number(p.valor), 0);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Faturamento</h1>
          <p className="muted">Controle <strong>gerencial</strong> de receitas e contas a receber. Isto não é emissão de nota fiscal: a NF deve ser emitida no sistema fiscal autorizado da empresa.</p>
        </div>
        <div className="head-actions">
          <form method="get" className="grupo"><input type="month" name="mes" defaultValue={mes} aria-label="Mês" /><button className="btn small">Ver mês</button></form>
          <Link className="btn small" href="/admin/recebimentos">Todos os recebimentos</Link>
          <Link className="btn primary" href="/admin/recebimentos/novo">Novo recebimento</Link>
        </div>
      </header>
      {error && <p className="alert">Erro ao carregar: {error.message}</p>}
      {sp.erro && <p className="alert">{sp.erro}</p>}
      {sp.ok && <p className="notice">Pagamento registrado.</p>}

      <div className="stats">
        <div className="card stat"><span className="stat-label">Recebido em {rotuloMes(`${mes}-01`)}</span><span className="stat-value">{brl(m.total_recebido)}</span></div>
        <div className="card stat"><span className="stat-label">Despesas do mês</span><span className="stat-value">{brl(m.total_despesas)}</span></div>
        <div className="card stat"><span className="stat-label">Resultado estimado do mês</span><span className="stat-value">{brl(m.lucro_estimado)}</span><span className="stat-nota">recebido − despesas</span></div>
        <div className="card stat"><span className="stat-label">A receber (todos)</span><span className="stat-value">{brl(aReceber)}</span><span className="stat-nota">{pendentes.length} lançamento(s)</span></div>
        <div className={`card stat${vencidos.length ? " stat-alerta" : ""}`}><span className="stat-label">Vencidos</span><span className="stat-value">{brl(vencidos.reduce((t, p) => t + Number(p.valor), 0))}</span><span className="stat-nota">{vencidos.length} lançamento(s)</span></div>
        <div className="card stat"><span className="stat-label">Recebido em 12 meses</span><span className="stat-value">{brl(ano.total_recebido)}</span></div>
      </div>

      <section className="card">
        <h2>Recebido x despesas (12 meses)</h2>
        {ano.faturamento_por_mes?.length ? (
          <GraficoBarras titulo="Recebido e despesas por mês" serie2="Despesas" dados={ano.faturamento_por_mes.map((f) => ({ rotulo: rotuloMes(f.mes), valor: Number(f.recebido), valor2: Number(f.despesas) }))} />
        ) : <p className="muted small">Ainda não há recebimentos pagos neste período.</p>}
        <p className="muted small">Barras azuis: recebido. Barras claras: despesas.</p>
      </section>

      <div className="grid-2 mt">
        <section className="card"><h2>Recebido por forma de pagamento (mês)</h2>
          <BarrasH dinheiro itens={Object.entries(m.recebido_por_forma ?? {}).map(([k, v]) => ({ rotulo: forma(k), valor: Number(v) }))} />
        </section>
        <section className="card"><h2>Despesas por categoria (mês)</h2>
          <BarrasH dinheiro itens={Object.entries(m.despesas_por_categoria ?? {}).map(([k, v]) => ({ rotulo: k.replace(/_/g, " "), valor: Number(v) }))} />
          <p className="small"><Link className="link" href="/admin/despesas">Lançar ou ver despesas</Link></p>
        </section>
      </div>

      <section className="card mt table-wrap">
        <h2>Contas a receber</h2>
        <table className="responsiva">
          <thead><tr><th>Descrição</th><th>Cliente</th><th>Vencimento</th><th>Valor</th><th>Dar baixa</th></tr></thead>
          <tbody>
            {!pendentes.length && <tr><td colSpan={5} className="muted empty">Nenhuma conta a receber em aberto.</td></tr>}
            {pendentes.map((p) => (
              <tr key={p.id}>
                <td data-label="Descrição"><Link href={`/admin/recebimentos/${p.id}`}>{p.descricao}</Link>{p.orcamentos && <div className="muted small">Orçamento {p.orcamentos.numero}</div>}</td>
                <td data-label="Cliente">{p.clientes?.nome ?? "—"}</td>
                <td data-label="Vencimento">{formatDate(p.vencimento)}{p.vencimento < hoje && <span className="badge b-status-falhou"> vencido</span>}</td>
                <td data-label="Valor">{brl(p.valor)}</td>
                <td data-label="Dar baixa">
                  <form action={darBaixa.bind(null, p.id)} className="grupo">
                    <select name="forma_pagamento" required defaultValue="" aria-label="Forma de pagamento">
                      <option value="" disabled>Forma…</option>
                      {FORMAS_PAGAMENTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <input type="date" name="pago_em" defaultValue={hoje} max={hoje} aria-label="Data do pagamento" />
                    <button className="btn small primary">Recebido</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
