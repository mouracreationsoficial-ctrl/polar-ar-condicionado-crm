import type { Supa } from "@/lib/supabase/server";

export const PORTES: readonly (readonly [string, string])[] = [
  ["01", "Micro empresa"], ["03", "Empresa de pequeno porte"], ["05", "Demais"], ["00", "Não informado"],
];

export type FiltroProspeccao = {
  q?: string; segmento?: string; prioridade?: string; bairro?: string; porte?: string; cnae?: string; situacao?: string; sem_lead?: string;
};

const limpa = (s?: string) => (s ?? "").replace(/[%,()*\\"]/g, " ").trim();

/** Aplica os filtros da prospecção a uma consulta de empresas_rfb. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function filtrarEmpresas<Q>(q: Q, f: FiltroProspeccao): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r = q as any;
  const busca = limpa(f.q);
  if (busca) {
    const dig = busca.toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (/^[0-9A-Z]{8,14}$/.test(dig) && /\d{4}/.test(dig)) r = r.like("cnpj", `${dig}%`);
    else r = r.or(`razao_social.ilike.%${busca}%,nome_fantasia.ilike.%${busca}%`);
  }
  if (f.segmento && /^[a-z_]+$/.test(f.segmento)) r = r.eq("segmento", f.segmento);
  if (f.prioridade && ["alta", "media", "baixa"].includes(f.prioridade)) r = r.eq("prioridade", f.prioridade);
  const bairro = limpa(f.bairro);
  if (bairro) r = r.ilike("bairro", `%${bairro}%`);
  if (f.porte && /^\d{2}$/.test(f.porte)) r = r.eq("porte_codigo", f.porte);
  const cnae = (f.cnae ?? "").replace(/\D/g, "");
  if (cnae) r = r.like("cnae_principal", `${cnae}%`);
  if (f.situacao !== "todas") r = r.eq("situacao_codigo", "02");
  return r as Q;
}

export async function segmentos(supabase: Supa) {
  const { data } = await supabase.from("segmentos").select("codigo, nome").order("ordem");
  return data ?? [];
}
