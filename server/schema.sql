-- DRIVE network schema for Supabase (Postgres).
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.
--
-- Privacy model (enforced here on the server, not just in the app):
--  • Nobody can read the live-location tables directly. Positions are only returned by the functions below.
--  • "Nearby" (public) positions are snapped to a ~250 m grid by the server, never exact, and carry no speed.
--  • Exact positions go only to accepted friends and members of a convoy you're both in.
--  • Positions older than 2 minutes are never returned; stopping a drive deletes them.
--  • VINs never leave the phone in plain text: the server stores a hash so one VIN can belong to only one account.
--  • VIN-plate photos sit in a private bucket readable only by their owner and DRIVE admins.

create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text unique check (handle ~ '^[a-z0-9._]{3,24}$'),
  name text check (char_length(name) <= 40),
  avatar_url text check (char_length(avatar_url) <= 400),
  car_vid text check (char_length(car_vid) <= 60),
  car_label text check (char_length(car_label) <= 80),
  car_color text check (char_length(car_color) <= 20),
  verify_level smallint not null default 0,   -- 0 none · 2 VIN registered · 3 owner verified (reviewed). Server-set only.
  verified_car text,                           -- the car label that was verified
  is_admin boolean not null default false,     -- server-set only
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- daily driving streak, reported by the user's app (consecutive days with a recorded drive; never speed)
alter table public.profiles add column if not exists streak smallint not null default 0 check (streak between 0 and 3650);
alter table public.profiles add column if not exists streak_on date;
-- profile banner: a built-in preset ('preset:sunset') or a picture in the user's folder of the public avatars bucket
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles drop constraint if exists profiles_banner_url_check;
alter table public.profiles add constraint profiles_banner_url_check check (banner_url is null or (char_length(banner_url) <= 400 and banner_url ~ '^(preset:[a-z]{1,20}|https://[^\s"''<>]+)$'));
alter table public.profiles enable row level security;
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select to authenticated using (true);
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- users can't grant themselves badges or admin
create or replace function public.profiles_guard() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.verify_level := 0; new.is_admin := false; new.verified_car := null;
    else
      new.verify_level := old.verify_level; new.is_admin := old.is_admin; new.verified_car := old.verified_car;
      -- changing car drops the badge back to "VIN registered" at most
      if new.car_label is distinct from old.car_label and old.verify_level = 3 and new.car_label is distinct from old.verified_car then
        new.verify_level := 2;
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles for each row execute function public.profiles_guard();

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false)
$$;

-- ---------- friends ----------
create table if not exists public.friendships (
  a uuid not null references public.profiles on delete cascade,
  b uuid not null references public.profiles on delete cascade,
  requested_by uuid not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (a, b), check (a < b)
);
alter table public.friendships enable row level security;
drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships for select to authenticated using (auth.uid() in (a, b));

create or replace function public.are_friends(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships where a = least(x, y) and b = greatest(x, y) and status = 'accepted')
$$;

create or replace function public.friend_request(target_handle text) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t uuid; f friendships;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select id into t from profiles where handle = lower(target_handle);
  if t is null then raise exception 'No driver with that username'; end if;
  if t = me then raise exception 'That''s you'; end if;
  select * into f from friendships where a = least(me, t) and b = greatest(me, t);
  if f is null then
    insert into friendships (a, b, requested_by) values (least(me, t), greatest(me, t), me); return 'requested';
  elsif f.status = 'pending' and f.requested_by <> me then
    update friendships set status = 'accepted' where a = f.a and b = f.b; return 'accepted';
  end if;
  return f.status;
end $$;

