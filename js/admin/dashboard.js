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
    trackingBanner(); renderStats(); renderOcc(); renderRows();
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
      H.toast(`🔔 New online ${isFoodB(b) ? 'FOOD ORDER' : 'booking'}: ${b.guest_name} — ${b.invoice_no} (${inr(b.total)})`);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification((isFoodB(b) ? 'New food order — ' : 'New booking — ') + b.invoice_no, { body: isFoodB(b) ? `${b.guest_name} · ${b.order_type || ''} ${b.room_numbers || ''} · ${inr(b.total)}` : `${b.guest_name} · ${b.room_label || ''} · ${H.fmtDate(b.check_in)}`, icon: '../assets/favicon.svg' }); } catch (e) { /* ignore */ }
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
  const isFoodB = (b) => b.bill_type === 'food';
  const hasTracking = () => !bookings.length || ('checked_in_at' in bookings[0]);
  // all times are stored in UTC and shown in IST
  const dt = (v) => v ? new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '';
  const dtFull = (v) => {
    if (!v) return '';
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(v)).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  };
  const stamps = (b) => [
    b.checked_in_at && `In: ${dt(b.checked_in_at)}`, b.checked_out_at && `Out: ${dt(b.checked_out_at)}`,
    b.cancelled_at && `Cancelled: ${dt(b.cancelled_at)}`, b.paid_at && `Paid: ${dt(b.paid_at)}`,
  ].filter(Boolean).map((t) => `<small class="stamp">${esc(t)}</small>`).join('')
    + (b.status === 'cancelled' && b.cancel_reason ? `<small class="stamp">Reason: ${esc(b.cancel_reason)}</small>` : '');
  function trackingBanner() {
    const el = $('#trackBanner'); if (!el) return;
    el.classList.toggle('hidden', hasTracking());
  }

  function renderStats() {
    const today = H.todayIST(), month = today.slice(0, 7);
    const act = bookings.filter((b) => active(b) && !isFoodB(b));   // room bills only; food is counted separately below
    const foodAct = bookings.filter((b) => active(b) && isFoodB(b));
    const ins = act.filter((b) => b.check_in === today).length;
    const outs = act.filter((b) => b.check_out === today).length;
    const house = act.filter((b) => b.status === 'checked_in').length;
    const pending = bookings.filter((b) => b.status === 'pending' && !isFoodB(b)).length;
    const pendingFood = bookings.filter((b) => b.status === 'pending' && isFoodB(b)).length;
    const foodMonth = foodAct.filter((b) => String(b.invoice_date).slice(0, 7) === month);
    const foodBilled = foodMonth.reduce((a, b) => a + num(b.total), 0), foodRecv = foodMonth.reduce((a, b) => a + num(b.advance_paid), 0);
    const monthRev = act.filter((b) => String(b.invoice_date).slice(0, 7) === month).reduce((a, b) => a + num(b.total), 0);
    const collected = act.filter((b) => String(b.invoice_date).slice(0, 7) === month).reduce((a, b) => a + num(b.advance_paid), 0);
    const totalDue = act.reduce((a, b) => a + due(b), 0);
    $('#stats').innerHTML = [
      ['Check-ins today', ins], ['Check-outs today', outs], ['Guests in-house (bookings)', house],
      ['Pending confirmation', pending], ['This month — billed', inr0(monthRev), 1], ['This month — received', inr0(collected)], ['Total balance due', inr0(totalDue)],
      ...(foodAct.length || pendingFood ? [['Pending food orders', pendingFood], ['Food — billed this month', inr0(foodBilled), 1], ['Food — received this month', inr0(foodRecv)]] : []),
    ].map(([k, v, acc]) => `<div class="stat ${acc ? 'accent' : ''}"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
  }

  async function renderOcc() {
    // asks the database, so rooms marked in Booking Status are counted too
    const days = Array.from({ length: 14 }, (_, i) => H.addDays(H.todayIST(), i));
    let { data: occ, error } = await sb.rpc('get_occupancy', { p_from: days[0], p_days: days.length });
    if (error) { // room-status.sql not run yet: ask day by day
      const res = await Promise.all(days.map((d) => sb.rpc('get_availability', { p_check_in: d, p_check_out: H.addDays(d, 1) })));
      occ = res.flatMap((r, i) => (r.data || []).map((x) => ({ ...x, day: days[i] })));
    }
    const head = '<tr><th>Category</th>' + days.map((d) => `<th>${H.fmtDate(d).slice(0, 6)}</th>`).join('') + '</tr>';
    const body = cats.filter((c) => c.active).map((c) => '<tr><td>' + esc(c.name) + '</td>' + days.map((d) => {
      const n = num((occ.find((x) => x.day === d && x.category_id === c.id) || {}).booked);
      return `<td class="${n >= c.total_rooms ? 'o2' : n > 0 ? 'o1' : 'o0'}">${n}/${c.total_rooms}</td>`;
    }).join('') + '</tr>').join('');
    $('#occBox').innerHTML = `<table class="occ">${head}${body}</table>`;
  }

  function filtered() {
    const q = $('#fQ').value.trim().toLowerCase(), st = $('#fStatus').value, pay = $('#fPay').value, src = $('#fSrc').value;
    const from = $('#fFrom').value, to = $('#fTo').value, typ = $('#fType').value;
    return bookings.filter((b) =>
      (!typ || (isFoodB(b) ? 'food' : 'stay') === typ) &&
      (!q || [b.guest_name, b.guest_phone, b.invoice_no, b.guest_email, b.room_label].join(' ').toLowerCase().includes(q)) &&
      (!st || b.status === st) && (!pay || b.payment_status === pay) && (!src || b.source === src) &&
      (!from || (b.check_in ? b.check_in >= from : b.invoice_date >= from)) && (!to || (b.check_in ? b.check_in <= to : b.invoice_date <= to)));
  }

  function primaryAction(b) {
    if (isFoodB(b)) {
      const f = { pending: ['confirm', 'Confirm', 'btn-primary'], confirmed: ['checkout', 'Mark served', 'btn-primary'], checked_out: ['reopen_food', 'Undo served', 'btn-light'], cancelled: ['reopen', 'Reopen', 'btn-light'] }[b.status];
      return f ? `<button class="btn ${f[2]} btn-xs" data-act="${f[0]}">${f[1]}</button>` : '';
    }
    const m = {
      pending: ['confirm', 'Confirm', 'btn-primary'],
      confirmed: ['checkin', 'Check-in', 'btn-primary'],
      checked_in: ['checkout', 'Check-out', 'btn-primary'],
      cancelled: ['reopen', 'Reopen', 'btn-light'],
      checked_out: ['undo_out', 'Undo check-out', 'btn-light'],
    }[b.status];
    return m ? `<button class="btn ${m[2]} btn-xs" data-act="${m[0]}">${m[1]}</button>` : '';
  }

  function renderRows() {
    const list = filtered();
    $('#countLine').textContent = `${list.length} of ${bookings.length} bookings`;
    $('#rows').innerHTML = list.map((b) => `
      <tr data-id="${b.id}">
        <td><b>${esc(b.invoice_no)}</b><br><span class="badge b-${b.source}">${b.source}</span>${isFoodB(b) ? ' <span class="badge" style="background:#fdf0e1;color:#b54708">🍽 food</span>' : ''}<br><small>${H.fmtDate(b.invoice_date)}</small></td>
        <td><b>${esc(b.guest_name)}</b><br><small>${esc(b.guest_phone)}</small></td>
        <td>${isFoodB(b) ? `🍽 ${esc(b.order_type || 'Food order')}<br><small>${esc(b.room_numbers || '')}${(b.line_items || []).length ? ' · ' + (b.line_items || []).length + ' item' + ((b.line_items || []).length > 1 ? 's' : '') : ''}</small>` : `${esc(b.room_label || '—')}<br><small>${num(b.num_rooms)} room · ${num(b.num_guests)} guest${b.extra_mattress ? ' · ' + b.extra_mattress + ' mattress' : ''}</small>`}</td>
        <td>${isFoodB(b) ? '—' : b.check_in ? H.fmtDate(b.check_in) + '<br><small>→ ' + H.fmtDate(b.check_out) + ' (' + num(b.nights) + 'N)</small>' : '—'}</td>
        <td class="r"><b>${inr(b.total)}</b></td>
        <td class="r">${due(b) > 0 ? '<b style="color:var(--bad)">' + inr(due(b)) + '</b>' : '<span style="color:var(--ok)">—</span>'}</td>
        <td><span class="badge b-${b.payment_status}">${b.payment_status}</span></td>
        <td><select class="st-${b.status}" data-act="status">${Object.entries(Admin.statusLabelOf(b)).map(([k, v]) => `<option value="${k}" ${k === b.status ? 'selected' : ''}>${v}</option>`).join('')}</select>${stamps(b)}</td>
        <td><div class="row-actions">
          ${primaryAction(b)}
          <button class="btn btn-light btn-xs" data-act="view">Invoice</button>
          <a class="btn btn-light btn-xs" href="editor.html?id=${b.id}">Edit</a>
          ${due(b) > 0 && b.status !== 'cancelled' ? '<button class="btn btn-light btn-xs" data-act="paid">Mark paid</button>' : ''}
          ${b.guest_phone ? `<a class="btn btn-wa btn-xs" target="_blank" rel="noopener" href="${Admin.waToGuest(b, settings)}">WhatsApp</a>` : ''}
          ${b.guest_email && !isFoodB(b) ? '<button class="btn btn-light btn-xs" data-act="email" title="Resend booking email to the guest">✉ Resend mail</button>' : ''}
          ${b.status !== 'cancelled' && b.status !== 'checked_out' ? '<button class="btn btn-danger btn-xs" data-act="cancel">Cancel</button>' : ''}
          <button class="btn btn-danger btn-xs" data-act="delete" title="Delete permanently">Delete</button>
        </div></td>
      </tr>`).join('') || '<tr><td colspan="9" class="loader">No bookings found.</td></tr>';
  }

  $('#rows').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn || btn.tagName === 'SELECT') return;
    const b = bookings.find((x) => x.id === btn.closest('tr').dataset.id); if (!b) return;
    const a = btn.dataset.act;
    if (a === 'view') return openInvoice(b);
    if (a === 'paid') {
      const mode = prompt(`Mark ${b.invoice_no} as fully paid (${inr(b.total)}).\nPayment mode?`, b.payment_mode || 'UPI');
      if (mode === null) return;
      return save(b, { advance_paid: b.total, payment_status: 'paid', payment_mode: mode, status: b.status === 'pending' ? 'confirmed' : b.status });
    }
    if (a === 'email') return resendMail(b, btn);
    if (a === 'confirm') return changeStatus(b, 'confirmed');
    if (a === 'checkin') return changeStatus(b, 'checked_in');
    if (a === 'checkout') return changeStatus(b, 'checked_out');
    if (a === 'cancel') return changeStatus(b, 'cancelled');
    if (a === 'reopen') return changeStatus(b, (b.checked_in_at && !isFoodB(b)) ? 'checked_in' : 'confirmed');
    if (a === 'undo_out') return changeStatus(b, 'checked_in');
    if (a === 'reopen_food') return changeStatus(b, 'confirmed');
    if (a === 'delete') return deleteBooking(b);
  });
  $('#rows').addEventListener('change', async (e) => {
    if (e.target.dataset.act !== 'status') return;
    const b = bookings.find((x) => x.id === e.target.closest('tr').dataset.id);
    const to = e.target.value;
    e.target.value = b.status; // restore until confirmed
    await changeStatus(b, to);
  });

  // one place for every status change: asks the right confirmation, then the database stamps the time
  async function changeStatus(b, to) {
    if (to === b.status) return;
    const today = H.todayIST();
    const patch = { status: to };
    if (b.status === 'cancelled' && b.category_id && b.check_in && b.check_out) {
      // rooms may have been re-sold while this booking was cancelled
      const { data: av } = await sb.rpc('get_availability', { p_check_in: b.check_in, p_check_out: b.check_out, p_exclude: b.id });
      const row = (av || []).find((r) => r.category_id === b.category_id);
      if (row && num(b.num_rooms) > row.available && !confirm(`Only ${row.available} of those rooms are free for ${H.fmtDate(b.check_in)} to ${H.fmtDate(b.check_out)}. Reopening will overbook. Reopen anyway?`)) return;
    }
    if (to === 'checked_in') {
      if (b.check_in && b.check_in > today && !confirm(`${b.guest_name} is booked from ${H.fmtDate(b.check_in)}, which is not today. Check in now anyway?`)) return;
    }
    if (to === 'checked_out') {
      if (due(b) > 0 && !confirm(`Balance due is ${inr(due(b))} for ${b.invoice_no}.\nCheck out anyway? (You can use "Mark paid" first.)`)) return;
    }
    if (to === 'cancelled') {
      const reason = prompt(`Cancel booking ${b.invoice_no} (${b.guest_name})?\nThe rooms become available again.\n\nReason (optional):`, '');
      if (reason === null) return;
      if (hasTracking()) patch.cancel_reason = reason.trim();
    }
    await save(b, patch);
  }

  async function resendMail(b, btn) {
    if (!confirm(`Send the ${b.status === 'cancelled' ? 'cancellation' : b.status === 'pending' ? 'booking' : 'confirmation'} email again to ${b.guest_email}?\nYou get a copy in Cc. (Uses 1 of your free EmailJS emails.)`)) return;
    btn.disabled = true;
    try { await Notify.resend(b, settings); H.toast('Email sent to ' + b.guest_email); }
    catch (e) { H.toast('Email not sent: ' + (e.message || e), 'err'); }
    btn.disabled = false;
  }

  async function deleteBooking(b) {
    const typed = prompt(`DELETE ${b.invoice_no} (${b.guest_name}) permanently?\nThis cannot be undone. Tip: use Cancel to keep a record.\n\nType DELETE to confirm:`);
    if (typed === null) return;
    if (typed.trim() !== 'DELETE') { H.toast('Not deleted — you must type DELETE exactly.', 'err'); return; }
    const { error } = await sb.from('bookings').delete().eq('id', b.id);
    if (error) { H.toast(H.errMsg(error), 'err'); return; }
    bookings = bookings.filter((x) => x.id !== b.id);
    knownIds && knownIds.delete(b.id);
    H.toast('Booking deleted'); renderStats(); renderOcc(); renderRows();
  }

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
      ${b.guest_email ? '<button class="btn btn-light btn-sm" id="mMail">✉ Resend mail</button>' : ''}
      <button class="btn btn-light btn-sm" id="mCopy">🔗 Copy guest link</button>
      <a class="btn btn-light btn-sm" href="editor.html?id=${b.id}">Edit</a>
      <button class="btn btn-light btn-sm" id="mClose">✕ Close</button>`;
    $('#modal').classList.remove('hidden');
    $('#mClose').onclick = () => $('#modal').classList.add('hidden');
    if ($('#mMail')) $('#mMail').onclick = (e) => resendMail(b, e.currentTarget);
    $('#mPrint').onclick = () => Invoice.printData(b, settings);
    $('#mDl').onclick = () => Invoice.downloadFromData(b, settings);
    $('#mCopy').onclick = async () => { const l = Admin.invoiceLink(b); try { await navigator.clipboard.writeText(l); H.toast('Link copied'); } catch { prompt('Copy:', l); } };
  }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('#modal').classList.add('hidden'); });

  $('#csvBtn').onclick = () => {
    const cols = ['invoice_no', 'invoice_date', 'bill_type', 'order_type', 'source', 'status', 'guest_name', 'guest_phone', 'guest_email', 'room_label', 'num_rooms', 'num_guests', 'extra_mattress', 'check_in', 'check_out', 'nights', 'subtotal', 'discount', 'coupon_code', 'gst_amount', 'total', 'advance_paid', 'payment_status', 'payment_mode', 'confirmed_at', 'checked_in_at', 'checked_out_at', 'cancelled_at', 'cancel_reason', 'paid_at'];
    // guest-typed text starting with = + - @ would run as a formula in Excel — prefix it with an apostrophe
    const cell = (v) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x) && isNaN(Number(x))) x = "'" + x; return `"${x.replace(/"/g, '""')}"`; };
    const csv = [cols.join(',')].concat(filtered().map((b) => cols.map((c) => cell(/_at$/.test(c) ? dtFull(b[c]) : b[c])).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `bookings_${H.todayIST()}.csv`; a.click();
  };

  ['#fQ', '#fStatus', '#fPay', '#fSrc', '#fType', '#fFrom', '#fTo'].forEach((s) => $(s).addEventListener('input', renderRows));
  $('#fClear').onclick = () => { ['#fQ', '#fStatus', '#fPay', '#fSrc', '#fType', '#fFrom', '#fTo'].forEach((s) => { $(s).value = ''; }); renderRows(); };
  $('#refreshBtn').onclick = () => { H.clearSettingsCache(); H.getSettings().then((s) => { settings = s; load(); }); };


  // ---------- activity log (every check-in / check-out / cancel / delete / payment, with time) ----------
  let logRows = [];
  const evLabel = { created: 'Created', confirmed: 'Confirmed', checked_in: 'Checked in', checked_out: 'Checked out', cancelled: 'Cancelled', reopened: 'Reopened', deleted: 'Deleted', pending: 'Set to pending', payment_paid: 'Paid', payment_partial: 'Part payment', payment_unpaid: 'Marked unpaid' };
  function renderLog() {
    const q = $('#lQ').value.trim().toLowerCase(), ev = $('#lEv').value, from = $('#lFrom').value, to = $('#lTo').value;
    const list = logRows.filter((r) => {
      const day = dtFull(r.created_at).slice(0, 10);
      return (!q || [r.invoice_no, r.guest_name, r.note, r.actor].join(' ').toLowerCase().includes(q)) && (!ev || r.event === ev) && (!from || day >= from) && (!to || day <= to);
    });
    $('#logRows').innerHTML = list.map((r) => `<tr><td>${esc(dtFull(r.created_at))}</td><td><span class="badge ev-${esc(r.event)}">${esc(evLabel[r.event] || r.event)}</span></td><td><b>${esc(r.invoice_no || '')}</b></td><td>${esc(r.guest_name || '')}</td><td>${esc(r.note || '')}</td><td><small>${esc(r.actor || 'website')}</small></td></tr>`).join('') || '<tr><td colspan="6" class="loader">No activity found.</td></tr>';
    $('#logCount').textContent = `${list.length} of ${logRows.length} entries (times in IST)`;
    return list;
  }
  async function openLog() {
    $('#logModal').classList.remove('hidden');
    $('#logRows').innerHTML = '<tr><td colspan="6" class="loader">Loading…</td></tr>';
    const { data, error } = await sb.from('booking_events').select('*').order('created_at', { ascending: false }).range(0, 4999);
    if (error) { $('#logRows').innerHTML = '<tr><td colspan="6" class="loader">Activity log not set up yet. Run supabase/booking-tracking.sql once in Supabase SQL Editor.</td></tr>'; return; }
    logRows = data || []; renderLog();
  }
  $('#logBtn').onclick = openLog;
  $('#logClose').onclick = () => $('#logModal').classList.add('hidden');
  $('#logModal').addEventListener('click', (e) => { if (e.target.id === 'logModal') $('#logModal').classList.add('hidden'); });
  ['#lQ', '#lEv', '#lFrom', '#lTo'].forEach((x) => $(x).addEventListener('input', renderLog));
  $('#logCsv').onclick = () => {
    const cell = (v) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x) && isNaN(Number(x))) x = "'" + x; return `"${x.replace(/"/g, '""')}"`; };
    const rows = renderLog().map((r) => [dtFull(r.created_at), r.event, r.invoice_no, r.guest_name, r.note, r.actor].map(cell).join(','));
    const csv = ['time_ist,event,invoice_no,guest_name,note,by'].concat(rows).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = `booking_activity_${H.todayIST()}.csv`; a.click();
  };

  setupAlertsButton();
  load();
})();
