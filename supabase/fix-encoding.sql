-- =====================================================================
-- FIX WRONG CHARACTERS  (strange symbols like "a-hat Euro" showing instead of a dash or an x sign)
-- Run ONCE: Supabase -> SQL Editor -> New query -> paste -> Run
-- (this file is plain ASCII on purpose, so it cannot get damaged again)
-- =====================================================================

-- 1) helper that turns wrongly-saved text back into the correct text
create or replace function public._fix_moji(t text) returns text
language plpgsql immutable as $$
declare pat text := '[' || chr(194) || chr(195) || chr(226) || ']';
begin
  if t is null or t !~ pat then return t; end if;
  return convert_from(convert_to(t, 'WIN1252'), 'UTF8');
exception when others then
  return t;
end $$;

-- 2) repair the text already saved in your tables
do $$
declare
  r record;
  pat text := '[' || chr(194) || chr(195) || chr(226) || ']';
begin
  for r in
    select table_name, column_name, data_type, udt_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('settings', 'room_categories', 'bookings')
      and (data_type in ('text', 'character varying', 'jsonb') or udt_name = '_text')
  loop
    begin
      if r.data_type in ('text', 'character varying') then
        execute format('update public.%I set %I = public._fix_moji(%I) where %I ~ %L',
                       r.table_name, r.column_name, r.column_name, r.column_name, pat);
      elsif r.data_type = 'jsonb' then
        execute format('update public.%I set %I = public._fix_moji(%I::text)::jsonb where %I::text ~ %L',
                       r.table_name, r.column_name, r.column_name, r.column_name, pat);
      else
        execute format('update public.%I set %I = (select array_agg(public._fix_moji(x)) from unnest(%I) x) where array_to_string(%I, %L) ~ %L',
                       r.table_name, r.column_name, r.column_name, r.column_name, '|', pat);
      end if;
    exception when others then
      raise notice 'skipped %.% : %', r.table_name, r.column_name, sqlerrm;
    end;
  end loop;
end $$;

-- 3) re-create the booking function with a clean "x" sign (new online bookings / invoices)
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
    'description', cat.name || ' (' || cat.room_type || ') ' || chr(215) || ' ' || p_num_rooms || case when p_num_rooms > 1 then ' Rooms' else ' Room' end,
    'rate', cat.price_per_night * p_num_rooms, 'qty', v_nights,
    'amount', cat.price_per_night * p_num_rooms * v_nights));
  if v_mattress > 0 then
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Extra Mattress ' || chr(215) || ' ' || v_mattress,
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

-- 4) remove the helper
drop function if exists public._fix_moji(text);
