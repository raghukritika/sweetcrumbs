const container = document.getElementById('orders');
let ordersCache = [];

function renderOrders() {
  if (!ordersCache.length) {
    container.innerHTML = '<div class="card"><p>No orders yet. <a href="shop.html">Explore the menu</a></p></div>';
    return;
  }

  container.innerHTML = ordersCache.map(o => `
    <article class="card">
      <div class="row">
        <h2>Order #${o.id}</h2>
        <span class="badge badge-${esc(o.status)}">${esc(formatStatus(o.status))}</span>
      </div>
      <p class="muted">${new Date(o.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN')}</p>
      <p>${o.items.map(i => `${esc(i.name)} × ${i.quantity}`).join(', ')}</p>
      <p><strong>Total: ${rupees(o.total_paise)}</strong></p>
      <p class="muted">Deliver to: ${esc(o.delivery_address)}</p>
      <div class="actions">
        <button type="button" class="btn-secondary" data-reorder="${o.id}">Reorder items</button>
        ${o.status === 'placed' ? `<button type="button" class="btn-danger" data-cancel="${o.id}">Cancel order</button>` : ''}
      </div>
    </article>`).join('');
}

container.addEventListener('click', async e => {
  const reorderBtn = e.target.closest('[data-reorder]');
  if (reorderBtn) {
    const order = ordersCache.find(o => o.id === Number(reorderBtn.dataset.reorder));
    if (!order) return;
    const cart = store.get('cart', []);
    for (const item of order.items) {
      const existing = cart.find(c => c.productId === item.product_id);
      if (existing) existing.quantity = Math.min(50, existing.quantity + item.quantity);
      else cart.push({ productId: item.product_id, quantity: Math.min(50, item.quantity) });
    }
    store.set('cart', cart);
    drawNav();
    toast(`Order #${order.id} items added to cart!`);
    return;
  }

  const cancelBtn = e.target.closest('[data-cancel]');
  if (cancelBtn) {
    const orderId = Number(cancelBtn.dataset.cancel);
    if (!confirm(`Cancel order #${orderId}?`)) return;
    cancelBtn.disabled = true;
    try {
      await api(`orders/${orderId}/cancel`, 'POST');
      const order = ordersCache.find(o => o.id === orderId);
      if (order) order.status = 'cancelled';
      renderOrders();
      show(`Order #${orderId} cancelled.`, 'success');
    } catch (err) {
      show(err.message);
      cancelBtn.disabled = false;
    }
  }
});

api('orders')
  .then(orders => {
    ordersCache = orders;
    renderOrders();
  })
  .catch(e => show(e.message));
