import Link from "next/link";
import type { Supa } from "@/lib/supabase/server";
import { formatDateTime, formatTelefone } from "@/lib/format";

export async function WhatsappLista({ supabase, atual, filtro }: { supabase: Supa; atual?: string; filtro?: string }) {
  let q = supabase.from("wa_conversas").select("telefone, nome_perfil, nao_lidas, ultima_mensagem_em, atendimento_humano, opt_out, clientes(nome), leads(nome)")
    .order("ultima_mensagem_em", { ascending: false, nullsFirst: false }).limit(200);
  if (filtro === "nao_lidas") q = q.gt("nao_lidas", 0);
  if (filtro === "humano") q = q.eq("atendimento_humano", true);
  const { data } = await q;
  return (
    <aside className="card wa-lista" aria-label="Conversas">
      <nav className="vista" style={{ margin: 10 }}>
        <Link href="/admin/whatsapp" aria-current={!filtro ? "page" : undefined}>Todas</Link>
        <Link href="/admin/whatsapp?filtro=nao_lidas" aria-current={filtro === "nao_lidas" ? "page" : undefined}>Não lidas</Link>
        <Link href="/admin/whatsapp?filtro=humano" aria-current={filtro === "humano" ? "page" : undefined}>Atendente</Link>
      </nav>
      {!data?.length && <p className="muted small" style={{ padding: 14 }}>Nenhuma conversa ainda. Elas aparecem quando clientes escrevem para o número comercial.</p>}
      {(data ?? []).map((c) => {
        const nome = (c.clientes as unknown as { nome: string } | null)?.nome ?? (c.leads as unknown as { nome: string } | null)?.nome ?? c.nome_perfil ?? formatTelefone(c.telefone);
        return (
          <Link key={c.telefone} href={`/admin/whatsapp/${c.telefone}`} aria-current={atual === c.telefone ? "page" : undefined}>
            <span className="nome">{nome}{c.nao_lidas > 0 && <span className="nav-badge">{c.nao_lidas}</span>}</span>
            <span className="muted small">
              {formatTelefone(c.telefone)} · {formatDateTime(c.ultima_mensagem_em)}
              {c.atendimento_humano && " · atendente"}{c.opt_out && " · não quer mensagens"}
              {!(c.clientes || c.leads) && " · novo contato"}
            </span>
          </Link>
        );
      })}
    </aside>
  );
}
