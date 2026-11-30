-- =====================================================================
--  Run ONCE on your live database (Supabase → SQL Editor → New query → Run)
--  1) Bed wording: Single Bed -> Double Bed, 2 Beds -> 2 Double Beds
--  2) Adds the new room + kitchen photos to Super Deluxe and Premium Suite
--  Safe to run twice.
-- =====================================================================
update public.room_categories set
  amenities   = array_replace(array_replace(amenities, 'Single Bed', 'Double Bed'), '2 Beds', '2 Double Beds'),
  room_type   = replace(room_type, '2 Beds', '2 Double Beds'),
  description = replace(replace(replace(replace(replace(description,
                  'cosy single room with a comfortable single bed', 'cosy room with a comfortable double bed'),
                  'single-bed room', 'double-bed room'),
                  'single bed', 'double bed'),
                  'with two beds', 'with two double beds'),
                  'two double double beds', 'two double beds');

-- Super Deluxe: kitchen photo
update public.room_categories
   set gallery = coalesce(gallery, '{}') || array['assets/rooms/super-deluxe-4.jpg']
 where slug = 'super-deluxe' and not (coalesce(gallery, '{}') @> array['assets/rooms/super-deluxe-4.jpg']);

-- Premium Suite: the two rooms + the kitchen
update public.room_categories
   set gallery = coalesce(gallery, '{}') || array['assets/rooms/premium-suite-5.jpg']
 where slug = 'premium-suite' and not (coalesce(gallery, '{}') @> array['assets/rooms/premium-suite-5.jpg']);
update public.room_categories
   set gallery = coalesce(gallery, '{}') || array['assets/rooms/premium-suite-6.jpg']
 where slug = 'premium-suite' and not (coalesce(gallery, '{}') @> array['assets/rooms/premium-suite-6.jpg']);
