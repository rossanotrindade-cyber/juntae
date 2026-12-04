-- =============================================================================
-- Juntaê — Fase B: núcleo de dados (perfis, resultados públicos, auditoria, jogos)
-- Proposta para Supabase (Postgres 15+). RLS deny-by-default em TODAS as tabelas.
--  - anon/authenticated: só o que uma policy libera explicitamente;
--  - service_role (servidor/coletor): ignora RLS — nunca exposto ao navegador;
--  - equipe: papéis em staff_members, validados no servidor e nas policies.
-- Sem dados de cartão, sem saldo, sem gastos: apenas histórico de premiações.
-- =============================================================================


-- ------------------------------------------------------------------ tipos ---
create type contest_status as enum ('provisional', 'awaiting_prizes', 'published');
create type staff_role as enum ('admin', 'supervisor', 'attendant', 'results_operator');
create type game_check_status as enum ('aguardando_sorteio', 'aguardando_rateio', 'premio_identificado', 'conferido_sem_premio');

-- ---------------------------------------------------------------- perfis ---
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid not null unique,                 -- auth.users.id
  name text not null check (char_length(name) between 2 and 80),
  phone_e164 text not null unique check (phone_e164 ~ '^\+55[1-9][0-9]9[0-9]{8}$'),
  phone_verified_at timestamptz not null,
  adult_declared_at timestamptz not null,
  terms_version text not null,
  privacy_version text not null,
  marketing_opt_in boolean not null default false,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Histórico de aceites/consentimentos (LGPD: prova de consentimento versionado).
create table public.consent_events (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('terms', 'privacy', 'marketing', 'adult')),
  version text,
  granted boolean not null,
  created_at timestamptz not null default now()
);

create table public.staff_members (
  auth_id uuid primary key,
  role staff_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Papel do usuário atual (security definer: lê staff_members sem expor a tabela).
create or replace function public.has_staff_role(wanted staff_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_members s where s.auth_id = auth.uid() and s.active and s.role = any(wanted));
$$;
revoke all on function public.has_staff_role(staff_role[]) from public;
grant execute on function public.has_staff_role(staff_role[]) to anon, authenticated;

-- ------------------------------------------------------ resultados públicos ---
create table public.modalities (
  id text primary key,                          -- 'mega-sena', ...
  name text not null,
  rules jsonb not null,                         -- especificação de sorteio/aposta
  rules_version text not null,
  rules_verified_at timestamptz,                -- null = ainda não conferido na fonte oficial
  rules_verified_by uuid,
  updated_at timestamptz not null default now()
);

create table public.contests (
  id bigint generated always as identity primary key,
  modality_id text not null references public.modalities(id),
  number integer not null check (number > 0),
  draw_date date not null,
  status contest_status not null,
  source text not null,
  fetched_at timestamptz not null,
  next_draw jsonb,
  unique (modality_id, number)
);

create table public.draw_segments (
  contest_id bigint not null references public.contests(id) on delete cascade,
  key text not null,                            -- 'dezenas', 'sorteio1', 'trevos', 'colunas', 'bilhetes', 'mes', 'time', 'partidas'
  kind text not null check (kind in ('numbers', 'columns', 'tickets', 'month', 'team', 'matches')),
  payload jsonb not null,
  primary key (contest_id, key)
);

create table public.prize_tiers (
  contest_id bigint not null references public.contests(id) on delete cascade,
  tier_id text not null,
  label text not null,
  winners integer not null check (winners >= 0),
  amount_each numeric(16, 2) not null check (amount_each >= 0),
  primary key (contest_id, tier_id)
);

create table public.result_revisions (
  id bigint generated always as identity primary key,
  contest_id bigint not null references public.contests(id),
  actor text not null,                          -- 'collector' | 'operator:<auth_id>'
  reason text not null,
  before_hash text not null,
  after_hash text not null,
  created_at timestamptz not null default now()
);

create table public.ingestion_runs (
  id bigint generated always as identity primary key,
  modality_id text references public.modalities(id),
  started_at timestamptz not null,
  finished_at timestamptz,
  counts jsonb not null default '{}'::jsonb,
  errors jsonb not null default '[]'::jsonb
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_auth_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,   -- minimizado: sem telefone, sem números de jogos
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------- jogos do usuário ---
-- Plus sincroniza aqui; Free guarda estrutura equivalente no IndexedDB do aparelho.
create table public.games (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  modality_id text not null references public.modalities(id),
  first_contest integer not null check (first_contest > 0),
  contests_count integer not null default 1 check (contests_count between 1 and 12), -- Teimosinha
  rules_version text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.game_entries (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  entry jsonb not null,                         -- validado no servidor antes do insert
  created_at timestamptz not null default now()
);

create table public.game_checks (
  game_entry_id uuid not null references public.game_entries(id) on delete cascade,
  contest_id bigint not null references public.contests(id),
  status game_check_status not null,
  matched jsonb,
  checked_at timestamptz not null default now(),
  primary key (game_entry_id, contest_id)
);

create table public.awards (
  id bigint generated always as identity primary key,
  game_entry_id uuid not null references public.game_entries(id) on delete cascade,
  contest_id bigint not null references public.contests(id),
  tier_id text not null,
  combinations integer not null check (combinations > 0),
  amount numeric(16, 2),                        -- null enquanto não houver rateio
  updated_at timestamptz not null default now(),
  unique (game_entry_id, contest_id, tier_id)   -- impede prêmio duplicado (Teimosinha, reprocessos)
);

create index on public.contests (modality_id, draw_date desc);
create index on public.games (profile_id);
create index on public.awards (game_entry_id);

-- ------------------------------------------------------------------- RLS ---
do $$
declare t text;
begin
  foreach t in array array['profiles','consent_events','staff_members','modalities','contests','draw_segments',
    'prize_tiers','result_revisions','ingestion_runs','audit_log','games','game_entries','game_checks','awards']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Perfis: cada usuário só enxerga e altera o próprio.
create policy profiles_select_own on public.profiles for select to authenticated using (auth_id = auth.uid());
create policy profiles_insert_own on public.profiles for insert to authenticated with check (auth_id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated using (auth_id = auth.uid()) with check (auth_id = auth.uid());

create policy consent_select_own on public.consent_events for select to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()));
create policy consent_insert_own on public.consent_events for insert to authenticated
  with check (profile_id in (select id from public.profiles where auth_id = auth.uid()));

-- Equipe: admin consulta a lista; ninguém altera pelo cliente (só servidor, auditado).
create policy staff_select_admin on public.staff_members for select to authenticated using (public.has_staff_role(array['admin']::staff_role[]));

-- Resultados: leitura pública; mutação só pelo coletor autorizado (service_role).
create policy modalities_public_read on public.modalities for select to anon, authenticated using (true);
create policy contests_public_read on public.contests for select to anon, authenticated using (true);
create policy segments_public_read on public.draw_segments for select to anon, authenticated using (true);
create policy prizes_public_read on public.prize_tiers for select to anon, authenticated using (true);

-- Auditoria e operação: só equipe autorizada lê; ninguém escreve pelo cliente.
create policy revisions_staff_read on public.result_revisions for select to authenticated
  using (public.has_staff_role(array['admin','results_operator']::staff_role[]));
create policy runs_staff_read on public.ingestion_runs for select to authenticated
  using (public.has_staff_role(array['admin','results_operator']::staff_role[]));
create policy audit_admin_read on public.audit_log for select to authenticated
  using (public.has_staff_role(array['admin']::staff_role[]));

-- Jogos: dono lê/escreve os seus. Conferências e prêmios: dono só lê (escrita pelo job no servidor).
create policy games_own on public.games for all to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()))
  with check (profile_id in (select id from public.profiles where auth_id = auth.uid()));
