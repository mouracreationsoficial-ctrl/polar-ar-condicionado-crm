import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { formatCNPJ, formatDate, formatDateTime } from "@/lib/format";
import { filtrarEmpresas, PORTES, segmentos, type FiltroProspeccao } from "@/lib/prospeccao";
import { PRIORIDADES } from "@/lib/resources";
import { empresasParaLeads } from "../crm-actions";
import { SelecionarTodos } from "@/components/SelecionarTodos";

const POR_PAGINA = 50;

export default async function Prospeccao({ searchParams }: { searchParams: Promise<FiltroProspeccao & { pagina?: string; erro?: string; criados?: string; existentes?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireMembro();
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  let q = supabase.from("empresas_rfb")
    .select("cnpj, razao_social, nome_fantasia, bairro, cnae_principal, porte, segmento, prioridade, pontuacao, telefone1, email, data_abertura, situacao, segmentos(nome)", { count: "exact" });
  q = filtrarEmpresas(q, sp);
  const { data, count, error } = await q.order("pontuacao", { ascending: false }).order("cnpj")
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);

  const lista = data ?? [];
  const [segs, { data: jaLeads }, { data: imps }, { count: totalBase }] = await Promise.all([
    segmentos(supabase),
    lista.length ? supabase.from("leads").select("id, cnpj").in("cnpj", lista.map((e) => e.cnpj)) : Promise.resolve({ data: [] as { id: string; cnpj: string }[] }),
    supabase.from("importacoes").select("referencia, status, importados, concluido_em, municipio_codigo, erro").order("iniciado_em", { ascending: false }).limit(1),
    supabase.from("empresas_rfb").select("cnpj", { count: "exact", head: true }),
  ]);
  const leadPorCnpj = new Map((jaLeads ?? []).map((l) => [l.cnpj, l.id]));
  const ultima = imps?.[0];
  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const params = new URLSearchParams();
  for (const k of ["q", "segmento", "prioridade", "bairro", "porte", "cnae", "situacao"] as const) if (sp[k]) params.set(k, sp[k]!);
  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
    return `?${p}`;
  };
  const voltar = `/admin/prospeccao?${params}`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Prospecção de empresas</h1>
          <p className="muted">
            Empresas ativas de Fortaleza-CE, da base oficial do CNPJ (Receita Federal). {total.toLocaleString("pt-BR")} no filtro, de {(totalBase ?? 0).toLocaleString("pt-BR")} importadas.
          </p>
        </div>
        <div className="head-actions">
          <a className="btn small" href={`/api/exportar?recurso=prospeccao&formato=csv&${params}`}>Exportar CSV</a>
          <a className="btn small" href={`/api/exportar?recurso=prospeccao&formato=xlsx&${params}`}>Exportar Excel</a>
        </div>
      </header>

      {sp.erro && <p className="alert">{sp.erro}</p>}
      {sp.criados && <p className="notice">{sp.criados} lead(s) criado(s). {Number(sp.existentes) > 0 && `${sp.existentes} já estavam nos leads e não foram duplicados.`}</p>}
      {error && <p className="alert">Erro ao carregar: {error.message}</p>}

      {ultima ? (
        <p className={ultima.status === "falhou" ? "alert" : "muted small"}>
          Última importação: base da Receita de {ultima.referencia} · código RFB do município {ultima.municipio_codigo} ·{" "}
          {ultima.status === "concluida" ? `${Number(ultima.importados).toLocaleString("pt-BR")} empresas em ${formatDateTime(ultima.concluido_em)}` : ultima.status === "falhou" ? `falhou: ${ultima.erro}` : "em andamento"}
        </p>
      ) : (
        <div className="warn">
          <strong>A base ainda não foi importada.</strong> Rode o importador oficial (<code>npm run importar:cnpj -- --baixar AAAA-MM</code>) num computador
          com acesso ao site da Receita. O passo a passo está em <Link className="link" href="/admin/configuracoes#integracoes">Configurações → Integrações</Link>.
        </div>
      )}

      <form method="get" className="card filtros">
        <input name="q" defaultValue={sp.q} placeholder="Nome ou CNPJ" aria-label="Nome ou CNPJ" />
        <select name="segmento" defaultValue={sp.segmento ?? ""} aria-label="Segmento">
          <option value="">Todos os segmentos</option>
          {segs.map((s) => <option key={s.codigo} value={s.codigo}>{s.nome}</option>)}
        </select>
        <select name="prioridade" defaultValue={sp.prioridade ?? ""} aria-label="Prioridade">
          <option value="">Todas as prioridades</option>
          {PRIORIDADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select name="porte" defaultValue={sp.porte ?? ""} aria-label="Porte">
          <option value="">Todos os portes</option>
          {PORTES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input name="bairro" defaultValue={sp.bairro} placeholder="Bairro" aria-label="Bairro" />
        <input name="cnae" defaultValue={sp.cnae} placeholder="CNAE (ex.: 8630)" inputMode="numeric" aria-label="CNAE" />
        <select name="situacao" defaultValue={sp.situacao ?? ""} aria-label="Situação">
          <option value="">Só ativas</option>
          <option value="todas">Incluir não confirmadas</option>
        </select>
        <button className="btn primary">Filtrar</button>
      </form>

      <form action={empresasParaLeads}>
        <input type="hidden" name="__voltar" value={voltar} />
        <div className="barra-acoes">
          <SelecionarTodos />
          <button className="btn primary">Adicionar selecionadas aos leads</button>
          <span className="muted small">Duplicados são ignorados automaticamente (CNPJ único).</span>
        </div>
        <div className="card table-wrap">
          <table className="responsiva">
            <thead>
              <tr>
                <th aria-label="Selecionar" />
                <th>Empresa</th><th>CNPJ</th><th>Segmento</th><th>Bairro</th><th>Porte</th><th>Prioridade</th><th>Contato</th><th>Abertura</th>
              </tr>
            </thead>
            <tbody>
              {!lista.length && <tr><td colSpan={9} className="muted empty">Nenhuma empresa encontrada com esses filtros.</td></tr>}
              {lista.map((e) => {
                const lead = leadPorCnpj.get(e.cnpj);
                return (
                  <tr key={e.cnpj}>
                    <td data-label="Selecionar">{lead ? <span className="badge">lead</span> : <input type="checkbox" name="cnpj" value={e.cnpj} aria-label={`Selecionar ${e.cnpj}`} />}</td>
                    <td data-label="Empresa">
                      <Link href={`/admin/prospeccao/${e.cnpj}`}>{e.nome_fantasia || e.razao_social || "Nome não disponível"}</Link>
                      {e.nome_fantasia && e.razao_social && <div className="muted small">{e.razao_social}</div>}
                      {lead && <div className="small"><Link className="link" href={`/admin/leads/${lead}`}>abrir lead</Link></div>}
                    </td>
                    <td data-label="CNPJ" className="mono">{formatCNPJ(e.cnpj)}</td>
                    <td data-label="Segmento">{(e.segmentos as unknown as { nome: string } | null)?.nome ?? "—"}</td>
                    <td data-label="Bairro">{e.bairro ?? "—"}</td>
                    <td data-label="Porte">{e.porte ?? "—"}</td>
                    <td data-label="Prioridade"><span className={`badge b-prioridade-${e.prioridade}`}>{PRIORIDADES.find(([v]) => v === e.prioridade)?.[1]}</span> <span className="muted small">{e.pontuacao}</span></td>
                    <td data-label="Contato" className="small">{e.telefone1 ?? <span className="muted">telefone não disponível</span>}<br />{e.email ?? <span className="muted">e-mail não disponível</span>}</td>
                    <td data-label="Abertura">{formatDate(e.data_abertura)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </form>

      {paginas > 1 && (
        <nav className="pager">
          {pagina > 1 && <Link href={qs({ pagina: pagina - 1 })}>← Anterior</Link>}
          <span className="muted">Página {pagina} de {paginas}</span>
          {pagina < paginas && <Link href={qs({ pagina: pagina + 1 })}>Próxima →</Link>}
        </nav>
      )}
    </>
  );
}
