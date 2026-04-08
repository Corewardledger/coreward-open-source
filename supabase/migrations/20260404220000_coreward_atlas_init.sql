create extension if not exists pgcrypto;

create or replace function public.now_utc()
returns timestamptz
language sql
stable
as $$
  select timezone('utc', now());
$$;

create or replace function public.contains_sensitive_data(value text)
returns boolean
language plpgsql
immutable
as $$
declare
  input text;
begin
  if value is null or length(trim(value)) = 0 then
    return false;
  end if;

  input := lower(value);

  if input ~ '\\m[0-9]{3}\\.?[0-9]{3}\\.?[0-9]{3}-?[0-9]{2}\\M' then
    return true;
  end if;

  if input ~ '\\m(?:\\+?55\\s?)?(?:\\(?[0-9]{2}\\)?\\s?)?(?:9[0-9]{4}|[0-9]{4})-?[0-9]{4}\\M' then
    return true;
  end if;

  if input ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}' then
    return true;
  end if;

  if input ~ '\\m(rua|avenida|av\\.|travessa|alameda|rodovia|bairro|cep)\\M' then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = public.now_utc();
  return new;
end;
$$;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  segment_text text,
  segment_classification text default 'geral',
  created_at timestamptz not null default public.now_utc(),
  updated_at timestamptz not null default public.now_utc()
);

create trigger organizations_touch_updated_at
before update on public.organizations
for each row execute procedure public.touch_updated_at();

create table if not exists public.access_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  code_hash text not null unique,
  code_preview text,
  is_active boolean not null default true,
  created_at timestamptz not null default public.now_utc(),
  rotated_at timestamptz
);

create table if not exists public.org_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  session_token text not null unique,
  device_id text,
  is_active boolean not null default true,
  created_at timestamptz not null default public.now_utc(),
  revoked_at timestamptz,
  last_seen_at timestamptz not null default public.now_utc()
);

create table if not exists public.attendances (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  service_type text not null,
  beneficiary_count integer not null check (beneficiary_count > 0),
  attended_on date not null default current_date,
  note text,
  created_at timestamptz not null default public.now_utc(),
  updated_at timestamptz not null default public.now_utc(),
  constraint attendances_note_lgpd check (not public.contains_sensitive_data(note))
);

create trigger attendances_touch_updated_at
before update on public.attendances
for each row execute procedure public.touch_updated_at();

create table if not exists public.donation_entries (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category text not null,
  quantity numeric(14,2) not null default 0,
  amount_brl numeric(14,2) not null default 0,
  unit text not null default 'itens',
  happened_on date not null default current_date,
  note text,
  created_at timestamptz not null default public.now_utc(),
  updated_at timestamptz not null default public.now_utc(),
  constraint donation_entries_note_lgpd check (not public.contains_sensitive_data(note))
);

create trigger donation_entries_touch_updated_at
before update on public.donation_entries
for each row execute procedure public.touch_updated_at();

create table if not exists public.donation_exits (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category text not null,
  quantity numeric(14,2) not null default 0,
  amount_brl numeric(14,2) not null default 0,
  unit text not null default 'itens',
  happened_on date not null default current_date,
  note text,
  created_at timestamptz not null default public.now_utc(),
  updated_at timestamptz not null default public.now_utc(),
  constraint donation_exits_note_lgpd check (not public.contains_sensitive_data(note))
);

create trigger donation_exits_touch_updated_at
before update on public.donation_exits
for each row execute procedure public.touch_updated_at();

create table if not exists public.aie_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rule_key text not null,
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  title text not null,
  description text not null,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default public.now_utc()
);

create table if not exists public.gpt_insights (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  reason text not null check (reason in ('critical', 'periodic')),
  summary text not null,
  actions jsonb not null default '[]'::jsonb,
  urgency text not null check (urgency in ('baixa', 'media', 'alta')),
  cost_brl numeric(10,4) not null default 0,
  generated_at timestamptz not null default public.now_utc()
);

create table if not exists public.ai_cost_ledger (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  amount_brl numeric(10,4) not null,
  source text not null,
  created_at timestamptz not null default public.now_utc()
);

create table if not exists public.sync_events (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_type text not null,
  payload jsonb not null,
  event_timestamp timestamptz not null,
  applied_at timestamptz not null default public.now_utc()
);

create table if not exists public.platform_admins (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  code_hash text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default public.now_utc()
);

create or replace view public.platform_metrics_v as
select
  (select count(*)::integer from public.organizations) as organizations,
  (select coalesce(sum(beneficiary_count), 0)::integer from public.attendances where attended_on >= current_date - interval '30 days') as attendances_last_30_days,
  (select coalesce(sum(quantity + amount_brl), 0)::numeric from public.donation_entries where happened_on >= current_date - interval '30 days') as donations_entries_last_30_days,
  (select coalesce(sum(quantity + amount_brl), 0)::numeric from public.donation_exits where happened_on >= current_date - interval '30 days') as donations_exits_last_30_days,
  (select count(*)::integer from public.aie_alerts where severity = 'critical' and created_at >= now() - interval '30 days') as critical_alerts_last_30_days;

revoke all on public.platform_metrics_v from anon;
revoke all on public.platform_metrics_v from authenticated;

alter table public.organizations enable row level security;
alter table public.access_codes enable row level security;
alter table public.org_sessions enable row level security;
alter table public.attendances enable row level security;
alter table public.donation_entries enable row level security;
alter table public.donation_exits enable row level security;
alter table public.aie_alerts enable row level security;
alter table public.gpt_insights enable row level security;
alter table public.ai_cost_ledger enable row level security;
alter table public.sync_events enable row level security;
alter table public.platform_admins enable row level security;

create or replace function public.jwt_org_id()
returns uuid
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'organization_id', '')::uuid;
$$;

create policy organizations_by_jwt_org
  on public.organizations
  for select
  using (id = public.jwt_org_id());

create policy attendances_by_jwt_org
  on public.attendances
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy donation_entries_by_jwt_org
  on public.donation_entries
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy donation_exits_by_jwt_org
  on public.donation_exits
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy aie_alerts_by_jwt_org
  on public.aie_alerts
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy gpt_insights_by_jwt_org
  on public.gpt_insights
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy ai_cost_ledger_by_jwt_org
  on public.ai_cost_ledger
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy sync_events_by_jwt_org
  on public.sync_events
  for all
  using (organization_id = public.jwt_org_id())
  with check (organization_id = public.jwt_org_id());

create policy sessions_block_client
  on public.org_sessions
  for all
  using (false)
  with check (false);

create policy access_codes_block_client
  on public.access_codes
  for all
  using (false)
  with check (false);

create policy platform_admins_block_client
  on public.platform_admins
  for all
  using (false)
  with check (false);
