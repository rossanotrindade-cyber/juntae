-- =============================================================================
-- Fase E (parte 1): autenticação própria persistida no banco.
-- O Juntaê usa cadastro por código no WhatsApp com sessões próprias (não usa Supabase Auth).
-- Estas tabelas são acessadas SOMENTE pelo servidor: RLS ligado e forçado, sem nenhuma policy,
-- então anon/authenticated não leem nem escrevem nada aqui.
-- Códigos, tickets e tokens ficam apenas como HMAC (nunca o valor original).
-- =============================================================================

create table public.auth_otps (
  phone_e164 text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  sent_at timestamptz not null
);

-- Eventos de envio para rate limit por telefone e por IP (janela de 1 hora).
create table public.auth_send_events (
  id bigint generated always as identity primary key,
  key text not null,                      -- 'phone:+55...' ou 'ip:...'
  at timestamptz not null default now()
);
create index auth_send_events_key_at on public.auth_send_events (key, at);

create table public.auth_signup_tickets (
  ticket_hash text primary key,
  phone_e164 text not null,
  expires_at timestamptz not null
);

create table public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  family_id uuid not null,
  token_hash text not null unique,
  created_at timestamptz not null,
  family_created_at timestamptz not null,
  last_used_at timestamptz not null,
  rotated_at timestamptz,
  revoked_at timestamptz,
  user_agent text
);
create index auth_sessions_profile on public.auth_sessions (profile_id);
create index auth_sessions_family on public.auth_sessions (family_id);

-- Contador de envios de código (custos operacionais), sem dados pessoais.
create table public.auth_counters (
  name text primary key,
  value bigint not null default 0
);

do $$
declare t text;
begin
  foreach t in array array['auth_otps','auth_send_events','auth_signup_tickets','auth_sessions','auth_counters'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Momento do consentimento de marketing (o histórico completo fica em consent_events).
alter table public.profiles add column if not exists marketing_consent_at timestamptz;

-- Quem concedeu o papel de equipe (auditoria também registra).
alter table public.staff_members add column if not exists granted_by text;

-- Autor textual da ação (ex.: 'system:billing' ou id do perfil), além do auth_id quando houver.
alter table public.audit_log add column if not exists actor text;
create index if not exists audit_log_created on public.audit_log (created_at desc);

-- -----------------------------------------------------------------------------
-- Registro de jogos usado pelo servidor (limite do Free e backup do Plus).
-- Free: só o registro (id, modalidade, datas), sem números. Plus: jogo completo em "game".
-- O id é gerado no aparelho (permite sincronizar sem duplicar).
-- -----------------------------------------------------------------------------
create table public.game_records (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8,64}$'),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  modality text not null,
  rules_version text not null,
  game jsonb,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
create index game_records_profile on public.game_records (profile_id, created_at desc);
alter table public.game_records enable row level security;
alter table public.game_records force row level security;
create policy game_records_own_read on public.game_records for select to authenticated
  using (profile_id in (select id from public.profiles where auth_id = auth.uid()));
-- Escrita só pelo servidor, que aplica o limite do plano com trava no perfil.

-- -----------------------------------------------------------------------------
-- Modalidades (estrutura de sorteio fica no código; rules_verified_at nulo = não conferido na fonte).
-- -----------------------------------------------------------------------------
insert into public.modalities (id, name, rules, rules_version) values
  ('mega-sena', 'Mega-Sena', '{}', 'fase-a-1'), ('lotofacil', 'Lotofácil', '{}', 'fase-a-1'),
  ('quina', 'Quina', '{}', 'fase-a-1'), ('lotomania', 'Lotomania', '{}', 'fase-a-1'),
  ('timemania', 'Timemania', '{}', 'fase-a-1'), ('dupla-sena', 'Dupla Sena', '{}', 'fase-a-1'),
  ('federal', 'Federal', '{}', 'fase-a-1'), ('loteca', 'Loteca', '{}', 'fase-a-1'),
  ('dia-de-sorte', 'Dia de Sorte', '{}', 'fase-a-1'), ('super-sete', 'Super Sete', '{}', 'fase-a-1'),
  ('mais-milionaria', '+Milionária', '{}', 'fase-a-1')
on conflict (id) do nothing;

-- Bolões: marcação de demonstração e vitrine inicial fictícia (mesma das fixtures).
alter table public.pools add column if not exists demo boolean not null default true;
insert into public.pools (id, modality_id, title, contest_number, draw_date, availability, description, published, demo, updated_at) values
  ('demo-ms-1', 'mega-sena', 'Bolão Mega-Sena (demonstração)', 1031, '2026-12-05', 'disponivel', 'Exemplo fictício de bolão administrado. O atendimento humano explica as regras e condições.', true, true, 'epoch'),
  ('demo-lf-1', 'lotofacil', 'Bolão Lotofácil (demonstração)', 2031, '2026-12-04', 'ultimas', 'Exemplo fictício. Disponibilidade apenas indicativa.', true, true, 'epoch'),
  ('demo-qn-1', 'quina', 'Bolão Quina (demonstração)', 3031, '2026-12-04', 'esgotado', 'Exemplo fictício de bolão encerrado.', true, true, 'epoch')
on conflict (id) do nothing;

-- Configurações ajustáveis pelo admin (horários, textos, flags não travadas), como documento único.
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
alter table public.app_settings force row level security;
revoke all on public.app_settings from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Atendimento: campos usados pelo servidor (nome exibido ao atendente, não lidas) e anexo no banco.
-- Anexos: imagem de até 5 MB guardada em bytea (privada; só o servidor lê e confere permissão).
-- Migrar para Storage privado com URL assinada quando o volume justificar.
-- -----------------------------------------------------------------------------
alter table public.conversations add column if not exists user_name text not null default '';
alter table public.conversations add column if not exists unread_user integer not null default 0;
alter table public.conversations add column if not exists unread_agent integer not null default 0;
alter table public.attachments alter column storage_path drop not null;
alter table public.attachments add column if not exists data bytea;
create index if not exists conversations_profile on public.conversations (profile_id, created_at desc);
create index if not exists conversations_state on public.conversations (state, created_at);
create index if not exists messages_conversation on public.messages (conversation_id, id);

-- -----------------------------------------------------------------------------
-- Notificações: preferências (opt-in) e caixa de saída do mock; métricas: eventos "uma vez por ator".
-- -----------------------------------------------------------------------------
create table public.push_prefs (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  modalities text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.notifications_sent add column if not exists title text;
alter table public.notifications_sent add column if not exists body text;
alter table public.notifications_sent add column if not exists url text;

create table public.analytics_firsts (
  name text not null,
  actor text not null,
  primary key (name, actor)
);
create index if not exists analytics_events_created on public.analytics_events (created_at);

do $$
declare t text;
begin
  foreach t in array array['push_prefs','analytics_firsts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
