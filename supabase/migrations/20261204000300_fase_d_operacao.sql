-- Fase D: assinaturas e webhooks, atendimento (fila, mensagens, anexos, transferências), bolões,
-- permissões da equipe, notificações, métricas, custos e feature flags. RLS deny-by-default em tudo.

-- ------------------------------------------------------------ assinaturas ---
create table public.checkouts (
  ref text primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  product text not null check (product in ('juntae-plus-mensal', 'juntae-plus-anual')),
  created_at timestamptz not null default now()
);
create table public.subscriptions (
  id bigint generated always as identity primary key,
  provider_ref text not null unique,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  product text not null,
  status text not null check (status in ('pending','active','canceled','past_due','refunded','chargeback','expired')),
  period_end timestamptz,
  last_event_at timestamptz not null,
  needs_review boolean not null default false,
  updated_at timestamptz not null default now()
);
create table public.webhook_events (
  external_id text primary key,                 -- idempotência: um processamento por id do provedor
  payload_hash text not null,
  type text not null,
  received_at timestamptz not null default now(),
  outcome text not null,
  subscription_ref text
);

-- ------------------------------------------------------------ equipe ---
create table public.role_permissions (
  role staff_role not null,
  permission text not null,
  primary key (role, permission)
);
insert into public.role_permissions (role, permission) values
  ('admin','dashboard.view'),('admin','users.view'),('admin','users.act'),('admin','subs.view'),('admin','subs.reconcile'),
  ('admin','funnel.view'),('admin','pools.manage'),('admin','support.queue'),('admin','support.supervise'),('admin','results.view'),
  ('admin','results.reprocess'),('admin','costs.view'),('admin','settings.manage'),('admin','staff.manage'),
  ('supervisor','dashboard.view'),('supervisor','users.view'),('supervisor','funnel.view'),('supervisor','pools.manage'),
  ('supervisor','support.queue'),('supervisor','support.supervise'),
  ('attendant','support.queue'),
  ('results_operator','results.view'),('results_operator','results.reprocess');

create or replace function public.has_permission(wanted text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_members s join role_permissions rp on rp.role = s.role
                 where s.auth_id = auth.uid() and s.active and rp.permission = wanted);
$$;
revoke all on function public.has_permission(text) from public;
grant execute on function public.has_permission(text) to anon, authenticated;

-- ------------------------------------------------------------ bolões e atendimento ---
create table public.pools (
  id text primary key,
  modality_id text not null references public.modalities(id),
  title text not null check (char_length(title) between 3 and 80),
  contest_number integer not null check (contest_number > 0),
  draw_date date not null,
  availability text not null check (availability in ('disponivel','ultimas','esgotado')),
  description text not null check (char_length(description) <= 400),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
create table public.operating_hours (
  weekday smallint not null check (weekday between 0 and 6),
  open_at time not null,
  close_at time not null check (close_at > open_at),
  primary key (weekday, open_at)
);
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  pool_id text not null references public.pools(id),
  state text not null default 'aguardando' check (state in ('aguardando','em_atendimento','encerrado')),
  agent_auth_id uuid,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  first_response_at timestamptz,
  closed_at timestamptz
);
create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author text not null check (author in ('user','agent','system')),
  author_auth_id uuid,
  body text not null check (char_length(body) <= 2000),
  attachment_id uuid,
  created_at timestamptz not null default now()
);
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  storage_path text not null,                   -- bucket privado; URL assinada de curta duração
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  uploaded_by uuid not null,
  created_at timestamptz not null default now()
);
create table public.queue_events (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  kind text not null check (kind in ('aberta','assumida','transferida','encerrada')),
  actor_auth_id uuid not null,
  to_agent_auth_id uuid,
  created_at timestamptz not null default now()
);

