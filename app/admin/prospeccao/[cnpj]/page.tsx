import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { formatCNPJ, formatDate, formatDateTime } from "@/lib/format";
import { PRIORIDADES } from "@/lib/resources";
import { empresasParaLeads } from "../../crm-actions";

const ND = <span className="muted">Não disponível</span>;

export default async function Empresa({ params }: { params: Promise<{ cnpj: string }> }) {
  const { cnpj } = await params;
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj)) notFound();
  const { supabase } = await requireMembro();
  const { data: e } = await supabase.from("empresas_rfb").select("*, segmentos(nome)").eq("cnpj", cnpj).maybeSingle();
  if (!e) notFound();
  const codigos = [e.cnae_principal, ...(e.cnaes_secundarios ?? [])].filter(Boolean);
  const [{ data: cnaes }, { data: lead }] = await Promise.all([
    supabase.from("cnaes").select("codigo, descricao").in("codigo", codigos),
    supabase.from("leads").select("id, etapa").eq("cnpj", cnpj).maybeSingle(),
  ]);
  const desc = new Map((cnaes ?? []).map((c) => [c.codigo, c.descricao]));
  const endereco = [e.tipo_logradouro, e.logradouro, e.numero, e.complemento].filter(Boolean).join(" ");
  const linhas: [string, React.ReactNode][] = [
    ["CNPJ", <span key="c" className="mono">{formatCNPJ(e.cnpj)}</span>],
    ["Razão social", e.razao_social ?? ND],
    ["Nome fantasia", e.nome_fantasia ?? ND],
    ["Situação cadastral", `${e.situacao}${e.data_situacao ? ` desde ${formatDate(e.data_situacao)}` : ""}`],
    ["Estabelecimento", e.matriz ? "Matriz" : "Filial"],
    ["Data de abertura", e.data_abertura ? formatDate(e.data_abertura) : ND],
    ["CNAE principal", e.cnae_principal ? `${e.cnae_principal} · ${desc.get(e.cnae_principal) ?? "descrição não disponível"}` : ND],
    ["CNAEs secundários", e.cnaes_secundarios?.length ? <ul key="s" className="lista-simples">{e.cnaes_secundarios.map((c: string) => <li key={c}>{c} · {desc.get(c) ?? "descrição não disponível"}</li>)}</ul> : ND],
    ["Endereço", endereco || ND],
    ["Bairro", e.bairro ?? ND],
    ["CEP", e.cep ?? ND],
    ["Município / UF", `${e.municipio} / ${e.uf} (código RFB ${e.municipio_codigo})`],
    ["Telefone 1", e.telefone1 ?? ND],
    ["Telefone 2", e.telefone2 ?? ND],
    ["E-mail", e.email ?? ND],
    ["Porte", e.porte ?? ND],
    ["Natureza jurídica (código)", e.natureza_juridica ?? ND],
    ["Segmento (Polar)", (e.segmentos as { nome: string } | null)?.nome ?? "Outros"],
    ["Prioridade", `${PRIORIDADES.find(([v]) => v === e.prioridade)?.[1]} (${e.pontuacao} pontos)`],
    ["Fonte", e.fonte],
    ["Referência da base", e.referencia_rfb],
    ["Última atualização", formatDateTime(e.atualizado_rfb_em)],
  ];
  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow"><Link href="/admin/prospeccao">Prospecção de empresas</Link></p>
          <h1>{e.nome_fantasia || e.razao_social || formatCNPJ(e.cnpj)}</h1>
        </div>
        <div className="head-actions">
          {lead ? (
            <Link className="btn primary" href={`/admin/leads/${lead.id}`}>Abrir lead</Link>
          ) : (
            <form action={empresasParaLeads}>
              <input type="hidden" name="cnpj" value={e.cnpj} />
              <input type="hidden" name="__voltar" value={`/admin/prospeccao/${e.cnpj}`} />
              <button className="btn primary">Adicionar aos leads</button>
            </form>
          )}
        </div>
      </header>
      <section className="card table-wrap">
        <table className="responsiva">
          <tbody>
            {linhas.map(([k, v]) => (
              <tr key={k}><th scope="row" style={{ width: 240 }}>{k}</th><td data-label={k}>{v}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="muted small mt">Dados públicos da Receita Federal. Informações ausentes na base oficial aparecem como “Não disponível”. Antes de enviar mensagens, registre o consentimento do contato (LGPD e regras do WhatsApp).</p>
    </>
  );
}
