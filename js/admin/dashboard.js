(async function () {
  await Admin.guard('dashboard');
  const { $, $$, esc, inr, inr0, num } = H;
  let settings = await H.getSettings();
  let bookings = [], cats = [];

  async function load() {
    const [bRes, cRes] = await Promise.all([
      sb.from('bookings').select('*').order('created_at', { ascending: false }).range(0, 1999),
      sb.from('room_categories').select('*').order('sort_order'),
    ]);
    if (bRes.error) { H.toast(H.errMsg(bRes.error), 'err'); return; }
    bookings = bRes.data; cats = cRes.data || [];
    detectNew();
    renderStats(); renderOcc(); renderRows();
  }

  // ---------- new booking alerts (live + every 60s) ----------
  let knownIds = null;
  function detectNew() {
    const ids = new Set(bookings.map((b) => b.id));
    if (knownIds) {
      const fresh = bookings.filter((b) => !knownIds.has(b.id) && b.source === 'online');
      if (fresh.length) notifyNew(fresh);
    }
    knownIds = ids;
  }
  function beep() {
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.28, 0.56].forEach((t) => {
        const o = a.createOscillator(), g = a.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(a.destination);
        g.gain.setValueAtTime(0.25, a.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + t + 0.22);
        o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.25);
      });
    } catch (e) { /* sound blocked until first click */ }
  }
  let unseen = 0;
  function notifyNew(list) {
    list.forEach((b) => {
      H.toast(`🔔 New online booking: ${b.guest_name} — ${b.invoice_no} (${inr(b.total)})`);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('New booking — ' + b.invoice_no, { body: `${b.guest_name} · ${b.room_label || ''} · ${H.fmtDate(b.check_in)}`, icon: '../assets/favicon.svg' }); } catch (e) { /* ignore */ }
      }
    });
    beep();
    unseen += list.length;
    document.title = `(${unseen}) New booking | Dashboard`;
  }
  window.addEventListener('focus', () => { unseen = 0; document.title = 'Dashboard | Kathauta View Admin'; });

  function setupAlertsButton() {
    const btn = $('#alertBtn');
    if (!('Notification' in window) || Notification.permission === 'granted') { btn.textContent = '🔔 Alerts on'; btn.disabled = true; return; }
    btn.onclick = async () => {
      beep(); // unlocks sound
      const p = await Notification.requestPermission();
      if (p === 'granted') { btn.textContent = '🔔 Alerts on'; btn.disabled = true; H.toast('Booking alerts enabled'); }
      else H.toast('Notifications blocked in browser settings. You will still get sound + on-screen alerts.', 'err');
    };
  }

  let reloadTimer = null;
  const softReload = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(load, 800); };
  try {
    sb.channel('bookings-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, softReload)
      .subscribe();
  } catch (e) { console.warn('Realtime not available, using polling', e); }
  setInterval(load, 60000);

  const due = (b) => Math.max(num(b.total) - num(b.advance_paid), 0);
  const active = (b) => b.status !== 'cancelled';

  function renderStats() {
    const today = H.todayIST(), month = today.slice(0, 7);
    const act = bookings.filter(active);
    const ins = act.filter((b) => b.check_in === today).length;
    const outs = act.filter((b) => b.check_out === today).length;
    const house = act.filter((b) => b.status === 'checked_in').length;
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const monthRev = act.filter((b) => String(b.invoice_date).slice(0, 7) === month).reduce((a, b) => a + num(b.total), 0);
    const collected = act.filter((b) => String(b.invoice_date).slice(0, 7) === month).reduce((a, b) => a + num(b.advance_paid), 0);
    const totalDue = act.reduce((a, b) => a + due(b), 0);
    $('#stats').innerHTML = [
      ['Check-ins today', ins], ['Check-outs today', outs], ['Guests in-house (bookings)', house],
      ['Pending confirmation', pending], ['This month — billed', inr0(monthRev), 1], ['This month — received', inr0(collected)], ['Total balance due', inr0(totalDue)],
    ].map(([k, v, acc]) => `<div class="stat ${acc ? 'accent' : ''}"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
  }

  function renderOcc() {
    const today = H.todayIST();
    const days = Array.from({ length: 14 }, (_, i) => H.addDays(today, i));
    const act = bookings.filter((b) => active(b) && b.category_id && b.check_in && b.check_out);
    const head = '<tr><th>Category</th>' + days.map((d) => `<th>${H.fmtDate(d).slice(0, 6)}</th>`).join('') + '</tr>';
    const body = cats.filter((c) => c.active).map((c) => '<tr><td>' + esc(c.name) + '</td>' + days.map((d) => {
      const n = act.filter((b) => b.category_id === c.id && b.check_in <= d && b.check_out > d).reduce((a, b) => a + num(b.num_rooms), 0);
      const cls = n >= c.total_rooms ? 'o2' : n > 0 ? 'o1' : 'o0';
      return `<td class="${cls}">${n}/${c.total_rooms}</td>`;
    }).join('') + '</tr>').join('');
    $('#occBox').innerHTML = `<table class="occ">${head}${body}</table>`;
  }

  function filtered() {
    const q = $('#fQ').value.trim().toLowerCase(), st = $('#fStatus').value, pay = $('#fPay').value, src = $('#fSrc').value;
    const from = $('#fFrom').value, to = $('#fTo').value;
    return bookings.filter((b) =>
      (!q || [b.guest_name, b.guest_phone, b.invoice_no, b.guest_email, b.room_label].join(' ').toLowerCase().includes(q)) &&
      (!st || b.status === st) && (!pay || b.payment_status === pay) && (!src || b.source === src) &&
      (!from || (b.check_in && b.check_in >= from)) && (!to || (b.check_in && b.check_in <= to)));
  }

  function renderRows() {
    const list = filtered();
    $('#countLine').textContent = `${list.length} of ${bookings.length} bookings`;
    $('#rows').innerHTML = list.map((b) => `
      <tr data-id="${b.id}">
        <td><b>${esc(b.invoice_no)}</b><br><span class="badge b-${b.source}">${b.source}</span><br><small>${H.fmtDate(b.invoice_date)}</small></td>
        <td><b>${esc(b.guest_name)}</b><br><small>${esc(b.guest_phone)}</small></td>
        <td>${esc(b.room_label || '—')}<br><small>${num(b.num_rooms)} room · ${num(b.num_guests)} guest${b.extra_mattress ? ' · ' + b.extra_mattress + ' mattress' : ''}</small></td>
        <td>${b.check_in ? H.fmtDate(b.check_in) + '<br><small>→ ' + H.fmtDate(b.check_out) + ' (' + num(b.nights) + 'N)</small>' : '—'}</td>
        <td class="r"><b>${inr(b.total)}</b></td>
        <td class="r">${due(b) > 0 ? '<b style="color:var(--bad)">' + inr(due(b)) + '</b>' : '<span style="color:var(--ok)">—</span>'}</td>
        <td><span class="badge b-${b.payment_status}">${b.payment_status}</span></td>
        <td><select class="st-${b.status}" data-act="status">${Object.entries(Admin.statusLabel).map(([k, v]) => `<option value="${k}" ${k === b.status ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
        <td><div class="row-actions">
          <button class="btn btn-light btn-xs" data-act="view">Invoice</button>
          <a class="btn btn-light btn-xs" href="editor.html?id=${b.id}">Edit</a>
          ${due(b) > 0 ? '<button class="btn btn-light btn-xs" data-act="paid">Mark paid</button>' : ''}
          ${b.guest_phone ? `<a class="btn btn-wa btn-xs" target="_blank" rel="noopener" href="${Admin.waToGuest(b, settings)}">WhatsApp</a>` : ''}
        </div></td>
      </tr>`).join('') || '<tr><td colspan="9" class="loader">No bookings found.</td></tr>';
  }

  $('#rows').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn || btn.tagName === 'SELECT') return;
    const b = bookings.find((x) => x.id === btn.closest('tr').dataset.id);
    if (btn.dataset.act === 'view') openInvoice(b);
    if (btn.dataset.act === 'paid') {
      const mode = prompt(`Mark ${b.invoice_no} as fully paid (${inr(b.total)}).\nPayment mode?`, b.payment_mode || 'UPI');
      if (mode === null) return;
      await save(b, { advance_paid: b.total, payment_status: 'paid', payment_mode: mode, status: b.status === 'pending' ? 'confirmed' : b.status });
    }
  });
  $('#rows').addEventListener('change', async (e) => {
    if (e.target.dataset.act !== 'status') return;
    const b = bookings.find((x) => x.id === e.target.closest('tr').dataset.id);
    if (e.target.value === 'cancelled' && !confirm(`Cancel booking ${b.invoice_no}? The rooms will become available again.`)) { e.target.value = b.status; return; }
    await save(b, { status: e.target.value });
  });

  async function save(b, patch) {
    const { data, error } = await sb.from('bookings').update(patch).eq('id', b.id).select().single();
    if (error) { H.toast(H.errMsg(error), 'err'); return; }
    Object.assign(b, data);
    H.toast('Saved'); renderStats(); renderOcc(); renderRows();
  }

  function openInvoice(b) {
    $('#modalBody').innerHTML = Invoice.render(b, settings);
    $('#modalBar').innerHTML = `
      <button class="btn btn-primary btn-sm" id="mDl">⬇ Download PDF</button>
      <button class="btn btn-light btn-sm" id="mPrint">🖨 Print</button>
      ${b.guest_phone ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${Admin.waToGuest(b, settings)}">Send on WhatsApp</a>` : ''}
      <button class="btn btn-light btn-sm" id="mCopy">🔗 Copy guest link</button>
      <a class="btn btn-light btn-sm" href="editor.html?id=${b.id}">Edit</a>
      <button class="btn btn-light btn-sm" id="mClose">✕ Close</button>`;
    $('#modal').classList.remove('hidden');
    $('#mClose').onclick = () => $('#modal').classList.add('hidden');
    $('#mPrint').onclick = () => Invoice.printData(b, settings);
    $('#mDl').onclick = () => Invoice.downloadFromData(b, settings);
    $('#mCopy').onclick = async () => { const l = Admin.invoiceLink(b); try { await navigator.clipboard.writeText(l); H.toast('Link copied'); } catch { prompt('Copy:', l); } };
  }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('#modal').classList.add('hidden'); });

  $('#csvBtn').onclick = () => {
    const cols = ['invoice_no', 'invoice_date', 'source', 'status', 'guest_name', 'guest_phone', 'guest_email', 'room_label', 'num_rooms', 'num_guests', 'extra_mattress', 'check_in', 'check_out', 'nights', 'subtotal', 'discount', 'coupon_code', 'gst_amount', 'total', 'advance_paid', 'payment_status', 'payment_mode'];
    // guest-typed text starting with = + - @ would run as a formula in Excel — prefix it with an apostrophe
    const cell = (v) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x) && isNaN(Number(x))) x = "'" + x; return `"${x.replace(/"/g, '""')}"`; };
    const csv = [cols.join(',')].concat(filtered().map((b) => cols.map((c) => cell(b[c])).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `bookings_${H.todayIST()}.csv`; a.click();
  };

  ['#fQ', '#fStatus', '#fPay', '#fSrc', '#fFrom', '#fTo'].forEach((s) => $(s).addEventListener('input', renderRows));
  $('#fClear').onclick = () => { ['#fQ', '#fStatus', '#fPay', '#fSrc', '#fFrom', '#fTo'].forEach((s) => { $(s).value = ''; }); renderRows(); };
  $('#refreshBtn').onclick = () => { H.clearSettingsCache(); H.getSettings().then((s) => { settings = s; load(); }); };

  setupAlertsButton();
  load();
})();
