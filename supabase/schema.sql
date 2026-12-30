-- Event System — Phase 2 schema
-- Run this once in the Supabase dashboard: SQL Editor → New query → paste → Run.

create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Untitled event',
  description text not null default '' check (char_length(description) <= 200),
  location    text not null default '' check (char_length(location) <= 200),
  state       jsonb not null,
  status      text not null default 'active' check (status in ('active', 'archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Columns added after the table first shipped. `create table if not exists`
-- above is a no-op on an existing database, so these run every time to catch
-- one up — idempotent, hence dropping each constraint before re-adding it.
alter table public.events add column if not exists description text not null default '';
alter table public.events drop constraint if exists events_description_check;
alter table public.events add constraint events_description_check check (char_length(description) <= 200);

alter table public.events add column if not exists location text not null default '';
alter table public.events drop constraint if exists events_location_check;
alter table public.events add constraint events_location_check check (char_length(location) <= 200);

-- Human-readable event URLs (/event/mini-league-event-september). Stored rather
-- than derived from `name`: the name is a live-editable field, and a URL that
-- followed it would break every link a participant already has the moment the
-- organizer fixes a typo.
alter table public.events add column if not exists slug text;

-- Backfill rows that predate the column. Names are neither unique nor always
-- present in real data, so equal names get a numeric suffix (oldest keeps the
-- bare slug) and blank names fall back to their creation date.
with slugged as (
  select
    id,
    coalesce(
      nullif(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), ''),
      'event-' || to_char(created_at, 'YYYY-MM-DD')
    ) as base,
    row_number() over (
      partition by coalesce(
        nullif(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), ''),
        'event-' || to_char(created_at, 'YYYY-MM-DD')
      )
      order by created_at
    ) as n
  from public.events
  where slug is null
)
update public.events e
set slug = case when s.n = 1 then s.base else s.base || '-' || s.n end
from slugged s
where e.id = s.id;

alter table public.events alter column slug set not null;

-- The app mirrors this shape when it generates a slug; the constraint is what
-- actually guarantees it, since the slug editor is untrusted input.
alter table public.events drop constraint if exists events_slug_check;
alter table public.events add constraint events_slug_check
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80);

-- Lookups go through the slug, and it's what keeps two events from claiming
-- the same URL — the app relies on this raising 23505 rather than checking first.
create unique index if not exists events_slug_idx on public.events (slug);

-- Keep updated_at fresh on every write (used for "load latest active" and archive ordering).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- ============================================================
-- Roles — who may write
-- ============================================================
--
-- Sign-in is Google (plus the legacy email + password account), and anyone with
-- a Google account can create a Supabase Auth user. So "authenticated" no longer
-- means "organizer": write access comes from this table instead. A signed-in
-- user with no row here is treated exactly like an anonymous visitor.
--
--   admin     — everything an organizer can do, plus managing this table
--   organizer — create, run, edit, archive and delete any event
--
-- Keyed by email rather than auth user id so an admin can grant access before
-- the person has ever signed in. The email is only trusted once Supabase has
-- confirmed it (Google-verified for Google sign-ins) — see app_role() below.
create table if not exists public.user_roles (
  email      text primary key
             check (email = lower(email) and char_length(email) between 3 and 254),
  role       text not null check (role in ('admin', 'organizer')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

-- The caller's role, or null. security definer so it can read auth.users and
-- user_roles regardless of the caller's own RLS; the empty search_path stops a
-- caller from shadowing either table.
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.role
  from public.user_roles r
  join auth.users u on lower(u.email) = r.email
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.app_role() in ('admin', 'organizer'), false)
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.app_role() = 'admin', false)
$$;

revoke all on function public.app_role() from public;
revoke all on function public.is_staff() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.app_role() to anon, authenticated;
grant execute on function public.is_staff() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Only admins see or change the table. Everyone else learns their own role
-- through app_role(), which the client calls over RPC.
drop policy if exists "admin_read" on public.user_roles;
create policy "admin_read" on public.user_roles
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "admin_insert" on public.user_roles;
create policy "admin_insert" on public.user_roles
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "admin_update" on public.user_roles;
create policy "admin_update" on public.user_roles
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "admin_delete" on public.user_roles;
create policy "admin_delete" on public.user_roles
  for delete to authenticated
  using ((select public.is_admin()));

