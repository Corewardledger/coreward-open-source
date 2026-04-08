-- Activate code diagnostics and repair playbook
--
-- What the edge function expects:
-- 1. A row in public.access_codes with:
--    - code_hash = encode(digest(upper(trim(raw_code)), 'sha256'), 'hex')
--    - is_active = true
--    - organization_id = null for first access, or a valid public.organizations.id
-- 2. public.org_sessions must exist and accept inserts.
-- 3. For platform admin access, either:
--    - public.platform_admins has code_hash = expected hash and active = true, or
--    - Edge env var PLATFORM_MASTER_CODE matches the submitted code exactly after trim+upper.
--
-- Hash format:
-- - lowercase hex SHA-256
-- - 64 chars
-- - no 0x prefix
--
-- Usage:
-- - Replace the 25 placeholder rows in provided_codes with the failing raw codes.
-- - Run sections in order.

-- ============================================================
-- 1) Paste the 25 failing codes here exactly as users received them
-- ============================================================
with provided_codes(raw_code) as (
  values
    ('ATLAS-XXXX-XXXX-0001'),
    ('ATLAS-XXXX-XXXX-0002'),
    ('ATLAS-XXXX-XXXX-0003'),
    ('ATLAS-XXXX-XXXX-0004'),
    ('ATLAS-XXXX-XXXX-0005'),
    ('ATLAS-XXXX-XXXX-0006'),
    ('ATLAS-XXXX-XXXX-0007'),
    ('ATLAS-XXXX-XXXX-0008'),
    ('ATLAS-XXXX-XXXX-0009'),
    ('ATLAS-XXXX-XXXX-0010'),
    ('ATLAS-XXXX-XXXX-0011'),
    ('ATLAS-XXXX-XXXX-0012'),
    ('ATLAS-XXXX-XXXX-0013'),
    ('ATLAS-XXXX-XXXX-0014'),
    ('ATLAS-XXXX-XXXX-0015'),
    ('ATLAS-XXXX-XXXX-0016'),
    ('ATLAS-XXXX-XXXX-0017'),
    ('ATLAS-XXXX-XXXX-0018'),
    ('ATLAS-XXXX-XXXX-0019'),
    ('ATLAS-XXXX-XXXX-0020'),
    ('ATLAS-XXXX-XXXX-0021'),
    ('ATLAS-XXXX-XXXX-0022'),
    ('ATLAS-XXXX-XXXX-0023'),
    ('ATLAS-XXXX-XXXX-0024'),
    ('ATLAS-XXXX-XXXX-0025')
),
normalized as (
  select
    raw_code,
    upper(trim(raw_code)) as normalized_code,
    encode(digest(upper(trim(raw_code)), 'sha256'), 'hex') as expected_code_hash,
    encode(digest(raw_code, 'sha256'), 'hex') as raw_hash,
    encode(digest(trim(raw_code), 'sha256'), 'hex') as trim_only_hash,
    encode(digest(upper(raw_code), 'sha256'), 'hex') as upper_only_hash
  from provided_codes
)
select
  n.raw_code,
  n.normalized_code,
  n.expected_code_hash,
  ac.id as matched_access_code_id,
  ac.is_active,
  ac.organization_id,
  o.name as organization_name,
  ac.created_at,
  ac.rotated_at,
  ac.code_preview,
  case when ac.id is not null then true else false end as exact_hash_row_exists,
  case when plain.id is not null then true else false end as plaintext_stored_in_code_hash,
  case when raw_variant.id is not null then true else false end as raw_hash_variant_exists,
  case when trim_variant.id is not null then true else false end as trim_only_hash_variant_exists,
  case when upper_variant.id is not null then true else false end as upper_only_hash_variant_exists,
  case
    when ac.id is null
      and plain.id is null
      and raw_variant.id is null
      and trim_variant.id is null
      and upper_variant.id is null
      then 'missing_row'
    when ac.id is not null and coalesce(ac.is_active, false) = false
      then 'inactive_row'
    when ac.id is not null and ac.organization_id is null
      then 'valid_first_access_code'
    when ac.id is not null and ac.organization_id is not null
      then 'valid_bound_code'
    when plain.id is not null
      then 'plaintext_in_code_hash'
    when raw_variant.id is not null or trim_variant.id is not null or upper_variant.id is not null
      then 'wrong_hash_normalization'
    else 'needs_manual_review'
  end as diagnosis
from normalized n
left join public.access_codes ac
  on ac.code_hash = n.expected_code_hash
left join public.organizations o
  on o.id = ac.organization_id
left join public.access_codes plain
  on plain.code_hash = n.normalized_code
left join public.access_codes raw_variant
  on raw_variant.code_hash = n.raw_hash
left join public.access_codes trim_variant
  on trim_variant.code_hash = n.trim_only_hash