create or replace function public.friend_respond(other uuid, accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if accept then
    update friendships set status = 'accepted' where a = least(me, other) and b = greatest(me, other) and requested_by <> me;
  else
    delete from friendships where a = least(me, other) and b = greatest(me, other);
  end if;
end $$;

create or replace function public.friend_remove(other uuid) returns void language sql security definer set search_path = public as $$
  delete from friendships where a = least(auth.uid(), other) and b = greatest(auth.uid(), other)
$$;

-- a streak counts only while its last day is recent (allowing for time zones)
create or replace function public.live_streak(n smallint, d date) returns smallint language sql immutable as $$
  select case when d is not null and d >= current_date - 2 then coalesce(n, 0) else 0::smallint end
$$;
drop function if exists public.my_friends();
create or replace function public.my_friends() returns table (id uuid, handle text, name text, avatar_url text, car_vid text, car_label text, verify_level smallint, status text, incoming boolean, streak smallint)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle, p.name, p.avatar_url, p.car_vid, p.car_label, p.verify_level, f.status, (f.status = 'pending' and f.requested_by <> auth.uid()), live_streak(p.streak, p.streak_on)
  from friendships f join profiles p on p.id = case when f.a = auth.uid() then f.b else f.a end
  where auth.uid() in (f.a, f.b)
$$;

-- ---------- convoys ----------
create table if not exists public.convoys (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null check (char_length(name) <= 60),
  owner uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  ends_at timestamptz not null
);
create table if not exists public.convoy_members (
  convoy_id uuid not null references public.convoys on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (convoy_id, user_id)
);
alter table public.convoys enable row level security;
alter table public.convoy_members enable row level security;
drop policy if exists "members see convoy" on public.convoys;
create policy "members see convoy" on public.convoys for select to authenticated using (exists (select 1 from convoy_members m where m.convoy_id = id and m.user_id = auth.uid()));
drop policy if exists "members see members" on public.convoy_members;
create policy "members see members" on public.convoy_members for select to authenticated using (user_id = auth.uid());

create or replace function public.share_convoy(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from convoy_members m1 join convoy_members m2 on m1.convoy_id = m2.convoy_id join convoys c on c.id = m1.convoy_id
                 where m1.user_id = x and m2.user_id = y and c.ends_at > now())
$$;

create or replace function public.convoy_create(cname text, hours int default 6) returns convoys language plpgsql security definer set search_path = public as $$
declare c convoys; k text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    k := upper(substr(translate(encode(gen_random_bytes(6), 'base64'), '+/=0O1IL', ''), 1, 6));
    exit when length(k) = 6 and not exists (select 1 from convoys where code = k);
  end loop;
  insert into convoys (code, name, owner, ends_at) values (k, left(cname, 60), auth.uid(), now() + make_interval(hours => least(greatest(hours, 1), 24))) returning * into c;
  insert into convoy_members (convoy_id, user_id) values (c.id, auth.uid());
  return c;
end $$;

create or replace function public.convoy_join(jcode text) returns convoys language plpgsql security definer set search_path = public as $$
declare c convoys;
begin
  select * into c from convoys where code = upper(jcode) and ends_at > now();
  if c is null then raise exception 'Convoy code not found or expired'; end if;
  insert into convoy_members (convoy_id, user_id) values (c.id, auth.uid()) on conflict do nothing;
  return c;
end $$;

create or replace function public.convoy_leave(cid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from convoy_members where convoy_id = cid and user_id = auth.uid();
  update convoys set ends_at = now() where id = cid and owner = auth.uid();  -- owner leaving ends it for everyone
end $$;

create or replace function public.my_convoys() returns table (id uuid, code text, name text, owner uuid, ends_at timestamptz, members int)
language sql stable security definer set search_path = public as $$
  select c.id, c.code, c.name, c.owner, c.ends_at, (select count(*)::int from convoy_members x where x.convoy_id = c.id)
  from convoys c join convoy_members m on m.convoy_id = c.id and m.user_id = auth.uid() where c.ends_at > now()
$$;

-- ---------- live positions (no direct access; functions only) ----------
create table if not exists public.live_precise (
  user_id uuid primary key references public.profiles on delete cascade,
  lat double precision not null, lon double precision not null, hdg real, spd real,
  updated_at timestamptz not null default now()
);
create table if not exists public.live_public (
  user_id uuid primary key references public.profiles on delete cascade,
  lat double precision not null, lon double precision not null,
  updated_at timestamptz not null default now()
);
alter table public.live_precise add column if not exists started_at timestamptz;   -- when the current drive began (friends/convoy only)
alter table public.live_precise enable row level security;
alter table public.live_public enable row level security;
create index if not exists live_public_geo on public.live_public (lat, lon);
create index if not exists live_precise_geo on public.live_precise (lat, lon);

-- share_public: show me to anyone nearby (approximate). share_friends: exact position to friends + convoy members.
-- pspd is only sent when the driver chose to show their speed to friends; it is never stored for strangers.
drop function if exists public.live_update(double precision, double precision, real, real, boolean, boolean);
create or replace function public.live_update(plat double precision, plon double precision, phdg real, pspd real, share_public boolean, share_friends boolean, pstart timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g double precision := 0.0025;
  st timestamptz := case when pstart between now() - interval '24 hours' and now() + interval '1 minute' then pstart else now() end;
  sp real := case when pspd between 0 and 120 then pspd else null end;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if plat not between -90 and 90 or plon not between -180 and 180 then raise exception 'Bad position'; end if;
  if share_friends then
    insert into live_precise (user_id, lat, lon, hdg, spd, updated_at, started_at) values (me, plat, plon, phdg, sp, now(), st)
      on conflict (user_id) do update set lat = excluded.lat, lon = excluded.lon, hdg = excluded.hdg, spd = excluded.spd, updated_at = now(), started_at = excluded.started_at;
  else delete from live_precise where user_id = me; end if;
  if share_public then
    insert into live_public values (me, round(plat / g) * g, round(plon / (g * 1.3)) * (g * 1.3), now())
      on conflict (user_id) do update set lat = excluded.lat, lon = excluded.lon, updated_at = now();
  else delete from live_public where user_id = me; end if;
end $$;

create or replace function public.live_stop() returns void language sql security definer set search_path = public as $$
  delete from live_precise where user_id = auth.uid(); delete from live_public where user_id = auth.uid();
$$;

-- Everyone you're allowed to see around a point. km is capped at 40.
-- Speed and drive start time are returned only for friends/convoy members (and speed only if fresh); strangers get neither.
drop function if exists public.nearby(double precision, double precision, double precision);
create or replace function public.nearby(plat double precision, plon double precision, km double precision default 25)
returns table (id uuid, handle text, name text, avatar_url text, car_vid text, car_label text, car_color text, verify_level smallint,
               lat double precision, lon double precision, hdg real, precise boolean, friend boolean, updated_at timestamptz,
               spd real, started_at timestamptz, streak smallint, banner_url text)
language sql stable security definer set search_path = public as $$
  with box as (select least(km, 40) / 111.0 as dlat, least(km, 40) / (111.0 * greatest(cos(radians(plat)), 0.2)) as dlon),
  exact as (
    select l.user_id, l.lat, l.lon, l.hdg, l.updated_at, are_friends(auth.uid(), l.user_id) as fr,
      case when l.updated_at > now() - interval '30 seconds' then l.spd end as spd, l.started_at
    from live_precise l, box where l.user_id <> auth.uid() and l.updated_at > now() - interval '2 minutes'
      and abs(l.lat - plat) < box.dlat and abs(l.lon - plon) < box.dlon
      and (are_friends(auth.uid(), l.user_id) or share_convoy(auth.uid(), l.user_id))
  ),
  approx as (
    select l.user_id, l.lat, l.lon, null::real as hdg, l.updated_at, false as fr, null::real as spd, null::timestamptz as started_at
    from live_public l, box where l.user_id <> auth.uid() and l.updated_at > now() - interval '2 minutes'
      and abs(l.lat - plat) < box.dlat and abs(l.lon - plon) < box.dlon
      and not exists (select 1 from exact e where e.user_id = l.user_id)
  ),
  allp as (select *, true as pr from exact union all select *, false from approx)
  select p.id, p.handle, p.name, p.avatar_url, p.car_vid, p.car_label, p.car_color, p.verify_level, a.lat, a.lon, a.hdg, a.pr, a.fr, a.updated_at,
         a.spd, a.started_at, live_streak(p.streak, p.streak_on), p.banner_url
  from allp a join profiles p on p.id = a.user_id
  where auth.uid() is not null
  limit 200
$$;

-- ---------- road reports ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('police', 'crash', 'hazard', 'traffic', 'closure', 'construction', 'weather', 'camera')),
  sub text check (char_length(sub) <= 30),
  note text check (char_length(note) <= 140),
  lat double precision not null, lon double precision not null, hdg real,
  user_id uuid references public.profiles on delete set null,
  anon boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  up int not null default 0, down int not null default 0
);
create index if not exists reports_geo on public.reports (lat, lon);
create index if not exists reports_exp on public.reports (expires_at);
create table if not exists public.report_votes (
  report_id uuid not null references public.reports on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
alter table public.reports enable row level security;
alter table public.report_votes enable row level security;

create or replace function public.report_ttl(k text) returns interval language sql immutable as $$
  select case k when 'police' then interval '45 minutes' when 'crash' then interval '90 minutes' when 'hazard' then interval '2 hours'
    when 'traffic' then interval '30 minutes' when 'closure' then interval '12 hours' when 'construction' then interval '3 days'
    when 'weather' then interval '3 hours' when 'camera' then interval '30 days' else interval '1 hour' end
$$;

create or replace function public.report_add(pkind text, psub text, pnote text, plat double precision, plon double precision, phdg real, panon boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); dup uuid; rid uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if (select count(*) from reports where user_id = me and created_at > now() - interval '10 minutes') >= 8 then
    raise exception 'You''ve sent a lot of reports. Try again in a few minutes.';
  end if;
  -- same kind within ~150 m and still active: confirm it instead of duplicating
  select id into dup from reports where kind = pkind and expires_at > now()
    and abs(lat - plat) < 0.00135 and abs(lon - plon) < 0.0018 order by created_at desc limit 1;
  if dup is not null then
    insert into report_votes values (dup, me, 1, now()) on conflict (report_id, user_id) do update set vote = 1;
    perform report_recount(dup);
    return dup;
  end if;
  insert into reports (kind, sub, note, lat, lon, hdg, user_id, anon, expires_at)
    values (pkind, left(psub, 30), left(pnote, 140), plat, plon, phdg, me, coalesce(panon, false), now() + report_ttl(pkind)) returning id into rid;
  return rid;
end $$;

create or replace function public.report_recount(rid uuid) returns void language plpgsql security definer set search_path = public as $$
declare u int; d int; r reports;
begin
  select count(*) filter (where vote = 1), count(*) filter (where vote = -1) into u, d from report_votes where report_id = rid;
  select * into r from reports where id = rid;
  update reports set up = u, down = d,
    expires_at = case
      when d >= 2 and d > u then now()                                                     -- "not there" wins: remove
      when u > r.up then least(greatest(r.expires_at, now() + report_ttl(r.kind) / 2), r.created_at + report_ttl(r.kind) * 4)  -- confirmations extend
      else r.expires_at end
  where id = rid;
end $$;

create or replace function public.report_vote(rid uuid, v smallint) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into report_votes values (rid, auth.uid(), v, now()) on conflict (report_id, user_id) do update set vote = excluded.vote, created_at = now();
  perform report_recount(rid);
end $$;

create or replace function public.reports_near(plat double precision, plon double precision, km double precision default 25)
returns table (id uuid, kind text, sub text, note text, lat double precision, lon double precision, hdg real, created_at timestamptz, expires_at timestamptz,
               up int, down int, mine boolean, my_vote smallint, by_handle text, by_name text)
language sql stable security definer set search_path = public as $$
  select r.id, r.kind, r.sub, r.note, r.lat, r.lon, r.hdg, r.created_at, r.expires_at, r.up, r.down, r.user_id = auth.uid(),
         (select vote from report_votes v where v.report_id = r.id and v.user_id = auth.uid()),
         case when r.anon then null else p.handle end, case when r.anon then null else p.name end
  from reports r left join profiles p on p.id = r.user_id
  where auth.uid() is not null and r.expires_at > now()
    and abs(r.lat - plat) < least(km, 40) / 111.0 and abs(r.lon - plon) < least(km, 40) / (111.0 * greatest(cos(radians(plat)), 0.2))
  order by r.created_at desc limit 300
$$;

create or replace function public.report_delete(rid uuid) returns void language sql security definer set search_path = public as $$
  update reports set expires_at = now() where id = rid and (user_id = auth.uid() or is_admin())
$$;

-- ---------- VIN registration + owner verification ----------
create table if not exists public.vin_claims (
  vin_hash text primary key check (char_length(vin_hash) = 64),
  user_id uuid not null references public.profiles on delete cascade,
  car_label text, decoded jsonb,
  created_at timestamptz not null default now()
);
alter table public.vin_claims enable row level security;
drop policy if exists "see own vins" on public.vin_claims;
create policy "see own vins" on public.vin_claims for select to authenticated using (user_id = auth.uid());

create table if not exists public.verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  vin_hash text not null,
  car_label text,
  code text not null,
  vin_photo text, car_photo text,
  status text not null default 'started' check (status in ('started', 'pending', 'approved', 'rejected')),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz, reviewer uuid
);
alter table public.verifications enable row level security;
drop policy if exists "see own verifications" on public.verifications;
create policy "see own verifications" on public.verifications for select to authenticated using (user_id = auth.uid() or is_admin());

create or replace function public.verify_queue() returns setof verifications language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return query select * from verifications where status = 'pending' order by created_at;
end $$;

-- ---------- storage ----------
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('verify', 'verify', false) on conflict (id) do nothing;

drop policy if exists "avatar upload own folder" on storage.objects;
create policy "avatar upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatar update own folder" on storage.objects;
create policy "avatar update own folder" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatar delete own folder" on storage.objects;
create policy "avatar delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatar read" on storage.objects;
create policy "avatar read" on storage.objects for select to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "verify upload own folder" on storage.objects;
create policy "verify upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'verify' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "verify read own or admin" on storage.objects;
create policy "verify read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'verify' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- housekeeping ----------
-- Old rows are filtered out by every query; this also deletes them when you run it (or schedule it with pg_cron).
create or replace function public.cleanup() returns void language sql security definer set search_path = public as $$
  delete from live_precise where updated_at < now() - interval '10 minutes';
  delete from live_public where updated_at < now() - interval '10 minutes';
  delete from reports where expires_at < now() - interval '7 days';
$$;

-- Lock the helper functions down: only signed-in users may call the API functions.
revoke all on function public.cleanup() from public, anon, authenticated;
revoke all on function public.report_recount(uuid) from public, anon, authenticated;

create or replace function public.my_verifications() returns table (id uuid, status text, review_note text, reviewed_at timestamptz, code text)
language sql stable security definer set search_path = public as $$
  select id, status, review_note, reviewed_at, code from verifications where user_id = auth.uid() order by created_at desc limit 20
$$;

-- =====================================================================================================
-- v4 · Server-side VIN verification, shared vehicles, transfers, revocation · vehicle catalog queue
-- Safe to re-run. Needs the "http" extension (Supabase: Database → Extensions → http) for the NHTSA check.
-- =====================================================================================================
create extension if not exists http with schema extensions;  -- pgcrypto is enabled at the top of this file

-- A random secret ("pepper") mixed into every VIN hash, generated once inside the database.
-- RLS on with no policies and no grants: nothing can read it through the API.
create table if not exists public.app_secrets (k text primary key, v text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from public, anon, authenticated;
do $$ begin perform set_config('search_path', 'public, extensions', true); insert into public.app_secrets (k, v) values ('vin_pepper', encode(gen_random_bytes(32), 'hex')) on conflict (k) do nothing; end $$;

alter table public.vin_claims add column if not exists last4 text;
alter table public.vin_claims add column if not exists method text;            -- 'server' = decoded and compared here
alter table public.vin_claims add column if not exists verified_at timestamptz;
alter table public.vin_claims add column if not exists revoked_at timestamptz;
alter table public.vin_claims add column if not exists revoke_note text;
-- Claims from the old client-side flow were never checked by the server: they stop counting.
update public.vin_claims set revoked_at = now(), revoke_note = 'Re-verify: checked on the phone only' where method is null and revoked_at is null;

create table if not exists public.vin_members (            -- family / shared vehicles
  vin_hash text not null references public.vin_claims on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  added_by uuid not null, created_at timestamptz not null default now(),
  primary key (vin_hash, user_id)
);
alter table public.vin_members enable row level security;
drop policy if exists "see own memberships" on public.vin_members;
create policy "see own memberships" on public.vin_members for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.vin_claims c where c.vin_hash = vin_members.vin_hash and c.user_id = auth.uid()));

