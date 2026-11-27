-- =====================================================================
-- Lobo & Magalhães Advocacia — Sistema de gestão jurídica
-- Migração da Etapa 1: autenticação, perfis/permissões, clientes,
-- processos (base), andamentos, anotações, documentos e auditoria.
--
-- Princípios:
--  * Toda regra de acesso é aplicada no banco (RLS + triggers), nunca
--    apenas na interface.
--  * Não há exclusão física de clientes, andamentos ou documentos:
--    apenas exclusão lógica (deleted_at), com auditoria.
--  * O usuário responsável por cada registro é definido pelo servidor
--    (auth.uid()), nunca pelo navegador.
-- =====================================================================

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm  with schema extensions;

-- ---------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------
create or replace function public.f_unaccent(text) returns text
language sql immutable parallel safe strict
set search_path = ''
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, $1) $$;

create or replace function public.only_digits(text) returns text
language sql immutable parallel safe
set search_path = ''
as $$ select nullif(regexp_replace(coalesce($1, ''), '\D', '', 'g'), '') $$;

-- ---------------------------------------------------------------------
-- Perfis, papéis e permissões
-- ---------------------------------------------------------------------
create type public.app_role as enum ('admin', 'advogada', 'assistente');

create table public.office_settings (
  id                   boolean primary key default true check (id),
  office_name          text not null default 'Lobo & Magalhães Advocacia',
  logo_url             text,
  primary_color        text not null default '#8a6a3b' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  idle_timeout_minutes int  not null default 30 check (idle_timeout_minutes between 5 and 480),
  require_mfa          boolean not null default false,
  stale_days           int  not null default 30 check (stale_days between 1 and 365),
  updated_at           timestamptz not null default now(),
  updated_by           uuid
);
insert into public.office_settings default values;

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  email       text,
  role        public.app_role not null default 'assistente',
  active      boolean not null default false,
  -- Sobrescritas individuais: {"view_private_notes": true, ...}
  permissions jsonb not null default '{}'::jsonb,
  -- Preferências de notificação (usadas na Etapa 2)
  notification_prefs jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Permissões padrão por papel. A administradora sempre tem tudo.
create or replace function public.role_default_perm(r public.app_role, p text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when r = 'admin' then true
    when r = 'advogada' then p in (
      'view_private_notes', 'delete_movements', 'delete_documents',
      'view_audit', 'export_data')
    else false  -- assistente: nada além do básico
  end
$$;

-- MFA: quando o escritório exige dois fatores, a sessão precisa ser AAL2.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select not coalesce((select s.require_mfa from public.office_settings s), false)
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
  ) and public.mfa_ok()
$$;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when pr.role = 'admin' then true
                else coalesce((pr.permissions ->> p)::boolean,
                              public.role_default_perm(pr.role, p)) end
    from public.profiles pr
    where pr.id = auth.uid() and pr.active
  ), false) and public.mfa_ok()
$$;

-- Permissões efetivas do usuário logado (usado pela interface)
create or replace function public.my_permissions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, public.has_perm(k)), '{}'::jsonb)
  from unnest(array['view_private_notes','delete_movements','delete_documents',
                    'delete_clients','view_audit','manage_settings','manage_team',
                    'view_financial','export_data']) as k
$$;

-- Novo usuário em auth.users → perfil. O primeiro usuário vira administradora
-- ativa; os demais nascem INATIVOS até serem liberados pela administração
-- (protege o sistema mesmo se o cadastro público for habilitado por engano).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_user boolean;
begin
  perform pg_advisory_xact_lock(4242);
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, email, full_name, role, active)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
          case when first_user then 'admin'::public.app_role else 'assistente'::public.app_role end,
          first_user);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Somente quem gerencia a equipe altera papel, status e permissões.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.role is distinct from old.role
      or new.active is distinct from old.active
      or new.permissions is distinct from old.permissions
      or new.email is distinct from old.email)
     and auth.uid() is not null   -- sem uid = service_role/servidor (confiável)
     and not public.has_perm('manage_team') then
    raise exception 'Sem permissão para alterar papel, status ou permissões.';
  end if;
  if old.id = auth.uid() and old.role = 'admin'
     and (new.role <> 'admin' or not new.active)
     and (select count(*) from public.profiles where role = 'admin' and active) <= 1 then
    raise exception 'O sistema precisa de ao menos uma administradora ativa.';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------
-- Tabelas de apoio (personalizáveis em Configurações)
-- ---------------------------------------------------------------------
create table public.client_statuses (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  color     text not null default '#64748b',
  position  int  not null default 0,
  is_final  boolean not null default false,  -- conta como "finalizado/arquivado"
  active    boolean not null default true
);