-- Assumir conversa: um único vencedor (UPDATE condicional atômico).
create or replace function public.claim_conversation(p_conversation uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_rows integer;
begin
  if not has_permission('support.queue') then raise exception 'sem_permissao'; end if;
  update conversations set state = 'em_atendimento', agent_auth_id = auth.uid(), claimed_at = now()
   where id = p_conversation and state = 'aguardando';
  get diagnostics v_rows = row_count;
  if v_rows = 1 then
    insert into queue_events (conversation_id, kind, actor_auth_id) values (p_conversation, 'assumida', auth.uid());
  end if;
  return v_rows = 1;
end $$;
revoke all on function public.claim_conversation(uuid) from public;
grant execute on function public.claim_conversation(uuid) to authenticated;

-- Transferência: responsável ou supervisor; destino precisa ser atendente ativo. Sempre registrada.
create or replace function public.transfer_conversation(p_conversation uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_agent uuid;
begin
  select agent_auth_id into v_agent from conversations where id = p_conversation and state = 'em_atendimento' for update;
  if not found then raise exception 'estado_invalido'; end if;
  if not (v_agent = auth.uid() or has_permission('support.supervise')) then raise exception 'sem_permissao'; end if;
  if not exists (select 1 from staff_members s join role_permissions rp on rp.role = s.role
                 where s.auth_id = p_to and s.active and rp.permission = 'support.queue') then raise exception 'destino_invalido'; end if;
  update conversations set agent_auth_id = p_to where id = p_conversation;
  insert into queue_events (conversation_id, kind, actor_auth_id, to_agent_auth_id) values (p_conversation, 'transferida', auth.uid(), p_to);
end $$;
revoke all on function public.transfer_conversation(uuid, uuid) from public;
grant execute on function public.transfer_conversation(uuid, uuid) to authenticated;

-- ------------------------------------------------------------ notificações, métricas, custos, flags ---
create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  modalities text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.notifications_sent (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  modality_id text not null,
  contest_number integer not null,
  sent_at timestamptz not null default now(),
  primary key (profile_id, modality_id, contest_number)   -- sem duplicatas
);
create table public.analytics_events (
  id bigint generated always as identity primary key,
  name text not null check (name in ('visita','onboarding_concluido','onboarding_pulado','instalacao_detectada','cadastro_verificado',
    'primeiro_ocr_valido','usuario_ativo','plus_visualizado','checkout_iniciado','pagamento_confirmado','cancelamento',
    'chat_aberto','chat_assumido','chat_encerrado')),
  actor text not null,                           -- id pseudônimo; nunca telefone
  props jsonb not null default '{}'::jsonb check (not (props ?| array['phone','telefone','numbers','numeros','name','nome'])),
  created_at timestamptz not null default now()
);
create table public.operational_costs (
  id bigint generated always as identity primary key,
  service text not null,
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  usage numeric not null default 0,
  amount numeric(12,2) not null default 0,
  budget numeric(12,2) not null default 0,
  unique (service, period)
);
create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  locked boolean not null default false,        -- travada até gate externo: nem admin altera
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create or replace function public.protect_locked_flags() returns trigger language plpgsql as $$
begin
  if old.locked and new.enabled is distinct from old.enabled and current_user <> 'service_role' and current_user <> 'postgres' then
    raise exception 'flag_travada_ate_gate';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger feature_flags_locked before update on public.feature_flags for each row execute function public.protect_locked_flags();

-- ------------------------------------------------------------ RLS ---
do $$ declare t text; begin
  foreach t in array array['checkouts','subscriptions','webhook_events','role_permissions','pools','operating_hours','conversations',
    'messages','attachments','queue_events','push_subscriptions','notifications_sent','analytics_events','operational_costs','feature_flags'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Assinaturas: dono lê; escrita só pelo servidor (service_role, após webhook verificado).
create policy checkouts_own_read on public.checkouts for select to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()));
create policy subs_own_read on public.subscriptions for select to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()) or public.has_permission('subs.view'));
create policy webhooks_admin_read on public.webhook_events for select to authenticated using (public.has_permission('subs.view'));

-- Bolões: publicados são públicos; gestão pela equipe com permissão.
create policy pools_public_read on public.pools for select to anon, authenticated using (published or public.has_permission('pools.manage'));
create policy pools_manage on public.pools for all to authenticated using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));
create policy hours_public_read on public.operating_hours for select to anon, authenticated using (true);
create policy hours_manage on public.operating_hours for all to authenticated using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));
create policy role_perms_read on public.role_permissions for select to authenticated using (public.has_permission('staff.manage'));

-- Conversas: dono vê a sua; atendente vê a fila aguardando e as atribuídas; supervisor vê todas.
create policy conv_select on public.conversations for select to authenticated using (
  profile_id in (select id from public.profiles where auth_id = auth.uid())
  or public.has_permission('support.supervise')
  or (public.has_permission('support.queue') and (state = 'aguardando' or agent_auth_id = auth.uid())));
create policy conv_insert_own on public.conversations for insert to authenticated with check (
  profile_id in (select id from public.profiles where auth_id = auth.uid()) and state = 'aguardando' and agent_auth_id is null);
-- Sem UPDATE direto: assumir/transferir só pelas funções; encerrar pelo servidor.

create policy msg_select on public.messages for select to authenticated using (
  conversation_id in (select id from public.conversations));   -- herda a visibilidade (RLS) de conversations
create policy msg_insert on public.messages for insert to authenticated with check (
  author_auth_id = auth.uid() and author in ('user','agent') and exists (
    select 1 from public.conversations c where c.id = conversation_id and c.state <> 'encerrado' and (
      (author = 'user' and c.profile_id in (select id from public.profiles where auth_id = auth.uid()))
      or (author = 'agent' and c.agent_auth_id = auth.uid()))));
create policy att_select on public.attachments for select to authenticated using (conversation_id in (select id from public.conversations));
create policy qe_select on public.queue_events for select to authenticated using (public.has_permission('support.supervise'));

create policy push_own on public.push_subscriptions for all to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()))
  with check (profile_id in (select id from public.profiles where auth_id = auth.uid()));
create policy notif_own_read on public.notifications_sent for select to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()));
create policy analytics_read on public.analytics_events for select to authenticated using (public.has_permission('funnel.view'));
create policy costs_read on public.operational_costs for select to authenticated using (public.has_permission('costs.view'));
create policy flags_read on public.feature_flags for select to anon, authenticated using (true);
create policy flags_manage on public.feature_flags for update to authenticated using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));
