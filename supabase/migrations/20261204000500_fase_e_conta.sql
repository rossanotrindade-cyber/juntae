-- =============================================================================
-- Fase E (parte 2): conta e dados pessoais (LGPD), troca de número e recuperação de acesso.
-- Pedidos de recuperação são lidos e decididos SOMENTE pelo servidor (equipe com permissão
-- users.act). RLS ligado e forçado, sem policies: anon/authenticated não acessam.
-- =============================================================================

create table if not exists public.account_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  new_phone_e164 text not null check (new_phone_e164 ~ '^\+55[1-9][0-9]9[0-9]{8}$'),
  name_given text not null check (char_length(name_given) between 2 and 80),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text,
  outcome text
);
-- no máximo um pedido pendente por conta
create unique index if not exists account_recovery_one_pending on public.account_recovery_requests (profile_id) where status = 'pending';
create index if not exists account_recovery_status on public.account_recovery_requests (status, created_at);

alter table public.account_recovery_requests enable row level security;
alter table public.account_recovery_requests force row level security;
revoke all on public.account_recovery_requests from anon, authenticated;

alter table public.profiles add column if not exists phone_changed_at timestamptz;

-- prova das alterações feitas pelo titular (troca de número, consentimento de marketing)
alter table public.consent_events drop constraint if exists consent_events_kind_check;
alter table public.consent_events add constraint consent_events_kind_check
  check (kind in ('terms', 'privacy', 'marketing', 'adult', 'phone_change'));