create table public.movement_categories (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  color     text not null default '#64748b',
  position  int  not null default 0,
  active    boolean not null default true
);

create table public.practice_areas (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  color     text not null default '#64748b',
  position  int  not null default 0,
  active    boolean not null default true
);

create table public.demand_types (
  id        uuid primary key default gen_random_uuid(),
  area_id   uuid not null references public.practice_areas (id) on delete cascade,
  name      text not null,
  position  int  not null default 0,
  active    boolean not null default true,
  unique (area_id, name)
);

create table public.folder_templates (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  position  int  not null default 0,
  active    boolean not null default true
);

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
create table public.clients (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null check (length(trim(full_name)) > 1),
  photo_path         text,
  cpf                text check (cpf ~ '^\d{11}$'),
  rg                 text,
  birth_date         date,
  nationality        text default 'Brasileira',
  marital_status     text,
  profession         text,
  phone              text,
  whatsapp           text,
  phone_message      text,
  phone_message_contact text,
  email              text,
  cep                text,
  street             text,
  street_number      text,
  complement         text,
  neighborhood       text,
  city               text,
  state              text,
  legal_rep_name     text,
  legal_rep_cpf      text,
  legal_rep_relationship text,
  legal_rep_phone    text,
  legal_rep_details  text,
  entry_date         date not null default (now() at time zone 'America/Fortaleza')::date,
  referral_source    text,
  responsible_id     uuid references public.profiles (id),
  practice_area_id   uuid references public.practice_areas (id),
  demand_type_id     uuid references public.demand_types (id),
  status_id          uuid references public.client_statuses (id),
  tags               text[] not null default '{}',
  last_movement_at   timestamptz,
  created_by         uuid references public.profiles (id),
  updated_by         uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  deleted_by         uuid references public.profiles (id)
);

-- CPF único entre clientes não excluídos (bloqueia duplicidade no banco)
create unique index clients_cpf_unique on public.clients (cpf) where deleted_at is null and cpf is not null;
create index clients_name_trgm on public.clients using gin (public.f_unaccent(full_name) extensions.gin_trgm_ops);
create index clients_rep_trgm  on public.clients using gin (public.f_unaccent(coalesce(legal_rep_name, '')) extensions.gin_trgm_ops);
create index clients_status    on public.clients (status_id) where deleted_at is null;
create index clients_resp      on public.clients (responsible_id) where deleted_at is null;
create index clients_tags      on public.clients using gin (tags);

-- ---------------------------------------------------------------------
-- Processos e requerimentos
-- ---------------------------------------------------------------------
create table public.cases (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null references public.clients (id),
  kind             text not null default 'administrativo' check (kind in ('administrativo', 'judicial', 'extrajudicial')),
  practice_area_id uuid references public.practice_areas (id),
  demand_type_id   uuid references public.demand_types (id),
  title            text not null,              -- tipo de ação ou benefício
  process_number   text,
  benefit_number   text,                       -- NB
  admin_protocol   text,
  der              date,
  filing_date      date,
  court            text,
  court_division   text,
  admin_body       text,
  opposing_party   text,
  responsible_id   uuid references public.profiles (id),
  phase            text,
  status           text,
  claim_value      numeric(14, 2),
  last_movement_at timestamptz,
  notes            text,
  created_by       uuid references public.profiles (id),
  updated_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  deleted_by       uuid references public.profiles (id)
);
create index cases_client on public.cases (client_id) where deleted_at is null;
create index cases_numbers on public.cases using gin (
  (coalesce(public.only_digits(process_number), '') || ' ' ||
   coalesce(public.only_digits(benefit_number), '') || ' ' ||
   coalesce(public.only_digits(admin_protocol), '')) extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------
-- Andamentos (linha do tempo)
-- ---------------------------------------------------------------------
create table public.movements (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients (id),
  case_id      uuid references public.cases (id),
  category_id  uuid references public.movement_categories (id),
  title        text,
  occurred_at  timestamptz not null default now(),
  body_html    text not null default '',
  body_text    text not null default '',   -- versão sem formatação, para busca
  pinned       boolean not null default false,
  author_id    uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (id),
  edit_count   int not null default 0,
  deleted_at   timestamptz,
  deleted_by   uuid references public.profiles (id),
  delete_reason text
);
create index movements_client on public.movements (client_id, occurred_at desc) where deleted_at is null;
create index movements_recent on public.movements (created_at desc) where deleted_at is null;
create index movements_text_trgm on public.movements using gin (public.f_unaccent(body_text || ' ' || coalesce(title, '')) extensions.gin_trgm_ops);

create table public.movement_revisions (
  id           uuid primary key default gen_random_uuid(),
  movement_id  uuid not null references public.movements (id),
  title        text,
  body_html    text,
  category_id  uuid,
  case_id      uuid,
  occurred_at  timestamptz,
  edited_by    uuid references public.profiles (id),
  edited_at    timestamptz not null default now()
);
create index movement_revisions_mov on public.movement_revisions (movement_id, edited_at desc);

-- ---------------------------------------------------------------------
-- Anotações (uma geral e uma privada por cliente)
-- ---------------------------------------------------------------------
create table public.client_notes (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id),
  is_private  boolean not null default false,
  content_html text not null default '',
  updated_by  uuid references public.profiles (id),
  updated_at  timestamptz not null default now(),
  unique (client_id, is_private)
);

