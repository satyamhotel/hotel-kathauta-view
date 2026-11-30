-- =====================================================================
--  HOTEL KATHAUTA VIEW — Database Schema (Supabase / PostgreSQL)
--  Supabase Dashboard → SQL Editor → New query → paste this whole file → Run
--  Safe to run once on a fresh project.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. SETTINGS (single row: hotel details, invoice numbering, GST, etc.)
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  id                   int primary key default 1 check (id = 1),
  hotel_name           text not null default 'Hotel Kathauta View',
  tagline              text default 'Comfortable stays in the heart of Gomti Nagar, Lucknow',
  owner_name           text default 'Satyam Shukla',
  address              text default '3/193 Vikalp Khand, Gomti Nagar, Lucknow, Uttar Pradesh – 226016',
  phone                text default '099199 03898',
  email                text default 'hotelkathautav@gmail.com',
  whatsapp_number      text default '919919903898',      -- country code + number, digits only
  gstin                text default '',
  gst_enabled          boolean default false,
  gst_percent          numeric(5,2) default 5,
  upi_id               text default '',
  invoice_prefix       text default 'HKV/2026-27/',
  next_invoice_no      int not null default 110,          -- 109 already issued manually
  check_in_time        text default '12:00 PM',
  check_out_time       text default '11:00 AM',
  extra_mattress_price numeric(10,2) default 500,         -- per mattress per night (0 = free)
  coupon_code          text default 'HKV10',              -- website discount coupon (guest types it on booking page)
  coupon_percent       numeric(5,2) default 10 check (coupon_percent >= 0 and coupon_percent <= 100),
  coupon_enabled       boolean default true,
  terms                text default E'Check-in time is 12:00 PM and check-out time is 11:00 AM.\nA valid government photo ID is required for every guest at check-in.\nLate check-out is subject to availability and may be chargeable.\nAny damage to hotel property will be charged to the guest.\nCancellation is allowed only within 24 hours of booking. To cancel, contact the hotel on WhatsApp or call. After 24 hours the booking cannot be cancelled.',
  map_embed_url        text default '',
  updated_at           timestamptz default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. ROOM CATEGORIES
-- ---------------------------------------------------------------------
create table if not exists public.room_categories (
  id              serial primary key,
  slug            text unique not null,
  name            text not null,
  room_type       text not null,
  description     text default '',
  price_per_night numeric(10,2) not null check (price_per_night >= 0),
  max_guests      int not null default 2 check (max_guests > 0),
  total_rooms     int not null default 1 check (total_rooms >= 0),
  amenities       text[] default '{}',
  image_url       text default '',          -- cover photo
  gallery         text[] default '{}',      -- extra photos shown on the room card
  sort_order      int default 0,
  active          boolean default true,
  created_at      timestamptz default now()
);

