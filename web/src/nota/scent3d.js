/* src/scent3d.js */
/* Nota · V5 — NotaScent3D: a real-time 3D olfactory scene (WebGL1, no dependency).
   A sculpted head made of ~7 000 surface points (contour scan + free points, SDF-modelled), a glass flask in
   points, and a scent stream that leaves the flask, curls through space and is breathed in: a wave of the
   note's colour then travels from the nose through the head. Pointer parallax, DPR-aware, paused off-screen.
   API: NotaScent3D.mount(host, { colors, steps, eyebrow, loop, duration }) → { done, skip(), destroy() } | null */
(function () {
  'use strict';
  var doc = document;
  var RM = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  /* ── maths ── */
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
    var pax = px - ax,
      pay = py - ay,
      paz = pz - az,
      bax = bx - ax,
      bay = by - ay,
      baz = bz - az;
    var h = Math.max(
      0,
      Math.min(
        1,
        (pax * bax + pay * bay + paz * baz) /
          (bax * bax + bay * bay + baz * baz),
      ),
    );
    return len(pax - bax * h, pay - bay * h, paz - baz * h) - r;
  }
  /* the head, facing −x, symmetric in z */
  function head(x, y, z) {
    var az = Math.abs(z);
    var d = ell(x - 0.08, y - 0.3, z, 0.66, 0.7, 0.56); // cranium
    d = smin(d, ell(x + 0.22, y + 0.16, z, 0.47, 0.56, 0.39), 0.22); // face & jaw
    d = smin(d, ell(x + 0.5, y + 0.57, z, 0.15, 0.12, 0.17), 0.14); // chin
    var nx = x + 0.67,
      ny = y + 0.0,
      c = Math.cos(-0.45),
      s = Math.sin(-0.45); // nose bridge, tilted
    d = smin(
      d,
      ell(nx * c - ny * s, nx * s + ny * c, z, 0.12, 0.24, 0.08),
      0.08,
    );
    d = smin(d, ell(x + 0.815, y + 0.14, z, 0.075, 0.062, 0.072), 0.05); // nose tip
    d = smin(d, ell(x + 0.74, y + 0.18, az - 0.075, 0.055, 0.038, 0.048), 0.04); // alae
    d = smin(d, ell(x + 0.57, y - 0.25, z, 0.12, 0.075, 0.32), 0.12); // brow
    d = smin(d, ell(x + 0.385, y + 0.07, az - 0.22, 0.18, 0.16, 0.14), 0.16); // cheeks
    d = smin(d, ell(x + 0.665, y + 0.34, z, 0.07, 0.045, 0.15), 0.05); // upper lip
    d = smin(d, ell(x + 0.645, y + 0.425, z, 0.06, 0.042, 0.13), 0.05); // lower lip
    d = smax(d, -ell(x + 0.62, y - 0.12, az - 0.17, 0.085, 0.06, 0.085), 0.06); // eye sockets
    d = smin(d, ell(x + 0.575, y - 0.12, az - 0.17, 0.055, 0.05, 0.055), 0.03); // closed lids
    d = smin(d, ell(x - 0.12, y - 0.02, az - 0.53, 0.11, 0.19, 0.05), 0.05); // ears
    d = smin(d, cap(x, y, z, 0.06, -0.55, 0, 0.22, -1.4, 0, 0.3), 0.16); // neck
    return d;
  }
  function grad(f, x, y, z, out) {
    var e = 0.003;
    out[0] = f(x + e, y, z) - f(x - e, y, z);
    out[1] = f(x, y + e, z) - f(x, y - e, z);
    out[2] = f(x, y, z + e) - f(x, y, z - e);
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
      Math.min(1, c[0] * k * 0.95 + 0.05),
      Math.min(1, c[1] * k * 0.95 + 0.05),
      Math.min(1, c[2] * k * 0.95 + 0.05),
    ];
  }
  var ease = function (u) {
    u = Math.max(0, Math.min(1, u));
    return 1 - Math.pow(1 - u, 3);
  };
  var eio = function (u) {
    u = Math.max(0, Math.min(1, u));
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  };
  var win = function (t, a, b) {
    return Math.max(0, Math.min(1, (t - a) / (b - a)));
  };

  /* ── geometry: head + flask in one cloud. per point: pos(3) nrm(3) data(4: rnd, kind, alpha, slice) ── */
  var HEAD_AT = [0.95, 0.06, 0],
    HEAD_YAW = 0.52,
    FLASK_AT = [-1.62, -0.62, 0.18];
  function headToWorld(x, y, z, o) {
    var c = Math.cos(HEAD_YAW),
      s = Math.sin(HEAD_YAW);
    o[0] = x * c + z * s + HEAD_AT[0];
    o[1] = y + HEAD_AT[1];
    o[2] = -x * s + z * c + HEAD_AT[2];
  }
  function buildCloud(nHead, nGlass, nLiq) {
    var R = rng(20261201),
      P = [],
      g = [0, 0, 0],
      w = [0, 0, 0];
    var c = Math.cos(HEAD_YAW),
      s = Math.sin(HEAD_YAW);
    var push = function (x, y, z, nx, ny, nz, r, kind, a, sl) {
      P.push(x, y, z, nx, ny, nz, r, kind, a, sl);
    };
    var tries = 0,
      got = 0;
    while (got < nHead && tries < nHead * 6) {
      tries++;
      var slice = R() < 0.62,
        x = -0.85 + R() * 1.65,
        y = -1.38 + R() * 2.4,
        z = -0.66 + R() * 1.32;
      if (slice) y = Math.round(y / 0.046) * 0.046;
      for (var it = 0; it < 5; it++) {
        var d = head(x, y, z);
        grad(head, x, y, z, g);
        if (slice) {
          var l = len(g[0], 0, g[2]) || 1;
          x -= (d * g[0]) / l;
          z -= (d * g[2]) / l;
        } else {
          x -= d * g[0];
          y -= d * g[1];
          z -= d * g[2];
        }
      }
      if (Math.abs(head(x, y, z)) > 0.006 || y < -1.38) continue;
      grad(head, x, y, z, g);
      var fade = Math.max(0, Math.min(1, (y + 1.36) / 0.5));
      headToWorld(x, y, z, w);
      push(
        w[0],
        w[1],
        w[2],
        g[0] * c + g[2] * s,
        g[1],
        -g[0] * s + g[2] * c,
        R(),
        0,
        fade,
        slice ? 1 : 0,
      );
      got++;
    }
    // Erlenmeyer flask: profile r(y), local y ∈ [-0.55, 0.55]
    var prof = function (y) {
      return y < -0.5
        ? 0.42
        : y < 0.06
          ? 0.42 + ((0.1 - 0.42) * (y + 0.5)) / 0.56
          : y < 0.5
            ? 0.1
            : 0.125;
    };
    for (var i = 0; i < nGlass; i++) {
      var u = R(),
        yy,
        rr,
        th = R() * Math.PI * 2,
        ring = R() < 0.28;
      if (ring) {
        var k = Math.floor(R() * 4);
        yy = [-0.55, -0.5, 0.06, 0.53][k];
        rr = prof(yy);
        if (k === 0) rr *= Math.sqrt(R());
      } else {
        yy = -0.55 + u * 1.1;
        rr = prof(yy);
      }
      var slope = yy > -0.5 && yy < 0.06 ? 0.32 / 0.56 : 0,
        nl = Math.sqrt(1 + slope * slope);
      push(
        FLASK_AT[0] + Math.cos(th) * rr,
        FLASK_AT[1] + yy,
        FLASK_AT[2] + Math.sin(th) * rr,
        Math.cos(th) / nl,
        slope / nl,
        Math.sin(th) / nl,
        R(),
        1,
        ring ? 1 : 0.7,
        0,
      );
    }
    for (var j = 0; j < nLiq; j++) {
      // liquid: filled volume up to y = -0.16, denser on its meniscus
      var top = R() < 0.3,
        ly = top ? -0.16 : -0.54 + Math.pow(R(), 0.8) * 0.38,
        lr = prof(ly) * 0.94 * Math.sqrt(R()),
        lt = R() * Math.PI * 2;
      push(
        FLASK_AT[0] + Math.cos(lt) * lr,
        FLASK_AT[1] + ly,
        FLASK_AT[2] + Math.sin(lt) * lr,
        0,
        1,
        0,
        R(),
        2,
        top ? 1 : 0.65,
        0,
      );
    }
    return new Float32Array(P);
  }
  function buildScent(n) {
    var R = rng(77),
      A = new Float32Array(n * 8);
    for (var i = 0; i < n; i++) {
      A[i * 8] = R();
      A[i * 8 + 1] = R();
      A[i * 8 + 2] = R();
      A[i * 8 + 3] = R();
      A[i * 8 + 4] = R();
      A[i * 8 + 5] = Math.pow(R(), 2.2);
      A[i * 8 + 6] = Math.floor(R() * 3);
      A[i * 8 + 7] = R() * 6.283;
    }
    return A;
  }

  /* ── shaders ── */
  var VS_CLOUD = [
    'precision highp float;',
    'attribute vec3 aP; attribute vec3 aN; attribute vec4 aD;',
    'uniform mat3 uR; uniform vec3 uC; uniform float uCam, uF, uAsp, uPx, uT, uAsm, uWave, uWaveA, uTint, uLiq;',
    'uniform vec3 uNose, uCol, uCol2;',
    'varying vec4 vC;',
    'void main(){',
    '  float r = aD.x, kind = aD.y;',
    '  vec3 p = aP;',
    '  vec3 dir = normalize(vec3(sin(r*91.7), cos(r*53.1), sin(r*17.3+1.0)) + 0.001);',
    '  float a = clamp(uAsm*1.25 - r*0.25, 0.0, 1.0); a = 1.0 - pow(1.0 - a, 3.0);',
    '  p += dir * (1.0 - a) * (1.6 + r*1.8);',
    '  if (kind < 0.5) p += aN * 0.007 * sin(uT*1.7 + p.y*3.0);',
    '  if (kind > 1.5) { p.y += 0.012 * sin(uT*2.2 + r*40.0) * step(0.9, aD.z); }',
    '  vec3 q = uR * (p - uC); vec3 n = uR * aN;',
    '  q.z -= uCam;',
    '  gl_Position = vec4(q.x * uF / uAsp, q.y * uF, 0.0, -q.z);',
    '  vec3 v = normalize(-q);',
    '  float ndv = abs(dot(n, v)), rim = pow(1.0 - ndv, 2.2);',
    '  float lam = max(dot(n, normalize(vec3(-0.5, 0.7, 0.6))), 0.0);',
    '  vec3 base = vec3(0.60, 0.70, 0.82);',
    '  float lit = 0.3 + 0.9*rim + 0.45*lam;',
    '  vec3 col; float al;',
    '  if (kind < 0.5) {',
    '    float d = distance(aP, uNose);',
    '    float wave = exp(-pow((d - uWave) / 0.1, 2.0)) * uWaveA;',
    '    float inside = smoothstep(uWave, uWave - 0.35, d) * uTint;',
    '    vec3 tc = mix(uCol, uCol2, smoothstep(0.2, 1.6, d));',
    '    col = base * lit * (1.0 - inside*0.5) + tc * (inside*(0.7 + 0.9*rim) + wave*2.2);',
    '    al = aD.z * min(1.0, (0.5 + 0.6*rim) * (0.8 + 0.2*sin(uT*2.0 + r*60.0)) * (0.75 + 0.35*aD.w) + wave*0.7 + inside*0.25);',
    '  } else if (kind < 1.5) {',
    '    col = vec3(0.82, 0.9, 1.0) * (0.25 + 1.0*rim); al = aD.z * (0.3 + 0.7*rim);',
    '  } else {',
    '    col = uCol * (0.55 + 0.45*aD.z) * (0.75 + 0.5*uLiq); al = 0.55 * aD.z;',
    '  }',
    '  vC = vec4(col, al * a);',
    '  float sz = (kind < 1.5 ? 0.0115 : 0.013) * (0.8 + 0.6*r) * (kind < 0.5 ? (0.9 + 0.5*rim) : 1.0);',
    '  gl_PointSize = max(1.0, sz * uF * uPx / -q.z);',
    '}',
  ].join('\n');
  var FS = [
    'precision mediump float; varying vec4 vC;',
    'void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c); float a = exp(-d * 14.0) * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * a, a); }',
  ].join('\n');
  var VS_SCENT = [
    'precision highp float;',
    'attribute vec4 aA; attribute vec4 aB;',
    'uniform mat3 uR; uniform vec3 uC; uniform float uCam, uF, uAsp, uPx, uT, uFlow, uFront, uIn, uOn;',
    'uniform vec3 P0, P1, P2, P3, uK0, uK1, uK2;',
    'varying vec4 vC;',
    'vec3 bez(float t){ float s = 1.0 - t; return s*s*s*P0 + 3.0*s*s*t*P1 + 3.0*s*t*t*P2 + t*t*t*P3; }',
    'void main(){',
    '  float p = fract(aA.x + uFlow * (0.75 + 0.5*aB.x));',
    '  vec3 c = bez(p);',
    '  float bell = pow(sin(3.14159 * p), 0.7);',
    '  float spread = (0.035 + 0.34*bell) * (1.0 - uIn * 0.8 * smoothstep(0.45, 1.0, p));',
    '  vec3 o = (aA.yzw * 2.0 - 1.0);',
    '  float sw = p * 7.0 + uT * 0.9 + aB.w;',
    '  o = vec3(o.x*cos(sw) - o.y*sin(sw), o.x*sin(sw) + o.y*cos(sw), o.z);',
    '  vec3 curl = vec3(sin(p*9.0 + aB.w + uT*1.1), cos(p*7.0 + aA.y*6.0 + uT*0.8), sin(p*5.0 + aA.z*6.0 - uT)) * 0.07 * bell;',
    '  vec3 w = c + o * spread + curl;',
    '  vec3 q = uR * (w - uC); q.z -= uCam;',
    '  gl_Position = vec4(q.x * uF / uAsp, q.y * uF, 0.0, -q.z);',
    '  float a = smoothstep(uFront, uFront - 0.08, p) * smoothstep(0.0, 0.05, p) * (1.0 - smoothstep(0.9, 1.0, p) * (0.4 + 0.6*uIn));',
    '  a *= uOn * (0.35 + 0.65 * aB.y) * (0.7 + 0.3*sin(uT*3.0 + aB.w*4.0));',
    '  vec3 k = aB.z < 0.5 ? uK0 : aB.z < 1.5 ? uK1 : uK2;',
    '  vC = vec4(k * (1.0 + 0.6*aB.y), a * 0.85);',
    '  gl_PointSize = max(1.0, (0.008 + 0.026*aB.y) * (1.0 - 0.45*uIn*smoothstep(0.6, 1.0, p)) * uF * uPx / -q.z);',
    '}',
  ].join('\n');

  function prog(gl, vs, fs) {
    var mk = function (type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    var p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(p));
    var u = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var nm = gl.getActiveUniform(p, i).name;
      u[nm] = gl.getUniformLocation(p, nm);
    }
    return { p: p, u: u };
  }
  function rotY(a, b) {
    // yaw a, pitch b → mat3 (column-major)
    var ca = Math.cos(a),
      sa = Math.sin(a),
      cb = Math.cos(b),
      sb = Math.sin(b);
    return new Float32Array([
      ca,
      sa * sb,
      -sa * cb,
      0,
      cb,
      sb,
      sa,
      -ca * sb,
      ca * cb,
    ]);
  }

  var cache = null;
  function geometry(small) {
    var key = small ? 's' : 'l';
    if (cache && cache.key === key) return cache;
    cache = {
      key: key,
      cloud: buildCloud(
        small ? 5200 : 9000,
        small ? 900 : 1500,
        small ? 1000 : 1700,
      ),
      scent: buildScent(small ? 2200 : 3800),
    };
    return cache;
  }

  function mount(host, opts) {
    opts = opts || {};
    if (!host || typeof host.appendChild !== 'function') return null;
    var canvas = doc.createElement('canvas');
    var gl = null;
    try {
      gl =
        canvas.getContext('webgl', {
          alpha: true,
          antialias: false,
          premultipliedAlpha: true,
          powerPreference: 'high-performance',
        }) || canvas.getContext('experimental-webgl');
    } catch {
      gl = null;
    }
    if (!gl) return null;

    var reduced = !!RM.matches;
    var cols = (opts.colors && opts.colors.length ? opts.colors : ['#D8394F'])
      .slice(0, 3)
      .map(function (h) {
        return glow(hex(h));
      });
    while (cols.length < 3)
      cols.push(
        cols[cols.length - 1].map(function (v, i) {
          return Math.min(1, v * 0.8 + (i === 2 ? 0.2 : 0.12));
        }),
      );
    var root = doc.createElement('div');
    root.className = 'n3-scent' + (opts.loop ? ' is-loop' : '');
    root.setAttribute('role', 'img');
    root.setAttribute('aria-label', opts.label || '');
    canvas.className = 'n3-scent__gl';
    canvas.setAttribute('aria-hidden', 'true');
    var steps = Array.isArray(opts.steps) ? opts.steps : [];
    var hud = doc.createElement('div');
    hud.className = 'n3-scent__hud';
    hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML =
      (opts.eyebrow
        ? '<span class="n3-scent__eyebrow"><i></i>' +
          esc(opts.eyebrow) +
          '</span>'
        : '') +
      (steps.length
        ? '<ol class="n3-scent__steps">' +
          steps
            .map(function (s, i) {
              return (
                '<li style="--i:' +
                i +
                '"><b></b><span>' +
                esc(s) +
                '</span></li>'
              );
            })
            .join('') +
          '</ol>'
        : '');
    var meter = doc.createElement('div');
    meter.className = 'n3-scent__meter';
    meter.setAttribute('aria-hidden', 'true');
    meter.innerHTML =
      '<span data-n3-count>0</span><small>' +
      esc(opts.meterLabel || '') +
      '</small>';
    root.appendChild(canvas);
    root.appendChild(hud);
    if (opts.meterLabel) root.appendChild(meter);
    var fin = null;
    if (opts.finale) {
      // ephemeral scene: it hands over to a validation mark
      fin = doc.createElement('div');
      fin.className = 'n3-scent__final';
      fin.setAttribute('role', 'status');
      fin.innerHTML =
        '<svg viewBox="0 0 96 96" aria-hidden="true"><circle class="n3-ring" cx="48" cy="48" r="40" pathLength="1"/><path class="n3-tick" d="M31 49.5l11.5 11.5L66 37" pathLength="1"/></svg>' +
        '<strong>' +
        esc(opts.finale.title || '') +
        '</strong>' +
        (opts.finale.sub ? '<span>' + esc(opts.finale.sub) + '</span>' : '');
      root.appendChild(fin);
    }
    host.appendChild(root);
    var stepEls = [].slice.call(hud.querySelectorAll('li')),
      countEl = meter.querySelector('[data-n3-count]');

    var small = (host.getBoundingClientRect().width || 600) < 560;
    var G = geometry(small);
    var cl, sc;
    try {
      cl = prog(gl, VS_CLOUD, FS);
      sc = prog(gl, VS_SCENT, FS);
    } catch {
      if (root.parentNode) root.parentNode.removeChild(root);
      return null;
    }
    var bCloud = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bCloud);
    gl.bufferData(gl.ARRAY_BUFFER, G.cloud, gl.STATIC_DRAW);
    var bScent = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bScent);
    gl.bufferData(gl.ARRAY_BUFFER, G.scent, gl.STATIC_DRAW);
    var nCloud = G.cloud.length / 10,
      nScent = G.scent.length / 8;
    var aP = gl.getAttribLocation(cl.p, 'aP'),
      aN = gl.getAttribLocation(cl.p, 'aN'),
      aD = gl.getAttribLocation(cl.p, 'aD');
    var aA = gl.getAttribLocation(sc.p, 'aA'),
      aB = gl.getAttribLocation(sc.p, 'aB');

    var nose = [0, 0, 0];
    headToWorld(-0.8, -0.19, 0.05, nose);
    var mouth = [FLASK_AT[0], FLASK_AT[1] + 0.58, FLASK_AT[2]];
    var P = [
      mouth,
      [mouth[0] + 0.1, mouth[1] + 1.25, mouth[2] + 0.35],
      [nose[0] - 1.05, nose[1] + 1.05, nose[2] + 0.45],
      [nose[0] - 0.02, nose[1] - 0.02, nose[2]],
    ];
    var center = [-0.25, -0.12, 0];

    var W = 0,
      H = 0,
      dpr = 1,
      asp = 1,
      F = 1,
      cam = 5.4,
      px = 1;
    function size() {
      var r = root.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2);
      W = Math.max(1, Math.round(r.width * dpr));
      H = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      asp = W / H;
      var tanH = Math.tan((15 * Math.PI) / 180);
      F = 1 / tanH;
      cam = Math.max(3.05, 4.35 / asp) / (2 * tanH) + 0.4;
      px = H * 0.5;
    }
    var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    function onMove(e) {
      var r = root.getBoundingClientRect();
      pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    }
    function onLeave() {
      pointer.tx = 0;
      pointer.ty = 0;
    }
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);

    var D = Math.max(1800, +opts.duration || 3900);
    var T0 = 0,
      t = 0,
      last = 0,
      flow = 0,
      raf = 0,
      alive = true,
      visible = true,
      resolved = false,
      resolveDone;
    var done = new Promise(function (r) {
      resolveDone = r;
    });
    var cycle = D / 1000;
    function finish() {
      if (!resolved) {
        resolved = true;
        root.classList.add('is-done');
        resolveDone({});
      }
    }

    function state(ts) {
      // timeline (seconds within a cycle)
      var s = {
        asm: 1,
        front: 1.05,
        inh: 0,
        wave: 0,
        waveA: 0,
        tint: 0,
        on: 1,
        liq: 0,
      };
      if (reduced) {
        s.tint = 1;
        s.inh = 0;
        return s;
      }
      var k = cycle / 3.9,
        tt = ts;
      if (opts.loop && t > cycle) {
        tt = cycle * 0.55 + ((ts - cycle * 0.55) % (cycle * 0.9));
      }
      s.asm = t > cycle ? 1 : ease(win(tt, 0, 1.15 * k));
      s.front = t > cycle ? 1.05 : 1.05 * eio(win(tt, 0.45 * k, 1.85 * k));
      s.inh =
        eio(win(tt, 1.85 * k, 2.45 * k)) *
        (1 - eio(win(tt, 3.0 * k, 3.6 * k)) * 0.75);
      var wv = win(tt, 2.05 * k, 3.15 * k);
      s.wave = wv * 2.1;
      s.waveA = wv > 0 ? Math.sin(Math.PI * Math.min(1, wv * 1.08)) : 0;
      s.tint = Math.max(
        t > cycle && opts.loop ? 0.35 : 0,
        eio(win(tt, 2.2 * k, 3.1 * k)),
      );
      s.liq = s.inh;
      return s;
    }
    function draw() {
      if (!alive) return;
      size();
      var s = state(t);
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      var yaw =
          -0.1 + (reduced ? 0 : 0.11 * Math.sin(t * 0.32)) + pointer.x * 0.2,
        pitch = 0.07 + pointer.y * 0.08;
      var R = rotY(yaw, pitch);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.disable(gl.DEPTH_TEST);
      // cloud
      gl.useProgram(cl.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, bCloud);
      gl.enableVertexAttribArray(aP);
      gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(aN);
      gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(aD);
      gl.vertexAttribPointer(aD, 4, gl.FLOAT, false, 40, 24);
      var u = cl.u;
      gl.uniformMatrix3fv(u.uR, false, R);
      gl.uniform3fv(u.uC, center);
      gl.uniform1f(u.uCam, cam);
      gl.uniform1f(u.uF, F);
      gl.uniform1f(u.uAsp, asp);
      gl.uniform1f(u.uPx, px);
      gl.uniform1f(u.uT, t);
      gl.uniform1f(u.uAsm, s.asm);
      gl.uniform1f(u.uWave, s.wave);
      gl.uniform1f(u.uWaveA, s.waveA);
      gl.uniform1f(u.uTint, s.tint);
      gl.uniform1f(u.uLiq, s.liq);
      gl.uniform3fv(u.uNose, nose);
      gl.uniform3fv(u.uCol, cols[0]);
      gl.uniform3fv(u.uCol2, cols[1]);
      gl.drawArrays(gl.POINTS, 0, nCloud);
      gl.disableVertexAttribArray(aP);
      gl.disableVertexAttribArray(aN);
      gl.disableVertexAttribArray(aD);
      // scent
      gl.useProgram(sc.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, bScent);
      gl.enableVertexAttribArray(aA);
      gl.vertexAttribPointer(aA, 4, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(aB);
      gl.vertexAttribPointer(aB, 4, gl.FLOAT, false, 32, 16);
      u = sc.u;
      gl.uniformMatrix3fv(u.uR, false, R);
      gl.uniform3fv(u.uC, center);
      gl.uniform1f(u.uCam, cam);
      gl.uniform1f(u.uF, F);
      gl.uniform1f(u.uAsp, asp);
      gl.uniform1f(u.uPx, px);
      gl.uniform1f(u.uT, t);
      gl.uniform1f(u.uFlow, flow);
      gl.uniform1f(u.uFront, s.front);
      gl.uniform1f(u.uIn, s.inh);
      gl.uniform1f(u.uOn, Math.min(1, s.asm * 1.4));
      gl.uniform3fv(u.P0, P[0]);
      gl.uniform3fv(u.P1, P[1]);
      gl.uniform3fv(u.P2, P[2]);
      gl.uniform3fv(u.P3, P[3]);
      gl.uniform3fv(u.uK0, cols[0]);
      gl.uniform3fv(u.uK1, cols[1]);
      gl.uniform3fv(u.uK2, cols[2]);
      gl.drawArrays(gl.POINTS, 0, nScent);
      gl.disableVertexAttribArray(aA);
      gl.disableVertexAttribArray(aB);
      // hud
      var k = cycle / 3.9,
        phase = reduced ? steps.length : t < 1.85 * k ? 0 : t < 2.9 * k ? 1 : 2;
      if (t > cycle || reduced) phase = steps.length;
      stepEls.forEach(function (li, i) {
        li.classList.toggle('is-on', i === phase);
        li.classList.toggle('is-done', i < phase);
      });
      if (countEl)
        countEl.textContent = fmt(
          Math.round(
            (reduced ? 1 : eio(win(t, 1.9 * k, 3.2 * k))) *
              (opts.meterValue || 0),
          ),
        );
    }
    var nf = null;
    try {
      nf = new Intl.NumberFormat(opts.locale || undefined);
    } catch {
      nf = null;
    }
    function fmt(n) {
      return nf ? nf.format(n) : String(n);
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
    function frame(now) {
      raf = 0;
      if (!alive) return;
      if (!T0) T0 = now;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      t = (now - T0) / 1000;
      var s = state(t);
      flow += dt * (0.2 + s.inh * 0.62);
      draw();
      if (t >= cycle * 0.92) finish();
      if (fin && t > cycle * 1.02) root.classList.add('is-final');
      if (!opts.loop && t > cycle + (fin ? 1.8 : 1.2)) return;
      if (visible) raf = requestAnimationFrame(frame);
    }
    var io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (es) {
        visible = es[0].isIntersecting;
        if (visible && !raf && alive && !reduced) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      });
      io.observe(root);
    }
    var ro = null;
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(function () {
        if (reduced || !raf) draw();
      });
      ro.observe(root);
    }
    if (reduced) {
      t = cycle + 2;
      draw();
      finish();
      if (fin) root.classList.add('is-final');
    } else raf = requestAnimationFrame(frame);
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      finish();
    });

    return {
      el: root,
      done: done,
      skip: function () {
        finish();
      },
      destroy: function () {
        if (!alive) return;
        alive = false;
        finish();
        if (raf) cancelAnimationFrame(raf);
        if (io) io.disconnect();
        if (ro) ro.disconnect();
        root.removeEventListener('pointermove', onMove);
        root.removeEventListener('pointerleave', onLeave);
        try {
          gl.deleteBuffer(bCloud);
          gl.deleteBuffer(bScent);
          var ext = gl.getExtension('WEBGL_lose_context');
          if (ext) ext.loseContext();
        } catch {
          /* gone */
        }
        if (root.parentNode) root.parentNode.removeChild(root);
      },
    };
  }
  window.NotaScent3D = { mount: mount, _head: head };
})();
