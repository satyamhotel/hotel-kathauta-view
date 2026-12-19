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

  // apps that accept a destination in the link
  const direct = [
    ['Google Maps', '🗺️', `https://www.google.com/maps/dir/?api=1&destination=${enc(HOTEL_PLACE)}`],
    isIOS ? ['Apple Maps', '🧭', `https://maps.apple.com/?daddr=${enc(HOTEL_PLACE)}&q=${enc(name)}`] : null,
    ['Waze', '🚙', `https://waze.com/ul?q=${enc(HOTEL_PLACE)}&navigate=yes`],
    ['Uber', '🚕', `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff%5Bnickname%5D=${enc(name)}&dropoff%5Bformatted_address%5D=${enc(addr)}&dropoff%5Blatitude%5D=${HOTEL_LAT}&dropoff%5Blongitude%5D=${HOTEL_LNG}`],
    ['Ola', '🚖', `https://olawebcdn.com/assets/ola-universal-link.html?drop_lat=${HOTEL_LAT}&drop_lng=${HOTEL_LNG}&dsw=yes&utm_source=hotel_website`],
  ].filter(Boolean);
  // apps without a public "destination" link: we copy the address, then open the app (paste it there)
  const viaCopy = [
    ['Rapido', '🏍️', 'https://www.rapido.bike/'],
    ['Porter', '🚚', 'https://porter.in/'],
    ['Zomato', '🍽️', 'https://www.zomato.com/'],
    ['Swiggy', '🛵', 'https://www.swiggy.com/'],
    ['Blinkit', '🛒', 'https://blinkit.com/'],
    ['Zepto', '⚡', 'https://www.zeptonow.com/'],
  ];

  const tile = (n, ic, href, copyFirst) => `<a class="app-tile" href="${H.esc(href)}" target="_blank" rel="noopener"${copyFirst ? ' data-copy="1"' : ''}><span class="ic">${ic}</span><span>${n}</span></a>`;
  box.innerHTML = `
    <div class="map-actions">
      <button type="button" class="btn btn-primary btn-sm" id="shareLoc">📤 Share location</button>
      <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${enc(shareText)}">WhatsApp</a>
      <button type="button" class="btn btn-outline btn-sm" id="copyLoc">📋 Copy address</button>
      <a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${direct[0][2]}">➡ Get directions</a>
      <a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${HOTEL_MAP_SHORT}">📍 Open in Google Maps</a>
    </div>
    ${isMobile ? `<div class="app-open"><b>Open in your app</b>
      <div class="app-grid">${direct.map((d) => tile(d[0], d[1], d[2], false)).join('')}${viaCopy.map((d) => tile(d[0], d[1], d[2], true)).join('')}</div>
      <p class="muted" style="font-size:12px;margin:8px 0 0">For Rapido, Porter, Zomato, Swiggy, Blinkit and Zepto the hotel address is copied — just paste it as your drop / delivery address in the app.</p></div>` : ''}`;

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
window.applySiteSettings = async function () {
  H.notConfiguredBanner();
  const s = await H.getSettings();
  H.$$('[data-s]').forEach((el) => { const v = s[el.dataset.s]; if (v) el.textContent = v; });
  const tel = H.$('#telLink'); if (tel) tel.href = 'tel:' + H.digits(s.phone);
  H.$$('.telLink').forEach((a) => { a.href = 'tel:' + H.digits(s.phone); });
  const mail = H.$('#mailLink'); if (mail) mail.href = 'mailto:' + s.email;
  H.$$('.waLink').forEach((a) => { a.href = H.waLink(s.whatsapp_number, `Hello ${s.hotel_name}, I want to enquire about a room booking.`); });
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