insert into public.room_categories (slug, name, room_type, description, price_per_night, max_guests, total_rooms, amenities, image_url, gallery, sort_order) values
 ('deluxe', 'Deluxe', 'Single Room',
  'A cosy room with a comfortable double bed — ideal for solo travellers and business stays. Up to 2 guests.',
  1000, 2, 3, array['Double Bed','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'],
  'assets/rooms/deluxe-1.jpg', array['assets/rooms/deluxe-2.jpg','assets/rooms/deluxe-3.jpg'], 1),
 ('family-deluxe', 'Family Deluxe', '1 Room · 2 Double Beds',
  'A roomy family room with two double beds — comfortable for a small family or a group of friends. Up to 4 guests.',
  1800, 4, 1, array['2 Double Beds','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'],
  'assets/rooms/family-deluxe-1.jpg', array['assets/rooms/family-deluxe-2.jpg','assets/rooms/family-deluxe-3.jpg'], 2),
 ('super-deluxe', 'Super Deluxe', '1 Room + Kitchen',
  'A double-bed room with its own kitchen — a home-like stay for longer visits. Up to 3 guests.',
  2000, 3, 1, array['Double Bed','Private Kitchen','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'],
  'assets/rooms/super-deluxe-1.jpg', array['assets/rooms/super-deluxe-2.jpg','assets/rooms/super-deluxe-3.jpg','assets/rooms/super-deluxe-4.jpg'], 3),
 ('premium-suite', 'Premium Suite', '2 Rooms + Kitchen',
  'Our largest option: two rooms with a private kitchen — the most space for big families and groups. Up to 6 guests.',
  2500, 6, 2, array['2 Rooms','Private Kitchen','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'],
  'assets/rooms/premium-suite-1.jpg', array['assets/rooms/premium-suite-2.jpg','assets/rooms/premium-suite-3.jpg','assets/rooms/premium-suite-4.jpg','assets/rooms/premium-suite-5.jpg','assets/rooms/premium-suite-6.jpg'], 4)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- 3. ADMINS (which logged-in users may manage the hotel)
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 4. BOOKINGS (online + offline) — every booking is also an invoice
-- ---------------------------------------------------------------------
create table if not exists public.bookings (
  id              uuid primary key default gen_random_uuid(),
  token           uuid not null unique default gen_random_uuid(),   -- secret link for guest invoice
  invoice_no      text unique,
  invoice_date    date not null default ((now() at time zone 'Asia/Kolkata')::date),
  source          text not null default 'online' check (source in ('online','offline')),
  status          text not null default 'pending'
                  check (status in ('pending','confirmed','checked_in','checked_out','cancelled')),
  guest_name      text not null,
  guest_phone     text default '',
  guest_email     text default '',
  guest_address   text default '',
  guest_gstin     text default '',
  category_id     int references public.room_categories(id) on delete set null,
  room_label      text default '',          -- e.g. "Super Deluxe (Double Room)" or custom text
  room_numbers    text default '',
  num_rooms       int not null default 1 check (num_rooms >= 0),
  num_guests      int not null default 1 check (num_guests >= 0),
  extra_mattress  int not null default 0 check (extra_mattress >= 0),
  check_in        date,
  check_out       date,
  check_in_time   text default '12:00 PM',
  check_out_time  text default '11:00 AM',
  nights          int default 0,
  line_items      jsonb not null default '[]',   -- [{description, rate, qty, amount}]
  subtotal        numeric(12,2) not null default 0,
  discount        numeric(12,2) not null default 0,
  coupon_code     text default '',               -- coupon used on the website (e.g. HKV10)
  gst_percent     numeric(5,2) not null default 0,
  gst_amount      numeric(12,2) not null default 0,
  total           numeric(12,2) not null default 0,
  advance_paid    numeric(12,2) not null default 0,
  payment_status  text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  payment_mode    text default '',
  special_requests text default '',
  notes           text default '',               -- printed on invoice
  terms           text,                          -- null = use hotel default terms
  internal_notes  text default '',               -- never shown to guest
  created_at      timestamptz default now(),
  updated_at      timestamptz default now(),
  constraint dates_ok check (check_in is null or check_out is null or check_out > check_in)
);

create index if not exists bookings_cat_dates on public.bookings (category_id, check_in, check_out);
create index if not exists bookings_created on public.bookings (created_at desc);

-- Auto-assign the next invoice number (e.g. HKV/2026-27/110) when none is given
create or replace function public.assign_invoice_no()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; pfx text; candidate text;
begin
  if new.invoice_no is null or btrim(new.invoice_no) = '' then
    loop
      update public.settings set next_invoice_no = next_invoice_no + 1
        where id = 1 returning next_invoice_no - 1, invoice_prefix into n, pfx;
      candidate := coalesce(pfx, '') || n::text;
      exit when not exists (select 1 from public.bookings where invoice_no = candidate);
    end loop;
    new.invoice_no := candidate;
  end if;
  return new;
end $$;

drop trigger if exists trg_assign_invoice_no on public.bookings;
create trigger trg_assign_invoice_no before insert on public.bookings
  for each row execute function public.assign_invoice_no();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_bookings_touch on public.bookings;
create trigger trg_bookings_touch before update on public.bookings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 5. AVAILABILITY
-- ---------------------------------------------------------------------
-- Highest number of rooms of a category booked on any single night in [check_in, check_out)
create or replace function public.rooms_booked(p_category_id int, p_check_in date, p_check_out date, p_exclude uuid default null)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(cnt), 0)::int from (
    select d::date as night, sum(b.num_rooms) as cnt
    from generate_series(p_check_in::timestamp, (p_check_out - 1)::timestamp, interval '1 day') d
    join public.bookings b
      on b.category_id = p_category_id
     and b.status <> 'cancelled'
     and b.check_in <= d::date and b.check_out > d::date
     and (p_exclude is null or b.id <> p_exclude)
    group by d
  ) x;
$$;

