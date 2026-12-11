-- Wisconsin Aerial — photo storage
--
-- Run this after 0001_init.sql (SQL Editor -> New query -> paste -> Run). Safe to re-run.
--
-- Photos, orthomosaics and other attachments now go into the private `site-media`
-- storage bucket (created in 0001) instead of being stored inside database rows.
-- Files live under a folder named after their project: <site id>/...
--
-- Who can read them:
--   * the operator who owns the project (signed in with email + password);
--   * a client who entered the project's current access code. The client's browser
--     gets an anonymous Supabase session (turn on Authentication -> Sign In / Providers
--     -> "Allow anonymous sign-ins"), and claim_site_access() records that this
--     anonymous user entered the right code. Changing the project's code or turning
--     off client access cuts that access off immediately.

-- ------------------------------------------------------------------
-- Client access grants
-- ------------------------------------------------------------------
create table if not exists public.client_grants (
  user_id uuid not null references auth.users(id) on delete cascade,
  site_id text not null references public.sites(id) on delete cascade,
  access_code text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, site_id)
);

alter table public.client_grants enable row level security;
-- No policies: only the SECURITY DEFINER function below writes or reads this table.
revoke all on public.client_grants from anon, authenticated;

-- Client portal entry point: checks the code, records the grant for the current
-- (anonymous) user, and returns the project like get_site_by_access_code().
create or replace function public.claim_site_access(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site public.sites%rowtype;
  v_flights jsonb;
begin
  select * into v_site from public.sites
    where lower(access_code) = lower(p_code) and client_access_enabled = true
    limit 1;

  if v_site.id is null then
    return null;
  end if;

  if auth.uid() is not null then
    insert into public.client_grants (user_id, site_id, access_code)
      values (auth.uid(), v_site.id, v_site.access_code)
      on conflict (user_id, site_id) do update set access_code = excluded.access_code, created_at = now();
  end if;

  select coalesce(jsonb_agg(f order by f.n), '[]'::jsonb) into v_flights
    from public.flights f where f.site_id = v_site.id;

  return jsonb_build_object('site', to_jsonb(v_site), 'flights', v_flights);
end;
$$;

grant execute on function public.claim_site_access(text) to anon, authenticated;

-- Used by the storage policy below. SECURITY DEFINER so the policy can look at
-- sites/client_grants without giving clients any access to those tables.
create or replace function public.can_read_site_media(p_site_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sites s
    where s.id = p_site_id and s.owner_id = auth.uid()
  ) or exists (
    select 1 from public.client_grants g
    join public.sites s on s.id = g.site_id
    where g.user_id = auth.uid()
      and g.site_id = p_site_id
      and s.client_access_enabled = true
      and lower(s.access_code) = lower(g.access_code)
  );
$$;

create or replace function public.owns_site(p_site_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.sites s where s.id = p_site_id and s.owner_id = auth.uid());
$$;

grant execute on function public.can_read_site_media(text) to authenticated;
grant execute on function public.owns_site(text) to authenticated;

-- ------------------------------------------------------------------
-- Storage policies for the site-media bucket
-- ------------------------------------------------------------------
drop policy if exists "site_media_read" on storage.objects;
create policy "site_media_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'site-media' and public.can_read_site_media((storage.foldername(name))[1]));

drop policy if exists "site_media_insert" on storage.objects;
create policy "site_media_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-media' and public.owns_site((storage.foldername(name))[1]));

drop policy if exists "site_media_update" on storage.objects;
create policy "site_media_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'site-media' and public.owns_site((storage.foldername(name))[1]))
  with check (bucket_id = 'site-media' and public.owns_site((storage.foldername(name))[1]));

drop policy if exists "site_media_delete" on storage.objects;
create policy "site_media_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-media' and public.owns_site((storage.foldername(name))[1]));
