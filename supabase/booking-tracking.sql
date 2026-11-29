-- =====================================================================
-- BOOKING TRACKING: check-in / check-out / cancel / delete with timestamps
-- Run ONCE: Supabase -> SQL Editor -> New query -> paste -> Run
-- Safe to run again. Plain ASCII on purpose.
-- =====================================================================

-- 1) timestamp columns on every booking (stored in UTC, shown in IST)
alter table public.bookings
  add column if not exists confirmed_at   timestamptz,
  add column if not exists checked_in_at  timestamptz,
  add column if not exists checked_out_at timestamptz,
  add column if not exists cancelled_at   timestamptz,
  add column if not exists cancel_reason  text default '',
  add column if not exists paid_at        timestamptz;

-- 2) activity log (one row per action; survives even when a booking is deleted)
create table if not exists public.booking_events (
  id          bigserial primary key,
  booking_id  uuid,
  invoice_no  text,
  guest_name  text,
  event       text not null,
  note        text default '',
  actor       text default '',
  created_at  timestamptz not null default now()
);
create index if not exists booking_events_time on public.booking_events (created_at desc);
create index if not exists booking_events_booking on public.booking_events (booking_id);

alter table public.booking_events enable row level security;
drop policy if exists "events_admin_read" on public.booking_events;
create policy "events_admin_read" on public.booking_events for select using (public.is_admin());
grant select on public.booking_events to authenticated;

-- 3) automatically stamp the time whenever the status / payment changes
create or replace function public.booking_stamp_times() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'confirmed'   and new.confirmed_at   is null then new.confirmed_at   := now(); end if;
    if new.status = 'checked_in'  and new.checked_in_at  is null then new.checked_in_at  := now(); end if;
    if new.status = 'checked_out' and new.checked_out_at is null then new.checked_out_at := now(); end if;
    if new.status = 'cancelled'   and new.cancelled_at   is null then new.cancelled_at   := now(); end if;
    if new.payment_status = 'paid' and new.paid_at is null then new.paid_at := now(); end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'confirmed' and new.confirmed_at is null then new.confirmed_at := now(); end if;

    if new.status = 'checked_in' then
      if new.checked_in_at is null then new.checked_in_at := now(); end if;   -- keeps the original time after "Undo check-out"
      new.checked_out_at := null;
    elsif new.status = 'checked_out' then
      if new.checked_out_at is null then new.checked_out_at := now(); end if;
      if new.checked_in_at is null then new.checked_in_at := now(); end if;
    elsif new.status = 'cancelled' then
      if new.cancelled_at is null then new.cancelled_at := now(); end if;
    elsif new.status in ('pending', 'confirmed') then
      new.checked_in_at := null;
      new.checked_out_at := null;
    end if;

    if new.status <> 'cancelled' then
      new.cancelled_at := null;
      new.cancel_reason := '';
    end if;
  end if;

  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid' then
    new.paid_at := now();
  elsif new.payment_status <> 'paid' then
    new.paid_at := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_bookings_stamp on public.bookings;
create trigger trg_bookings_stamp before insert or update on public.bookings
  for each row execute function public.booking_stamp_times();

-- 4) write every action into the activity log
create or replace function public.booking_log_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, invoice_no, guest_name, event, note, actor)
    values (new.id, new.invoice_no, new.guest_name, 'created', new.source || ' booking, ' || new.status, who);
    return new;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      insert into public.booking_events (booking_id, invoice_no, guest_name, event, note, actor)
      values (new.id, new.invoice_no, new.guest_name,
              case when old.status = 'cancelled' then 'reopened' else new.status end,
              case when new.status = 'cancelled' then coalesce(new.cancel_reason, '') else old.status || ' -> ' || new.status end,
              who);
    end if;
    if new.payment_status is distinct from old.payment_status then
      insert into public.booking_events (booking_id, invoice_no, guest_name, event, note, actor)
      values (new.id, new.invoice_no, new.guest_name, 'payment_' || new.payment_status,
              'received ' || new.advance_paid || ' of ' || new.total || coalesce(' via ' || nullif(new.payment_mode, ''), ''), who);
    end if;
    return new;
  else
    insert into public.booking_events (booking_id, invoice_no, guest_name, event, note, actor)
    values (old.id, old.invoice_no, old.guest_name, 'deleted', 'total ' || old.total || ', status was ' || old.status, who);
    return old;
  end if;
end $$;

drop trigger if exists trg_bookings_log on public.bookings;
create trigger trg_bookings_log after insert or update or delete on public.bookings
  for each row execute function public.booking_log_events();

-- 5) the guest's secret invoice link must not expose the hotel's cancel reason
create or replace function public.get_invoice(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'booking',  to_jsonb(b) - 'internal_notes' - 'cancel_reason',
    'settings', to_jsonb(s) - 'next_invoice_no')
  from public.bookings b cross join public.settings s
  where b.token = p_token and s.id = 1;
$$;
grant execute on function public.get_invoice(uuid) to anon, authenticated;
