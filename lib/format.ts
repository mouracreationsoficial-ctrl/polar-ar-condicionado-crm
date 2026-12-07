// Formatação no padrão brasileiro, fuso de Fortaleza.
import type { Resource } from "@/lib/resources";

export const TZ = "America/Fortaleza";
const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TZ });
const horaFmt = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: TZ });
const brlFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const brl = (v: unknown) => brlFmt.format(Number(v) || 0);
export const formatDateTime = (v: unknown) => (v ? dateTimeFmt.format(new Date(String(v))) : "—");
export const formatHora = (v: unknown) => (v ? horaFmt.format(new Date(String(v))) : "—");
const dateTzFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: TZ });
/** Data pura (AAAA-MM-DD) sem fuso; data-hora convertida para Fortaleza. */
export const formatDate = (v: unknown) => {
  if (!v) return "—";
  const s = String(v);
  return s.length > 10 ? dateTzFmt.format(new Date(s)) : dateFmt.format(new Date(`${s}T12:00:00Z`));
};

/** Data de hoje (AAAA-MM-DD) no fuso de Fortaleza. */
export function hojeISO(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

/** "AAAA-MM-DDTHH:MM" (hora local de Fortaleza, UTC-3 sem horário de verão) → ISO UTC. */
export function localParaISO(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → "AAAA-MM-DDTHH:MM" em Fortaleza (para inputs datetime-local). */
export function isoParaLocal(v: unknown) {
  if (!v) return "";
  const d = new Date(new Date(String(v)).getTime() - 3 * 3600_000);
  return d.toISOString().slice(0, 16);
}

export function formatCNPJ(c: unknown) {
  const s = String(c ?? "");
  return s.length === 14 ? `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}` : s || "—";
}

export function formatDocumento(c: unknown) {
  const s = String(c ?? "");
  if (s.length === 11) return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
  return formatCNPJ(s);
}

export function formatTelefone(t: unknown) {
  const s = String(t ?? "");
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(s);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : s || "—";
}

export function formatCell(resource: Resource, col: string, row: Record<string, unknown>): string {
  const v = row[col];
  const field = resource.fields.find((f) => f.name === col);
  if (field?.type === "relation") {
    const rel = row[`${col}__rel`] as Record<string, unknown> | null;
    return rel ? String(rel[field.relation!.label] ?? "") : "—";
  }
  if (v === null || v === undefined || v === "") return "—";
  if (field?.type === "select") return field.options?.find(([o]) => o === v)?.[1] ?? String(v);
  if (field?.type === "checkbox" || typeof v === "boolean") return v ? "Sim" : "Não";
  if (field?.type === "money") return brl(v);
  if (field?.type === "date") return formatDate(v);
  if (col === "criado_em" || col === "atualizado_em" || field?.type === "datetime") return formatDateTime(v);
  if (col === "whatsapp" || col === "telefone_e164") return formatTelefone(v);
  if (col === "documento") return formatDocumento(v);
  if (Array.isArray(v)) return v.join(", ");
  const s = String(v);
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}
