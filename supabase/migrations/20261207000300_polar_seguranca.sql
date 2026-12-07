-- Endurecimento apontado pelo Security Advisor do Supabase.
-- 1) Funções de gatilho não devem ser chamáveis pela API.
revoke execute on function public.orcamento_calcular() from public, anon, authenticated;
revoke execute on function public.orcamento_aprovado_gera_recebimento() from public, anon, authenticated;
revoke execute on function public.registrar_atividade() from public, anon, authenticated;
-- 2) Funções de permissão: só usuários logados (usadas pelas políticas RLS).
revoke execute on function public.is_membro() from anon;
revoke execute on function public.is_admin() from anon;
revoke execute on function public.meu_papel() from anon;
revoke execute on function public.tem_papel(public.papel_equipe[]) from anon;
-- 3) Extensão fora do schema public.
create schema if not exists extensions;
alter extension pg_trgm set schema extensions;
