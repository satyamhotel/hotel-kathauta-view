/* Guest reviews: list approved reviews + verified-guest review form */
(function () {
  const sec = H.$('#reviews'); if (!sec) return;
  const list = H.$('#revList'), score = H.$('#revScore'), form = H.$('#revForm'), openBtn = H.$('#revOpen');
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const stars = (n) => `<span class="stars" aria-label="${n} out of 5 stars">${'★'.repeat(Math.round(n))}<span class="off">${'★'.repeat(5 - Math.round(n))}</span></span>`;

  async function load() {
    if (!H.configured) { list.innerHTML = '<p class="muted center">Reviews will appear here soon.</p>'; openBtn.classList.add('hidden'); return; }
    const { data, error } = await sb.rpc('get_reviews');
    if (error || !data) {
      console.warn('Could not load reviews:', H.errMsg(error));
      list.innerHTML = '<p class="muted center">Reviews will appear here soon.</p>'; openBtn.classList.add('hidden'); return;
    }
    const { count, average, reviews } = H.fixDeep(data);
    score.innerHTML = count
      ? `<div class="big">${average}</div><div>${stars(average)}<div class="muted" style="font-size:13px">Based on ${count} guest review${count > 1 ? 's' : ''}</div></div>`
      : '<div class="muted">No reviews yet — be the first to share your stay.</div>';
    list.innerHTML = (reviews || []).map((r) => {
      const d = r.stay_month ? new Date(r.stay_month + 'T00:00:00') : null;
      const when = d ? `Stayed in ${MON[d.getMonth()]} ${d.getFullYear()}` : '';
      return `<article class="rev-card">
        <div class="rev-head"><span class="avatar">${H.esc((r.guest_name || '?').charAt(0).toUpperCase())}</span>
          <div><b>${H.esc(r.guest_name)}</b><div class="muted" style="font-size:12px">${H.esc(when)} · ✔ Verified stay</div></div></div>
        ${stars(r.rating)}
        <p>${H.esc(r.comment)}</p>
        ${r.owner_reply ? `<div class="rev-reply"><b>Reply from the hotel</b><br>${H.esc(r.owner_reply)}</div>` : ''}
      </article>`;
    }).join('');
  }

  // star picker
  let rating = 0;
  const pick = H.$('#starPick'), txt = H.$('#starTxt');
  const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  const paint = (n) => { H.$$('button', pick).forEach((b) => { b.classList.toggle('on', +b.dataset.v <= n); b.setAttribute('aria-checked', +b.dataset.v === rating ? 'true' : 'false'); }); txt.textContent = WORDS[n] || ''; };
  pick.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; rating = +b.dataset.v; paint(rating); });
  pick.addEventListener('mouseover', (e) => { const b = e.target.closest('button'); if (b) paint(+b.dataset.v); });
  pick.addEventListener('mouseleave', () => paint(rating));

  openBtn.onclick = () => { form.classList.toggle('hidden'); if (!form.classList.contains('hidden')) { form.scrollIntoView({ behavior: 'smooth', block: 'center' }); H.$('#rvInv').focus(); } };
  H.$('#revCancel').onclick = () => form.classList.add('hidden');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = H.$('#revSend');
    if (!rating) return H.toast('Please select a star rating', 'err');
    btn.disabled = true; btn.textContent = 'Submitting…';
    const { error } = await sb.rpc('submit_review', {
      p_invoice: H.$('#rvInv').value, p_phone: H.$('#rvPhone').value, p_rating: rating, p_comment: H.$('#rvText').value,
    });
    btn.disabled = false; btn.textContent = 'Submit review';
    if (error) return H.toast(H.errMsg(error), 'err');
    form.reset(); rating = 0; paint(0); form.classList.add('hidden');
    H.toast('Thank you! Your review will appear after the hotel approves it.', 'ok');
  });

  load();
})();
