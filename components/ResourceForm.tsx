import type { SupabaseClient } from "@supabase/supabase-js";
import type { Field, Resource } from "@/lib/resources";
import { isoParaLocal } from "@/lib/format";

type Row = Record<string, unknown>;

export async function loadRelationOptions(
  supabase: SupabaseClient,
  resource: Resource,
) {
  const out: Record<string, { id: string; label: string }[]> = {};
  for (const f of resource.fields) {
    if (f.type !== "relation" || !f.relation) continue;
    let q = supabase
      .from(f.relation.table)
      .select(`id, ${f.relation.label}`)
      .order(f.relation.label)
      .limit(500);
    for (const [k, v] of Object.entries(f.relation.filter ?? {}))
      q = q.eq(k, v as string);
    const { data } = await q;
    out[f.name] = ((data ?? []) as unknown as Row[]).map((r) => ({
      id: String(r.id),
      label: String(r[f.relation!.label] ?? ""),
    }));
  }
  return out;
}

const toLocalDatetime = (v: unknown) => isoParaLocal(v);

function FieldInput({
  field,
  value,
  options,
}: {
  field: Field;
  value: unknown;
  options?: { id: string; label: string }[];
}) {
  const common = {
    id: field.name,
    name: field.name,
    required: field.required,
    disabled: field.readonly,
  };
  const str = value === null || value === undefined ? "" : String(value);

  switch (field.type) {
    case "textarea":
      return <textarea {...common} defaultValue={str} rows={4} />;
    case "checkbox":
      return (
        <input
          type="checkbox"
          {...common}
          required={false}
          defaultChecked={value === true}
          className="check"
        />
      );
    case "number":
      return <input type="number" step="1" {...common} defaultValue={str} />;
    case "money":
      return (
        <input type="text" inputMode="decimal" {...common} defaultValue={str} />
      );
    case "date":
      return <input type="date" {...common} defaultValue={str.slice(0, 10)} />;
    case "datetime":
      return (
        <input
          type="datetime-local"
          {...common}
          defaultValue={toLocalDatetime(value)}
        />
      );
    case "email":
      return <input type="email" {...common} defaultValue={str} />;
    case "select":
      return (
        <select {...common} defaultValue={str || (field.options?.some(([o]) => o === "") ? "" : field.options?.[0]?.[0])}>
          {field.options?.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      );
    case "relation":
      return (
        <select {...common} defaultValue={str}>
          <option value="">— nenhum —</option>
          {options?.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      );
    default:
      return <input type="text" {...common} defaultValue={str} />;
  }
}

export function ResourceForm({
  resource,
  row,
  options,
  action,
  initial,
  voltar,
}: {
  voltar?: string;
  resource: Resource;
  row: Row | null;
  /** Valores iniciais de um registo novo (ex.: cliente vindo da ficha). */
  initial?: Row;
  options: Record<string, { id: string; label: string }[]>;
  action: (form: FormData) => Promise<void>;
}) {
  const editable = row
    ? resource.canEdit !== false
    : resource.canCreate !== false;
  const fields = row
    ? resource.fields
    : resource.fields.filter((f) => !f.readonly);
  return (
    <form action={action} className="card form">
      {voltar && <input type="hidden" name="__voltar" value={voltar} />}
      {fields.map((f) => (
        <div
          key={f.name}
          className={`field ${f.type === "checkbox" ? "field-check" : ""}`}
        >
          <label htmlFor={f.name}>
            {f.label}
            {f.required && <span className="req"> *</span>}
          </label>
          <FieldInput
            field={f}
            value={row ? row[f.name] : initial?.[f.name]}
            options={options[f.name]}
          />
          {f.help && <small className="muted">{f.help}</small>}
        </div>
      ))}
      {editable && (
        <div className="actions">
          <button type="submit" className="btn primary">
            {row
              ? "Salvar alterações"
              : `Salvar ${resource.singular.toLowerCase()}`}
          </button>
        </div>
      )}
    </form>
  );
}