create or replace function public.get_availability(p_check_in date, p_check_out date, p_exclude uuid default null)
returns table (category_id int, total_rooms int, booked int, available int)
language sql stable security definer set search_path = public as $$
  select c.id, c.total_rooms,
         public.rooms_booked(c.id, p_check_in, p_check_out, p_exclude),
         greatest(c.total_rooms - public.rooms_booked(c.id, p_check_in, p_check_out, p_exclude), 0)
  from public.room_categories c
  where c.active or public.is_admin()
  order by c.sort_order, c.id;
$$;

-- ---------------------------------------------------------------------
-- 6. ONLINE BOOKING (called from the public website)
--    Price is calculated here on the server, so guests cannot change it.
-- ---------------------------------------------------------------------
-- (older versions had no coupon argument — drop them so only one create_booking exists)
drop function if exists public.create_booking(int, date, date, int, int, int, text, text, text, text, text);

create or replace function public.create_booking(
  p_category_id int, p_check_in date, p_check_out date,
  p_num_rooms int, p_num_guests int, p_extra_mattress int,
  p_name text, p_phone text, p_email text, p_address text, p_requests text,
  p_coupon text default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  cat public.room_categories%rowtype;
  s   public.settings%rowtype;
  v_nights int; v_booked int; v_items jsonb; v_sub numeric; v_gstp numeric := 0; v_gst numeric := 0;
  v_disc numeric := 0; v_code text := '';
  v_coupon text := upper(btrim(coalesce(p_coupon, '')));
  v_mattress int := coalesce(p_extra_mattress, 0);
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  b public.bookings%rowtype;
begin
  if p_name is null or length(btrim(p_name)) < 2 then raise exception 'Please enter your full name'; end if;
  if length(v_digits) < 10 or length(v_digits) > 13 then raise exception 'Please enter a valid mobile number'; end if;
  if p_check_in is null or p_check_out is null then raise exception 'Please select check-in and check-out dates'; end if;
  if p_check_in < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Check-in date cannot be in the past'; end if;
  if p_check_out <= p_check_in then raise exception 'Check-out must be after check-in'; end if;
  v_nights := p_check_out - p_check_in;
  if v_nights > 30 then raise exception 'For stays longer than 30 nights please contact the hotel directly'; end if;
  if p_check_in > (now() at time zone 'Asia/Kolkata')::date + 365 then raise exception 'Online booking opens up to 1 year in advance. Please contact the hotel directly'; end if;

  -- lock the category row so two guests cannot grab the last room at the same time
  select * into cat from public.room_categories where id = p_category_id and active for update;
  if not found then raise exception 'This room category is not available'; end if;
  if p_num_rooms is null or p_num_rooms < 1 then raise exception 'Please select at least 1 room'; end if;
  if p_num_guests is null or p_num_guests < 1 then raise exception 'Please enter number of guests'; end if;
  if v_mattress < 0 or v_mattress > p_num_rooms * 2 then raise exception 'Maximum 2 extra mattresses per room'; end if;
  if p_num_guests > cat.max_guests * p_num_rooms + v_mattress then
    raise exception 'Maximum % guests allowed for % room(s) with % extra mattress. Please add more rooms or mattresses.',
      cat.max_guests * p_num_rooms + v_mattress, p_num_rooms, v_mattress;
  end if;

  if (select count(*) from public.bookings
        where source = 'online' and regexp_replace(guest_phone, '\D', '', 'g') = v_digits
          and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many booking attempts. Please call or WhatsApp the hotel.';
  end if;
  -- overall safety valve against bots filling the calendar with fake bookings (a small hotel never gets this many)
  if (select count(*) from public.bookings
        where source = 'online' and created_at > now() - interval '1 hour') >= 40 then
    raise exception 'We are receiving too many requests right now. Please call or WhatsApp the hotel to book.';
  end if;

  v_booked := public.rooms_booked(cat.id, p_check_in, p_check_out);
  if v_booked + p_num_rooms > cat.total_rooms then
    raise exception 'Sorry, only % % room(s) available for these dates', greatest(cat.total_rooms - v_booked, 0), cat.name;
  end if;

  select * into s from public.settings where id = 1;

  v_items := jsonb_build_array(jsonb_build_object(
    'description', cat.name || ' (' || cat.room_type || ') × ' || p_num_rooms || case when p_num_rooms > 1 then ' Rooms' else ' Room' end,
    'rate', cat.price_per_night * p_num_rooms, 'qty', v_nights,
    'amount', cat.price_per_night * p_num_rooms * v_nights));
  if v_mattress > 0 then
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Extra Mattress × ' || v_mattress,
      'rate', coalesce(s.extra_mattress_price, 0) * v_mattress, 'qty', v_nights,
      'amount', coalesce(s.extra_mattress_price, 0) * v_mattress * v_nights));
  end if;
  select coalesce(sum((i->>'amount')::numeric), 0) into v_sub from jsonb_array_elements(v_items) i;

  -- coupon (checked here on the server, so it cannot be faked from the browser)
  if v_coupon <> '' then
    if s.coupon_enabled and coalesce(btrim(s.coupon_code), '') <> '' and upper(btrim(s.coupon_code)) = v_coupon
       and coalesce(s.coupon_percent, 0) > 0 then
      v_code := upper(btrim(s.coupon_code));
      v_disc := round(v_sub * s.coupon_percent / 100, 2);
    else
      raise exception 'Invalid or expired coupon code';
    end if;
  end if;

  if s.gst_enabled then v_gstp := coalesce(s.gst_percent, 0); v_gst := round((v_sub - v_disc) * v_gstp / 100, 2); end if;

  insert into public.bookings (
    source, status, guest_name, guest_phone, guest_email, guest_address,
    category_id, room_label, num_rooms, num_guests, extra_mattress,
    check_in, check_out, check_in_time, check_out_time, nights,
    line_items, subtotal, discount, coupon_code, gst_percent, gst_amount, total, special_requests
  ) values (
    'online', 'pending', left(btrim(p_name), 100), left(btrim(p_phone), 20), left(coalesce(btrim(p_email), ''), 120), left(coalesce(btrim(p_address), ''), 300),
    cat.id, cat.name || ' (' || cat.room_type || ')', p_num_rooms, p_num_guests, v_mattress,
    p_check_in, p_check_out, s.check_in_time, s.check_out_time, v_nights,
    v_items, v_sub, v_disc, v_code, v_gstp, v_gst, v_sub - v_disc + v_gst, left(coalesce(p_requests, ''), 1000)
  ) returning * into b;

  return json_build_object('token', b.token, 'invoice_no', b.invoice_no, 'total', b.total);
