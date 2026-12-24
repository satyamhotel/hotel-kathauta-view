// Turn OFF "Verify JWT" for this function: access is checked below.
import { createClient } from 'npm:@supabase/supabase-js@2.58.0';
const url = Deno.env.get('SUPABASE_URL')!;
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const day = (v: string) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
const plus = (d: string) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);

function parse(text: string) {
  if (!text.includes('BEGIN:VCALENDAR') || !text.includes('END:VCALENDAR')) throw new Error('Link did not return a complete calendar');
  return text.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).flatMap((ev) => {
    const get = (k: string) => ev.match(new RegExp(`^${k}(?:;[^:\\r\\n]*)?:(.*)$`, 'm'))?.[1].trim() ?? '';
    const start = get('DTSTART'), end = get('DTEND');
    if (!start || get('STATUS') === 'CANCELLED' || get('UID').endsWith('@kathauta')) return [];
    const check_in = day(start), check_out = end ? day(end) : plus(check_in);
    return [{ uid: get('UID') || `${check_in}_${check_out}`, check_in, check_out, summary: get('SUMMARY').slice(0, 120) }];
  });
}

async function exportIcs(token: string) {
  const { data: f } = await db.from('channel_feeds').select('id').eq('token', token).maybeSingle();
  if (!f) return new Response('Not found', { status: 404 });
  const { data, error } = await db.rpc('ical_nights', { p_feed: f.id }).limit(400);
  if (error) return new Response('Error', { status: 500 });
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const events = data.map((r: { night: string }) => ['BEGIN:VEVENT', `UID:${f.id}-${r.night}@kathauta`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${r.night.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${plus(r.night).replaceAll('-', '')}`, 'SUMMARY:Not available', 'END:VEVENT'].join('\r\n'));
  return new Response(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kathauta View//Sync//EN', ...events, 'END:VCALENDAR', ''].join('\r\n'),
    { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const token = new URL(req.url).searchParams.get('t');
  if (req.method === 'GET' && token) return exportIcs(token);

  const secret = Deno.env.get('CRON_SECRET');
  let allowed = !!secret && req.headers.get('x-cron-secret') === secret;
  if (!allowed) {
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    allowed = (await user.rpc('is_admin')).data === true;
  }
  if (!allowed) return new Response('Forbidden', { status: 403, headers: cors });

  const { data: feeds, error } = await db.from('channel_feeds').select('*').eq('enabled', true);
  if (error) return new Response(error.message, { status: 500, headers: cors });
  for (const f of feeds) {
    try {
      const res = await fetch(f.import_url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Platform answered ${res.status}`);
      const saved = await db.rpc('import_feed', { p_feed: f.id, p_events: parse(await res.text()) });
      if (saved.error) throw new Error(saved.error.message);
      await db.from('channel_feeds').update({ last_sync: new Date().toISOString(), last_error: '' }).eq('id', f.id);
    } catch (e) {  // on failure keep the old dates blocked
      await db.from('channel_feeds').update({ last_error: String((e as Error).message).slice(0, 200) }).eq('id', f.id);
    }
  }
  return Response.json({ synced: feeds.length }, { headers: cors });
});
