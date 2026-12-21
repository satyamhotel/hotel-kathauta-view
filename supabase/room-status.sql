-- Booking Status tab. Run once in Supabase -> SQL Editor (safe to run again).
create table if not exists public.room_units (
  number      text primary key,
  category_id int references public.room_categories(id) on delete set null,
  unit        text not null            -- rooms sold together (a suite) share one value
);
insert into public.room_units (number, unit)
select n, n from unnest(array['101','102','103','201','202','203','204','205','301','302','303']) n
on conflict (number) do nothing;

create table if not exists public.room_blocks (
  room_number text not null references public.room_units(number) on delete cascade,
  night       date not null,
  source      text not null default 'Walk-in / Phone',
  created_at  timestamptz not null default now(),
  primary key (room_number, night)
);

alter table public.room_units  enable row level security;
alter table public.room_blocks enable row level security;
drop policy if exists "units_admin"  on public.room_units;
drop policy if exists "blocks_admin" on public.room_blocks;
create policy "units_admin"  on public.room_units  for all using (public.is_admin()) with check (public.is_admin());
create policy "blocks_admin" on public.room_blocks for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.room_units, public.room_blocks to authenticated;
revoke all on public.room_units, public.room_blocks from anon;

-- Website availability now counts: bookings + rooms marked full (never the same room twice)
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

-- Dashboard occupancy grid in one request
create or replace function public.get_occupancy(p_from date, p_days int)
returns table (day date, category_id int, booked int)
language sql stable security definer set search_path = public as $$
  select p_from + i, c.id, public.rooms_booked(c.id, p_from + i, p_from + i + 1)
  from generate_series(0, least(p_days, 31) - 1) i cross join public.room_categories c
  where public.is_admin();
$$;
grant execute on function public.get_occupancy(date, int) to authenticated;
