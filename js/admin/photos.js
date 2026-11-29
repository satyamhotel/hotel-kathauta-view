/* Room photo manager for the admin panel
   - add photos from your phone / computer (auto-resized, stored in Supabase Storage bucket "room-images")
   - edit (rotate, flip, crop, zoom, brightness, contrast, colour), replace, delete, re-order, choose cover
   Nothing is uploaded or deleted until you press Save on the room card. */
window.Photos = (function () {
  const BUCKET = 'room-images';
  const MAX_SIDE = 1600;      // saved photo: longest side in pixels
  const QUALITY = 0.85;       // JPEG quality
  const resolveUrl = (u) => (!u ? '' : /^(https?:|blob:|data:)/.test(u) ? u : '../' + u);
  const publicBase = () => sb.storage.from(BUCKET).getPublicUrl('x').data.publicUrl.replace(/x$/, '');
  const storagePath = (u) => { const b = publicBase(); return u && u.startsWith(b) ? decodeURIComponent(u.slice(b.length).split('?')[0]) : null; };

  /* ---------- image helpers ---------- */
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      let obj = null;
      if (src instanceof Blob) { obj = URL.createObjectURL(src); im.src = obj; }
      else { im.crossOrigin = 'anonymous'; im.src = src; }
      im.onload = () => resolve({ im, done: () => obj && URL.revokeObjectURL(obj) });
      im.onerror = () => { if (obj) URL.revokeObjectURL(obj); reject(new Error('Could not read this image. Please use a JPG or PNG photo.')); };
    });
  }
  const toBlob = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not save image'))), 'image/jpeg', QUALITY));

  // resize without opening the editor
  async function autoResize(file) {
    const { im, done } = await loadImage(file);
    try {
      const k = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      return await toBlob(c);
    } finally { done(); }
  }

  // brightness / contrast / saturation (-100..100) applied pixel by pixel (works on every browser incl. iPhone)
  function adjust(ctx, w, h, br, ct, sa) {
    if (!br && !ct && !sa) return;
    const d = ctx.getImageData(0, 0, w, h), p = d.data;
    const add = br * 2.55, c255 = ct * 2.55, f = (259 * (c255 + 255)) / (255 * (259 - c255)), s = 1 + sa / 100;
    for (let i = 0; i < p.length; i += 4) {
      let r = p[i], g = p[i + 1], b = p[i + 2];
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * s; g = gray + (g - gray) * s; b = gray + (b - gray) * s;
      r = f * (r + add - 128) + 128; g = f * (g + add - 128) + 128; b = f * (b + add - 128) + 128;
      p[i] = r < 0 ? 0 : r > 255 ? 255 : r; p[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g; p[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    ctx.putImageData(d, 0, 0);
  }

  /* ---------- the photo editor (popup) ---------- */
  // src: File/Blob or image URL.  Resolves with a JPEG Blob, or null if cancelled.
  async function openEditor(src, title) {
    const { im, done } = await loadImage(src);
    return new Promise((resolve) => {
      let rot = 0, flip = false, ratio = 4 / 3, zoom = 1, cx = 0.5, cy = 0.5, br = 0, ct = 0, sa = 0;
      let base = document.createElement('canvas');

      const box = document.createElement('div');
      box.className = 'pe-modal';
      box.innerHTML = `
        <div class="pe-box" role="dialog" aria-label="Edit photo">
          <div class="pe-head"><b>${H.esc(title || 'Edit photo')}</b><button type="button" class="pe-x" data-c aria-label="Close">×</button></div>
          <div class="pe-stage"><canvas></canvas></div>
          <p class="pe-hint">Drag the photo to move it inside the frame.</p>
          <div class="pe-tools">
            <div class="pe-btns">
              <button type="button" class="btn btn-light btn-xs" data-t="rl">⟲ Rotate left</button>
              <button type="button" class="btn btn-light btn-xs" data-t="rr">⟳ Rotate right</button>
              <button type="button" class="btn btn-light btn-xs" data-t="fx">⇋ Flip</button>
              <button type="button" class="btn btn-light btn-xs" data-t="reset">Reset</button>
            </div>
            <label>Crop shape
              <select data-k="ratio">
                <option value="1.3333">Standard 4:3 (best for website)</option>
                <option value="1.7778">Wide 16:9</option>
                <option value="1">Square 1:1</option>
                <option value="0.75">Portrait 3:4</option>
                <option value="0">Full photo (no crop)</option>
              </select></label>
            <label>Zoom <input type="range" data-k="zoom" min="1" max="3" step="0.01" value="1"></label>
            <label>Brightness <input type="range" data-k="br" min="-60" max="60" step="1" value="0"></label>
            <label>Contrast <input type="range" data-k="ct" min="-60" max="60" step="1" value="0"></label>
            <label>Colour <input type="range" data-k="sa" min="-100" max="100" step="1" value="0"></label>
          </div>
          <div class="pe-foot">
            <button type="button" class="btn btn-light" data-c>Cancel</button>
            <button type="button" class="btn btn-primary" data-ok>Use this photo</button>
          </div>
        </div>`;
      document.body.appendChild(box);
      document.body.style.overflow = 'hidden';
      const cv = box.querySelector('canvas'), ctx = cv.getContext('2d');

      function buildBase() {
        const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight));
        const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
        const swap = rot % 2 === 1;
        base.width = swap ? h : w; base.height = swap ? w : h;
        const x = base.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, base.width, base.height);
        x.save(); x.translate(base.width / 2, base.height / 2); x.rotate(rot * Math.PI / 2); x.scale(flip ? -1 : 1, 1);
        x.drawImage(im, -w / 2, -h / 2, w, h); x.restore();
      }
      function rect() {
        const bw = base.width, bh = base.height, ba = bw / bh, ar = ratio || ba;
        let cw, ch;
        if (ar > ba) { cw = bw; ch = bw / ar; } else { ch = bh; cw = bh * ar; }
        cw /= zoom; ch /= zoom;
        const x = Math.min(Math.max(cx * bw - cw / 2, 0), bw - cw), y = Math.min(Math.max(cy * bh - ch / 2, 0), bh - ch);
        return { x, y, cw, ch };
      }
      function render() {
        const r = rect();
        const pw = Math.min(box.querySelector('.pe-stage').clientWidth - 8 || 520, 620);
        const ph = Math.round(pw * r.ch / r.cw);
        cv.width = pw; cv.height = Math.min(ph, 520);
        const sc = cv.height / ph;
        const dw = pw * sc, dx = (pw - dw) / 2;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(base, r.x, r.y, r.cw, r.ch, dx, 0, dw, cv.height);
        adjust(ctx, cv.width, cv.height, br, ct, sa);
      }
      function reset() { rot = 0; flip = false; zoom = 1; cx = cy = 0.5; br = ct = sa = 0; ratio = 4 / 3;
        box.querySelectorAll('[data-k]').forEach((el) => { el.value = { ratio: '1.3333', zoom: 1, br: 0, ct: 0, sa: 0 }[el.dataset.k]; });
        buildBase(); render(); }

      // drag to move the crop
      let drag = null;
      cv.style.touchAction = 'none';
      cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const r = rect(), k = r.cw / (cv.getBoundingClientRect().width || 1);
        cx -= ((e.clientX - drag.x) * k) / base.width; cy -= ((e.clientY - drag.y) * k) / base.height;
        cx = Math.min(Math.max(cx, 0), 1); cy = Math.min(Math.max(cy, 0), 1);
        drag = { x: e.clientX, y: e.clientY }; render();
      });
      const stopDrag = () => { drag = null; };
      cv.addEventListener('pointerup', stopDrag); cv.addEventListener('pointercancel', stopDrag);

      box.addEventListener('input', (e) => {
        const k = e.target.dataset && e.target.dataset.k; if (!k) return;
        const v = parseFloat(e.target.value);
        if (k === 'ratio') ratio = v; else if (k === 'zoom') zoom = v; else if (k === 'br') br = v; else if (k === 'ct') ct = v; else if (k === 'sa') sa = v;
        render();
      });

      function close(result) {
        document.body.style.overflow = '';
        window.removeEventListener('resize', render);
        box.remove(); done(); resolve(result);
      }
      box.addEventListener('click', async (e) => {
        const t = e.target.closest('[data-t]');
        if (t) {
          const a = t.dataset.t;
          if (a === 'rl') rot = (rot + 3) % 4; else if (a === 'rr') rot = (rot + 1) % 4; else if (a === 'fx') flip = !flip;
          else if (a === 'reset') return reset();
          cx = cy = 0.5; buildBase(); return render();
        }
        if (e.target.closest('[data-c]')) return close(null);
        if (e.target === box) return; // click outside does nothing (avoids losing edits by accident)
        if (e.target.closest('[data-ok]')) {
          try {
            const r = rect(), k = Math.min(1, MAX_SIDE / Math.max(r.cw, r.ch));
            const out = document.createElement('canvas');
            out.width = Math.max(1, Math.round(r.cw * k)); out.height = Math.max(1, Math.round(r.ch * k));
            const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
            o.drawImage(base, r.x, r.y, r.cw, r.ch, 0, 0, out.width, out.height);
            adjust(o, out.width, out.height, br, ct, sa);
            close(await toBlob(out));
          } catch (err) { H.toast('This photo cannot be edited (' + H.errMsg(err) + '). Delete it and add it again.', 'err'); close(null); }
        }
      });
      window.addEventListener('resize', render);
      buildBase(); render();
      setTimeout(render, 60); // after the popup has its final width
    });
  }

  /* ---------- photo list for one room card ---------- */
  // form: the room <form>;  cat: the room_categories row
  function mount(form, cat) {
    const grid = form.querySelector('[data-photos]');
    const fileInput = form.querySelector('[data-ph-file]');
    const items = [cat.image_url].concat(cat.gallery || []).filter(Boolean).map((u) => ({ url: u, blob: null, preview: resolveUrl(u) }));
    const removed = [];     // saved URLs that were deleted / replaced -> removed from storage after Save
    let replaceIndex = -1;  // when set, the next chosen file replaces that photo

    const forget = (it) => { if (it.blob && it.preview.startsWith('blob:')) URL.revokeObjectURL(it.preview); if (it.url) removed.push(it.url); };

    function draw() {
      grid.innerHTML = items.length ? items.map((it, i) => `
        <div class="ph" data-i="${i}">
          <div class="ph-img"><img src="${H.esc(it.preview)}" alt="Photo ${i + 1}">${i === 0 ? '<span class="ph-badge">Cover</span>' : ''}${it.blob ? '<span class="ph-badge ph-new">New</span>' : ''}</div>
          <div class="ph-row">
            <button type="button" data-a="left" title="Move left" ${i === 0 ? 'disabled' : ''}>◀</button>
            <button type="button" data-a="right" title="Move right" ${i === items.length - 1 ? 'disabled' : ''}>▶</button>
            <button type="button" data-a="cover" title="Make cover photo" ${i === 0 ? 'disabled' : ''}>★</button>
          </div>
          <div class="ph-row">
            <button type="button" data-a="edit">Edit</button>
            <button type="button" data-a="replace">Replace</button>
            <button type="button" data-a="del" class="ph-del">Delete</button>
          </div>
        </div>`).join('') : '<p class="muted" style="margin:0">No photos yet. Add some below.</p>';
    }

    async function addFiles(files, editFirst) {
      for (const file of files) {
        if (!/^image\//.test(file.type)) { H.toast(file.name + ' is not an image', 'err'); continue; }
        try {
          const blob = editFirst ? await openEditor(file, 'Edit: ' + file.name) : await autoResize(file);
          if (!blob) continue;
          const item = { url: null, blob, preview: URL.createObjectURL(blob) };
          if (replaceIndex >= 0) { forget(items[replaceIndex]); items[replaceIndex] = item; replaceIndex = -1; } else items.push(item);
          draw();
        } catch (err) { H.toast(H.errMsg(err), 'err'); }
      }
      replaceIndex = -1;
    }

    form.querySelector('[data-ph-add]').onclick = () => { replaceIndex = -1; fileInput.value = ''; fileInput.click(); };
    form.querySelector('[data-ph-url]').onclick = () => {
      const u = (prompt('Paste a photo link (https://...) or a project path like assets/rooms/deluxe-1.jpg') || '').trim();
      if (u) { items.push({ url: u, blob: null, preview: resolveUrl(u) }); draw(); }
    };
    fileInput.onchange = async () => {
      const files = Array.from(fileInput.files || []); if (!files.length) return;
      const many = files.length > 1 && replaceIndex < 0;
      const editFirst = many ? confirm('Edit each photo before adding?\n\nOK = open the editor for every photo (crop / rotate)\nCancel = add all photos directly (auto-resized)') : true;
      await addFiles(files, editFirst);
    };

    grid.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-a]'); if (!btn) return;
      const i = +btn.closest('.ph').dataset.i, a = btn.dataset.a, it = items[i];
      if (a === 'left' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
      else if (a === 'right' && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
      else if (a === 'cover' && i > 0) items.unshift(items.splice(i, 1)[0]);
      else if (a === 'del') { if (!confirm('Remove this photo? (It is deleted for good when you press Save.)')) return; forget(it); items.splice(i, 1); }
      else if (a === 'replace') { replaceIndex = i; fileInput.value = ''; fileInput.click(); return; }
      else if (a === 'edit') {
        try {
          const blob = await openEditor(it.blob || resolveUrl(it.url), 'Edit photo ' + (i + 1));
          if (!blob) return;
          forget(it);
          items[i] = { url: null, blob, preview: URL.createObjectURL(blob) };
        } catch (err) { H.toast('This photo cannot be edited here (' + H.errMsg(err) + '). Use Replace instead.', 'err'); return; }
      }
      draw();
    });

    draw();

    return {
      hasChanges: () => removed.length > 0 || items.some((it) => it.blob),
      // upload new photos, return the final list of URLs (first = cover)
      async collect(slug, onProgress) {
        const total = items.filter((it) => it.blob).length; let n = 0;
        const safe = (slug || 'room').replace(/[^a-z0-9-]/g, '') || 'room';
        for (const it of items) {
          if (!it.blob) continue;
          onProgress && onProgress(++n, total);
          const path = `${safe}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
          const { error } = await sb.storage.from(BUCKET).upload(path, it.blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
          if (error) throw new Error(/bucket not found/i.test(error.message) ? 'Photo storage is not set up yet. Run supabase/storage-setup.sql in Supabase (see README).' : error.message);
          URL.revokeObjectURL(it.preview);
          it.url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; it.blob = null; it.preview = it.url;
        }
        return items.map((it) => it.url);
      },
      // call after the room was saved: delete the removed photos from storage
      async commit() {
        const keep = new Set(items.map((it) => it.url));
        const paths = removed.filter((u) => !keep.has(u)).map(storagePath).filter(Boolean);
        removed.length = 0;
        if (paths.length) { const { error } = await sb.storage.from(BUCKET).remove(paths); if (error) console.warn('Could not delete old photos', error); }
      },
    };
  }

  return { mount, openEditor, autoResize };
})();