end $$;

-- Guest invoice lookup by secret token (no login needed, but token is unguessable)
create or replace function public.get_invoice(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'booking',  to_jsonb(b) - 'internal_notes',
    'settings', to_jsonb(s) - 'next_invoice_no')
  from public.bookings b cross join public.settings s
  where b.token = p_token and s.id = 1;
$$;

-- ---------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.settings        enable row level security;
alter table public.room_categories enable row level security;
alter table public.bookings        enable row level security;
alter table public.admins          enable row level security;

drop policy if exists "settings_read"        on public.settings;
drop policy if exists "settings_admin_write" on public.settings;
create policy "settings_read"        on public.settings for select using (true);
create policy "settings_admin_write" on public.settings for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "categories_read"        on public.room_categories;
drop policy if exists "categories_admin_write" on public.room_categories;
create policy "categories_read"        on public.room_categories for select using (active or public.is_admin());
create policy "categories_admin_write" on public.room_categories for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "bookings_admin_all" on public.bookings;
create policy "bookings_admin_all" on public.bookings for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins_self_read" on public.admins;
create policy "admins_self_read" on public.admins for select using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 8. PERMISSIONS for the website's public (anon) key
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.settings, public.room_categories to anon, authenticated;
grant update on public.settings to authenticated;
grant insert, update, delete on public.room_categories to authenticated;
grant usage, select on sequence public.room_categories_id_seq to authenticated;
grant select, insert, update, delete on public.bookings to authenticated;
revoke all on public.bookings from anon;
grant select on public.admins to authenticated;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.rooms_booked(int, date, date, uuid) to anon, authenticated;
grant execute on function public.get_availability(date, date, uuid) to anon, authenticated;
grant execute on function public.create_booking(int, date, date, int, int, int, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.get_invoice(uuid) to anon, authenticated;


-- ---------------------------------------------------------------------
-- 9. REALTIME — admin dashboard gets instant "new booking" alerts
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bookings') then
    alter publication supabase_realtime add table public.bookings;
  end if;
end $$;

-- =====================================================================
-- AFTER RUNNING THIS FILE — make yourself admin:
--   1. Supabase → Authentication → Users → "Add user" (email + password, tick Auto Confirm)
--   2. Run this (replace the email):
--      insert into public.admins (user_id)
--      select id from auth.users where email = 'hotelkathautav@gmail.com';
-- =====================================================================
