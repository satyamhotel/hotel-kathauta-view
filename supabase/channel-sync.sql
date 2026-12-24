-- Run AFTER room-status.sql. (Re-running schema.sql or room-status.sql later? Run this again.)
create table if not exists public.channel_feeds (
  id serial primary key, platform text not null,
  room_number text not null references public.room_units(number) on delete cascade,
  import_url text not null check (import_url like 'https://%'),
  token uuid not null unique default gen_random_uuid(),
  enabled boolean not null default true, last_sync timestamptz, last_error text default '');
create table if not exists public.ota_events (
  feed_id int not null references public.channel_feeds(id) on delete cascade,
  uid text not null, check_in date not null, check_out date not null,
  summary text default '', echo boolean not null default false,  -- echo = our own block copied back
  first_seen timestamptz not null default now(), primary key (feed_id, uid));
alter table public.channel_feeds enable row level security;
alter table public.ota_events enable row level security;
drop policy if exists feeds_admin on public.channel_feeds;
drop policy if exists events_admin on public.ota_events;
create policy feeds_admin on public.channel_feeds for all using (public.is_admin()) with check (public.is_admin());
create policy events_admin on public.ota_events for select using (public.is_admin());
grant select, insert, update, delete on public.channel_feeds to authenticated;
grant usage on sequence public.channel_feeds_id_seq to authenticated;
grant select on public.ota_events to authenticated;
grant all on public.channel_feeds, public.ota_events to service_role;
revoke all on public.channel_feeds, public.ota_events from anon;

create or replace function public.rooms_booked(p_category_id int, p_check_in date, p_check_out date, p_exclude uuid default null)
returns int language sql stable security definer set search_path = public as $$
  with nights as (
    select d::date as night from generate_series(p_check_in::timestamp, (p_check_out - 1)::timestamp, interval '1 day') d
  ),
  stays as (
    select n.night, b.category_id, b.num_rooms,
           regexp_split_to_array(coalesce(b.room_numbers, ''), '[^0-9A-Za-z]+') as nums
    from nights n
    join public.bookings b on b.check_in <= n.night and b.check_out > n.night
    where b.status <> 'cancelled'
      and coalesce(to_jsonb(b)->>'bill_type', 'stay') <> 'food'
      and (p_exclude is null or b.id <> p_exclude)
  ),
  taken as (   -- rooms of this type marked full, or used by a booking of another / no type
    select k.night, u.unit from public.room_blocks k
      join public.room_units u on u.number = k.room_number
      join nights n on n.night = k.night
     where u.category_id = p_category_id
    union
    select n.night, u.unit from public.ota_events e
      join public.channel_feeds f on f.id = e.feed_id
      join public.room_units u on u.number = f.room_number
      join nights n on e.check_in <= n.night and e.check_out > n.night
     where u.category_id = p_category_id and not e.echo
    union
    select s.night, u.unit from stays s
      join public.room_units u on u.number = any(s.nums)
     where u.category_id = p_category_id and s.category_id is distinct from p_category_id
  )
  select coalesce(max(
    coalesce((select sum(s.num_rooms) from stays s where s.night = n.night and s.category_id = p_category_id), 0)
    + (select count(*) from taken t where t.night = n.night and not exists (
         select 1 from stays s join public.room_units u on u.number = any(s.nums)
          where s.night = n.night and s.category_id = p_category_id and u.unit = t.unit))
  ), 0)::int
  from nights n;
$$;


-- Nights to show as closed on one platform listing
create or replace function public.ical_nights(p_feed int)
returns table (night date) language sql stable security definer set search_path = public as $$
  with f as (
    select cf.id, u.unit, u.category_id, c.total_rooms from public.channel_feeds cf
    join public.room_units u on u.number = cf.room_number
    join public.room_categories c on c.id = u.category_id where cf.id = p_feed),
  mine as (select r.number from public.room_units r, f where r.unit = f.unit)
  select d::date from f, generate_series((now() at time zone 'Asia/Kolkata')::date::timestamp,
    (now() at time zone 'Asia/Kolkata')::date::timestamp + interval '365 days', interval '1 day') d
  where not exists (select 1 from public.ota_events e where e.feed_id = f.id and not e.echo and e.check_in <= d and e.check_out > d)
  and ( public.rooms_booked(f.category_id, d::date, d::date + 1) >= f.total_rooms
    or exists (select 1 from public.room_blocks k where k.night = d::date and k.room_number in (select number from mine))
    or exists (select 1 from public.bookings b where b.status <> 'cancelled' and b.check_in <= d and b.check_out > d
         and regexp_split_to_array(coalesce(b.room_numbers,''), '[^0-9A-Za-z]+') && array(select number from mine))
    or exists (select 1 from public.ota_events e join public.channel_feeds o on o.id = e.feed_id
         where o.id <> f.id and not e.echo and o.room_number in (select number from mine)
         and e.check_in <= d and e.check_out > d));
$$;

-- Save one platform calendar in a single step (cancelled stays are removed)
create or replace function public.import_feed(p_feed int, p_events jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare closed date[];
begin
  closed := array(select night from public.ical_nights(p_feed));
  delete from public.ota_events where feed_id = p_feed and check_out >= (now() at time zone 'Asia/Kolkata')::date
    and uid not in (select x->>'uid' from jsonb_array_elements(p_events) x);
  insert into public.ota_events (feed_id, uid, check_in, check_out, summary, echo)
  select distinct on (x.uid) p_feed, x.uid, x.check_in, x.check_out, x.summary,
    x.summary <> 'Reserved' and not exists (select 1 from generate_series(x.check_in::timestamp, (x.check_out - 1)::timestamp, interval '1 day') d
                where not (d::date = any(closed)))
  from jsonb_to_recordset(p_events) as x(uid text, check_in date, check_out date, summary text)
  where x.check_out > x.check_in
  on conflict (feed_id, uid) do update set check_in = excluded.check_in, check_out = excluded.check_out, summary = excluded.summary;
end $$;
revoke all on function public.ical_nights(int), public.import_feed(int, jsonb) from public, anon, authenticated;
grant execute on function public.ical_nights(int), public.import_feed(int, jsonb) to service_role;

do $$ begin
  alter publication supabase_realtime add table public.ota_events;
exception when duplicate_object or undefined_object then null; end $$;
