import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { formatDocumento, formatTelefone, hojeISO } from "@/lib/format";
import { UUID } from "@/lib/validar";
import { OrcamentoForm, type DadosOrcamento } from "@/components/OrcamentoForm";
import type { ItemInicial } from "@/components/ItensOrcamento";
import { salvarOrcamento } from "../actions";

type SP = { cliente_id?: string; lead_id?: string; atendimento_id?: string; modelo?: string; erro?: string };

const maisDias = (iso: string, d: number) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

export default async function NovoOrcamento({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase } = await requireMembro();
  const id = (x?: string) => (x && UUID.test(x) ? x : null);

  const [{ data: modelos }, { data: conf }] = await Promise.all([
    supabase.from("orcamento_modelos").select("id, nome, tipo, descricao_servico, itens, mao_de_obra, deslocamento, condicoes_pagamento, prazo_execucao, validade_dias, observacoes").eq("ativo", true).order("nome"),
    supabase.from("configuracoes").select("valor").eq("chave", "orcamento").maybeSingle(),
  ]);
  const cfg = (conf?.valor ?? {}) as { validade_dias?: number; condicoes_pagamento?: string; observacoes?: string };
  const hoje = hojeISO();
  const dados: DadosOrcamento = {
    data_emissao: hoje, validade: maisDias(hoje, Number(cfg.validade_dias) || 15),
    condicoes_pagamento: cfg.condicoes_pagamento ?? null, observacoes: cfg.observacoes ?? null,
  };

  // Pré-preenche com dados reais do cliente, lead ou atendimento de origem.
  const atendimentoId = id(sp.atendimento_id);
  let clienteId = id(sp.cliente_id);
  let leadId = id(sp.lead_id);
  if (atendimentoId) {
    const { data: a } = await supabase.from("atendimentos").select("id, cliente_id, lead_id, contato_nome, telefone, empresa, endereco, servico_solicitado, descricao_problema").eq("id", atendimentoId).maybeSingle();
    if (a) {
      dados.atendimento_id = a.id;
      clienteId ??= a.cliente_id; leadId ??= a.lead_id;
      dados.cliente_nome = a.empresa || a.contato_nome; dados.cliente_telefone = a.telefone; dados.cliente_endereco = a.endereco;
      dados.descricao_servico = [a.servico_solicitado, a.descricao_problema].filter(Boolean).join("\n") || null;
    }
  }
  if (clienteId) {
    const { data: c } = await supabase.from("clientes").select("id, nome, documento, telefone, whatsapp, email, endereco, bairro, cidade, uf").eq("id", clienteId).maybeSingle();
    if (c) {
      dados.cliente_id = c.id; dados.cliente_nome = c.nome; dados.cliente_documento = c.documento ? formatDocumento(c.documento) : null;
      dados.cliente_telefone = formatTelefone(c.whatsapp || c.telefone) === "—" ? null : formatTelefone(c.whatsapp || c.telefone);
      dados.cliente_email = c.email;
      dados.cliente_endereco = [c.endereco, c.bairro, c.cidade && `${c.cidade}${c.uf ? `-${c.uf}` : ""}`].filter(Boolean).join(", ") || dados.cliente_endereco;
    }
  }
  if (leadId) {
    const { data: l } = await supabase.from("leads").select("id, nome, cnpj, telefone, whatsapp, email, bairro, cliente_id").eq("id", leadId).maybeSingle();
    if (l) {
      dados.lead_id = l.id;
      if (!dados.cliente_id) {
        dados.cliente_id = l.cliente_id; dados.cliente_nome ??= l.nome; dados.cliente_documento ??= l.cnpj ? formatDocumento(l.cnpj) : null;
        const tel = formatTelefone(l.whatsapp || l.telefone);
        dados.cliente_telefone ??= tel === "—" ? null : tel; dados.cliente_email ??= l.email;
      }
    }
  }
  const modelo = (modelos ?? []).find((m) => m.id === sp.modelo);
  if (modelo) {
    dados.modelo_id = modelo.id;
    dados.descricao_servico = [modelo.descricao_servico, dados.descricao_servico].filter(Boolean).join("\n\n") || null;
    dados.itens = (modelo.itens as ItemInicial[]) ?? [];
    dados.mao_de_obra = Number(modelo.mao_de_obra); dados.deslocamento = Number(modelo.deslocamento);
    dados.condicoes_pagamento = modelo.condicoes_pagamento ?? dados.condicoes_pagamento;
    dados.prazo_execucao = modelo.prazo_execucao; dados.observacoes = modelo.observacoes ?? dados.observacoes;
    dados.validade = maisDias(hoje, modelo.validade_dias);
  }
  const manter = new URLSearchParams({ ...(sp.cliente_id ? { cliente_id: sp.cliente_id } : {}), ...(sp.lead_id ? { lead_id: sp.lead_id } : {}), ...(sp.atendimento_id ? { atendimento_id: sp.atendimento_id } : {}) });

  return (
    <>
      <header className="page-head">
        <div>
          <Link className="link small" href="/admin/orcamentos">← Orçamentos</Link>
          <h1>Novo orçamento</h1>
          <p className="muted">O número é gerado automaticamente ao salvar. Os modelos não trazem preços: preencha os valores de cada item.</p>
        </div>
      </header>
      {sp.erro && <p className="alert">{sp.erro}</p>}
      <form method="get" className="card filtros">
        {[...manter].map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}
        <select name="modelo" defaultValue={modelo?.id ?? ""} aria-label="Modelo de orçamento">
          <option value="">Sem modelo (em branco)</option>
          {(modelos ?? []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
        <button className="btn">Usar modelo</button>
        <Link className="link small" href="/admin/modelos">Editar modelos</Link>
      </form>
      <OrcamentoForm dados={dados} action={salvarOrcamento.bind(null, null)} rotulo="Salvar orçamento" />
    </>
  );
}
