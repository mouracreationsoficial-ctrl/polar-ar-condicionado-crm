import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { whatsappConfig } from "@/lib/whatsapp";
import { WhatsappLista } from "@/components/WhatsappLista";

export default async function WhatsApp({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const { filtro } = await searchParams;
  const { supabase } = await requireMembro();
  const cfg = whatsappConfig();
  const [{ data: notif }, { count: fila }] = await Promise.all([
    supabase.from("notificacoes").select("id, titulo, link, criado_em").eq("lida", false).order("criado_em", { ascending: false }).limit(10),
    supabase.from("mensagens_programadas").select("id", { count: "exact", head: true }).eq("status", "agendada"),
  ]);
  return (
    <>
      <header className="page-head">
        <div>
          <h1>WhatsApp</h1>
          <p className="muted">Atendimento comercial da Polar pelo número +55 85 98765-4091 (WhatsApp Business Platform oficial).</p>
        </div>
        <div className="head-actions">
          <Link href="/admin/programadas" className="btn">Mensagens programadas ({fila ?? 0})</Link>
          <Link href="/admin/respostas" className="btn">Respostas rápidas</Link>
        </div>
      </header>
      {cfg.faltando.length > 0 && (
        <div className="warn">
          <strong>Integração ainda não ativa.</strong> Faltam as credenciais oficiais da Meta no servidor: {cfg.faltando.join(", ")}.
          Veja o passo a passo em <Link className="link" href="/admin/configuracoes#integracoes">Configurações → Integrações</Link>. Nenhuma mensagem é enviada até lá.
        </div>
      )}
      <div className="wa">
        <WhatsappLista supabase={supabase} filtro={filtro} />
        <section className="card">
          <h2>Notificações de atendimento</h2>
          {!notif?.length ? <p className="muted">Nenhuma notificação nova.</p> : (
            <ul className="lista-simples">
              {notif.map((n) => (
                <li key={n.id}><Link href={n.link ?? "/admin/whatsapp"}>{n.titulo}</Link><span className="muted small">{formatDateTime(n.criado_em)}</span></li>
              ))}
            </ul>
          )}
          <p className="muted small mt">Escolha uma conversa à esquerda para responder. Mensagens com “ATENDENTE” passam para atendimento humano; “SAIR” bloqueia envios automáticos para o contato.</p>
        </section>
      </div>
    </>
  );
}
