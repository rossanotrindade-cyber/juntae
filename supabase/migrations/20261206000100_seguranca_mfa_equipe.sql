-- =============================================================================
-- Auditoria de segurança (06/12/2026): segundo fator (TOTP) obrigatório para a equipe.
-- O segredo fica cifrado pelo servidor (AES-256-GCM); a tabela é acessada SOMENTE pelo servidor:
-- RLS ligado e forçado, sem policies, sem privilégios para anon/authenticated.
-- =============================================================================
create table if not exists public.staff_mfa (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  secret_sealed text not null check (secret_sealed like 'v1.%'),
  created_at timestamptz not null default now(),
  enabled_at timestamptz,
  last_step bigint
);
alter table public.staff_mfa enable row level security;
alter table public.staff_mfa force row level security;
revoke all on public.staff_mfa from anon, authenticated;
