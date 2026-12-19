(async function () {
  await Admin.guard(H.qs('type') === 'food' ? 'foodbill' : 'editor');
  const { $, $$, esc, inr, num, round2 } = H;
  const s = await H.getSettings();
  const editId = H.qs('id'), copyId = H.qs('copy');
  let isFood = H.qs('type') === 'food';   // food bill = separate invoice series, no room / stay details
  let current = null;        // saved booking row (when editing)
  let items = [];

  const TEXT = ['invoice_no', 'invoice_date', 'source', 'status', 'guest_name', 'guest_phone', 'guest_email', 'guest_gstin', 'guest_address',
    'room_label', 'room_numbers', 'check_in', 'check_in_time', 'check_out', 'check_out_time', 'payment_mode', 'payment_status',
    'notes', 'internal_notes', 'special_requests'];
  const NUMS = ['num_rooms', 'num_guests', 'extra_mattress', 'nights', 'discount', 'advance_paid', 'gst_percent'];

  const { data: cats } = await sb.from('room_categories').select('*').order('sort_order');
  $('#category_id').innerHTML = '<option value="">— None / custom —</option>' +
    (cats || []).map((c) => `<option value="${c.id}">${esc(c.name)} — ${esc(c.room_type)} (${H.inr0(c.price_per_night)}/night)</option>`).join('');
  const catOf = () => (cats || []).find((c) => c.id === +$('#category_id').value) || null;

  const autoNo = () => isFood ? (s.food_invoice_prefix || 'HKV/FOOD/') + (s.next_food_invoice_no || 1) : (s.invoice_prefix || '') + (s.next_invoice_no || '');
  // ---------- food bill / stay bill layout ----------
  function applyMode() {
    $('#stayBlock').classList.toggle('hidden', isFood);
    $('#foodBlock').classList.toggle('hidden', !isFood);
    $('#autoItems').classList.toggle('hidden', isFood);
    $('#guest_name').required = !isFood;
    $('#guest_name').placeholder = isFood ? 'Optional (blank = Walk-in Customer)' : '';
    $('#status').innerHTML = isFood
      ? Object.entries(Admin.statusLabelFood).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')
      : Object.entries(Admin.statusLabel).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    if (!editId && !copyId) $('#pageTitle').textContent = isFood ? 'New Food Bill' : 'New Offline Booking';
    $('#invoice_no').placeholder = 'Auto: ' + autoNo();
  }

  // ---------- load ----------
  function fill(b) {
    TEXT.forEach((k) => { if ($('#' + k)) $('#' + k).value = b[k] ?? ''; });
    NUMS.forEach((k) => { if ($('#' + k)) $('#' + k).value = b[k] ?? 0; });
    $('#category_id').value = b.category_id || '';
    $('#gst_on').checked = num(b.gst_percent) > 0;
    if (!num(b.gst_percent)) $('#gst_percent').value = (isFood ? s.food_gst_percent : s.gst_percent) || 5;
    $('#order_type').value = b.order_type || 'Dine-in';
    $('#food_table').value = isFood ? (b.room_numbers || '') : '';
    const hasCustomTerms = b.terms != null && String(b.terms).trim() !== '';
    $('#use_default_terms').checked = !hasCustomTerms;
    $('#terms').value = hasCustomTerms ? b.terms : (s.terms || '');
    items = (b.line_items || []).map((it) => ({ description: it.description || '', rate: num(it.rate), qty: num(it.qty) }));
  }

  if (editId || copyId) {
    const { data, error } = await sb.from('bookings').select('*').eq('id', editId || copyId).single();
    if (error) { H.toast('Booking not found', 'err'); return; }
    isFood = data.bill_type === 'food';
    applyMode();
    fill(data);
    if (editId) {
      current = data;
      $('#pageTitle').textContent = 'Edit ' + data.invoice_no;
    } else {
      $('#invoice_no').value = ''; $('#invoice_date').value = H.todayIST(); $('#source').value = 'offline'; $('#status').value = 'confirmed';
      $('#advance_paid').value = 0; $('#payment_status').value = 'unpaid';
      $('#pageTitle').textContent = 'New booking (copy of ' + data.invoice_no + ')';
    }
  } else {
    applyMode();
    fill({
      invoice_date: H.todayIST(), source: 'offline', status: isFood ? 'checked_out' : 'confirmed', check_in_time: isFood ? '' : s.check_in_time, check_out_time: isFood ? '' : s.check_out_time,
      num_rooms: isFood ? 0 : 1, num_guests: isFood ? 0 : 1, extra_mattress: 0, nights: 0, discount: 0, advance_paid: 0, payment_status: 'unpaid',
      gst_percent: isFood ? (s.food_gst_enabled ? s.food_gst_percent : 0) : (s.gst_enabled ? s.gst_percent : 0), line_items: [],
    });
    items = [{ description: '', rate: 0, qty: 1 }];
  }
  $('#invoice_no').placeholder = 'Auto: ' + autoNo();

  // ---------- items ----------
  function renderItems() {
    $('#items').innerHTML = items.map((it, i) => `<tr data-i="${i}">
      <td><input data-f="description" value="${esc(it.description)}" placeholder="Room charges, food, laundry…"></td>
      <td><input data-f="rate" type="number" step="0.01" value="${it.rate}"></td>
      <td><input data-f="qty" type="number" step="0.5" value="${it.qty}"></td>
      <td class="amt">${H.money(num(it.rate) * num(it.qty))}</td>
      <td><button type="button" class="btn btn-danger btn-xs" data-del="${i}" title="Remove">✕</button></td></tr>`).join('');
  }
  $('#items').addEventListener('input', (e) => {
    const tr = e.target.closest('tr'), f = e.target.dataset.f; if (!f) return;
    const it = items[+tr.dataset.i];
    it[f] = f === 'description' ? e.target.value : num(e.target.value);
    tr.querySelector('.amt').textContent = H.money(num(it.rate) * num(it.qty));
    refresh(true);
  });
  $('#items').addEventListener('click', (e) => {
    if (e.target.dataset.del == null) return;
    items.splice(+e.target.dataset.del, 1); renderItems(); refresh(true);
  });
  $('#addItem').onclick = () => { items.push({ description: '', rate: 0, qty: num($('#nights').value) || 1 }); renderItems(); refresh(); };

  function autoItems() {
    const c = catOf(), n = num($('#nights').value) || 1, r = num($('#num_rooms').value) || 1, m = num($('#extra_mattress').value);
    if (!c) { H.toast('Select a room category first (or type the line yourself)', 'err'); return; }
    const out = [{ description: `${c.name} (${c.room_type}) × ${r} ${r > 1 ? 'Rooms' : 'Room'}`, rate: num(c.price_per_night) * r, qty: n }];
    if (m > 0) out.push({ description: `Extra Mattress × ${m}`, rate: num(s.extra_mattress_price) * m, qty: n });
    const others = items.filter((it) => it.description && !/^(.+\(.+\) × \d+ Rooms?|Extra Mattress × \d+)$/.test(it.description));
    items = out.concat(others);
    renderItems(); refresh(true);
  }
  $('#autoItems').onclick = autoItems;

  // ---------- add dishes from the food menu (offline rates) ----------
  let menuGroups = [];
  const mpRender = () => {
    const q = $('#mpQ').value.trim().toLowerCase(), cat = $('#mpCat').value;
    $('#mpList').innerHTML = menuGroups.filter((g) => !cat || g.name === cat).map((g) => {
      const list = g.items.filter((it) => !q || (it.name + ' ' + g.name).toLowerCase().includes(q));
      return list.length ? `<div class="mp-cat">${g.icon} ${esc(g.name)}</div>` + list.map((it) =>
        `<button type="button" class="mp-item" data-n="${esc(it.name)}" data-p="${it.price}"><span>${esc(it.name)}</span><b>${H.inr0(it.price)}</b></button>`).join('') : '';
    }).join('') || '<div class="muted" style="padding:8px">No dishes found.</div>';
  };
  $('#menuBtn').onclick = async () => {
    const box = $('#menuPicker');
    box.classList.toggle('hidden');
    if (box.classList.contains('hidden') || menuGroups.length) return;
    menuGroups = await Menu.load();
    $('#mpCat').innerHTML = '<option value="">All categories</option>' + menuGroups.map((g) => `<option value="${esc(g.name)}">${esc(g.name)}</option>`).join('');
    mpRender();
  };
  $('#mpQ').addEventListener('input', mpRender);
  $('#mpCat').addEventListener('change', mpRender);
  $('#mpList').addEventListener('click', (e) => {
    const b = e.target.closest('.mp-item'); if (!b) return;
    const name = b.dataset.n, price = +b.dataset.p;
    const same = items.find((it) => it.description === name && num(it.rate) === price);
    if (same) same.qty = num(same.qty) + 1;
    else {
      const blank = items.findIndex((it) => !it.description.trim() && !num(it.rate));
      const row = { description: name, rate: price, qty: 1 };
      if (blank >= 0) items[blank] = row; else items.push(row);
    }
    renderItems(); refresh(true);
    H.toast('Added ' + name);
  });

  // ---------- calc & preview ----------
  function totals() {
    const sub = round2(items.reduce((a, it) => a + num(it.rate) * num(it.qty), 0));
    const disc = Math.min(num($('#discount').value), sub);
    const gstp = $('#gst_on').checked ? num($('#gst_percent').value) : 0;
    const taxable = Math.max(sub - disc, 0);
    const gst = round2(taxable * gstp / 100);
    return { sub, disc, gstp, gst, total: round2(taxable + gst) };
  }

  function collect() {
    const t = totals();
    const b = {};
    TEXT.forEach((k) => { b[k] = $('#' + k).value.trim(); });
    ['num_rooms', 'num_guests', 'extra_mattress', 'nights'].forEach((k) => { b[k] = Math.max(0, parseInt($('#' + k).value, 10) || 0); });
    b.category_id = $('#category_id').value ? +$('#category_id').value : null;
    b.check_in = b.check_in || null; b.check_out = b.check_out || null;
    b.invoice_date = b.invoice_date || H.todayIST();
    b.line_items = items.filter((it) => it.description.trim() || num(it.rate)).map((it) => ({
      description: it.description.trim(), rate: round2(it.rate), qty: num(it.qty), amount: round2(num(it.rate) * num(it.qty)) }));
    b.subtotal = t.sub; b.discount = t.disc; b.gst_percent = t.gstp; b.gst_amount = t.gst; b.total = t.total;
    b.advance_paid = round2(num($('#advance_paid').value));
    if (isFood) {   // separate food bill: no room / stay details (these keys are only sent for food, so the stay bills keep working on an older database)
      b.bill_type = 'food'; b.order_type = $('#order_type').value;
      b.room_numbers = $('#food_table').value.trim();
      b.num_rooms = 0; b.num_guests = 0; b.extra_mattress = 0; b.nights = 0; b.category_id = null; b.room_label = '';
      b.check_in = null; b.check_out = null; b.check_in_time = ''; b.check_out_time = '';
    }
    b.terms = $('#use_default_terms').checked ? null : $('#terms').value;
    return b;
  }

  function autoPayStatus() {
    const t = totals().total, adv = num($('#advance_paid').value);
    $('#payment_status').value = adv <= 0 ? 'unpaid' : adv >= t ? 'paid' : 'partial';
  }

  function refresh(amountsChanged) {
    if (amountsChanged) autoPayStatus();
    const t = totals(), adv = num($('#advance_paid').value);
    $('#totals').innerHTML = `
      <div class="sum-row"><span>Sub total</span><b>${inr(t.sub)}</b></div>
      ${t.disc ? `<div class="sum-row"><span>Discount</span><b>– ${inr(t.disc)}</b></div>` : ''}
      ${t.gst ? `<div class="sum-row"><span>GST ${t.gstp}% (CGST ${t.gstp / 2}% + SGST ${t.gstp / 2}%)</span><b>${inr(t.gst)}</b></div>` : ''}
      <div class="sum-row"><span><b>Grand total</b></span><b style="color:var(--maroon)">${inr(t.total)}</b></div>
      <div class="sum-row"><span>Balance due</span><b style="color:var(--bad)">${inr(Math.max(t.total - adv, 0))}</b></div>`;
    $('#terms').disabled = $('#use_default_terms').checked;
    const b = collect();
    b.invoice_no = b.invoice_no || (current ? current.invoice_no : $('#invoice_no').placeholder.replace('Auto: ', ''));
    $('#preview').innerHTML = Invoice.render(b, s);
    scalePreview();
  }

  function scalePreview() {
    const box = $('#previewBox'), inner = $('#preview');
    const k = Math.min(1, (box.clientWidth - 28) / 794);
    inner.style.transform = `scale(${k})`;
    box.style.height = (inner.scrollHeight * k + 28) + 'px';
  }
  window.addEventListener('resize', scalePreview);

  // dates → nights; category → label; availability warning
  function onDates() {
    const n = H.nights($('#check_in').value, $('#check_out').value);
    if (n > 0) $('#nights').value = n;
    checkAvail();
  }
  async function checkAvail() {
    const c = catOf(), ci = $('#check_in').value, co = $('#check_out').value, w = $('#availWarn');
    w.classList.add('hidden');
    if (!c || !ci || !co || co <= ci || $('#status').value === 'cancelled') return;
    const { data } = await sb.rpc('get_availability', { p_check_in: ci, p_check_out: co, p_exclude: current ? current.id : null });
    const row = (data || []).find((r) => r.category_id === c.id);
    if (row && num($('#num_rooms').value) > row.available) {
      w.textContent = `⚠️ Only ${row.available} of ${row.total_rooms} ${c.name} rooms free for these dates. You can still save (overbooking).`;
      w.classList.remove('hidden');
    }
  }
  $('#check_in').addEventListener('change', () => { if ($('#check_out').value <= $('#check_in').value) $('#check_out').value = H.addDays($('#check_in').value, 1); onDates(); refresh(); });
  $('#check_out').addEventListener('change', () => { onDates(); refresh(); });
  $('#category_id').addEventListener('change', () => {
    const c = catOf();
    if (c) $('#room_label').value = `${c.name} (${c.room_type})`;
    checkAvail(); refresh();
  });
  $('#num_rooms').addEventListener('input', checkAvail);
  $('#advance_paid').addEventListener('input', () => refresh(true));
  ['#discount', '#gst_percent', '#gst_on'].forEach((sel) => $(sel).addEventListener('input', () => refresh(true)));
  $('#use_default_terms').addEventListener('change', () => { if (!$('#use_default_terms').checked && !$('#terms').value.trim()) $('#terms').value = s.terms || ''; refresh(); });
  $('#ed').addEventListener('input', (e) => { if (!e.target.closest('#items') && !['advance_paid', 'discount', 'gst_percent', 'gst_on'].includes(e.target.id)) refresh(); });
  $('#ed').addEventListener('change', (e) => { if (e.target.id === 'payment_status' || e.target.id === 'status') refresh(); });

  // ---------- save ----------
  async function save() {
    const b = collect();
    if (isFood && !b.guest_name) b.guest_name = 'Walk-in Customer';
    if (!b.guest_name) { H.toast('Guest name is required', 'err'); $('#guest_name').focus(); return null; }
    if (b.check_in && b.check_out && b.check_out <= b.check_in) { H.toast('Check-out must be after check-in', 'err'); return null; }
    if (!b.line_items.length && !confirm('No charges added. Save anyway?')) return null;
    if (!b.invoice_no) { if (current) b.invoice_no = current.invoice_no; else delete b.invoice_no; }
    $('#saveBtn').disabled = true;
    const q = current ? sb.from('bookings').update(b).eq('id', current.id) : sb.from('bookings').insert(b);
    const { data, error } = await q.select().single();
    $('#saveBtn').disabled = false;
    if (error) {
      H.toast(/duplicate key|unique/i.test(error.message) ? 'This invoice number is already used'
        : isFood && /bill_type|order_type|column/i.test(error.message) ? 'Food billing is not set up yet: run supabase/food-menu.sql once in Supabase SQL Editor.' : H.errMsg(error), 'err');
      return null;
    }
    current = data;
    $('#invoice_no').value = data.invoice_no;
    $('#pageTitle').textContent = 'Edit ' + data.invoice_no;
    history.replaceState(null, '', 'editor.html?id=' + data.id);
    H.clearSettingsCache();
    showSavedActions();
    H.toast('Saved ' + data.invoice_no);
    refresh();
    return data;
  }

  function showSavedActions() {
    if (!current) return;
    $('#delBtn').classList.remove('hidden');
    $('#copyBtn').classList.remove('hidden'); $('#copyBtn').href = 'editor.html?copy=' + current.id;
    if (current.guest_phone) { $('#waBtn').classList.remove('hidden'); $('#waBtn').href = Admin.waToGuest(current, s); }
    else $('#waBtn').classList.add('hidden');
  }

  $('#ed').addEventListener('submit', (e) => { e.preventDefault(); save(); });
  $('#saveDlBtn').onclick = async () => { const b = await save(); if (b) Invoice.downloadFromData(b, s); };
  $('#printBtn').onclick = () => { const b = collect(); b.invoice_no = b.invoice_no || (current && current.invoice_no) || ''; Invoice.printData(b, s); };
  $('#delBtn').onclick = async () => {
    if (!current) return;
    const typed = prompt(`DELETE ${current.invoice_no} (${current.guest_name}) permanently? This cannot be undone.\nTip: set status to "Cancelled" instead to keep a record.\n\nType DELETE to confirm:`);
    if (typed === null) return;
    if (typed.trim() !== 'DELETE') return H.toast('Not deleted — you must type DELETE exactly.', 'err');
    const { error } = await sb.from('bookings').delete().eq('id', current.id);
    if (error) return H.toast(H.errMsg(error), 'err');
    location.href = 'index.html';
  };

  renderItems();
  showSavedActions();
  refresh();
  checkAvail();
})();