-- ---------------------------------------------------------------------
-- Documentos
-- ---------------------------------------------------------------------
create table public.document_folders (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients (id),
  parent_id  uuid references public.document_folders (id),
  name       text not null,
  position   int not null default 0,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index document_folders_client on public.document_folders (client_id);

create table public.documents (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients (id),
  folder_id    uuid references public.document_folders (id),
  case_id      uuid references public.cases (id),
  movement_id  uuid references public.movements (id),
  name         text not null,
  storage_path text not null unique,
  mime_type    text,
  size_bytes   bigint,
  uploaded_by  uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  deleted_by   uuid references public.profiles (id),
  constraint documents_path_matches_client check (storage_path like 'clientes/' || client_id::text || '/%')
);
create index documents_client on public.documents (client_id, created_at desc) where deleted_at is null;
create index documents_movement on public.documents (movement_id) where movement_id is not null;

-- ---------------------------------------------------------------------
-- Auditoria e registro de acessos
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  table_name  text not null,
  record_id   text,
  client_id   uuid,
  action      text not null,  -- insert | update | soft_delete | restore | delete
  changed     text[],
  old_data    jsonb,
  new_data    jsonb
);
create index audit_client on public.audit_log (client_id, at desc);
create index audit_at on public.audit_log (at desc);

create table public.access_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  user_id    uuid,
  action     text not null,   -- login | view_client | download | export | print
  client_id  uuid,
  details    jsonb
);
create index access_log_at on public.access_log (at desc);

-- ---------------------------------------------------------------------
-- Triggers genéricos
-- ---------------------------------------------------------------------

-- Carimba autoria e datas. O navegador nunca define o responsável.
create or replace function public.stamp_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new);
begin
  if tg_op = 'INSERT' then
    if j ? 'created_by'  then new := jsonb_populate_record(new, jsonb_build_object('created_by', auth.uid())); end if;
    if j ? 'author_id'   then new := jsonb_populate_record(new, jsonb_build_object('author_id', auth.uid())); end if;
    if j ? 'uploaded_by' then new := jsonb_populate_record(new, jsonb_build_object('uploaded_by', auth.uid())); end if;
    if j ? 'created_at'  then new := jsonb_populate_record(new, jsonb_build_object('created_at', now())); end if;
  else
    -- autoria original é imutável
    if j ? 'created_by'  then new := jsonb_populate_record(new, jsonb_build_object('created_by', to_jsonb(old) -> 'created_by')); end if;
    if j ? 'author_id'   then new := jsonb_populate_record(new, jsonb_build_object('author_id', to_jsonb(old) -> 'author_id')); end if;
    if j ? 'uploaded_by' then new := jsonb_populate_record(new, jsonb_build_object('uploaded_by', to_jsonb(old) -> 'uploaded_by')); end if;
    if j ? 'created_at'  then new := jsonb_populate_record(new, jsonb_build_object('created_at', to_jsonb(old) -> 'created_at')); end if;
  end if;
  if j ? 'updated_by' then new := jsonb_populate_record(new, jsonb_build_object('updated_by', auth.uid())); end if;
  if j ? 'updated_at' then new := jsonb_populate_record(new, jsonb_build_object('updated_at', now())); end if;
  return new;
end $$;

-- Exclusão lógica exige permissão específica (tg_argv[0]).
create or replace function public.guard_soft_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare was_deleted boolean := (to_jsonb(old) ->> 'deleted_at') is not null;
        is_deleted  boolean := (to_jsonb(new) ->> 'deleted_at') is not null;
begin
  if was_deleted <> is_deleted then
    if auth.uid() is not null and not public.has_perm(tg_argv[0]) then
      raise exception 'Sem permissão para excluir/restaurar este registro.';
    end if;
    if to_jsonb(new) ? 'deleted_by' then
      new := jsonb_populate_record(new, jsonb_build_object(
        'deleted_by', case when is_deleted then to_jsonb(auth.uid()) else 'null'::jsonb end));
    end if;
    if is_deleted then
      new := jsonb_populate_record(new, jsonb_build_object('deleted_at', now()));
    end if;
  elsif was_deleted and is_deleted then
    raise exception 'Registro excluído não pode ser alterado. Restaure-o primeiro.';
  end if;
  return new;
