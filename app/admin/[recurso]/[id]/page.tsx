import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ConfirmButton";
import FichaCliente from "@/components/FichaCliente";
import { PainelContato } from "@/components/PainelContato";
import { ResourceForm, loadRelationOptions } from "@/components/ResourceForm";
import { pode, requireMembro } from "@/lib/auth";
import { formatCNPJ, formatDateTime } from "@/lib/format";
import { getResource } from "@/lib/resources";
import { UUID } from "@/lib/validar";
import { converterLead } from "../../crm-actions";
import { apagar, salvar } from "../actions";

const OK: Record<string, string> = {
  "1": "Salvo.",
  convertido: "Lead convertido em cliente.",
  contato: "Contato registrado no histórico.",
};

export default async function EditarPage({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string; id: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { recurso, id } = await params;
  const { erro, ok } = await searchParams;
  const resource = getResource(recurso);
  if (!resource || !UUID.test(id)) notFound();
  const { supabase, papel } = await requireMembro();
  if (resource.papeis && !pode(papel, resource.papeis)) notFound();

  const { data: row } = await supabase
    .from(resource.table)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!row) notFound();

  const options = await loadRelationOptions(supabase, resource);
  const titulo = String(row[resource.titleField] ?? resource.singular);
  const tel = (row.whatsapp ?? null) as string | null;

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <Link href={`/admin/${resource.slug}`}>{resource.plural}</Link>
          </p>
          <h1>{titulo.length > 70 ? `${titulo.slice(0, 67)}…` : titulo}</h1>
          <p className="muted small">
            Criado em {formatDateTime(row.criado_em)}
            {row.atualizado_em &&
              ` · atualizado em ${formatDateTime(row.atualizado_em)}`}
            {row.cnpj && (
              <>
                {" "}
                · CNPJ{" "}
                <Link className="link" href={`/admin/prospeccao/${row.cnpj}`}>
                  {formatCNPJ(row.cnpj)}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="head-actions">
          {tel && (
            <Link href={`/admin/whatsapp/${tel}`} className="btn">
              WhatsApp
            </Link>
          )}
          {(resource.slug === "leads" || resource.slug === "clientes") && (
            <Link
              href={`/admin/orcamentos/novo?${resource.slug === "leads" ? "lead_id" : "cliente_id"}=${id}`}
              className="btn"
            >
              Novo orçamento
            </Link>
          )}
          {resource.slug === "servicos" && (
            <Link
              href={`/admin/orcamentos/novo?atendimento_id=${id}${row.cliente_id ? `&cliente_id=${row.cliente_id}` : ""}`}
              className="btn"
            >
              Gerar orçamento
            </Link>
          )}
          {resource.slug === "leads" && !row.cliente_id && (
            <form action={converterLead.bind(null, id)}>
              <button className="btn primary">Converter em cliente</button>
            </form>
          )}
          {resource.slug === "leads" && row.cliente_id && (
            <Link href={`/admin/clientes/${row.cliente_id}`} className="btn">
              Ver cliente
            </Link>
          )}
          {resource.canDelete !== false && (
            <form action={apagar.bind(null, resource.slug, id)}>
              <ConfirmButton
                message="Apagar este registro? Isto não pode ser desfeito."
                className="btn danger"
              >
                Apagar
              </ConfirmButton>
            </form>
          )}
        </div>
      </header>

      {ok && OK[ok] && <p className="notice">{OK[ok]}</p>}
      {erro && <p className="alert">{erro}</p>}

      {resource.slug === "clientes" && (
        <FichaCliente supabase={supabase} cliente={row} />
      )}
      {(resource.slug === "leads" || resource.slug === "clientes") && (
        <PainelContato
          supabase={supabase}
          alvo={resource.slug === "leads" ? "lead" : "cliente"}
          id={id}
        />
      )}

      <ResourceForm
        resource={resource}
        row={row}
        options={options}
        action={salvar.bind(null, resource.slug, id)}
      />
    </>
  );
}