left join public.access_codes upper_variant
  on upper_variant.code_hash = n.upper_only_hash
order by n.raw_code;

-- ============================================================
-- 2) Summary by failure bucket
-- ============================================================
with provided_codes(raw_code) as (
  values
    ('ATLAS-XXXX-XXXX-0001'),
    ('ATLAS-XXXX-XXXX-0002'),
    ('ATLAS-XXXX-XXXX-0003'),
    ('ATLAS-XXXX-XXXX-0004'),
    ('ATLAS-XXXX-XXXX-0005'),
    ('ATLAS-XXXX-XXXX-0006'),
    ('ATLAS-XXXX-XXXX-0007'),
    ('ATLAS-XXXX-XXXX-0008'),
    ('ATLAS-XXXX-XXXX-0009'),
    ('ATLAS-XXXX-XXXX-0010'),
    ('ATLAS-XXXX-XXXX-0011'),
    ('ATLAS-XXXX-XXXX-0012'),
    ('ATLAS-XXXX-XXXX-0013'),
    ('ATLAS-XXXX-XXXX-0014'),
    ('ATLAS-XXXX-XXXX-0015'),
    ('ATLAS-XXXX-XXXX-0016'),
    ('ATLAS-XXXX-XXXX-0017'),
    ('ATLAS-XXXX-XXXX-0018'),
    ('ATLAS-XXXX-XXXX-0019'),
    ('ATLAS-XXXX-XXXX-0020'),
    ('ATLAS-XXXX-XXXX-0021'),
    ('ATLAS-XXXX-XXXX-0022'),
    ('ATLAS-XXXX-XXXX-0023'),
    ('ATLAS-XXXX-XXXX-0024'),
    ('ATLAS-XXXX-XXXX-0025')
),
normalized as (
  select
    raw_code,
    upper(trim(raw_code)) as normalized_code,
    encode(digest(upper(trim(raw_code)), 'sha256'), 'hex') as expected_code_hash,
    encode(digest(raw_code, 'sha256'), 'hex') as raw_hash,
    encode(digest(trim(raw_code), 'sha256'), 'hex') as trim_only_hash,
    encode(digest(upper(raw_code), 'sha256'), 'hex') as upper_only_hash
  from provided_codes
),
diagnosed as (
  select
    n.raw_code,
    case
      when ac.id is null
        and plain.id is null
        and raw_variant.id is null
        and trim_variant.id is null
        and upper_variant.id is null
        then 'missing_row'
      when ac.id is not null and coalesce(ac.is_active, false) = false
        then 'inactive_row'
      when ac.id is not null and ac.organization_id is null
        then 'valid_first_access_code'
      when ac.id is not null and ac.organization_id is not null
        then 'valid_bound_code'
      when plain.id is not null
        then 'plaintext_in_code_hash'
      when raw_variant.id is not null or trim_variant.id is not null or upper_variant.id is not null
        then 'wrong_hash_normalization'
      else 'needs_manual_review'
    end as diagnosis
  from normalized n
  left join public.access_codes ac
    on ac.code_hash = n.expected_code_hash
  left join public.access_codes plain
    on plain.code_hash = n.normalized_code
  left join public.access_codes raw_variant
    on raw_variant.code_hash = n.raw_hash
  left join public.access_codes trim_variant
    on trim_variant.code_hash = n.trim_only_hash
  left join public.access_codes upper_variant
    on upper_variant.code_hash = n.upper_only_hash
)
select diagnosis, count(*) as code_count
from diagnosed
group by diagnosis
order by diagnosis;

-- ============================================================
-- 3) Repair A: ensure each raw code has the exact access_codes row the edge function expects
-- Safe for first-access codes: organization_id stays null unless a correct row already exists.
-- ============================================================
with provided_codes(raw_code) as (
  values
    ('ATLAS-XXXX-XXXX-0001'),
    ('ATLAS-XXXX-XXXX-0002'),
    ('ATLAS-XXXX-XXXX-0003'),
    ('ATLAS-XXXX-XXXX-0004'),
    ('ATLAS-XXXX-XXXX-0005'),
    ('ATLAS-XXXX-XXXX-0006'),
    ('ATLAS-XXXX-XXXX-0007'),
    ('ATLAS-XXXX-XXXX-0008'),
    ('ATLAS-XXXX-XXXX-0009'),
    ('ATLAS-XXXX-XXXX-0010'),
    ('ATLAS-XXXX-XXXX-0011'),
    ('ATLAS-XXXX-XXXX-0012'),
    ('ATLAS-XXXX-XXXX-0013'),
    ('ATLAS-XXXX-XXXX-0014'),
    ('ATLAS-XXXX-XXXX-0015'),
    ('ATLAS-XXXX-XXXX-0016'),
    ('ATLAS-XXXX-XXXX-0017'),
    ('ATLAS-XXXX-XXXX-0018'),
    ('ATLAS-XXXX-XXXX-0019'),
    ('ATLAS-XXXX-XXXX-0020'),
    ('ATLAS-XXXX-XXXX-0021'),
    ('ATLAS-XXXX-XXXX-0022'),
    ('ATLAS-XXXX-XXXX-0023'),
    ('ATLAS-XXXX-XXXX-0024'),
    ('ATLAS-XXXX-XXXX-0025')
)
insert into public.access_codes (
  code_hash,
  code_preview,
  is_active,
  organization_id,
  rotated_at
)
select
  encode(digest(upper(trim(raw_code)), 'sha256'), 'hex') as code_hash,
  left(upper(trim(raw_code)), 6) || '...' as code_preview,
  true as is_active,
  null as organization_id,
  null as rotated_at