create table if not exists public.vin_transfers (
  id uuid primary key default gen_random_uuid(),
  vin_hash text not null, from_user uuid not null, to_user uuid not null, car_label text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(), answered_at timestamptz
);
alter table public.vin_transfers enable row level security;
drop policy if exists "see own transfers" on public.vin_transfers;
create policy "see own transfers" on public.vin_transfers for select to authenticated using (from_user = auth.uid() or to_user = auth.uid() or public.is_admin());

create table if not exists public.vin_attempts (user_id uuid not null, at timestamptz not null default now());
alter table public.vin_attempts enable row level security;
create index if not exists vin_attempts_u on public.vin_attempts (user_id, at);

alter table public.verifications add column if not exists doc_photo text;     -- optional registration document

create or replace function public.vin_norm(v text) returns text language sql immutable as $$ select upper(regexp_replace(coalesce(v, ''), '[^A-Za-z0-9]', '', 'g')) $$;

-- ISO 3779 check digit (position 9), mandatory for North American VINs (WMI starting 1–5)
create or replace function public.vin_check_ok(v text) returns boolean language plpgsql immutable as $$
declare w int[] := array[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2]; s int := 0; ch text; n int; r text;
begin
  if v !~ '^[A-HJ-NPR-Z0-9]{17}$' then return false; end if;
  for i in 1..17 loop
    ch := substr(v, i, 1);
    n := case when ch ~ '[0-9]' then ch::int when ch between 'A' and 'H' then ascii(ch) - 64 when ch between 'J' and 'N' then ascii(ch) - 73
              when ch = 'P' then 7 when ch = 'R' then 9 else ascii(ch) - 81 end;
    s := s + n * w[i];
  end loop;
  r := case when s % 11 = 10 then 'X' else (s % 11)::text end;
  return substr(v, 9, 1) = r;
