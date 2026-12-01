/* src/art.js */
/*!
 * Nota V4 — flavour illustrations  →  window.NotaArt
 * Semi-realistic minimal vector renders, one per note (NotaEngine.NOTES) and per family. One studio for the whole set:
 * a single key light from the top-left (≈ 10 o'clock, 40° high), a soft fill from the right, a reflected bounce on the
 * lower edges, one crisp specular per glossy volume, and a soft contact shadow that falls to the bottom-right.
 * Pigment logic: highlights desaturate toward warm white, shadows saturate (multiply), deep shadows never reach black.
 * Every drawing lives in a 100 × 100 box with the subject inside 6–94 and the ground line at y ≈ 89.
 * Gradients are userSpaceOnUse (never rotated) so the light stays the same on every object, whatever its angle.
 *
 *   NotaArt.svg(id, { size?: 72, title?, className?, color? }) → '<svg …>…</svg>'   unknown id ⇒ neutral drop
 *                                                                (tinted with `color` when given)
 *   NotaArt.has(id) → boolean      NotaArt.ids() → [canonical ids]      NotaArt.family(familyId) → svg of the family
 *   NotaArt.resolve(id) → canonical id or null    NotaArt.vars(hex) → 'style' string for .m-flavour / .m-surface
 *   Each call gets its own id prefix, so any number of the same illustration can share a page.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  /* ───────────── numbers, colour ───────────── */
  const f = (n) => (Math.round(n * 10) / 10).toString();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function rgb(h) {
    let s = String(h || '').replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9a-f]{6}$/i.test(s)) return [200, 190, 170];
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }
  const hex = (c) =>
    '#' +
    c
      .map((v) => ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2))
      .join('');
  const mix = (a, b, t) => {
    const A = rgb(a),
      B = rgb(b);
    return hex(A.map((v, i) => v + (B[i] - v) * t));
  };
  const mul = (a, b) => {
    const A = rgb(a),
      B = rgb(b);
    return hex(A.map((v, i) => (v * B[i]) / 255));
  };
  const WARM = '#FFF8EE';
  /* 5-stop pigment ramp from one base: [highlight, light, base, shade, deep] */
  function ramp(base, o) {
    o = o || {};
    const sh = mix(base, mul(base, base), o.sat == null ? 0.62 : o.sat);
    return [
      mix(base, WARM, o.hl == null ? 0.62 : o.hl),
      mix(base, WARM, o.lt == null ? 0.26 : o.lt),
      base,
      sh,
      mix(mul(sh, base), '#140A0C', o.dk == null ? 0.3 : o.dk),
    ];
  }
  function lum(h) {
    const c = rgb(h).map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  const contrast = (a, b) => {
    const x = lum(a),
      y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  /* deterministic random (mulberry32) */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ───────────── geometry ───────────── */
  const rad = (d) => (d * Math.PI) / 180;
  function rot(p, deg, cx, cy) {
    const r = rad(deg),
      c = Math.cos(r),
      s = Math.sin(r),
      x = p[0] - cx,
      y = p[1] - cy;
    return [cx + x * c - y * s, cy + x * s + y * c];
  }
  /* transforms absolute path data (M L C Q Z) point by point */
  function tp(d, fn) {
    return d.replace(/([MLCQZ])([^MLCQZ]*)/g, (all, cmd, args) => {
      if (cmd === 'Z') return 'Z';
      const n = (args.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number),
        out = [];
      for (let i = 0; i + 1 < n.length; i += 2) {
        const q = fn([n[i], n[i + 1]]);
        out.push(f(q[0]) + ' ' + f(q[1]));
      }
      return cmd + out.join(' ');
    });
  }
  const rotD = (d, deg, cx, cy) => tp(d, (p) => rot(p, deg, cx, cy));
  const moveD = (d, dx, dy, s, ox, oy) =>
    tp(d, (p) => [
      (ox || 0) + (p[0] - (ox || 0)) * (s || 1) + dx,
      (oy || 0) + (p[1] - (oy || 0)) * (s || 1) + dy,
    ]);
  /* smooth closed curve through points (quadratic segments through midpoints) */
  function smoothClosed(pts) {
    const n = pts.length,
      mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]),
      d = 'M' + f(m[0]) + ' ' + f(m[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i],
        q = mid(p, pts[(i + 1) % n]);
      d += 'Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f(q[0]) + ' ' + f(q[1]);
    }
    return d + 'Z';
  }
  function smoothOpen(pts) {
    let d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i],
        q = [(p[0] + pts[i + 1][0]) / 2, (p[1] + pts[i + 1][1]) / 2];
      d += 'Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f(q[0]) + ' ' + f(q[1]);
    }
    const l = pts[pts.length - 1];
    return d + 'L' + f(l[0]) + ' ' + f(l[1]);
  }
  const poly = (pts) =>
    'M' + pts.map((p) => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  function ellipseD(cx, cy, rx, ry, deg) {
    const k = 0.5523,
      pts = [
        [cx + rx, cy],
        [cx + rx, cy + ry * k],
        [cx + rx * k, cy + ry],
        [cx, cy + ry],
        [cx - rx * k, cy + ry],
        [cx - rx, cy + ry * k],
        [cx - rx, cy],
        [cx - rx, cy - ry * k],
        [cx - rx * k, cy - ry],
        [cx, cy - ry],
        [cx + rx * k, cy - ry],
        [cx + rx, cy - ry * k],
        [cx + rx, cy],
      ];
    const P = deg ? pts.map((p) => rot(p, deg, cx, cy)) : pts,
      s = (p) => f(p[0]) + ' ' + f(p[1]);
    return (
      'M' +
      s(P[0]) +
      'C' +
      s(P[1]) +
      ' ' +
      s(P[2]) +
      ' ' +
      s(P[3]) +
      'C' +
      s(P[4]) +
      ' ' +
      s(P[5]) +
      ' ' +
      s(P[6]) +
      'C' +
      s(P[7]) +
      ' ' +
      s(P[8]) +
      ' ' +
      s(P[9]) +
      'C' +
      s(P[10]) +
      ' ' +
      s(P[11]) +
      ' ' +
      s(P[12]) +
      'Z'
    );
  }

  /* ───────────── the drawing context (one per illustration template) ───────────── */
  const PFX = '⁣'; // invisible separator: replaced by a unique prefix per instance
  function Ctx() {
    let n = 0;
    const defs = [];
    const stops = (s) =>
      s
        .map(
          (x) =>
            '<stop offset="' +
            x[0] +
            '" stop-color="' +
            x[1] +
            '"' +
            (x[2] != null && x[2] !== 1 ? ' stop-opacity="' + x[2] + '"' : '') +
            '/>',
        )
        .join('');
    const nid = () => PFX + (n++).toString(36);
    return {
      defs: defs,
      lin(x1, y1, x2, y2, s, bbox) {
        const id = nid();
        defs.push(
          '<linearGradient id="' +
            id +
            '"' +
            (bbox ? '' : ' gradientUnits="userSpaceOnUse"') +
            ' x1="' +
            f(x1) +
            '" y1="' +
            f(y1) +
            '" x2="' +
            f(x2) +
            '" y2="' +
            f(y2) +
            '">' +
            stops(s) +
            '</linearGradient>',
        );
        return 'url(#' + id + ')';
      },
      rad(cx, cy, r, fx, fy, s, bbox) {
        const id = nid();
        defs.push(
          '<radialGradient id="' +
            id +
            '"' +
            (bbox ? '' : ' gradientUnits="userSpaceOnUse"') +
            ' cx="' +
            f(cx) +
            '" cy="' +
            f(cy) +
            '" r="' +
            f(r) +
            '"' +
            (fx != null ? ' fx="' + f(fx) + '" fy="' + f(fy) + '"' : '') +
            '>' +
            stops(s) +
            '</radialGradient>',
        );
        return 'url(#' + id + ')';
      },
      clip(inner) {
        const id = nid();
        defs.push('<clipPath id="' + id + '">' + inner + '</clipPath>');
        return 'url(#' + id + ')';
      },
    };
  }
  const path = (d, fill, extra) =>
    '<path d="' +
    d +
    '" fill="' +
    fill +
    '"' +
    (extra ? ' ' + extra : '') +
    '/>';
  const line = (d, stroke, w, extra) =>
    '<path d="' +
    d +
    '" fill="none" stroke="' +
    stroke +
    '" stroke-width="' +
    f(w) +
    '" stroke-linecap="round" stroke-linejoin="round"' +
    (extra ? ' ' + extra : '') +
    '/>';
  const circ = (cx, cy, r, fill, extra) =>
    '<circle cx="' +
    f(cx) +
    '" cy="' +
    f(cy) +
    '" r="' +
    f(r) +
    '" fill="' +
    fill +
    '"' +
    (extra ? ' ' + extra : '') +
    '/>';
  const ell = (cx, cy, rx, ry, fill, deg, extra) =>
    '<ellipse cx="' +
    f(cx) +
    '" cy="' +
    f(cy) +
    '" rx="' +
    f(rx) +
    '" ry="' +
    f(ry) +
    '" fill="' +
    fill +
    '"' +
    (deg
      ? ' transform="rotate(' + f(deg) + ' ' + f(cx) + ' ' + f(cy) + ')"'
      : '') +
    (extra ? ' ' + extra : '') +
    '/>';

  /* ───────────── studio primitives ───────────── */
  const SHADOW = '#2B1B14';
  /* soft contact shadow: a wide penumbra and a tight occlusion core, offset to the bottom-right (key light top-left) */
  function shadow(c, cx, cy, rx, ry, a) {
    a = a == null ? 1 : a;
    return (
      ell(
        cx + rx * 0.08,
        cy,
        rx * 1.12,
        ry * 1.5,
        c.rad(
          0.5,
          0.5,
          0.5,
          null,
          null,
          [
            [0, SHADOW, 0.2 * a],
            [0.6, SHADOW, 0.08 * a],
            [1, SHADOW, 0],
          ],
          true,
        ),
      ) +
      ell(
        cx,
        cy - ry * 0.1,
        rx * 0.72,
        ry * 0.62,
        c.rad(
          0.5,
          0.5,
          0.5,
          null,
          null,
          [
            [0, SHADOW, 0.34 * a],
            [1, SHADOW, 0],
          ],
          true,
        ),
      )
    );
  }
  /* body shading for a volume centred (cx, cy) of radius r, lit from the top-left */
  function vol(c, cx, cy, r, p, o) {
    o = o || {};
    const k = o.k == null ? 1 : o.k;
    return c.rad(
      cx - r * 0.1 * k,
      cy - r * 0.12 * k,
      r * (o.spread || 1.16),
      cx - r * 0.42 * k,
      cy - r * 0.46 * k,
      [
        [0, p[0]],
        [o.s1 || 0.2, p[1]],
        [o.s2 || 0.52, p[2]],
        [o.s3 || 0.84, p[3]],
        [1, p[4]],
      ],
    );
  }
  /* reflected bounce light on the lower edge */
  function bounce(c, d, y0, y1, col, a) {
    return path(
      d,
      c.lin(0, y0, 0, y1, [
        [0, col, 0],
        [0.68, col, 0],
        [1, col, a == null ? 0.32 : a],
      ]),
    );
  }
  /* specular: soft lobe + optional crisp core */
  function spec(c, cx, cy, rx, ry, deg, a, crisp) {
    let s = ell(
      cx,
      cy,
      rx,
      ry,
      c.rad(
        0.5,
        0.5,
        0.5,
        null,
        null,
        [
          [0, '#FFFFFF', a == null ? 0.7 : a],
          [0.55, '#FFFFFF', (a == null ? 0.7 : a) * 0.32],
          [1, '#FFFFFF', 0],
        ],
        true,
      ),
      deg,
    );
    if (crisp)
      s += ell(
        cx - rx * 0.12,
        cy - ry * 0.12,
        rx * 0.36,
        ry * 0.36,
        '#FFFFFF',
        deg,
        'opacity="' + crisp + '"',
      );
    return s;
  }
  /* glossy rim: a thin cool light inside the shadow edge (sky reflection) */
  function rim(c, d, x0, y0, x1, y1, col, a, w) {
    return line(
      d,
      c.lin(x0, y0, x1, y1, [
        [0, col, 0],
        [0.62, col, 0],
        [1, col, a == null ? 0.5 : a],
      ]),
      w || 1.4,
    );
  }
  /* scattered dots inside a test function (pores, lenticels, freckles) */
  function speckle(R, n, box, inside, draw) {
    let s = '',
      tries = 0,
      k = 0;
    while (k < n && tries < n * 12) {
      tries++;
      const x = box[0] + R() * (box[2] - box[0]),
        y = box[1] + R() * (box[3] - box[1]);
      if (!inside(x, y)) continue;
      s += draw(x, y, R, k++);
    }
    return s;
  }
  const inEll = (cx, cy, rx, ry, deg) => (x, y) => {
    const p = deg ? rot([x, y], -deg, cx, cy) : [x, y],
      u = (p[0] - cx) / rx,
      v = (p[1] - cy) / ry;
    return u * u + v * v < 1;
  };

  /* ───────────── leaves ─────────────
     A leaf from base (x0, y0) to tip (x1, y1), max half-width w, optional bend (perpendicular, in units of length) and
     serration. The two halves are shaded separately (the one facing the light is lighter) so the leaf folds on its
     midrib; veins are lighter, recessed lines. */
  function leaf(c, x0, y0, x1, y1, w, p, o) {
    o = o || {};
    const n = o.n || 26,
      bend = o.bend || 0,
      serr = o.serr || 0,
      teeth = o.teeth || 9,
      shape = o.shape || 0.9,
      base = o.base == null ? 0.78 : o.base;
    const L = Math.hypot(x1 - x0, y1 - y0),
      ux = (x1 - x0) / L,
      uy = (y1 - y0) / L,
      nx = -uy,
      ny = ux;
    const mid = (t) => {
      const b = bend * L * 4 * t * (1 - t);
      return [x0 + ux * L * t + nx * b, y0 + uy * L * t + ny * b];
    };
    const half = (t) => {
      const s = Math.sin(Math.PI * Math.pow(t, base));
      return w * Math.pow(Math.max(0, s), shape);
    };
    const left = [],
      right = [],
      rib = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        m = mid(t);
      rib.push(m);
      let hw = half(t);
      if (serr && t > 0.08 && t < 0.97) {
        const ph = (t * teeth) % 1;
        hw *= 1 - serr * (ph < 0.7 ? ph / 0.7 : (1 - ph) / 0.3) * 0.5;
      }
      left.push([m[0] + nx * hw, m[1] + ny * hw]);
      right.push([m[0] - nx * hw, m[1] - ny * hw]);
    }
    // which side faces the key light (top-left)? nL points from the midrib to the lit half
    const lightSideLeft = nx * -0.6 + ny * -0.8 > 0;
    const pa = p,
      lightP = lightSideLeft ? left : right,
      darkP = lightSideLeft ? right : left;
    const lx = lightSideLeft ? nx : -nx,
      ly = lightSideLeft ? ny : -ny;
    const halfD = (side) =>
      serr ? poly(side.concat(rib.slice().reverse())) : smoothHalf(side, rib);
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    const gA = c.lin(cx + lx * w, cy + ly * w, cx, cy, [
      [0, pa[1]],
      [0.6, pa[2]],
      [1, pa[2]],
    ]);
    const gB = c.lin(cx, cy, cx - lx * w, cy - ly * w, [
      [0, pa[3]],
      [1, pa[4]],
    ]);
    let s = path(halfD(lightP), gA) + path(halfD(darkP), gB);
    // tip-to-base light falloff (the base sits deeper in the plant)
    s += path(
      serr
        ? poly(left.concat(right.slice().reverse()))
        : smoothClosed(left.concat(right.slice().reverse())),
      c.lin(x1, y1, x0, y0, [
        [0, '#FFFFFF', 0.12],
        [0.5, '#FFFFFF', 0],
        [1, pa[4], 0.25],
      ]),
    );
    if (o.veins !== false) {
      const vc = o.vein || pa[0],
        va = o.veinA == null ? 0.5 : o.veinA;
      s += line(
        smoothOpen(rib.slice(0, n - 1)),
        vc,
        o.ribW || 0.9,
        'opacity="' + va + '"',
      );
      const nv = o.nv || 5;
      for (let k = 1; k <= nv; k++) {
        const t = 0.1 + (k / (nv + 1)) * 0.78,
          m = mid(t),
          hw = half(t) * 0.86,
          fwd = 0.22 * w;
        [1, -1].forEach((sd) => {
          const e = [
            m[0] + nx * hw * sd + ux * fwd,
            m[1] + ny * hw * sd + uy * fwd,
          ];
          const q = [
            m[0] + nx * hw * 0.5 * sd + ux * fwd * 0.2,
            m[1] + ny * hw * 0.5 * sd + uy * fwd * 0.2,
          ];
          s += line(
            'M' +
              f(m[0]) +
              ' ' +
              f(m[1]) +
              'Q' +
              f(q[0]) +
              ' ' +
              f(q[1]) +
              ' ' +
              f(e[0]) +
              ' ' +
              f(e[1]),
            vc,
            o.veinW || 0.5,
            'opacity="' + va * 0.7 + '"',
          );
        });
      }
    }
    if (o.gloss)
      s += path(
        halfD(lightP),
        c.lin(cx + lx * w, cy + ly * w, cx, cy, [
          [0, '#FFFFFF', 0],
          [0.5, '#FFFFFF', o.gloss],
          [1, '#FFFFFF', 0],
        ]),
      );
    return s;
  }
  function smoothHalf(side, rib) {
    // smooth outer edge + straight-ish midrib back
    let d = smoothOpen(side);
    for (let i = rib.length - 1; i >= 0; i -= 2)
      d += 'L' + f(rib[i][0]) + ' ' + f(rib[i][1]);
    return d + 'L' + f(rib[0][0]) + ' ' + f(rib[0][1]) + 'Z';
  }

  /* a glossy sphere-ish berry */
  function berry(c, cx, cy, r, p, o) {
    o = o || {};
    const d = o.d || ellipseD(cx, cy, r * (o.sx || 1), r * (o.sy || 1));
    let s = path(d, vol(c, cx, cy, r, p, o.vol));
    s += bounce(
      c,
      d,
      cy - r,
      cy + r,
      o.bounce || p[1],
      o.bounceA == null ? 0.28 : o.bounceA,
    );
    if (o.rim)
      s += rim(
        c,
        ellipseD(cx, cy, r * 0.93 * (o.sx || 1), r * 0.93 * (o.sy || 1)),
        cx - r * 0.3,
        cy - r * 0.3,
        cx + r * 0.7,
        cy + r * 0.7,
        o.rim,
        o.rimA,
        r * 0.09,
      );
    if (o.bloom)
      s += path(
        d,
        c.rad(cx - r * 0.25, cy - r * 0.35, r * 1.1, null, null, [
          [0, o.bloom, 0.34],
          [0.6, o.bloom, 0.12],
          [1, o.bloom, 0.02],
        ]),
      );
    if (o.spec !== false)
      s += spec(
        c,
        cx - r * 0.38,
        cy - r * 0.42,
        r * 0.3,
        r * 0.2,
        -35,
        o.specA == null ? 0.75 : o.specA,
        o.crisp == null ? 0.9 : o.crisp,
      );
    return s;
  }

  /* ════════════════════════════ the set ════════════════════════════ */
  const D = {}; // id → function(c) returning the illustration body (without contact shadow)
  const SH = {}; // id → [cx, cy, rx, ry, alpha] contact shadow

  /* ───── fruits rouges ───── */
  const P_STRAW = ['#FF9C96', '#F0545C', '#D9283D', '#A10E28', '#650717'];
  const P_LEAF = ['#C6E59A', '#86C25A', '#4E9A38', '#2E6E26', '#1A4418'];
  D.fraise = function (c) {
    const T = -14,
      O = [50, 58],
      R = (p) => rot(p, T, O[0], O[1]);
    const body = rotD(
      'M50 88C41 87 27 72 25.5 55C24.5 42 30 31.5 40 29.8C44.5 29.1 47.5 30.4 50 31.6C52.5 30.4 55.5 29.1 60 29.8C70 31.5 75.5 42 74.5 55C73 72 59 87 50 88Z',
      T,
      O[0],
      O[1],
    );
    let s = path(body, vol(c, 46, 52, 32, P_STRAW, { s2: 0.48 }));
    s += bounce(c, body, 30, 88, '#FF7A6A', 0.3);
    // seeds (achenes) sitting in small pits, following the volume
    const hw = (v) =>
      v < 0.25
        ? 21.5 + 3 * (v / 0.25)
        : 24.6 *
          Math.pow(Math.max(0, 1 - Math.pow((v - 0.25) / 0.75, 2.1)), 0.72);
    let seeds = '';
    for (let row = 0; row < 9; row++) {
      const v = 0.07 + row * 0.1;
      if (v > 0.93) break;
      const w = hw(v),
        cnt = Math.max(1, Math.round((2 * w) / 7.4));
      for (let j = 0; j < cnt; j++) {
        const u = ((j + 0.5 + (row % 2 ? 0.25 : -0.25)) / cnt) * 2 - 1;
        if (Math.abs(u) > 0.9) continue;
        const fore = Math.sqrt(1 - u * u);
        const p = R([50 + u * w * 0.93, 33 + v * 52 + (1 - u * u) * 1.6]);
        const a = 0.35 + 0.65 * fore,
          ang = T + u * 28;
        seeds +=
          ell(
            p[0] + 0.35,
            p[1] + 0.5,
            1.45 * (0.55 + 0.45 * fore),
            2.05,
            P_STRAW[4],
            ang,
            'opacity="' + f(0.42 * a) + '"',
          ) +
          ell(
            p[0],
            p[1],
            0.82 * (0.55 + 0.45 * fore),
            1.32,
            '#F6D777',
            ang,
            'opacity="' + f(a) + '"',
          );
      }
    }
    s += seeds;
    s += spec(c, ...R([37, 45]), 6.5, 11, 18 + T, 0.42, 0);
    s += spec(c, ...R([36, 41]), 1.8, 3, 18 + T, 0.9, 0.85);
    // calyx: shadow on the shoulders, sepals, stem
    const top = R([50, 31.5]);
    s += ell(
      top[0] + 1.5,
      top[1] + 3.2,
      15,
      5.2,
      c.rad(
        0.5,
        0.4,
        0.55,
        null,
        null,
        [
          [0, '#5A0A18', 0.5],
          [1, '#5A0A18', 0],
        ],
        true,
      ),
      T,
    );
    const sep = [
      [200, 15, 4.2, 0.12],
      [160, 16, 4.4, -0.1],
      [123, 13, 4, -0.18],
      [62, 13.5, 4, 0.16],
      [20, 16, 4.4, 0.1],
      [-22, 14.5, 4.2, -0.12],
      [-150, 12, 3.6, 0.12],
      [-100, 9, 3.4, 0],
    ];
    sep.sort((a, b) => Math.sin(rad(a[0])) - Math.sin(rad(b[0])));
    sep.forEach((q) => {
      const a = rad(q[0] + T),
        e = [
          top[0] + Math.cos(a) * q[1],
          top[1] + Math.sin(a) * q[1] * 0.62 + (Math.sin(a) > 0 ? 2.5 : 0),
        ];
      s += leaf(c, top[0], top[1], e[0], e[1], q[2], P_LEAF, {
        bend: q[3],
        veins: false,
        shape: 0.8,
        base: 0.6,
      });
    });
    s += line(
      'M' +
        f(top[0]) +
        ' ' +
        f(top[1]) +
        'C' +
        f(top[0] + 1) +
        ' ' +
        f(top[1] - 5) +
        ' ' +
        f(top[0] + 4) +
        ' ' +
        f(top[1] - 9) +
        ' ' +
        f(top[0] + 7.5) +
        ' ' +
        f(top[1] - 11.5),
      c.lin(top[0], top[1], top[0] + 7, top[1] - 11, [
        [0, '#4E8A30'],
        [1, '#8DBE5A'],
      ]),
      2.6,
    );
    s += circ(
      top[0],
      top[1],
      2.4,
      c.rad(
        0.4,
        0.35,
        0.6,
        null,
        null,
        [
          [0, '#A6D46E'],
          [1, '#3E7A28'],
        ],
        true,
      ),
    );
    return s;
  };
  SH.fraise = [52, 89, 21, 3.2];

  function drupes(c, rows, P, o) {
    // rows: [y, halfWidth] top → bottom ; returns drupelet cluster with per-drupelet light and a global shade
    o = o || {};
    const r0 = o.r || 5.2,
      items = [],
      edgeL = [],
      edgeR = [];
    rows.forEach((row, i) => {
      const y = row[0],
        hw = row[1],
        cnt = Math.max(1, Math.round((2 * hw) / (r0 * (o.pack || 1.38))) + 1);
      edgeL.push([(o.cx || 50) - hw - r0 * 0.35, y]);
      edgeR.unshift([(o.cx || 50) + hw + r0 * 0.35, y]);
      for (let j = 0; j < cnt; j++) {
        const u =
          cnt === 1 ? 0 : (j / (cnt - 1)) * 2 - 1 + (i % 2 ? 0.06 : -0.06);
        const fore = Math.sqrt(Math.max(0, 1 - u * u * 0.92));
        items.push({
          x: (o.cx || 50) + u * hw,
          y: y + (1 - u * u) * (o.bulge || 1.2),
          rx: r0 * (0.62 + 0.38 * fore),
          ry: r0 * (0.88 + 0.12 * fore),
          f: fore,
          u: u,
        });
      }
    });
    items.sort((a, b) => a.f - b.f || a.y - b.y);
    const first = rows[0],
      last = rows[rows.length - 1];
    const bodyD = smoothClosed(
      [[o.cx || 50, first[0] - r0 * 0.9]].concat(
        edgeR,
        [[o.cx || 50, last[0] + r0 * 0.95]],
        edgeL,
      ),
    );
    const gIn = c.rad(
      0.4,
      0.38,
      0.66,
      0.32,
      0.28,
      [
        [0, P[0]],
        [0.3, P[1]],
        [0.7, P[2]],
        [1, P[3]],
      ],
      true,
    );
    const gEdge = c.rad(
      0.4,
      0.38,
      0.66,
      0.32,
      0.28,
      [
        [0, P[1]],
        [0.4, P[2]],
        [0.8, P[3]],
        [1, P[4]],
      ],
      true,
    );
    let s = path(bodyD, P[4]),
      clip = '';
    items.forEach((d) => {
      const e = ell(d.x, d.y, d.rx, d.ry, d.f > 0.62 ? gIn : gEdge);
      s += e;
      clip +=
        '<ellipse cx="' +
        f(d.x) +
        '" cy="' +
        f(d.y) +
        '" rx="' +
        f(d.rx) +
        '" ry="' +
        f(d.ry) +
        '"/>';
    });
    const box = o.box || [20, 20, 80, 90];
    const cl = c.clip(clip);
    s +=
      '<rect x="' +
      box[0] +
      '" y="' +
      box[1] +
      '" width="' +
      (box[2] - box[0]) +
      '" height="' +
      (box[3] - box[1]) +
      '" clip-path="' +
      cl +
      '" fill="' +
      c.lin(box[0], box[1], box[2], box[3], [
        [0, '#FFFFFF', 0.12],
        [0.45, P[2], 0],
        [1, P[4], o.shade == null ? 0.55 : o.shade],
      ]) +
      '"/>';
    items.forEach((d) => {
      if (d.f < 0.45) return;
      s += ell(
        d.x - d.rx * 0.34,
        d.y - d.ry * 0.38,
        d.rx * 0.3,
        d.ry * 0.22,
        '#FFFFFF',
        -30,
        'opacity="' +
          f((o.gloss || 0.7) * d.f * (d.y < (o.hy || 60) ? 1 : 0.6)) +
          '"',
      );
    });
    return s;
  }
  const P_RASP = ['#FFC6D6', '#F2648F', '#CC2D63', '#8E1240', '#560624'];
  D.framboise = function (c) {
    let s = leaf(c, 58, 33, 86, 17, 9.5, P_LEAF, {
      serr: 0.5,
      teeth: 8,
      bend: -0.06,
      nv: 4,
    });
    const rows = [];
    for (let i = 0; i < 7; i++) {
      const v = i / 6;
      rows.push([
        33 + v * 48,
        19.5 * Math.pow(Math.sin(Math.PI * (0.17 + v * 0.78)), 0.5),
      ]);
    }
    s += drupes(c, rows, P_RASP, { r: 6.1, box: [26, 24, 76, 90], hy: 55 });
    s += line(
      'M38 30.5C44 27.4 56 27.4 62 30.5',
      '#FFFFFF',
      0.8,
      'opacity=".35"',
    );
    return s;
  };
  SH.framboise = [51, 89, 19, 3];

  const P_CASSIS = ['#C8A6DC', '#7C4A90', '#47204F', '#26102D', '#120610'];
  D.cassis = function (c) {
    let s = leaf(c, 30, 26, 12, 9, 8.5, P_LEAF, {
      serr: 0.55,
      teeth: 7,
      bend: 0.14,
      nv: 4,
    });
    s += line(
      'M30 24C42 22 54 26 62 34C68 40 71 48 72 54',
      c.lin(30, 24, 72, 54, [
        [0, '#6E5A2E'],
        [1, '#9AAE5A'],
      ]),
      1.9,
    );
    const B = [
      [44, 40, 9.6, 46, 25],
      [63, 45, 10.4, 61, 33],
      [33, 54, 11.6, 40, 26],
      [74, 64, 11, 71, 50],
      [51, 61, 13.2, 54, 29],
      [40, 77, 10.6, 47, 34],
      [61, 79, 12.2, 66, 38],
    ];
    B.forEach((b) => {
      s += line(
        'M' +
          b[3] +
          ' ' +
          b[4] +
          'Q' +
          f((b[3] + b[0]) / 2) +
          ' ' +
          f((b[4] + b[1] - b[2]) / 2) +
          ' ' +
          b[0] +
          ' ' +
          f(b[1] - b[2] + 1),
        '#7E8A44',
        1,
      );
    });
    B.forEach((b) => {
      s += berry(c, b[0], b[1], b[2], P_CASSIS, {
        rim: '#9AA8E6',
        rimA: 0.5,
        specA: 0.6,
        crisp: 0.95,
      });
      if (b[2] > 11) {
        // dried calyx tuft at the blossom end
        const x = b[0] + 1.2,
          y = b[1] + b[2] * 0.52;
        let st = '';
        for (let k = 0; k < 5; k++) {
          const a = rad(k * 72 - 90);
          st +=
            'M' +
            f(x) +
            ' ' +
            f(y) +
            'L' +
            f(x + Math.cos(a) * 1.9) +
            ' ' +
            f(y + Math.sin(a) * 1.2);
        }
        s +=
          line(st, '#1A0A14', 0.7, 'opacity=".75"') +
          circ(x, y, 0.6, '#6A4A3A');
      }
    });
    return s;
  };
  SH.cassis = [53, 89, 24, 2.8];

  const P_CHERRY = ['#FF95A2', '#E2324F', '#B00F2E', '#6C0419', '#3A000B'];
  function cherryD(cx, cy, r) {
    const P = (a, b) => f(cx + r * a) + ' ' + f(cy + r * b);
    return (
      'M' +
      P(0, -0.8) +
      'C' +
      P(0.34, -1.04) +
      ' ' +
      P(1.02, -0.94) +
      ' ' +
      P(1.0, -0.06) +
      'C' +
      P(0.98, 0.72) +
      ' ' +
      P(0.5, 1.0) +
      ' ' +
      P(0, 1.0) +
      'C' +
      P(-0.5, 1.0) +
      ' ' +
      P(-0.98, 0.72) +
      ' ' +
      P(-1.0, -0.06) +
      'C' +
      P(-1.02, -0.94) +
      ' ' +
      P(-0.34, -1.04) +
      ' ' +
      P(0, -0.8) +
      'Z'
    );
  }
  D.cerise = function (c) {
    const J = [61, 14];
    let s = leaf(c, J[0], J[1], 88, 25, 8, P_LEAF, {
      serr: 0.35,
      teeth: 10,
      bend: 0.1,
      nv: 5,
    });
    const stemG = c.lin(40, 50, 61, 14, [
      [0, '#5E7A2A'],
      [0.7, '#93AE4E'],
      [1, '#7A6A3A'],
    ]);
    s +=
      line('M36.5 49.8C38 38 48 22 61 14', stemG, 1.9) +
      line('M64 55.2C64 42 62.5 26 61 14', stemG, 1.9);
    [
      [36, 64, 16.5],
      [64, 70, 18],
    ].forEach((q) => {
      const cx = q[0],
        cy = q[1],
        r = q[2],
        d = cherryD(cx, cy, r);
      s += path(d, vol(c, cx, cy, r, P_CHERRY));
      s += bounce(c, d, cy - r, cy + r, '#FF6A70', 0.3);
      s += rim(
        c,
        cherryD(cx, cy, r * 0.94),
        cx - r * 0.2,
        cy - r * 0.2,
        cx + r * 0.8,
        cy + r * 0.8,
        '#FFB0B8',
        0.4,
        r * 0.08,
      );
      s += ell(
        cx,
        cy - r * 0.74,
        r * 0.28,
        r * 0.1,
        '#3A000B',
        0,
        'opacity=".45"',
      );
      s += path(
        'M' +
          f(cx - r * 0.62) +
          ' ' +
          f(cy - r * 0.38) +
          'C' +
          f(cx - r * 0.62) +
          ' ' +
          f(cy - r * 0.72) +
          ' ' +
          f(cx - r * 0.3) +
          ' ' +
          f(cy - r * 0.8) +
          ' ' +
          f(cx - r * 0.12) +
          ' ' +
          f(cy - r * 0.66) +
          'C' +
          f(cx - r * 0.3) +
          ' ' +
          f(cy - r * 0.6) +
          ' ' +
          f(cx - r * 0.5) +
          ' ' +
          f(cy - r * 0.48) +
          ' ' +
          f(cx - r * 0.62) +
          ' ' +
          f(cy - r * 0.38) +
          'Z',
        '#FFFFFF',
        'opacity=".82"',
      );
      s += spec(c, cx - r * 0.42, cy - r * 0.3, r * 0.34, r * 0.5, 20, 0.35, 0);
    });
    return s;
  };
  SH.cerise = [52, 88.5, 26, 2.8];

  const P_REDC = ['#FFE2D8', '#FF7C70', '#EE3238', '#B5111D', '#740510'];
  D.groseille = function (c) {
    let s = line(
      'M24 12C36 15 50 24 60 37C67 46 71 56 72 66',
      c.lin(24, 12, 72, 66, [
        [0, '#7A6A34'],
        [1, '#A8B868'],
      ]),
      1.7,
    );
    const B = [
      [30, 32, 7.6, 30, 18],
      [44, 40, 8.6, 42, 22],
      [32, 51, 8.4, 38, 26],
      [56, 52, 9, 57, 33],
      [44, 63, 8.8, 49, 30],
      [67, 63, 8.6, 66, 47],
      [55, 76, 8.4, 61, 40],
      [74, 78, 7.4, 71, 64],
    ];
    B.forEach((b) => {
      s += line(
        'M' +
          b[3] +
          ' ' +
          b[4] +
          'Q' +
          f((b[3] + b[0]) / 2 + 2) +
          ' ' +
          f((b[4] + b[1]) / 2) +
          ' ' +
          b[0] +
          ' ' +
          f(b[1] - b[2] + 0.5),
        '#93A35A',
        0.9,
      );
    });
    B.forEach((b) => {
      const cx = b[0],
        cy = b[1],
        r = b[2];
      s += berry(c, cx, cy, r, P_REDC, {
        specA: 0.7,
        crisp: 0.95,
        bounceA: 0.2,
      });
      s += circ(
        cx + r * 0.22,
        cy + r * 0.28,
        r * 0.55,
        c.rad(
          0.5,
          0.5,
          0.5,
          null,
          null,
          [
            [0, '#FFC09A', 0.6],
            [1, '#FFC09A', 0],
          ],
          true,
        ),
      );
      s += line(
        'M' +
          f(cx - r * 0.1) +
          ' ' +
          f(cy - r * 0.92) +
          'C' +
          f(cx - r * 0.55) +
          ' ' +
          f(cy - r * 0.4) +
          ' ' +
          f(cx - r * 0.5) +
          ' ' +
          f(cy + r * 0.4) +
          ' ' +
          f(cx - r * 0.05) +
          ' ' +
          f(cy + r * 0.92),
        '#FFE6DA',
        0.45,
        'opacity=".4"',
      );
      s += line(
        'M' +
          f(cx + r * 0.1) +
          ' ' +
          f(cy - r * 0.92) +
          'C' +
          f(cx + r * 0.6) +
          ' ' +
          f(cy - r * 0.4) +
          ' ' +
          f(cx + r * 0.55) +
          ' ' +
          f(cy + r * 0.4) +
          ' ' +
          f(cx + r * 0.08) +
          ' ' +
          f(cy + r * 0.92),
        '#FFE6DA',
        0.45,
        'opacity=".25"',
      );
      s += circ(cx + 0.3, cy + r * 0.86, 0.75, '#4A1A10', 'opacity=".75"');
    });
    return s;
  };
  SH.groseille = [55, 88.5, 22, 2.4, 0.8];

  const P_BLACKB = ['#B8A2EA', '#5C3C8A', '#2C1742', '#170A22', '#0A040E'];
  D.mure = function (c) {
    const rows = [];
    for (let i = 0; i < 7; i++) {
      const v = i / 6;
      rows.push([
        35 + v * 46,
        18.5 * Math.pow(Math.sin(Math.PI * (0.14 + v * 0.76)), 0.42),
      ]);
    }
    let s = drupes(c, rows, P_BLACKB, {
      r: 6,
      box: [28, 26, 72, 90],
      gloss: 0.95,
      hy: 70,
      shade: 0.35,
    });
    const top = [50, 30];
    [
      [-160, 10, 3],
      [-20, 10, 3],
      [-120, 7, 2.6],
      [-60, 7, 2.6],
      [150, 8, 2.8],
      [30, 8, 2.8],
    ].forEach((q) => {
      const a = rad(q[0]);
      s += leaf(
        c,
        top[0],
        top[1],
        top[0] + Math.cos(a) * q[1],
        top[1] + Math.sin(a) * q[1] * 0.6 + 1,
        q[2],
        ['#C8DCA0', '#8EAE5E', '#5E8A3A', '#3E6426', '#24401A'],
        { veins: false, base: 0.6 },
      );
    });
    s += line(
      'M50 30C50.5 24 53 19 57 15',
      c.lin(50, 30, 57, 15, [
        [0, '#5E7A34'],
        [1, '#9AB466'],
      ]),
      2.4,
    );
    return s;
  };
  SH.mure = [51, 88.5, 17, 2.8];

  const P_BLUE = ['#B6C4F0', '#5D72BC', '#33427F', '#1E2754', '#10142E'];
  function crown(c, x, y, r, sy) {
    let pts = [];
    for (let k = 0; k < 10; k++) {
      const a = rad(k * 36 - 90),
        rr = k % 2 ? r * 0.5 : r;
      pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * sy]);
    }
    return (
      path(
        ellipseD(x, y + 0.6, r * 1.15, r * sy * 1.2),
        '#8E9ED8',
        'opacity=".35"',
      ) +
      path(
        smoothClosed(pts),
        c.rad(x, y - r * 0.2, r, null, null, [
          [0, '#0A0E26'],
          [0.55, '#182048'],
          [1, '#4A5894'],
        ]),
      ) +
      line(smoothClosed(pts), '#A8B6E6', 0.45, 'opacity=".6"')
    );
  }
  D.myrtille = function (c) {
    let s = '';
    [
      [30, 61, 15],
      [72, 56, 14],
      [52, 68, 20.5],
    ].forEach((b, i) => {
      s += berry(c, b[0], b[1], b[2], P_BLUE, {
        bloom: '#E8EEFA',
        specA: 0.32,
        crisp: 0,
        bounceA: 0.18,
        sx: 1.04,
        sy: 0.96,
      });
      if (i === 2) s += crown(c, b[0] + 1, b[1] - b[2] * 0.52, 6.2, 0.58);
      if (i === 1) s += crown(c, b[0] + 4, b[1] - b[2] * 0.66, 4, 0.5);
    });
    return s;
  };
  SH.myrtille = [52, 87.5, 29, 2.8];

  D.rhubarbe = function (c) {
    let s = '';
    const stalk = (x0, y0, x1, y1, w, cut) => {
      const L = Math.hypot(x1 - x0, y1 - y0),
        ux = (x1 - x0) / L,
        uy = (y1 - y0) / L,
        nx = -uy,
        ny = ux;
      const P = (t, k) => [
        x0 + ux * L * t + nx * w * k * (1 - t * 0.22),
        y0 + uy * L * t + ny * w * k * (1 - t * 0.22),
      ];
      const a = P(0, 1),
        b = P(1, 1),
        cc = P(1, -1),
        d = P(0, -1);
      const body =
        'M' +
        f(a[0]) +
        ' ' +
        f(a[1]) +
        'L' +
        f(b[0]) +
        ' ' +
        f(b[1]) +
        'L' +
        f(cc[0]) +
        ' ' +
        f(cc[1]) +
        'L' +
        f(d[0]) +
        ' ' +
        f(d[1]) +
        'Z';
      let r = path(
        body,
        c.lin(x0, y0, x1, y1, [
          [0, '#E2405E'],
          [0.4, '#CF2E52'],
          [0.66, '#D2606A'],
          [0.86, '#AEC27A'],
          [1, '#9CB866'],
        ]),
      );
      const lightK = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1;
      const m0 = [(x0 + x1) / 2, (y0 + y1) / 2];
      r += path(
        body,
        c.lin(
          m0[0] + nx * w * lightK,
          m0[1] + ny * w * lightK,
          m0[0] - nx * w * lightK,
          m0[1] - ny * w * lightK,
          [
            [0, '#FFFFFF', 0.42],
            [0.25, '#FFFFFF', 0.08],
            [0.6, '#5A0820', 0.06],
            [1, '#3E0414', 0.55],
          ],
        ),
      );
      [-0.62, -0.3, 0.02, 0.34, 0.66].forEach((k, i) => {
        const p0 = P(0.02, k),
          p1 = P(0.99, k);
        r += line(
          'M' + f(p0[0]) + ' ' + f(p0[1]) + 'L' + f(p1[0]) + ' ' + f(p1[1]),
          i % 2 ? '#6A0624' : '#FFE0E4',
          i % 2 ? 0.7 : 0.55,
          'opacity="' + (i % 2 ? 0.28 : 0.45) + '"',
        );
      });
      if (cut) {
        // cut end: the U-shaped section, pale green flesh inside a red skin
        const ang = (Math.atan2(ny, nx) * 180) / Math.PI;
        r += path(ellipseD(x0, y0, w * 1.0, w * 0.4, ang), '#B8204A');
        r += path(
          ellipseD(x0 + ux * 0.4, y0 + uy * 0.4, w * 0.74, w * 0.24, ang),
          c.rad(x0, y0, w, null, null, [
            [0, '#EEF2C8'],
            [0.7, '#D6E4A0'],
            [1, '#E890A4'],
          ]),
        );
      }
      return { s: r, top: [x1, y1], n: [nx, ny], w: w };
    };
    const A = stalk(46, 87, 84, 26, 7, true),
      B = stalk(20, 80, 58, 16, 8.4, true);
    s += A.s;
    // crinkled leaf blade opening at the top of the back stalk
    s += leaf(
      c,
      84,
      28,
      92,
      7,
      9,
      ['#D8EBA8', '#94C060', '#5E9A3C', '#3E7428', '#22481A'],
      { serr: 0.3, teeth: 6, bend: 0.2, nv: 3 },
    );
    s += B.s;
    s += leaf(
      c,
      57,
      18,
      70,
      5,
      10,
      ['#D8EBA8', '#94C060', '#5E9A3C', '#3E7428', '#22481A'],
      { serr: 0.3, teeth: 6, bend: -0.25, nv: 3 },
    );
    s += spec(c, 30, 52, 2.2, 14, 32, 0.55, 0);
    return s;
  };
  SH.rhubarbe = [52, 88, 28, 2.6];

  /* compose: place other drawings (scaled) on one ground */
  function compose(c, list) {
    return list
      .map(
        (q) =>
          '<g transform="translate(' +
          f(q[1]) +
          ' ' +
          f(q[2]) +
          ') scale(' +
          q[3] +
          ')">' +
          D[q[0]](c) +
          '</g>',
      )
      .join('');
  }
  D['fruits-rouges-melange'] = function (c) {
    return compose(c, [
      ['framboise', 36, 16, 0.66],
      ['fraise', 2, 12, 0.74],
      ['myrtille', 18, 44, 0.54],
    ]);
  };
  SH['fruits-rouges-melange'] = [52, 89, 31, 3];

  /* ───── shared: multi-colour bodies get a separate volume overlay ───── */
  function shade(c, cx, cy, r, dark, o) {
    o = o || {};
    return c.rad(
      cx - r * 0.08,
      cy - r * 0.1,
      r * (o.spread || 1.18),
      cx - r * 0.42,
      cy - r * 0.46,
      [
        [0, '#FFFFFF', o.hi == null ? 0.55 : o.hi],
        [0.22, '#FFFFFF', 0.14],
        [0.5, '#FFFFFF', 0],
        [0.78, dark, o.mid == null ? 0.14 : o.mid],
        [1, dark, o.lo == null ? 0.45 : o.lo],
      ],
    );
  }
  /* pores / lenticels: pale dots with a darker twin, inside an ellipse */
  function pores(R, n, cx, cy, rx, ry, deg, light, dark, a) {
    return speckle(
      R,
      n,
      [cx - rx - ry, cy - rx - ry, cx + rx + ry, cy + rx + ry],
      inEll(cx, cy, rx * 0.95, ry * 0.95, deg),
      (x, y, Rr) => {
        const r = 0.38 + Rr() * 0.3;
        return (
          circ(x + 0.35, y + 0.4, r, dark, 'opacity="' + f(a * 0.8) + '"') +
          circ(x, y, r * 0.85, light, 'opacity="' + f(a) + '"')
        );
      },
    );
  }
  /* citrus cut face (half or wheel): rind, pith, segments with juice sacs, glints */
  function citrusFace(c, cx, cy, rx, ry, deg, C, o) {
    o = o || {};
    const n = o.segs || 10,
      M = (u, v) => {
        const p = rot([cx + u * rx, cy + v * ry], deg, cx, cy);
        return p;
      };
    const R = rng(o.seed || 7);
    let s = path(
      ellipseD(cx, cy, rx, ry, deg),
      c.lin(cx - rx, cy - ry, cx + rx, cy + ry, [
        [0, C.rind[0]],
        [0.5, C.rind[1]],
        [1, C.rind[2]],
      ]),
    );
    s += path(ellipseD(cx, cy, rx * 0.93, ry * 0.93, deg), C.pith);
    const fl = c.rad(
      cx - rx * 0.15,
      cy - ry * 0.15,
      Math.max(rx, ry) * 0.95,
      null,
      null,
      [
        [0, C.flesh[0]],
        [0.45, C.flesh[1]],
        [1, C.flesh[2]],
      ],
    );
    const r0 = o.core || 0.13,
      r1 = o.outer || 0.84,
      gap = 0.035;
    let sacs = '';
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + gap * 2.2,
        a1 = ((i + 1) / n) * Math.PI * 2 - gap * 2.2,
        pts = [];
      for (let k = 0; k <= 6; k++) {
        const a = a0 + (a1 - a0) * (k / 6);
        pts.push(M(Math.cos(a) * r1, Math.sin(a) * r1));
      }
      const ai = (a0 + a1) / 2;
      pts.push(
        M(Math.cos(a1 - 0.08) * (r0 + 0.07), Math.sin(a1 - 0.08) * (r0 + 0.07)),
        M(Math.cos(ai) * r0, Math.sin(ai) * r0),
        M(Math.cos(a0 + 0.08) * (r0 + 0.07), Math.sin(a0 + 0.08) * (r0 + 0.07)),
      );
      s += path(smoothClosed(pts), fl);
      for (let k = 0; k < (o.sacs || 4); k++) {
        const a = a0 + (a1 - a0) * (0.2 + 0.6 * R()),
          t0 = r0 + 0.12 + R() * 0.2,
          t1 = t0 + 0.18 + R() * 0.25;
        const p0 = M(Math.cos(a) * t0, Math.sin(a) * t0),
          p1 = M(
            Math.cos(a) * Math.min(r1 - 0.06, t1),
            Math.sin(a) * Math.min(r1 - 0.06, t1),
          );
        sacs +=
          'M' + f(p0[0]) + ' ' + f(p0[1]) + 'L' + f(p1[0]) + ' ' + f(p1[1]);
      }
    }
    s += line(
      sacs,
      C.sac || '#FFFFFF',
      o.sacW || 0.9,
      'opacity="' + (o.sacA || 0.38) + '"',
    );
    s += path(ellipseD(cx, cy, rx * r0 * 1.1, ry * r0 * 1.1, deg), C.pith);
    // juice glints and a broad wet sheen
    const g = [
      [-0.42, -0.3, 1.1],
      [0.1, -0.52, 0.8],
      [-0.2, 0.36, 0.7],
      [0.5, 0.08, 0.6],
      [-0.56, 0.12, 0.55],
    ];
    g.forEach((q) => {
      const p = M(q[0], q[1]);
      s += circ(p[0], p[1], q[2], '#FFFFFF', 'opacity=".85"');
    });
    s += path(
      ellipseD(cx, cy, rx * 0.9, ry * 0.9, deg),
      c.lin(cx - rx, cy - ry, cx + rx * 0.3, cy + ry * 0.3, [
        [0, '#FFFFFF', 0.32],
        [0.5, '#FFFFFF', 0.06],
        [1, '#FFFFFF', 0],
      ]),
    );
    return s;
  }
  /* a citrus half: skin dome behind/below, then the face */
  function citrusHalf(c, cx, cy, rx, ry, deg, C, o) {
    o = o || {};
    const dx = o.dx == null ? 4 : o.dx,
      dy = o.dy == null ? 6 : o.dy;
    const dome = ellipseD(cx + dx, cy + dy, rx * 1.02, ry * 1.06, deg);
    let s = path(
      dome,
      vol(c, cx + dx, cy + dy, Math.max(rx, ry), C.skin, { k: 0.6 }),
    );
    s += bounce(c, dome, cy, cy + dy + ry, C.skin[1], 0.25);
    return s + citrusFace(c, cx, cy, rx, ry, deg, C, o);
  }
  function lemonD(cx, cy, rx, ry, deg) {
    const P = (u, v) => {
      const p = rot([cx + u * rx, cy + v * ry], deg, cx, cy);
      return f(p[0]) + ' ' + f(p[1]);
    };
    return (
      'M' +
      P(-1.12, 0) +
      'C' +
      P(-1.0, -0.2) +
      ' ' +
      P(-0.8, -0.94) +
      ' ' +
      P(0, -1) +
      'C' +
      P(0.78, -0.96) +
      ' ' +
      P(1.0, -0.22) +
      ' ' +
      P(1.14, 0) +
      'C' +
      P(1.0, 0.24) +
      ' ' +
      P(0.78, 0.98) +
      ' ' +
      P(0, 1) +
      'C' +
      P(-0.8, 0.96) +
      ' ' +
      P(-1.0, 0.22) +
      ' ' +
      P(-1.12, 0) +
      'Z'
    );
  }

  /* ───── agrumes ───── */
  const LEMON = {
    skin: ['#FFF7C2', '#FCE869', '#F2CB2A', '#C99A0E', '#8A6206'],
    rind: ['#FBE45A', '#F2C92A', '#D8A814'],
    pith: '#FFF8DA',
    flesh: ['#FFF6C4', '#FBE57A', '#F2CD3C'],
  };
  D.citron = function (c) {
    const R = rng(11);
    const d = lemonD(62, 40, 24, 17, -24);
    let s =
      path(d, vol(c, 60, 38, 26, LEMON.skin)) +
      bounce(c, d, 22, 58, '#FFE98A', 0.3);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      pores(R, 90, 62, 40, 24, 17, -24, '#FFFBE0', '#B88A08', 0.34) +
      '</g>';
    s += spec(c, 52, 30, 7, 3.4, -24, 0.7, 0.8);
    s += citrusHalf(c, 39, 62, 21, 17.5, -12, LEMON, { segs: 9, dx: 4, dy: 7 });
    return s;
  };
  SH.citron = [52, 88.5, 28, 2.8];
  const LIME = {
    skin: ['#D2EE9A', '#8CC448', '#5A9A26', '#336C12', '#1A4206'],
    rind: ['#6EAA2E', '#4A8A1C', '#2E6410'],
    pith: '#F2F8D8',
    flesh: ['#EEF8C0', '#C8E47A', '#A2CC4A'],
  };
  D['citron-vert'] = function (c) {
    const R = rng(12);
    const d = ellipseD(63, 44, 20.5, 18.5, -10);
    let s =
      path(d, vol(c, 63, 44, 20, LIME.skin)) +
      bounce(c, d, 26, 62, '#B8E07A', 0.3);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      pores(R, 70, 63, 44, 20.5, 18.5, 0, '#F0FFD0', '#24500A', 0.3) +
      '</g>';
    s += spec(c, 55, 35, 5.5, 3.2, -30, 0.7, 0.8);
    // wheel standing at an angle: edge thickness, then face
    s += path(
      ellipseD(43, 64, 16, 20, 8),
      c.lin(30, 60, 60, 70, [
        [0, '#3E7A18'],
        [1, '#1E4A08'],
      ]),
    );
    s += citrusFace(c, 40, 63, 15.5, 19.5, 8, LIME, {
      segs: 9,
      seed: 3,
      sacs: 3,
    });
    return s;
  };
  SH['citron-vert'] = [53, 88.5, 26, 2.8];
  const ORANGE = {
    skin: ['#FFD6A0', '#FFA548', '#F07A1C', '#C2500A', '#7E2C04'],
    rind: ['#FFA040', '#F07A1C', '#D05A0A'],
    pith: '#FFF0D8',
    flesh: ['#FFE0A0', '#FFB45A', '#F48A2A'],
  };
  D.orange = function (c) {
    const R = rng(13);
    const d = ellipseD(61, 44, 23, 22);
    let s =
      path(d, vol(c, 61, 44, 23, ORANGE.skin)) +
      bounce(c, d, 22, 66, '#FFB070', 0.3);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      pores(R, 110, 61, 44, 23, 22, 0, '#FFE8C8', '#A84000', 0.3) +
      '</g>';
    s += spec(c, 52, 33, 6, 3.6, -35, 0.6, 0.75);
    s +=
      circ(66, 23.8, 1.6, '#6E7A2A') +
      leaf(c, 66, 23, 86, 14, 7, P_LEAF, { bend: 0.1, nv: 4, gloss: 0.25 });
    s += citrusHalf(c, 37, 66, 19, 15.5, -8, ORANGE, {
      segs: 10,
      seed: 5,
      dx: 3,
      dy: 6,
    });
    return s;
  };
  SH.orange = [52, 89, 29, 2.8];
  const GRAPEF = {
    skin: ['#FFE2B8', '#F8BE7A', '#EC9A5A', '#C26A34', '#7E3A1A'],
    rind: ['#F7C27A', '#EEA060', '#DA7E48'],
    pith: '#FFF0E2',
    flesh: ['#FFC4B2', '#F67C6A', '#E2504A'],
  };
  D.pamplemousse = function (c) {
    const R = rng(14);
    const d = ellipseD(64, 40, 21, 19);
    let s =
      path(d, vol(c, 64, 40, 21, GRAPEF.skin)) +
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      pores(R, 70, 64, 40, 21, 19, 0, '#FFF0DC', '#A04A1A', 0.28) +
      '</g>';
    s += citrusHalf(c, 45, 62, 27, 21, -8, GRAPEF, {
      segs: 12,
      seed: 9,
      sacs: 5,
      dx: 4,
      dy: 7,
    });
    return s;
  };
  SH.pamplemousse = [52, 89, 30, 2.9];
  D.yuzu = function (c) {
    const R = rng(15),
      pts = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2,
        rr =
          24 +
          Math.sin(a * 5 + 1) * 1.1 +
          Math.sin(a * 9) * 0.7 +
          (R() - 0.5) * 0.9;
      pts.push([50 + Math.cos(a) * rr * 1.04, 58 + Math.sin(a) * rr * 0.92]);
    }
    const d = smoothClosed(pts),
      P = ['#FFF8C0', '#F8E660', '#E6C82A', '#B89A14', '#78600A'];
    let s = leaf(c, 54, 34, 82, 18, 8.5, P_LEAF, {
      bend: -0.12,
      nv: 5,
      gloss: 0.25,
    });
    s += path(d, vol(c, 50, 58, 25, P)) + bounce(c, d, 36, 80, '#F6EC90', 0.3);
    // bumpy rind: soft lumps (light top-left / shade bottom-right) and coarse pores
    let bumps = '';
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2,
        rr = Math.sqrt(R()) * 20,
        x = 50 + Math.cos(a) * rr,
        y = 58 + Math.sin(a) * rr * 0.9,
        r = 2 + R() * 2;
      bumps +=
        circ(
          x + r * 0.3,
          y + r * 0.35,
          r,
          c.rad(
            0.5,
            0.5,
            0.5,
            null,
            null,
            [
              [0, '#7A6008', 0.14],
              [1, '#7A6008', 0],
            ],
            true,
          ),
        ) +
        circ(
          x - r * 0.2,
          y - r * 0.22,
          r * 0.75,
          c.rad(
            0.5,
            0.5,
            0.5,
            null,
            null,
            [
              [0, '#FFFCE0', 0.22],
              [1, '#FFFCE0', 0],
            ],
            true,
          ),
        );
    }
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      bumps +
      pores(R, 80, 50, 58, 24, 22, 0, '#FFFCE0', '#7A6A08', 0.3) +
      '</g>';
    s += spec(c, 40, 46, 6.5, 4, -35, 0.6, 0.75);
    s += circ(
      52,
      34.6,
      2.2,
      c.rad(
        0.4,
        0.4,
        0.6,
        null,
        null,
        [
          [0, '#A8B45A'],
          [1, '#4E5A18'],
        ],
        true,
      ),
    );
    return s;
  };
  SH.yuzu = [52, 82.5, 23, 2.8];
  const BLOOD = {
    skin: ['#FFC8A0', '#F59050', '#DE6428', '#A83C12', '#6A1E06'],
    rind: ['#F28A48', '#DC6430', '#B8461E'],
    pith: '#FCE8D8',
    flesh: ['#E8607A', '#B8243E', '#7E0A26'],
  };
  D['orange-sanguine'] = function (c) {
    const R = rng(16);
    const d = ellipseD(63, 42, 21, 20);
    let s =
      path(d, vol(c, 63, 42, 21, BLOOD.skin)) +
      path(
        d,
        c.rad(78, 50, 18, null, null, [
          [0, '#B8301A', 0.45],
          [1, '#B8301A', 0],
        ]),
      );
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      pores(R, 80, 63, 42, 21, 20, 0, '#FFE0C8', '#7A2A00', 0.28) +
      '</g>';
    s += spec(c, 55, 32, 5.5, 3.2, -35, 0.6, 0.75);
    s += citrusHalf(c, 40, 64, 21, 17, -8, BLOOD, {
      segs: 10,
      seed: 6,
      sac: '#FFB0B8',
      sacA: 0.3,
      dx: 3,
      dy: 6,
    });
    return s;
  };
  SH['orange-sanguine'] = [52, 89, 28, 2.8];
  D.bergamote = function (c) {
    const R = rng(17),
      P = ['#F2F6B8', '#D2DE6A', '#A8BC36', '#748A1A', '#405210'];
    const d =
      'M50 26C56 26 59 31 61 35C70 39 76 48 75 60C74 74 63 84 50 84C37 84 26 74 25 60C24 48 30 39 39 35C41 31 44 26 50 26Z';
    let s = leaf(c, 52, 27, 78, 12, 8, P_LEAF, {
      bend: 0.12,
      nv: 5,
      gloss: 0.25,
    });
    s += path(d, vol(c, 48, 56, 28, P)) + bounce(c, d, 40, 84, '#E4EC90', 0.3);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      pores(R, 110, 50, 58, 25, 25, 0, '#FCFFE0', '#4A5A08', 0.3) +
      '</g>';
    s += spec(c, 39, 48, 6.5, 4, -35, 0.6, 0.75);
    s += circ(50, 25.5, 2.2, '#6A7A22');
    return s;
  };
  SH.bergamote = [52, 89, 23, 2.8];

  /* ───── fruits tropicaux ───── */
  D.mangue = function (c) {
    const R = rng(21);
    const d =
      'M27 64C24 44 40 25 60 25C76 25 85 39 82 55C79 72 64 84 47 83C35 82 28 75 27 64Z';
    let s = path(
      d,
      c.lin(28, 82, 80, 28, [
        [0, '#9CC03A'],
        [0.28, '#E8C838'],
        [0.55, '#F8A43E'],
        [0.8, '#EE6E32'],
        [1, '#D8402E'],
      ]),
    );
    s += path(d, shade(c, 55, 53, 31, '#5A1A08', { lo: 0.5 }));
    s += bounce(c, d, 40, 84, '#F8D070', 0.3);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      speckle(
        R,
        46,
        [28, 26, 82, 84],
        () => true,
        (x, y, Rr) => circ(x, y, 0.35 + Rr() * 0.3, '#FFF6C8', 'opacity=".5"'),
      ) +
      '</g>';
    s += spec(c, 44, 38, 9, 4.2, -30, 0.5, 0.6);
    s += line(
      'M69 28C72 23 74 20 77 18',
      c.lin(69, 28, 77, 18, [
        [0, '#5A4A22'],
        [1, '#8A7A42'],
      ]),
      2.4,
    );
    return s;
  };
  SH.mangue = [55, 88, 27, 2.8];
  D.passion = function (c) {
    const R = rng(22),
      P = ['#C89AC0', '#8A4E86', '#5E2A5C', '#3A1238', '#1E0820'];
    const d = ellipseD(64, 44, 21, 20);
    let s =
      path(d, vol(c, 64, 44, 21, P)) + bounce(c, d, 24, 64, '#A06AA0', 0.3);
    let dimples = '';
    for (let i = 0; i < 9; i++) {
      const x = 52 + R() * 24,
        y = 32 + R() * 24;
      dimples +=
        ell(
          x,
          y,
          2.2 + R() * 1.6,
          1.4 + R(),
          '#2A0A28',
          R() * 180,
          'opacity=".22"',
        ) +
        ell(x - 0.6, y - 0.7, 1.6, 0.8, '#E0B8DA', R() * 180, 'opacity=".18"');
    }
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      dimples +
      '</g>';
    s +=
      spec(c, 55, 33, 6, 3.4, -35, 0.6, 0.7) +
      line('M70 24.4C71 21 73 19 76 18', '#6A6A2A', 1.8);
    // half: purple skin dome, white pith, golden pulp with seeds in their arils
    const fx = 38,
      fy = 64,
      rx = 20,
      ry = 16;
    s += path(
      ellipseD(fx + 3, fy + 6, rx * 1.02, ry * 1.08, -6),
      vol(c, fx + 3, fy + 6, rx, P, { k: 0.6 }),
    );
    s +=
      path(ellipseD(fx, fy, rx, ry, -6), '#4E1E4C') +
      path(ellipseD(fx, fy, rx * 0.9, ry * 0.88, -6), '#F4E6C6');
    s += path(
      ellipseD(fx, fy, rx * 0.8, ry * 0.76, -6),
      c.rad(fx - 3, fy - 3, rx * 0.85, null, null, [
        [0, '#FFD860'],
        [0.55, '#F6B22A'],
        [1, '#C87A12'],
      ]),
    );
    const seeds = [
      [-0.5, -0.2],
      [-0.2, -0.45],
      [0.15, -0.4],
      [0.45, -0.18],
      [0.55, 0.2],
      [0.25, 0.42],
      [-0.1, 0.45],
      [-0.42, 0.28],
      [-0.15, -0.05],
      [0.18, 0.05],
      [-0.62, 0.04],
      [0.02, 0.24],
    ];
    seeds.forEach((q, i) => {
      const p = rot([fx + q[0] * rx * 0.72, fy + q[1] * ry * 0.7], -6, fx, fy);
      s +=
        ell(p[0], p[1], 2.6, 2.2, '#FFCC40', i * 31, 'opacity=".7"') +
        ell(p[0] + 0.2, p[1] + 0.2, 1.4, 1.05, '#1A120A', i * 31) +
        circ(p[0] - 0.5, p[1] - 0.45, 0.4, '#FFFFFF', 'opacity=".85"');
    });
    s += path(
      ellipseD(fx, fy, rx * 0.8, ry * 0.76, -6),
      c.lin(fx - rx, fy - ry, fx + rx, fy + ry, [
        [0, '#FFFFFF', 0.3],
        [0.5, '#FFFFFF', 0],
        [1, '#FFFFFF', 0],
      ]),
    );
    return s;
  };
  SH.passion = [53, 89, 28, 2.8];
  D.ananas = function (c) {
    const P = ['#FFEAA0', '#F6C84C', '#DE9C24', '#A26A12', '#5E3A08'],
      cx = 50,
      cy = 66,
      rx = 18,
      ry = 21.5;
    let s = '';
    const crown = [
      [-150, 15, 3.4, 0.2],
      [-30, 15, 3.4, -0.2],
      [-128, 21, 3.8, 0.12],
      [-52, 21, 3.8, -0.12],
      [-112, 27, 4, 0.08],
      [-68, 27, 4, -0.08],
      [-98, 30, 4.2, 0.04],
      [-82, 29, 4.2, -0.04],
      [-90, 22, 4.4, 0],
    ];
    const LP = ['#C2E2B0', '#74B286', '#3E8A62', '#22603E', '#123A22'];
    crown.forEach((q) => {
      const a = rad(q[0]);
      s += leaf(
        c,
        cx,
        cy - ry + 3,
        cx + Math.cos(a) * q[1],
        cy - ry + 3 + Math.sin(a) * q[1],
        q[2],
        LP,
        { veins: true, nv: 0, ribW: 0.6, base: 0.2, shape: 0.6, bend: q[3] },
      );
    });
    const d = ellipseD(cx, cy, rx, ry);
    s +=
      path(d, vol(c, cx, cy, ry, P, { spread: 1.1 })) +
      bounce(c, d, cy - ry, cy + ry, '#FFD870', 0.3);
    // diamond pattern of eyes, foreshortened on the volume
    const N = 6,
      M = 8,
      E = [];
    for (let j = 0; j <= M; j++)
      for (let i = 0; i <= N; i++) {
        const v = j / M,
          hv = Math.sqrt(Math.max(0, 1 - Math.pow(2 * v - 1, 2))) * 0.98,
          u = (i + (j % 2) * 0.5) / N - 0.5 - (j % 2 ? 0.04 : 0);
        if (Math.abs(u) > 0.5) continue;
        E.push({
          x: cx + rx * hv * Math.sin(u * Math.PI * 0.94),
          y: cy - ry + 2 + v * (2 * ry - 4),
          k: Math.cos(u * Math.PI) * hv,
          i: i,
          j: j,
        });
      }
    let grid = '',
      eyes = '';
    E.forEach((e) => {
      E.forEach((g) => {
        if (
          g.j === e.j + 1 &&
          Math.abs(g.x - e.x) < rx * 0.45 &&
          Math.abs(g.x - e.x) > 0.5
        )
          grid += 'M' + f(e.x) + ' ' + f(e.y) + 'L' + f(g.x) + ' ' + f(g.y);
      });
      if (e.k > 0.12)
        eyes +=
          path(
            'M' +
              f(e.x - 1.6 * e.k) +
              ' ' +
              f(e.y + 0.4) +
              'Q' +
              f(e.x) +
              ' ' +
              f(e.y - 1.8) +
              ' ' +
              f(e.x + 1.6 * e.k) +
              ' ' +
              f(e.y + 0.4) +
              'Q' +
              f(e.x) +
              ' ' +
              f(e.y + 1.2) +
              ' ' +
              f(e.x - 1.6 * e.k) +
              ' ' +
              f(e.y + 0.4) +
              'Z',
            '#7A4A0C',
            'opacity="' + f(0.7 * e.k) + '"',
          ) +
          circ(
            e.x - 0.5 * e.k,
            e.y - 0.6,
            0.55 * e.k,
            '#FFF4C8',
            'opacity="' + f(0.8 * e.k) + '"',
          );
    });
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      line(grid, '#8A5A10', 0.8, 'opacity=".55"') +
      line(
        grid,
        '#FFE9A0',
        0.5,
        'opacity=".35" transform="translate(-.5 -.6)"',
      ) +
      eyes +
      '</g>';
    s += spec(c, 42, 52, 4, 8, 15, 0.45, 0);
    return s;
  };
  SH.ananas = [51, 89, 19, 2.8];
  D.coco = function (c) {
    const R = rng(23),
      SHELL = ['#C49A72', '#8E5E3A', '#5E3A22', '#3A2214', '#1E1008'];
    const fibres = (cx, cy, rx, ry, n) =>
      speckle(
        R,
        n,
        [cx - rx, cy - ry, cx + rx, cy + ry],
        inEll(cx, cy, rx, ry),
        (x, y, Rr) => {
          const a = Rr() * 0.8 - 0.4 + Math.atan2(y - cy, x - cx) + 1.57,
            l = 1.6 + Rr() * 2.4;
          return line(
            'M' +
              f(x) +
              ' ' +
              f(y) +
              'l' +
              f(Math.cos(a) * l) +
              ' ' +
              f(Math.sin(a) * l),
            Rr() < 0.5 ? '#D8B48C' : '#2E1A0E',
            0.45,
            'opacity=".5"',
          );
        },
      );
    const w = ellipseD(64, 44, 21, 20);
    let s =
      path(w, vol(c, 64, 44, 21, SHELL)) +
      '<g clip-path="' +
      c.clip('<path d="' + w + '"/>') +
      '">' +
      fibres(64, 44, 21, 20, 90) +
      '</g>';
    s += spec(c, 56, 34, 5, 3, -35, 0.3, 0);
    const fx = 39,
      fy = 63,
      rx = 22,
      ry = 15;
    const dome = ellipseD(fx + 3, fy + 6, rx * 1.02, ry * 1.12, -6);
    s +=
      path(dome, vol(c, fx + 3, fy + 6, rx, SHELL, { k: 0.5 })) +
      '<g clip-path="' +
      c.clip('<path d="' + dome + '"/>') +
      '">' +
      fibres(fx + 3, fy + 8, rx, ry, 60) +
      '</g>';
    s += path(ellipseD(fx, fy, rx, ry, -6), '#4A2C18');
    s += path(
      ellipseD(fx, fy, rx * 0.94, ry * 0.92, -6),
      c.lin(fx - rx, fy - ry, fx + rx, fy + ry, [
        [0, '#FFFFFF'],
        [0.6, '#F8F4EC'],
        [1, '#E6DCCB'],
      ]),
    );
    // concave cavity: shade on the near (top-left) inner wall, light on the far wall
    s += path(
      ellipseD(fx + 0.6, fy + 0.6, rx * 0.72, ry * 0.66, -6),
      c.lin(fx - rx * 0.7, fy - ry * 0.7, fx + rx * 0.7, fy + ry * 0.7, [
        [0, '#B8AA94'],
        [0.35, '#E8E0D2'],
        [1, '#FFFFFF'],
      ]),
    );
    s += ell(fx + 6, fy + 4, 6, 2.2, '#FFFFFF', -6, 'opacity=".8"');
    return s;
  };
  SH.coco = [53, 89, 28, 2.8];
  D.litchi = function (c) {
    const R = rng(24),
      P = ['#FFC4C8', '#EE6A78', '#C83448', '#8E1A2C', '#560A16'];
    const d = ellipseD(65, 45, 19, 19.5);
    let s =
      path(d, vol(c, 65, 45, 19, P)) + bounce(c, d, 26, 64, '#F59098', 0.3);
    let bumps = '';
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 9; i++) {
        const u = (i + (j % 2) * 0.5) / 8 - 0.56 + (R() - 0.5) * 0.05,
          v = j / 8 - 0.5 + (R() - 0.5) * 0.05,
          x = 65 + u * 38,
          y = 45 + v * 38;
        if (!inEll(65, 45, 18, 18.5)(x, y)) continue;
        bumps +=
          path(
            'M' +
              f(x - 2) +
              ' ' +
              f(y + 1) +
              'L' +
              f(x) +
              ' ' +
              f(y - 1.8) +
              'L' +
              f(x + 2) +
              ' ' +
              f(y + 1) +
              'Z',
            '#6A0E1E',
            'opacity=".28"',
          ) + circ(x - 0.4, y - 0.4, 0.6, '#FFD8DC', 'opacity=".5"');
      }
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      bumps +
      '</g>' +
      spec(c, 57, 36, 5, 3, -35, 0.45, 0);
    // peeled fruit sitting in its open peel
    s += path(
      'M22 66C22 80 30 86 40 86C50 86 58 80 58 66C52 70 46 71 40 71C34 71 28 70 22 66Z',
      vol(c, 40, 72, 18, P, { k: 0.4 }),
    );
    const fl = ellipseD(40, 60, 15, 16.5);
    s += path(
      fl,
      c.rad(35, 54, 20, 33, 52, [
        [0, '#FFFFFF'],
        [0.4, '#F8F2EA'],
        [0.8, '#E6D8CE'],
        [1, '#D4C0B8'],
      ]),
    );
    s +=
      line('M33 48C30 56 31 66 36 74', '#FFFFFF', 0.6, 'opacity=".7"') +
      line('M44 46C48 54 48 66 44 75', '#CDB8B0', 0.6, 'opacity=".5"');
    s += path(
      'M22 66C28 70 34 71 40 71C46 71 52 70 58 66C56 72 48 76 40 76C32 76 24 72 22 66Z',
      '#E85A6A',
      'opacity=".9"',
    );
    s += spec(c, 34, 52, 4, 6, 20, 0.95, 0.9);
    return s;
  };
  SH.litchi = [52, 89, 27, 2.8];

  /* ───── fruits du verger ───── */
  function peachD(cx, cy, r) {
    const P = (a, b) => f(cx + r * a) + ' ' + f(cy + r * b);
    return (
      'M' +
      P(0.05, -0.86) +
      'C' +
      P(0.5, -1.06) +
      ' ' +
      P(1.04, -0.8) +
      ' ' +
      P(1.02, -0.02) +
      'C' +
      P(1.0, 0.66) +
      ' ' +
      P(0.54, 1.02) +
      ' ' +
      P(0, 1.02) +
      'C' +
      P(-0.56, 1.02) +
      ' ' +
      P(-1.0, 0.64) +
      ' ' +
      P(-1.0, -0.04) +
      'C' +
      P(-1.0, -0.74) +
      ' ' +
      P(-0.46, -1.0) +
      ' ' +
      P(0.05, -0.86) +
      'Z'
    );
  }
  D.peche = function (c) {
    const cx = 50,
      cy = 57,
      r = 28,
      d = peachD(cx, cy, r);
    let s = leaf(c, 52, 32, 80, 18, 8, P_LEAF, {
      bend: 0.14,
      nv: 5,
      gloss: 0.2,
    });
    s += path(
      d,
      c.lin(28, 84, 74, 30, [
        [0, '#FFD394'],
        [0.35, '#FDB070'],
        [0.62, '#F27E58'],
        [0.85, '#E05448'],
        [1, '#C83A3A'],
      ]),
    );
    s += path(d, shade(c, cx, cy, r, '#5A1410', { hi: 0.42, lo: 0.4 }));
    s += line(
      peachD(cx, cy, r * 0.965),
      c.lin(cx - r, cy - r, cx + r, cy + r, [
        [0, '#FFF0E0', 0],
        [0.55, '#FFF0E0', 0],
        [1, '#FFE4D0', 0.4],
      ]),
      1.6,
    ); // velvet: fuzz catches light at grazing angles
    s +=
      line(
        'M51 31.5C56 40 58 54 56 64C55 72 51 78 47 82',
        '#8A2A1A',
        1,
        'opacity=".32"',
      ) +
      line(
        'M50 32C55 41 57 54 55 64',
        '#FFE0C8',
        0.6,
        'opacity=".4" transform="translate(-.9 0)"',
      );
    s += spec(c, 38, 44, 9, 7, -30, 0.32, 0);
    s += line('M51 31C51 27 52 25 53.5 23.5', '#6A4A2A', 2.2);
    return s;
  };
  SH.peche = [52, 89, 26, 3];
  D.abricot = function (c) {
    const R = rng(31),
      d = peachD(64, 46, 19);
    let s =
      path(
        d,
        c.lin(48, 64, 80, 28, [
          [0, '#FFC878'],
          [0.5, '#F8A040'],
          [1, '#E46A2A'],
        ]),
      ) + path(d, shade(c, 64, 46, 19, '#6A2A08'));
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      speckle(
        R,
        22,
        [48, 30, 82, 64],
        () => true,
        (x, y, Rr) => circ(x, y, 0.35 + Rr() * 0.4, '#A0401A', 'opacity=".45"'),
      ) +
      '</g>';
    s +=
      line('M65 28C68 36 69 46 67 56', '#9A3A12', 0.9, 'opacity=".3"') +
      spec(c, 56, 37, 5, 3.6, -30, 0.35, 0);
    // half with the stone
    const fx = 38,
      fy = 64,
      rx = 19,
      ry = 16;
    s += path(
      ellipseD(fx + 3, fy + 5, rx * 1.03, ry * 1.08, -6),
      c.rad(fx - 4, fy, rx * 1.3, null, null, [
        [0, '#FFB050'],
        [0.7, '#E2782A'],
        [1, '#9A4A12'],
      ]),
    );
    s += path(
      ellipseD(fx, fy, rx, ry, -6),
      c.rad(fx - 4, fy - 4, rx * 1.1, null, null, [
        [0, '#FFD890'],
        [0.55, '#FFB850'],
        [1, '#F29A38'],
      ]),
    );
    s += path(
      ellipseD(fx + 0.5, fy + 0.5, 7.4, 6, -6),
      '#C87A3A',
      'opacity=".55"',
    );
    s += path(
      ellipseD(fx, fy, 6.8, 5.4, -6),
      c.rad(fx - 2, fy - 2, 7, null, null, [
        [0, '#C89070'],
        [0.6, '#8A5034'],
        [1, '#5A2E1A'],
      ]),
    );
    s += line(
      'M' +
        (fx - 4) +
        ' ' +
        (fy - 1) +
        'Q' +
        fx +
        ' ' +
        (fy + 1.6) +
        ' ' +
        (fx + 4) +
        ' ' +
        (fy - 1.4),
      '#3A1A0A',
      0.6,
      'opacity=".6"',
    );
    s += ell(fx - 9, fy - 6, 3.6, 1.6, '#FFFFFF', -20, 'opacity=".55"');
    return s;
  };
  SH.abricot = [52, 89, 27, 2.8];
  function appleD(cx, cy, r) {
    const P = (a, b) => f(cx + r * a) + ' ' + f(cy + r * b);
    return (
      'M' +
      P(0, -0.74) +
      'C' +
      P(0.24, -0.96) +
      ' ' +
      P(0.82, -0.98) +
      ' ' +
      P(0.98, -0.42) +
      'C' +
      P(1.1, 0.1) +
      ' ' +
      P(0.9, 0.74) +
      ' ' +
      P(0.5, 0.96) +
      'C' +
      P(0.3, 1.06) +
      ' ' +
      P(0.12, 0.98) +
      ' ' +
      P(0, 0.94) +
      'C' +
      P(-0.12, 0.98) +
      ' ' +
      P(-0.3, 1.06) +
      ' ' +
      P(-0.5, 0.96) +
      'C' +
      P(-0.9, 0.74) +
      ' ' +
      P(-1.1, 0.1) +
      ' ' +
      P(-0.98, -0.42) +
      'C' +
      P(-0.82, -0.98) +
      ' ' +
      P(-0.24, -0.96) +
      ' ' +
      P(0, -0.74) +
      'Z'
    );
  }
  D.pomme = function (c) {
    const R = rng(32),
      cx = 50,
      cy = 58,
      r = 28,
      d = appleD(cx, cy, r);
    let s = path(
      d,
      c.lin(26, 80, 76, 34, [
        [0, '#8EC03E'],
        [0.5, '#B6DA5E'],
        [0.85, '#D8E06A'],
        [1, '#E8C860'],
      ]),
    );
    s += path(d, shade(c, cx, cy, r, '#1E4A0A', { hi: 0.5 }));
    s += bounce(c, d, 40, 86, '#D8F0A0', 0.32);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      speckle(
        R,
        40,
        [22, 30, 78, 86],
        () => true,
        (x, y, Rr) => circ(x, y, 0.3 + Rr() * 0.3, '#F6FFD8', 'opacity=".6"'),
      ) +
      '</g>';
    s += path(
      ellipseD(cx + 0.5, cy - r * 0.72, 7, 2.6),
      c.rad(
        0.5,
        0.4,
        0.6,
        null,
        null,
        [
          [0, '#4E7A1A', 0.55],
          [1, '#4E7A1A', 0],
        ],
        true,
      ),
    );
    s += line(
      'M50.5 38C50.5 33 52 28 55 24.5',
      c.lin(50, 38, 55, 24, [
        [0, '#4A2E16'],
        [1, '#8A6A3E'],
      ]),
      2.2,
    );
    s += leaf(c, 54, 27, 74, 18, 6.8, P_LEAF, {
      bend: -0.16,
      nv: 4,
      gloss: 0.25,
    });
    s += spec(c, 37, 44, 4.6, 8, 25, 0.75, 0.85);
    return s;
  };
  SH.pomme = [52, 89.5, 25, 3];
  D.poire = function (c) {
    const R = rng(33);
    const d =
      'M50 22C55 22 58 27 59 34C60 42 66 47 70 55C77 68 72 86 50 86C28 86 23 68 30 55C34 47 40 42 41 34C42 27 45 22 50 22Z';
    let s = path(
      d,
      c.lin(30, 86, 70, 26, [
        [0, '#B8B23A'],
        [0.45, '#D8D060'],
        [0.8, '#E8D670'],
        [1, '#E2A860'],
      ]),
    );
    s += path(d, shade(c, 48, 60, 30, '#4A4008', { hi: 0.5 }));
    s += bounce(c, d, 50, 86, '#F0EC9A', 0.3);
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      speckle(
        R,
        60,
        [24, 22, 76, 86],
        () => true,
        (x, y, Rr) =>
          circ(
            x,
            y,
            0.3 + Rr() * 0.35,
            Rr() < 0.7 ? '#8A6A2A' : '#FFF8D0',
            'opacity=".45"',
          ),
      ) +
      '</g>';
    s +=
      line(
        'M50.5 22.5C50 17 51.5 13 55 10',
        c.lin(50, 22, 55, 10, [
          [0, '#4A2E16'],
          [1, '#8A6A3E'],
        ]),
        2.2,
      ) + leaf(c, 53, 14, 72, 10, 5.6, P_LEAF, { bend: 0.2, nv: 3 });
    s += spec(c, 38, 62, 4.5, 9, 18, 0.55, 0.7);
    return s;
  };
  SH.poire = [52, 89.5, 23, 3];

  /* ───── vanille, chocolat, café, caramel ───── */
  /* a long tapered pod along a curved spine: thickness profile + lit edge + glossy streak + wrinkles */
  function pod(c, pts, w, P, o) {
    o = o || {};
    const n = pts.length,
      L = [],
      Rr = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(n - 1, i + 1)],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy) || 1,
        t = i / (n - 1);
      const hw =
        w *
        Math.pow(
          Math.sin(Math.PI * clamp(0.04 + t * 0.92, 0, 1)),
          o.taper || 0.45,
        );
      L.push([pts[i][0] - (dy / l) * hw, pts[i][1] + (dx / l) * hw]);
      Rr.push([pts[i][0] + (dy / l) * hw, pts[i][1] - (dx / l) * hw]);
    }
    const d = smoothClosed(L.concat(Rr.slice().reverse()));
    const m = pts[Math.floor(n / 2)],
      nx = -(pts[n - 1][1] - pts[0][1]),
      ny = pts[n - 1][0] - pts[0][0],
      nl = Math.hypot(nx, ny);
    const k = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1,
      ux = (nx / nl) * k,
      uy = (ny / nl) * k;
    let s = path(
      d,
      c.lin(m[0] + ux * w, m[1] + uy * w, m[0] - ux * w, m[1] - uy * w, [
        [0, P[0]],
        [0.3, P[1]],
        [0.6, P[2]],
        [1, P[4]],
      ]),
    );
    const spine = pts.map((p, i) => [
      p[0] + ux * w * 0.4 * Math.sin((Math.PI * i) / (n - 1)),
      p[1] + uy * w * 0.4 * Math.sin((Math.PI * i) / (n - 1)),
    ]);
    s += line(
      smoothOpen(spine.slice(1, n - 1)),
      o.streak || '#FFFFFF',
      w * 0.32,
      'opacity="' + (o.streakA || 0.35) + '"',
    );
    if (o.wrinkles) {
      const W = rng(o.seed || 3);
      let wr = '';
      for (let i = 0; i < o.wrinkles; i++) {
        const t0 = 0.08 + W() * 0.74,
          i0 = Math.floor(t0 * (n - 1)),
          i1 = Math.min(n - 1, i0 + 2),
          off = (W() - 0.5) * w * 1.1;
        const p0 = pts[i0],
          p1 = pts[i1];
        wr +=
          'M' +
          f(p0[0] - ux * off) +
          ' ' +
          f(p0[1] - uy * off) +
          'L' +
          f(p1[0] - ux * off * 0.8) +
          ' ' +
          f(p1[1] - uy * off * 0.8);
      }
      s += line(wr, '#000000', 0.5, 'opacity=".28"');
    }
    return { s: s, d: d };
  }
  const arc = (x0, y0, x1, y1, bend, n) => {
    const out = [],
      nx = -(y1 - y0),
      ny = x1 - x0;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1),
        b = bend * 4 * t * (1 - t);
      out.push([x0 + (x1 - x0) * t + nx * b, y0 + (y1 - y0) * t + ny * b]);
    }
    return out;
  };
  D.vanille = function (c) {
    const P = ['#A07A5E', '#62402A', '#3E2416', '#24140A', '#120804'];
    let s = '';
    const A = pod(c, arc(14, 78, 82, 30, 0.05, 16), 5.6, P, {
      wrinkles: 10,
      seed: 4,
      streak: '#E0B898',
      streakA: 0.4,
    });
    const B = pod(c, arc(20, 86, 88, 44, -0.04, 16), 5.4, P, {
      wrinkles: 10,
      seed: 5,
      streak: '#E0B898',
      streakA: 0.4,
    });
    const C2 = pod(c, arc(10, 66, 72, 22, 0.03, 16), 5, P, {
      wrinkles: 9,
      seed: 7,
      streak: '#E0B898',
      streakA: 0.35,
    });
    s += C2.s + B.s + A.s;
    // the split pod: seeds glistening in the open seam
    s +=
      path(ellipseD(47, 55, 10, 2.2, -35), '#140804') +
      speckle(
        rng(6),
        30,
        [36, 48, 58, 62],
        inEll(47, 55, 9.4, 1.8, -35),
        (x, y) => circ(x, y, 0.38, '#6A4630', 'opacity=".95"'),
      );
    s += ell(45.6, 53.8, 7, 0.55, '#F0D0B0', -35, 'opacity=".55"');
    // vanilla orchid: five waxy tepals, a ruffled trumpet lip
    const fx = 70,
      fy = 30,
      FP = ['#FFFEF6', '#FBF4D2', '#EEE0A0', '#CDBA6A', '#8E7C36'];
    [
      [-160, 17, 6.4],
      [-95, 18, 6.2],
      [-25, 17, 6.2],
      [35, 15, 5.6],
      [155, 15, 5.6],
    ].forEach((q) => {
      const a = rad(q[0]);
      s += leaf(
        c,
        fx,
        fy,
        fx + Math.cos(a) * q[1],
        fy + Math.sin(a) * q[1],
        q[2],
        FP,
        {
          veins: true,
          nv: 0,
          ribW: 0.5,
          veinA: 0.6,
          vein: '#FFFFFF',
          base: 0.5,
          shape: 0.75,
        },
      );
    });
    s += path(
      ellipseD(fx + 2, fy + 2.6, 7.6, 6.4, 30),
      c.rad(fx + 1, fy + 1, 8, null, null, [
        [0, '#E8B830'],
        [0.45, '#F2DA80'],
        [1, '#FFF6D0'],
      ]),
    );
    s += line(
      rotD(ellipseD(fx + 2, fy + 2.6, 7.6, 6.4, 30), 0, 0, 0),
      '#D8C27A',
      0.5,
      'opacity=".6"',
    );
    s += path(
      ellipseD(fx + 1.2, fy + 1.6, 2.6, 2, 30),
      '#B88A20',
      'opacity=".75"',
    );
    return s;
  };
  SH.vanille = [50, 89, 34, 2.4];
  D.chocolat = function (c) {
    const P = ['#B07A5C', '#7A4A32', '#5A321E', '#3A1E10', '#200E06'];
    let s = '';
    // slab with thickness (right and bottom faces), squares with bevels, one broken corner
    const x0 = 20,
      y0 = 20,
      W = 56,
      H = 64,
      th = 6;
    const outline =
      'M' +
      x0 +
      ' ' +
      y0 +
      'L' +
      (x0 + W) +
      ' ' +
      y0 +
      'L' +
      (x0 + W) +
      ' ' +
      (y0 + H - 14) +
      'L' +
      (x0 + W - 7) +
      ' ' +
      (y0 + H - 10) +
      'L' +
      (x0 + W - 12) +
      ' ' +
      (y0 + H - 3) +
      'L' +
      (x0 + W - 21) +
      ' ' +
      (y0 + H) +
      'L' +
      x0 +
      ' ' +
      (y0 + H) +
      'Z';
    s += path(
      moveD(outline, th * 0.7, th, 1),
      c.lin(x0, y0, x0 + W + th, y0 + H + th, [
        [0, P[3]],
        [1, P[4]],
      ]),
    );
    s += path(
      outline,
      c.lin(x0, y0, x0 + W, y0 + H, [
        [0, P[1]],
        [0.6, P[2]],
        [1, P[3]],
      ]),
    );
    const cw = W / 2,
      ch = H / 3,
      b = 3.2;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 2; i++) {
        if (i === 1 && j === 2) continue;
        const x = x0 + i * cw + 2.6,
          y = y0 + j * ch + 2.6,
          w = cw - 5.2,
          h = ch - 5.2;
        s += path(
          'M' +
            x +
            ' ' +
            y +
            'h' +
            w +
            'l' +
            -b +
            ' ' +
            b +
            'h' +
            -(w - 2 * b) +
            'v' +
            (h - 2 * b) +
            'l' +
            -b +
            ' ' +
            b +
            'Z',
          P[0],
        );
        s += path(
          'M' +
            (x + w) +
            ' ' +
            (y + h) +
            'h' +
            -w +
            'l' +
            b +
            ' ' +
            -b +
            'h' +
            (w - 2 * b) +
            'v' +
            -(h - 2 * b) +
            'l' +
            b +
            ' ' +
            -b +
            'Z',
          P[4],
        );
        s += path(
          'M' +
            (x + b) +
            ' ' +
            (y + b) +
            'h' +
            (w - 2 * b) +
            'v' +
            (h - 2 * b) +
            'h' +
            -(w - 2 * b) +
            'Z',
          c.lin(x, y, x + w, y + h, [
            [0, '#8A563A'],
            [1, P[2]],
          ]),
        );
        s += line(
          'M' + (x + 0.4) + ' ' + (y + 0.4) + 'h' + (w - 0.8),
          '#E8C0A0',
          0.6,
          'opacity=".55"',
        );
      }
    // broken square: rough fracture, matte inside
    const bx = x0 + cw + 2.6,
      by = y0 + 2 * ch + 2.6;
    s += path(
      'M' +
        bx +
        ' ' +
        by +
        'h' +
        (cw - 5.2) +
        'v' +
        (ch - 18) +
        'l-5 3l-4 5l-6 2.6l-3.6 3.4h' +
        -(cw - 23) +
        'Z',
      c.lin(bx, by, bx + cw, by + ch, [
        [0, '#7E4C32'],
        [1, '#4A2816'],
      ]),
    );
    s += line(
      'M' +
        (x0 + W) +
        ' ' +
        (y0 + H - 14) +
        'L' +
        (x0 + W - 7) +
        ' ' +
        (y0 + H - 10) +
        'L' +
        (x0 + W - 12) +
        ' ' +
        (y0 + H - 3) +
        'L' +
        (x0 + W - 21) +
        ' ' +
        (y0 + H),
      '#9A6A4E',
      0.8,
      'opacity=".7"',
    );
    s += path(
      outline,
      c.lin(x0, y0, x0 + W * 0.7, y0 + H * 0.7, [
        [0, '#FFFFFF', 0.22],
        [0.35, '#FFFFFF', 0.04],
        [1, '#FFFFFF', 0],
      ]),
    );
    // a small shard in front
    s +=
      path(
        'M70 80l9-5l6 4l-3 7l-9 1Z',
        c.lin(70, 75, 85, 87, [
          [0, '#8A563A'],
          [1, '#2A140A'],
        ]),
      ) + line('M70 80l9-5l6 4', '#C8987A', 0.6, 'opacity=".6"');
    return s;
  };
  SH.chocolat = [52, 89.5, 34, 2.6];
  D.cacao = function (c) {
    const P = ['#F2B070', '#D07A36', '#A04E1E', '#6A2A0E', '#3A1406'];
    const d =
      'M20 58C22 42 40 28 62 27C76 27 86 33 86 40C86 50 72 66 50 72C34 76 19 70 20 58Z';
    let s =
      path(d, vol(c, 52, 46, 36, P, { k: 0.9 })) +
      bounce(c, d, 30, 74, '#F0A060', 0.25);
    // ridges following the pod from tip to tip
    let rg = '';
    for (let i = -3; i <= 3; i++) {
      const o = i * 4.4;
      rg +=
        'M22 ' +
        f(60 + o * 0.2) +
        'C' +
        f(36) +
        ' ' +
        f(40 + o) +
        ' ' +
        f(64) +
        ' ' +
        f(32 + o * 0.9) +
        ' ' +
        f(85) +
        ' ' +
        f(39 + o * 0.1);
    }
    s +=
      '<g clip-path="' +
      c.clip('<path d="' + d + '"/>') +
      '">' +
      line(rg, '#4A1A06', 1.4, 'opacity=".32"') +
      line(rg, '#FFD0A0', 0.7, 'opacity=".3" transform="translate(-.6 -1)"') +
      '</g>';
    s += spec(c, 46, 36, 10, 3.4, -18, 0.42, 0);
    s += line('M85 39C88 37 91 36 93 36', '#5A4A22', 2.4);
    // two beans in front
    [
      [40, 80, 9, 5.2, -10],
      [58, 82, 8.4, 5, 14],
    ].forEach((q) => {
      const e = ellipseD(q[0], q[1], q[2], q[3], q[4]);
      s += path(
        e,
        vol(c, q[0], q[1], q[2], [
          '#B07A60',
          '#6E3A26',
          '#4A2216',
          '#2E1208',
          '#180804',
        ]),
      );
      s += line(
        rotD(
          'M' +
            (q[0] - q[2] * 0.7) +
            ' ' +
            q[1] +
            'Q' +
            q[0] +
            ' ' +
            (q[1] + 1) +
            ' ' +
            (q[0] + q[2] * 0.7) +
            ' ' +
            q[1],
          q[4],
          q[0],
          q[1],
        ),
        '#1A0804',
        0.6,
        'opacity=".6"',
      );
      s += spec(
        c,
        q[0] - q[2] * 0.3,
        q[1] - q[3] * 0.4,
        q[2] * 0.36,
        q[3] * 0.2,
        q[4],
        0.6,
        0,
      );
    });
    return s;
  };
  SH.cacao = [52, 88.5, 30, 2.4];
  D.noisette = function (c) {
    const P = ['#E2B48A', '#B07A4A', '#80502A', '#563014', '#2E180A'];
    let s = '';
    const nut = (cx, cy, r, deg) => {
      const d = rotD(
        'M' +
          cx +
          ' ' +
          (cy - r * 1.18) +
          'C' +
          (cx + r * 0.3) +
          ' ' +
          (cy - r * 1.02) +
          ' ' +
          (cx + r * 1.02) +
          ' ' +
          (cy - r * 0.62) +
          ' ' +
          (cx + r) +
          ' ' +
          (cy + r * 0.1) +
          'C' +
          (cx + r * 0.98) +
          ' ' +
          (cy + r * 0.74) +
          ' ' +
          (cx + r * 0.52) +
          ' ' +
          (cy + r) +
          ' ' +
          cx +
          ' ' +
          (cy + r) +
          'C' +
          (cx - r * 0.52) +
          ' ' +
          (cy + r) +
          ' ' +
          (cx - r * 0.98) +
          ' ' +
          (cy + r * 0.74) +
          ' ' +
          (cx - r) +
          ' ' +
          (cy + r * 0.1) +
          'C' +
          (cx - r * 1.02) +
          ' ' +
          (cy - r * 0.62) +
          ' ' +
          (cx - r * 0.3) +
          ' ' +
          (cy - r * 1.02) +
          ' ' +
          cx +
          ' ' +
          (cy - r * 1.18) +
          'Z',
        deg,
        cx,
        cy,
      );
      let o =
        path(d, vol(c, cx, cy, r, P)) +
        bounce(c, d, cy - r, cy + r, '#E8B888', 0.28);
      let st = '';
      for (let k = -3; k <= 3; k++)
        st += rotD(
          'M' +
            cx +
            ' ' +
            (cy - r * 1.1) +
            'Q' +
            (cx + k * r * 0.32) +
            ' ' +
            (cy - r * 0.2) +
            ' ' +
            (cx + k * r * 0.26) +
            ' ' +
            (cy + r * 0.5),
          deg,
          cx,
          cy,
        );
      o +=
        '<g clip-path="' +
        c.clip('<path d="' + d + '"/>') +
        '">' +
        line(st, '#4A2810', 0.55, 'opacity=".35"') +
        path(
          rotD(ellipseD(cx, cy + r * 0.86, r * 0.82, r * 0.42), deg, cx, cy),
          c.rad(cx, cy + r * 0.8, r * 0.8, null, null, [
            [0, '#F2DEC0'],
            [0.7, '#D8BC94'],
            [1, '#B8966A'],
          ]),
        ) +
        '</g>';
      o += speckle(
        rng(cx | 0),
        14,
        [cx - r, cy + r * 0.5, cx + r, cy + r * 1.2],
        inEll(cx, cy + r * 0.86, r * 0.7, r * 0.3),
        (x, y) => circ(x, y, 0.4, '#8A6A40', 'opacity=".5"'),
      );
      o += spec(
        c,
        cx - r * 0.38,
        cy - r * 0.42,
        r * 0.28,
        r * 0.18,
        -35,
        0.7,
        0.8,
      );
      return o;
    };
    s += leaf(
      c,
      58,
      40,
      84,
      22,
      9,
      ['#E2EFB8', '#A8C870', '#749A44', '#4E7228', '#2E4A16'],
      { serr: 0.45, teeth: 7, bend: -0.1, nv: 4 },
    );
    s += nut(64, 62, 15, 18) + nut(38, 66, 17, -8);
    return s;
  };
  SH.noisette = [52, 87.5, 30, 2.8];
  D.cafe = function (c) {
    const P = ['#A87A5A', '#6A4028', '#4A2A18', '#2E180C', '#160A04'];
    let s = '';
    const bean = (cx, cy, rx, ry, deg, crease) => {
      const d = ellipseD(cx, cy, rx, ry, deg);
      let o =
        path(d, vol(c, cx, cy, Math.max(rx, ry), P)) +
        bounce(c, d, cy - ry, cy + ry, '#9A6A4A', 0.25);
      if (crease) {
        const cr = rotD(
          'M' +
            (cx - rx * 0.82) +
            ' ' +
            (cy + 1) +
            'C' +
            (cx - rx * 0.3) +
            ' ' +
            (cy - 3.2) +
            ' ' +
            (cx + rx * 0.25) +
            ' ' +
            (cy + 3.4) +
            ' ' +
            (cx + rx * 0.82) +
            ' ' +
            (cy - 0.8),
          deg,
          cx,
          cy,
        );
        o +=
          line(cr, '#120602', 2, 'opacity=".85"') +
          line(
            cr,
            '#C89A78',
            0.7,
            'opacity=".55" transform="translate(-.5 -1.1)"',
          );
      }
      o += spec(
        c,
        cx - rx * 0.35,
        cy - ry * 0.42,
        rx * 0.36,
        ry * 0.2,
        deg,
        0.75,
        0.8,
      );
      return o;
    };
    s +=
      bean(66, 50, 15, 11, -32, false) +
      bean(36, 56, 14, 10.5, 24, false) +
      bean(52, 70, 19, 13.5, -12, true);
    return s;
  };
  SH.cafe = [52, 86.5, 30, 2.6];
  D.caramel = function (c) {
    let s = '';
    const cube = (x, y, a, h) => {
      // iso cube: top rhombus, left + right faces, softened edges
      const t = [
        [x, y],
        [x + a, y - a * 0.5],
        [x + 2 * a, y],
        [x + a, y + a * 0.5],
      ];
      const top = smoothClosed([
        t[0],
        [x + a * 0.5, y - a * 0.25],
        t[1],
        [x + a * 1.5, y - a * 0.25],
        t[2],
        [x + a * 1.5, y + a * 0.25],
        t[3],
        [x + a * 0.5, y + a * 0.25],
      ]);
      const L =
        'M' +
        f(x) +
        ' ' +
        f(y + 1) +
        'L' +
        f(x + a) +
        ' ' +
        f(y + a * 0.5 + 1) +
        'L' +
        f(x + a) +
        ' ' +
        f(y + a * 0.5 + h) +
        'Q' +
        f(x + a * 0.4) +
        ' ' +
        f(y + h + a * 0.3) +
        ' ' +
        f(x + 0.6) +
        ' ' +
        f(y + h - 1.5) +
        'Z';
      const Rf =
        'M' +
        f(x + a) +
        ' ' +
        f(y + a * 0.5 + 1) +
        'L' +
        f(x + 2 * a) +
        ' ' +
        f(y + 1) +
        'L' +
        f(x + 2 * a - 0.6) +
        ' ' +
        f(y + h - 1.5) +
        'Q' +
        f(x + a * 1.6) +
        ' ' +
        f(y + h + a * 0.3) +
        ' ' +
        f(x + a) +
        ' ' +
        f(y + a * 0.5 + h) +
        'Z';
      let o = path(
        L,
        c.lin(x, y, x + a, y + h, [
          [0, '#D98A36'],
          [0.55, '#B0621A'],
          [1, '#7A3A0A'],
        ]),
      );
      o += path(
        Rf,
        c.lin(x + a, y, x + 2 * a, y + h, [
          [0, '#8E4810'],
          [1, '#56240A'],
        ]),
      );
      o += path(
        top,
        c.lin(x, y - a * 0.5, x + 2 * a, y + a * 0.5, [
          [0, '#FBD69A'],
          [0.5, '#EAAA52'],
          [1, '#C8822E'],
        ]),
      );
      o += line(
        'M' +
          f(x + 1) +
          ' ' +
          f(y + 1.2) +
          'L' +
          f(x + a) +
          ' ' +
          f(y + a * 0.5 + 1.2) +
          'L' +
          f(x + 2 * a - 1) +
          ' ' +
          f(y + 1.2),
        '#FFF0C8',
        0.9,
        'opacity=".8"',
      );
      o += circ(
        x + a * 0.55,
        y + a * 0.5 + h * 0.35,
        a * 0.16,
        c.rad(
          0.5,
          0.5,
          0.5,
          null,
          null,
          [
            [0, '#FFD890', 0.7],
            [1, '#FFD890', 0],
          ],
          true,
        ),
      ); // inner glow (translucency)
      o += ell(
        x + a * 0.6,
        y - a * 0.05,
        a * 0.32,
        a * 0.1,
        '#FFFFFF',
        -26,
        'opacity=".75"',
      );
      return o;
    };
    s += cube(48, 46, 17, 26) + cube(18, 58, 16, 24);
    // a ribbon of caramel running down the front face
    s += path(
      'M60 61C62 66 61 72 63 77C64 80 67 80 67.5 77C68 72 66 66 68 60Z',
      c.lin(60, 60, 68, 80, [
        [0, '#F0A840'],
        [1, '#B8600E'],
      ]),
    );
    s += ell(63.5, 66, 0.8, 3, '#FFF0C8', 0, 'opacity=".75"');
    return s;
  };
  SH.caramel = [52, 87, 33, 2.6];

  /* ───── plantes, fleurs, épices ───── */
  const P_MINT = ['#C8F2D6', '#6ECC9A', '#2E9E6C', '#1A6E48', '#0C3E28'];
  D.menthe = function (c) {
    let s = line(
      'M51 92C50.5 76 50 60 50 30',
      c.lin(50, 92, 50, 30, [
        [0, '#2E6E46'],
        [1, '#6EB27E'],
      ]),
      2.2,
    );
    // three pairs of broad, quilted, finely toothed leaves, opening almost flat
    [
      [78, 32, 12.5, 15],
      [56, 26, 10.5, 14],
      [39, 18, 7.5, 12],
    ].forEach((q) => {
      const y = q[0],
        L = q[1],
        w = q[2],
        up = q[3];
      s += leaf(c, 49, y, 49 - L, y - up, w, P_MINT, {
        serr: 0.16,
        teeth: 11,
        bend: 0.16,
        nv: 5,
        veinA: 0.6,
        veinW: 0.6,
        gloss: 0.12,
        shape: 0.7,
        base: 0.42,
      });
      s += leaf(c, 51, y, 51 + L, y - up, w, P_MINT, {
        serr: 0.16,
        teeth: 11,
        bend: -0.16,
        nv: 5,
        veinA: 0.6,
        veinW: 0.6,
        gloss: 0.12,
        shape: 0.7,
        base: 0.42,
      });
    });
    s +=
      leaf(c, 50, 31, 44, 14, 4.6, P_MINT, {
        serr: 0.14,
        teeth: 8,
        bend: 0.12,
        nv: 3,
        shape: 0.7,
      }) +
      leaf(c, 50, 31, 57, 13, 4.6, P_MINT, {
        serr: 0.14,
        teeth: 8,
        bend: -0.12,
        nv: 3,
        shape: 0.7,
      });
    return s;
  };
  SH.menthe = [52, 90, 22, 2.2, 0.8];
  const P_BASIL = ['#B8E6A0', '#5EB04E', '#2E8034', '#1A5A22', '#0C3412'];
  D.basilic = function (c) {
    let s = line('M51 92C51 80 50 66 50 50', '#3E7A34', 2.4);
    s += leaf(c, 49, 60, 16, 70, 15, P_BASIL, {
      bend: -0.12,
      nv: 5,
      gloss: 0.45,
      shape: 0.75,
      veinA: 0.45,
    });
    s += leaf(c, 51, 58, 86, 60, 15, P_BASIL, {
      bend: 0.14,
      nv: 5,
      gloss: 0.45,
      shape: 0.75,
      veinA: 0.45,
    });
    s += leaf(c, 49, 48, 24, 28, 11, P_BASIL, {
      bend: 0.1,
      nv: 4,
      gloss: 0.4,
      shape: 0.75,
    });
    s += leaf(c, 51, 47, 74, 24, 11, P_BASIL, {
      bend: -0.1,
      nv: 4,
      gloss: 0.4,
      shape: 0.75,
    });
    s += leaf(c, 50, 46, 50, 18, 7, P_BASIL, {
      nv: 3,
      gloss: 0.35,
      shape: 0.75,
    });
    return s;
  };
  SH.basilic = [52, 89, 18, 2, 0.7];
  D.gingembre = function (c) {
    const P = ['#F6E2B4', '#E0BC80', '#C09050', '#8A6230', '#4E3416'];
    let s = '';
    const lobes = [
      [30, 64, 16, 11, -20],
      [52, 58, 18, 13, 10],
      [70, 46, 12, 9, -50],
      [74, 66, 12, 9, 20],
      [42, 46, 9, 7, -60],
    ];
    lobes.forEach((q) => {
      const d = ellipseD(q[0], q[1], q[2], q[3], q[4]);
      s +=
        path(d, vol(c, q[0], q[1], Math.max(q[2], q[3]), P)) +
        bounce(c, d, q[1] - q[3], q[1] + q[3], '#F0D8A8', 0.25);
      let rings = '';
      for (let k = -2; k <= 2; k++) {
        const x = q[0] + k * q[2] * 0.36;
        rings += rotD(
          'M' +
            f(x) +
            ' ' +
            f(q[1] - q[3] * 0.9) +
            'Q' +
            f(x + 2.4) +
            ' ' +
            q[1] +
            ' ' +
            f(x) +
            ' ' +
            f(q[1] + q[3] * 0.9),
          q[4],
          q[0],
          q[1],
        );
      }
      s +=
        '<g clip-path="' +
        c.clip('<path d="' + d + '"/>') +
        '">' +
        line(rings, '#7A5428', 0.6, 'opacity=".38"') +
        '</g>';
      s += spec(
        c,
        q[0] - q[2] * 0.35,
        q[1] - q[3] * 0.45,
        q[2] * 0.3,
        q[3] * 0.16,
        q[4],
        0.45,
        0,
      );
    });
    // cut end: juicy pale flesh with its fibrous ring
    const cx = 17,
      cy = 68.5;
    s +=
      path(ellipseD(cx, cy, 4.6, 8, -20), '#C89A5A') +
      path(
        ellipseD(cx + 0.4, cy, 3.8, 7, -20),
        c.rad(cx, cy, 7, null, null, [
          [0, '#FFF6CC'],
          [0.65, '#F6E09A'],
          [1, '#E2C070'],
        ]),
      );
    s +=
      path(
        ellipseD(cx + 0.4, cy, 2.4, 4.6, -20),
        'none',
        'stroke="#D8B860" stroke-width=".5" stroke-dasharray=".8 .8"',
      ) + ell(cx - 1, cy - 3, 1, 2, '#FFFFFF', -20, 'opacity=".7"');
    return s;
  };
  SH.gingembre = [50, 81, 34, 2.6];
  D.rose = function (c) {
    const P = ['#FFE0EC', '#F6A2C2', '#E26A9A', '#B23A6C', '#6E1A3E'];
    let s = leaf(
      c,
      40,
      70,
      14,
      84,
      9,
      ['#C8E2A8', '#7EAE5E', '#4A7E38', '#2E5A24', '#183814'],
      { serr: 0.4, teeth: 8, bend: 0.1, nv: 4 },
    );
    s += leaf(
      c,
      60,
      72,
      86,
      82,
      8,
      ['#C8E2A8', '#7EAE5E', '#4A7E38', '#2E5A24', '#183814'],
      { serr: 0.4, teeth: 8, bend: -0.1, nv: 4 },
    );
    const cx = 50,
      cy = 50;
    // outer petals (cupped, back to front), each darker at the base and lit on its rolled edge
    const petal = (a, r0, r1, w, k) => {
      const A = rad(a),
        ux = Math.cos(A),
        uy = Math.sin(A) * 0.78,
        nx = -uy,
        ny = ux;
      const b0 = [cx + ux * r0, cy + uy * r0],
        tip = [cx + ux * r1, cy + uy * r1];
      const d =
        'M' +
        f(b0[0] - nx * w * 0.4) +
        ' ' +
        f(b0[1] - ny * w * 0.4) +
        'C' +
        f(b0[0] - nx * w * 1.2 + ux * 6) +
        ' ' +
        f(b0[1] - ny * w * 1.2 + uy * 6) +
        ' ' +
        f(tip[0] - nx * w) +
        ' ' +
        f(tip[1] - ny * w) +
        ' ' +
        f(tip[0]) +
        ' ' +
        f(tip[1]) +
        'C' +
        f(tip[0] + nx * w) +
        ' ' +
        f(tip[1] + ny * w) +
        ' ' +
        f(b0[0] + nx * w * 1.2 + ux * 6) +
        ' ' +
        f(b0[1] + ny * w * 1.2 + uy * 6) +
        ' ' +
        f(b0[0] + nx * w * 0.4) +
        ' ' +
        f(b0[1] + ny * w * 0.4) +
        'Z';
      return (
        path(
          d,
          c.lin(b0[0], b0[1], tip[0], tip[1], [
            [0, P[4 - k]],
            [0.6, P[2]],
            [1, P[1]],
          ]),
        ) +
        line(
          'M' +
            f(tip[0] - nx * w * 0.45) +
            ' ' +
            f(tip[1] - ny * w * 0.45) +
            'Q' +
            f(tip[0] + ux * 0.6) +
            ' ' +
            f(tip[1] + uy * 0.6) +
            ' ' +
            f(tip[0] + nx * w * 0.45) +
            ' ' +
            f(tip[1] + ny * w * 0.45),
          P[0],
          1,
          'opacity=".6"',
        )
      );
    };
    [
      [-120, 4, 26, 14, 1],
      [-60, 4, 26, 14, 1],
      [180, 4, 27, 13, 1],
      [0, 4, 27, 13, 1],
      [-90, 4, 22, 13, 0],
    ].forEach((q) => {
      s += petal(q[0], q[1], q[2], q[3], q[4]);
    });
    s += path(
      ellipseD(cx, cy + 2, 20, 15),
      vol(c, cx, cy + 2, 20, P, { k: 0.6 }),
    );
    [
      [150, 2, 24, 13, 0],
      [30, 2, 24, 13, 0],
      [100, 2, 22, 14, 0],
    ].forEach((q) => {
      s += petal(q[0], q[1], q[2], q[3], q[4]);
    });
    // the inner spiral
    s += path(
      ellipseD(cx, cy - 1, 11, 8),
      c.rad(cx - 2, cy - 3, 12, null, null, [
        [0, P[1]],
        [0.6, P[2]],
        [1, P[3]],
      ]),
    );
    s += line(
      'M' +
        (cx - 7) +
        ' ' +
        (cy + 1) +
        'C' +
        (cx - 7) +
        ' ' +
        (cy - 7) +
        ' ' +
        (cx + 7) +
        ' ' +
        (cy - 8) +
        ' ' +
        (cx + 8) +
        ' ' +
        (cy - 1) +
        'C' +
        (cx + 8) +
        ' ' +
        (cy + 4) +
        ' ' +
        (cx - 1) +
        ' ' +
        (cy + 5) +
        ' ' +
        (cx - 3) +
        ' ' +
        cy +
        'C' +
        (cx - 4) +
        ' ' +
        (cy - 3) +
        ' ' +
        (cx + 2) +
        ' ' +
        (cy - 5) +
        ' ' +
        (cx + 4) +
        ' ' +
        (cy - 2),
      P[4],
      1.1,
      'opacity=".55"',
    );
    s += line(
      'M' +
        (cx - 6) +
        ' ' +
        cy +
        'C' +
        (cx - 6) +
        ' ' +
        (cy - 6) +
        ' ' +
        (cx + 6) +
        ' ' +
        (cy - 7) +
        ' ' +
        (cx + 7) +
        ' ' +
        (cy - 1.6),
      P[0],
      0.8,
      'opacity=".7"',
    );
    s += path(
      'M' +
        (cx - 20) +
        ' ' +
        (cy + 4) +
        'C' +
        (cx - 14) +
        ' ' +
        (cy + 16) +
        ' ' +
        (cx + 14) +
        ' ' +
        (cy + 16) +
        ' ' +
        (cx + 20) +
        ' ' +
        (cy + 4) +
        'C' +
        (cx + 12) +
        ' ' +
        (cy + 10) +
        ' ' +
        (cx - 12) +
        ' ' +
        (cy + 10) +
        ' ' +
        (cx - 20) +
        ' ' +
        (cy + 4) +
        'Z',
      P[1],
      'opacity=".55"',
    );
    return s;
  };
  SH.rose = [51, 87, 30, 2.2, 0.8];
  const P_TEA = ['#DDEEB0', '#9CC460', '#6A9A34', '#44701E', '#24420E'];
  D['the-vert'] = function (c) {
    let s = line(
      'M46 92C48 78 50 64 54 44C56 34 58 26 60 18',
      c.lin(46, 92, 60, 18, [
        [0, '#5A6E2A'],
        [1, '#9AB85E'],
      ]),
      2,
    );
    s += leaf(c, 50, 68, 16, 50, 11, P_TEA, {
      serr: 0.22,
      teeth: 14,
      bend: -0.12,
      nv: 6,
      gloss: 0.35,
    });
    s += leaf(c, 53, 52, 86, 40, 10, P_TEA, {
      serr: 0.22,
      teeth: 14,
      bend: 0.12,
      nv: 6,
      gloss: 0.35,
    });
    // the bud: slim, silvery-downy
    s += leaf(
      c,
      58,
      34,
      60,
      8,
      4.6,
      ['#F2F8DC', '#D2E6A8', '#A6C878', '#789E4E', '#4E7030'],
      { nv: 0, veinA: 0.3, shape: 0.7 },
    );
    s += line('M58.5 30C59 22 59.6 15 60 9', '#FFFFFF', 0.8, 'opacity=".55"');
    return s;
  };
  SH['the-vert'] = [50, 90, 18, 2, 0.6];
  D.cannelle = function (c) {
    const P = ['#E2A070', '#B4683A', '#8A4422', '#5E2A12', '#341406'];
    let s = '';
    const stick = (x0, y0, x1, y1, r) => {
      const L = Math.hypot(x1 - x0, y1 - y0),
        ux = (x1 - x0) / L,
        uy = (y1 - y0) / L,
        nx = -uy,
        ny = ux,
        k = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1;
      const a = [x0 + nx * r, y0 + ny * r],
        b = [x1 + nx * r, y1 + ny * r],
        cc = [x1 - nx * r, y1 - ny * r],
        d0 = [x0 - nx * r, y0 - ny * r];
      const body =
        'M' +
        f(a[0]) +
        ' ' +
        f(a[1]) +
        'L' +
        f(b[0]) +
        ' ' +
        f(b[1]) +
        'L' +
        f(cc[0]) +
        ' ' +
        f(cc[1]) +
        'L' +
        f(d0[0]) +
        ' ' +
        f(d0[1]) +
        'Z';
      const m = [(x0 + x1) / 2, (y0 + y1) / 2];
      let o = path(
        body,
        c.lin(
          m[0] + nx * r * k,
          m[1] + ny * r * k,
          m[0] - nx * r * k,
          m[1] - ny * r * k,
          [
            [0, P[0]],
            [0.3, P[1]],
            [0.65, P[2]],
            [1, P[4]],
          ],
        ),
      );
      let bark = '';
      const R = rng((x0 * 7) | 0);
      for (let i = 0; i < 9; i++) {
        const t0 = R() * 0.7,
          t1 = t0 + 0.12 + R() * 0.2,
          off = (R() - 0.5) * r * 1.5;
        bark +=
          'M' +
          f(x0 + ux * L * t0 + nx * off) +
          ' ' +
          f(y0 + uy * L * t0 + ny * off) +
          'L' +
          f(x0 + ux * L * t1 + nx * off) +
          ' ' +
          f(y0 + uy * L * t1 + ny * off);
      }
      o += line(bark, '#3A1A08', 0.5, 'opacity=".35"');
      o += line(
        'M' +
          f(x0 + nx * r * 0.45 * k) +
          ' ' +
          f(y0 + ny * r * 0.45 * k) +
          'L' +
          f(x1 + nx * r * 0.45 * k) +
          ' ' +
          f(y1 + ny * r * 0.45 * k),
        '#F6C8A0',
        0.8,
        'opacity=".45"',
      );
      // rolled end: the scroll of bark
      const ang = (Math.atan2(ny, nx) * 180) / Math.PI;
      o += path(
        ellipseD(x0, y0, r, r * 0.55, ang),
        c.rad(x0, y0, r, null, null, [
          [0, '#4A2210'],
          [0.6, '#8A4A26'],
          [1, '#C8865A'],
        ]),
      );
      o += line(
        rotD(
          'M' +
            f(x0 - r * 0.7) +
            ' ' +
            f(y0) +
            'C' +
            f(x0 - r * 0.7) +
            ' ' +
            f(y0 - r * 0.5) +
            ' ' +
            f(x0 + r * 0.6) +
            ' ' +
            f(y0 - r * 0.45) +
            ' ' +
            f(x0 + r * 0.5) +
            ' ' +
            f(y0 + r * 0.05) +
            'C' +
            f(x0 + r * 0.4) +
            ' ' +
            f(y0 + r * 0.3) +
            ' ' +
            f(x0 - r * 0.2) +
            ' ' +
            f(y0 + r * 0.3) +
            ' ' +
            f(x0 - r * 0.15) +
            ' ' +
            f(y0 - r * 0.05),
          ang,
          x0,
          y0,
        ),
        '#E8B088',
        0.8,
      );
      return o;
    };
    s +=
      stick(26, 52, 84, 30, 5.2) +
      stick(18, 70, 82, 46, 5.6) +
      stick(28, 84, 86, 64, 5.4);
    return s;
  };
  SH.cannelle = [54, 89, 32, 2.4];
  D.violette = function (c) {
    const P = ['#E2D4F6', '#AA8AD8', '#7A58B0', '#4E3080', '#2A1650'];
    let s = '';
    const HL = ['#C8E2A8', '#7EAE5E', '#4A7E38', '#2E5A24', '#183814'];
    s +=
      path(
        'M26 86C14 80 14 64 24 60C30 58 34 62 36 66C38 60 46 60 48 68C50 78 40 86 26 86Z',
        c.lin(20, 60, 46, 86, [
          [0, HL[1]],
          [0.6, HL[2]],
          [1, HL[3]],
        ]),
      ) + line('M36 66C34 74 30 80 26 86', HL[0], 0.7, 'opacity=".55"');
    s += line('M50 88C50 76 51 64 52 54', '#5E8A3A', 1.6);
    const cx = 52,
      cy = 44;
    const pet = (x1, y1, w, bend, k) =>
      leaf(
        c,
        cx,
        cy,
        x1,
        y1,
        w,
        k ? ['#F0E8FA', '#B89AE2', '#8462BE', '#56368E', '#2E1A5A'] : P,
        { veins: false, bend: bend, base: 0.62, shape: 0.42 },
      );
    s += pet(37, 20, 13, 0.12, 0) + pet(67, 19, 13, -0.12, 0); // upper pair
    s += pet(29, 48, 12, -0.06, 1) + pet(75, 47, 12, 0.06, 1); // lateral pair
    s += pet(52, 72, 15, 0, 1); // lip
    let guides = '';
    [
      [-8, 18],
      [-3, 22],
      [2, 22],
      [7, 18],
    ].forEach((q) => {
      guides +=
        'M' +
        (cx + q[0] * 0.2) +
        ' ' +
        (cy + 3) +
        'L' +
        (cx + q[0]) +
        ' ' +
        (cy + q[1]);
    });
    s += line(guides, '#2A1250', 0.7, 'opacity=".55"');
    [
      [-14, 1],
      [14, 1],
    ].forEach((q) => {
      s += line(
        'M' +
          (cx + q[0] * 0.3) +
          ' ' +
          (cy + 1) +
          'L' +
          (cx + q[0]) +
          ' ' +
          (cy + 1.5),
        '#2A1250',
        0.6,
        'opacity=".45"',
      );
    });
    s += circ(
      cx,
      cy + 1.4,
      4.4,
      c.rad(
        0.5,
        0.5,
        0.5,
        null,
        null,
        [
          [0, '#FFFFFF'],
          [0.6, '#F4ECFF'],
          [1, '#C8B4EA', 0],
        ],
        true,
      ),
    );
    s +=
      circ(cx, cy + 1.6, 1.8, '#F2C230') +
      circ(cx - 0.5, cy + 1.1, 0.6, '#FFFFFF', 'opacity=".8"');
    return s;
  };
  SH.violette = [48, 88.5, 28, 2.2, 0.8];
  D.hibiscus = function (c) {
    const P = ['#FFC2D8', '#EE5C94', '#C21C5E', '#860A3A', '#4E0420'];
    let s = '';
    const cx = 48,
      cy = 54;
    const pet = (a, L, w, bend) => {
      const A = rad(a);
      return leaf(
        c,
        cx,
        cy,
        cx + Math.cos(A) * L,
        cy + Math.sin(A) * L * 0.86,
        w,
        P,
        {
          veins: true,
          nv: 4,
          veinA: 0.35,
          vein: '#FFD6E6',
          bend: bend,
          base: 0.3,
          shape: 0.55,
        },
      );
    };
    [
      [-150, 31, 16, 0.1],
      [-80, 30, 16, -0.05],
      [-10, 31, 16, -0.1],
      [60, 29, 16, 0.08],
      [130, 30, 16, -0.08],
    ].forEach((q) => {
      s += pet(q[0], q[1], q[2], q[3]);
    });
    s += circ(
      cx,
      cy,
      10,
      c.rad(
        0.5,
        0.5,
        0.5,
        null,
        null,
        [
          [0, '#4E0420'],
          [0.6, '#7E0A34', 0.85],
          [1, '#C21C5E', 0],
        ],
        true,
      ),
    );
    // the staminal column with its pollen crown
    s += line(
      'M' +
        cx +
        ' ' +
        cy +
        'C' +
        (cx + 6) +
        ' ' +
        (cy - 8) +
        ' ' +
        (cx + 13) +
        ' ' +
        (cy - 16) +
        ' ' +
        (cx + 20) +
        ' ' +
        (cy - 24),
      c.lin(cx, cy, cx + 20, cy - 24, [
        [0, '#F8C6D8'],
        [1, '#FFE8F0'],
      ]),
      1.8,
    );
    [
      [17, -24],
      [19, -21],
      [21, -26],
      [22, -22],
      [15, -21],
      [20, -28],
      [24, -25],
    ].forEach((q) => {
      s +=
        circ(cx + q[0], cy + q[1], 1.15, '#F6C02A') +
        circ(cx + q[0] - 0.3, cy + q[1] - 0.3, 0.4, '#FFF4C0');
    });
    [
      [23.5, -29, 1.3],
      [26, -27, 1.3],
      [24, -31.5, 1.2],
    ].forEach((q) => {
      s += circ(cx + q[0], cy + q[1], q[2], '#C21C5E');
    });
    return s;
  };
  SH.hibiscus = [50, 88, 28, 2.4, 0.7];
  D.verveine = function (c) {
    const P = ['#E6F4C0', '#AACC72', '#78A044', '#4E7428', '#2C4614'];
    let s = line('M50 92C50 76 50 58 50 22', '#5E8238', 1.8);
    [
      [80, 30, 0],
      [58, 26, 60],
      [36, 22, 25],
    ].forEach((q, i) => {
      [-1, 1].forEach((sd) => {
        const a = rad(-90 + sd * (58 - i * 8));
        s += leaf(
          c,
          50,
          q[0],
          50 + Math.cos(a) * q[1],
          q[0] + Math.sin(a) * q[1],
          4.8 - i * 0.5,
          P,
          { bend: sd * 0.06, nv: 6, veinA: 0.4, shape: 0.8, base: 0.4 },
        );
      });
      s += leaf(
        c,
        50,
        q[0],
        50 + (i % 2 ? 6 : -6),
        q[0] - q[1] * 0.85,
        4.4 - i * 0.4,
        P,
        { nv: 5, veinA: 0.4, shape: 0.8 },
      );
    });
    // tiny pale flower spike at the top
    for (let k = 0; k < 9; k++) {
      const y = 24 - k * 1.8,
        x = 50 + (k % 2 ? 1.6 : -1.6);
      s += circ(x, y, 1.3, '#F6F0FA') + circ(x, y, 0.5, '#C8A8E0');
    }
    return s;
  };
  SH.verveine = [51, 90, 20, 2, 0.6];
  D.sureau = function (c) {
    let s = leaf(
      c,
      30,
      80,
      8,
      66,
      7,
      ['#D8ECB0', '#8CBA5E', '#5A8C36', '#3A6222', '#203C12'],
      { serr: 0.35, teeth: 8, bend: 0.1, nv: 4 },
    );
    s += leaf(
      c,
      70,
      82,
      92,
      70,
      7,
      ['#D8ECB0', '#8CBA5E', '#5A8C36', '#3A6222', '#203C12'],
      { serr: 0.35, teeth: 8, bend: -0.1, nv: 4 },
    );
    const base = [50, 86],
      R = rng(41),
      heads = [
        [24, 46],
        [36, 38],
        [50, 34],
        [64, 37],
        [76, 45],
        [30, 58],
        [44, 50],
        [58, 49],
        [70, 57],
        [50, 62],
      ];
    let st = '';
    heads.forEach((h) => {
      st +=
        'M' +
        base[0] +
        ' ' +
        base[1] +
        'Q' +
        f((base[0] + h[0]) / 2) +
        ' ' +
        f(h[1] + 16) +
        ' ' +
        h[0] +
        ' ' +
        h[1];
    });
    s += line(st, '#7EA050', 0.9, 'opacity=".9"');
    let fl = '';
    heads.forEach((h) => {
      for (let k = 0; k < 7; k++) {
        const a = R() * 6.28,
          r = Math.sqrt(R()) * 6.4,
          x = h[0] + Math.cos(a) * r,
          y = h[1] + Math.sin(a) * r * 0.62,
          z = 1.5 + R() * 0.5;
        fl += circ(x + 0.4, y + 0.5, z, '#8A8A50', 'opacity=".25"');
        let pts = [];
        for (let q = 0; q < 10; q++) {
          const b = q * 0.628 + a,
            rr = q % 2 ? z * 0.55 : z * 1.1;
          pts.push([x + Math.cos(b) * rr, y + Math.sin(b) * rr]);
        }
        fl +=
          path(smoothClosed(pts), y < h[1] ? '#FFFFF6' : '#F6F2DC') +
          circ(x, y, 0.55, '#E8C840');
      }
    });
    s += fl;
    return s;
  };
  SH.sureau = [50, 88.5, 26, 2, 0.6];
  D.cardamome = function (c) {
    const P = ['#E8F0C8', '#B8CC86', '#8EA65A', '#62783A', '#38461E'];
    let s = '';
    const podC = (cx, cy, rx, ry, deg) => {
      const d = rotD(
        'M' +
          (cx - rx) +
          ' ' +
          cy +
          'C' +
          (cx - rx * 0.8) +
          ' ' +
          (cy - ry * 1.1) +
          ' ' +
          (cx + rx * 0.5) +
          ' ' +
          (cy - ry * 1.1) +
          ' ' +
          (cx + rx * 1.1) +
          ' ' +
          cy +
          'C' +
          (cx + rx * 0.5) +
          ' ' +
          (cy + ry * 1.1) +
          ' ' +
          (cx - rx * 0.8) +
          ' ' +
          (cy + ry * 1.1) +
          ' ' +
          (cx - rx) +
          ' ' +
          cy +
          'Z',
        deg,
        cx,
        cy,
      );
      let o =
        path(d, vol(c, cx, cy, rx, P)) +
        bounce(c, d, cy - ry, cy + ry, '#DDE8B0', 0.25);
      o += line(
        rotD(
          'M' +
            (cx - rx * 0.9) +
            ' ' +
            (cy - 1) +
            'C' +
            (cx - rx * 0.3) +
            ' ' +
            (cy - ry * 0.7) +
            ' ' +
            (cx + rx * 0.4) +
            ' ' +
            (cy - ry * 0.7) +
            ' ' +
            (cx + rx) +
            ' ' +
            (cy - 0.6),
          deg,
          cx,
          cy,
        ),
        '#F6FAE0',
        0.9,
        'opacity=".55"',
      );
      o += line(
        rotD(
          'M' +
            (cx - rx * 0.9) +
            ' ' +
            (cy + 1) +
            'C' +
            (cx - rx * 0.3) +
            ' ' +
            (cy + ry * 0.5) +
            ' ' +
            (cx + rx * 0.4) +
            ' ' +
            (cy + ry * 0.5) +
            ' ' +
            (cx + rx) +
            ' ' +
            (cy + 0.6),
          deg,
          cx,
          cy,
        ),
        '#4A5A20',
        0.7,
        'opacity=".4"',
      );
      o += circ(...rot([cx + rx * 1.1, cy], deg, cx, cy), 1, '#6A7A3A');
      return o;
    };
    s += podC(62, 46, 15, 9, -28) + podC(30, 62, 14, 8.6, 12);
    // the open pod: husk halves and the dark seeds
    const ox = 60,
      oy = 72;
    s += path(
      rotD(ellipseD(ox, oy, 15, 8), 6, ox, oy),
      vol(c, ox, oy, 15, P, { k: 0.5 }),
    );
    s += path(rotD(ellipseD(ox, oy - 1, 12, 5.4), 6, ox, oy), '#E6ECCC');
    [
      [-6, -1],
      [-2, -2],
      [2, -1.6],
      [6, -0.8],
      [-4, 1.4],
      [0, 1],
      [4, 1.4],
    ].forEach((q) => {
      const p = rot([ox + q[0], oy - 1 + q[1]], 6, ox, oy);
      s +=
        circ(
          p[0],
          p[1],
          1.9,
          c.rad(
            0.4,
            0.35,
            0.6,
            null,
            null,
            [
              [0, '#8A6A4A'],
              [0.5, '#4A3020'],
              [1, '#22140A'],
            ],
            true,
          ),
        ) + circ(p[0] - 0.6, p[1] - 0.6, 0.45, '#FFFFFF', 'opacity=".55"');
    });
    return s;
  };
  SH.cardamome = [52, 86.5, 30, 2.4];
  D['piment-doux'] = function (c) {
    const P = ['#FFB4A0', '#F04E36', '#D02818', '#8E1008', '#4E0602'];
    const d =
      'M30 30C36 26 44 28 50 34C60 44 70 58 76 72C78 78 80 84 84 88C76 88 70 84 64 78C52 66 40 54 32 44C28 39 26 33 30 30Z';
    let s =
      path(d, vol(c, 46, 48, 34, P, { k: 0.8 })) +
      bounce(c, d, 30, 88, '#FF8A70', 0.3);
    s += line(
      'M34 38C42 46 52 56 62 68C68 75 74 81 80 86',
      '#7A0A04',
      1.2,
      'opacity=".3"',
    );
    s +=
      line('M36 35C44 42 52 51 58 60', '#FFFFFF', 2.2, 'opacity=".7"') +
      line('M64 66C68 71 71 75 74 78', '#FFFFFF', 1.2, 'opacity=".5"');
    // calyx cap and curved stem
    s += path(
      'M27 31C27 25 34 22 39 26C41 28 40 32 36 33C33 34 28 34 27 31Z',
      c.lin(27, 22, 41, 34, [
        [0, '#9ACA5A'],
        [1, '#3E7A22'],
      ]),
    );
    s += line(
      'M31 27C29 21 30 15 35 11',
      c.lin(31, 27, 35, 11, [
        [0, '#4E8A2A'],
        [1, '#8EBE5A'],
      ]),
      2.6,
    );
    return s;
  };
  SH['piment-doux'] = [58, 88.5, 26, 2.4];

  /* ───── extras (trend notes the engine may add) ───── */
  D.concombre = function (c) {
    const P = ['#B8DEA0', '#5E9E4A', '#2E6A26', '#1A4416', '#0C2608'];
    const d =
      'M16 44C16 38 22 34 30 36L80 52C88 55 90 62 86 66C82 70 76 70 70 68L24 54C18 52 16 48 16 44Z';
    let s =
      path(d, vol(c, 50, 50, 36, P, { k: 0.7 })) +
      speckle(
        rng(51),
        30,
        [18, 36, 88, 70],
        (x, y) => y > 36 + (x - 16) * 0.24 && y < 52 + (x - 16) * 0.24,
        (x, y) => circ(x, y, 0.5, '#DDF2C8', 'opacity=".6"'),
      );
    s += line('M22 41L80 58', '#E8F8D8', 1.6, 'opacity=".5"');
    // two slices in front: dark rind, pale flesh, seed star
    [
      [38, 72, 12, 5.6],
      [62, 80, 11, 5.2],
    ].forEach((q) => {
      s += path(ellipseD(q[0] + 1, q[1] + 2, q[2], q[3]), '#2E6A26');
      s +=
        path(ellipseD(q[0], q[1], q[2], q[3]), '#3E8030') +
        path(
          ellipseD(q[0], q[1], q[2] * 0.9, q[3] * 0.86),
          c.rad(q[0], q[1], q[2], null, null, [
            [0, '#F2FAD8'],
            [0.6, '#DFF0B8'],
            [1, '#C2E09A'],
          ]),
        );
      for (let k = 0; k < 6; k++) {
        const a = rad(k * 60 + 20),
          x = q[0] + Math.cos(a) * q[2] * 0.42,
          y = q[1] + Math.sin(a) * q[3] * 0.42;
        s += ell(x, y, 1.2, 0.6, '#B8D088', k * 60 + 20);
      }
      s += ell(
        q[0] - q[2] * 0.4,
        q[1] - q[3] * 0.4,
        q[2] * 0.25,
        q[3] * 0.18,
        '#FFFFFF',
        0,
        'opacity=".7"',
      );
    });
    return s;
  };
  SH.concombre = [54, 88, 32, 2.4];
  D.tamarin = function (c) {
    const P = ['#E6C49A', '#B48654', '#86582E', '#5A3618', '#30180A'];
    const spine = [
      [14, 46],
      [26, 40],
      [38, 44],
      [50, 38],
      [62, 42],
      [74, 36],
      [86, 40],
    ];
    const T = pod(c, spine, 7.6, P, {
      taper: 0.25,
      streak: '#F2DCC0',
      streakA: 0.45,
    });
    let s = T.s;
    [32, 44, 56, 68].forEach((x) => {
      s += line(
        'M' + x + ' 34Q' + (x + 1.5) + ' 41 ' + x + ' 49',
        '#5A3618',
        0.8,
        'opacity=".4"',
      );
    });
    // the open piece: sticky brown pulp with fibres
    const d =
      'M30 64C34 58 46 58 54 62C62 66 70 64 76 68C80 72 74 80 64 80C52 80 40 78 34 74C30 72 28 68 30 64Z';
    s +=
      path(
        d,
        vol(c, 52, 68, 24, [
          '#C88A5A',
          '#8A4E26',
          '#5E2E12',
          '#3A1A08',
          '#200C04',
        ]),
      ) + spec(c, 44, 63, 8, 2, -5, 0.6, 0.7);
    s +=
      line('M34 68C44 66 56 70 72 70', '#E8C8A0', 0.6, 'opacity=".45"') +
      line('M36 73C48 72 58 75 70 75', '#E8C8A0', 0.5, 'opacity=".35"');
    return s;
  };
  SH.tamarin = [52, 85.5, 32, 2.4];

  /* ───── families: small still lifes from the same pieces ───── */
  D['agrumes-famille'] = (c) =>
    compose(c, [
      ['orange', 22, -4, 0.72],
      ['citron-vert', -6, 22, 0.66],
      ['citron', 18, 30, 0.66],
    ]);
  SH['agrumes-famille'] = [52, 89, 33, 3];
  D['fruits-tropicaux-famille'] = (c) =>
    compose(c, [
      ['ananas', 34, -2, 0.78],
      ['mangue', -12, 26, 0.66],
      ['passion', 24, 34, 0.62],
    ]);
  SH['fruits-tropicaux-famille'] = [52, 89, 33, 3];
  D['fruits-du-verger-famille'] = (c) =>
    compose(c, [
      ['poire', 28, -2, 0.8],
      ['pomme', -8, 22, 0.72],
      ['peche', 30, 34, 0.6],
    ]);
  SH['fruits-du-verger-famille'] = [52, 89, 33, 3];
  D['chocolat-famille'] = (c) =>
    compose(c, [
      ['chocolat', 18, -2, 0.8],
      ['noisette', -6, 34, 0.6],
      ['cacao', 34, 46, 0.5],
    ]);
  SH['chocolat-famille'] = [52, 89, 33, 3];
  D['cafe-caramel-famille'] = (c) =>
    compose(c, [
      ['caramel', 26, 18, 0.7],
      ['cafe', -8, 26, 0.7],
    ]);
  SH['cafe-caramel-famille'] = [50, 88, 34, 3];
  D['menthe-plantes-famille'] = (c) =>
    compose(c, [
      ['basilic', 30, -4, 0.64],
      ['menthe', -8, 6, 0.8],
      ['rose', 32, 34, 0.56],
    ]);
  SH['menthe-plantes-famille'] = [52, 89, 33, 3];
  D['vanille-famille'] = (c) => compose(c, [['vanille', 0, 0, 1]]);
  SH['vanille-famille'] = SH.vanille;

  /* ════════════════════════════ registry, API ════════════════════════════ */
  const ALIAS = {
    'fruits-rouges': 'fruits-rouges-melange',
    'fruits-rouges-famille': 'fruits-rouges-melange',
    melange: 'fruits-rouges-melange',
    agrumes: 'agrumes-famille',
    'fruits-tropicaux': 'fruits-tropicaux-famille',
    'fruits-du-verger': 'fruits-du-verger-famille',
    'cafe-caramel': 'cafe-caramel-famille',
    'menthe-plantes': 'menthe-plantes-famille',
    griotte: 'cerise',
    amarena: 'cerise',
    mirtille: 'myrtille',
    bleuet: 'myrtille',
    'fraise-des-bois': 'fraise',
    'citron-jaune': 'citron',
    lime: 'citron-vert',
    limette: 'citron-vert',
    mandarine: 'orange',
    clementine: 'orange',
    sanguine: 'orange-sanguine',
    'blood-orange': 'orange-sanguine',
    bergamot: 'bergamote',
    'pomme-verte': 'pomme',
    nectarine: 'peche',
    praline: 'noisette',
    cocoa: 'cacao',
    coffee: 'cafe',
    'cafe-latte': 'cafe',
    espresso: 'cafe',
    toffee: 'caramel',
    matcha: 'the-vert',
    the: 'the-vert',
    'green-tea': 'the-vert',
    piment: 'piment-doux',
    paprika: 'piment-doux',
    chili: 'piment-doux',
    'fleur-de-sureau': 'sureau',
    elderflower: 'sureau',
    cucumber: 'concombre',
    tamarind: 'tamarin',
    ginger: 'gingembre',
    mint: 'menthe',
    basil: 'basilic',
    'noix-de-coco': 'coco',
    lychee: 'litchi',
    'fruit-de-la-passion': 'passion',
    maracuja: 'passion',
    mango: 'mangue',
    pineapple: 'ananas',
    strawberry: 'fraise',
    raspberry: 'framboise',
    cherry: 'cerise',
  };
  const FAMILY = {
    'fruits-rouges': 'fruits-rouges-melange',
    agrumes: 'agrumes-famille',
    vanille: 'vanille-famille',
    chocolat: 'chocolat-famille',
    'fruits-tropicaux': 'fruits-tropicaux-famille',
    'fruits-du-verger': 'fruits-du-verger-famille',
    'cafe-caramel': 'cafe-caramel-famille',
    'menthe-plantes': 'menthe-plantes-famille',
  };
  const cache = {};
  let uid = 0;
  function canonical(id) {
    if (id == null) return null;
    let k = String(id)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\s+/g, '-');
    if (D[k]) return k;
    if (ALIAS[k] && D[ALIAS[k]]) return ALIAS[k];
    return null;
  }
  /* optical size: a few small subjects are scaled up around their ground point so every card carries the same mass */
  const MASS = {
    cardamome: 1.16,
    caramel: 1.1,
    cafe: 1.08,
    cacao: 1.05,
    sureau: 1.06,
    'the-vert': 1.04,
    groseille: 1.04,
    chocolat: 0.94,
    myrtille: 0.96,
  };
  function template(k) {
    if (cache[k]) return cache[k];
    const c = Ctx();
    let body;
    try {
      body = D[k](c);
    } catch {
      body = '';
    }
    const sh = SH[k];
    let shadowS = sh ? shadow(c, sh[0], sh[1], sh[2], sh[3], sh[4]) : '';
    const m = MASS[k];
    if (m && sh) {
      const tx = sh[0] * (1 - m),
        ty = sh[1] * (1 - m);
      const g =
        '<g transform="matrix(' +
        m +
        ' 0 0 ' +
        m +
        ' ' +
        f(tx) +
        ' ' +
        f(ty) +
        ')">';
      body = g + body + '</g>';
      shadowS = g + shadowS + '</g>';
    }
    return (cache[k] = '<defs>' + c.defs.join('') + '</defs>' + shadowS + body);
  }
  function dropTemplate(color) {
    const c = Ctx();
    const base = color ? rgb(color) : null;
    const tone = base ? hex(base) : '#C9BEA8';
    const p = ramp(tone, { hl: 0.7, lt: 0.35 });
    const d =
      'M50 16C57 27 70 41 70 57C70 70 61 80 50 80C39 80 30 70 30 57C30 41 43 27 50 16Z';
    let s = shadow(c, 51, 88.5, 17, 2.6, 0.9);
    s += path(
      d,
      c.rad(44, 50, 34, 40, 44, [
        [0, p[0], 0.95],
        [0.35, p[1], 0.92],
        [0.75, p[2], 0.95],
        [1, p[3], 0.98],
      ]),
    );
    s += path(
      d,
      c.lin(0, 50, 0, 80, [
        [0, '#FFFFFF', 0],
        [0.7, '#FFFFFF', 0],
        [1, '#FFFFFF', 0.4],
      ]),
    );
    s += path(
      'M38 50C37 41 43 32 47.5 26',
      'none',
      'stroke="#FFFFFF" stroke-opacity=".75" stroke-width="2.6" stroke-linecap="round"',
    );
    s += ell(41, 60, 3, 6.5, '#FFFFFF', 10, 'opacity=".28"');
    s += ell(57, 72, 7, 3, '#FFFFFF', -20, 'opacity=".22"');
    return '<defs>' + c.defs.join('') + '</defs>' + s;
  }
  function svg(id, opts) {
    opts = opts || {};
    const size = opts.size == null ? 72 : +opts.size || 72;
    const k = canonical(id);
    const inner = k ? template(k) : dropTemplate(opts.color);
    const pre = 'na' + (++uid).toString(36) + '-';
    const t = opts.title
      ? '<title>' +
        String(opts.title).replace(
          /[&<>"]/g,
          (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m],
        ) +
        '</title>'
      : '';
    const cls =
      'n-art n-art--' +
      (k || 'drop') +
      (opts.className ? ' ' + opts.className : '');
    return (
      '<svg class="' +
      cls +
      '" viewBox="0 0 100 100" width="' +
      size +
      '" height="' +
      size +
      '" focusable="false" ' +
      (t ? 'role="img"' : 'aria-hidden="true"') +
      '>' +
      t +
      inner.split(PFX).join(pre) +
      '</svg>'
    );
  }
  /* inline CSS variables for a nuanced card surface: --note, plus --note-ink (family line, ≥ 4.5:1 on the surface) */
  function vars(color) {
    const base = hex(rgb(color || '#C9BEA8'));
    const surf = mix(base, '#FFFFFF', 0.7); // the richest stop that can sit behind small text
    let ink = base,
      k = 0;
    while (contrast(ink, surf) < 4.6 && k < 1) {
      k += 0.04;
      ink = mix(base, '#0B1215', k);
    }
    return '--note:' + base + ';--note-ink:' + ink;
  }

  window.NotaArt = {
    version: '4.0.0',
    svg: svg,
    has: (id) => !!canonical(id),
    resolve: canonical,
    ids: () => Object.keys(D),
    family: (fam, opts) => svg(FAMILY[fam] || fam, opts),
    vars: vars,
    _ramp: ramp,
  };
})();
