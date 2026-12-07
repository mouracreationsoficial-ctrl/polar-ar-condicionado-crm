"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { lerPlanilha } from "@/lib/planilha";
import { cnpjValido, telefoneE164 } from "@/lib/validar";

const MAX_LINHAS = 2000;
const MAX_BYTES = 5 * 1024 * 1024;

function erro(msg: string): never {
  redirect(`/admin/leads/importar?erro=${encodeURIComponent(msg)}`);
}

/** Importação em massa de leads (CSV/XLSX), sem duplicar por CNPJ, WhatsApp ou e-mail. */
export async function importarLeads(form: FormData) {
  const file = form.get("arquivo");
  if (!(file instanceof File) || file.size === 0) erro("Escolha um arquivo CSV ou XLSX.");
  if (file.size > MAX_BYTES) erro("O arquivo passa de 5 MB.");
  if (!/\.(csv|xlsx)$/i.test(file.name)) erro("Use um arquivo .csv ou .xlsx.");
  const consentimento = form.get("consentimento") === "on";

  let linhas: Record<string, string>[];
  try {
    linhas = await lerPlanilha(file);
  } catch {
    erro("Não foi possível ler o arquivo. Confira o formato.");
  }
  if (!linhas.length) erro("O arquivo não tem linhas de dados.");
  if (linhas.length > MAX_LINHAS) erro(`No máximo ${MAX_LINHAS} linhas por importação.`);
  if (!("nome" in linhas[0]) && !("empresa" in linhas[0])) erro("A primeira linha precisa ter a coluna nome (ou empresa).");

  const { supabase } = await requireMembro();
  const problemas: string[] = [];
  const novos: Record<string, unknown>[] = [];
  const vistos = new Set<string>();

  linhas.forEach((l, i) => {
    const n = i + 2;
    const nome = l.nome || l.empresa || l.razao_social || l.nome_fantasia;
    if (!nome) { problemas.push(`linha ${n}: sem nome`); return; }
    const cnpjBruto = (l.cnpj ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (cnpjBruto && !cnpjValido(cnpjBruto)) { problemas.push(`linha ${n}: CNPJ inválido`); return; }
    const whats = telefoneE164(l.whatsapp || l.celular || l.telefone);
    const email = (l.email || l.e_mail || "").toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { problemas.push(`linha ${n}: e-mail inválido`); return; }
    const chaves = [cnpjBruto && `c:${cnpjBruto}`, whats && `w:${whats}`, email && `e:${email}`].filter(Boolean) as string[];
    if (chaves.some((k) => vistos.has(k))) { problemas.push(`linha ${n}: repetida no arquivo`); return; }
    chaves.forEach((k) => vistos.add(k));
    novos.push({
      nome: nome.slice(0, 200), cnpj: cnpjBruto || null, contato_nome: l.contato || l.responsavel || null,
      telefone: l.telefone || null, whatsapp: whats, email, bairro: l.bairro || null, notas: l.notas || l.observacoes || null,
      origem: `Importação ${file.name}`.slice(0, 120), etapa: "novo", consentimento_whatsapp: consentimento,
    });
  });

  // Deduplicação contra o que já está no CRM.
  const cnpjs = novos.map((r) => r.cnpj).filter(Boolean) as string[];
  const whats = novos.map((r) => r.whatsapp).filter(Boolean) as string[];
  const emails = novos.map((r) => r.email).filter(Boolean) as string[];
  const [a, b, c] = await Promise.all([
    cnpjs.length ? supabase.from("leads").select("cnpj").in("cnpj", cnpjs) : Promise.resolve({ data: [] }),
    whats.length ? supabase.from("leads").select("whatsapp").in("whatsapp", whats) : Promise.resolve({ data: [] }),
    emails.length ? supabase.from("leads").select("email").in("email", emails) : Promise.resolve({ data: [] }),
  ]);
  const existe = new Set([
    ...((a.data ?? []) as { cnpj: string }[]).map((x) => `c:${x.cnpj}`),
    ...((b.data ?? []) as { whatsapp: string }[]).map((x) => `w:${x.whatsapp}`),
    ...((c.data ?? []) as { email: string }[]).map((x) => `e:${x.email}`),
  ]);
  const inserir = novos.filter((r) => ![r.cnpj && `c:${r.cnpj}`, r.whatsapp && `w:${r.whatsapp}`, r.email && `e:${r.email}`].some((k) => k && existe.has(k as string)));
  const duplicados = novos.length - inserir.length;

  let criados = 0;
  for (let i = 0; i < inserir.length; i += 200) {
    const { data, error } = await supabase.from("leads").insert(inserir.slice(i, i + 200)).select("id");
    if (error) erro(`Falha ao gravar: ${error.message}`);
    criados += data.length;
  }
  revalidatePath("/admin/leads");
  const resumo = new URLSearchParams({ criados: String(criados), duplicados: String(duplicados), problemas: problemas.slice(0, 20).join(" | ") });
  redirect(`/admin/leads/importar?${resumo}`);
}
