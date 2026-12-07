-- =====================================================================
-- POLAR AR CONDICIONADO CRM — esquema base (Fase 1 a 4)
-- Supabase / PostgreSQL. RLS ligado em todas as tabelas.
-- Equipe com papéis (admin, comercial, técnico, financeiro), login com MFA.
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------- Tipos ----------------------------------------------------
create type public.papel_equipe as enum ('admin', 'comercial', 'tecnico', 'financeiro');
create type public.prioridade_lead as enum ('alta', 'media', 'baixa');
create type public.etapa_lead as enum (
  'novo', 'identificada', 'primeiro_contato', 'negociacao', 'visita_agendada',
  'orcamento_enviado', 'aguardando_aprovacao', 'fechado', 'perdido'
);
create type public.tipo_atendimento as enum (
  'instalacao', 'manutencao_preventiva', 'manutencao_corretiva', 'higienizacao',
  'reparo', 'visita_tecnica', 'troca_equipamento', 'outros'
);
create type public.status_atendimento as enum (
  'aguardando', 'agendado', 'em_andamento', 'aguardando_orcamento', 'finalizado', 'cancelado'
);
create type public.status_orcamento as enum ('rascunho', 'enviado', 'aprovado', 'rejeitado', 'expirado');
create type public.forma_pagamento as enum (
  'dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia', 'boleto'
);
create type public.status_recebimento as enum ('pendente', 'pago', 'cancelado');
create type public.tipo_msg_programada as enum (
  'acompanhamento', 'retorno_orcamento', 'lembrete_manutencao', 'confirmacao_visita',
  'lembrete_agendamento', 'pos_servico', 'manutencao_preventiva', 'outro'
);
create type public.status_msg_programada as enum ('agendada', 'enviando', 'enviada', 'falhou', 'cancelada');

-- ---------- Utilitários ----------------------------------------------
create or replace function public.set_atualizado_em()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

-- Só dígitos (telefone, CPF). CNPJ alfanumérico (2026) mantém letras maiúsculas.
create or replace function public.so_digitos(t text)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(coalesce(t, ''), '[^0-9]', '', 'g'), '');
$$;

create or replace function public.normalizar_documento(t text)
returns text language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(t, ''), '[^0-9A-Za-z]', '', 'g')), '');
$$;

-- Telefone brasileiro em E.164 sem "+": 55 + DDD + número. Devolve null se não der.
create or replace function public.telefone_e164(t text)
returns text language plpgsql immutable set search_path = '' as $$
declare d text := public.so_digitos(t);
begin
  if d is null then return null; end if;
  d := ltrim(d, '0');
  if length(d) in (10, 11) then d := '55' || d; end if;
  if length(d) not in (12, 13) or left(d, 2) <> '55' then return null; end if;
  return d;
end;
$$;

-- ---------- Equipe e permissões -------------------------------------
create table public.equipe (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  nome          text not null,
  papel         public.papel_equipe not null default 'comercial',
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Membro ativo com sessão MFA (aal2).
create or replace function public.is_membro()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.equipe e where e.user_id = auth.uid() and e.ativo)
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

