import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { brl, formatDate, formatHora, hojeISO, TZ } from "@/lib/format";
import { TIPOS_ATENDIMENTO } from "@/lib/resources";
import { GraficoBarras, rotuloMes } from "@/components/Graficos";
import { Icon } from "@/components/Icon";

type Painel = {
  clientes_total: number;
  clientes_ativos: number;
  leads_mes: number;
  empresas_prospectadas: number;
  empresas_base: number;
  orcamentos_enviados: number;
  orcamentos_aprovados: number;
  orcamentos_pendentes: number;
  taxa_conversao: number | null;
  servicos_agendados: number;
  atendimentos_hoje_realizados: number;
  atendimentos_pendentes: number;
  atendimentos_atrasados: number;
  financeiro_visivel: boolean;
  faturamento_mes?: number;
  faturamento_ano?: number;
  a_receber?: number;
  vendas_12m?: { mes: string; valor: number }[];
};

function saudacao() {
  const h = Number(
    new Intl.DateTimeFormat("pt-BR", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: TZ,
    }).format(new Date()),
  );
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

const tipo = (v: string) => TIPOS_ATENDIMENTO.find(([o]) => o === v)?.[1] ?? v;

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const { supabase, user } = await requireMembro();
  const hoje = hojeISO();
  const iniHoje = new Date(`${hoje}T00:00:00-03:00`).toISOString();
  const fimHoje = new Date(`${hoje}T23:59:59-03:00`).toISOString();

  const [
    { data: p, error },
    hojeAt,
    retornos,
    retAt,
    aguardando,
    visitas,
    cobrancas,
    nome,
  ] = await Promise.all([
    supabase.rpc("painel"),
    supabase
      .from("atendimentos")
      .select(
        "id, servico_solicitado, tipo, inicio, status, contato_nome, tecnicos(nome)",
      )
      .gte("inicio", iniHoje)
      .lte("inicio", fimHoje)
      .neq("status", "cancelado")
      .order("inicio"),
    supabase
      .from("leads")
      .select("id, nome, proxima_acao, proxima_acao_em")
      .lte("proxima_acao_em", fimHoje)
      .not("etapa", "in", "(fechado,perdido)")
      .order("proxima_acao_em")
      .limit(8),
    supabase
      .from("atendimentos")
      .select("id, servico_solicitado, contato_nome, retorno_em")
      .eq("precisa_retorno", true)
      .lte("retorno_em", hoje)
      .neq("status", "cancelado")
      .order("retorno_em")
      .limit(8),
    supabase
      .from("orcamentos")
      .select("id, numero, cliente_nome, total, enviado_em")
      .eq("status", "enviado")
      .order("enviado_em")
      .limit(8),
    supabase
      .from("atendimentos")
      .select("id, servico_solicitado, contato_nome, inicio")
      .eq("tipo", "visita_tecnica")
      .eq("status", "agendado")
      .gte("inicio", iniHoje)
      .order("inicio")
      .limit(8),
    supabase
      .from("recebimentos")
      .select("id, descricao, valor, vencimento")
      .eq("status", "pendente")
      .lte("vencimento", hoje)
      .order("vencimento")
      .limit(8),
    supabase.from("equipe").select("nome").eq("user_id", user.id).maybeSingle(),
  ]);
  const i = (p ?? {}) as Painel;

  const cards: {
    label: string;
    valor: string | number;
    href: string;
    icon: string;
    nota?: string;
    alerta?: boolean;
  }[] = [
    {
      label: "Clientes cadastrados",
      valor: i.clientes_total,
      href: "/admin/clientes",
      icon: "clientes",
      nota: `${i.clientes_ativos ?? 0} ativos`,
    },
    {
      label: "Novos leads do mês",
      valor: i.leads_mes,
      href: "/admin/leads?vista=lista",
      icon: "leads",
    },
    {
      label: "Empresas prospectadas",
      valor: i.empresas_prospectadas,
      href: "/admin/prospeccao",
      icon: "prospeccao",
      nota: `${(i.empresas_base ?? 0).toLocaleString("pt-BR")} na base da Receita`,
    },
    {
      label: "Orçamentos enviados (mês)",
      valor: i.orcamentos_enviados,
      href: "/admin/orcamentos",
      icon: "orcamentos",
    },
    {
      label: "Orçamentos aprovados (mês)",
      valor: i.orcamentos_aprovados,
      href: "/admin/orcamentos?status=aprovado",
      icon: "check",
    },
    {
      label: "Orçamentos pendentes",
      valor: i.orcamentos_pendentes,
      href: "/admin/orcamentos?status=enviado",
      icon: "relogio",
    },
    {
      label: "Taxa de conversão (mês)",
      valor:
        i.taxa_conversao == null
          ? "—"
          : `${String(i.taxa_conversao).replace(".", ",")}%`,
      href: "/admin/relatorios",
      icon: "relatorios",
      nota: "aprovados ÷ enviados",
    },
    {
      label: "Serviços agendados",
      valor: i.servicos_agendados,
      href: "/admin/agenda",
      icon: "agenda",
    },
    {
      label: "Atendimentos realizados hoje",
      valor: i.atendimentos_hoje_realizados,
      href: "/admin/servicos?status=finalizado",
      icon: "servicos",
    },
    {
      label: "Atendimentos pendentes",
      valor: i.atendimentos_pendentes,
      href: "/admin/servicos",
      icon: "alerta",
      nota: i.atendimentos_atrasados
        ? `${i.atendimentos_atrasados} atrasado(s)`
        : undefined,
      alerta: (i.atendimentos_atrasados ?? 0) > 0,
    },
  ];
  if (i.financeiro_visivel) {
    cards.push(
      {
        label: "Faturamento do mês",
        valor: brl(i.faturamento_mes),
        href: "/admin/faturamento",
        icon: "faturamento",
        nota: "recebido (gerencial)",
      },
      {
        label: "Faturamento do ano",
        valor: brl(i.faturamento_ano),
        href: "/admin/faturamento",
        icon: "faturamento",
      },
      {
        label: "Valores a receber",
        valor: brl(i.a_receber),
        href: "/admin/recebimentos?status=pendente",
        icon: "relogio",
      },
    );
  }

  const nomeCurto = (nome.data?.nome ?? "").split(" ")[0];
  const resumo = [
    {
      n: hojeAt.data?.length ?? 0,
      t: "atendimentos hoje",
      href: "/admin/agenda?vista=dia",
    },
    {
      n: (retornos.data?.length ?? 0) + (retAt.data?.length ?? 0),
      t: "clientes para retornar",
      href: "#retornos",
    },
    {
      n: aguardando.data?.length ?? 0,
      t: "orçamentos aguardando",
      href: "/admin/orcamentos?status=enviado",
    },
    {
      n: visitas.data?.length ?? 0,
      t: "visitas técnicas agendadas",
      href: "/admin/agenda",
    },
    ...(i.financeiro_visivel
      ? [
          {
            n: cobrancas.data?.length ?? 0,
            t: "cobranças vencidas",
            href: "/admin/recebimentos?status=pendente",
          },
        ]
      : []),
  ];

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            {new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "full",
              timeZone: TZ,
            }).format(new Date())}
          </p>
          <h1>
            {saudacao()}
            {nomeCurto ? `, ${nomeCurto}` : ""}
          </h1>
        </div>
        <div className="head-actions">
          <Link href="/admin/orcamentos/novo" className="btn primary">
            Novo orçamento
          </Link>
          <Link href="/admin/servicos/novo" className="btn">
            Novo atendimento
          </Link>
        </div>
      </header>
      {erro === "permissao" && (
        <p className="alert">Seu perfil não tem acesso a essa área.</p>
      )}
      {error && (
        <p className="alert">Erro ao carregar indicadores: {error.message}</p>
      )}

      <section className="card hero-dia">
        <h2>Resumo de hoje</h2>
        <div className="resumo">
          {resumo.map((r) => (
            <a key={r.t} href={r.href}>
              <strong>{r.n}</strong>
              <span>{r.t}</span>
            </a>
          ))}
        </div>
      </section>

      <div className="stats mt">
        {cards.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className={`card stat${c.alerta ? " stat-alerta" : ""}`}
          >
            <span className="stat-label">
              <Icon name={c.icon} size={16} /> {c.label}
            </span>
            <span className="stat-value">{c.valor ?? 0}</span>
            {c.nota && <span className="stat-nota">{c.nota}</span>}
          </Link>
        ))}
      </div>

      {i.financeiro_visivel && i.vendas_12m && (
        <section className="card" style={{ marginBottom: 18 }}>
          <div className="section-head">
            <h2>Evolução das vendas (valores recebidos, 12 meses)</h2>
            <Link href="/admin/relatorios" className="small link">
              Relatórios
            </Link>
          </div>
          <GraficoBarras
            titulo="Vendas por mês"
            dados={i.vendas_12m.map((v) => ({
              rotulo: rotuloMes(v.mes),
              valor: Number(v.valor),
            }))}
          />
        </section>
      )}

      <div className="grid-3">
        <Lista
          titulo="Atendimentos de hoje"
          vazio="Nenhum atendimento hoje."
          link="/admin/agenda?vista=dia"
        >
          {(hojeAt.data ?? []).map((a) => (
            <li key={a.id}>
              <Link href={`/admin/servicos/${a.id}`}>
                {formatHora(a.inicio)} · {a.servico_solicitado || tipo(a.tipo)}
              </Link>
              <span className="muted small">
                {(a.tecnicos as unknown as { nome: string } | null)?.nome ??
                  "sem técnico"}
              </span>
            </li>
          ))}
        </Lista>
        <Lista
          id="retornos"
          titulo="Clientes que precisam de retorno"
          vazio="Nenhum retorno pendente."
          link="/admin/leads?vista=lista"
        >
          {[
            ...(retornos.data ?? []).map((l) => (
              <li key={`l${l.id}`}>
                <Link href={`/admin/leads/${l.id}`}>{l.nome}</Link>
                <span className="muted small">
                  {l.proxima_acao ?? "retornar"} ·{" "}
                  {formatDate(l.proxima_acao_em)}
                </span>
              </li>
            )),
            ...(retAt.data ?? []).map((a) => (
              <li key={`a${a.id}`}>
                <Link href={`/admin/servicos/${a.id}`}>
                  {a.contato_nome ?? a.servico_solicitado}
                </Link>
                <span className="muted small">
                  retorno de serviço · {formatDate(a.retorno_em)}
                </span>
              </li>
            )),
          ]}
        </Lista>
        <Lista
          titulo="Orçamentos aguardando aprovação"
          vazio="Nenhum orçamento aguardando."
          link="/admin/orcamentos?status=enviado"
        >
          {(aguardando.data ?? []).map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orcamentos/${o.id}`}>
                {o.numero} · {o.cliente_nome}
              </Link>
              <span className="muted small">{brl(o.total)}</span>
            </li>
          ))}
        </Lista>
        <Lista
          titulo="Visitas técnicas agendadas"
          vazio="Nenhuma visita agendada."
          link="/admin/agenda"
        >
          {(visitas.data ?? []).map((a) => (
            <li key={a.id}>
              <Link href={`/admin/servicos/${a.id}`}>
                {a.contato_nome ?? a.servico_solicitado}
              </Link>
              <span className="muted small">
                {formatDate(a.inicio)} {formatHora(a.inicio)}
              </span>
            </li>
          ))}
        </Lista>
        {i.financeiro_visivel && (
          <Lista
            titulo="Cobranças pendentes (vencidas)"
            vazio="Nenhuma cobrança vencida."
            link="/admin/recebimentos?status=pendente"
          >
            {(cobrancas.data ?? []).map((r) => (
              <li key={r.id}>
                <Link href={`/admin/recebimentos/${r.id}`}>{r.descricao}</Link>
                <span className="muted small">
                  {brl(r.valor)} · {formatDate(r.vencimento)}
                </span>
              </li>
            ))}
          </Lista>
        )}
      </div>
    </>
  );
}

function Lista({
  titulo,
  vazio,
  link,
  id,
  children,
}: {
  titulo: string;
  vazio: string;
  link: string;
  id?: string;
  children: React.ReactNode[];
}) {
  return (
    <section className="card" id={id}>
      <div className="section-head">
        <h2>{titulo}</h2>
        <Link href={link} className="small link">
          Ver
        </Link>
      </div>
      {children.length ? (
        <ul className="lista-simples">{children}</ul>
      ) : (
        <p className="muted small">{vazio}</p>
      )}
    </section>
  );
}
