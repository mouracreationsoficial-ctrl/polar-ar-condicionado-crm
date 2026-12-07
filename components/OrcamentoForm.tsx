import { ItensOrcamento, type ItemInicial } from "@/components/ItensOrcamento";

export type DadosOrcamento = {
  cliente_id?: string | null; lead_id?: string | null; modelo_id?: string | null; atendimento_id?: string | null;
  cliente_nome?: string | null; cliente_documento?: string | null; cliente_telefone?: string | null; cliente_email?: string | null; cliente_endereco?: string | null;
  data_emissao?: string | null; validade?: string | null; descricao_servico?: string | null; itens?: ItemInicial[] | null;
  mao_de_obra?: number | null; deslocamento?: number | null; desconto?: number | null;
  condicoes_pagamento?: string | null; prazo_execucao?: string | null; observacoes?: string | null;
};

const v = (x: unknown) => (x == null ? "" : String(x));

/** Formulário de orçamento (novo e edição). Sem JavaScript, os totais aparecem depois de salvar. */
export function OrcamentoForm({ dados, action, bloqueado = false, rotulo }: {
  dados: DadosOrcamento; action: (form: FormData) => Promise<void>; bloqueado?: boolean; rotulo: string;
}) {
  return (
    <form action={action} className="card form">
      {(["cliente_id", "lead_id", "modelo_id", "atendimento_id"] as const).map((k) => <input key={k} type="hidden" name={k} value={v(dados[k])} />)}
      <h2>Cliente</h2>
      <div className="field"><label htmlFor="cliente_nome">Nome / razão social <span className="req">*</span></label><input id="cliente_nome" name="cliente_nome" defaultValue={v(dados.cliente_nome)} required maxLength={200} disabled={bloqueado} /></div>
      <div className="field"><label htmlFor="cliente_documento">CPF ou CNPJ</label><input id="cliente_documento" name="cliente_documento" defaultValue={v(dados.cliente_documento)} maxLength={20} disabled={bloqueado} /></div>
      <div className="field"><label htmlFor="cliente_telefone">Telefone / WhatsApp</label><input id="cliente_telefone" name="cliente_telefone" defaultValue={v(dados.cliente_telefone)} inputMode="tel" placeholder="(85) 9xxxx-xxxx" maxLength={20} disabled={bloqueado} /></div>
      <div className="field"><label htmlFor="cliente_email">E-mail</label><input id="cliente_email" name="cliente_email" type="email" defaultValue={v(dados.cliente_email)} maxLength={200} disabled={bloqueado} /></div>
      <div className="field full"><label htmlFor="cliente_endereco">Endereço</label><input id="cliente_endereco" name="cliente_endereco" defaultValue={v(dados.cliente_endereco)} maxLength={300} disabled={bloqueado} /></div>

      <h2>Orçamento</h2>
      <div className="field"><label htmlFor="data_emissao">Data de emissão <span className="req">*</span></label><input id="data_emissao" name="data_emissao" type="date" defaultValue={v(dados.data_emissao)} required disabled={bloqueado} /></div>
      <div className="field"><label htmlFor="validade">Validade <span className="req">*</span></label><input id="validade" name="validade" type="date" defaultValue={v(dados.validade)} required disabled={bloqueado} /></div>
      <div className="field full"><label htmlFor="descricao_servico">Descrição do serviço</label><textarea id="descricao_servico" name="descricao_servico" rows={3} defaultValue={v(dados.descricao_servico)} maxLength={4000} disabled={bloqueado} /></div>

      <h2>Equipamentos, materiais e serviços</h2>
      <ItensOrcamento itens={dados.itens ?? []} maoDeObra={Number(dados.mao_de_obra) || 0} deslocamento={Number(dados.deslocamento) || 0} desconto={Number(dados.desconto) || 0} bloqueado={bloqueado} />

      <h2>Condições</h2>
      <div className="field"><label htmlFor="condicoes_pagamento">Condições de pagamento</label><textarea id="condicoes_pagamento" name="condicoes_pagamento" rows={2} defaultValue={v(dados.condicoes_pagamento)} maxLength={2000} disabled={bloqueado} /></div>
      <div className="field"><label htmlFor="prazo_execucao">Prazo de execução</label><input id="prazo_execucao" name="prazo_execucao" defaultValue={v(dados.prazo_execucao)} maxLength={200} disabled={bloqueado} /></div>
      <div className="field full"><label htmlFor="observacoes">Observações</label><textarea id="observacoes" name="observacoes" rows={3} defaultValue={v(dados.observacoes)} maxLength={4000} disabled={bloqueado} /></div>
      {!bloqueado && <div className="actions sticky"><button className="btn primary">{rotulo}</button></div>}
    </form>
  );
}