create policy entries_own on public.game_entries for all to authenticated
  using (game_id in (select g.id from public.games g join public.profiles p on p.id = g.profile_id where p.auth_id = auth.uid()))
  with check (game_id in (select g.id from public.games g join public.profiles p on p.id = g.profile_id where p.auth_id = auth.uid()));
create policy checks_own_read on public.game_checks for select to authenticated
  using (game_entry_id in (select e.id from public.game_entries e join public.games g on g.id = e.game_id join public.profiles p on p.id = g.profile_id where p.auth_id = auth.uid()));
create policy awards_own_read on public.awards for select to authenticated
  using (game_entry_id in (select e.id from public.game_entries e join public.games g on g.id = e.game_id join public.profiles p on p.id = g.profile_id where p.auth_id = auth.uid()));

-- Campos sensíveis do perfil não podem ser trocados pelo próprio usuário (telefone/verificação/aceites).
create or replace function public.protect_profile_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.phone_e164 is distinct from old.phone_e164
       or new.phone_verified_at is distinct from old.phone_verified_at
       or new.auth_id is distinct from old.auth_id
       or new.adult_declared_at is distinct from old.adult_declared_at then
      raise exception 'campo protegido: use o fluxo de verificação no servidor';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profiles_protect before update on public.profiles for each row execute function public.protect_profile_fields();

-- Revisões de resultado sempre geram trilha de auditoria.
create or replace function public.audit_result_revision() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (action, entity, entity_id, details)
  values ('result.revised', 'contest', new.contest_id::text, jsonb_build_object('actor', new.actor, 'reason', new.reason));
  return new;
end $$;
create trigger result_revisions_audit after insert on public.result_revisions for each row execute function public.audit_result_revision();
