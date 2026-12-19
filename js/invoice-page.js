(async function () {
  H.notConfiguredBanner();
  const { $, esc, inr, num } = H;
  const top = $('#topBox');
  const token = H.qs('t');
  if (!token || !H.configured) { top.innerHTML = '<p>Invoice link is invalid or incomplete.</p>'; return; }

  const { data, error } = await sb.rpc('get_invoice', { p_token: token });
  if (error || !data) { top.innerHTML = `<p>Invoice not found. ${error ? esc(H.errMsg(error)) : ''}</p>`; return; }
  const b = data.booking, s = data.settings;
  document.title = `Invoice ${b.invoice_no} | ${s.hotel_name}`;
  H.$$('[data-s]').forEach((el) => { if (s[el.dataset.s]) el.textContent = s[el.dataset.s]; });

  $('#invoiceBox').innerHTML = Invoice.render(b, s);

  const due = Math.max(num(b.total) - num(b.advance_paid), 0);
  const isFood = b.bill_type === 'food';
  const link = location.href.replace(/&new=1$/, '');
  const waText = isFood
    ? `Hello ${s.hotel_name},\nI have placed a food order.\nBill No: ${b.invoice_no}\nName: ${b.guest_name}\n${b.order_type || ''}${b.room_numbers ? ' - ' + b.room_numbers : ''}\nAmount: ${inr(due)}\nBill: ${link}`
    : `Hello ${s.hotel_name},\nI have booked a room.\nInvoice No: ${b.invoice_no}\nName: ${b.guest_name}\n` +
    (b.check_in ? `Stay: ${H.fmtDate(b.check_in)} to ${H.fmtDate(b.check_out)}\n` : '') +
    `Amount due: ${inr(due)}\nPlease share payment details to confirm my booking.\nInvoice: ${link}`;
  const isNew = H.qs('new') === '1';
  const statusText = (isFood ? { pending: 'Order received', confirmed: 'Confirmed', checked_in: 'Preparing', checked_out: 'Served', cancelled: 'Cancelled' }
    : { pending: 'Pending confirmation', confirmed: 'Confirmed', checked_in: 'Checked in', checked_out: 'Checked out', cancelled: 'Cancelled' })[b.status] || b.status;

  top.innerHTML = `
    ${isNew ? `<div class="tick">✓</div><h2 style="color:var(--maroon)">${isFood ? 'Food order received!' : 'Booking received!'}</h2>` : `<h2 style="color:var(--maroon)">${isFood ? 'Food bill' : 'Invoice'} ${esc(b.invoice_no)}</h2>`}
    <p class="muted" style="margin:0">Invoice <b>${esc(b.invoice_no)}</b> · Status: <b>${esc(statusText)}</b> · Balance due: <b>${inr(due)}</b></p>
    ${isNew && isFood ? `<div class="notice" style="text-align:left">Your order has been sent to our kitchen. ${s.upi_id ? 'You can pay by <b>UPI</b> (scan the QR on the bill) or ' : 'You can pay '}by <b>cash</b> when the food is served. <b>Save this page link</b> — it is your food bill.</div>` : ''}
    ${isNew && !isFood && due > 0 ? `<div class="notice" style="text-align:left">${s.upi_id
      ? 'To confirm your booking, <b>scan the UPI QR</b> on the invoice (or tap Pay via UPI on your phone), then send the payment screenshot on <b>WhatsApp</b>.'
      : 'To confirm your booking, tap <b>Pay via WhatsApp</b> and send us a message. We will share payment details and confirm your room.'} <b>Save this page link</b> — it is your invoice.</div>` : ''}
    <div class="inv-actions">
      ${due > 0 && b.status !== 'cancelled' && s.upi_id && H.isMobile() ? `<a class="btn btn-gold" href="${esc(H.upiLink(s, b, due))}">₹ Pay ${inr(due)} via UPI app</a>` : ''}
      ${due > 0 && b.status !== 'cancelled' ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${H.waLink(s.whatsapp_number, waText)}">💬 Pay via WhatsApp</a>` : ''}
      <button class="btn btn-primary" id="dlBtn">⬇ Download PDF</button>
      <button class="btn btn-outline" onclick="window.print()">🖨 Print</button>
      <button class="btn btn-outline" id="copyBtn">🔗 Copy link</button>
    </div>`;

  // cancellation: only within 24 hours of booking, and only by contacting the hotel
  if (!isFood && b.status !== 'cancelled' && b.status !== 'checked_in' && b.status !== 'checked_out' && b.created_at) {
    const cw = H.cancelWindow(b.created_at);
    const cancelMsg = `Hello ${s.hotel_name},\nI want to cancel my booking.\nInvoice No: ${b.invoice_no}\nName: ${b.guest_name}`;
    const left = cw.hoursLeft >= 1 ? `about ${Math.floor(cw.hoursLeft)} hour${Math.floor(cw.hoursLeft) > 1 ? 's' : ''}` : 'less than an hour';
    top.insertAdjacentHTML('beforeend', cw.open
      ? `<div class="notice" style="text-align:left"><b>Need to cancel?</b> Cancellation is allowed only within 24 hours of booking — you have ${left} left. Contact us on WhatsApp or call.
          <div class="inv-actions" style="margin-top:10px"><a class="btn btn-wa" target="_blank" rel="noopener" href="${H.waLink(s.whatsapp_number, cancelMsg)}">💬 Cancel on WhatsApp</a><a class="btn btn-outline" href="tel:${H.digits(s.phone)}">📞 Call to cancel</a></div></div>`
      : `<div class="notice" style="text-align:left"><b>Cancellation:</b> the 24-hour cancellation window has passed, so this booking can no longer be cancelled. For any help, contact us on WhatsApp or call ${esc(s.phone)}.</div>`);
  }

  $('#dlBtn').addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Preparing…';
    try { await Invoice.downloadPdf($('#invoiceBox'), b); } catch (err) { console.error(err); window.print(); }
    e.target.disabled = false; e.target.textContent = '⬇ Download PDF';
  });
  $('#copyBtn').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); H.toast('Invoice link copied'); } catch { prompt('Copy this link:', link); }
  });
  if (isNew) history.replaceState(null, '', link);
})();