end $$;

create or replace function public.vin_hash(v text) returns text language sql stable security definer set search_path = public, extensions as $$
  select encode(hmac(public.vin_norm(v), (select s.v from public.app_secrets s where s.k = 'vin_pepper'), 'sha256'), 'hex')
$$;

-- Decode with NHTSA vPIC from inside the database. The VIN goes only to NHTSA; nothing about the user is sent.
create or replace function public.vin_decode(v text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r record; j jsonb;
begin
  select status, content into r from extensions.http_get('https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/' || v || '?format=json');
  if r.status <> 200 then raise exception 'NHTSA decoder unavailable (HTTP %). Try again later.', r.status; end if;
  j := (r.content::jsonb) -> 'Results' -> 0;
  return jsonb_build_object('make', nullif(j->>'Make', ''), 'model', nullif(j->>'Model', ''), 'year', nullif(j->>'ModelYear', '')::int,
    'trim', nullif(j->>'Trim', ''), 'series', nullif(j->>'Series', ''), 'body', nullif(j->>'BodyClass', ''), 'errorCode', j->>'ErrorCode');
end $$;

create or replace function public.mk_norm(m text) returns text language sql immutable as $$
  select replace(replace(lower(regexp_replace(coalesce(m, ''), '[^A-Za-z0-9]', '', 'g')), 'mercedesamg', 'mercedesbenz'), 'chevy', 'chevrolet')
$$;

-- What other drivers see is per profile car: level 2 only while the profile shows a car whose VIN this account
-- (or a family member who shared it) verified on the server; 3 only for the car a reviewer approved.
create or replace function public.vin_level(uid uuid, label text, vcar text, cur smallint) returns smallint language sql stable security definer set search_path = public as $$
  select case
    when cur = 3 and label is not distinct from vcar and exists (select 1 from vin_claims c where c.user_id = uid and c.revoked_at is null and c.method = 'server' and c.car_label = label) then 3
    when exists (select 1 from vin_claims c where c.revoked_at is null and c.method = 'server' and c.car_label = label
                 and (c.user_id = uid or exists (select 1 from vin_members m where m.vin_hash = c.vin_hash and m.user_id = uid))) then 2
    else 0 end::smallint
$$;
create or replace function public.vin_relevel(uid uuid) returns void language sql security definer set search_path = public as $$
  update profiles p set verify_level = public.vin_level(p.id, p.car_label, p.verified_car, p.verify_level) where p.id = uid
$$;

-- Not security definer on purpose: the guard depends on current_user being the API role.
create or replace function public.profiles_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.verify_level := 0; new.is_admin := false; new.verified_car := null;
    else
      new.verify_level := old.verify_level; new.is_admin := old.is_admin; new.verified_car := old.verified_car;
      if new.car_label is distinct from old.car_label then
        new.verify_level := public.vin_level(new.id, new.car_label, new.verified_car, old.verify_level);
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop function if exists public.vin_claim(text, text, jsonb);   -- replaced: the client no longer supplies the decode

create or replace function public.vin_register(pvin text, pmake text, pmodel text, pyear int, plabel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v text := public.vin_norm(pvin); d jsonb; h text; cur record; issues text[] := '{}'; dm text; um text; ms uuid[];
begin
  if me is null then raise exception 'Not signed in'; end if;
  if (select count(*) from vin_attempts where user_id = me and at > now() - interval '1 hour') >= 12 then raise exception 'Too many VIN checks. Try again in an hour.'; end if;
  insert into vin_attempts (user_id) values (me);
  if v !~ '^[A-HJ-NPR-Z0-9]{17}$' then return jsonb_build_object('status', 'invalid', 'why', 'A VIN has 17 letters and digits, without I, O or Q.'); end if;
  if substr(v, 1, 1) between '1' and '5' and not public.vin_check_ok(v) then return jsonb_build_object('status', 'invalid', 'why', 'The check digit (9th character) doesn''t match. One character is probably mistyped.'); end if;
  d := public.vin_decode(v);
  if d->>'make' is null or d->>'year' is null then return jsonb_build_object('status', 'undecoded', 'why', 'NHTSA couldn''t decode this VIN (it covers US-market vehicles best).'); end if;
  if public.mk_norm(d->>'make') <> public.mk_norm(pmake) then issues := issues || ('make: VIN says ' || (d->>'make')); end if;
  if (d->>'year')::int is distinct from pyear then issues := issues || ('year: VIN says ' || (d->>'year')); end if;
  dm := public.mk_norm(d->>'model'); um := public.mk_norm(pmodel);
  if dm <> '' and um <> '' and position(dm in um) = 0 and position(um in dm) = 0 then issues := issues || ('model: VIN says ' || (d->>'model')); end if;
  if array_length(issues, 1) > 0 then return jsonb_build_object('status', 'mismatch', 'issues', to_jsonb(issues), 'decoded', d - 'errorCode'); end if;
  h := public.vin_hash(v);
  select * into cur from vin_claims where vin_hash = h;
  if cur.user_id is not null and cur.user_id <> me and cur.revoked_at is null then return jsonb_build_object('status', 'taken', 'hash', h); end if;
  insert into vin_claims (vin_hash, user_id, car_label, decoded, last4, method, verified_at, revoked_at, revoke_note)
    values (h, me, left(plabel, 80), d - 'errorCode', right(v, 4), 'server', now(), null, null)
    on conflict (vin_hash) do update set user_id = me, car_label = excluded.car_label, decoded = excluded.decoded, last4 = excluded.last4,
      method = 'server', verified_at = now(), revoked_at = null, revoke_note = null;
  if cur.user_id is not null and cur.user_id <> me then   -- a revoked claim re-verified by someone else: old sharing ends
    ms := array(select user_id from vin_members where vin_hash = h);
    delete from vin_members where vin_hash = h;
    perform public.vin_relevel(x) from unnest(ms) x;
  end if;
  perform public.vin_relevel(me);
  return jsonb_build_object('status', 'ok', 'hash', h, 'decoded', d - 'errorCode');
end $$;

create or replace function public.vin_release(vhash text) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from vin_claims where vin_hash = vhash and user_id = auth.uid();
  perform public.vin_relevel(auth.uid());
end $$;

create or replace function public.vin_mine() returns table (vin_hash text, car_label text, last4 text, decoded jsonb, verified_at timestamptz, revoked_at timestamptz, revoke_note text, role text)
language sql stable security definer set search_path = public as $$
  select c.vin_hash, c.car_label, c.last4, c.decoded, c.verified_at, c.revoked_at, c.revoke_note, 'holder' from vin_claims c where c.user_id = auth.uid()
  union all
  select c.vin_hash, c.car_label, c.last4, c.decoded, c.verified_at, c.revoked_at, c.revoke_note, 'member' from vin_claims c join vin_members m on m.vin_hash = c.vin_hash where m.user_id = auth.uid()
$$;

-- Family / shared vehicles: the holder adds people by username; they show the badge for that car too.
create or replace function public.vin_share(vhash text, phandle text) returns text language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not exists (select 1 from vin_claims where vin_hash = vhash and user_id = auth.uid() and revoked_at is null and method = 'server') then raise exception 'Only the account that verified this VIN can share it'; end if;
  select id into uid from profiles where handle = lower(phandle);
  if uid is null then return 'nouser'; end if;
  if uid = auth.uid() then return 'self'; end if;
  if (select count(*) from vin_members where vin_hash = vhash) >= 6 then raise exception 'A car can be shared with up to 6 people'; end if;
  insert into vin_members (vin_hash, user_id, added_by) values (vhash, uid, auth.uid()) on conflict do nothing;
  perform public.vin_relevel(uid);
  return 'ok';
end $$;
create or replace function public.vin_unshare(vhash text, puser uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from vin_members where vin_hash = vhash and user_id = puser
    and (puser = auth.uid() or exists (select 1 from vin_claims where vin_hash = vhash and user_id = auth.uid()));
  perform public.vin_relevel(puser);
end $$;
create or replace function public.vin_members_of(vhash text) returns table (user_id uuid, handle text, name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle, p.name from vin_members m join profiles p on p.id = m.user_id
  where m.vin_hash = vhash and exists (select 1 from vin_claims c where c.vin_hash = vhash and c.user_id = auth.uid())
$$;

-- Transfers: someone who has the VIN (they type it; it's checked here) asks the current holder to hand it over.
create or replace function public.vin_transfer_request(pvin text, plabel text) returns text language plpgsql security definer set search_path = public as $$
declare h text := public.vin_hash(pvin); cur vin_claims;
begin
  select * into cur from vin_claims where vin_hash = h and revoked_at is null;
  if cur.user_id is null then return 'free'; end if;
  if cur.user_id = auth.uid() then return 'mine'; end if;
  if exists (select 1 from vin_transfers where vin_hash = h and to_user = auth.uid() and status = 'pending') then return 'pending'; end if;
  insert into vin_transfers (vin_hash, from_user, to_user, car_label) values (h, cur.user_id, auth.uid(), left(plabel, 80));
  return 'sent';
end $$;
create or replace function public.vin_transfers_mine() returns table (id uuid, incoming boolean, other_handle text, car_label text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.from_user = auth.uid(), p.handle, t.car_label, t.status, t.created_at from vin_transfers t
  join profiles p on p.id = case when t.from_user = auth.uid() then t.to_user else t.from_user end
  where (t.from_user = auth.uid() or t.to_user = auth.uid()) and t.created_at > now() - interval '60 days' order by t.created_at desc
$$;
-- The holder (or an admin, for disputes) answers. Accepting moves the VIN; shared members and owner review don't carry over.
create or replace function public.vin_transfer_answer(tid uuid, accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare t vin_transfers; ms uuid[];
begin
  select * into t from vin_transfers where id = tid and status = 'pending';
  if t.id is null then raise exception 'Request not found'; end if;
  if t.from_user <> auth.uid() and not public.is_admin() then raise exception 'Not allowed'; end if;
  update vin_transfers set status = case when accept then 'accepted' else 'declined' end, answered_at = now() where id = tid;
  if accept then
    ms := array(select user_id from vin_members where vin_hash = t.vin_hash);
    update vin_claims set user_id = t.to_user, car_label = coalesce(t.car_label, car_label), verified_at = now() where vin_hash = t.vin_hash;
    delete from vin_members where vin_hash = t.vin_hash;
    update profiles set verified_car = null, verify_level = least(verify_level, 2) where id = t.from_user and verify_level = 3 and verified_car = (select car_label from vin_claims where vin_hash = t.vin_hash);
    perform public.vin_relevel(t.from_user); perform public.vin_relevel(t.to_user); perform public.vin_relevel(u) from unnest(ms) u;
  end if;
end $$;

-- Admin revocation (fraud, mistaken decode, dispute outcome). The holder sees the note.
create or replace function public.vin_revoke(vhash text, note text) returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update vin_claims set revoked_at = now(), revoke_note = left(note, 200) where vin_hash = vhash returning user_id into uid;
  update profiles set verify_level = 0, verified_car = null where id = uid;
  perform public.vin_relevel(uid);
  perform public.vin_relevel(m.user_id) from vin_members m where m.vin_hash = vhash;
end $$;

-- Owner verification now requires a server-verified VIN. Registration documents are optional.
create or replace function public.verify_start(vhash text, plabel text) returns verifications language plpgsql security definer set search_path = public as $$
declare v verifications;
begin
  if not exists (select 1 from vin_claims where vin_hash = vhash and user_id = auth.uid() and revoked_at is null and method = 'server') then raise exception 'Verify the VIN first'; end if;
  insert into verifications (user_id, vin_hash, car_label, code)
    values (auth.uid(), vhash, left(plabel, 80), 'DRV-' || lpad((floor(random() * 10000))::int::text, 4, '0')) returning * into v;
  return v;
end $$;
drop function if exists public.verify_submit(uuid, text, text);
create or replace function public.verify_submit(vid uuid, vin_path text, car_path text, doc_path text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if vin_path not like auth.uid()::text || '/%' or car_path not like auth.uid()::text || '/%' or (doc_path is not null and doc_path not like auth.uid()::text || '/%') then raise exception 'Bad photo path'; end if;
  update verifications set vin_photo = vin_path, car_photo = car_path, doc_photo = doc_path, status = 'pending' where id = vid and user_id = auth.uid() and status = 'started';
end $$;
-- Returns the photo paths so the reviewer's app deletes them right after the decision (minimal retention).
drop function if exists public.verify_review(uuid, boolean, text);
create or replace function public.verify_review(vid uuid, approve boolean, note text) returns text[] language plpgsql security definer set search_path = public as $$
declare v verifications;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update verifications set status = case when approve then 'approved' else 'rejected' end, review_note = left(note, 200), reviewed_at = now(), reviewer = auth.uid()
    where id = vid and status = 'pending' returning * into v;
  if v.id is null then return '{}'; end if;
  if approve then update profiles set verify_level = 3, verified_car = v.car_label where id = v.user_id; end if;
  update verifications set vin_photo = null, car_photo = null, doc_photo = null where id = vid;
  return array_remove(array[v.vin_photo, v.car_photo, v.doc_photo], null);
end $$;
drop policy if exists "verify delete own or admin" on storage.objects;
create policy "verify delete own or admin" on storage.objects for delete to authenticated
  using (bucket_id = 'verify' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- vehicle catalog: shared cache + private review queue ----------
-- Shared cache of public catalog data (e.g. parsed Wikipedia generation pages). Read by everyone; written by admins only.
create table if not exists public.catalog_cache (pkey text primary key, data jsonb not null, fetched_at timestamptz not null default now());
alter table public.catalog_cache enable row level security;
create or replace function public.catalog_get(pkey text) returns table (data jsonb, fetched_at timestamptz) language sql stable security definer set search_path = public as $$
  select c.data, c.fetched_at from catalog_cache c where c.pkey = catalog_get.pkey and c.fetched_at > now() - interval '90 days'
$$;
create or replace function public.catalog_put(pkey text, pdata jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  insert into catalog_cache values (pkey, pdata, now()) on conflict (pkey) do update set data = excluded.data, fetched_at = now();
end $$;
-- Missing vehicles, corrections and owner-entered specs. Never published automatically; VIN fields are stripped.
create table if not exists public.catalog_submissions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('missing', 'correction', 'spec', 'photo')), payload jsonb not null,
  status text not null default 'new' check (status in ('new', 'accepted', 'rejected', 'duplicate')), note text,
  created_at timestamptz not null default now(), reviewed_at timestamptz
);
alter table public.catalog_submissions enable row level security;
drop policy if exists "see own submissions" on public.catalog_submissions;
create policy "see own submissions" on public.catalog_submissions for select to authenticated using (user_id = auth.uid() or public.is_admin());
create or replace function public.catalog_submit(pkind text, ppayload jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if (select count(*) from catalog_submissions where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then raise exception 'Daily limit reached'; end if;
  if length(ppayload::text) > 8000 then raise exception 'Too long'; end if;
  insert into catalog_submissions (user_id, kind, payload) values (auth.uid(), pkind, ppayload - 'vin' - 'VIN' - 'vinv') returning catalog_submissions.id into id;
  return id;
end $$;
create or replace function public.catalog_queue() returns setof catalog_submissions language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return query select * from catalog_submissions where status = 'new' order by created_at limit 200;
end $$;
create or replace function public.catalog_resolve(sid uuid, pstatus text, pnote text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update catalog_submissions set status = pstatus, note = left(pnote, 300), reviewed_at = now() where id = sid;
end $$;

revoke all on function public.vin_hash(text) from public, anon, authenticated;
revoke all on function public.vin_decode(text) from public, anon, authenticated;
revoke all on function public.vin_relevel(uuid) from public, anon, authenticated;
revoke all on function public.vin_level(uuid, text, text, smallint) from public, anon;

-- ============ account deletion (required for App Store apps that let people sign up) ============
-- Deletes the signed-in user's login. Everything that references their profile (friends, convoys, live position,
-- VIN registrations, verifications, submissions) is removed by "on delete cascade"; their road reports stay
-- anonymous until they expire. The app deletes the user's own pictures from storage before calling this.
create or replace function public.delete_account() returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  delete from public.vin_attempts where user_id = me;
  delete from public.vin_transfers where from_user = me or to_user = me;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
