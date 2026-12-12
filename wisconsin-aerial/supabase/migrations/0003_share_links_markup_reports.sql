-- Wisconsin Aerial — share links, markup, measuring scales and report layouts
--
-- Run this after 0001_init.sql and 0002_media_storage.sql (SQL Editor -> New query ->
-- paste -> Run). Safe to re-run.
--
-- Adds:
--   * sites.scales         how each image's measuring scale was set (per image)
--   * sites.report_layout  the PDF report layout the pilot designed
--   * annotations          pins, notes, issue tags and saved measurements on images
--   * annotation_comments  comments from the pilot and from clients
--   * share links that open a project on any device: the link holder's browser gets
--     an anonymous session and claim_shared_project() records a grant, which lets it
--     read that project's photos and comment on its shared notes. Revoking the link,
--     letting it expire, or turning off client access cuts that off.

-- ------------------------------------------------------------------
-- New columns
-- ------------------------------------------------------------------
alter table public.sites add column if not exists scales jsonb not null default '{}'::jsonb;
alter table public.sites add column if not exists report_layout jsonb;

-- ------------------------------------------------------------------
-- Markup
-- ------------------------------------------------------------------
create table if not exists public.annotations (
  id text primary key,
  site_id text not null references public.sites(id) on delete cascade,
  image_key text not null,
  kind text not null check (kind in ('pin', 'distance', 'area')),
  data jsonb not null default '{}'::jsonb,   -- points, title, note, tag, status, clientVisible
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists annotations_site_id_idx on public.annotations(site_id);

create table if not exists public.annotation_comments (
  id uuid primary key default gen_random_uuid(),
  annotation_id text not null references public.annotations(id) on delete cascade,
  site_id text not null references public.sites(id) on delete cascade,
  author_role text not null check (author_role in ('pilot', 'client')),
  author_name text check (author_name is null or char_length(author_name) <= 80),
  author_user uuid,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists annotation_comments_annotation_idx on public.annotation_comments(annotation_id);

alter table public.annotations enable row level security;
alter table public.annotation_comments enable row level security;

drop policy if exists "annotations_owner_all" on public.annotations;
create policy "annotations_owner_all" on public.annotations
  for all to authenticated
  using (public.owns_site(site_id))
  with check (public.owns_site(site_id));

drop policy if exists "annotation_comments_owner_all" on public.annotation_comments;
create policy "annotation_comments_owner_all" on public.annotation_comments
  for all to authenticated
  using (public.owns_site(site_id))
  with check (public.owns_site(site_id));

revoke all on public.annotations from anon;
revoke all on public.annotation_comments from anon;

-- ------------------------------------------------------------------
-- Share links: only a project's owner may make one for it
-- ------------------------------------------------------------------
-- The 0001 policy only checked who made the link, so any signed-in session (a
-- client's anonymous one included) could make a link to a project it doesn't own.
drop policy if exists "share_links_owner_all" on public.share_links;
create policy "share_links_owner_all" on public.share_links
  for all to authenticated
  using (created_by = auth.uid() and public.owns_site(site_id))
  with check (created_by = auth.uid() and public.owns_site(site_id));

-- ------------------------------------------------------------------
-- Share-link grants
-- ------------------------------------------------------------------
create table if not exists public.share_grants (
  user_id uuid not null references auth.users(id) on delete cascade,
  share_link_id uuid not null references public.share_links(id) on delete cascade,
  site_id text not null references public.sites(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, share_link_id)
);
alter table public.share_grants enable row level security;
-- No policies: only the SECURITY DEFINER functions below read or write this table.
revoke all on public.share_grants from anon, authenticated;

-- True when the current (anonymous) user entered this project's current access code,
-- or opened a share link for it that is still valid. Client access must be on.
create or replace function public.has_client_access(p_site_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    exists (
      select 1 from public.client_grants g
      join public.sites s on s.id = g.site_id
      where g.user_id = auth.uid()
        and g.site_id = p_site_id
        and s.client_access_enabled = true
        and lower(s.access_code) = lower(g.access_code)
    ) or exists (
      select 1 from public.share_grants g
      join public.share_links l on l.id = g.share_link_id
      join public.sites s on s.id = g.site_id
      where g.user_id = auth.uid()
        and g.site_id = p_site_id
        and l.site_id = p_site_id
        and l.revoked_at is null
        and (l.expires_at is null or l.expires_at > now())
        and l.created_by = s.owner_id
        and s.client_access_enabled = true
    )
  );
$$;
revoke execute on function public.has_client_access(text) from public, anon;
grant execute on function public.has_client_access(text) to authenticated;

-- Photos: the owner, or a client with access (access code or share link).
create or replace function public.can_read_site_media(p_site_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.owns_site(p_site_id) or public.has_client_access(p_site_id);
$$;
grant execute on function public.can_read_site_media(text) to authenticated;

-- The notes a client may see on one project, with their comments. Internal only:
-- called from the functions below after they've checked access.
create or replace function public.client_annotations_json(p_site_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'image_key', a.image_key, 'kind', a.kind, 'data', a.data,
      'created_at', a.created_at, 'updated_at', a.updated_at,
      'comments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id, 'author_role', c.author_role, 'author_name', c.author_name,
          'body', c.body, 'created_at', c.created_at) order by c.created_at)
        from public.annotation_comments c where c.annotation_id = a.id), '[]'::jsonb)
    ) order by a.created_at), '[]'::jsonb)
  from public.annotations a
  where a.site_id = p_site_id
    and coalesce((a.data->>'clientVisible')::boolean, true);
