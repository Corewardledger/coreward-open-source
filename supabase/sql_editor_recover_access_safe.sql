-- CoreWard Atlas - Safe access recovery bootstrap
-- Purpose:
-- 1) Recreate/activate access codes safely (idempotent).
-- 2) Recreate/activate platform admin code safely (idempotent).
-- 3) Provide verification queries before and after.
--
-- Notes:
-- - Run as project owner/service role in Supabase SQL Editor.
-- - This script does NOT drop tables and does NOT wipe data.
-- - Access codes are inserted as first-access (organization_id = null).
-- - If a code already exists, it is reactivated and kept.

create extension if not exists pgcrypto;

-- =========================================================
-- A) PRE-CHECKS
-- =========================================================
select
  to_regclass('public.access_codes') is not null as has_access_codes,
  to_regclass('public.platform_admins') is not null as has_platform_admins,
  to_regclass('public.organizations') is not null as has_organizations,
  to_regclass('public.org_sessions') is not null as has_org_sessions;

-- =========================================================
-- B) INPUT CODES
-- =========================================================
-- Replace platform master code if needed.
-- The value below matches current frontend .env default in this project.
with platform_code(raw_code) as (
  values ('ATLAS-PLATFORM-0001')
)
insert into public.platform_admins (label, code_hash, active)
select
  'platform-recovery',
  encode(digest(upper(trim(raw_code)), 'sha256'), 'hex'),
  true
from platform_code
on conflict (code_hash) do update
set active = true;

-- Access codes provided by the project owner.
with provided_codes(raw_code) as (
  values
    ('ATLAS-VBT7-34P6-FS9D'),
    ('ATLAS-CNEU-ST7Y-YM49'),
    ('ATLAS-HLHX-4PKB-T5P7'),
    ('ATLAS-NRY5-HKRU-34RX'),
    ('ATLAS-4SUG-VRTL-393Y'),
    ('ATLAS-NW34-H558-692C'),
    ('ATLAS-VWEA-YC3F-XTCA'),
    ('ATLAS-CM22-Y3CG-PWHE'),
    ('ATLAS-GVB6-3PQX-JXB8'),
    ('ATLAS-TATT-AY5S-DNJN'),
    ('ATLAS-K2PR-9KDV-FFTH'),
    ('ATLAS-CF5K-6GGH-UGJU'),
    ('ATLAS-4Q2A-VS8A-7ZR2'),
    ('ATLAS-GY6T-EDQ2-UEGL'),
    ('ATLAS-GS6T-Q9GT-M44S'),
    ('ATLAS-2QVD-8BFC-6BEU'),
    ('ATLAS-QA6V-23DY-3BR9'),
    ('ATLAS-5VDA-HNZM-DMUE'),
    ('ATLAS-D8EJ-EG78-TA3T'),
    ('ATLAS-UW9H-PZEM-A4FQ'),
    ('ATLAS-7JJU-AGUZ-Z48Q'),
    ('ATLAS-SDFW-6S2C-X4CN'),
    ('ATLAS-8YVZ-DAEJ-32XH'),
    ('ATLAS-PQEG-ZMEC-NAMQ'),
    ('ATLAS-7FBF-AUJW-KNYJ')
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

-- =========================================================
-- C) OPTIONAL BINDING (disabled by default)
-- =========================================================
-- Use only if a code must be permanently bound to a known org UUID.
-- Uncomment and fill values:
--
-- with bind_map(raw_code, organization_id) as (
--   values
--     ('ATLAS-VBT7-34P6-FS9D', '00000000-0000-0000-0000-000000000000'::uuid)
-- )
-- update public.access_codes ac
-- set organization_id = bm.organization_id
-- from bind_map bm
-- where ac.code_hash = encode(digest(upper(trim(bm.raw_code)), 'sha256'), 'hex');

-- =========================================================
-- D) POST-CHECKS
-- =========================================================
-- 1) Ensure all provided codes now exist and are active.
with provided_codes(raw_code) as (
  values
    ('ATLAS-VBT7-34P6-FS9D'),
    ('ATLAS-CNEU-ST7Y-YM49'),
    ('ATLAS-HLHX-4PKB-T5P7'),
    ('ATLAS-NRY5-HKRU-34RX'),
    ('ATLAS-4SUG-VRTL-393Y'),
    ('ATLAS-NW34-H558-692C'),
    ('ATLAS-VWEA-YC3F-XTCA'),
    ('ATLAS-CM22-Y3CG-PWHE'),
    ('ATLAS-GVB6-3PQX-JXB8'),
    ('ATLAS-TATT-AY5S-DNJN'),
    ('ATLAS-K2PR-9KDV-FFTH'),
    ('ATLAS-CF5K-6GGH-UGJU'),
    ('ATLAS-4Q2A-VS8A-7ZR2'),
    ('ATLAS-GY6T-EDQ2-UEGL'),
    ('ATLAS-GS6T-Q9GT-M44S'),
    ('ATLAS-2QVD-8BFC-6BEU'),
    ('ATLAS-QA6V-23DY-3BR9'),
    ('ATLAS-5VDA-HNZM-DMUE'),
    ('ATLAS-D8EJ-EG78-TA3T'),
    ('ATLAS-UW9H-PZEM-A4FQ'),
    ('ATLAS-7JJU-AGUZ-Z48Q'),
    ('ATLAS-SDFW-6S2C-X4CN'),
    ('ATLAS-8YVZ-DAEJ-32XH'),
    ('ATLAS-PQEG-ZMEC-NAMQ'),
    ('ATLAS-7FBF-AUJW-KNYJ')
),
normalized as (
  select
    raw_code,
    encode(digest(upper(trim(raw_code)), 'sha256'), 'hex') as code_hash
  from provided_codes
)
select
  n.raw_code,
  ac.id as access_code_id,
  ac.is_active,
  ac.organization_id,
  ac.created_at,
  ac.rotated_at
from normalized n
left join public.access_codes ac on ac.code_hash = n.code_hash
order by n.raw_code;

-- 2) Platform code diagnostic.
with platform_code(raw_code) as (
  values ('ATLAS-PLATFORM-0001')
)
select
  pc.raw_code,
  pa.id as platform_admin_id,
  pa.label,
  pa.active,
  pa.created_at
from platform_code pc
left join public.platform_admins pa
  on pa.code_hash = encode(digest(upper(trim(pc.raw_code)), 'sha256'), 'hex');
