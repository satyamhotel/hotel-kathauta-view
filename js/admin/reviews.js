(async function () {
  await Admin.guard('reviews');
  const list = H.$('#list'), fS = H.$('#fStatus');
  const stars = (n) => `<span style="color:var(--gold);letter-spacing:2px;font-size:18px">${'★'.repeat(n)}<span style="color:#ddd3c3">${'★'.repeat(5 - n)}</span></span>`;
  const LABEL = { pending: ['Waiting', 'var(--warn)'], approved: ['On website', 'var(--ok)'], hidden: ['Hidden', 'var(--muted)'] };
  let rows = [];

  async function load() {
    list.innerHTML = '<div class="loader">Loading…</div>';
    const { data, error } = await sb.from('reviews').select('*, bookings(invoice_no, guest_name, guest_phone)').order('created_at', { ascending: false });
    if (error) { console.error(error); H.$('#setupBanner').classList.remove('hidden'); list.innerHTML = ''; return; }
    rows = H.fixDeep(data); render();
  }
  function render() {
    const f = fS.value, shown = rows.filter((r) => !f || r.status === f);
    const pend = rows.filter((r) => r.status === 'pending').length;
    document.title = (pend ? `(${pend}) ` : '') + 'Reviews | Kathauta View Admin';
    if (!shown.length) { list.innerHTML = '<div class="card muted">No reviews here yet.</div>'; return; }
    list.innerHTML = shown.map((r) => {
      const bk = r.bookings || {}, [lab, col] = LABEL[r.status] || ['', ''];
      return `<div class="card" data-id="${r.id}">
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
          <div><b>${H.esc(r.guest_name)}</b> ${stars(r.rating)}</div>
          <span style="font-weight:600;color:${col}">${lab}</span></div>
        <div class="muted" style="font-size:12.5px;margin:2px 0 8px">Invoice ${H.esc(bk.invoice_no || '—')} · ${H.esc(bk.guest_name || '')} · ${H.esc(bk.guest_phone || '')} · ${H.fmtDate(r.created_at)}</div>
        <p style="margin:0 0 8px;overflow-wrap:anywhere">${H.esc(r.comment)}</p>
        ${r.owner_reply ? `<div class="notice" style="margin:0 0 10px"><b>Your reply:</b> ${H.esc(r.owner_reply)}</div>` : ''}
        <div class="inline" style="flex-wrap:wrap;gap:8px">
          ${r.status !== 'approved' ? '<button class="btn btn-primary btn-xs" data-a="approved">✔ Approve</button>' : ''}
          ${r.status !== 'hidden' ? '<button class="btn btn-light btn-xs" data-a="hidden">Hide</button>' : ''}
          <button class="btn btn-light btn-xs" data-a="reply">💬 ${r.owner_reply ? 'Edit reply' : 'Reply'}</button>
          <button class="btn btn-danger btn-xs" data-a="del">Delete</button>
        </div></div>`;
    }).join('');
  }

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-a]'); if (!btn) return;
    const id = btn.closest('[data-id]').dataset.id, r = rows.find((x) => x.id === id), a = btn.dataset.a;
    let res;
    if (a === 'approved' || a === 'hidden') res = await sb.from('reviews').update({ status: a }).eq('id', id);
    else if (a === 'reply') {
      const t = prompt('Reply shown under this review (leave empty to remove):', r.owner_reply || '');
      if (t === null) return;
      res = await sb.from('reviews').update({ owner_reply: t.trim().slice(0, 500) }).eq('id', id);
    } else if (a === 'del') {
      if (!confirm('Delete this review permanently? The guest will then be able to submit a new one.')) return;
      res = await sb.from('reviews').delete().eq('id', id);
    }
    if (res && res.error) return H.toast(H.errMsg(res.error), 'err');
    H.toast('Saved', 'ok'); load();
  });
  fS.onchange = render; H.$('#refreshBtn').onclick = load;
  load();
})();
