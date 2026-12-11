// Telas de cadastro genéricas do Polar CRM.
// Cada recurso = uma tabela do Supabase + campos do formulário + colunas da lista.
import type { Papel } from "@/lib/auth";

export type Option = readonly [value: string, label: string];

export type Field = {
  name: string;
  label: string;
  type:
    | "text"
    | "email"
    | "textarea"
    | "number"
    | "money"
    | "date"
    | "datetime"
    | "select"
    | "checkbox"
    | "relation";
  required?: boolean;
  options?: readonly Option[];
  relation?: {
    table: string;
    label: string;
    filter?: Record<string, string | boolean>;
  };
  readonly?: boolean;
  help?: string;
  emptyAs?: unknown;
};

export type Resource = {
  slug: string;
  table: string;
  singular: string;
  plural: string;
  /** Gênero gramatical, para "Novo"/"Nova". */
  feminino?: boolean;
  titleField: string;
  fields: Field[];
  list: string[];
  search: string[];
  filters?: string[];
  order: { column: string; ascending: boolean };
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  /** Quem pode ver (admin vê tudo). Ausente = toda a equipe. */
  papeis?: Papel[];
  board?: { field: string; detail: string[]; valor?: string };
  intro?: string;
};

export const ETAPAS_LEAD: readonly Option[] = [
  ["novo", "Novo lead"],
  ["identificada", "Empresa identificada"],
  ["primeiro_contato", "Primeiro contato"],
  ["negociacao", "Em negociação"],
  ["visita_agendada", "Visita técnica agendada"],
  ["orcamento_enviado", "Orçamento enviado"],
  ["aguardando_aprovacao", "Aguardando aprovação"],
  ["fechado", "Cliente fechado"],
  ["perdido", "Perdido"],
];

export const PRIORIDADES: readonly Option[] = [
  ["alta", "Alta"],
  ["media", "Média"],
  ["baixa", "Baixa"],
];

export const TIPOS_ATENDIMENTO: readonly Option[] = [
  ["instalacao", "Instalação"],
  ["manutencao_preventiva", "Manutenção preventiva"],
  ["manutencao_corretiva", "Manutenção corretiva"],
  ["higienizacao", "Higienização"],
  ["reparo", "Reparo"],
  ["visita_tecnica", "Visita técnica"],
  ["troca_equipamento", "Troca de equipamentos"],
  ["outros", "Outros"],
];

export const STATUS_ATENDIMENTO: readonly Option[] = [
  ["aguardando", "Aguardando atendimento"],
  ["agendado", "Agendado"],
  ["em_andamento", "Em andamento"],
  ["aguardando_orcamento", "Aguardando orçamento"],
  ["finalizado", "Finalizado"],
  ["cancelado", "Cancelado"],
];

export const PRIORIDADE_ATENDIMENTO: readonly Option[] = [
  ["baixa", "Baixa"],
  ["media", "Média"],
  ["alta", "Alta"],
  ["urgente", "Urgente"],
];

export const FORMAS_PAGAMENTO: readonly Option[] = [
  ["pix", "PIX"],
  ["dinheiro", "Dinheiro"],
  ["cartao_credito", "Cartão de crédito"],
  ["cartao_debito", "Cartão de débito"],
  ["transferencia", "Transferência"],
  ["boleto", "Boleto"],
];

export const STATUS_ORCAMENTO: readonly Option[] = [
  ["rascunho", "Rascunho"],
  ["enviado", "Enviado"],
  ["aprovado", "Aprovado"],
  ["rejeitado", "Rejeitado"],
  ["expirado", "Expirado"],
];

export const TIPOS_MSG: readonly Option[] = [
  ["acompanhamento", "Acompanhamento"],
  ["retorno_orcamento", "Retorno de orçamento"],
  ["lembrete_manutencao", "Lembrete de manutenção"],
  ["confirmacao_visita", "Confirmação de visita"],
  ["lembrete_agendamento", "Lembrete de agendamento"],
  ["pos_servico", "Pós-serviço"],
  ["manutencao_preventiva", "Manutenção preventiva"],
  ["outro", "Outro"],
];

