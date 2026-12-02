/* Restaurant menu — shared by the website, online food orders and the admin invoice editor.
   The live menu is stored in the database (table menu_items, editable in Admin → Food Menu).
   The list below is a built-in copy of the printed menu card, used when the database is not connected. */
window.Menu = (function () {
  const ICONS = {
    'Breakfast & Snacks': '🍟', 'Rice': '🍚', 'Roti': '🫓', 'Dal': '🍲', 'Paneer': '🧀', 'Mushroom': '🍄', 'Vegetable': '🥦',
    'Thali': '🍽️', 'Special Items': '⭐', 'Raita & Salad': '🥗', 'Desserts': '🍨', 'Tea, Coffee & Beverages': '☕',
  };
  const icon = (c) => ICONS[c] || '🍴';

  // [category, [[name, price, note?], ...]]
  const STATIC = [
    ['Breakfast & Snacks', [['Onion Pakoda (8 pc)', 180], ['Paneer Pakoda (8 pc)', 220], ['French Fries', 170], ['Peanut Masala', 200], ['Plain Papad', 20], ['Masala Papad', 70],
      ['Aloo Paratha (2 pc)', 100], ['Paneer Paratha (2 pc)', 220], ['Plain Paratha (2 pc)', 120], ['Masala Paratha (2 pc)', 200], ['Puri Bhaji (4 pc)', 180], ['Chole Bhature (2 pc)', 190], ['Bun Mukkhan', 70]]],
    ['Rice', [['Plain Rice', 120], ['Jeera Rice', 150], ['Veg Pulao', 170], ['Matar Pulao', 150], ['Veg Biryani', 200], ['Khichdi', 180], ['Curd Rice', 200]]],
    ['Roti', [['Tawa Roti', 16], ['Butter Tawa Roti', 20], ['Tandoor Roti', 30], ['Butter Tandoor Roti', 35]]],
    ['Dal', [['Jeera Dal', 130], ['Fried Dal', 150], ['Makhan Dal', 200]]],
    ['Paneer', [['Shahi Paneer', 300], ['Kadhai Paneer', 300], ['Matar Paneer', 300], ['Paneer Butter Masala', 350], ['Chilly Paneer (Dry / Gravy)', 320], ['Paneer Bhurjiya', 300]]],
    ['Mushroom', [['Matar Mushroom', 300], ['Mushroom Do Pyaza', 300], ['Kadhai Mushroom', 300], ['Mushroom Masala', 330]]],
    ['Vegetable', [['Aloo Matar (Gravy)', 150], ['Aloo Matar (Fry)', 130], ['Aloo Jeera', 120], ['Dum Aloo', 200], ['Mix Veg', 200], ['Aloo Gobhi Dry', 150], ['Punjabi Chole', 200]]],
    ['Thali', [['Plain Thali', 300, 'Rice, Roti (2), Dal Fry, Seasonal Sabji & Salad'],
      ['Deluxe Thali', 350, 'Paneer, Dal Fry, Rice, Mix Veg, Tawa Roti (4), Papad (1), Salad, Pickle, Raita'],
      ['Sweet Dish with Deluxe Thali (add-on)', 50, 'Extra charge when a sweet dish is added to the Deluxe Thali']]],
    ['Special Items', [['Honey Chilly Potato', 220], ['Spring Roll', 170], ['Veg Chowmein', 200], ['Paneer Chowmein', 250], ['Maggie', 80], ['Veg Maggie', 100]]],
    ['Raita & Salad', [['Plain Curd', 50], ['Bundi Raita', 150], ['Kheera Raita', 180], ['Onion Salad', 70], ['Green Salad', 120]]],
    ['Desserts', [['Gulab Jamun (2 pc)', 80], ['Rawa Halwa', 120], ['Gajar Halwa', 200], ['Rasgulla (2 pc)', 100]]],
    ['Tea, Coffee & Beverages', [['Tea', 30], ['Lemon Tea', 30], ['Coffee', 50], ['Cold Coffee', 120], ['Hot Milk', 70], ['Butter Milk', 70], ['Mango Shake', 100], ['Khajoor Shake', 180], ['Banana Shake', 140]]],
  ];

  function fromStatic() {
    return STATIC.map(([name, items]) => ({ name, icon: icon(name), items: items.map(([n, p, note]) => ({ id: null, name: n, price: p, note: note || '' })) }));
  }

  let cache = null;
  // Returns [{ name, icon, items: [{ id, name, price, note }] }] and sets Menu.fromDb
  async function load() {
    if (cache) return cache;
    api.fromDb = false;
    if (window.H && H.configured) {
      try {
        const { data, error } = await sb.from('menu_items').select('*').eq('active', true).gt('price', 0).order('cat_order').order('sort_order').order('id');
        if (!error && data && data.length) {
          const groups = [], idx = {};
          H.fixDeep(data).forEach((r) => {
            if (!(r.category in idx)) { idx[r.category] = groups.length; groups.push({ name: r.category, icon: icon(r.category), items: [] }); }
            groups[idx[r.category]].items.push({ id: r.id, name: r.name, price: Number(r.price), note: r.note || '' });
          });
          api.fromDb = true;
          return (cache = groups);
        }
      } catch (e) { console.warn('Menu table not available, using built-in menu', e); }
    }
    return (cache = fromStatic());
  }

  // HTML for the menu cards (website)
  function cardsHtml(groups) {
    const esc = (v) => (window.H && H.esc ? H.esc(v) : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    return groups.map((g) => `<div class="menu-card"><h3><span>${g.icon}</span> ${esc(g.name)}</h3><ul>${g.items.map((it) =>
      `<li><span class="mi-name">${esc(it.name)}${it.note ? `<small>${esc(it.note)}</small>` : ''}</span><span class="mi-dots"></span><b>₹${Number(it.price).toLocaleString('en-IN')}</b></li>`).join('')}</ul></div>`).join('');
  }

  const api = { load, icon, cardsHtml, fromDb: false, clear() { cache = null; }, staticMenu: fromStatic };
  return api;
})();