end $$;

-- Auditoria de todas as alterações.
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  act text := lower(tg_op);
  diff text[];
  cid uuid;
begin
  if tg_op = 'UPDATE' then
    select array_agg(key) into diff
    from jsonb_each(n) e
    where e.value is distinct from o -> e.key
      and e.key not in ('updated_at', 'updated_by', 'edit_count', 'last_movement_at');
    if diff is null then return new; end if;
    if (o ->> 'deleted_at') is null and (n ->> 'deleted_at') is not null then act := 'soft_delete';
    elsif (o ->> 'deleted_at') is not null and (n ->> 'deleted_at') is null then act := 'restore';
    end if;
  end if;
  cid := coalesce((coalesce(n, o) ->> 'client_id')::uuid,
                  case when tg_table_name = 'clients' then (coalesce(n, o) ->> 'id')::uuid end);
  -- Conteúdo de anotação privada não vai para a auditoria geral
  if tg_table_name = 'client_notes' and (coalesce(n, o) ->> 'is_private')::boolean then
    o := o - 'content_html'; n := n - 'content_html';
  end if;
  insert into public.audit_log (actor_id, table_name, record_id, client_id, action, changed, old_data, new_data)
  values (auth.uid(), tg_table_name, coalesce(n, o) ->> 'id', cid, act, diff, o, n);
  return coalesce(new, old);
end $$;

-- Revisões de andamento + atualização do "último andamento"
create or replace function public.movement_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.deleted_at is null and new.deleted_at is null and (
       new.body_html   is distinct from old.body_html
    or new.title       is distinct from old.title
    or new.category_id is distinct from old.category_id
    or new.case_id     is distinct from old.case_id
    or new.occurred_at is distinct from old.occurred_at) then
    insert into public.movement_revisions (movement_id, title, body_html, category_id, case_id, occurred_at, edited_by)
    values (old.id, old.title, old.body_html, old.category_id, old.case_id, old.occurred_at, auth.uid());
    new.edit_count := old.edit_count + 1;
  end if;
  if new.client_id <> old.client_id then
    raise exception 'Um andamento não pode ser movido para outro cliente.';
  end if;
  return new;
end $$;

create or replace function public.refresh_last_movement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid uuid := coalesce(new.client_id, old.client_id);
        kid uuid;
begin
  update public.clients c set last_movement_at = (
    select max(m.occurred_at) from public.movements m where m.client_id = cid and m.deleted_at is null)
  where c.id = cid;
  foreach kid in array array_remove(array[new.case_id, old.case_id], null) loop
    update public.cases k set last_movement_at = (
      select max(m.occurred_at) from public.movements m where m.case_id = kid and m.deleted_at is null)
    where k.id = kid;
  end loop;
  return null;
end $$;

-- Pastas iniciais para cada novo cliente
create or replace function public.create_default_folders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.document_folders (client_id, name, position, created_by)
  select new.id, t.name, t.position, auth.uid()
  from public.folder_templates t where t.active;
  return null;
end $$;

-- Ligações dos triggers
create trigger clients_stamp   before insert or update on public.clients   for each row execute function public.stamp_row();
create trigger cases_stamp     before insert or update on public.cases     for each row execute function public.stamp_row();
create trigger movements_stamp before insert or update on public.movements for each row execute function public.stamp_row();
create trigger notes_stamp     before insert or update on public.client_notes for each row execute function public.stamp_row();
create trigger folders_stamp   before insert or update on public.document_folders for each row execute function public.stamp_row();
create trigger documents_stamp before insert or update on public.documents for each row execute function public.stamp_row();

create trigger clients_softdel   before update on public.clients   for each row execute function public.guard_soft_delete('delete_clients');
create trigger cases_softdel     before update on public.cases     for each row execute function public.guard_soft_delete('delete_clients');
create trigger movements_softdel before update on public.movements for each row execute function public.guard_soft_delete('delete_movements');
create trigger documents_softdel before update on public.documents for each row execute function public.guard_soft_delete('delete_documents');
create trigger folders_softdel   before update on public.document_folders for each row execute function public.guard_soft_delete('delete_documents');

create trigger movements_revision before update on public.movements for each row execute function public.movement_before_update();
create trigger movements_last after insert or update or delete on public.movements for each row execute function public.refresh_last_movement();
create trigger clients_folders after insert on public.clients for each row execute function public.create_default_folders();