export const STATUS_MSG: readonly Option[] = [
  ["agendada", "Agendada"],
  ["enviando", "Enviando"],
  ["enviada", "Enviada"],
  ["falhou", "Falhou"],
  ["cancelada", "Cancelada"],
];

const CLIENTE = { table: "clientes", label: "nome" };
const TECNICO = { table: "tecnicos", label: "nome", filter: { ativo: true } };

export const RESOURCES: Resource[] = [
  {
    slug: "clientes",
    table: "clientes",
    singular: "Cliente",
    plural: "Clientes",
    titleField: "nome",
    fields: [
      { name: "nome", label: "Nome", type: "text", required: true },
      {
        name: "tipo_pessoa",
        label: "Tipo",
        type: "select",
        options: [
          ["pj", "Pessoa jurídica"],
          ["pf", "Pessoa física"],
        ],
      },
      {
        name: "documento",
        label: "CPF ou CNPJ",
        type: "text",
        help: "Só números ou com pontuação. Não pode repetir.",
      },
      { name: "empresa", label: "Empresa", type: "text" },
      { name: "telefone", label: "Telefone", type: "text" },
      {
        name: "whatsapp",
        label: "WhatsApp",
        type: "text",
        help: "Com DDD. Ex.: (85) 98765-4091",
      },
      { name: "email", label: "E-mail", type: "email" },
      { name: "endereco", label: "Endereço", type: "text" },
      { name: "bairro", label: "Bairro", type: "text" },
      { name: "cidade", label: "Cidade", type: "text" },
      { name: "uf", label: "UF", type: "text" },
      { name: "cep", label: "CEP", type: "text" },
      {
        name: "periodicidade_manutencao_meses",
        label: "Manutenção preventiva a cada (meses)",
        type: "number",
      },
      { name: "ultima_manutencao", label: "Última manutenção", type: "date" },
      {
        name: "proxima_manutencao",
        label: "Próxima manutenção",
        type: "date",
        readonly: true,
        help: "Calculada pela última manutenção + periodicidade.",
      },
      {
        name: "consentimento_whatsapp",
        label: "Autorizou receber mensagens no WhatsApp",
        type: "checkbox",
      },
      {
        name: "opt_out_whatsapp",
        label: "Pediu para não receber mensagens",
        type: "checkbox",
      },
      { name: "ativo", label: "Cliente ativo", type: "checkbox" },
      { name: "origem", label: "Origem", type: "text" },
      { name: "observacoes", label: "Observações internas", type: "textarea" },
    ],
    list: [
      "nome",
      "documento",
      "whatsapp",
      "bairro",
      "proxima_manutencao",
      "ativo",
    ],
    search: ["nome", "empresa", "email", "documento", "telefone"],
    filters: ["tipo_pessoa"],
    order: { column: "criado_em", ascending: false },
  },
  {
    slug: "leads",
    table: "leads",
    singular: "Lead",
    plural: "Leads",
    titleField: "nome",
    intro:
      "Funil comercial. Arraste os cartões entre as etapas ou use o seletor do cartão.",
    fields: [
      { name: "nome", label: "Empresa / nome", type: "text", required: true },
      {
        name: "cnpj",
        label: "CNPJ",
        type: "text",
        readonly: true,
        help: "Preenchido quando o lead vem da base da Receita.",
      },
      { name: "contato_nome", label: "Pessoa de contato", type: "text" },
      { name: "telefone", label: "Telefone", type: "text" },
      { name: "whatsapp", label: "WhatsApp", type: "text" },
      { name: "email", label: "E-mail", type: "email" },
      { name: "bairro", label: "Bairro", type: "text" },
      {
        name: "segmento",
        label: "Segmento",
        type: "relation",
        relation: { table: "segmentos", label: "nome" },
      },
      { name: "etapa", label: "Etapa", type: "select", options: ETAPAS_LEAD },
      {
        name: "prioridade",
        label: "Prioridade (calculada)",
        type: "select",
        options: PRIORIDADES,
        readonly: true,
      },
      { name: "pontuacao", label: "Pontuação", type: "number", readonly: true },
      {
        name: "prioridade_manual",
        label: "Fixar prioridade manualmente",
        type: "select",
        options: [["", "Automática"], ...PRIORIDADES],
      },
      { name: "proxima_acao", label: "Próxima ação comercial", type: "text" },
      {
        name: "proxima_acao_em",
        label: "Data da próxima ação",
        type: "datetime",
      },
      { name: "valor_estimado", label: "Valor estimado", type: "money" },
      { name: "origem", label: "Origem", type: "text", emptyAs: "manual" },
      { name: "motivo_perda", label: "Motivo da perda", type: "text" },
      {
        name: "consentimento_whatsapp",
        label: "Autorizou contato por WhatsApp",
        type: "checkbox",
      },
      {
        name: "opt_out_whatsapp",
        label: "Pediu para não receber mensagens",
        type: "checkbox",
      },
      { name: "notas", label: "Notas", type: "textarea" },
    ],
    list: [
      "nome",
      "etapa",
      "prioridade",
      "segmento",
      "proxima_acao_em",
      "bairro",
    ],
    search: ["nome", "contato_nome", "email", "cnpj", "telefone"],
    filters: ["etapa", "prioridade"],
    order: { column: "pontuacao", ascending: false },
    board: {
      field: "etapa",
      detail: ["prioridade", "segmento", "proxima_acao"],
      valor: "valor_estimado",
    },
  },
  {
    slug: "servicos",
    table: "atendimentos",
    singular: "Atendimento",
    plural: "Serviços e atendimentos",
    titleField: "servico_solicitado",
    fields: [
      {
        name: "cliente_id",
        label: "Cliente",
        type: "relation",
        relation: CLIENTE,
      },
      { name: "contato_nome", label: "Nome do contato", type: "text" },
      { name: "telefone", label: "Telefone", type: "text" },
      { name: "empresa", label: "Empresa", type: "text" },
      {
        name: "tipo",
        label: "Tipo de atendimento",
        type: "select",
        options: TIPOS_ATENDIMENTO,
        required: true,
      },
      {
        name: "servico_solicitado",
        label: "Serviço solicitado",
        type: "text",
        required: true,
      },
      {
        name: "tecnico_id",
        label: "Técnico responsável",
        type: "relation",
        relation: TECNICO,
      },
      { name: "inicio", label: "Data e horário", type: "datetime" },
      {
        name: "duracao_min",
        label: "Duração (minutos)",
        type: "number",
        emptyAs: 60,
      },
      { name: "endereco", label: "Endereço", type: "text" },
      {
        name: "descricao_problema",
        label: "Descrição do problema",
        type: "textarea",
      },
      {
        name: "prioridade",
        label: "Prioridade",
        type: "select",
        options: PRIORIDADE_ATENDIMENTO,
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: STATUS_ATENDIMENTO,
      },
      { name: "valor", label: "Valor do serviço", type: "money" },
      {
        name: "precisa_retorno",
        label: "Precisa de retorno",
        type: "checkbox",
      },
      { name: "retorno_em", label: "Data do retorno", type: "date" },
      { name: "observacoes", label: "Observações", type: "textarea" },
    ],
    list: [
      "servico_solicitado",
      "cliente_id",
      "tipo",
      "tecnico_id",
      "inicio",
      "status",
      "prioridade",
    ],
    search: [
      "servico_solicitado",
      "contato_nome",
      "empresa",
      "endereco",
      "telefone",
    ],
    filters: ["status", "tipo", "prioridade"],
    order: { column: "inicio", ascending: false },
  },
  {
    slug: "tecnicos",
    table: "tecnicos",
    singular: "Técnico",
    plural: "Técnicos",
    titleField: "nome",
    fields: [
      { name: "nome", label: "Nome", type: "text", required: true },
      { name: "telefone", label: "Telefone", type: "text" },
      { name: "especialidade", label: "Especialidade", type: "text" },
      { name: "ativo", label: "Ativo", type: "checkbox" },
    ],
    list: ["nome", "telefone", "especialidade", "ativo"],
    search: ["nome"],
    order: { column: "nome", ascending: true },
  },
  {
    slug: "equipamentos",
    table: "equipamentos",
    singular: "Equipamento",
    plural: "Equipamentos instalados",
    titleField: "tipo",
    fields: [
      {
        name: "cliente_id",
        label: "Cliente",
        type: "relation",
        relation: CLIENTE,
        required: true,
      },
      {
        name: "tipo",
        label: "Tipo",
        type: "select",
        required: true,
        options: [
          ["Split hi-wall", "Split hi-wall"],
          ["Split cassete", "Split cassete"],
          ["Piso-teto", "Piso-teto"],
          ["Janela", "Janela"],
          ["Multi-split", "Multi-split"],
          ["VRF/VRV", "VRF/VRV"],
          ["Self contained", "Self contained"],
          ["Chiller", "Chiller"],
          ["Portátil", "Portátil"],
          ["Outro", "Outro"],
        ],
      },
      { name: "marca", label: "Marca", type: "text" },
      { name: "modelo", label: "Modelo", type: "text" },
      { name: "btus", label: "Capacidade (BTUs)", type: "number" },
      { name: "local_instalacao", label: "Local (ambiente)", type: "text" },
      { name: "numero_serie", label: "Número de série", type: "text" },
      { name: "data_instalacao", label: "Data de instalação", type: "date" },
      { name: "ultima_manutencao", label: "Última manutenção", type: "date" },
      { name: "observacoes", label: "Observações", type: "textarea" },
    ],
    list: [
      "tipo",
      "cliente_id",
      "marca",
      "btus",
      "local_instalacao",
      "ultima_manutencao",
    ],
    search: ["tipo", "marca", "modelo", "local_instalacao"],
    order: { column: "criado_em", ascending: false },
  },
  {
    slug: "historico",
    table: "interacoes",
    singular: "Registro de contato",
    plural: "Histórico de contatos",
    titleField: "resumo",
    fields: [
      {
        name: "lead_id",
        label: "Lead",
        type: "relation",
        relation: { table: "leads", label: "nome" },
      },
      {
        name: "cliente_id",
        label: "Cliente",
        type: "relation",
        relation: CLIENTE,
      },
      {
        name: "tipo",
        label: "Tipo",
        type: "select",
        required: true,
        options: [
          ["ligacao", "Ligação"],
          ["whatsapp", "WhatsApp"],
          ["email", "E-mail"],
          ["visita", "Visita"],
          ["reuniao", "Reunião"],
          ["nota", "Nota"],
        ],
      },
      {
        name: "direcao",
        label: "Direção",
        type: "select",
        options: [
          ["", "—"],
          ["enviada", "Feita por nós"],
          ["recebida", "Recebida"],
        ],
      },
      { name: "resumo", label: "Resumo", type: "textarea", required: true },
      { name: "resultado", label: "Resultado", type: "text" },
      { name: "data", label: "Data", type: "datetime" },
    ],
    list: ["resumo", "tipo", "lead_id", "cliente_id", "data"],
    search: ["resumo", "resultado"],
    filters: ["tipo"],
    order: { column: "data", ascending: false },
  },
  {
    slug: "recebimentos",
    table: "recebimentos",
    singular: "Conta a receber",
    plural: "Contas a receber",
    feminino: true,
    titleField: "descricao",
    papeis: ["financeiro"],
    intro:
      "Controle gerencial. Não substitui a emissão de nota fiscal, que exige um sistema fiscal autorizado.",
    fields: [
      { name: "descricao", label: "Descrição", type: "text", required: true },
      {
        name: "cliente_id",
        label: "Cliente",
        type: "relation",
        relation: CLIENTE,
      },
      {
        name: "categoria",
        label: "Categoria",
        type: "select",
        options: [
          ["servico", "Serviço"],
          ["venda", "Venda"],
          ["contrato", "Contrato"],
          ["outro", "Outro"],
        ],
      },
      { name: "valor", label: "Valor", type: "money", required: true },
      { name: "vencimento", label: "Vencimento", type: "date", required: true },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [
          ["pendente", "Pendente"],
          ["pago", "Pago"],
          ["cancelado", "Cancelado"],
        ],
      },
      {
        name: "pago_em",
        label: "Pago em",
        type: "date",
        help: "Obrigatório quando o status é Pago.",
      },
      {
        name: "forma_pagamento",
        label: "Forma de pagamento",
        type: "select",
        options: [["", "—"], ...FORMAS_PAGAMENTO],
      },
      { name: "observacoes", label: "Observações", type: "textarea" },
    ],
    list: [
      "descricao",
      "cliente_id",
      "valor",
      "vencimento",
      "status",
      "forma_pagamento",
    ],
    search: ["descricao"],
    filters: ["status", "categoria", "forma_pagamento"],
    order: { column: "vencimento", ascending: false },
  },
  {
    slug: "despesas",
    table: "despesas",
    singular: "Despesa",
    plural: "Despesas",
    feminino: true,
    titleField: "descricao",
    papeis: ["financeiro"],
    fields: [
      { name: "descricao", label: "Descrição", type: "text", required: true },
      {
        name: "categoria",
        label: "Categoria",
        type: "select",
        required: true,
        options: [
          ["materiais", "Materiais"],
          ["mao_de_obra", "Mão de obra"],
          ["deslocamento", "Deslocamento"],
          ["combustivel", "Combustível"],
          ["ferramentas", "Ferramentas"],
          ["equipamentos", "Equipamentos"],
          ["impostos", "Impostos"],
          ["aluguel", "Aluguel"],
          ["marketing", "Marketing"],
          ["administrativo", "Administrativo"],
          ["outros", "Outros"],
        ],
      },
      { name: "valor", label: "Valor", type: "money", required: true },
      { name: "data", label: "Data", type: "date", required: true },
      { name: "pago", label: "Já paga", type: "checkbox" },
      {
        name: "forma_pagamento",
        label: "Forma de pagamento",
        type: "select",
        options: [["", "—"], ...FORMAS_PAGAMENTO],
      },
      { name: "fornecedor", label: "Fornecedor", type: "text" },
      {
        name: "atendimento_id",
        label: "Atendimento relacionado",
        type: "relation",
        relation: { table: "atendimentos", label: "servico_solicitado" },
      },
      { name: "observacoes", label: "Observações", type: "textarea" },
    ],
    list: ["descricao", "categoria", "valor", "data", "pago", "fornecedor"],
    search: ["descricao", "fornecedor"],
    filters: ["categoria"],
    order: { column: "data", ascending: false },
  },
  {
    slug: "modelos",
    table: "orcamento_modelos",
    singular: "Modelo de orçamento",
    plural: "Modelos de orçamento",
    titleField: "nome",
    papeis: ["comercial"],
    intro:
      "Os itens de cada modelo são editados no próprio orçamento. Aqui ficam os textos e valores padrão.",
    fields: [
      { name: "nome", label: "Nome", type: "text", required: true },
      {
        name: "tipo",
        label: "Tipo de serviço",
        type: "select",
        options: [["", "—"], ...TIPOS_ATENDIMENTO],
      },
      {
        name: "descricao_servico",
        label: "Descrição do serviço",
        type: "textarea",
      },
      {
        name: "mao_de_obra",
        label: "Mão de obra padrão",
        type: "money",
        emptyAs: 0,
      },
      {
        name: "deslocamento",
        label: "Deslocamento padrão",
        type: "money",
        emptyAs: 0,
      },
      {
        name: "condicoes_pagamento",
        label: "Condições de pagamento",
        type: "text",
      },
      { name: "prazo_execucao", label: "Prazo de execução", type: "text" },
      {
        name: "validade_dias",
        label: "Validade (dias)",
        type: "number",
        emptyAs: 15,
      },
      { name: "observacoes", label: "Observações", type: "textarea" },
      { name: "ativo", label: "Ativo", type: "checkbox" },
    ],
    list: ["nome", "tipo", "validade_dias", "ativo"],
    search: ["nome"],
    order: { column: "nome", ascending: true },
  },
  {
    slug: "respostas",
    table: "respostas_rapidas",
    singular: "Resposta rápida",
    plural: "Respostas rápidas",
    feminino: true,
    titleField: "titulo",
    fields: [
      {
        name: "atalho",
        label: "Atalho",
        type: "text",
        required: true,
        help: "Começa com / e só letras minúsculas, números, - ou _. Ex.: /orcamento",
      },
      { name: "titulo", label: "Título", type: "text", required: true },
      { name: "texto", label: "Texto", type: "textarea", required: true },
    ],
    list: ["atalho", "titulo", "texto"],
    search: ["atalho", "titulo", "texto"],
    order: { column: "atalho", ascending: true },
  },
  {
    slug: "programadas",
    table: "mensagens_programadas",
    singular: "Mensagem programada",
    plural: "Mensagens programadas",
    feminino: true,
    titleField: "nome",
    intro:
      "Fila de envio pelo WhatsApp oficial. Fora da janela de 24 h, a Meta exige um modelo (template) aprovado.",
    fields: [
      {
        name: "cliente_id",
        label: "Cliente",
        type: "relation",
        relation: CLIENTE,
      },
      {
        name: "nome",
        label: "Nome do destinatário",
        type: "text",
        required: true,
      },
      {
        name: "telefone",
        label: "WhatsApp",
        type: "text",
        required: true,
        help: "Com DDD. Ex.: (85) 98765-4091",
      },
      {
        name: "tipo",
        label: "Tipo de mensagem",
        type: "select",
        options: TIPOS_MSG,
        required: true,
      },
      {
        name: "agendada_para",
        label: "Data e horário",
        type: "datetime",
        required: true,
      },
      {
        name: "texto",
        label: "Texto (dentro da janela de 24 h)",
        type: "textarea",
      },
      {
        name: "template_nome",
        label: "Modelo aprovado na Meta (nome)",
        type: "text",
        help: "Obrigatório se o cliente não falou conosco nas últimas 24 h.",
      },
      {
        name: "status",
        label: "Status de envio",
        type: "select",
        options: STATUS_MSG,
      },
      {
        name: "erro",
        label: "Erro do último envio",
        type: "text",
        readonly: true,
      },
      {
        name: "enviada_em",
        label: "Enviada em",
        type: "datetime",
        readonly: true,
      },
    ],
    list: ["nome", "telefone", "tipo", "agendada_para", "status", "enviada_em"],
    search: ["nome", "telefone", "texto"],
    filters: ["status", "tipo"],
    order: { column: "agendada_para", ascending: true },
  },
];

export function getResource(slug: string) {
  return RESOURCES.find((r) => r.slug === slug);
}

export function columnLabel(resource: Resource, col: string) {
  if (col === "criado_em") return "Criado em";
  if (col === "atualizado_em") return "Atualizado em";
  return resource.fields.find((f) => f.name === col)?.label ?? col;
}

export function novoRotulo(r: Resource) {
  return `${r.feminino ? "Nova" : "Novo"} ${r.singular.toLowerCase()}`;
}
