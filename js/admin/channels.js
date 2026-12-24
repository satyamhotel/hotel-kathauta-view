(async function () {
  await Admin.guard('channels');
  const { $, esc } = H;
  const month = $('#month');
  month.value = H.todayIST().slice(0, 7);
  const out = (t) => `${APP_CONFIG.SUPABASE_URL}/functions/v1/ical-sync?t=${t}`;
  const table = (head, rows) => `<table style="width:100%;text-align:left"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;

  async function load() {
    const a = month.value + '-01', [y, m] = month.value.split('-').map(Number);
    const b = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const [f, r, e, bk, k] = await Promise.all([
      sb.from('channel_feeds').select('*').order('id'),
      sb.from('room_units').select('*').not('category_id', 'is', null).order('number'),
      sb.from('ota_events').select('*, channel_feeds(platform, room_number)').eq('echo', false).lt('check_in', b).gte('check_in', a),
      sb.from('bookings').select('*').neq('status', 'cancelled').lt('check_in', b).gte('check_in', a),
      sb.from('room_blocks').select('*').gte('night', a).lt('night', b).order('room_number').order('night'),
    ]);
    const err = f.error || r.error || e.error || bk.error || k.error;
    if (err) { $('#list').textContent = H.errMsg(err) + ' (Have you run supabase/channel-sync.sql?)'; return; }

    // nights marked by hand on Booking Status, joined into stays
    const manual = [];
    k.data.forEach((x) => {
      const p = manual[manual.length - 1];
      if (p && p.room === x.room_number && p.src === x.source && p.out === x.night) p.out = H.addDays(x.night, 1);
      else manual.push({ room: x.room_number, src: x.source, in: x.night, out: H.addDays(x.night, 1) });
    });
    const rows = [
      ...bk.data.filter((x) => x.bill_type !== 'food').map((x) => ({ src: x.source === 'online' ? 'Website' : 'Offline invoice', who: x.guest_name, room: x.room_numbers || x.room_label, in: x.check_in, out: x.check_out, amt: H.inr(x.total) })),
      ...e.data.map((x) => ({ src: x.channel_feeds.platform, who: x.summary || 'Blocked', room: x.channel_feeds.room_number, in: x.check_in, out: x.check_out, amt: '' })),
      ...manual.map((x) => ({ ...x, who: 'Marked by hand', amt: '' })),
    ].sort((x, z) => x.in.localeCompare(z.in));
    const count = rows.reduce((o, x) => ((o[x.src] = (o[x.src] || 0) + 1), o), {});
    $('#totals').innerHTML = `<p>${Object.entries(count).map(([n, c]) => `<b>${esc(n)}</b>: ${c}`).join(' &nbsp; ') || 'No stays in this month yet.'}</p>`;
    $('#list').innerHTML = rows.length ? table(['From', 'Guest / note', 'Room', 'Check-in', 'Check-out', 'Amount'], rows.map((x) => [x.src, x.who, x.room, H.fmtDate(x.in), H.fmtDate(x.out), x.amt])) : '';

    $('#room').innerHTML = r.data.map((x) => `<option>${esc(x.number)}</option>`).join('');
    $('#feeds').innerHTML = f.data.map((x) => `<div class="setup-row" style="flex-wrap:wrap">
      <span><b>${esc(x.platform)}</b>, room ${esc(x.room_number)}: ${x.last_error ? '⚠️ ' + esc(x.last_error) : x.last_sync ? 'synced ' + esc(new Date(x.last_sync).toLocaleString('en-IN')) : 'not synced yet'}${x.enabled ? '' : ' (paused)'}</span>
      <button class="btn btn-light btn-xs" data-copy="${x.token}">Copy link to paste in ${esc(x.platform)}</button>
      <button class="btn btn-light btn-xs" data-toggle="${x.id}" data-on="${x.enabled}">${x.enabled ? 'Pause' : 'Resume'}</button>
      <button class="btn btn-light btn-xs" data-del="${x.id}">Remove</button></div>`).join('') || '<p class="muted">No calendars connected yet.</p>';
  }

  const check = ({ error }) => { if (error) H.toast(H.errMsg(error), 'err'); return !error; };
  async function sync() {
    $('#syncNow').disabled = true;
    check(await sb.functions.invoke('ical-sync'));
    $('#syncNow').disabled = false;
    load();
  }
  $('#syncNow').onclick = sync;
  $('#add').onclick = async () => {
    const link = $('#link').value.trim();
    if (!link.startsWith('https://')) return H.toast('Paste the full https calendar link', 'err');
    if (check(await sb.from('channel_feeds').insert({ platform: $('#platform').value, room_number: $('#room').value, import_url: link }))) { $('#link').value = ''; sync(); }
  };
  $('#feeds').onclick = async (ev) => {
    const d = ev.target.dataset;
    if (d.copy) { await navigator.clipboard.writeText(out(d.copy)); return H.toast('Link copied'); }
    if (d.toggle) check(await sb.from('channel_feeds').update({ enabled: d.on !== 'true' }).eq('id', d.toggle));
    else if (d.del && confirm('Remove this calendar? Its dates will open again on your website.')) check(await sb.from('channel_feeds').delete().eq('id', d.del));
    else return;
    load();
  };
  async function live() {
    const today = H.todayIST();
    const [c, a] = await Promise.all([
      sb.from('room_categories').select('id, name').eq('active', true).order('sort_order'),
      sb.rpc('get_availability', { p_check_in: today, p_check_out: H.addDays(today, 1) }),
    ]);
    if (c.error || a.error) { $('#liveAt').textContent = 'Could not update. The figures below may be old.'; return; }
    $('#live').innerHTML = table(['Room type', 'Vacant', 'Full'], c.data.map((x) => {
      const r = a.data.find((y) => y.category_id === x.id) || { available: 0, total_rooms: 0 };
      return [x.name, r.available, r.total_rooms - r.available];
    }));
    $('#liveAt').textContent = 'Updated ' + new Date().toLocaleTimeString('en-IN');
  }
  setInterval(() => { if (!document.hidden) live(); }, 15000);
  live();
  month.onchange = load;
  sb.channel('ota').on('postgres_changes', { event: '*', schema: 'public', table: 'ota_events' }, load)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, load).subscribe();
  load();
})();