$$;
revoke execute on function public.client_annotations_json(text) from public, anon, authenticated;

-- ------------------------------------------------------------------
-- Client entry points (now including shared notes)
-- ------------------------------------------------------------------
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

  return jsonb_build_object(
    'site', to_jsonb(v_site) - 'owner_id',
    'flights', v_flights,
    'annotations', public.client_annotations_json(v_site.id));
end;
$$;
grant execute on function public.claim_site_access(text) to anon, authenticated;

-- Opens a project from a share link. The project's access code is not returned, so
-- revoking the link really ends access.
create or replace function public.claim_shared_project(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.share_links%rowtype;
  v_site public.sites%rowtype;
  v_flights jsonb;
begin
  if p_token is null or char_length(p_token) < 16 then
    return null;
  end if;

  select * into v_link from public.share_links where token = p_token limit 1;
  if v_link.id is null or v_link.revoked_at is not null
     or (v_link.expires_at is not null and v_link.expires_at < now()) then
    return null;
  end if;

  select * into v_site from public.sites
    where id = v_link.site_id and client_access_enabled = true and owner_id = v_link.created_by;
  if v_site.id is null then
    return null;
  end if;

  if auth.uid() is not null then
    insert into public.share_grants (user_id, share_link_id, site_id)
      values (auth.uid(), v_link.id, v_site.id)
      on conflict (user_id, share_link_id) do nothing;
  end if;

  select coalesce(jsonb_agg(f order by f.n), '[]'::jsonb) into v_flights
    from public.flights f where f.site_id = v_site.id;

  return jsonb_build_object(
    'site', to_jsonb(v_site) - 'owner_id' - 'access_code',
    'flights', v_flights,
    'annotations', public.client_annotations_json(v_site.id),
    'share', jsonb_build_object('expires_at', v_link.expires_at));
end;
$$;
grant execute on function public.claim_shared_project(text) to anon, authenticated;

-- The older read-only share function from 0001 no longer hands out the access code.
create or replace function public.get_shared_project(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.share_links%rowtype;
  v_site public.sites%rowtype;
  v_flights jsonb;
begin
  select * into v_link from public.share_links where token = p_token limit 1;
  if v_link.id is null or v_link.revoked_at is not null
     or (v_link.expires_at is not null and v_link.expires_at < now()) then
    return null;
  end if;
  select * into v_site from public.sites
    where id = v_link.site_id and client_access_enabled = true and owner_id = v_link.created_by;
  if v_site.id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(f order by f.n), '[]'::jsonb) into v_flights
    from public.flights f where f.site_id = v_site.id;
  return jsonb_build_object('site', to_jsonb(v_site) - 'owner_id' - 'access_code', 'flights', v_flights);
end;
$$;

-- A client comments on a shared note. Needs access to the project (code or link).
create or replace function public.add_client_comment(p_site_id text, p_annotation_id text, p_name text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_row public.annotation_comments%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Commenting needs anonymous sign-ins turned on for this portal.';
  end if;
  if not public.has_client_access(p_site_id) then
    raise exception 'This project is no longer shared with you.';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    raise exception 'Comments can be 1 to 2000 characters.';
  end if;
  if not exists (
    select 1 from public.annotations a
    where a.id = p_annotation_id and a.site_id = p_site_id
      and coalesce((a.data->>'clientVisible')::boolean, true)
  ) then
    raise exception 'That note is no longer shared.';
  end if;
  if (select count(*) from public.annotation_comments
      where author_user = auth.uid() and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many comments in the last hour. Try again later.';
  end if;

  insert into public.annotation_comments (annotation_id, site_id, author_role, author_name, author_user, body)
    values (p_annotation_id, p_site_id, 'client', nullif(v_name, ''), auth.uid(), v_body)
    returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'author_role', v_row.author_role, 'author_name', v_row.author_name,
    'body', v_row.body, 'created_at', v_row.created_at);
end;
$$;
revoke execute on function public.add_client_comment(text, text, text, text) from public, anon;
grant execute on function public.add_client_comment(text, text, text, text) to authenticated;

-- Lets a client's browser reload the shared notes without entering the code again.
create or replace function public.client_annotations(p_site_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_client_access(p_site_id) then
    return null;
  end if;
  return public.client_annotations_json(p_site_id);
end;
$$;
revoke execute on function public.client_annotations(text) from public, anon;
grant execute on function public.client_annotations(text) to authenticated;
