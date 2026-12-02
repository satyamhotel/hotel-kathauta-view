/* Home page: replaces the built-in menu cards with the live menu from the database (if connected) */
(async function () {
  const grid = document.getElementById('menuGrid');
  if (!grid || !window.Menu) return;
  const groups = await Menu.load();
  if (Menu.fromDb) grid.innerHTML = Menu.cardsHtml(groups);
  const img = document.getElementById('menuCardBtn');
  if (img) img.addEventListener('click', () => window.openLightbox && openLightbox(['assets/menu.jpg'], 0));
})();