create or replace function public.tem_papel(papeis public.papel_equipe[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_membro() and exists (
    select 1 from public.equipe e
    where e.user_id = auth.uid() and e.ativo and (e.papel = 'admin' or e.papel = any (papeis))
  );
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.tem_papel(array['admin']::public.papel_equipe[]);
$$;

create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = '' as $$
  select e.papel::text from public.equipe e where e.user_id = auth.uid() and e.ativo;
$$;

revoke all on function public.is_membro() from public;
revoke all on function public.tem_papel(public.papel_equipe[]) from public;
revoke all on function public.is_admin() from public;
revoke all on function public.meu_papel() from public;
grant execute on function public.is_membro(), public.is_admin(), public.meu_papel() to authenticated;
grant execute on function public.tem_papel(public.papel_equipe[]) to authenticated;

create table public.tecnicos (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  telefone      text,
  especialidade text,
  user_id       uuid references auth.users (id) on delete set null,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------- Configurações -------------------------------------------
create table public.configuracoes (
  chave         text primary key,
  valor         jsonb not null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- =====================================================================
-- PROSPECÇÃO: base oficial da Receita Federal (dados abertos do CNPJ)
-- =====================================================================
create table public.cnaes (
  codigo    text primary key,          -- 7 dígitos, ex.: 8630503
  descricao text not null
);

create table public.segmentos (
  codigo text primary key,
  nome   text not null,
  peso   int  not null check (peso between 0 and 40),
  ordem  int  not null default 0
);

-- Prefixo de CNAE → segmento (vence o prefixo mais longo).
create table public.segmento_cnaes (
  prefixo   text primary key check (prefixo ~ '^[0-9]{2,7}$'),
  segmento  text not null references public.segmentos (codigo) on delete cascade
);

create or replace function public.segmento_do_cnae(cnae text)
returns text language sql stable set search_path = '' as $$
  select sc.segmento from public.segmento_cnaes sc
  where cnae like sc.prefixo || '%'
  order by length(sc.prefixo) desc
  limit 1;
$$;

create table public.importacoes (
  id                uuid primary key default gen_random_uuid(),
  referencia        text not null,           -- pasta da RFB, ex.: 2026-11
  fonte             text not null,
  municipio_codigo  text,
  municipio_nome    text,
  filtro_cnae       text,
  lidos             bigint not null default 0,
  importados        bigint not null default 0,
  status            text not null default 'em_andamento' check (status in ('em_andamento', 'concluida', 'falhou')),
  erro              text,
  iniciado_em       timestamptz not null default now(),
  concluido_em      timestamptz
);

create table public.empresas_rfb (
  cnpj               text primary key check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  cnpj_basico        text not null,
  matriz             boolean not null,
  razao_social       text,                    -- vem do arquivo EMPRESAS
  nome_fantasia      text,
  situacao_codigo    text not null,
  situacao           text not null,
  data_situacao      date,
  data_abertura      date,
  cnae_principal     text,
  cnaes_secundarios  text[] not null default '{}',
  tipo_logradouro    text,
  logradouro         text,
  numero             text,
  complemento        text,
  bairro             text,
  cep                text,
  municipio_codigo   text not null,
  municipio          text not null,
  uf                 text not null,
  telefone1          text,
  telefone2          text,
  email              text,
  porte_codigo       text,
  porte              text,
  natureza_juridica  text,
  capital_social     numeric(18, 2),
  segmento           text references public.segmentos (codigo) on delete set null,
  pontuacao          int not null default 0,
  prioridade         public.prioridade_lead not null default 'baixa',
  fonte              text not null,
  referencia_rfb     text not null,           -- pasta/mês da base usada
  importacao_id      uuid references public.importacoes (id) on delete set null,
  atualizado_rfb_em  timestamptz not null default now(),
  criado_em          timestamptz not null default now()
);
create index empresas_rfb_cnae on public.empresas_rfb (cnae_principal);
create index empresas_rfb_bairro on public.empresas_rfb (bairro);
create index empresas_rfb_segmento on public.empresas_rfb (segmento, prioridade);
create index empresas_rfb_nome_trgm on public.empresas_rfb
  using gin ((coalesce(razao_social, '') || ' ' || coalesce(nome_fantasia, '')) gin_trgm_ops);

-- Pontuação comercial: segmento + porte + dados de contato + histórico.
create or replace function public.calcular_pontuacao(
  p_segmento text, p_porte text, p_matriz boolean, p_tem_telefone boolean,
  p_tem_email boolean, p_interacoes int default 0, p_etapa public.etapa_lead default null
) returns int language plpgsql stable set search_path = '' as $$
declare
  s int := 0;
begin
  s := s + coalesce((select peso from public.segmentos where codigo = p_segmento), 0);
  s := s + case p_porte when '05' then 30 when '03' then 20 when '01' then 10 else 5 end;
  if p_matriz then s := s + 5; end if;
  if p_tem_telefone then s := s + 5; end if;
  if p_tem_email then s := s + 5; end if;
  s := s + least(coalesce(p_interacoes, 0), 3) * 5;
  s := s + case p_etapa
    when 'primeiro_contato' then 5 when 'negociacao' then 10 when 'visita_agendada' then 15
    when 'orcamento_enviado' then 15 when 'aguardando_aprovacao' then 15 else 0 end;
  if p_etapa = 'perdido' then s := 0; end if;
  return least(s, 100);
end;
$$;

create or replace function public.prioridade_de(p int)
returns public.prioridade_lead language sql immutable set search_path = '' as $$
  select case when p >= 55 then 'alta'::public.prioridade_lead
              when p >= 35 then 'media'::public.prioridade_lead
              else 'baixa'::public.prioridade_lead end;
$$;

create or replace function public.empresas_rfb_pontuar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.segmento := public.segmento_do_cnae(new.cnae_principal);
  new.pontuacao := public.calcular_pontuacao(
    new.segmento, new.porte_codigo, new.matriz,
    new.telefone1 is not null, new.email is not null);
  new.prioridade := public.prioridade_de(new.pontuacao);
  return new;
end;
$$;
create trigger pontuar before insert or update on public.empresas_rfb
  for each row execute function public.empresas_rfb_pontuar();

-- =====================================================================
-- CRM: clientes, leads, histórico
-- =====================================================================
create table public.clientes (
  id                     uuid primary key default gen_random_uuid(),
  nome                   text not null,
  tipo_pessoa            text not null default 'pj' check (tipo_pessoa in ('pf', 'pj')),
  documento              text unique,       -- CPF ou CNPJ normalizado
  empresa                text,
  telefone               text,
  whatsapp               text,              -- E.164 sem "+"
  email                  text,
  endereco               text,
  bairro                 text,
  cidade                 text default 'Fortaleza',
  uf                     text default 'CE',
  cep                    text,
  empresa_rfb_cnpj       text,
  ativo                  boolean not null default true,
  periodicidade_manutencao_meses int check (periodicidade_manutencao_meses between 1 and 24),
  ultima_manutencao      date,
  proxima_manutencao     date,
  consentimento_whatsapp boolean not null default false,
  consentimento_em       timestamptz,
  opt_out_whatsapp       boolean not null default false,
  observacoes            text,
  origem                 text,
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now()
);
create unique index clientes_whatsapp_unico on public.clientes (whatsapp) where whatsapp is not null;
create index clientes_nome_trgm on public.clientes using gin (nome gin_trgm_ops);

create table public.leads (
  id                     uuid primary key default gen_random_uuid(),
  nome                   text not null,         -- nome fantasia ou razão social
  cnpj                   text unique check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  contato_nome           text,
  telefone               text,
  whatsapp               text,
  email                  text,
  bairro                 text,
  segmento               text references public.segmentos (codigo) on delete set null,
  porte_codigo           text,
  matriz                 boolean not null default true,
  etapa                  public.etapa_lead not null default 'novo',
  pontuacao              int not null default 0,
  prioridade             public.prioridade_lead not null default 'baixa',
  prioridade_manual      public.prioridade_lead,
  proxima_acao           text,
  proxima_acao_em        timestamptz,
  responsavel_id         uuid references public.equipe (user_id) on delete set null,
  origem                 text not null default 'manual',
  valor_estimado         numeric(12, 2),
  motivo_perda           text,
  cliente_id             uuid references public.clientes (id) on delete set null,
  consentimento_whatsapp boolean not null default false,
  opt_out_whatsapp       boolean not null default false,
  notas                  text,
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now()
);
create index leads_etapa on public.leads (etapa);
create index leads_nome_trgm on public.leads using gin (nome gin_trgm_ops);
create unique index leads_whatsapp_unico on public.leads (whatsapp) where whatsapp is not null and cnpj is null;

create table public.interacoes (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid references public.leads (id) on delete cascade,
  cliente_id  uuid references public.clientes (id) on delete cascade,
  tipo        text not null check (tipo in ('ligacao', 'whatsapp', 'email', 'visita', 'reuniao', 'nota')),
  direcao     text check (direcao in ('enviada', 'recebida')),
  resumo      text not null check (char_length(resumo) between 1 and 4000),
  resultado   text,
  data        timestamptz not null default now(),
  autor_id    uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint interacao_tem_dono check (lead_id is not null or cliente_id is not null)
);
create index interacoes_lead on public.interacoes (lead_id, data desc);
create index interacoes_cliente on public.interacoes (cliente_id, data desc);

create or replace function public.leads_pontuar()
returns trigger language plpgsql set search_path = '' as $$
declare n int := 0;
begin
  new.whatsapp := public.telefone_e164(coalesce(new.whatsapp, new.telefone));
  if new.id is not null then
    select count(*) into n from public.interacoes i where i.lead_id = new.id;
  end if;
  new.pontuacao := public.calcular_pontuacao(
    new.segmento, new.porte_codigo, new.matriz,
    new.telefone is not null or new.whatsapp is not null, new.email is not null, n, new.etapa);
  new.prioridade := coalesce(new.prioridade_manual, public.prioridade_de(new.pontuacao));
  return new;
end;
$$;
create trigger pontuar before insert or update on public.leads
  for each row execute function public.leads_pontuar();

-- Nova interação recalcula a pontuação do lead.
create or replace function public.interacao_repontua_lead()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(new.lead_id, old.lead_id) is not null then
    update public.leads set atualizado_em = now() where id = coalesce(new.lead_id, old.lead_id);
  end if;
  return null;
end;
$$;
create trigger repontuar after insert or delete on public.interacoes
  for each row execute function public.interacao_repontua_lead();

create or replace function public.clientes_normalizar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.documento := public.normalizar_documento(new.documento);
  new.whatsapp := public.telefone_e164(coalesce(new.whatsapp, new.telefone));
  if new.consentimento_whatsapp and new.consentimento_em is null then
    new.consentimento_em := now();
  end if;
  -- Calcula a próxima manutenção, sem sobrescrever uma data informada à mão.
  if new.periodicidade_manutencao_meses is not null and new.ultima_manutencao is not null
     and (case when tg_op = 'INSERT' then new.proxima_manutencao is null
               else (new.ultima_manutencao is distinct from old.ultima_manutencao
                     or new.periodicidade_manutencao_meses is distinct from old.periodicidade_manutencao_meses)
                    and new.proxima_manutencao is not distinct from old.proxima_manutencao end) then
    new.proxima_manutencao := (new.ultima_manutencao + make_interval(months => new.periodicidade_manutencao_meses))::date;
  end if;
  return new;
end;
$$;
create trigger normalizar before insert or update on public.clientes
  for each row execute function public.clientes_normalizar();

create table public.equipamentos (
  id                 uuid primary key default gen_random_uuid(),
  cliente_id         uuid not null references public.clientes (id) on delete cascade,
  tipo               text not null,
  marca              text,
  modelo             text,
  btus               int check (btus between 1000 and 1000000),
  local_instalacao   text,
  numero_serie       text,
  data_instalacao    date,
  ultima_manutencao  date,
  observacoes        text,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);

-- =====================================================================
-- ATENDIMENTOS (agenda e serviços)
-- =====================================================================
create table public.atendimentos (
  id                 uuid primary key default gen_random_uuid(),
  cliente_id         uuid references public.clientes (id) on delete set null,
  lead_id            uuid references public.leads (id) on delete set null,
  contato_nome       text,
  telefone           text,
  empresa            text,
  tipo               public.tipo_atendimento not null,
  servico_solicitado text,
  tecnico_id         uuid references public.tecnicos (id) on delete set null,
  inicio             timestamptz,
  duracao_min        int not null default 60 check (duracao_min between 15 and 1440),
  endereco           text,
  descricao_problema text,
  prioridade         text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
  status             public.status_atendimento not null default 'aguardando',
  observacoes        text,
  valor              numeric(12, 2) check (valor >= 0),
  precisa_retorno    boolean not null default false,
  retorno_em         date,
  finalizado_em      timestamptz,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  constraint atendimento_agendado_tem_data check (status not in ('agendado', 'em_andamento') or inicio is not null)
);
create index atendimentos_inicio on public.atendimentos (inicio);
create index atendimentos_tecnico on public.atendimentos (tecnico_id, inicio);

-- Ao finalizar manutenção/higienização: atualiza a ficha do cliente.
create or replace function public.atendimento_finalizado()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'finalizado' and (tg_op = 'INSERT' or old.status is distinct from 'finalizado') then
    new.finalizado_em := coalesce(new.finalizado_em, now());
    if new.cliente_id is not null and new.tipo in ('manutencao_preventiva', 'higienizacao', 'instalacao', 'manutencao_corretiva') then
      update public.clientes
         set ultima_manutencao = (new.finalizado_em at time zone 'America/Fortaleza')::date
       where id = new.cliente_id;
    end if;
  end if;
  return new;
end;
$$;
create trigger finalizar before insert or update on public.atendimentos
  for each row execute function public.atendimento_finalizado();

-- =====================================================================
-- ORÇAMENTOS
-- =====================================================================
create table public.orcamento_modelos (
  id                   uuid primary key default gen_random_uuid(),
  nome                 text not null unique,
  tipo                 public.tipo_atendimento,
  descricao_servico    text,
  itens                jsonb not null default '[]',
  mao_de_obra          numeric(12, 2) not null default 0 check (mao_de_obra >= 0),
  deslocamento         numeric(12, 2) not null default 0 check (deslocamento >= 0),
  condicoes_pagamento  text,
  prazo_execucao       text,
  validade_dias        int not null default 15 check (validade_dias between 1 and 365),
  observacoes          text,
  ativo                boolean not null default true,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);

create table public.orcamento_contadores (
  ano    int primary key,
  ultimo int not null default 0
);

create table public.orcamentos (
  id                   uuid primary key default gen_random_uuid(),
  numero               text not null unique,
  cliente_id           uuid references public.clientes (id) on delete set null,
  lead_id              uuid references public.leads (id) on delete set null,
  modelo_id            uuid references public.orcamento_modelos (id) on delete set null,
  atendimento_id       uuid references public.atendimentos (id) on delete set null,
  cliente_nome         text not null,
  cliente_documento    text,
  cliente_telefone     text,
  cliente_email        text,
  cliente_endereco     text,
  data_emissao         date not null default (now() at time zone 'America/Fortaleza')::date,
  validade             date not null default ((now() at time zone 'America/Fortaleza')::date + 15),
  descricao_servico    text,
  itens                jsonb not null default '[]',
  mao_de_obra          numeric(12, 2) not null default 0 check (mao_de_obra >= 0),
  deslocamento         numeric(12, 2) not null default 0 check (deslocamento >= 0),
  desconto             numeric(12, 2) not null default 0 check (desconto >= 0),
  subtotal_itens       numeric(12, 2) not null default 0,
  total                numeric(12, 2) not null default 0 check (total >= 0),
  condicoes_pagamento  text,
  prazo_execucao       text,
  observacoes          text,
  status               public.status_orcamento not null default 'rascunho',
  enviado_em           timestamptz,
  enviado_whatsapp_em  timestamptz,
  respondido_em        timestamptz,
  motivo_rejeicao      text,
  pdf_path             text,
  criado_por           uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  constraint validade_apos_emissao check (validade >= data_emissao)
);
create index orcamentos_status on public.orcamentos (status, data_emissao);

-- Número sequencial por ano + validação dos itens + cálculo dos totais.
create or replace function public.orcamento_calcular()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  it jsonb;
  soma numeric(12, 2) := 0;
  q numeric; v numeric;
  v_ano int;
  n int;
begin
  if jsonb_typeof(new.itens) <> 'array' then
    raise exception 'itens_invalidos: itens deve ser uma lista';
  end if;
  for it in select * from jsonb_array_elements(new.itens) loop
    if coalesce(trim(it ->> 'descricao'), '') = '' then
      raise exception 'itens_invalidos: item sem descrição';
    end if;
    q := (it ->> 'quantidade')::numeric;
    v := (it ->> 'valor_unitario')::numeric;
    if q is null or q <= 0 or v is null or v < 0 then
      raise exception 'itens_invalidos: quantidade ou valor inválido em "%"', it ->> 'descricao';
    end if;
    soma := soma + round(q * v, 2);
  end loop;
  new.subtotal_itens := soma;
  new.total := soma + new.mao_de_obra + new.deslocamento - new.desconto;
  if new.total < 0 then
    raise exception 'desconto_maior: o desconto é maior que o valor do orçamento';
  end if;

  if tg_op = 'INSERT' and (new.numero is null or new.numero = '') then
    v_ano := extract(year from new.data_emissao)::int;
    insert into public.orcamento_contadores as c (ano, ultimo) values (v_ano, 1)
      on conflict (ano) do update set ultimo = c.ultimo + 1
      returning ultimo into n;
    new.numero := 'POLAR-' || v_ano || '-' || lpad(n::text, 4, '0');
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'enviado' and new.enviado_em is null then new.enviado_em := now(); end if;
    if new.status in ('aprovado', 'rejeitado') then new.respondido_em := coalesce(new.respondido_em, now()); end if;
  end if;
  return new;
end;
$$;
create trigger calcular before insert or update on public.orcamentos
  for each row execute function public.orcamento_calcular();

-- =====================================================================
-- FINANCEIRO (gerencial — não é emissão fiscal)
-- =====================================================================
create table public.recebimentos (
  id               uuid primary key default gen_random_uuid(),
  descricao        text not null,
  cliente_id       uuid references public.clientes (id) on delete set null,
  orcamento_id     uuid unique references public.orcamentos (id) on delete set null,
  atendimento_id   uuid references public.atendimentos (id) on delete set null,
  categoria        text not null default 'servico' check (categoria in ('servico', 'venda', 'contrato', 'outro')),
  valor            numeric(12, 2) not null check (valor > 0),
  vencimento       date not null,
  status           public.status_recebimento not null default 'pendente',
  pago_em          date,
  forma_pagamento  public.forma_pagamento,
  observacoes      text,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint pago_tem_data check (status <> 'pago' or pago_em is not null)
);
create index recebimentos_venc on public.recebimentos (status, vencimento);

create table public.despesas (
  id               uuid primary key default gen_random_uuid(),
  descricao        text not null,
  categoria        text not null check (categoria in (
                     'materiais', 'mao_de_obra', 'deslocamento', 'combustivel', 'ferramentas',
                     'equipamentos', 'impostos', 'aluguel', 'marketing', 'administrativo', 'outros')),
  valor            numeric(12, 2) not null check (valor > 0),
  data             date not null default (now() at time zone 'America/Fortaleza')::date,
  pago             boolean not null default true,
  forma_pagamento  public.forma_pagamento,
  fornecedor       text,
  atendimento_id   uuid references public.atendimentos (id) on delete set null,
  observacoes      text,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
create index despesas_data on public.despesas (data);

-- Orçamento aprovado gera uma conta a receber (uma só por orçamento).
create or replace function public.orcamento_aprovado_gera_recebimento()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'aprovado' and old.status is distinct from 'aprovado' and new.total > 0 then
    insert into public.recebimentos (descricao, cliente_id, orcamento_id, atendimento_id, valor, vencimento)
    values ('Orçamento ' || new.numero, new.cliente_id, new.id, new.atendimento_id, new.total,
            (now() at time zone 'America/Fortaleza')::date)
    on conflict (orcamento_id) do nothing;
  end if;
  return null;
end;
$$;
create trigger gerar_recebimento after update on public.orcamentos
  for each row execute function public.orcamento_aprovado_gera_recebimento();

-- =====================================================================
-- WHATSAPP (Cloud API oficial da Meta)
-- =====================================================================
create table public.wa_conversas (
  telefone            text primary key check (telefone ~ '^[0-9]{10,15}$'),
  nome_perfil         text,
  cliente_id          uuid references public.clientes (id) on delete set null,
  lead_id             uuid references public.leads (id) on delete set null,
  ultima_mensagem_em  timestamptz,
  ultima_recebida_em  timestamptz,      -- abre a janela de 24 h para texto livre
  nao_lidas           int not null default 0,
  atendimento_humano  boolean not null default false,
  boas_vindas_em      timestamptz,
  opt_out             boolean not null default false,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now()
);

create table public.wa_mensagens (
  id             uuid primary key default gen_random_uuid(),
  wa_message_id  text unique,
  telefone       text not null references public.wa_conversas (telefone) on delete cascade,
  direcao        text not null check (direcao in ('recebida', 'enviada')),
  tipo           text not null default 'text',
  conteudo       text,
  template_nome  text,
  status         text not null default 'pendente' check (status in ('pendente', 'enviada', 'entregue', 'lida', 'falhou', 'recebida')),
  erro           text,
  automatica     boolean not null default false,
  enviada_por    uuid references auth.users (id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index wa_mensagens_conversa on public.wa_mensagens (telefone, criado_em desc);

create table public.respostas_rapidas (
  id            uuid primary key default gen_random_uuid(),
  atalho        text not null unique check (atalho ~ '^/[a-z0-9_-]{2,30}$'),
  titulo        text not null,
  texto         text not null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.mensagens_programadas (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid references public.clientes (id) on delete cascade,
  lead_id          uuid references public.leads (id) on delete cascade,
  orcamento_id     uuid references public.orcamentos (id) on delete set null,
  atendimento_id   uuid references public.atendimentos (id) on delete set null,
  nome             text not null,
  telefone         text not null check (telefone ~ '^[0-9]{12,13}$'),
  tipo             public.tipo_msg_programada not null,
  template_nome    text,          -- modelo aprovado na Meta (obrigatório fora da janela de 24 h)
  template_idioma  text not null default 'pt_BR',
  parametros       jsonb not null default '[]',
  texto            text,          -- usado dentro da janela de 24 h
  agendada_para    timestamptz not null,
  status           public.status_msg_programada not null default 'agendada',
  tentativas       int not null default 0,
  enviada_em       timestamptz,
  erro             text,
  wa_mensagem_id   uuid references public.wa_mensagens (id) on delete set null,
  criado_por       uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint msg_tem_conteudo check (template_nome is not null or texto is not null)
);
create index msg_prog_fila on public.mensagens_programadas (status, agendada_para);

create table public.notificacoes (
  id         uuid primary key default gen_random_uuid(),
  tipo       text not null,
  titulo     text not null,
  link       text,
  lida       boolean not null default false,
  criado_em  timestamptz not null default now()
);

-- =====================================================================
-- IA e auditoria
-- =====================================================================
create table public.geracoes_ia (
  id         uuid primary key default gen_random_uuid(),
  tipo       text not null,
  entrada    jsonb not null default '{}',
  resposta   text,
  modelo     text,
  user_id    uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em  timestamptz not null default now()
);

create table public.registro_atividades (
  id          bigint generated always as identity primary key,
  tabela      text not null,
  registro_id text,
  acao        text not null,
  user_id     uuid,
  alteracoes  jsonb,
  quando      timestamptz not null default now()
);

create or replace function public.registrar_atividade()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  chave text := coalesce(tg_argv[0], 'id');
  dif jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, n.value) into dif
    from jsonb_each(to_jsonb(new)) n
    where n.key not in ('atualizado_em') and n.value is distinct from (to_jsonb(old) -> n.key);
  end if;
  insert into public.registro_atividades (tabela, registro_id, acao, user_id, alteracoes)
  values (
    tg_table_name,
    case when tg_op = 'DELETE' then to_jsonb(old) ->> chave else to_jsonb(new) ->> chave end,
    tg_op, auth.uid(), dif);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'clientes','leads','atendimentos','orcamentos','recebimentos','despesas','equipe',
    'tecnicos','configuracoes','orcamento_modelos','mensagens_programadas','equipamentos'
  ] loop
    execute format('create trigger auditar after insert or update or delete on public.%I
      for each row execute function public.registrar_atividade(%L)', t,
      case when t = 'equipe' then 'user_id' when t = 'configuracoes' then 'chave' else 'id' end);
  end loop;

  foreach t in array array[
    'equipe','tecnicos','configuracoes','clientes','leads','interacoes','equipamentos',
    'atendimentos','orcamento_modelos','orcamentos','recebimentos','despesas',
    'wa_conversas','wa_mensagens','respostas_rapidas','mensagens_programadas'
  ] loop
    execute format('create trigger set_atualizado_em before update on public.%I
      for each row execute function public.set_atualizado_em()', t);
  end loop;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'equipe','tecnicos','configuracoes','cnaes','segmentos','segmento_cnaes','importacoes',
    'empresas_rfb','clientes','leads','interacoes','equipamentos','atendimentos',
    'orcamento_modelos','orcamento_contadores','orcamentos','recebimentos','despesas',
    'wa_conversas','wa_mensagens','respostas_rapidas','mensagens_programadas','notificacoes',
    'geracoes_ia','registro_atividades'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Equipe toda (com MFA): leitura e escrita no CRM operacional.
  foreach t in array array[
    'clientes','leads','interacoes','equipamentos','atendimentos','orcamentos',
    'wa_conversas','wa_mensagens','mensagens_programadas','notificacoes'
  ] loop
    execute format('create policy membro_le on public.%I for select to authenticated using ((select public.is_membro()))', t);
    execute format('create policy membro_cria on public.%I for insert to authenticated with check ((select public.is_membro()))', t);
    execute format('create policy membro_altera on public.%I for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()))', t);
    execute format($p$create policy gestor_apaga on public.%I for delete to authenticated
      using ((select public.tem_papel(array['comercial']::public.papel_equipe[])))$p$, t);
  end loop;

  -- Leitura para a equipe, escrita só para admin.
  foreach t in array array['configuracoes','segmentos','segmento_cnaes','tecnicos','respostas_rapidas','orcamento_modelos','equipe'] loop
    execute format('create policy membro_le on public.%I for select to authenticated using ((select public.is_membro()))', t);
    execute format('create policy admin_escreve on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;

  -- Base da Receita: leitura pela equipe; carga só pelo importador (service_role).
  foreach t in array array['cnaes','empresas_rfb','importacoes'] loop
    execute format('create policy membro_le on public.%I for select to authenticated using ((select public.is_membro()))', t);
  end loop;

  -- Financeiro: admin e financeiro.
  foreach t in array array['recebimentos','despesas'] loop
    execute format($p$create policy financeiro_total on public.%I for all to authenticated
      using ((select public.tem_papel(array['financeiro']::public.papel_equipe[])))
      with check ((select public.tem_papel(array['financeiro']::public.papel_equipe[])))$p$, t);
  end loop;
end $$;

-- Comercial também pode editar respostas rápidas e modelos de orçamento.
create policy comercial_escreve on public.respostas_rapidas for all to authenticated
  using ((select public.tem_papel(array['comercial']::public.papel_equipe[])))
  with check ((select public.tem_papel(array['comercial']::public.papel_equipe[])));
create policy comercial_escreve on public.orcamento_modelos for all to authenticated
  using ((select public.tem_papel(array['comercial']::public.papel_equipe[])))
  with check ((select public.tem_papel(array['comercial']::public.papel_equipe[])));

create policy membro_le on public.geracoes_ia for select to authenticated using ((select public.is_membro()));
create policy membro_cria on public.geracoes_ia for insert to authenticated with check ((select public.is_membro()) and user_id = auth.uid());
create policy admin_le on public.registro_atividades for select to authenticated using ((select public.is_admin()));
-- orcamento_contadores: sem políticas (só o trigger security definer mexe).

-- =====================================================================
-- Storage: bucket privado para PDFs e logotipo
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('polar', 'polar', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy polar_membro_le on storage.objects for select to authenticated
  using (bucket_id = 'polar' and (select public.is_membro()));
create policy polar_membro_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'polar' and (select public.is_membro())
              and (storage.foldername(name))[1] in ('orcamentos', 'relatorios', 'marca'));
create policy polar_membro_atualiza on storage.objects for update to authenticated
  using (bucket_id = 'polar' and (select public.is_membro()))
  with check (bucket_id = 'polar' and (select public.is_membro()));
create policy polar_admin_apaga on storage.objects for delete to authenticated
  using (bucket_id = 'polar' and (select public.is_admin()));

-- Telefone da fila sempre em E.164 (aceita "(85) 98901-6850").
create or replace function public.msg_prog_normalizar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.telefone := coalesce(public.telefone_e164(new.telefone), new.telefone);
  return new;
end;
$$;
create trigger normalizar before insert or update on public.mensagens_programadas
  for each row execute function public.msg_prog_normalizar();