create trigger clients_audit   after insert or update or delete on public.clients   for each row execute function public.audit_row();
create trigger cases_audit     after insert or update or delete on public.cases     for each row execute function public.audit_row();
create trigger movements_audit after insert or update or delete on public.movements for each row execute function public.audit_row();
create trigger notes_audit     after insert or update or delete on public.client_notes for each row execute function public.audit_row();
create trigger documents_audit after insert or update or delete on public.documents for each row execute function public.audit_row();
create trigger folders_audit   after insert or update or delete on public.document_folders for each row execute function public.audit_row();
create trigger profiles_audit  after update on public.profiles for each row execute function public.audit_row();
create trigger settings_audit  after update on public.office_settings for each row execute function public.audit_row();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.office_settings     enable row level security;
alter table public.profiles            enable row level security;
alter table public.client_statuses     enable row level security;
alter table public.movement_categories enable row level security;
alter table public.practice_areas      enable row level security;
alter table public.demand_types        enable row level security;
alter table public.folder_templates    enable row level security;
alter table public.clients             enable row level security;
alter table public.cases               enable row level security;
alter table public.movements           enable row level security;
alter table public.movement_revisions  enable row level security;
alter table public.client_notes        enable row level security;
alter table public.document_folders    enable row level security;
alter table public.documents           enable row level security;
alter table public.audit_log           enable row level security;
alter table public.access_log          enable row level security;

-- Nada é acessível sem login.
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Configurações do escritório: qualquer usuário logado lê (nome, cor, logo).
create policy settings_read on public.office_settings for select to authenticated using (true);
create policy settings_write on public.office_settings for update to authenticated
  using (public.has_perm('manage_settings')) with check (public.has_perm('manage_settings'));

-- Perfis
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_member());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_perm('manage_team'))
  with check (id = auth.uid() or public.has_perm('manage_team'));

-- Tabelas de apoio: leitura para a equipe, escrita para quem gerencia configurações
do $$
declare t text;
begin
  foreach t in array array['client_statuses','movement_categories','practice_areas','demand_types','folder_templates'] loop
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (public.is_member())', t);
    execute format('create policy %1$s_ins on public.%1$s for insert to authenticated with check (public.has_perm(''manage_settings''))', t);
    execute format('create policy %1$s_upd on public.%1$s for update to authenticated using (public.has_perm(''manage_settings'')) with check (public.has_perm(''manage_settings''))', t);
    execute format('create policy %1$s_del on public.%1$s for delete to authenticated using (public.has_perm(''manage_settings''))', t);
  end loop;
end $$;

-- Clientes (sem DELETE físico)
create policy clients_read on public.clients for select to authenticated
  using (public.is_member() and (deleted_at is null or public.has_perm('delete_clients')));
create policy clients_ins on public.clients for insert to authenticated
  with check (public.is_member() and deleted_at is null);
create policy clients_upd on public.clients for update to authenticated
  using (public.is_member()) with check (public.is_member());

-- Processos
create policy cases_read on public.cases for select to authenticated
  using (public.is_member() and (deleted_at is null or public.has_perm('delete_clients')));
create policy cases_ins on public.cases for insert to authenticated
  with check (public.is_member() and deleted_at is null);
create policy cases_upd on public.cases for update to authenticated
  using (public.is_member()) with check (public.is_member());

-- Andamentos: qualquer integrante registra; edita quem registrou ou a administração
create policy movements_read on public.movements for select to authenticated
  using (public.is_member() and (deleted_at is null or public.has_perm('delete_movements')));
create policy movements_ins on public.movements for insert to authenticated
  with check (public.is_member() and deleted_at is null);
create policy movements_upd on public.movements for update to authenticated
  using (public.is_member() and (author_id = auth.uid() or public.has_perm('delete_movements')
                                 or public.has_perm('manage_team')))
  with check (public.is_member());
-- fixar/desafixar é permitido a todos via função dedicada (abaixo)

create policy movement_revisions_read on public.movement_revisions for select to authenticated
  using (public.is_member());

-- Anotações (privadas só com permissão)
create policy notes_read on public.client_notes for select to authenticated
  using (public.is_member() and (not is_private or public.has_perm('view_private_notes')));
create policy notes_ins on public.client_notes for insert to authenticated
  with check (public.is_member() and (not is_private or public.has_perm('view_private_notes')));
create policy notes_upd on public.client_notes for update to authenticated
  using (public.is_member() and (not is_private or public.has_perm('view_private_notes')))
  with check (public.is_member() and (not is_private or public.has_perm('view_private_notes')));

-- Pastas e documentos
create policy folders_read on public.document_folders for select to authenticated
  using (public.is_member() and deleted_at is null);
create policy folders_ins on public.document_folders for insert to authenticated
  with check (public.is_member());
