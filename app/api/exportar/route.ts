import { NextResponse, type NextRequest } from "next/server";
import { pode, requireMembro } from "@/lib/auth";
import { formatCell, hojeISO } from "@/lib/format";
import { gerarCSV, gerarXLSX } from "@/lib/planilha";
import { filtrarEmpresas } from "@/lib/prospeccao";
import { columnLabel, getResource } from "@/lib/resources";

const LIMITE = 50000;
const PAGINA = 1000;

// Exporta listas para CSV ou Excel, respeitando o RLS de quem pede.
export async function GET(req: NextRequest) {
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const formato = sp.formato === "xlsx" ? "xlsx" : "csv";
  const { supabase, papel } = await requireMembro();

  let cab: string[] = [];
  let linhas: unknown[][] = [];
  let nome = sp.recurso ?? "exportacao";

  if (sp.recurso === "prospeccao") {
    const cols = ["cnpj", "razao_social", "nome_fantasia", "situacao", "data_abertura", "cnae_principal", "cnaes_secundarios",
      "tipo_logradouro", "logradouro", "numero", "complemento", "bairro", "cep", "municipio", "uf", "telefone1", "telefone2",
      "email", "porte", "segmento", "prioridade", "pontuacao", "fonte", "referencia_rfb", "atualizado_rfb_em"];
    cab = ["CNPJ", "Razão social", "Nome fantasia", "Situação", "Data de abertura", "CNAE principal", "CNAEs secundários",
      "Tipo logradouro", "Logradouro", "Número", "Complemento", "Bairro", "CEP", "Município", "UF", "Telefone 1", "Telefone 2",
      "E-mail", "Porte", "Segmento", "Prioridade", "Pontuação", "Fonte", "Referência RFB", "Atualizado em"];
    for (let ini = 0; ini < LIMITE; ini += PAGINA) {
      const q = filtrarEmpresas(supabase.from("empresas_rfb").select(cols.join(",")), sp);
      const { data, error } = await q.order("pontuacao", { ascending: false }).order("cnpj").range(ini, ini + PAGINA - 1);
      if (error) return NextResponse.json({ erro: error.message }, { status: 400 });
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      linhas.push(...rows.map((r) => cols.map((c) => (Array.isArray(r[c]) ? (r[c] as string[]).join(",") : r[c] ?? "Não disponível"))));
      if (rows.length < PAGINA) break;
    }
  } else if (sp.recurso === "orcamentos") {
    const cols = ["numero", "cliente_nome", "cliente_documento", "cliente_telefone", "cliente_email", "data_emissao", "validade",
      "subtotal_itens", "mao_de_obra", "deslocamento", "desconto", "total", "status", "enviado_em", "enviado_whatsapp_em", "respondido_em", "motivo_rejeicao"];
    cab = ["Número", "Cliente", "CPF/CNPJ", "Telefone", "E-mail", "Emissão", "Validade", "Itens (R$)", "Mão de obra (R$)", "Deslocamento (R$)",
      "Desconto (R$)", "Total (R$)", "Status", "Enviado em", "Enviado por WhatsApp em", "Respondido em", "Motivo da rejeição"];
    for (let ini = 0; ini < LIMITE; ini += PAGINA) {
      const { data, error } = await supabase.from("orcamentos").select(cols.join(",")).order("criado_em", { ascending: false }).range(ini, ini + PAGINA - 1);
      if (error) return NextResponse.json({ erro: error.message }, { status: 400 });
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      linhas.push(...rows.map((r) => cols.map((c) => r[c] ?? "")));
      if (rows.length < PAGINA) break;
    }
  } else {
    const r = getResource(sp.recurso ?? "");
    if (!r || (r.papeis && !pode(papel, r.papeis))) return NextResponse.json({ erro: "Recurso inválido" }, { status: 404 });
    nome = r.slug;
    const campos = r.fields.map((f) => f.name);
    cab = campos.map((c) => columnLabel(r, c));
    const rels = r.fields.filter((f) => f.type === "relation").map((f) => `${f.name}__rel:${f.name}(${f.relation!.label})`);
    const busca = (sp.q ?? "").replace(/[%,()*\\]/g, " ").trim();
    for (let ini = 0; ini < LIMITE; ini += PAGINA) {
      let q = supabase.from(r.table).select(["*", ...rels].join(","));
      if (busca) q = q.or(r.search.map((c) => `${c}.ilike.%${busca}%`).join(","));
      for (const f of r.filters ?? []) if (sp[f]) q = q.eq(f, sp[f]);
      const { data, error } = await q.order(r.order.column, { ascending: r.order.ascending }).range(ini, ini + PAGINA - 1);
      if (error) return NextResponse.json({ erro: error.message }, { status: 400 });
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      linhas.push(...rows.map((row) => campos.map((c) => { const v = formatCell(r, c, row); return v === "—" ? "" : v; })));
      if (rows.length < PAGINA) break;
    }
  }

  const arquivo = `polar-${nome}-${hojeISO()}.${formato}`;
  if (formato === "xlsx") {
    const buf = await gerarXLSX(nome, cab, linhas);
    return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${arquivo}"` } });
  }
  linhas = linhas.map((l) => l);
  return new NextResponse(gerarCSV(cab, linhas), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${arquivo}"` } });
}
