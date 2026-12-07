-- =====================================================================
-- Funções de negócio: conversão de empresas em leads, indicadores do
-- dashboard, relatórios por período e fila de mensagens programadas.
-- Todas rodam com as permissões de quem chama (RLS vale), exceto as
-- marcadas como security definer, que validam o papel antes de agir.
-- =====================================================================

-- Converte empresas da base da Receita em leads, sem duplicar (CNPJ único).
create or replace function public.empresas_para_leads(p_cnpjs text[])
returns table (criados int, ja_existiam int)
language plpgsql security invoker set search_path = '' as $$
declare
  c int := 0;
  total int := coalesce(array_length(p_cnpjs, 1), 0);
begin
  if not public.is_membro() then raise exception 'sem_permissao'; end if;
  if total > 1000 then raise exception 'limite: converta no máximo 1000 empresas por vez'; end if;
  with novos as (
    insert into public.leads (nome, cnpj, telefone, email, bairro, segmento, porte_codigo, matriz, etapa, origem)
    select coalesce(nullif(e.nome_fantasia, ''), e.razao_social, e.cnpj), e.cnpj,
           case when e.telefone1 is not null then e.telefone1 end,
           e.email, e.bairro, e.segmento, e.porte_codigo, e.matriz, 'identificada', 'Receita Federal (CNPJ)'
    from public.empresas_rfb e
    where e.cnpj = any (p_cnpjs)
    on conflict (cnpj) do nothing
    returning 1
  )
  select count(*) into c from novos;
  criados := c;
  ja_existiam := total - c;
  return next;
end;
$$;
grant execute on function public.empresas_para_leads(text[]) to authenticated;

