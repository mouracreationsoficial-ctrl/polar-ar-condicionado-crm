import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { formatDate, formatHora, hojeISO } from "@/lib/format";
import { STATUS_ATENDIMENTO, TIPOS_ATENDIMENTO } from "@/lib/resources";
import { UUID } from "@/lib/validar";

type Visao = "dia" | "semana" | "mes";
type Ev = {
  id: string; inicio: string; duracao_min: number; status: string; tipo: string; prioridade: string;
  contato_nome: string | null; empresa: string | null; endereco: string | null; servico_solicitado: string | null;
  tecnicos: { nome: string } | null; clientes: { nome: string } | null;
};

const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ABERTOS = ["aguardando", "agendado", "em_andamento"];

// Datas "AAAA-MM-DD" tratadas ao meio-dia UTC para não escorregar de dia.
const d0 = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const soma = (s: string, n: number) => { const d = d0(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const diaLocal = (ts: string) => iso(new Date(new Date(ts).getTime() - 3 * 3600_000));
const inicioDia = (s: string) => new Date(`${s}T00:00:00-03:00`).toISOString();

function intervalo(visao: Visao, data: string) {
  if (visao === "dia") return { ini: data, fim: soma(data, 1) };
  if (visao === "semana") { const ini = soma(data, -d0(data).getUTCDay()); return { ini, fim: soma(ini, 7) }; }
  const primeiro = `${data.slice(0, 7)}-01`;
  const ini = soma(primeiro, -d0(primeiro).getUTCDay());
  const prox = d0(primeiro); prox.setUTCMonth(prox.getUTCMonth() + 1);
  const ultimo = soma(iso(prox), -1);
  return { ini, fim: soma(ultimo, 7 - d0(ultimo).getUTCDay()), primeiro, ultimo };
}

export default async function Agenda({ searchParams }: { searchParams: Promise<{ visao?: string; data?: string; tecnico?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireMembro();
  const visao: Visao = sp.visao === "dia" || sp.visao === "mes" ? sp.visao : "semana";
  const hoje = hojeISO();
  const data = /^\d{4}-\d{2}-\d{2}$/.test(sp.data ?? "") && !Number.isNaN(d0(sp.data!).getTime()) ? sp.data! : hoje;
  const tecnico = sp.tecnico === "sem" ? "sem" : sp.tecnico && UUID.test(sp.tecnico) ? sp.tecnico : "";
  const { ini, fim } = intervalo(visao, data);

  let q = supabase.from("atendimentos")
    .select("id, inicio, duracao_min, status, tipo, prioridade, contato_nome, empresa, endereco, servico_solicitado, tecnicos(nome), clientes(nome)")
    .gte("inicio", inicioDia(ini)).lt("inicio", inicioDia(fim)).order("inicio");
  if (tecnico === "sem") q = q.is("tecnico_id", null);
  else if (tecnico) q = q.eq("tecnico_id", tecnico);

  const agora = new Date().toISOString();
  const [{ data: evs, error }, { data: tecnicos }, { data: atrasados }, { data: retornos }, { data: semData }] = await Promise.all([
    q.limit(1000),
    supabase.from("tecnicos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("atendimentos").select("id, inicio, contato_nome, empresa, status, tecnicos(nome), clientes(nome)").in("status", ABERTOS).lt("inicio", agora).order("inicio").limit(30),
    supabase.from("atendimentos").select("id, retorno_em, contato_nome, empresa, clientes(nome)").eq("precisa_retorno", true).lte("retorno_em", soma(hoje, 7)).neq("status", "cancelado").order("retorno_em").limit(30),
    supabase.from("atendimentos").select("id, contato_nome, empresa, tipo, criado_em, clientes(nome)").eq("status", "aguardando").is("inicio", null).order("criado_em").limit(30),
  ]);
  const lista = (evs ?? []) as unknown as Ev[];
  const porDia = new Map<string, Ev[]>();
  for (const e of lista) { const k = diaLocal(e.inicio); porDia.set(k, [...(porDia.get(k) ?? []), e]); }

  const nome = (e: { contato_nome: string | null; empresa: string | null; clientes: { nome: string } | null }) => e.clientes?.nome || e.empresa || e.contato_nome || "Sem nome";
  const atrasado = (e: Ev) => ABERTOS.includes(e.status) && e.inicio < agora;
  const cls = (e: Ev) => `cal-ev${atrasado(e) ? " atrasado" : ""}${e.status === "finalizado" ? " finalizado" : ""}${e.status === "cancelado" ? " cancelado" : ""}`;
  const passo = visao === "dia" ? 1 : visao === "semana" ? 7 : 0;
  const mover = (n: number) => {
    if (passo) return soma(data, n * passo);
    const d = d0(`${data.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + n); return iso(d);
  };
  const link = (extra: Record<string, string>) => `?${new URLSearchParams({ visao, data, ...(tecnico ? { tecnico } : {}), ...extra })}`;
  const novo = (dia: string) => `/admin/servicos/novo?inicio=${dia}T08:00&status=agendado${tecnico && tecnico !== "sem" ? `&tecnico_id=${tecnico}` : ""}`;
  const titulo = visao === "dia" ? formatDate(data) : visao === "semana" ? `${formatDate(ini)} a ${formatDate(soma(fim, -1))}` : `${MESES[Number(data.slice(5, 7)) - 1]} de ${data.slice(0, 4)}`;

  const Dia = ({ dia, fora = false }: { dia: string; fora?: boolean }) => (
    <div className={`cal-dia${fora ? " fora" : ""}${dia === hoje ? " hoje" : ""}`}>
      <Link className="n" href={link({ visao: "dia", data: dia })}>{visao === "semana" ? `${DOW[d0(dia).getUTCDay()]} ${dia.slice(8)}` : Number(dia.slice(8))}</Link>
      {(porDia.get(dia) ?? []).map((e) => (
        <Link key={e.id} className={cls(e)} href={`/admin/servicos/${e.id}`} title={`${formatHora(e.inicio)} · ${nome(e)} · ${e.tecnicos?.nome ?? "sem técnico"}`}>
          {formatHora(e.inicio)} {nome(e)}
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Agenda de atendimentos</h1>
          <p className="muted">Visitas, instalações e manutenções por dia, semana ou mês. Clique num dia para ver os detalhes.</p>
        </div>
        <div className="head-actions">
          <Link className="btn primary" href={novo(data)}>Novo atendimento</Link>
        </div>
      </header>
      {error && <p className="alert">Erro ao carregar: {error.message}</p>}

      {!!atrasados?.length && (
        <div className="alert">
          <strong>{atrasados.length} atendimento(s) em atraso</strong> (horário já passou e ainda não foram finalizados):{" "}
          {(atrasados as unknown as (Ev & { tecnicos: { nome: string } | null })[]).slice(0, 8).map((a, i) => (
            <span key={a.id}>{i > 0 && " · "}<Link className="link" href={`/admin/servicos/${a.id}`}>{formatDate(a.inicio)} {formatHora(a.inicio)} {nome(a)}</Link></span>
          ))}
        </div>
      )}
      {!!retornos?.length && (
        <div className="warn">
          <strong>Retornos previstos até {formatDate(soma(hoje, 7))}:</strong>{" "}
          {(retornos as unknown as { id: string; retorno_em: string | null; contato_nome: string | null; empresa: string | null; clientes: { nome: string } | null }[]).map((r, i) => (
            <span key={r.id}>{i > 0 && " · "}<Link className="link" href={`/admin/servicos/${r.id}`}>{r.retorno_em ? formatDate(r.retorno_em) : "sem data"} {nome(r)}</Link></span>
          ))}
        </div>
      )}

      <div className="agenda-nav">
        <div className="grupo">
          <Link className="btn small" href={link({ data: mover(-1) })} aria-label="Anterior">←</Link>
          <Link className="btn small" href={link({ data: hoje })}>Hoje</Link>
          <Link className="btn small" href={link({ data: mover(1) })} aria-label="Próximo">→</Link>
          <strong>{titulo}</strong>
        </div>
        <div className="grupo">
          {(["dia", "semana", "mes"] as const).map((v) => (
            <Link key={v} className={`btn small${v === visao ? " primary" : ""}`} href={link({ visao: v })}>{v === "mes" ? "Mês" : v === "dia" ? "Dia" : "Semana"}</Link>
          ))}
          <form method="get" className="grupo">
            <input type="hidden" name="visao" value={visao} />
            <input type="hidden" name="data" value={data} />
            <select name="tecnico" defaultValue={tecnico} aria-label="Técnico">
              <option value="">Todos os técnicos</option>
              <option value="sem">Sem técnico definido</option>
              {(tecnicos ?? []).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <button className="btn small">Filtrar</button>
          </form>
        </div>
      </div>

      {visao === "mes" && (
        <div className="cal-mes">
          {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
          {Array.from({ length: Math.round((d0(fim).getTime() - d0(ini).getTime()) / 86400000) }, (_, i) => soma(ini, i)).map((dia) => (
            <Dia key={dia} dia={dia} fora={dia.slice(0, 7) !== data.slice(0, 7)} />
          ))}
        </div>
      )}
      {visao === "semana" && (
        <div className="cal-semana">
          {Array.from({ length: 7 }, (_, i) => soma(ini, i)).map((dia) => <Dia key={dia} dia={dia} />)}
        </div>
      )}
      {visao === "dia" && (
        <div className="cal-lista">
          {!lista.length && <p className="card muted">Nenhum atendimento neste dia. <Link className="link" href={novo(data)}>Agendar um atendimento</Link></p>}
          {lista.map((e) => (
            <div key={e.id} className={`cal-item${atrasado(e) ? " atrasado" : ""}`}>
              <span className="hora">{formatHora(e.inicio)}</span>
              <div>
                <Link href={`/admin/servicos/${e.id}`}><strong>{nome(e)}</strong></Link>{" "}
                <span className="muted small">· {TIPOS_ATENDIMENTO.find(([v]) => v === e.tipo)?.[1]} · {e.duracao_min} min · técnico: {e.tecnicos?.nome ?? "não definido"}</span>
                <div className="small">{e.servico_solicitado ?? ""}{e.endereco ? ` · ${e.endereco}` : ""}</div>
              </div>
              <span className={`badge b-status-${e.status}`}>{STATUS_ATENDIMENTO.find(([v]) => v === e.status)?.[1]}</span>
            </div>
          ))}
        </div>
      )}

      {!!semData?.length && (
        <section className="card mt">
          <h2>Aguardando agendamento ({semData.length})</h2>
          <ul className="lista-simples">
            {(semData as unknown as { id: string; tipo: string; criado_em: string; contato_nome: string | null; empresa: string | null; clientes: { nome: string } | null }[]).map((a) => (
              <li key={a.id}><Link href={`/admin/servicos/${a.id}`}>{nome(a)}</Link> <span className="muted small">· {TIPOS_ATENDIMENTO.find(([v]) => v === a.tipo)?.[1]} · pedido em {formatDate(a.criado_em)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
