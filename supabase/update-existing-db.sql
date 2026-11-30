-- =====================================================================
--  UPDATE for an EXISTING database (you already ran the old schema.sql)
--  New rooms + prices, ₹500 extra mattress, coupon HKV10.
--  Supabase → SQL Editor → New query → paste this whole file → Run.
--  (On a brand-new project do NOT run this — schema.sql already has everything.)
--  Safe to run twice.
-- =====================================================================

-- 1. coupon + mattress settings
alter table public.settings add column if not exists coupon_code    text default 'HKV10';
alter table public.settings add column if not exists coupon_percent numeric(5,2) default 10;
alter table public.settings add column if not exists coupon_enabled boolean default true;
update public.settings set extra_mattress_price = 500, coupon_code = 'HKV10', coupon_percent = 10, coupon_enabled = true where id = 1;
alter table public.settings alter column extra_mattress_price set default 500;

alter table public.room_categories add column if not exists gallery text[] default '{}';

-- 2. coupon recorded on each booking
alter table public.bookings add column if not exists coupon_code text default '';

-- 3. rooms: old rows are updated in place, so old bookings and invoices stay linked
update public.room_categories set slug = 'family-deluxe' where slug = 'family' and not exists (select 1 from public.room_categories where slug = 'family-deluxe');
update public.room_categories set slug = 'premium-suite' where slug = 'super-family' and not exists (select 1 from public.room_categories where slug = 'premium-suite');

insert into public.room_categories (slug, name, room_type, price_per_night, max_guests, total_rooms, sort_order)
values ('deluxe','Deluxe','Single Room',1000,2,3,1), ('family-deluxe','Family Deluxe','1 Room · 2 Double Beds',1800,4,1,2),
       ('super-deluxe','Super Deluxe','1 Room + Kitchen',2000,3,1,3), ('premium-suite','Premium Suite','2 Rooms + Kitchen',2500,6,2,4)
on conflict (slug) do nothing;

update public.room_categories set name='Deluxe', room_type='Single Room', price_per_night=1000, max_guests=2, total_rooms=3, sort_order=1, active=true,
  description='A cosy room with a comfortable double bed — ideal for solo travellers and business stays. Up to 2 guests.',
  amenities=array['Double Bed','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'], image_url='assets/rooms/deluxe-1.jpg', gallery=array['assets/rooms/deluxe-2.jpg','assets/rooms/deluxe-3.jpg'] where slug='deluxe';
update public.room_categories set name='Family Deluxe', room_type='1 Room · 2 Double Beds', price_per_night=1800, max_guests=4, total_rooms=1, sort_order=2, active=true,
  description='A roomy family room with two double beds — comfortable for a small family or a group of friends. Up to 4 guests.',
  amenities=array['2 Double Beds','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'], image_url='assets/rooms/family-deluxe-1.jpg', gallery=array['assets/rooms/family-deluxe-2.jpg','assets/rooms/family-deluxe-3.jpg'] where slug='family-deluxe';
update public.room_categories set name='Super Deluxe', room_type='1 Room + Kitchen', price_per_night=2000, max_guests=3, total_rooms=1, sort_order=3, active=true,
  description='A double-bed room with its own kitchen — a home-like stay for longer visits. Up to 3 guests.',
  amenities=array['Double Bed','Private Kitchen','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'], image_url='assets/rooms/super-deluxe-1.jpg', gallery=array['assets/rooms/super-deluxe-2.jpg','assets/rooms/super-deluxe-3.jpg','assets/rooms/super-deluxe-4.jpg'] where slug='super-deluxe';
update public.room_categories set name='Premium Suite', room_type='2 Rooms + Kitchen', price_per_night=2500, max_guests=6, total_rooms=2, sort_order=4, active=true,
  description='Our largest option: two rooms with a private kitchen — the most space for big families and groups. Up to 6 guests.',
  amenities=array['2 Rooms','Private Kitchen','Air Conditioning','Free Wi-Fi','LED TV','Attached Bathroom','Hot Water'], image_url='assets/rooms/premium-suite-1.jpg', gallery=array['assets/rooms/premium-suite-2.jpg','assets/rooms/premium-suite-3.jpg','assets/rooms/premium-suite-4.jpg','assets/rooms/premium-suite-5.jpg','assets/rooms/premium-suite-6.jpg'] where slug='premium-suite';

-- 4. booking function with coupon support + GST after discount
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

grant execute on function public.create_booking(int, date, date, int, int, int, text, text, text, text, text, text) to anon, authenticated;
