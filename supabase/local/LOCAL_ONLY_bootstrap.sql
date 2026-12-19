-- LOCAL TEST ONLY. Synthetic Supabase compatibility layer for isolated Recruitment HUB migration tests.
-- Never apply this file to production or the Omega Ops database.

create schema if not exists auth;
create schema if not exists storage;

create table if not exists auth.users (
  id uuid primary key,
  email text unique,
  created_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(
      current_setting('request.jwt.claim.sub', true),
      current_setting('request.jwt.claims', true)::jsonb ->> 'sub'
    ),
    ''
  )::uuid;
$$;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb,
    '{}'::jsonb
  );
$$;

create or replace function public.is_nexus_owner()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role' = 'nexus_owner', false);
$$;

create table if not exists public.applicants (
  id uuid primary key default gen_random_uuid(),
  full_name text,
  created_at timestamptz not null default now()
);
alter table public.applicants enable row level security;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;

insert into storage.buckets (id, name, public)
values ('recruitment-media', 'recruitment-media', true)
on conflict (id) do nothing;

insert into auth.users (id, email)
values
  ('10000000-0000-4000-8000-000000000001', 'nexus-owner@test.local'),
  ('20000000-0000-4000-8000-000000000002', 'recruiter-a@test.local'),
  ('30000000-0000-4000-8000-000000000003', 'viewer-a@test.local'),
  ('40000000-0000-4000-8000-000000000004', 'recruiter-b@test.local')
on conflict (id) do nothing;

-- Match the service_role table/sequence grants present in Supabase projects.
grant usage on schema public, auth, storage to authenticated, anon, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all tables in schema storage to service_role;
grant all on all sequences in schema storage to service_role;
alter default privileges for role supabase_admin in schema public
  grant all on tables to service_role;
alter default privileges for role supabase_admin in schema public
  grant all on sequences to service_role;
alter default privileges for role supabase_admin in schema storage
  grant all on tables to service_role;
alter default privileges for role supabase_admin in schema storage
  grant all on sequences to service_role;