-- Never let the last admin demote or remove themselves: with no admin left,
-- nobody can grant access again short of the SQL Editor.
create or replace function public.user_roles_keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.user_roles where role = 'admin') then
    raise exception 'At least one admin must remain.' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

drop trigger if exists user_roles_keep_an_admin on public.user_roles;
create trigger user_roles_keep_an_admin
  after update or delete on public.user_roles
  for each statement execute function public.user_roles_keep_an_admin();

-- First run only: promote the existing shared organizer account to admin so
-- swapping the policies below can't lock it out. Guarded to an empty roles
-- table and exactly one auth user — i.e. the pre-RBAC setup, before Google
-- sign-in has let anyone else create an account.
insert into public.user_roles (email, role)
select lower(u.email), 'admin'
from auth.users u
where u.email is not null
  and not exists (select 1 from public.user_roles)
  and (select count(*) from auth.users) = 1
on conflict (email) do nothing;

-- Row-Level Security: everyone can read, only staff (admin or organizer, see
-- user_roles above) can write. `(select ...)` makes Postgres evaluate the role
-- check once per statement rather than once per row.
alter table public.events enable row level security;

-- Superseded by the read/write split below; drop it if it exists from Phase 2.
drop policy if exists "open_all" on public.events;

drop policy if exists "public_read" on public.events;
create policy "public_read" on public.events
  for select
  to anon, authenticated
  using (true);

drop policy if exists "admin_insert" on public.events;
create policy "admin_insert" on public.events
  for insert
  to authenticated
  with check ((select public.is_staff()));

drop policy if exists "admin_update" on public.events;
create policy "admin_update" on public.events
  for update
  to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

drop policy if exists "admin_delete" on public.events;
create policy "admin_delete" on public.events
  for delete
  to authenticated
  using ((select public.is_staff()));

create index if not exists events_status_updated_idx
  on public.events (status, updated_at desc);

-- ============================================================
-- Event photos — photo gallery for archived events
-- ============================================================

-- SQL Editor runs as the postgres owner role, bypassing storage.buckets RLS,
-- so this creates the bucket without a manual dashboard step. If it's ever
-- rejected by a given project's permissions, fall back to:
-- Dashboard → Storage → New bucket → name "event-photos" → Public bucket: ON.
insert into storage.buckets (id, name, public, file_size_limit)
values ('event-photos', 'event-photos', true, 10485760) -- 10MB/object safety cap
on conflict (id) do nothing;

drop policy if exists "event_photos_public_read" on storage.objects;
create policy "event_photos_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'event-photos');

drop policy if exists "event_photos_admin_insert" on storage.objects;
create policy "event_photos_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-photos' and (select public.is_staff()));

drop policy if exists "event_photos_admin_delete" on storage.objects;
create policy "event_photos_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-photos' and (select public.is_staff()));
-- No update policy: "replacing" a photo is delete + re-upload under a new path.

create table if not exists public.event_photos (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events(id) on delete cascade,
  storage_path text not null,
  created_at   timestamptz not null default now()
);

alter table public.event_photos enable row level security;

drop policy if exists "public_read" on public.event_photos;
create policy "public_read" on public.event_photos
  for select to anon, authenticated
  using (true);

drop policy if exists "admin_insert" on public.event_photos;
create policy "admin_insert" on public.event_photos
  for insert to authenticated
  with check ((select public.is_staff()));

drop policy if exists "admin_delete" on public.event_photos;
create policy "admin_delete" on public.event_photos
  for delete to authenticated
  using ((select public.is_staff()));

create index if not exists event_photos_event_id_idx
  on public.event_photos (event_id, created_at);

-- ============================================================
-- Registrations — participant self-sign-up for the active event
-- ============================================================
--
-- Why a table instead of appending into events.state: that column is written
-- by full-blob replacement (see saveEvent + the debounced autosave), so
-- concurrent writers silently overwrite each other, and no RLS policy can
-- express "you may only append to state.players" — granting anon update on
-- that row would let any participant wipe a running event's results. Row
-- granularity fixes both: anon gets insert here and no write on events at all.
--
-- Emails live only in this table, which anon cannot read. They are
-- deliberately NOT copied into events.state, because that column is
-- world-readable (see "public_read" above).

