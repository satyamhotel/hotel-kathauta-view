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
const HOTEL_MAP_LINK = 'https://www.google.com/maps?q=26.85476,81.0355409&z=17&hl=en';
window.applySiteSettings = async function () {
  H.notConfiguredBanner();
  const s = await H.getSettings();
  H.$$('[data-s]').forEach((el) => { const v = s[el.dataset.s]; if (v) el.textContent = v; });
  const tel = H.$('#telLink'); if (tel) tel.href = 'tel:' + H.digits(s.phone);
  const mail = H.$('#mailLink'); if (mail) mail.href = 'mailto:' + s.email;
  H.$$('.waLink').forEach((a) => { a.href = H.waLink(s.whatsapp_number, `Hello ${s.hotel_name}, I want to enquire about a room booking.`); });
  const yr = H.$('#yr'); if (yr) yr.textContent = new Date().getFullYear();
  const map = H.$('#mapBox');
  if (map) {
    // exact hotel location (Admin > Settings > "Google Maps embed URL" can still override this)
    const src = s.map_embed_url || (HOTEL_MAP_LINK + '&output=embed');
    map.innerHTML = `<iframe src="${H.esc(src)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map"></iframe>`;
  }
  return s;
};
