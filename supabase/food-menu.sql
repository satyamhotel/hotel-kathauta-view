-- =====================================================================
--  FOOD MENU + FOOD BILLING  (run ONCE on your existing database)
--  Supabase -> SQL Editor -> New query -> paste this whole file -> Run
--  Safe to run again (it never overwrites menu prices you already changed).
--
--  Adds:
--   1. menu_items table (the restaurant menu, editable in Admin > Food Menu)
--   2. Separate FOOD invoices: own number series (HKV/FOOD/2026-27/1, 2, 3 ...)
--   3. Online food orders (create_food_order) with prices checked on the server
-- =====================================================================

-- 1) settings: separate numbering + GST for food bills
alter table public.settings add column if not exists food_invoice_prefix  text    default 'HKV/FOOD/2026-27/';
alter table public.settings add column if not exists next_food_invoice_no int     not null default 1;
alter table public.settings add column if not exists food_gst_enabled     boolean default false;
alter table public.settings add column if not exists food_gst_percent     numeric(5,2) default 5;

-- 2) bookings: a bill is either a room "stay" bill or a separate "food" bill
alter table public.bookings add column if not exists bill_type  text not null default 'stay';
alter table public.bookings add column if not exists order_type text default '';   -- dine-in / room service / takeaway
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_bill_type_ok') then
    alter table public.bookings add constraint bookings_bill_type_ok check (bill_type in ('stay','food'));
  end if;
end $$;
create index if not exists bookings_bill_type on public.bookings (bill_type);

-- 3) menu table
create table if not exists public.menu_items (
  id         serial primary key,
  category   text not null,
  cat_order  int  not null default 0,
  sort_order int  not null default 0,
  name       text not null,
  price      numeric(10,2) not null default 0 check (price >= 0),
  note       text default '',
  active     boolean not null default true,
  created_at timestamptz default now()
);
create index if not exists menu_items_order on public.menu_items (cat_order, sort_order);

