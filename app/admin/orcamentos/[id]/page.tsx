import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMembro, pode } from "@/lib/auth";
import { brl, formatDate, formatDateTime, hojeISO } from "@/lib/format";
import { STATUS_ORCAMENTO } from "@/lib/resources";
import { UUID } from "@/lib/validar";
import { ConfirmButton } from "@/components/ConfirmButton";
import { OrcamentoForm } from "@/components/OrcamentoForm";
import type { ItemInicial } from "@/components/ItensOrcamento";
import { agendarRetorno, enviarWhatsApp, mudarStatus, salvarOrcamento } from "../actions";

const OK: Record<string, string> = {
  salvo: "Orçamento salvo.", enviado: "Marcado como enviado.", aprovado: "Orçamento aprovado. O valor entrou em Faturamento como a receber.",
  rejeitado: "Orçamento marcado como rejeitado.", expirado: "Orçamento marcado como expirado.", rascunho: "Orçamento voltou para rascunho.",
  whatsapp: "PDF enviado pelo WhatsApp.", retorno: "Retorno agendado na fila de mensagens.",
};

export default async function Orcamento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();
  const { supabase, papel } = await requireMembro();
  const { data: o } = await supabase.from("orcamentos").select("*").eq("id", id).maybeSingle();
  if (!o) notFound();

  const [{ data: msgs }, { data: receb }, { data: prog }] = await Promise.all([
    o.cliente_telefone ? supabase.from("wa_mensagens").select("criado_em, status, erro").eq("tipo", "document").ilike("conteudo", `%${o.numero}%`).order("criado_em", { ascending: false }).limit(5) : Promise.resolve({ data: [] as { criado_em: string; status: string; erro: string | null }[] }),
    pode(papel, ["financeiro"]) ? supabase.from("recebimentos").select("id, valor, status, vencimento").eq("orcamento_id", id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("mensagens_programadas").select("id, agendada_para, status").eq("orcamento_id", id).order("agendada_para", { ascending: false }).limit(5),
  ]);

  const respondido = ["aprovado", "rejeitado"].includes(o.status);
  const vencido = o.status === "enviado" && o.validade < hojeISO();
  const rotuloStatus = STATUS_ORCAMENTO.find(([v]) => v === o.status)?.[1];
  const acao = (s: string) => mudarStatus.bind(null, id, s);

  return (
    <>
      <header className="page-head">
        <div>
          <Link className="link small" href="/admin/orcamentos">← Orçamentos</Link>
          <h1 className="mono">{o.numero}</h1>
          <p className="muted">
            <span className={`badge b-status-${o.status}`}>{rotuloStatus}</span> · {o.cliente_nome} · total <strong>{brl(o.total)}</strong> · emitido em {formatDate(o.data_emissao)}, válido até {formatDate(o.validade)}
            {vencido && <span className="badge b-status-expirado"> validade vencida</span>}
          </p>
        </div>
        <div className="head-actions">
          <a className="btn small" href={`/admin/orcamentos/${id}/pdf`} target="_blank" rel="noopener">Ver PDF</a>
          <a className="btn small" href={`/admin/orcamentos/${id}/pdf?download=1`}>Baixar PDF</a>
          {o.cliente_id && <Link className="btn small" href={`/admin/clientes/${o.cliente_id}`}>Ficha do cliente</Link>}
          {o.lead_id && <Link className="btn small" href={`/admin/leads/${o.lead_id}`}>Abrir lead</Link>}
        </div>
      </header>

      {sp.erro && <p className="alert">{sp.erro}</p>}
      {sp.ok && OK[sp.ok] && <p className="notice">{OK[sp.ok]}</p>}

      <section className="card">
        <h2>Envio e resposta do cliente</h2>
        <div className="orc-acoes">
          {!respondido && (
            <form action={enviarWhatsApp.bind(null, id)}>
              <button className="btn primary" disabled={!o.cliente_telefone}>Enviar PDF pelo WhatsApp</button>
            </form>
          )}
          {o.status === "rascunho" && <form action={acao("enviado")}><button className="btn">Marcar como enviado (por outro meio)</button></form>}
          {o.status === "enviado" && (
            <>
              <form action={acao("aprovado")}><ConfirmButton className="btn primary" message="Confirmar a aprovação? O valor vai para Faturamento como a receber.">Cliente aprovou</ConfirmButton></form>
              <form action={acao("rejeitado")}>
                <input name="motivo" placeholder="Motivo da rejeição (opcional)" maxLength={300} aria-label="Motivo da rejeição" />
                <button className="btn danger">Cliente rejeitou</button>
              </form>
              <form action={acao("expirado")}><button className="btn">Marcar como expirado</button></form>
              <form action={acao("rascunho")}><button className="btn ghost">Voltar para rascunho</button></form>
            </>
          )}
          {o.status === "expirado" && <form action={acao("enviado")}><button className="btn">Reabrir como enviado</button></form>}
          {!respondido && o.cliente_telefone && (
            <form action={agendarRetorno.bind(null, id)}>
              <label className="inline small">Retorno em
                <select name="dias" defaultValue="3" aria-label="Dias até o retorno">
                  {[1, 2, 3, 5, 7, 10, 15].map((d) => <option key={d} value={d}>{d} dia{d > 1 ? "s" : ""}</option>)}
                </select>
              </label>
              <button className="btn">Agendar mensagem de retorno</button>
            </form>
          )}
        </div>
        {!o.cliente_telefone && !respondido && <p className="muted small">Informe o telefone do cliente para enviar pelo WhatsApp.</p>}
        <dl className="ficha-dados small">
          <div><dt>Enviado em</dt><dd>{formatDateTime(o.enviado_em)}</dd></div>
          <div><dt>Enviado pelo WhatsApp em</dt><dd>{formatDateTime(o.enviado_whatsapp_em)}</dd></div>
          <div><dt>Respondido em</dt><dd>{formatDateTime(o.respondido_em)}</dd></div>
          {o.motivo_rejeicao && <div><dt>Motivo da rejeição</dt><dd>{o.motivo_rejeicao}</dd></div>}
          {receb && <div><dt>Faturamento</dt><dd><Link className="link" href={`/admin/recebimentos/${receb.id}`}>{brl(receb.valor)} · {receb.status}{receb.vencimento ? ` · vence ${formatDate(receb.vencimento)}` : ""}</Link></dd></div>}
        </dl>
        {!!msgs?.length && (
          <p className="small muted">Envios pelo WhatsApp: {msgs.map((m) => `${formatDateTime(m.criado_em)} (${m.status}${m.erro ? `: ${m.erro}` : ""})`).join(" · ")}</p>
        )}
        {!!prog?.length && (
          <p className="small muted">Retornos agendados: {prog.map((m) => `${formatDateTime(m.agendada_para)} (${m.status})`).join(" · ")} · <Link className="link" href="/admin/programadas">ver fila</Link></p>
        )}
      </section>

      {respondido && <p className="muted">Orçamento já respondido pelo cliente: os valores ficam travados. Para alterar, crie um novo orçamento.</p>}
      <OrcamentoForm
        dados={{ ...o, itens: (o.itens as ItemInicial[]) ?? [] }}
        action={salvarOrcamento.bind(null, id)}
        bloqueado={respondido}
        rotulo={o.status === "rascunho" ? "Salvar alterações" : "Salvar alterações (o PDF será gerado de novo)"}
      />
    </>
  );
}
