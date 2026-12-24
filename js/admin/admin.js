/* Shared admin helpers: login guard + sidebar */
window.Admin = {
  async guard(active) {
    if (!H.configured) {
      document.body.innerHTML = '<div class="login-page"><div class="login-card"><h2>Database not connected</h2><p>Open <b>js/config.js</b> and add your Supabase URL and key. See README.</p></div></div>';
      throw new Error('not configured');
    }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.replace('login.html'); throw new Error('no session'); }
    const { data: ok, error } = await sb.rpc('is_admin');
    if (error || !ok) {
      await sb.auth.signOut();
      location.replace('login.html?denied=1');
      throw new Error('not admin');
    }
    this.renderShell(active, session.user.email);
    return session;
  },

  renderShell(active, email) {
    const links = [
      ['index.html', 'dashboard', '📊', 'Dashboard & Bookings'],
      ['status.html', 'status', '🚪', 'Booking Status'],
      ['channels.html', 'channels', '🔄', 'Platforms & Sync'],
      ['editor.html', 'editor', '🧾', 'New Offline Booking'],
      ['editor.html?type=food', 'foodbill', '🍽️', 'New Food Bill'],
      ['menu.html', 'menu', '📋', 'Food Menu'],
      ['rooms.html', 'rooms', '🛏️', 'Rooms & Prices'],
      ['reviews.html', 'reviews', '⭐', 'Guest Reviews'],
      ['settings.html', 'settings', '⚙️', 'Settings'],
      ['/', 'site', '🌐', 'View Website'],
    ];
    const side = document.getElementById('sidebar');
    side.innerHTML = `
      <a class="brand" href="index.html"><span class="brand-mark">K</span><span class="brand-name">Kathauta View<small>Admin Panel</small></span></a>
      ${links.map(([href, key, ic, label]) => `<a class="side-link ${key === active ? 'active' : ''}" href="${href}" ${key === 'site' ? 'target="_blank"' : ''}><span>${ic}</span>${label}</a>`).join('')}
      <div class="side-bottom">Logged in as<br>${H.esc(email)}<br><button class="btn btn-light btn-xs" id="logoutBtn">Log out</button></div>`;
    document.getElementById('logoutBtn').onclick = async () => { await sb.auth.signOut(); location.href = 'login.html'; };
    const mt = document.getElementById('mobileTop');
    if (mt) {
      mt.innerHTML = '<b>Kathauta View Admin</b><button aria-label="Menu">☰</button>';
      mt.querySelector('button').onclick = () => side.classList.toggle('open');
    }
  },

  // food bills use their own wording (no check-in)
  statusLabelFood: { pending: 'Order received', confirmed: 'Confirmed', checked_out: 'Served', cancelled: 'Cancelled' },
  statusLabelOf(b) { return (b && b.bill_type === 'food') ? this.statusLabelFood : this.statusLabel; },
  statusLabel: { pending: 'Pending', confirmed: 'Confirmed', checked_in: 'Checked in', checked_out: 'Checked out', cancelled: 'Cancelled' },

  invoiceLink(b) {
    return new URL('../invoice?t=' + b.token, location.href).href;
  },

  waToGuest(b, s) {
    const due = Math.max(H.num(b.total) - H.num(b.advance_paid), 0);
    const text = `Namaste ${b.guest_name},\nThank you for choosing ${s.hotel_name}.\nInvoice No: ${b.invoice_no}\n` +
      (b.check_in ? `Stay: ${H.fmtDate(b.check_in)} to ${H.fmtDate(b.check_out)}\n` : '') +
      `Total: ${H.inr(b.total)}\nBalance due: ${H.inr(due)}\n` +
      (s.upi_id ? `UPI: ${s.upi_id}\n` : '') + `Invoice: ${this.invoiceLink(b)}`;
    return H.waLink(b.guest_phone, text);
  },
};