-- Indicadores do dashboard (mês de referência, fuso de Fortaleza).
create or replace function public.painel(p_ref date default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  ref date := coalesce(p_ref, hoje);
  ini_mes date := date_trunc('month', ref)::date;
  fim_mes date := (date_trunc('month', ref) + interval '1 month')::date;
  ini_ano date := date_trunc('year', ref)::date;
  fim_ano date := (date_trunc('year', ref) + interval '1 year')::date;
  fin boolean := public.tem_papel(array['financeiro']::public.papel_equipe[]);
  r jsonb;
  enviados int; aprovados int; rejeitados int;
begin
  if not public.is_membro() then raise exception 'sem_permissao'; end if;

  select count(*) filter (where status in ('enviado','aprovado','rejeitado','expirado')),
         count(*) filter (where status = 'aprovado'),
         count(*) filter (where status = 'rejeitado')
    into enviados, aprovados, rejeitados
  from public.orcamentos where data_emissao >= ini_mes and data_emissao < fim_mes;

  r := jsonb_build_object(
    'referencia', ini_mes,
    'clientes_total', (select count(*) from public.clientes),
    'clientes_ativos', (select count(*) from public.clientes where ativo),
    'leads_mes', (select count(*) from public.leads where (criado_em at time zone 'America/Fortaleza')::date >= ini_mes and (criado_em at time zone 'America/Fortaleza')::date < fim_mes),
    'empresas_prospectadas', (select count(*) from public.leads where cnpj is not null),
    'empresas_base', (select count(*) from public.empresas_rfb),
    'orcamentos_enviados', enviados,
    'orcamentos_aprovados', aprovados,
    'orcamentos_pendentes', (select count(*) from public.orcamentos where status = 'enviado'),
    'taxa_conversao', case when enviados > 0 then round(aprovados::numeric * 100 / enviados, 1) else null end,
    'servicos_agendados', (select count(*) from public.atendimentos where status = 'agendado' and inicio >= now()),
    'atendimentos_hoje_realizados', (select count(*) from public.atendimentos where status = 'finalizado' and (finalizado_em at time zone 'America/Fortaleza')::date = hoje),
    'atendimentos_pendentes', (select count(*) from public.atendimentos where status in ('aguardando','agendado','em_andamento','aguardando_orcamento')),
    'atendimentos_atrasados', (select count(*) from public.atendimentos where status in ('aguardando','agendado') and inicio < now()),
    'financeiro_visivel', fin
  );

  if fin then
    r := r || jsonb_build_object(
      'faturamento_mes', (select coalesce(sum(valor), 0) from public.recebimentos where status = 'pago' and pago_em >= ini_mes and pago_em < fim_mes),
      'faturamento_ano', (select coalesce(sum(valor), 0) from public.recebimentos where status = 'pago' and pago_em >= ini_ano and pago_em < fim_ano),
      'a_receber', (select coalesce(sum(valor), 0) from public.recebimentos where status = 'pendente'),
      'vendas_12m', (
        select coalesce(jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'), 'valor', coalesce(v.total, 0)) order by m), '[]')
        from generate_series(date_trunc('month', ref) - interval '11 months', date_trunc('month', ref), interval '1 month') m
        left join (
          select date_trunc('month', pago_em) mes, sum(valor) total
          from public.recebimentos where status = 'pago' group by 1
        ) v on v.mes = m)
    );
  end if;
  return r;
end;
$$;
grant execute on function public.painel(date) to authenticated;

-- Relatório por período.
create or replace function public.relatorio(p_inicio date, p_fim date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  fin boolean := public.tem_papel(array['financeiro']::public.papel_equipe[]);
  fim_excl date := p_fim + 1;
  r jsonb;
  env int; apr int;
begin
  if not public.is_membro() then raise exception 'sem_permissao'; end if;
  if p_fim < p_inicio then raise exception 'periodo_invalido'; end if;

  select count(*) filter (where status in ('enviado','aprovado','rejeitado','expirado')),
         count(*) filter (where status = 'aprovado')
    into env, apr
  from public.orcamentos where data_emissao >= p_inicio and data_emissao < fim_excl;

  r := jsonb_build_object(
    'inicio', p_inicio, 'fim', p_fim,
    'prospeccao_por_mes', (
      select coalesce(jsonb_agg(jsonb_build_object('mes', mes, 'leads', n, 'da_receita', rfb) order by mes), '[]')
      from (select to_char(criado_em at time zone 'America/Fortaleza', 'YYYY-MM') mes, count(*) n,
                   count(*) filter (where cnpj is not null) rfb
            from public.leads where criado_em >= p_inicio and criado_em < fim_excl group by 1) x),
    'empresas_cadastradas', (select count(*) from public.empresas_rfb where criado_em >= p_inicio and criado_em < fim_excl),
    'leads_convertidos', (select count(*) from public.leads where etapa = 'fechado' and atualizado_em >= p_inicio and atualizado_em < fim_excl),
    'leads_por_etapa', (select coalesce(jsonb_object_agg(etapa, n), '{}') from (select etapa, count(*) n from public.leads group by 1) x),
    'orcamentos_enviados', env,
    'orcamentos_aprovados', apr,
    'taxa_conversao', case when env > 0 then round(apr::numeric * 100 / env, 1) else null end,
    'servicos_mais_vendidos', (
      select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'quantidade', n) order by n desc), '[]')
      from (select tipo, count(*) n from public.atendimentos
            where status = 'finalizado' and finalizado_em >= p_inicio and finalizado_em < fim_excl group by 1) x),
    'clientes_recorrentes', (
      select coalesce(jsonb_agg(jsonb_build_object('cliente', nome, 'id', id, 'servicos', n) order by n desc), '[]')
      from (select c.id, c.nome, count(*) n from public.atendimentos a join public.clientes c on c.id = a.cliente_id
            where a.status = 'finalizado' and a.finalizado_em >= p_inicio and a.finalizado_em < fim_excl
            group by 1, 2 having count(*) > 1 limit 50) x),
    'atendimentos_por_tecnico', (
      select coalesce(jsonb_agg(jsonb_build_object('tecnico', coalesce(t.nome, 'Sem técnico'), 'total', n, 'finalizados', f) order by n desc), '[]')
      from (select tecnico_id, count(*) n, count(*) filter (where status = 'finalizado') f
            from public.atendimentos where inicio >= p_inicio and inicio < fim_excl group by 1) x
      left join public.tecnicos t on t.id = x.tecnico_id),
    'servicos_pendentes', (select count(*) from public.atendimentos where status in ('aguardando','agendado','em_andamento','aguardando_orcamento')),
    'clientes_manutencao', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'cliente', nome, 'proxima', proxima_manutencao) order by proxima_manutencao), '[]')
      from (select id, nome, proxima_manutencao from public.clientes
            where proxima_manutencao is not null and proxima_manutencao <= p_fim + 30 limit 200) x),
    'financeiro_visivel', fin
  );

  if fin then
    r := r || jsonb_build_object(
      'faturamento_por_mes', (
        select coalesce(jsonb_agg(jsonb_build_object('mes', coalesce(x.mes, d.m2), 'recebido', coalesce(x.rec, 0), 'despesas', coalesce(d.desp, 0)) order by coalesce(x.mes, d.m2)), '[]')
        from (select to_char(pago_em, 'YYYY-MM') mes, sum(valor) rec from public.recebimentos
              where status = 'pago' and pago_em >= p_inicio and pago_em < fim_excl group by 1) x
        full join (select to_char(data, 'YYYY-MM') m2, sum(valor) desp from public.despesas
                   where data >= p_inicio and data < fim_excl group by 1) d on d.m2 = x.mes),
      'total_recebido', (select coalesce(sum(valor), 0) from public.recebimentos where status = 'pago' and pago_em >= p_inicio and pago_em < fim_excl),
      'total_pendente', (select coalesce(sum(valor), 0) from public.recebimentos where status = 'pendente' and vencimento >= p_inicio and vencimento < fim_excl),
      'total_despesas', (select coalesce(sum(valor), 0) from public.despesas where data >= p_inicio and data < fim_excl),
      'despesas_por_categoria', (select coalesce(jsonb_object_agg(categoria, total), '{}') from (
          select categoria, sum(valor) total from public.despesas where data >= p_inicio and data < fim_excl group by 1) x),
      'recebido_por_forma', (select coalesce(jsonb_object_agg(coalesce(forma_pagamento::text, 'nao_informada'), total), '{}') from (
          select forma_pagamento, sum(valor) total from public.recebimentos
          where status = 'pago' and pago_em >= p_inicio and pago_em < fim_excl group by 1) x)
    );
    r := r || jsonb_build_object('lucro_estimado', (r ->> 'total_recebido')::numeric - (r ->> 'total_despesas')::numeric);
  end if;
  return r;
