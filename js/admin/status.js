(async function () {
  await Admin.guard('status');
  const { $, $$, esc } = H;
  let rooms = [], cats = [], books = [], blocks = [], assign = null, busy = false;
  const from = $('#from'), nightsEl = $('#nights'), src = $('#src');
  from.value = from.min = H.todayIST();
  src.value = localStorage.getItem('hkvSource') || src.value;
  src.onchange = () => localStorage.setItem('hkvSource', src.value);

  const range = () => {
    const n = Math.min(60, Math.max(1, parseInt(nightsEl.value, 10) || 1));
    return { a: from.value, b: H.addDays(from.value, n), nights: Array.from({ length: n }, (_, i) => H.addDays(from.value, i)) };
  };
  const numbersOf = (b) => String(b.room_numbers || '').split(/[^0-9A-Za-z]+/).filter(Boolean);
  const mates = (r) => rooms.filter((x) => x.unit === r.unit).map((x) => x.number);
  const catName = (id) => (cats.find((c) => c.id === id) || {}).name || 'Set room type';
  const stayBooks = (a, b) => sb.from('bookings').select('*').neq('status', 'cancelled').lt('check_in', b).gt('check_out', a);

  async function load() {
    if (!from.value) return;
    const { a, b } = range();
    const [r, c, k, bk, ota] = await Promise.all([
      sb.from('room_units').select('*').order('number'),
      sb.from('room_categories').select('*').order('sort_order'),
      sb.from('room_blocks').select('*').gte('night', a).lt('night', b),
      stayBooks(a, b),
      sb.from('ota_events').select('*, channel_feeds(platform, room_number)').eq('echo', false).lt('check_in', b).gt('check_out', a),
    ]);
    $('#setupNote').classList.toggle('hidden', !(r.error || k.error));
    const err = r.error || c.error || k.error || bk.error;
    if (err) { $('#floors').innerHTML = `<div class="loader">${esc(H.errMsg(err))}</div>`; return; }
    rooms = r.data; cats = c.data; blocks = k.data; books = bk.data.filter((x) => x.bill_type !== 'food');
    (ota.data || []).forEach((e) => {
      for (let d = e.check_in; d < e.check_out; d = H.addDays(d, 1))
        if (d >= a && d < b) blocks.push({ room_number: e.channel_feeds.room_number, night: d, source: e.channel_feeds.platform, ota: true });
    });
    render();
  }

  function state(r) {
    const nums = mates(r), { nights } = range();
    const bk = books.find((x) => numbersOf(x).some((n) => nums.includes(n)));
    const mine = blocks.filter((x) => nums.includes(x.room_number));
    const full = nights.filter((d) => mine.some((x) => x.night === d) || books.some((x) => x.check_in <= d && x.check_out > d && numbersOf(x).some((n) => nums.includes(n)))).length;
    if (!r.category_id) return { cls: 'none', text: 'Not set up' };
    if (full && full < nights.length) return { cls: 'part', text: `Full ${full} of ${nights.length} nights`, bk, mine };
    if (bk) return { cls: 'booked', text: 'Booked: ' + bk.guest_name, bk, mine };
    if (full) return { cls: 'full', text: 'Full: ' + mine[0].source, mine };
    return { cls: '', text: 'Free', mine };
  }

  // rooms of a booking still waiting for a number (a paired suite counts once)
  const given = (b) => new Set(rooms.filter((r) => numbersOf(b).includes(r.number)).map((r) => r.unit)).size;

  function render() {
    $('#floors').innerHTML = [...new Set(rooms.map((r) => r.number[0]))].map((f) =>
      `<div class="floor"><h3>Floor ${esc(f)}</h3><div class="room-blocks">${rooms.filter((r) => r.number[0] === f).map((r) => {
        const s = state(r);
        return `<button class="rblock ${s.cls}" data-n="${esc(r.number)}" aria-label="Room ${esc(r.number)} ${esc(s.text)}" ${assign && r.category_id !== assign.category_id ? 'disabled' : ''}><b>${esc(r.number)}</b><small>${esc(catName(r.category_id))}</small><small><strong>${esc(s.text)}</strong></small></button>`;
      }).join('')}</div></div>`).join('');

    const waiting = books.filter((b) => b.category_id && given(b) < b.num_rooms);
    $('#waitBox').classList.toggle('hidden', !waiting.length);
    $('#waitBox').innerHTML = '<h2>Bookings without a room number</h2><p class="muted">These already count on the website. Use “Give room” for these guests, so they are not counted twice.</p>' +
      waiting.map((b) => `<div class="setup-row"><span><b>${esc(b.guest_name)}</b>, ${esc(catName(b.category_id))}, ${H.fmtDate(b.check_in)} to ${H.fmtDate(b.check_out)}</span><button class="btn btn-primary btn-xs" data-give="${b.id}">${assign && assign.id === b.id ? 'Cancel' : 'Give room'}</button></div>`).join('');
    $('#hint').textContent = assign ? `Tap a ${catName(assign.category_id)} room for ${assign.guest_name}.` : 'Tap a free room to mark it full. Tap a full room to free it. The website updates from this.';

    const opts = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const warn = cats.filter((c) => c.active).map((c) => {
      const n = new Set(rooms.filter((r) => r.category_id === c.id).map((r) => r.unit)).size;
      return `<div>${n === c.total_rooms ? '✅' : '⚠️'} ${esc(c.name)}: ${n} set here, ${c.total_rooms} on website (change in <a href="rooms.html">Rooms &amp; Prices</a>)</div>`;
    }).join('');
    $('#setupRows').innerHTML = '<p class="muted">For a suite made of two rooms, choose its partner under “Sold with”.</p>' + rooms.map((r) =>
      `<div class="setup-row" data-n="${esc(r.number)}"><b>${esc(r.number)}</b><select data-cat aria-label="Room type">${opts([['', 'Choose type']].concat(cats.map((c) => [c.id, c.name])), r.category_id)}</select><label>Sold with</label><select data-pair aria-label="Sold with">${opts([['', 'Alone']].concat(rooms.filter((x) => x !== r).map((x) => [x.number, x.number])), mates(r).find((n) => n !== r.number))}</select></div>`).join('') + warn;
    if (rooms.some((r) => !r.category_id)) $('#setup').open = true;
  }

  async function run(job, done) {
    if (busy) return; busy = true;
    const { error } = await job();
    busy = false;
    if (error) H.toast(H.errMsg(error), 'err'); else if (done) H.toast(done);
    await load();
  }

  $('#floors').addEventListener('click', async (e) => {
    const btn = e.target.closest('.rblock'); if (!btn || busy) return;
    const r = rooms.find((x) => x.number === btn.dataset.n), s = state(r), nums = mates(r), { a, b, nights } = range();
    const label = 'Room ' + nums.join(' + ');
    if (!r.category_id) { $('#setup').open = true; $('#setup').scrollIntoView(); return H.toast('Choose the room type first', 'err'); }

    if (assign) {
      const bk = assign;
      const { data, error } = await stayBooks(bk.check_in, bk.check_out);
      if (error) return H.toast(H.errMsg(error), 'err');
      if (data.some((x) => x.bill_type !== 'food' && numbersOf(x).some((n) => nums.includes(n)))) return H.toast(label + ' already has a booking in those dates', 'err');
      assign = null;
      return run(() => sb.from('bookings').update({ room_numbers: numbersOf(bk).concat(nums).join(', ') }).eq('id', bk.id), `${label} given to ${bk.guest_name}`);
    }
    if (s.cls === 'booked') {
      if (confirm(`${label} is booked by ${s.bk.guest_name} (${s.bk.invoice_no}). Open this booking to change or cancel it?`)) location.href = 'editor.html?id=' + s.bk.id;
      return;
    }
    if (s.mine.some((x) => x.ota)) return H.toast('This came from a platform calendar. Change or cancel it on that platform.', 'err');
    if (s.cls === 'full') {
      if (!confirm(`Make ${label} free from ${H.fmtDate(a)} to ${H.fmtDate(b)}?`)) return;
      blocks = blocks.filter((x) => !nums.includes(x.room_number)); render();
      return run(() => sb.from('room_blocks').delete().in('room_number', nums).gte('night', a).lt('night', b), label + ' is free');
    }
    const { data: av } = await sb.rpc('get_availability', { p_check_in: a, p_check_out: b });
    const row = (av || []).find((x) => x.category_id === r.category_id);
    if (row && row.available < 1 && !confirm(`The website already shows no ${catName(r.category_id)} free. If this is a website guest, press Cancel and use “Give room”. Mark full anyway?`)) return;
    const rows = nums.flatMap((n) => nights.map((night) => ({ room_number: n, night, source: src.value })));
    blocks = blocks.concat(rows); render();
    run(() => sb.from('room_blocks').upsert(rows, { onConflict: 'room_number,night', ignoreDuplicates: true }), label + ' marked full');
  });

  $('#waitBox').addEventListener('click', (e) => {
    const id = e.target.dataset.give; if (!id) return;
    assign = assign && assign.id === id ? null : books.find((x) => x.id === id);
    render();
    if (assign) $('#floors').scrollIntoView({ behavior: 'smooth' });
  });

  $('#saveSetup').onclick = () => {
    const rows = $$('#setupRows [data-n]').map((el) => ({ number: el.dataset.n, category_id: +el.querySelector('[data-cat]').value || null, pair: el.querySelector('[data-pair]').value, unit: el.dataset.n }));
    for (const r of rows.filter((x) => x.pair)) {
      const p = rows.find((x) => x.number === r.pair);
      if ((p.pair && p.pair !== r.number) || (p.category_id && r.category_id && p.category_id !== r.category_id)) return H.toast(`Check rooms ${r.number} and ${p.number}: they need the same type and one partner each`, 'err');
      p.category_id = p.category_id || r.category_id; r.category_id = r.category_id || p.category_id;
      p.unit = r.unit = [r.number, p.number].sort()[0];
    }
    run(() => sb.from('room_units').upsert(rows.map(({ pair, ...x }) => x)), 'Room setup saved');
  };

  [from, nightsEl].forEach((el) => el.addEventListener('change', () => { assign = null; load(); }));
  $('#refresh').onclick = load;
  setInterval(() => { if (!document.hidden && !busy && !assign && !$('#setup').open) load(); }, 60000);
  load();
})();
