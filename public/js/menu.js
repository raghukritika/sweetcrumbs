const menu = document.getElementById('menu');
const searchInput = document.getElementById('search');
const sortSelect = document.getElementById('sort');
const categoriesEl = document.getElementById('categories');
const emptyState = document.getElementById('empty-state');
let allProducts = [];
let activeCategory = new URLSearchParams(location.search).get('category') || 'All';

// Smooth scrolling via local Lenis on desktop mouse/trackpad devices only
// (touch phones already have hardware-accelerated native momentum scroll)
const hasFinePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
if (typeof Lenis !== 'undefined' && hasFinePointer && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const shopLenis = new Lenis({
    duration: 1.1,
    easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true
  });
  function raf(time) {
    shopLenis.raf(time);
    requestAnimationFrame(raf);
  }
  requestAnimationFrame(raf);
}

function productInfo(p) {
  return {
    category: p.category || 'Treats',
    note: p.description || 'A lovely little treat, freshly made for you.',
    tag: p.tag || null
  };
}

function renderCategories() {
  const cats = ['All', ...new Set(allProducts.map(p => productInfo(p).category))];
  if (!cats.includes(activeCategory)) activeCategory = 'All';
  categoriesEl.innerHTML = cats
    .map(c => `<button class="category-chip ${c === activeCategory ? 'active' : ''}" data-category="${esc(c)}" aria-pressed="${c === activeCategory}">${esc(c)}</button>`)
    .join('');
}

function renderMenu() {
  const query = searchInput.value.trim().toLowerCase();
  const products = allProducts.filter(p => {
    const info = productInfo(p);
    const inCategory = activeCategory === 'All' || info.category === activeCategory;
    const matchesQuery = !query || p.name.toLowerCase().includes(query) || info.note.toLowerCase().includes(query);
    return inCategory && matchesQuery;
  });

  if (sortSelect.value === 'low') products.sort((a, b) => a.price_paise - b.price_paise);
  if (sortSelect.value === 'high') products.sort((a, b) => b.price_paise - a.price_paise);
  if (sortSelect.value === 'az') products.sort((a, b) => a.name.localeCompare(b.name));

  menu.innerHTML = products.map((p, i) => {
    const info = productInfo(p);
    return `
      <article class="product-card" style="--card-delay:${Math.min(i, 8) * 45}ms">
        <div class="product-art art-${i % 6}">
          ${renderMedia(p.image, p.name, 'product-photo', 'product-emoji')}
          ${info.tag ? `<span class="product-tag">${esc(info.tag)}</span>` : ''}
          <button class="quick-add" type="button" data-id="${p.id}" aria-label="Add ${esc(p.name)} to cart">+</button>
        </div>
        <div class="product-info">
          <span class="product-category">${esc(info.category)}</span>
          <h3>${esc(p.name)}</h3>
          <p>${esc(info.note)}</p>
          <div class="product-bottom">
            <strong>${rupees(p.price_paise)}</strong>
            <button class="add-button" type="button" data-id="${p.id}">Add to cart <span>＋</span></button>
          </div>
        </div>
      </article>`;
  }).join('');

  emptyState.hidden = products.length !== 0;
  document.getElementById('menu-count').textContent =
    `${products.length} lovely ${products.length === 1 ? 'treat' : 'treats'} to choose from`;
}

function addToCart(id, triggerBtn) {
  const cart = store.get('cart', []);
  const item = cart.find(i => i.productId === id);
  if (item && item.quantity >= 50) {
    toast('Maximum 50 per item reached.', 'error');
    return;
  }

  const product = allProducts.find(p => p.id === id);
  const card = triggerBtn ? triggerBtn.closest('.product-card') : null;
  const mediaEl = card ? (card.querySelector('.product-photo') || card.querySelector('.product-emoji')) : null;

  const commit = () => {
    const latest = store.get('cart', []);
    const existing = latest.find(i => i.productId === id);
    if (existing) existing.quantity = Math.min(50, existing.quantity + 1);
    else latest.push({ productId: id, quantity: 1 });
    store.set('cart', latest);
    drawNav();
    const badge = document.getElementById('nav-bag-count');
    if (badge) {
      badge.classList.remove('badge-pop');
      void badge.offsetWidth;
      badge.classList.add('badge-pop');
    }
    toast(`${product ? product.name : 'Your treat'} added to cart ♡`);
  };

  if (typeof flyToCart === 'function' && mediaEl) {
    flyToCart(mediaEl, product ? product.image : null, commit);
  } else {
    commit();
  }
}

menu.addEventListener('click', e => {
  const btn = e.target.closest('[data-id]');
  if (btn) addToCart(Number(btn.dataset.id), btn);
});

categoriesEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-category]');
  if (!btn) return;
  activeCategory = btn.dataset.category;
  renderCategories();
  renderMenu();
});

searchInput.addEventListener('input', renderMenu);
sortSelect.addEventListener('change', renderMenu);

api('products')
  .then(products => {
    allProducts = products;
    renderCategories();
    renderMenu();
    if (activeCategory !== 'All' || location.hash === '#search') {
      const target = location.hash === '#search' ? searchInput : document.getElementById('our-menu');
      if (target) setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (location.hash === '#search') searchInput.focus();
      }, 120);
    }
  })
  .catch(e => show(e.message));