-- first-time menu (only when the table is empty)
insert into public.menu_items (category, cat_order, sort_order, name, price, note, active)
select * from (values
  ('Breakfast & Snacks', 1, 1, 'Onion Pakoda (8 pc)', 180, '', true),
  ('Breakfast & Snacks', 1, 2, 'Paneer Pakoda (8 pc)', 220, '', true),
  ('Breakfast & Snacks', 1, 3, 'French Fries', 170, '', true),
  ('Breakfast & Snacks', 1, 4, 'Peanut Masala', 200, '', true),
  ('Breakfast & Snacks', 1, 5, 'Plain Papad', 20, '', true),
  ('Breakfast & Snacks', 1, 6, 'Masala Papad', 70, '', true),
  ('Breakfast & Snacks', 1, 7, 'Poha', 0, 'Price not printed clearly on the menu card - set the price in Admin > Food Menu, then tick Active', false),
  ('Breakfast & Snacks', 1, 8, 'Aloo Paratha (2 pc)', 100, '', true),
  ('Breakfast & Snacks', 1, 9, 'Paneer Paratha (2 pc)', 220, '', true),
  ('Breakfast & Snacks', 1, 10, 'Plain Paratha (2 pc)', 120, '', true),
  ('Breakfast & Snacks', 1, 11, 'Masala Paratha (2 pc)', 200, '', true),
  ('Breakfast & Snacks', 1, 12, 'Puri Bhaji (4 pc)', 180, '', true),
  ('Breakfast & Snacks', 1, 13, 'Chole Bhature (2 pc)', 190, '', true),
  ('Breakfast & Snacks', 1, 14, 'Bun Mukkhan', 70, '', true),
  ('Rice', 2, 1, 'Plain Rice', 120, '', true),
  ('Rice', 2, 2, 'Jeera Rice', 150, '', true),
  ('Rice', 2, 3, 'Veg Pulao', 170, '', true),
  ('Rice', 2, 4, 'Matar Pulao', 150, '', true),
  ('Rice', 2, 5, 'Veg Biryani', 200, '', true),
  ('Rice', 2, 6, 'Khichdi', 180, '', true),
  ('Rice', 2, 7, 'Curd Rice', 200, '', true),
  ('Roti', 3, 1, 'Tawa Roti', 16, '', true),
  ('Roti', 3, 2, 'Butter Tawa Roti', 20, '', true),
  ('Roti', 3, 3, 'Tandoor Roti', 30, '', true),
  ('Roti', 3, 4, 'Butter Tandoor Roti', 35, '', true),
  ('Dal', 4, 1, 'Jeera Dal', 130, '', true),
  ('Dal', 4, 2, 'Fried Dal', 150, '', true),
  ('Dal', 4, 3, 'Makhan Dal', 200, '', true),
  ('Paneer', 5, 1, 'Shahi Paneer', 300, '', true),
  ('Paneer', 5, 2, 'Kadhai Paneer', 300, '', true),
  ('Paneer', 5, 3, 'Matar Paneer', 300, '', true),
  ('Paneer', 5, 4, 'Paneer Butter Masala', 350, '', true),
  ('Paneer', 5, 5, 'Chilly Paneer (Dry / Gravy)', 320, '', true),
  ('Paneer', 5, 6, 'Paneer Bhurjiya', 300, '', true),
  ('Mushroom', 6, 1, 'Matar Mushroom', 300, '', true),
  ('Mushroom', 6, 2, 'Mushroom Do Pyaza', 300, '', true),
  ('Mushroom', 6, 3, 'Kadhai Mushroom', 300, '', true),
  ('Mushroom', 6, 4, 'Mushroom Masala', 330, '', true),
  ('Vegetable', 7, 1, 'Aloo Matar (Gravy)', 150, '', true),
  ('Vegetable', 7, 2, 'Aloo Matar (Fry)', 130, '', true),
  ('Vegetable', 7, 3, 'Aloo Jeera', 120, '', true),
  ('Vegetable', 7, 4, 'Dum Aloo', 200, '', true),
  ('Vegetable', 7, 5, 'Mix Veg', 200, '', true),
  ('Vegetable', 7, 6, 'Aloo Gobhi Dry', 150, '', true),
  ('Vegetable', 7, 7, 'Punjabi Chole', 200, '', true),
  ('Thali', 8, 1, 'Plain Thali', 300, 'Rice, Roti (2), Dal Fry, Seasonal Sabji & Salad', true),
  ('Thali', 8, 2, 'Deluxe Thali', 350, 'Paneer, Dal Fry, Rice, Mix Veg, Tawa Roti (4), Papad (1), Salad, Pickle, Raita', true),
  ('Thali', 8, 3, 'Sweet Dish with Deluxe Thali (add-on)', 50, 'Extra charge when a sweet dish is added to the Deluxe Thali', true),
  ('Special Items', 9, 1, 'Honey Chilly Potato', 220, '', true),
  ('Special Items', 9, 2, 'Spring Roll', 170, '', true),
  ('Special Items', 9, 3, 'Veg Chowmein', 200, '', true),
  ('Special Items', 9, 4, 'Paneer Chowmein', 250, '', true),
  ('Special Items', 9, 5, 'Maggie', 80, '', true),
  ('Special Items', 9, 6, 'Veg Maggie', 100, '', true),
  ('Raita & Salad', 10, 1, 'Plain Curd', 50, '', true),
  ('Raita & Salad', 10, 2, 'Bundi Raita', 150, '', true),
  ('Raita & Salad', 10, 3, 'Kheera Raita', 180, '', true),
  ('Raita & Salad', 10, 4, 'Onion Salad', 70, '', true),
  ('Raita & Salad', 10, 5, 'Green Salad', 120, '', true),
  ('Desserts', 11, 1, 'Gulab Jamun (2 pc)', 80, '', true),
  ('Desserts', 11, 2, 'Rawa Halwa', 120, '', true),
  ('Desserts', 11, 3, 'Gajar Halwa', 200, '', true),
  ('Desserts', 11, 4, 'Rasgulla (2 pc)', 100, '', true),
  ('Tea, Coffee & Beverages', 12, 1, 'Tea', 30, '', true),
  ('Tea, Coffee & Beverages', 12, 2, 'Lemon Tea', 30, '', true),
  ('Tea, Coffee & Beverages', 12, 3, 'Coffee', 50, '', true),
  ('Tea, Coffee & Beverages', 12, 4, 'Cold Coffee', 120, '', true),
  ('Tea, Coffee & Beverages', 12, 5, 'Hot Milk', 70, '', true),
  ('Tea, Coffee & Beverages', 12, 6, 'Butter Milk', 70, '', true),
  ('Tea, Coffee & Beverages', 12, 7, 'Mango Shake', 100, '', true),
  ('Tea, Coffee & Beverages', 12, 8, 'Khajoor Shake', 180, '', true),
  ('Tea, Coffee & Beverages', 12, 9, 'Banana Shake', 140, '', true)
) as v(category, cat_order, sort_order, name, price, note, active)
where not exists (select 1 from public.menu_items);

alter table public.menu_items enable row level security;
drop policy if exists "menu_read"        on public.menu_items;
drop policy if exists "menu_admin_write" on public.menu_items;
create policy "menu_read"        on public.menu_items for select using (active or public.is_admin());
create policy "menu_admin_write" on public.menu_items for all using (public.is_admin()) with check (public.is_admin());
grant select on public.menu_items to anon, authenticated;
grant insert, update, delete on public.menu_items to authenticated;
grant usage, select on sequence public.menu_items_id_seq to authenticated;

