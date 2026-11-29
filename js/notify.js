/* Automatic booking emails through EmailJS (optional).
   One EmailJS template is used for both emails:
     To Email: {{to_email}}   Subject: {{subject}}   Content: {{message}}  */
window.Notify = (function () {
  const cfg = window.APP_CONFIG || {};
  const enabled = () => !!(window.emailjs && cfg.EMAILJS_PUBLIC_KEY && cfg.EMAILJS_SERVICE_ID && cfg.EMAILJS_TEMPLATE_ID);
  let inited = false;

  function send(params) {
    if (!inited) { window.emailjs.init({ publicKey: cfg.EMAILJS_PUBLIC_KEY }); inited = true; }
    return window.emailjs.send(cfg.EMAILJS_SERVICE_ID, cfg.EMAILJS_TEMPLATE_ID, params);
  }

  // info: { invoice_no, token, guest_name, guest_phone, guest_email, room, check_in, check_out, nights, rooms, guests, mattress, total, requests }
  async function bookingEmails(info, s) {
    if (!enabled()) return;
    const link = new URL('invoice.html?t=' + info.token, location.href).href;
    const details =
      `Invoice No: ${info.invoice_no}\n` +
      `Guest: ${info.guest_name}\nPhone: ${info.guest_phone}${info.guest_email ? '\nEmail: ' + info.guest_email : ''}\n` +
      `Room: ${info.room} × ${info.rooms}${info.mattress ? ' + ' + info.mattress + ' extra mattress' : ''}\n` +
      `Guests: ${info.guests}\n` +
      `Check-in: ${H.fmtDate(info.check_in)}, ${s.check_in_time}\nCheck-out: ${H.fmtDate(info.check_out)}, ${s.check_out_time} (${info.nights} night${info.nights > 1 ? 's' : ''})\n` +
      (info.discount ? `Coupon ${info.coupon}: – ${H.inr(info.discount)}\n` : '') +
      `Total: ${H.inr(info.total)}\n` +
      (info.requests ? `Special requests: ${info.requests}\n` : '') +
      `Invoice: ${link}`;

    // ONE email per booking (saves the free EmailJS limit):
    //  - guest gave an email -> goes to the guest, and the hotel gets a copy through the template's Cc field
    //  - no guest email      -> goes to the hotel only
    const hotelNote = `A new booking has been received on the website. Status: Pending.\n\n${details}\n\nOpen the admin panel to confirm.`;
    const guestNote = `Dear ${info.guest_name},\n\nThank you for booking with ${s.hotel_name}. Your booking is received and pending confirmation.\n\n${details}\n\n` +
      `To confirm, please pay ${s.upi_id ? 'via UPI (' + s.upi_id + ') ' : ''}and share the payment screenshot on WhatsApp: +${H.digits(s.whatsapp_number)}\n\n` +
      `Cancellation: allowed only within 24 hours of booking - contact us on WhatsApp or call. After 24 hours the booking cannot be cancelled.\n\n` +
      `${s.hotel_name}\n${s.address}\nPhone: ${s.phone}`;
    const toGuest = !!info.guest_email;
    const params = toGuest
      ? { to_email: info.guest_email, to_name: info.guest_name, reply_to: s.email, subject: `Booking received — ${s.hotel_name} (${info.invoice_no})`, message: guestNote }
      : { to_email: s.email, to_name: s.hotel_name, reply_to: s.email, subject: `New online booking ${info.invoice_no} — ${info.guest_name}`, message: hotelNote };
    if (!params.to_email) return;
    params.invoice_no = info.invoice_no; params.invoice_link = link;

    // never let email slow down or break the booking: wait max 5 seconds
    const job = send(params).catch((e) => console.warn('EmailJS failed:', e && (e.text || e.message) || e));
    await Promise.race([job, new Promise((r) => setTimeout(r, 5000))]);
  }

  // Admin: re-send the booking email for an existing booking row (goes to the guest, hotel gets the Cc copy).
  // Resolves when EmailJS accepted it, rejects with a readable Error otherwise.
  async function resend(b, s) {
    if (!enabled()) throw new Error('Email is not set up. Fill EMAILJS keys in js/config.js.');
    if (!b.guest_email) throw new Error('This booking has no guest email.');
    const link = new URL('../invoice.html?t=' + b.token, location.href).href;
    const num = (v) => H.num(v);
    const due = Math.max(num(b.total) - num(b.advance_paid), 0);
    const confirmed = b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'checked_out';
    const lines = [
      `Invoice No: ${b.invoice_no}`,
      `Guest: ${b.guest_name}`,
      b.room_label ? `Room: ${b.room_label} × ${num(b.num_rooms)}${num(b.extra_mattress) ? ' + ' + num(b.extra_mattress) + ' extra mattress' : ''}` : '',
      b.check_in ? `Check-in: ${H.fmtDate(b.check_in)}, ${b.check_in_time || s.check_in_time}` : '',
      b.check_out ? `Check-out: ${H.fmtDate(b.check_out)}, ${b.check_out_time || s.check_out_time} (${num(b.nights)} night${num(b.nights) > 1 ? 's' : ''})` : '',
      `Total: ${H.inr(b.total)}`,
      num(b.advance_paid) > 0 ? `Received: ${H.inr(b.advance_paid)}` : '',
      `Balance due: ${H.inr(due)}`,
      `Invoice: ${link}`,
    ].filter(Boolean).join('\n');
    const intro = b.status === 'cancelled'
      ? 'Your booking has been cancelled.'
      : confirmed ? 'Your booking is confirmed. We look forward to welcoming you.' : 'Your booking is received and pending confirmation.';
    const message = `Dear ${b.guest_name},\n\n${intro}\n\n${lines}\n\n` +
      (due > 0 && !['cancelled'].includes(b.status) ? `Balance of ${H.inr(due)} can be paid ${s.upi_id ? 'via UPI (' + s.upi_id + ') or ' : ''}at the hotel. Payment screenshot can be shared on WhatsApp: +${H.digits(s.whatsapp_number)}\n\n` : '') +
      `Cancellation: allowed only within 24 hours of booking - contact us on WhatsApp or call.\n\n${s.hotel_name}\n${s.address}\nPhone: ${s.phone}`;
    const subject = b.status === 'cancelled' ? `Booking cancelled — ${s.hotel_name} (${b.invoice_no})`
      : confirmed ? `Booking confirmed — ${s.hotel_name} (${b.invoice_no})` : `Booking received — ${s.hotel_name} (${b.invoice_no})`;
    try {
      await send({ to_email: b.guest_email, to_name: b.guest_name, reply_to: s.email, subject, message, invoice_no: b.invoice_no, invoice_link: link });
    } catch (e) { throw new Error((e && (e.text || e.message)) || 'EmailJS rejected the request'); }
  }

  return { enabled, bookingEmails, resend };
})();
