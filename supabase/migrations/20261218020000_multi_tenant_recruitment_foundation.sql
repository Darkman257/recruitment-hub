-- Multi-tenant Recruitment HUB foundation.
-- Central candidate records remain platform-managed; company access is consent- and submission-scoped.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.recruitment_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  organization_type text not null check (organization_type in ('employer', 'agency')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recruitment_organizations_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

create table if not exists public.recruitment_organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.recruitment_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'recruiter' check (role in ('owner', 'admin', 'recruiter', 'viewer')),
  status text not null default 'active' check (status in ('active', 'invited', 'suspended')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

alter table public.recruitment_job_positions
  add column if not exists organization_id uuid references public.recruitment_organizations(id) on delete restrict;

-- Omega is the first connected employer workspace. Existing job requirements stay with Omega.
insert into public.recruitment_organizations (name, slug, organization_type, status)
values ('Omega Contracting & Trading', 'omega-contracting-trading', 'employer', 'active')
on conflict (slug) do update
set name = excluded.name,
    organization_type = excluded.organization_type,
    status = excluded.status;

update public.recruitment_job_positions
set organization_id = (
  select id from public.recruitment_organizations
  where slug = 'omega-contracting-trading'
)
where organization_id is null;

alter table public.recruitment_job_positions
  alter column organization_id set not null;

create unique index if not exists recruitment_job_positions_id_org_uidx
  on public.recruitment_job_positions (id, organization_id);

alter table public.recruitment_candidates
  add column if not exists pool_visibility text not null default 'platform_only',
  add column if not exists sharing_consent_status text not null default 'unknown',
  add column if not exists pool_owner_organization_id uuid references public.recruitment_organizations(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'recruitment_candidates_pool_visibility_check'
      and conrelid = 'public.recruitment_candidates'::regclass
  ) then
    alter table public.recruitment_candidates
      add constraint recruitment_candidates_pool_visibility_check
      check (pool_visibility in ('platform_only', 'organization_only', 'shared'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'recruitment_candidates_sharing_consent_check'
      and conrelid = 'public.recruitment_candidates'::regclass
  ) then
    alter table public.recruitment_candidates
      add constraint recruitment_candidates_sharing_consent_check
      check (sharing_consent_status in ('unknown', 'pending', 'consented', 'withdrawn'));
  end if;
end $$;

create table if not exists public.recruitment_candidate_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.recruitment_organizations(id) on delete restrict,
  candidate_id uuid not null references public.recruitment_candidates(id) on delete restrict,
  job_position_id uuid,
  status text not null default 'submitted'
    check (status in ('draft', 'submitted', 'reviewing', 'shortlisted', 'interviewing', 'offered', 'hired', 'rejected', 'withdrawn')),
  source text not null default 'central_pool'
    check (source in ('central_pool', 'internet', 'referral', 'agency', 'direct')),
  match_score numeric(5,2) check (match_score is null or (match_score >= 0 and match_score <= 100)),
  match_evidence jsonb not null default '{}'::jsonb,
  notes text,
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recruitment_candidate_submissions_job_org_fkey
    foreign key (job_position_id, organization_id)
    references public.recruitment_job_positions(id, organization_id)
    on delete restrict
);

-- Separate NULL-job and concrete-job uniqueness; avoid sentinel UUID collisions.
drop index if exists public.recruitment_candidate_submissions_active_uidx;
create unique index if not exists recruitment_candidate_submissions_active_no_job_uidx
  on public.recruitment_candidate_submissions (organization_id, candidate_id)
  where job_position_id is null and status not in ('rejected', 'withdrawn');
create unique index if not exists recruitment_candidate_submissions_active_job_uidx
  on public.recruitment_candidate_submissions (organization_id, candidate_id, job_position_id)
  where job_position_id is not null and status not in ('rejected', 'withdrawn');

create index if not exists recruitment_candidate_submissions_org_status_idx
  on public.recruitment_candidate_submissions (organization_id, status, submitted_at desc);
create index if not exists recruitment_candidate_submissions_candidate_idx
  on public.recruitment_candidate_submissions (candidate_id, created_at desc);
create index if not exists recruitment_candidates_pool_visibility_idx
  on public.recruitment_candidates (pool_visibility, sharing_consent_status);
create index if not exists recruitment_job_positions_org_status_idx
  on public.recruitment_job_positions (organization_id, status, created_at desc);

alter table public.recruitment_onboarding_queue
  add column if not exists submission_id uuid references public.recruitment_candidate_submissions(id) on delete set null;
create index if not exists recruitment_onboarding_queue_submission_idx
  on public.recruitment_onboarding_queue (submission_id);

create or replace function private.is_recruitment_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_nexus_owner(), false)
    or exists (
      select 1
      from public.recruitment_organization_memberships m
      join public.recruitment_organizations o on o.id = m.organization_id
      where m.organization_id = p_organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
        and o.status = 'active'
    );
$$;

create or replace function private.has_recruitment_org_role(p_organization_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_nexus_owner(), false)
    or exists (
      select 1
      from public.recruitment_organization_memberships m
      join public.recruitment_organizations o on o.id = m.organization_id
      where m.organization_id = p_organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
        and o.status = 'active'
        and m.role = any (p_roles)
    );
$$;

create or replace function public.has_recruitment_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_nexus_owner(), false)
    or exists (
      select 1
      from public.recruitment_organization_memberships m
      join public.recruitment_organizations o on o.id = m.organization_id
      where m.user_id = auth.uid()
        and m.status = 'active'
        and o.status = 'active'
    );
