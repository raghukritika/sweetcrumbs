/**
 * Smooth parabolic "shrink and fly to cart icon" animation.
 * Uses the Web Animations API and respects prefers-reduced-motion.
 */
function flyToCart(sourceEl, imageSrc, onArrive) {
  const target = document.querySelector('[data-cart-target]');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!sourceEl || !target || reduced) {
    if (onArrive) onArrive();
    return;
  }

  const from = sourceEl.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!from.width || !from.height || (!to.width && !to.height)) {
    if (onArrive) onArrive();
    return;
  }

  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const endX = to.left + to.width / 2;
  const endY = to.top + to.height / 2;

  const size = Math.max(56, Math.min(130, Math.min(from.width, from.height)));
  const flyer = document.createElement('div');
  flyer.className = 'cart-flyer';
  flyer.style.width = `${size}px`;
  flyer.style.height = `${size}px`;
  flyer.style.left = `${startX - size / 2}px`;
  flyer.style.top = `${startY - size / 2}px`;

  if (imageSrc && (/^\/assets\//.test(imageSrc) || /^https?:\/\//.test(imageSrc))) {
    const img = document.createElement('img');
    img.src = imageSrc;
    img.alt = '';
    flyer.appendChild(img);
  } else {
    flyer.textContent = imageSrc || '🧁';
  }

  document.body.appendChild(flyer);

  const dx = endX - startX;
  const dy = endY - startY;
  // Lift slightly into a pleasant arc toward the top-right cart icon
  const midX = dx * 0.45;
  const midY = Math.min(dy * 0.35, -90);

  const anim = flyer.animate(
    [
      { transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
      { transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.72) rotate(-10deg)`, opacity: 0.96, offset: 0.42 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.16) rotate(16deg)`, opacity: 0.35, offset: 1 }
    ],
    {
      duration: 680,
      easing: 'cubic-bezier(0.22, 0.85, 0.32, 1)',
      fill: 'forwards'
    }
  );

  anim.onfinish = () => {
    flyer.remove();
    if (onArrive) onArrive();
    const freshTarget = document.querySelector('[data-cart-target]');
    if (freshTarget) {
      freshTarget.classList.remove('cart-bump');
      // Force reflow so rapid clicks re-trigger the bounce
      void freshTarget.offsetWidth;
      freshTarget.classList.add('cart-bump');
      setTimeout(() => freshTarget.classList.remove('cart-bump'), 460);
    }
  };
}
