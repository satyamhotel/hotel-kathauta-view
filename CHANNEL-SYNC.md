# Platform sync setup (one time)

1. Supabase > SQL Editor: run `supabase/room-status.sql` (if not already), then `supabase/channel-sync.sql`.
2. Admin > Booking Status > Room setup: give every room its type.
3. Supabase > Edge Functions: create `ical-sync`, paste `supabase/functions/ical-sync/index.ts`, deploy, turn **Verify JWT off**.
4. Edge Functions > Secrets: add `CRON_SECRET` (any long random text).
5. Enable extensions `pg_cron` and `pg_net`, then run this with your secret:

```sql
select cron.schedule('ical-sync', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://ddwabhpovjpoiqfomsqx.supabase.co/functions/v1/ical-sync',
    headers := '{"x-cron-secret":"PASTE_SECRET"}'::jsonb,
    timeout_milliseconds := 60000);
$$);
```
6. Upload the website files to GitHub. Admin > Platforms & Sync: paste each platform's calendar link, then copy our link back into that platform.

Test with one listing first: block a date there, press Sync now, check the website; then cancel it and check it reopens.
