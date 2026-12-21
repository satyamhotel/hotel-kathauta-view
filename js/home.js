(async function () {
  window.__homeJs = true;
  const s = await applySiteSettings();

  // search widget defaults
  const ci = H.$('#sCi'), co = H.$('#sCo');
  if (ci && co) {
  const today = H.todayIST();
  ci.min = today; ci.value = today;
  co.min = H.addDays(today, 1); co.value = H.addDays(today, 1);
  ci.addEventListener('change', () => {
    co.min = H.addDays(ci.value, 1);
    if (co.value <= ci.value) co.value = H.addDays(ci.value, 1);
  });
  H.$('#searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    location.href = `/booking?ci=${ci.value}&co=${co.value}&g=${H.$('#sG').value}`;
  });
  }

  // coupon banner (only if a coupon is active in Settings)
  const promo = H.$('#promo');
  if (promo && s.coupon_enabled && s.coupon_code && H.num(s.coupon_percent) > 0) {
    promo.innerHTML = `🎁 Use code <b>${H.esc(String(s.coupon_code).toUpperCase())}</b> while booking and get <b>${H.num(s.coupon_percent)}% off</b>`;
    promo.classList.remove('hidden');
  }

  // rooms
  const grid = H.$('#roomsGrid');
  if (!grid) return;
  // The four room cards in index.html are plain HTML (for search engines and slow connections).
  // If the database is not connected or fails, they stay on screen; otherwise live rooms replace them.
  if (!H.configured) return;
  const { data, error } = await sb.from('room_categories').select('*').eq('active', true).order('sort_order');
  if (error) { console.warn('Could not load rooms:', H.errMsg(error)); return; }
  grid.innerHTML = data.map((c) => {
    const pics = [c.image_url].concat(c.gallery || []).filter(Boolean);
    if (!pics.length) pics.push('assets/rooms/placeholder.svg');
    return `
    <article class="room-card">
      <div class="room-img" data-lbgroup>
        <div class="slides">${pics.map((u, i) => `<img src="${H.esc(u)}" alt="${H.esc(c.name)} room at Hotel Kathauta View, Gomti Nagar Lucknow — photo ${i + 1}" ${i ? 'loading="lazy"' : ''}>`).join('')}</div>
        ${pics.length > 1 ? `<button class="sl-btn prev" type="button" aria-label="Previous photo">‹</button><button class="sl-btn next" type="button" aria-label="Next photo">›</button><span class="sl-count">1 / ${pics.length}</span>` : ''}
        <span class="room-type">${H.esc(c.room_type)}</span></div>
      <div class="room-body">
        <h3>${H.esc(c.name)}</h3>
        <div class="room-meta">👤 Up to ${c.max_guests} guests · ${H.esc(c.room_type)}</div>
        <p class="muted" style="font-size:14px;margin:0 0 8px">${H.esc(c.description)}</p>
        <div class="chips">${(c.amenities || []).map((a) => `<span class="chip">${H.esc(a)}</span>`).join('')}</div>
        <div class="room-foot">
          <div class="price">${H.inr0(c.price_per_night)} <small>/ night</small></div>
          <a class="btn btn-primary" href="/booking?cat=${encodeURIComponent(c.slug)}" aria-label="Book ${H.esc(c.name)} room">Book Now</a>
        </div>
      </div>
    </article>`; }).join('') || '<div class="loader">No rooms listed yet.</div>';

  // live "sold out today" label on the room cards
  const showToday = async () => {
    const today = H.todayIST();
    const { data: av } = await sb.rpc('get_availability', { p_check_in: today, p_check_out: H.addDays(today, 1) });
    if (!av) return;
    H.$$('.room-card', grid).forEach((card, i) => {
      const r = av.find((x) => x.category_id === data[i].id); if (!r) return;
      let tag = card.querySelector('.today-tag');
      if (!tag) { tag = document.createElement('div'); tag.className = 'room-meta today-tag'; card.querySelector('h3').after(tag); }
      tag.textContent = r.available > 0 ? `🟢 ${r.available} available today` : '🔴 Sold out today';
    });
  };
  showToday();
  setInterval(() => { if (!document.hidden) showToday(); }, 60000);

  // photo slider arrows + counter
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.sl-btn'); if (!b) return;
    const sl = b.parentElement.querySelector('.slides');
    sl.scrollBy({ left: (b.classList.contains('next') ? 1 : -1) * sl.clientWidth, behavior: 'smooth' });
  });
  grid.addEventListener('scroll', (e) => {
    const sl = e.target; if (!sl.classList || !sl.classList.contains('slides')) return;
    const n = sl.children.length, i = Math.round(sl.scrollLeft / sl.clientWidth) + 1;
    const c = sl.parentElement.querySelector('.sl-count'); if (c) c.textContent = `${Math.min(i, n)} / ${n}`;
  }, true);
})();
