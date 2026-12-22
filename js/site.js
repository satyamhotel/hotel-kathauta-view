/* Photo viewer (click any room / gallery photo) */
window.openLightbox = function (urls, i) {
  let idx = i; const old = document.getElementById('lightbox'); if (old) old.remove();
  const box = document.createElement('div'); box.id = 'lightbox';
  box.innerHTML = '<img alt=""><button class="lb-x" aria-label="Close">×</button>' +
    (urls.length > 1 ? '<button class="lb-p" aria-label="Previous">‹</button><button class="lb-n" aria-label="Next">›</button>' : '');
  const img = box.querySelector('img'); const show = () => { img.src = urls[idx]; };
  const close = () => { box.remove(); document.removeEventListener('keydown', key); };
  const go = (d) => { idx = (idx + d + urls.length) % urls.length; show(); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  box.addEventListener('click', (e) => {
    if (e.target === box || e.target.classList.contains('lb-x')) close();
    else if (e.target.classList.contains('lb-p')) go(-1); else if (e.target.classList.contains('lb-n')) go(1);
  });
  document.addEventListener('keydown', key); show(); document.body.appendChild(box);
};
document.addEventListener('click', (e) => {
  const im = e.target.closest('[data-lbgroup] img'); if (!im) return;
  const imgs = Array.from(im.closest('[data-lbgroup]').querySelectorAll('img'));
  window.openLightbox(imgs.map((x) => x.currentSrc || x.src), imgs.indexOf(im));
});

/* Fills hotel details (name, phone, WhatsApp…) on public pages from the Settings table */
// Exact Google Maps place of the hotel (shared link: https://maps.app.goo.gl/tr2cNC5DU7bEVAUG7)
const HOTEL_MAP_SHORT = 'https://maps.app.goo.gl/tr2cNC5DU7bEVAUG7';
const HOTEL_PLACE = 'SHIV DREAM HOTEL, 3/193, Vikalp Khand, Indira Nagar, Gomti Nagar, Lucknow, Uttar Pradesh 226016';
window.HOTEL_MAP_SHORT = HOTEL_MAP_SHORT;
// Only used by Uber / Ola, which need coordinates (the other apps use the place name above)
const HOTEL_LAT = 26.85476, HOTEL_LNG = 81.0355409;
const HOTEL_MAP_EMBED = `https://www.google.com/maps?q=${encodeURIComponent(HOTEL_PLACE)}&z=17&hl=en&output=embed`;

/* Share location + "open in app" buttons under the map */
function buildMapTools(s) {
  const box = H.$('#mapTools'); if (!box) return;
  const name = s.hotel_name || 'Hotel Kathauta View';
  const addr = s.address || '';
  const ll = `${HOTEL_LAT},${HOTEL_LNG}`;
  const enc = encodeURIComponent;
  const shareLink = HOTEL_MAP_SHORT;
  const shareText = `${name}\n${addr}\n${shareLink}`;
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) { /* ignore */ } t.remove(); return ok;
    }
  };

  const P = H.platform;
  window.HOTEL_PLACE_NAME = HOTEL_PLACE;
  const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${enc(HOTEL_PLACE)}`;
  // apps that accept a destination in the link (Uber and Ola links are unchanged)
  const direct = [
    ['Google Maps', '🗺️', gmaps],
    isIOS ? ['Apple Maps', '🧭', `https://maps.apple.com/?daddr=${enc(HOTEL_PLACE)}&q=${enc(name)}`] : null,
    ['Uber', '🚕', `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff%5Bnickname%5D=${enc(name)}&dropoff%5Bformatted_address%5D=${enc(addr)}&dropoff%5Blatitude%5D=${HOTEL_LAT}&dropoff%5Blongitude%5D=${HOTEL_LNG}`],
    ['Ola', '🚖', `https://olawebcdn.com/assets/ola-universal-link.html?drop_lat=${HOTEL_LAT}&drop_lng=${HOTEL_LNG}&dsw=yes&utm_source=hotel_website`],
  ].filter(Boolean);
  // Android: send the hotel location (geo: link) straight to the app. Rapido's support is unofficial; the others are untested.
  // If an app does not accept it, come back to this page (never the Play Store). iPhone has no such link for these apps.
  const geo = `${ll}?q=${ll}(${enc(name)})`;
  const back = (app) => `${location.origin}${location.pathname}?noapp=${enc(app)}`;
  const geoApps = [
    ['Rapido', '🏍️', 'com.rapido.passenger'],
    ['inDrive', '🚗', 'sinet.startup.inDriver'],
    ['Bharat Taxi', '🚕', 'in.mobility.bharatTaxi'],
    ['Porter', '🚚', 'com.theporter.android.customerapp'],
  ];
  const viaGeo = P.android ? geoApps.map(([n, ic, pkg]) =>
    [n, ic, `intent:${geo}#Intent;scheme=geo;package=${pkg};S.browser_fallback_url=${enc(back(n))};end`]) : [];
  // Phone's own app chooser: lists only installed apps that accept a location
  const other = P.android ? [['Other apps', '📍', `geo:${geo}`]] : [];

  const tile = (n, ic, href, sameTab, scheme, copyFirst) => `<a class="app-tile" href="${H.esc(href)}"${sameTab || copyFirst ? '' : ' target="_blank" rel="noopener"'}${scheme ? ` data-scheme="${scheme}"` : ''}${copyFirst ? ' data-copy="1"' : ''}><span class="ic">${ic}</span><span>${n}</span></a>`;
  box.innerHTML = `
    <div class="map-actions">
      <button type="button" class="btn btn-primary btn-sm" id="shareLoc">📤 Share location</button>
      <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${enc(shareText)}">WhatsApp</a>
      <button type="button" class="btn btn-outline btn-sm" id="copyLoc">📋 Copy address</button>
      <a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${gmaps}">➡ Get directions</a>
      <a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${HOTEL_MAP_SHORT}">📍 Open in Google Maps</a>
    </div>
    ${isMobile ? `<div class="app-open"><b>Open in your app</b>
      <div class="app-grid">${direct.map((d) => tile(d[0], d[1], d[2])).join('')}${viaGeo.map((d) => tile(d[0], d[1], d[2], true, '', true)).join('')}${other.map((d) => tile(d[0], d[1], d[2], true)).join('')}</div>
      ${P.android ? '<p class="muted" style="font-size:12px;margin:8px 0 0">The hotel address is also copied for Rapido, inDrive, Bharat Taxi and Porter, in case you need to paste it.</p>' : ''}</div>` : ''}`;

  const missed = H.qs('noapp');
  if (missed) {
    H.toast(`Could not open ${missed}. Open it yourself and search for ${name}.`, 'ok');
    history.replaceState(null, '', location.pathname);
  }

  H.$('#shareLoc').onclick = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: name, text: `${name}\n${addr}`, url: shareLink }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    H.toast((await copy(shareText)) ? 'Location link copied — paste it anywhere to share' : 'Could not copy. Use the WhatsApp button.', 'ok');
  };
  H.$('#copyLoc').onclick = async () => { H.toast((await copy(`${name}, ${addr}`)) ? 'Address copied' : 'Could not copy', 'ok'); };
  box.addEventListener('click', async (e) => {
    const a = e.target.closest('a[data-copy]'); if (!a) return;
    if (await copy(`${name}, ${addr}`)) H.toast('Address copied — paste it in the app', 'ok');
  });
}
/* Social icons (links come from Admin > Settings > Social links) */
const SOCIALS = [
  ['social_facebook', 'Facebook', '<path d="M15 3h-2.5A4.5 4.5 0 0 0 8 7.5V10H5v4h3v7h4v-7h3l1-4h-4V7.5c0-.3.2-.5.5-.5H15z"/>'],
  ['social_instagram', 'Instagram', '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/>'],
  ['social_youtube', 'YouTube', '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/>'],
  ['social_x', 'X (Twitter)', '<path d="M4 4l16 16M20 4L4 20"/>'],
  ['social_telegram', 'Telegram', '<path d="M21 4L3 11l6 2 2 6 3-4 5 3z"/><path d="M9 13l12-9"/>'],
  ['social_linkedin', 'LinkedIn', '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7M8 7v.01M12 17v-7M12 13a3 3 0 0 1 6 0v4"/>'],
  ['social_google', 'Google reviews', '<path d="M12 21s-6-5.5-6-10a6 6 0 0 1 12 0c0 4.5-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>'],
];
function renderSocial(s) {
  const links = SOCIALS.map(([k, n, svg]) => {
    const u = String(s[k] || '').trim();
    return /^https?:\/\//i.test(u) ? `<a href="${H.esc(u)}" target="_blank" rel="noopener me" aria-label="${n}" title="${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg></a>` : '';
  }).join('');
  H.$$('[data-social]').forEach((el) => { el.innerHTML = links; });
  H.$$('[data-social-item]').forEach((el) => el.classList.toggle('hidden', !links));
}
window.applySiteSettings = async function () {
  H.notConfiguredBanner();
  const s = await H.getSettings();
  H.$$('[data-s]').forEach((el) => { const v = s[el.dataset.s]; if (v) el.textContent = v; });
  const tel = H.$('#telLink'); if (tel) tel.href = 'tel:' + H.digits(s.phone);
  H.$$('.telLink').forEach((a) => { a.href = 'tel:' + H.digits(s.phone); });
  const mail = H.$('#mailLink'); if (mail) mail.href = 'mailto:' + s.email;
  H.$$('.waLink').forEach((a) => { a.href = H.waLink(s.whatsapp_number, `Hello ${s.hotel_name}, I want to enquire about a room booking.`); });
  renderSocial(s);
  const yr = H.$('#yr'); if (yr) yr.textContent = new Date().getFullYear();
  const map = H.$('#mapBox');
  if (map) {
    // exact hotel location (Admin > Settings > "Google Maps embed URL" can still override this)
    const src = s.map_embed_url || HOTEL_MAP_EMBED;
    map.innerHTML = `<iframe src="${H.esc(src)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map"></iframe>`;
    buildMapTools(s);
  }
  return s;
};

/* "Get Direction": on phones show the app list (same tiles as under the map); elsewhere the link opens Google Maps */
document.querySelectorAll('.dirBtn').forEach((btn) => btn.addEventListener('click', (e) => {
  const grid = document.querySelector('#mapTools .app-grid');
  if (!grid) return;
  e.preventDefault();
  const box = document.createElement('div');
  box.className = 'dir-sheet';
  box.innerHTML = `<div class="dir-panel" role="dialog" aria-label="Get directions"><b>Get directions with</b><div class="app-grid">${grid.innerHTML}</div><button type="button" class="btn btn-outline btn-block">Close</button></div>`;
  box.addEventListener('click', (ev) => {
    if (ev.target.closest('a[data-copy]') && navigator.clipboard) navigator.clipboard.writeText(HOTEL_PLACE).catch(() => {});
    if (ev.target === box || ev.target.closest('button, a')) setTimeout(() => box.remove(), 100);
  });
  document.body.appendChild(box);
}));
