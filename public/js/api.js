// Shared helpers used by every inner page (matches the Story page editorial nav & tokens)
async function api(url, method = 'GET', body) {
  const res = await fetch('/api/' + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('auth') && !url.startsWith('profile/password')) {
    store.remove('user');
    const page = location.pathname.split('/').pop() || 'index.html';
    location.href = `login.html?next=${encodeURIComponent(page)}`;
    throw new Error(data.error || 'Please log in.');
  }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

const rupees = paise => '₹' + (paise / 100).toFixed(2);

// Make user text safe to insert inside HTML
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function isImagePath(val) {
  return typeof val === 'string' && (/^\/assets\//.test(val) || /^https?:\/\//.test(val));
}

function renderMedia(image, alt, imgClass = 'product-photo', emojiClass = 'product-emoji') {
  if (isImagePath(image)) {
    return `<img class="${imgClass}" src="${esc(image)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
  }
  return `<span class="${emojiClass}" aria-hidden="true">${esc(image || '🧁')}</span>`;
}

function show(text, type = 'error') {
  const el = document.getElementById('message');
  if (!el) return;
  el.textContent = text;
  el.className = text ? `msg-${type}` : '';
}

let toastTimer;
function toast(text, type = 'info') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.className = `toast show${type === 'error' ? ' toast-error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 2400);
}

const ALLOWED_NEXT_PAGES = new Set(['index.html', 'shop.html', 'cart.html', 'orders.html', 'profile.html']);
function getSafeNext() {
  const next = new URLSearchParams(location.search).get('next');
  return next && ALLOWED_NEXT_PAGES.has(next) ? next : 'shop.html';
}

const STATUS_LABELS = {
  placed: 'Placed',
  baking: 'Baking',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
};
const formatStatus = status => STATUS_LABELS[status] || status;

function applyTheme() {
  const theme = store.get('theme', 'light') === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  return theme;
}

const SEARCH_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="21" y2="21"/></svg>`;
const BAG_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 016 0v2"/></svg>`;
const MOON_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>`;
const SUN_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4l1.4-1.4"/></svg>`;

function drawNav() {
  const navHost = document.getElementById('nav');
  if (!navHost) return;
  const user = store.get('user');
  const count = store.get('cart', []).reduce((n, i) => n + i.quantity, 0);
  const current = location.pathname.split('/').pop() || 'index.html';
  const theme = applyTheme();
  const link = (href, label) => {
    const isCurrent = current === href && !location.search;
    return `<a href="${href}"${isCurrent ? ' aria-current="page"' : ''}>${label}</a>`;
  };

  navHost.className = 'sc-nav';
  navHost.innerHTML = `
    <div class="sc-nav-inner">
      <button id="sc-burger" class="sc-burger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sc-drawer">
        <span></span><span></span><span></span>
      </button>

      <div class="sc-nav-group sc-nav-left">
        ${link('shop.html', 'Shop')}
        <a href="shop.html?category=Cakes">Cakes</a>
        <a href="shop.html?category=Pastries">Pastries</a>
        ${link('index.html', 'Story')}
      </div>

      <a class="sc-logo" href="index.html">
        <span class="sc-logo-main">SWEET CRUMBS</span>
        <span class="sc-logo-sub">CAKES &amp; CHOCOLATE</span>
      </a>

      <div class="sc-nav-group sc-nav-right">
        ${user ? `
          ${link('orders.html', 'Orders')}
          ${user.manageUrl ? link(esc(user.manageUrl), 'Manage') : ''}
          ${link('profile.html', esc(user.name))}
          <button id="logout" class="sc-nav-text-btn" type="button">Log out</button>
        ` : `
          ${link('orders.html', 'Orders')}
          ${link('login.html', 'Log in')}
        `}
      </div>

      <div class="sc-nav-icons">
        <a class="sc-icon-btn" href="shop.html#search" aria-label="Search menu">${SEARCH_SVG}</a>
        <a class="sc-icon-btn sc-bag" href="cart.html" data-cart-target aria-label="Shopping bag with ${count} items"${current === 'cart.html' ? ' aria-current="page"' : ''}>
          ${BAG_SVG}
          <span class="nav-bag-badge${count ? '' : ' is-zero'}" id="nav-bag-count">${count}</span>
        </a>
        <button id="theme" class="sc-icon-btn sc-theme-btn" type="button" aria-label="Switch to ${theme === 'dark' ? 'light' : 'dark'} theme" title="Toggle ${theme === 'dark' ? 'light' : 'dark'} theme" aria-pressed="${theme === 'dark'}">
          ${theme === 'dark' ? SUN_SVG : MOON_SVG}
        </button>
      </div>
    </div>

    <span class="sc-nav-rule sc-nav-rule-left" aria-hidden="true"></span>
    <span class="sc-nav-rule sc-nav-rule-right" aria-hidden="true"></span>
  `;

  // Mobile drawer attached once outside sticky header
  let drawer = document.getElementById('sc-drawer');
  if (!drawer) {
    drawer = document.createElement('div');
    drawer.id = 'sc-drawer';
    drawer.className = 'sc-drawer';
    document.body.appendChild(drawer);
  }
  drawer.classList.remove('open');
  drawer.innerHTML = `
    <a href="index.html">Story</a>
    <a href="shop.html">Shop All Treats</a>
    <a href="shop.html?category=Cakes">Cakes</a>
    <a href="shop.html?category=Pastries">Pastries</a>
    <a href="cart.html">Your Bag (${count})</a>
    <a href="orders.html">Orders</a>
    ${user ? `
      ${user.manageUrl ? `<a href="${esc(user.manageUrl)}">Manage</a>` : ''}
      <a href="profile.html">${esc(user.name)}</a>
      <button id="drawer-logout" type="button">Log out</button>
    ` : '<a href="login.html">Log in</a>'}
  `;

  const burger = document.getElementById('sc-burger');
  if (burger) {
    burger.onclick = () => {
      const open = drawer.classList.toggle('open');
      burger.setAttribute('aria-expanded', String(open));
    };
  }

  document.getElementById('theme').onclick = () => {
    store.set('theme', store.get('theme', 'light') === 'dark' ? 'light' : 'dark');
    drawNav();
  };

  const handleLogout = async btn => {
    btn.disabled = true;
    try {
      await api('auth/logout', 'POST');
      store.remove('user');
      store.remove('cart');
      location.href = 'index.html';
    } catch (e) {
      btn.disabled = false;
      show(e.message);
    }
  };

  const out = document.getElementById('logout');
  if (out) out.onclick = () => handleLogout(out);
  const drawerOut = document.getElementById('drawer-logout');
  if (drawerOut) drawerOut.onclick = () => handleLogout(drawerOut);
}

applyTheme();
drawNav();
