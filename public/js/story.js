/* Sweet Crumbs — Interactive 5-Section WebGL2 Scroll Story
 * Uses local Lenis 1.1.13 + Web Worker (mp4box + WebCodecs) + live chroma-key WebGL2 shader.
 */
(() => {
  const CLIP_URL = '/assets/story/cherry-bar-story.mp4';
  const STILL_URL = '/assets/story/cherry-bar-still.webp';
  const FPS = 25;
  const CAR = 4 / 3; // vertical 3:4 clip (height = width * 4/3)

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const ss = t => t * t * (3 - 2 * t);
  const eo3 = t => 1 - Math.pow(1 - t, 3);
  const eio = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // DOM references
  const spacer = document.getElementById('spacer');
  const nav = document.getElementById('story-nav');
  const shadow = document.getElementById('shadow');
  const canvas = document.getElementById('gl');
  const burger = document.getElementById('burger');
  const drawer = document.getElementById('mobile-drawer');
  const bagBadge = document.getElementById('story-bag-count');
  const addSignatureBtn = document.getElementById('add-signature-btn');
  const toastEl = document.getElementById('story-toast');

  const bg1 = document.getElementById('bg1');
  const bg2 = document.getElementById('bg2');
  const bg3 = document.getElementById('bg3');
  const bg4 = document.getElementById('bg4');
  const t1 = document.getElementById('t1');
  const t2 = document.getElementById('t2');
  const t3 = document.getElementById('t3');
  const t4 = document.getElementById('t4');
  const g4 = document.getElementById('g4');
  const g5 = document.getElementById('g5');
  const h5a = document.getElementById('h5a');
  const h5b = document.getElementById('h5b');

  // Sync live cart badge & mobile drawer auth link from localStorage
  function syncCartBadge() {
    const count = store.get('cart', []).reduce((n, i) => n + i.quantity, 0);
    if (bagBadge) {
      bagBadge.textContent = count;
      bagBadge.classList.toggle('is-zero', count === 0);
    }
    const user = store.get('user');
    document.querySelectorAll('a[href="login.html"]').forEach(a => {
      if (user) {
        a.href = user.manageUrl || 'profile.html';
        a.textContent = user.manageUrl ? 'Manage' : user.name;
      }
    });
  }
  syncCartBadge();

  let toastTimer;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  // Mobile drawer toggle
  if (burger && drawer) {
    burger.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      burger.setAttribute('aria-expanded', String(open));
    });
  }

  // Wire section 5 real add-to-cart with fly-to-cart animation
  let truffleProduct = null;
  fetch('/api/products')
    .then(r => (r.ok ? r.json() : []))
    .then(list => {
      truffleProduct = list.find(p => p.name.toLowerCase().includes('truffle')) || list[0] || null;
    })
    .catch(() => {});

  if (addSignatureBtn) {
    addSignatureBtn.addEventListener('click', () => {
      if (!truffleProduct) {
        location.href = 'shop.html';
        return;
      }
      const commit = () => {
        const cart = store.get('cart', []);
        const existing = cart.find(i => i.productId === truffleProduct.id);
        if (existing) existing.quantity = Math.min(50, existing.quantity + 1);
        else cart.push({ productId: truffleProduct.id, quantity: 1 });
        store.set('cart', cart);
        syncCartBadge();
        showToast(`${truffleProduct.name} added to your bag ♡`);
      };
      if (typeof flyToCart === 'function') {
        flyToCart(canvas, truffleProduct.image || '/assets/chocolate-truffle-cake.jpg', commit);
      } else {
        commit();
      }
    });
  }

  // Detect touch / small screen early to tune decode resolution & memory budgets
  const isTouchLike = () =>
    window.innerWidth <= 820 ||
    (window.innerHeight > window.innerWidth && window.innerWidth <= 1100) ||
    Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const lowPower = isTouchLike() || (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const MAX_BITMAP_CACHE = lowPower ? 20 : 48;
  const READY_FRAMES = lowPower ? 28 : 56;
  const LOOKAHEAD_BACK = lowPower ? 1 : 3;
  const LOOKAHEAD_FWD = lowPower ? 4 : 8;

  // Layout metrics
  let W = innerWidth;
  let H = innerHeight;
  let U = 1;
  let NAVH = 74;
  let H2 = Math.round(H * 0.65);
  let MAXA = H + H2;
  let isMobile = false;
  let barTarget = { cx: 0.40 * W, cy: 0.53 * H, tw: Math.min(0.39 * W, 0.65 * H) };
  let plateTarget = { cx: 0.37 * W, cy: 0.585 * H, tw: Math.min(0.60 * W, 0.99 * H) };
  let needsGlRedraw = true;

  function applyMetrics() {
    W = innerWidth;
    H = innerHeight;
    isMobile = W <= 820 || (H > W && W <= 1100);
    document.body.classList.toggle('is-mobile', isMobile);

    U = Math.min(W / 1440, H / 900);
    document.documentElement.style.setProperty('--u', `${U}px`);

    NAVH = isMobile ? 64 : Math.round(74 * U);
    document.documentElement.style.setProperty('--nav-h', `${NAVH}px`);

    H2 = isMobile ? H : Math.round(H * 0.65);
    MAXA = H + H2;
    spacer.style.height = `${MAXA + H}px`;
    bg2.style.height = `${H2}px`;
    t2.style.height = `${H2}px`;

    if (isMobile) {
      for (const el of [t1, t2, t3, t4]) {
        el.style.setProperty('--hy', `${Math.round(Math.max(84, 0.115 * H))}px`);
        el.style.setProperty('--cb', `${Math.round(0.095 * H)}px`);
        el.style.setProperty('--db', `${Math.round(0.045 * H)}px`);
        el.style.setProperty('--chb', `${Math.round(0.03 * H)}px`);
        el.style.setProperty('--cy', `${Math.round(0.5 * H - 24)}px`);
      }
      barTarget = { cx: 0.5 * W, cy: 0.47 * H, tw: Math.min(0.78 * W, 0.34 * H) };
      plateTarget = { cx: 0.5 * W, cy: 0.55 * H, tw: Math.min(0.96 * W, 0.5 * H) };
    } else {
      for (const el of [t1, t3, t4]) {
        el.style.setProperty('--hy', `${Math.round(H * 0.165)}px`);
        el.style.setProperty('--cb', `${Math.round(53 * U + H * 0.02)}px`);
        el.style.setProperty('--db', `${Math.round(42 * U)}px`);
        el.style.setProperty('--chb', `${Math.round(26 * U + H * 0.02)}px`);
        el.style.setProperty('--cy', `${Math.round(H * 0.165 + 160 * U - 24 * U)}px`);
      }
      t2.style.setProperty('--hy', `${Math.round(H2 * 0.2 + NAVH * 0.2)}px`);
      t2.style.setProperty('--cb', `${Math.round(H2 * 0.085)}px`);
      t2.style.setProperty('--cy', `${Math.round(H2 * 0.2 + NAVH * 0.2 + 136 * U)}px`);
      t2.style.setProperty('--db', `${Math.round(H2 * 0.045)}px`);
      t2.style.setProperty('--chb', `${Math.round(H2 * 0.045)}px`);
      barTarget = { cx: 0.40 * W, cy: 0.53 * H, tw: Math.min(0.39 * W, 0.65 * H) };
      plateTarget = { cx: 0.37 * W, cy: 0.585 * H, tw: Math.min(0.60 * W, 0.99 * H) };
    }

    // Position floor shadow only on resize (not every rAF)
    const sw = barTarget.tw * 1.05;
    const sh = barTarget.tw * 0.13;
    shadow.style.width = `${sw}px`;
    shadow.style.height = `${sh}px`;
    shadow.style.left = `${barTarget.cx - sw / 2 + barTarget.tw * 0.04}px`;
    shadow.style.top = `${barTarget.cy + barTarget.tw * 0.36}px`;

    // Cap DPR lower on mobile phones to avoid 9x pixel fill-rate cost
    const dpr = Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    needsGlRedraw = true;
  }

  // Lenis setup (autoRaf: false — driven inside our rAF loop)
  const lenis = new Lenis({
    duration: 1.25,
    easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    syncTouch: false,
    wheelMultiplier: 1,
    autoRaf: false
  });
  lenis.stop();

  // WebGL2 chroma-key renderer
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
  let program = null;
  let texA = null;
  let texB = null;
  let locPos = -1;
  let locUv = -1;
  let locMix = null;
  let locExt = null;
  let locDark = null;
  let posBuf = null;
  let uvBuf = null;
  let lastSrcA = null;
  let lastSrcB = null;

  if (gl) {
    const vsSrc = `#version 300 es
      in vec2 aPos;
      in vec2 aUv;
      out vec2 vUv;
      void main() {
        vUv = aUv;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }`;

    const fsSrc = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 o;
      uniform sampler2D uA, uB;
      uniform float uMix, uExt, uDark;
      vec4 key(vec3 c) {
        float d = c.g - max(c.r, c.b);
        float a = 1.0 - smoothstep(0.07, 0.24, d);
        c.g = min(c.g, (c.r * 0.62 + c.b * 0.38) * 1.02);
        return vec4(c, a);
      }
      void main() {
        vec2 uv = vec2(vUv.x, max(vUv.y, 0.0));
        vec4 k = mix(key(texture(uA, uv).rgb), key(texture(uB, uv).rgb), uMix);
        float edge = smoothstep(0.0, 0.012, vUv.x)
                   * smoothstep(1.0, 0.988, vUv.x)
                   * smoothstep(1.0, 0.95, vUv.y)
                   * (uExt > 0.0 ? 1.0 : smoothstep(0.0, 0.04, vUv.y));
        vec3 c = k.rgb * vec3(1.05, 0.96, 0.92);
        float l = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(vec3(l), c, 1.12);
        c *= mix(1.0, 0.9, uDark);
        float al = k.a * edge;
        o = vec4(c * al, al);
      }`;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };

    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(program);
    gl.useProgram(program);

    const mkTex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };

    texA = mkTex();
    texB = mkTex();
    gl.uniform1i(gl.getUniformLocation(program, 'uA'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'uB'), 1);
    locMix = gl.getUniformLocation(program, 'uMix');
    locExt = gl.getUniformLocation(program, 'uExt');
    locDark = gl.getUniformLocation(program, 'uDark');

    locPos = gl.getAttribLocation(program, 'aPos');
    locUv = gl.getAttribLocation(program, 'aUv');
    posBuf = gl.createBuffer();
    uvBuf = gl.createBuffer();

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  // Load still image first (shown immediately while clip decodes)
  let stillImg = null;
  const still = new Image();
  still.crossOrigin = 'anonymous';
  still.onload = () => {
    stillImg = still;
    needsGlRedraw = true;
  };
  still.src = STILL_URL;

  // Decoded JPEG blob storage + adaptive LRU ImageBitmap cache
  const blobs = [];
  const bitmapCache = new Map();
  const decodingSet = new Set();
  let decodedCount = 0;
  let lastValidBitmap = null;
  let clipDone = false;

  function requestBitmap(idx) {
    if (idx < 0 || !blobs[idx]) return null;
    if (bitmapCache.has(idx)) {
      const bm = bitmapCache.get(idx);
      bitmapCache.delete(idx);
      bitmapCache.set(idx, bm);
      return bm;
    }
    if (!decodingSet.has(idx)) {
      decodingSet.add(idx);
      createImageBitmap(blobs[idx])
        .then(bm => {
          decodingSet.delete(idx);
          bitmapCache.set(idx, bm);
          needsGlRedraw = true;
          while (bitmapCache.size > MAX_BITMAP_CACHE) {
            const oldestKey = bitmapCache.keys().next().value;
            const oldestBm = bitmapCache.get(oldestKey);
            bitmapCache.delete(oldestKey);
            if (oldestBm?.close) oldestBm.close();
          }
        })
        .catch(() => decodingSet.delete(idx));
    }
    return null;
  }

  // Finds nearest decoded frame pair (works seamlessly even with stepped mobile frames)
  function getBracketFrames(f) {
    const idxA = Math.floor(f);
    let lo = -1;
    for (let k = idxA; k >= Math.max(0, idxA - 4); k--) {
      if (blobs[k]) { lo = k; break; }
    }
    let hi = -1;
    for (let k = idxA + 1; k <= idxA + 4; k++) {
      if (blobs[k]) { hi = k; break; }
    }
    if (lo === -1 && hi === -1) return { srcA: lastValidBitmap || stillImg, srcB: null, mix: 0 };
    if (lo === -1) lo = hi;
    const bmA = requestBitmap(lo) || lastValidBitmap || stillImg;
    if (bmA && bmA !== stillImg) lastValidBitmap = bmA;
    if (hi === -1 || hi === lo) return { srcA: bmA, srcB: null, mix: 0 };
    const bmB = requestBitmap(hi);
    const mix = clamp((f - lo) / (hi - lo), 0, 1);
    return { srcA: bmA, srcB: bmB, mix };
  }

  // Start Web Worker for mp4box + WebCodecs decoding
  let worker = null;
  try {
    worker = new Worker('/js/decode-worker.js');
    worker.onmessage = ({ data }) => {
      if (data.err) {
        clipDone = true;
        maybeStartIntro(true);
        return;
      }
      if (data.done) {
        clipDone = true;
        maybeStartIntro(true);
        return;
      }
      blobs[data.i] = data.blob;
      decodedCount += 1;
      if (data.i < 8) requestBitmap(data.i);
      if (decodedCount >= READY_FRAMES) maybeStartIntro(false);
    };
    worker.postMessage({
      url: CLIP_URL,
      outW: lowPower ? 480 : 810,
      outH: lowPower ? 640 : 1080,
      quality: lowPower ? 0.78 : 0.88,
      step: lowPower ? 2 : 1
    });
  } catch {
    clipDone = true;
  }

  // State machine
  let state = 3; // 3 = Phase A free scroll, 4 = sealed, 5 = plate & crack
  let Q1 = 0;    // pour (2.04 -> 4.4)
  let Q2 = 0;    // curls (4.4 -> 5.9)
  let P3 = 0;    // 3 -> 4 (dark drop + lid seal)
  let P4 = 0;    // 4 -> 5 (copy swap + plate + crack + headline cross-fade)
  let anim = null; // { key, target, dur }
  let pending = null;
  let pendingTimer = null;
  let lastStep = -Infinity;
  let atBottomSince = null;

  // Intro state
  let introStarted = false;
  let introDone = false;
  let introT = 0;
  let introCT = 0;

  function triggerReveal() {
    const items = document.querySelectorAll('#t1 .reveal');
    if (reduced) {
      items.forEach(el => {
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
      return;
    }
    items.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: 'translateY(14px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ],
        {
          duration: 1000,
          delay: 120 + i * 70,
          easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
          fill: 'forwards'
        }
      );
    });
    // 2.5s failsafe forces visibility
    setTimeout(() => {
      items.forEach(el => {
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
    }, 2500);
  }

  function finishIntro() {
    introStarted = true;
    introDone = true;
    introCT = 2.04;
    lenis.start();
  }

  function maybeStartIntro(force) {
    if (introStarted) return;
    if (reduced) {
      finishIntro();
      return;
    }
    if (decodedCount >= READY_FRAMES || force) {
      introStarted = true;
      introT = 0;
    }
  }

  document.fonts.ready.then(triggerReveal);
  setTimeout(() => maybeStartIntro(true), 12000);
  setTimeout(() => {
    if (!introDone && !decodedCount && clipDone) finishIntro();
  }, 20000);
  if (reduced) finishIntro();

  // Wheel step detector (impulse + sustained rule)
  let lastEvt = 0;
  let magHist = [];
  let armed = true;

  function clearQueue() {
    pending = null;
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function scheduleQueue(dir, ms) {
    pending = dir;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      const d = pending;
      pending = null;
      if (d) step(d);
    }, Math.max(ms, 120));
  }

  function isAtBottom() {
    return !anim && lenis.scroll >= MAXA - 2 && Math.abs(lenis.velocity || 0) < 0.5;
  }

  function step(dir) {
    const now = performance.now();
    if (state === 3 && dir < 0) return;

    const animLeft = anim ? Math.max(0, anim.dur * Math.abs(anim.target - (anim.key === 'P3' ? P3 : P4)) * 1000) : 0;
    const wait = Math.max(lastStep + 1100 - now, animLeft);

    if (state === 3 && dir > 0) {
      const canStep3 = introDone && Q2 >= 1 && atBottomSince !== null && now - atBottomSince > 250;
      if (wait > 0 || !canStep3) {
        if (isAtBottom()) scheduleQueue(dir, wait);
        return;
      }
    } else if (wait > 0) {
      scheduleQueue(dir, wait);
      return;
    }

    clearQueue();
    lastStep = now;

    if (dir > 0) {
      if (state === 3) {
        state = 4;
        lenis.stop();
        anim = { key: 'P3', target: 1, dur: reduced ? 0.5 : 1.75 };
      } else if (state === 4) {
        state = 5;
        anim = { key: 'P4', target: 1, dur: reduced ? 0.5 : 3.2 };
      }
    } else {
      if (state === 5) {
        state = 4;
        anim = { key: 'P4', target: 0, dur: reduced ? 0.5 : 3.2 * 0.7 };
      } else if (state === 4) {
        state = 3;
        anim = { key: 'P3', target: 0, dur: reduced ? 0.5 : 1.75 * 0.7 };
      }
    }
  }

  window.addEventListener('wheel', e => {
    if (state > 3 || !introDone) e.preventDefault();
    const dRaw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const mult = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
    const d = dRaw * mult;
    const now = performance.now();
    const gap = now - lastEvt;
    lastEvt = now;
    if (Math.abs(d) < 1) return;

    if (gap > 180) {
      magHist = [];
      armed = true;
    }
    const prev4 = magHist.slice(-4);
    const avg = prev4.length ? prev4.reduce((a, b) => a + b, 0) / prev4.length : 0;
    const lastMag = magHist.length ? magHist[magHist.length - 1] : 0;
    const mag = Math.abs(d);
    magHist.push(mag);
    if (magHist.length > 8) magHist.shift();

    if (lastMag && mag < lastMag * 0.97) armed = true;
    const impulse = armed && (!prev4.length || mag > avg * 1.35 + 2);
    if (impulse) armed = false;
    const sustained = prev4.length >= 2 && mag >= avg * 0.98 && mag >= 8 && now - lastStep >= 1100;

    if (state === 3) {
      if (d > 0 && impulse && isAtBottom()) step(1);
    } else if (impulse || sustained) {
      step(Math.sign(d));
    }
  }, { passive: false });

  // Touch swipe handling
  let touchX = 0;
  let touchY = 0;
  window.addEventListener('touchstart', e => {
    if (e.touches.length) {
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }
  }, { passive: true });

  window.addEventListener('touchmove', e => {
    if (state > 3) e.preventDefault();
  }, { passive: false });

  window.addEventListener('touchend', e => {
    if (!e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchX;
    const dy = touchY - e.changedTouches[0].clientY;
    if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) {
      if (state > 3) step(dy > 0 ? 1 : -1);
      else if (dy > 0 && isAtBottom()) step(1);
    }
  }, { passive: true });

  // Keyboard navigation
  window.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'ArrowDown' || e.code === 'PageDown' || e.code === 'Space') {
      if (state > 3 || isAtBottom()) {
        e.preventDefault();
        step(1);
      }
    } else if (e.code === 'ArrowUp' || e.code === 'PageUp') {
      if (state > 3) {
        e.preventDefault();
        step(-1);
      }
    }
  });

  // Chevron nextSection()
  window.nextSection = () => {
    if (state >= 4) {
      step(1);
      return;
    }
    const sc = lenis.scroll;
    if (sc < H - NAVH - 4) {
      lenis.scrollTo(isMobile ? H : H - Math.round(0.28 * H), { duration: 1.3 });
    } else if (sc < MAXA - 4) {
      lenis.scrollTo(MAXA, { duration: 1.1 });
    } else {
      step(1);
    }
  };

  document.querySelectorAll('.chev').forEach(btn => {
    btn.addEventListener('click', () => window.nextSection());
  });

  // Compute clip time from story state
  function getClipTime() {
    if (P4 > 0) {
      return P4 < 0.62 ? lerp(7.6, 9.85, seg(P4, 0.2, 0.6)) : lerp(9.85, 11.8, seg(P4, 0.63, 0.9));
    }
    if (P3 > 0) return lerp(5.9, 7.6, seg(P3, 0.38, 1));
    if (Q2 > 0) return lerp(4.4, 5.9, Q2);
    if (Q1 > 0) return lerp(2.04, 4.4, Q1);
    return introCT;
  }

  // Draw WebGL2 quad only when frame, blend, grade, or geometry actually changed
  let lastDrawSig = '';
  let lastNavBg = '';

  function drawBar(ct, cDark) {
    if (!gl || !program) return;

    const barFW = barTarget.tw / 0.75;
    const barX = barTarget.cx - 0.50 * barFW;
    const barY = barTarget.cy - 0.47 * barFW * CAR;

    const plateFW = plateTarget.tw / 0.88;
    const plateX = plateTarget.cx - 0.49 * plateFW;
    const plateY = plateTarget.cy - 0.52 * plateFW * CAR;

    const m = eio(seg(P4, 0.2, 0.58));
    const fw = lerp(barFW, plateFW, m);
    const fh = fw * CAR;
    const fx = lerp(barX, plateX, m);
    const fy = lerp(barY, plateY, m);

    const ext = ct > 2.08 && ct < 4.4 ? Math.max(0, (fy - NAVH) / fh) : 0;
    const topY = ext > 0 ? NAVH : fy;
    const uvTop = ext > 0 ? -ext : 0;

    const f = ct * FPS;
    const idxA = Math.floor(f);

    // Tighter look-ahead on mobile phones
    for (let k = idxA - LOOKAHEAD_BACK; k <= idxA + LOOKAHEAD_FWD; k++) {
      if (k >= 0 && blobs[k]) requestBitmap(k);
    }

    const { srcA, srcB, mix } = getBracketFrames(f);
    if (!srcA) return;

    const useB = srcB || srcA;
    const sameTex = srcA === lastSrcA && useB === lastSrcB;
    const useMix = srcB && srcB !== srcA ? mix : 0;
    const sig = `${useMix.toFixed(3)}:${ext.toFixed(3)}:${cDark.toFixed(3)}:${m.toFixed(3)}:${W}x${H}`;
    if (!needsGlRedraw && sameTex && sig === lastDrawSig) return;
    needsGlRedraw = false;
    lastDrawSig = sig;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (srcA !== lastSrcA) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texA);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, srcA);
      lastSrcA = srcA;
    }
    if (useB !== lastSrcB) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texB);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, useB);
      lastSrcB = useB;
    }

    gl.uniform1f(locMix, useMix);
    gl.uniform1f(locExt, ext);
    gl.uniform1f(locDark, cDark);

    const x0 = (fx / W) * 2 - 1;
    const x1 = ((fx + fw) / W) * 2 - 1;
    const y0 = 1 - (topY / H) * 2;
    const y1 = 1 - ((fy + fh) / H) * 2;

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y0, x1, y0, x0, y1, x1, y1]), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, uvTop, 1, uvTop, 0, 1, 1, 1]), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locUv);
    gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // Main animation loop
  let prevTime = performance.now();
  function frame(now) {
    lenis.raf(now);
    const dt = Math.min(0.1, (now - prevTime) / 1000);
    prevTime = now;

    // Load intro clock
    if (introStarted && !introDone) {
      introT += dt;
      const s = seg(introT, 0.35, 2.10);
      introCT = lerp(0, 2.04, eio(s) * 0.25 + s * 0.75);
      if (introT >= 2.10) finishIntro();
    }

    const sc = lenis.scroll;
    const top2 = H - sc;
    const top3 = H + H2 - sc;

    // Track how long user has been parked at the bottom of Phase A
    if (isAtBottom()) {
      if (atBottomSince === null) atBottomSince = now;
    } else {
      atBottomSince = null;
    }

    // Phase A scroll-triggered beats (Q1 pour, Q2 curls)
    if (introDone) {
      const want1 = top2 < 0.5 * H;
      const want2 = top3 < 0.45 * H;
      if (reduced) {
        Q1 = want1 ? 1 : 0;
        Q2 = want1 && want2 ? 1 : 0;
      } else {
        if (want1 && Q1 < 1 && Q2 <= 0) Q1 += dt / 1.9;
        if (!want1 && Q2 <= 0 && Q1 > 0) Q1 -= dt / (1.9 * 0.6);
        if (want2 && Q1 >= 1 && Q2 < 1) Q2 += dt / 1.0;
        if (!want2 && Q2 > 0 && P3 <= 0) Q2 -= dt / (1.0 * 0.6);
        Q1 = clamp(Q1, 0, 1);
        Q2 = clamp(Q2, 0, 1);
      }
    }

    // Phase B timed transitions (P3, P4)
    if (anim) {
      const cur = anim.key === 'P3' ? P3 : P4;
      const dir = Math.sign(anim.target - cur);
      const next = cur + (dir * dt) / anim.dur;
      const landed = (dir > 0 && next >= anim.target) || (dir < 0 && next <= anim.target);
      const finalVal = landed ? anim.target : next;
      if (anim.key === 'P3') P3 = clamp(finalVal, 0, 1);
      else P4 = clamp(finalVal, 0, 1);
      if (landed) {
        const finishedKey = anim.key;
        const finishedTarget = anim.target;
        anim = null;
        if (finishedKey === 'P3' && finishedTarget === 0) lenis.start();
      }
    }

    // Panel positions
    const c = eio(seg(P3, 0, 0.38));

    const v1 = sc < H;
    bg1.style.visibility = t1.style.visibility = v1 ? 'visible' : 'hidden';
    if (v1) {
      const tr = `translate3d(0, ${-sc}px, 0)`;
      bg1.style.transform = tr;
      t1.style.transform = tr;
    }

    const v2 = top2 < H && top2 > -H2;
    bg2.style.visibility = t2.style.visibility = v2 ? 'visible' : 'hidden';
    if (v2) {
      const tr = `translate3d(0, ${top2}px, 0)`;
      bg2.style.transform = tr;
      t2.style.transform = tr;
    }

    const v3 = top3 < H && c < 1;
    bg3.style.visibility = t3.style.visibility = v3 ? 'visible' : 'hidden';
    if (v3) {
      const tr = `translate3d(0, ${top3 + c * H}px, 0)`;
      bg3.style.transform = tr;
      t3.style.transform = tr;
    }

    const v4 = c > 0;
    bg4.style.visibility = t4.style.visibility = v4 ? 'visible' : 'hidden';
    if (v4) {
      const tr = `translate3d(0, ${-H + c * H}px, 0)`;
      bg4.style.transform = tr;
      t4.style.transform = tr;
    }

    // Section 4 -> 5 copy transitions inside #t4
    // (must gate with v4 because a child's visibility:visible overrides parent visibility:hidden)
    const xo = seg(P4, 0, 0.15);
    g4.style.opacity = String(1 - ss(xo));
    g4.style.transform = `translate3d(0, ${-xo * xo * H * 0.3}px, 0)`;
    g4.style.visibility = v4 && xo < 1 ? 'visible' : 'hidden';

    const xi = seg(P4, 0.09, 0.2);
    g5.style.opacity = String(ss(xi));
    g5.style.transform = `translate3d(0, ${(1 - eo3(xi)) * H * 0.06}px, 0)`;
    g5.style.visibility = v4 && xi > 0 ? 'visible' : 'hidden';

    const yCross = ss(seg(P4, 0.92, 1));
    h5a.style.opacity = String(1 - yCross);
    h5b.style.opacity = String(yCross);

    // Instant nav colour switch + mobile drawer sync (only write when changed)
    const navDark = c * H > NAVH * 0.5;
    const navBg = navDark ? '#1A0807' : top3 < NAVH ? '#F8F1E7' : '#F2E8DA';
    if (navBg !== lastNavBg) {
      lastNavBg = navBg;
      const navFg = navDark ? '#F6EADB' : '#2A0F0D';
      nav.style.background = navBg;
      nav.style.color = navFg;
      if (drawer) {
        drawer.style.background = navBg;
        drawer.style.color = navFg;
      }
    }

    // Floor shadow opacity
    const onRed = clamp(1 - Math.abs(top2 + H2 / 2 - 0.55 * H) / (0.6 * H), 0, 1);
    const shOp = (1 - seg(P4, 0.2, 0.45)) * (introStarted ? 1 : 0) * lerp(1, 0.25, c) * lerp(1, 0.8, onRed);
    shadow.style.opacity = String(shOp);

    drawBar(getClipTime(), c);
    requestAnimationFrame(frame);
  }

  applyMetrics();
  window.addEventListener('resize', applyMetrics);
  requestAnimationFrame(frame);
})();
