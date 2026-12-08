-- Access "social": someone (e.g. the quality reviewer) who only uses the
-- Social Media workspace. Kept apart from role (owner/admin/member) so
-- nothing existing changes. The app redirects them away from everything
-- else; here the database makes sure they cannot read agency data either.
-- Only additions: nothing is dropped.

alter table public.user_profiles
  add column if not exists access text not null default 'all' check (access in ('all', 'social'));

-- Users may edit their own profile, but never their own access level.
create or replace function public.guard_profile_access()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.access is distinct from old.access and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'access can only be changed by the server';
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'user_profiles_guard_access') then
    create trigger user_profiles_guard_access before update on public.user_profiles
      for each row execute function public.guard_profile_access();
  end if;
end $$;

-- Agency staff: full access, and not a client's team member (they log in
-- for /meine-videos only).
create or replace function public.is_agency_user()
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select coalesce(
    (select access = 'all' from public.user_profiles where id = (select auth.uid()))
    and not exists (select 1 from public.content_members where user_id = (select auth.uid())),
    false
  );
$$;

-- One restrictive policy on every table with RLS (except user_profiles,
-- which everyone needs for their own name and role): logged-in users who
-- are not agency staff get nothing, whatever the other policies allow.
-- The content tables are read with the service key, which bypasses RLS.
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and c.relname <> 'user_profiles'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'agency_only')
  loop
    execute format(
      'create policy agency_only on public.%I as restrictive for all to authenticated using ((select public.is_agency_user())) with check ((select public.is_agency_user()))',
      t.relname
    );
  end loop;
end $$;

-- Invite links for Krileo accounts (owner creates one on /team, the person
-- opens /beitreten/<token> and sets their own email and password).
create table if not exists public.app_invites (
  token text primary key,
  full_name text not null,
  access text not null default 'social' check (access in ('all', 'social')),
  created_by uuid references auth.users(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.app_invites enable row level security;
