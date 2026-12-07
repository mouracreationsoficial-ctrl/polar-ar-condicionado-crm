import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { brl, formatDate, formatDateTime, hojeISO } from "@/lib/format";
import { iaConfig } from "@/lib/ia";
import { UUID } from "@/lib/validar";
import { gerar } from "./actions";

const somaDias = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default async function IA({ searchParams }: { searchParams: Promise<{ g?: string; erro?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireMembro();
  const cfg = iaConfig();
  const hoje = hojeISO();
  const agora = new Date().toISOString();
  const tresDias = new Date(Date.now() - 3 * 86400_000).toISOString();

  // Alertas calculados direto do banco (sem IA, sem custo).
  const [{ data: orcs }, { data: leads }, { data: manut }, { data: atras }, { data: leadsOpc }, { data: hist }, { data: atual }] = await Promise.all([
    supabase.from("orcamentos").select("id, numero, cliente_nome, total, enviado_em").eq("status", "enviado").lt("enviado_em", tresDias).order("enviado_em").limit(15),
    supabase.from("leads").select("id, nome, prioridade, proxima_acao, proxima_acao_em, etapa").eq("prioridade", "alta").not("etapa", "in", "(fechado,perdido)").or(`proxima_acao_em.is.null,proxima_acao_em.lt.${agora}`).order("pontuacao", { ascending: false }).limit(15),
    supabase.from("clientes").select("id, nome, proxima_manutencao").lte("proxima_manutencao", somaDias(hoje, 15)).eq("ativo", true).order("proxima_manutencao").limit(15),
    supabase.from("atendimentos").select("id, inicio, contato_nome, empresa, clientes(nome)").in("status", ["aguardando", "agendado", "em_andamento"]).lt("inicio", agora).order("inicio").limit(15),
    supabase.from("leads").select("id, nome").not("etapa", "in", "(fechado,perdido)").order("pontuacao", { ascending: false }).limit(200),
    supabase.from("geracoes_ia").select("id, tipo, criado_em").order("criado_em", { ascending: false }).limit(10),
    sp.g && UUID.test(sp.g) ? supabase.from("geracoes_ia").select("tipo, resposta, modelo, criado_em").eq("id", sp.g).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Inteligência Artificial</h1>
          <p className="muted">Alertas automáticos calculados com os dados reais do CRM e, se configurada, a IA (Claude) para resumos e mensagens. A IA só recebe números agregados e dados públicos de empresas.</p>
        </div>
      </header>
      {sp.erro && <p className="alert">{sp.erro}</p>}

      <div className="grid-2">
        <section className="card"><h2>Orçamentos sem retorno há mais de 3 dias</h2>
          {orcs?.length ? <ul className="lista-simples">{orcs.map((o) => <li key={o.id}><Link href={`/admin/orcamentos/${o.id}`}>{o.numero} · {o.cliente_nome}</Link> <span className="muted small">· {brl(o.total)} · enviado {formatDate(o.enviado_em)}</span></li>)}</ul> : <p className="muted small">Nenhum.</p>}
        </section>
        <section className="card"><h2>Leads de alta prioridade sem próxima ação em dia</h2>
          {leads?.length ? <ul className="lista-simples">{leads.map((l) => <li key={l.id}><Link href={`/admin/leads/${l.id}`}>{l.nome}</Link> <span className="muted small">· {l.proxima_acao_em ? `ação vencida em ${formatDate(l.proxima_acao_em)}` : "sem próxima ação"}</span></li>)}</ul> : <p className="muted small">Nenhum.</p>}
        </section>
        <section className="card"><h2>Manutenção preventiva vencida ou nos próximos 15 dias</h2>
          {manut?.length ? <ul className="lista-simples">{manut.map((c) => <li key={c.id}><Link href={`/admin/clientes/${c.id}`}>{c.nome}</Link> <span className="muted small">· {formatDate(c.proxima_manutencao)}{c.proxima_manutencao! < hoje ? " (vencida)" : ""}</span></li>)}</ul> : <p className="muted small">Nenhuma.</p>}
        </section>
        <section className="card"><h2>Atendimentos em atraso</h2>
          {atras?.length ? <ul className="lista-simples">{(atras as unknown as { id: string; inicio: string; contato_nome: string | null; empresa: string | null; clientes: { nome: string } | null }[]).map((a) => <li key={a.id}><Link href={`/admin/servicos/${a.id}`}>{a.clientes?.nome || a.empresa || a.contato_nome || "Sem nome"}</Link> <span className="muted small">· {formatDateTime(a.inicio)}</span></li>)}</ul> : <p className="muted small">Nenhum.</p>}
        </section>
      </div>

      <section className="card mt">
        <h2>Assistente com IA</h2>
        {!cfg.ativa ? (
          <div className="warn">A IA ainda não está ativa. Para ativar, cadastre a variável <code>ANTHROPIC_API_KEY</code> no servidor (veja <Link className="link" href="/admin/configuracoes#integracoes">Configurações → Integrações</Link>). Os alertas acima funcionam sem ela.</div>
        ) : (
          <>
            <p className="muted small">Modelo: {cfg.modelo}. Cada geração é registrada no histórico abaixo. Revise sempre o texto antes de usar.</p>
            <div className="grid-2">
              <form action={gerar} className="form-mini"><input type="hidden" name="tipo" value="resumo" /><strong>Resumo do dia e do mês</strong><span className="muted small">Indicadores do painel e do relatório do mês.</span><button className="btn primary">Gerar resumo</button></form>
              <form action={gerar} className="form-mini"><input type="hidden" name="tipo" value="lead" /><strong>Mensagem de abordagem para um lead</strong>
                <select name="lead_id" required defaultValue="" aria-label="Lead"><option value="" disabled>Escolha o lead…</option>{(leadsOpc ?? []).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
                <button className="btn primary">Sugerir mensagem</button></form>
              <form action={gerar} className="form-mini full"><input type="hidden" name="tipo" value="pergunta" /><strong>Pergunte sobre os números do CRM</strong>
                <textarea name="pergunta" rows={2} maxLength={800} placeholder="Ex.: qual serviço mais vendeu este ano e como está a taxa de conversão?" required />
                <label className="inline small">Desde <input type="date" name="inicio" defaultValue={`${hoje.slice(0, 4)}-01-01`} max={hoje} /></label>
                <button className="btn primary">Perguntar</button></form>
            </div>
          </>
        )}
        {atual && (
          <div className="card mt">
            <p className="muted small">{formatDateTime(atual.criado_em)} · {atual.modelo}</p>
            <div style={{ whiteSpace: "pre-wrap" }}>{atual.resposta}</div>
          </div>
        )}
        {!!hist?.length && <p className="small muted mt">Histórico: {hist.map((h, i) => <span key={h.id}>{i > 0 && " · "}<Link className="link" href={`?g=${h.id}`}>{h.tipo} {formatDateTime(h.criado_em)}</Link></span>)}</p>}
      </section>
    </>
  );
}
