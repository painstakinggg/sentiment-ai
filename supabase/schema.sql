-- Sentiment AI — Supabase PostgreSQL Schema (Free-Tier Compatible)
-- Run this SQL inside your Supabase SQL Editor to enable persistent cloud storage.

create table if not exists public.inspections (
  id text primary key,
  owner_id text not null,
  origin text not null check (origin in ('live_github', 'demo_dataset')),
  repo_full_name text not null,
  branch text not null,
  status text not null check (status in ('running', 'completed', 'failed')),
  overall_posture text,
  findings_count integer not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  payload jsonb not null
);

create index if not exists idx_inspections_owner_created on public.inspections (owner_id, created_at desc);

create index if not exists idx_inspections_repo_created
  on public.inspections (repo_full_name, created_at desc);

create index if not exists idx_inspections_origin
  on public.inspections (origin);

-- Optional normalized findings table for cross-repo SQL queries
create table if not exists public.inspection_findings (
  id text primary key,
  inspection_id text not null references public.inspections(id) on delete cascade,
  severity text not null check (severity in ('Critical', 'High', 'Medium', 'Low')),
  agent text not null,
  source_tool text not null,
  file_path text not null,
  line_start integer not null,
  line_end integer not null,
  title text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_findings_inspection_severity
  on public.inspection_findings (inspection_id, severity);

-- Lock down direct public access; access exclusively via server-side SUPABASE_SERVICE_ROLE_KEY
alter table public.inspections enable row level security;
alter table public.inspection_findings enable row level security;


-- Server-only application settings. Access is restricted to the service-role key.
create table if not exists public.app_settings (
  owner_id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;


-- Upgrade existing installations before deploying the owner-scoped application.
alter table public.inspections add column if not exists owner_id text;
update public.inspections set owner_id = 'owner' where owner_id is null;
alter table public.inspections alter column owner_id set not null;
create index if not exists idx_inspections_owner_created on public.inspections (owner_id, created_at desc);

-- Replace the former single global settings row with per-principal settings.
alter table public.app_settings add column if not exists owner_id text;
update public.app_settings set owner_id = 'owner' where owner_id is null;
alter table public.app_settings alter column owner_id set not null;
alter table public.app_settings drop constraint if exists app_settings_pkey;
alter table public.app_settings drop column if exists id;
alter table public.app_settings add primary key (owner_id);


-- Shared, atomic rate-limit buckets for horizontally scaled production instances.
create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null,
  expires_at timestamptz not null
);
create index if not exists idx_rate_limit_buckets_expires on public.rate_limit_buckets (expires_at);
alter table public.rate_limit_buckets enable row level security;

create or replace function public.consume_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_expires_at timestamptz;
begin
  if p_window_seconds < 1 or p_max_requests < 1 then
    raise exception 'Invalid rate-limit configuration';
  end if;

  insert into public.rate_limit_buckets (bucket_key, window_started_at, request_count, expires_at)
  values (p_bucket_key, now(), 1, now() + make_interval(secs => p_window_seconds))
  on conflict (bucket_key) do update
  set
    window_started_at = case
      when public.rate_limit_buckets.expires_at <= now() then now()
      else public.rate_limit_buckets.window_started_at
    end,
    request_count = case
      when public.rate_limit_buckets.expires_at <= now() then 1
      else public.rate_limit_buckets.request_count + 1
    end,
    expires_at = case
      when public.rate_limit_buckets.expires_at <= now() then now() + make_interval(secs => p_window_seconds)
      else public.rate_limit_buckets.expires_at
    end
  returning request_count, expires_at into v_count, v_expires_at;

  return query select
    (v_count <= p_max_requests),
    greatest(1, ceil(extract(epoch from (v_expires_at - now())))::integer);

  if v_count = 1 then
    delete from public.rate_limit_buckets where expires_at < now() - interval '2 hours';
  end if;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
