-- Social media links (Admin > Settings > Social links tab).
-- Run this ONCE in Supabase > SQL Editor. Safe to run again.
alter table public.settings
  add column if not exists social_facebook  text not null default '',
  add column if not exists social_instagram text not null default '',
  add column if not exists social_youtube   text not null default '',
  add column if not exists social_x         text not null default '',
  add column if not exists social_telegram  text not null default '',
  add column if not exists social_linkedin  text not null default '',
  add column if not exists social_google    text not null default '';
