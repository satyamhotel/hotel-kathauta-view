-- Cancellation policy on invoices (24 hours). Run ONCE in Supabase -> SQL Editor. Safe to run again.
update public.settings
set terms = replace(terms,
  'Cancellation and refund are subject to hotel policy.',
  'Cancellation is allowed only within 24 hours of booking. To cancel, contact the hotel on WhatsApp or call. After 24 hours the booking cannot be cancelled.')
where id = 1;