from provided_codes
on conflict (code_hash) do update
set
  is_active = true,
  rotated_at = null,
  code_preview = excluded.code_preview;

-- ============================================================
-- 4) Repair B: deactivate legacy rows that stored plaintext or the wrong hash variant
-- Run this only after Repair A.
-- ============================================================
with provided_codes(raw_code) as (
  values
    ('ATLAS-XXXX-XXXX-0001'),
    ('ATLAS-XXXX-XXXX-0002'),
    ('ATLAS-XXXX-XXXX-0003'),
    ('ATLAS-XXXX-XXXX-0004'),
    ('ATLAS-XXXX-XXXX-0005'),
    ('ATLAS-XXXX-XXXX-0006'),
    ('ATLAS-XXXX-XXXX-0007'),
    ('ATLAS-XXXX-XXXX-0008'),
    ('ATLAS-XXXX-XXXX-0009'),
    ('ATLAS-XXXX-XXXX-0010'),
    ('ATLAS-XXXX-XXXX-0011'),
    ('ATLAS-XXXX-XXXX-0012'),
    ('ATLAS-XXXX-XXXX-0013'),
    ('ATLAS-XXXX-XXXX-0014'),
    ('ATLAS-XXXX-XXXX-0015'),
    ('ATLAS-XXXX-XXXX-0016'),
    ('ATLAS-XXXX-XXXX-0017'),
    ('ATLAS-XXXX-XXXX-0018'),
    ('ATLAS-XXXX-XXXX-0019'),
    ('ATLAS-XXXX-XXXX-0020'),
    ('ATLAS-XXXX-XXXX-0021'),
    ('ATLAS-XXXX-XXXX-0022'),
    ('ATLAS-XXXX-XXXX-0023'),
    ('ATLAS-XXXX-XXXX-0024'),
    ('ATLAS-XXXX-XXXX-0025')
),
normalized as (
  select
    raw_code,
    upper(trim(raw_code)) as normalized_code,
    encode(digest(upper(trim(raw_code)), 'sha256'), 'hex') as expected_code_hash,
    encode(digest(raw_code, 'sha256'), 'hex') as raw_hash,
    encode(digest(trim(raw_code), 'sha256'), 'hex') as trim_only_hash,
    encode(digest(upper(raw_code), 'sha256'), 'hex') as upper_only_hash
  from provided_codes
)
update public.access_codes ac
set
  is_active = false,
  rotated_at = coalesce(ac.rotated_at, public.now_utc())
from normalized n
where ac.code_hash <> n.expected_code_hash
  and ac.code_hash in (
    n.normalized_code,
    n.raw_hash,
    n.trim_only_hash,
    n.upper_only_hash
  );

-- ============================================================
-- 5) Optional repair C: bind codes to existing organizations by UUID
-- Use only if the 25 codes should already belong to existing orgs.
-- ============================================================
with provided_codes(raw_code, organization_id) as (
  values
    ('ATLAS-XXXX-XXXX-0001', '00000000-0000-0000-0000-000000000001'::uuid)
)
update public.access_codes ac
set organization_id = pc.organization_id
from provided_codes pc
where ac.code_hash = encode(digest(upper(trim(pc.raw_code)), 'sha256'), 'hex');

-- ============================================================
-- 6) Optional platform admin diagnostics
-- ============================================================
with provided_codes(raw_code) as (
  values
    ('ATLAS-PLATFORM-0001')
)
select
  raw_code,
  upper(trim(raw_code)) as normalized_code,
  encode(digest(upper(trim(raw_code)), 'sha256'), 'hex') as expected_code_hash,
  pa.id as platform_admin_id,
  pa.label,
  pa.active
from provided_codes pc
left join public.platform_admins pa
  on pa.code_hash = encode(digest(upper(trim(pc.raw_code)), 'sha256'), 'hex');
