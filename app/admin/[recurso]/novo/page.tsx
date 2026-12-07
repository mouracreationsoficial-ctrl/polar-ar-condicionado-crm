import Link from "next/link";
import { notFound } from "next/navigation";
import { ResourceForm, loadRelationOptions } from "@/components/ResourceForm";
import { pode, requireMembro } from "@/lib/auth";
import { getResource, novoRotulo } from "@/lib/resources";
import { UUID } from "@/lib/validar";
import { salvar } from "../actions";

export default async function NovoPage({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { recurso } = await params;
  const sp = await searchParams;
  const resource = getResource(recurso);
  if (!resource || resource.canCreate === false) notFound();
  const { supabase, papel } = await requireMembro();
  if (resource.papeis && !pode(papel, resource.papeis)) notFound();
  const options = await loadRelationOptions(supabase, resource);

  // Pré-preenche ligações e campos simples vindos de outras telas (ex.: ?cliente_id=…&inicio=…).
  const inicial: Record<string, unknown> = { ativo: true, pago: true };
  for (const f of resource.fields) {
    const v = sp[f.name];
    if (!v) continue;
    if (f.type === "relation") { if (UUID.test(v)) inicial[f.name] = v; }
    else if (f.type === "datetime" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) inicial[f.name] = new Date(`${v}:00-03:00`).toISOString();
    else if (f.type === "select" && f.options?.some(([o]) => o === v)) inicial[f.name] = v;
    else if (f.type === "text" || f.type === "date") inicial[f.name] = v.slice(0, 200);
  }
  if (resource.slug === "clientes") inicial.cidade = "Fortaleza";
  if (resource.slug === "clientes") inicial.uf = "CE";

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow"><Link href={`/admin/${resource.slug}`}>{resource.plural}</Link></p>
          <h1>{novoRotulo(resource)}</h1>
        </div>
      </header>
      {sp.erro && <p className="alert">{sp.erro}</p>}
      <ResourceForm resource={resource} row={null} initial={inicial} options={options} action={salvar.bind(null, resource.slug, null)} />
    </>
  );
}