-- 4) invoice numbers: food bills use their own series
create or replace function public.assign_invoice_no()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; pfx text; candidate text;
begin
  if new.invoice_no is null or btrim(new.invoice_no) = '' then
    loop
      if new.bill_type = 'food' then
        update public.settings set next_food_invoice_no = next_food_invoice_no + 1
          where id = 1 returning next_food_invoice_no - 1, food_invoice_prefix into n, pfx;
      else
        update public.settings set next_invoice_no = next_invoice_no + 1
          where id = 1 returning next_invoice_no - 1, invoice_prefix into n, pfx;
      end if;
      candidate := coalesce(pfx, '') || n::text;
      exit when not exists (select 1 from public.bookings where invoice_no = candidate);
    end loop;
    new.invoice_no := candidate;
  end if;
  return new;
end $$;

-- 5) ONLINE FOOD ORDER. p_items = [{"id": 12, "qty": 2}, ...]  (price comes from menu_items, never from the browser)
create or replace function public.create_food_order(
  p_items jsonb, p_name text, p_phone text, p_order_type text, p_room text, p_notes text
) returns json language plpgsql security definer set search_path = public as $$
declare
  s public.settings%rowtype;
  v_items jsonb; v_sub numeric; v_gstp numeric := 0; v_gst numeric := 0;
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_type text := case lower(coalesce(p_order_type, '')) when 'room' then 'Room service' when 'takeaway' then 'Takeaway' else 'Dine-in' end;
  v_want int; v_found int;
  b public.bookings%rowtype;
begin
  if p_name is null or length(btrim(p_name)) < 2 then raise exception 'Please enter your name'; end if;
  if length(v_digits) < 10 or length(v_digits) > 13 then raise exception 'Please enter a valid mobile number'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Please add at least one item'; end if;
  if jsonb_array_length(p_items) > 60 then raise exception 'Too many items in one order. Please call the hotel.'; end if;

  if (select count(*) from public.bookings
        where source = 'online' and bill_type = 'food' and regexp_replace(guest_phone, '\D', '', 'g') = v_digits
          and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many orders. Please call or WhatsApp the hotel.';
  end if;
  if (select count(*) from public.bookings
        where source = 'online' and bill_type = 'food' and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We are receiving too many orders right now. Please call or WhatsApp the hotel.';
  end if;

  -- merge duplicate ids, keep quantity between 1 and 20
  with req as (
    select (e->>'id')::int as id, least(greatest(sum((e->>'qty')::int), 1), 20) as qty
    from jsonb_array_elements(p_items) e
    group by (e->>'id')::int
  ), joined as (
    select m.id, m.name, m.price, r.qty, m.sort_order, m.cat_order
    from req r join public.menu_items m on m.id = r.id and m.active and m.price > 0
  )
  select count(*), coalesce(jsonb_agg(jsonb_build_object(
           'description', name, 'rate', price, 'qty', qty, 'amount', price * qty) order by cat_order, sort_order), '[]'::jsonb),
         coalesce(sum(price * qty), 0)
    into v_found, v_items, v_sub from joined;
  select count(distinct (e->>'id')::int) into v_want from jsonb_array_elements(p_items) e;
  if v_found = 0 or v_found <> v_want then raise exception 'Some items are no longer available. Please refresh the menu and try again.'; end if;

  select * into s from public.settings where id = 1;
  if s.food_gst_enabled then v_gstp := coalesce(s.food_gst_percent, 0); v_gst := round(v_sub * v_gstp / 100, 2); end if;

  insert into public.bookings (
    bill_type, source, status, guest_name, guest_phone, order_type, room_numbers,
    num_rooms, num_guests, check_in_time, check_out_time, nights,
    line_items, subtotal, discount, gst_percent, gst_amount, total, special_requests
  ) values (
    'food', 'online', 'pending', left(btrim(p_name), 100), left(btrim(p_phone), 20), v_type, left(coalesce(btrim(p_room), ''), 40),
    0, 0, '', '', 0,
    v_items, v_sub, 0, v_gstp, v_gst, v_sub + v_gst, left(coalesce(p_notes, ''), 500)
  ) returning * into b;

  return json_build_object('token', b.token, 'invoice_no', b.invoice_no, 'total', b.total);
end $$;

-- 6) the guest invoice link must not expose internal numbering counters
create or replace function public.get_invoice(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'booking',  to_jsonb(b) - 'internal_notes' - 'cancel_reason',
    'settings', to_jsonb(s) - 'next_invoice_no' - 'next_food_invoice_no')
  from public.bookings b cross join public.settings s
  where b.token = p_token and s.id = 1;
$$;

grant execute on function public.create_food_order(jsonb, text, text, text, text, text) to anon, authenticated;
grant execute on function public.get_invoice(uuid) to anon, authenticated;
