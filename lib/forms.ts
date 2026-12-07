import type { Field, Resource } from "@/lib/resources";
import { localParaISO } from "@/lib/format";

export class FormError extends Error {}

/** Aceita 1.234,56 e 1234.56. */
export function toNumber(raw: string): number | null {
  const s = raw.trim().replace(/^R\$\s*/, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

function valor(field: Field, raw: FormDataEntryValue | null, form: FormData): unknown {
  const text = typeof raw === "string" ? raw.trim() : "";
  switch (field.type) {
    case "checkbox":
      return form.get(field.name) === "on";
    case "number":
    case "money": {
      const n = toNumber(text);
      if (text && n === null) throw new FormError(`${field.label}: número inválido.`);
      if (n !== null && n < 0) throw new FormError(`${field.label}: não pode ser negativo.`);
      return field.type === "number" && n !== null ? Math.round(n) : n;
    }
    case "datetime": {
      if (!text) return null;
      const iso = localParaISO(text);
      if (!iso) throw new FormError(`${field.label}: data inválida.`);
      return iso;
    }
    case "date":
      if (text && !/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new FormError(`${field.label}: data inválida.`);
      return text || null;
    case "email":
      if (text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) throw new FormError(`${field.label}: e-mail inválido.`);
      return text.toLowerCase() || null;
    case "select":
      if (field.options && text && !field.options.some(([v]) => v === text))
        throw new FormError(`${field.label}: opção inválida.`);
      return text || null;
    default:
      return text || null;
  }
}

/** Converte o formulário em colunas, só para os campos declarados no recurso. */
export function readForm(resource: Resource, form: FormData) {
  const row: Record<string, unknown> = {};
  for (const field of resource.fields) {
    if (field.readonly) continue;
    let v = valor(field, form.get(field.name), form);
    if (v === null && field.emptyAs !== undefined) v = field.emptyAs;
    if (field.required && (v === null || v === "")) throw new FormError(`${field.label} é obrigatório.`);
    row[field.name] = v;
  }
  // Selects vazios com default no banco: não enviar null (exceto os que aceitam vazio).
  for (const field of resource.fields) {
    if (field.type === "select" && row[field.name] === null && !field.options?.some(([o]) => o === ""))
      delete row[field.name];
  }
  return row;
}

/** Mensagens do Postgres em português simples. */
export function dbError(message: string) {
  if (message.includes("clientes_documento_key")) return "Já existe um cliente com este CPF/CNPJ.";
  if (message.includes("clientes_whatsapp_unico")) return "Já existe um cliente com este WhatsApp.";
  if (message.includes("leads_cnpj_key")) return "Esta empresa já está nos leads.";
  if (message.includes("leads_whatsapp_unico")) return "Já existe um lead com este WhatsApp.";
  if (message.includes("duplicate key")) return "Já existe um registro com este valor.";
  if (message.includes("row-level security") || message.includes("sem_permissao")) return "Sem permissão para esta operação.";
  if (message.includes("interacao_tem_dono")) return "Indique um lead ou um cliente.";
  if (message.includes("pago_tem_data")) return "Informe a data de pagamento.";
  if (message.includes("atendimento_agendado_tem_data")) return "Informe a data e o horário do atendimento agendado.";
  if (message.includes("msg_tem_conteudo")) return "Informe o texto ou o modelo aprovado da mensagem.";
  if (message.includes("mensagens_programadas_telefone_check")) return "WhatsApp inválido. Use DDD + número.";
  if (message.includes("respostas_rapidas_atalho_check")) return "Atalho inválido. Ex.: /orcamento";
  if (message.includes("itens_invalidos")) return message.replace(/^.*itens_invalidos:\s*/, "Itens do orçamento: ");
  if (message.includes("desconto_maior")) return "O desconto é maior que o valor do orçamento.";
  if (message.includes("validade_apos_emissao")) return "A validade deve ser igual ou posterior à data de emissão.";
  if (message.includes("violates check constraint")) return "Algum valor está fora do permitido.";
  if (message.includes("violates foreign key")) return "Este registro está ligado a outro que não existe ou ainda o usa.";
  return message;
}
