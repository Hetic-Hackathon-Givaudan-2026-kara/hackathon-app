/* src/motion.js */
/*!
 * Nota V3 — motion, 3D & graphics kit  →  window.NotaMotion   (pairs with src/motion.css, tokens from src/base.css;
 *                                                                 load src/icons.js first for NotaIcons glyphs)
 * Plain ES2020, one IIFE, zero dependencies, no network, no external assets.
 *
 * Every component injects its own DOM into the element it is given and returns a handle with destroy().
 * Calling a component twice on the same element replaces the first instance. If the host element leaves the DOM
 * the instance destroys itself (rAF cancelled, listeners removed, observers disconnected).
 * Loops pause when the tab is hidden and when the element is off-screen.
 *
 * ── USAGE (full examples in src/MOTION_API.md) ─────────────────────────────────────────────────────────────────
 * NotaMotion.reduced                         boolean, mirrors (prefers-reduced-motion: reduce) live. When true every
 *                                            function renders its final state at once; promises resolve < 300 ms.
 *                                            Assign true/false to force it (demo / tests), null to follow the OS.
 *
 * aurora(canvas, {hue?:'olive'|'lime'|'ink', intensity?:1, layout?:'hero'|'center', parallax?:true}) → {destroy()}
 *     <div class="ui-stage"><canvas class="m-aurora"></canvas> …content… </div>
 *
 * waveform(el, {bars?:28}) → {start(), stop(), pulse(level 0..1), destroy()}
 *     <span data-wave style="display:block;width:168px;height:40px"></span>   (colour = currentColor, lime by default)
 *
 * typeInto(inputEl, text, {cps?:22, onTick?(partial), by?:'char'|'word'}) → Promise<string> & {cancel(), finish()}
 *     works on <input>/<textarea> (fires bubbling `input` events) and on any element (textContent).
 *
 * gauge(el, {size?:120}) → {set(pct, label?), destroy()}
 *     <div data-gauge></div>   →   g.set(60, 'Presque prête')
 *
 * countUp(el, to, {from?, duration?:700, decimals?:0, prefix?, suffix?, locale?:'fr-FR'}) → Promise & {cancel()}
 *     « ≈ <strong data-kg></strong> kg d'arôme par an »   →   countUp(kgEl, 18)
 *
 * flyChip(fromRect, toEl, label) → Promise     ghost chip only. Append the REAL chip as last child of toEl in .then().
 *
 * lab(el, {total, refs:[{id,name,color,tag?}], compatible?:9, text?, keywords?:[], phases?:[4], captions?:[4],
 *          checks?:[3], duration?:5200, onPhase?(index,name)})
 *     → {done:Promise<{skipped}>, skip(), setTitle(text), titleEl, destroy()}
 *     <div class="ui-stage" data-lab></div>     The kit draws the « Passer » pill (top-right) and reserves the title
 *     area (top-left) but never writes copy there: pass captions:[4 strings], or call handle.setTitle() from onPhase.
 *     128 références lues → 9 compatibles → 2 retenues: numbers = total, compatible, refs.length.
 *
 * tubes(el, {refs:[{id,name,color,tag,best?}]}) → {destroy()}          first ref (or best:true) gets the lime stopper
 *     <div class="ui-stage" data-tubes></div>
 *
 * celebrate(el, {variant:'sent'|'confirmed'|'review', label?, instant?}) → Promise     el = an empty block inside the card.
 *
 * reveal(root, {stagger?:40}) → {finished:Promise, cancel()}      children carry [data-reveal]; visible without JS.
 *
 * transition(fn) → Promise      document.startViewTransition when available, plain call otherwise.
 *     optional: put class "m-vt-view" on the swapped container for a fade + 8 px rise.
 *
 * ── V3 (raw WebGL 1 + own GLSL, 2D-canvas twin, DPR ≤ 1.75, ≤ 9k particles, ≤ 3k under 700 px) ──────────────────
 * aromaField(el, {palette?, density?:1, interactive?:true, calm?:'left'|'center'|'none'|[cx,cy,rx,ry], center?:[fx,fy],
 *               origin?:Element|[fx,fy], intro?:true, renderer?:'auto'|'2d'})
 *     → {setPalette(colors[]), pulse(color, strength?, origin?), focus(x,y), destroy(), renderer:'webgl'|'2d'|'none'}
 * lab(el, {…V2…, catalog?:[{id,color}], galaxy?:true})   RECHERCHE = 3D catalogue galaxy handing off to the tubes
 * orbit(el, {center:{label,color,ink,icon}, satellites:[{value,label,color,ink,icon,kindLabel,why}], onPick(value),
 *            label?, value?}) → {destroy(), pick(value), value, mode:'orbit'|'grid'}
 * tilt(elOrList, {max?:6, glare?:true}) → {destroy()}
 * celebrate(el, {variant:'confirmed', color:'#hex'})   3D droplet burst in the ordered flavour's colour
 * NotaMotion.webgl   boolean, WebGL 1 available on this device
 *
 * ── V4 (with src/art.js → window.NotaArt for the illustrations) ──────────────────────────────────────────────────
 * sheen(elOrList, {strength?:1, depth?:4, art?, sweep?:true, delay?, stagger?:70}) → {destroy(), sweep()}
 *     dynamic reflection + parallax on .m-flavour / .m-surface cards (tilt() attaches it itself on those cards)
 * scent(el, {color, label?, noteId?, renderer?:'auto'|'2d', instant?}) → {done:Promise, destroy(), renderer}
 *     « from the flask to the nose » for the sample-request confirmation (replaces celebrate 'sent' there)
 * orbit(): same API; satellites/orb use NotaArt + the flavour surface; depth never touches the text
 *
 * timeline(el, {from?:0}) → {destroy()}
 *     <ol class="m-timeline">
 *       <li class="m-timeline__step is-done">            (states: is-done · is-current · none = à venir)
 *         <span class="m-timeline__dot" aria-hidden="true"></span>
 *         <div class="m-timeline__body">
 *           <strong class="m-timeline__title">Demande envoyée</strong>
 *           <p class="m-timeline__text">Givaudan a reçu votre demande d'échantillon.</p>
 *           <time class="m-timeline__date">31 oct., 13:32</time>
 *         </div>
 *       </li> …
 *     </ol>
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const doc = document;
  const html = doc.documentElement;
  const now = () => performance.now();

  /* ───────────────────────────── small helpers ───────────────────────────── */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const ease = {
    linear: (t) => t,
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    outQuart: (t) => 1 - Math.pow(1 - t, 4),
    inOutCubic: (t) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    outBack: (t, s) => {
      s = s == null ? 1.70158 : s;
      const u = t - 1;
      return 1 + (s + 1) * u * u * u + s * u * u;
    },
  };
  function rng(seed) {
    // mulberry32 — deterministic, so every burst / rhythm is a designed one
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  }
  function el(tag, cls, text) {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fromHTML(markup) {
    const t = doc.createElement('div');
    t.innerHTML = markup.trim();
    return t.firstElementChild;
  }
  function parseHex(hex, fallback) {
    let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return fallback ? parseHex(fallback) : [216, 71, 92];
    let s = m[1];
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }
  function mixRgb(a, b, t) {
    return [
      Math.round(lerp(a[0], b[0], t)),
      Math.round(lerp(a[1], b[1], t)),
      Math.round(lerp(a[2], b[2], t)),
    ];
  }
  const css = (c) => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  const INK = [11, 18, 21],
    OLIVE = [146, 156, 0],
    LIME = [218, 225, 90],
    WHITE = [255, 255, 255];
  let uid = 0;
  const reflow = (n) => {
    try {
      return n.offsetWidth;
    } catch {
      return 0;
    }
  };

  /* ───────────────────────────── reduced motion (live) ───────────────────────────── */
  const mq = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let forcedReduced = null;
  const reducedSubs = new Set();
  const isReduced = () =>
    forcedReduced !== null ? forcedReduced : !!(mq && mq.matches);
  function reducedChanged() {
    html.classList.toggle('m-reduced', isReduced());
    reducedSubs.forEach((fn) => {
      try {
        fn(isReduced());
      } catch {
        /* a broken listener must not block the others */
      }
    });
  }
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', reducedChanged);
    else if (mq.addListener) mq.addListener(reducedChanged);
  }
  html.classList.toggle('m-reduced', isReduced());
  function onReduced(fn) {
    reducedSubs.add(fn);
    return () => reducedSubs.delete(fn);
  }

  /* ───────────────────────────── instance registry (repeat-call safety) ───────────────────────────── */
  const registry = new WeakMap();
  function current(node, kind) {
    const m = registry.get(node);
    return m ? m[kind] : undefined;
  }
  function replace(node, kind) {
    const prev = current(node, kind);
    if (prev) {
      try {
        prev.destroy();
      } catch {
        /* already gone */
      }
    }
  }
  function claim(node, kind, handle) {
    let m = registry.get(node);
    if (!m) {
      m = {};
      registry.set(node, m);
    }
    m[kind] = handle;
  }
  function release(node, kind, handle) {
    const m = registry.get(node);
    if (m && m[kind] === handle) delete m[kind];
  }

  /* ───────────────────────────── shared frame loop ─────────────────────────────
     One requestAnimationFrame for the whole kit. A subscriber may be tied to an element: it is then skipped while the
     element is off-screen (IntersectionObserver) and killed once the element has left the DOM. Nothing runs while the
     tab is hidden. A slow janitor catches hosts removed while nothing was animating. */
  const Ticker = (function () {
    const subs = new Set();
    const watched = new Map(); // element → Set<sub>
    let raf = 0,
      last = 0,
      janitor = 0;
    const io =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                const set = watched.get(e.target);
                if (set)
                  set.forEach((s) => {
                    s.onscreen = e.isIntersecting;
                  });
              }
              kick();
            },
            { rootMargin: '96px' },
          )
        : null;

    function kill(s) {
      if (s.dead) return;
      if (s.onKill) {
        try {
          s.onKill();
        } catch {
          /* noop */
        }
      }
      s.remove();
    }
    function frame(t) {
      raf = 0;
      const dt = last ? Math.min(64, t - last) : 16.7;
      last = t;
      let live = 0;
      subs.forEach((s) => {
        if (s.dead) return;
        if (s.el) {
          if (!s.el.isConnected) {
            if (s.seen) kill(s);
            return;
          }
          s.seen = true;
        }
        if (s.paused || (s.gate && !s.onscreen)) return;
        live++;
        try {
          s.fn(t, dt);
        } catch {
          kill(s);
        }
      });
      if (live && !doc.hidden) raf = requestAnimationFrame(frame);
      else last = 0;
    }
    function kick() {
      if (!raf && !doc.hidden && subs.size) raf = requestAnimationFrame(frame);
    }
    function sweep() {
      subs.forEach((s) => {
        if (s.dead || !s.el) return;
        if (!s.el.isConnected) {
          if (s.seen || ++s.misses > 6) kill(s);
        } else if (!s.seen) {
          s.seen = true;
          kick();
        }
      });
      if (!subs.size && janitor) {
        clearInterval(janitor);
        janitor = 0;
      }
    }
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      } else kick();
    });
    function add(fn, o) {
      o = o || {};
      const s = {
        fn: fn,
        el: o.el || null,
        gate: !!o.el && o.gate !== false,
        onKill: o.onKill || null,
        onscreen: true,
        paused: !!o.paused,
        dead: false,
        seen: false,
        misses: 0,
      };
      s.remove = function () {
        if (s.dead) return;
        s.dead = true;
        subs.delete(s);
        if (s.el) {
          const set = watched.get(s.el);
          if (set) {
            set.delete(s);
            if (!set.size) {
              watched.delete(s.el);
              if (io) io.unobserve(s.el);
            }
          }
        }
        if (!subs.size) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          last = 0;
          if (janitor) {
            clearInterval(janitor);
            janitor = 0;
          }
        }
      };
      s.pause = function () {
        s.paused = true;
      };
      s.resume = function () {
        if (s.dead) return;
        s.paused = false;
        kick();
      };
      subs.add(s);
      if (s.el) {
        let set = watched.get(s.el);
        if (!set) {
          set = new Set();
          watched.set(s.el, set);
          if (io) io.observe(s.el);
        }
        set.add(s);
        if (!janitor) janitor = setInterval(sweep, 1500);
      }
      kick();
      return s;
    }
    return {
      add: add,
      kick: kick,
      stats: () => ({ subs: subs.size, running: !!raf, janitor: !!janitor }),
    };
  })();

  /* One-shot tween. Wall-clock based, so it also completes (via the guard timer) when rAF is not delivered. */
  function tween(duration, onUpdate, opts) {
    opts = opts || {};
    const fn = opts.ease || ease.outCubic;
    let finished = false,
      sub = null,
      guard = 0,
      resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    function end(completed) {
      if (finished) return;
      finished = true;
      if (sub) sub.remove();
      clearTimeout(guard);
      if (completed) {
        try {
          onUpdate(1, 1);
        } catch {
          /* host gone */
        }
      }
      resolve(completed);
    }
    if (isReduced() || !(duration > 0)) {
      end(true);
      return { promise: promise, cancel: () => {} };
    }
    const t0 = now();
    try {
      onUpdate(fn(0), 0);
    } catch {
      /* host gone */
    }
    sub = Ticker.add(
      function () {
        const p = clamp((now() - t0) / duration, 0, 1);
        if (p >= 1) {
          end(true);
          return;
        }
        onUpdate(fn(p), p);
      },
      { el: opts.el, gate: false, onKill: () => end(false) },
    );
    guard = setTimeout(() => end(true), duration + 280);
    return { promise: promise, cancel: (jumpToEnd) => end(!!jumpToEnd) };
  }

  /* ═════════════════════════════ AURORA ═════════════════════════════
     A tiny software "shader": elliptical gaussian light sources on ink, additive, soft-clipped, vignetted and
     dithered, rendered at ~1/6 resolution (≤ 224 px wide) at 30 fps and upscaled by the compositor. Fine static
     grain is a separate full-resolution tile on a sibling element, so the animated layer stays far under 2 ms. */
  const GAUSS = (function () {
    const n = 2048,
      a = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) a[i] = Math.exp(-(i / n) * 7);
    a[n] = 0;
    return a;
  })();
  const AURORA_HUES = {
    olive: {
      key: [146, 156, 0],
      core: [218, 225, 90],
      fill: [86, 96, 6],
      rim: [18, 64, 60],
    },
    lime: {
      key: [176, 186, 30],
      core: [230, 237, 110],
      fill: [110, 120, 10],
      rim: [22, 70, 62],
    },
    ink: {
      key: [92, 102, 14],
      core: [150, 160, 60],
      fill: [46, 60, 28],
      rim: [20, 52, 56],
    },
  };
  /* x,y: centre as fraction of width/height · rx,ry: radii in height units (scaled by √aspect) · rot: radians
     g: gain · ax,ay: drift amplitude · px,py: drift periods in seconds · d: parallax depth (−1…1) */
  const AURORA_LAYOUTS = {
    hero: [
      {
        c: 'key',
        x: 0.9,
        y: 0.02,
        rx: 0.5,
        ry: 0.21,
        rot: -0.66,
        g: 0.8,
        ax: 0.03,
        ay: 0.05,
        px: 67,
        py: 49,
        ph: 0.4,
        d: 1,
      },
      {
        c: 'core',
        x: 0.96,
        y: -0.05,
        rx: 0.25,
        ry: 0.115,
        rot: -0.56,
        g: 1.0,
        ax: 0.035,
        ay: 0.04,
        px: 43,
        py: 59,
        ph: 2.1,
        d: 0.7,
      },
      {
        c: 'key',
        x: 0.56,
        y: 1.04,
        rx: 0.56,
        ry: 0.085,
        rot: -0.2,
        g: 0.24,
        ax: 0.06,
        ay: 0.03,
        px: 91,
        py: 57,
        ph: 3.1,
        d: 0.4,
      },
      {
        c: 'fill',
        x: 0.0,
        y: 1.2,
        rx: 0.42,
        ry: 0.22,
        rot: 0.3,
        g: 0.34,
        ax: 0.05,
        ay: 0.05,
        px: 83,
        py: 61,
        ph: 4.0,
        d: -0.5,
      },
      {
        c: 'rim',
        x: 1.02,
        y: 1.04,
        rx: 0.3,
        ry: 0.36,
        rot: 0.2,
        g: 0.6,
        ax: 0.03,
        ay: 0.06,
        px: 71,
        py: 97,
        ph: 1.2,
        d: -0.3,
      },
    ],
    center: [
      {
        c: 'key',
        x: 0.5,
        y: 0.56,
        rx: 0.5,
        ry: 0.22,
        rot: -0.05,
        g: 0.3,
        ax: 0.04,
        ay: 0.04,
        px: 71,
        py: 53,
        ph: 0.2,
        d: 0.8,
      },
      {
        c: 'core',
        x: 0.5,
        y: 0.66,
        rx: 0.3,
        ry: 0.06,
        rot: 0.02,
        g: 0.24,
        ax: 0.06,
        ay: 0.02,
        px: 47,
        py: 63,
        ph: 1.9,
        d: 0.5,
      },
      {
        c: 'fill',
        x: 0.04,
        y: -0.04,
        rx: 0.36,
        ry: 0.17,
        rot: 0.55,
        g: 0.26,
        ax: 0.04,
        ay: 0.05,
        px: 89,
        py: 67,
        ph: 3.3,
        d: -0.5,
      },
      {
        c: 'rim',
        x: 1.0,
        y: 1.08,
        rx: 0.36,
        ry: 0.3,
        rot: -0.3,
        g: 0.5,
        ax: 0.04,
        ay: 0.05,
        px: 77,
        py: 101,
        ph: 5.1,
        d: -0.3,
      },
    ],
  };
  let grainCache = null;
  function grainURL() {
    if (grainCache !== null) return grainCache;
    grainCache = '';
    try {
      const S = 192,
        c = doc.createElement('canvas');
      c.width = S;
      c.height = S;
      const g = c.getContext('2d'),
        im = g.createImageData(S, S),
        d = im.data,
        r = rng(0xa11ce);
      for (let i = 0; i < d.length; i += 4) {
        const v = (r() * 255) | 0;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      grainCache = c.toDataURL('image/png');
    } catch {
      grainCache = '';
    }
    return grainCache;
  }

  function aurora(canvas, opts) {
    opts = opts || {};
    const dead = { destroy() {} };
    if (!canvas || typeof canvas.getContext !== 'function') return dead;
    replace(canvas, 'aurora');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return dead;
    const hue = AURORA_HUES[opts.hue] || AURORA_HUES.olive;
    const lights = (AURORA_LAYOUTS[opts.layout] || AURORA_LAYOUTS.hero).map(
      (l) => Object.assign({}, l, { col: hue[l.c] }),
    );
    const gain = clamp(opts.intensity == null ? 1 : +opts.intensity, 0, 2);
    const n = lights.length;
    // per-light frame params (typed arrays keep the inner loop allocation-free)
    const LX = new Float64Array(n),
      LY = new Float64Array(n),
      CR = new Float64Array(n),
      CG = new Float64Array(n),
      CB = new Float64Array(n),
      MA = new Float64Array(n),
      MB = new Float64Array(n),
      MC = new Float64Array(n),
      MD = new Float64Array(n),
      U0 = new Float64Array(n),
      V0 = new Float64Array(n),
      DU = new Float64Array(n),
      DV = new Float64Array(n);
    canvas.classList.add('m-aurora');
    canvas.setAttribute('aria-hidden', 'true');
    let grain = null;
    if (canvas.parentNode) {
      grain = el('i', 'm-aurora-grain');
      grain.setAttribute('aria-hidden', 'true');
      const url = grainURL();
      if (url) grain.style.backgroundImage = 'url(' + url + ')';
      canvas.insertAdjacentElement('afterend', grain);
    }
    let W = 0,
      H = 0,
      cssW = 0,
      cssH = 0,
      img = null,
      vig = null,
      dith = null,
      time = 0,
      acc = 1e3,
      cost = 0,
      avg = 0,
      samples = 0,
      quality = 1,
      stale = false;
    let tx = 0,
      ty = 0,
      mx = 0,
      my = 0,
      alive = true;

    function measure() {
      const r = canvas.getBoundingClientRect();
      cssW = r.width;
      cssH = r.height;
      if (cssW < 2 || cssH < 2) {
        W = H = 0;
        return;
      }
      const w = clamp(Math.round((cssW / 6) * quality), 40, 224),
        h = clamp(Math.round((w * cssH) / cssW), 12, 224);
      if (w === W && h === H) return;
      W = w;
      H = h;
      canvas.width = W;
      canvas.height = H;
      img = ctx.createImageData(W, H);
      vig = new Float32Array(W * H);
      dith = new Float32Array(W * H);
      const r2 = rng(0xd17e);
      for (let y = 0, i = 0; y < H; y++)
        for (let x = 0; x < W; x++, i++) {
          const u = (x + 0.5) / W - 0.5,
            v = (y + 0.5) / H - 0.5;
          vig[i] =
            1 -
            0.42 * smooth(0.36, 0.92, Math.sqrt(u * u * 1.15 + v * v * 1.6));
          dith[i] = (r2() + r2() - 1) * 0.9; // triangular dither: kills 8-bit banding in the dark tails
        }
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    }

    function render() {
      if (!W || !H) return;
      const t0 = now();
      const aspect = cssW / cssH,
        m = Math.sqrt(aspect);
      const par = cssH ? 12 / cssH : 0,
        tall = 0.62 + 0.38 * smooth(0.5, 1.4, aspect); // tall (mobile) panels: ease the lights off the copy
      for (let k = 0; k < n; k++) {
        const L = lights[k];
        const ox =
          Math.sin((time * 6.2832) / L.px + L.ph) * L.ax +
          Math.sin((time * 6.2832) / (L.px * 2.7) + L.ph * 2) * L.ax * 0.35;
        const oy = Math.sin((time * 6.2832) / L.py + L.ph * 1.7) * L.ay;
        LX[k] = (L.x + ox) * aspect + mx * par * L.d;
        LY[k] = L.y + oy + my * par * L.d;
        const rot =
          L.rot + Math.sin((time * 6.2832) / (L.py * 1.9) + L.ph) * 0.1;
        const co = Math.cos(rot),
          si = Math.sin(rot);
        const breathe =
          1 + Math.sin((time * 6.2832) / (L.px * 0.61) + L.ph * 3) * 0.06;
        const irx = 1 / (L.rx * m * breathe),
          iry = 1 / (L.ry * m * breathe);
        // pixel → light space is affine: u = dx·MA + dy·MB, v = dx·MC + dy·MD (stepped incrementally along each row)
        MA[k] = co * irx;
        MB[k] = si * irx;
        MC[k] = -si * iry;
        MD[k] = co * iry;
        const g = L.g * gain * tall;
        CR[k] = L.col[0] * g;
        CG[k] = L.col[1] * g;
        CB[k] = L.col[2] * g;
      }
      const d = img.data,
        lut = GAUSS,
        K = 2048 / 7,
        sx = aspect / W;
      const ir = INK[0],
        ig = INK[1],
        ib = INK[2];
      for (let y = 0, i = 0, o = 0; y < H; y++) {
        const py = (y + 0.5) / H;
        for (let k = 0; k < n; k++) {
          const dx0 = sx * 0.5 - LX[k],
            dy = py - LY[k];
          U0[k] = dx0 * MA[k] + dy * MB[k];
          V0[k] = dx0 * MC[k] + dy * MD[k];
          DU[k] = sx * MA[k];
          DV[k] = sx * MC[k];
        }
        for (let x = 0; x < W; x++, i++, o += 4) {
          let r = 0,
            g = 0,
            b = 0;
          for (let k = 0; k < n; k++) {
            const u = U0[k] + x * DU[k],
              v = V0[k] + x * DV[k],
              q = u * u + v * v;
            if (q < 7) {
              const f = lut[(q * K) | 0];
              r += CR[k] * f;
              g += CG[k] * f;
              b += CB[k] * f;
            }
          }
          // soft clip (never blows out), vignette, dither
          const vg = vig[i],
            dz = dith[i];
          d[o] = (ir + r / (1 + r * 0.00294)) * vg + dz;
          d[o + 1] = (ig + g / (1 + g * 0.00294)) * vg + dz;
          d[o + 2] = (ib + b / (1 + b * 0.00294)) * vg + dz;
        }
      }
      ctx.putImageData(img, 0, 0);
      cost = now() - t0;
      // slow machine: trade a little internal resolution for frame time (the image is soft, the loss is invisible)
      avg = avg ? avg * 0.94 + cost * 0.06 : cost;
      samples++;
      if (samples > 45 && avg > 1.7 && quality > 0.5) {
        quality *= 0.85;
        avg = 0;
        samples = 0;
        stale = true;
      }
    }

    const sub = Ticker.add(
      function (t, dt) {
        time += dt / 1000;
        mx += (tx - mx) * (1 - Math.exp(-dt / 320));
        my += (ty - my) * (1 - Math.exp(-dt / 320));
        acc += dt;
        if (acc < 30) return; // 30 fps is plenty for a drift this slow
        acc = 0;
        if (!W || stale) {
          stale = false;
          measure();
        } // resize + redraw in the same task: never a blank frame
        render();
      },
      { el: canvas, onKill: () => destroy(), paused: isReduced() },
    );

    const host = canvas.parentElement;
    const onMove = (e) => {
      if (!cssW || !cssH) return;
      const r = canvas.getBoundingClientRect();
      tx = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
      ty = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
    };
    if (host && opts.parallax !== false) {
      host.addEventListener('pointermove', onMove, { passive: true });
      host.addEventListener('pointerleave', onLeave, { passive: true });
    }
    let ro = null;
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => {
        if (!alive) return;
        measure();
        render();
      });
      ro.observe(canvas);
    }
    const offReduced = onReduced((r) => {
      if (r) {
        sub.pause();
        time = 0;
        mx = my = 0;
        render();
      } else sub.resume();
    });
    measure();
    render(); // a composed still from the very first paint (also the reduced-motion frame)

    function destroy() {
      if (!alive) return;
      alive = false;
      sub.remove();
      offReduced();
      if (ro) ro.disconnect();
      if (host) {
        host.removeEventListener('pointermove', onMove);
        host.removeEventListener('pointerleave', onLeave);
      }
      if (grain && grain.parentNode) grain.parentNode.removeChild(grain);
      release(canvas, 'aurora', handle);
    }
    const handle = { destroy: destroy, _cost: () => cost, _size: () => [W, H] };
    claim(canvas, 'aurora', handle);
    return handle;
  }

  /* ═════════════════════════════ WAVEFORM ═════════════════════════════ */
  function waveform(host, opts) {
    opts = opts || {};
    const dead = { start() {}, stop() {}, pulse() {}, destroy() {} };
    if (!host) return dead;
    replace(host, 'waveform');
    const n = clamp(Math.round(+opts.bars || 28), 4, 96);
    const root = el('span', 'm-wave');
    root.setAttribute('aria-hidden', 'true');
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'm-wave__svg');
    svg.setAttribute('focusable', 'false');
    const lines = [];
    for (let i = 0; i < n; i++) {
      const l = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('class', 'm-wave__bar');
      svg.appendChild(l);
      lines.push(l);
    }
    root.appendChild(svg);
    host.appendChild(root);
    const r = rng(0x5eed + n);
    const seed = lines.map(() => ({
      a: r() * 6.283,
      b: r() * 6.283,
      w: 0.75 + r() * 0.5,
    }));
    const val = new Float32Array(n);
    let W = 0,
      H = 0,
      sw = 3,
      running = false,
      ext = 0,
      level = 0,
      time = 0,
      alive = true,
      idle = true;

    function layout() {
      const b = root.getBoundingClientRect();
      W = b.width > 1 ? b.width : 168;
      H = b.height > 1 ? b.height : 40;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      const step = W / n;
      sw = clamp(step * 0.46, 1.5, 4);
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * step;
        lines[i].setAttribute('x1', x);
        lines[i].setAttribute('x2', x);
        lines[i].setAttribute('stroke-width', sw);
      }
      draw();
    }
    function draw() {
      const cy = H / 2,
        max = Math.max(0, H / 2 - sw / 2);
      for (let i = 0; i < n; i++) {
        const h = val[i] * max;
        lines[i].setAttribute('y1', (cy - h).toFixed(2));
        lines[i].setAttribute('y2', (cy + h).toFixed(2));
        lines[i].style.opacity = (
          0.42 +
          0.58 * clamp(val[i] * 6, 0, 1)
        ).toFixed(3);
      }
    }
    const sub = Ticker.add(
      function (t, dt) {
        time += dt / 1000;
        ext *= Math.exp(-dt / 170);
        // synthetic "speech" envelope: syllables + breath, used when nothing external drives the bars
        const syll = Math.pow(
          Math.abs(Math.sin(time * 4.1) * Math.sin(time * 1.3 + 0.6)),
          0.55,
        );
        const synth = running
          ? 0.34 + 0.56 * syll + 0.1 * Math.sin(time * 9.7)
          : 0;
        const target = Math.max(ext, synth);
        level +=
          (target - level) * (1 - Math.exp(-dt / (target > level ? 55 : 160)));
        let peak = 0;
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1),
            win = 0.28 + 0.72 * Math.pow(Math.sin(Math.PI * u), 0.85);
          const s = seed[i];
          const wob =
            0.5 +
            0.28 * Math.sin(time * 7.3 * s.w + s.a) +
            0.22 * Math.sin(time * 12.1 * s.w + s.b + u * 5) +
            0.16 * Math.sin(u * 14 - time * 5.2);
          const goal = clamp(
            level * win * (0.22 + 1.05 * clamp(wob, 0.06, 1.1)),
            0,
            1,
          );
          val[i] +=
            (goal - val[i]) * (1 - Math.exp(-dt / (goal > val[i] ? 45 : 110)));
          if (val[i] > peak) peak = val[i];
        }
        if (!running && ext < 0.004 && peak < 0.004) {
          val.fill(0);
          idle = true;
          sub.pause();
        }
        draw();
      },
      { el: root, onKill: () => destroy(), paused: true },
    );
    const wake = () => {
      if (!alive) return;
      if (isReduced()) {
        staticFrame();
        return;
      }
      idle = false;
      sub.resume();
    };
    function staticFrame() {
      // reduced motion: a still, legible state instead of movement
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        val[i] = running
          ? (0.2 + 0.5 * Math.pow(Math.sin(Math.PI * u), 1.2)) *
            (0.6 + 0.4 * Math.abs(Math.sin(i * 1.7)))
          : 0;
      }
      draw();
    }
    let ro = null;
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => {
        if (alive) layout();
      });
      ro.observe(root);
    }
    const offReduced = onReduced((rd) => {
      if (rd) {
        sub.pause();
        staticFrame();
      } else if (running) wake();
    });
    layout();

    function destroy() {
      if (!alive) return;
      alive = false;
      sub.remove();
      offReduced();
      if (ro) ro.disconnect();
      if (root.parentNode) root.parentNode.removeChild(root);
      release(host, 'waveform', handle);
    }
    const handle = {
      start() {
        if (!alive) return;
        running = true;
        root.classList.add('is-live');
        wake();
      },
      stop() {
        if (!alive) return;
        running = false;
        root.classList.remove('is-live');
        if (isReduced()) staticFrame();
      },
      pulse(lv) {
        if (!alive) return;
        ext = Math.max(ext, clamp(+lv || 0, 0, 1));
        wake();
      },
      destroy: destroy,
      _idle: () => idle,
    };
    claim(host, 'waveform', handle);
    return handle;
  }

  /* ═════════════════════════════ TYPE INTO ═════════════════════════════ */
  function typeInto(input, text, opts) {
    opts = opts || {};
    text = String(text == null ? '' : text);
    const cps = clamp(+opts.cps || 22, 2, 240);
    const isField = !!input && /^(INPUT|TEXTAREA)$/.test(input.tagName || '');
    const rand = rng(hash(text) ^ 0x51ed);
    let i = 0,
      timer = 0,
      finished = false,
      resolve,
      wasConnected = !!(input && input.isConnected);
    const promise = new Promise((r) => {
      resolve = r;
    });
    if (input) {
      const prev = current(input, 'type');
      if (prev) prev.cancel();
    }

    function write(partial) {
      if (input) {
        if (isField) {
          input.value = partial;
          try {
            input.setSelectionRange(partial.length, partial.length);
          } catch {
            /* not a text field */
          }
          try {
            input.dispatchEvent(new Event('input', { bubbles: true }));
          } catch {
            /* noop */
          }
        } else input.textContent = partial;
      }
      if (typeof opts.onTick === 'function') {
        try {
          opts.onTick(partial);
        } catch {
          /* caller error must not stall typing */
        }
      }
    }
    function end(value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (input) release(input, 'type', promise);
      resolve(value);
    }
    function step() {
      if (finished) return;
      if (input) {
        if (input.isConnected) wasConnected = true;
        else if (wasConnected) {
          end(text.slice(0, i));
          return;
        }
      }
      if (i >= text.length) {
        end(text);
        return;
      }
      let chunk = 1;
      if (opts.by === 'word') {
        const m = /^\s*\S+\s?/.exec(text.slice(i));
        chunk = m ? m[0].length : 1;
      }
      i = Math.min(text.length, i + chunk);
      write(text.slice(0, i));
      if (i >= text.length) {
        end(text);
        return;
      }
      const ch = text[i - 1],
        base = 1000 / cps;
      let d = base * chunk * (0.5 + rand() * 0.95);
      if (ch === ',' || ch === ';') d += 240 + rand() * 140;
      else if (/[.!?…:]/.test(ch)) d += 380 + rand() * 160;
      else if (ch === ' ') d += base * 0.35;
      if (rand() < 0.045) d += 150 + rand() * 120; // the odd hesitation
      timer = setTimeout(step, d);
    }
    promise.cancel = function () {
      end(text.slice(0, i));
    };
    promise.finish = function () {
      if (finished) return;
      i = text.length;
      write(text);
      end(text);
    };
    if (input) claim(input, 'type', promise);
    if (isReduced()) {
      i = text.length;
      write(text);
      end(text);
      return promise;
    }
    if (!opts.append) write('');
    timer = setTimeout(step, 140);
    return promise;
  }

  /* ═════════════════════════════ GAUGE ═════════════════════════════ */
  function gauge(host, opts) {
    opts = opts || {};
    if (!host) return { set() {}, destroy() {} };
    const size = clamp(+opts.size || 120, 48, 480);
    const prev = current(host, 'gauge');
    if (prev && prev._size === size && prev._alive()) return prev;
    replace(host, 'gauge');
    const id = 'mg' + ++uid,
      C = 60,
      R = 55,
      SW = 10,
      CIRC = 2 * Math.PI * R,
      N = 72;
    const colorAt = (t) => mixRgb(OLIVE, LIME, Math.pow(clamp(t, 0, 1), 1.25));
    let segs = '';
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 2 * Math.PI - Math.PI / 2,
        a1 =
          ((i + 1) / N) * 2 * Math.PI - Math.PI / 2 + (i < N - 1 ? 0.014 : 0);
      segs +=
        '<path d="M' +
        (C + R * Math.cos(a0)).toFixed(3) +
        ' ' +
        (C + R * Math.sin(a0)).toFixed(3) +
        'A' +
        R +
        ' ' +
        R +
        ' 0 0 1 ' +
        (C + R * Math.cos(a1)).toFixed(3) +
        ' ' +
        (C + R * Math.sin(a1)).toFixed(3) +
        '" stroke="' +
        css(colorAt((i + 0.5) / N)) +
        '"/>';
    }
    const root = fromHTML(
      '<div class="m-gauge" role="img" style="--m-size:' +
        size +
        'px">' +
        '<svg class="m-gauge__svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
        '<defs><mask id="' +
        id +
        '-m" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">' +
        '<circle data-arc cx="60" cy="60" r="' +
        R +
        '" fill="none" stroke="#fff" stroke-width="' +
        (SW + 1) +
        '" stroke-dasharray="0 ' +
        CIRC.toFixed(2) +
        '" transform="rotate(-90 60 60)"/></mask>' +
        '<clipPath id="' +
        id +
        '-c"><rect x="60" y="-12" width="40" height="40"/></clipPath><radialGradient id="' +
        id +
        '-s"><stop offset="0" stop-color="#0B1215" stop-opacity=".34"/><stop offset=".6" stop-color="#0B1215" stop-opacity=".2"/><stop offset="1" stop-color="#0B1215" stop-opacity="0"/></radialGradient></defs>' +
        '<circle class="m-gauge__pulse" cx="60" cy="60" r="' +
        R +
        '"/>' +
        '<circle class="m-gauge__track" cx="60" cy="60" r="' +
        R +
        '"/>' +
        '<g fill="none" stroke-width="' +
        SW +
        '" mask="url(#' +
        id +
        '-m)">' +
        segs +
        '</g>' +
        '<circle data-start cx="60" cy="' +
        (C - R) +
        '" r="' +
        (SW / 2 - 0.2) +
        '" fill="' +
        css(OLIVE) +
        '" opacity="0"/>' +
        '<g data-shadow opacity="0"><circle cx="63.4" cy="' +
        (C - R) +
        '" r="5.2" fill="url(#' +
        id +
        '-s)" clip-path="url(#' +
        id +
        '-c)"/></g>' +
        '<circle data-head r="' +
        (SW / 2 + 0.15) +
        '" opacity="0"/>' +
        '</svg>' +
        '<div class="m-gauge__center" aria-hidden="true"><span class="m-gauge__value"><span class="m-gauge__num">0</span><span class="m-gauge__pct">%</span></span><span class="m-gauge__label"></span></div>' +
        '<span class="ui-sr" aria-live="polite"></span></div>',
    );
    host.appendChild(root);
    const arc = root.querySelector('[data-arc]'),
      head = root.querySelector('[data-head]'),
      start = root.querySelector('[data-start]'),
      shadow = root.querySelector('[data-shadow]'),
      num = root.querySelector('.m-gauge__num'),
      lab = root.querySelector('.m-gauge__label'),
      live = root.querySelector('[aria-live]');
    let cur = 0,
      tw = null,
      labelText = '',
      alive = true,
      labelTimer = 0,
      pulseTimer = 0,
      shown = -1;

    function apply(v) {
      cur = v;
      const f = v / 100,
        a = f * 2 * Math.PI - Math.PI / 2;
      arc.setAttribute(
        'stroke-dasharray',
        (CIRC * f).toFixed(2) + ' ' + CIRC.toFixed(2),
      );
      const on = v > 0.4 ? 1 : 0;
      head.setAttribute('cx', (C + R * Math.cos(a)).toFixed(2));
      head.setAttribute('cy', (C + R * Math.sin(a)).toFixed(2));
      head.setAttribute('fill', css(colorAt(f)));
      head.setAttribute('opacity', on);
      start.setAttribute('opacity', on);
      // the head's soft shadow only falls ahead of it, onto the start of the ring (clip = half-plane past the head)
      shadow.setAttribute(
        'transform',
        'rotate(' + (f * 360).toFixed(2) + ' 60 60)',
      );
      shadow.setAttribute('opacity', smooth(88, 99, v).toFixed(3));
      const iv = Math.round(v);
      if (iv !== shown) {
        shown = iv;
        num.textContent = String(iv);
      }
    }
    function setLabel(text) {
      text = String(text == null ? '' : text);
      if (text === labelText) return;
      labelText = text;
      clearTimeout(labelTimer);
      if (isReduced() || !lab.textContent) {
        lab.textContent = text;
        lab.classList.remove('is-swap');
        return;
      }
      lab.classList.add('is-swap');
      labelTimer = setTimeout(() => {
        lab.textContent = text;
        lab.classList.remove('is-swap');
      }, 130);
    }
    function set(pct, label) {
      if (!alive) return handle;
      pct = clamp(Math.round(+pct || 0), 0, 100);
      if (label !== undefined) setLabel(label);
      const say = pct + ' %' + (labelText ? ' — ' + labelText : '');
      root.setAttribute('aria-label', say);
      live.textContent = say;
      if (tw) tw.cancel();
      const from = cur;
      if (from === pct) {
        apply(pct);
        return handle;
      }
      tw = tween(700, (e) => apply(lerp(from, pct, e)), {
        ease: ease.outQuart,
        el: root,
      });
      tw.promise.then((ok) => {
        if (!ok || !alive || pct < 100 || from >= 100 || isReduced()) return;
        root.classList.remove('is-pulse');
        reflow(root);
        root.classList.add('is-pulse');
        clearTimeout(pulseTimer);
        pulseTimer = setTimeout(() => root.classList.remove('is-pulse'), 950);
      });
      return handle;
    }
    function destroy() {
      if (!alive) return;
      alive = false;
      if (tw) tw.cancel();
      clearTimeout(labelTimer);
      clearTimeout(pulseTimer);
      if (root.parentNode) root.parentNode.removeChild(root);
      release(host, 'gauge', handle);
    }
    const handle = {
      set: set,
      destroy: destroy,
      _size: size,
      _alive: () => alive && root.isConnected,
      get value() {
        return cur;
      },
    };
    apply(0);
    claim(host, 'gauge', handle);
    return handle;
  }

  /* ═════════════════════════════ COUNT UP ═════════════════════════════ */
  const counts = new WeakMap();
  function countUp(node, to, opts) {
    opts = opts || {};
    to = +to || 0;
    const dec = clamp(opts.decimals | 0, 0, 6);
    let fmt;
    try {
      fmt = new Intl.NumberFormat(opts.locale || 'fr-FR', {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
      });
    } catch {
      fmt = { format: (v) => v.toFixed(dec) };
    }
    const pre = opts.prefix || '',
      suf = opts.suffix || '';
    const done = (v) => {
      const p = Promise.resolve(v);
      p.cancel = () => {};
      return p;
    };
    if (!node) return done(to);
    const prev = counts.get(node);
    if (prev && prev.tw) prev.tw.cancel();
    const from = opts.from != null ? +opts.from || 0 : prev ? prev.value : 0;
    const state = { value: from, tw: null };
    counts.set(node, state);
    const write = (v) => {
      state.value = v;
      const k = Math.pow(10, dec);
      const q = Math.round(v * k) / k;
      node.textContent = pre + fmt.format(q === 0 ? 0 : q) + suf;
    };
    node.classList.add('m-num');
    if (from === to) {
      write(to);
      return done(to);
    }
    node.setAttribute('aria-busy', 'true');
    const tw = tween(
      opts.duration == null ? 700 : +opts.duration,
      (e) => write(lerp(from, to, e)),
      { ease: ease.outQuart, el: node },
    );
    state.tw = tw;
    const p = tw.promise.then((ok) => {
      if (state.tw === tw) {
        state.tw = null;
        node.removeAttribute('aria-busy');
        if (ok) write(to);
      }
      return state.value;
    });
    p.cancel = () => tw.cancel();
    return p;
  }

  /* ═════════════════════════════ FLY CHIP ═════════════════════════════ */
  function flyChip(fromRect, toEl, label) {
    const text = String(label == null ? '' : label);
    if (!toEl || !toEl.isConnected || !fromRect) return Promise.resolve();
    // An invisible twin reserves the landing slot: no layout jump on arrival, and parallel flights never collide.
    const slot = el('span', 'ui-chip m-flychip-slot', text);
    slot.setAttribute('aria-hidden', 'true');
    toEl.appendChild(slot);
    const freeSlot = () => {
      if (slot.parentNode) slot.parentNode.removeChild(slot);
    };
    if (isReduced()) {
      return new Promise((res) =>
        setTimeout(() => {
          freeSlot();
          res();
        }, 0),
      );
    }
    const ghost = el('span', 'ui-chip m-flychip', text);
    ghost.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(ghost);
    const gw = ghost.offsetWidth,
      gh = ghost.offsetHeight;
    const x0 = fromRect.left + fromRect.width / 2,
      y0 = fromRect.top + fromRect.height / 2;
    const end0 = slot.getBoundingClientRect();
    const dist = Math.hypot(
      end0.left + end0.width / 2 - x0,
      end0.top + end0.height / 2 - y0,
    );
    const total = clamp(320 + dist * 0.4, 380, 520),
      travel = total * 0.74; // ≤ 550 ms door to door
    const lift = clamp(dist * 0.28, 22, 96);
    const place = (x, y, s, o) => {
      ghost.style.transform =
        'translate3d(' +
        (x - gw / 2).toFixed(2) +
        'px,' +
        (y - gh / 2).toFixed(2) +
        'px,0) scale(' +
        s.toFixed(4) +
        ')';
      ghost.style.opacity = o.toFixed(3);
    };
    place(x0, y0, 0.9, 0);
    const tw = tween(
      total,
      function (_, p) {
        const r = slot.isConnected ? slot.getBoundingClientRect() : end0; // live target: survives scroll / reflow
        const x1 = r.left + r.width / 2,
          y1 = r.top + r.height / 2;
        const ms = p * total;
        if (ms < travel) {
          const u = ms / travel,
            e = ease.inOutCubic(u);
          const cx = lerp(x0, x1, 0.5),
            cy = Math.min(y0, y1) - lift,
            k = 1 - e;
          place(
            k * k * x0 + 2 * k * e * cx + e * e * x1,
            k * k * y0 + 2 * k * e * cy + e * e * y1,
            lerp(0.9, 1, ease.outCubic(u)),
            clamp(u / 0.16, 0, 1),
          );
        } else {
          const u = (ms - travel) / (total - travel);
          ghost.classList.add('is-landed');
          place(x1, y1, 1 + 0.04 * Math.sin(Math.PI * u), 1);
        }
      },
      { ease: ease.linear },
    );
    return tw.promise.then(() => {
      freeSlot();
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
    });
  }

  /* ═════════════════════════════ TEST TUBE (shared by lab + tubes) ═════════════════════════════
     Drawn in a 72 × 286 box: tube 0…214, mirror reflection on the shelf 214…286. */
  const TUBE = {
    cx: 36,
    half: 14.7,
    bottom: 210.7,
    top: 30,
    vbH: 286,
    tubeH: 214,
  };
  function tubeSVG(ref, best) {
    const id = 'mt' + ++uid;
    const col = parseHex(ref && ref.color),
      light = css(mixRgb(col, WHITE, 0.36)),
      dark = css(mixRgb(col, INK, 0.42)),
      surf = css(mixRgb(col, WHITE, 0.58));
    const capA = best ? '#EEF38A' : '#F6F6F2',
      capB = best ? '#D2DA4E' : '#D3D6D2',
      capC = best ? '#9AA31C' : '#9A9F9C';
    const name = String(ref && ref.id != null ? ref.id : '');
    const fs = clamp(64 / (Math.max(name.length, 1) * 0.74), 4.5, 8.6).toFixed(
      2,
    );
    const u = (s) => 'url(#' + id + '-' + s + ')';
    return (
      '<svg class="m-tube__svg" viewBox="0 0 72 286" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="' +
      id +
      '-glass" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".16" stop-color="#fff" stop-opacity=".06"/><stop offset=".5" stop-color="#fff" stop-opacity=".02"/><stop offset=".84" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity=".18"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-liq" gradientUnits="userSpaceOnUse" x1="0" y1="132" x2="0" y2="212"><stop offset="0" stop-color="' +
      light +
      '"/><stop offset=".42" stop-color="' +
      css(col) +
      '"/><stop offset="1" stop-color="' +
      dark +
      '"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-shade" gradientUnits="userSpaceOnUse" x1="21" y1="0" x2="51" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".24" stop-color="#000" stop-opacity="0"/><stop offset=".56" stop-color="#fff" stop-opacity=".16"/><stop offset=".74" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".30"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-cap" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="' +
      capB +
      '"/><stop offset=".28" stop-color="' +
      capA +
      '"/><stop offset=".56" stop-color="' +
      capA +
      '"/><stop offset=".86" stop-color="' +
      capB +
      '"/><stop offset="1" stop-color="' +
      capC +
      '"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-paper" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#CFCCBF"/><stop offset=".2" stop-color="#F3F2EC"/><stop offset=".46" stop-color="#FFFFFF"/><stop offset=".8" stop-color="#F1EFE8"/><stop offset="1" stop-color="#C9C6B8"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-spec" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".1" stop-color="#fff" stop-opacity=".7"/><stop offset=".68" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-fade" gradientUnits="userSpaceOnUse" x1="0" y1="214" x2="0" y2="258"><stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<clipPath id="' +
      id +
      '-in"><path d="M21.3 26V196a14.7 14.7 0 0 0 29.4 0V26Z"/></clipPath>' +
      '<mask id="' +
      id +
      '-mask" maskUnits="userSpaceOnUse" x="0" y="214" width="72" height="72"><rect x="0" y="214" width="72" height="72" fill="' +
      u('fade') +
      '"/></mask>' +
      '</defs>' +
      '<g id="' +
      id +
      '-g">' +
      // stopper plug, seen through the glass neck
      '<path d="M25.6 21h20.8l-1.1 15.2a2.2 2.2 0 0 1-2.2 2H28.9a2.2 2.2 0 0 1-2.2-2Z" fill="' +
      capC +
      '" opacity=".88"/>' +
      '<path d="M26.4 31h19.2" stroke="#000" stroke-opacity=".16" stroke-width=".8"/>' +
      // glass body
      '<path d="M19 25V196a17 17 0 0 0 34 0V25Z" fill="' +
      u('glass') +
      '" stroke="#fff" stroke-opacity=".62" stroke-width="1.1"/>' +
      // liquid: body, cylinder shading, bubbles, surface seen slightly from above, bright front edge
      '<g clip-path="' +
      u('in') +
      '"><path data-liq fill="' +
      u('liq') +
      '"/><path data-shade fill="' +
      u('shade') +
      '"/><g data-bubbles></g>' +
      '<path data-surf fill="' +
      surf +
      '" fill-opacity=".9"/><path data-edge fill="none" stroke="#fff" stroke-opacity=".62" stroke-width=".7" stroke-linecap="round"/></g>' +
      // inner wall = glass thickness
      '<path d="M21.3 28V196a14.7 14.7 0 0 0 29.4 0V28" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width=".6"/>' +
      // long specular (under the label), then paper label with the reference id
      '<rect x="22.5" y="31" width="2.5" height="166" rx="1.25" fill="' +
      u('spec') +
      '"/>' +
      '<g class="m-tube__label"><rect x="24.6" y="45.5" width="24" height="86" rx="2.2" fill="#000" opacity=".22"/>' +
      '<rect x="24" y="44" width="24" height="86" rx="2.2" fill="' +
      u('paper') +
      '"/>' +
      '<path d="M24 122.6h24v5.2a2.2 2.2 0 0 1-2.2 2.2H26.2a2.2 2.2 0 0 1-2.2-2.2Z" fill="#929C00"/>' +
      '<path d="M27.4 49.4h17.2" stroke="#0B1215" stroke-opacity=".28" stroke-width=".6"/>' +
      '<text class="m-tube__id" transform="translate(36 86) rotate(-90)" text-anchor="middle" dominant-baseline="central" font-size="' +
      fs +
      '">' +
      esc(name) +
      '</text></g>' +
      // secondary highlights: right edge, rounded bottom
      '<rect x="48.3" y="38" width="1" height="140" rx=".5" fill="#fff" opacity=".22"/>' +
      '<path d="M24.7 199a11.4 11.4 0 0 0 7.4 9.4" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.3" stroke-linecap="round"/>' +
      '<path d="M44.5 207.4a11.4 11.4 0 0 0 3.6-4.4" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1" stroke-linecap="round"/>' +
      // lip
      '<rect x="15" y="20.6" width="42" height="5.8" rx="2.9" fill="#fff" fill-opacity=".26" stroke="#fff" stroke-opacity=".78" stroke-width=".9"/>' +
      '<path d="M18.5 22.4h13" stroke="#fff" stroke-opacity=".7" stroke-width=".9" stroke-linecap="round"/>' +
      // stopper cap
      '<path d="M25.5 2h21a4.5 4.5 0 0 1 4.5 4.5V20.6H21V6.5A4.5 4.5 0 0 1 25.5 2Z" fill="' +
      u('cap') +
      '"/>' +
      '<path d="M21 16.4h30v4.2H21Z" fill="#000" opacity=".1"/>' +
      '<path d="M26 5.6h11" stroke="#fff" stroke-opacity=".7" stroke-width="1.5" stroke-linecap="round"/>' +
      '</g>' +
      '<g mask="' +
      u('mask') +
      '"><use href="#' +
      id +
      '-g" transform="translate(0 428) scale(1 -1)"/></g>' +
      '</svg>'
    );
  }

  function makeTube(ref, best, seed) {
    const col = parseHex(ref && ref.color);
    const root = el('div', 'm-tube' + (best ? ' is-best' : ''));
    root.style.setProperty('--m-liquid-rgb', col.join(','));
    root.style.setProperty('--m-fill', '0');
    const caustic = el('i', 'm-tube__caustic');
    caustic.setAttribute('aria-hidden', 'true');
    const glass = el('span', 'm-tube__glass');
    glass.innerHTML = tubeSVG(ref, best);
    root.appendChild(caustic);
    root.appendChild(glass);
    const liq = glass.querySelector('[data-liq]'),
      shade = glass.querySelector('[data-shade]'),
      surf = glass.querySelector('[data-surf]'),
      edge = glass.querySelector('[data-edge]'),
      bubG = glass.querySelector('[data-bubbles]');
    const r = rng(seed || 7);
    const NB = 4 + Math.floor(r() * 3);
    const bubbles = [];
    for (let i = 0; i < NB; i++) {
      const c = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('fill', '#fff');
      c.setAttribute('fill-opacity', '.22');
      c.setAttribute('stroke', '#fff');
      c.setAttribute('stroke-opacity', '.7');
      c.setAttribute('stroke-width', '.45');
      bubG.appendChild(c);
      bubbles.push({
        node: c,
        x0: 27 + r() * 18,
        y: 150 + r() * 54,
        r: 0.8 + r() * 1.5,
        v: 7 + r() * 15,
        w: 1.2 + r() * 2,
        ph: r() * 6.28,
        wait: r() * 1.6,
      });
    }
    let level = 0,
      anim = null,
      agit = 1,
      tilt = 0,
      tiltV = 0,
      time = r() * 10,
      lastFill = -1;
    const XS = [];
    for (let x = 20.6; x <= 51.5; x += 2.2) XS.push(x);
    const FX = new Float32Array(XS.length),
      BX = new Float32Array(XS.length);
    // smooth curve through sampled heights (quadratic segments through the midpoints): no facets, even when agitated
    function curve(ys, reverse) {
      const n = XS.length,
        at = (i) => (reverse ? n - 1 - i : i);
      let d =
        (reverse ? 'L' : 'M') +
        XS[at(0)].toFixed(2) +
        ' ' +
        ys[at(0)].toFixed(2);
      for (let i = 1; i < n - 1; i++) {
        const a = at(i),
          b = at(i + 1);
        d +=
          'Q' +
          XS[a].toFixed(2) +
          ' ' +
          ys[a].toFixed(2) +
          ' ' +
          ((XS[a] + XS[b]) / 2).toFixed(2) +
          ' ' +
          ((ys[a] + ys[b]) / 2).toFixed(2);
      }
      return (
        d + 'L' + XS[at(n - 1)].toFixed(2) + ' ' + ys[at(n - 1)].toFixed(2)
      );
    }

    function surfaceY() {
      return TUBE.bottom - level * (TUBE.bottom - TUBE.top);
    }
    function draw(still) {
      if (level <= 0.004) {
        liq.setAttribute('d', '');
        shade.setAttribute('d', '');
        surf.setAttribute('d', '');
        edge.setAttribute('d', '');
        for (const b of bubbles) b.node.setAttribute('opacity', 0);
        return;
      }
      const base = surfaceY(),
        A = still ? 0 : 0.85 * agit,
        t = time;
      for (let i = 0; i < XS.length; i++) {
        const x = XS[i],
          u = clamp((x - TUBE.cx) / TUBE.half, -1, 1);
        const lens = 2.2 * Math.sqrt(1 - u * u * 0.97); // surface seen slightly from above
        const men = 1.1 * Math.pow(Math.abs(u), 4); // meniscus climbs the glass
        const w1 =
          A *
          (0.7 * Math.sin(x * 0.27 + t * 1.9) +
            0.3 * Math.sin(x * 0.47 - t * 2.7 + 1.3));
        const w2 =
          A *
          0.7 *
          (0.7 * Math.sin(x * 0.27 + t * 1.9 + 2.0) +
            0.3 * Math.sin(x * 0.47 - t * 2.7 + 3.4));
        const tl = tilt * (x - TUBE.cx);
        FX[i] = base + lens + w1 + tl - men;
        BX[i] = base - lens + w2 + tl - men;
      }
      const front = curve(FX, false);
      const body = curve(BX, false) + 'L52 214L20 214Z';
      liq.setAttribute('d', body);
      shade.setAttribute('d', body);
      surf.setAttribute('d', front + curve(BX, true) + 'Z');
      edge.setAttribute('d', front);
      for (const b of bubbles) {
        const span = TUBE.bottom - 6 - base;
        if (span < 10 || b.wait > 0) {
          b.node.setAttribute('opacity', 0);
          continue;
        }
        const life =
          clamp((204 - b.y) / 9, 0, 1) * clamp((b.y - base - 3) / 7, 0, 1);
        b.node.setAttribute(
          'cx',
          (b.x0 + (still ? 0 : Math.sin(time * b.w + b.ph) * 1.1)).toFixed(2),
        );
        b.node.setAttribute('cy', b.y.toFixed(2));
        b.node.setAttribute(
          'r',
          (b.r * (0.8 + 0.3 * (1 - (b.y - base) / Math.max(span, 1)))).toFixed(
            2,
          ),
        );
        b.node.setAttribute('opacity', life.toFixed(3));
      }
    }
    function fillVar() {
      const f = clamp(level / 0.38, 0, 1.15);
      if (Math.abs(f - lastFill) > 0.004) {
        lastFill = f;
        root.style.setProperty('--m-fill', f.toFixed(3));
      }
    }
    function tick(dt) {
      const s = dt / 1000;
      time += s;
      if (anim) {
        anim.t += dt;
        const p = clamp(anim.t / anim.dur, 0, 1);
        level = lerp(anim.from, anim.to, ease.outBack(p, 1.35));
        if (p >= 1) {
          level = anim.to;
          anim = null;
        }
        fillVar();
      }
      agit = 1 + (agit - 1) * Math.exp(-dt / 1100);
      tiltV += (-tilt * 42 - tiltV * 3.4) * s;
      tilt += tiltV * s;
      const base = surfaceY();
      for (const b of bubbles) {
        if (b.wait > 0) {
          b.wait -= s;
          continue;
        }
        b.y -= b.v * s * (0.7 + 0.3 * agit);
        if (b.y < base + 3) {
          b.y = 198 + r() * 8;
          b.x0 = 27 + r() * 18;
          b.r = 0.8 + r() * 1.5;
          b.v = 7 + r() * 15;
          b.wait = 0.2 + r() * 2.2;
        }
      }
      draw(false);
    }
    const onEnter = () => {
      if (!isReduced() && level > 0.05) {
        tiltV += (r() < 0.5 ? -1 : 1) * 0.055;
        agit = Math.max(agit, 2.4);
      }
    };
    glass.addEventListener('pointerenter', onEnter);
    return {
      el: root,
      glass: glass,
      tick: tick,
      setLevel(v) {
        anim = null;
        level = clamp(v, 0, 1);
        agit = 1;
        tilt = 0;
        tiltV = 0;
        fillVar();
        for (const b of bubbles) b.wait = 0;
        draw(isReduced());
      },
      fillTo(v, dur) {
        anim = { from: level, to: clamp(v, 0, 1), dur: dur || 950, t: 0 };
        agit = 2.6;
        tiltV += 0.022;
      },
      nudge: onEnter,
      settle() {
        draw(true);
      },
      destroy() {
        glass.removeEventListener('pointerenter', onEnter);
      },
    };
  }
  function mountAurora(stage, layout, intensity) {
    const c = doc.createElement('canvas');
    stage.insertBefore(c, stage.firstChild);
    return aurora(c, { layout: layout, intensity: intensity });
  }
  const SPARK =
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><path d="M8 1.2l1.5 4.1a2 2 0 0 0 1.2 1.2L14.8 8l-4.1 1.5a2 2 0 0 0-1.2 1.2L8 14.8l-1.5-4.1a2 2 0 0 0-1.2-1.2L1.2 8l4.1-1.5a2 2 0 0 0 1.2-1.2Z" fill="currentColor"/></svg>';

  /* ═════════════════════════════ TUBES STAGE ═════════════════════════════ */
  function tubes(host, opts) {
    opts = opts || {};
    if (!host) return { destroy() {} };
    replace(host, 'tubes');
    const refs = (Array.isArray(opts.refs) ? opts.refs : []).slice(0, 4);
    const anyBest = refs.some((r) => r && r.best === true);
    const root = el('div', 'm-tubes m-stage');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', opts.label || 'Références proposées');
    root.style.setProperty('--m-n', String(Math.max(refs.length, 1)));
    const au = opts.aurora === false ? null : mountAurora(root, 'center', 0.9);
    const row = el('div', 'm-tubes__row');
    const shelf = el('i', 'm-shelf');
    shelf.setAttribute('aria-hidden', 'true');
    row.appendChild(shelf);
    const items = refs.map((ref, i) => {
      const best = anyBest ? ref.best === true : i === 0;
      const fig = el('figure', 'm-tubes__item' + (best ? ' is-best' : ''));
      fig.style.setProperty('--m-i', String(i));
      const tube = makeTube(
        ref,
        best,
        11 + i * 7 + hash(String(ref && ref.id)),
      );
      fig.appendChild(tube.el);
      const cap = el('figcaption', 'm-tubes__cap');
      cap.appendChild(
        el('span', 'm-tubes__name', ref && ref.name != null ? ref.name : ''),
      );
      if (ref && ref.tag) {
        const tag = el('span', 'm-tubes__tag');
        if (best) tag.innerHTML = SPARK;
        tag.appendChild(doc.createTextNode(ref.tag));
        cap.appendChild(tag);
      }
      fig.appendChild(cap);
      row.appendChild(fig);
      return { fig: fig, tube: tube };
    });
    root.appendChild(row);
    host.appendChild(root);
    let alive = true;
    const timers = [];
    const sub = Ticker.add(
      function (t, dt) {
        for (const it of items) it.tube.tick(dt);
      },
      { el: root, onKill: () => destroy(), paused: true },
    );
    function still() {
      root.classList.add('is-in');
      for (const it of items) {
        it.fig.classList.add('is-in');
        it.tube.setLevel(0.38);
      }
    }
    if (isReduced()) still();
    else {
      sub.resume();
      timers.push(
        setTimeout(() => {
          root.classList.add('is-in');
          items.forEach((it, i) => {
            timers.push(
              setTimeout(() => it.fig.classList.add('is-in'), i * 120),
            );
            timers.push(
              setTimeout(() => it.tube.fillTo(0.38, 1050), 260 + i * 170),
            );
          });
        }, 30),
      );
    }
    const offReduced = onReduced((rd) => {
      if (!alive) return;
      if (rd) {
        sub.pause();
        timers.forEach(clearTimeout);
        still();
      } else sub.resume();
    });
    function destroy() {
      if (!alive) return;
      alive = false;
      sub.remove();
      offReduced();
      timers.forEach(clearTimeout);
      items.forEach((it) => it.tube.destroy());
      if (au) au.destroy();
      if (root.parentNode) root.parentNode.removeChild(root);
      release(host, 'tubes', handle);
    }
    const handle = {
      destroy: destroy,
      nudge(i) {
        if (items[i]) items[i].tube.nudge();
      },
    };
    claim(host, 'tubes', handle);
    return handle;
  }

  /* ═════════════════════════════ LAB SCENE ═════════════════════════════ */
  const CAND_COLORS = [
    '#C9A545',
    '#B9506A',
    '#DD7B4B',
    '#D8475C',
    '#8FA83A',
    '#E0607A',
    '#C4577A',
    '#D65A68',
    '#E3B95A',
    '#CF5570',
    '#7FA6A0',
    '#E0708A',
    '#C96A3F',
    '#B85A76',
  ];
  const norm = (s) =>
    String(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^[\s.,;:!?«»"“”'’()]+|[\s.,;:!?«»"“”'’()]+$/g, '');
  function tokenize(text, keywords) {
    const kws = (keywords || []).map(norm).filter(Boolean);
    const words = String(text || '')
      .replace(/[«»"“”]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const strip = (s) => s.replace(/^[\s.,;:!?()]+|[\s.,;:!?()]+$/g, '');
    const out = [];
    for (let i = 0; i < words.length;) {
      let hit = 0;
      for (let len = Math.min(3, words.length - i); len >= 1; len--) {
        if (kws.indexOf(norm(words.slice(i, i + len).join(' '))) >= 0) {
          hit = len;
          break;
        }
      }
      const take = hit || 1,
        t = strip(words.slice(i, i + take).join(' '));
      if (t) out.push({ t: t, key: hit > 0 });
      i += take;
    }
    const MAX = 14; // long requests: keep every keyword, trim filler words, mark the cut
    if (out.length <= MAX) return out;
    let spare = MAX - 1 - out.filter((t) => t.key).length;
    const kept = out.filter((t) => t.key || spare-- > 0).slice(0, MAX - 1);
    kept.push({ t: '\u2026', key: false });
    return kept;
  }
  const CHECK =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3 8.6l3.2 3.2L13 4.6" pathLength="1"/></svg>';
  function candSVG(color, liqH) {
    const id = 'mc' + ++uid;
    return (
      '<svg viewBox="0 0 18 74" aria-hidden="true" focusable="false"><defs><clipPath id="' +
      id +
      '"><path d="M5.7 10V62.6a3.3 3.3 0 0 0 6.6 0V10Z"/></clipPath></defs>' +
      '<rect class="m-lab__ccap" x="5" y="1" width="8" height="6.4" rx="1.7"/><rect class="m-lab__clip" x="2.4" y="7" width="13.2" height="2.4" rx="1.2"/>' +
      '<path class="m-lab__cbody" d="M4.5 9.4V62.6a4.5 4.5 0 0 0 9 0V9.4Z"/>' +
      '<g clip-path="url(#' +
      id +
      ')"><rect class="m-lab__cliq" x="5" y="' +
      (67 - liqH) +
      '" width="8" height="' +
      liqH +
      '" fill="' +
      color +
      '"/></g>' +
      '<path d="M6.6 12V58" stroke="#fff" stroke-opacity=".35" stroke-width=".7" stroke-linecap="round"/></svg>'
    );
  }

  function lab(host, opts) {
    opts = opts || {};
    if (!host)
      return {
        done: Promise.resolve({ skipped: true }),
        skip() {},
        setTitle() {},
        titleEl: null,
        destroy() {},
      };
    replace(host, 'lab');
    const refs = (Array.isArray(opts.refs) ? opts.refs : []).slice(0, 3);
    const total = Math.max(refs.length, Math.round(+opts.total) || 0);
    const compatible = clamp(
      Math.round(opts.compatible == null ? 9 : +opts.compatible) || 0,
      refs.length,
      Math.max(total, refs.length),
    );
    const phases =
      Array.isArray(opts.phases) && opts.phases.length === 4
        ? opts.phases
        : ['LECTURE', 'RECHERCHE', 'VÉRIFICATION', 'PROPOSITION'];
    const captions = Array.isArray(opts.captions) ? opts.captions : null;
    const checks = Array.isArray(opts.checks)
      ? opts.checks
      : ['Raisons tirées des fiches', 'Source vérifiée', 'Aucun prix inventé'];
    const D = clamp(+opts.duration || 5200, 1500, 30000),
      k = D / 5200;
    // V3: the galaxy gets a longer RECHERCHE (LECTURE 17 % · RECHERCHE 43 % · VÉRIFICATION 25 % · PROPOSITION 15 %)
    let useGalaxy = opts.galaxy !== false && !isReduced();
    const P = useGalaxy
      ? [0, 0.17 * D, 0.6 * D, 0.85 * D, D]
      : [0, 1040 * k, 2810 * k, 4370 * k, D];
    let nf;
    try {
      nf = new Intl.NumberFormat('fr-FR');
    } catch {
      nf = { format: String };
    }
    const plural = (n, one, many) => (n > 1 ? many : one);
    const statLabels = [
      plural(total, 'référence lue', 'références lues'),
      plural(compatible, 'compatible', 'compatibles'),
      plural(refs.length, 'retenue', 'retenues'),
    ];
    const statFinal = [total, compatible, refs.length];
    let tokens = Array.isArray(opts.words)
      ? opts.words.map((w) =>
          typeof w === 'string'
            ? { t: w, key: false }
            : { t: String(w.t || w.text || ''), key: !!w.key },
        )
      : tokenize(opts.text, opts.keywords);
    if (!tokens.length)
      tokens = refs.length
        ? tokenize(String(refs[0].name || ''), [String(refs[0].name || '')])
        : [];

    /* ── DOM ── */
    const root = el('div', 'm-lab m-stage');
    root.dataset.phase = '0';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', opts.label || 'Analyse de votre demande');
    const au = opts.aurora === false ? null : mountAurora(root, 'center', 1);
    const head = el('div', 'm-lab__head');
    const title = el('h2', 'm-lab__title');
    const skipBtn = el(
      'button',
      'm-lab__skip',
      (opts.labels && opts.labels.skip) || 'Passer',
    );
    skipBtn.type = 'button';
    head.appendChild(title);
    head.appendChild(skipBtn);

    const scene = el('div', 'm-lab__scene');
    scene.setAttribute('aria-hidden', 'true');
    const tokWrap = el('div', 'm-lab__tokens');
    const tokEls = tokens.map((tk, i) => {
      const s = el('span', 'm-lab__token' + (tk.key ? ' is-key' : ''), tk.t);
      s.style.setProperty('--m-i', String(i));
      tokWrap.appendChild(s);
      return s;
    });
    const rack = el('div', 'm-lab__rack');
    const NC = 14;
    const pickIdx =
      refs.length === 1
        ? [6]
        : refs.length === 2
          ? [5, 8]
          : refs.length === 3
            ? [4, 7, 9]
            : [];
    const order = [5, 8, 7, 4, 9, 2, 11, 6, 1, 12, 3, 10, 0, 13];
    const matchSet = new Set(pickIdx);
    for (const i of order) {
      if (matchSet.size >= Math.min(Math.max(compatible, refs.length), NC - 3))
        break;
      matchSet.add(i);
    }
    const hr = rng(0xbeef);
    const cands = [];
    for (let i = 0; i < NC; i++) {
      const pi = pickIdx.indexOf(i);
      let color = CAND_COLORS[i % CAND_COLORS.length];
      if (pi >= 0) color = css(parseHex(refs[pi].color));
      else if (matchSet.has(i) && refs.length) {
        // compatible candidates stay in the colour family of the request
        const base = parseHex(refs[i % refs.length].color),
          other = parseHex(refs[(i + 1) % refs.length].color);
        color = css(
          mixRgb(
            mixRgb(base, other, hr()),
            hr() < 0.5 ? WHITE : [96, 20, 44],
            0.1 + hr() * 0.22,
          ),
        );
      }
      const c = el(
        'span',
        'm-lab__cand' +
          (matchSet.has(i) ? ' is-match' : '') +
          (pi >= 0 ? ' is-pick' : '') +
          (pi === 0 ? ' is-best' : ''),
      );
      c.style.setProperty('--m-i', String(i));
      c.innerHTML = candSVG(color, Math.round(18 + hr() * 18));
      rack.appendChild(c);
      cands.push(c);
    }
    const bar = el('i', 'm-lab__bar');
    rack.appendChild(bar);
    const scan = el('i', 'm-lab__scan');
    rack.appendChild(scan);
    const finalsWrap = el('div', 'm-lab__finals');
    const shelf = el('i', 'm-shelf');
    finalsWrap.appendChild(shelf);
    const finals = refs.map((ref, i) => {
      const f = el('div', 'm-lab__final');
      f.style.setProperty('--m-i', String(i));
      const tube = makeTube(
        ref,
        i === 0,
        5 + i * 13 + hash(String(ref && ref.id)),
      );
      f.appendChild(tube.el);
      f.appendChild(
        el('span', 'm-lab__name', ref && ref.name != null ? ref.name : ''),
      );
      finalsWrap.appendChild(f);
      return { el: f, tube: tube };
    });
    // narrow stages: the sentence leaves and only what was understood stays as the query
    const query = el('div', 'm-lab__query');
    tokens
      .filter((tk) => tk.key)
      .forEach((tk) =>
        query.appendChild(el('span', 'm-lab__token is-key is-in is-lit', tk.t)),
      );
    scene.appendChild(tokWrap);
    scene.appendChild(query);
    if (!useGalaxy) scene.appendChild(rack);
    scene.appendChild(finalsWrap);

    const funnel = el('div', 'm-lab__funnel');
    funnel.setAttribute('aria-hidden', 'true');
    const stats = statLabels.map((lb, i) => {
      if (i)
        funnel.appendChild(
          fromHTML(
            '<i class="m-lab__arrow"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M3 8h9.4M8.8 4.2 12.6 8l-3.8 3.8"/></svg></i>',
          ),
        );
      const s = el('span', 'm-lab__stat');
      const b = el('b', 'm-lab__n ui-num', '–');
      s.appendChild(b);
      s.appendChild(doc.createTextNode('\u00a0'));
      const words = lb.split(' ');
      if (i === 0 && words.length > 1) {
        s.appendChild(
          el('span', 'm-lab__long', words.slice(0, -1).join(' ') + ' '),
        );
        s.appendChild(doc.createTextNode(words[words.length - 1]));
      } else s.appendChild(doc.createTextNode(lb));
      funnel.appendChild(s);
      return { el: s, n: b, shown: -1 };
    });
    const checkList = el('ul', 'm-lab__checks');
    checkList.setAttribute('aria-hidden', 'true');
    const checkEls = checks.map((c) => {
      const li = el('li', 'm-lab__check');
      li.innerHTML = CHECK;
      li.appendChild(el('span', '', c));
      checkList.appendChild(li);
      return li;
    });
    const rail = el('ol', 'm-lab__rail');
    rail.setAttribute('aria-hidden', 'true');
    const railEls = phases.map((p) => {
      const li = el('li', 'm-lab__phase');
      const tr = el('i', 'm-lab__phasebar');
      const fill = el('b');
      tr.appendChild(fill);
      li.appendChild(tr);
      li.appendChild(el('span', 'm-lab__phasename', p));
      rail.appendChild(li);
      return { li: li, fill: fill };
    });
    const live = el('div', 'ui-sr');
    live.setAttribute('aria-live', 'polite');
    [head, scene, funnel, checkList, rail, live].forEach((n) =>
      root.appendChild(n),
    );
    host.appendChild(root);

    /* ── V3 galaxy (RECHERCHE) ── */
    const scanA = useGalaxy ? P[1] + 0.05 * D : P[1] + 330 * k,
      scanB = useGalaxy ? P[1] + 0.29 * D : P[1] + 1280 * k,
      sortAt = scanB + (useGalaxy ? 60 : 50) * k;
    let G = null;
    if (useGalaxy) {
      try {
        G = makeGalaxy(root, scene, {
          drops: galaxyDrops(opts, refs, total, compatible),
          times: {
            tIn: P[1] - 0.07 * D,
            scanA: scanA,
            scanB: scanB,
            sort: sortAt,
            P2: P[2],
            k: k,
          },
          targets: (i) => (finals[i] ? finals[i].tube.el : null),
        });
      } catch (e) {
        G = null;
        root.querySelectorAll('.m-lab__galaxy').forEach((c) => c.remove());
        if (window.__notaDebug) console.warn(e);
      }
      if (G && G.renderer !== 'none') root.classList.add('is-galaxy');
      else {
        if (G) G.destroy();
        G = null;
        scene.insertBefore(rack, finalsWrap);
      }
    }

    /* ── state ── */
    let t = 0,
      phase = -1,
      finished = false,
      alive = true,
      resolveDone,
      titleTimer = 0,
      watchdog = 0,
      flipped = false,
      sorted = false;
    const done = new Promise((r) => {
      resolveDone = r;
    });
    const timers = [];
    const cues = [];
    const at = (ms, fn) => cues.push({ ms: ms, fn: fn, hit: false });
    const say = (s) => {
      live.textContent = s;
    };
    function setStat(i, v) {
      const s = stats[i];
      v = Math.round(v);
      if (v !== s.shown) {
        s.shown = v;
        s.n.textContent = nf.format(v);
      }
    }
    function statOn(i) {
      stats.forEach((s, j) => {
        s.el.classList.toggle('is-now', j === i);
        if (j <= i) s.el.classList.add('is-on');
      });
      const arrows = funnel.querySelectorAll('.m-lab__arrow');
      arrows.forEach((a, j) => a.classList.toggle('is-on', j < i));
    }
    function setTitle(text) {
      text = String(text == null ? '' : text);
      clearTimeout(titleTimer);
      if (isReduced() || !title.textContent) {
        title.textContent = text;
        title.classList.remove('is-swap');
        return;
      }
      if (title.textContent === text) return;
      title.classList.add('is-swap');
      titleTimer = setTimeout(() => {
        title.textContent = text;
        title.classList.remove('is-swap');
      }, 150);
    }
    function setPhase(i) {
      if (i === phase) return;
      phase = i;
      root.dataset.phase = String(i);
      for (let j = 0; j < 4; j++) root.classList.toggle('is-p' + j, j <= i);
      railEls.forEach((r, j) => {
        r.li.classList.toggle('is-past', j < i);
        r.li.classList.toggle('is-current', j === i);
      });
      if (captions && captions[i] != null) setTitle(captions[i]);
      if (typeof opts.onPhase === 'function') {
        try {
          opts.onPhase(i, phases[i]);
        } catch {
          /* app callback */
        }
      }
    }
    function flip() {
      // the two picked candidates "grow" out of the rack into the front tubes
      if (flipped) return;
      flipped = true;
      if (G) return; // galaxy: the droplets fly into the tubes (cues below)
      finals.forEach((f, i) => {
        const g = f.tube.glass,
          cand = cands[pickIdx[i]];
        const a = cand ? cand.getBoundingClientRect() : null,
          b = g.getBoundingClientRect();
        if (a && a.width && b.width) {
          const tubeH = (b.height * TUBE.tubeH) / TUBE.vbH,
            s = a.height / tubeH;
          const dx = a.left + a.width / 2 - (b.left + b.width / 2),
            dy = a.bottom - (b.top + tubeH);
          g.style.transition = 'none';
          g.style.transform =
            'translate(' +
            dx.toFixed(1) +
            'px,' +
            dy.toFixed(1) +
            'px) scale(' +
            s.toFixed(4) +
            ')';
          reflow(g);
          g.style.transition = '';
        }
        f.el.classList.add('is-up');
        g.style.transform = '';
      });
    }
    function sort() {
      if (sorted) return;
      sorted = true;
      root.classList.add('is-sorted');
      cands.forEach((c) => c.classList.add('is-lit'));
    }
    function renderFinal() {
      tokEls.forEach((s) => {
        s.classList.add('is-in');
        if (s.classList.contains('is-key')) s.classList.add('is-lit');
      });
      sort();
      finals.forEach((f) => {
        f.tube.glass.style.transform = '';
        f.el.classList.add('is-up');
        f.tube.setLevel(0.38);
      });
      flipped = true;
      checkEls.forEach((c) => c.classList.add('is-on'));
      funnel.classList.add('is-on');
      stats.forEach((s, i) => setStat(i, statFinal[i]));
      statOn(2);
      railEls.forEach((r) => {
        r.fill.style.transform = 'scaleX(1)';
      });
      scan.style.opacity = '0';
      if (G) G.hide();
      setPhase(3);
      root.classList.add('is-final');
      say(
        nf.format(total) +
          ' ' +
          statLabels[0] +
          ', ' +
          compatible +
          ' ' +
          statLabels[1] +
          ', ' +
          refs.length +
          ' ' +
          statLabels[2] +
          (refs.length ? ' : ' + refs.map((r) => r.id).join(', ') : '') +
          '.',
      );
    }
    function finish(skipped) {
      if (finished) return;
      finished = true;
      clearTimeout(watchdog);
      root.classList.add('is-done');
      skipBtn.disabled = true;
      skipBtn.tabIndex = -1;
      sub.gate = true; // from here on only the ambient liquid runs: let it sleep off-screen
      if (isReduced()) sub.pause();
      resolveDone({ skipped: !!skipped });
    }
    function skip() {
      if (finished || !alive) return;
      root.classList.add('is-instant');
      cues.forEach((c) => {
        c.hit = true;
      });
      renderFinal();
      reflow(root);
      timers.push(setTimeout(() => root.classList.remove('is-instant'), 80));
      t = D;
      finish(true);
    }

    /* ── choreography ── */
    const nTok = tokEls.length,
      tokStep = nTok ? Math.min(62, 520 / nTok) : 0;
    at(0, () => {
      setPhase(0);
      say('Lecture de votre demande.');
    });
    tokEls.forEach((s, i) =>
      at((90 + i * tokStep) * k, () => s.classList.add('is-in')),
    );
    tokEls
      .filter((s) => s.classList.contains('is-key'))
      .forEach((s, j) =>
        at((560 + j * 85) * k, () => s.classList.add('is-lit')),
      );
    at(P[1], () => {
      setPhase(1);
      funnel.classList.add('is-on');
      statOn(0);
      say('Recherche dans le catalogue.');
    });
    at(sortAt, () => {
      sort();
      statOn(1);
      say(
        nf.format(total) +
          ' ' +
          statLabels[0] +
          ', ' +
          compatible +
          ' ' +
          statLabels[1] +
          '.',
      );
    });
    at(P[2], () => {
      setPhase(2);
      flip();
      say('Vérification des sources.');
    });
    if (G) {
      finals.forEach((f, i) =>
        at(P[2] + 0.05 * D + i * 70 * k, () => f.el.classList.add('is-up')),
      );
      finals.forEach((f, i) =>
        at(P[2] + 0.118 * D + i * 70 * k, () => f.tube.fillTo(0.38, 900)),
      );
      at(P[2] + 0.23 * D, () => {
        if (G) G.hide();
      });
    } else
      finals.forEach((f, i) =>
        at(P[2] + (430 + i * 150) * k, () => f.tube.fillTo(0.38, 980)),
      );
    checkEls.forEach((c, i) =>
      at(P[2] + (560 + i * 300) * k, () => c.classList.add('is-on')),
    );
    at(P[3], () => {
      setPhase(3);
      statOn(2);
      setStat(2, refs.length);
      root.classList.add('is-final');
      say(
        refs.length +
          ' ' +
          statLabels[2] +
          (refs.length ? ' : ' + refs.map((r) => r.id).join(', ') : '') +
          '.',
      );
    });
    at(D, () => finish(false));
    cues.sort((a, b) => a.ms - b.ms);

    let rackW = 0,
      candX = null;
    function measureRack() {
      const rr = rack.getBoundingClientRect();
      rackW = rr.width;
      candX = cands.map((c) => {
        const b = c.getBoundingClientRect();
        return b.left + b.width / 2 - rr.left;
      });
    }
    const sub = Ticker.add(
      function (now_, dt) {
        if (!finished) {
          t += dt;
          for (const c of cues) {
            if (!c.hit && c.ms <= t) {
              c.hit = true;
              c.fn();
              if (finished) break;
            }
          }
          if (!finished) {
            if (G) {
              // V3: the galaxy drives the « références lues » counter
              if (!G.done) G.update(t, dt);
              if (t >= scanA - 60 && t <= scanB + 200)
                setStat(0, total * G.scannedFrac());
              else if (t > scanB + 200) setStat(0, total);
            } else if (t >= scanA - 60 && t <= scanB + 200) {
              // V2 rack: scan line + running counter
              if (!candX) measureRack();
              const p = ease.inOutSine(
                clamp((t - scanA) / (scanB - scanA), 0, 1),
              );
              const x = lerp(-28, rackW + 28, p);
              scan.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
              scan.style.opacity = (
                smooth(scanA - 60, scanA + 120, t) *
                (1 - smooth(scanB - 60, scanB + 180, t))
              ).toFixed(3);
              for (let i = 0; i < NC; i++)
                if (candX[i] <= x) cands[i].classList.add('is-lit');
              setStat(0, total * clamp((x + 10) / Math.max(rackW, 1), 0, 1));
            } else if (t > scanB + 200) {
              setStat(0, total);
              if (scan.style.opacity !== '0') scan.style.opacity = '0';
            }
            if (t >= sortAt)
              setStat(
                1,
                lerp(
                  total,
                  compatible,
                  ease.outQuart(clamp((t - sortAt) / (420 * k), 0, 1)),
                ),
              );
            for (let i = 0; i < 4; i++)
              railEls[i].fill.style.transform =
                'scaleX(' +
                clamp((t - P[i]) / (P[i + 1] - P[i]), 0, 1).toFixed(4) +
                ')';
          }
        }
        for (const f of finals) f.tube.tick(dt);
      },
      { el: root, gate: false, onKill: () => destroy(), paused: true },
    );

    skipBtn.addEventListener('click', skip);
    const offReduced = onReduced((rd) => {
      if (!alive) return;
      if (rd) {
        if (!finished) skip();
        sub.pause();
        finals.forEach((f) => f.tube.setLevel(0.38));
      } else sub.resume();
    });

    if (isReduced()) {
      root.classList.add('is-instant');
      cues.forEach((c) => {
        c.hit = true;
      });
      Promise.resolve().then(() => {
        if (!alive) return;
        renderFinal();
        timers.push(
          setTimeout(() => {
            root.classList.remove('is-instant');
            finish(false);
          }, 60),
        );
      });
    } else {
      // first cue (phase 0 + onPhase) runs once the caller holds the handle
      Promise.resolve().then(() => {
        if (alive && !finished) sub.resume();
      });
      const arm = () => {
        watchdog = setTimeout(
          () => {
            if (finished || !alive) return;
            if (doc.hidden) arm();
            else skip();
          },
          D * 2 + 1500,
        );
      };
      arm();
    }

    function destroy() {
      if (!alive) return;
      alive = false;
      clearTimeout(watchdog);
      clearTimeout(titleTimer);
      timers.forEach(clearTimeout);
      sub.remove();
      offReduced();
      skipBtn.removeEventListener('click', skip);
      finals.forEach((f) => f.tube.destroy());
      if (G) G.destroy();
      if (au) au.destroy();
      if (root.parentNode) root.parentNode.removeChild(root);
      if (!finished) {
        finished = true;
        resolveDone({ skipped: true });
      }
      release(host, 'lab', handle);
    }
    const handle = {
      done: done,
      skip: skip,
      setTitle: setTitle,
      titleEl: title,
      destroy: destroy,
      _t: () => ({ t: t, P: P.slice(), galaxy: G ? G.renderer : 'off' }),
    };
    claim(host, 'lab', handle);
    return handle;
  }

  /* ═════════════════════════════ CELEBRATE ═════════════════════════════ */
  function isDark(node) {
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
      const m = /rgba?\(([^)]+)\)/.exec(
        getComputedStyle(n).backgroundColor || '',
      );
      if (!m) continue;
      const p = m[1].split(/[\s,/]+/).map(parseFloat);
      if (p.length > 3 && p[3] < 0.5) continue;
      return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255 < 0.4;
    }
    return false;
  }
  function celebrate(host, opts) {
    opts = opts || {};
    if (!host) return Promise.resolve();
    replace(host, 'celebrate');
    const variant =
      opts.variant === 'review'
        ? 'review'
        : opts.variant === 'confirmed'
          ? 'confirmed'
          : 'sent';
    const defaults = {
      sent: 'Demande envoyée',
      confirmed: 'Commande confirmée',
      review: 'Dossier transmis à l’équipe commerciale',
    };
    const label = opts.label != null ? String(opts.label) : defaults[variant];
    const root = el('div', 'm-celebrate m-celebrate--' + variant);
    const live = el('span', 'ui-sr');
    live.setAttribute('aria-live', 'polite');
    let total,
      fx = null,
      canvas = null,
      alive = true,
      timer = 0,
      resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });

    if (variant === 'review') {
      root.appendChild(
        fromHTML(
          '<div class="m-celebrate__desk" aria-hidden="true">' +
            '<span class="m-celebrate__trail"></span>' +
            '<span class="m-celebrate__trayback"></span>' +
            '<span class="m-celebrate__dossier"><i class="m-celebrate__tab"></i><i class="m-celebrate__ln"></i><i class="m-celebrate__ln"></i><i class="m-celebrate__ln"></i><i class="m-celebrate__ln"></i></span>' +
            '<span class="m-celebrate__trayfront"><i></i></span>' +
            '<span class="m-celebrate__stamp">' +
            esc(opts.stamp || 'Transmis') +
            '</span></div>',
        ),
      );
      total = 1180;
    } else {
      root.appendChild(
        fromHTML(
          '<span class="m-celebrate__badge" aria-hidden="true"><svg viewBox="0 0 96 96" focusable="false">' +
            '<circle class="m-celebrate__halo" cx="48" cy="48" r="35"/><circle class="m-celebrate__disc" cx="48" cy="48" r="35"/>' +
            '<circle class="m-celebrate__ring" cx="48" cy="48" r="34.75" pathLength="1" transform="rotate(-90 48 48)"/>' +
            '<path class="m-celebrate__check" d="M34 49.5l9.6 9.6L62.5 38.6" pathLength="1"/></svg></span>',
        ),
      );
      total = 1420;
    }
    root.appendChild(live);
    host.appendChild(root);

    function end() {
      if (!alive) return;
      alive = false;
      clearTimeout(timer);
      if (fx) fx.remove();
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      root.classList.remove('is-run');
      root.classList.add('is-end');
      resolve();
    }
    function destroy() {
      end();
      if (root.parentNode) root.parentNode.removeChild(root);
      release(host, 'celebrate', handle);
    }
    const handle = { destroy: destroy };
    claim(host, 'celebrate', handle);
    live.textContent = label;

    if (isReduced() || opts.instant) {
      root.classList.add('is-end');
      alive = false;
      setTimeout(resolve, 40);
      return promise;
    }

    reflow(root);
    root.classList.add('is-run');
    if (variant !== 'review') {
      // restrained burst: 18 (sent) or 24 (confirmed) particles, gravity, gone within 900 ms
      const dark = isDark(host);
      const palette = [
        css(LIME),
        css(OLIVE),
        dark ? '#FFFFFF' : '#677000',
        css(LIME),
        css(OLIVE),
        dark ? '#FAF9F6' : '#C4CC3F',
      ];
      const n = variant === 'confirmed' ? 24 : 18,
        r = rng(variant === 'confirmed' ? 0xc0ffee : 0x5e27);
      const CW = 340,
        CH = 260,
        OX = CW / 2,
        OY = CH / 2;
      const dpr = clamp(window.devicePixelRatio || 1, 1, 3);
      canvas = el('canvas', 'm-celebrate__fx');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.width = Math.round(CW * dpr);
      canvas.height = Math.round(CH * dpr);
      root.insertBefore(canvas, root.firstChild);
      const g = canvas.getContext('2d');
      if (variant === 'confirmed' && opts.color && g) {
        // V3: lit droplets of the ordered flavour, in 3D
        const step3 = burst3D(g, CW, CH, dpr, opts.color, dark);
        let t3 = now(),
          started = false;
        fx = Ticker.add(
          function () {
            const ms = now() - t3;
            if (!started) {
              if (ms < 470) return;
              started = true;
              t3 = now();
              return;
            }
            const dt = Math.min(0.05, ms / 1000);
            t3 = now();
            if (!step3(dt)) end();
          },
          { el: root, gate: false, onKill: () => end() },
        );
        timer = setTimeout(end, total + 900);
        setTimeout(resolve, total); // same timing as V2 for the caller; the last droplets finish on their own
        return promise;
      }
      const parts = [];
      for (let i = 0; i < n; i++) {
        const a = ((i + (r() - 0.5) * 0.7) / n) * Math.PI * 2 - Math.PI / 2,
          sp = (variant === 'confirmed' ? 210 : 180) + r() * 190;
        parts.push({
          x: OX + Math.cos(a) * 34,
          y: OY + Math.sin(a) * 34,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 40,
          life: 0.58 + r() * 0.3,
          age: 0,
          line: i % 3 === 1,
          size: 2 + r() * 1.7,
          len: 6 + r() * 5,
          rot: a,
          spin: (r() - 0.5) * 8,
          col: palette[i % palette.length],
        });
      }
      const burstAt = 470;
      let t0 = now(),
        lastT = 0;
      fx = Ticker.add(
        function () {
          const ms = now() - t0 - burstAt;
          if (ms < 0 || !g) return;
          const s = ms / 1000,
            dt = Math.min(0.05, s - lastT);
          lastT = s;
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          g.clearRect(0, 0, CW, CH);
          let liveN = 0;
          for (const p of parts) {
            p.age += dt;
            if (p.age >= p.life) continue;
            liveN++;
            const drag = Math.exp(-2.4 * dt);
            p.vx *= drag;
            p.vy = p.vy * drag + 560 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.spin * dt;
            const u = p.age / p.life;
            g.globalAlpha = 1 - u * u * u;
            g.fillStyle = p.col;
            g.strokeStyle = p.col;
            if (p.line) {
              const dx = (Math.cos(p.rot) * p.len) / 2,
                dy = (Math.sin(p.rot) * p.len) / 2;
              g.lineWidth = 2;
              g.lineCap = 'round';
              g.beginPath();
              g.moveTo(p.x - dx, p.y - dy);
              g.lineTo(p.x + dx, p.y + dy);
              g.stroke();
            } else {
              g.beginPath();
              g.arc(p.x, p.y, p.size * (1 - 0.35 * u), 0, 6.2832);
              g.fill();
            }
          }
          g.globalAlpha = 1;
          if (!liveN && s > 0.2) {
            fx.remove();
            fx = null;
            if (canvas && canvas.parentNode)
              canvas.parentNode.removeChild(canvas);
            canvas = null;
          }
        },
        { el: root, gate: false, onKill: () => end() },
      );
    }
    timer = setTimeout(end, total);
    return promise;
  }

  /* ═════════════════════════════ REVEAL ═════════════════════════════ */
  function reveal(rootNode, opts) {
    opts = opts || {};
    const none = { finished: Promise.resolve(), cancel() {} };
    if (!rootNode || !rootNode.querySelectorAll) return none;
    const prev = current(rootNode, 'reveal');
    if (prev) prev.cancel();
    const nodes = Array.prototype.slice.call(
      rootNode.querySelectorAll('[data-reveal]'),
    );
    if (rootNode.hasAttribute && rootNode.hasAttribute('data-reveal'))
      nodes.unshift(rootNode);
    if (
      isReduced() ||
      !nodes.length ||
      typeof Element.prototype.animate !== 'function'
    )
      return none;
    const stagger = opts.stagger == null ? 40 : +opts.stagger,
      y = opts.y == null ? 12 : +opts.y,
      dur = opts.duration == null ? 520 : +opts.duration;
    const anims = nodes
      .map((n, i) => {
        const own = parseFloat(n.getAttribute('data-reveal-delay')) || 0;
        try {
          return n.animate(
            [
              { opacity: 0, transform: 'translate3d(0,' + y + 'px,0)' },
              { opacity: 1, transform: 'translate3d(0,0,0)' },
            ],
            {
              duration: dur,
              delay: Math.min(i, 14) * stagger + own,
              easing: 'cubic-bezier(.16,1,.3,1)',
              fill: 'backwards',
            },
          );
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const handle = {
      finished: Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(
        () => {
          release(rootNode, 'reveal', handle);
        },
      ),
      cancel() {
        anims.forEach((a) => {
          try {
            a.cancel();
          } catch {
            /* noop */
          }
        });
        release(rootNode, 'reveal', handle);
      },
    };
    handle.destroy = handle.cancel;
    claim(rootNode, 'reveal', handle);
    return handle;
  }

  /* ═════════════════════════════ TRANSITION ═════════════════════════════ */
  function transition(fn) {
    if (typeof fn !== 'function') return Promise.resolve();
    if (
      !isReduced() &&
      typeof doc.startViewTransition === 'function' &&
      !doc.hidden
    ) {
      let called = false;
      try {
        html.classList.add('m-vt');
        const vt = doc.startViewTransition(() => {
          called = true;
          return fn();
        });
        const clean = () => html.classList.remove('m-vt');
        vt.finished.then(clean, clean);
        vt.ready.catch(() => {}); // a skipped transition is not an error for us
        return vt.updateCallbackDone.then(() => vt.finished.catch(() => {}));
      } catch (e) {
        html.classList.remove('m-vt');
        if (called) return Promise.reject(e);
      }
    }
    try {
      return Promise.resolve(fn());
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /* ═════════════════════════════ TIMELINE ═════════════════════════════ */
  const timelineState = new WeakMap();
  function timeline(node, opts) {
    opts = opts || {};
    const none = { destroy() {} };
    if (!node || !node.querySelectorAll) return none;
    node.classList.add('m-timeline');
    const steps = Array.prototype.slice.call(
      node.querySelectorAll('.m-timeline__step'),
    );
    steps.forEach((s) => {
      // tolerate markup without the dot span
      if (!s.querySelector('.m-timeline__dot')) {
        const d = el('span', 'm-timeline__dot');
        d.setAttribute('aria-hidden', 'true');
        s.insertBefore(d, s.firstChild);
      }
    });
    const sig = steps.map(
      (s) =>
        (s.classList.contains('is-done') ? 'd' : '') +
        (s.classList.contains('is-current') ? 'c' : ''),
    );
    const prev = timelineState.get(node);
    if (prev) clearTimeout(prev.timer);
    // first call (or explicit from) plays the whole list; a later call on the same element only plays what changed
    let from = opts.from == null ? 0 : clamp(opts.from | 0, 0, steps.length),
      fresh = true;
    if (opts.from == null && prev && prev.sig.length === sig.length) {
      fresh = false;
      from = sig.length;
      for (let i = 0; i < sig.length; i++)
        if (sig[i] !== prev.sig[i]) {
          from = i;
          break;
        }
    }
    const state = { sig: sig, timer: 0 };
    timelineState.set(node, state);
    const clear = () => {
      steps.forEach((s) => {
        s.classList.remove('is-wait', 'is-fresh');
        s.style.removeProperty('--m-d');
      });
      node.classList.remove('is-anim');
    };
    clear();
    if (isReduced() || from >= steps.length) return { destroy: clear };
    const STEP = 180;
    steps.forEach((s, i) => {
      if (i >= from) {
        s.classList.add('is-wait');
        if (fresh) s.classList.add('is-fresh');
        s.style.setProperty('--m-d', (i - from) * STEP + 'ms');
      }
    });
    reflow(node);
    node.classList.add('is-anim');
    steps.forEach((s) => s.classList.remove('is-wait'));
    state.timer = setTimeout(clear, (steps.length - from) * STEP + 1000);
    return {
      destroy() {
        clearTimeout(state.timer);
        clear();
      },
    };
  }

  /* ═════════════════════════════ V3 · GL + 3D HELPERS ═════════════════════════════
     Raw WebGL 1, our own GLSL. Column-major 4×4 matrices. Every renderer has a 2D-canvas twin that shares the
     same CPU maths, so the fallback is the same picture with fewer particles. */
  const DPR_CAP = 1.75;
  const dprOf = () => clamp(window.devicePixelRatio || 1, 1, DPR_CAP);
  let glProbe = null;
  function webglAvailable() {
    if (glProbe !== null) return glProbe;
    try {
      const c = doc.createElement('canvas');
      const g = c.getContext('webgl') || c.getContext('experimental-webgl');
      glProbe = !!g;
      if (g) {
        const x = g.getExtension('WEBGL_lose_context');
        if (x) x.loseContext();
      }
    } catch {
      glProbe = false;
    }
    return glProbe;
  }
  function glContext(canvas, attrs) {
    if (api && api._forceCanvas2D) return null;
    let gl;
    try {
      gl =
        canvas.getContext('webgl', attrs) ||
        canvas.getContext('experimental-webgl', attrs);
    } catch {
      gl = null;
    }
    return gl;
  }
  /* compiles + links, collects attribute/uniform locations, records every GL object for release() */
  function glKit(gl) {
    const owned = [];
    function shader(type, src) {
      const s = gl.createShader(type);
      owned.push(['shader', s]);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error('GLSL: ' + gl.getShaderInfoLog(s));
      return s;
    }
    return {
      program(vsSrc, fsSrc) {
        const p = gl.createProgram();
        owned.push(['program', p]);
        gl.attachShader(p, shader(gl.VERTEX_SHADER, vsSrc));
        gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
          throw new Error('GL link: ' + gl.getProgramInfoLog(p));
        const u = {},
          a = {};
        const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
        for (let i = 0; i < nu; i++) {
          const inf = gl.getActiveUniform(p, i);
          if (inf)
            u[inf.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(
              p,
              inf.name,
            );
        }
        const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES) || 0;
        for (let i = 0; i < na; i++) {
          const inf = gl.getActiveAttrib(p, i);
          if (inf) a[inf.name] = gl.getAttribLocation(p, inf.name);
        }
        return { p: p, u: u, a: a };
      },
      buffer(data, usage) {
        const b = gl.createBuffer();
        owned.push(['buffer', b]);
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
        return b;
      },
      /* frees everything, then drops the context itself so the GPU memory comes back at once */
      release(canvas, onLost) {
        try {
          if (!gl.isContextLost()) {
            for (let i = owned.length - 1; i >= 0; i--) {
              const o = owned[i];
              if (o[0] === 'buffer') gl.deleteBuffer(o[1]);
              else if (o[0] === 'program') gl.deleteProgram(o[1]);
              else gl.deleteShader(o[1]);
            }
          }
        } catch {
          /* context already gone */
        }
        owned.length = 0;
        if (canvas && onLost)
          canvas.removeEventListener('webglcontextlost', onLost);
        try {
          const x = gl.getExtension('WEBGL_lose_context');
          if (x && !gl.isContextLost()) x.loseContext();
        } catch {
          /* noop */
        }
      },
    };
  }
  const M4 = (function () {
    const T = new Float32Array(16);
    return {
      make() {
        const m = new Float32Array(16);
        m[0] = m[5] = m[10] = m[15] = 1;
        return m;
      },
      ident(m) {
        m.fill(0);
        m[0] = m[5] = m[10] = m[15] = 1;
        return m;
      },
      mul(out, a, b) {
        // out = a · b
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++) {
            T[i * 4 + j] =
              a[j] * b[i * 4] +
              a[4 + j] * b[i * 4 + 1] +
              a[8 + j] * b[i * 4 + 2] +
              a[12 + j] * b[i * 4 + 3];
          }
        out.set(T);
        return out;
      },
      rx(m, a) {
        M4.ident(m);
        const c = Math.cos(a),
          s = Math.sin(a);
        m[5] = c;
        m[6] = s;
        m[9] = -s;
        m[10] = c;
        return m;
      },
      ry(m, a) {
        M4.ident(m);
        const c = Math.cos(a),
          s = Math.sin(a);
        m[0] = c;
        m[2] = -s;
        m[8] = s;
        m[10] = c;
        return m;
      },
      rz(m, a) {
        M4.ident(m);
        const c = Math.cos(a),
          s = Math.sin(a);
        m[0] = c;
        m[1] = s;
        m[4] = -s;
        m[5] = c;
        return m;
      },
      tr(m, x, y, z) {
        M4.ident(m);
        m[12] = x;
        m[13] = y;
        m[14] = z;
        return m;
      },
      /* perspective with a lens shift: the view axis lands at NDC (sx, sy) instead of the centre */
      persp(m, fovy, aspect, near, far, sx, sy) {
        const f = 1 / Math.tan(fovy / 2),
          nf = 1 / (near - far);
        m.fill(0);
        m[0] = f / aspect;
        m[5] = f;
        m[8] = -(sx || 0);
        m[9] = -(sy || 0);
        m[10] = (far + near) * nf;
        m[11] = -1;
        m[14] = 2 * far * near * nf;
        return m;
      },
      xf(m, x, y, z, out) {
        out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
        out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        out[3] = m[3] * x + m[7] * y + m[11] * z + m[15];
        return out;
      },
    };
  })();
  /* light colour for additive work: dark notes (cacao, cassis…) are lifted so they still read as light */
  function emissive(hex) {
    const c = parseHex(hex).map((v) => v / 255);
    const m = Math.max(c[0], c[1], c[2], 1e-3),
      k = m < 0.84 ? 0.84 / m : 1;
    return c.map((v) => Math.min(1, v * k * 0.93 + 0.07));
  }
  const mix3 = (a, b, t) => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2], b[2], t),
  ];
  const rgb255 = (c) =>
    'rgb(' +
    Math.round(c[0] * 255) +
    ',' +
    Math.round(c[1] * 255) +
    ',' +
    Math.round(c[2] * 255) +
    ')';
  const rgba255 = (c, a) =>
    'rgba(' +
    Math.round(c[0] * 255) +
    ',' +
    Math.round(c[1] * 255) +
    ',' +
    Math.round(c[2] * 255) +
    ',' +
    (+a).toFixed(4) +
    ')';

  /* 3D value noise (deterministic) for the nebula's veils */
  function noise3(seed) {
    const r = rng(seed),
      perm = new Uint8Array(512),
      val = new Float32Array(256),
      p = [];
    for (let i = 0; i < 256; i++) {
      p.push(i);
      val[i] = r() * 2 - 1;
    }
    for (let i = 255; i > 0; i--) {
      const j = (r() * (i + 1)) | 0,
        t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const fd = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return function (x, y, z) {
      const X = Math.floor(x),
        Y = Math.floor(y),
        Z = Math.floor(z),
        u = fd(x - X),
        v = fd(y - Y),
        w = fd(z - Z);
      const h = (i, j, k) =>
        val[
          perm[perm[perm[(X + i) & 255] + ((Y + j) & 255)] + ((Z + k) & 255)]
        ];
      const a = lerp(
        lerp(h(0, 0, 0), h(1, 0, 0), u),
        lerp(h(0, 1, 0), h(1, 1, 0), u),
        v,
      );
      const b = lerp(
        lerp(h(0, 0, 1), h(1, 0, 1), u),
        lerp(h(0, 1, 1), h(1, 1, 1), u),
        v,
      );
      return lerp(a, b, w);
    };
  }

  /* ═════════════════════════════ V3 · NEBULA DATA ═════════════════════════════
     One record = pos(3) + A(size, bright, palette slot, phase) + B(kind, along, drift, twinkle) = 11 floats.
     kinds: 0 veil · 1 core · 2 dust · 3 molecule node · 4 filament · 5 foreground bokeh.
     Order: nodes, filaments, then everything else shuffled, so any prefix is a faithful, lighter nebula. */
  const NEB_STRIDE = 11;
  function nebulaData(N, seed) {
    const r = rng(seed || 0xa20a);
    const gauss = () => {
      let u = 0;
      while (u === 0) u = r();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * r());
    };
    const nz = noise3(0x5eed7),
      nz2 = noise3(0xb10b);
    const fbm = (x, y, z) =>
      nz(x, y, z) +
      0.5 * nz(x * 2.03 + 11.1, y * 2.03, z * 2.03 - 3.7) +
      0.25 * nz(x * 4.07, y * 4.07 + 7.3, z * 4.07);
    const D = new Float32Array(N * NEB_STRIDE);
    let n = 0;
    const put = (
      x,
      y,
      z,
      size,
      bright,
      slot,
      phase,
      kind,
      along,
      drift,
      tw,
    ) => {
      if (n >= N) return;
      const o = n * NEB_STRIDE;
      D[o] = x;
      D[o + 1] = y;
      D[o + 2] = z;
      D[o + 3] = size;
      D[o + 4] = bright;
      D[o + 5] = slot;
      D[o + 6] = phase;
      D[o + 7] = kind;
      D[o + 8] = along;
      D[o + 9] = drift;
      D[o + 10] = tw;
      n++;
    };
    // palette slots: 0 ivory · 1 lime · 2 olive · 3 champagne (fraction = a little blend with the next slot)
    const slot = (w0, w1, w2) => {
      const u = r();
      const i = u < w0 ? 0 : u < w0 + w1 ? 1 : u < w0 + w1 + w2 ? 2 : 3;
      return i + r() * 0.999;
    };
    // molecule nodes, spread through the cloud
    const nodes = [];
    for (let tries = 0; nodes.length < 13 && tries < 600; tries++) {
      const p = [gauss() * 0.46, gauss() * 0.3, gauss() * 0.4];
      if (
        nodes.every(
          (q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > 0.32,
        )
      )
        nodes.push(p);
    }
    const nodeHead = nodes.length;
    nodes.forEach((p, i) =>
      put(
        p[0],
        p[1],
        p[2],
        0.055 + r() * 0.03,
        0.85 + r() * 0.3,
        i % 3 === 0 ? 1 + r() * 0.5 : r() * 0.5,
        r(),
        3,
        0,
        0.05,
        0.4 + r() * 0.5,
      ),
    );
    // filaments: each node bonds to its nearest neighbour or two (a molecule, not a web)
    const edges = [],
      seen = new Set();
    nodes.forEach((p, i) => {
      const near = nodes
        .map((q, j) => [j, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])])
        .filter((x) => x[0] !== i)
        .sort((a, b) => a[1] - b[1]);
      for (let k = 0; k < (r() < 0.45 ? 2 : 1) && k < near.length; k++) {
        const j = near[k][0],
          key = Math.min(i, j) + '-' + Math.max(i, j);
        if (near[k][1] < 0.95 && !seen.has(key) && edges.length < 18) {
          seen.add(key);
          edges.push([i, j]);
        }
      }
    });
    const per = N >= 6000 ? 46 : N >= 2400 ? 26 : 14;
    edges.forEach((e) => {
      const a = nodes[e[0]],
        b = nodes[e[1]],
        ph = r();
      const m = [
        (a[0] + b[0]) / 2 + gauss() * 0.08,
        (a[1] + b[1]) / 2 + gauss() * 0.08,
        (a[2] + b[2]) / 2 + gauss() * 0.08,
      ];
      for (let i = 0; i < per; i++) {
        const t = (i + 0.5 + (r() - 0.5) * 0.5) / per,
          u = 1 - t;
        const x = u * u * a[0] + 2 * u * t * m[0] + t * t * b[0],
          y = u * u * a[1] + 2 * u * t * m[1] + t * t * b[1],
          z = u * u * a[2] + 2 * u * t * m[2] + t * t * b[2];
        put(
          x + gauss() * 0.003,
          y + gauss() * 0.003,
          z + gauss() * 0.003,
          0.0072 + r() * 0.002,
          0.95 * Math.pow(Math.sin(Math.PI * t), 0.3),
          3 + r() * 0.3,
          ph,
          4,
          t,
          0.05,
          0,
        );
      }
    });
    const head = n,
      rest = N - head;
    const nHaze = Math.min(240, Math.round(rest * 0.028)),
      nCore = Math.round(rest * 0.07),
      nDust = Math.round(rest * 0.12),
      nBokeh = Math.min(26, Math.round(rest * 0.004));
    const nVeil = rest - nHaze - nCore - nDust - nBokeh;
    /* a plume, not a ball: three lobes along a gently curved spine, then domain-warped fBm veils inside it */
    const lobes = [
      [0, 0, 0, 0.62, 0.38, 0.5, 0.5],
      [-0.62, 0.26, 0.12, 0.42, 0.3, 0.36, 0.22],
      [0.5, -0.3, -0.18, 0.44, 0.28, 0.4, 0.28],
    ];
    const lobe = () => {
      let u = r(),
        i = 0;
      while (i < 2 && u > lobes[i][6]) {
        u -= lobes[i][6];
        i++;
      }
      return lobes[i];
    };
    function veilPoint(out) {
      for (let tries = 0; tries < 60; tries++) {
        const L = lobe();
        let x = L[0] + gauss() * L[3],
          y = L[1] + gauss() * L[4],
          z = L[2] + gauss() * L[5];
        y += 0.18 * Math.sin(x * 1.8); // the spine bends
        const q = 0.55;
        const wx = x + q * nz2(x * 0.8, y * 0.8, z * 0.8),
          wy = y + q * nz2(x * 0.8 + 5.2, y * 0.8, z * 0.8),
          wz = z + q * nz2(x * 0.8, y * 0.8 + 9.1, z * 0.8);
        const f = fbm(wx * 1.55, wy * 1.55, wz * 1.55);
        const ridge = Math.max(0, 1 - Math.abs(f) * 3.2);
        const dens = Math.pow(ridge, 3) * 0.95 + (f > 0.45 ? 0.05 : 0);
        if (r() > dens) continue;
        out[0] = x;
        out[1] = y;
        out[2] = z;
        out[3] = ridge;
        return out;
      }
      out[0] = gauss() * 0.5;
      out[1] = gauss() * 0.3;
      out[2] = gauss() * 0.4;
      out[3] = 0.3;
      return out;
    }
    const vp = [0, 0, 0, 0];
    for (let i = 0; i < nVeil; i++) {
      veilPoint(vp);
      const d2 =
          (vp[0] * vp[0]) / 0.6 +
          (vp[1] * vp[1]) / 0.24 +
          (vp[2] * vp[2]) / 0.4,
        u = r();
      const size =
        u < 0.7
          ? 0.006 + r() * 0.006
          : u < 0.95
            ? 0.012 + r() * 0.012
            : 0.022 + r() * 0.012;
      const br =
        (u < 0.7
          ? 0.42 + r() * 0.36
          : u < 0.95
            ? 0.32 + r() * 0.3
            : 0.5 + r() * 0.4) *
        (0.5 + 0.65 * Math.exp(-d2 * 0.8)) *
        (0.6 + 0.5 * vp[3]);
      put(
        vp[0],
        vp[1],
        vp[2],
        size,
        br,
        slot(0.4, 0.22, 0.18),
        r(),
        0,
        0,
        0.06 + r() * 0.03,
        0.3 + r() * 1.4,
      );
    }
    // haze: big, faint, soft sprites that follow the veils — the volume between the sparkles
    for (let i = 0; i < nHaze; i++) {
      veilPoint(vp);
      put(
        vp[0],
        vp[1],
        vp[2],
        0.16 + r() * 0.2,
        0.045 + r() * 0.05,
        slot(0.5, 0.18, 0.2),
        r(),
        6,
        0,
        0.07,
        0.1,
      );
    }
    for (let i = 0; i < nCore; i++)
      put(
        gauss() * 0.2 + 0.04,
        gauss() * 0.12,
        gauss() * 0.17,
        0.008 + Math.pow(r(), 2.5) * 0.02,
        0.5 + r() * 0.42,
        slot(0.55, 0.15, 0.05),
        r(),
        1,
        0,
        0.05,
        0.5 + r(),
      );
    for (let i = 0; i < nDust; i++) {
      const th = r() * 6.2832,
        ph = Math.acos(2 * r() - 1),
        rad = 1.1 + Math.pow(r(), 0.7) * 2.6;
      put(
        Math.sin(ph) * Math.cos(th) * rad * 1.3,
        Math.cos(ph) * rad * 0.72,
        Math.sin(ph) * Math.sin(th) * rad,
        0.005 + r() * 0.006,
        0.3 + r() * 0.34,
        slot(0.7, 0.1, 0.05),
        r(),
        2,
        0,
        0.1,
        0.6 + r() * 2.2,
      );
    }
    for (let i = 0; i < nBokeh; i++) {
      const th = r() * 6.2832,
        rad = 1.9 + r() * 0.9;
      put(
        Math.cos(th) * rad,
        (r() - 0.5) * 1.2,
        Math.sin(th) * rad,
        0.05 + r() * 0.06,
        0.3 + r() * 0.2,
        slot(0.5, 0.25, 0.1),
        r(),
        5,
        0,
        0.12,
        0.2,
      );
    }
    while (n < N)
      put(
        gauss() * 0.6,
        gauss() * 0.4,
        gauss() * 0.5,
        0.009,
        0.3,
        slot(0.5, 0.2, 0.2),
        r(),
        0,
        0,
        0.06,
        1,
      );
    // shuffle everything after the nodes (filaments included) so any prefix — 3 000 on phones, 1 500 in 2D — keeps the same look
    const tmp = new Float32Array(NEB_STRIDE);
    for (let i = N - 1; i > nodeHead; i--) {
      const j = nodeHead + ((r() * (i - nodeHead + 1)) | 0);
      if (j === i) continue;
      tmp.set(D.subarray(i * NEB_STRIDE, i * NEB_STRIDE + NEB_STRIDE));
      D.copyWithin(i * NEB_STRIDE, j * NEB_STRIDE, j * NEB_STRIDE + NEB_STRIDE);
      D.set(tmp, j * NEB_STRIDE);
    }
    return { data: D, count: N, head: nodeHead };
  }

  /* ═════════════════════════════ V3 · AROMA FIELD ═════════════════════════════ */
  const BRAND_PAL = [
    [244, 236, 214],
    [218, 225, 90],
    [178, 186, 54],
    [233, 220, 178],
  ].map((c) => c.map((v) => v / 255));
  const IVORY = BRAND_PAL[0],
    CHAMPAGNE = BRAND_PAL[3];
  function paletteFrom(colors) {
    const cs = (Array.isArray(colors) ? colors : colors ? [colors] : [])
      .filter(Boolean)
      .slice(0, 4)
      .map(emissive);
    if (!cs.length) return BRAND_PAL.map((c) => c.slice());
    if (cs.length === 1)
      return [
        mix3(IVORY, cs[0], 0.46),
        mix3(cs[0], [1, 1, 1], 0.12),
        cs[0],
        mix3(CHAMPAGNE, cs[0], 0.7),
      ];
    if (cs.length === 2)
      return [
        mix3(IVORY, cs[0], 0.44),
        cs[0],
        cs[1],
        mix3(CHAMPAGNE, cs[1], 0.66),
      ];
    if (cs.length === 3) return [mix3(IVORY, cs[0], 0.4), cs[0], cs[1], cs[2]];
    return cs;
  }
  const CALM = {
    left: [-0.62, -0.04, 0.8, 1.3],
    center: [0, -0.12, 0.8, 0.95],
    none: [0, 0, 0.001, 0.001],
    narrow: [0, -0.3, 1.7, 0.95],
  };

  const AROMA_VS = [
    'precision highp float;',
    'attribute vec3 aPos; attribute vec4 aA; attribute vec4 aB;',
    'uniform mat4 uModel; uniform mat4 uView; uniform mat4 uProj;',
    'uniform float uTime; uniform float uPx; uniform float uFocal; uniform float uIntro; uniform float uMaxSize; uniform float uCalmMin;',
    'uniform vec3 uPal0; uniform vec3 uPal1; uniform vec3 uPal2; uniform vec3 uPal3;',
    'uniform vec4 uCalm;',
    'uniform vec4 uP0; uniform vec4 uP1; uniform vec4 uP2; uniform vec4 uC0; uniform vec4 uC1; uniform vec4 uC2;',
    'varying vec3 vCol; varying float vA; varying float vSoft; varying float vNode;',
    'vec3 pal(float s) {',
    '  float i = floor(s); float f = fract(s) * 0.4;',
    '  vec3 a = i < 0.5 ? uPal0 : i < 1.5 ? uPal1 : i < 2.5 ? uPal2 : uPal3;',
    '  vec3 b = i < 0.5 ? uPal3 : i < 1.5 ? uPal2 : i < 2.5 ? uPal0 : uPal0;',
    '  return mix(a, b, f);',
    '}',
    /* a slow, coherent flow (position-only, so filaments stay attached to their nodes) */
    'vec3 drift(vec3 p, float t) {',
    '  return vec3(sin(p.y * 2.1 + t * 0.21) + sin(p.z * 1.3 - t * 0.13),',
    '              sin(p.z * 1.9 + t * 0.17) + sin(p.x * 1.7 + t * 0.11),',
    '              sin(p.x * 2.3 - t * 0.19) + sin(p.y * 1.1 + t * 0.15)) * 0.5;',
    '}',
    'void wave(vec4 P, vec4 C, vec3 wp, float hz, inout vec3 col, inout float br, inout float sz, inout float lift, inout vec3 disp) {',
    '  if (P.w < 0.0) return;',
    '  float R = P.w * 1.85; float d = distance(wp, P.xyz);',
    '  float fade = C.a * (1.0 - smoothstep(1.3, 3.0, P.w));',
    '  float x = (d - R) / 0.2; float shell = exp(-x * x) * fade;',
    '  float inside = (1.0 - smoothstep(R - 0.7, R + 0.05, d)) * C.a * exp(-P.w * 0.85);',
    '  float m = clamp(shell * 0.95 + inside * 0.5, 0.0, 1.0);',
    '  col = mix(col, C.rgb, m * (1.0 - hz * 0.35)); br *= 1.0 + shell * mix(2.6, 0.8, hz) + inside * 0.25; sz *= 1.0 + shell * 0.7 * (1.0 - hz);',
    '  lift = max(lift, shell * 0.65 * (1.0 - hz));',
    '  disp += normalize(wp - P.xyz + vec3(1e-4)) * shell * 0.045;',
    '}',
    'void main() {',
    '  float kind = aB.x;',
    '  vec3 p = aPos * mix(1.32, 1.0, uIntro);',
    '  vec3 wp = (uModel * vec4(p, 1.0)).xyz;',
    '  wp += drift(wp, uTime) * aB.z;',
    '  vec3 col = pal(aA.z);',
    '  float br = aA.y * (0.8 + 0.2 * sin(uTime * aB.w + aA.w * 40.0));',
    '  if (kind > 3.5 && kind < 4.5) { float g = (aB.y - fract(uTime * 0.07 + aA.w)) * 9.0; br *= 1.0 + 2.2 * exp(-g * g); }',
    '  float sz = aA.x; float lift = 0.0; vec3 disp = vec3(0.0); float haze = step(5.5, kind);',
    '  wave(uP0, uC0, wp, haze, col, br, sz, lift, disp);',
    '  wave(uP1, uC1, wp, haze, col, br, sz, lift, disp);',
    '  wave(uP2, uC2, wp, haze, col, br, sz, lift, disp);',
    '  wp += disp;',
    '  vec4 vp = uView * vec4(wp, 1.0);',
    '  gl_Position = uProj * vp;',
    '  float z = max(-vp.z, 0.2);',
    '  float coc = (1.0 - haze) * smoothstep(0.16, 0.85, abs(z - uFocal) / uFocal) * 2.4;',
    '  float spread = 1.0 + coc * 1.5;',
    '  float px = sz * uPx / z * spread;',
    '  float a = br / (spread * spread);',
    '  if (px < 1.8) { a *= (px / 1.8) * (px / 1.8); px = 1.8; }',
    '  px = min(px, uMaxSize);',
    '  vec2 ndc = gl_Position.xy / gl_Position.w;',
    '  float dz = length((ndc - uCalm.xy) / uCalm.zw);',
    '  float calm = max(mix(uCalmMin, 1.0, smoothstep(0.42, 1.12, dz)), lift);',
    '  gl_PointSize = px;',
    '  vCol = col; vA = a * calm * uIntro; vSoft = clamp(coc / 1.4, 0.0, 1.0); vNode = haze > 0.5 ? 2.0 : kind > 2.5 && kind < 3.5 ? 1.0 : 0.0;',
    '}',
  ].join('\n');
  const AROMA_FS = [
    'precision mediump float;',
    'varying vec3 vCol; varying float vA; varying float vSoft; varying float vNode;',
    'void main() {',
    '  vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q);',
    '  if (r2 > 1.0) discard;',
    '  float core = (exp(-r2 * 11.0) - 0.0000167);',
    '  float halo = (exp(-r2 * 3.2) - 0.0408) * 0.27;',
    '  float disk = (1.0 - smoothstep(0.5, 1.0, r2)) * 0.36 + core * 0.12;',
    '  float a = mix(core + halo, disk, vSoft);',
    '  if (vNode > 1.5) { a = (exp(-r2 * 3.4) - 0.0334) * 1.035; core = 0.0; }',
    '  else if (vNode > 0.5) { float r = sqrt(r2); float g = (r - 0.6) / 0.055; a = core * 1.1 + halo * 0.8 + exp(-g * g) * 0.32 * (1.0 - vSoft); }',
    '  vec3 c = mix(vCol, vec3(1.0, 0.985, 0.94), core * 0.4);',
    '  gl_FragColor = vec4(c * (a * vA), 1.0);',
    '}',
  ].join('\n');
  const AROMA_BG_VS =
    'attribute vec2 aXY; void main() { gl_Position = vec4(aXY, 0.0, 1.0); }';
  const AROMA_BG_FS = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 uRes; uniform vec2 uHeart; uniform float uAspect; uniform float uIntro; uniform float uTime;',
    'uniform vec3 uPal0; uniform vec3 uPal1; uniform vec3 uPal2;',
    'uniform vec4 uR0; uniform vec4 uR1; uniform vec4 uR2; uniform vec3 uRC0; uniform vec3 uRC1; uniform vec3 uRC2;',
    'float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'vec3 ring(vec4 R, vec3 C, vec2 uv, vec2 asp) {',
    '  if (R.w <= 0.0) return vec3(0.0);',
    '  vec2 d = (uv - R.xy) * asp; float rr = length(d);',
    '  float x = (rr - R.z) / (0.035 + R.z * 0.16);',
    '  float fade = R.w * (1.0 - smoothstep(0.25, 1.15, R.z));',
    '  return C * (exp(-x * x) * 0.15 * fade + exp(-rr * rr * 40.0) * 0.24 * R.w * exp(-R.z * 7.0));',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  vec2 asp = vec2(uAspect, 1.0);',
    '  vec3 col = vec3(0.0431, 0.0706, 0.0824);',
    '  vec2 h = (uv - uHeart) * asp;',
    '  col += uPal0 * 0.07 * exp(-dot(h, h) * 2.1) * uIntro;',
    '  vec2 h2 = h - vec2(0.2, 0.1);',
    '  col += uPal1 * 0.04 * exp(-dot(h2, h2) * 4.2) * uIntro;',
    '  vec2 h3 = h + vec2(0.26, 0.12);',
    '  col += uPal2 * 0.025 * exp(-dot(h3, h3) * 5.0) * uIntro;',
    '  vec2 rim = (uv - vec2(1.04, -0.08)) * asp;',
    '  col += vec3(0.07, 0.25, 0.24) * 0.2 * exp(-dot(rim, rim) * 3.2);',
    '  col += ring(uR0, uRC0, uv, asp) + ring(uR1, uRC1, uv, asp) + ring(uR2, uRC2, uv, asp);',
    '  vec2 v = (uv - 0.5) * vec2(1.0, 1.2);',
    '  col *= 1.0 - 0.36 * smoothstep(0.32, 0.95, length(v));',
    '  col += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 97.0) - 0.5) * (1.7 / 255.0);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n');

  function aromaGL(canvas, S) {
    const gl = glContext(canvas, {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;
    const kit = glKit(gl);
    let P,
      B,
      buf,
      quad,
      maxSize = 96;
    try {
      P = kit.program(AROMA_VS, AROMA_FS);
      B = kit.program(AROMA_BG_VS, AROMA_BG_FS);
      buf = kit.buffer(S.neb.data);
      quad = kit.buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
      const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
      if (range && range[1]) maxSize = Math.min(range[1], 256);
    } catch {
      kit.release(canvas, null);
      return null;
    }
    const R = { kind: 'webgl', gl: gl, lost: false, software: false };
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      R.software =
        /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(
          dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '',
        );
    } catch {
      /* unknown */
    }
    const z4 = [0, 0, 0, -1],
      z4b = [0, 0, 0, 0];
    R.render = function () {
      if (gl.isContextLost()) return;
      const W = canvas.width,
        H = canvas.height;
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.useProgram(B.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(B.a.aXY);
      gl.vertexAttribPointer(B.a.aXY, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(B.u.uRes, W, H);
      gl.uniform2f(B.u.uHeart, S.heart[0], 1 - S.heart[1]);
      gl.uniform1f(B.u.uAspect, W / Math.max(H, 1));
      gl.uniform1f(B.u.uIntro, S.introE);
      gl.uniform1f(B.u.uTime, S.t);
      gl.uniform3fv(B.u.uPal0, S.pal[0]);
      gl.uniform3fv(B.u.uPal1, S.pal[1]);
      gl.uniform3fv(B.u.uPal2, S.pal[2]);
      for (let i = 0; i < 3; i++) {
        const p = S.pulses[i];
        gl.uniform4fv(
          B.u['uR' + i],
          p ? [p.o[0], 1 - p.o[1], p.ring, p.k] : z4b,
        );
        gl.uniform3fv(B.u['uRC' + i], p ? p.col : [0, 0, 0]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(B.a.aXY);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(P.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const st = NEB_STRIDE * 4;
      gl.enableVertexAttribArray(P.a.aPos);
      gl.vertexAttribPointer(P.a.aPos, 3, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(P.a.aA);
      gl.vertexAttribPointer(P.a.aA, 4, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(P.a.aB);
      gl.vertexAttribPointer(P.a.aB, 4, gl.FLOAT, false, st, 28);
      gl.uniformMatrix4fv(P.u.uModel, false, S.model);
      gl.uniformMatrix4fv(P.u.uView, false, S.view);
      gl.uniformMatrix4fv(P.u.uProj, false, S.proj);
      gl.uniform1f(P.u.uTime, S.t);
      gl.uniform1f(P.u.uPx, H * 0.5 * S.f);
      gl.uniform1f(P.u.uFocal, S.D);
      gl.uniform1f(P.u.uIntro, S.introE);
      gl.uniform1f(P.u.uMaxSize, maxSize);
      gl.uniform1f(P.u.uCalmMin, S.calmMin);
      gl.uniform4fv(P.u.uCalm, S.calm);
      gl.uniform3fv(P.u.uPal0, S.pal[0]);
      gl.uniform3fv(P.u.uPal1, S.pal[1]);
      gl.uniform3fv(P.u.uPal2, S.pal[2]);
      gl.uniform3fv(P.u.uPal3, S.pal[3]);
      for (let i = 0; i < 3; i++) {
        const p = S.pulses[i];
        gl.uniform4fv(P.u['uP' + i], p ? [p.w[0], p.w[1], p.w[2], p.age] : z4);
        gl.uniform4fv(
          P.u['uC' + i],
          p ? [p.col[0], p.col[1], p.col[2], p.k] : z4b,
        );
      }
      gl.drawArrays(gl.POINTS, 0, Math.min(S.count, S.neb.count));
      gl.disableVertexAttribArray(P.a.aPos);
      gl.disableVertexAttribArray(P.a.aA);
      gl.disableVertexAttribArray(P.a.aB);
    };
    R.destroy = function (onLost) {
      kit.release(canvas, onLost);
    };
    return R;
  }

  /* CPU twin of AROMA_VS (2D fallback) — same maths, fewer particles */
  function aroma2D(canvas, S) {
    let g = null;
    try {
      g = canvas.getContext('2d', { alpha: false });
    } catch {
      g = null;
    }
    if (!g) return null;
    const cache = new Map();
    function sprite(c, kind) {
      const key =
        kind +
        ':' +
        Math.round(c[0] * 64) +
        ',' +
        Math.round(c[1] * 64) +
        ',' +
        Math.round(c[2] * 64);
      let s = cache.get(key);
      if (s) return s;
      if (cache.size > 160) cache.clear();
      s = doc.createElement('canvas');
      s.width = s.height = 64;
      const x = s.getContext('2d'),
        gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      const hot = mix3(c, [1, 0.985, 0.94], 0.4);
      if (kind === 5) {
        gr.addColorStop(0, rgba255(c, 0.4));
        gr.addColorStop(0.62, rgba255(c, 0.34));
        gr.addColorStop(1, rgba255(c, 0));
      } else if (kind === 6) {
        gr.addColorStop(0, rgba255(c, 1));
        gr.addColorStop(0.35, rgba255(c, 0.5));
        gr.addColorStop(0.7, rgba255(c, 0.12));
        gr.addColorStop(1, rgba255(c, 0));
      } else {
        gr.addColorStop(0, rgba255(hot, 1));
        gr.addColorStop(0.16, rgba255(c, 0.62));
        gr.addColorStop(0.42, rgba255(c, 0.13));
        gr.addColorStop(1, rgba255(c, 0));
      }
      x.fillStyle = gr;
      x.fillRect(0, 0, 64, 64);
      if (kind === 3) {
        x.strokeStyle = rgba255(c, 0.34);
        x.lineWidth = 2.6;
        x.beginPath();
        x.arc(32, 32, 19, 0, 6.2832);
        x.stroke();
      }
      cache.set(key, s);
      return s;
    }
    const v = new Float32Array(4),
      w = new Float32Array(4);
    const R = { kind: '2d', lost: false };
    R.render = function () {
      const W = canvas.width,
        H = canvas.height,
        asp = W / Math.max(H, 1);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = '#0B1215';
      g.fillRect(0, 0, W, H);
      const hx = S.heart[0] * W,
        hy = S.heart[1] * H;
      const glow = (x, y, rad, c, a) => {
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, rgba255(c, a));
        gr.addColorStop(0.5, rgba255(c, a * 0.33));
        gr.addColorStop(1, rgba255(c, 0));
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
      };
      g.globalCompositeOperation = 'lighter';
      glow(hx, hy, H * 0.9, S.pal[0], 0.07 * S.introE);
      glow(hx + 0.2 * H, hy - 0.1 * H, H * 0.55, S.pal[1], 0.04 * S.introE);
      glow(W * 1.02, H * 1.06, H * 0.7, [0.07, 0.25, 0.24], 0.2);
      for (const p of S.pulses) {
        const x = p.o[0] * W,
          y = p.o[1] * H,
          rr = Math.max(1, p.ring * H),
          wd = (0.035 + p.ring * 0.16) * H * 1.6;
        const fade = p.k * (1 - smooth(0.25, 1.15, p.ring));
        if (fade <= 0.002) continue;
        const gr = g.createRadialGradient(
          x,
          y,
          Math.max(0, rr - wd),
          x,
          y,
          rr + wd,
        );
        gr.addColorStop(0, rgba255(p.col, 0));
        gr.addColorStop(0.5, rgba255(p.col, 0.15 * fade));
        gr.addColorStop(1, rgba255(p.col, 0));
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
      }
      const D = S.neb.data,
        n = Math.min(S.count, S.neb.count),
        pxs = H * 0.5 * S.f,
        t = S.t;
      const cx = S.calm[0],
        cy = S.calm[1],
        crx = S.calm[2],
        cry = S.calm[3];
      for (let i = 0; i < n; i++) {
        const o = i * NEB_STRIDE,
          kind = D[o + 7],
          sc = lerp(1.32, 1, S.introE);
        M4.xf(S.model, D[o] * sc, D[o + 1] * sc, D[o + 2] * sc, w);
        let x = w[0],
          y = w[1],
          z = w[2];
        const dr = D[o + 9];
        x +=
          (Math.sin(y * 2.1 + t * 0.21) + Math.sin(z * 1.3 - t * 0.13)) *
          0.5 *
          dr;
        const y0 = y;
        y +=
          (Math.sin(z * 1.9 + t * 0.17) + Math.sin(w[0] * 1.7 + t * 0.11)) *
          0.5 *
          dr;
        z +=
          (Math.sin(w[0] * 2.3 - t * 0.19) + Math.sin(y0 * 1.1 + t * 0.15)) *
          0.5 *
          dr;
        const sl = D[o + 5],
          si = Math.floor(sl);
        let col = mix3(
          S.pal[si],
          S.pal[si === 0 ? 3 : si === 1 ? 2 : 0],
          (sl - si) * 0.4,
        );
        let br =
            D[o + 4] * (0.8 + 0.2 * Math.sin(t * D[o + 10] + D[o + 6] * 40)),
          sz = D[o + 3],
          lift = 0,
          pm = 0,
          pc = null;
        if (kind === 4) {
          const q = (D[o + 8] - ((t * 0.07 + D[o + 6]) % 1)) * 9;
          br *= 1 + 2.2 * Math.exp(-q * q);
        }
        for (const p of S.pulses) {
          const R0 = p.age * 1.85,
            d = Math.hypot(x - p.w[0], y - p.w[1], z - p.w[2]);
          const fade = p.k * (1 - smooth(1.3, 3, p.age)),
            q = (d - R0) / 0.2,
            shell = Math.exp(-q * q) * fade;
          const inside =
            (1 - smooth(R0 - 0.7, R0 + 0.05, d)) *
            p.k *
            Math.exp(-p.age * 0.85);
          const m = clamp(shell * 0.95 + inside * 0.5, 0, 1);
          const hz = kind === 6 ? 1 : 0;
          if (m * (1 - hz * 0.35) > pm) {
            pm = m * (1 - hz * 0.35);
            pc = p.col;
          }
          br *= 1 + shell * lerp(2.6, 0.8, hz) + inside * 0.25;
          sz *= 1 + shell * 0.7 * (1 - hz);
          lift = Math.max(lift, shell * 0.65 * (1 - hz));
        }
        if (pc) col = mix3(col, pc, pm);
        M4.xf(S.view, x, y, z, w);
        const zz = Math.max(-w[2], 0.2);
        M4.xf(S.proj, w[0], w[1], w[2], v);
        if (v[3] <= 0.05) continue;
        const nx = v[0] / v[3],
          ny = v[1] / v[3];
        if (nx < -1.2 || nx > 1.2 || ny < -1.2 || ny > 1.2) continue;
        const coc =
            kind === 6 ? 0 : smooth(0.16, 0.85, Math.abs(zz - S.D) / S.D) * 2.4,
          spread = 1 + coc * 1.5;
        let px = ((sz * pxs) / zz) * spread,
          a = br / (spread * spread);
        if (px < 1.8) {
          a *= (px / 1.8) * (px / 1.8);
          px = 1.8;
        }
        px = Math.min(px, 220);
        const dz = Math.hypot((nx - cx) / crx, (ny - cy) / cry);
        a *=
          Math.max(lerp(S.calmMin, 1, smooth(0.42, 1.12, dz)), lift) *
          S.introE *
          1.45; // fewer particles than WebGL: same overall light
        if (a < 0.004) continue;
        const spr = sprite(
            col,
            kind === 3 ? 3 : kind === 6 ? 6 : coc > 0.9 ? 5 : 0,
          ),
          s2 = px * 1.05;
        g.globalAlpha = Math.min(1, a);
        g.drawImage(
          spr,
          (nx * 0.5 + 0.5) * W - s2 / 2,
          (0.5 - ny * 0.5) * H - s2 / 2,
          s2,
          s2,
        );
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      // vignette
      const vg = g.createRadialGradient(
        W / 2,
        H / 2,
        Math.min(W, H) * 0.3,
        W / 2,
        H / 2,
        Math.hypot(W, H) * 0.55,
      );
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.36)');
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);
      void asp;
    };
    R.destroy = function () {
      cache.clear();
    };
    return R;
  }

  function aromaField(host, opts) {
    opts = opts || {};
    const dead = {
      setPalette() {},
      pulse() {},
      focus() {},
      destroy() {},
      renderer: 'none',
    };
    if (!host || typeof host.appendChild !== 'function') return dead;
    replace(host, 'aroma');
    host.classList.add('m-aroma-host');
    let posSet = false;
    try {
      if (getComputedStyle(host).position === 'static') {
        host.style.position = 'relative';
        posSet = true;
      }
    } catch {
      /* detached */
    }
    const layer = el('div', 'm-aroma');
    layer.setAttribute('aria-hidden', 'true');
    const grain = el('i', 'm-aroma__grain');
    const gu = grainURL();
    if (gu) grain.style.backgroundImage = 'url(' + gu + ')';
    host.insertBefore(layer, host.firstChild);
    const density = clamp(
      opts.density == null ? 1 : +opts.density || 1,
      0.25,
      1,
    );
    const fov = 0.663,
      f = 1 / Math.tan(fov / 2);
    const S = {
      t: 14,
      introE: 1,
      intro: opts.intro === false || isReduced() ? 1 : 0,
      pal: paletteFrom(opts.palette),
      palA: null,
      palB: null,
      palT: 1,
      pulses: [],
      yaw: 0,
      pitch: 0,
      tyaw: 0,
      tpitch: 0,
      heart: null,
      heartTo: null,
      userHeart: Array.isArray(opts.center)
        ? [+opts.center[0], +opts.center[1]]
        : null,
      calm: CALM.left,
      calmMin: 0.17,
      f: f,
      D: 3.4,
      count: 0,
      neb: null,
      model: M4.make(),
      view: M4.make(),
      proj: M4.make(),
      W: 0,
      H: 0,
      cssW: 0,
      cssH: 0,
      narrow: false,
      dpr: 1,
      q: 1,
      qCount: 1,
    };
    S.introE = S.intro >= 1 ? 1 : 0;
    const MAXN = 9000;
    S.neb = nebulaData(MAXN, 0xa20a);
    let canvas = null,
      R = null,
      alive = true,
      ro = null,
      statsT = [],
      adaptiveOn = opts.adaptive !== false,
      slow = 0,
      frames = 0;
    const mA = M4.make(),
      mB = M4.make(),
      mC = M4.make(),
      v4 = new Float32Array(4);
    // V4: pulses are queued by pulse() (no layout read, no GL call in the keystroke) and released by the frame loop,
    // at most one every 250 ms; the origin is measured there and cached for 400 ms
    const queue = [];
    let lastPulse = -1e9,
      originCache = null,
      originAt = -1e9,
      reducedTimer = 0;

    function calmFor() {
      const c = opts.calm;
      if (Array.isArray(c) && c.length === 4) return c.map(Number);
      if (S.narrow && (c == null || c === 'left')) return CALM.narrow;
      return CALM[c] || CALM.left;
    }
    function heartFor() {
      return S.userHeart || (S.narrow ? [0.74, 0.17] : [0.72, 0.46]);
    }
    function budget() {
      return Math.round((S.narrow ? 3000 : MAXN) * density * S.qCount);
    }
    function measure() {
      const r = host.getBoundingClientRect();
      S.cssW = r.width;
      S.cssH = r.height;
      if (r.width < 2 || r.height < 2) return false;
      S.narrow = r.width < 700;
      S.dpr = Math.max(1, dprOf() * S.q);
      const W = Math.max(1, Math.round(r.width * S.dpr)),
        H = Math.max(1, Math.round(r.height * S.dpr));
      if (canvas && (canvas.width !== W || canvas.height !== H)) {
        canvas.width = W;
        canvas.height = H;
      }
      S.W = W;
      S.H = H;
      S.calm = calmFor();
      S.calmMin = opts.calm === 'none' ? 1 : S.narrow ? 0.18 : 0.13; // V4: quieter behind the copy
      S.D = S.narrow ? 3.8 : 3.15;
      S.heartTo = heartFor();
      if (!S.heart) S.heart = S.heartTo.slice();
      S.count =
        R && R.kind === '2d'
          ? Math.round((S.narrow ? 1000 : 2400) * density)
          : budget();
      return true;
    }
    function matrices() {
      const rot = 0.6 + S.t * 0.018;
      M4.mul(
        S.model,
        M4.rz(mA, -0.22),
        M4.mul(mC, M4.rx(mB, 0.46), M4.ry(mC, rot)),
      );
      M4.mul(
        S.view,
        M4.tr(mA, 0, 0, -S.D),
        M4.mul(mC, M4.rx(mB, 0.1 + S.pitch), M4.ry(mC, S.yaw)),
      );
      const asp = S.cssW / Math.max(S.cssH, 1);
      M4.persp(
        S.proj,
        fov,
        asp,
        0.1,
        40,
        S.heart[0] * 2 - 1,
        1 - S.heart[1] * 2,
      );
    }
    /* screen point (fractions of the host) → world point on the plane through the nebula's heart */
    function unproject(fx, fy) {
      const asp = S.cssW / Math.max(S.cssH, 1);
      const nx = fx * 2 - 1 - (S.heart[0] * 2 - 1),
        ny = 1 - fy * 2 - (1 - S.heart[1] * 2);
      const xv = (nx * S.D * asp) / f,
        yv = (ny * S.D) / f;
      // inverse view: undo translate (z → 0), then Rx(−pitch), then Ry(−yaw)
      M4.xf(M4.rx(mA, -(0.1 + S.pitch)), xv, yv, 0, v4);
      const a = v4[0],
        b = v4[1],
        c = v4[2];
      M4.xf(M4.ry(mB, -S.yaw), a, b, c, v4);
      return [v4[0], v4[1], v4[2]];
    }
    function originFrac(o) {
      if (Array.isArray(o))
        return [clamp(+o[0] || 0, 0, 1), clamp(+o[1] || 0, 0, 1)];
      let node = o && o.getBoundingClientRect ? o : null;
      if (!node && opts.origin) {
        if (Array.isArray(opts.origin)) return originFrac(opts.origin);
        if (opts.origin.getBoundingClientRect) node = opts.origin;
      }
      if (!node)
        node =
          host.querySelector('[data-aroma-origin]') ||
          host.querySelector('textarea');
      const hr = host.getBoundingClientRect();
      if (node && node.isConnected && hr.width > 0 && hr.height > 0) {
        const r = node.getBoundingClientRect();
        if (r.width || r.height)
          return [
            clamp((r.left + r.width * 0.5 - hr.left) / hr.width, 0, 1),
            clamp((r.top + r.height * 0.5 - hr.top) / hr.height, 0, 1),
          ];
      }
      return [0.4, 0.72];
    }

    function mountRenderer(force2D) {
      const c = el('canvas', 'm-aroma__canvas');
      if (canvas && canvas.parentNode)
        canvas.parentNode.replaceChild(c, canvas);
      else layer.insertBefore(c, layer.firstChild);
      canvas = c;
      measure();
      R = null;
      if (!force2D && opts.renderer !== '2d') {
        R = aromaGL(canvas, S);
        if (R) canvas.addEventListener('webglcontextlost', onLost, false);
      }
      if (!R) {
        // a canvas that tried WebGL can't give a 2D context: start from a fresh one
        const c2 = el('canvas', 'm-aroma__canvas');
        canvas.parentNode.replaceChild(c2, canvas);
        canvas = c2;
        R = aroma2D(canvas, S);
      }
      // software GL (no GPU): every frame is read back by the compositor, so start at a lighter quality at once
      if (R && R.software && adaptiveOn && S.q === 1) {
        S.q = 0.5;
        S.qCount = 0.55;
      }
      measure();
      if (!layer.contains(grain)) layer.appendChild(grain);
      layer.dataset.renderer = R ? R.kind : 'none';
      handle.renderer = R ? R.kind : 'none';
    }
    function onLost(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (!alive) return;
      const old = R;
      R = null;
      if (old) old.destroy(onLost);
      mountRenderer(true);
      draw();
    }
    function draw() {
      if (!R || !S.W) return;
      matrices();
      try {
        R.render();
      } catch {
        /* lost mid-frame */
      }
    }

    let acc2d = 0;
    function step(dt) {
      const s = dt / 1000;
      S.t += s;
      if (S.intro < 1) {
        S.intro = Math.min(1, S.intro + dt / 1700);
        S.introE = ease.inOutSine(S.intro);
      }
      if (S.palT < 1) {
        S.palT = Math.min(1, S.palT + dt / 1200);
        const e = ease.inOutCubic(S.palT);
        S.pal = S.palA.map((c, i) => mix3(c, S.palB[i], e));
      }
      const k = 1 - Math.exp(-dt / 750);
      S.yaw += (S.tyaw - S.yaw) * k;
      S.pitch += (S.tpitch - S.pitch) * k;
      const kh = 1 - Math.exp(-dt / 480);
      S.heart[0] += (S.heartTo[0] - S.heart[0]) * kh;
      S.heart[1] += (S.heartTo[1] - S.heart[1]) * kh;
      for (let i = S.pulses.length - 1; i >= 0; i--) {
        const p = S.pulses[i];
        p.age += s;
        p.ring = (p.age * 1.85 * f) / (2 * S.D);
        if (p.age > 3.2) S.pulses.splice(i, 1);
      }
      const tn = now();
      if (queue.length && tn - lastPulse >= 250) {
        const q = queue.shift();
        lastPulse = tn;
        if (q.origin || !originCache || tn - originAt > 400) {
          const o = originFrac(q.origin);
          if (!q.origin) {
            originCache = o;
            originAt = tn;
          }
          q.o = o;
        } else q.o = originCache;
        S.pulses.push({
          o: q.o,
          w: unproject(q.o[0], q.o[1]),
          age: 0,
          ring: 0,
          col: q.col,
          k: q.k,
        });
        if (S.pulses.length > 3) S.pulses.shift();
      }
    }
    const sub = Ticker.add(
      function (t, dt) {
        if (!alive) return;
        if (!S.W && !measure()) return;
        step(dt);
        if (R && (R.kind === '2d' || R.software)) {
          acc2d += dt;
          if (acc2d < 30) return;
          acc2d = 0;
        } // 30 fps without a GPU
        const t0 = now();
        draw();
        statsT.push(dt);
        if (statsT.length > 240) statsT.shift();
        // adaptive quality: a long run of slow frames ⇒ fewer pixels first, then fewer particles
        if (adaptiveOn && R && R.kind === 'webgl') {
          frames += dt;
          slow = slow * 0.85 + (dt > 26 ? 1 : 0) * 0.15;
          if (frames > 600 && slow > 0.6) {
            frames = 0;
            slow = 0;
            // quality ladder [pixel scale, particle share]: always strictly lighter than the current step
            const L = [
              [1, 1],
              [0.7, 1],
              [0.7, 0.55],
              [0.5, 0.55],
              [0.5, 0.34],
              [0.4, 0.25],
            ];
            const next = L.find(
              (l) =>
                l[0] <= S.q &&
                l[1] <= S.qCount &&
                (l[0] < S.q || l[1] < S.qCount),
            );
            if (next) {
              S.q = next[0];
              S.qCount = next[1];
              measure();
              S.count = budget();
            } else adaptiveOn = false;
          }
        }
        void t0;
      },
      { el: layer, onKill: () => destroy(), paused: true },
    );

    const onMove = (e) => {
      if (e.pointerType === 'touch' || !S.cssW) return;
      const r = host.getBoundingClientRect();
      S.tyaw = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1) * 0.07;
      S.tpitch =
        clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1) * 0.045;
    };
    const onLeave = () => {
      S.tyaw = 0;
      S.tpitch = 0;
    };
    if (opts.interactive !== false) {
      host.addEventListener('pointermove', onMove, { passive: true });
      host.addEventListener('pointerleave', onLeave, { passive: true });
    }
    function still() {
      // reduced motion: one composed frame
      S.intro = 1;
      S.introE = 1;
      S.palT = 1;
      if (S.palB) S.pal = S.palB.map((c) => c.slice());
      S.pulses.length = 0;
      S.yaw = S.pitch = S.tyaw = S.tpitch = 0;
      if (S.heartTo) S.heart = S.heartTo.slice();
      draw();
    }
    const offReduced = onReduced((rd) => {
      if (!alive) return;
      if (rd) {
        sub.pause();
        still();
      } else sub.resume();
    });

    const handle = {
      renderer: 'none',
      setPalette(colors) {
        if (!alive) return;
        S.palA = S.pal.map((c) => c.slice());
        S.palB = paletteFrom(colors);
        S.palT = 0;
        if (isReduced() && !reducedTimer)
          reducedTimer = setTimeout(() => {
            reducedTimer = 0;
            if (alive) still();
          }, 250);
      },
      pulse(color, strength, origin) {
        if (!alive) return;
        const k = clamp(strength == null ? 1 : +strength || 0, 0, 1.5);
        if (isReduced()) {
          // no wave: a gentle tint of the still frame, redrawn at most every 250 ms
          S.palA = S.pal.map((c) => c.slice());
          S.palB = S.pal.map((c, i) =>
            mix3(c, emissive(color), i === 0 ? 0.12 : 0.3 * k),
          );
          if (!reducedTimer)
            reducedTimer = setTimeout(() => {
              reducedTimer = 0;
              if (alive) still();
            }, 250);
          return;
        }
        queue.push({
          col: emissive(color),
          k: k,
          origin:
            origin && (Array.isArray(origin) || origin.getBoundingClientRect)
              ? origin
              : null,
        });
        if (queue.length > 3) queue.shift();
        sub.resume();
      },
      focus(x, y) {
        if (!alive) return;
        S.userHeart = [clamp(+x || 0, 0, 1), clamp(+y || 0, 0, 1)];
        S.heartTo = S.userHeart.slice();
        if (isReduced()) still();
      },
      destroy: destroy,
      _stats() {
        const a = statsT.slice().sort((x, y) => x - y);
        return {
          renderer: R ? R.kind : 'none',
          count: S.count,
          dpr: S.dpr,
          size: [S.W, S.H],
          medianMs: a.length ? a[a.length >> 1] : 0,
          quality: [S.q, S.qCount],
        };
      },
    };
    mountRenderer(false);
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => {
        if (!alive) return;
        const was = S.narrow;
        if (measure()) {
          if (was !== S.narrow) S.heartTo = heartFor();
          draw();
        }
      });
      ro.observe(host);
    }
    if (isReduced()) still();
    else {
      draw();
      sub.resume();
    }

    function destroy() {
      if (!alive) return;
      alive = false;
      clearTimeout(reducedTimer);
      queue.length = 0;
      sub.remove();
      offReduced();
      if (ro) ro.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      if (R) R.destroy(onLost);
      R = null;
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      host.classList.remove('m-aroma-host');
      if (posSet) host.style.position = '';
      release(host, 'aroma', handle);
    }
    claim(host, 'aroma', handle);
    return handle;
  }

  /* ═════════════════════════════ V3 · CATALOGUE GALAXY (lab · RECHERCHE) ═════════════════════════════
     Static GPU dust on 3–4 tilted orbital rings (positions computed in the vertex shader) + CPU-driven droplets
     (one per catalogue reference; projected on the CPU so their choreography and the 2D twin share one code path)
     + a luminous scan sheet. Time is the lab's clock: the lab calls update(t, dt). */
  const GAL_RINGS = [
    { r: 1.12, inc: 0.18, node: 0.2, sp: 0.16 },
    { r: 1.56, inc: -0.3, node: 1.3, sp: 0.115 },
    { r: 2.0, inc: 0.27, node: 2.5, sp: 0.085 },
    { r: 2.46, inc: -0.11, node: 0.75, sp: 0.064 },
  ];
  const GAL_DUST_VS = [
    'precision highp float;',
    'attribute vec4 aD; attribute vec4 aE;',
    'uniform mat4 uVP; uniform mat4 uR0; uniform mat4 uR1; uniform mat4 uR2; uniform mat4 uR3;',
    'uniform vec4 uSpeed; uniform vec4 uRad; uniform vec4 uReveal;',
    'uniform float uTime; uniform float uPx; uniform float uAlpha; uniform float uScanX; uniform float uScan; uniform float uDim;',
    'uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uLime;',
    'varying vec3 vCol; varying float vA;',
    'float pick(vec4 v, float k) { return k < 0.5 ? v.x : k < 1.5 ? v.y : k < 2.5 ? v.z : v.w; }',
    'void main() {',
    '  float k = aD.x; vec3 p; float vis;',
    '  if (k < 3.5) {',
    '    float a = aD.y + uTime * pick(uSpeed, k);',
    '    float rr = pick(uRad, k) + aD.z;',
    '    vec4 loc = vec4(cos(a) * rr, aD.w, sin(a) * rr, 1.0);',
    '    p = (k < 0.5 ? uR0 * loc : k < 1.5 ? uR1 * loc : k < 2.5 ? uR2 * loc : uR3 * loc).xyz;',
    '    vis = clamp((pick(uReveal, k) * 7.6 - aD.y) / 1.3, 0.0, 1.0) * (1.0 - uDim * 0.45);',
    '  } else { p = aD.yzw; vis = uReveal.x; }',
    '  vec4 c = uVP * vec4(p, 1.0);',
    '  gl_Position = c;',
    '  float z = max(c.w, 0.2);',
    '  float px = aE.x * uPx / z;',
    '  float a = aE.y * vis * uAlpha;',
    '  vec3 col = aE.z < 1.0 ? uC0 : aE.z < 2.0 ? uC1 : uC2;',
    '  float sx = (p.x - uScanX) / 0.17; float sc = exp(-sx * sx) * uScan * step(k, 3.5);',
    '  col = mix(col, uLime, sc * 0.8); a *= 1.0 + sc * 2.6; px *= 1.0 + sc * 0.45;',
    '  if (px < 1.7) { a *= (px / 1.7) * (px / 1.7); px = 1.7; }',
    '  gl_PointSize = px; vCol = col; vA = a;',
    '}',
  ].join('\n');
  const GAL_DUST_FS = [
    'precision mediump float;',
    'varying vec3 vCol; varying float vA;',
    'void main() {',
    '  vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard;',
    '  float a = ((exp(-r2 * 9.0) - 0.000123) + (exp(-r2 * 3.0) - 0.0498) * 0.25) * vA;',
    '  vec3 c = vCol * a;',
    '  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));',
    '}',
  ].join('\n');
  const GAL_SPR_VS = [
    'attribute vec2 aXY; attribute vec4 aCol; attribute vec4 aS;',
    'uniform vec2 uRes;',
    'varying vec4 vCol; varying vec3 vS;',
    'void main() { gl_Position = vec4(aXY.x / uRes.x * 2.0 - 1.0, 1.0 - aXY.y / uRes.y * 2.0, 0.0, 1.0); gl_PointSize = aS.x; vCol = aCol; vS = aS.yzw; }',
  ].join('\n');
  const GAL_SPR_FS = [
    'precision mediump float;',
    'varying vec4 vCol; varying vec3 vS;',
    'void main() {',
    '  vec2 q = gl_PointCoord * 2.0 - 1.0; q.y = -q.y;',
    '  float r = length(q); if (r > 1.0) discard;',
    '  float glow = (exp(-r * r * 5.0) - 0.0067) * vS.y;',
    '  vec3 rgb; float a;',
    '  if (vS.x > 1.5) {',
    '    float ring = exp(-pow((r - 0.6) / 0.11, 2.0)) * 0.26 * step(2.5, vS.x);',
    '    rgb = vCol.rgb * (glow + ring); a = max(rgb.r, max(rgb.g, rgb.b));',
    '  } else {',
    '    float R = 0.36;',
    '    float body = 1.0 - smoothstep(R - 0.04, R + 0.012, r);',
    '    vec2 s = q / R; float zz = sqrt(max(0.0, 1.0 - dot(s, s)));',
    '    vec3 n = vec3(s, zz);',
    '    float diff = max(dot(n, vec3(-0.42, 0.52, 0.74)), 0.0);',
    '    float spec = pow(max(dot(n, vec3(-0.3, 0.42, 0.86)), 0.0), 26.0) * vS.z;',
    '    float rim = pow(1.0 - zz, 2.5);',
    '    vec3 c = min(vCol.rgb * (0.36 + 0.8 * diff) + vec3(spec * 0.9) + vCol.rgb * rim * 0.45, vec3(1.0));',
    '    vec3 g = vCol.rgb * glow * (1.0 - body);',
    '    rgb = c * body + g;',
    '    a = max(body, max(g.r, max(g.g, g.b)));',
    '  }',
    '  gl_FragColor = vec4(rgb, a) * vCol.a;',
    '}',
  ].join('\n');
  const GAL_SHEET_VS =
    'attribute vec4 aClip; attribute vec2 aUV; varying vec2 vUV; void main() { gl_Position = aClip; vUV = aUV; }';
  const GAL_SHEET_FS = [
    'precision mediump float;',
    'uniform vec3 uLime; uniform float uI; varying vec2 vUV;',
    'void main() {',
    '  float soft = exp(-vUV.y * vUV.y * 2.2) * exp(-vUV.x * vUV.x * 1.4);',
    '  float line = exp(-pow(vUV.y / 0.045, 2.0)) * exp(-vUV.x * vUV.x * 1.1);',
    '  float edge = exp(-pow((abs(vUV.y) - 0.0) / 0.5, 2.0)) * 0.0;',
    '  vec3 c = uLime * (soft * 0.075 + line * 0.32 + edge) * uI;',
    '  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));',
    '}',
  ].join('\n');
  const GEN_DROP_COLORS = [
    '#D8475C',
    '#E0607A',
    '#C9A545',
    '#DD7B4B',
    '#8FA83A',
    '#B9506A',
    '#E3B95A',
    '#7FA6A0',
    '#F4A259',
    '#C8324F',
    '#FFD166',
    '#9C6B3E',
    '#B5D56A',
    '#F47C9C',
    '#E9CB7B',
    '#6E4A7E',
    '#FF8A1F',
    '#5E3A2A',
    '#DDE04A',
    '#A23B5A',
  ];

  /* droplets from the catalogue: refs are the finalists; « compatible » = refs + nearest family / colour */
  function galaxyDrops(opts, refs, total, compatible) {
    let cat = Array.isArray(opts.catalog)
      ? opts.catalog
      : window.NotaEngine && Array.isArray(window.NotaEngine.CATALOG)
        ? window.NotaEngine.CATALOG
        : null;
    cat = (cat || [])
      .filter((c) => c && c.color)
      .map((c) => ({ id: String(c.id == null ? '' : c.id), color: c.color }));
    const n = clamp(Math.round(total) || 0, Math.max(refs.length, 1), 160);
    const r = rng(0x6a1a + n);
    const out = [];
    const refIds = refs.map((x) => String(x && x.id));
    cat.forEach((c) => {
      if (out.length < n && refIds.indexOf(c.id) < 0)
        out.push({ id: c.id, color: c.color });
    });
    while (out.length < n) {
      const a = parseHex(GEN_DROP_COLORS[(r() * GEN_DROP_COLORS.length) | 0]),
        b = parseHex(GEN_DROP_COLORS[(r() * GEN_DROP_COLORS.length) | 0]);
      out.push({
        id: 'gen-' + out.length,
        color:
          '#' +
          mixRgb(a, b, r() * 0.5)
            .map((v) => ('0' + v.toString(16)).slice(-2))
            .join(''),
      });
    }
    // finalists replace the tail (keeps the same count)
    refs.forEach((ref, i) => {
      out[out.length - 1 - i] = {
        id: refIds[i],
        color: ref.color || '#D8475C',
        final: i,
      };
    });
    const fam = (id) => String(id).split('-').slice(0, 2).join('-');
    const refFam = refIds.map(fam),
      refCol = refs.map((x) => parseHex(x && x.color));
    const dist = (c) =>
      Math.min.apply(
        null,
        refCol
          .map((q) => Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]))
          .concat([999]),
      );
    const ranked = out
      .map((d, i) => ({
        i: i,
        s:
          (d.final != null ? -1 : refFam.indexOf(fam(d.id)) >= 0 ? 0 : 1) *
            1000 +
          dist(parseHex(d.color)),
      }))
      .sort((a, b) => a.s - b.s);
    const nComp = clamp(compatible, refs.length, n);
    ranked.forEach((x, rank) => {
      out[x.i].compat = rank < nComp;
    });
    // deterministic shuffle so ring membership does not follow catalogue order
    for (let i = out.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0,
        t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
    return out;
  }

  function makeGalaxy(root, scene, cfg) {
    let canvas = el('canvas', 'm-lab__galaxy');
    canvas.setAttribute('aria-hidden', 'true');
    const anchor = root.querySelector('.m-lab__head');
    root.insertBefore(canvas, anchor || root.firstChild);
    const drops = cfg.drops,
      T = cfg.times;
    const NR = drops.length < 20 ? 3 : 4;
    const rings = GAL_RINGS.slice(0, NR);
    const ringM = rings.map((g) => {
      const a = M4.make(),
        b = M4.make();
      return M4.mul(M4.make(), M4.ry(a, g.node), M4.rx(b, g.inc));
    });
    const clusterM = (function () {
      const a = M4.make(),
        b = M4.make();
      return M4.mul(M4.make(), M4.ry(a, 0.5), M4.rx(b, 0.08));
    })();
    const r = rng(0x9a1a);
    const gauss = () => {
      let u = 0;
      while (u === 0) u = r();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * r());
    };
    let narrow = false,
      W = 0,
      H = 0,
      cssW = 0,
      cssH = 0,
      dpr = 1,
      alive = true,
      done = false,
      cleared = false,
      mode = 'none';
    // ─ dust: (ring, angle0, radial offset, height) + (size, bright, colour slot, phase); stars: ring 4 + xyz
    const total = 3400,
      stars = 520;
    const dust = new Float32Array((total + stars) * 8);
    const weights = rings.map((g) => g.r),
      wsum = weights.reduce((a, b) => a + b, 0);
    let o = 0;
    for (let i = 0; i < total; i++) {
      let u = r() * wsum,
        k = 0;
      while (k < NR - 1 && u > weights[k]) {
        u -= weights[k];
        k++;
      }
      dust[o++] = k;
      dust[o++] = r() * 6.2832;
      dust[o++] = gauss() * 0.055 * rings[k].r;
      dust[o++] = gauss() * 0.02;
      dust[o++] = 0.011 + Math.pow(r(), 3) * 0.02;
      dust[o++] = 0.32 + r() * 0.5;
      dust[o++] = r() < 0.6 ? 0.5 : r() < 0.6 ? 1.5 : 2.5;
      dust[o++] = r();
    }
    for (let i = 0; i < stars; i++) {
      const th = r() * 6.2832,
        ph = Math.acos(2 * r() - 1),
        rad = 4 + r() * 5;
      dust[o++] = 4;
      dust[o++] = Math.sin(ph) * Math.cos(th) * rad;
      dust[o++] = Math.cos(ph) * rad * 0.6;
      dust[o++] = Math.sin(ph) * Math.sin(th) * rad;
      dust[o++] = 0.02 + r() * 0.02;
      dust[o++] = 0.12 + r() * 0.22;
      dust[o++] = 0.5;
      dust[o++] = r();
    }
    // interleave so a prefix (narrow budget) keeps both rings and stars
    const order = [];
    for (let i = 0; i < total + stars; i++) order.push(i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0,
        t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    const dustData = new Float32Array(dust.length);
    order.forEach((src, dst) =>
      dustData.set(dust.subarray(src * 8, src * 8 + 8), dst * 8),
    );
    const DUST_N = total + stars;
    // ─ droplets
    const per = rings.map(() => []);
    drops.forEach((d) => {
      let u = r() * wsum,
        k = 0;
      while (k < NR - 1 && u > weights[k]) {
        u -= weights[k];
        k++;
      }
      per[k].push(d);
    });
    per.forEach((list, k) =>
      list.forEach((d, j) => {
        const a0 = ((j + 0.5 + (r() - 0.5) * 0.5) / list.length) * 6.2832;
        const base = parseHex(d.color).map((v) => v / 255);
        Object.assign(d, {
          k: k,
          a0: a0,
          a: a0,
          sp: rings[k].sp,
          h: gauss() * 0.03,
          rr: rings[k].r + gauss() * 0.04,
          col: mix3(base, [1, 1, 1], 0.08),
          rc: 0.34 + r() * 0.3,
          hc: gauss() * 0.06,
          scanned: false,
          ts: 0,
          out: 0.6 + r() * 0.8,
          lift: gauss() * 0.4,
        });
      }),
    );
    const finals = drops
      .filter((d) => d.final != null)
      .sort((a, b) => a.final - b.final);
    const LIME3 = [218 / 255, 225 / 255, 90 / 255],
      IV3 = [244 / 255, 236 / 255, 214 / 255],
      OL3 = [178 / 255, 186 / 255, 54 / 255],
      EMBER = [0.52, 0.3, 0.17];
    // ─ camera
    const VP = M4.make(),
      V = M4.make(),
      P = M4.make(),
      mA = M4.make(),
      mB = M4.make(),
      mC = M4.make(),
      w4 = new Float32Array(4),
      w5 = new Float32Array(4);
    const fov = 0.56,
      fcam = 1 / Math.tan(fov / 2);
    let Dcam = 11.5,
      Dend = 7.0,
      yaw = 0.25,
      pitch = 0.38,
      sx = 0,
      sy = 0,
      center = [0, 0];
    function measure() {
      const rr = root.getBoundingClientRect();
      cssW = rr.width;
      cssH = rr.height;
      if (cssW < 2 || cssH < 2) return false;
      narrow = cssW < 700;
      dpr = dprOf();
      W = Math.round(cssW * dpr);
      H = Math.round(cssH * dpr);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const sr = scene.getBoundingClientRect();
      center = [
        sr.left + sr.width / 2 - rr.left,
        sr.top + sr.height * 0.49 - rr.top,
      ];
      sx = (center[0] / cssW) * 2 - 1;
      sy = 1 - (center[1] / cssH) * 2;
      const pxs = (cssH / 2) * fcam;
      Dend = Math.max(7.0, (2.65 * pxs) / (0.47 * cssW)); // the widest ring stays inside the stage
      return true;
    }
    function camera(t) {
      const e = ease.outCubic(
        clamp((t - T.tIn) / Math.max(1, T.P2 - T.tIn), 0, 1),
      );
      Dcam = lerp(Dend * 1.62, Dend, e);
      yaw = 0.25 + (t / 1000) * 0.06;
      M4.mul(
        V,
        M4.tr(mA, 0, 0, -Dcam),
        M4.mul(mC, M4.rx(mB, pitch), M4.ry(mC, yaw)),
      );
      M4.persp(P, fov, cssW / Math.max(cssH, 1), 0.1, 60, sx, sy);
      M4.mul(VP, P, V);
    }
    function project(x, y, z, out) {
      // → css px + clip w
      M4.xf(VP, x, y, z, w5);
      const iw = 1 / Math.max(w5[3], 0.05);
      out[0] = (w5[0] * iw * 0.5 + 0.5) * cssW;
      out[1] = (0.5 - w5[1] * iw * 0.5) * cssH;
      out[2] = w5[3];
      return out;
    }
    // ─ choreography state (lab clock)
    let scanX = -9,
      scanI = 0,
      reveal = [0, 0, 0, 0],
      galA = 0,
      dim = 0,
      nScanned = 0,
      lastT = 0,
      flightStart = null;
    const pxsCss = () => (cssH / 2) * fcam;
    const SPR = 9; // floats per droplet sprite: x, y, r, g, b, a, size, kind, glow  (+ spec in the kind slot: kind + spec/10)
    const sprites = new Float32Array((drops.length * 2 + 8) * 10);
    let nSpr = 0;
    function pushSprite(x, y, c, a, size, kind, glow, spec) {
      const q = nSpr * 10;
      sprites[q] = x * dpr;
      sprites[q + 1] = y * dpr;
      sprites[q + 2] = c[0];
      sprites[q + 3] = c[1];
      sprites[q + 4] = c[2];
      sprites[q + 5] = a;
      sprites[q + 6] = Math.max(1, size * dpr);
      sprites[q + 7] = kind;
      sprites[q + 8] = glow;
      sprites[q + 9] = spec;
      nSpr++;
    }
    void SPR;
    const tmp = [0, 0, 0];
    function update(t, dt) {
      if (!alive || done) return;
      lastT = t;
      if (!W && !measure()) return;
      camera(t);
      galA =
        smooth(T.tIn, T.tIn + 420, t) *
        (1 - smooth(T.P2 + 60, T.P2 + 760 * T.k, t));
      for (let k = 0; k < 4; k++)
        reveal[k] = ease.inOutSine(
          clamp((t - T.tIn - k * 130 * T.k) / (950 * T.k), 0, 1),
        );
      const sp = clamp((t - T.scanA) / (T.scanB - T.scanA), 0, 1);
      scanX = lerp(-3.3, 3.3, ease.inOutSine(sp));
      scanI =
        smooth(T.scanA - 80, T.scanA + 160, t) *
        (1 - smooth(T.scanB - 120, T.scanB + 140, t));
      dim = smooth(T.sort - 200, T.P2, t);
      const s = dt / 1000;
      nScanned = 0;
      nSpr = 0;
      const list = [];
      for (const d of drops) {
        // orbit (integrated, so speed changes stay smooth)
        if (!d.scanned && t >= T.scanA && (scanX > xOf(d) || t > T.scanB)) {
          d.scanned = true;
          d.ts = Math.min(t, T.scanB);
        }
        if (d.scanned) nScanned++;
        const e = d.scanned
          ? ease.inOutCubic(clamp((t - d.ts - 140) / (760 * T.k), 0, 1))
          : 0;
        const g =
          d.compat && d.scanned
            ? ease.inOutCubic(
                clamp(
                  (t - Math.max(d.ts + 180, T.scanA + 500 * T.k)) / (980 * T.k),
                  0,
                  1,
                ),
              )
            : 0;
        d.a += s * lerp(d.sp, 0.62, g) * (d.compat ? 1 : lerp(1, 0.4, e));
        const vis = clamp((reveal[d.k] * 7.6 - d.a0) / 1.3, 0, 1);
        // ring position
        const rr = d.compat ? d.rr : d.rr * (1 + 0.42 * e * d.out) + 0.25 * e;
        const ca = Math.cos(d.a),
          sa = Math.sin(d.a);
        M4.xf(
          ringM[d.k],
          ca * rr,
          d.h + (d.compat ? 0 : e * d.lift * 0.5),
          sa * rr,
          w4,
        );
        let x = w4[0],
          y = w4[1],
          z = w4[2];
        if (g > 0) {
          M4.xf(clusterM, ca * d.rc, d.hc, sa * d.rc, w4);
          x = lerp(x, w4[0], g);
          y = lerp(y, w4[1], g);
          z = lerp(z, w4[2], g);
        }
        d.wx = x;
        project(x, y, z, tmp);
        const zc = tmp[2];
        let size = (0.078 * pxsCss()) / zc / 0.36;
        let col = d.col,
          alpha = vis * galA,
          glow = 0.55,
          spec = 1,
          kind = 0;
        const lit = d.scanned ? Math.exp(-Math.pow((t - d.ts) / 220, 2)) : 0;
        if (scanI > 0) {
          const q = (x - scanX) / 0.2;
          const near = Math.exp(-q * q) * scanI;
          glow += near * 0.9;
          col = mix3(col, LIME3, near * 0.35);
        }
        glow += lit * 0.6;
        if (!d.compat) {
          col = mix3(col, EMBER, e * 0.6).map((v) => v * (1 - 0.45 * e));
          alpha *= 1 - 0.5 * e;
          size *= 1 - 0.38 * e;
          glow *= 1 - 0.55 * e;
          spec = 1 - e;
          kind = e > 0.6 ? 1 : 0;
        } else if (g > 0) {
          glow += 0.25 * g;
        }
        if (d.final != null) {
          const hl = smooth(T.P2 - 420 * T.k, T.P2 - 40, t);
          size *= 1 + 0.28 * hl;
          glow += 0.5 * hl;
          if (t >= T.P2) {
            list.push({
              d: d,
              x: tmp[0],
              y: tmp[1],
              z: zc,
              size: size,
              col: col,
              flight: true,
            });
            continue;
          }
          if (hl > 0)
            list.push({
              x: tmp[0],
              y: tmp[1],
              z: zc + 0.001,
              size: size * 1.9,
              col: mix3(col, LIME3, 0.5),
              a: 0.55 * hl * vis,
              kind: 3,
              glow: 0.7,
            });
        }
        if (alpha > 0.003)
          list.push({
            x: tmp[0],
            y: tmp[1],
            z: zc,
            size: size,
            col: col,
            a: alpha,
            kind: kind,
            glow: glow,
            spec: spec,
          });
      }
      // soft light where the compatible references gather
      const gatherA =
        smooth(T.scanA + 500 * T.k, T.sort + 300 * T.k, t) *
        (1 - smooth(T.P2, T.P2 + 500 * T.k, t)) *
        galA;
      if (gatherA > 0.003) {
        project(0, 0, 0, tmp);
        const fc = finals.length ? finals[0].col : IV3;
        pushSprite(
          tmp[0],
          tmp[1],
          mix3(fc, IV3, 0.5),
          0.3 * gatherA,
          (0.95 * pxsCss()) / tmp[2] / 0.36,
          2,
          0.8,
          0,
        );
      }
      list.sort((a, b) => b.z - a.z);
      for (const it of list) {
        if (it.flight) {
          flight(it, t);
          continue;
        }
        pushSprite(
          it.x,
          it.y,
          it.col,
          it.a,
          it.size,
          it.kind === 3 ? 3 : it.kind,
          it.glow,
          it.spec || 0,
        );
      }
      if (t > T.P2 + 1100 * T.k) {
        done = true;
      }
      render();
    }
    function xOf(d) {
      const ca = Math.cos(d.a),
        sa = Math.sin(d.a);
      M4.xf(ringM[d.k], ca * d.rr, d.h, sa * d.rr, w4);
      return w4[0];
    }
    /* finalists: screen-space flight toward the camera and into their tube */
    function flight(it, t) {
      const d = it.d;
      if (!flightStart) flightStart = {};
      let st = flightStart[d.final];
      if (!st) {
        const tube = cfg.targets(d.final);
        const rr = root.getBoundingClientRect();
        let tx = it.x,
          ty = it.y,
          tw = 80;
        if (tube) {
          const b = tube.getBoundingClientRect();
          if (b.width) {
            tx = b.left + b.width / 2 - rr.left;
            ty = b.top + b.height * 0.615 - rr.top;
            tw = b.width;
          }
        }
        st = flightStart[d.final] = {
          x0: it.x,
          y0: it.y,
          s0: it.size,
          tx: tx,
          ty: ty,
          peak: Math.max(it.size * 1.6, (tw * 0.42) / 0.36),
          col: it.col,
        };
      }
      const F = 640 * T.k,
        u = clamp((t - T.P2 - d.final * 70) / F, 0, 1),
        e = ease.inOutCubic(u);
      const cx = lerp(st.x0, st.tx, 0.5) + (st.tx - st.x0) * 0.1,
        cy = Math.min(st.y0, st.ty) - cssH * 0.16;
      const k1 = 1 - e;
      const x = k1 * k1 * st.x0 + 2 * k1 * e * cx + e * e * st.tx,
        y = k1 * k1 * st.y0 + 2 * k1 * e * cy + e * e * st.ty;
      const grow = Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.55 + e * 0.45;
      const dl = clamp((t - T.P2 - d.final * 70 - F) / (360 * T.k), 0, 1);
      const size = lerp(st.s0, st.peak, grow) * (1 - 0.45 * dl);
      const a = 1 - ease.inOutSine(dl);
      if (a <= 0.003) return;
      pushSprite(
        x,
        y,
        mix3(st.col, LIME3, 0.25),
        a * 0.5,
        size * 2.1,
        2,
        0.9,
        0,
      );
      pushSprite(x, y, st.col, a, size, 0, 0.75, 1);
      if (dl > 0)
        pushSprite(
          st.tx,
          st.ty,
          mix3(st.col, [1, 1, 1], 0.3),
          (1 - dl) * (1 - dl) * 0.7,
          size * (1.3 + dl * 1.5),
          3,
          0.5,
          0,
        );
    }

    // ─ renderers
    let R = null;
    function glRenderer() {
      const gl = glContext(canvas, {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
      });
      if (!gl) return null;
      const kit = glKit(gl);
      let PD, PS, PQ, bDust, bSpr, bSheet;
      try {
        PD = kit.program(GAL_DUST_VS, GAL_DUST_FS);
        PS = kit.program(GAL_SPR_VS, GAL_SPR_FS);
        PQ = kit.program(GAL_SHEET_VS, GAL_SHEET_FS);
        bDust = kit.buffer(dustData);
        bSpr = kit.buffer(sprites.byteLength, gl.DYNAMIC_DRAW);
        bSheet = kit.buffer(24 * 4, gl.DYNAMIC_DRAW);
      } catch {
        kit.release(canvas, null);
        return null;
      }
      const sheet = new Float32Array(24);
      const corners = [
        [-2.8, -0.95],
        [2.8, -0.95],
        [-2.8, 0.95],
        [2.8, 0.95],
      ];
      return {
        kind: 'webgl',
        draw() {
          if (gl.isContextLost()) return;
          gl.viewport(0, 0, W, H);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          if (galA <= 0.001 && !nSpr) return;
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          if (galA > 0.001) {
            gl.useProgram(PD.p);
            gl.bindBuffer(gl.ARRAY_BUFFER, bDust);
            gl.enableVertexAttribArray(PD.a.aD);
            gl.vertexAttribPointer(PD.a.aD, 4, gl.FLOAT, false, 32, 0);
            gl.enableVertexAttribArray(PD.a.aE);
            gl.vertexAttribPointer(PD.a.aE, 4, gl.FLOAT, false, 32, 16);
            gl.uniformMatrix4fv(PD.u.uVP, false, VP);
            for (let k = 0; k < 4; k++)
              gl.uniformMatrix4fv(
                PD.u['uR' + k],
                false,
                ringM[Math.min(k, NR - 1)],
              );
            gl.uniform4f(
              PD.u.uSpeed,
              rings[0].sp,
              rings[1].sp,
              rings[2].sp,
              rings[NR - 1].sp,
            );
            gl.uniform4f(
              PD.u.uRad,
              rings[0].r,
              rings[1].r,
              rings[2].r,
              rings[NR - 1].r,
            );
            gl.uniform4f(
              PD.u.uReveal,
              reveal[0],
              reveal[1],
              reveal[2],
              NR > 3 ? reveal[3] : 0,
            );
            gl.uniform1f(PD.u.uTime, lastT / 1000);
            gl.uniform1f(PD.u.uPx, (H / 2) * fcam);
            gl.uniform1f(PD.u.uAlpha, galA);
            gl.uniform1f(PD.u.uScanX, scanX);
            gl.uniform1f(PD.u.uScan, scanI);
            gl.uniform1f(PD.u.uDim, dim);
            gl.uniform3fv(PD.u.uC0, IV3);
            gl.uniform3fv(PD.u.uC1, OL3);
            gl.uniform3fv(PD.u.uC2, LIME3);
            gl.uniform3fv(PD.u.uLime, LIME3);
            gl.drawArrays(
              gl.POINTS,
              0,
              narrow ? Math.round(DUST_N * 0.42) : DUST_N,
            );
            gl.disableVertexAttribArray(PD.a.aD);
            gl.disableVertexAttribArray(PD.a.aE);
          }
          if (scanI > 0.002) {
            for (let i = 0; i < 4; i++) {
              M4.xf(VP, scanX, corners[i][1], corners[i][0], w4);
              sheet.set(
                [
                  w4[0],
                  w4[1],
                  w4[3] * 0.5,
                  w4[3],
                  corners[i][0] / 2.8,
                  corners[i][1] / 0.95,
                ],
                i * 6,
              );
            }
            gl.useProgram(PQ.p);
            gl.bindBuffer(gl.ARRAY_BUFFER, bSheet);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, sheet);
            gl.enableVertexAttribArray(PQ.a.aClip);
            gl.vertexAttribPointer(PQ.a.aClip, 4, gl.FLOAT, false, 24, 0);
            gl.enableVertexAttribArray(PQ.a.aUV);
            gl.vertexAttribPointer(PQ.a.aUV, 2, gl.FLOAT, false, 24, 16);
            gl.uniform3fv(PQ.u.uLime, LIME3);
            gl.uniform1f(PQ.u.uI, scanI);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.disableVertexAttribArray(PQ.a.aClip);
            gl.disableVertexAttribArray(PQ.a.aUV);
          }
          if (nSpr) {
            gl.useProgram(PS.p);
            gl.bindBuffer(gl.ARRAY_BUFFER, bSpr);
            gl.bufferSubData(
              gl.ARRAY_BUFFER,
              0,
              sprites.subarray(0, nSpr * 10),
            );
            gl.enableVertexAttribArray(PS.a.aXY);
            gl.vertexAttribPointer(PS.a.aXY, 2, gl.FLOAT, false, 40, 0);
            gl.enableVertexAttribArray(PS.a.aCol);
            gl.vertexAttribPointer(PS.a.aCol, 4, gl.FLOAT, false, 40, 8);
            gl.enableVertexAttribArray(PS.a.aS);
            gl.vertexAttribPointer(PS.a.aS, 4, gl.FLOAT, false, 40, 24);
            gl.uniform2f(PS.u.uRes, W, H);
            gl.drawArrays(gl.POINTS, 0, nSpr);
            gl.disableVertexAttribArray(PS.a.aXY);
            gl.disableVertexAttribArray(PS.a.aCol);
            gl.disableVertexAttribArray(PS.a.aS);
          }
        },
        clear() {
          if (!gl.isContextLost()) {
            gl.viewport(0, 0, W, H);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
        },
        destroy() {
          kit.release(canvas, onLost);
        },
      };
    }
    function canvasRenderer(cv) {
      let g = null;
      try {
        g = cv.getContext('2d');
      } catch {
        g = null;
      }
      if (!g) return null;
      const cache = new Map();
      function dropSprite(c, kind) {
        const key = kind + ':' + c.map((v) => Math.round(v * 48)).join(',');
        let s = cache.get(key);
        if (s) return s;
        if (cache.size > 300) cache.clear();
        s = doc.createElement('canvas');
        s.width = s.height = 96;
        const x = s.getContext('2d');
        const glow = x.createRadialGradient(48, 48, 0, 48, 48, 48);
        glow.addColorStop(0, rgba255(c, kind >= 2 ? 0.7 : 0.5));
        glow.addColorStop(0.45, rgba255(c, kind >= 2 ? 0.16 : 0.1));
        glow.addColorStop(1, rgba255(c, 0));
        x.fillStyle = glow;
        x.fillRect(0, 0, 96, 96);
        if (kind === 3) {
          x.strokeStyle = rgba255(c, 0.5);
          x.lineWidth = 3;
          x.beginPath();
          x.arc(48, 48, 30, 0, 6.2832);
          x.stroke();
        }
        if (kind < 2) {
          const R0 = 17.3,
            b = x.createRadialGradient(
              48 - R0 * 0.38,
              48 - R0 * 0.42,
              R0 * 0.05,
              48,
              48,
              R0,
            );
          b.addColorStop(
            0,
            rgb255(mix3(c, [1, 1, 1], kind === 1 ? 0.15 : 0.62)),
          );
          b.addColorStop(0.42, rgb255(c));
          b.addColorStop(1, rgb255(mix3(c, [0.04, 0.07, 0.08], 0.38)));
          x.fillStyle = b;
          x.beginPath();
          x.arc(48, 48, R0, 0, 6.2832);
          x.fill();
          if (kind === 0) {
            x.fillStyle = 'rgba(255,255,255,.85)';
            x.beginPath();
            x.ellipse(
              48 - R0 * 0.34,
              48 - R0 * 0.4,
              R0 * 0.2,
              R0 * 0.13,
              -0.6,
              0,
              6.2832,
            );
            x.fill();
          }
        }
        cache.set(key, s);
        return s;
      }
      const v = new Float32Array(4),
        wv = new Float32Array(4);
      return {
        kind: '2d',
        draw() {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, W, H);
          if (galA > 0.001) {
            g.globalCompositeOperation = 'lighter';
            const n = narrow ? 600 : 1300,
              t = lastT / 1000,
              pxs = (H / 2) * fcam;
            for (let i = 0; i < n; i++) {
              const q = i * 8,
                k = dustData[q];
              let x, y, z, vis;
              if (k < 3.5) {
                const ri = Math.min(k, NR - 1),
                  a = dustData[q + 1] + t * rings[ri].sp,
                  rr = rings[ri].r + dustData[q + 2];
                M4.xf(
                  ringM[ri],
                  Math.cos(a) * rr,
                  dustData[q + 3],
                  Math.sin(a) * rr,
                  wv,
                );
                x = wv[0];
                y = wv[1];
                z = wv[2];
                vis =
                  clamp((reveal[ri] * 7.6 - dustData[q + 1]) / 1.3, 0, 1) *
                  (1 - dim * 0.45);
              } else {
                x = dustData[q + 1];
                y = dustData[q + 2];
                z = dustData[q + 3];
                vis = reveal[0];
              }
              M4.xf(VP, x, y, z, v);
              if (v[3] <= 0.1) continue;
              let px = (dustData[q + 4] * pxs) / v[3],
                a = dustData[q + 5] * vis * galA;
              const sxq = (x - scanX) / 0.17,
                sc = k < 3.5 ? Math.exp(-sxq * sxq) * scanI : 0;
              a *= 1 + sc * 2.6;
              px *= (1 + sc * 0.45) * 1.25;
              if (px < 1.7) {
                a *= (px / 1.7) * (px / 1.7);
                px = 1.7;
              }
              if (a < 0.01) continue;
              const sl = dustData[q + 6],
                c = mix3(sl < 1 ? IV3 : sl < 2 ? OL3 : LIME3, LIME3, sc * 0.8);
              g.globalAlpha = Math.min(1, a);
              g.fillStyle = rgb255(c);
              const X = ((v[0] / v[3]) * 0.5 + 0.5) * W,
                Y = (0.5 - (v[1] / v[3]) * 0.5) * H;
              g.fillRect(X - px * 0.28, Y - px * 0.28, px * 0.56, px * 0.56);
            }
            g.globalAlpha = 1;
            if (scanI > 0.002) {
              const pts = [
                [-2.8, -0.95],
                [2.8, -0.95],
                [2.8, 0.95],
                [-2.8, 0.95],
              ].map((c) => {
                M4.xf(VP, scanX, c[1], c[0], v);
                return [
                  ((v[0] / v[3]) * 0.5 + 0.5) * W,
                  (0.5 - (v[1] / v[3]) * 0.5) * H,
                ];
              });
              const top = (pts[2][1] + pts[3][1]) / 2,
                bot = (pts[0][1] + pts[1][1]) / 2,
                mid = (top + bot) / 2;
              const lg = g.createLinearGradient(0, top, 0, bot);
              lg.addColorStop(0, rgba255(LIME3, 0));
              lg.addColorStop(0.47, rgba255(LIME3, 0.1 * scanI));
              lg.addColorStop(0.5, rgba255(LIME3, 0.34 * scanI));
              lg.addColorStop(0.53, rgba255(LIME3, 0.1 * scanI));
              lg.addColorStop(1, rgba255(LIME3, 0));
              g.fillStyle = lg;
              g.beginPath();
              pts.forEach((p, i) =>
                i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]),
              );
              g.closePath();
              g.fill();
              void mid;
            }
          }
          g.globalCompositeOperation = 'source-over';
          for (let i = 0; i < nSpr; i++) {
            const q = i * 10,
              kind = sprites[q + 7],
              c = [sprites[q + 2], sprites[q + 3], sprites[q + 4]],
              a = sprites[q + 5],
              s = sprites[q + 6];
            if (a < 0.003) continue;
            g.globalCompositeOperation = kind >= 2 ? 'lighter' : 'source-over';
            g.globalAlpha = Math.min(1, a);
            g.drawImage(
              dropSprite(c, kind | 0),
              sprites[q] - s / 2,
              sprites[q + 1] - s / 2,
              s,
              s,
            );
          }
          g.globalAlpha = 1;
          g.globalCompositeOperation = 'source-over';
        },
        clear() {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, W, H);
        },
        destroy() {
          cache.clear();
        },
      };
    }
    function onLost(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (!alive) return;
      if (R) R.destroy();
      const c2 = el('canvas', 'm-lab__galaxy');
      c2.setAttribute('aria-hidden', 'true');
      if (canvas.parentNode) canvas.parentNode.replaceChild(c2, canvas);
      canvas = c2;
      W = 0;
      measure();
      R = canvasRenderer(canvas);
      mode = R ? '2d' : 'none';
    }
    measure();
    R = glRenderer();
    if (R) {
      canvas.addEventListener('webglcontextlost', onLost, false);
      mode = 'webgl';
    } else {
      const c2 = el('canvas', 'm-lab__galaxy');
      c2.setAttribute('aria-hidden', 'true');
      canvas.parentNode.replaceChild(c2, canvas);
      canvas = c2;
      W = 0;
      measure();
      R = canvasRenderer(canvas);
      mode = R ? '2d' : 'none';
    }
    canvas.dataset.renderer = mode;
    function render() {
      if (R) {
        try {
          R.draw();
        } catch {
          /* lost mid-frame */
        }
      }
    }
    let ro = null;
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => {
        if (alive && !done) {
          W = 0;
          measure();
        }
      });
      ro.observe(root);
    }
    return {
      get renderer() {
        return mode;
      },
      get done() {
        return done;
      },
      update: update,
      scannedFrac() {
        return drops.length ? nScanned / drops.length : 1;
      },
      hide() {
        done = true;
        if (R && !cleared) {
          cleared = true;
          try {
            R.clear();
          } catch {
            /* noop */
          }
        }
        canvas.classList.add('is-off');
      },
      destroy() {
        if (!alive) return;
        alive = false;
        done = true;
        if (ro) ro.disconnect();
        if (R) R.destroy();
        R = null;
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      },
    };
  }

  /* ═════════════════════════════ V3 · ORBIT (accord screen) ═════════════════════════════
     Real <button>s on a tilted elliptical orbit (CSS 3D: translate3d under a 1200 px perspective, computed in JS so
     depth, blur and stacking stay exact), around a luminous orb. Grid fallback with the same buttons. */
  const DROP_ICON =
    '<svg viewBox="0 0 24 24" width="SZ" height="SZ" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6c3.1 3.9 5.6 7.2 5.6 10.3a5.6 5.6 0 0 1-11.2 0c0-3.1 2.5-6.4 5.6-10.3Z"/></svg>';
  function iconMarkup(id, size) {
    const I = window.NotaIcons;
    if (I && typeof I.svg === 'function') {
      try {
        return I.svg(id || 'drop', { size: size });
      } catch {
        /* fall through */
      }
    }
    return DROP_ICON.replace(/SZ/g, String(size));
  }
  /* a NotaArt illustration when available (V4), else the NotaIcons glyph */
  function artMarkup(ids, size) {
    const A = window.NotaArt;
    if (A && typeof A.svg === 'function') {
      for (const id of ids) {
        if (id != null && A.has(id)) {
          try {
            return A.svg(id, { size: size });
          } catch {
            /* next */
          }
        }
      }
    }
    return null;
  }
  function noteVars(hex) {
    const A = window.NotaArt;
    if (A && typeof A.vars === 'function') {
      try {
        return A.vars(hex);
      } catch {
        /* fall through */
      }
    }
    return '--note:' + hexOf(parseHex(hex));
  }
  function relLum(c) {
    const f = (v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function inkFor(hex, ink) {
    if (ink) return ink;
    const L = relLum(parseHex(hex)),
      Li = relLum(INK);
    return (L + 0.05) / (Li + 0.05) >= 1.05 / (L + 0.05)
      ? '#0B1215'
      : '#FFFFFF';
  }
  const hexOf = (c) =>
    '#' +
    c
      .map((v) => ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2))
      .join('');

  function orbit(host, opts) {
    opts = opts || {};
    const dead = { destroy() {}, pick() {}, value: null, mode: 'none' };
    if (!host || typeof host.appendChild !== 'function') return dead;
    replace(host, 'orbit');
    const center = opts.center || {};
    const sats = (Array.isArray(opts.satellites) ? opts.satellites : [])
      .filter(Boolean)
      .slice(0, 8);
    const n = sats.length;
    const id = 'mo' + ++uid;
    const cc = parseHex(center.color, '#D8475C');
    const root = el('div', 'm-orbit m-stage');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', opts.label || 'Accords possibles');
    root.style.setProperty('--m-orb', css(cc));
    root.style.setProperty('--m-orb-rgb', cc.join(','));
    root.style.setProperty('--m-orb-light', css(mixRgb(cc, WHITE, 0.55)));
    root.style.setProperty('--m-orb-deep', css(mixRgb(cc, INK, 0.45)));
    root.style.setProperty('--m-orb-ink', inkFor(center.color, center.ink));
    const sky = el('div', 'm-orbit__sky');
    sky.setAttribute('aria-hidden', 'true');
    const NS = 'http://www.w3.org/2000/svg';
    const mkSvg = (cls) => {
      const s = doc.createElementNS(NS, 'svg');
      s.setAttribute('class', cls);
      s.setAttribute('aria-hidden', 'true');
      s.setAttribute('focusable', 'false');
      return s;
    };
    const backSvg = mkSvg('m-orbit__track m-orbit__track--back'),
      frontSvg = mkSvg('m-orbit__track m-orbit__track--front');
    backSvg.innerHTML =
      '<defs><linearGradient id="' +
      id +
      '-tb" gradientUnits="objectBoundingBox" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".0"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient></defs><path class="m-orbit__ring" stroke="url(#' +
      id +
      '-tb)"/>';
    frontSvg.innerHTML =
      '<defs><linearGradient id="' +
      id +
      '-tf" gradientUnits="objectBoundingBox" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#fff" stop-opacity=".34"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-bond" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="' +
      css(mixRgb(cc, WHITE, 0.3)) +
      '"/><stop class="m-orbit__bondend" offset="1" stop-color="#fff"/></linearGradient>' +
      '<filter id="' +
      id +
      '-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>' +
      '<path class="m-orbit__ring" stroke="url(#' +
      id +
      '-tf)"/>' +
      '<path class="m-orbit__bond m-orbit__bond--glow" stroke="url(#' +
      id +
      '-bond)" filter="url(#' +
      id +
      '-blur)" pathLength="1"/>' +
      '<path class="m-orbit__bond" stroke="url(#' +
      id +
      '-bond)" pathLength="1"/><circle class="m-orbit__spark" r="3.2"/>';
    const centerEl = el('div', 'm-orbit__center');
    const multi = !!opts.multi,
      sel = [];
    const mixEl = el('i', 'm-orbit__mix');
    mixEl.setAttribute('aria-hidden', 'true');
    if (multi) {
      centerEl.appendChild(mixEl);
      root.classList.add('is-multi');
    }
    const orb = el('span', 'm-orbit__orb');
    const orbArt = artMarkup(
      [center.art, center.id, center.value, center.icon],
      96,
    );
    if (orbArt) {
      orb.classList.add('has-art');
      orb.setAttribute('style', noteVars(center.color));
      root.style.setProperty('--m-orb', css(cc));
    }
    orb.innerHTML =
      '<i class="m-orbit__swirl" aria-hidden="true"></i><i class="m-orbit__gloss" aria-hidden="true"></i>' +
      (orbArt
        ? '<span class="m-orbit__orbart" aria-hidden="true">' +
          orbArt +
          '</span>'
        : '<span class="m-orbit__orbicon" aria-hidden="true">' +
          iconMarkup(center.icon, 34) +
          '</span>');
    const orbLabel = el(
      'span',
      'm-orbit__orblabel',
      center.label == null ? '' : String(center.label),
    );
    orb.appendChild(orbLabel);
    centerEl.appendChild(orb);
    const list = el('ul', 'm-orbit__list');
    const items = sats.map((s, i) => {
      const c = parseHex(s.color, '#B5D56A'),
        ink = inkFor(s.color, s.ink);
      const li = el('li', 'm-orbit__item');
      const b = el('button', 'm-orbit__sat');
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      const art = artMarkup([s.art, s.value, s.icon], 80);
      const lid = id + '-l' + i,
        kid = id + '-k' + i,
        wid = id + '-w' + i;
      const tail =
        (s.kindLabel
          ? '<span class="m-orbit__kind" id="' +
            kid +
            '">' +
            esc(s.kindLabel) +
            '</span>'
          : '') +
        (s.why
          ? '<span class="m-orbit__why" id="' +
            wid +
            '">' +
            esc(s.why) +
            '</span>'
          : '') +
        '<span class="m-orbit__check" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12" focusable="false"><path d="M3.2 8.4l3 3L12.8 4.8"/></svg></span>';
      if (art) {
        // V4: nuanced light surface + illustration; depth acts on .m-orbit__bg and .m-orbit__art only
        b.classList.add('has-art');
        b.setAttribute('style', noteVars(s.color));
        b.style.setProperty('--m-c-rgb', c.join(','));
        b.innerHTML =
          '<span class="m-orbit__bg" aria-hidden="true"></span><span class="m-orbit__art" aria-hidden="true">' +
          art +
          '</span>' +
          '<span class="m-orbit__top"><span class="m-orbit__label" id="' +
          lid +
          '">' +
          esc(s.label) +
          '</span></span>' +
          tail;
      } else {
        b.style.setProperty('--m-c', css(c));
        b.style.setProperty('--m-c-rgb', c.join(','));
        // contrast-safe light: dark ink ⇒ only lighter than the note colour; white ink ⇒ only darker
        if (relLum(parseHex(ink)) < 0.2) {
          b.style.setProperty('--m-c-a', css(mixRgb(c, WHITE, 0.16)));
          b.style.setProperty('--m-c-b', css(c));
          b.style.setProperty('--m-sheen', '.24');
          b.style.setProperty('--m-sw-bg', 'rgba(255,255,255,.34)');
        } else {
          b.style.setProperty('--m-c-a', css(c));
          b.style.setProperty('--m-c-b', css(mixRgb(c, INK, 0.2)));
          b.style.setProperty('--m-sheen', '.1');
          b.style.setProperty('--m-sw-bg', 'rgba(0,0,0,.16)');
        }
        b.style.setProperty('--m-ink', ink);
        b.style.setProperty('--m-ink-rgb', parseHex(ink).join(','));
        b.innerHTML =
          '<span class="m-orbit__bg" aria-hidden="true"></span><span class="m-orbit__top"><span class="m-orbit__swatch" aria-hidden="true">' +
          iconMarkup(s.icon, 20) +
          '</span>' +
          '<span class="m-orbit__label" id="' +
          lid +
          '">' +
          esc(s.label) +
          '</span></span>' +
          tail;
      }
      b.setAttribute('aria-labelledby', lid + (s.kindLabel ? ' ' + kid : ''));
      if (s.why) b.setAttribute('aria-describedby', wid);
      b.tabIndex = i === 0 ? 0 : -1;
      li.appendChild(b);
      list.appendChild(li);
      return {
        s: s,
        li: li,
        b: b,
        col: c,
        depthEls: b.querySelectorAll('.m-orbit__bg, .m-orbit__art'),
        sh: null,
        theta: 0,
        d: 0,
        px: 0,
        py: 0,
        w: 0,
        h: 0,
        z: 0,
        lastT: '',
        lastF: '',
        lastZ: -1,
      };
    });
    if (multi) {
      // V5: one bond per chosen note, each with its own gradient and a looping spark
      let defs = '',
        paths = '';
      items.forEach((it, i) => {
        const g = id + '-mb' + i;
        defs +=
          '<linearGradient id="' +
          g +
          '" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="' +
          css(mixRgb(cc, WHITE, 0.3)) +
          '"/><stop offset="1" stop-color="' +
          css(mixRgb(it.col, WHITE, 0.2)) +
          '"/></linearGradient>';
        paths +=
          '<g class="m-orbit__mb" data-mb="' +
          i +
          '"><path class="m-orbit__bond m-orbit__bond--glow" stroke="url(#' +
          g +
          ')" filter="url(#' +
          id +
          '-blur)" pathLength="1"/><path class="m-orbit__bond" stroke="url(#' +
          g +
          ')" pathLength="1"/><circle class="m-orbit__spark" r="3.2"/><circle class="m-orbit__spark m-orbit__spark--b" r="2.2"/><circle class="m-orbit__mbend" r="3.6"/></g>';
      });
      frontSvg.querySelector('defs').insertAdjacentHTML('beforeend', defs);
      backSvg.insertAdjacentHTML('beforeend', paths);
      items.forEach((it, i) => {
        const g = backSvg.querySelector('[data-mb="' + i + '"]');
        it.mb = {
          g: g,
          glow: g.children[0],
          core: g.children[1],
          s1: g.children[2],
          s2: g.children[3],
          end: g.children[4],
          grad: frontSvg.querySelector('#' + id + '-mb' + i),
          t0: 0,
        };
      });
    }
    [sky, backSvg, centerEl, frontSvg, list].forEach((x) =>
      root.appendChild(x),
    );
    host.appendChild(root);

    // ─ geometry
    const PERSP = 1200,
      ROLL = -0.12;
    let W = 0,
      H = 0,
      Rx = 300,
      Ry = 160,
      Rz = 150,
      cardW = 236,
      mode = '',
      alive = true,
      base = Math.PI / 2,
      vel = 0,
      target = null;
    let hover = false,
      focusIn = false,
      picked = -1,
      bond = null,
      blurTimer = 0;
    const OMEGA = (Math.PI * 2) / 84; // one turn in 84 s
    const bondEls = {
      glow: frontSvg.querySelector('.m-orbit__bond--glow'),
      core: frontSvg.querySelectorAll('.m-orbit__bond')[1],
      spark: frontSvg.querySelector('.m-orbit__spark'),
      grad: frontSvg.querySelector('#' + id + '-bond'),
      end: frontSvg.querySelector('.m-orbit__bondend'),
    };
    const rings = root.querySelectorAll('.m-orbit__ring');
    function place(it, th) {
      const x0 = Rx * Math.cos(th),
        y0 = Ry * Math.sin(th),
        d = Math.sin(th);
      const x = x0 * Math.cos(ROLL) - y0 * Math.sin(ROLL),
        y = x0 * Math.sin(ROLL) + y0 * Math.cos(ROLL);
      const z = d * Rz,
        k = PERSP / (PERSP - z),
        s = 0.86 + (0.14 * (d + 1)) / 2;
      return {
        x: x,
        y: y,
        z: z,
        d: d,
        s: s,
        px: x * k,
        py: y * k,
        k: k * s,
        ry: Math.cos(th) * 13,
      };
    }
    function ellipsePath(half) {
      // the projected orbit, split in back (upper) and front (lower) halves
      let dd = '';
      const N = 48;
      for (let i = 0; i <= N; i++) {
        const th =
          half === 'front' ? (i / N) * Math.PI : Math.PI + (i / N) * Math.PI;
        const p = place(null, th);
        dd +=
          (i ? 'L' : 'M') +
          (p.px + W / 2).toFixed(1) +
          ' ' +
          (p.py + H / 2).toFixed(1);
      }
      return dd;
    }
    function overlaps() {
      // legibility guard: no two front-ish cards may overlap at any phase of the rotation
      for (let s = 0; s < 36; s++) {
        const b0 = (s / 36) * Math.PI * 2;
        const boxes = items.map((it, i) => {
          const p = place(it, b0 + (i * 2 * Math.PI) / n);
          return {
            x: p.px,
            y: p.py,
            w: (it.w * p.k) / 2 + 6,
            h: (it.h * p.k) / 2 + 6,
            d: p.d,
          };
        });
        for (let i = 0; i < n; i++)
          for (let j = i + 1; j < n; j++) {
            const a = boxes[i],
              b = boxes[j];
            if (a.d < -0.35 || b.d < -0.35) continue;
            if (
              Math.abs(a.x - b.x) < a.w + b.w &&
              Math.abs(a.y - b.y) < a.h + b.h
            )
              return true;
          }
      }
      return false;
    }
    function layout() {
      const r = root.getBoundingClientRect();
      const wantGrid = isReduced() || r.width < 700 || n < 2;
      if (wantGrid) {
        setMode('grid');
        return;
      }
      setMode('orbit');
      W = r.width;
      for (let attempt = 0; attempt < 4; attempt++) {
        cardW = Math.round(clamp(W * 0.25, 188, 244) * (1 - attempt * 0.07));
        items.forEach((it) => {
          it.b.style.width = cardW + 'px';
        });
        let ch = 0;
        items.forEach((it) => {
          it.w = it.b.offsetWidth;
          it.h = it.b.offsetHeight;
          ch = Math.max(ch, it.h);
        });
        H = Math.max(580, Math.round(ch * 3.2 + 184));
        root.style.minHeight = H + 'px';
        H = root.getBoundingClientRect().height || H;
        Rx = Math.max(200, Math.min(W / 2 - cardW * 0.56 - 20, 440));
        Ry = Math.max(120, Math.min((H / 2 - 30 - ch * 0.62) / 1.14, 210));
        Rz = 150;
        if (!overlaps()) break;
        if (attempt === 3) {
          setMode('grid');
          return;
        }
      }
      items.forEach((it) => {
        it.li.style.marginLeft = -it.w / 2 + 'px';
        it.li.style.marginTop = -it.h / 2 + 'px';
        it.lastT = '';
      });
      [backSvg, frontSvg].forEach((s) =>
        s.setAttribute('viewBox', '0 0 ' + W.toFixed(1) + ' ' + H.toFixed(1)),
      );
      rings[0].setAttribute('d', ellipsePath('back'));
      rings[1].setAttribute('d', ellipsePath('front'));
      frame(true);
    }
    function setMode(m) {
      if (m === mode) return;
      mode = m;
      handle.mode = m;
      root.classList.toggle('is-orbit', m === 'orbit');
      root.classList.toggle('is-grid', m === 'grid');
      if (m === 'grid') {
        root.style.minHeight = '';
        items.forEach((it) => {
          it.li.style.transform = '';
          it.li.style.filter = '';
          for (const de of it.depthEls) de.style.filter = '';
          it.li.classList.remove('is-back');
          it.li.style.zIndex = '';
          it.li.style.marginLeft = '';
          it.li.style.marginTop = '';
          it.b.style.width = '';
          it.lastT = it.lastF = '';
          it.lastZ = -1;
        });
        root.classList.remove('has-bond');
        sub.pause();
      } else if (!isReduced()) sub.resume();
    }
    function frame(force) {
      if (mode !== 'orbit') return;
      for (let i = 0; i < n; i++) {
        const it = items[i],
          p = place(it, base + (i * 2 * Math.PI) / n);
        it.d = p.d;
        it.px = p.px;
        it.py = p.py;
        it.k = p.k;
        it.ry = p.ry;
        // projected position (shared 1200 px perspective, computed here so every card stays in the root stacking
        // context: back cards pass behind the orb, front cards in front) + a real CSS 3D turn of the card itself
        const tr =
          'translate(' +
          p.px.toFixed(1) +
          'px,' +
          p.py.toFixed(1) +
          'px) perspective(' +
          PERSP +
          'px) rotateY(' +
          p.ry.toFixed(2) +
          'deg) scale(' +
          p.k.toFixed(4) +
          ')';
        // depth: defocus + dim the SURFACE and the illustration only; the text layer is never filtered, and the
        // brightness floor (.84) keeps ink text ≥ 4.5:1 on the darkest stop a label can sit on
        const blur = p.d < 0 ? Math.round(-p.d * 12) / 10 : 0,
          br = 0.84 + 0.16 * smooth(-1, 0.6, p.d);
        const dimPick = !multi && picked >= 0 && picked !== i ? 0.96 : 1;
        const fl =
          (blur ? 'blur(' + blur + 'px) ' : '') +
          'brightness(' +
          (br * dimPick).toFixed(2) +
          ')';
        const z = p.d > -0.12 ? 5 : 2;
        if (force || tr !== it.lastT) {
          it.li.style.transform = tr;
          it.lastT = tr;
        }
        if (force || fl !== it.lastF) {
          for (const de of it.depthEls) de.style.filter = fl;
          it.li.classList.toggle('is-back', p.d < -0.12);
          it.lastF = fl;
        }
        if (force || z !== it.lastZ) {
          it.li.style.zIndex = String(z);
          it.lastZ = z;
        }
      }
      if (bond) drawBond();
      if (multi) drawBonds();
    }
    function drawBonds() {
      const cx0 = W / 2,
        cy0 = H / 2,
        tn = now(),
        rOrb = ((orb.offsetWidth || 160) / 2) * 0.97;
      for (let i = 0; i < n; i++) {
        const it = items[i],
          m = it.mb;
        if (!m || !m.t0) continue;
        const kx =
          (it.k || 1) *
          Math.max(0.35, Math.abs(Math.cos(((it.ry || 0) * Math.PI) / 180)));
        const hw = ((it.w || 220) * kx) / 2 + 1,
          hh = ((it.h || 120) * (it.k || 1)) / 2 + 1;
        const ccx = cx0 + it.px,
          ccy = cy0 + it.py,
          dx = cx0 - ccx,
          dy = cy0 - ccy,
          dl = Math.hypot(dx, dy) || 1;
        const sEdge = Math.min(
          dx ? hw / Math.abs(dx) : 1e9,
          dy ? hh / Math.abs(dy) : 1e9,
        );
        const ex = ccx + dx * Math.min(sEdge, 0.95),
          ey = ccy + dy * Math.min(sEdge, 0.95); // lands on the card edge
        const ox = cx0 - (dx / dl) * rOrb,
          oy = cy0 - (dy / dl) * rOrb; // leaves from the orb rim
        const mx = (ox + ex) / 2,
          my = (oy + ey) / 2,
          nx = -(ey - oy),
          ny = ex - ox,
          L = Math.hypot(nx, ny) || 1;
        const bend = Math.min(30, L * 0.12),
          cx = mx + (nx / L) * bend,
          cy = my + (ny / L) * bend;
        m.end.setAttribute('cx', ex.toFixed(1));
        m.end.setAttribute('cy', ey.toFixed(1));
        const dd =
          'M' +
          ox.toFixed(1) +
          ' ' +
          oy.toFixed(1) +
          'Q' +
          cx.toFixed(1) +
          ' ' +
          cy.toFixed(1) +
          ' ' +
          ex.toFixed(1) +
          ' ' +
          ey.toFixed(1);
        m.glow.setAttribute('d', dd);
        m.core.setAttribute('d', dd);
        m.grad.setAttribute('x1', ox);
        m.grad.setAttribute('y1', oy);
        m.grad.setAttribute('x2', ex);
        m.grad.setAttribute('y2', ey);
        const u = clamp((tn - m.t0) / 560, 0, 1),
          e = ease.inOutCubic(u),
          off = (1 - e).toFixed(4);
        m.glow.style.strokeDashoffset = off;
        m.core.style.strokeDashoffset = off;
        [
          [m.s1, 0],
          [m.s2, 0.5],
        ].forEach(([sp, ph]) => {
          // molecules travelling both ways along the bond
          const v = u < 1 ? e : ((tn - m.t0 - 560) / 1700 + ph) % 1,
            w = ph ? 1 - v : v,
            k1 = 1 - w;
          sp.setAttribute(
            'cx',
            (k1 * k1 * ox + 2 * k1 * w * cx + w * w * ex).toFixed(1),
          );
          sp.setAttribute(
            'cy',
            (k1 * k1 * oy + 2 * k1 * w * cy + w * w * ey).toFixed(1),
          );
          sp.style.opacity = String(
            u < 1 && ph ? 0 : Math.sin(Math.PI * clamp(v, 0, 1)) * 0.95,
          );
        });
      }
    }
    function paintMix() {
      const cols = sel
        .map((v) => items.find((it) => String(it.s.value) === String(v)))
        .filter(Boolean)
        .map((it) => css(it.col));
      root.classList.toggle('has-mix', cols.length > 0);
      root.style.setProperty('--m-mixn', String(cols.length));
      if (!cols.length) {
        mixEl.style.background = '';
        return;
      }
      const all = [css(cc)].concat(cols),
        step = 360 / all.length;
      mixEl.style.background =
        'conic-gradient(from 0deg, ' +
        all
          .map(
            (c, k) =>
              c +
              ' ' +
              (k * step).toFixed(1) +
              'deg ' +
              ((k + 1) * step).toFixed(1) +
              'deg',
          )
          .join(', ') +
        ')';
    }
    function drawBond() {
      const it = items[bond.i];
      if (!it) return;
      const ox = W / 2,
        oy = H / 2,
        ex = ox + it.px,
        ey = oy + it.py;
      const mx = (ox + ex) / 2,
        my = (oy + ey) / 2,
        nx = -(ey - oy),
        ny = ex - ox,
        L = Math.hypot(nx, ny) || 1;
      const cx = mx + (nx / L) * 26,
        cy = my + (ny / L) * 26;
      const dd =
        'M' +
        ox.toFixed(1) +
        ' ' +
        oy.toFixed(1) +
        'Q' +
        cx.toFixed(1) +
        ' ' +
        cy.toFixed(1) +
        ' ' +
        ex.toFixed(1) +
        ' ' +
        ey.toFixed(1);
      bondEls.glow.setAttribute('d', dd);
      bondEls.core.setAttribute('d', dd);
      bondEls.grad.setAttribute('x1', ox);
      bondEls.grad.setAttribute('y1', oy);
      bondEls.grad.setAttribute('x2', ex);
      bondEls.grad.setAttribute('y2', ey);
      const u = clamp((now() - bond.t0) / 560, 0, 1),
        e = ease.inOutCubic(u),
        k1 = 1 - e;
      const off = (1 - e).toFixed(4);
      bondEls.glow.style.strokeDashoffset = off;
      bondEls.core.style.strokeDashoffset = off;
      bondEls.spark.setAttribute(
        'cx',
        (k1 * k1 * ox + 2 * k1 * e * cx + e * e * ex).toFixed(1),
      );
      bondEls.spark.setAttribute(
        'cy',
        (k1 * k1 * oy + 2 * k1 * e * cy + e * e * ey).toFixed(1),
      );
      bondEls.spark.style.opacity = u < 1 ? String(Math.sin(Math.PI * u)) : '0';
    }
    function nearestBase(i) {
      // base angle that brings card i to the front (θ = π/2), shortest way round
      let t = Math.PI / 2 - (i * 2 * Math.PI) / n;
      while (t - base > Math.PI) t -= Math.PI * 2;
      while (t - base < -Math.PI) t += Math.PI * 2;
      return t;
    }
    const sub = Ticker.add(
      function (t, dt) {
        if (mode !== 'orbit') return;
        const s = Math.min(dt, 48) / 1000;
        if (target != null) {
          vel += ((target - base) * 30 - vel * 10.5) * s;
          base += vel * s;
          if (Math.abs(target - base) < 0.0006 && Math.abs(vel) < 0.002) {
            base = target;
            vel = 0;
            if ((multi || picked < 0) && !focusIn) target = null;
          }
        } else if (!hover && !focusIn && (multi || picked < 0)) {
          vel += (OMEGA - vel) * Math.min(1, s * 1.6);
          base += vel * s;
        } else {
          vel *= Math.exp(-s * 6);
          base += vel * s;
        }
        frame(false);
      },
      { el: root, onKill: () => destroy(), paused: true },
    );

    function toggle(value, fromUser, force) {
      const i = items.findIndex((it) => String(it.s.value) === String(value));
      if (i < 0 || !alive) return;
      const at = sel.indexOf(items[i].s.value),
        on = force != null ? !!force : at < 0;
      if (on && at < 0) sel.push(items[i].s.value);
      else if (!on && at >= 0) sel.splice(at, 1);
      const it = items[i];
      it.b.setAttribute('aria-pressed', on ? 'true' : 'false');
      it.b.classList.toggle('is-picked', on);
      if (it.mb) {
        it.mb.t0 = on ? now() : 0;
        it.mb.g.classList.toggle('is-on', on);
      }
      root.classList.toggle('has-pick', sel.length > 0);
      root.classList.toggle('has-bond', sel.length > 0);
      handle.values = sel.slice();
      handle.value = sel[0] == null ? null : sel[0];
      paintMix();
      if (mode === 'orbit' && !isReduced()) sub.resume();
      else frame(true);
      if (fromUser && typeof opts.onChange === 'function') {
        try {
          opts.onChange(sel.slice(), items[i].s.value, on);
        } catch {
          /* app callback */
        }
      }
    }
    function pick(value, fromUser) {
      if (multi) {
        toggle(value, fromUser);
        return;
      }
      const i = items.findIndex((it) => String(it.s.value) === String(value));
      if (i < 0 || !alive) return;
      picked = i;
      handle.value = items[i].s.value;
      items.forEach((it, j) => {
        it.b.setAttribute('aria-pressed', j === i ? 'true' : 'false');
        it.b.classList.toggle('is-picked', j === i);
        it.b.tabIndex = j === i ? 0 : -1;
      });
      root.classList.add('has-pick');
      if (mode === 'orbit' && !isReduced()) {
        target = nearestBase(i);
        bond = { i: i, t0: now() };
        root.classList.add('has-bond');
        bondEls.end.setAttribute(
          'stop-color',
          css(mixRgb(items[i].col, WHITE, 0.25)),
        );
        sub.resume();
      }
      if (fromUser && typeof opts.onPick === 'function') {
        try {
          opts.onPick(items[i].s.value);
        } catch {
          /* app callback */
        }
      }
    }
    function focusAt(i) {
      i = (i + n) % n;
      items.forEach((it, j) => {
        it.b.tabIndex = j === i ? 0 : -1;
      });
      items[i].b.focus({ preventScroll: true });
    }
    const onClick = (e) => {
      const b = e.target.closest && e.target.closest('.m-orbit__sat');
      if (!b) return;
      const i = items.findIndex((it) => it.b === b);
      if (i >= 0) pick(items[i].s.value, true);
    };
    const onKey = (e) => {
      const i = items.findIndex((it) => it.b === doc.activeElement);
      if (i < 0) return;
      let j = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = i + 1;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = i - 1;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = n - 1;
      if (j < 0 && e.key !== 'Home') return;
      e.preventDefault();
      focusAt(j);
    };
    const onFocusIn = (e) => {
      clearTimeout(blurTimer);
      const i = items.findIndex((it) => it.b === e.target);
      if (i < 0) return;
      focusIn = true;
      items.forEach((it, j) => {
        it.b.tabIndex = j === i ? 0 : -1;
      });
      if (mode === 'orbit' && !isReduced()) {
        target = nearestBase(i);
        sub.resume();
      }
    };
    const onFocusOut = () => {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!root.contains(doc.activeElement)) {
          focusIn = false;
          if (picked < 0) target = null;
        }
      }, 60);
    };
    const onOver = (e) => {
      if (
        e.pointerType !== 'touch' &&
        e.target.closest &&
        e.target.closest('.m-orbit__sat')
      )
        hover = true;
    };
    const onOut = (e) => {
      if (
        !e.relatedTarget ||
        !(e.relatedTarget.closest && e.relatedTarget.closest('.m-orbit__sat'))
      )
        hover = false;
    };
    list.addEventListener('click', onClick);
    list.addEventListener('keydown', onKey);
    list.addEventListener('focusin', onFocusIn);
    list.addEventListener('focusout', onFocusOut);
    list.addEventListener('pointerover', onOver);
    list.addEventListener('pointerout', onOut);
    let ro = null;
    if ('ResizeObserver' in window) {
      let lw = -1;
      ro = new ResizeObserver(() => {
        const w = Math.round(root.getBoundingClientRect().width);
        if (alive && w !== lw) {
          lw = w;
          layout();
        }
      });
      ro.observe(root);
    }
    const offReduced = onReduced(() => {
      if (alive) {
        mode = '';
        layout();
      }
    });
    const handle = {
      destroy: destroy,
      pick: (v) => pick(v, false),
      set: (v, on) => toggle(v, false, on),
      values: [],
      value: null,
      mode: '',
      _phase(a) {
        if (mode !== 'orbit') return;
        base = +a || 0;
        vel = 0;
        target = null;
        hover = true;
        frame(true);
      },
    }; // test hook: freeze at an angle
    items.forEach((it) => {
      if (it.b.classList.contains('has-art'))
        it.sh = sheen(it.b, { sweep: false, art: '.m-orbit__art', depth: 3 });
    });
    layout();
    if (multi && Array.isArray(opts.values))
      opts.values.forEach((v) => toggle(v, false, true));
    else if (opts.value != null) pick(opts.value, false);
    if (mode === 'orbit' && opts.value == null) {
      // a short, quiet entrance: the orbit spins up from a slower phase
      base = Math.PI / 2 - 0.9;
      vel = OMEGA * 6;
      frame(true);
    }
    function destroy() {
      if (!alive) return;
      alive = false;
      clearTimeout(blurTimer);
      items.forEach((it) => {
        if (it.sh) it.sh.destroy();
      });
      sub.remove();
      offReduced();
      if (ro) ro.disconnect();
      list.removeEventListener('click', onClick);
      list.removeEventListener('keydown', onKey);
      list.removeEventListener('focusin', onFocusIn);
      list.removeEventListener('focusout', onFocusOut);
      list.removeEventListener('pointerover', onOver);
      list.removeEventListener('pointerout', onOut);
      if (root.parentNode) root.parentNode.removeChild(root);
      release(host, 'orbit', handle);
    }
    claim(host, 'orbit', handle);
    return handle;
  }

  /* ═════════════════════════════ V3 · TILT ═════════════════════════════ */
  const finePointer = window.matchMedia
    ? window.matchMedia('(hover: hover) and (pointer: fine)')
    : null;
  function tilt(target, opts) {
    opts = opts || {};
    if (!target) return { destroy() {} };
    if (!target.nodeType && typeof target.length === 'number') {
      const hs = Array.prototype.map.call(target, (node) => tilt(node, opts));
      return {
        destroy() {
          hs.forEach((h) => h.destroy());
        },
      };
    }
    if (target.nodeType !== 1) return { destroy() {} };
    replace(target, 'tilt');
    const max = clamp(opts.max == null ? 6 : +opts.max || 0, 0, 12);
    let glare = null,
      posSet = false,
      alive = true,
      active = false;
    const baseT = target.style.transform || ''; // an inline transform the app set keeps working underneath
    let rx = 0,
      ry = 0,
      vx = 0,
      vy = 0,
      tx = 0,
      ty = 0,
      gx = 50,
      gy = 30;
    const allowed = (e) =>
      !(e && e.pointerType === 'touch') &&
      !isReduced() &&
      !(finePointer && !finePointer.matches);
    let ownSheen = null;
    if (
      opts.sheen === true ||
      (opts.sheen !== false &&
        target.matches &&
        target.matches('.m-flavour, .m-surface'))
    ) {
      if (!current(target, 'sheen'))
        ownSheen = sheen(
          target,
          typeof opts.sheen === 'object' ? opts.sheen : { sweep: opts.sweep },
        );
    }
    function ensureGlare() {
      if (
        glare ||
        opts.glare === false ||
        target.classList.contains('m-has-sheen')
      )
        return;
      try {
        if (getComputedStyle(target).position === 'static') {
          target.style.position = 'relative';
          posSet = true;
        }
      } catch {
        /* noop */
      }
      glare = el('span', 'm-tilt__glare');
      glare.setAttribute('aria-hidden', 'true');
      target.appendChild(glare);
    }
    function apply() {
      target.style.transform =
        (baseT ? baseT + ' ' : '') +
        'perspective(900px) rotateX(' +
        rx.toFixed(3) +
        'deg) rotateY(' +
        ry.toFixed(3) +
        'deg)';
      if (glare) {
        glare.style.setProperty('--m-gx', gx.toFixed(1) + '%');
        glare.style.setProperty('--m-gy', gy.toFixed(1) + '%');
      }
    }
    const sub = Ticker.add(
      function (t, dt) {
        const s = Math.min(dt, 40) / 1000;
        vx += ((tx - rx) * 170 - vx * 21) * s;
        vy += ((ty - ry) * 170 - vy * 21) * s;
        rx += vx * s;
        ry += vy * s;
        if (
          !active &&
          Math.abs(rx) < 0.02 &&
          Math.abs(ry) < 0.02 &&
          Math.abs(vx) < 0.05 &&
          Math.abs(vy) < 0.05
        ) {
          rx = ry = vx = vy = 0;
          target.style.transform = baseT;
          target.classList.remove('is-tilting');
          sub.pause();
          return;
        }
        apply();
      },
      { el: target, onKill: () => destroy(), paused: true },
    );
    // V5.5: a pressed card holds still, so mousedown and mouseup always land on the same control (a moving
    // card could otherwise turn a click on its button into a click on the card)
    let held = false;
    const onDown = () => {
      held = true;
      sub.pause();
    };
    const onUp = () => {
      if (!held) return;
      held = false;
      sub.resume();
    };
    const onMove = (e) => {
      if (!allowed(e) || held) return;
      const r = target.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = clamp((e.clientX - r.left) / r.width, 0, 1),
        py = clamp((e.clientY - r.top) / r.height, 0, 1);
      tx = (0.5 - py) * 2 * max;
      ty = (px - 0.5) * 2 * max;
      gx = px * 100;
      gy = py * 100;
      if (!active) {
        active = true;
        ensureGlare();
        target.classList.add('is-tilting');
      }
      sub.resume();
    };
    const onLeave = () => {
      if (!active) return;
      active = false;
      tx = ty = 0;
      target.classList.remove('is-tilting');
      sub.resume();
    };
    target.classList.add('m-tilt');
    target.addEventListener('pointermove', onMove, { passive: true });
    target.addEventListener('pointerleave', onLeave, { passive: true });
    target.addEventListener('pointercancel', onLeave, { passive: true });
    target.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    const offReduced = onReduced((rd) => {
      if (rd && alive) {
        active = false;
        rx = ry = vx = vy = tx = ty = 0;
        target.style.transform = baseT;
        target.classList.remove('is-tilting');
        sub.pause();
      }
    });
    function destroy() {
      if (!alive) return;
      alive = false;
      sub.remove();
      offReduced();
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerleave', onLeave);
      target.removeEventListener('pointercancel', onLeave);
      target.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      target.style.transform = baseT;
      target.classList.remove('m-tilt', 'is-tilting');
      if (glare && glare.parentNode) glare.parentNode.removeChild(glare);
      if (ownSheen) ownSheen.destroy();
      if (posSet) target.style.position = '';
      release(target, 'tilt', handle);
    }
    const handle = { destroy: destroy };
    claim(target, 'tilt', handle);
    return handle;
  }

  /* ═════════════════════════════ V4 · SHEEN (dynamic reflection on flavour surfaces) ═════════════════════════════
     A light band and a soft spot that follow the pointer, a parallax that moves the illustration a few px the other way,
     one slow sweep when the card first appears, a springy return. Compositor-only writes (transform, opacity,
     translate), nothing per frame while idle. Pointer effects are off on touch / coarse pointers and with reduced
     motion; the sweep is off with reduced motion. */
  let sheenIO = null;
  const sheenSeen = new WeakMap(); // element → callback when it first becomes visible
  function sheenObserve(node, fn) {
    if (!('IntersectionObserver' in window)) {
      setTimeout(fn, 0);
      return () => {};
    }
    if (!sheenIO)
      sheenIO = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const cb = sheenSeen.get(e.target);
            sheenSeen.delete(e.target);
            sheenIO.unobserve(e.target);
            if (cb) cb();
          }
        },
        { threshold: 0.35 },
      );
    sheenSeen.set(node, fn);
    sheenIO.observe(node);
    return () => {
      sheenSeen.delete(node);
      if (sheenIO) sheenIO.unobserve(node);
    };
  }
  function sheen(target, opts) {
    opts = opts || {};
    if (!target) return { destroy() {} };
    if (!target.nodeType && typeof target.length === 'number') {
      const step = opts.stagger == null ? 70 : +opts.stagger || 0;
      const hs = Array.prototype.map.call(target, (node, i) =>
        sheen(
          node,
          Object.assign({}, opts, {
            delay: (opts.delay || 0) + Math.min(i * step, 700),
          }),
        ),
      );
      return {
        destroy() {
          hs.forEach((h) => h.destroy());
        },
      };
    }
    if (target.nodeType !== 1) return { destroy() {} };
    replace(target, 'sheen');
    const k = clamp(opts.strength == null ? 1 : +opts.strength || 0, 0, 2);
    const depthPx = opts.depth == null ? 4 : clamp(+opts.depth || 0, 0, 12);
    let posSet = false,
      alive = true;
    try {
      if (getComputedStyle(target).position === 'static') {
        target.style.position = 'relative';
        posSet = true;
      }
    } catch {
      /* detached */
    }
    const layer = el('span', 'm-sheen');
    layer.setAttribute('aria-hidden', 'true');
    const band = el('i', 'm-sheen__band'),
      spot = el('i', 'm-sheen__spot');
    layer.appendChild(band);
    layer.appendChild(spot);
    target.appendChild(layer);
    target.classList.add('m-has-sheen');
    const art = target.querySelector(
      opts.art ||
        '.m-flavour__art, .m-surface__art, .m-orbit__art, [data-sheen-depth]',
    );
    if (art) art.classList.add('m-sheen-depth');
    let W = 0,
      H = 0,
      act = 0,
      actV = 0,
      actT = 0,
      px = 0.5,
      py = 0.35,
      vx = 0,
      vy = 0,
      tx = 0.5,
      ty = 0.35,
      sweep = null,
      lastArt = '';
    const allowed = (e) =>
      !(e && e.pointerType === 'touch') &&
      !isReduced() &&
      !(finePointer && !finePointer.matches);
    function size() {
      const r = target.getBoundingClientRect();
      W = r.width;
      H = r.height;
      const d = Math.max(W, H) * 1.35;
      spot.style.width = spot.style.height = d.toFixed(0) + 'px';
    }
    function apply() {
      // band: its centre follows the pointer across (a little ahead of it, like a reflection), or the sweep
      let bx = px,
        bo = act * 0.85;
      if (sweep) {
        const u = clamp((now() - sweep.t0) / 1500, 0, 1),
          e = ease.inOutSine(u);
        bx = lerp(-0.45, 1.45, e);
        bo = Math.max(bo, Math.sin(Math.PI * u) * 0.9);
        if (u >= 1) sweep = null;
      }
      const bw = W * 0.7;
      band.style.transform =
        'translate3d(' + (bx * W - bw / 2).toFixed(1) + 'px,0,0) skewX(-18deg)';
      band.style.opacity = (bo * k).toFixed(3);
      const d = Math.max(W, H) * 1.35;
      spot.style.transform =
        'translate3d(' +
        (px * W - d / 2).toFixed(1) +
        'px,' +
        (py * H - d / 2).toFixed(1) +
        'px,0)';
      spot.style.opacity = (act * 0.9 * k).toFixed(3);
      if (art) {
        const a = act * depthPx,
          tr =
            (-(px - 0.5) * 2 * a).toFixed(2) +
            'px ' +
            (-(py - 0.5) * 2 * a).toFixed(2) +
            'px';
        if (tr !== lastArt) {
          art.style.translate = tr;
          lastArt = tr;
        }
      }
    }
    const sub = Ticker.add(
      function (t, dt) {
        const s = Math.min(dt, 40) / 1000;
        vx += ((tx - px) * 150 - vx * 19) * s;
        vy += ((ty - py) * 150 - vy * 19) * s;
        px += vx * s;
        py += vy * s;
        actV += ((actT - act) * 120 - actV * 17) * s;
        act = clamp(act + actV * s, 0, 1.2);
        apply();
        if (!sweep && actT === 0 && act < 0.004 && Math.abs(actV) < 0.01) {
          act = 0;
          actV = 0;
          band.style.opacity = '0';
          spot.style.opacity = '0';
          if (art && lastArt !== '') {
            art.style.translate = '';
            lastArt = '';
          }
          sub.pause();
        }
      },
      { el: target, onKill: () => destroy(), paused: true },
    );
    const onEnter = (e) => {
      if (!allowed(e)) return;
      size();
    };
    const onMove = (e) => {
      if (!allowed(e)) return;
      if (!W) size();
      const r = target.getBoundingClientRect();
      if (!r.width) return;
      tx = clamp((e.clientX - r.left) / r.width, 0, 1);
      ty = clamp((e.clientY - r.top) / r.height, 0, 1);
      if (actT === 0) {
        px = tx;
        py = ty;
      }
      actT = 1;
      sub.resume();
    };
    const onLeave = () => {
      if (actT === 0) return;
      actT = 0;
      tx = 0.5;
      ty = 0.4;
      sub.resume();
    };
    target.addEventListener('pointerenter', onEnter, { passive: true });
    target.addEventListener('pointermove', onMove, { passive: true });
    target.addEventListener('pointerleave', onLeave, { passive: true });
    target.addEventListener('pointercancel', onLeave, { passive: true });
    let sweepTimer = 0,
      unobserve = null;
    if (opts.sweep !== false && !isReduced()) {
      unobserve = sheenObserve(target, () => {
        if (!alive) return;
        sweepTimer = setTimeout(
          () => {
            if (!alive || isReduced()) return;
            size();
            sweep = { t0: now() };
            sub.resume();
          },
          (opts.delay || 0) + 120,
        );
      });
    }
    const offReduced = onReduced((rd) => {
      if (rd && alive) {
        sweep = null;
        actT = 0;
        act = 0;
        actV = 0;
        band.style.opacity = '0';
        spot.style.opacity = '0';
        if (art) {
          art.style.translate = '';
          lastArt = '';
        }
        sub.pause();
      }
    });
    function destroy() {
      if (!alive) return;
      alive = false;
      clearTimeout(sweepTimer);
      if (unobserve) unobserve();
      sub.remove();
      offReduced();
      target.removeEventListener('pointerenter', onEnter);
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerleave', onLeave);
      target.removeEventListener('pointercancel', onLeave);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      target.classList.remove('m-has-sheen');
      if (art) {
        art.style.translate = '';
        art.classList.remove('m-sheen-depth');
      }
      if (posSet) target.style.position = '';
      release(target, 'sheen', handle);
    }
    const handle = {
      destroy: destroy,
      sweep() {
        if (!alive || isReduced()) return;
        size();
        sweep = { t0: now() };
        sub.resume();
      },
    };
    claim(target, 'sheen', handle);
    return handle;
  }

  /* ═════════════════════════════ V3 · 3D DROPLET BURST (celebrate confirmed + color) ═════════════════════════════ */
  function burst3D(g, CW, CH, dpr, color, dark) {
    const base = parseHex(color);
    const tones = [
      base,
      mixRgb(base, WHITE, 0.32),
      mixRgb(base, INK, 0.22),
      base,
      LIME,
      mixRgb(base, WHITE, 0.55),
    ];
    const spr = tones.map((c) => {
      const s = doc.createElement('canvas');
      s.width = s.height = 64;
      const x = s.getContext('2d');
      const gl = x.createRadialGradient(32, 32, 8, 32, 32, 32);
      gl.addColorStop(0, 'rgba(' + c.join(',') + ',.38)');
      gl.addColorStop(1, 'rgba(' + c.join(',') + ',0)');
      x.fillStyle = gl;
      x.fillRect(0, 0, 64, 64);
      const R0 = 13,
        b = x.createRadialGradient(
          32 - R0 * 0.36,
          32 - R0 * 0.42,
          1,
          32,
          32,
          R0,
        );
      b.addColorStop(0, css(mixRgb(c, WHITE, 0.7)));
      b.addColorStop(0.42, css(c));
      b.addColorStop(1, css(mixRgb(c, INK, 0.36)));
      x.fillStyle = b;
      x.beginPath();
      x.arc(32, 32, R0, 0, 6.2832);
      x.fill();
      x.fillStyle = 'rgba(255,255,255,.9)';
      x.beginPath();
      x.ellipse(
        32 - R0 * 0.34,
        32 - R0 * 0.42,
        R0 * 0.22,
        R0 * 0.14,
        -0.6,
        0,
        6.2832,
      );
      x.fill();
      return s;
    });
    const r = rng(0xd20b),
      N = 30,
      parts = []; // V4: 42 → 30 droplets
    for (let i = 0; i < N; i++) {
      const th = r() * 6.2832,
        u = r() * 1.7 - 0.7,
        rad = Math.sqrt(1 - Math.min(1, u * u));
      const dx = Math.cos(th) * rad,
        dy = Math.sin(th) * rad * 0.9 - 0.25,
        dz = u;
      const sp = 230 + r() * 260;
      parts.push({
        x: dx * 30,
        y: dy * 30,
        z: dz * 30,
        vx: dx * sp,
        vy: dy * sp - 60,
        vz: dz * sp * 0.9,
        s: 2.6 + r() * 3.6,
        life: 0.75 + r() * 0.4,
        age: 0,
        t: i % tones.length,
      });
    }
    const OX = CW / 2,
      OY = CH / 2,
      PERS = 420;
    let ringAge = 0;
    return function (dt) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, CW, CH);
      ringAge += dt;
      const re = clamp(ringAge / 0.7, 0, 1);
      if (re < 1) {
        g.save();
        g.translate(OX, OY + 6);
        g.rotate(-0.14);
        g.strokeStyle =
          'rgba(' + base.join(',') + ',' + (0.32 * (1 - re)).toFixed(3) + ')';
        g.lineWidth = 1.6 * (1 - re) + 0.5;
        g.beginPath();
        g.ellipse(
          0,
          0,
          40 + 120 * ease.outCubic(re),
          (40 + 120 * ease.outCubic(re)) * 0.3,
          0,
          0,
          6.2832,
        );
        g.stroke();
        g.restore();
      }
      let live = 0;
      for (const p of parts) {
        p.age += dt;
        if (p.age >= p.life) continue;
        live++;
        const drag = Math.exp(-1.9 * dt);
        p.vx *= drag;
        p.vy = p.vy * drag + 520 * dt;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
      parts
        .slice()
        .sort((a, b) => a.z - b.z)
        .forEach((p) => {
          if (p.age >= p.life) return;
          const k = PERS / Math.max(60, PERS - p.z),
            u = p.age / p.life;
          const near = clamp((p.z - 90) / 140, 0, 1); // close to the lens: bigger, softer
          const size = p.s * k * 2 * (1 + near * 0.6) * 2.5;
          g.globalAlpha =
            (1 - u * u * u) * (1 - near * 0.55) * (dark ? 1 : 0.95);
          g.drawImage(
            spr[p.t],
            OX + p.x * k - size / 2,
            OY + p.y * k - size / 2,
            size,
            size,
          );
        });
      g.globalAlpha = 1;
      return live > 0 || re < 1;
    };
  }

  /* ═════════════════════════════ V4 · SCENT — « from the flask to the nose » ═════════════════════════════
     Scene 480 × 240 (SVG viewBox and particle space). A small Erlenmeyer flask (same glass language as the tubes)
     uncorks; a fine plume of aroma particles in the flavour colour rises and drifts along a curve with curl-noise,
     a few of them joined by faint constellation filaments, toward a single-line profile that inhales: the plume is
     drawn into the nostril, a soft light runs along the profile, then a calm end state with a faint lingering trail.
     Particles: raw WebGL 1 (one draw call, maths in the vertex shader) with a 2D-canvas twin running the same maths.
     Light background: normal (premultiplied) blending; light notes are deepened into a « pigment » that reads on white. */
  const SCN = {
    W: 480,
    H: 240,
    P: [
      [112, 90],
      [126, 14],
      [262, 18],
      [311, 127],
    ],
    nose: [311, 127],
    I0: 2.3,
    END: 3.5,
    STOP: 5.2,
    F: 520,
  };
  const SCENT_VS = [
    'attribute vec4 aA;attribute vec4 aB;attribute vec2 aC;',
    'uniform float uT,uScale,uDpr,uI0,uYaw;uniform vec2 uP0,uP1,uP2,uP3,uNose;uniform vec3 uC0,uC1,uC2;',
    'varying vec4 vCol;varying float vBok;',
    'vec2 bez(float p){float q=1.0-p;return q*q*q*uP0+3.0*q*q*p*uP1+3.0*q*p*p*uP2+p*p*p*uP3;}',
    'vec2 der(float p){float q=1.0-p;return 3.0*q*q*(uP1-uP0)+6.0*q*p*(uP2-uP1)+3.0*p*p*(uP3-uP2);}',
    'void main(){',
    ' float kind=aA.w;float age=uT-aA.y;bool bok=kind>1.5&&kind<2.5;bool lin=kind>2.5;',
    ' float p=bok?aA.x:aA.x*(1.0-exp(-max(age,0.0)*aA.z));',
    ' vec2 c=bez(p);vec2 tg=normalize(der(p)+vec2(0.0001,0.0));vec2 n=vec2(-tg.y,tg.x);',
    ' float spread=3.0+24.0*sin(3.14159*p)*(0.55+0.45*p);',
    ' vec2 off=n*aB.x*spread;float z=bok?aB.y*150.0:aB.y*spread*1.2;',
    ' float A=3.0+9.0*sin(3.14159*p);float tt=uT*0.55+aB.z;vec2 q=(c+off)*0.021;',
    ' float c3=cos(q.x*0.8-q.y*1.1+tt*1.3);',
    ' off+=vec2(-1.3*sin(q.x+tt)*sin(q.y*1.3-tt*0.7)+0.55*c3,-(cos(q.x+tt)*cos(q.y*1.3-tt*0.7)+0.4*c3))*A;',
    ' float alpha=smoothstep(0.0,0.35,age);float size=aB.w;',
    ' if(!lin&&!bok){float i0=uI0+(1.0-p)*0.35+aC.y;float pull=clamp((uT-i0)/0.75,0.0,1.0);float pe=pull*pull*pull;',
    '  vec2 w=mix(c+off,uNose+vec2(aB.x*1.5,aB.y*1.2),pe);off=w-c;z=mix(z,0.0,pe);alpha*=1.0-smoothstep(0.7,1.0,pull);size*=1.0-0.6*pull;}',
    ' if(lin)alpha*=mix(1.0,0.42,smoothstep(uI0,uI0+1.2,uT));',
    ' if(bok)alpha*=smoothstep(0.9,1.8,uT)*(1.0-0.9*smoothstep(uI0,uI0+0.9,uT))*0.26;',
    ' if(age<0.0)alpha=0.0;',
    ' float cy=cos(uYaw),sy=sin(uYaw);float ox=off.x*cy+z*sy;float zz=z*cy-off.x*sy;float k=520.0/(520.0-zz);',
    ' vec2 scr=vec2(240.0,120.0)+(c+vec2(ox,off.y)-vec2(240.0,120.0))*k;',
    ' float dof=clamp(abs(zz)/70.0,0.0,1.0);size*=k*(1.0+dof*1.4);alpha*=1.0-dof*0.5;',
    ' gl_Position=vec4(scr.x/240.0-1.0,1.0-scr.y/120.0,0.0,1.0);',
    ' gl_PointSize=alpha>0.003?max(size*uScale*uDpr,0.0):0.0;',
    ' vec3 col=aC.x<0.5?uC0:(aC.x<1.5?uC1:uC2);vCol=vec4(col,alpha);vBok=bok?1.0:0.0;}',
  ].join('\n');
  const SCENT_FS = [
    'precision mediump float;varying vec4 vCol;varying float vBok;',
    'void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;',
    ' float a=vBok>0.5?smoothstep(1.0,0.7,d)*0.6+smoothstep(0.8,0.0,d)*0.12:smoothstep(1.0,0.42,d)*0.38+smoothstep(0.5,0.0,d)*0.62;',
    ' a*=vCol.a;gl_FragColor=vec4(vCol.rgb*a,a);}',
  ].join('\n');
  /* CPU twin of SCENT_VS: used by the 2D fallback for every particle and by both renderers for the filament nodes */
  function scentBez(p, out) {
    const q = 1 - p,
      P = SCN.P,
      a = q * q * q,
      b = 3 * q * q * p,
      c = 3 * q * p * p,
      d = p * p * p;
    out[0] = a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0];
    out[1] = a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1];
  }
  function scentDer(p, out) {
    const q = 1 - p,
      P = SCN.P;
    out[0] =
      3 * q * q * (P[1][0] - P[0][0]) +
      6 * q * p * (P[2][0] - P[1][0]) +
      3 * p * p * (P[3][0] - P[2][0]);
    out[1] =
      3 * q * q * (P[1][1] - P[0][1]) +
      6 * q * p * (P[2][1] - P[1][1]) +
      3 * p * p * (P[3][1] - P[2][1]);
  }
  const _c = [0, 0],
    _d = [0, 0];
  function scentParticle(D, i, t, yaw, out) {
    // out: [x, y, size, alpha]
    const o = i * 10,
      s0 = D[o],
      e = D[o + 1],
      v = D[o + 2],
      kind = D[o + 3],
      bx = D[o + 4],
      bz = D[o + 5],
      ph = D[o + 6],
      sz = D[o + 7],
      dl = D[o + 9];
    const age = t - e,
      bok = kind > 1.5 && kind < 2.5,
      lin = kind > 2.5;
    const p = bok ? s0 : s0 * (1 - Math.exp(-Math.max(age, 0) * v));
    scentBez(p, _c);
    scentDer(p, _d);
    const l = Math.hypot(_d[0] + 1e-4, _d[1]) || 1,
      tx = (_d[0] + 1e-4) / l,
      ty = _d[1] / l,
      nx = -ty,
      ny = tx;
    const spread = 3 + 24 * Math.sin(Math.PI * p) * (0.55 + 0.45 * p);
    let ofx = nx * bx * spread,
      ofy = ny * bx * spread,
      z = bok ? bz * 150 : bz * spread * 1.2;
    const A = 3 + 9 * Math.sin(Math.PI * p),
      tt = t * 0.55 + ph,
      qx = (_c[0] + ofx) * 0.021,
      qy = (_c[1] + ofy) * 0.021,
      c3 = Math.cos(qx * 0.8 - qy * 1.1 + tt * 1.3);
    ofx +=
      (-1.3 * Math.sin(qx + tt) * Math.sin(qy * 1.3 - tt * 0.7) + 0.55 * c3) *
      A;
    ofy += -(Math.cos(qx + tt) * Math.cos(qy * 1.3 - tt * 0.7) + 0.4 * c3) * A;
    let alpha = smooth(0, 0.35, age),
      size = sz;
    if (!lin && !bok) {
      const i0 = SCN.I0 + (1 - p) * 0.35 + dl,
        pull = clamp((t - i0) / 0.75, 0, 1),
        pe = pull * pull * pull;
      const wx = lerp(_c[0] + ofx, SCN.nose[0] + bx * 1.5, pe),
        wy = lerp(_c[1] + ofy, SCN.nose[1] + bz * 1.2, pe);
      ofx = wx - _c[0];
      ofy = wy - _c[1];
      z = lerp(z, 0, pe);
      alpha *= 1 - smooth(0.7, 1, pull);
      size *= 1 - 0.6 * pull;
    }
    if (lin) alpha *= lerp(1, 0.42, smooth(SCN.I0, SCN.I0 + 1.2, t));
    if (bok)
      alpha *=
        smooth(0.9, 1.8, t) *
        (1 - 0.9 * smooth(SCN.I0, SCN.I0 + 0.9, t)) *
        0.26;
    if (age < 0) alpha = 0;
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      ox = ofx * cy + z * sy,
      zz = z * cy - ofx * sy,
      k = SCN.F / (SCN.F - zz);
    out[0] = 240 + (_c[0] + ox - 240) * k;
    out[1] = 120 + (_c[1] + ofy - 120) * k;
    const dof = clamp(Math.abs(zz) / 70, 0, 1);
    out[2] = size * k * (1 + dof * 1.4);
    out[3] = alpha * (1 - dof * 0.5);
    out[4] = p;
    return out;
  }
  /* particle table: s, e, v, kind, ox, oz, phase, size, tone, inhale-delay  (10 floats). Order: bokeh first. */
  function scentData(N, seed) {
    const r = rng(seed),
      D = new Float32Array(N * 10);
    const gauss = () => {
      let u = 0;
      while (u === 0) u = r();
      return clamp(
        Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * r()),
        -2.2,
        2.2,
      );
    };
    const NB = 7,
      NN = 18;
    for (let i = 0; i < N; i++) {
      const o = i * 10;
      let kind = 0;
      if (i < NB) kind = 2;
      else if (i < NB + NN) kind = (i - NB) % 3 === 1 ? 4 : 1;
      else if (r() < 0.08) kind = 3;
      const lin = kind === 3 || kind === 4;
      D[o] =
        kind === 2
          ? 0.2 + r() * 0.7
          : lin
            ? 0.06 + r() * 0.8
            : kind === 1
              ? 0.25 + r() * 0.75
              : 0.03 + 0.97 * Math.sqrt(r());
      D[o + 1] = 0.72 + Math.pow(r(), 1.3) * (lin ? 1.0 : 1.35);
      D[o + 2] = 0.85 + r() * 0.8;
      D[o + 3] = kind;
      D[o + 4] = kind === 2 ? (r() - 0.5) * 3 : gauss() * 0.6;
      D[o + 5] =
        kind === 2 ? (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.5) : gauss() * 0.6;
      D[o + 6] = r() * 6.2832;
      D[o + 7] =
        kind === 2
          ? 6 + r() * 7
          : kind === 1 || kind === 4
            ? 2.5 + r() * 0.8
            : lin
              ? 1.3 + r() * 0.9
              : 1.05 + r() * 1.45;
      const tr = r();
      D[o + 8] = kind === 2 ? 1 : tr < 0.55 ? 0 : tr < 0.85 ? 1 : 2;
      D[o + 9] = r() * 0.18;
    }
    return D;
  }
  /* a colour that reads on white: light notes are deepened along their own hue (power curve), dark ones kept */
  function pigment(hex) {
    let c = parseHex(hex).map((v) => v / 255),
      n = 1;
    const lumOf = (x) => relLum(x.map((v) => v * 255));
    while (lumOf(c.map((v) => Math.pow(v, n))) > 0.3 && n < 9) n += 0.5;
    c = c.map((v) => Math.pow(v, n) * 255);
    if (relLum(c) < 0.03) c = mixRgb(c, WHITE, 0.18);
    return c.map(Math.round);
  }
  // single continuous line: throat → chin → lips → nose → brow → forehead → crown → back of the head → nape
  const PROFILE =
    'M368 240C366 220 362 200 358 188C350 184 338 184 331 180C322 176 318 170 320 164C321 160 324 158 323 156C318 154 316 151 318 149C320 147 321 146 320 145' +
    'C316 143 315 140 318 137C320 135 322 133 321 131C317 131 310 130 306 127C302 124 304 120 308 116C316 108 324 100 327 94C328 90 326 86 327 82' +
    'C328 70 330 58 338 48C350 34 384 30 410 40C438 52 452 80 452 112C452 140 440 160 436 176C432 192 434 214 438 240';
  function scentSVG(id, col) {
    const u = (k) => 'url(#' + id + '-' + k + ')';
    const light = css(mixRgb(col, WHITE, 0.4)),
      dark = css(mixRgb(col, INK, 0.38)),
      surf = css(mixRgb(col, WHITE, 0.6)),
      pig = css(
        pigment(
          css(col).replace(/rgb\((\d+),(\d+),(\d+)\)/, (m, a, b, c) =>
            hexOf([+a, +b, +c]),
          ),
        ),
      );
    const back =
      '<svg class="m-scent__svg" viewBox="0 0 480 240" aria-hidden="true" focusable="false"><defs>' +
      '<radialGradient id="' +
      id +
      '-gr" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#0B1215" stop-opacity=".16"/><stop offset=".6" stop-color="#0B1215" stop-opacity=".06"/><stop offset="1" stop-color="#0B1215" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' +
      id +
      '-glass" x1="0" x2="1"><stop offset="0" stop-color="#0B1215" stop-opacity=".07"/><stop offset=".18" stop-color="#FFFFFF" stop-opacity=".5"/><stop offset=".55" stop-color="#FFFFFF" stop-opacity=".15"/><stop offset=".86" stop-color="#0B1215" stop-opacity=".04"/><stop offset="1" stop-color="#0B1215" stop-opacity=".1"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-liq" gradientUnits="userSpaceOnUse" x1="0" y1="166" x2="0" y2="212"><stop offset="0" stop-color="' +
      light +
      '"/><stop offset=".45" stop-color="' +
      css(col) +
      '"/><stop offset="1" stop-color="' +
      dark +
      '"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-shade" gradientUnits="userSpaceOnUse" x1="70" y1="0" x2="154" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".3" stop-color="#000" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".18"/><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-cap" x1="0" x2="1"><stop offset="0" stop-color="#C4CC3C"/><stop offset=".3" stop-color="#EEF38A"/><stop offset=".58" stop-color="#E2E86A"/><stop offset=".88" stop-color="#B8C030"/><stop offset="1" stop-color="#8A9214"/></linearGradient>' +
      '<linearGradient id="' +
      id +
      '-fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".72" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<mask id="' +
      id +
      '-m" maskUnits="userSpaceOnUse" x="280" y="0" width="200" height="240"><rect x="280" y="0" width="200" height="240" fill="' +
      u('fade') +
      '"/></mask>' +
      '<clipPath id="' +
      id +
      '-in"><path d="M104.6 98V135.5L76.2 199.4Q73.4 210.4 83 210.4H141Q150.6 210.4 147.8 199.4L119.4 135.5V98Z"/></clipPath>' +
      '<filter id="' +
      id +
      '-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter>' +
      '</defs>' +
      '<ellipse cx="116" cy="212.5" rx="52" ry="5" fill="' +
      u('gr') +
      '"/>' +
      '<ellipse class="m-scent__corkshadow" cx="58" cy="212.5" rx="16" ry="2.6" fill="' +
      u('gr') +
      '"/>' +
      '<g class="m-scent__flask">' +
      '<path d="M103 96V134L74 200Q70 212 82 212H142Q154 212 150 200L121 134V96Z" fill="' +
      u('glass') +
      '"/>' +
      '<g clip-path="' +
      u('in') +
      '"><path data-liq fill="' +
      u('liq') +
      '"/><path data-shade fill="' +
      u('shade') +
      '"/><path data-surf fill="' +
      surf +
      '" fill-opacity=".92"/>' +
      '<path data-edge fill="none" stroke="#fff" stroke-opacity=".75" stroke-width=".8" stroke-linecap="round"/><g data-bub></g></g>' +
      '<path d="M103 96V134L74 200Q70 212 82 212H142Q154 212 150 200L121 134V96" fill="none" stroke="#0B1215" stroke-opacity=".34" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M105.4 99V135.6L77 199.6Q74.6 209.6 83.4 209.6" fill="none" stroke="#0B1215" stroke-opacity=".1" stroke-width=".8"/>' +
      '<path d="M108 102V136L83 194" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M141 196L127 165" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.3" stroke-linecap="round"/>' +
      '<rect x="99.5" y="91" width="25" height="6.5" rx="3.2" fill="#fff" fill-opacity=".7" stroke="#0B1215" stroke-opacity=".32" stroke-width="1"/>' +
      '<path d="M102.5 92.8h8" stroke="#fff" stroke-width="1" stroke-linecap="round"/>' +
      '<path d="M98 212H152" stroke="#0B1215" stroke-opacity=".08" stroke-width="1"/>' +
      '</g>' +
      '<g class="m-scent__cork"><path d="M104.4 79h15.2l-1.3 17.5h-12.6Z" fill="#9A9F2A" opacity=".9"/><path d="M104.6 88.6h14.8" stroke="#000" stroke-opacity=".14" stroke-width=".8"/>' +
      '<path d="M104 70.5h16a3.5 3.5 0 0 1 3.5 3.5v6.2h-23v-6.2a3.5 3.5 0 0 1 3.5-3.5Z" fill="' +
      u('cap') +
      '"/><path d="M104.5 73.2h7.5" stroke="#fff" stroke-opacity=".8" stroke-width="1.2" stroke-linecap="round"/></g>' +
      '<g class="m-scent__head" mask="' +
      u('m') +
      '">' +
      '<path class="m-scent__glow" d="' +
      PROFILE +
      '" pathLength="1" fill="none" stroke="' +
      pig +
      '" stroke-width="4" stroke-linecap="round" filter="' +
      u('blur') +
      '" stroke-dasharray="0 1" opacity="0"/>' +
      '<path class="m-scent__line" d="' +
      PROFILE +
      '" pathLength="1" fill="none" stroke="#0B1215" stroke-opacity=".74" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="m-scent__light" d="' +
      PROFILE +
      '" pathLength="1" fill="none" stroke="' +
      pig +
      '" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="0 1" opacity="0"/>' +
      '<path class="m-scent__eye" d="M333.5 101.5Q338.5 105.2 344.5 102.2" fill="none" stroke="#0B1215" stroke-opacity=".7" stroke-width="1.3" stroke-linecap="round"/>' +
      '</g></svg>';
    const front =
      '<svg class="m-scent__over" viewBox="0 0 480 240" aria-hidden="true" focusable="false"><defs>' +
      '<radialGradient id="' +
      id +
      '-ng" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="' +
      pig +
      '" stop-opacity=".42"/><stop offset=".5" stop-color="' +
      pig +
      '" stop-opacity=".12"/><stop offset="1" stop-color="' +
      pig +
      '" stop-opacity="0"/></radialGradient></defs>' +
      '<circle class="m-scent__nose" cx="' +
      SCN.nose[0] +
      '" cy="' +
      SCN.nose[1] +
      '" r="20" fill="' +
      u('ng') +
      '" opacity="0"/>' +
      '<g class="m-scent__fil" stroke="' +
      pig +
      '" stroke-width=".9" stroke-linecap="round"></g></svg>';
    return { back: back, front: front, pig: pig };
  }
  function scentGL(canvas, D, N, cols) {
    const gl = glContext(canvas, {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return null;
    const kit = glKit(gl);
    let P, buf;
    try {
      P = kit.program(SCENT_VS, SCENT_FS);
      const inter = new Float32Array(N * 10);
      inter.set(D.subarray(0, N * 10));
      buf = kit.buffer(inter);
    } catch {
      kit.release(canvas, null);
      return null;
    }
    const R = { kind: 'webgl' };
    R.render = function (t, yaw, scale, dpr) {
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(P.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const st = 40;
      gl.enableVertexAttribArray(P.a.aA);
      gl.vertexAttribPointer(P.a.aA, 4, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(P.a.aB);
      gl.vertexAttribPointer(P.a.aB, 4, gl.FLOAT, false, st, 16);
      gl.enableVertexAttribArray(P.a.aC);
      gl.vertexAttribPointer(P.a.aC, 2, gl.FLOAT, false, st, 32);
      gl.uniform1f(P.u.uT, t);
      gl.uniform1f(P.u.uScale, scale);
      gl.uniform1f(P.u.uDpr, dpr);
      gl.uniform1f(P.u.uI0, SCN.I0);
      gl.uniform1f(P.u.uYaw, yaw);
      gl.uniform2fv(P.u.uP0, SCN.P[0]);
      gl.uniform2fv(P.u.uP1, SCN.P[1]);
      gl.uniform2fv(P.u.uP2, SCN.P[2]);
      gl.uniform2fv(P.u.uP3, SCN.P[3]);
      gl.uniform2fv(P.u.uNose, SCN.nose);
      gl.uniform3fv(P.u.uC0, cols[0]);
      gl.uniform3fv(P.u.uC1, cols[1]);
      gl.uniform3fv(P.u.uC2, cols[2]);
      gl.drawArrays(gl.POINTS, 0, N);
      gl.disableVertexAttribArray(P.a.aA);
      gl.disableVertexAttribArray(P.a.aB);
      gl.disableVertexAttribArray(P.a.aC);
    };
    R.destroy = function (onLost) {
      kit.release(canvas, onLost);
    };
    return R;
  }
  function scent2D(canvas, D, N, cols) {
    let g = null;
    try {
      g = canvas.getContext('2d');
    } catch {
      g = null;
    }
    if (!g) return null;
    const spr = cols.map((c, i) => {
      const s = doc.createElement('canvas');
      s.width = s.height = 32;
      const x = s.getContext('2d');
      const rgb = c.map((v) => Math.round(v * 255)).join(','),
        gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      if (i === 1) {
        gr.addColorStop(0, 'rgba(' + rgb + ',.7)');
        gr.addColorStop(0.7, 'rgba(' + rgb + ',.55)');
        gr.addColorStop(1, 'rgba(' + rgb + ',0)');
      } else {
        gr.addColorStop(0, 'rgba(' + rgb + ',1)');
        gr.addColorStop(0.25, 'rgba(' + rgb + ',.9)');
        gr.addColorStop(0.55, 'rgba(' + rgb + ',.35)');
        gr.addColorStop(1, 'rgba(' + rgb + ',0)');
      }
      x.fillStyle = gr;
      x.fillRect(0, 0, 32, 32);
      return s;
    });
    const out = [0, 0, 0, 0];
    return {
      kind: '2d',
      render(t, yaw, scale, dpr) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, canvas.width, canvas.height);
        const k = scale * dpr;
        for (let i = 0; i < N; i++) {
          scentParticle(D, i, t, yaw, out);
          if (out[3] < 0.004) continue;
          const sz = Math.max(1.2, out[2] * k * 1.25),
            tone = D[i * 10 + 8] | 0;
          g.globalAlpha = Math.min(1, out[3] * 0.85);
          g.drawImage(
            spr[tone],
            out[0] * k - sz / 2,
            out[1] * k - sz / 2,
            sz,
            sz,
          );
        }
        g.globalAlpha = 1;
      },
      destroy() {},
    };
  }
  function scent(host, opts) {
    opts = opts || {};
    let resolveDone;
    const done = new Promise((r) => {
      resolveDone = r;
    });
    const dead = { done: Promise.resolve(), destroy() {} };
    if (!host || typeof host.appendChild !== 'function') return dead;
    replace(host, 'scent');
    let colorHex = opts.color;
    if (
      !colorHex &&
      opts.noteId &&
      window.NotaEngine &&
      Array.isArray(window.NotaEngine.NOTES)
    ) {
      const n = window.NotaEngine.NOTES.find((x) => x.id === opts.noteId);
      if (n) colorHex = n.color;
    }
    const col = parseHex(colorHex, '#D8394F');
    const id = 'msc' + ++uid;
    const label =
      opts.label != null ? String(opts.label) : 'Demande d’échantillon envoyée';
    const root = el('div', 'm-scent');
    const svgs = scentSVG(id, col);
    root.innerHTML =
      svgs.back +
      '<canvas class="m-scent__fx" aria-hidden="true"></canvas>' +
      svgs.front;
    const live = el('span', 'ui-sr');
    live.setAttribute('aria-live', 'polite');
    root.appendChild(live);
    host.appendChild(root);
    const pig = pigment(hexOf(col)).map((v) => v / 255);
    const cols = [
      pig,
      mix3(pig, [1, 1, 1], 0.45),
      mix3(pig, [INK[0] / 255, INK[1] / 255, INK[2] / 255], 0.25),
    ];
    const q = (sel) => root.querySelector(sel);
    const cork = q('.m-scent__cork'),
      corkSh = q('.m-scent__corkshadow'),
      line = q('.m-scent__line'),
      glow = q('.m-scent__glow'),
      light = q('.m-scent__light'),
      head = q('.m-scent__head'),
      eye = q('.m-scent__eye'),
      noseG = q('.m-scent__nose'),
      fil = q('.m-scent__fil'),
      flask = q('.m-scent__flask');
    const liq = q('[data-liq]'),
      shade = q('[data-shade]'),
      surf = q('[data-surf]'),
      edge = q('[data-edge]'),
      bubG = q('[data-bub]');
    let canvas = q('.m-scent__fx'),
      R = null,
      alive = true,
      t = 0,
      W = 0,
      H = 0,
      dpr = 1,
      resolved = false,
      ro = null,
      noseAt = 0.2;
    try {
      // where the nostril sits along the single line (fraction of its length)
      const L = line.getTotalLength();
      let best = 1e9;
      for (let k = 0; k <= 160; k++) {
        const pt = line.getPointAtLength((k / 160) * L),
          d = Math.hypot(pt.x - SCN.nose[0], pt.y - SCN.nose[1]);
        if (d < best) {
          best = d;
          noseAt = k / 160;
        }
      }
    } catch {
      /* not rendered */
    }
    const reduced = isReduced();
    const small = (host.getBoundingClientRect().width || 480) < 360;
    const N = opts.renderer === '2d' ? 360 : 1100;
    const D = scentData(N, 0x5ce7);
    // filament nodes (kinds 1 and 4) and a stable topology: each node to its next two along the plume
    const nodes = [];
    for (let i = 0; i < N; i++) {
      const k = D[i * 10 + 3];
      if (k === 1 || k === 4) nodes.push(i);
    }
    nodes.sort((a, b) => D[a * 10] - D[b * 10]);
    const pairs = [];
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j <= Math.min(i + 2, nodes.length - 1); j++)
        pairs.push([nodes[i], nodes[j]]);
    const NS = 'http://www.w3.org/2000/svg';
    const lines = pairs.map(() => {
      const l = doc.createElementNS(NS, 'line');
      l.setAttribute('stroke-opacity', '0');
      fil.appendChild(l);
      return l;
    });
    const pa = [0, 0, 0, 0, 0],
      pb = [0, 0, 0, 0, 0];
    // liquid in the flask (same construction as the tubes: lens surface, meniscus, cylinder shade, bubbles)
    const XS = [];
    for (let x = 74; x <= 150; x += 3) XS.push(x);
    const bub = [];
    for (let i = 0; i < 5; i++) {
      const c = doc.createElementNS(NS, 'circle');
      c.setAttribute('fill', '#fff');
      c.setAttribute('fill-opacity', '.3');
      c.setAttribute('stroke', '#fff');
      c.setAttribute('stroke-opacity', '.8');
      c.setAttribute('stroke-width', '.5');
      bubG.appendChild(c);
      bub.push({
        n: c,
        x: 96 + i * 8,
        y: 200 - i * 6,
        r: 0.9 + (i % 3) * 0.5,
        v: 9 + i * 3,
      });
    }
    let slosh = 0,
      sloshV = 0;
    function drawLiquid(still) {
      const base = 170,
        hw = (y) => 9.4 + ((y - 134) / 66) * 28.4; // cone half-width at y
      const half = hw(base),
        A = still ? 0 : 1.1;
      let front = '',
        back = '';
      XS.forEach((x, i) => {
        const u = clamp((x - 112) / half, -1, 1),
          lens = 2.6 * Math.sqrt(1 - u * u * 0.97),
          men = 1.2 * Math.pow(Math.abs(u), 4);
        const w =
            A *
            (0.6 * Math.sin(x * 0.19 + t * 2.1) +
              0.3 * Math.sin(x * 0.37 - t * 2.9)) *
            (0.4 + slosh),
          tl = slosh * 0.05 * (x - 112) * Math.sin(t * 5);
        const yf = base + lens + w + tl - men,
          yb = base - lens + w * 0.7 + tl - men;
        front += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + yf.toFixed(2);
        back = 'L' + x.toFixed(1) + ' ' + yb.toFixed(2) + back;
      });
      const backD = back.replace(/^L/, 'M');
      // body = back edge, then down around the bottom
      const bodyD =
        XS.map(
          (x, i) =>
            (i ? 'L' : 'M') +
            x.toFixed(1) +
            ' ' +
            (
              base -
              2.6 *
                Math.sqrt(
                  1 - Math.pow(clamp((x - 112) / half, -1, 1), 2) * 0.97,
                )
            ).toFixed(2),
        ).join('') + 'L152 214L72 214Z';
      liq.setAttribute('d', bodyD);
      shade.setAttribute('d', bodyD);
      surf.setAttribute('d', front + backD.replace(/^M/, 'L') + 'Z');
      edge.setAttribute('d', front);
      bub.forEach((b) => {
        b.n.setAttribute('cx', b.x.toFixed(1));
        b.n.setAttribute('cy', b.y.toFixed(1));
        b.n.setAttribute('r', b.r.toFixed(2));
        b.n.setAttribute(
          'opacity',
          (
            clamp((206 - b.y) / 8, 0, 1) * clamp((b.y - base - 4) / 8, 0, 1)
          ).toFixed(2),
        );
      });
    }
    function measure() {
      const r = root.getBoundingClientRect();
      if (r.width < 2) return false;
      dpr = dprOf();
      W = r.width;
      H = r.height;
      const cw = Math.round(W * dpr),
        ch = Math.round(H * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      return true;
    }
    function mount(force2D) {
      if (R) {
        const old = R;
        R = null;
        old.destroy(onLost);
      }
      const c = el('canvas', 'm-scent__fx');
      c.setAttribute('aria-hidden', 'true');
      canvas.parentNode.replaceChild(c, canvas);
      canvas = c;
      measure();
      if (!force2D && opts.renderer !== '2d' && !reduced) {
        R = scentGL(canvas, D, N, cols);
        if (R) canvas.addEventListener('webglcontextlost', onLost, false);
      }
      if (!R) {
        const c2 = el('canvas', 'm-scent__fx');
        c2.setAttribute('aria-hidden', 'true');
        canvas.parentNode.replaceChild(c2, canvas);
        canvas = c2;
        measure();
        R = scent2D(
          canvas,
          D,
          small || opts.renderer === '2d' || reduced ? Math.min(N, 360) : N,
          cols,
        );
      }
      root.dataset.renderer = R ? R.kind : 'none';
      handle.renderer = root.dataset.renderer;
    }
    function onLost(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (alive) {
        mount(true);
        render();
      }
    }
    const yawAt = (tt) => 0.26 * Math.sin(tt * 0.5 + 0.4);
    function corkAt(tt) {
      // lift, arc down to the table on its side, tiny settle
      const lift = ease.outCubic(clamp((tt - 0.5) / 0.3, 0, 1)),
        fall = clamp((tt - 0.8) / 0.48, 0, 1),
        fe = fall * fall;
      const bounce =
        tt > 1.28
          ? Math.sin(clamp((tt - 1.28) / 0.22, 0, 1) * Math.PI) * 2.2
          : 0;
      const dx = lerp(0, -54, ease.inOutSine(fall)),
        dy = -20 * lift * (1 - fall) + lerp(0, 116.5, fe) - bounce;
      const a = -12 * lift * (1 - fall) + lerp(0, -90, ease.outCubic(fall));
      return { dx: dx, dy: dy, a: a, sh: fall };
    }
    function render() {
      if (!W && !measure()) return;
      const scale = W / SCN.W;
      // profile: draws in, then the light runs along it during the inhale
      const drawIn = reduced ? 1 : ease.inOutCubic(clamp(t / 1.15, 0, 1));
      line.style.strokeDasharray = drawIn.toFixed(4) + ' 1';
      eye.style.opacity = reduced ? '1' : smooth(0.7, 1.1, t).toFixed(3);
      const gl0 = SCN.I0 + 0.4,
        gu = clamp((t - gl0) / 1.15, 0, 1),
        on = Math.sin(Math.PI * Math.pow(gu, 0.7));
      const pos = noseAt + ease.inOutSine(gu) * 0.4,
        segL = 0.11;
      glow.style.strokeDasharray = segL + ' 1';
      glow.style.strokeDashoffset = (-(pos - segL / 2)).toFixed(4);
      glow.style.opacity = (on * 0.4).toFixed(3);
      light.style.strokeDasharray = segL * 0.6 + ' 1';
      light.style.strokeDashoffset = (-(pos - segL * 0.3)).toFixed(4);
      light.style.opacity = (on * 0.85).toFixed(3);
      const inh =
        smooth(SCN.I0, SCN.I0 + 0.75, t) *
        (1 - smooth(SCN.I0 + 1.0, SCN.I0 + 1.9, t) * 0.6);
      head.setAttribute(
        'transform',
        'rotate(' + (-2.4 * inh).toFixed(3) + ' 400 220)',
      );
      noseG.style.opacity = (
        smooth(SCN.I0 + 0.1, SCN.I0 + 0.6, t) *
        (1 - smooth(SCN.I0 + 0.9, SCN.I0 + 1.8, t) * 0.75)
      ).toFixed(3);
      // flask + cork
      flask.style.opacity = reduced ? '1' : smooth(0, 0.45, t).toFixed(3);
      const ck = reduced ? { dx: -54, dy: 116.5, a: -90, sh: 1 } : corkAt(t);
      cork.setAttribute(
        'transform',
        'translate(' +
          ck.dx.toFixed(2) +
          ' ' +
          ck.dy.toFixed(2) +
          ') rotate(' +
          ck.a.toFixed(2) +
          ' 112 83)',
      );
      cork.style.opacity = reduced ? '1' : smooth(0, 0.45, t).toFixed(3);
      corkSh.style.opacity = (ck.sh * ck.sh).toFixed(3);
      drawLiquid(reduced);
      // particles
      const yaw = reduced ? 0.1 : yawAt(t);
      if (R) {
        try {
          R.render(t, yaw, scale, dpr);
        } catch {
          /* lost mid-frame */
        }
      }
      // constellation filaments
      const phase =
        smooth(1.05, 1.7, t) * (1 - smooth(SCN.I0 + 0.15, SCN.I0 + 0.8, t));
      for (let i = 0; i < pairs.length; i++) {
        const a = pairs[i][0],
          b = pairs[i][1];
        const lingerPair = D[a * 10 + 3] === 4 && D[b * 10 + 3] === 4;
        const ph = Math.max(
          phase,
          lingerPair ? smooth(1.05, 1.7, t) * 0.55 : 0,
        );
        if (ph < 0.01) {
          if (lines[i]._o !== 0) {
            lines[i].setAttribute('stroke-opacity', '0');
            lines[i]._o = 0;
          }
          continue;
        }
        scentParticle(D, a, t, yaw, pa);
        scentParticle(D, b, t, yaw, pb);
        const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
        const al =
          ph *
          Math.min(1, Math.min(pa[3], pb[3]) * 1.4) *
          clamp(1 - d / 90, 0, 1) *
          smooth(6, 14, d) *
          smooth(0.12, 0.3, Math.min(pa[4], pb[4])) *
          0.62;
        lines[i].setAttribute('x1', pa[0].toFixed(1));
        lines[i].setAttribute('y1', pa[1].toFixed(1));
        lines[i].setAttribute('x2', pb[0].toFixed(1));
        lines[i].setAttribute('y2', pb[1].toFixed(1));
        lines[i].setAttribute('stroke-opacity', al.toFixed(3));
        lines[i]._o = al;
      }
    }
    const sub = Ticker.add(
      function (tm, dt) {
        if (!alive) return;
        const s = Math.min(dt, 50) / 1000;
        t += s;
        if (t > 0.5 && t < 1.4) {
          sloshV += (0.9 - slosh) * 6 * s;
        }
        sloshV += (-slosh * 14 - sloshV * 3.2) * s;
        slosh = clamp(slosh + sloshV * s, 0, 1.2);
        for (const b of bub) {
          b.y -= b.v * s;
          if (b.y < 174) {
            b.y = 204 + (b.x % 5);
            b.x = 92 + ((b.x * 7.3) % 40);
          }
        }
        render();
        if (!resolved && t >= SCN.END) finish();
        if (t >= SCN.STOP) {
          sub.pause();
        } // calm end state: the last frame stays
      },
      { el: root, gate: false, onKill: () => destroy(), paused: true },
    );
    function finish() {
      if (resolved) return;
      resolved = true;
      resolveDone();
    }
    const handle = { done: done, destroy: destroy, renderer: 'none' };
    claim(host, 'scent', handle);
    mount(false);
    if (label)
      setTimeout(() => {
        if (alive) live.textContent = label;
      }, 60);
    if (reduced || opts.instant) {
      t = SCN.STOP;
      render();
      setTimeout(finish, 40);
    } else {
      root.classList.add('is-run');
      render();
      sub.resume();
      setTimeout(
        () => {
          if (alive) finish();
        },
        SCN.END * 1000 + 400,
      );
    }
    if ('ResizeObserver' in window) {
      let lw = -1;
      ro = new ResizeObserver(() => {
        const w = Math.round(root.getBoundingClientRect().width);
        if (alive && w !== lw) {
          lw = w;
          W = 0;
          measure();
          render();
        }
      });
      ro.observe(root);
    }
    function destroy() {
      if (!alive) return;
      alive = false;
      sub.remove();
      if (ro) ro.disconnect();
      if (R) {
        R.destroy(onLost);
        R = null;
      }
      if (root.parentNode) root.parentNode.removeChild(root);
      finish();
      release(host, 'scent', handle);
    }
    return handle;
  }

  /* ═════════════════════════════ public API ═════════════════════════════ */
  const api = {
    version: '4.0.0',
    aurora: aurora,
    waveform: waveform,
    typeInto: typeInto,
    gauge: gauge,
    countUp: countUp,
    flyChip: flyChip,
    lab: lab,
    tubes: tubes,
    celebrate: celebrate,
    reveal: reveal,
    transition: transition,
    timeline: timeline,
    aromaField: aromaField,
    orbit: orbit,
    tilt: tilt,
    sheen: sheen,
    scent: scent,
    _debug: Ticker.stats,
  };
  Object.defineProperty(api, 'webgl', {
    enumerable: true,
    get: webglAvailable,
  });
  Object.defineProperty(api, 'reduced', {
    enumerable: true,
    get: isReduced,
    set: function (v) {
      forcedReduced = v == null ? null : !!v;
      reducedChanged();
    },
  });
  window.NotaMotion = api;
})();
