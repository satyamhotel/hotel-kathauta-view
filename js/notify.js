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

    const jobs = [];
    if (s.email) {
      jobs.push(send({
        to_email: s.email, to_name: s.hotel_name, reply_to: info.guest_email || s.email,
        subject: `New online booking ${info.invoice_no} — ${info.guest_name}`,
        message: `A new booking has been received on the website. Status: Pending.\n\n${details}\n\nOpen the admin panel to confirm.`,
        invoice_no: info.invoice_no, invoice_link: link,
      }));
    }
    if (info.guest_email) {
      jobs.push(send({
        to_email: info.guest_email, to_name: info.guest_name, reply_to: s.email,
        subject: `Booking received — ${s.hotel_name} (${info.invoice_no})`,
        message: `Dear ${info.guest_name},\n\nThank you for booking with ${s.hotel_name}. Your booking is received and pending confirmation.\n\n${details}\n\n` +
          `To confirm, please pay ${s.upi_id ? 'via UPI (' + s.upi_id + ') ' : ''}and share the payment screenshot on WhatsApp: +${H.digits(s.whatsapp_number)}\n\n` +
          `${s.hotel_name}\n${s.address}\nPhone: ${s.phone}`,
        invoice_no: info.invoice_no, invoice_link: link,
      }));
    }
    // never let email slow down or break the booking: wait max 5 seconds
    await Promise.race([Promise.allSettled(jobs), new Promise((r) => setTimeout(r, 5000))]);
  }

  return { enabled, bookingEmails };
})();
