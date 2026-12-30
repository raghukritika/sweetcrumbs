const ordersEl = document.getElementById('admin-orders');
const productsEl = document.getElementById('admin-products');
const addForm = document.getElementById('add-product-form');
const tabs = document.querySelectorAll('[data-tab]');
const ordersPanel = document.getElementById('admin-orders-panel');
const productsPanel = document.getElementById('admin-products-panel');

const STATUSES = ['placed', 'baking', 'out_for_delivery', 'delivered', 'cancelled'];
let allProducts = [];

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.toggle('active', t === tab));
    const isOrders = tab.dataset.tab === 'orders';
    ordersPanel.hidden = !isOrders;
    productsPanel.hidden = isOrders;
  });
});

function renderOrders(orders) {
  if (!orders.length) {
    ordersEl.innerHTML = '<div class="card"><p class="muted">No orders yet.</p></div>';
    return;
  }
  ordersEl.innerHTML = orders.map(o => `
    <article class="card">
      <div class="row">
        <div>
          <h2>Order #${o.id}</h2>
          <p class="muted">${esc(o.customer_name)} (${esc(o.customer_email)}) · ${new Date(o.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN')}</p>
        </div>
        <select data-order-status="${o.id}" aria-label="Status for order ${o.id}">
          ${STATUSES.map(s => `<option value="${s}"${o.status === s ? ' selected' : ''}>${esc(formatStatus(s))}</option>`).join('')}
        </select>
      </div>
      <p>${o.items.map(i => `${esc(i.name)} × ${i.quantity}`).join(', ')}</p>
      <p><strong>Total: ${rupees(o.total_paise)}</strong> · Deliver to: ${esc(o.delivery_address)}</p>
    </article>`).join('');
}

function renderProducts(products) {
  allProducts = products;
  productsEl.innerHTML = products.map(p => `
    <tr>
      <td>
        <div class="manage-item-cell">
          <div class="manage-thumb">${renderMedia(p.image, p.name, 'manage-thumb-img', 'manage-thumb-emoji')}</div>
          <div>
            <strong>${esc(p.name)}</strong>
            <div class="muted">${esc(p.description)}</div>
          </div>
        </div>
      </td>
      <td>${esc(p.category)}</td>
      <td>${rupees(p.price_paise)}</td>
      <td>${p.tag ? `<span class="badge badge-baking">${esc(p.tag)}</span>` : '—'}</td>
      <td><span class="badge ${p.available ? 'badge-delivered' : 'badge-cancelled'}">${p.available ? 'Available' : 'Hidden'}</span></td>
      <td>
        <button type="button" class="btn-secondary" data-toggle="${p.id}">
          ${p.available ? 'Hide' : 'Show'}
        </button>
      </td>
    </tr>`).join('');
}

ordersEl.addEventListener('change', async e => {
  const select = e.target.closest('[data-order-status]');
  if (!select) return;
  const orderId = Number(select.dataset.orderStatus);
  select.disabled = true;
  try {
    await api(`admin/orders/${orderId}/status`, 'PATCH', { status: select.value });
    toast(`Order #${orderId} → ${formatStatus(select.value)}`);
  } catch (err) {
    show(err.message);
  } finally {
    select.disabled = false;
  }
});

productsEl.addEventListener('click', async e => {
  const btn = e.target.closest('[data-toggle]');
  if (!btn) return;
  const id = Number(btn.dataset.toggle);
  const prod = allProducts.find(p => p.id === id);
  if (!prod) return;
  btn.disabled = true;
  try {
    const updated = await api(`admin/products/${id}`, 'PATCH', { available: !prod.available });
    const next = allProducts.map(p => p.id === id ? updated : p);
    renderProducts(next);
    toast(`${updated.name} is now ${updated.available ? 'available' : 'hidden'}.`);
  } catch (err) {
    show(err.message);
    btn.disabled = false;
  }
});

addForm.onsubmit = async e => {
  e.preventDefault();
  const btn = addForm.querySelector('button[type="submit"]');
  btn.disabled = true;
  show('');
  try {
    const raw = Object.fromEntries(new FormData(addForm));
    const pricePaise = Math.round(Number(raw.price) * 100);
    const created = await api('admin/products', 'POST', {
      name: raw.name,
      price_paise: pricePaise,
      image: raw.image,
      category: raw.category,
      tag: raw.tag || null,
      description: raw.description
    });
    addForm.reset();
    renderProducts([...allProducts, created]);
    show(`Added "${created.name}" to the menu.`, 'success');
  } catch (err) {
    show(err.message);
  } finally {
    btn.disabled = false;
  }
};

Promise.all([api('admin/orders'), api('admin/products')])
  .then(([orders, products]) => {
    renderOrders(orders);
    renderProducts(products);
  })
  .catch(err => show(err.message));
