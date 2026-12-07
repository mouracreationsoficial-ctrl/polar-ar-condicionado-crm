import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { formatDateTime, formatTelefone } from "@/lib/format";
import { iaConfig } from "@/lib/ia";
import { whatsappConfig } from "@/lib/whatsapp";
import { atualizarMembro, criarMembro, salvarEmpresa, salvarManutencao, salvarOrcamentoCfg, salvarWhatsapp } from "./actions";

type Cfg = Record<string, Record<string, unknown>>;
const s = (v: unknown) => (v == null ? "" : String(v));
const PAPEIS: [string, string][] = [["admin", "Administrador"], ["comercial", "Comercial"], ["tecnico", "Técnico"], ["financeiro", "Financeiro"]];
const OK: Record<string, string> = { empresa: "Dados da empresa salvos.", orcamento: "Padrões de orçamento salvos.", whatsapp: "Configurações do WhatsApp salvas.", manutencao: "Lembretes de manutenção salvos.", equipe: "Equipe atualizada." };

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <li><span className={`badge ${ok ? "b-status-pago" : "b-status-pendente"}`}>{ok ? "ativo" : "pendente"}</span> {children}</li>;
}

export default async function Configuracoes({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const sp = await searchParams;
  const { supabase, papel } = await requireMembro();
  const admin = papel === "admin";
  const [{ data: linhas }, { data: equipe }, { data: imp }] = await Promise.all([
    supabase.from("configuracoes").select("chave, valor"),
    supabase.from("equipe").select("user_id, nome, papel, ativo, criado_em").order("nome"),
    supabase.from("importacoes").select("referencia, status, importados, concluido_em, municipio_codigo").order("iniciado_em", { ascending: false }).limit(1),
  ]);
  const c = Object.fromEntries((linhas ?? []).map((l) => [l.chave, (l.valor ?? {}) as Record<string, unknown>])) as Cfg;
  const emp = c.empresa ?? {}, orc = c.orcamento ?? {}, wa = c.whatsapp ?? {}, man = c.manutencao ?? {};
  const hor = (wa.horario ?? {}) as { dias_uteis?: number[]; inicio?: string; fim?: string; sabado_fim?: string };
  const waEnv = whatsappConfig();
  const ia = iaConfig();
  const cron = (process.env.CRON_SECRET ?? "").length >= 16;
  const ultima = imp?.[0];
  const dis = !admin;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Configurações</h1>
          <p className="muted">{admin ? "Dados da empresa, padrões, WhatsApp, equipe e integrações." : "Somente administradores podem alterar as configurações."}</p>
        </div>
      </header>
      {sp.erro && <p className="alert">{sp.erro}</p>}
      {sp.ok && OK[sp.ok] && <p className="notice">{OK[sp.ok]}</p>}

      <nav className="card filtros small">
        {[["empresa", "Empresa"], ["orcamento", "Orçamentos"], ["whatsapp", "WhatsApp"], ["manutencao", "Manutenção"], ["equipe", "Equipe"], ["cadastros", "Cadastros"], ["integracoes", "Integrações"]].map(([a, l]) => <a key={a} className="link" href={`#${a}`}>{l}</a>)}
      </nav>

      <section id="empresa" className="card">
        <h2>Dados da empresa</h2>
        <form action={salvarEmpresa} className="form">
          <div className="field"><label htmlFor="e-nome">Nome</label><input id="e-nome" name="nome" defaultValue={s(emp.nome)} required disabled={dis} /></div>
          <div className="field"><label htmlFor="e-tel">Telefone</label><input id="e-tel" name="telefone" defaultValue={s(emp.telefone)} disabled={dis} /></div>
          <div className="field"><label htmlFor="e-wa">WhatsApp comercial</label><input id="e-wa" name="whatsapp" defaultValue={emp.whatsapp ? formatTelefone(emp.whatsapp) : ""} disabled={dis} /></div>
          <div className="field"><label htmlFor="e-cnpj">CNPJ</label><input id="e-cnpj" name="cnpj" defaultValue={s(emp.cnpj)} placeholder="não informado" disabled={dis} /></div>
          <div className="field"><label htmlFor="e-email">E-mail</label><input id="e-email" name="email" type="email" defaultValue={s(emp.email)} placeholder="não informado" disabled={dis} /></div>
          <div className="field"><label htmlFor="e-cidade">Cidade</label><input id="e-cidade" name="cidade" defaultValue={s(emp.cidade)} disabled={dis} /></div>
          <div className="field full"><label htmlFor="e-end">Endereço</label><input id="e-end" name="endereco" defaultValue={s(emp.endereco)} placeholder="não informado" disabled={dis} /></div>
          <div className="field"><label htmlFor="e-logo">Logotipo (PNG ou JPG, até 2 MB) — aparece nos PDFs</label><input id="e-logo" name="logo" type="file" accept="image/png,image/jpeg" disabled={dis} /></div>
          <div className="field"><span className="small muted">{emp.logo ? `Logotipo atual: ${s(emp.logo)}` : "Nenhum logotipo enviado: o PDF usa o nome da empresa."}</span>
            {!!emp.logo && <label className="inline small"><input type="checkbox" name="remover_logo" disabled={dis} /> Remover logotipo</label>}</div>
          {admin && <div className="actions"><button className="btn primary">Salvar dados da empresa</button></div>}
        </form>
      </section>

      <section id="orcamento" className="card mt">
        <h2>Padrões dos orçamentos</h2>
        <form action={salvarOrcamentoCfg} className="form">
          <div className="field"><label htmlFor="o-val">Validade padrão (dias)</label><input id="o-val" name="validade_dias" type="number" min={1} max={365} defaultValue={s(orc.validade_dias)} disabled={dis} /></div>
          <div className="field"><label htmlFor="o-cond">Condições de pagamento padrão</label><textarea id="o-cond" name="condicoes_pagamento" rows={2} defaultValue={s(orc.condicoes_pagamento)} disabled={dis} /></div>
          <div className="field full"><label htmlFor="o-rod">Rodapé do PDF</label><textarea id="o-rod" name="rodape" rows={2} defaultValue={s(orc.rodape)} disabled={dis} /></div>
          {admin && <div className="actions"><button className="btn primary">Salvar padrões</button></div>}
        </form>
      </section>

      <section id="whatsapp" className="card mt">
        <h2>WhatsApp (mensagens automáticas)</h2>
        <form action={salvarWhatsapp} className="form">
          <label className="inline full"><input type="checkbox" name="boas_vindas_ativa" defaultChecked={Boolean(wa.boas_vindas_ativa)} disabled={dis} /> Enviar boas-vindas ao primeiro contato</label>
          <div className="field full"><label htmlFor="w-bv">Mensagem de boas-vindas</label><textarea id="w-bv" name="boas_vindas_texto" rows={2} defaultValue={s(wa.boas_vindas_texto)} disabled={dis} /></div>
          <label className="inline full"><input type="checkbox" name="fora_horario_ativo" defaultChecked={Boolean(wa.fora_horario_ativo)} disabled={dis} /> Responder fora do horário de atendimento</label>
          <div className="field full"><label htmlFor="w-fh">Mensagem fora do horário</label><textarea id="w-fh" name="fora_horario_texto" rows={2} defaultValue={s(wa.fora_horario_texto)} disabled={dis} /></div>
          <div className="field full"><span className="small">Dias de atendimento</span>
            <div className="grupo">{[[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"]].map(([d, l]) => <label key={d} className="inline small"><input type="checkbox" name="dias_uteis" value={d} defaultChecked={(hor.dias_uteis ?? []).includes(Number(d)) || (d === 6 && Boolean(hor.sabado_fim))} disabled={dis} /> {l}</label>)}</div></div>
          <div className="field"><label htmlFor="w-ini">Início do expediente</label><input id="w-ini" name="inicio" type="time" defaultValue={s(hor.inicio)} disabled={dis} /></div>
          <div className="field"><label htmlFor="w-fim">Fim do expediente</label><input id="w-fim" name="fim" type="time" defaultValue={s(hor.fim)} disabled={dis} /></div>
          <div className="field"><label htmlFor="w-sab">Fim no sábado (vazio = sem sábado)</label><input id="w-sab" name="sabado_fim" type="time" defaultValue={s(hor.sabado_fim)} disabled={dis} /></div>
          <p className="muted small full">Modelos (templates) aprovados na Meta, usados fora da janela de 24 h. Informe o nome exato do modelo aprovado no WhatsApp Manager; deixe vazio se ainda não tiver.</p>
          {[["template_orcamento", "Envio de orçamento (cabeçalho com documento)"], ["template_retorno_orcamento", "Retorno de orçamento"], ["template_lembrete", "Lembrete de manutenção"], ["template_confirmacao_visita", "Confirmação de visita"]].map(([k, l]) => (
            <div key={k} className="field"><label htmlFor={`w-${k}`}>{l}</label><input id={`w-${k}`} name={k} defaultValue={s(wa[k])} placeholder="não configurado" pattern="[a-z0-9_]*" disabled={dis} /></div>
          ))}
          {admin && <div className="actions"><button className="btn primary">Salvar WhatsApp</button></div>}
        </form>
      </section>

      <section id="manutencao" className="card mt">
        <h2>Lembretes de manutenção preventiva</h2>
        <p className="muted small">Gerados automaticamente para clientes com próxima manutenção definida, consentimento de WhatsApp e sem opt-out.</p>
        <form action={salvarManutencao} className="form">
          <div className="field"><label htmlFor="m-d">Avisar quantos dias antes</label><input id="m-d" name="avisar_dias_antes" type="number" min={1} max={60} defaultValue={s(man.avisar_dias_antes)} disabled={dis} /></div>
          <div className="field"><label htmlFor="m-h">Hora do envio</label><input id="m-h" name="hora_envio" type="time" defaultValue={s(man.hora_envio)} disabled={dis} /></div>
          {admin && <div className="actions"><button className="btn primary">Salvar lembretes</button></div>}
        </form>
      </section>

      <section id="equipe" className="card mt table-wrap">
        <h2>Equipe e permissões</h2>
        <p className="muted small">Administrador: tudo. Comercial: prospecção, leads, clientes, WhatsApp, orçamentos. Técnico: agenda e serviços. Financeiro: faturamento e despesas. Todos entram com senha e verificação em dois passos (MFA).</p>
        <table className="responsiva">
          <thead><tr><th>Nome</th><th>Papel</th><th>Ativo</th><th>Desde</th>{admin && <th>Salvar</th>}</tr></thead>
          <tbody>
            {(equipe ?? []).map((m) => (
              <tr key={m.user_id}>
                <td data-label="Nome">{m.nome}</td>
                {admin ? (
                  <td colSpan={3} data-label="Acesso">
                    <form id={`m-${m.user_id}`} action={atualizarMembro.bind(null, m.user_id)} className="grupo">
                      <select name="papel" defaultValue={m.papel} aria-label={`Papel de ${m.nome}`}>{PAPEIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                      <label className="inline small"><input type="checkbox" name="ativo" defaultChecked={m.ativo} /> ativo</label>
                      <span className="muted small">desde {formatDateTime(m.criado_em)}</span>
                    </form>
                  </td>
                ) : (<><td data-label="Papel">{PAPEIS.find(([v]) => v === m.papel)?.[1]}</td><td data-label="Ativo">{m.ativo ? "sim" : "não"}</td><td data-label="Desde">{formatDateTime(m.criado_em)}</td></>)}
                {admin && <td><button form={`m-${m.user_id}`} className="btn small">Salvar</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {admin && (
          <form action={criarMembro} className="form mt">
            <h2>Adicionar pessoa</h2>
            <div className="field"><label htmlFor="n-nome">Nome</label><input id="n-nome" name="nome" required maxLength={120} /></div>
            <div className="field"><label htmlFor="n-email">E-mail</label><input id="n-email" name="email" type="email" required /></div>
            <div className="field"><label htmlFor="n-senha">Senha provisória (mín. 12 caracteres)</label><input id="n-senha" name="senha" type="password" minLength={12} required autoComplete="new-password" /></div>
            <div className="field"><label htmlFor="n-papel">Papel</label><select id="n-papel" name="papel" defaultValue="comercial">{PAPEIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <p className="muted small full">Passe a senha provisória pessoalmente. No primeiro acesso a pessoa cadastra o app autenticador e pode trocar a senha em “Esqueci minha senha”.</p>
            <div className="actions"><button className="btn primary">Criar acesso</button></div>
          </form>
        )}
      </section>

      <section id="cadastros" className="card mt">
        <h2>Cadastros auxiliares</h2>
        <ul className="lista-simples">
          <li><Link href="/admin/tecnicos">Técnicos</Link> <span className="muted small">· usados na agenda e nos relatórios</span></li>
          <li><Link href="/admin/modelos">Modelos de orçamento</Link> <span className="muted small">· 7 modelos editáveis, sem preços pré-definidos</span></li>
          <li><Link href="/admin/respostas">Respostas rápidas do WhatsApp</Link></li>
          <li><Link href="/admin/programadas">Fila de mensagens programadas</Link></li>
          <li><Link href="/admin/equipamentos">Equipamentos dos clientes</Link></li>
        </ul>
      </section>

      <section id="integracoes" className="card mt">
        <h2>Integrações</h2>
        <ul className="lista-simples">
          <Status ok={waEnv.faltando.length === 0}>WhatsApp Cloud API oficial (Meta){waEnv.faltando.length ? ` · falta configurar no servidor: ${waEnv.faltando.join(", ")}` : ` · número ${s(process.env.WHATSAPP_PHONE_NUMBER_ID)}`}</Status>
          <Status ok={cron}>Envio automático da fila (cron){cron ? "" : " · falta CRON_SECRET (mín. 16 caracteres) e o agendamento que chama /api/cron/mensagens"}</Status>
          <Status ok={ia.ativa}>Inteligência Artificial (Claude){ia.ativa ? ` · modelo ${ia.modelo}` : " · falta ANTHROPIC_API_KEY"}</Status>
          <Status ok={ultima?.status === "concluida"}>Base CNPJ da Receita Federal{ultima ? ` · referência ${ultima.referencia}, código do município ${ultima.municipio_codigo}, ${Number(ultima.importados ?? 0).toLocaleString("pt-BR")} empresas (${ultima.status})` : " · ainda não importada"}</Status>
          <li><span className="badge">não incluso</span> Emissão de nota fiscal: o CRM controla o faturamento gerencial e não emite NF. Use o sistema fiscal autorizado (prefeitura/SEFAZ ou emissor contratado).</li>
        </ul>
        <h3 className="mt">Como conectar o WhatsApp</h3>
        <ol className="small">
          <li>Na Meta (developers.facebook.com), crie um app do tipo Business, adicione o produto WhatsApp e registre o número +55 85 98901-6850 numa conta WhatsApp Business (WABA). O número não pode estar em uso no app WhatsApp comum ao mesmo tempo.</li>
          <li>Gere um token permanente de usuário do sistema com as permissões whatsapp_business_messaging e whatsapp_business_management.</li>
          <li>Cadastre no servidor (variáveis de ambiente, nunca no código): WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET e WHATSAPP_VERIFY_TOKEN (um texto aleatório criado por você).</li>
          <li>Em Webhooks da Meta, use a URL <code>https://SEU-DOMINIO/api/whatsapp/webhook</code>, o mesmo WHATSAPP_VERIFY_TOKEN, e assine o campo <code>messages</code>.</li>
          <li>Crie e aprove os modelos (templates) no WhatsApp Manager e informe os nomes acima.</li>
        </ol>
        <h3 className="mt">Como importar a base de empresas (Receita Federal)</h3>
        <ol className="small">
          <li>Num computador com acesso ao site da Receita, rode <code>npm run importar:cnpj -- --baixar AAAA-MM</code> (mês da publicação) com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY definidos, ou use o workflow “Importar CNPJ” do GitHub Actions.</li>
          <li>O importador lê o arquivo oficial de municípios e confirma o código de Fortaleza na Receita (esperado 1389; o código do IBGE 2304400 não é usado na base do CNPJ).</li>
          <li>Somente estabelecimentos ATIVOS de Fortaleza-CE são carregados; empresas que deixarem de constar como ativas são marcadas, nunca apagadas.</li>
        </ol>
      </section>
    </>
  );
}
