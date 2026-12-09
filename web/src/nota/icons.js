/* src/icons.js */
/*!
 * Nota V3 — icon family  →  window.NotaIcons
 * 24 px grid · 1.5 px stroke · round caps and joins · stroke="currentColor" (the rare fills use currentColor too).
 * One drawing language: the same almond leaf (leaf()), the same 1.6 px seed dot (dot()), the same shine arc on round
 * fruit, live area 2.5–21.5, round fruit radius ≈ 7.6–8.6 for equal optical weight.
 * Compositions are written once and placed with an affine transform (xf) that moves coordinates, never the stroke,
 * so every icon keeps an identical 1.5 px line at any size.
 *
 *   NotaIcons.svg(id, { size?: 24, title?, className?, stroke?: 1.5 }) → '<svg …>…</svg>'   unknown id ⇒ drop glyph
 *   NotaIcons.has(id) → boolean      NotaIcons.ids() → [canonical ids]      NotaIcons.groups → { notes, families, … }
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  /* ───────────── drawing helpers ───────────── */
  const f = (n) => (Math.round(n * 100) / 100).toString();
  const pt = (p) => f(p[0]) + ' ' + f(p[1]);
  const P = (d) => '<path d="' + d + '"/>';
  const C = (cx, cy, r) =>
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '"/>';
  const dot = (x, y, r) =>
    '<circle cx="' +
    f(x) +
    '" cy="' +
    f(y) +
    '" r="' +
    f(r || 0.8) +
    '" fill="currentColor" stroke="none"/>';
  /* affine matrix [a b c d e f]: rotate (deg) about (cx, cy), scale s, then translate */
  function M(deg, cx, cy, s, tx, ty) {
    s = s == null ? 1 : s;
    const r = ((deg || 0) * Math.PI) / 180,
      co = Math.cos(r) * s,
      si = Math.sin(r) * s;
    return [
      co,
      si,
      -si,
      co,
      cx + (tx || 0) - (co * cx - si * cy),
      cy + (ty || 0) - (si * cx + co * cy),
    ];
  }
  const ap = (m, x, y) => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ];
  /* transforms absolute path data (M L C Q Z only) */
  function xf(d, m) {
    return d.replace(/([MLCQZ])([^MLCQZ]*)/g, function (all, cmd, args) {
      if (cmd === 'Z') return 'Z';
      const n = (args.match(/-?\d*\.?\d+/g) || []).map(Number),
        out = [];
      for (let i = 0; i + 1 < n.length; i += 2)
        out.push(pt(ap(m, n[i], n[i + 1])));
      return cmd + out.join(' ');
    });
  }
  const xDot = (m, x, y, r) => {
    const p = ap(m, x, y);
    return dot(p[0], p[1], r);
  };
  /* ellipse as Béziers (so it can be transformed) */
  function ell(cx, cy, rx, ry) {
    const k = 0.5523,
      a = rx * k,
      b = ry * k;
    return (
      'M' +
      f(cx - rx) +
      ' ' +
      f(cy) +
      'C' +
      f(cx - rx) +
      ' ' +
      f(cy - b) +
      ' ' +
      f(cx - a) +
      ' ' +
      f(cy - ry) +
      ' ' +
      f(cx) +
      ' ' +
      f(cy - ry) +
      'C' +
      f(cx + a) +
      ' ' +
      f(cy - ry) +
      ' ' +
      f(cx + rx) +
      ' ' +
      f(cy - b) +
      ' ' +
      f(cx + rx) +
      ' ' +
      f(cy) +
      'C' +
      f(cx + rx) +
      ' ' +
      f(cy + b) +
      ' ' +
      f(cx + a) +
      ' ' +
      f(cy + ry) +
      ' ' +
      f(cx) +
      ' ' +
      f(cy + ry) +
      'C' +
      f(cx - a) +
      ' ' +
      f(cy + ry) +
      ' ' +
      f(cx - rx) +
      ' ' +
      f(cy + b) +
      ' ' +
      f(cx - rx) +
      ' ' +
      f(cy) +
      'Z'
    );
  }
  /* the house leaf: almond, pointed at both ends, fuller near the base; optional midrib */
  function leafD(x0, y0, x1, y1, w, rib) {
    const dx = x1 - x0,
      dy = y1 - y0,
      L = Math.hypot(dx, dy) || 1,
      nx = -dy / L,
      ny = dx / L;
    const a = (t, s) => [x0 + dx * t + nx * s, y0 + dy * t + ny * s];
    let d =
      'M' +
      pt([x0, y0]) +
      'C' +
      pt(a(0.22, w * 1.2)) +
      ' ' +
      pt(a(0.7, w * 0.95)) +
      ' ' +
      pt([x1, y1]) +
      'C' +
      pt(a(0.7, -w * 0.95)) +
      ' ' +
      pt(a(0.22, -w * 1.2)) +
      ' ' +
      pt([x0, y0]) +
      'Z';
    if (rib && w >= 2.1 && L >= 5.5)
      d += 'M' + pt(a(0.1, 0)) + 'L' + pt(a(0.6, 0));
    return d;
  }
  const leaf = (x0, y0, x1, y1, w, rib) =>
    P(leafD(x0, y0, x1, y1, Math.max(1.8, w == null ? 1.9 : w), rib));
  /* shine on round fruit: a short arc at 10–11 o'clock */
  function shine(cx, cy, r) {
    const a0 = (200 * Math.PI) / 180,
      a1 = (250 * Math.PI) / 180,
      rr = r * 0.62;
    return P(
      'M' +
        pt([cx + rr * Math.cos(a0), cy + rr * Math.sin(a0)]) +
        'A' +
        f(rr) +
        ' ' +
        f(rr) +
        ' 0 0 1 ' +
        pt([cx + rr * Math.cos(a1), cy + rr * Math.sin(a1)]),
    );
  }
  /* parallel hatch inside an ellipse (pineapple) */
  function hatch(cx, cy, rx, ry, offs, inset) {
    let d = '';
    [1, -1].forEach(function (sg) {
      offs.forEach(function (k) {
        const A = 1 / (rx * rx) + 1 / (ry * ry),
          B = (2 * k) / (rx * rx),
          Cc = (k * k) / (rx * rx) - 1,
          disc = B * B - 4 * A * Cc;
        if (disc <= 0) return;
        let t1 = (-B - Math.sqrt(disc)) / (2 * A),
          t2 = (-B + Math.sqrt(disc)) / (2 * A);
        const sh = inset / Math.SQRT2;
        t1 += sh;
        t2 -= sh;
        if (t2 - t1 < 1) return;
        d +=
          'M' +
          pt([cx + k + t1, cy + sg * t1]) +
          'L' +
          pt([cx + k + t2, cy + sg * t2]);
      });
    });
    return P(d);
  }
  function stick(x0, y0, x1, y1, w) {
    // a rolled bark stick: body + curled end
    const dx = x1 - x0,
      dy = y1 - y0,
      L = Math.hypot(dx, dy),
      nx = ((-dy / L) * w) / 2,
      ny = ((dx / L) * w) / 2;
    const body =
      'M' +
      pt([x0 + nx, y0 + ny]) +
      'L' +
      pt([x1 + nx, y1 + ny]) +
      'M' +
      pt([x0 - nx, y0 - ny]) +
      'L' +
      pt([x1 - nx, y1 - ny]) +
      'M' +
      pt([x0 + nx, y0 + ny]) +
      'L' +
      pt([x0 - nx, y0 - ny]);
    const r = w / 2,
      ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    return (
      P(body) +
      '<ellipse cx="' +
      f(x1) +
      '" cy="' +
      f(y1) +
      '" rx="' +
      f(r * 0.62) +
      '" ry="' +
      f(r) +
      '" transform="rotate(' +
      f(ang) +
      ' ' +
      f(x1) +
      ' ' +
      f(y1) +
      ')"/>' +
      P(
        'M' +
          pt([x1, y1]) +
          'm0 0a' +
          f(r * 0.3) +
          ' ' +
          f(r * 0.5) +
          ' 0 1 1 0.01 0',
      )
    );
  }
  function gear() {
    const n = 8,
      r1 = 6.3,
      r2 = 8.6,
      c = 12,
      p = (r, a) => [c + r * Math.cos(a), c + r * Math.sin(a)];
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2,
        tw = 0.2,
        rw = 0.27,
        nx = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
      d +=
        (i ? 'L' : 'M') +
        pt(p(r1, a - rw)) +
        'L' +
        pt(p(r2, a - tw)) +
        'L' +
        pt(p(r2, a + tw)) +
        'L' +
        pt(p(r1, a + rw)) +
        'A' +
        r1 +
        ' ' +
        r1 +
        ' 0 0 1 ' +
        pt(p(r1, nx - rw));
    }
    return P(d + 'Z') + C(12, 12, 2.7);
  }

  /* ───────────── shared fruit bodies (absolute M/L/C/Z so they can be placed) ───────────── */
  const STRAW =
    'M12 20.6C8.7 19 5.6 15.2 5.7 11.5C5.8 9.6 7.1 8.4 8.9 8.5C10 8.6 10.9 9 12 9C13.1 9 14 8.6 15.1 8.5C16.9 8.4 18.2 9.6 18.3 11.5C18.4 15.2 15.3 19 12 20.6Z';
  const STRAW_CROWN =
    'M8.3 8.7L10 7.4L10.4 5.5L12 6.7L13.6 5.5L14 7.4L15.7 8.7';
  const STRAW_STEM = 'M12 6.6C12 5.6 12.4 4.6 13.2 4';
  const STRAW_SEEDS = [
    [9.3, 12],
    [14.7, 12],
    [12, 13.8],
    [10.3, 16.3],
    [13.7, 16.3],
  ];
  const LEMON =
    'M3.4 12C4 11.5 4.5 10.9 4.8 10.2C5.9 7.9 8.8 6.6 12 6.6C15.2 6.6 18.1 7.9 19.2 10.2C19.5 10.9 20 11.5 20.6 12C20 12.5 19.5 13.1 19.2 13.8C18.1 16.1 15.2 17.4 12 17.4C8.8 17.4 5.9 16.1 4.8 13.8C4.5 13.1 4 12.5 3.4 12Z';
  const POD =
    'M12 2.8C15.8 5.2 17.6 9.4 17.4 13.6C17.2 17.6 15 20.4 12 21.2C9 20.4 6.8 17.6 6.6 13.6C6.4 9.4 8.2 5.2 12 2.8Z';

  const I = {};
  /* ── fruits rouges ── */
  I.fraise =
    P(STRAW) +
    P(STRAW_CROWN) +
    P(STRAW_STEM) +
    STRAW_SEEDS.map((s) => dot(s[0], s[1])).join('');
  I.framboise =
    P(
      'M5.9 9.4C5.7 14.8 8.3 20 12 20C15.7 20 18.3 14.8 18.1 9.4C16.2 10.2 14.1 10.3 12 9.8C9.9 10.3 7.8 10.2 5.9 9.4Z',
    ) +
    [
      [9.1, 12.6],
      [12, 12.9],
      [14.9, 12.6],
      [10.5, 15.6],
      [13.5, 15.6],
      [12, 18.2],
    ]
      .map((c) => C(c[0], c[1], 1.05))
      .join('') +
    P('M8.6 8.6L10.2 7L12 8L13.8 7L15.4 8.6') +
    P('M12 8V4.4');
  I.mure =
    [
      [10.3, 10.2],
      [13.7, 10.2],
      [8.6, 13.2],
      [12, 13.2],
      [15.4, 13.2],
      [8.9, 16.4],
      [12, 16.4],
      [15.1, 16.4],
      [10.4, 19.3],
      [13.6, 19.3],
    ]
      .map((c) => C(c[0], c[1], 1.6))
      .join('') +
    P('M9.4 7.6L10.8 8.2L12 6.9L13.2 8.2L14.6 7.6') +
    P('M12 6.9C12 5.6 12.4 4.4 13.4 3.6');
  I.cassis =
    [
      [10, 11.2],
      [14.3, 11.2],
      [7.8, 15.2],
      [12.1, 15.2],
      [16.4, 15.2],
      [12.1, 19.2],
    ]
      .map((c) => C(c[0], c[1], 1.75))
      .join('') +
    P('M12.1 9.4C11.8 7.6 10.2 5.6 7.2 4.6') +
    P('M10.6 6.2C11.8 4.9 12.4 3.8 12.3 2.6') +
    P(
      'M10.6 6.2C10.9 4.4 12.4 2.9 14.4 2.8C14.6 3.8 15.5 4.3 16.7 4C16.6 5.3 17.3 6.1 18.5 6.4C17.8 8 16 8.9 14 8.6C12.6 8.4 11.3 7.6 10.6 6.2Z',
    ) +
    P('M10.6 6.2L15 5.6');
  I.groseille =
    P('M5 4.4C9 4 12.2 5.6 13.6 9.1') +
    C(14, 11.4, 2.3) +
    P('M12.4 6.9C11.2 8.6 10.4 10.2 10.1 11.8') +
    C(9.9, 14, 2.2) +
    P('M14.4 13.7L14.6 15.5') +
    C(14.6, 17.6, 2.1) +
    P('M9.8 16.2L9.7 17.6') +
    C(9.6, 19.4, 1.8) +
    dot(13.2, 10.6, 0.55) +
    dot(9.1, 13.2, 0.55) +
    dot(13.8, 16.8, 0.55);
  I.cerise =
    C(7.6, 16.8, 3.6) +
    C(16.1, 17.4, 3.3) +
    shine(7.6, 16.8, 3.6) +
    shine(16.1, 17.4, 3.3) +
    P('M8.2 13.3C9 9.8 10.8 6.8 13.6 4.6') +
    P('M15.9 14.2C15.9 10.6 15 7.4 13.6 4.6') +
    leaf(13.6, 4.6, 19.8, 3.8, 1.9);
  (function () {
    // fruits rouges family / blend: a bowl of berries — a strawberry, a blueberry-size berry, a cherry
    const m = M(-14, 12, 12.5, 0.5, -4.2, -3.7);
    I['fruits-rouges'] =
      P('M3.2 13H20.8C20.8 17.6 16.9 21 12 21C7.1 21 3.2 17.6 3.2 13Z') +
      P('M6.4 15.6C7.8 17.4 9.8 18.4 12 18.4') +
      P(xf(STRAW, m)) +
      P(xf(STRAW_CROWN, m)) +
      STRAW_SEEDS.slice(0, 3)
        .map((q) => xDot(m, q[0], q[1], 0.6))
        .join('') +
      C(12.9, 11.3, 1.6) +
      C(17.2, 10.3, 2.6) +
      P('M17.4 7.7C17.6 6.2 17.2 5 16.2 4') +
      leaf(16.4, 4.4, 20.8, 3.4, 1.8);
  })();
  /* ── extra engine notes (bespoke, no longer fallbacks) ── */
  (function () {
    const star = (cx, cy, R, r, rot) => {
      let d = '';
      for (let i = 0; i < 10; i++) {
        const a = ((rot + i * 36) * Math.PI) / 180,
          rr = i % 2 ? r : R;
        d +=
          (i ? 'L' : 'M') + pt([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
      return d + 'Z';
    };
    const scallop = (cx, cy, R, n, br, a0) => {
      let d = '';
      for (let i = 0; i <= n; i++) {
        const a = ((a0 + (i * 360) / n) * Math.PI) / 180,
          p = [cx + Math.cos(a) * R, cy + Math.sin(a) * R];
        d += i ? 'A' + br + ' ' + br + ' 0 0 1 ' + pt(p) : 'M' + pt(p);
      }
      return d + 'Z';
    };
    // myrtille: one round berry, its five-point crown on top, a soft highlight
    I.myrtille =
      C(12, 13.2, 7.8) +
      P(star(12, 8.9, 2.5, 1.05, -90)) +
      shine(12, 13.2, 7.8);
    // litchi: pebbled shell, short stem and leaf, a few scales
    I.litchi =
      P(scallop(12, 13.4, 7.4, 12, 2.3, -90)) +
      P('M12 6V3.6') +
      leaf(12.2, 4.4, 17.2, 2.8, 1.8) +
      shine(12, 13.4, 6.6);
    // hibiscus: five wide petals, the long stamen column with its pollen
    I.hibiscus = (function () {
      let d = '',
        v = '';
      const cx = 11.4,
        cy = 12.6,
        R = 8.2;
      for (let i = 0; i < 5; i++) {
        const a0 = ((-54 + i * 72) * Math.PI) / 180,
          a1 = ((18 + i * 72) * Math.PI) / 180;
        const p0 = [cx + Math.cos(a0) * R, cy + Math.sin(a0) * R],
          p1 = [cx + Math.cos(a1) * R, cy + Math.sin(a1) * R];
        d += (i ? '' : 'M' + pt(p0)) + 'A5.4 5.4 0 0 1 ' + pt(p1);
        v +=
          'M' +
          pt([cx + Math.cos(a0) * 2.2, cy + Math.sin(a0) * 2.2]) +
          'L' +
          pt([cx + Math.cos(a0) * (R - 1.4), cy + Math.sin(a0) * (R - 1.4)]);
      }
      return (
        P(d + 'Z') +
        P(v) +
        P('M11.4 12.6L18 6.4') +
        dot(18.6, 5.6, 0.9) +
        dot(17.2, 5.2, 0.8) +
        dot(19.2, 7, 0.8)
      );
    })();
    // verveine: long, narrow, lance-shaped leaves in pairs up the stem
    I.verveine =
      P('M12 21.4V5') +
      P(leafD(12, 18.2, 5.4, 13.8, 1.35)) +
      P(leafD(12, 18.2, 18.6, 13.8, 1.35)) +
      P(leafD(12, 12.6, 6.2, 7.6, 1.3)) +
      P(leafD(12, 12.6, 17.8, 7.6, 1.3)) +
      P(leafD(12, 7.2, 12, 2.2, 1.2));
    // sureau: an umbel — rays from one point to a dome of tiny florets
    I.sureau = (function () {
      const c = [12, 15];
      const pts = [
        [5.2, 10.2],
        [7.6, 7],
        [12, 5.6],
        [16.4, 7],
        [18.8, 10.2],
      ];
      let d = 'M12 21.4V15';
      pts.forEach((p) => {
        const dx = p[0] - c[0],
          dy = p[1] - c[1],
          L = Math.hypot(dx, dy);
        d +=
          'M' +
          pt(c) +
          'L' +
          pt([p[0] - (dx / L) * 1.5, p[1] - (dy / L) * 1.5]);
      });
      return (
        P(d) +
        pts.map((p) => C(p[0], p[1], 1.5)).join('') +
        dot(9.6, 10.8, 0.75) +
        dot(14.4, 10.8, 0.75) +
        dot(12, 9.4, 0.75)
      );
    })();
    // cardamome: two plump ribbed pods, a few seeds
    I.cardamome =
      P(leafD(5.6, 19.4, 10.2, 5.2, 2.5)) +
      P('M6.6 16.4C7.6 13.2 8.4 10.4 9 8') +
      P(leafD(11.8, 20.6, 19.4, 8.2, 2.5)) +
      P('M13 18C14.8 15.4 16.2 13 17.4 10.6') +
      dot(17.6, 19.2, 0.85) +
      dot(19.8, 17.4, 0.85) +
      dot(20, 20.2, 0.85);
    // piment doux: a sweet chilli, green cap and curled stem
    I['piment-doux'] =
      P(
        'M14.6 7.4C17.2 7 18.8 8.8 18.6 11.4C18.2 15.6 13.6 19.6 6.2 20.6C5.2 20.7 4.8 19.8 5.6 19.2C10.4 16.2 12.4 12.6 12.6 9.8C12.7 8.4 13.4 7.6 14.6 7.4Z',
      ) +
      P('M12.7 9C13.6 7.4 15.4 6.6 17.2 7.1C17.9 7.3 18.4 7.9 18.6 8.6') +
      P('M15.6 7.1C15.3 5.5 15.8 4.1 17.1 3.2') +
      P('M16 10.6C15.7 12.6 14.6 14.4 12.9 15.8');
  })();
  /* ── agrumes ── */
  (function () {
    const m = M(-30, 12, 12, 0.86, -1, 2.4);
    const tip = ap(m, 20.6, 12);
    I.citron =
      P(xf(LEMON, m)) +
      P(xf('M8 10.4C8.8 9.4 10 8.9 11.2 8.8', m)) +
      leaf(tip[0], tip[1] - 0.2, 14.2, 3, 1.8);
  })();
  I['citron-vert'] =
    P('M3.5 8.4H20.5A8.5 8.5 0 0 1 3.5 8.4Z') +
    P('M5.7 8.4A6.3 6.3 0 0 0 18.3 8.4') +
    [30, 60, 90, 120, 150]
      .map((a) => {
        const r = (a * Math.PI) / 180;
        return P(
          'M' +
            pt([12 + Math.cos(r) * 1.1, 8.4 + Math.sin(r) * 1.1]) +
            'L' +
            pt([12 + Math.cos(r) * 5.1, 8.4 + Math.sin(r) * 5.1]),
        );
      })
      .join('');
  I.orange =
    C(12, 13.4, 7.6) +
    P('M12 5.8V4.4') +
    leaf(12.3, 5.1, 17.8, 3.2, 1.9) +
    dot(9.2, 11.4) +
    dot(15.2, 13.6) +
    dot(10.6, 16.6);
  I.pamplemousse =
    C(12, 12, 8.7) +
    (function () {
      let d = ''; // eight plump segments with a pith gap, not spokes
      for (let i = 0; i < 6; i++) {
        const a0 = ((i * 60 - 90 + 9) * Math.PI) / 180,
          a1 = (((i + 1) * 60 - 90 - 9) * Math.PI) / 180,
          am = (a0 + a1) / 2,
          r1 = 1.8,
          r2 = 6.2;
        d +=
          'M' +
          pt([12 + Math.cos(am) * r1, 12 + Math.sin(am) * r1]) +
          'L' +
          pt([12 + Math.cos(a0) * r2, 12 + Math.sin(a0) * r2]) +
          'A' +
          r2 +
          ' ' +
          r2 +
          ' 0 0 1 ' +
          pt([12 + Math.cos(a1) * r2, 12 + Math.sin(a1) * r2]) +
          'Z';
      }
      return P(d);
    })();
  I.yuzu =
    P(ell(12, 14, 7.8, 6.2)) +
    P('M10.3 7.95C10.6 7 11.2 6.5 12 6.5C12.8 6.5 13.4 7 13.7 7.95') +
    P('M12 6.5V4.9') +
    leaf(12, 4.9, 6.6, 3.2, 1.8) +
    leaf(12, 4.9, 17.4, 3.2, 1.8) +
    dot(8.4, 12.4) +
    dot(13.6, 11.2, 0.7) +
    dot(16.2, 15) +
    dot(10.8, 16.8, 0.7) +
    dot(7.2, 15.8, 0.7);
  I.agrumes =
    C(15.6, 9, 5) +
    P('M15.6 4V2.8') +
    leaf(15.8, 3.6, 20.6, 2.6, 1.8) +
    dot(17.6, 8.4, 0.7) +
    dot(15, 11.2, 0.7) +
    C(8.2, 15.6, 5.6) +
    C(8.2, 15.6, 4.1) +
    [0, 60, 120, 180, 240, 300]
      .map((a) => {
        const r = ((a - 90) * Math.PI) / 180;
        return P(
          'M' +
            pt([8.2 + Math.cos(r) * 0.9, 15.6 + Math.sin(r) * 0.9]) +
            'L' +
            pt([8.2 + Math.cos(r) * 3.3, 15.6 + Math.sin(r) * 3.3]),
        );
      })
      .join('');
  /* ── fruits tropicaux ── */
  I.mangue =
    P(
      'M12.8 5.6C17 5.8 19.9 9.6 19.5 14C19.1 17.8 16.1 20.4 12.5 20.4C9.5 20.4 7.6 18.8 7 16.8C6.6 15.4 7.3 14.3 6.9 12.7C6.4 10.5 6.5 8.5 8.3 7C9.5 6 11.1 5.5 12.8 5.6Z',
    ) +
    P('M12.5 5.6C12.4 4.6 12.7 3.7 13.3 3.1') +
    leaf(12.4, 4.4, 6.4, 3.6, 1.9) +
    P('M16.6 11.2C17.2 12.4 17.3 13.8 16.9 15.2');
  I.passion =
    C(12, 12, 8.6) +
    C(12, 12, 6.5) +
    [
      [10.2, 9.2],
      [13.9, 9.6],
      [15.6, 12.6],
      [9, 12.9],
      [12.3, 12.2],
      [10.9, 15.5],
      [14.2, 15.3],
    ]
      .map((s) => dot(s[0], s[1], 0.95))
      .join('');
  I.ananas =
    P(ell(12, 15, 5.4, 6.2)) +
    hatch(12, 15, 5.4, 6.2, [-3.6, 0, 3.6], 0.95) +
    leaf(12, 8.8, 12.3, 2.6, 1.1) +
    leaf(11.4, 9, 6.4, 5.4, 1.1) +
    leaf(12.6, 9, 17.6, 5.4, 1.1);
  (function () {
    const m = M(-16, 12, 12, 1, 0, 0.6);
    I.coco =
      P(xf(ell(12, 10.2, 8.2, 3), m)) +
      P(
        xf(
          'M3.8 10.2C3.8 15.8 7.4 19.8 12 19.8C16.6 19.8 20.2 15.8 20.2 10.2',
          m,
        ),
      ) +
      P(xf(ell(12, 10.4, 6.1, 1.9), m)) +
      P(xf('M7.6 15.4L8.6 16.3M11.4 17.6L12.6 17.6M15.4 16.3L16.4 15.4', m));
  })();
  I['fruits-tropicaux'] =
    P('M12 21.2V12.8') +
    leaf(12, 12.8, 3.6, 11.4, 1.8) +
    leaf(12, 12.8, 5.6, 5.2, 1.8) +
    leaf(12, 12.8, 12, 2.6, 1.8) +
    leaf(12, 12.8, 18.4, 5.2, 1.8) +
    leaf(12, 12.8, 20.4, 11.4, 1.8);
  /* ── fruits du verger ── */
  I.peche =
    P(
      'M12 6.6C7.7 6.3 4.6 9.4 4.6 13.4C4.6 17.6 8 20.6 12 20.6C16 20.6 19.4 17.6 19.4 13.4C19.4 9.4 16.3 6.3 12 6.6Z',
    ) +
    P('M12 6.8C10.3 9.4 10.1 14 11.8 18.8') +
    leaf(12.3, 6.4, 17.8, 3.6, 1.9) +
    P('M16.5 11C17.1 12 17.3 13.2 17.1 14.4');
  I.abricot =
    C(12, 12.8, 8) +
    P('M12 8.6C14.3 9.8 14.8 13.6 12 16.8C9.2 13.6 9.7 9.8 12 8.6Z') +
    P('M12 10.2V15') +
    P('M12 4.8V3.2');
  I.pomme =
    P(
      'M12 8.2C10.6 6.9 8.6 6.6 7 7.4C4.8 8.6 4 11.4 4.6 14.2C5.3 17.6 7.8 20.6 10.4 20.4C11.1 20.4 11.5 20 12 20C12.5 20 12.9 20.4 13.6 20.4C16.2 20.6 18.7 17.6 19.4 14.2C20 11.4 19.2 8.6 17 7.4C15.4 6.6 13.4 6.9 12 8.2Z',
    ) +
    P('M12 8.2C12 6.4 12.4 5 13.2 3.8') +
    leaf(12.7, 5.1, 17.6, 3, 1.8) +
    P('M7.2 11C7.6 10.2 8.2 9.7 9 9.5');
  I.poire =
    P(
      'M12 6.4C10.4 6.4 9.6 7.8 9.6 9.6C9.6 11.4 8.8 12.2 7.6 13.4C6.4 14.6 5.8 16 6 17.4C6.3 19.4 8.6 20.7 12 20.7C15.4 20.7 17.7 19.4 18 17.4C18.2 16 17.6 14.6 16.4 13.4C15.2 12.2 14.4 11.4 14.4 9.6C14.4 7.8 13.6 6.4 12 6.4Z',
    ) +
    P('M12 6.4C12 5 11.6 4 10.8 3.2') +
    leaf(11.9, 5, 16.6, 3.4, 1.8) +
    P('M8.6 15.4C8.4 16.2 8.5 17 8.9 17.6');
  I['fruits-du-verger'] =
    P(
      'M7.4 14.2C5.2 14 3.8 12.3 4.2 10.3C4.6 8.5 6.2 7.5 7.8 7.7C8.2 5.3 10 3.8 12.1 3.8C14.3 3.8 15.9 5.4 16.1 7.4C18.1 7.3 19.7 8.9 19.5 10.9C19.3 12.9 17.7 14.2 15.7 14.2Z',
    ) +
    P('M11.6 14.2V20.8M11.6 17.2L13.8 15') +
    P('M3.8 20.8H13.4') +
    C(17.6, 18.6, 2.2) +
    P('M17.6 16.4C17.6 15.6 18 15 18.7 14.7');
  /* ── vanille ── */
  I.vanille = (function () {
    let fl = '';
    for (let i = 0; i < 5; i++) {
      const a = ((-90 + i * 72) * Math.PI) / 180;
      fl += leafD(8.4, 8, 8.4 + Math.cos(a) * 4.6, 8 + Math.sin(a) * 4.6, 1.5);
    }
    return (
      P(fl) +
      C(8.4, 8, 1) +
      P(leafD(6.4, 21, 20.4, 9.6, 1.25)) +
      P(leafD(9.8, 21.4, 21, 13, 1.25))
    );
  })();
  (function () {
    // family: the vanilla orchid over one pod
    let fl = '';
    for (let i = 0; i < 5; i++) {
      const a = ((-90 + i * 72) * Math.PI) / 180;
      fl += leafD(12, 10.2, 12 + Math.cos(a) * 7, 10.2 + Math.sin(a) * 7, 2.1);
    }
    I['vanille-fleur'] =
      P(fl) +
      C(12, 10.2, 1.5) +
      P('M12 17.2V21.4') +
      P(leafD(12, 20.2, 17.4, 18.4, 1.8));
    I['vanille-famille'] = I['vanille-fleur'];
  })();
  /* ── chocolat ── */
  I.chocolat =
    P(
      'M4.5 6A2.5 2.5 0 0 1 7 3.5H14.4L15.6 5.2L17.3 4.8L17.8 6.6L19.5 7.6V18A2.5 2.5 0 0 1 17 20.5H7A2.5 2.5 0 0 1 4.5 18Z',
    ) + P('M12 3.5V20.5M4.5 9.3H19.5M4.5 14.9H19.5');
  I.cacao = (function () {
    const m = M(-32, 12, 12, 0.92, 0, 0.6);
    return (
      P(xf('M12 2.8L12 1.4', m)) +
      P(xf(POD, m)) +
      P(xf('M12 4.6L12 19.6', m)) +
      P(xf('M9.6 6.8C8.8 9.4 8.6 14.6 9.8 18.4', m)) +
      P(xf('M14.4 6.8C15.2 9.4 15.4 14.6 14.2 18.4', m))
    );
  })();
  I['chocolat-famille'] =
    P('M6.6 11.2V5.4A2.4 2.4 0 0 1 9 3H15A2.4 2.4 0 0 1 17.4 5.4V11.2') +
    P('M12 3V10.6M6.6 7H17.4') +
    P(
      'M5.4 12.2L7.6 10.8L9.8 12.2L12 10.8L14.2 12.2L16.4 10.8L18.6 12.2V19.4A1.6 1.6 0 0 1 17 21H7A1.6 1.6 0 0 1 5.4 19.4Z',
    ) +
    P('M8.6 16.2H15.4');
  I.noisette =
    P(
      'M11.2 5.6C11.8 6.8 17.6 8.6 17.8 13.6C18 17.6 15.4 20.6 11.6 20.6C7.8 20.6 5.2 17.6 5.4 13.6C5.6 8.6 10.6 6.8 11.2 5.6Z',
    ) +
    P('M5.9 15.8C7.8 17 9.8 17.5 11.6 17.5C13.4 17.5 15.4 17 17.3 15.8') +
    P('M11.2 5.6V3.6') +
    P(leafD(11.4, 4.2, 18.6, 3.6, 2)) +
    P('M8.2 10.6C8.8 9.8 9.6 9.2 10.4 8.9');
  /* ── café, caramel ── */
  I.cafe = (function () {
    const m = M(-34, 12, 12);
    return (
      P(xf(ell(12, 12, 6, 8.2), m)) +
      P(xf('M12 3.9C10.2 7 13.8 9.4 12 12C10.2 14.6 13.8 17 12 20.1', m))
    );
  })();
  I.caramel = (function () {
    const m = M(-24, 12, 12);
    return (
      P(
        xf(
          'M8.8 8.8L15.2 8.8C17 8.8 18.4 10.2 18.4 12C18.4 13.8 17 15.2 15.2 15.2L8.8 15.2C7 15.2 5.6 13.8 5.6 12C5.6 10.2 7 8.8 8.8 8.8Z',
          m,
        ),
      ) +
      P(xf('M5.7 11.2L2.8 8.8L2.8 15.2L5.7 12.8', m)) +
      P(xf('M18.3 11.2L21.2 8.8L21.2 15.2L18.3 12.8', m)) +
      P(xf('M9.6 8.9L8.4 15.1M13.4 8.9L12.2 15.1', m))
    );
  })();
  I['cafe-caramel'] =
    P('M5 10.2H16.4V14.4A4.8 4.8 0 0 1 11.6 19.2H9.8A4.8 4.8 0 0 1 5 14.4Z') +
    P('M16.4 11.2H17.4A2.3 2.3 0 0 1 17.4 15.8H16') +
    P('M3.8 21.2H17.6') +
    P('M8.6 7.8C8 6.6 9.4 5.8 8.8 4.4') +
    P('M12.4 7.8C11.8 6.6 13.2 5.8 12.6 4.4');
  /* ── menthe & plantes ── */
  I.menthe =
    P('M12 21.4V8.6') +
    leaf(12, 14.6, 4.2, 11.6, 2.6, true) +
    leaf(12, 14.6, 19.8, 11.6, 2.6, true) +
    leaf(12, 9.2, 12, 2.4, 2.2, true) +
    leaf(12, 19, 7.6, 17.6, 1.8) +
    leaf(12, 19, 16.4, 17.6, 1.8);
  I.basilic =
    P(
      'M12 3.2C16.8 5.8 18.8 10.4 18 14.4C17.2 18.2 14.6 19.8 12 20C9.4 19.8 6.8 18.2 6 14.4C5.2 10.4 7.2 5.8 12 3.2Z',
    ) +
    P('M12 6.4V21.6') +
    P(
      'M12 9.4L9.6 7.8M12 12.4L8.4 10.6M12 15.4L8.8 13.8M12 9.4L14.4 7.8M12 12.4L15.6 10.6M12 15.4L15.2 13.8',
    );
  I.gingembre =
    P(
      'M4.2 15C3.8 13.2 5 11.8 6.8 12C7 10.4 8.4 9.4 10 9.8C10.8 8.6 12.4 8.2 13.6 9L15.6 7C16.4 6.2 17.6 6.2 18.4 7C19.2 7.8 19 9 18.2 9.8L16.4 11.6C17.6 12 18.4 13.2 18.2 14.6C19.6 15.2 20.4 16.6 19.8 18C19.2 19.4 17.6 19.8 16.2 19.2C15 20.2 13.2 20.2 12.2 19.2C11 20.2 9 20 8.2 18.8C6.4 19.2 4.6 18 4.4 16.2Z',
    ) +
    P('M8.6 13.2L9.3 14.6M12.4 12.2L12.8 13.8M15.2 15.2L16.6 15.8') +
    P('M16.6 7.6L17.8 8.8');
  I.rose = (function () {
    let d = '';
    const R = 7.6;
    for (let i = 0; i < 5; i++) {
      const a0 = ((-90 + i * 72) * Math.PI) / 180,
        a1 = ((-90 + (i + 1) * 72) * Math.PI) / 180;
      d +=
        (i ? '' : 'M' + pt([12 + R * Math.cos(a0), 12 + R * Math.sin(a0)])) +
        'A4.7 4.7 0 0 1 ' +
        pt([12 + R * Math.cos(a1), 12 + R * Math.sin(a1)]);
    }
    return (
      P(d + 'Z') +
      P(
        'M12.6 11.2C13.6 11.4 13.8 12.8 12.8 13.4C11.6 14 10.2 13.2 10.2 11.8C10.2 10 12 8.9 13.7 9.3C15.6 9.8 16.4 11.9 15.8 13.7C15 16 12.4 17 10.2 16.2C7.9 15.3 7 12.6 7.9 10.4C8.5 8.9 9.8 7.9 11.2 7.6',
      )
    );
  })();
  I['the-vert'] =
    P('M12 21.4C12 17.8 12.2 15 12.6 12.8') +
    leaf(12.2, 17, 4.2, 14.2, 2.4, true) +
    leaf(12.5, 14.2, 19.8, 9.8, 2.4, true) +
    leaf(12.6, 12.8, 11, 2.8, 1.8);
  I.cannelle =
    stick(5.4, 17.6, 15.8, 5.6, 3.2) + stick(8.6, 20.2, 19, 8.2, 3.2);
  I.rhubarbe = (function () {
    const st = (x0, y0, x1, y1, w) => {
      const dx = x1 - x0,
        dy = y1 - y0,
        L = Math.hypot(dx, dy),
        nx = ((-dy / L) * w) / 2,
        ny = ((dx / L) * w) / 2;
      return (
        P(
          'M' +
            pt([x1 + nx, y1 + ny]) +
            'L' +
            pt([x0 + nx, y0 + ny]) +
            'A' +
            f(w / 2) +
            ' ' +
            f(w / 2) +
            ' 0 0 0 ' +
            pt([x0 - nx, y0 - ny]) +
            'L' +
            pt([x1 - nx, y1 - ny]),
        ) + ''
      );
    };
    return (
      st(5, 20.4, 13, 10.4, 3) +
      st(9.8, 21.2, 16.6, 12.6, 3) +
      P(leafD(14.2, 9.6, 19.8, 2.8, 3, true))
    );
  })();
  (function () {
    let d = '';
    const cx = 12,
      cy = 11.6;
    [
      [-120, 7.6, 2.7],
      [-60, 7.6, 2.7],
      [170, 7, 2.4],
      [10, 7, 2.4],
      [90, 7.4, 2.7],
    ].forEach((p) => {
      const a = (p[0] * Math.PI) / 180,
        r0 = 1.5;
      d += leafD(
        cx + Math.cos(a) * r0,
        cy + Math.sin(a) * r0,
        cx + Math.cos(a) * p[1],
        cy + Math.sin(a) * p[1],
        p[2],
      );
    });
    I.violette = P(d) + C(cx, cy, 1.4);
  })();
  I['menthe-plantes'] =
    P('M5.4 21C8.4 17.8 11.6 12.6 13.6 4.6') +
    leaf(7.4, 18.6, 3.2, 14.2, 2) +
    leaf(9.8, 15.4, 15.6, 14.8, 2) +
    leaf(11.6, 11.6, 6.6, 7.8, 2) +
    leaf(12.8, 8.4, 18.6, 7.6, 2) +
    leaf(13.6, 4.6, 10.8, 1.8, 1.8);

  /* ── produits ── */
  I.shaker =
    P('M8.2 6.4L8.7 3.6H15.3L15.8 6.4') +
    P('M10.6 3.6V2.6H13.4V3.6') +
    P(
      'M7.2 6.4H16.8L15.9 19.9A1.5 1.5 0 0 1 14.4 21.3H9.6A1.5 1.5 0 0 1 8.1 19.9Z',
    ) +
    P('M7.4 9.2H16.6') +
    P('M9.7 12.6H11.5M9.7 15.4H11.5M9.7 18.2H11.5');
  I.bouteille =
    P('M10 2.8H14V5H10Z') +
    P(
      'M10.4 5L9.8 6.8C8.4 7.6 7.6 8.8 7.6 10.4V19.4A2 2 0 0 0 9.6 21.4H14.4A2 2 0 0 0 16.4 19.4V10.4C16.4 8.8 15.6 7.6 14.2 6.8L13.6 5',
    ) +
    P('M7.6 13C9 12.2 10.5 12.2 12 13C13.5 13.8 15 13.8 16.4 13') +
    C(12, 17.4, 1.7);
  I.canette =
    P(
      'M7.4 5.6C7.4 4.4 9.4 3.6 12 3.6C14.6 3.6 16.6 4.4 16.6 5.6V18.4C16.6 19.6 14.6 20.4 12 20.4C9.4 20.4 7.4 19.6 7.4 18.4Z',
    ) +
    P('M7.4 5.6C7.4 6.8 9.4 7.6 12 7.6C14.6 7.6 16.6 6.8 16.6 5.6') +
    P('M11 5.3H13') +
    C(10.4, 13.6, 1) +
    C(13.2, 11.4, 0.8) +
    C(13.4, 16, 0.9);
  I.eclair = P('M13.6 2.8L5.8 13.2H11.6L10.4 21.2L18.2 10.4H12.4Z');
  I['verre-de-lait'] =
    P(
      'M6.4 4H17.6L16.2 19.6A1.8 1.8 0 0 1 14.4 21.2H9.6A1.8 1.8 0 0 1 7.8 19.6Z',
    ) + P('M7 10C8.6 10.8 10.3 10.8 12 10C13.7 9.2 15.4 9.2 17 10');
  I.brique =
    P('M5.6 8.2H14.4V21H5.6Z') +
    P('M14.4 8.2L18.4 5.8V18.6L14.4 21') +
    P('M5.6 8.2L9.6 5.8H18.4') +
    P('M11.6 4V5.8') +
    leaf(10, 18.6, 10, 11.4, 1.8, true);
  I.tasse =
    P('M4.6 9.6H16.4V14.4A5 5 0 0 1 11.4 19.4H9.6A5 5 0 0 1 4.6 14.4Z') +
    P('M16.4 10.8H17.4A2.4 2.4 0 0 1 17.4 15.6H16.1') +
    P('M3.6 21.2H17.4') +
    P('M10.4 9.6V5.6') +
    P('M9.2 3H11.6V5.6H9.2Z');
  I.sachet =
    P(
      'M6.6 3.8L8.4 3L10.2 3.8L12 3L13.8 3.8L15.6 3L17.4 3.8V18.6A2.4 2.4 0 0 1 15 21H9A2.4 2.4 0 0 1 6.6 18.6Z',
    ) +
    P('M6.6 6.4H17.4') +
    P('M6.6 8.8L7.8 8.8') +
    P('M9 17.6C9.9 15.4 10.9 14.4 12 14.4C13.1 14.4 14.1 15.4 15 17.6Z');
  I['pret-a-boire'] =
    P('M6.2 7.4H17.8') +
    P('M7 7.4L7.6 5.4H16.4L17 7.4') +
    P(
      'M7.2 7.4L8.5 20.1A1.4 1.4 0 0 0 9.9 21.3H14.1A1.4 1.4 0 0 0 15.5 20.1L16.8 7.4',
    ) +
    P('M12.8 5.4L14.2 2.2L16.4 2.8') +
    P('M7.7 12.2H16.3');
  /* ── cibles ── */
  I.sportifs =
    P('M7.6 12H16.4') +
    '<rect x="4.8" y="6.6" width="2.8" height="10.8" rx="1.4"/><rect x="16.4" y="6.6" width="2.8" height="10.8" rx="1.4"/>' +
    P('M3 9.8V14.2M21 9.8V14.2');
  I.famille =
    C(7.6, 7, 2.5) +
    C(16.4, 7, 2.5) +
    C(12, 12.6, 1.9) +
    P('M3.2 20C3.2 15.8 5.2 12.9 7.6 12.9C8.4 12.9 9.1 13.2 9.7 13.6') +
    P('M20.8 20C20.8 15.8 18.8 12.9 16.4 12.9C15.6 12.9 14.9 13.2 14.3 13.6') +
    P('M8.8 20.6C8.8 17.8 10.2 16.1 12 16.1C13.8 16.1 15.2 17.8 15.2 20.6');
  I['grand-public'] =
    P(
      'M3.4 9.6H20.6L18.9 19.4A1.8 1.8 0 0 1 17.1 21H6.9A1.8 1.8 0 0 1 5.1 19.4Z',
    ) +
    P('M8 9.6L10.6 3.8M16 9.6L13.4 3.8') +
    P('M9.2 13.2V17.4M12 13.2V17.4M14.8 13.2V17.4');
  I.premium =
    P('M7.2 4H16.8L20.6 9.2L12 20.4L3.4 9.2Z') +
    P('M3.4 9.2H20.6') +
    P('M7.2 4L9.6 9.2L12 4L14.4 9.2L16.8 4') +
    P('M9.6 9.2L12 20.4L14.4 9.2');
  /* ── interface ── */
  I.mic =
    P('M12 3.4A3 3 0 0 1 15 6.4V11.6A3 3 0 0 1 9 11.6V6.4A3 3 0 0 1 12 3.4Z') +
    P('M5.8 11.2A6.2 6.2 0 0 0 18.2 11.2') +
    P('M12 17.4V20.6M9 20.6H15');
  I.stop = '<rect x="6.5" y="6.5" width="11" height="11" rx="2.6"/>';
  I['arrow-up'] = P('M12 19.5V4.5M6 10.5L12 4.5L18 10.5');
  I['arrow-right'] = P('M4.5 12H19.5M13.5 6L19.5 12L13.5 18');
  I.history =
    P('M3.9 12A8.1 8.1 0 1 0 6.3 6.3L3.8 8.6') +
    P('M3.8 4.6V8.6H7.8') +
    P('M12 7.8V12L14.9 13.8');
  I.sparkle =
    P(
      'M10.4 3.4C10.9 7.4 12.6 9.1 16.6 9.6C12.6 10.1 10.9 11.8 10.4 15.8C9.9 11.8 8.2 10.1 4.2 9.6C8.2 9.1 9.9 7.4 10.4 3.4Z',
    ) +
    P(
      'M17.6 14.4C17.8 16 18.5 16.7 20.1 16.9C18.5 17.1 17.8 17.8 17.6 19.4C17.4 17.8 16.7 17.1 15.1 16.9C16.7 16.7 17.4 16 17.6 14.4Z',
    );
  I.swap =
    P('M4.6 8.4H18.6M15 4.8L18.6 8.4L15 12') +
    P('M19.4 15.6H5.4M9 12L5.4 15.6L9 19.2');
  I.user =
    C(12, 8, 3.7) +
    P('M4.8 20.4C4.8 16.4 8 13.8 12 13.8C16 13.8 19.2 16.4 19.2 20.4');
  I.phone = P(
    'M8.6 3.6H6.2A2 2 0 0 0 4.2 5.8C4.6 13.6 10.4 19.4 18.2 19.8A2 2 0 0 0 20.4 17.8V15.4L16.4 13.8L14.4 15.8C11.8 14.6 9.4 12.2 8.2 9.6L10.2 7.6Z',
  );
  I.mail =
    '<rect x="3.4" y="5.4" width="17.2" height="13.2" rx="2.4"/>' +
    P('M4.2 7.2L12 12.8L19.8 7.2');
  I.filter = P('M4 5H20L14 12.6V18.6L10 20.4V12.6Z');
  I.search = C(10.6, 10.6, 6.4) + P('M15.4 15.4L20.2 20.2');
  I.check = P('M5 12.6L9.8 17.4L19 7.4');
  I.close = P('M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5');
  I['chevron-down'] = P('M6.5 9.5L12 15L17.5 9.5');
  I.settings = gear();
  I.building =
    P('M5 21V5.4A1.4 1.4 0 0 1 6.4 4H13.6A1.4 1.4 0 0 1 15 5.4V21') +
    P('M15 9.6H18A1.4 1.4 0 0 1 19.4 11V21') +
    P('M3.4 21H20.6') +
    dot(8.3, 8) +
    dot(11.7, 8) +
    dot(8.3, 11.6) +
    dot(11.7, 11.6) +
    dot(8.3, 15.2) +
    dot(11.7, 15.2) +
    P('M17.2 13.4V13.5M17.2 16.6V16.7');
  I.clock = C(12, 12, 8.6) + P('M12 7.2V12L15.2 14');
  I.truck =
    P('M9 16.6H14.2V6H3V16.6H5') +
    P('M14.2 9.4H17.8L20.8 12.6V16.6H19.1') +
    P('M15.3 16.6H14.2') +
    C(7, 16.8, 1.95) +
    C(17.2, 16.8, 1.95);
  I.document =
    P(
      'M13.6 3.4H6.8A1.4 1.4 0 0 0 5.4 4.8V19.2A1.4 1.4 0 0 0 6.8 20.6H17.2A1.4 1.4 0 0 0 18.6 19.2V8.4Z',
    ) +
    P('M13.6 3.4V8.4H18.6') +
    P('M8.6 12.6H15.4M8.6 16.2H13.2');
  I.drop = P(
    'M12 3.4C15.2 7.4 17.8 10.8 17.8 14.2A5.8 5.8 0 0 1 6.2 14.2C6.2 10.8 8.8 7.4 12 3.4Z',
  );

  /* ── taste mode (question « Une saveur ou un accord ? ») ── */
  const DROP_ABS =
    'M12 3.4C15.2 7.4 17.8 10.8 17.8 14.2C17.8 17.4 15.2 20 12 20C8.8 20 6.2 17.4 6.2 14.2C6.2 10.8 8.8 7.4 12 3.4Z';
  I['saveur-unique'] =
    P(xf(DROP_ABS, M(0, 12, 12, 1.04, 0, 0.2))) +
    P('M9 15C8.9 13.4 9.5 11.8 10.6 10.4');
  (function () {
    // two drops meeting: the overlap is the accord
    const a = M(-14, 12, 12, 0.84, -3.3, 0.6),
      b = M(14, 12, 12, 0.84, 3.3, 0.6);
    I.accord =
      P(xf(DROP_ABS, a)) +
      P(xf(DROP_ABS, b)) +
      P(xf('M9 15C8.9 13.4 9.5 11.8 10.6 10.4', a));
  })();

  /* ───────────── ids, aliases, groups ───────────── */
  const ALIAS = {
    // families (the family icon is the composition; the blend note uses it too)
    'fruits-rouges-melange': 'fruits-rouges',
    'melange-fruits-rouges': 'fruits-rouges',
    'fruits-du-verger': 'fruits-du-verger',
    vanille_family: 'vanille-famille',
    chocolat_family: 'chocolat-famille',
    // products (engine PRODUCT_META icons are object names: both spellings work)
    'boisson-proteinee': 'shaker',
    'eau-aromatisee': 'bouteille',
    soda: 'canette',
    'boisson-energisante': 'eclair',
    'produit-laitier': 'verre-de-lait',
    'boisson-vegetale': 'brique',
    'the-infusion': 'tasse',
    poudre: 'sachet',
    stick: 'sachet',
    bouteille: 'bouteille',
    verre: 'verre-de-lait',
    lait: 'verre-de-lait',
    // extra notes (same fallbacks as the engine)
    myrtilles: 'myrtille',
    bleuet: 'myrtille',
    blueberry: 'myrtille',
    lychee: 'litchi',
    'fleur-de-sureau': 'sureau',
    elderflower: 'sureau',
    piment: 'piment-doux',
    'verveine-citronnee': 'verveine',
    // spellings
    mure: 'mure',
    mûre: 'mure',
    pêche: 'peche',
    café: 'cafe',
    'thé-vert': 'the-vert',
    the: 'the-vert',
    citron_vert: 'citron-vert',
    lime: 'citron-vert',
    strawberry: 'fraise',
    raspberry: 'framboise',
    lemon: 'citron',
    vanilla: 'vanille',
    chocolate: 'chocolat',
    coffee: 'cafe',
    mint: 'menthe',
    basil: 'basilic',
    // ui
    microphone: 'mic',
    arrow: 'arrow-right',
    send: 'arrow-up',
    x: 'close',
    gear: 'settings',
    calendar: 'clock',
    time: 'clock',
    delivery: 'truck',
    file: 'document',
    goutte: 'drop',
    unknown: 'drop',
    'grand public': 'grand-public',
    unique: 'saveur-unique',
    saveur: 'saveur-unique',
    'accord-de-saveurs': 'accord',
    pairing: 'accord',
  };
  const FAMILY_ICON = {
    vanille: 'vanille-famille',
    chocolat: 'chocolat-famille',
  };
  const GROUPS = {
    notes: [
      'fraise',
      'framboise',
      'cassis',
      'cerise',
      'groseille',
      'mure',
      'fruits-rouges-melange',
      'citron',
      'citron-vert',
      'orange',
      'pamplemousse',
      'yuzu',
      'mangue',
      'passion',
      'ananas',
      'coco',
      'peche',
      'abricot',
      'pomme',
      'poire',
      'vanille',
      'chocolat',
      'cacao',
      'cafe',
      'caramel',
      'noisette',
      'menthe',
      'basilic',
      'gingembre',
      'rose',
      'the-vert',
      'cannelle',
      'rhubarbe',
      'violette',
    ],
    families: [
      'fruits-rouges',
      'agrumes',
      'fruits-tropicaux',
      'fruits-du-verger',
      'vanille-famille',
      'chocolat-famille',
      'cafe-caramel',
      'menthe-plantes',
    ],
    products: [
      'boisson-proteinee',
      'eau-aromatisee',
      'soda',
      'boisson-energisante',
      'produit-laitier',
      'boisson-vegetale',
      'the-infusion',
      'poudre',
      'pret-a-boire',
    ],
    targets: ['sportifs', 'famille', 'grand-public', 'premium'],
    extras: [
      'myrtille',
      'litchi',
      'hibiscus',
      'verveine',
      'sureau',
      'cardamome',
      'piment-doux',
    ],
    taste: ['saveur-unique', 'accord'],
    ui: [
      'mic',
      'stop',
      'arrow-up',
      'arrow-right',
      'history',
      'sparkle',
      'swap',
      'user',
      'phone',
      'mail',
      'filter',
      'search',
      'check',
      'close',
      'chevron-down',
      'settings',
      'building',
      'clock',
      'truck',
      'document',
      'drop',
    ],
  };
  const fold = (s) =>
    String(s == null ? '' : s)
      .trim()
      .toLowerCase();
  function resolve(id, kind) {
    let k = fold(id);
    if (kind === 'family' && FAMILY_ICON[k]) return FAMILY_ICON[k];
    if (I[k]) return k;
    if (ALIAS[k] && I[ALIAS[k]]) return ALIAS[k];
    const plain = k.normalize
      ? k.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-')
      : k;
    if (I[plain]) return plain;
    if (ALIAS[plain] && I[ALIAS[plain]]) return ALIAS[plain];
    return null;
  }
  function esc(s) {
    return String(s).replace(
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
  let uid = 0;
  function svg(id, opts) {
    opts = opts || {};
    const key = resolve(id, opts.kind) || 'drop';
    const size = +opts.size > 0 ? +opts.size : 24,
      sw = +opts.stroke > 0 ? +opts.stroke : 1.5;
    const cls =
      'n-icon n-icon--' + key + (opts.className ? ' ' + opts.className : '');
    let a11y = ' aria-hidden="true" focusable="false"',
      title = '';
    if (opts.title) {
      const tid = 'ni' + ++uid;
      a11y = ' role="img" aria-labelledby="' + tid + '" focusable="false"';
      title = '<title id="' + tid + '">' + esc(opts.title) + '</title>';
    }
    return (
      '<svg class="' +
      cls +
      '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="' +
      size +
      '" height="' +
      size +
      '" fill="none" stroke="currentColor" stroke-width="' +
      sw +
      '" stroke-linecap="round" stroke-linejoin="round"' +
      a11y +
      '>' +
      title +
      I[key] +
      '</svg>'
    );
  }
  window.NotaIcons = {
    version: '3.0.0',
    svg: svg,
    has(id) {
      return !!resolve(id);
    },
    resolve(id) {
      return resolve(id) || 'drop';
    },
    ids() {
      return Object.keys(I);
    },
    groups: GROUPS,
    /* the family icon (vanille / chocolat have their own composition, distinct from the note) */
    family(id, opts) {
      return svg(id, Object.assign({}, opts, { kind: 'family' }));
    },
  };
})();
