import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { brl, formatDate, hojeISO } from "@/lib/format";
import { STATUS_ORCAMENTO } from "@/lib/resources";

const POR_PAGINA = 50;

export default async function Orcamentos({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireMembro();
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const status = STATUS_ORCAMENTO.some(([v]) => v === sp.status) ? sp.status! : "";
  const busca = (sp.q ?? "").trim().replace(/[%,()]/g, " ").slice(0, 80);

  let q = supabase.from("orcamentos").select("id, numero, cliente_nome, cliente_telefone, data_emissao, validade, total, status, enviado_whatsapp_em", { count: "exact" });
  if (status) q = q.eq("status", status);
  if (busca) q = q.or(`numero.ilike.%${busca}%,cliente_nome.ilike.%${busca}%`);
  const { data, count, error } = await q.order("criado_em", { ascending: false }).range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);

  const { data: resumo } = await supabase.from("orcamentos").select("status, total");
  const soma = (s: string) => (resumo ?? []).filter((o) => o.status === s);
  const hoje = hojeISO();
  const paginas = Math.max(1, Math.ceil((count ?? 0) / POR_PAGINA));
  const qs = (p: number) => `?${new URLSearchParams({ ...(status ? { status } : {}), ...(busca ? { q: busca } : {}), pagina: String(p) })}`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Orçamentos</h1>
          <p className="muted">Numeração sequencial automática (POLAR-ANO-NNNN), PDF com a marca da Polar e envio pelo WhatsApp oficial.</p>
        </div>
        <div className="head-actions">
          <a className="btn small" href={`/api/exportar?recurso=orcamentos&formato=csv`}>Exportar CSV</a>
          <a className="btn small" href={`/api/exportar?recurso=orcamentos&formato=xlsx`}>Exportar Excel</a>
          <Link className="btn primary" href="/admin/orcamentos/novo">Novo orçamento</Link>
        </div>
      </header>
      {error && <p className="alert">Erro ao carregar: {error.message}</p>}

      <section className="stats">
        {(["enviado", "aprovado", "rascunho", "rejeitado"] as const).map((s) => (
          <Link key={s} href={`?status=${s}`} className="card stat">
            <span className="stat-label">{STATUS_ORCAMENTO.find(([v]) => v === s)?.[1]}</span>
            <span className="stat-value">{soma(s).length}</span>
            <span className="muted small">{brl(soma(s).reduce((t, o) => t + Number(o.total), 0))}</span>
          </Link>
        ))}
      </section>

      <form method="get" className="card filtros">
        <input name="q" defaultValue={busca} placeholder="Número ou cliente" aria-label="Número ou cliente" />
        <select name="status" defaultValue={status} aria-label="Status">
          <option value="">Todos os status</option>
          {STATUS_ORCAMENTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn primary">Filtrar</button>
      </form>

      <div className="card table-wrap">
        <table className="responsiva">
          <thead><tr><th>Número</th><th>Cliente</th><th>Emissão</th><th>Validade</th><th>Total</th><th>Status</th><th>WhatsApp</th></tr></thead>
          <tbody>
            {!data?.length && <tr><td colSpan={7} className="muted empty">Nenhum orçamento encontrado.</td></tr>}
            {(data ?? []).map((o) => (
              <tr key={o.id}>
                <td data-label="Número" className="mono"><Link href={`/admin/orcamentos/${o.id}`}>{o.numero}</Link></td>
                <td data-label="Cliente">{o.cliente_nome}</td>
                <td data-label="Emissão">{formatDate(o.data_emissao)}</td>
                <td data-label="Validade">{formatDate(o.validade)}{o.status === "enviado" && o.validade < hoje && <span className="badge b-status-expirado"> vencido</span>}</td>
                <td data-label="Total">{brl(o.total)}</td>
                <td data-label="Status"><span className={`badge b-status-${o.status}`}>{STATUS_ORCAMENTO.find(([v]) => v === o.status)?.[1]}</span></td>
                <td data-label="WhatsApp" className="small">{o.enviado_whatsapp_em ? formatDate(o.enviado_whatsapp_em) : <span className="muted">não enviado</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <nav className="pager">
          {pagina > 1 && <Link href={qs(pagina - 1)}>← Anterior</Link>}
          <span className="muted">Página {pagina} de {paginas}</span>
          {pagina < paginas && <Link href={qs(pagina + 1)}>Próxima →</Link>}
        </nav>
      )}
    </>
  );
}
