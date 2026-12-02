(async function () {
  const s = await applySiteSettings();
  const { $, $$, esc, inr, num } = H;
  const cart = {};          // key -> { id, name, price, qty }
  let groups = [], activeCat = 'all', orderType = 'room';

  groups = await Menu.load();
  const key = (it) => (it.id != null ? 'i' + it.id : 'n' + it.name);
  const byKey = {};
  groups.forEach((g) => g.items.forEach((it) => { byKey[key(it)] = it; }));
  const canOrderOnline = Menu.fromDb;   // prices are checked on the server, so the menu must come from the database

  // ---- menu list ----
  function renderTabs() {
    $('#fTabs').innerHTML = [['all', 'All']].concat(groups.map((g) => [g.name, g.icon + ' ' + g.name]))
      .map(([v, l]) => `<button type="button" class="food-tab ${v === activeCat ? 'active' : ''}" data-c="${esc(v)}">${esc(l)}</button>`).join('');
  }
  function renderList() {
    const q = $('#fSearch').value.trim().toLowerCase();
    const html = groups.filter((g) => activeCat === 'all' || g.name === activeCat).map((g) => {
      const items = g.items.filter((it) => !q || (it.name + ' ' + it.note + ' ' + g.name).toLowerCase().includes(q));
      if (!items.length) return '';
      return `<div class="food-cat"><h3>${g.icon} ${esc(g.name)}</h3>${items.map((it) => {
        const k = key(it), c = cart[k];
        return `<div class="food-item"><div class="fi-name">${esc(it.name)}${it.note ? `<small>${esc(it.note)}</small>` : ''}</div>
          <div class="fi-price">${H.inr0(it.price)}</div>
          ${c ? `<div class="qty"><button type="button" data-d="-1" data-k="${esc(k)}">−</button><span>${c.qty}</span><button type="button" data-d="1" data-k="${esc(k)}">+</button></div>`
              : `<button type="button" class="add-btn" data-d="1" data-k="${esc(k)}">Add</button>`}</div>`;
      }).join('')}</div>`;
    }).join('');
    $('#fList').innerHTML = html || '<div class="loader">No dishes found.</div>';
  }
  $('#fTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; activeCat = b.dataset.c; renderTabs(); renderList(); });
  $('#fSearch').addEventListener('input', renderList);

  function change(k, d) {
    const it = byKey[k]; if (!it) return;
    const c = cart[k] || (cart[k] = { id: it.id, name: it.name, price: it.price, qty: 0 });
    c.qty = Math.min(20, c.qty + d);
    if (c.qty <= 0) delete cart[k];
    renderList(); renderCart();
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) change(b.dataset.k, +b.dataset.d); });

  // ---- cart ----
  function totals() {
    const lines = Object.values(cart);
    const sub = H.round2(lines.reduce((a, l) => a + l.price * l.qty, 0));
    const gstp = s.food_gst_enabled ? num(s.food_gst_percent) : 0;
    const gst = H.round2(sub * gstp / 100);
    return { lines, sub, gstp, gst, total: H.round2(sub + gst) };
  }
  function renderCart() {
    const t = totals();
    if (!t.lines.length) { $('#cart').innerHTML = '<p class="muted">No items yet. Tap <b>Add</b> on any dish.</p>'; return; }
    $('#cart').innerHTML = t.lines.map((l) => `<div class="sum-row"><span>${esc(l.name)} × ${l.qty}</span><b>${inr(l.price * l.qty)}</b></div>`).join('') +
      (t.gst ? `<div class="sum-row"><span>Sub total</span><b>${inr(t.sub)}</b></div><div class="sum-row"><span>GST (${t.gstp}%)</span><b>${inr(t.gst)}</b></div>` : '') +
      `<div class="sum-row sum-total"><span>Total</span><span>${inr(t.total)}</span></div>`;
  }

  // ---- order type ----
  $('#typeOpts').addEventListener('click', (e) => {
    const o = e.target.closest('.type-opt'); if (!o) return;
    orderType = o.dataset.v;
    $$('.type-opt').forEach((x) => x.classList.toggle('active', x === o));
    $('#roomWrap').classList.toggle('hidden', orderType === 'takeaway');
    $('#roomLbl').textContent = orderType === 'room' ? 'Room number *' : 'Table number (optional)';
  });

  function validate() {
    const err = $('#formError');
    const show = (m) => { err.textContent = m; err.classList.remove('hidden'); err.scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; };
    err.classList.add('hidden');
    if (!Object.keys(cart).length) return show('Please add at least one dish.');
    if ($('#name').value.trim().length < 2) return show('Please enter your name.');
    if (H.digits($('#phone').value).length < 10) return show('Please enter a valid 10-digit mobile number.');
    if (orderType === 'room' && !$('#room').value.trim()) return show('Please enter your room number for room service.');
    return true;
  }

  $('#foodForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate()) return;
    if (!canOrderOnline) return $('#formError').classList.remove('hidden'), ($('#formError').textContent = 'Online ordering is not switched on yet. Please use "Order on WhatsApp instead".');
    const btn = $('#orderBtn'); btn.disabled = true; btn.textContent = 'Placing order…';
    const { data, error } = await sb.rpc('create_food_order', {
      p_items: Object.values(cart).map((l) => ({ id: l.id, qty: l.qty })),
      p_name: $('#name').value.trim(), p_phone: $('#phone').value.trim(),
      p_order_type: orderType, p_room: orderType === 'takeaway' ? '' : $('#room').value.trim(), p_notes: $('#notes').value.trim(),
    });
    if (error) {
      btn.disabled = false; btn.textContent = 'Place Order';
      const m = $('#formError'); m.textContent = H.errMsg(error); m.classList.remove('hidden'); m.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    location.href = `invoice.html?t=${encodeURIComponent(data.token)}&new=1`;
  });

  $('#waBtn').addEventListener('click', () => {
    if (!validate()) return;
    const t = totals();
    const typeLbl = { room: 'Room service', dinein: 'Dine-in', takeaway: 'Takeaway' }[orderType];
    const text = `Hello ${s.hotel_name}, I want to order food.\nName: ${$('#name').value.trim()}\nPhone: ${$('#phone').value.trim()}\nOrder type: ${typeLbl}` +
      (orderType !== 'takeaway' && $('#room').value.trim() ? `\n${orderType === 'room' ? 'Room' : 'Table'}: ${$('#room').value.trim()}` : '') +
      `\n\n${t.lines.map((l) => `${l.name} x ${l.qty} = ${H.inr0(l.price * l.qty)}`).join('\n')}\n\nTotal: ${H.inr0(t.total)}` +
      ($('#notes').value.trim() ? `\nNote: ${$('#notes').value.trim()}` : '');
    window.open(H.waLink(s.whatsapp_number, text), '_blank', 'noopener');
  });

  renderTabs(); renderList(); renderCart();
})();