create table if not exists public.registrations (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events(id) on delete cascade,
  name           text not null check (char_length(trim(name)) between 1 and 60),
  email          text check (email is null or char_length(email) <= 120),
  -- National dex ids. Five digits, not four: alternate/mega/regional forms live
  -- in the 10001-10326 range (see src/data/pokemon.json), and DECK_ID_PATTERN in
  -- src/lib/eventStore.ts mirrors this.
  deck_pokemon_1 text check (deck_pokemon_1 is null or deck_pokemon_1 ~ '^[0-9]{1,5}$'),
  deck_pokemon_2 text check (deck_pokemon_2 is null or deck_pokemon_2 ~ '^[0-9]{1,5}$'),
  -- 'rejected' rows are kept rather than deleted so the unique email index
  -- below keeps blocking a dismissed address from signing up again.
  status         text not null default 'pending'
                 check (status in ('pending', 'admitted', 'rejected')),
  created_at     timestamptz not null default now()
);

-- The submit form is untrusted input, so the length/format checks above are the
-- real validation layer, not the client-side ones that mirror them.

-- Repair databases created while the deck checks only allowed four digits, which
-- rejected every mega/alternate form (e.g. 10033, Mega Venusaur). `create table
-- if not exists` above leaves an existing table alone, so this has to run.
alter table public.registrations
  drop constraint if exists registrations_deck_pokemon_1_check,
  drop constraint if exists registrations_deck_pokemon_2_check;
alter table public.registrations
  add constraint registrations_deck_pokemon_1_check
    check (deck_pokemon_1 is null or deck_pokemon_1 ~ '^[0-9]{1,5}$'),
  add constraint registrations_deck_pokemon_2_check
    check (deck_pokemon_2 is null or deck_pokemon_2 ~ '^[0-9]{1,5}$');

-- Partial, so any number of registrations without an email can coexist.
create unique index if not exists registrations_event_email_idx
  on public.registrations (event_id, lower(email)) where email is not null;

create index if not exists registrations_event_status_idx
  on public.registrations (event_id, status, created_at);

alter table public.registrations enable row level security;

-- anon may only insert, only as 'pending' (so nobody admits themselves), and
-- only while the target event's registration window is genuinely open. That
-- window is enforced here rather than only in the UI — keep this condition in
-- step with `registrationOpen` in src/hooks/useEventState.ts.
drop policy if exists "public_register" on public.registrations;
create policy "public_register" on public.registrations
  for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and exists (
      select 1 from public.events e
      where e.id = event_id
        and e.status = 'active'
        and coalesce((e.state ->> 'round')::int, 0) = 0
        and coalesce((e.state -> 'eventFinished')::boolean, false) = false
    )
  );

-- Note the absence of an anon select policy: participant emails are visible to
-- staff only. A participant's own "you're registered" state is tracked
-- in localStorage instead of being read back from here.
drop policy if exists "admin_read" on public.registrations;
create policy "admin_read" on public.registrations
  for select to authenticated
  using ((select public.is_staff()));

drop policy if exists "admin_update" on public.registrations;
create policy "admin_update" on public.registrations
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

drop policy if exists "admin_delete" on public.registrations;
create policy "admin_delete" on public.registrations
  for delete to authenticated
  using ((select public.is_staff()));

-- Leaderboard identity: which admitted sign-ups share an email, without
-- giving out the email. Each admitted registration with an email maps to the
-- id of the earliest admitted registration with the same email (a uuid that is
-- already public, in that event's roster). The leaderboard page, which anyone
-- can open, matches players by it before falling back to their name (see
-- playerResolver in src/lib/leaderboard.ts).
--
-- security definer because anon has no select on this table. What it reveals,
-- "these roster entries signed up with one email", is exactly what the
-- leaderboard shows by merging them.
create or replace function public.registration_identities()
returns table (registration_id uuid, identity uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         first_value(r.id) over (
           partition by lower(trim(r.email))
           order by r.created_at, r.id
         )
  from public.registrations r
  where r.status = 'admitted'
    and r.email is not null
    and trim(r.email) <> ''
$$;

revoke all on function public.registration_identities() from public;
grant execute on function public.registration_identities() to anon, authenticated;
