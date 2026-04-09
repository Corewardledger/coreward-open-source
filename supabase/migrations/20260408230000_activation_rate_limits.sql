create table if not exists public.activation_rate_limits (
  id uuid primary key default gen_random_uuid(),
  fingerprint_hash text not null unique,
  device_id_hash text not null,
  ip_hash text not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  window_started_at timestamptz not null default public.now_utc(),
  blocked_until timestamptz,
  last_attempt_at timestamptz not null default public.now_utc(),
  last_success_at timestamptz,
  created_at timestamptz not null default public.now_utc(),
  updated_at timestamptz not null default public.now_utc()
);

drop trigger if exists activation_rate_limits_touch_updated_at on public.activation_rate_limits;
create trigger activation_rate_limits_touch_updated_at
before update on public.activation_rate_limits
for each row execute procedure public.touch_updated_at();

alter table public.activation_rate_limits enable row level security;

revoke all on public.activation_rate_limits from anon;
revoke all on public.activation_rate_limits from authenticated;

drop policy if exists activation_rate_limits_block_client on public.activation_rate_limits;
create policy activation_rate_limits_block_client
  on public.activation_rate_limits
  for all
  using (false)
  with check (false);
