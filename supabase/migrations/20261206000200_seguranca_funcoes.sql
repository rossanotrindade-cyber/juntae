-- =============================================================================
-- Auditoria de segurança (06/12/2026): avisos do Security Advisor do Supabase.
--  - search_path fixo nas funções que não o tinham (evita sequestro por objetos de mesmo nome);
--  - funções de TRIGGER não precisam de EXECUTE para ninguém (o Postgres só confere ao criar o trigger).
-- Mantidas de propósito (com checagem interna de permissão): has_permission, has_staff_role,
-- claim_conversation e transfer_conversation, usadas pelas policies/RLS. Ver 04_VULNERABILIDADES.
-- Nada é apagado; reverter = conceder de novo.
-- =============================================================================
alter function public.protect_profile_fields() set search_path = public;
alter function public.scan_period(timestamptz) set search_path = public;
alter function public.protect_locked_flags() set search_path = public;

revoke execute on function public.audit_result_revision() from public, anon, authenticated;
revoke execute on function public.enforce_game_limit() from public, anon, authenticated;

-- Trilha de auditoria somente-inclusão: nem o servidor altera ou apaga registros (§19).
-- Uma limpeza por prazo de retenção, quando definida, exige desligar este trigger de forma explícita.
create or replace function public.audit_log_append_only() returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'audit_log é somente-inclusão';
end $$;
revoke execute on function public.audit_log_append_only() from public, anon, authenticated;
drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public.audit_log_append_only();
