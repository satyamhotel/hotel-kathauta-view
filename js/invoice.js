/* Invoice renderer — used by guest invoice page and admin panel */
(function () {
  const { esc, inr, money, fmtDate, num, amountInWords } = window.H;

  // Signature + stamp images live in /assets (full URL so it works on invoice.html AND /admin pages)
  const ASSET_BASE = (function () {
    try { return new URL('../assets/', document.currentScript.src).href; } catch (e) { return '/assets/'; }
  })();

  function renderInvoice(b, s) {
    s = s || H.DEFAULT_SETTINGS;
    const items = Array.isArray(b.line_items) ? b.line_items : [];
    const sub = num(b.subtotal), disc = num(b.discount), gst = num(b.gst_amount), gstp = num(b.gst_percent);
    const total = num(b.total), adv = num(b.advance_paid), due = Math.max(total - adv, 0);
    const FOOD_TERMS = 'Food once served cannot be returned or refunded.\nPrices are as per the hotel menu card. Please check the bill before paying.\nFor any complaint about food or service, please tell the hotel staff immediately.';
    const terms = (b.terms != null && String(b.terms).trim() !== '' ? b.terms : (b.bill_type === 'food' ? FOOD_TERMS : s.terms || ''))
      .split('\n').map((t) => t.trim()).filter(Boolean);
    const isTax = gst > 0;
    const isFood = b.bill_type === 'food';
    const payLabel = { unpaid: 'UNPAID', partial: 'PARTIALLY PAID', paid: 'PAID' }[b.payment_status] || 'UNPAID';
    const cancelled = b.status === 'cancelled';
    const qr = (s.upi_id && due > 0 && !cancelled) ? qrSvg(H.upiLink(s, b, due)) : '';

    const stayRows = [];
    if (isFood) {
      if (b.order_type) stayRows.push(['Order Type', `<strong>${esc(b.order_type)}</strong>`]);
      if (b.room_numbers) stayRows.push([/room service/i.test(b.order_type || '') ? 'Room No.' : 'Room / Table', esc(b.room_numbers)]);
    }
    if (!isFood && b.check_in) stayRows.push(['Check-in', `<strong>${fmtDate(b.check_in)}${b.check_in_time ? ', ' + esc(b.check_in_time) : ''}</strong>`]);
    if (!isFood && b.check_out) stayRows.push(['Check-out', `<strong>${fmtDate(b.check_out)}${b.check_out_time ? ', ' + esc(b.check_out_time) : ''}</strong>`]);
    if (!isFood && num(b.nights) > 0) stayRows.push(['Duration', `${num(b.nights)} Night${num(b.nights) > 1 ? 's' : ''}`]);
    const roomBits = [];
    if (b.room_label) roomBits.push(esc(b.room_label));
    if (num(b.num_rooms) > 0) roomBits.push(`${num(b.num_rooms)} Room${num(b.num_rooms) > 1 ? 's' : ''}`);
    if (num(b.extra_mattress) > 0) roomBits.push(`${num(b.extra_mattress)} Extra Mattress`);
    if (!isFood && roomBits.length) stayRows.push(['Rooms', roomBits.join(' · ')]);
    if (!isFood && b.room_numbers) stayRows.push(['Room No.', esc(b.room_numbers)]);
    if (!isFood && num(b.num_guests) > 0) stayRows.push(['Guests', String(num(b.num_guests))]);

    return `
<div class="inv${cancelled ? ' inv-cancelled' : ''}">
  ${cancelled ? '<div class="inv-watermark">CANCELLED</div>' : ''}
  <div class="inv-head">
    <div class="inv-hotel">
      <h1>${esc(s.hotel_name).toUpperCase()}</h1>
      <p>${esc(s.address)}<br>
      Phone: ${esc(s.phone)}${s.email ? ' &nbsp;|&nbsp; Email: ' + esc(s.email) : ''}
      ${s.gstin ? '<br>GSTIN: <strong>' + esc(s.gstin) + '</strong>' : ''}</p>
    </div>
    <div class="inv-title">
      <h2>${isFood ? (isTax ? 'FOOD TAX INVOICE' : 'FOOD BILL') : (isTax ? 'TAX INVOICE' : 'INVOICE')}</h2>
      <table>
        <tr><td>Invoice No.</td><td>${esc(b.invoice_no || '—')}</td></tr>
        <tr><td>Invoice Date</td><td>${fmtDate(b.invoice_date)}</td></tr>
        <tr><td>Booking</td><td>${b.source === 'offline' ? 'Offline' : 'Online'}</td></tr>
      </table>
      <span class="inv-stamp inv-stamp-${esc(b.payment_status || 'unpaid')}">${payLabel}</span>
    </div>
  </div>

  <div class="inv-boxes">
    <div class="inv-box">
      <h3>Bill To</h3>
      <p><strong>${esc(b.guest_name)}</strong>
      ${b.guest_address ? '<br>' + esc(b.guest_address).replace(/\n/g, '<br>') : ''}
      ${b.guest_phone ? '<br>Phone: ' + esc(b.guest_phone) : ''}
      ${b.guest_email ? '<br>Email: ' + esc(b.guest_email) : ''}
      ${b.guest_gstin ? '<br>GSTIN: ' + esc(b.guest_gstin) : ''}</p>
    </div>
    ${stayRows.length ? `<div class="inv-box">
      <h3>${isFood ? 'Order Details' : 'Stay Details'}</h3>
      <table>${stayRows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
    </div>` : ''}
  </div>

  <table class="inv-items">
    <thead><tr><th style="width:8%">S.No.</th><th>${isFood ? 'Item' : 'Description'}</th><th class="r" style="width:17%">Rate</th><th class="c" style="width:11%">${isFood ? 'Qty' : 'Days / Qty'}</th><th class="r" style="width:18%">Amount (₹)</th></tr></thead>
    <tbody>
    ${items.map((it, i) => `<tr>
      <td>${i + 1}</td>
      <td>${esc(it.description)}${it.note ? `<br><span class="inv-sub">${esc(it.note)}</span>` : ''}</td>
      <td class="r">${num(it.rate) === 0 && num(it.amount) === 0 ? 'Included' : inr(it.rate)}</td>
      <td class="c">${num(it.qty) || '–'}</td>
      <td class="r">${money(it.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="c">No items</td></tr>'}
    </tbody>
  </table>

  <table class="inv-totals">
    <tr><td>Sub Total</td><td>${inr(sub)}</td></tr>
    ${disc > 0 ? `<tr><td>Discount${b.coupon_code ? ' (Coupon ' + esc(b.coupon_code) + ')' : ''}</td><td>– ${inr(disc)}</td></tr>` : ''}
    ${isTax ? `<tr><td>CGST (${gstp / 2}%)</td><td>${inr(gst / 2)}</td></tr><tr><td>SGST (${gstp / 2}%)</td><td>${inr(gst / 2)}</td></tr>` : ''}
    <tr class="inv-grand"><td>Grand Total</td><td>${inr(total)}</td></tr>
  </table>
  <p class="inv-words"><strong>Amount in words:</strong> ${amountInWords(total)}</p>

  <div class="inv-boxes">
    <div class="inv-box">
      <h3>Payment Details</h3>
      <table>
        <tr><td>Advance Received</td><td>${inr(adv)}</td></tr>
        <tr><td>Balance Due</td><td><strong class="inv-due">${inr(due)}</strong></td></tr>
        <tr><td>Payment Mode</td><td>${esc(b.payment_mode) || 'Cash / UPI / Card / Bank Transfer'}</td></tr>
        ${s.upi_id ? `<tr><td>UPI ID</td><td>${esc(s.upi_id)}</td></tr>` : ''}
      </table>
    </div>
    ${qr ? `<div class="inv-box inv-qr"><h3>Scan &amp; Pay (UPI)</h3>${qr}<div class="inv-qr-amt">${inr(due)}</div><div class="inv-sub">GPay · PhonePe · Paytm · BHIM</div></div>` : ''}
    ${b.notes ? `<div class="inv-box"><h3>Notes</h3><p>${esc(b.notes).replace(/\n/g, '<br>')}</p></div>` : ''}
  </div>

  ${terms.length ? `<div class="inv-terms"><h3>Terms &amp; Conditions</h3><ol>${terms.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>` : ''}

  <div class="inv-sign">
    <div class="inv-thanks">${isFood ? 'Thank you! Hope you enjoyed your meal. Visit again.' : 'Thank you for choosing ' + esc(s.hotel_name) + '!'}</div>
    <div class="inv-sig">
      <strong>For ${esc(s.hotel_name)}</strong>
      <div class="inv-sigbox">
        <img class="inv-stampimg" alt="" src="${esc(s.stamp_url || ASSET_BASE + 'stamp.png')}" onerror="this.style.display='none'">
        <img class="inv-sigimg" alt="" src="${esc(s.signature_url || ASSET_BASE + 'signature.png')}" onerror="this.style.display='none'">
      </div>
      <div class="inv-line"></div>
      Authorised Signatory${s.owner_name ? '<br>' + esc(s.owner_name) + ' (Owner)' : ''}
    </div>
  </div>
  <div class="inv-foot">This is a computer-generated invoice.</div>
</div>`;
  }

  // QR code as an inline image (works on screen, print and PDF). Needs qrcode-generator; skipped if not loaded.
  function qrSvg(text) {
    if (typeof window.qrcode !== 'function') return '';
    try {
      const q = window.qrcode(0, 'M');
      q.addData(text);
      q.make();
      return `<img class="inv-qr-img" alt="UPI QR" src="${q.createDataURL(6, 2)}">`;
    } catch (e) { console.warn('QR failed', e); return ''; }
  }

  function safeFileName(b) {
    return ('Invoice_' + String(b.invoice_no || 'draft').replace(/[^\w-]+/g, '-') + '_' +
      String(b.guest_name || '').replace(/[^\w]+/g, '_')).replace(/_+$/, '') + '.pdf';
  }

  // make sure signature / stamp / QR images are loaded before the PDF is captured
  function waitForImages(root) {
    const imgs = Array.from(root.querySelectorAll('img'));
    return Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() :
      new Promise((r) => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); setTimeout(r, 4000); }))));
  }

  async function downloadPdf(el, b) {
    if (!window.html2pdf) {
      await new Promise((done) => {
        const js = document.createElement('script');
        js.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
        js.onload = js.onerror = done;
        document.head.appendChild(js);
      });
    }
    if (!window.html2pdf) { window.print(); return; }
    const sheet = el.querySelector('.inv') || el;
    await waitForImages(sheet);
    sheet.classList.add('inv-pdf');
    try {
    await html2pdf().set({
      margin: 0,
      filename: safeFileName(b),
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['avoid-all', 'css'] },
    }).from(sheet).save();
    } finally { sheet.classList.remove('inv-pdf'); }
  }

  // Render off-screen at full A4 size, then download (used in admin where previews are scaled)
  async function downloadFromData(b, s) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;background:#fff';
    host.innerHTML = renderInvoice(b, s);
    document.body.appendChild(host);
    try { await downloadPdf(host, b); } finally { host.remove(); }
  }

  function printData(b, s) {
    let host = document.getElementById('print-host');
    if (!host) { host = document.createElement('div'); host.id = 'print-host'; document.body.appendChild(host); }
    host.innerHTML = renderInvoice(b, s);
    document.body.classList.add('print-mode');
    const done = () => { document.body.classList.remove('print-mode'); host.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    waitForImages(host).then(() => setTimeout(() => window.print(), 250));
  }

  window.Invoice = { render: renderInvoice, downloadPdf, downloadFromData, printData, fileName: safeFileName };
})();
