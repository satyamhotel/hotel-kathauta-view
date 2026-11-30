-- =====================================================================
--  GUEST REVIEWS — run once in Supabase → SQL Editor → New query → Run
--  Only guests with a real booking (invoice number + mobile number match)
--  can post. Reviews are hidden until the admin approves them.
-- =====================================================================
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid unique references public.bookings(id) on delete set null,  -- one review per booking
  guest_name  text not null,
  rating      int  not null check (rating between 1 and 5),
  comment     text not null default '',
  stay_month  date,                                  -- first day of the check-in month
  status      text not null default 'pending' check (status in ('pending','approved','hidden')),
  owner_reply text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists reviews_status_created on public.reviews (status, created_at desc);

alter table public.reviews enable row level security;
drop policy if exists "reviews_admin_all" on public.reviews;
create policy "reviews_admin_all" on public.reviews for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.reviews from anon;
grant select, update, delete on public.reviews to authenticated;

-- Public list: approved reviews only + average (no phone / booking data is exposed)
create or replace function public.get_reviews()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'count', (select count(*) from public.reviews where status = 'approved'),
    'average', (select round(avg(rating)::numeric, 1) from public.reviews where status = 'approved'),
    'reviews', coalesce((
      select json_agg(r) from (
        select guest_name, rating, comment, stay_month, owner_reply, created_at
        from public.reviews where status = 'approved'
        order by created_at desc limit 60
      ) r), '[]'::json));
$$;

-- Guest submits a review. Checked on the server against a real booking.
create or replace function public.submit_review(
  p_invoice text, p_phone text, p_rating int, p_comment text
) returns json language plpgsql security definer set search_path = public as $$
declare
  b public.bookings%rowtype;
  v_inv text := upper(btrim(coalesce(p_invoice, '')));
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  v_comment text := btrim(coalesce(p_comment, ''));
  v_name text;
begin
  if v_inv = '' or length(v_phone) < 10 then
    raise exception 'Please enter your invoice number and the mobile number used for booking';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Please select a star rating'; end if;
  if length(v_comment) < 10 then raise exception 'Please write at least a few words about your stay'; end if;
  if length(v_comment) > 800 then raise exception 'Review is too long (maximum 800 characters)'; end if;

  -- invoice can be typed in full (HKV/2026-27/110) or as just the number (110)
  select * into b from public.bookings
   where (upper(btrim(invoice_no)) = v_inv or (v_inv ~ '^\d{1,6}$' and invoice_no ~ ('/' || v_inv || '$')))
     and right(regexp_replace(coalesce(guest_phone, ''), '\D', '', 'g'), 10) = v_phone
   order by created_at desc limit 1;
  if not found then
    raise exception 'We could not find a booking with this invoice number and mobile number';
  end if;
  if b.status = 'cancelled' then raise exception 'This booking was cancelled, so it cannot be reviewed'; end if;
  if b.check_in is not null and b.check_in > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'You can write a review once your stay has started';
  end if;
  if exists (select 1 from public.reviews where booking_id = b.id) then
    raise exception 'A review has already been submitted for this booking. Thank you!';
  end if;
  if (select count(*) from public.reviews where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many reviews right now. Please try again later.';
  end if;

  -- show "First L." instead of the full name
  v_name := initcap(split_part(btrim(b.guest_name), ' ', 1));
  if position(' ' in btrim(b.guest_name)) > 0 then
    v_name := v_name || ' ' || upper(left(btrim(split_part(btrim(b.guest_name), ' ', 2)), 1)) || '.';
  end if;

  insert into public.reviews (booking_id, guest_name, rating, comment, stay_month)
  values (b.id, left(v_name, 40), p_rating, v_comment, date_trunc('month', coalesce(b.check_in, b.invoice_date))::date);

  return json_build_object('ok', true);
end $$;

grant execute on function public.get_reviews() to anon, authenticated;
grant execute on function public.submit_review(text, text, int, text) to anon, authenticated;
