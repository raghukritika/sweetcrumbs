const box = document.getElementById('cart');
const form = document.getElementById('checkout');
const layout = document.getElementById('cart-layout');
const emptyBox = document.getElementById('cart-empty');
const countPill = document.getElementById('cart-count-pill');
const subtotalEl = document.getElementById('summary-subtotal');
const totalEl = document.getElementById('summary-total');
const submitBtn = document.getElementById('place-order-btn');
const clearTopBtn = document.getElementById('clear-cart-top');
const addressInput = form.elements.address;
const addressHint = document.getElementById('address-hint');

let products = [];

function getValidCart() {
  const raw = store.get('cart', []);
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter(i =>
    Number.isInteger(i?.productId) &&
    Number.isInteger(i?.quantity) &&
    i.quantity > 0 &&
    products.some(p => p.id === i.productId)
  );
  if (valid.length !== raw.length) {
    store.set('cart', valid);
    drawNav();
    show('Some unavailable items were removed from your bag.', 'error');
  }
  return valid;
}

function updateAddressHint() {
  const len = addressInput.value.trim().length;
  if (!len) {
    addressHint.textContent = 'Minimum 10 characters for smooth delivery.';
    addressHint.classList.remove('ok');
  } else if (len < 10) {
    addressHint.textContent = `${10 - len} more character${10 - len === 1 ? '' : 's'} needed.`;
    addressHint.classList.remove('ok');
  } else {
    addressHint.textContent = 'Looks good — ready to deliver!';
    addressHint.classList.add('ok');
  }
}

function draw() {
  const cart = getValidCart();
  const itemCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  countPill.textContent = `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`;
  clearTopBtn.hidden = !cart.length;

  if (!cart.length) {
    layout.hidden = true;
    emptyBox.hidden = false;
    return;
  }

  layout.hidden = false;
  emptyBox.hidden = true;

  let total = 0;
  box.innerHTML = cart.map((i, idx) => {
    const p = products.find(x => x.id === i.productId);
    const lineTotal = p.price_paise * i.quantity;
    total += lineTotal;
    return `
      <article class="glass-card cart-item" style="--card-delay:${idx * 45}ms">
        <div class="cart-thumb">
          ${renderMedia(p.image, p.name, 'cart-thumb-img', 'cart-thumb-emoji')}
        </div>
        <div class="cart-meta">
          <span class="cart-cat">${esc(p.category || 'Treat')}</span>
          <h3 class="cart-title">${esc(p.name)}</h3>
          <span class="cart-unit">${rupees(p.price_paise)} each</span>
        </div>
        <div class="cart-actions">
          <div class="qty-stepper" role="group" aria-label="Quantity for ${esc(p.name)}">
            <button type="button" class="qty-btn" data-id="${p.id}" data-step="-1" aria-label="One less">−</button>
            <span class="qty-val">${i.quantity}</span>
            <button type="button" class="qty-btn" data-id="${p.id}" data-step="1" aria-label="One more" ${i.quantity >= 50 ? 'disabled' : ''}>+</button>
          </div>
          <strong class="cart-subtotal">${rupees(lineTotal)}</strong>
          <button type="button" class="remove-icon" data-id="${p.id}" data-remove="1" aria-label="Remove ${esc(p.name)}" title="Remove item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>
            </svg>
          </button>
        </div>
      </article>`;
  }).join('');

  subtotalEl.textContent = rupees(total);
  totalEl.textContent = rupees(total);
  submitBtn.innerHTML = store.get('user')
    ? `Place order · ${rupees(total)} <span aria-hidden="true">→</span>`
    : `Log in to place order <span aria-hidden="true">→</span>`;
}

clearTopBtn.addEventListener('click', () => {
  store.remove('cart');
  draw();
  drawNav();
  toast('Your bag has been cleared.');
});

box.addEventListener('click', e => {
  const btn = e.target.closest('[data-id]');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const cart = store.get('cart', []);
  const item = cart.find(i => i.productId === id);
  if (!item) return;

  if (btn.dataset.remove) {
    item.quantity = 0;
    const p = products.find(x => x.id === id);
    toast(`${p ? p.name : 'Item'} removed.`);
  } else {
    item.quantity = Math.min(50, item.quantity + Number(btn.dataset.step));
  }
  store.set('cart', cart.filter(i => i.quantity > 0));
  draw();
  drawNav();
});

addressInput.addEventListener('input', updateAddressHint);

form.onsubmit = async e => {
  e.preventDefault();
  if (!store.get('user')) {
    location.href = 'login.html?next=cart.html';
    return;
  }
  submitBtn.disabled = true;
  const prevLabel = submitBtn.innerHTML;
  submitBtn.textContent = 'Placing your order...';
  show('');
  try {
    await api('orders', 'POST', {
      address: addressInput.value.trim(),
      items: getValidCart()
    });
    store.remove('cart');
    location.href = 'orders.html';
  } catch (err) {
    show(err.message, 'error');
    submitBtn.disabled = false;
    submitBtn.innerHTML = prevLabel;
  }
};

api('products')
  .then(p => {
    products = p;
    draw();
    updateAddressHint();
    if (store.get('user')) {
      api('profile')
        .then(u => {
          addressInput.value = u.address || '';
          updateAddressHint();
        })
        .catch(() => {});
    }
  })
  .catch(e => show(e.message));
