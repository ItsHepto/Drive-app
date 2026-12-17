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

create or replace function public.my_friends() returns table (id uuid, handle text, name text, avatar_url text, car_vid text, car_label text, verify_level smallint, status text, incoming boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle, p.name, p.avatar_url, p.car_vid, p.car_label, p.verify_level, f.status, (f.status = 'pending' and f.requested_by <> auth.uid())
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
alter table public.live_precise enable row level security;
alter table public.live_public enable row level security;
create index if not exists live_public_geo on public.live_public (lat, lon);
create index if not exists live_precise_geo on public.live_precise (lat, lon);

-- share_public: show me to anyone nearby (approximate). share_friends: exact position to friends + convoy members.
create or replace function public.live_update(plat double precision, plon double precision, phdg real, pspd real, share_public boolean, share_friends boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g double precision := 0.0025;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if plat not between -90 and 90 or plon not between -180 and 180 then raise exception 'Bad position'; end if;
  if share_friends then
    insert into live_precise values (me, plat, plon, phdg, pspd, now())
      on conflict (user_id) do update set lat = excluded.lat, lon = excluded.lon, hdg = excluded.hdg, spd = excluded.spd, updated_at = now();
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
create or replace function public.nearby(plat double precision, plon double precision, km double precision default 25)
returns table (id uuid, handle text, name text, avatar_url text, car_vid text, car_label text, car_color text, verify_level smallint,
               lat double precision, lon double precision, hdg real, precise boolean, friend boolean, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  with box as (select least(km, 40) / 111.0 as dlat, least(km, 40) / (111.0 * greatest(cos(radians(plat)), 0.2)) as dlon),
  exact as (
    select l.user_id, l.lat, l.lon, l.hdg, l.updated_at, are_friends(auth.uid(), l.user_id) as fr
    from live_precise l, box where l.user_id <> auth.uid() and l.updated_at > now() - interval '2 minutes'
      and abs(l.lat - plat) < box.dlat and abs(l.lon - plon) < box.dlon
      and (are_friends(auth.uid(), l.user_id) or share_convoy(auth.uid(), l.user_id))
  ),
  approx as (
    select l.user_id, l.lat, l.lon, null::real as hdg, l.updated_at, false as fr
    from live_public l, box where l.user_id <> auth.uid() and l.updated_at > now() - interval '2 minutes'
      and abs(l.lat - plat) < box.dlat and abs(l.lon - plon) < box.dlon
      and not exists (select 1 from exact e where e.user_id = l.user_id)
  ),
  allp as (select *, true as pr from exact union all select *, false from approx)
  select p.id, p.handle, p.name, p.avatar_url, p.car_vid, p.car_label, p.car_color, p.verify_level, a.lat, a.lon, a.hdg, a.pr, a.fr, a.updated_at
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

create or replace function public.vin_claim(vhash text, plabel text, pdecoded jsonb) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); owner uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select user_id into owner from vin_claims where vin_hash = vhash;
  if owner is not null and owner <> me then return 'taken'; end if;
  insert into vin_claims (vin_hash, user_id, car_label, decoded) values (vhash, me, left(plabel, 80), pdecoded)
    on conflict (vin_hash) do update set car_label = excluded.car_label, decoded = excluded.decoded;
  update profiles set verify_level = greatest(verify_level, 2) where id = me;
  return 'ok';
end $$;

create or replace function public.vin_release(vhash text) returns void language sql security definer set search_path = public as $$
  delete from vin_claims where vin_hash = vhash and user_id = auth.uid()
$$;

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

create or replace function public.verify_start(vhash text, plabel text) returns verifications language plpgsql security definer set search_path = public as $$
declare v verifications;
begin
  if not exists (select 1 from vin_claims where vin_hash = vhash and user_id = auth.uid()) then raise exception 'Register the VIN first'; end if;
  insert into verifications (user_id, vin_hash, car_label, code)
    values (auth.uid(), vhash, left(plabel, 80), 'DRV-' || lpad((floor(random() * 10000))::int::text, 4, '0')) returning * into v;
  return v;
end $$;

create or replace function public.verify_submit(vid uuid, vin_path text, car_path text) returns void language plpgsql security definer set search_path = public as $$
begin
  if vin_path not like auth.uid()::text || '/%' or car_path not like auth.uid()::text || '/%' then raise exception 'Bad photo path'; end if;
  update verifications set vin_photo = vin_path, car_photo = car_path, status = 'pending' where id = vid and user_id = auth.uid() and status = 'started';
end $$;

create or replace function public.verify_queue() returns setof verifications language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return query select * from verifications where status = 'pending' order by created_at;
end $$;

create or replace function public.verify_review(vid uuid, approve boolean, note text) returns void language plpgsql security definer set search_path = public as $$
declare v verifications;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update verifications set status = case when approve then 'approved' else 'rejected' end, review_note = left(note, 200), reviewed_at = now(), reviewer = auth.uid()
    where id = vid and status = 'pending' returning * into v;
  if approve and v.id is not null then
    update profiles set verify_level = 3, verified_car = v.car_label where id = v.user_id;
  end if;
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