create policy folders_upd on public.document_folders for update to authenticated
  using (public.is_member()) with check (public.is_member());

create policy documents_read on public.documents for select to authenticated
  using (public.is_member() and (deleted_at is null or public.has_perm('delete_documents')));
create policy documents_ins on public.documents for insert to authenticated
  with check (public.is_member() and deleted_at is null);
create policy documents_upd on public.documents for update to authenticated
  using (public.is_member()) with check (public.is_member());

-- Auditoria: somente leitura e somente com permissão. Escrita só via trigger.
create policy audit_read on public.audit_log for select to authenticated
  using (public.has_perm('view_audit'));
create policy access_read on public.access_log for select to authenticated
  using (public.has_perm('manage_team'));

-- ---------------------------------------------------------------------
-- Funções expostas à aplicação
-- ---------------------------------------------------------------------

-- Fixar andamento (qualquer integrante pode fixar/desafixar)
create or replace function public.toggle_movement_pin(p_id uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Acesso negado.'; end if;
  update public.movements set pinned = p_pinned where id = p_id and deleted_at is null;
end $$;

-- Registro de acesso (visualização de pasta, download, exportação, impressão)
create or replace function public.log_access(p_action text, p_client uuid default null, p_details jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.access_log (user_id, action, client_id, details)
  values (auth.uid(), left(p_action, 40), p_client, p_details);
end $$;

-- Busca de clientes com filtros combinados e paginação.
-- SECURITY INVOKER: as políticas RLS continuam valendo.
create or replace function public.search_clients(
  p_q text default null,
  p_status uuid default null,
  p_responsible uuid default null,
  p_area uuid default null,
  p_demand uuid default null,
  p_referral text default null,
  p_tag text default null,
  p_stale_days int default null,
  p_created_from date default null,
  p_created_to date default null,
  p_final boolean default null,
  p_sort text default 'name',
  p_limit int default 25,
  p_offset int default 0)
returns table (
  id uuid, full_name text, cpf text, phone text, whatsapp text, legal_rep_name text,
  status_id uuid, responsible_id uuid, practice_area_id uuid, demand_type_id uuid,
  tags text[], referral_source text, last_movement_at timestamptz, created_at timestamptz,
  total_count bigint)
language sql stable security invoker set search_path = public, extensions as $$
  with q as (
    select nullif(trim(p_q), '') as t,
           public.only_digits(p_q) as d
  )
  select c.id, c.full_name, c.cpf, c.phone, c.whatsapp, c.legal_rep_name,
         c.status_id, c.responsible_id, c.practice_area_id, c.demand_type_id,
         c.tags, c.referral_source, c.last_movement_at, c.created_at,
         count(*) over () as total_count
  from public.clients c, q
  where c.deleted_at is null
    and (q.t is null
         or public.f_unaccent(c.full_name) ilike '%' || public.f_unaccent(q.t) || '%'
         or public.f_unaccent(coalesce(c.legal_rep_name, '')) ilike '%' || public.f_unaccent(q.t) || '%'
         or (length(coalesce(q.d, '')) >= 3 and (
                c.cpf like '%' || q.d || '%'
             or coalesce(c.phone, '') like '%' || q.d || '%'
             or coalesce(c.whatsapp, '') like '%' || q.d || '%'
             or coalesce(c.phone_message, '') like '%' || q.d || '%'
             or exists (select 1 from public.cases k
                        where k.client_id = c.id and k.deleted_at is null
                          and (coalesce(public.only_digits(k.process_number), '') || ' ' ||
                               coalesce(public.only_digits(k.benefit_number), '') || ' ' ||
                               coalesce(public.only_digits(k.admin_protocol), '')) like '%' || q.d || '%'))))
    and (p_status is null or c.status_id = p_status)
    and (p_responsible is null or c.responsible_id = p_responsible)
    and (p_area is null or c.practice_area_id = p_area)
    and (p_demand is null or c.demand_type_id = p_demand)
    and (p_referral is null or public.f_unaccent(coalesce(c.referral_source, '')) ilike '%' || public.f_unaccent(p_referral) || '%')
    and (p_tag is null or p_tag = any (c.tags))
    and (p_stale_days is null or coalesce(c.last_movement_at, c.created_at) < now() - make_interval(days => p_stale_days))
    and (p_created_from is null or c.entry_date >= p_created_from)
    and (p_created_to is null or c.entry_date <= p_created_to)
    and (p_final is null or p_final = coalesce((select st.is_final from public.client_statuses st where st.id = c.status_id), false))
  order by
    case when p_sort = 'recent'   then c.created_at end desc nulls last,
    case when p_sort = 'movement' then coalesce(c.last_movement_at, c.created_at) end desc,
    case when p_sort = 'stale'    then coalesce(c.last_movement_at, c.created_at) end asc,
    public.f_unaccent(c.full_name)
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
$$;

-- CPF já cadastrado? (para aviso de duplicidade antes de salvar)
create or replace function public.find_client_by_cpf(p_cpf text, p_exclude uuid default null)
returns table (id uuid, full_name text)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.full_name from public.clients c
  where c.cpf = public.only_digits(p_cpf) and c.deleted_at is null
    and (p_exclude is null or c.id <> p_exclude)
  limit 1
$$;

-- Indicadores do painel
create or replace function public.dashboard_stats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with s as (select stale_days from public.office_settings),
  c as (
    select c.*, st.name as status_name, coalesce(st.is_final, false) as is_final
    from public.clients c left join public.client_statuses st on st.id = c.status_id
    where c.deleted_at is null
  ),
  month_start as (select date_trunc('month', now() at time zone 'America/Fortaleza')::date as d)
  select jsonb_build_object(
    'total_clients',      (select count(*) from c),
    'active_clients',     (select count(*) from c where not is_final),
    'new_this_month',     (select count(*) from c, month_start where c.entry_date >= month_start.d),
    'awaiting_docs',      (select count(*) from c where status_name = 'Aguardando documentação'),
    'awaiting_protocol',  (select count(*) from c where status_name = 'Aguardando protocolo'),
    'benefit_granted',    (select count(*) from c where status_name = 'Benefício concedido'),
    'finished',           (select count(*) from c where is_final),
    'stale_clients',      (select count(*) from c, s where not is_final
                             and coalesce(c.last_movement_at, c.created_at) < now() - make_interval(days => s.stale_days)),
    'stale_days',         (select stale_days from s),
    'judicial_cases',     (select count(*) from public.cases k where k.deleted_at is null and k.kind = 'judicial'),
    'admin_cases',        (select count(*) from public.cases k where k.deleted_at is null and k.kind = 'administrativo'),
    'movements_month',    (select count(*) from public.movements m, month_start
                             where m.deleted_at is null and m.created_at >= month_start.d)
  )
$$;

-- LGPD: exportação completa dos dados de um titular
create or replace function public.export_client_data(p_client uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare r jsonb;
begin
  if not public.has_perm('export_data') then raise exception 'Sem permissão para exportar dados.'; end if;
  select jsonb_build_object(
    'exportado_em', now(),
    'cliente', to_jsonb(c) - 'photo_path',
    'processos', coalesce((select jsonb_agg(to_jsonb(k)) from public.cases k where k.client_id = c.id and k.deleted_at is null), '[]'),
    'andamentos', coalesce((select jsonb_agg(jsonb_build_object('data', m.occurred_at, 'titulo', m.title, 'texto', m.body_text,
                    'categoria', mc.name, 'registrado_por', p.full_name) order by m.occurred_at)
                   from public.movements m left join public.movement_categories mc on mc.id = m.category_id
                   left join public.profiles p on p.id = m.author_id
                   where m.client_id = c.id and m.deleted_at is null), '[]'),
    'anotacoes', coalesce((select jsonb_agg(jsonb_build_object('privada', n.is_private, 'conteudo', n.content_html, 'atualizada_em', n.updated_at))
                   from public.client_notes n where n.client_id = c.id), '[]'),
    'documentos', coalesce((select jsonb_agg(jsonb_build_object('nome', d.name, 'tipo', d.mime_type, 'enviado_em', d.created_at))
                   from public.documents d where d.client_id = c.id and d.deleted_at is null), '[]')
  ) into r
  from public.clients c where c.id = p_client;
  perform public.log_access('export', p_client, null);
  return r;
end $$;

grant execute on function public.search_clients, public.find_client_by_cpf, public.dashboard_stats,
  public.export_client_data, public.toggle_movement_pin, public.log_access, public.my_permissions,
  public.is_member, public.has_perm to authenticated;

-- ---------------------------------------------------------------------
-- Storage (arquivos privados)
-- Caminho obrigatório: clientes/<client_id>/<arquivo>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos', 'documentos', false, 52428800)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marca', 'marca', true, 2097152, array['image/png','image/jpeg','image/svg+xml','image/webp'])
on conflict (id) do nothing;

create policy docs_read on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.is_member());
create policy docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.is_member() and name like 'clientes/%');
-- Sem UPDATE/DELETE para documentos: arquivos ficam retidos (exclusão é lógica).

