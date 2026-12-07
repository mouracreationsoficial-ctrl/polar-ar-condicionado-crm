import Link from "next/link";
import type { Supa } from "@/lib/supabase/server";
import { brl, formatDate, formatDateTime, hojeISO } from "@/lib/format";
import {
  STATUS_ATENDIMENTO,
  STATUS_ORCAMENTO,
  TIPOS_ATENDIMENTO,
} from "@/lib/resources";
import { Icon } from "@/components/Icon";

const rot = (ops: readonly (readonly [string, string])[], v: unknown) =>
  ops.find(([o]) => o === v)?.[1] ?? String(v ?? "—");

// Ficha do cliente: tudo o que está ligado a ele, num só lugar.
export default async function FichaCliente({
  supabase,
  cliente,
}: {
  supabase: Supa;
  cliente: Record<string, unknown>;
}) {
  const id = String(cliente.id);
  const [at, orc, eq, rec, msgs] = await Promise.all([
    supabase
      .from("atendimentos")
      .select("id, tipo, servico_solicitado, inicio, status, valor")
      .eq("cliente_id", id)
      .order("inicio", { ascending: false, nullsFirst: false })
      .limit(30),
    supabase
      .from("orcamentos")
      .select("id, numero, status, total, data_emissao")
      .eq("cliente_id", id)
      .order("criado_em", { ascending: false })
      .limit(30),
    supabase
      .from("equipamentos")
      .select("id, tipo, marca, btus, local_instalacao, ultima_manutencao")
      .eq("cliente_id", id)
      .order("criado_em")
      .limit(50),
    supabase
      .from("recebimentos")
      .select("id, descricao, valor, status, vencimento, pago_em")
      .eq("cliente_id", id)
      .order("vencimento", { ascending: false })
      .limit(30),
    cliente.whatsapp
      ? supabase
          .from("wa_mensagens")
          .select("id, direcao, conteudo, criado_em")
          .eq("telefone", String(cliente.whatsapp))
          .order("criado_em", { ascending: false })
          .limit(5)
      : Promise.resolve({
          data: [] as {
            id: string;
            direcao: string;
            conteudo: string | null;
            criado_em: string;
          }[],
        }),
  ]);

  const orcs = orc.data ?? [];
  const contratado = orcs
    .filter((o) => o.status === "aprovado")
    .reduce((t, o) => t + Number(o.total), 0);
  const recs = rec.data ?? [];
  const pago = recs
    .filter((r) => r.status === "pago")
    .reduce((t, r) => t + Number(r.valor), 0);
  const pendente = recs
    .filter((r) => r.status === "pendente")
    .reduce((t, r) => t + Number(r.valor), 0);
  const realizados = (at.data ?? []).filter(
    (a) => a.status === "finalizado",
  ).length;
  const proxima = cliente.proxima_manutencao as string | null;
  const vencida = proxima && proxima < hojeISO();

  return (
    <div className="ficha">
      <div className="stats ficha-resumo">
        <div className="card stat">
          <span className="stat-label">Serviços realizados</span>
          <span className="stat-value">{realizados}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Valores contratados</span>
          <span className="stat-value">{brl(contratado)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Pagamentos recebidos</span>
          <span className="stat-value">{brl(pago)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">A receber</span>
          <span className="stat-value">{brl(pendente)}</span>
        </div>
        <div className={`card stat ${vencida ? "stat-alerta" : ""}`}>
          <span className="stat-label">Próxima manutenção</span>
          <span className="stat-value">
            {proxima ? formatDate(proxima) : "—"}
          </span>
          {!proxima && (
            <span className="muted small">
              Defina a periodicidade e a última manutenção.
            </span>
          )}
          {vencida && <span className="small">Manutenção vencida</span>}
        </div>
      </div>
      <div className="ficha-grid">
        <Bloco
          icon="servicos"
          titulo="Atendimentos"
          novo={`/admin/servicos/novo?cliente_id=${id}`}
        >
          {(at.data ?? []).map((a) => (
            <li key={a.id}>
              <Link href={`/admin/servicos/${a.id}`}>
                {a.servico_solicitado || rot(TIPOS_ATENDIMENTO, a.tipo)}
              </Link>
              <span className="muted small">
                {formatDateTime(a.inicio)} · {rot(STATUS_ATENDIMENTO, a.status)}
                {a.valor ? ` · ${brl(a.valor)}` : ""}
              </span>
            </li>
          ))}
        </Bloco>
        <Bloco
          icon="orcamentos"
          titulo="Orçamentos"
          novo={`/admin/orcamentos/novo?cliente_id=${id}`}
        >
          {orcs.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orcamentos/${o.id}`}>{o.numero}</Link>
              <span className="muted small">
                {formatDate(o.data_emissao)} · {rot(STATUS_ORCAMENTO, o.status)}{" "}
                · {brl(o.total)}
              </span>
            </li>
          ))}
        </Bloco>
        <Bloco
          icon="equipamentos"
          titulo="Equipamentos instalados"
          novo={`/admin/equipamentos/novo?cliente_id=${id}`}
        >
          {(eq.data ?? []).map((e) => (
            <li key={e.id}>
              <Link href={`/admin/equipamentos/${e.id}`}>
                {e.tipo}
                {e.marca ? ` ${e.marca}` : ""}
                {e.btus ? ` · ${e.btus.toLocaleString("pt-BR")} BTUs` : ""}
              </Link>
              <span className="muted small">
                {e.local_instalacao ?? "Local não informado"} · última
                manutenção {formatDate(e.ultima_manutencao)}
              </span>
            </li>
          ))}
        </Bloco>
        <Bloco
          icon="faturamento"
          titulo="Pagamentos"
          novo={`/admin/recebimentos/novo?cliente_id=${id}`}
        >
          {recs.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/recebimentos/${r.id}`}>{r.descricao}</Link>
              <span className="muted small">
                {brl(r.valor)} ·{" "}
                {r.status === "pago"
                  ? `pago em ${formatDate(r.pago_em)}`
                  : `${r.status} · vence ${formatDate(r.vencimento)}`}
              </span>
            </li>
          ))}
        </Bloco>
        <Bloco
          icon="whatsapp"
          titulo="Conversas do WhatsApp"
          novo={
            cliente.whatsapp ? `/admin/whatsapp/${cliente.whatsapp}` : undefined
          }
          novoTexto="Abrir conversa"
        >
          {(msgs.data ?? []).map((m) => (
            <li key={m.id}>
              <span>
                {m.direcao === "recebida" ? "Cliente: " : "Polar: "}
                {(m.conteudo ?? "").slice(0, 90)}
              </span>
              <span className="muted small">{formatDateTime(m.criado_em)}</span>
            </li>
          ))}
        </Bloco>
      </div>
    </div>
  );
}

function Bloco({
  icon,
  titulo,
  novo,
  novoTexto = "Adicionar",
  children,
}: {
  icon: string;
  titulo: string;
  novo?: string;
  novoTexto?: string;
  children: React.ReactNode[];
}) {
  return (
    <section className="card ficha-bloco">
      <div className="section-head">
        <h2>
          <Icon name={icon} /> {titulo}
        </h2>
        {novo && (
          <Link href={novo} className="btn small">
            {novoTexto}
          </Link>
        )}
      </div>
      {children.length ? (
        <ul className="ficha-lista">{children}</ul>
      ) : (
        <p className="muted small">Nada registrado.</p>
      )}
    </section>
  );
}
