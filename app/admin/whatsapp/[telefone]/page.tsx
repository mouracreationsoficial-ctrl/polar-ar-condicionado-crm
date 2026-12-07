import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMembro } from "@/lib/auth";
import { formatDateTime, formatTelefone, isoParaLocal } from "@/lib/format";
import { TIPOS_MSG } from "@/lib/resources";
import { janelaAberta, whatsappConfig } from "@/lib/whatsapp";
import { WhatsappLista } from "@/components/WhatsappLista";
import { RespostasRapidas } from "@/components/RespostasRapidas";
import { alternarHumano, criarLeadDaConversa, enviarMensagem, programarMensagem, vincularCliente } from "../actions";

const STATUS: Record<string, string> = { pendente: "enviando…", enviada: "enviada", entregue: "entregue", lida: "lida", falhou: "falhou", recebida: "" };

export default async function Conversa({ params, searchParams }: { params: Promise<{ telefone: string }>; searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { telefone } = await params;
  const sp = await searchParams;
  if (!/^\d{10,15}$/.test(telefone)) notFound();
  const { supabase } = await requireMembro();

  const [{ data: conv }, { data: msgs }, { data: respostas }, { data: clientes }] = await Promise.all([
    supabase.from("wa_conversas").select("*, clientes(id, nome), leads(id, nome)").eq("telefone", telefone).maybeSingle(),
    supabase.from("wa_mensagens").select("id, direcao, conteudo, status, erro, criado_em, automatica").eq("telefone", telefone).order("criado_em", { ascending: true }).limit(300),
    supabase.from("respostas_rapidas").select("atalho, titulo, texto").order("atalho"),
    supabase.from("clientes").select("id, nome").order("nome").limit(500),
  ]);
  if (conv?.nao_lidas) await supabase.from("wa_conversas").update({ nao_lidas: 0 }).eq("telefone", telefone);
  const cliente = conv?.clientes as unknown as { id: string; nome: string } | null;
  const lead = conv?.leads as unknown as { id: string; nome: string } | null;
  const nome = cliente?.nome ?? lead?.nome ?? conv?.nome_perfil ?? formatTelefone(telefone);
  const aberta = janelaAberta(conv?.ultima_recebida_em);
  const cfg = whatsappConfig();
  const amanha = isoParaLocal(new Date(Date.now() + 24 * 3600_000).toISOString());

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow"><Link href="/admin/whatsapp">WhatsApp</Link></p>
          <h1>{nome}</h1>
          <p className="muted small">{formatTelefone(telefone)}{conv?.opt_out && " · pediu para não receber mensagens"}</p>
        </div>
        <div className="head-actions">
          {cliente && <Link href={`/admin/clientes/${cliente.id}`} className="btn">Ficha do cliente</Link>}
          {lead && <Link href={`/admin/leads/${lead.id}`} className="btn">Abrir lead</Link>}
          {!cliente && !lead && conv && <form action={criarLeadDaConversa.bind(null, telefone)}><button className="btn">Criar lead</button></form>}
          {conv && (
            <form action={alternarHumano.bind(null, telefone, !conv.atendimento_humano)}>
              <button className="btn">{conv.atendimento_humano ? "Encerrar atendimento humano" : "Encaminhar para atendente"}</button>
            </form>
          )}
        </div>
      </header>
      {sp.erro && <p className="alert">{sp.erro}</p>}
      {sp.ok === "enviada" && <p className="notice">Mensagem enviada à Meta.</p>}
      {sp.ok === "programada" && <p className="notice">Mensagem programada.</p>}
      {!cfg.podeEnviar && <p className="warn">WhatsApp não configurado no servidor: o envio está desativado até as credenciais oficiais serem cadastradas.</p>}

      <div className="wa">
        <WhatsappLista supabase={supabase} atual={telefone} />
        <section className="card wa-chat">
          <div className="wa-topo">
            <span className="small">{aberta ? "Janela de 24 h aberta: pode responder com texto livre." : "Janela de 24 h fechada: só é possível enviar modelo (template) aprovado."}</span>
            {conv && (
              <form action={vincularCliente.bind(null, telefone)} className="linha">
                <select name="cliente_id" defaultValue={cliente?.id ?? ""} aria-label="Associar a cliente">
                  <option value="">Associar a um cliente…</option>
                  {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                <button className="btn small">Associar</button>
              </form>
            )}
          </div>
          <div className="wa-msgs">
            {!msgs?.length && <p className="muted small">Sem mensagens registradas.</p>}
            {(msgs ?? []).map((m) => (
              <div key={m.id} className={`bolha ${m.direcao}`}>
                {m.conteudo}
                <small>{formatDateTime(m.criado_em)}{m.automatica && " · automática"}{STATUS[m.status] ? ` · ${STATUS[m.status]}` : ""}{m.erro && ` · ${m.erro}`}</small>
              </div>
            ))}
          </div>
          <form action={enviarMensagem.bind(null, telefone)} className="wa-envio">
            <RespostasRapidas respostas={respostas ?? []} />
            <textarea name="texto" id="wa-texto" rows={3} placeholder={aberta ? "Escreva a mensagem (ou digite / para respostas rápidas)" : "Fora da janela: use um modelo aprovado abaixo"} disabled={!aberta} aria-label="Mensagem" />
            <details>
              <summary>Enviar modelo aprovado (template)</summary>
              <div className="linha mt">
                <input name="template" placeholder="nome_do_modelo" aria-label="Nome do modelo" />
                <input name="parametros" placeholder="parâmetro 1 | parâmetro 2" aria-label="Parâmetros" />
              </div>
            </details>
            <button className="btn primary" disabled={!cfg.podeEnviar}>Enviar</button>
          </form>
        </section>
      </div>

      <section className="card mt">
        <h2>Programar mensagem para este contato</h2>
        <form action={programarMensagem} className="form-mini">
          <input type="hidden" name="telefone" value={telefone} />
          <input type="hidden" name="nome" value={nome} />
          <input type="hidden" name="cliente_id" value={cliente?.id ?? ""} />
          <input type="hidden" name="lead_id" value={lead?.id ?? ""} />
          <input type="hidden" name="__voltar" value={`/admin/whatsapp/${telefone}`} />
          <div className="linha">
            <select name="tipo" defaultValue="acompanhamento" aria-label="Tipo">{TIPOS_MSG.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <input type="datetime-local" name="agendada_para" defaultValue={amanha} required aria-label="Data e horário" />
          </div>
          <textarea name="texto" rows={2} placeholder="Texto (usado se o cliente tiver falado conosco nas últimas 24 h)" aria-label="Texto" />
          <div className="linha">
            <input name="template_nome" placeholder="Modelo aprovado (fora da janela)" aria-label="Modelo" />
            <input name="parametros" placeholder="parâmetros separados por |" aria-label="Parâmetros" />
          </div>
          <button className="btn">Programar</button>
        </form>
      </section>
    </>
  );
}
