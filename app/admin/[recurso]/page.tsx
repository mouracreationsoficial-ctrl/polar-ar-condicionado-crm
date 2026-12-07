import Link from "next/link";
import { notFound } from "next/navigation";
import { pode, requireMembro } from "@/lib/auth";
import { formatCell } from "@/lib/format";
import Kanban, { type KanbanCard } from "@/components/Kanban";
import { Icon } from "@/components/Icon";
import { columnLabel, getResource, novoRotulo, type Resource } from "@/lib/resources";
import { moverQuadro } from "./actions";

const POR_PAGINA = 25;

export default async function ListaPage({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { recurso } = await params;
  const sp = await searchParams;
  const resource = getResource(recurso);
  if (!resource) notFound();
  const { supabase, papel } = await requireMembro();
  if (resource.papeis && !pode(papel, resource.papeis)) notFound();

  const quadro = Boolean(resource.board) && sp.vista !== "lista";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const busca = (sp.q ?? "").replace(/[%,()*\\]/g, " ").trim();

  const colunas = quadro ? [...resource.list, ...resource.board!.detail] : resource.list;
  const rels = [...new Set(colunas)]
    .map((c) => resource.fields.find((f) => f.name === c))
    .filter((f) => f?.type === "relation")
    .map((f) => `${f!.name}__rel:${f!.name}(${f!.relation!.label})`);

  let q = supabase
    .from(resource.table)
    .select(["*", ...rels].join(","), { count: "exact" })
    .order(resource.order.column, {
      ascending: resource.order.ascending,
      nullsFirst: false,
    })
    .range(
      quadro ? 0 : (pagina - 1) * POR_PAGINA,
      quadro ? 499 : pagina * POR_PAGINA - 1,
    );

  for (const f of resource.filters ?? []) {
    const val = sp[f];
    const field = resource.fields.find((x) => x.name === f);
    if (quadro && f === resource.board!.field) continue;
    if (val && field?.options?.some(([o]) => o === val)) q = q.eq(f, val);
  }
  if (busca)
    q = q.or(resource.search.map((c) => `${c}.ilike.%${busca}%`).join(","));

  const { data, count, error } = await q;
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...extra }))
      if (v !== undefined && v !== "") p.set(k, String(v));
    p.delete("ok");
    return `?${p.toString()}`;
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{resource.plural}</h1>
          <p className="muted">{total} registro(s)</p>
          {resource.intro && <p className="muted small">{resource.intro}</p>}
        </div>
        <div className="head-actions">
          <a href={`/api/exportar?recurso=${resource.slug}&formato=csv${busca ? `&q=${encodeURIComponent(busca)}` : ""}`} className="btn small">CSV</a>
          <a href={`/api/exportar?recurso=${resource.slug}&formato=xlsx${busca ? `&q=${encodeURIComponent(busca)}` : ""}`} className="btn small">Excel</a>
          {resource.slug === "leads" && <Link href="/admin/leads/importar" className="btn">Importar planilha</Link>}
          {resource.canCreate !== false && (
            <Link href={`/admin/${resource.slug}/novo`} className="btn primary">
              {novoRotulo(resource)}
            </Link>
          )}
        </div>
      </header>

      {sp.ok === "apagado" && <p className="notice">Registro apagado.</p>}
      {error && <p className="alert">Erro ao carregar: {error.message}</p>}

      {resource.board && (
        <nav className="vista" aria-label="Modo de visualização">
          <Link href={qs({ vista: "", pagina: "" })} aria-current={quadro ? "page" : undefined}>
            <Icon name="quadro" size={16} /> Quadro
          </Link>
          <Link href={qs({ vista: "lista" })} aria-current={quadro ? undefined : "page"}>
            <Icon name="lista" size={16} /> Lista
          </Link>
        </nav>
      )}

      <form className="toolbar" method="get">
        {!quadro && sp.vista && <input type="hidden" name="vista" value={sp.vista} />}
        <input
          name="q"
          placeholder="Pesquisar por nome, CNPJ, telefone…"
          defaultValue={sp.q ?? ""}
          aria-label="Pesquisar"
        />
        {(resource.filters ?? [])
          .filter((f) => !(quadro && f === resource.board!.field))
          .map((f) => {
          const field = resource.fields.find((x) => x.name === f)!;
          return (
            <select
              key={f}
              name={f}
              defaultValue={sp[f] ?? ""}
              aria-label={field.label}
            >
              <option value="">{field.label}: todos</option>
              {field.options?.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          );
        })}
        <button className="btn">Filtrar</button>
      </form>

      {quadro ? (
        <Kanban
          slug={resource.slug}
          columns={opcoesQuadro(resource)}
          cards={rows.map((r) => cartao(resource, r))}
          mover={moverQuadro}
        />
      ) : (
      <div className="card table-wrap">
        <table className="responsiva">
          <thead>
            <tr>
              {resource.list.map((c) => (
                <th key={c}>{columnLabel(resource, c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={resource.list.length} className="muted empty">
                  Nada por aqui ainda.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={String(row.id)}>
                {resource.list.map((c, i) => (
                  <td key={c} data-label={columnLabel(resource, c)}>
                    {i === 0 ? (
                      <Link href={`/admin/${resource.slug}/${row.id}`}>
                        {formatCell(resource, c, row)}
                      </Link>
                    ) : ["status", "etapa", "prioridade", "ativo", "pago"].includes(c) ? (
                      <span className={`badge b-${c}-${String(row[c])}`}>
                        {formatCell(resource, c, row)}
                      </span>
                    ) : (
                      formatCell(resource, c, row)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      )}

      {!quadro && paginas > 1 && (
        <nav className="pager">
          {pagina > 1 && (
            <Link href={qs({ pagina: pagina - 1 })}>← Anterior</Link>
          )}
          <span className="muted">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas && (
            <Link href={qs({ pagina: pagina + 1 })}>Próxima →</Link>
          )}
        </nav>
      )}
    </>
  );
}

function opcoesQuadro(resource: Resource) {
  const field = resource.fields.find((f) => f.name === resource.board!.field);
  return (field?.options ?? []).map(([value, label]) => ({ value, label }));
}

function cartao(resource: Resource, row: Record<string, unknown>): KanbanCard {
  const board = resource.board!;
  return {
    id: String(row.id),
    title: String(row[resource.titleField] ?? resource.singular),
    col: String(row[board.field] ?? ""),
    detail: board.detail
      .map((c) => formatCell(resource, c, row))
      .filter((t) => t && t !== "—"),
    valor: board.valor && row[board.valor] != null ? Number(row[board.valor]) || 0 : undefined,
  };
}
