/* Shared helpers used by every page */
(function () {
  const cfg = window.APP_CONFIG || {};
  const configured = cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes('YOUR-PROJECT') &&
                     cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('YOUR-');

  window.sb = configured && window.supabase
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

  const H = {};
  H.configured = !!window.sb;
  // Repairs text that was saved with the wrong encoding, e.g. "â€“" instead of "–" or "Ã—" instead of "×"
  const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  const BAD_ENC = /[\u00C2-\u00F4][\u0080-\u00BF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]/;
  H.fixText = (s) => {
    if (typeof s !== 'string' || !BAD_ENC.test(s)) return s;
    try {
      const bytes = [];
      for (const ch of s) {
        const c = ch.codePointAt(0);
        if (c < 0x100) bytes.push(c); else if (CP1252[c] !== undefined) bytes.push(CP1252[c]); else return s;
      }
      return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
    } catch (e) { return s; }
  };
  H.fixDeep = (v) => {
    if (typeof v === 'string') return H.fixText(v);
    if (Array.isArray(v)) return v.map(H.fixDeep);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = H.fixDeep(v[k]); return o; }
    return v;
  };
  H.$ = (s, r = document) => r.querySelector(s);
  H.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  H.esc = (v) => H.fixText(String(v ?? '')).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  H.num = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
  H.round2 = (n) => Math.round((H.num(n) + Number.EPSILON) * 100) / 100;
  H.money = (n) => H.num(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  H.inr = (n) => '₹' + H.money(n);
  H.inr0 = (n) => '₹' + H.num(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  H.digits = (s) => String(s || '').replace(/\D/g, '');

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  H.fmtDate = (d) => {
    if (!d) return '—';
    const [y, m, day] = String(d).slice(0, 10).split('-').map(Number);
    return `${String(day).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
  };
  // today's date in India as YYYY-MM-DD
  H.todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  H.addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  H.nights = (a, b) => (a && b) ? Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5) : 0;

  H.amountInWords = (amount) => {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
      'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = (n) => n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    const three = (n) => { const h = Math.floor(n / 100), r = n % 100; return (h ? ones[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); };
    const words = (n) => {
      if (n === 0) return 'Zero';
      const out = [];
      const cr = Math.floor(n / 1e7); n %= 1e7;
      const lk = Math.floor(n / 1e5); n %= 1e5;
      const th = Math.floor(n / 1e3); n %= 1e3;
      if (cr) out.push(words(cr) + ' Crore');
      if (lk) out.push(two(lk) + ' Lakh');
      if (th) out.push(two(th) + ' Thousand');
      if (n) out.push(three(n));
      return out.join(' ');
    };
    const v = H.round2(Math.abs(amount));
    const rupees = Math.floor(v), paise = Math.round((v - rupees) * 100);
    return 'Rupees ' + words(rupees) + (paise ? ' and ' + two(paise) + ' Paise' : '') + ' Only';
  };

  H.waLink = (number, text) => {
    let n = H.digits(number);
    if (n.length === 10) n = '91' + n;
    if (n.length === 11 && n.startsWith('0')) n = '91' + n.slice(1);
    return `https://wa.me/${n}?text=${encodeURIComponent(text || '')}`;
  };

  // UPI payment link with amount pre-filled (opens GPay/PhonePe/Paytm on phones)
  H.upiLink = (s, b, amount) => {
    const p = new URLSearchParams({
      pa: String(s.upi_id || '').trim(),
      pn: String(s.hotel_name || 'Hotel').slice(0, 40),
      am: H.num(amount).toFixed(2),
      cu: 'INR',
      tn: ('Invoice ' + (b.invoice_no || '')).slice(0, 50),
    });
    // keep "@" readable — some UPI apps reject an encoded UPI ID
    return 'upi://pay?' + p.toString().replace(/\+/g, '%20').replace(/%40/g, '@');
  };
  // Coupon check (display only — the database re-checks the code and price when the booking is saved)
  H.coupon = (s, code) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return { ok: false, empty: true };
    const real = String((s && s.coupon_code) || '').trim().toUpperCase();
    const pct = H.num(s && s.coupon_percent);
    if (s && s.coupon_enabled && real && c === real && pct > 0) return { ok: true, code: real, percent: pct };
    return { ok: false };
  };
  H.isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  H.toast = (msg, type = 'ok') => {
    let box = document.getElementById('toast-box');
    if (!box) { box = document.createElement('div'); box.id = 'toast-box'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast toast-' + type;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 4200);
  };

  H.errMsg = (e) => {
    const m = (e && (e.message || e.error_description || e.hint)) || String(e || 'Something went wrong');
    return m.replace(/^.*?ERROR:\s*/, '');
  };

  H.notConfiguredBanner = () => {
    if (H.configured) return;
    const b = document.createElement('div');
    b.className = 'config-banner';
    b.innerHTML = '⚠️ Database not connected yet. Open <b>js/config.js</b> and add your Supabase URL and key (see README).';
    document.body.prepend(b);
  };

  let settingsCache = null;
  H.getSettings = async () => {
    if (settingsCache) return settingsCache;
    if (!H.configured) return H.DEFAULT_SETTINGS;
    const { data, error } = await sb.from('settings').select('*').eq('id', 1).single();
    if (error) { console.error(error); return H.DEFAULT_SETTINGS; }
    settingsCache = H.fixDeep(data);
    return settingsCache;
  };
  H.clearSettingsCache = () => { settingsCache = null; };

  H.DEFAULT_SETTINGS = {
    hotel_name: 'Hotel Kathauta View', tagline: 'Comfortable stays in the heart of Gomti Nagar, Lucknow',
    owner_name: 'Satyam Shukla', address: '3/193 Vikalp Khand, Gomti Nagar, Lucknow, Uttar Pradesh – 226016',
    phone: '099199 03898', email: 'hotelkathautav@gmail.com', whatsapp_number: '919919903898',
    gstin: '', gst_enabled: false, gst_percent: 5, upi_id: '', invoice_prefix: 'HKV/2026-27/',
    check_in_time: '12:00 PM', check_out_time: '11:00 AM', extra_mattress_price: 500, coupon_code: 'HKV10', coupon_percent: 10, coupon_enabled: true, map_embed_url: '',
    food_invoice_prefix: 'HKV/FOOD/2026-27/', next_food_invoice_no: 1, food_gst_enabled: false, food_gst_percent: 5,
    terms: 'Check-in time is 12:00 PM and check-out time is 11:00 AM.\nA valid government photo ID is required for every guest at check-in.\nLate check-out is subject to availability and may be chargeable.\nAny damage to hotel property will be charged to the guest.\nCancellation is allowed only within 24 hours of booking. To cancel, contact the hotel on WhatsApp or call. After 24 hours the booking cannot be cancelled.',
  };

  // Cancellation is allowed only within 24 hours of booking (by contacting the hotel on WhatsApp / call)
  H.CANCEL_HOURS = 24;
  H.cancelWindow = (createdAt) => {
    const t = new Date(createdAt).getTime();
    if (!t) return { open: false, hoursLeft: 0 };
    const left = t + H.CANCEL_HOURS * 3600e3 - Date.now();
    return { open: left > 0, hoursLeft: Math.max(left / 3600e3, 0) };
  };

  H.qs = (k) => new URLSearchParams(location.search).get(k);

  window.H = H;
})();

/* Open links straight in the installed app on phones (desktop keeps normal web links) */
(function () {
  const ua = navigator.userAgent || '';
  const android = /Android/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  // Android intent: opens the app; fallback (optional) is used only if the app is missing, else Play Store
  const intent = (path, scheme, pkg, fallback) => `intent://${path}#Intent;scheme=${scheme};package=${pkg};${fallback ? 'S.browser_fallback_url=' + encodeURIComponent(fallback) + ';' : ''}end`;
  const SOCIAL = { 'instagram.com': 'com.instagram.android', 'facebook.com': 'com.facebook.katana', 'youtube.com': 'com.google.android.youtube', 'x.com': 'com.twitter.android', 'twitter.com': 'com.twitter.android', 't.me': 'org.telegram.messenger', 'linkedin.com': 'com.linkedin.android' };

  // iPhone: try the app's own link, go to the fallback if nothing opened
  const openIOS = (url, fallback) => {
    const t = setTimeout(() => { if (!document.hidden) location.href = fallback; }, 2000);
    const stop = () => clearTimeout(t);
    window.addEventListener('pagehide', stop, { once: true });
    document.addEventListener('visibilitychange', stop, { once: true });
    location.href = url;
  };

  const route = (href) => {
    let u; try { u = new URL(href, location.href); } catch (e) { return null; }
    const host = u.hostname.replace(/^(www|m)\./, ''), path = u.host + u.pathname + u.search;
    if (host === 'wa.me') {
      const q = new URLSearchParams(), num = u.pathname.replace(/\D/g, '');
      if (num) q.set('phone', num);
      if (u.searchParams.get('text')) q.set('text', u.searchParams.get('text'));
      return { url: 'whatsapp://send?' + q.toString().replace(/\+/g, '%20'), fallback: href };
    }
    const isMap = host === 'maps.app.goo.gl' || (host === 'google.com' && u.pathname.startsWith('/maps'));
    if (isMap) {
      if (android) return { url: intent(path, 'https', 'com.google.android.apps.maps', href) };
      const dest = u.searchParams.get('destination');
      const q = encodeURIComponent(dest || window.HOTEL_PLACE_NAME || 'Hotel Kathauta View, Lucknow');
      return { url: dest ? `comgooglemaps://?daddr=${q}&directionsmode=driving` : `comgooglemaps://?q=${q}`, fallback: href };
    }
    if (host === 'maps.apple.com') return ios ? { url: 'maps://' + u.search } : null;
    if (SOCIAL[host]) return { url: android ? intent(path, 'https', SOCIAL[host], href) : href };
    return null;
  };

  document.addEventListener('click', (e) => {
    if (!(android || ios) || e.defaultPrevented) return;
    const a = e.target.closest('a[href]'); if (!a) return;
    if (a.dataset.scheme) { e.preventDefault(); openIOS(a.dataset.scheme, a.href); return; }
    const r = route(a.getAttribute('href')); if (!r) return;
    e.preventDefault();
    if (ios && r.fallback) openIOS(r.url, r.fallback); else location.href = r.url;
  });

  H.platform = { android, ios, intent };
})();
