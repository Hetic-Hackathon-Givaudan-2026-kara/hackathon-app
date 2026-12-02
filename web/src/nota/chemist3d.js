/* src/chemist3d.js */
/* Nota · V5.5 — NotaChemist3D: a flavourist in a lab coat fills the proposed vials, one after another (WebGL1, no dependency).
   The figure (head with glasses, lab coat with collar, lapels and pocket, two jointed arms, hands, a pipette) is modelled with
   SDFs and sampled into ~13 000 surface points (contour scan + free points), one rigid segment per limb part, skinned on the
   GPU by nine matrices (two-bone IK per arm). Vials, liquids, the bench and a defocused lab are point clouds too; drops,
   splashes and light bursts are analytic GPU particles. One HTML label per vial is projected under its base every frame.
   API: NotaChemist3D.mount(host, { refs: [{ id, name, color, tag, best }], label, locale }) → { el, destroy() } | null */
(function () {
  'use strict';
  var doc = document;
  var RM = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };
  var TAU = Math.PI * 2;

  /* ── maths ── */
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function len(x, y, z) {
    return Math.sqrt(x * x + y * y + z * z);
  }
  function ell(px, py, pz, rx, ry, rz) {
    // ellipsoid SDF (iq)
    var k0 = len(px / rx, py / ry, pz / rz),
      k1 = len(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
  }
  function smin(a, b, k) {
    var h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }
  function smax(a, b, k) {
    return -smin(-a, -b, k);
  }
  function cap(px, py, pz, ax, ay, az, bx, by, bz, r) {
    return cone(px, py, pz, ax, ay, az, bx, by, bz, r, r);
  }
  function cone(px, py, pz, ax, ay, az, bx, by, bz, ra, rb) {
    // tapered capsule (approximate distance, fine for sampling)
    var pax = px - ax,
      pay = py - ay,
      paz = pz - az,
      bax = bx - ax,
      bay = by - ay,
      baz = bz - az;
    var h = clamp(
      (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz),
      0,
      1,
    );
    return (
      len(pax - bax * h, pay - bay * h, paz - baz * h) - (ra + (rb - ra) * h)
    );
  }
  function grad(f, x, y, z, out) {
    // tetrahedral gradient: 4 evaluations
    var e = 0.0015,
      a = f(x + e, y - e, z - e),
      b = f(x - e, y - e, z + e),
      c = f(x - e, y + e, z - e),
      d = f(x + e, y + e, z + e);
    out[0] = a - b - c + d;
    out[1] = -a - b + c + d;
    out[2] = -a + b - c + d;
    var l = len(out[0], out[1], out[2]) || 1;
    out[0] /= l;
    out[1] /= l;
    out[2] /= l;
  }
  function rng(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hex(h, f) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim());
    if (!m) return f || [0.85, 0.22, 0.31];
    var n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function glow(c) {
    // a light-emitting version of a pigment: keeps the hue, lifts the value
    var mx = Math.max(c[0], c[1], c[2], 0.001),
      k = 1 / mx;
    return [
      Math.min(1, c[0] * k * 0.92 + 0.06),
      Math.min(1, c[1] * k * 0.92 + 0.06),
      Math.min(1, c[2] * k * 0.92 + 0.06),
    ];
  }
  function eout(u) {
    u = clamp(u, 0, 1);
    return 1 - Math.pow(1 - u, 3);
  }
  function eio(u) {
    u = clamp(u, 0, 1);
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }
  function ss(u) {
    u = clamp(u, 0, 1);
    return u * u * (3 - 2 * u);
  }
  function win(t, a, b) {
    return clamp((t - a) / (b - a), 0, 1);
  }
  function esc(x) {
    return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[c];
    });
  }

  /* ── world layout: 1 unit ≈ 50 cm, y = 0 at the chemist's shoulder line, the camera looks down −z ── */
  var BENCH = -1.06,
    BENCH_F = 0.88,
    BENCH_B = -0.26; // bench top, front and back edges
  var BODY_Z = -0.5,
    VIAL_Z = 0.34,
    BEST_DZ = 0.1; // chemist behind the bench, vials on it
  var VIAL_H = 0.4,
    VR = 0.122,
    LIQ_H = 0.22; // vial height, body radius, max liquid height
  var L1 = 0.56,
    L2 = 0.5; // upper arm, forearm
  var HS = 0.27,
    HEAD_Y = 0.336,
    HEAD_Z = 0.035; // head: scale of the sculpted SDF + placement
  var HEAD_TOP = HEAD_Y + 0.29;
  var SHX = 0.37,
    SHY = -0.075,
    SHZ = -0.01; // shoulder joints (body space)
  var NECK = [0, 0.03, -0.03],
    HIP = [0, -1.02, -0.02]; // head and lean pivots (body space)
  var TIP = [0, -0.262, 0.1]; // pipette tip in the right hand's frame

  /* ── SDFs, body space (faces +z, x = the chemist's left) ── */
  function head(x, y, z) {
    // the sculpted head of NotaScent3D (faces −x, unit scale), with shallower eye sockets
    var az = Math.abs(z);
    var d = ell(x - 0.08, y - 0.3, z, 0.66, 0.7, 0.56);
    d = smin(d, ell(x + 0.22, y + 0.16, z, 0.47, 0.56, 0.39), 0.22);
    d = smin(d, ell(x + 0.5, y + 0.57, z, 0.15, 0.12, 0.17), 0.14);
    var nx = x + 0.67,
      ny = y,
      c = Math.cos(-0.45),
      s = Math.sin(-0.45);
    d = smin(
      d,
      ell(nx * c - ny * s, nx * s + ny * c, z, 0.12, 0.24, 0.08),
      0.08,
    );
    d = smin(d, ell(x + 0.815, y + 0.14, z, 0.075, 0.062, 0.072), 0.05);
    d = smin(d, ell(x + 0.74, y + 0.18, az - 0.075, 0.055, 0.038, 0.048), 0.04);
    d = smin(d, ell(x + 0.57, y - 0.25, z, 0.12, 0.075, 0.32), 0.12);
    d = smin(d, ell(x + 0.385, y + 0.07, az - 0.22, 0.18, 0.16, 0.14), 0.16);
    d = smin(d, ell(x + 0.665, y + 0.34, z, 0.07, 0.045, 0.15), 0.05);
    d = smin(d, ell(x + 0.645, y + 0.425, z, 0.06, 0.042, 0.13), 0.05);
    d = smax(d, -ell(x + 0.66, y - 0.12, az - 0.17, 0.06, 0.04, 0.07), 0.05);
    d = smin(d, ell(x - 0.12, y - 0.02, az - 0.53, 0.11, 0.19, 0.05), 0.05);
    d = smin(d, cap(x, y, z, 0.06, -0.55, 0, 0.2, -1.5, 0, 0.3), 0.16);
    return d;
  }
  function headToBody(x, y, z, o) {
    o[0] = z * HS;
    o[1] = y * HS + HEAD_Y;
    o[2] = -x * HS + HEAD_Z;
  }
  function torso(x, y, z) {
    var ax = Math.abs(x);
    var d = ell(x, y + 0.36, z, 0.325, 0.44, 0.2); // rib cage
    d = smin(d, ell(x, y + 0.88, z + 0.01, 0.3, 0.46, 0.185), 0.2); // abdomen, down behind the bench
    d = smin(
      d,
      cap(ax, y, z, 0.06, 0.02, -0.045, 0.33, -0.05, -0.025, 0.08),
      0.1,
    ); // trapezius → shoulder
    d = smin(d, ell(ax - SHX + 0.01, y - SHY, z - SHZ, 0.088, 0.1, 0.1), 0.07); // sleeve heads
    d = smin(d, ell(ax - 0.135, y + 0.26, z - 0.08, 0.15, 0.11, 0.13), 0.08); // chest
    d = smin(d, cap(x, y, z, 0, -0.12, -0.035, 0, 0.08, -0.03, 0.074), 0.05); // neck base
    var cz = z + 0.03,
      ring = Math.sqrt(x * x + cz * cz); // rolled collar, highest at the back
    var col = len(ring - 0.102, y - 0.035 - Math.max(0, -cz) * 0.32, 0) - 0.024;
    col = smax(col, cz - 0.07, 0.02);
    return smin(d, col, 0.015);
  }
  function upperArm(x, y, z) {
    return smin(
      cone(x, y, z, 0, 0, 0, 0, -L1, 0, 0.088, 0.074),
      ell(x, y + 0.01, z, 0.092, 0.1, 0.092),
      0.05,
    );
  }
  function foreArm(x, y, z) {
    var d = smin(
      cone(x, y, z, 0, 0, 0, 0, -0.44, 0, 0.077, 0.066),
      ell(x, y, z, 0.08, 0.085, 0.08),
      0.04,
    );
    return Math.min(d, cone(x, y, z, 0, -0.42, 0, 0, -L2, 0, 0.041, 0.037));
  }
  function handR(x, y, z) {
    // frame: wrist at origin, +z = heading, +y up; holds the pipette upright at z = 0.1
    var d = ell(x, y + 0.004, z - 0.052, 0.034, 0.054, 0.058);
    d = smin(d, ell(x, y + 0.006, z - 0.104, 0.043, 0.05, 0.036), 0.03);
    return smin(
      d,
      cap(x, y, z, -0.03, 0.0, 0.04, -0.022, 0.046, 0.096, 0.016),
      0.02,
    );
  }
  function handL(x, y, z) {
    // flat on the bench, palm down
    var d = ell(x, y - 0.014, z - 0.066, 0.052, 0.019, 0.07);
    for (var i = 0; i < 4; i++) {
      var fx = -0.036 + i * 0.024;
      d = smin(
        d,
        cap(
          x,
          y,
          z,
          fx,
          0.01,
          0.11,
          fx * 1.18,
          0.005,
          0.192 - Math.abs(i - 1.6) * 0.02,
          0.0125,
        ),
        0.014,
      );
    }
    return smin(
      d,
      cap(x, y, z, -0.05, 0.012, 0.03, -0.088, 0.007, 0.096, 0.014),
      0.02,
    );
  }

  /* ── point cloud: per point pos(3) nrm(3) data(4: rnd, kind, alpha, segment | vial) ──
     kinds  0 skin · 1 coat · 2 line accent · 3 lime accent · 4 hair · 5 pipette glass · 6 pipette liquid   (figure, segment matrix)
            7 vial glass · 8 liquid · 9 meniscus · 10 halo                                                  (vial index)
            11 bench · 12 lab bokeh · 13 dust                                                               (world)
     segments 0 none · 1 torso · 2 head · 3 R upper arm · 4 R forearm · 5 R hand · 6 L upper arm · 7 L forearm · 8 L hand */
  function Cloud() {
    this.a = [];
  }
  Cloud.prototype.push = function (x, y, z, nx, ny, nz, r, kind, al, seg) {
    this.a.push(x, y, z, nx, ny, nz, r, kind, al, seg);
  };

  function sampleSDF(C, R, f, box, n, step, sliceP, eps, emit) {
    var g = [0, 0, 0],
      got = 0,
      tries = 0;
    while (got < n && tries < n * 9) {
      tries++;
      var slice = R() < sliceP,
        x = box[0] + R() * (box[1] - box[0]),
        y = box[2] + R() * (box[3] - box[2]),
        z = box[4] + R() * (box[5] - box[4]);
      if (slice) y = Math.round(y / step) * step;
      for (var it = 0; it < 5; it++) {
        var d = f(x, y, z);
        grad(f, x, y, z, g);
        if (slice) {
          var l = Math.sqrt(g[0] * g[0] + g[2] * g[2]);
          if (l < 0.25) break;
          x -= (d * g[0]) / l;
          z -= (d * g[2]) / l;
        } else {
          x -= d * g[0];
          y -= d * g[1];
          z -= d * g[2];
        }
      }
      if (Math.abs(f(x, y, z)) > eps) continue;
      grad(f, x, y, z, g);
      if (emit(x, y, z, g[0], g[1], g[2], slice, R())) got++;
    }
  }
  function onFront(f, x, y, o) {
    // projects a front-view point onto the surface of f (sphere tracing along −z)
    var z = 0.5;
    for (var i = 0; i < 60; i++) {
      var d = f(x, y, z);
      if (d < 0.0008) break;
      z -= Math.max(d, 0.0015);
    }
    o[0] = x;
    o[1] = y;
    o[2] = z;
  }
  function polyline(pts, n, cb) {
    // n points spread evenly along a polyline [x0,y0,x1,y1,...]
    var segs = [],
      total = 0,
      i;
    for (i = 0; i + 3 < pts.length; i += 2) {
      var l = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
      segs.push(l);
      total += l;
    }
    for (var k = 0; k < n; k++) {
      var s = ((k + 0.5) / n) * total,
        j = 0;
      while (j < segs.length - 1 && s > segs[j]) {
        s -= segs[j];
        j++;
      }
      var u = segs[j] ? s / segs[j] : 0;
      cb(
        pts[j * 2] + (pts[j * 2 + 2] - pts[j * 2]) * u,
        pts[j * 2 + 1] + (pts[j * 2 + 3] - pts[j * 2 + 1]) * u,
      );
    }
  }

  function figureSteps(q) {
    // q: density factor (1 desktop, ~0.62 small screens); three slices so a cold build never blocks a frame for long
    var C = new Cloud(),
      R = rng(20261202),
      w = [0, 0, 0],
      g = [0, 0, 0],
      N = function (v) {
        return Math.max(40, Math.round(v * q));
      };
    // head + hair (scent3d head space, then placed), in two halves
    var headPts = function (cnt) {
      sampleSDF(
        C,
        R,
        head,
        [-0.95, 0.8, -1.25, 1.05, -0.66, 0.66],
        cnt,
        0.068,
        0.6,
        0.006,
        function (x, y, z, nx, ny, nz, sl, r) {
          if (y < -1.25) return false;
          var az = Math.abs(z),
            hair =
              (y > 0.42 + 0.5 * Math.max(0, -x - 0.25) && x > -0.6) ||
              (x > 0.0 && y > 0.18 - x * 0.6 && az < 0.5) ||
              (x > 0.3 && y > -0.38 && az < 0.47) ||
              (az > 0.4 && y > 0.26 && x > -0.3);
          var off = hair ? 0.06 + 0.05 * r * r : 0;
          headToBody(x + nx * off, y + ny * off, z + nz * off, w);
          var fade = clamp((y + 1.25) / 0.32, 0, 1);
          C.push(w[0], w[1], w[2], nz, ny, -nx, r, hair ? 4 : 0, fade, 2);
          return true;
        },
      );
    };
    return [
      function () {
        headPts(N(1500));
      },
      function () {
        headPts(N(1500));
        // glasses: two rims, a bridge and temples (head space)
        var rim = function (cz, k) {
          for (var i = 0; i < k; i++) {
            var a = (i / k) * TAU,
              y = 0.13 + Math.sin(a) * 0.1,
              z = cz + Math.cos(a) * 0.125,
              x =
                -0.79 +
                Math.abs(Math.cos(a)) * 0.015 +
                (z * Math.sign(cz) - 0.19) * 0.12;
            headToBody(x, y, z, w);
            C.push(w[0], w[1], w[2], 0, 0, 1, R(), 2, 0.95, 2);
          }
        };
        rim(0.2, N(90));
        rim(-0.2, N(90));
        for (var b = 0; b < N(16); b++) {
          var u = b / N(16),
            bz = -0.075 + u * 0.15;
          headToBody(
            -0.83 - Math.sin(u * Math.PI) * 0.02,
            0.17 + Math.sin(u * Math.PI) * 0.03,
            bz,
            w,
          );
          C.push(w[0], w[1], w[2], 0, 0, 1, R(), 2, 0.9, 2);
        }
        for (var sgn = -1; sgn <= 1; sgn += 2) {
          for (var t2 = 0; t2 < N(46); t2++) {
            var v = t2 / N(46);
            headToBody(
              -0.77 + v * 0.86,
              0.15 - v * 0.05,
              sgn * (0.33 + v * 0.2 + Math.sin(v * Math.PI) * 0.07),
              w,
            );
            C.push(w[0], w[1], w[2], sgn, 0, 0, R(), 2, 0.7, 2);
          }
        }
      },
      function () {
        // torso / lab coat
        sampleSDF(
          C,
          R,
          torso,
          [-0.52, 0.52, -1.12, 0.12, -0.3, 0.3],
          N(4500),
          0.03,
          0.62,
          0.003,
          function (x, y, z, nx, ny, nz, sl, r) {
            C.push(x, y, z, nx, ny, nz, r, 1, 1, 1);
            return true;
          },
        );
        // coat details drawn as fine lines on the surface: lapels, opening, buttons, breast pocket with a pen, a lime badge
        var line = function (pts, n, kind, al, lift) {
          polyline(pts, N(n), function (x, y) {
            onFront(torso, x, y, w);
            grad(torso, w[0], w[1], w[2], g);
            C.push(
              w[0] + g[0] * lift,
              w[1] + g[1] * lift,
              w[2] + g[2] * lift,
              g[0],
              g[1],
              g[2],
              R(),
              kind,
              al,
              1,
            );
          });
        };
        for (var s = -1; s <= 1; s += 2) {
          line(
            [
              s * 0.098,
              0.03,
              s * 0.19,
              -0.1,
              s * 0.155,
              -0.15,
              s * 0.02,
              -0.43,
            ],
            120,
            2,
            0.95,
            0.012,
          ); // lapel edge with its notch
          line([s * 0.07, 0.035, s * 0.012, -0.415], 70, 2, 0.75, 0.006); // opening of the V
          line([s * 0.07, 0.03, s * 0.035, -0.06, 0, -0.03], 26, 2, 0.6, 0.004); // shirt collar
        }
        line([0.012, -0.43, 0.012, -1.04], 90, 2, 0.7, 0.004); // front edge
        for (var bt = 0; bt < 3; bt++) {
          var by = -0.52 - bt * 0.17;
          line(
            [
              0.04,
              by + 0.013,
              0.053,
              by,
              0.04,
              by - 0.013,
              0.027,
              by,
              0.04,
              by + 0.013,
            ],
            22,
            2,
            1,
            0.008,
          );
        }
        line(
          [0.115, -0.37, 0.275, -0.37, 0.27, -0.53, 0.12, -0.53, 0.115, -0.37],
          110,
          2,
          0.75,
          0.005,
        ); // pocket
        line([0.16, -0.29, 0.16, -0.38], 16, 3, 1, 0.014);
        line([0.19, -0.31, 0.19, -0.38], 12, 2, 0.9, 0.012); // pens
        line(
          [
            -0.27, -0.29, -0.15, -0.29, -0.15, -0.335, -0.27, -0.335, -0.27,
            -0.29,
          ],
          60,
          3,
          0.95,
          0.008,
        ); // badge
      },
      function () {
        // arms (segment-local: joint at the origin, bone along −y)
        var limb = function (f, box, n, seg, skinBelow) {
          sampleSDF(
            C,
            R,
            f,
            box,
            N(n),
            0.026,
            0.55,
            0.003,
            function (x, y, z, nx, ny, nz, sl, r) {
              C.push(x, y, z, nx, ny, nz, r, y < skinBelow ? 0 : 1, 1, seg);
              return true;
            },
          );
        };
        limb(upperArm, [-0.13, 0.13, -0.62, 0.13, -0.13, 0.13], 800, 3, -9);
        limb(foreArm, [-0.1, 0.1, -0.52, 0.1, -0.1, 0.1], 700, 4, -0.445);
        limb(upperArm, [-0.13, 0.13, -0.62, 0.13, -0.13, 0.13], 680, 6, -9);
        limb(foreArm, [-0.1, 0.1, -0.52, 0.1, -0.1, 0.1], 600, 7, -0.445);
        for (var cf = 3; cf <= 6; cf += 3) {
          for (var k = 0; k < N(64); k++) {
            var a = (k / N(64)) * TAU;
            C.push(
              Math.cos(a) * 0.072,
              -0.437,
              Math.sin(a) * 0.072,
              Math.cos(a),
              0,
              Math.sin(a),
              R(),
              2,
              0.9,
              cf + 1,
            );
          }
        } // cuffs
        sampleSDF(
          C,
          R,
          handR,
          [-0.08, 0.08, -0.08, 0.1, -0.03, 0.16],
          N(430),
          0.018,
          0.35,
          0.0025,
          function (x, y, z, nx, ny, nz, sl, r) {
            C.push(x, y, z, nx, ny, nz, r, 0, 1, 5);
            return true;
          },
        );
        sampleSDF(
          C,
          R,
          handL,
          [-0.12, 0.08, -0.03, 0.06, -0.03, 0.24],
          N(400),
          0.018,
          0.3,
          0.0025,
          function (x, y, z, nx, ny, nz, sl, r) {
            C.push(x, y, z, nx, ny, nz, r, 0, 1, 8);
            return true;
          },
        );
        // pipette: lime bulb above the fist, glass stem below, a column of liquid inside
        for (var p = 0; p < N(150); p++) {
          var th = R() * TAU,
            ph = Math.acos(1 - 2 * R()),
            bx = Math.sin(ph) * Math.cos(th),
            byy = Math.cos(ph),
            bz2 = Math.sin(ph) * Math.sin(th);
          var py = 0.09 + byy * 0.04;
          if (py < 0.056) {
            p--;
            continue;
          }
          C.push(
            bx * 0.023,
            py,
            0.1 + bz2 * 0.023,
            bx,
            byy,
            bz2,
            R(),
            3,
            0.85,
            5,
          );
        }
        for (var st = 0; st < N(230); st++) {
          var yy = -0.262 + R() * 0.32,
            rr = yy < -0.17 ? 0.0042 + ((yy + 0.262) / 0.092) * 0.0066 : 0.0108,
            at = R() * TAU;
          if (R() < 0.16) yy = -0.262 + 0.002;
          C.push(
            Math.cos(at) * rr,
            yy,
            0.1 + Math.sin(at) * rr,
            Math.cos(at),
            0,
            Math.sin(at),
            R(),
            5,
            0.8,
            5,
          );
        }
        for (var lq = 0; lq < N(120); lq++) {
          var ly = -0.258 + R() * 0.21,
            lr = (ly < -0.17 ? 0.003 : 0.0075) * Math.sqrt(R()),
            la = R() * TAU;
          C.push(
            Math.cos(la) * lr,
            ly,
            0.1 + Math.sin(la) * lr,
            0,
            1,
            0,
            R(),
            6,
            1,
            5,
          );
        }
        return new Float32Array(C.a);
      },
    ];
  }

  var V_BODY = VIAL_H * 0.72,
    V_SH = VIAL_H * 0.848,
    V_NECK = VIAL_H * 0.96;
  function vialR(y) {
    // glass profile: rounded heel, straight body, soft shoulder, neck, lip
    if (y < 0.02)
      return (
        VR - 0.02 + Math.sqrt(Math.max(0, 0.0004 - (0.02 - y) * (0.02 - y)))
      );
    if (y < V_BODY) return VR;
    if (y < V_SH) {
      var u = (y - V_BODY) / (V_SH - V_BODY);
      return VR + ((0.05 - VR) * (1 - Math.cos(u * Math.PI))) / 2;
    }
    if (y < V_NECK) return 0.05;
    return 0.058;
  }
  function buildSet(n, best, q, seed) {
    // vials (local, + vial index), bench, halo, lab bokeh, dust
    var C = new Cloud(),
      R = rng(seed),
      N = function (v) {
        return Math.max(30, Math.round(v * q));
      },
      i,
      k;
    for (var lv = 0; lv < n; lv++)
      for (i = 0; i < N(560); i++) {
        var la = R() * TAU,
          lr = VR * 0.93 * Math.pow(R(), 0.32),
          lyy = Math.pow(R(), 0.85) * LIQ_H;
        C.push(
          Math.cos(la) * lr,
          lyy,
          Math.sin(la) * lr,
          Math.cos(la),
          0,
          Math.sin(la),
          R(),
          8,
          0.5 + 0.5 * R(),
          lv,
        );
      }
    var nLiq = C.a.length / 10;
    for (var v = 0; v < n; v++) {
      for (i = 0; i < N(680); i++) {
        var y,
          kind = 7,
          al = 0.62,
          th = R() * TAU,
          mode = R();
        if (mode < 0.26) {
          k = Math.floor(R() * 5);
          y = [0.0015, 0.018, V_BODY, V_SH, VIAL_H][k];
          al = 1.35;
        } else if (mode < 0.33) {
          y = 0.03 + R() * (V_SH - 0.06);
          th = -0.75 + (R() - 0.5) * 0.12;
          al = 1.25;
        } // specular streak
        else if (mode < 0.38) {
          var br = Math.sqrt(R()) * (VR - 0.01);
          C.push(
            Math.cos(th) * br,
            0.002,
            Math.sin(th) * br,
            0,
            -1,
            0,
            R(),
            7,
            0.4,
            v,
          );
          continue;
        } else {
          y = R() * VIAL_H;
          if (R() < 0.55) y = Math.round(y / 0.022) * 0.022;
        }
        var r = vialR(y),
          r2 = vialR(Math.min(VIAL_H, y + 0.004)),
          sl = (r - r2) / 0.004,
          nl = Math.sqrt(1 + sl * sl);
        C.push(
          Math.cos(th) * r,
          y,
          Math.sin(th) * r,
          Math.cos(th) / nl,
          sl / nl,
          Math.sin(th) / nl,
          R(),
          kind,
          al,
          v,
        );
      }
      for (i = 0; i < N(220); i++) {
        var ma = R() * TAU,
          mr = R() < 0.32 ? VR * 0.955 : VR * 0.95 * Math.sqrt(R());
        C.push(Math.cos(ma) * mr, 0, Math.sin(ma) * mr, 0, 1, 0, R(), 9, 1, v);
      }
    }
    for (i = 0; i < N(380); i++) {
      var ha = R() * TAU,
        hr = 0.155 + Math.pow(R(), 2.2) * 0.2;
      C.push(
        Math.cos(ha) * hr,
        0.003,
        Math.sin(ha) * hr,
        0,
        1,
        0,
        R(),
        10,
        1 - (hr - 0.155) / 0.22,
        best,
      );
    }
    // bench: bright front edge, its lower lip, a faint top and back edge
    for (i = 0; i < N(1100); i++) {
      var bx = (R() * 2 - 1) * 5;
      C.push(
        bx,
        BENCH,
        BENCH_F + (R() - 0.5) * 0.004,
        0,
        0.6,
        0.8,
        R(),
        11,
        1,
        0,
      );
    }
    for (i = 0; i < N(320); i++) {
      C.push(
        (R() * 2 - 1) * 5,
        BENCH - 0.045,
        BENCH_F + 0.004,
        0,
        0,
        1,
        R(),
        11,
        0.35,
        0,
      );
    }
    for (i = 0; i < N(480); i++) {
      C.push(
        (R() * 2 - 1) * 4.6,
        BENCH + 0.001,
        BENCH_B + R() * (BENCH_F - BENCH_B),
        0,
        1,
        0,
        R(),
        11,
        0.3,
        0,
      );
    }
    for (i = 0; i < N(220); i++) {
      C.push(
        (R() * 2 - 1) * 4.6,
        BENCH + 0.002,
        BENCH_B,
        0,
        1,
        0,
        R(),
        11,
        0.45,
        0,
      );
    }
    // a defocused lab behind: soft bokeh orbs (bottles and lamps far behind), a few tints
    for (i = 0; i < 86; i++) {
      var ox = (R() * 2 - 1) * 5.2,
        oy = -0.75 + R() * 2.3,
        oz = -2.4 - R() * 1.6,
        tint = R() < 0.42 ? 0 : R() < 0.5 ? 1 : R() < 0.55 ? 2 : 3;
      C.push(ox, oy, oz, 0, 0, 1, R(), 12, 0.35 + R() * 0.65, tint);
    }
    for (i = 0; i < N(330); i++)
      C.push(
        (R() * 2 - 1) * 3.4,
        BENCH + R() * 2.4,
        -1.6 + R() * 2.6,
        0,
        1,
        0,
        R(),
        13,
        1,
        0,
      );
    var out = new Float32Array(C.a);
    out.nLiq = nLiq;
    return out;
  }
  function buildFx(q) {
    // aA: (slot | vial, type, rnd, rnd)  aB: rnd×4 — type 0 drop, 1 burst, 2 pendant drop
    var R = rng(4242),
      A = [],
      i,
      v;
    for (var s = 0; s < 8; s++)
      for (i = 0; i < 12; i++) A.push(s, 0, R(), R(), R(), R(), R(), R());
    for (v = 0; v < 4; v++)
      for (i = 0; i < Math.round(110 * Math.max(q, 0.7)); i++)
        A.push(v, 1, R(), R(), R(), R(), R(), R());
    A.push(0, 2, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
    return new Float32Array(A);
  }

  /* ── shaders ── */
  var VS_MAIN = [
    'precision highp float;',
    'attribute vec3 aP; attribute vec3 aN; attribute vec4 aD;',
    'uniform mat4 uM[9];',
    'uniform vec4 uV[4]; uniform vec4 uL[4]; uniform vec3 uK[4];',
    'uniform mat3 uR; uniform vec3 uC; uniform float uCam, uF, uAsp, uPx, uT, uScan, uFocus, uDof, uHalo, uIdle, uIn, uMir, uBand, uBandA;',
    'uniform vec3 uSpP, uSpC, uPipC; uniform vec4 uPip;',
    'varying vec4 vC; varying float vS;',
    'const vec3 LK = vec3(-0.45, 0.76, 0.47);',
    'void main(){',
    '  float r = aD.x, kind = aD.y, al = aD.z; int si = int(aD.w + 0.5);',
    '  vec3 p = aP, n = aN, col = vec3(0.0); float sz = 0.0088; vS = 13.0;',
    '  float lvl = 0.0, fill = 0.0; vec3 K = vec3(1.0);',
    '  if (kind < 6.5) {',
    '    if (si == 5 && kind > 2.5 && kind < 3.5) { vec2 c = p.xz - vec2(0.0, 0.1); p.xz = vec2(0.0, 0.1) + c * (1.0 - 0.28 * uPip.y); }',
    '    if (kind > 5.5) al *= smoothstep(uPip.x + 0.004, uPip.x - 0.004, p.y);',
    '    mat4 M = uM[si];',
    '    p = (M * vec4(p, 1.0)).xyz; n = normalize((M * vec4(n, 0.0)).xyz);',
    '  } else if (kind < 10.5) {',
    '    vec4 V = uV[si]; vec4 L = uL[si]; K = uK[si]; lvl = L.x * ' +
      LIQ_H.toFixed(3) +
      '; fill = L.w;',
    '    if (kind > 8.5 && kind < 9.5) {',
    '      float rd = length(p.xz);',
    '      p.y = lvl + L.z * 0.007 * sin(rd * 95.0 - uT * 17.0) * exp(-rd * 9.0) + 0.0012 * sin(uT * 2.3 + rd * 40.0 + r * 6.0) * uIdle;',
    '      al *= step(0.004, L.x);',
    '    }',
    '    if (kind > 7.5 && kind < 8.5) { if (r < 0.05) p.y = mod(aP.y + uT * (0.04 + 0.9 * r), max(lvl, 0.001)); al *= smoothstep(lvl + 0.002, lvl - 0.008, p.y) * step(0.004, L.x); }',
    '    al *= V.w; p += V.xyz;',
    '  }',
    '  float mir = 1.0;',
    '  if (uMir > 0.5) { mir = (kind > 7.5 && kind < 8.5) ? exp(-(p.y - ' +
      BENCH.toFixed(3) +
      ') * 8.0) * 0.32 : 0.0; p.y = ' +
      (2 * BENCH).toFixed(3) +
      ' - p.y; }',
    '  if (kind > 11.5 && kind < 12.5) { p.x += sin(uT * 0.11 + r * 17.0) * 0.06; p.y += sin(uT * 0.09 + r * 29.0) * 0.05; }',
    'if (kind > 12.5) {',
    '    p.y = ' +
      BENCH.toFixed(3) +
      ' + mod(aP.y - ' +
      BENCH.toFixed(3) +
      ' + uT * (0.018 + 0.03 * r), 2.4);',
    '    p.x += sin(uT * 0.21 + r * 40.0) * 0.12; p.z += cos(uT * 0.17 + r * 23.0) * 0.08;',
    '  }',
    // scan reveal: a plane sweeps the scene from the top during the intro
    '  float rv = smoothstep(uScan - 0.015, uScan + 0.09, p.y + r * 0.03);',
    '  float band = exp(-pow((p.y - uBand) / 0.028, 2.0)) * uBandA * step(kind, 6.5 + step(-8.0, uScan) * 5.0);',
    '  vec3 q = uR * (p - uC); vec3 nv = uR * n; q.z -= uCam;',
    '  float w = -q.z;',
    '  gl_Position = vec4(q.x * uF / uAsp, q.y * uF, 0.0, w);',
    '  vec3 v = normalize(-q);',
    '  float ndv = dot(nv, v), rim = pow(1.0 - abs(ndv), 2.0), lam = max(dot(n, normalize(LK)), 0.0);',
    '  float face = smoothstep(-0.3, 0.35, ndv);',
    '  float spill = 0.0;',
    '  if (kind < 6.5) {',
    '    vec3 sd = uSpP - p; float sl = length(sd);',
    '    spill = max(dot(n, sd / max(sl, 0.001)), 0.0) * 0.9 / (1.0 + sl * sl * 9.0) + 0.05 / (1.0 + sl * sl * 3.0);',
    '    vec3 base = kind < 0.5 ? vec3(0.97, 0.87, 0.8) : kind < 1.5 ? vec3(0.74, 0.83, 0.93) : kind < 2.5 ? vec3(0.9, 0.95, 1.0) : kind < 3.5 ? vec3(0.86, 0.9, 0.36) : kind < 4.5 ? vec3(0.56, 0.54, 0.48) : vec3(0.8, 0.9, 1.0);',
    '    float lit = kind < 1.5 ? (0.4 + 0.85 * rim + 0.55 * lam) : kind < 3.5 ? 1.1 : kind < 4.5 ? (0.3 + 0.6 * rim + 0.35 * lam) : (0.35 + 0.9 * rim);',
    '    float kick = pow(max(dot(n, normalize(vec3(0.55, 0.42, -0.72))), 0.0), 1.5) * (0.35 + rim);',
    '    col = base * lit + uSpC * spill * 1.4 + vec3(0.78, 0.86, 0.3) * kick * 0.55;',
    '    al *= kind < 1.5 ? (0.5 + 0.45 * rim + 0.25 * lam) * mix(0.32, 1.0, face) : kind < 3.5 ? 0.95 : kind < 4.5 ? 0.5 * mix(0.35, 1.0, face) : (0.35 + 0.6 * rim);',
    '    if (kind > 5.5) { col = uPipC * 1.25 + 0.1; al = aD.z * smoothstep(uPip.x + 0.004, uPip.x - 0.004, aP.y) * 0.95; sz = 0.007; }',
    '    float bench = smoothstep(' +
      (BENCH + 0.005).toFixed(3) +
      ', ' +
      (BENCH + 0.34).toFixed(3) +
      ', p.y);',
    '    al *= mix(0.08, 1.0, bench) * step(' + BENCH.toFixed(3) + ', p.y);',
    '    sz = kind < 0.5 ? 0.0102 : kind < 1.5 ? 0.0112 : kind < 3.5 ? 0.0095 : kind < 4.5 ? 0.0105 : sz;',
    '  } else if (kind < 7.5) {', // glass
    '    float below = smoothstep(lvl + 0.01, lvl - 0.01, aP.y) * step(0.004, uL[si].x);',
    '    col = mix(vec3(0.8, 0.9, 1.0), K * 1.1, below * 0.6) * (0.32 + 1.1 * rim) + K * (uL[si].y * 1.6 + fill * below * 0.25);',
    '    al *= (0.4 + 0.8 * rim) * (1.0 + uL[si].y * 1.5) * mix(0.6, 1.0, face); sz = 0.0092;',
    '  } else if (kind < 8.5) {', // liquid volume
    '    float depth = 1.0 - aP.y / max(lvl, 0.01);',
    '    col = K * (0.55 + 0.45 * fill) * (0.7 + 0.5 * (1.0 - depth)) + K * uL[si].y * 0.8;',
    '    al *= 0.42 * (0.7 + 0.3 * sin(uT * 1.7 + r * 30.0)); sz = 0.0115;',
    '    if (r < 0.05) { col = K * 0.5 + 0.55; al = aD.z * 0.75 * step(0.02, uL[si].x); sz = 0.0072; }',
    '  } else if (kind < 9.5) {', // meniscus
    '    float rd = length(aP.xz) / ' + VR.toFixed(3) + ';',
    '    col = (K * 1.15 + 0.12) * (0.75 + 0.35 * sin(uT * 3.0 + rd * 14.0 + r * 9.0));',
    '    al *= (0.5 + 0.5 * smoothstep(0.8, 0.97, rd)) * (0.6 + 0.4 * fill); sz = 0.0085;',
    '  } else if (kind < 10.5) {', // halo under the best vial
    '    float ang = atan(aP.z, aP.x);',
    '    col = vec3(0.86, 0.89, 0.36) * 1.3; al *= uHalo * (0.55 + 0.4 * sin(uT * 1.8 - ang * 2.0 + r * 3.0)); sz = 0.0105;',
    '  } else if (kind < 11.5) {', // bench, with pools of the liquids' light
    '    float pools = 0.0; vec3 pc = vec3(0.0);',
    '    for (int i = 0; i < 4; i++) { vec2 dv = p.xz - uV[i].xz; float e = uL[i].x * uV[i].w * exp(-dot(dv, dv) * 9.0) * (0.6 + 0.4 * uL[i].w); pc += uK[i] * e; pools += e; }',
    '    float edge = step(' +
      (BENCH_F - 0.02).toFixed(3) +
      ', aP.z) * step(' +
      (BENCH - 0.01).toFixed(3) +
      ', aP.y);',
    '    float fall = exp(-p.x * p.x * 0.09);',
    '    col = vec3(0.82, 0.86, 0.82) * (0.35 + 0.65 * fall) + pc * 1.3;',
    '    al *= (edge > 0.5 ? (0.22 + 0.5 * fall + pools * 0.5) : 0.16 + pools * 0.6) ; sz = edge > 0.5 ? 0.0068 : 0.009;',
    '  } else if (kind < 12.5) {', // lab bokeh
    '    float tn = aD.w;',
    '    col = tn < 0.5 ? vec3(0.5, 0.62, 0.66) : tn < 1.5 ? vec3(0.66, 0.7, 0.22) : tn < 2.5 ? vec3(0.78, 0.4, 0.46) : vec3(0.85, 0.62, 0.34);',
    '    al *= 0.085 * (0.75 + 0.25 * sin(uT * 0.6 + r * 20.0)); sz = 0.07 + 0.12 * r; vS = -1.0;',
    '  } else {', // dust
    '    col = vec3(0.85, 0.9, 0.8); al *= 0.16 * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(uT * 1.3 + r * 50.0), 3.0)); sz = 0.0065;',
    '  }',
    '  al *= rv; col += vec3(0.86, 0.9, 0.36) * band * 2.2; al += band * 0.25 * rv;',
    '  al *= uIn * mir;',
    '  float bok = step(11.5, kind) * step(kind, 12.5);',
    '  float px = sz * uF * uPx / w, coc = abs(w - uFocus) * uDof * (1.0 - bok) * uF * uPx / w;',
    '  float ps = px + coc;',
    '  al *= clamp(1.0 - (w - uCam) * 0.12, 0.6, 1.12);',
    '  al *= (px * px) / (ps * ps);',
    '  if (ps < 1.25) al *= ps / 1.25;',
    '  gl_PointSize = clamp(ps, 1.0, 60.0);',
    '  vC = vec4(col, clamp(al, 0.0, 1.0));',
    '}',
  ].join('\n');
  var FS = [
    'precision mediump float; varying vec4 vC; varying float vS;',
    'void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c);',
    '  float a = (vS > 0.0 ? exp(-d * vS) : smoothstep(0.25, 0.17, d) * (0.7 + 1.2 * d)) * vC.a * step(d, 0.25);',
    '  if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * a, a); }',
  ].join('\n');
  var VS_FX = [
    'precision highp float;',
    'attribute vec4 aA; attribute vec4 aB;',
    'uniform mat3 uR; uniform vec3 uC; uniform float uCam, uF, uAsp, uPx, uT;',
    'uniform vec3 uO, uDCol; uniform float uDT, uDOn, uDN, uDI, uSurf;',
    'uniform vec4 uB[4]; uniform vec3 uK[4];',
    'varying vec4 vC; varying float vS;',
    'void main(){',
    '  float type = aA.y; vec3 p = vec3(0.0); float a = 0.0, sz = 0.01; vec3 col = vec3(1.0); vS = 12.0;',
    '  const float G = 6.5;',
    '  if (type < 0.5) {',
    '    float s = aA.x, age = uDT - s * uDI;',
    '    float H = max(0.02, uO.y - uSurf), ti = sqrt(2.0 * H / G);',
    '    if (uDOn > 0.5 && age > 0.0 && s < uDN) {',
    '      if (age < ti) {',
    '        p = uO - vec3(0.0, 0.5 * G * age * age, 0.0);',
    '        p.y += (aA.z - 0.25) * min(0.05, G * age * 0.022); p.xz += (aB.xy - 0.5) * 0.005;',
    '        a = 0.95; sz = 0.0125 * (1.0 - 0.55 * aA.z);',
    '      } else {',
    '        float ts = age - ti, th = aB.x * 6.2832;',
    '        p = vec3(uO.x, uSurf, uO.z) + vec3(cos(th), 0.0, sin(th)) * ts * (0.12 + 0.22 * aB.y) + vec3(0.0, ts * (0.45 + 0.8 * aB.z) - 0.5 * G * ts * ts, 0.0);',
    '        a = exp(-ts * 7.5) * step(uSurf - 0.004, p.y); sz = 0.0075;',
    '      }',
    '      col = uDCol * 1.2 + 0.2;',
    '    }',
    '  } else if (type < 1.5) {',
    '    int vi = int(aA.x + 0.5); vec4 B = uB[vi]; float age = B.w;',
    '    if (age >= 0.0 && age < 1.5) {',
    '      float th = aA.z * 6.2832, k = 1.0 - age / 1.5;',
    '      if (aB.x < 0.5) { float rr = 0.14 + age * (0.5 + 0.4 * aB.y); p = B.xyz + vec3(cos(th) * rr, 0.004, sin(th) * rr * 0.9); a = k * k * 0.85; sz = 0.0085; }',
    '      else { vec3 dir = normalize(vec3(cos(th), 1.4 + aB.z * 2.5, sin(th))); p = B.xyz + vec3(0.0, ' +
      VIAL_H.toFixed(3) +
      ', 0.0) + dir * age * (0.22 + 0.45 * aB.y) - vec3(0.0, 0.18 * age * age, 0.0); a = pow(k, 1.6) * (0.55 + 0.45 * sin(uT * 23.0 + aB.w * 40.0)); sz = 0.0085; }',
    '      col = uK[vi] * 1.25 + 0.25;',
    '    }',
    '  } else {',
    '    if (uDOn > 0.5 && uDT < uDN * uDI) { float ph = fract(uDT / uDI); p = uO - vec3(0.0, 0.006 * ph, 0.0); a = 0.95; sz = 0.006 + 0.01 * ph; col = uDCol * 1.25 + 0.25; }',
    '  }',
    '  if (a < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vC = vec4(0.0); return; }',
    '  vec3 q = uR * (p - uC); q.z -= uCam; float w = -q.z;',
    '  gl_Position = vec4(q.x * uF / uAsp, q.y * uF, 0.0, w);',
    '  gl_PointSize = clamp(sz * uF * uPx / w, 1.0, 40.0);',
    '  vC = vec4(col, a);',
    '}',
  ].join('\n');

  function prog(gl, vs, fs) {
    var mk = function (type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    var p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(p) || 'link');
    var u = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var nm = gl.getActiveUniform(p, i).name;
      u[nm.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, nm);
    }
    return { p: p, u: u };
  }
  function rotInto(m, a, b) {
    // yaw a, pitch b → mat3 (column-major), as NotaScent3D
    var ca = Math.cos(a),
      sa = Math.sin(a),
      cb = Math.cos(b),
      sb = Math.sin(b);
    m[0] = ca;
    m[1] = sa * sb;
    m[2] = -sa * cb;
    m[3] = 0;
    m[4] = cb;
    m[5] = sb;
    m[6] = sa;
    m[7] = -ca * sb;
    m[8] = ca * cb;
  }

  var cache = {};

  var SPARK =
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><path d="M8 1.2l1.5 4.1a2 2 0 0 0 1.2 1.2L14.8 8l-4.1 1.5a2 2 0 0 0-1.2 1.2L8 14.8l-1.5-4.1a2 2 0 0 0-1.2-1.2L1.2 8l4.1-1.5a2 2 0 0 0 1.2-1.2Z" fill="currentColor"/></svg>';
  var BEST = {
    fr: 'Meilleure correspondance',
    en: 'Best match',
    de: 'Beste Übereinstimmung',
    es: 'Mejor coincidencia',
    it: 'Corrispondenza migliore',
  };
  var OPT = {
    fr: 'Option ',
    en: 'Option ',
    de: 'Option ',
    es: 'Opción ',
    it: 'Opzione ',
  };

  function mount(host, opts) {
    opts = opts || {};
    if (!host || typeof host.appendChild !== 'function' || RM.matches)
      return null;
    var refs = (Array.isArray(opts.refs) ? opts.refs : [])
      .filter(Boolean)
      .slice(0, 4);
    var n = refs.length;
    if (!n) return null;
    var canvas = doc.createElement('canvas'),
      gl = null;
    try {
      gl =
        canvas.getContext('webgl', {
          alpha: true,
          antialias: false,
          premultipliedAlpha: true,
          depth: false,
          stencil: false,
          powerPreference: 'high-performance',
        }) || canvas.getContext('experimental-webgl');
    } catch {
      gl = null;
    }
    if (!gl) return null;

    var bestI = 0; // as the tubes: the ref flagged best, else the first one
    for (var bi = 0; bi < n; bi++)
      if (refs[bi].best === true) {
        bestI = bi;
        break;
      }
    var lang = String(opts.locale || doc.documentElement.lang || 'fr')
      .slice(0, 2)
      .toLowerCase();
    var cols = refs.map(function (r) {
      return glow(hex(r.color));
    });

    /* DOM: stage root, canvas, soft glows, labels (re-using the tube caption classes so they keep their look) */
    var root = doc.createElement('div');
    root.className = 'n3-chem';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', opts.label || '');
    canvas.className = 'n3-chem__gl';
    canvas.setAttribute('aria-hidden', 'true');
    var glows = doc.createElement('div');
    glows.className = 'n3-chem__glows';
    glows.setAttribute('aria-hidden', 'true');
    var labels = doc.createElement('div');
    labels.className = 'n3-chem__labels';
    var items = refs.map(function (ref, i) {
      var best = i === bestI;
      var g = doc.createElement('i');
      g.className = 'n3-chem__glow' + (best ? ' is-best' : '');
      var c = cols[i];
      g.style.setProperty(
        '--c',
        'rgb(' +
          Math.round(c[0] * 255) +
          ',' +
          Math.round(c[1] * 255) +
          ',' +
          Math.round(c[2] * 255) +
          ')',
      );
      glows.appendChild(g);
      var wrap = doc.createElement('div');
      wrap.className = 'n3-chem__label';
      var tag =
        ref.tag ||
        (best ? BEST[lang] || BEST.fr : (OPT[lang] || OPT.fr) + (i + 1));
      wrap.innerHTML =
        '<figure class="m-tubes__item' +
        (best ? ' is-best' : '') +
        '"><figcaption class="m-tubes__cap"><span class="m-tubes__name">' +
        esc(ref.name) +
        '</span>' +
        '<span class="m-tubes__tag">' +
        (best ? SPARK : '') +
        esc(tag) +
        '</span></figcaption></figure>';
      labels.appendChild(wrap);
      return {
        glow: g,
        wrap: wrap,
        fig: wrap.firstChild,
        lx: -1e4,
        ly: -1e4,
        go: -1,
        gx: -1e4,
        gy: -1e4,
        shown: false,
      };
    });
    var beam = doc.createElement('i');
    beam.className = 'n3-chem__beam';
    beam.setAttribute('aria-hidden', 'true');
    root.appendChild(beam);
    root.appendChild(glows);
    root.appendChild(canvas);
    root.appendChild(labels);
    host.appendChild(root);

    var small =
      (host.getBoundingClientRect().width ||
        root.getBoundingClientRect().width ||
        800) < 560;
    var Q = small ? 0.62 : 1;
    var figKey = Q < 1 ? 's' : 'l',
      FIG = cache[figKey] || null,
      steps = FIG ? null : figureSteps(Q);
    var SET = buildSet(n, bestI, Q, 9001 + n * 17),
      FX = buildFx(Q);
    var nFig = FIG ? FIG.length / 10 : 0,
      nSet = SET.length / 10,
      nSetV = SET.nLiq,
      nFx = FX.length / 8;
    function buildMore() {
      // a cold figure is built one slice per frame; the film starts once it exists
      var out = steps.shift()();
      if (steps.length) return;
      FIG = cache[figKey] = out;
      nFig = FIG.length / 10;
      if (!lost) {
        gl.bindBuffer(gl.ARRAY_BUFFER, bFig);
        gl.bufferData(gl.ARRAY_BUFFER, FIG, gl.STATIC_DRAW);
      }
    }

    var P1 = null,
      P2 = null,
      bFig = null,
      bSet = null,
      bFx = null,
      loc = {};
    function init() {
      P1 = prog(gl, VS_MAIN, FS);
      P2 = prog(gl, VS_FX, FS);
      bFig = gl.createBuffer();
      if (FIG) {
        gl.bindBuffer(gl.ARRAY_BUFFER, bFig);
        gl.bufferData(gl.ARRAY_BUFFER, FIG, gl.STATIC_DRAW);
      }
      bSet = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, bSet);
      gl.bufferData(gl.ARRAY_BUFFER, SET, gl.STATIC_DRAW);
      bFx = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, bFx);
      gl.bufferData(gl.ARRAY_BUFFER, FX, gl.STATIC_DRAW);
      loc.aP = gl.getAttribLocation(P1.p, 'aP');
      loc.aN = gl.getAttribLocation(P1.p, 'aN');
      loc.aD = gl.getAttribLocation(P1.p, 'aD');
      loc.aA = gl.getAttribLocation(P2.p, 'aA');
      loc.aB = gl.getAttribLocation(P2.p, 'aB');
    }
    try {
      init();
    } catch {
      if (root.parentNode) root.parentNode.removeChild(root);
      try {
        var lx = gl.getExtension('WEBGL_lose_context');
        if (lx) lx.loseContext();
      } catch {
        /* gone */
      }
      return null;
    }

    /* ── layout: vial slots (best in the middle), camera fit, label band ── */
    // slots in vial-spacing units, in ref order: the best match sits in the middle (or just left of it), the options around it
    var ORDER = [[0], [-0.5, 0.5], [0, -1, 1], [-0.5, -1.5, 0.5, 1.5]][n - 1],
      slot = [],
      oi = 1;
    for (var si0 = 0; si0 < n; si0++)
      slot.push(si0 === bestI ? ORDER[0] : ORDER[oi++]);
    var VX = new Float32Array(4),
      VZ = new Float32Array(4);
    var Wc = 0,
      Hc = 0,
      W = 0,
      H = 0,
      dpr = 1,
      asp = 1,
      F = 1 / Math.tan((14 * Math.PI) / 180),
      cam0 = 4,
      px = 1,
      spacing = 1,
      tight = false,
      stagger = false,
      LB = 96;
    var C0 = new Float32Array([0, -0.2, 0.15]),
      Cc = new Float32Array(3);
    var BASE_YAW = -0.07,
      BASE_PITCH = 0.14;
    var Rm = new Float32Array(9),
      Rf = new Float32Array(9),
      PJ = new Float32Array(3);
    function proj(R, cam, cx, cy, cz, x, y, z, o) {
      // world → css px
      var dx = x - cx,
        dy = y - cy,
        dz = z - cz;
      var qx = R[0] * dx + R[3] * dy + R[6] * dz,
        qy = R[1] * dx + R[4] * dy + R[7] * dz,
        qz = R[2] * dx + R[5] * dy + R[8] * dz - cam;
      var ww = -qz;
      o[0] = (((qx * F) / asp / ww) * 0.5 + 0.5) * Wc;
      o[1] = (0.5 - ((qy * F) / ww) * 0.5) * Hc;
      o[2] = ww;
    }
    function place() {
      for (var i = 0; i < n; i++) {
        VX[i] = slot[i] * spacing;
        VZ[i] = VIAL_Z + (i === bestI ? BEST_DZ : 0);
      }
    }
    function fit() {
      var top = small ? 14 : 18,
        side = small ? 10 : 28;
      rotInto(Rf, BASE_YAW, BASE_PITCH);
      var cam = 4.2,
        cy = -0.15,
        i,
        it;
      var benchY = function () {
        proj(Rf, cam, 0, cy, C0[2], 0, BENCH, BENCH_F, PJ);
        return PJ[1];
      };
      var topY = function () {
        proj(Rf, cam, 0, cy, C0[2], 0, HEAD_TOP, BODY_Z, PJ);
        return PJ[1];
      };
      var settle = function () {
        for (var k = 0; k < 6; k++) {
          var b = benchY(),
            ppu = (Hc * 0.5 * F) / PJ[2];
          cy -= (b - (Hc - LB)) / ppu;
        }
      };
      for (it = 0; it < 7; it++) {
        settle();
        var span = benchY() - topY(),
          want = Hc - LB - top;
        cam *= clamp(span / want, 0.5, 2);
      }
      settle();
      // vial spacing from the room left at that scale, then zoom out if the row (or the chemist at rest) does not fit the width
      proj(Rf, cam, 0, cy, C0[2], 0, BENCH, VIAL_Z, PJ);
      var ppu = (Wc * 0.5 * F) / asp / PJ[2];
      var maxS = n === 2 ? 1.8 : n === 3 ? 1.45 : 1.15;
      spacing = clamp(
        (((Wc - 2 * side) / ppu) * (small ? 0.94 : 0.82)) /
          (stagger ? n + 1 : n),
        0.5,
        maxS,
      );
      var edge = stagger ? 1 : 0.5;
      place();
      for (it = 0; it < 8; it++) {
        var lo = 1e9,
          hi = -1e9;
        for (i = 0; i < n; i++) {
          proj(Rf, cam, 0, cy, C0[2], VX[i] - spacing * edge, BENCH, VZ[i], PJ);
          lo = Math.min(lo, PJ[0]);
          proj(Rf, cam, 0, cy, C0[2], VX[i] + spacing * edge, BENCH, VZ[i], PJ);
          hi = Math.max(hi, PJ[0]);
        }
        proj(Rf, cam, 0, cy, C0[2], -0.72, -0.2, BODY_Z, PJ);
        lo = Math.min(lo, PJ[0]);
        proj(Rf, cam, 0, cy, C0[2], 0.72, -0.2, BODY_Z, PJ);
        hi = Math.max(hi, PJ[0]);
        var over = Math.max(
          (side - lo) / (Wc * 0.5),
          (hi - (Wc - side)) / (Wc * 0.5),
        );
        if (over <= 0.002) break;
        cam *= 1 + over * 0.9;
        settle();
      }
      cam0 = cam;
      C0[1] = cy;
      proj(Rf, cam, 0, cy, C0[2], 0, BENCH, VIAL_Z, PJ);
      ppu = (Wc * 0.5 * F) / asp / PJ[2];
      var slotPx = spacing * ppu;
      return slotPx;
    }
    var labW = 200,
      rowH = 60;
    function size() {
      var r = root.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      var nw = r.width,
        nh = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2);
      W = Math.max(1, Math.round(nw * dpr));
      H = Math.max(1, Math.round(nh * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      if (nw === Wc && nh === Hc) return true;
      Wc = nw;
      Hc = nh;
      asp = W / H;
      px = H * 0.5;
      // the label band is measured, not guessed: fit → label width → measure → fit again until it settles
      for (var pass = 0; pass < 4; pass++) {
        LB = 18 + (stagger ? rowH * 2 + 10 : rowH) + (small ? 12 : 16);
        var slotPx = fit();
        var room = n === 1 ? Math.min(Wc - 32, 340) : slotPx;
        var ns = n > 2 && room < 150,
          nt = (ns ? room * 2 : room) < 176;
        var lw = Math.round(
          clamp(
            (ns ? room * 2 : room) - (n === 1 ? 0 : 12),
            96,
            n === 1 ? 340 : 300,
          ),
        );
        var changed = ns !== stagger || nt !== tight || lw !== labW;
        stagger = ns;
        tight = nt;
        labW = lw;
        root.classList.toggle('is-tight', tight);
        root.classList.toggle('is-stagger', stagger);
        var h = 0;
        for (var i = 0; i < n; i++) {
          var it = items[i];
          it.wrap.style.width = lw + 'px';
          it.wrap.style.marginLeft = -lw / 2 + 'px';
          it.lx = -1e4;
          h = Math.max(h, it.wrap.offsetHeight);
        }
        if (!changed && Math.abs(h - rowH) < 2) break;
        rowH = h || rowH;
      }
      proj(Rf, cam0, 0, C0[1], C0[2], 0, BENCH, VIAL_Z, PJ);
      var ppu = (Hc * 0.5 * F) / PJ[2];
      root.style.setProperty(
        '--n3-glow',
        Math.round(
          clamp(
            Math.min(ppu * 0.7, n > 1 ? spacing * ppu * 0.56 : 1e9),
            56,
            170,
          ),
        ) + 'px',
      );
      buildKeys();
      return true;
    }

    /* ── choreography ── */
    var DF = clamp(4.3 / n, 1.15, 2.0),
      T_IN = 1.15,
      T_END = T_IN + n * DF,
      T_REST = T_END + 0.9;
    var DI = DF > 1.6 ? 0.12 : 0.1,
      DN = Math.round(clamp((DF * 0.34) / DI, 3, 6));
    var KT = new Float32Array(24),
      KV = new Float32Array(24 * 8),
      KN = 0;
    var REST = [-0.2, -0.66, 0.44],
      BYAW = -0.26;
    function key(t, bx, lean, yaw, tx, ty, tz, arc) {
      var o = KN * 8;
      KT[KN] = t;
      KV[o] = bx;
      KV[o + 1] = lean;
      KV[o + 2] = yaw;
      KV[o + 3] = tx;
      KV[o + 4] = ty;
      KV[o + 5] = tz;
      KV[o + 6] = arc;
      KN++;
    }
    function bodyFor(i) {
      return clamp(VX[i] + 0.33, -1.9, 1.9);
    }
    function buildKeys() {
      KN = 0;
      key(0, 0, 0.03, BYAW * 0.6, REST[0], REST[1], BODY_Z + REST[2], 0);
      key(T_IN, 0, 0.03, BYAW * 0.6, REST[0], REST[1], BODY_Z + REST[2], 0);
      for (var i = 0; i < n; i++) {
        var t0 = T_IN + i * DF,
          bx = bodyFor(i),
          top = BENCH + VIAL_H,
          yaw = BYAW;
        key(t0 + 0.34 * DF, bx, 0.16, yaw, VX[i], top + 0.17, VZ[i], 1);
        key(t0 + 0.45 * DF, bx, 0.25, yaw, VX[i], top + 0.06, VZ[i], 0);
        key(t0 + 0.8 * DF, bx, 0.25, yaw, VX[i], top + 0.07, VZ[i], 0);
        key(t0 + 0.96 * DF, bx, 0.15, yaw, VX[i], top + 0.16, VZ[i], 0);
      }
      key(T_REST, 0, 0.03, BYAW * 0.6, REST[0], REST[1], BODY_Z + REST[2], 1);
    }
    var KO = new Float32Array(8);
    function evalKeys(t) {
      var k = 0;
      while (k < KN - 2 && t >= KT[k + 1]) k++;
      var u =
          KN > 1
            ? clamp((t - KT[k]) / Math.max(1e-3, KT[k + 1] - KT[k]), 0, 1)
            : 0,
        e = eio(u),
        a = k * 8,
        b = (k + 1) * 8;
      for (var j = 0; j < 7; j++)
        KO[j] = KV[a + j] + (KV[b + j] - KV[a + j]) * e;
      KO[4] += KV[b + 6] * 0.12 * Math.sin(Math.PI * e); // arcs: the pipette lifts between two vials
      return KO;
    }

    /* ── per-frame scene state (preallocated) ── */
    var M = new Float32Array(9 * 16),
      uV = new Float32Array(16),
      uL = new Float32Array(16),
      uK = new Float32Array(12),
      uB = new Float32Array(16);
    for (var ci = 0; ci < 4; ci++) {
      var cc = cols[Math.min(ci, n - 1)];
      uK[ci * 3] = cc[0];
      uK[ci * 3 + 1] = cc[1];
      uK[ci * 3 + 2] = cc[2];
    }
    for (var mi = 0; mi < 9; mi++) {
      M[mi * 16] = M[mi * 16 + 5] = M[mi * 16 + 10] = M[mi * 16 + 15] = 1;
    }
    var BR = new Float32Array(9),
      BT = new Float32Array(3),
      T3 = new Float32Array(9),
      T4 = new Float32Array(9);
    var S = new Float32Array(3),
      E = new Float32Array(3),
      Wr = new Float32Array(3),
      TG = new Float32Array(3),
      HD = new Float32Array(3);
    var ax = new Float32Array(3),
      ay = new Float32Array(3),
      az = new Float32Array(3),
      hinge = new Float32Array(3);
    var spP = new Float32Array(3),
      spC = new Float32Array(3),
      pipC = new Float32Array(3),
      dCol = new Float32Array(3),
      dO = new Float32Array(3),
      ZERO = new Float32Array(3);
    var look = { yaw: 0, pitch: 0.35 };
    var focus = 0;
    function mat3mul(a, b, o) {
      // column-major 3×3: o = a·b
      for (var c = 0; c < 3; c++)
        for (var r = 0; r < 3; r++)
          o[c * 3 + r] =
            a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
    }
    function rotYX(yaw, pitch, o) {
      // Ry(yaw)·Rx(pitch), column-major; pitch > 0 tips +y towards +z
      var cy = Math.cos(yaw),
        sy = Math.sin(yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch);
      o[0] = cy;
      o[1] = 0;
      o[2] = -sy;
      o[3] = sy * sp;
      o[4] = cp;
      o[5] = cy * sp;
      o[6] = sy * cp;
      o[7] = -sp;
      o[8] = cy * cp;
    }
    function apply(R, t, x, y, z, o) {
      o[0] = R[0] * x + R[3] * y + R[6] * z + t[0];
      o[1] = R[1] * x + R[4] * y + R[7] * z + t[1];
      o[2] = R[2] * x + R[5] * y + R[8] * z + t[2];
    }
    function writeM(seg, R, t) {
      var o = seg * 16;
      M[o] = R[0];
      M[o + 1] = R[1];
      M[o + 2] = R[2];
      M[o + 3] = 0;
      M[o + 4] = R[3];
      M[o + 5] = R[4];
      M[o + 6] = R[5];
      M[o + 7] = 0;
      M[o + 8] = R[6];
      M[o + 9] = R[7];
      M[o + 10] = R[8];
      M[o + 11] = 0;
      M[o + 12] = t[0];
      M[o + 13] = t[1];
      M[o + 14] = t[2];
      M[o + 15] = 1;
    }
    function norm3(v) {
      var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
      v[0] /= l;
      v[1] /= l;
      v[2] /= l;
    }
    function cross(a, b, o) {
      var x = a[1] * b[2] - a[2] * b[1],
        y = a[2] * b[0] - a[0] * b[2],
        z = a[0] * b[1] - a[1] * b[0];
      o[0] = x;
      o[1] = y;
      o[2] = z;
    }
    var RB = new Float32Array(9),
      TB = new Float32Array(3);
    function ik(seg, sx, sy, sz, tx, ty, tz, poleX, poleY, poleZ) {
      // two-bone IK, writes the upper arm and forearm matrices, returns the wrist in Wr
      var dx = tx - sx,
        dy = ty - sy,
        dz = tz - sz,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
      var dm = clamp(d, Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.004);
      dx /= d;
      dy /= d;
      dz /= d;
      var a = (L1 * L1 - L2 * L2 + dm * dm) / (2 * dm),
        h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      var pd = poleX * dx + poleY * dy + poleZ * dz,
        px2 = poleX - dx * pd,
        py2 = poleY - dy * pd,
        pz2 = poleZ - dz * pd,
        pl = Math.sqrt(px2 * px2 + py2 * py2 + pz2 * pz2) || 1;
      px2 /= pl;
      py2 /= pl;
      pz2 /= pl;
      E[0] = sx + dx * a + px2 * h;
      E[1] = sy + dy * a + py2 * h;
      E[2] = sz + dz * a + pz2 * h;
      Wr[0] = sx + dx * dm;
      Wr[1] = sy + dy * dm;
      Wr[2] = sz + dz * dm;
      hinge[0] = dy * pz2 - dz * py2;
      hinge[1] = dz * px2 - dx * pz2;
      hinge[2] = dx * py2 - dy * px2;
      norm3(hinge);
      // upper arm: local −y → elbow
      ay[0] = sx - E[0];
      ay[1] = sy - E[1];
      ay[2] = sz - E[2];
      norm3(ay);
      cross(hinge, ay, az);
      norm3(az);
      cross(ay, az, ax);
      RB[0] = ax[0];
      RB[1] = ax[1];
      RB[2] = ax[2];
      RB[3] = ay[0];
      RB[4] = ay[1];
      RB[5] = ay[2];
      RB[6] = az[0];
      RB[7] = az[1];
      RB[8] = az[2];
      TB[0] = sx;
      TB[1] = sy;
      TB[2] = sz;
      writeM(seg, RB, TB);
      ay[0] = E[0] - Wr[0];
      ay[1] = E[1] - Wr[1];
      ay[2] = E[2] - Wr[2];
      norm3(ay);
      cross(hinge, ay, az);
      norm3(az);
      cross(ay, az, ax);
      RB[0] = ax[0];
      RB[1] = ax[1];
      RB[2] = ax[2];
      RB[3] = ay[0];
      RB[4] = ay[1];
      RB[5] = ay[2];
      RB[6] = az[0];
      RB[7] = az[1];
      RB[8] = az[2];
      TB[0] = E[0];
      TB[1] = E[1];
      TB[2] = E[2];
      writeM(seg + 1, RB, TB);
    }
    function handFrame(seg, wx, wy, wz, hx, hz, tilt) {
      // +y up (tilted forward by tilt), +z along the horizontal heading
      var l = Math.sqrt(hx * hx + hz * hz) || 1;
      hx /= l;
      hz /= l;
      var ct = Math.cos(tilt),
        st = Math.sin(tilt);
      RB[0] = hz;
      RB[1] = 0;
      RB[2] = -hx; // x = y × z
      RB[3] = hx * st;
      RB[4] = ct;
      RB[5] = hz * st; // y
      RB[6] = hx * ct;
      RB[7] = -st;
      RB[8] = hz * ct; // z
      TB[0] = wx;
      TB[1] = wy;
      TB[2] = wz;
      writeM(seg, RB, TB);
    }

    var state = {
      level: new Float32Array(4),
      burst: new Float32Array(4),
      ripple: new Float32Array(4),
      fill: new Float32Array(4),
      on: 0,
      dT: 0,
      dv: 0,
      pip: 0,
      squeeze: 0,
      halo: 0,
    };
    function fills(t) {
      // liquids, drops, bursts — all derived from t (scrubbable)
      var Hdrop = 0.13,
        ti = Math.sqrt((2 * Hdrop) / 6.5);
      state.on = 0;
      state.pip = 0;
      state.squeeze = 0;
      for (var i = 0; i < 4; i++) {
        state.level[i] = 0;
        state.burst[i] = -1;
        state.ripple[i] = 0;
        state.fill[i] = 0;
      }
      for (i = 0; i < n; i++) {
        var t0 = T_IN + i * DF,
          ds = t0 + 0.47 * DF,
          firstHit = ds + ti,
          lastHit = ds + (DN - 1) * DI + ti + 0.04,
          bt = lastHit + 0.12;
        state.level[i] = eout(win(t, firstHit - 0.02, lastHit + 0.3));
        if (t >= bt) state.burst[i] = t - bt;
        state.fill[i] = eout(win(t, bt, bt + 0.9));
        var e = 0;
        for (var k = 0; k < DN; k++) {
          var dk = t - (ds + k * DI + ti);
          if (dk > 0) e += Math.exp(-dk * 3.2);
        }
        state.ripple[i] = Math.min(1.4, e) + 0.12;
        if (t >= ds && t < lastHit + 0.5) {
          state.on = 1;
          state.dT = t - ds;
          state.dv = i;
        }
        // pipette: charged with this vial's colour from the end of the previous fill, emptied drop after drop
        if (t >= t0 - 0.2 * DF && t < t0 + DF) {
          var released = clamp((t - ds) / (DN * DI), 0, 1);
          state.pip = 1 - released * 0.92;
          var mix = i > 0 ? ss(win(t, t0 - 0.15 * DF, t0 + 0.3 * DF)) : 1;
          var pc = i > 0 ? cols[i - 1] : cols[0];
          pipC[0] = pc[0] + (cols[i][0] - pc[0]) * mix;
          pipC[1] = pc[1] + (cols[i][1] - pc[1]) * mix;
          pipC[2] = pc[2] + (cols[i][2] - pc[2]) * mix;
          if (t >= ds && t < ds + DN * DI)
            state.squeeze = Math.pow(
              Math.sin(Math.PI * (((t - ds) / DI) % 1)),
              2,
            );
        }
      }
      if (t < T_IN - 0.2 * DF) {
        state.pip = 1;
        pipC[0] = cols[0][0];
        pipC[1] = cols[0][1];
        pipC[2] = cols[0][2];
      }
      if (t >= T_END) {
        state.pip = 0.08;
      }
      var hb = T_IN + bestI * DF + 0.47 * DF + (DN - 1) * DI + ti + 0.16;
      state.halo = eout(win(t, hb, hb + 1.0));
    }

    /* ── pointer ── */
    var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    function onMove(e) {
      var r = root.getBoundingClientRect();
      if (!r.width) return;
      pointer.tx = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
      pointer.ty = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
    }
    function onLeave() {
      pointer.tx = 0;
      pointer.ty = 0;
    }
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);

    var fixedT = typeof opts._t === 'number' ? opts._t : -1;
    var clock = 0,
      t = 0,
      last = 0,
      raf = 0,
      alive = true,
      visible = true,
      lost = false;
    var reduced = false;

    function update(t, dt) {
      var k = 1 - Math.exp(-dt * 7);
      // body pose from the keys
      evalKeys(t);
      var bodyX = KO[0],
        lean = KO[1],
        yaw = KO[2];
      var breath = Math.sin(t * 1.55) * 0.5 + 0.5,
        idle = ss(win(t, T_REST - 0.3, T_REST + 1.2));
      var glide = 0;
      for (var g = 0; g < KN - 1; g++) {
        var a0 = KV[g * 8],
          a1 = KV[(g + 1) * 8];
        if (a0 !== a1 && t > KT[g] && t < KT[g + 1]) {
          glide = Math.sin((Math.PI * 2 * (t - KT[g])) / (KT[g + 1] - KT[g]));
        }
      }
      var bob = -0.012 * Math.abs(glide) + breath * 0.006;
      lean += idle * 0.025 * Math.sin(t * 0.4);
      // body: T(bodyX, bob, BODY_Z) · T(HIP) · Ry(yaw) · Rx(lean) · T(−HIP) · breathing scale
      rotYX(yaw + glide * 0.04, lean, BR);
      var sx = 1 + breath * 0.008,
        sz2 = 1 + breath * 0.016;
      BR[0] *= sx;
      BR[1] *= sx;
      BR[2] *= sx;
      BR[6] *= sz2;
      BR[7] *= sz2;
      BR[8] *= sz2;
      apply(BR, ZERO, -HIP[0], -HIP[1], -HIP[2], BT);
      BT[0] += HIP[0] + bodyX;
      BT[1] += HIP[1] + bob;
      BT[2] += HIP[2] + BODY_Z;
      writeM(1, BR, BT);
      // look target: the vial being filled (anticipated), else the best vial, then a slow glance around in idle
      var tgt = bestI;
      for (var i = 0; i < n; i++) if (t > T_IN + i * DF - 0.05 * DF) tgt = i;
      if (t > T_END - 0.1) tgt = bestI;
      if (idle > 0.5) {
        var gl2 = Math.floor((t - T_REST) / 3.6);
        tgt = gl2 % 3 === 2 ? -1 : (bestI + gl2) % n;
      }
      var lx = tgt < 0 ? bodyX * 0.3 : VX[tgt],
        ly = tgt < 0 ? 0.25 : BENCH + VIAL_H * 0.6,
        lz = tgt < 0 ? 4 : VZ[tgt];
      apply(BR, BT, 0, HEAD_Y + 0.05, HEAD_Z, HD);
      var hy = clamp(Math.atan2(lx - HD[0], lz - HD[2]) - yaw, -0.75, 0.75);
      var hp = clamp(
        Math.atan2(HD[1] - ly, Math.hypot(lx - HD[0], lz - HD[2])) - lean * 0.7,
        -0.15,
        0.6,
      );
      look.yaw += (hy - look.yaw) * (1 - Math.exp(-dt * 5));
      look.pitch += (hp - look.pitch) * (1 - Math.exp(-dt * 5));
      if (dt === 0) {
        look.yaw = hy;
        look.pitch = hp;
      }
      rotYX(look.yaw, look.pitch * 0.85, T3);
      mat3mul(BR, T3, T4);
      apply(T3, ZERO, -NECK[0], -NECK[1], -NECK[2], TG);
      TG[0] += NECK[0];
      TG[1] += NECK[1];
      TG[2] += NECK[2];
      apply(BR, BT, TG[0], TG[1], TG[2], HD);
      writeM(2, T4, HD);
      // right arm: the pipette tip goes where the keys say; the wrist sits above it
      var tipX = KO[3],
        tipY = KO[4],
        tipZ = KO[5];
      apply(BR, BT, -SHX, SHY, SHZ, S);
      var hx = tipX - S[0] + 0.15,
        hz = Math.max(0.25, tipZ - S[2]);
      var hl = Math.sqrt(hx * hx + hz * hz);
      hx /= hl;
      hz /= hl;
      var tilt = -0.05 + lean * 0.2;
      var wx =
          tipX - (hx * Math.cos(tilt) * TIP[2] + hx * Math.sin(tilt) * TIP[1]),
        wy = tipY - (Math.cos(tilt) * TIP[1] - Math.sin(tilt) * TIP[2]),
        wz =
          tipZ - (hz * Math.cos(tilt) * TIP[2] + hz * Math.sin(tilt) * TIP[1]);
      ik(3, S[0], S[1], S[2], wx, wy, wz, -0.55, -0.75, -0.25);
      handFrame(5, Wr[0], Wr[1], Wr[2], hx, hz, tilt);
      apply(RB, TB, TIP[0], TIP[1], TIP[2], TG); // actual tip
      // left arm: the hand rests on the bench, beside the body
      apply(BR, BT, SHX, SHY, SHZ, S);
      var lhx = bodyX + 0.27 + 0.02 * Math.sin(t * 0.7),
        lhz = BODY_Z + 0.52;
      ik(6, S[0], S[1], S[2], lhx, BENCH + 0.045, lhz, 0.8, -0.2, -0.5);
      handFrame(8, Wr[0], Wr[1], Wr[2], -0.25, 1, 0.08);
      // liquids, drops, bursts
      fills(t);
      var dv = state.dv;
      if (state.on) {
        var ds = T_IN + dv * DF + 0.47 * DF;
        evalKeys(ds);
        dO[0] = KO[3];
        dO[1] = KO[4] - 0.006;
        dO[2] = KO[5];
        dCol[0] = cols[dv][0];
        dCol[1] = cols[dv][1];
        dCol[2] = cols[dv][2];
      }
      for (i = 0; i < 4; i++) {
        var o = i * 4;
        if (i < n) {
          uV[o] = VX[i];
          uV[o + 1] = BENCH;
          uV[o + 2] = VZ[i];
          uV[o + 3] = 1;
          uL[o] = state.level[i];
          uL[o + 1] =
            state.burst[i] >= 0
              ? Math.exp(-state.burst[i] * 3.2) *
                (1 - Math.exp(-state.burst[i] * 30))
              : 0;
          uL[o + 2] = state.ripple[i] * (0.4 + 0.6 * (1 - idle)) + idle * 0.15;
          uL[o + 3] =
            state.fill[i] * (0.82 + 0.18 * Math.sin(t * 1.6 + i * 1.9));
          uB[o] = VX[i];
          uB[o + 1] = BENCH;
          uB[o + 2] = VZ[i];
          uB[o + 3] = state.burst[i];
        } else {
          uV[o + 3] = 0;
          uL[o] = 0;
          uB[o + 3] = -1;
        }
      }
      // spill light: the vial being filled, then the best one
      var sv = state.on ? dv : bestI,
        sk = state.on ? 0.35 + 0.65 * state.level[dv] : 0.5 * state.fill[bestI];
      var bsum = 0;
      for (i = 0; i < n; i++)
        if (state.burst[i] >= 0)
          bsum += Math.exp(-state.burst[i] * 3) * (sv === i ? 1 : 0);
      spP[0] = VX[sv];
      spP[1] = BENCH + LIQ_H * state.level[sv] + 0.05;
      spP[2] = VZ[sv];
      var sc2 = (sk + bsum * 1.5) * 0.9;
      spC[0] = cols[sv][0] * sc2;
      spC[1] = cols[sv][1] * sc2;
      spC[2] = cols[sv][2] * sc2;
      // camera: dolly-in, then a slow orbit with pointer parallax
      pointer.x += (pointer.tx - pointer.x) * k * 0.6;
      pointer.y += (pointer.ty - pointer.y) * k * 0.6;
      var intro = eout(win(t, 0, 2.1));
      var camK = 1 + 0.6 * (1 - intro);
      var cyaw =
        BASE_YAW -
        0.38 * (1 - intro) +
        idle * 0.14 * Math.sin((t - T_REST) * 0.23) +
        pointer.x * 0.11;
      var cpitch = BASE_PITCH + 0.07 * (1 - intro) + pointer.y * 0.045;
      rotInto(Rm, cyaw, cpitch);
      Cc[0] = C0[0];
      Cc[1] = C0[1] + 0.12 * (1 - intro);
      Cc[2] = C0[2];
      state.cam = cam0 * camK;
      // rack focus: the vial being filled, else the chemist
      var fx2 = state.on ? VX[dv] : bodyX * 0.5,
        fy = state.on ? BENCH + 0.2 : -0.1,
        fz = state.on ? VZ[dv] : (VIAL_Z + BODY_Z) * 0.5;
      proj(Rm, state.cam, Cc[0], Cc[1], Cc[2], fx2, fy, fz, PJ);
      focus =
        dt === 0 || !focus
          ? PJ[2]
          : focus + (PJ[2] - focus) * (1 - Math.exp(-dt * 3));
    }
    state.cam = 4;

    function render(t) {
      if (!alive || lost || !P1) return;
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.disable(gl.DEPTH_TEST);
      var u = P1.u;
      gl.useProgram(P1.p);
      gl.uniformMatrix3fv(u.uR, false, Rm);
      gl.uniform3fv(u.uC, Cc);
      gl.uniform1f(u.uCam, state.cam);
      gl.uniform1f(u.uF, F);
      gl.uniform1f(u.uAsp, asp);
      gl.uniform1f(u.uPx, px);
      gl.uniform1f(u.uT, t);
      var scan =
        t < 1.3
          ? HEAD_TOP +
            0.12 +
            (BENCH - 0.25 - HEAD_TOP - 0.12) * eio(win(t, 0.02, 1.2))
          : -9;
      var bandY = scan,
        bandA = scan > -8 ? 1 : 0;
      if (scan < -8) {
        var ic = (t - T_REST - 2.2) % 7.5;
        if (t > T_REST + 2.2 && ic < 2.2) {
          var bu = ic / 2.2;
          bandY = HEAD_TOP + 0.05 + (BENCH - HEAD_TOP - 0.05) * eio(bu);
          bandA = 0.55 * Math.sin(Math.PI * bu);
        }
      }
      gl.uniform1f(u.uScan, scan);
      gl.uniform1f(u.uBand, bandY);
      gl.uniform1f(u.uBandA, bandA);
      gl.uniform1f(u.uFocus, focus);
      gl.uniform1f(u.uDof, 0.0045);
      gl.uniform1f(u.uHalo, state.halo);
      gl.uniform1f(u.uIdle, ss(win(t, T_REST - 0.3, T_REST + 1.2)));
      gl.uniform1f(u.uIn, ss(win(t, 0, 0.35)));
      gl.uniformMatrix4fv(u.uM, false, M);
      gl.uniform4fv(u.uV, uV);
      gl.uniform4fv(u.uL, uL);
      gl.uniform3fv(u.uK, uK);
      gl.uniform3fv(u.uSpP, spP);
      gl.uniform3fv(u.uSpC, spC);
      gl.uniform3fv(u.uPipC, pipC);
      gl.uniform4f(u.uPip, -0.262 + 0.205 * state.pip, state.squeeze, 0, 0);
      gl.uniform1f(u.uMir, 1);
      drawCloud(bSet, nSetV);
      gl.uniform1f(u.uMir, 0);
      drawCloud(bFig, nFig);
      drawCloud(bSet, nSet);
      // drops, splashes, bursts
      u = P2.u;
      gl.useProgram(P2.p);
      gl.uniformMatrix3fv(u.uR, false, Rm);
      gl.uniform3fv(u.uC, Cc);
      gl.uniform1f(u.uCam, state.cam);
      gl.uniform1f(u.uF, F);
      gl.uniform1f(u.uAsp, asp);
      gl.uniform1f(u.uPx, px);
      gl.uniform1f(u.uT, t);
      gl.uniform3fv(u.uO, dO);
      gl.uniform3fv(u.uDCol, dCol);
      gl.uniform1f(u.uDT, state.dT);
      gl.uniform1f(u.uDOn, state.on);
      gl.uniform1f(u.uDN, DN);
      gl.uniform1f(u.uDI, DI);
      gl.uniform1f(u.uSurf, BENCH + LIQ_H * state.level[state.dv]);
      gl.uniform4fv(u.uB, uB);
      gl.uniform3fv(u.uK, uK);
      gl.bindBuffer(gl.ARRAY_BUFFER, bFx);
      gl.enableVertexAttribArray(loc.aA);
      gl.vertexAttribPointer(loc.aA, 4, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(loc.aB);
      gl.vertexAttribPointer(loc.aB, 4, gl.FLOAT, false, 32, 16);
      gl.drawArrays(gl.POINTS, 0, nFx);
      gl.disableVertexAttribArray(loc.aA);
      gl.disableVertexAttribArray(loc.aB);
    }
    function drawCloud(buf, count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc.aP);
      gl.vertexAttribPointer(loc.aP, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(loc.aN);
      gl.vertexAttribPointer(loc.aN, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(loc.aD);
      gl.vertexAttribPointer(loc.aD, 4, gl.FLOAT, false, 40, 24);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disableVertexAttribArray(loc.aP);
      gl.disableVertexAttribArray(loc.aN);
      gl.disableVertexAttribArray(loc.aD);
    }
    function overlay(t) {
      // labels on one baseline under the bench edge, light pools under each vial
      var stg = stagger;
      var base = 0,
        i;
      for (i = 0; i < n; i++) {
        proj(
          Rm,
          state.cam,
          Cc[0],
          Cc[1],
          Cc[2],
          VX[i] - spacing * 0.4,
          BENCH,
          BENCH_F,
          PJ,
        );
        base = Math.max(base, PJ[1]);
        proj(
          Rm,
          state.cam,
          Cc[0],
          Cc[1],
          Cc[2],
          VX[i] + spacing * 0.4,
          BENCH,
          BENCH_F,
          PJ,
        );
        base = Math.max(base, PJ[1]);
      }
      for (i = 0; i < n; i++) {
        var it = items[i];
        proj(Rm, state.cam, Cc[0], Cc[1], Cc[2], VX[i], BENCH, VZ[i], PJ);
        var low = stg && Math.round(slot[i] + (n - 1) / 2) % 2 === 1; // staggered rows alternate along the bench
        var x =
            Math.round(clamp(PJ[0], labW / 2 + 6, Wc - labW / 2 - 6) * 2) / 2,
          y = Math.round((base + 16 + (low ? rowH + 10 : 0)) * 2) / 2;
        if (x !== it.lx || y !== it.ly) {
          it.lx = x;
          it.ly = y;
          it.wrap.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        }
        var show = t > T_IN + i * DF + 0.25 * DF || t > T_REST;
        if (show !== it.shown) {
          it.shown = show;
          it.fig.classList.toggle('is-in', show);
        }
        var gx = Math.round(PJ[0]),
          gy = Math.round(PJ[1]);
        if (gx !== it.gx || gy !== it.gy) {
          it.gx = gx;
          it.gy = gy;
          it.glow.style.transform = 'translate3d(' + gx + 'px,' + gy + 'px,0)';
        }
        var bo = state.burst[i] >= 0 ? Math.exp(-state.burst[i] * 2.5) : 0;
        var go =
          Math.round(
            clamp(
              state.level[i] * 0.42 +
                state.fill[i] * 0.16 +
                bo * 0.45 +
                (i === bestI ? state.halo * 0.12 : 0),
              0,
              1,
            ) * 50,
          ) / 50;
        if (go !== it.go) {
          it.go = go;
          it.glow.style.opacity = String(go);
        }
      }
    }
    function step(tt, dt) {
      update(tt, dt);
      render(tt);
      overlay(tt);
    }
    function frame(now) {
      raf = 0;
      if (!alive || lost) return;
      if (!FIG) {
        buildMore();
        last = 0;
        if (visible && !reduced) raf = requestAnimationFrame(frame);
        return;
      }
      var dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      clock += dt * (clock < T_REST ? 2.1 : 1); // V5.6: the film plays briskly (≈2.8 s for two vials), the idle at normal speed
      t = fixedT >= 0 ? fixedT : clock;
      step(t, fixedT >= 0 ? 0 : dt);
      if (visible && fixedT < 0) raf = requestAnimationFrame(frame);
    }
    function kick() {
      if (!raf && alive && !lost && visible && !reduced) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    }

    var io = null,
      ro = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (es) {
        visible = es[es.length - 1].isIntersecting;
        root.classList.toggle('is-paused', !visible);
        if (visible) kick();
      });
      io.observe(root);
    }
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(function () {
        if (!alive) return;
        if (size() && !raf) step(t, 0);
      });
      ro.observe(root);
    }
    function onCtxLost(e) {
      e.preventDefault();
      lost = true;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }
    function onCtxRestored() {
      if (!alive) return;
      try {
        init();
        lost = false;
        Wc = 0;
        size();
        kick();
      } catch {
        /* stays blank; the page remains usable */
      }
    }
    canvas.addEventListener('webglcontextlost', onCtxLost);
    canvas.addEventListener('webglcontextrestored', onCtxRestored);
    function onRM() {
      if (RM.matches) {
        reduced = true;
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        while (!FIG) buildMore();
        t = T_REST + 4;
        step(t, 0);
      } else {
        reduced = false;
        kick();
      }
    }
    if (RM.addEventListener) RM.addEventListener('change', onRM);
    else if (RM.addListener) RM.addListener(onRM);

    size();
    buildKeys();
    if (Wc) step(fixedT >= 0 ? fixedT : 0, 0);
    kick();

    return {
      el: root,
      get _points() {
        return nFig + nSet + nFx + nSetV;
      },
      destroy: function () {
        if (!alive) return;
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        if (io) io.disconnect();
        if (ro) ro.disconnect();
        if (RM.removeEventListener) RM.removeEventListener('change', onRM);
        else if (RM.removeListener) RM.removeListener(onRM);
        root.removeEventListener('pointermove', onMove);
        root.removeEventListener('pointerleave', onLeave);
        canvas.removeEventListener('webglcontextlost', onCtxLost);
        canvas.removeEventListener('webglcontextrestored', onCtxRestored);
        try {
          if (!gl.isContextLost()) {
            gl.deleteBuffer(bFig);
            gl.deleteBuffer(bSet);
            gl.deleteBuffer(bFx);
            gl.deleteProgram(P1.p);
            gl.deleteProgram(P2.p);
          }
          var ext = gl.getExtension('WEBGL_lose_context');
          if (ext) ext.loseContext();
        } catch {
          /* gone */
        }
        if (root.parentNode) root.parentNode.removeChild(root);
      },
    };
  }
  window.NotaChemist3D = { mount: mount };
})();