create policy marca_read on storage.objects for select to authenticated using (bucket_id = 'marca');
create policy marca_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'marca' and public.has_perm('manage_settings'));
create policy marca_update on storage.objects for update to authenticated
  using (bucket_id = 'marca' and public.has_perm('manage_settings'));
create policy marca_delete on storage.objects for delete to authenticated
  using (bucket_id = 'marca' and public.has_perm('manage_settings'));

-- ---------------------------------------------------------------------
-- Dados iniciais (todos editáveis em Configurações)
-- ---------------------------------------------------------------------
insert into public.client_statuses (name, color, position, is_final) values
  ('Atendimento inicial',              '#0ea5e9', 1,  false),
  ('Em análise de viabilidade',        '#6366f1', 2,  false),
  ('Aguardando documentação',          '#f59e0b', 3,  false),
  ('Aguardando assinatura',            '#f59e0b', 4,  false),
  ('Aguardando protocolo',             '#f97316', 5,  false),
  ('Protocolado administrativamente',  '#14b8a6', 6,  false),
  ('Em análise administrativa',        '#14b8a6', 7,  false),
  ('Aguardando perícia',               '#a855f7', 8,  false),
  ('Indeferido administrativamente',   '#ef4444', 9,  false),
  ('Aguardando ajuizamento',           '#f97316', 10, false),
  ('Em andamento judicial',            '#3b82f6', 11, false),
  ('Aguardando decisão',               '#8b5cf6', 12, false),
  ('Em fase recursal',                 '#ec4899', 13, false),
  ('Benefício concedido',              '#22c55e', 14, false),
  ('Aguardando pagamento',             '#84cc16', 15, false),
  ('Finalizado',                       '#64748b', 16, true),
  ('Arquivado',                        '#94a3b8', 17, true);

