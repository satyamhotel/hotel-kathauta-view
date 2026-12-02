(async function () {
  await Admin.guard('menu');
  const { $, esc, num } = H;
  let rows = [];

  async function load() {
    const { data, error } = await sb.from('menu_items').select('*').order('cat_order').order('sort_order').order('id');
    if (error) { $('#setupBox').classList.remove('hidden'); $('#menuBox').innerHTML = `<div class="loader">${esc(H.errMsg(error))}</div>`; return; }
    rows = H.fixDeep(data || []);
    $('#catList').innerHTML = Array.from(new Set(rows.map((r) => r.category))).map((c) => `<option value="${esc(c)}">`).join('');
    render();
  }

  function render() {
    const q = $('#mQ').value.trim().toLowerCase();
    const list = rows.filter((r) => !q || (r.name + ' ' + r.category).toLowerCase().includes(q));
    const cats = [];
    list.forEach((r) => { if (!cats.includes(r.category)) cats.push(r.category); });
    $('#menuBox').innerHTML = cats.map((c) => `
      <h3 style="margin:16px 0 6px;color:var(--maroon)">${Menu.icon(c)} ${esc(c)}</h3>
      <div class="table-wrap"><table class="data menu-edit">
        <thead><tr><th>Dish</th><th style="width:110px">Price ₹</th><th>Note</th><th style="width:70px">Active</th><th style="width:130px"></th></tr></thead>
        <tbody>${list.filter((r) => r.category === c).map((r) => `<tr data-id="${r.id}" class="${r.active ? '' : 'inactive'}">
          <td><input data-f="name" value="${esc(r.name)}"></td>
          <td><input data-f="price" type="number" min="0" step="1" value="${num(r.price)}"></td>
          <td><input data-f="note" value="${esc(r.note || '')}"></td>
          <td style="text-align:center"><input data-f="active" type="checkbox" ${r.active ? 'checked' : ''} style="width:auto"></td>
          <td><button class="btn btn-primary btn-xs" data-act="save">Save</button> <button class="btn btn-danger btn-xs" data-act="del">Delete</button></td></tr>`).join('')}</tbody>
      </table></div>`).join('') || '<div class="loader">No dishes yet.</div>';
  }

  $('#menuBox').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const tr = btn.closest('tr'), id = +tr.dataset.id, r = rows.find((x) => x.id === id);
    if (btn.dataset.act === 'save') {
      const patch = {
        name: tr.querySelector('[data-f=name]').value.trim(), price: Math.max(0, num(tr.querySelector('[data-f=price]').value)),
        note: tr.querySelector('[data-f=note]').value.trim(), active: tr.querySelector('[data-f=active]').checked,
      };
      if (!patch.name) return H.toast('Dish name is required', 'err');
      if (patch.active && patch.price <= 0) H.toast('Price is 0, so guests will not see this dish until you set a price.', 'err');
      const { error } = await sb.from('menu_items').update(patch).eq('id', id);
      if (error) return H.toast(H.errMsg(error), 'err');
      Object.assign(r, patch); Menu.clear(); H.toast('Saved ' + patch.name); render();
    } else if (btn.dataset.act === 'del') {
      if (!confirm(`Delete "${r.name}" from the menu?\n(Old bills are not affected. Tip: untick Active to just hide it.)`)) return;
      const { error } = await sb.from('menu_items').delete().eq('id', id);
      if (error) return H.toast(H.errMsg(error), 'err');
      rows = rows.filter((x) => x.id !== id); Menu.clear(); H.toast('Deleted'); render();
    }
  });
  $('#mQ').addEventListener('input', render);

  $('#addBtn').onclick = async () => {
    const category = $('#nCat').value.trim(), name = $('#nName').value.trim(), price = num($('#nPrice').value);
    if (!category || !name) return H.toast('Category and dish name are required', 'err');
    const same = rows.filter((r) => r.category === category);
    const cat_order = same.length ? same[0].cat_order : Math.max(0, ...rows.map((r) => r.cat_order)) + 1;
    const sort_order = Math.max(0, ...same.map((r) => r.sort_order)) + 1;
    const { error } = await sb.from('menu_items').insert({ category, cat_order, sort_order, name, price, note: $('#nNote').value.trim(), active: price > 0 });
    if (error) return H.toast(H.errMsg(error), 'err');
    ['#nName', '#nPrice', '#nNote'].forEach((x) => { $(x).value = ''; });
    Menu.clear(); H.toast('Added ' + name); load();
  };

  load();
})();
