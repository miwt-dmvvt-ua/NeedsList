-- ============================================================================
-- NeedsList FULL schema + RLS (single file)
-- SINGLE SOURCE OF TRUTH — do not split back into 000–009
-- Apply once in Supabase SQL Editor as project owner / admin.
-- Idempotent where possible (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- Source order: 000 → 001 → 002 → 003 → 004 → 005 → 006 → 007 → 008 → 009
-- ============================================================================

-- NeedsList Core Schema (idempotent)
-- Apply FIRST in Supabase SQL Editor (order: 000 → 001 → … → 007 → 008 → 009).
-- Creates base tables used by the frontend if they do not exist.
-- Safe to re-run.

-- ========== EXTENSIONS ==========
create extension if not exists "pgcrypto";

-- ========== ENTERPRISES ==========
create table if not exists public.nl_enterprises (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  name_en text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists nl_enterprises_name_idx on public.nl_enterprises(name);
create index if not exists nl_enterprises_code_idx on public.nl_enterprises(code);

-- ========== SECTORS ==========
create table if not exists public.nl_sectors (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name_ua text not null,
  name_en text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists nl_sectors_code_idx on public.nl_sectors(code);

-- ========== DESTINATIONS (куди подавали) ==========
create table if not exists public.nl_destinations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  requirements text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ========== PROFILES (role + enterprise link) ==========
create table if not exists public.nl_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'enterprise')),
  enterprise_id uuid references public.nl_enterprises(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists nl_profiles_user_id_idx on public.nl_profiles(user_id);
create index if not exists nl_profiles_enterprise_id_idx on public.nl_profiles(enterprise_id);
create index if not exists nl_profiles_role_idx on public.nl_profiles(role);

-- ========== NEEDS (core business table) ==========
create table if not exists public.nl_needs (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid references public.nl_enterprises(id) on delete set null,
  sector_id uuid references public.nl_sectors(id) on delete set null,
  name text not null,
  name_en text,
  unit text,
  quantity numeric(18,4) not null default 0 check (quantity >= 0),
  unit_price_usd numeric(18,2) not null default 0 check (unit_price_usd >= 0),
  total_usd numeric(18,2) generated always as (round(quantity * unit_price_usd, 2)) stored,
  urgency text not null default 'перспективна' check (urgency in ('нагальна', 'термінова', 'перспективна')),
  status text not null default 'approved' check (status in ('new', 'approved', 'rejected')),
  origin_country text,
  manufacturers text,
  implementation_duration text,
  executor text,
  contact_person text,
  specs text,
  specs_en text,
  justification text,
  justification_en text,
  destination_ids uuid[] default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade for databases created before v3.2.18 (safe to re-run)
alter table public.nl_needs add column if not exists implementation_duration text;
alter table public.nl_needs add column if not exists executor text;
alter table public.nl_needs add column if not exists contact_person text;

create index if not exists nl_needs_enterprise_id_idx on public.nl_needs(enterprise_id);
create index if not exists nl_needs_sector_id_idx on public.nl_needs(sector_id);
create index if not exists nl_needs_status_idx on public.nl_needs(status);
create index if not exists nl_needs_urgency_idx on public.nl_needs(urgency);
create index if not exists nl_needs_created_at_idx on public.nl_needs(created_at desc);
create index if not exists nl_needs_destination_ids_gin on public.nl_needs using gin(destination_ids);

-- ========== UPDATED_AT TRIGGERS ==========
create or replace function public.nl_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_nl_enterprises_updated_at') then
    create trigger trg_nl_enterprises_updated_at before update on public.nl_enterprises
    for each row execute function public.nl_set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_nl_sectors_updated_at') then
    create trigger trg_nl_sectors_updated_at before update on public.nl_sectors
    for each row execute function public.nl_set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_nl_destinations_updated_at') then
    create trigger trg_nl_destinations_updated_at before update on public.nl_destinations
    for each row execute function public.nl_set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_nl_profiles_updated_at') then
    create trigger trg_nl_profiles_updated_at before update on public.nl_profiles
    for each row execute function public.nl_set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_nl_needs_updated_at') then
    create trigger trg_nl_needs_updated_at before update on public.nl_needs
    for each row execute function public.nl_set_updated_at();
  end if;
end $$;

-- ========== ROW LEVEL SECURITY ==========
-- RLS is switched ON here. Until 008 is applied every table is deny-all (safe default).
-- ALL policies and grants live ONLY in 008_rls_policies.sql (single source of truth).
alter table public.nl_enterprises enable row level security;
alter table public.nl_sectors enable row level security;
alter table public.nl_destinations enable row level security;
alter table public.nl_profiles enable row level security;
alter table public.nl_needs enable row level security;

-- Helper: current user is admin. SECURITY DEFINER so it can read nl_profiles without
-- recursing into nl_profiles' own RLS; search_path is pinned (pg_temp last).
create or replace function public.nl_is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.nl_profiles p
    where p.user_id = auth.uid() and p.role = 'admin'
  );
$$;

create or replace function public.nl_my_enterprise_id()
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select enterprise_id from public.nl_profiles where user_id = auth.uid() limit 1;
$$;

-- ========== NEEDS GUARD (field-level protection that RLS cannot express) ==========
-- Applies only to signed-in NON-admin users (auth.uid() is not null). The service role,
-- the SQL editor and migrations (auth.uid() is null) and admins are not restricted.
--   * created_by      — always the caller on INSERT, immutable afterwards
--   * destination_ids — admin-only (who the need was submitted to); ignored for enterprises
--   * enterprise_id   — immutable for enterprises (a need can never be moved to another one)
--   * status          — enterprise may not create/set 'rejected' and cannot revive a rejected need
create or replace function public.nl_needs_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or public.nl_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := v_uid;
    new.destination_ids := '{}';
    if new.status = 'rejected' then
      raise exception 'Only an administrator can reject a need' using errcode = '42501';
    end if;
  else
    new.enterprise_id := old.enterprise_id;
    new.created_by := old.created_by;
    new.destination_ids := old.destination_ids;
    if old.status = 'rejected' then
      new.status := 'rejected';
    elsif new.status = 'rejected' then
      raise exception 'Only an administrator can reject a need' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_nl_needs_guard on public.nl_needs;
create trigger trg_nl_needs_guard
before insert or update on public.nl_needs
for each row execute function public.nl_needs_guard();

-- ========== LOGIN LIST RPC (idempotent) ==========
create or replace function public.nl_login_list()
returns table (code text, name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.code::text, e.name::text
  from public.nl_enterprises e
  where coalesce(e.code, '') <> ''
  order by e.name asc;
$$;

-- The only thing the login screen (anon) may call: enterprise code + name, nothing else.
revoke execute on function public.nl_login_list() from public;
grant execute on function public.nl_login_list() to anon, authenticated;

-- ========== SEED MINIMAL SECTORS (safe) ==========
insert into public.nl_sectors (code, name_ua, name_en)
select v.code, v.name_ua, v.name_en
from (values
  ('HUM', 'Гуманітарна допомога', 'Humanitarian Aid'),
  ('PORT', 'Морські порти та портова інфраструктура', 'Maritime Ports & Port Infrastructure'),
  ('FLEET', 'Морський та річковий флот', 'Maritime & River Fleet'),
  ('IWT', 'Внутрішні водні шляхи', 'Inland Waterways'),
  ('SAFETY', 'Безпека судноплавства та пошуково-рятувальне забезпечення', 'Maritime Safety & Search and Rescue'),
  ('HYDRO', 'Гідрографія та навігаційне забезпечення', 'Hydrography & Navigation Support'),
  ('SHIPYARD', 'Суднобудування та судноремонт', 'Shipbuilding & Ship Repair'),
  ('ENERGY', 'Енергозабезпечення та автономність', 'Energy Supply & Autonomy'),
  ('INFRA', 'Інфраструктура', 'Infrastructure'),
  ('LOGISTICS', 'Логістика та транспорт', 'Logistics & Transport'),
  ('DIGITAL', 'Цифровізація та зв''язок', 'Digitalization & Communications'),
  ('SECURITY', 'Безпека та захист', 'Security & Protection'),
  ('OTHER', 'Інше', 'Other')
) as v(code, name_ua, name_en)
where not exists (
  select 1 from public.nl_sectors s where upper(s.code) = upper(v.code)
);
-- NeedsList: project portfolio table
-- Apply after 000 in Supabase SQL Editor as a database administrator.
-- Existing NeedsList tables and records are not altered.

create table if not exists public.nl_projects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  donor text not null,
  program text,
  reference_no text,
  profile text not null default 'generic',
  beneficiary text,
  owner text,
  contact_email text,
  status text not null default 'Ідея',
  submitted_at date,
  deadline date,
  next_date date,
  next_event text,
  requested_usd numeric(18,2) not null default 0 check (requested_usd >= 0),
  approved_usd numeric(18,2) not null default 0 check (approved_usd >= 0),
  contracted_usd numeric(18,2) not null default 0 check (contracted_usd >= 0),
  disbursed_usd numeric(18,2) not null default 0 check (disbursed_usd >= 0),
  spent_usd numeric(18,2) not null default 0 check (spent_usd >= 0),
  start_date date,
  end_date date,
  outcome text,
  milestones text,
  risks text,
  documents_url text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nl_projects_dates_check check (start_date is null or end_date is null or end_date >= start_date)
);

create index if not exists nl_projects_status_idx on public.nl_projects(status);
create index if not exists nl_projects_donor_idx on public.nl_projects(donor);
create index if not exists nl_projects_deadline_idx on public.nl_projects(deadline);
create index if not exists nl_projects_updated_idx on public.nl_projects(updated_at desc);

create or replace function public.nl_projects_set_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_nl_projects_updated_at on public.nl_projects;
create trigger trg_nl_projects_updated_at
before update on public.nl_projects
for each row execute function public.nl_projects_set_updated_at();

-- RLS: enabled here; policies and grants are defined ONLY in 008_rls_policies.sql.
alter table public.nl_projects enable row level security;
-- NeedsList: Monitoring & Evaluation (M&E)
-- Apply after sql/001_create_nl_projects.sql in Supabase SQL Editor.
-- Adds three project-linked tables; does not alter existing application tables.

create table if not exists public.nl_project_indicators (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nl_projects(id) on delete cascade,
  name text not null,
  definition text,
  baseline numeric(18,4),
  target numeric(18,4),
  actual numeric(18,4),
  unit text,
  direction text not null default 'Збільшення' check (direction in ('Збільшення','Зменшення','Не змінюється')),
  reporting_date date,
  frequency text,
  source text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nl_project_activities (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nl_projects(id) on delete cascade,
  name text not null,
  description text,
  responsible text,
  planned_date date,
  actual_date date,
  status text not null default 'Не розпочато' check (status in ('Не розпочато','У процесі','Виконано','Затримка','Призупинено')),
  progress_percent numeric(5,2) not null default 0 check (progress_percent >= 0 and progress_percent <= 100),
  evidence_url text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nl_project_risks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nl_projects(id) on delete cascade,
  name text not null,
  probability text not null default 'Середня' check (probability in ('Низька','Середня','Висока')),
  impact text not null default 'Середній' check (impact in ('Низький','Середній','Високий')),
  owner text,
  status text not null default 'Відкритий' check (status in ('Відкритий','На контролі','Реалізувався','Закритий')),
  mitigation text,
  due_date date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists nl_project_indicators_project_idx on public.nl_project_indicators(project_id);
create index if not exists nl_project_activities_project_idx on public.nl_project_activities(project_id);
create index if not exists nl_project_activities_due_idx on public.nl_project_activities(planned_date);
create index if not exists nl_project_risks_project_idx on public.nl_project_risks(project_id);
create index if not exists nl_project_risks_due_idx on public.nl_project_risks(due_date);

create or replace function public.nl_project_me_set_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_nl_project_indicators_updated_at on public.nl_project_indicators;
create trigger trg_nl_project_indicators_updated_at before update on public.nl_project_indicators
for each row execute function public.nl_project_me_set_updated_at();
drop trigger if exists trg_nl_project_activities_updated_at on public.nl_project_activities;
create trigger trg_nl_project_activities_updated_at before update on public.nl_project_activities
for each row execute function public.nl_project_me_set_updated_at();
drop trigger if exists trg_nl_project_risks_updated_at on public.nl_project_risks;
create trigger trg_nl_project_risks_updated_at before update on public.nl_project_risks
for each row execute function public.nl_project_me_set_updated_at();

-- RLS: enabled here; policies and grants are defined ONLY in 008_rls_policies.sql.
alter table public.nl_project_indicators enable row level security;
alter table public.nl_project_activities enable row level security;
alter table public.nl_project_risks enable row level security;
-- NeedsList: International Assistance Coordination & Reporting
-- Apply after migrations 001 and 002. Adds new tables only; existing business tables are not altered.

create table if not exists public.nl_assistance_records (
  id uuid primary key default gen_random_uuid(),
  assistance_code text,
  title text not null,
  donor text not null,
  donor_program text,
  agreement_ref text,
  project_id uuid references public.nl_projects(id) on delete set null,
  need_id uuid references public.nl_needs(id) on delete set null,
  enterprise_id uuid references public.nl_enterprises(id) on delete set null,
  assistance_type text not null default 'Грант' check (assistance_type in ('Грант','Технічна допомога','Обладнання / in-kind','Позика','Інше')),
  status text not null default 'Планується' check (status in ('Планується','Заявлено','Зобов’язання підтверджено','У процесі надходження','Частково отримано','Отримано','Реалізується','Завершено','Скасовано')),
  currency text not null default 'USD',
  allocated_usd numeric(18,2) not null default 0 check (allocated_usd >= 0),
  committed_usd numeric(18,2) not null default 0 check (committed_usd >= 0),
  start_date date,
  end_date date,
  responsible text,
  evidence_url text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nl_assistance_dates_check check (start_date is null or end_date is null or end_date >= start_date)
);

create table if not exists public.nl_assistance_transactions (
  id uuid primary key default gen_random_uuid(),
  assistance_id uuid not null references public.nl_assistance_records(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('Зобов’язання','Надходження коштів','Витрати','Передача обладнання / послуги','Повернення коштів','Коригування')),
  transaction_date date not null,
  amount numeric(18,2) not null check (amount >= 0),
  currency text not null default 'USD',
  amount_usd numeric(18,2) not null check (amount_usd >= 0),
  exchange_rate numeric(18,8),
  reference_no text,
  evidence_url text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists nl_assistance_donor_idx on public.nl_assistance_records(donor);
create index if not exists nl_assistance_project_idx on public.nl_assistance_records(project_id);
create index if not exists nl_assistance_need_idx on public.nl_assistance_records(need_id);
create index if not exists nl_assistance_enterprise_idx on public.nl_assistance_records(enterprise_id);
create index if not exists nl_assistance_status_idx on public.nl_assistance_records(status);
create index if not exists nl_assistance_tx_record_idx on public.nl_assistance_transactions(assistance_id);
create index if not exists nl_assistance_tx_date_idx on public.nl_assistance_transactions(transaction_date);

create or replace function public.nl_assistance_set_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists trg_nl_assistance_updated_at on public.nl_assistance_records;
create trigger trg_nl_assistance_updated_at before update on public.nl_assistance_records
for each row execute function public.nl_assistance_set_updated_at();

-- RLS: enabled here; policies and grants are defined ONLY in 008_rls_policies.sql.
alter table public.nl_assistance_records enable row level security;
alter table public.nl_assistance_transactions enable row level security;
-- NeedsList Central Dashboard: append-only audit trail.
-- Apply after 000–003. Captures INSERT/UPDATE/DELETE on core tables. Does not alter business tables.
-- Audit triggers for the remaining tables (enterprises, sectors, destinations, profiles) are in 006.

create table if not exists public.nl_audit_log (
  id uuid primary key default gen_random_uuid(),
  table_name text not null,
  record_id text,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  changed_by uuid,
  changed_at timestamptz not null default now(),
  old_data jsonb,
  new_data jsonb
);

create index if not exists nl_audit_log_changed_at_idx on public.nl_audit_log(changed_at desc);
create index if not exists nl_audit_log_table_record_idx on public.nl_audit_log(table_name, record_id);

-- Single definition of the audit trigger function (006 no longer redefines it).
-- SECURITY DEFINER: the log is written even though no API role has INSERT on it.
-- UPDATEs that change nothing except updated_at are not logged.
create or replace function public.nl_write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_row := v_new;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    if (v_old - 'updated_at') = (v_new - 'updated_at') then
      return new;
    end if;
    v_row := v_new;
  else
    v_old := to_jsonb(old);
    v_row := v_old;
  end if;

  insert into public.nl_audit_log(table_name, record_id, action, changed_by, old_data, new_data)
  values (tg_table_name, coalesce(v_row->>'id', v_row->>'need_id', v_row->>'project_id'),
          tg_op, auth.uid(), v_old, v_new);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- RLS: enabled here; policies and grants are defined ONLY in 008_rls_policies.sql.
alter table public.nl_audit_log enable row level security;

-- Install triggers only where the corresponding table exists.
do $$
declare
  t text;
  target_tables text[] := array[
    'nl_needs',
    'nl_projects',
    'nl_project_indicators',
    'nl_project_activities',
    'nl_project_risks',
    'nl_assistance_records',
    'nl_assistance_transactions'
  ];
begin
  foreach t in array target_tables loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', 'trg_' || t || '_audit', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.nl_write_audit_log()', 'trg_' || t || '_audit', t);
    end if;
  end loop;
end $$;
-- NeedsList v3.0: сектори для ДП, гуманітарна допомога, двомовність, без обов'язкового пре-апруву

-- 1. Додаємо сектор "Гуманітарна допомога" (якщо ще не існує)
insert into public.nl_sectors (code, name_ua, name_en)
select 'HUM', 'Гуманітарна допомога', 'Humanitarian Aid'
where not exists (
  select 1 from public.nl_sectors where upper(code) = 'HUM' or lower(name_ua) = 'гуманітарна допомога'
);

-- 2. Поле англійських характеристик для повного двомовного блоку
alter table public.nl_needs
  add column if not exists specs_en text;

-- 3. Потреби одразу переходять у робочий стан без блокування обов'язковим схваленням адміна
alter table public.nl_needs
  alter column status set default 'approved';

-- 4. Читання довідника секторів усіма автентифікованими користувачами — політика в 008_rls_policies.sql

-- 5. Надійний список підприємств для екрану входу (перший запуск без затримок)
create or replace function public.nl_login_list()
returns table (code text, name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select e.code::text, e.name::text from public.nl_enterprises e where coalesce(e.code, '') <> '' order by e.name asc; $$;

revoke execute on function public.nl_login_list() from public;
grant execute on function public.nl_login_list() to anon, authenticated;
-- NeedsList: audit triggers for the remaining core tables + extra indexes
-- Apply after 000 and 004 (nl_write_audit_log() and nl_audit_log are defined in 004).

do $$
begin
  if to_regprocedure('public.nl_write_audit_log()') is null then
    raise exception 'public.nl_write_audit_log() is missing — apply 004 first';
  end if;
end $$;

-- nl_profiles is audited too: role / enterprise changes are the most security-relevant events.
do $$
declare
  t text;
begin
  foreach t in array array['nl_enterprises','nl_sectors','nl_destinations','nl_profiles'] loop
    execute format('drop trigger if exists %I on public.%I', 'trg_' || t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.nl_write_audit_log()', 'trg_' || t || '_audit', t);
  end loop;
end $$;

-- Extra performance indexes
create index if not exists nl_needs_enterprise_status_idx on public.nl_needs(enterprise_id, status);
create index if not exists nl_needs_urgency_status_idx on public.nl_needs(urgency, status);
create index if not exists nl_audit_log_changed_by_idx on public.nl_audit_log(changed_by);

-- RLS policies / grants for nl_audit_log: see 008 (admin read-only, written only by the trigger).
-- NeedsList: comments + change notes on needs
-- Apply after 000 and 004/006 (the history function reads nl_audit_log).

create table if not exists public.nl_need_comments (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.nl_needs(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_label text,
  body text not null check (char_length(trim(body)) > 0 and char_length(body) <= 4000),
  created_at timestamptz not null default now()
);

-- Older installs created the table without the length limit: add it idempotently (new rows only).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'nl_need_comments_body_len' and conrelid = 'public.nl_need_comments'::regclass) then
    alter table public.nl_need_comments
      add constraint nl_need_comments_body_len check (char_length(body) <= 4000) not valid;
  end if;
end $$;

create index if not exists nl_need_comments_need_id_idx on public.nl_need_comments(need_id);
create index if not exists nl_need_comments_created_at_idx on public.nl_need_comments(created_at desc);
create index if not exists nl_need_comments_author_id_idx on public.nl_need_comments(author_id);

-- RLS: enabled here; policies and grants are defined ONLY in 008_rls_policies.sql
-- (admin: all comments; enterprise: only comments on its own needs; author_id must be the caller;
--  comments are immutable — no UPDATE grant).
alter table public.nl_need_comments enable row level security;

-- Display name cannot be spoofed: for signed-in users it is set by the server.
-- (service role / SQL editor, auth.uid() is null, may set any label.)
create or replace function public.nl_comment_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if public.nl_is_admin() then
    new.author_label := 'Адміністратор';
  else
    select coalesce(e.name, 'Користувач') into new.author_label
    from public.nl_enterprises e where e.id = public.nl_my_enterprise_id();
    new.author_label := coalesce(new.author_label, 'Користувач');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_nl_need_comments_guard on public.nl_need_comments;
create trigger trg_nl_need_comments_guard
before insert on public.nl_need_comments
for each row execute function public.nl_comment_guard();

-- History for a need (comments + audit). SECURITY DEFINER but scoped to admin or the owning enterprise.
create or replace function public.nl_need_history(p_need_id uuid, p_limit int default 50)
returns table (
  kind text,
  at timestamptz,
  actor text,
  summary text,
  detail jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  (
    select
      'comment'::text,
      c.created_at,
      coalesce(c.author_label, c.author_id::text, '—'),
      c.body,
      null::jsonb
    from public.nl_need_comments c
    where c.need_id = p_need_id
      and (public.nl_is_admin() or exists (
        select 1 from public.nl_needs n
        where n.id = p_need_id and n.enterprise_id = public.nl_my_enterprise_id()
      ))
  )
  union all
  (
    select
      'audit'::text,
      a.changed_at,
      coalesce(a.changed_by::text, '—'),
      a.action || ' · ' || a.table_name,
      jsonb_build_object('old', a.old_data, 'new', a.new_data)
    from public.nl_audit_log a
    where a.table_name = 'nl_needs' and a.record_id = p_need_id::text
      and (public.nl_is_admin() or exists (
        select 1 from public.nl_needs n
        where n.id = p_need_id and n.enterprise_id = public.nl_my_enterprise_id()
      ))
  )
  order by 2 desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;
-- EXECUTE privileges for functions: see 008.
-- NeedsList: ROW LEVEL SECURITY — policies, grants, function privileges (single source of truth)
-- Apply AFTER 000–007 in Supabase SQL Editor. Idempotent: safe to re-run any time.
-- It first DROPS every existing policy on nl_* tables (cleans duplicates left by older
-- versions of 000/001–007) and recreates the full model below.
--
-- ROLE MODEL (nl_profiles.role):
--   admin       — full access to everything.
--   enterprise  — only its own needs (nl_needs.enterprise_id = own nl_profiles.enterprise_id),
--                 comments on those needs, its own enterprise row, and the sectors/destinations
--                 directories (read-only).
--   anon        — NO table access. Only RPC nl_login_list() (login screen: code + name).
--   nl_profiles — never writable from the API; create/alter profiles with the service role
--                 or the SQL editor (see the example at the bottom).

-- =====================================================================================
-- 0. Preconditions
-- =====================================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'nl_enterprises','nl_sectors','nl_destinations','nl_profiles','nl_needs',
    'nl_projects','nl_project_indicators','nl_project_activities','nl_project_risks',
    'nl_assistance_records','nl_assistance_transactions','nl_audit_log','nl_need_comments'
  ] loop
    if to_regclass('public.' || t) is null then
      raise exception 'Table public.% is missing — apply 000–007 first', t;
    end if;
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- =====================================================================================
-- 1. Wipe ALL existing policies on nl_* tables (clean slate, removes legacy duplicates)
-- =====================================================================================
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and tablename like 'nl\_%' escape '\'
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- =====================================================================================
-- 2. Privileges: default deny, then grant the minimum (RLS then filters rows)
--    Supabase grants ALL on new public tables to anon/authenticated by default —
--    revoke it so that RLS is not the only line of defence.
-- =====================================================================================
revoke all on public.nl_enterprises, public.nl_sectors, public.nl_destinations,
              public.nl_profiles, public.nl_needs,
              public.nl_projects, public.nl_project_indicators,
              public.nl_project_activities, public.nl_project_risks,
              public.nl_assistance_records, public.nl_assistance_transactions,
              public.nl_audit_log, public.nl_need_comments
  from public, anon, authenticated;

-- reference data
grant select, insert, update, delete on public.nl_enterprises to authenticated;
grant select, insert, update, delete on public.nl_sectors to authenticated;
grant select, insert, update, delete on public.nl_destinations to authenticated;
-- profiles: read-only from the API (role/enterprise changes only via service role)
grant select on public.nl_profiles to authenticated;
-- needs
grant select, insert, update, delete on public.nl_needs to authenticated;
-- admin-only modules (portfolio, M&E, assistance)
grant select, insert, update, delete on public.nl_projects to authenticated;
grant select, insert, update, delete on public.nl_project_indicators to authenticated;
grant select, insert, update, delete on public.nl_project_activities to authenticated;
grant select, insert, update, delete on public.nl_project_risks to authenticated;
grant select, insert, update, delete on public.nl_assistance_records to authenticated;
grant select, insert, update, delete on public.nl_assistance_transactions to authenticated;
-- audit log: read-only (written only by the SECURITY DEFINER trigger)
grant select on public.nl_audit_log to authenticated;
-- comments: no UPDATE (comments are immutable)
grant select, insert, delete on public.nl_need_comments to authenticated;

-- Functions: PUBLIC has EXECUTE by default. Close it for EVERY nl_* function (this also covers
-- trigger functions added by 001–007), then open only the four RPCs the frontend calls.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'nl\_%' escape '\'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

grant execute on function public.nl_is_admin()               to authenticated;
grant execute on function public.nl_my_enterprise_id()       to authenticated;
grant execute on function public.nl_need_history(uuid, int)  to authenticated;
grant execute on function public.nl_login_list()             to anon, authenticated;

-- =====================================================================================
-- 3. Policies
--    (select auth.uid()) / (select public.nl_is_admin()) are wrapped in a sub-select so
--    Postgres evaluates them once per statement (initPlan) instead of once per row.
--    Each command has its own policy -> no overlapping permissive policies.
-- =====================================================================================

-- ---- nl_enterprises: admin sees all, enterprise sees only its own row ----
create policy nl_enterprises_select on public.nl_enterprises
for select to authenticated
using ((select public.nl_is_admin()) or id = (select public.nl_my_enterprise_id()));

create policy nl_enterprises_insert on public.nl_enterprises
for insert to authenticated with check ((select public.nl_is_admin()));
create policy nl_enterprises_update on public.nl_enterprises
for update to authenticated
using ((select public.nl_is_admin())) with check ((select public.nl_is_admin()));
create policy nl_enterprises_delete on public.nl_enterprises
for delete to authenticated using ((select public.nl_is_admin()));

-- ---- nl_sectors: readable by every signed-in user, writable by admin ----
create policy nl_sectors_select on public.nl_sectors
for select to authenticated using (true);
create policy nl_sectors_insert on public.nl_sectors
for insert to authenticated with check ((select public.nl_is_admin()));
create policy nl_sectors_update on public.nl_sectors
for update to authenticated
using ((select public.nl_is_admin())) with check ((select public.nl_is_admin()));
create policy nl_sectors_delete on public.nl_sectors
for delete to authenticated using ((select public.nl_is_admin()));

-- ---- nl_destinations: readable by every signed-in user (reports page), writable by admin ----
create policy nl_destinations_select on public.nl_destinations
for select to authenticated using (true);
create policy nl_destinations_insert on public.nl_destinations
for insert to authenticated with check ((select public.nl_is_admin()));
create policy nl_destinations_update on public.nl_destinations
for update to authenticated
using ((select public.nl_is_admin())) with check ((select public.nl_is_admin()));
create policy nl_destinations_delete on public.nl_destinations
for delete to authenticated using ((select public.nl_is_admin()));

-- ---- nl_profiles: own row or admin; NO write policies (no write grants either) ----
create policy nl_profiles_select on public.nl_profiles
for select to authenticated
using (user_id = (select auth.uid()) or (select public.nl_is_admin()));

-- ---- nl_needs: admin all; enterprise only its own enterprise's needs ----
-- Extra field-level protection (created_by, destination_ids, enterprise_id, 'rejected')
-- is enforced by trigger trg_nl_needs_guard (see 000); comment display names by
-- trg_nl_need_comments_guard (see 007).
create policy nl_needs_select on public.nl_needs
for select to authenticated
using (
  (select public.nl_is_admin())
  or (enterprise_id is not null and enterprise_id = (select public.nl_my_enterprise_id()))
);
create policy nl_needs_insert on public.nl_needs
for insert to authenticated
with check (
  (select public.nl_is_admin())
  or (enterprise_id is not null and enterprise_id = (select public.nl_my_enterprise_id()))
);
create policy nl_needs_update on public.nl_needs
for update to authenticated
using (
  (select public.nl_is_admin())
  or (enterprise_id is not null and enterprise_id = (select public.nl_my_enterprise_id()))
)
with check (
  (select public.nl_is_admin())
  or (enterprise_id is not null and enterprise_id = (select public.nl_my_enterprise_id()))
);
create policy nl_needs_delete on public.nl_needs
for delete to authenticated
using (
  (select public.nl_is_admin())
  or (enterprise_id is not null and enterprise_id = (select public.nl_my_enterprise_id()))
);

-- ---- nl_need_comments: admin all; enterprise only on its own needs ----
create policy nl_need_comments_select on public.nl_need_comments
for select to authenticated
using (
  (select public.nl_is_admin())
  or exists (
    select 1 from public.nl_needs n
    where n.id = nl_need_comments.need_id
      and n.enterprise_id is not null
      and n.enterprise_id = (select public.nl_my_enterprise_id())
  )
);
-- author_id must be the caller (previously NULL was accepted = anonymous/spoofed comments)
create policy nl_need_comments_insert on public.nl_need_comments
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and (
    (select public.nl_is_admin())
    or exists (
      select 1 from public.nl_needs n
      where n.id = nl_need_comments.need_id
        and n.enterprise_id is not null
        and n.enterprise_id = (select public.nl_my_enterprise_id())
    )
  )
);
create policy nl_need_comments_delete on public.nl_need_comments
for delete to authenticated
using ((select public.nl_is_admin()) or author_id = (select auth.uid()));

-- ---- nl_audit_log: admin read-only. No insert/update/delete policy at all. ----
create policy nl_audit_log_select on public.nl_audit_log
for select to authenticated using ((select public.nl_is_admin()));

-- ---- Admin-only modules: one policy per command, generated for each table ----
do $$
declare t text;
begin
  foreach t in array array[
    'nl_projects','nl_project_indicators','nl_project_activities','nl_project_risks',
    'nl_assistance_records','nl_assistance_transactions'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.nl_is_admin()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.nl_is_admin()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.nl_is_admin())) with check ((select public.nl_is_admin()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.nl_is_admin()))', t || '_delete', t);
  end loop;
end $$;

-- =====================================================================================
-- Example: create users/profiles (run as postgres / service role — NOT from the browser)
-- Users are created in Supabase Dashboard → Authentication → Users with the email
--   <enterprise code lower-case>@<DOMAIN from index.html> and a password.
--
--   insert into public.nl_profiles(user_id, role, enterprise_id)
--   select u.id, 'admin', null from auth.users u where u.email = 'admin@your.domain';
--
--   insert into public.nl_profiles(user_id, role, enterprise_id)
--   select u.id, 'enterprise', e.id
--   from auth.users u join public.nl_enterprises e on lower(e.code) = split_part(u.email,'@',1)
--   where u.email = 'port01@your.domain';
-- =====================================================================================
-- NeedsList: RLS health check. READ-ONLY — run in Supabase SQL Editor any time after 008.
--
-- Result 1 ("violations") must return ZERO rows. Everything else is informational.
-- (The helper lives in pg_temp, i.e. it vanishes at the end of the session and is not exposed via API.)

create or replace function pg_temp.nl_rls_violations()
returns table (check_name text, detail text)
language sql stable as $fn$
  -- 1. nl_* tables without row level security
  select '1 table without RLS', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'nl\_%' escape '\'
    and not c.relrowsecurity
  union all
  -- 2. anon (or PUBLIC) has ANY privilege on an nl_* table
  select '2 anon privilege on table', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'nl\_%' escape '\'
    and has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
  union all
  -- 3. authenticated has a dangerous privilege that bypasses RLS (TRUNCATE) or is never needed
  select '3 authenticated has TRUNCATE/REFERENCES/TRIGGER', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'nl\_%' escape '\'
    and has_table_privilege('authenticated', c.oid, 'truncate,references,trigger')
  union all
  -- 4. RLS on but no policy at all (deny-all: probably a forgotten table)
  select '4 table without any policy', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'nl\_%' escape '\'
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)
  union all
  -- 5. policies open to anon/public, or write policies with USING/CHECK (true)
  select '5 open policy', p.tablename || '.' || p.policyname
  from pg_policies p
  where p.schemaname = 'public' and p.tablename like 'nl\_%' escape '\'
    and (p.roles::text ~ '(anon|public)'
         or (p.cmd <> 'SELECT' and (p.qual = 'true' or p.with_check = 'true')))
  union all
  -- 6. SECURITY DEFINER function without a fixed search_path
  select '6 definer without search_path', p.proname::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'nl\_%' escape '\' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  union all
  -- 7. function callable by anon (only nl_login_list is allowed)
  select '7 anon can execute', p.proname::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'nl\_%' escape '\'
    and has_function_privilege('anon', p.oid, 'execute') and p.proname <> 'nl_login_list'
  union all
  -- 8. protective triggers are missing
  select '8 missing trigger', v.t
  from (values ('trg_nl_needs_guard'), ('trg_nl_need_comments_guard'), ('trg_nl_needs_audit')) v(t)
  where not exists (select 1 from pg_trigger g where g.tgname = v.t and not g.tgisinternal)
$fn$;

-- 1. VIOLATIONS — must be empty
select * from pg_temp.nl_rls_violations();

-- 2. (info) all policies
select tablename, policyname, cmd, roles::text, qual, with_check
from pg_policies where schemaname = 'public' and tablename like 'nl\_%' escape '\'
order by tablename, cmd, policyname;

-- 3. (info) auth users without a profile, or enterprise users without an enterprise
--    (such users can sign in but will see nothing / be bounced to the login page)
select u.email, p.role, p.enterprise_id
from auth.users u left join public.nl_profiles p on p.user_id = u.id
where p.user_id is null or (p.role = 'enterprise' and p.enterprise_id is null);
