(async function () {
  const s = await applySiteSettings();
  const { $, esc, inr, num } = H;
  const ci = $('#ci'), co = $('#co'), roomsEl = $('#rooms'), guestsEl = $('#guests'), mattEl = $('#mattress');
  let cats = [], avail = {}, selected = null, coupon = null;   // coupon = { code, percent } once applied

  const today = H.todayIST();
  ci.min = today;
  ci.value = H.qs('ci') && H.qs('ci') >= today ? H.qs('ci') : today;
  co.value = H.qs('co') && H.qs('co') > ci.value ? H.qs('co') : H.addDays(ci.value, 1);
  co.min = H.addDays(ci.value, 1);
  if (H.qs('g')) guestsEl.value = Math.max(1, parseInt(H.qs('g'), 10) || 1);

  // ---- coupon ----
  const couponEl = $('#coupon'), couponMsg = $('#couponMsg');
  function applyCoupon(silent) {
    const code = couponEl.value.trim();
    couponMsg.style.color = '';
    if (!code) { coupon = null; couponMsg.textContent = ''; update(); return; }
    const r = H.coupon(s, code);
    if (r.ok) {
      coupon = { code: r.code, percent: r.percent };
      couponEl.value = r.code;
      couponMsg.style.color = 'var(--ok)';
      couponMsg.textContent = `✓ Coupon ${r.code} applied — ${r.percent}% off`;
    } else {
      coupon = null;
      couponMsg.style.color = 'var(--bad)';
      couponMsg.textContent = 'This coupon code is not valid.';
      if (!silent) H.toast('Invalid coupon code', 'err');
    }
    update();
  }
  $('#couponBtn').addEventListener('click', () => applyCoupon(false));
  couponEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(false); } });
  couponEl.addEventListener('input', () => { if (coupon) { coupon = null; couponMsg.textContent = ''; update(); } });
  if (H.qs('coupon')) couponEl.value = H.qs('coupon');

  if (!H.configured) { $('#catOptions').innerHTML = '<div class="loader">Database not connected.</div>'; return; }

  const { data, error } = await sb.from('room_categories').select('*').eq('active', true).order('sort_order');
  if (error) { $('#catOptions').innerHTML = `<div class="loader">${esc(H.errMsg(error))}</div>`; return; }
  cats = data;
  const wanted = H.qs('cat');
  selected = cats.find((c) => c.slug === wanted) || null;

  async function loadAvailability() {
    if (!ci.value || !co.value || co.value <= ci.value) { avail = {}; renderCats(); return; }
    const { data, error } = await sb.rpc('get_availability', { p_check_in: ci.value, p_check_out: co.value });
    avail = {};
    if (!error) data.forEach((r) => { avail[r.category_id] = r.available; });
    renderCats();
  }

  function renderCats() {
    $('#catOptions').innerHTML = cats.map((c) => {
      const a = avail[c.id];
      const badge = a == null ? '' : a <= 0 ? '<span class="avail no">Sold out</span>'
        : a <= 2 ? `<span class="avail low">Only ${a} left</span>` : `<span class="avail ok">${a} available</span>`;
      return `<div class="cat-opt ${selected && selected.id === c.id ? 'active' : ''} ${a === 0 ? 'soldout' : ''}" data-id="${c.id}">
        ${badge}<b>${esc(c.name)}</b><div class="t">${esc(c.room_type)} · up to ${c.max_guests} guests</div>
        <div class="p">${H.inr0(c.price_per_night)} <span class="muted" style="font-weight:400;font-size:12px">/ night</span></div></div>`;
    }).join('');
    H.$$('.cat-opt').forEach((el) => el.addEventListener('click', () => {
      const c = cats.find((x) => x.id === +el.dataset.id);
      if (avail[c.id] === 0) { H.toast('This category is sold out for the selected dates', 'err'); return; }
      selected = c;
      autoRooms();
      renderCats();
    }));
    update();
  }

  function autoRooms() {
    if (!selected) return;
    const need = Math.ceil(num(guestsEl.value) / selected.max_guests) || 1;
    if (num(roomsEl.value) < need) roomsEl.value = need;
  }

  function calc() {
    const nights = H.nights(ci.value, co.value);
    if (!selected || nights <= 0) return null;
    const rooms = Math.max(1, parseInt(roomsEl.value, 10) || 1);
    const matt = Math.max(0, parseInt(mattEl.value, 10) || 0);
    const roomAmt = num(selected.price_per_night) * rooms * nights;
    const mattAmt = num(s.extra_mattress_price) * matt * nights;
    const sub = roomAmt + mattAmt;
    const disc = coupon ? H.round2(sub * coupon.percent / 100) : 0;
    const gstp = s.gst_enabled ? num(s.gst_percent) : 0;
    const gst = H.round2((sub - disc) * gstp / 100);
    return { nights, rooms, matt, roomAmt, mattAmt, sub, disc, gstp, gst, total: H.round2(sub - disc + gst) };
  }

  function update() {
    const r = calc();
    const cap = selected ? selected.max_guests * (parseInt(roomsEl.value, 10) || 1) + (parseInt(mattEl.value, 10) || 0) : 0;
    $('#capacityHint').textContent = selected ? `Capacity: up to ${cap} guests (${selected.max_guests} per room + 1 per extra mattress). Max 2 extra mattresses per room.` : '';
    if (!r) { $('#summary').innerHTML = '<p class="muted">Select dates and a room category.</p>'; return; }
    $('#summary').innerHTML = `
      <div class="sum-row"><span>Room</span><b>${esc(selected.name)} <span class="muted" style="font-weight:400">(${esc(selected.room_type)})</span></b></div>
      <div class="sum-row"><span>Check-in</span><b>${H.fmtDate(ci.value)}, ${esc(s.check_in_time)}</b></div>
      <div class="sum-row"><span>Check-out</span><b>${H.fmtDate(co.value)}, ${esc(s.check_out_time)}</b></div>
      <div class="sum-row"><span>Nights</span><b>${r.nights}</b></div>
      <div class="sum-row"><span>${r.rooms} room${r.rooms > 1 ? 's' : ''} × ${r.nights} night${r.nights > 1 ? 's' : ''} × ${H.inr0(selected.price_per_night)}</span><b>${inr(r.roomAmt)}</b></div>
      ${r.matt ? `<div class="sum-row"><span>Extra mattress × ${r.matt}</span><b>${r.mattAmt ? inr(r.mattAmt) : 'Included'}</b></div>` : ''}
      ${r.disc ? `<div class="sum-row"><span>Sub total</span><b>${inr(r.sub)}</b></div><div class="sum-row" style="color:var(--ok)"><span>Coupon ${esc(coupon.code)} (${coupon.percent}% off)</span><b>– ${inr(r.disc)}</b></div>` : ''}
      ${r.gst ? `<div class="sum-row"><span>GST (${r.gstp}%)</span><b>${inr(r.gst)}</b></div>` : ''}
      <div class="sum-row sum-total"><span>Total</span><span>${inr(r.total)}</span></div>`;
  }

  ci.addEventListener('change', () => {
    co.min = H.addDays(ci.value, 1);
    if (!co.value || co.value <= ci.value) co.value = H.addDays(ci.value, 1);
    loadAvailability();
  });
  co.addEventListener('change', loadAvailability);
  guestsEl.addEventListener('input', () => { autoRooms(); update(); });
  [roomsEl, mattEl].forEach((el) => el.addEventListener('input', update));

  $('#bookForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#formError');
    const show = (m) => { err.textContent = m; err.classList.remove('hidden'); err.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    err.classList.add('hidden');
    if (!selected) return show('Please select a room category.');
    if (H.nights(ci.value, co.value) <= 0) return show('Check-out date must be after check-in date.');
    if ($('#name').value.trim().length < 2) return show('Please enter your full name.');
    if (H.digits($('#phone').value).length < 10) return show('Please enter a valid 10-digit mobile number.');
    {
      const rooms = parseInt(roomsEl.value, 10) || 1, guests = parseInt(guestsEl.value, 10) || 1, matt = parseInt(mattEl.value, 10) || 0;
      if (matt > rooms * 2) return show('Maximum 2 extra mattresses per room.');
      const cap = selected.max_guests * rooms + matt;
      if (guests > cap) return show(`${selected.name} allows up to ${selected.max_guests} guests per room. For ${guests} guests please add more rooms or extra mattresses (capacity now ${cap}).`);
    }
    if (couponEl.value.trim() && !coupon) { applyCoupon(true); if (!coupon) return show('The coupon code is not valid. Remove it or enter the correct code.'); }
    if (!$('#agree').checked) return show('Please accept the hotel terms to continue.');

    const btn = $('#submitBtn');
    btn.disabled = true; btn.textContent = 'Booking…';
    const { data, error } = await sb.rpc('create_booking', {
      p_category_id: selected.id, p_check_in: ci.value, p_check_out: co.value,
      p_num_rooms: parseInt(roomsEl.value, 10) || 1, p_num_guests: parseInt(guestsEl.value, 10) || 1,
      p_extra_mattress: parseInt(mattEl.value, 10) || 0,
      p_name: $('#name').value.trim(), p_phone: $('#phone').value.trim(), p_email: $('#email').value.trim(),
      p_address: $('#address').value.trim(), p_requests: $('#requests').value.trim(),
      p_coupon: coupon ? coupon.code : '',
    });
    if (error) {
      btn.disabled = false; btn.textContent = 'Confirm Booking';
      loadAvailability();
      return show(H.errMsg(error));
    }
    if (!(window.Notify && Notify.enabled())) console.warn('EmailJS is OFF: fill EMAILJS_PUBLIC_KEY / SERVICE_ID / TEMPLATE_ID in js/config.js');
    if (window.Notify && Notify.enabled()) {
      btn.textContent = 'Sending confirmation…';
      const r = calc();
      try {
        await Notify.bookingEmails({
          invoice_no: data.invoice_no, token: data.token, total: data.total,
          guest_name: $('#name').value.trim(), guest_phone: $('#phone').value.trim(), guest_email: $('#email').value.trim(),
          room: `${selected.name} (${selected.room_type})`, rooms: r.rooms, guests: parseInt(guestsEl.value, 10) || 1, mattress: r.matt,
          check_in: ci.value, check_out: co.value, nights: r.nights, requests: $('#requests').value.trim(),
          coupon: coupon ? coupon.code : '', discount: r.disc,
        }, s);
      } catch (e) { console.warn('Email not sent', e); }
    }
    location.href = `invoice?t=${encodeURIComponent(data.token)}&new=1`;
  });

  setInterval(() => { if (!document.hidden) loadAvailability(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAvailability(); });

  autoRooms();
  if (couponEl.value) applyCoupon(true);
  loadAvailability();
})();