$$;

create or replace function public.get_my_recruitment_organizations()
returns table (
  id uuid,
  name text,
  slug text,
  organization_type text,
  role text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.id,
    o.name,
    o.slug,
    o.organization_type,
    coalesce(
      (select m.role
       from public.recruitment_organization_memberships m
       where m.organization_id = o.id
         and m.user_id = auth.uid()
         and m.status = 'active'
       limit 1),
      'platform_admin'
    ) as role
  from public.recruitment_organizations o
  where o.status = 'active'
    and (
      coalesce(public.is_nexus_owner(), false)
      or exists (
        select 1
        from public.recruitment_organization_memberships m
        where m.organization_id = o.id
          and m.user_id = auth.uid()
          and m.status = 'active'
      )
    )
  order by o.name;
$$;

revoke all on function private.is_recruitment_org_member(uuid) from public, anon;
revoke all on function private.has_recruitment_org_role(uuid, text[]) from public, anon;
grant execute on function private.is_recruitment_org_member(uuid) to authenticated;
grant execute on function private.has_recruitment_org_role(uuid, text[]) to authenticated;

revoke all on function public.has_recruitment_access() from public, anon;
grant execute on function public.has_recruitment_access() to authenticated;
revoke all on function public.get_my_recruitment_organizations() from public, anon;
grant execute on function public.get_my_recruitment_organizations() to authenticated;

alter table public.recruitment_organizations enable row level security;
alter table public.recruitment_organization_memberships enable row level security;
alter table public.recruitment_candidate_submissions enable row level security;

grant select, insert, update, delete on public.recruitment_organizations to authenticated;
grant select, insert, update, delete on public.recruitment_organization_memberships to authenticated;
grant select, insert, update, delete on public.recruitment_candidate_submissions to authenticated;
grant select, insert, update, delete on public.recruitment_job_positions to authenticated;
grant select on public.recruitment_candidates, public.recruitment_profiles to authenticated;

drop policy if exists recruitment_organizations_select on public.recruitment_organizations;
create policy recruitment_organizations_select
on public.recruitment_organizations for select to authenticated
using (private.is_recruitment_org_member(id));

drop policy if exists recruitment_organizations_insert on public.recruitment_organizations;
create policy recruitment_organizations_insert
on public.recruitment_organizations for insert to authenticated
with check (public.is_nexus_owner());

drop policy if exists recruitment_organizations_update on public.recruitment_organizations;
create policy recruitment_organizations_update
on public.recruitment_organizations for update to authenticated
using (private.has_recruitment_org_role(id, array['owner', 'admin']))
with check (private.has_recruitment_org_role(id, array['owner', 'admin']));

drop policy if exists recruitment_organizations_delete on public.recruitment_organizations;
create policy recruitment_organizations_delete
on public.recruitment_organizations for delete to authenticated
using (public.is_nexus_owner());

drop policy if exists recruitment_org_memberships_select on public.recruitment_organization_memberships;
create policy recruitment_org_memberships_select
on public.recruitment_organization_memberships for select to authenticated
using (
  user_id = auth.uid()
  or private.has_recruitment_org_role(organization_id, array['owner', 'admin'])
);

drop policy if exists recruitment_org_memberships_insert on public.recruitment_organization_memberships;
create policy recruitment_org_memberships_insert
on public.recruitment_organization_memberships for insert to authenticated
with check (public.is_nexus_owner());

drop policy if exists recruitment_org_memberships_update on public.recruitment_organization_memberships;
create policy recruitment_org_memberships_update
on public.recruitment_organization_memberships for update to authenticated
using (public.is_nexus_owner())
with check (public.is_nexus_owner());

drop policy if exists recruitment_org_memberships_delete on public.recruitment_organization_memberships;
create policy recruitment_org_memberships_delete
on public.recruitment_organization_memberships for delete to authenticated
using (public.is_nexus_owner());

drop policy if exists owner_select_recruitment_job_positions on public.recruitment_job_positions;
drop policy if exists owner_insert_recruitment_job_positions on public.recruitment_job_positions;
drop policy if exists owner_update_recruitment_job_positions on public.recruitment_job_positions;
drop policy if exists owner_delete_recruitment_job_positions on public.recruitment_job_positions;

drop policy if exists recruitment_job_positions_select_tenant on public.recruitment_job_positions;
create policy recruitment_job_positions_select_tenant
on public.recruitment_job_positions for select to authenticated
using (private.is_recruitment_org_member(organization_id));

drop policy if exists recruitment_job_positions_insert_tenant on public.recruitment_job_positions;
create policy recruitment_job_positions_insert_tenant
on public.recruitment_job_positions for insert to authenticated
with check (
  exists (
    select 1 from public.recruitment_organizations o
    where o.id = organization_id and o.status = 'active'
  )
  and private.has_recruitment_org_role(organization_id, array['owner', 'admin', 'recruiter'])
);

drop policy if exists recruitment_job_positions_update_tenant on public.recruitment_job_positions;
create policy recruitment_job_positions_update_tenant
on public.recruitment_job_positions for update to authenticated
using (private.has_recruitment_org_role(organization_id, array['owner', 'admin', 'recruiter']))
with check (private.has_recruitment_org_role(organization_id, array['owner', 'admin', 'recruiter']));

drop policy if exists recruitment_job_positions_delete_tenant on public.recruitment_job_positions;
create policy recruitment_job_positions_delete_tenant
on public.recruitment_job_positions for delete to authenticated
using (private.has_recruitment_org_role(organization_id, array['owner', 'admin']));

drop policy if exists owner_select_recruitment_candidates on public.recruitment_candidates;
drop policy if exists owner_insert_recruitment_candidates on public.recruitment_candidates;
drop policy if exists owner_update_recruitment_candidates on public.recruitment_candidates;
drop policy if exists owner_delete_recruitment_candidates on public.recruitment_candidates;

drop policy if exists recruitment_candidates_select_scoped on public.recruitment_candidates;
drop policy if exists recruitment_candidates_insert_platform on public.recruitment_candidates;
drop policy if exists recruitment_candidates_update_platform on public.recruitment_candidates;
drop policy if exists recruitment_candidates_delete_platform on public.recruitment_candidates;

create policy recruitment_candidates_select_scoped
on public.recruitment_candidates for select to authenticated
using (
  public.is_nexus_owner()
  or (
    pool_visibility = 'shared'
    and sharing_consent_status = 'consented'
    and exists (
      select 1
      from public.recruitment_organization_memberships m
      join public.recruitment_organizations o on o.id = m.organization_id
      where m.user_id = auth.uid()
        and m.status = 'active'
        and o.status = 'active'
    )
  )
  or (
    pool_visibility = 'organization_only'
    and exists (
      select 1
      from public.recruitment_organization_memberships m
      join public.recruitment_organizations o on o.id = m.organization_id
      where m.organization_id = pool_owner_organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
        and o.status = 'active'
    )
  )
  or (
    sharing_consent_status = 'consented'
    and exists (
      select 1
      from public.recruitment_candidate_submissions s
      where s.candidate_id = id
        and s.status not in ('withdrawn')
        and private.is_recruitment_org_member(s.organization_id)
    )
  )
  or (
    pool_visibility = 'organization_only'
    and exists (
      select 1
      from public.recruitment_candidate_submissions s
      where s.candidate_id = id
        and s.organization_id = pool_owner_organization_id
        and s.status not in ('withdrawn')
        and private.is_recruitment_org_member(s.organization_id)
    )
  )
);

create policy recruitment_candidates_insert_platform
on public.recruitment_candidates for insert to authenticated
with check (public.is_nexus_owner());

create policy recruitment_candidates_update_platform
on public.recruitment_candidates for update to authenticated
using (public.is_nexus_owner())
with check (public.is_nexus_owner());

create policy recruitment_candidates_delete_platform
on public.recruitment_candidates for delete to authenticated
using (public.is_nexus_owner());

drop policy if exists nexus_owner_all_recruitment_profiles on public.recruitment_profiles;
drop policy if exists recruitment_profiles_select_scoped on public.recruitment_profiles;

create policy recruitment_profiles_select_scoped
on public.recruitment_profiles for select to authenticated
using (
  public.is_nexus_owner()
  or exists (
    select 1
    from public.recruitment_candidates c
    where c.id = candidate_id
  )
);

drop policy if exists recruitment_candidate_submissions_select on public.recruitment_candidate_submissions;
create policy recruitment_candidate_submissions_select
on public.recruitment_candidate_submissions for select to authenticated
using (private.is_recruitment_org_member(organization_id));

drop policy if exists recruitment_candidate_submissions_insert on public.recruitment_candidate_submissions;
create policy recruitment_candidate_submissions_insert
on public.recruitment_candidate_submissions for insert to authenticated
with check (
  exists (
    select 1 from public.recruitment_organizations o
    where o.id = organization_id and o.status = 'active'
  )
  and private.has_recruitment_org_role(organization_id, array['owner', 'admin', 'recruiter'])
  and submitted_by = auth.uid()
  and exists (
    select 1
    from public.recruitment_candidates c
    where c.id = candidate_id
      and (
        (c.pool_visibility = 'shared' and c.sharing_consent_status = 'consented')
        or (c.pool_visibility = 'organization_only' and c.pool_owner_organization_id = organization_id)
      )
  )
);

drop policy if exists recruitment_candidate_submissions_update on public.recruitment_candidate_submissions;
create policy recruitment_candidate_submissions_update
on public.recruitment_candidate_submissions for update to authenticated
using (private.has_recruitment_org_role(organization_id, array['owner', 'admin', 'recruiter']))
with check (private.has_recruitment_org_role(organization_id, array['owner', 'admin', 'recruiter']));

drop policy if exists recruitment_candidate_submissions_delete on public.recruitment_candidate_submissions;
create policy recruitment_candidate_submissions_delete
on public.recruitment_candidate_submissions for delete to authenticated
using (private.has_recruitment_org_role(organization_id, array['owner', 'admin']));

-- Tenant identity is immutable after creation. Membership in multiple organizations
-- must not allow moving jobs or submissions across tenant boundaries.
create or replace function private.guard_recruitment_tenant_identity()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_table_name = 'recruitment_job_positions' then
    if new.organization_id is distinct from old.organization_id then
      raise exception 'Job organization cannot be changed after creation'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'recruitment_candidate_submissions' then
    if new.organization_id is distinct from old.organization_id
       or new.candidate_id is distinct from old.candidate_id
       or new.job_position_id is distinct from old.job_position_id
       or new.submitted_by is distinct from old.submitted_by
       or new.submitted_at is distinct from old.submitted_at
       or new.created_at is distinct from old.created_at then
      raise exception 'Submission tenant and identity fields are immutable'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists recruitment_job_positions_guard_tenant on public.recruitment_job_positions;
create trigger recruitment_job_positions_guard_tenant
before update on public.recruitment_job_positions
for each row execute function private.guard_recruitment_tenant_identity();

drop trigger if exists recruitment_candidate_submissions_guard_tenant on public.recruitment_candidate_submissions;
create trigger recruitment_candidate_submissions_guard_tenant
before update on public.recruitment_candidate_submissions
for each row execute function private.guard_recruitment_tenant_identity();

create or replace function private.set_recruitment_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists recruitment_organizations_set_updated_at on public.recruitment_organizations;
create trigger recruitment_organizations_set_updated_at
before update on public.recruitment_organizations
for each row execute function private.set_recruitment_updated_at();

drop trigger if exists recruitment_candidate_submissions_set_updated_at on public.recruitment_candidate_submissions;
create trigger recruitment_candidate_submissions_set_updated_at
before update on public.recruitment_candidate_submissions
for each row execute function private.set_recruitment_updated_at();
