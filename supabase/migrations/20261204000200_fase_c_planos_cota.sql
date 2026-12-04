-- Fase C: plano no perfil, limite de jogos Free no banco e cota mensal de leituras (OCR) atômica.
-- O banco é a última barreira: mesmo que o app falhe, as regras abaixo continuam valendo.

-- 1) Plano efetivo. Só o servidor (service_role, via webhook verificado na Fase D) altera.
alter table public.profiles add column plan text not null default 'free' check (plan in ('free', 'plus'));
alter table public.profiles add column plan_changed_at timestamptz;

create or replace function public.protect_profile_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.phone_e164 is distinct from old.phone_e164
       or new.phone_verified_at is distinct from old.phone_verified_at
       or new.auth_id is distinct from old.auth_id
       or new.adult_declared_at is distinct from old.adult_declared_at
       or new.plan is distinct from old.plan
       or new.plan_changed_at is distinct from old.plan_changed_at then
      raise exception 'campo protegido: use o fluxo do servidor';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- 2) Limite de jogos ativos do Free (5). Downgrade não apaga nada: bloqueia só novas inclusões.
--    A trava FOR UPDATE no perfil serializa inserções concorrentes do mesmo usuário.
create or replace function public.enforce_game_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan text;
  v_count integer;
begin
  select plan into v_plan from profiles where id = new.profile_id for update;
  if v_plan = 'free' then
    select count(*) into v_count from games where profile_id = new.profile_id and deleted_at is null;
    if v_count >= 5 then
      raise exception 'limite_jogos_free' using errcode = 'P0001', hint = 'O plano Free permite 5 jogos';
    end if;
  end if;
  return new;
end $$;
create trigger games_limit before insert on public.games for each row execute function public.enforce_game_limit();

-- Free guarda só o registro do jogo (sem números) para aplicar o limite; números ficam no aparelho.
-- Plus guarda game_entries (backup na nuvem). Bloqueia entries de Free pelo cliente.
-- Sem security definer: current_user precisa refletir o papel de quem grava (RLS já limita ao dono).
create or replace function public.enforce_cloud_entries() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') and not exists (
    select 1 from games g join profiles p on p.id = g.profile_id where g.id = new.game_id and p.plan = 'plus'
  ) then
    raise exception 'backup_na_nuvem_exige_plus' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger game_entries_plus before insert on public.game_entries for each row execute function public.enforce_cloud_entries();

-- 3) Cota mensal de leituras. Mês civil em America/Sao_Paulo, sem acúmulo.
create table public.scan_reservations (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  state text not null default 'reserved' check (state in ('reserved', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (profile_id, idempotency_key)
);
alter table public.scan_reservations enable row level security;
alter table public.scan_reservations force row level security;
create policy scans_own_read on public.scan_reservations for select to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()));
-- Sem policies de escrita: só as funções abaixo (executadas pelo servidor) gravam.

create or replace function public.scan_period(p_at timestamptz default now()) returns text language sql stable as $$
  select to_char(p_at at time zone 'America/Sao_Paulo', 'YYYY-MM');
$$;

-- Reserva atômica antes da leitura. Retorna (ok, reservation_id, used, scan_limit, replay).
create or replace function public.reserve_scan(p_profile uuid, p_key text, p_at timestamptz default now())
returns table (ok boolean, reservation_id bigint, used integer, scan_limit integer, replay boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_plan text;
  v_limit integer;
  v_period text := scan_period(p_at);
  v_used integer;
  v_existing scan_reservations;
begin
  select plan into v_plan from profiles where id = p_profile for update;  -- serializa o usuário
  if v_plan is null then raise exception 'perfil_inexistente'; end if;
  v_limit := case v_plan when 'plus' then 30 else 3 end;
  select count(*) into v_used from scan_reservations s where s.profile_id = p_profile and s.period = v_period and s.state <> 'cancelled';
  select * into v_existing from scan_reservations s where s.profile_id = p_profile and s.idempotency_key = p_key;
  if found and v_existing.period = v_period and v_existing.state <> 'cancelled' then
    return query select true, v_existing.id, v_used, v_limit, true; return;
  end if;
  if v_used >= v_limit then
    return query select false, null::bigint, v_used, v_limit, false; return;
  end if;
  if found then
    update scan_reservations set state = 'reserved', period = v_period, created_at = p_at, finished_at = null where id = v_existing.id;
    return query select true, v_existing.id, v_used + 1, v_limit, false; return;
  end if;
  insert into scan_reservations (profile_id, period, idempotency_key, created_at) values (p_profile, v_period, p_key, p_at)
    returning id into v_existing.id;
  return query select true, v_existing.id, v_used + 1, v_limit, false;
end $$;

create or replace function public.finish_scan(p_reservation bigint, p_success boolean) returns void
language sql security definer set search_path = public as $$
  update scan_reservations set state = case when p_success then 'completed' else 'cancelled' end, finished_at = now()
  where id = p_reservation and state = 'reserved';
$$;

revoke all on function public.reserve_scan(uuid, text, timestamptz) from public;
revoke all on function public.finish_scan(bigint, boolean) from public;
grant execute on function public.reserve_scan(uuid, text, timestamptz) to service_role;
grant execute on function public.finish_scan(bigint, boolean) to service_role;