insert into public.movement_categories (name, color, position)
select n, c, row_number() over () from (values
  ('Atendimento inicial', '#0ea5e9'), ('Contato telefônico', '#06b6d4'), ('Contato via WhatsApp', '#22c55e'),
  ('Reunião', '#6366f1'), ('Solicitação de documentos', '#f59e0b'), ('Recebimento de documentos', '#eab308'),
  ('Protocolo administrativo', '#14b8a6'), ('Protocolo judicial', '#3b82f6'), ('Exigência administrativa', '#f97316'),
  ('Movimentação processual', '#2563eb'), ('Decisão administrativa', '#0d9488'), ('Decisão judicial', '#1d4ed8'),
  ('Audiência', '#8b5cf6'), ('Perícia', '#a855f7'), ('Recurso', '#ec4899'), ('Pagamento', '#16a34a'),
  ('Pendência', '#ef4444'), ('Observação interna', '#64748b'), ('Encerramento', '#475569')
) v(n, c);

insert into public.practice_areas (name, color, position) values
  ('Previdenciário', '#2563eb', 1), ('Trabalhista', '#d97706', 2), ('Família e Cível', '#7c3aed', 3);

insert into public.demand_types (area_id, name, position)
select a.id, t.name, t.pos from public.practice_areas a
join (values
  ('Previdenciário', 'Salário-maternidade', 1), ('Previdenciário', 'BPC/LOAS à pessoa com deficiência', 2),
  ('Previdenciário', 'BPC/LOAS ao idoso', 3), ('Previdenciário', 'Auxílio por incapacidade temporária', 4),
  ('Previdenciário', 'Aposentadoria por incapacidade permanente', 5), ('Previdenciário', 'Aposentadorias', 6),
  ('Previdenciário', 'Pensão por morte', 7), ('Previdenciário', 'Auxílio-acidente', 8),
  ('Previdenciário', 'Revisão de benefício', 9), ('Previdenciário', 'Outros', 99),
  ('Trabalhista', 'Reclamação trabalhista', 1), ('Trabalhista', 'Reconhecimento de vínculo', 2),
  ('Trabalhista', 'Verbas rescisórias', 3), ('Trabalhista', 'Estabilidade gestacional', 4),
  ('Trabalhista', 'Rescisão indireta', 5), ('Trabalhista', 'Indenizações', 6), ('Trabalhista', 'Outros', 99),
  ('Família e Cível', 'Alimentos', 1), ('Família e Cível', 'Execução de alimentos', 2),
  ('Família e Cível', 'Divórcio', 3), ('Família e Cível', 'Guarda', 4), ('Família e Cível', 'Curatela', 5),
  ('Família e Cível', 'Direito do consumidor', 6), ('Família e Cível', 'Outros', 99)
) t(area, name, pos) on t.area = a.name;

insert into public.folder_templates (name, position) values
  ('Documentos pessoais', 1), ('Procuração', 2), ('Contrato de honorários', 3),
  ('Comprovante de residência', 4), ('Documentação médica', 5), ('Documentação administrativa', 6),
  ('Documentação judicial', 7), ('Comprovantes financeiros', 8), ('Outros documentos', 9);