end;
$$;
grant execute on function public.relatorio(date, date) to authenticated;

-- Reserva as mensagens programadas vencidas para envio (usada pelo cron com service_role).
create or replace function public.reservar_mensagens(p_limite int default 20)
returns setof public.mensagens_programadas
language sql volatile security invoker set search_path = '' as $$
  update public.mensagens_programadas m
     set status = 'enviando', tentativas = m.tentativas + 1
   where m.id in (
     select id from public.mensagens_programadas
      where status = 'agendada' and agendada_para <= now()
      order by agendada_para
      limit p_limite
      for update skip locked)
  returning m.*;
$$;
revoke all on function public.reservar_mensagens(int) from public, anon, authenticated;

-- Gera lembretes de manutenção preventiva (clientes com consentimento e sem opt-out).
create or replace function public.gerar_lembretes_manutencao(p_dias_antes int default 7, p_hora time default '09:00')
returns int language plpgsql volatile security invoker set search_path = '' as $$
declare n int;
begin
  with alvo as (
    select c.id, c.nome, c.whatsapp, c.proxima_manutencao from public.clientes c
    where c.ativo and c.consentimento_whatsapp and not c.opt_out_whatsapp and c.whatsapp is not null
      and c.proxima_manutencao is not null
      and c.proxima_manutencao <= (now() at time zone 'America/Fortaleza')::date + p_dias_antes
      and c.proxima_manutencao >= (now() at time zone 'America/Fortaleza')::date
      and not exists (
        select 1 from public.mensagens_programadas m
        where m.cliente_id = c.id and m.tipo = 'lembrete_manutencao'
          and m.criado_em > now() - interval '25 days' and m.status <> 'cancelada')
  ), ins as (
    insert into public.mensagens_programadas (cliente_id, nome, telefone, tipo, template_nome, parametros, texto, agendada_para, criado_por)
    select a.id, a.nome, a.whatsapp, 'lembrete_manutencao',
           nullif((select valor ->> 'template_lembrete' from public.configuracoes where chave = 'whatsapp'), ''),
           jsonb_build_array(a.nome, to_char(a.proxima_manutencao, 'DD/MM/YYYY')),
           'Olá, ' || a.nome || '! A manutenção preventiva do seu ar-condicionado está prevista para ' ||
             to_char(a.proxima_manutencao, 'DD/MM/YYYY') || '. Quer agendar com a Polar Ar Condicionado?',
           (((now() at time zone 'America/Fortaleza')::date + 1) + p_hora) at time zone 'America/Fortaleza',
           null
    from alvo a
    returning 1)
  select count(*) into n from ins;
  return n;
end;
$$;
revoke all on function public.gerar_lembretes_manutencao(int, time) from public, anon;
grant execute on function public.gerar_lembretes_manutencao(int, time) to authenticated;
