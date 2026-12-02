/* src/skyline3d.js */
/* Nota V5 — « Paysage des commandes » : the order book as a lit 3D landscape (Vue Givaudan hero). Raw WebGL1, no library.

   window.NotaSkyline3D.mount(host, opts) → handle | null (null = no WebGL: the caller lays the hero out without it)
     opts.pick(id)        a column was clicked / tapped
     opts.tip(id) → html  tooltip content for a column (built by the caller: localised, escaped)
     opts.reduced         prefers-reduced-motion: one static, final frame (hover and click still work)
     opts.fail()          the context was lost for good (the caller drops the scene)
   handle.data(model)     model = { rows: [{ id, type: 'directe'|'accompagnee'|'expert', amount, at (ms), hot, dim, sel, fresh }],
                                    start (ms, first day 00:00), days, now (ms), threshold (€), thrLabel, ticks: [{ t, text, accent }] }
   handle.destroy()

   Scene: one slender glass column per order, standing on a dark reflective floor. x = received time (oldest left → today at
   the front right), z = lane (directe front, accompagnée behind; expert requests are thin beacons at the back: no amount),
   height ∝ √amount. The routing threshold is a fine lime level across the scene: every column that crosses it is sliced
   by a lit ring. Orders waiting for a decision breathe with a floor ring. Per-fragment shading (Lambert + rim + vertical
   gradient + 1-px edges), mirrored reflection, depth fog, additive glow; camera orbits ±10° with pointer parallax.
   No per-frame allocation; DPR ≤ 2; paused off-screen; context-loss safe. */
(function () {
  'use strict';

  var DAY = 864e5;
  var LANE = { directe: 0, accompagnee: 1, expert: 2 };
  var LANE_Z = [0.46, -0.14, -0.7]; // front → back
  var COL = [
    [0.33, 0.85, 0.58],
    [1.0, 0.63, 0.28],
    [0.52, 0.66, 1.0],
  ];
  var LIME = [0.855, 0.882, 0.353];
  var RAD = Math.PI / 180;
  var FOV = 22 * RAD,
    PITCH = 14.5 * RAD,
    YAW = -15 * RAD,
    ORBIT = 10 * RAD,
    PAR_Y = 4 * RAD,
    PAR_P = 2.5 * RAD;
  var ORBIT_MS = 46000;

  /* ------------------------------------------------------------------ shaders */

  var HEAD =
    '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  var FW =
    '#ifdef DERIV\n#define FWX(v) fwidth(v)\n#else\n#define FWX(v) (0.004)\n#endif\n' +
    'uniform float uPx;\nfloat hair(float d, float fw) { return 1.0 - smoothstep(0.5 * uPx, 1.5 * uPx, d / max(fw, 1e-5)); }\n' +
    'vec4 over(vec4 d, vec3 c, float a) { return vec4(c * a + d.rgb * (1.0 - a), a + d.a * (1.0 - a)); }\n';

  var VS_BOX = [
    'attribute vec3 aP; attribute vec3 aN; attribute vec2 aU;',
    'uniform mat4 uVP; uniform vec4 uB; uniform float uM;',
    'varying vec3 vW; varying vec3 vN; varying vec2 vU; varying float vTop;',
    'void main() {',
    '  vec3 w = vec3(uB.x + aP.x * uB.z, aP.y * uB.w * uM, uB.y + aP.z * uB.z);',
    '  vW = w; vN = vec3(aN.x, aN.y * uM, aN.z); vU = aU; vTop = aN.y;',
    '  gl_Position = uVP * vec4(w, 1.0);',
    '}',
  ].join('\n');
  var FS_BOX = [
    'varying vec3 vW; varying vec3 vN; varying vec2 vU; varying float vTop;',
    'uniform vec3 uC; uniform vec4 uS; uniform vec4 uB; uniform float uThr; uniform vec3 uEye; uniform vec3 uLime; uniform vec4 uF; uniform vec2 uFog;',
    'void main() {',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uEye - vW);',
    '  float h = max(uB.w, 1e-4);',
    '  float y = abs(vW.y);',
    '  float t = clamp(y / h, 0.0, 1.0);',
    '  vec3 L = normalize(vec3(-0.55, 0.62, 0.56));',
    '  float lam = max(dot(N, L), 0.0);',
    '  float rim = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.0);',
    '  vec3 c; float a;',
    '  vec2 fw = vec2(FWX(vU.x), FWX(vU.y));',
    '  float fy = FWX(y);',
    '  if (vTop > 0.5) {',
    '    vec2 dd = min(vU, 1.0 - vU);',
    '    float e = hair(min(dd.x / max(fw.x, 1e-5), dd.y / max(fw.y, 1e-5)), 1.0);',
    '    c = mix(uC, vec3(1.0), 0.42) * 1.08;',
    '    c = mix(c, vec3(1.0), e * 0.55);',
    '    a = 1.0;',
    '  } else {',
    '    float g = 0.1 + 0.9 * pow(t, 1.35);',
    '    c = uC * g * (0.52 + 0.6 * lam) + uC * rim * (0.12 + 0.4 * t);',
    '    a = 0.46 + 0.5 * t;',
    '    float ex = hair(min(vU.x, 1.0 - vU.x), fw.x);',
    '    float et = hair(1.0 - vU.y, fw.y);',
    '    c = mix(c, mix(uC, vec3(1.0), 0.5), ex * (0.12 + 0.78 * t * t) + et * 0.7);',
    '    a = max(a, ex * (0.35 + 0.6 * t));',
    '    if (uThr > 0.0 && uThr < h) {',
    '      float s = hair(abs(y - uThr), fy);',
    '      c = mix(c, uLime * 1.15, s * 0.95); a = max(a, s);',
    '    }',
    '  }',
    '  float dist = length(uEye - vW);',
    '  float fog = smoothstep(uFog.x, uFog.y, dist);',
    '  c *= 1.0 - 0.5 * fog;',
    '  float lum = dot(c, vec3(0.299, 0.587, 0.114));',
    '  c = mix(c, vec3(lum) * 0.42, uS.x * 0.86);',
    '  a *= 1.0 - 0.6 * uS.x;',
    '  c = mix(c, c * 1.3 + uC * 0.08, uS.y);',
    '  if (uS.z > 0.5) {',
    '    vec2 q = vec2(vW.x / uF.x, (vW.z - uF.z) / uF.y);',
    '    a *= exp(-y * 5.5) * 0.26 * (1.0 - smoothstep(0.45, 1.0, length(q)));',
    '  }',
    '  a *= uS.w;',
    '  gl_FragColor = vec4(c * a, a);',
    '}',
  ].join('\n');

  var VS_FLAT = [
    // horizontal quad (floor, threshold level, floor decals)
    'attribute vec2 aQ; uniform mat4 uVP; uniform vec4 uQ; uniform float uY;',
    'varying vec2 vP; varying vec2 vQ;',
    'void main() { vQ = aQ; vP = vec2(uQ.x + aQ.x * uQ.z, uQ.y + aQ.y * uQ.w); gl_Position = uVP * vec4(vP.x, uY, vP.y, 1.0); }',
  ].join('\n');

  var FS_FLOOR = [
    'varying vec2 vP; varying vec2 vQ;',
    'uniform vec4 uF; uniform vec4 uD; uniform vec4 uZ; uniform vec4 uT;',
    'uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uLime;',
    'void main() {',
    '  vec2 q = vec2(vP.x / uF.x, (vP.y - uF.z) / uF.y);',
    '  float vig = 1.0 - smoothstep(0.42, 1.0, length(q));',
    '  vec4 o = vec4(vec3(0.010, 0.020, 0.024) * 0.62 * vig, 0.62 * vig);',
    '  o.rgb += vec3(0.030, 0.050, 0.056) * exp(-dot(q, q) * 3.2) * vig;',
    '  float fx = FWX(vP.x), fz = FWX(vP.y);',
    '  float u = (vP.x - uD.x) / uD.y;',
    '  float fu = FWX(u);',
    '  float inU = step(-0.02, u) * step(u, uD.z + 0.02);',
    '  float inZ = step(uZ.x, vP.y) * step(vP.y, uZ.y);',
    '  float dl = hair(abs(fract(u + 0.5) - 0.5), fu);',
    '  o = over(o, vec3(0.86, 0.92, 0.92), dl * 0.035 * inZ * inU * vig);',
    '  float tz = vP.y - uZ.y;',
    '  float dTick = step(0.0, tz) * step(tz, 0.035);',
    '  o = over(o, vec3(0.86, 0.92, 0.92), dl * 0.3 * dTick * inU * vig);',
    '  float wk = (u - uD.z + 0.5) / 7.0;',
    '  float wl = hair(abs(fract(wk + 0.5) - 0.5) * 7.0, fu) * step(-0.5, -wk) * step(-0.02, u);',
    '  o = over(o, vec3(0.86, 0.92, 0.92), wl * 0.5 * step(0.0, tz) * step(tz, 0.075) * vig);',
    '  o = over(o, vec3(0.86, 0.92, 0.92), wl * 0.05 * inZ * vig);',
    '  float span = step(uD.x, vP.x) * step(vP.x, uT.y);',
    '  float ax = hair(abs(vP.y - uZ.y), fz) * span;',
    '  o = over(o, vec3(0.86, 0.92, 0.92), ax * 0.34 * vig);',
    '  float l0 = hair(abs(vP.y - uZ.z), fz), l1 = hair(abs(vP.y - uZ.w), fz), l2 = hair(abs(vP.y - uT.w), fz);',
    '  float b0 = exp(-pow((vP.y - uZ.z) / 0.09, 2.0)), b1 = exp(-pow((vP.y - uZ.w) / 0.09, 2.0)), b2 = exp(-pow((vP.y - uT.w) / 0.09, 2.0));',
    '  o = over(o, uC0, (l0 * 0.30 + b0 * 0.035) * span * vig);',
    '  o = over(o, uC1, (l1 * 0.30 + b1 * 0.035) * span * vig);',
    '  o = over(o, uC2, (l2 * 0.22 + b2 * 0.03) * span * vig);',
    '  float today = step(uT.x, vP.x) * step(vP.x, uT.y) * inZ;',
    '  o = over(o, uLime, today * 0.045 * vig);',
    '  float nowL = hair(abs(vP.x - uT.z), fx) * inZ;',
    '  o = over(o, uLime, nowL * 0.55 * vig);',
    '  gl_FragColor = o * uF.w;',
    '}',
  ].join('\n');

  var FS_LEVEL = [
    // the threshold: a fine lime level across the lanes
    'varying vec2 vP; varying vec2 vQ;',
    'uniform vec4 uR; uniform vec4 uK; uniform float uSw;',
    'void main() {',
    '  float fx = FWX(vP.x), fz = FWX(vP.y);',
    '  float dash = smoothstep(0.32, 0.38, abs(fract(vP.x / 0.07) - 0.5));',
    '  float ef = hair(abs(vP.y - uR.w), fz) * (0.25 + 0.75 * dash);',
    '  float ends = smoothstep(uR.x, uR.x + 0.3, vP.x) * (1.0 - smoothstep(uR.y - 0.3, uR.y, vP.x));',
    '  float depth = smoothstep(uR.z, uR.w, vP.y);',
    '  float eb = hair(abs(vP.y - uR.z), fz) * 0.22 * ends;',
    '  float a = max(0.075 * ends * (0.15 + 0.85 * (1.0 - depth)), max(ef * 0.9, eb));',
    '  a *= 1.0 - smoothstep(uSw - 0.35, uSw, vP.x);',
    '  a *= uK.a;',
    '  gl_FragColor = vec4(uK.rgb * a, a);',
    '}',
  ].join('\n');

  var FS_DECAL = [
    // light pool (uM.x = 0) or ring of radius uM.y (uM.x = 1)
    'varying vec2 vP; varying vec2 vQ;',
    'uniform vec4 uK; uniform vec2 uM;',
    'void main() {',
    '  float r = length(vQ);',
    '  float w = max(FWX(r) * 1.4 * uPx, 0.012);',
    '  float v;',
    '  if (uM.x < 0.5) v = exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, r));',
    '  else { v = 1.0 - smoothstep(0.0, w, abs(r - uM.y)); v *= 1.0 - smoothstep(0.9, 1.0, r); }',
    '  vec3 c = uK.rgb * v * uK.a;',
    '  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));',
    '}',
  ].join('\n');

  var VS_SPRITE = [
    'attribute vec2 aQ; uniform mat4 uVP; uniform vec4 uG; uniform vec3 uRt; uniform vec3 uUp;',
    'varying vec2 vQ;',
    'void main() { vQ = aQ; vec3 w = uG.xyz + (uRt * aQ.x + uUp * aQ.y) * uG.w; gl_Position = uVP * vec4(w, 1.0); }',
  ].join('\n');
  var FS_SPRITE = [
    'varying vec2 vQ; uniform vec4 uK; uniform float uCore;',
    'void main() {',
    '  float r2 = dot(vQ, vQ);',
    '  float g = exp(-r2 * 7.0) * (1.0 - smoothstep(0.6, 1.0, sqrt(r2)));',
    '  vec3 c = uK.rgb * g * uK.a + vec3(1.0) * exp(-r2 * 90.0) * uCore;',
    '  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));',
    '}',
  ].join('\n');

  /* ------------------------------------------------------------------ math (column-major, in place) */

  function perspective(o, fovy, aspect, n, f) {
    var t = 1 / Math.tan(fovy / 2),
      nf = 1 / (n - f);
    o[0] = t / aspect;
    o[1] = 0;
    o[2] = 0;
    o[3] = 0;
    o[4] = 0;
    o[5] = t;
    o[6] = 0;
    o[7] = 0;
    o[8] = 0;
    o[9] = 0;
    o[10] = (f + n) * nf;
    o[11] = -1;
    o[12] = 0;
    o[13] = 0;
    o[14] = 2 * f * n * nf;
    o[15] = 0;
  }
  function lookAt(o, ex, ey, ez, cx, cy, cz) {
    var zx = ex - cx,
      zy = ey - cy,
      zz = ez - cz,
      l = 1 / Math.sqrt(zx * zx + zy * zy + zz * zz);
    zx *= l;
    zy *= l;
    zz *= l;
    var xx = zz,
      xz = -zx;
    l = 1 / Math.sqrt(xx * xx + xz * xz);
    xx *= l;
    xz *= l;
    var yx = zy * xz,
      yy = zz * xx - zx * xz,
      yz = -zy * xx;
    o[0] = xx;
    o[1] = yx;
    o[2] = zx;
    o[3] = 0;
    o[4] = 0;
    o[5] = yy;
    o[6] = zy;
    o[7] = 0;
    o[8] = xz;
    o[9] = yz;
    o[10] = zz;
    o[11] = 0;
    o[12] = -(xx * ex + xz * ez);
    o[13] = -(yx * ex + yy * ey + yz * ez);
    o[14] = -(zx * ex + zy * ey + zz * ez);
    o[15] = 1;
  }
  function mul(o, a, b) {
    for (var i = 0; i < 4; i++) {
      var b0 = b[i * 4],
        b1 = b[i * 4 + 1],
        b2 = b[i * 4 + 2],
        b3 = b[i * 4 + 3];
      o[i * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[i * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[i * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[i * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
  }
  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function easeOut3(v) {
    v = clamp01(v);
    return 1 - (1 - v) * (1 - v) * (1 - v);
  }
  function easeOut5(v) {
    v = clamp01(v);
    var k = 1 - v;
    return 1 - k * k * k * k * k;
  }

  /* ------------------------------------------------------------------ geometry */

  function boxData() {
    // faces: +z, -z, +x, -x, +y  (x, z ∈ [-.5, .5], y ∈ [0, 1]); uv: across the face, up the face
    var v = [],
      idx = [];
    function face(p0, p1, p2, p3, n, uv) {
      var b = v.length / 8;
      [p0, p1, p2, p3].forEach(function (p, i) {
        v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[i][0], uv[i][1]);
      });
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    var S = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    face(
      [-0.5, 0, 0.5],
      [0.5, 0, 0.5],
      [0.5, 1, 0.5],
      [-0.5, 1, 0.5],
      [0, 0, 1],
      S,
    );
    face(
      [0.5, 0, -0.5],
      [-0.5, 0, -0.5],
      [-0.5, 1, -0.5],
      [0.5, 1, -0.5],
      [0, 0, -1],
      S,
    );
    face(
      [0.5, 0, 0.5],
      [0.5, 0, -0.5],
      [0.5, 1, -0.5],
      [0.5, 1, 0.5],
      [1, 0, 0],
      S,
    );
    face(
      [-0.5, 0, -0.5],
      [-0.5, 0, 0.5],
      [-0.5, 1, 0.5],
      [-0.5, 1, -0.5],
      [-1, 0, 0],
      S,
    );
    face(
      [-0.5, 1, 0.5],
      [0.5, 1, 0.5],
      [0.5, 1, -0.5],
      [-0.5, 1, -0.5],
      [0, 1, 0],
      S,
    );
    return { v: new Float32Array(v), i: new Uint16Array(idx) };
  }

  /* ------------------------------------------------------------------ mount */

  function mount(host, opts) {
    opts = opts || {};
    if (!host) return null;
    var cv = document.createElement('canvas');
    cv.className = 'nsky-cv';
    cv.setAttribute('aria-hidden', 'true');
    var attrs = {
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    };
    var gl = null;
    try {
      gl =
        cv.getContext('webgl', attrs) ||
        cv.getContext('experimental-webgl', attrs);
    } catch {
      gl = null;
    }
    if (!gl) return null;

    var still = !!opts.reduced;
    var alive = true,
      lost = false,
      vis = true,
      raf = 0,
      t0 = 0,
      tLast = 0,
      tNow = 0;
    var W = 1,
      H = 1,
      dpr = 1;
    var P = {},
      buf = {},
      deriv = false;

    /* ---------------- GL resources (re-created after a context restore) */
    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error('nsky shader: ' + gl.getShaderInfoLog(s));
      return s;
    }
    function program(vs, fs, names) {
      var pre =
        (deriv
          ? '#extension GL_OES_standard_derivatives : enable\n#define DERIV 1\n'
          : '') +
        HEAD +
        FW;
      var p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, HEAD + vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, pre + fs));
      gl.bindAttribLocation(p, 0, vs.indexOf('aQ') >= 0 ? 'aQ' : 'aP');
      if (vs.indexOf('aN') >= 0) {
        gl.bindAttribLocation(p, 1, 'aN');
        gl.bindAttribLocation(p, 2, 'aU');
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
        throw new Error('nsky link: ' + gl.getProgramInfoLog(p));
      var u = { p: p };
      names.forEach(function (n) {
        u[n] = gl.getUniformLocation(p, n);
      });
      return u;
    }
    function init() {
      deriv = !!gl.getExtension('OES_standard_derivatives');
      P.box = program(VS_BOX, FS_BOX, [
        'uVP',
        'uB',
        'uM',
        'uC',
        'uS',
        'uThr',
        'uEye',
        'uLime',
        'uF',
        'uFog',
        'uPx',
      ]);
      P.floor = program(VS_FLAT, FS_FLOOR, [
        'uVP',
        'uQ',
        'uY',
        'uF',
        'uD',
        'uZ',
        'uT',
        'uC0',
        'uC1',
        'uC2',
        'uLime',
        'uPx',
      ]);
      P.level = program(VS_FLAT, FS_LEVEL, [
        'uVP',
        'uQ',
        'uY',
        'uR',
        'uK',
        'uSw',
        'uPx',
      ]);
      P.decal = program(VS_FLAT, FS_DECAL, [
        'uVP',
        'uQ',
        'uY',
        'uK',
        'uM',
        'uPx',
      ]);
      P.sprite = program(VS_SPRITE, FS_SPRITE, [
        'uVP',
        'uG',
        'uRt',
        'uUp',
        'uK',
        'uCore',
      ]);
      var bx = boxData();
      buf.bv = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.bv);
      gl.bufferData(gl.ARRAY_BUFFER, bx.v, gl.STATIC_DRAW);
      buf.bi = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.bi);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bx.i, gl.STATIC_DRAW);
      buf.bn = bx.i.length;
      buf.qv = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.qv);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
        gl.STATIC_DRAW,
      );
      buf.qi = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.qi);
      gl.bufferData(
        gl.ELEMENT_ARRAY_BUFFER,
        new Uint16Array([0, 1, 2, 0, 2, 3]),
        gl.STATIC_DRAW,
      );
      gl.disable(gl.DITHER);
    }
    try {
      init();
    } catch {
      return null;
    }

    /* ---------------- DOM overlay: threshold label, date ticks, tooltip (all aria-hidden: the table carries the data) */
    var ov = document.createElement('div');
    ov.className = 'nsky-ov';
    ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML =
      '<span class="nsky-thr"><span class="nsky-thr__t"></span></span><div class="nsky-tip"></div>';
    var elThr = ov.firstChild,
      elThrT = elThr.firstChild,
      elTip = ov.lastChild;
    var ticks = []; // { el, t, w, x, y, on }
    host.insertBefore(cv, host.firstChild);
    host.appendChild(ov);
    host.classList.add('nsky-host');

    /* ---------------- scene state */
    var cols = [],
      byId = {},
      order = [],
      n = 0;
    var model = null,
      sig = '';
    var HS = 1,
      X = 2,
      dayW = 0.2,
      colW = 0.1,
      xStart = -2,
      xEnd = 2,
      xToday = 1.8,
      xNow = 1.9,
      hThr = 0.5,
      aMax = 10000;
    var zMin = -0.8,
      zMax = 0.6,
      floorQ = [0, 0, 3, 1.5],
      fogN = 4,
      fogF = 8;
    var cam = { D: 6, tx: 0, ty: 0.35, tz: 0, sx: 0, sy: 0 };
    var VP = new Float32Array(16),
      PR = new Float32Array(16),
      VW = new Float32Array(16);
    var EYE = new Float32Array(3),
      RT = new Float32Array(3),
      UP = new Float32Array(3);
    var PJ = new Float64Array(3);
    var mx = 0,
      my = 0,
      tmx = 0,
      tmy = 0,
      px = -1,
      py = -1,
      hover = null,
      tipFor = null,
      tipW = 0,
      tipH = 0;
    var introStart = -1,
      labelsIn = false,
      thrOut = false;
    var lastThrX = NaN,
      lastThrY = NaN,
      lastTipX = NaN,
      lastTipY = NaN;

    function laneOf(type) {
      return type in LANE ? LANE[type] : 1;
    }

    /* layout: x from time, z from lane, height from √amount; neighbours in a lane are pushed apart so no two columns touch */
    function layout() {
      if (!model) return;
      var aspect = W / Math.max(1, H);
      X = 1.25 + 0.95 * clamp01((aspect - 1.1) / 1.2);
      var days = Math.max(1, model.days || 14);
      var span = days * DAY;
      dayW = (2 * X) / days;
      colW = Math.max(0.045, Math.min(0.105, dayW * 0.5));
      xStart = -X;
      xEnd = X;
      xToday = -X + (days - 1) * dayW;
      xNow = -X + 2 * X * clamp01((model.now - model.start) / span);
      var max = 0;
      cols.forEach(function (c) {
        if (c.amount != null && c.amount > max) max = c.amount;
      });
      aMax = Math.max(max, (model.threshold || 5000) * 1.8) * 1.04;
      var lanes = [[], [], []];
      cols.forEach(function (c) {
        c.x = -X + 2 * X * clamp01((c.at - model.start) / span);
        c.z = LANE_Z[c.lane];
        c.beacon = c.lane === 2 || c.amount == null;
        c.w = c.beacon ? Math.max(0.016, colW * 0.2) : colW;
        lanes[c.lane].push(c);
      });
      var gap = colW * 1.32;
      lanes.forEach(function (L) {
        L.sort(function (a, b) {
          return a.x - b.x;
        });
        for (var i = 1; i < L.length; i++)
          if (L[i].x - L[i - 1].x < gap) L[i].x = L[i - 1].x + gap;
        var lim = X - colW * 0.6;
        for (var j = L.length - 1; j >= 0; j--) {
          var cap = j === L.length - 1 ? lim : L[j + 1].x - gap;
          if (L[j].x > cap) L[j].x = cap;
        }
      });
      // intro order: left → right
      var byX = cols.slice().sort(function (a, b) {
        return a.x - b.x;
      });
      byX.forEach(function (c, i) {
        c.rank = byX.length > 1 ? i / (byX.length - 1) : 0;
      });
      zMin = LANE_Z[2] - 0.26;
      zMax = LANE_Z[0] + 0.3;
      floorQ[0] = 0;
      floorQ[1] = (zMin + zMax) / 2;
      floorQ[2] = X + 1.1;
      floorQ[3] = (zMax - zMin) / 2 + 0.75;
      // the panel's free height goes to the columns: grow the height scale until the scene fills it (both ways)
      HS = 1;
      heights();
      var f = fit();
      for (var it = 0; it < 3 && f < 0.94 && HS < 2.2; it++) {
        HS = Math.min(2.2, HS * (1 + (0.97 / f - 1) * 1.6));
        heights();
        f = fit();
      }
    }
    function heights() {
      hThr = HS * Math.sqrt((model.threshold || 5000) / aMax);
      for (var i = 0; i < cols.length; i++) {
        var c = cols[i];
        c.h = c.beacon
          ? 0.2 * HS
          : Math.max(0.06, HS * Math.sqrt(Math.max(0, c.amount) / aMax));
      }
    }

    /* camera fit (resize / relayout only): distance + lens shift so the scene's silhouette fills the free area (canvas minus
       the legend on top and the date strip below) around the resting pose; the height scale is derived from it. */
    var B = new Float32Array(30),
      nB = 0;
    function bounds(yaw, pitch, out) {
      setCamera(yaw, pitch, cam.D, 0, 0);
      var x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (var i = 0; i < nB; i++) {
        var x = B[i * 3],
          y = B[i * 3 + 1],
          z = B[i * 3 + 2];
        var cx = VP[0] * x + VP[4] * y + VP[8] * z + VP[12],
          cy = VP[1] * x + VP[5] * y + VP[9] * z + VP[13],
          cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
        var nx = cx / cw,
          ny = cy / cw;
        if (nx < x0) x0 = nx;
        if (nx > x1) x1 = nx;
        if (ny < y0) y0 = ny;
        if (ny > y1) y1 = ny;
      }
      if (x0 < out[0]) out[0] = x0;
      if (x1 > out[1]) out[1] = x1;
      if (y0 < out[2]) out[2] = y0;
      if (y1 > out[3]) out[3] = y1;
    }
    var FB = new Float64Array(4),
      AX = new Float64Array([-0.9, 0.9, -0.9, 0.9]);
    function fit() {
      var top = hThr;
      for (var i = 0; i < cols.length; i++)
        if (cols[i].h > top) top = cols[i].h;
      // the real silhouette: floor corners, the threshold's front edge and every column's top edge (not a bounding box:
      // a box would reserve room for tall columns where there are none)
      if (B.length < (6 + cols.length * 2) * 3)
        B = new Float32Array((6 + cols.length * 2) * 3 + 24);
      var k = 0;
      function pt(x, y, z) {
        B[k++] = x;
        B[k++] = y;
        B[k++] = z;
      }
      pt(-X - 0.05, 0, zMax + 0.12);
      pt(X + 0.05, 0, zMax + 0.12);
      pt(-X - 0.05, 0, zMin);
      pt(X + 0.05, 0, zMin);
      pt(-X - 0.12, hThr, zMax - 0.06);
      pt(X + 0.08, hThr, zMax - 0.06);
      for (var j = 0; j < cols.length; j++) {
        var c = cols[j],
          ht = c.h + (c.beacon ? 0.05 : 0.02);
        pt(c.x - c.w, ht, c.z);
        pt(c.x + c.w, ht, c.z);
      }
      nB = k / 3;
      cam.tx = 0;
      cam.ty = top * 0.42;
      cam.tz = (zMin + zMax) / 2;
      var narrow = W < 520;
      if (!(elThr.__w > 1)) {
        elThr.__w = elThr.offsetWidth || 1;
        elThr.__h = elThr.offsetHeight || 1;
      }
      thrOut = !narrow && elThr.__w > 1;
      var mt = (host.__nskyTop || 0) + (narrow ? 16 + (elThr.__h || 22) : 26),
        mb = narrow ? 30 : 34,
        ml = thrOut ? elThr.__w + 22 : narrow ? 6 : 14,
        mr = narrow ? 6 : 14;
      var ax0 = -1 + (2 * ml) / W,
        ax1 = 1 - (2 * mr) / W,
        ay0 = -1 + (2 * mb) / H,
        ay1 = 1 - (2 * mt) / H;
      if (ax1 - ax0 < 0.2 || ay1 - ay0 < 0.2) {
        ax0 = -0.9;
        ax1 = 0.9;
        ay0 = -0.9;
        ay1 = 0.9;
      }
      AX[0] = ax0;
      AX[1] = ax1;
      AX[2] = ay0;
      AX[3] = ay1;
      cam.D = 7;
      cam.sx = 0;
      cam.sy = 0;
      var fy = 1;
      for (var it = 0; it < 6; it++) {
        FB[0] = Infinity;
        FB[1] = -Infinity;
        FB[2] = Infinity;
        FB[3] = -Infinity;
        bounds(YAW - ORBIT * 0.5, PITCH, FB);
        bounds(YAW, PITCH, FB);
        bounds(YAW + ORBIT * 0.5, PITCH, FB);
        var sx = (FB[1] - FB[0]) / (ax1 - ax0),
          sy = (FB[3] - FB[2]) / (ay1 - ay0),
          sc = Math.max(sx, sy);
        cam.D *= it < 5 ? sc : 1;
        if (it === 5) {
          cam.sx = (ax0 + ax1) / 2 - (FB[0] + FB[1]) / 2;
          cam.sy = (ay0 + ay1) / 2 - (FB[2] + FB[3]) / 2;
          fy = sy / Math.max(sx, sy);
        }
      }
      fogN = cam.D * 0.92;
      fogF = cam.D * 1.5;
      cam.pD = cam.D;
      return fy;
    }
    /* per-frame framing: the current pose is fitted to the free area (distance + lens shift), so the orbit never leaves
       the panel half empty — the camera keeps the subject framed like a dolly on a turntable. No allocation. */
    function framePose(yaw, pitch) {
      var D = cam.pD || cam.D;
      for (var it = 0; it < 3; it++) {
        FB[0] = Infinity;
        FB[1] = -Infinity;
        FB[2] = Infinity;
        FB[3] = -Infinity;
        cam.D = D;
        bounds(yaw, pitch, FB);
        var sx = (FB[1] - FB[0]) / (AX[1] - AX[0]),
          sy = (FB[3] - FB[2]) / (AX[3] - AX[2]);
        if (it < 2) D *= Math.max(sx, sy);
      }
      cam.D = cam.pD = D;
      cam.sx = (AX[0] + AX[1]) / 2 - (FB[0] + FB[1]) / 2;
      cam.sy = (AX[2] + AX[3]) / 2 - (FB[2] + FB[3]) / 2;
    }

    function setCamera(yaw, pitch, D, sx, sy) {
      var cp = Math.cos(pitch);
      EYE[0] = cam.tx + D * Math.sin(yaw) * cp;
      EYE[1] = cam.ty + D * Math.sin(pitch);
      EYE[2] = cam.tz + D * Math.cos(yaw) * cp;
      lookAt(VW, EYE[0], EYE[1], EYE[2], cam.tx, cam.ty, cam.tz);
      perspective(PR, FOV, W / Math.max(1, H), 0.1, D * 4);
      PR[8] = -sx;
      PR[9] = -sy;
      mul(VP, PR, VW);
      RT[0] = VW[0];
      RT[1] = VW[4];
      RT[2] = VW[8];
      UP[0] = VW[1];
      UP[1] = VW[5];
      UP[2] = VW[9];
    }
    function project(x, y, z) {
      var cx = VP[0] * x + VP[4] * y + VP[8] * z + VP[12],
        cy = VP[1] * x + VP[5] * y + VP[9] * z + VP[13],
        cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
      PJ[0] = ((cx / cw) * 0.5 + 0.5) * W;
      PJ[1] = (0.5 - (cy / cw) * 0.5) * H;
      PJ[2] = cw;
    }

    /* ---------------- data */
    function data(m) {
      if (!alive || !m) return;
      model = m;
      var lg = host.querySelector('[data-sky-top]'),
        top = lg ? lg.offsetTop + lg.offsetHeight : 0;
      if (top !== host.__nskyTop) {
        host.__nskyTop = top;
        sig = '';
      }
      var rows = m.rows || [];
      var s = [m.start, m.days, m.threshold, W, H].join('|');
      var seenIds = {};
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        s += '|' + r.id + ':' + r.type + ':' + r.amount + ':' + r.at;
        seenIds[r.id] = 1;
        var c = byId[r.id];
        if (!c) {
          c = byId[r.id] = {
            id: r.id,
            born: -1,
            g: 0,
            dim: 0,
            hov: 0,
            rank: 0,
            x: 0,
            z: 0,
            h: 0,
            w: 0,
            lane: 1,
            beacon: false,
            phase: (i * 0.37) % 1,
            flash: -1,
          };
          if (introStart >= 0 && !still) {
            c.born = tNow;
            c.flash = r.fresh ? tNow : -1;
          }
          cols.push(c);
        }
        c.type = r.type;
        c.lane = laneOf(r.type);
        c.amount = r.amount;
        c.at = r.at;
        c.hot = !!r.hot;
        c.dimT = r.dim ? 1 : 0;
        c.sel = !!r.sel;
        if (still) c.dim = c.dimT;
      }
      for (var j = cols.length - 1; j >= 0; j--)
        if (!seenIds[cols[j].id]) {
          delete byId[cols[j].id];
          cols.splice(j, 1);
        }
      n = cols.length;
      order.length = n;
      for (var k = 0; k < n; k++) order[k] = k;
      if (elThrT.textContent !== (m.thrLabel || '')) {
        elThrT.textContent = m.thrLabel || '';
        elThr.__w = 0;
        sig = '';
      }
      if (hover && !byId[hover.id]) {
        hover = null;
        host.style.cursor = '';
      }
      if (s !== sig) {
        sig = s;
        layout();
      }
      // labels
      var tk = m.ticks || [];
      while (ticks.length < tk.length) {
        var el = document.createElement('span');
        el.className = 'nsky-tick';
        ov.insertBefore(el, elTip);
        ticks.push({ el: el, t: 0, w: 0, on: true });
      }
      for (var q = 0; q < ticks.length; q++) {
        var T = ticks[q],
          d = tk[q];
        T.el.hidden = !d;
        if (!d) continue;
        T.t = d.t;
        if (T.el.textContent !== d.text) {
          T.el.textContent = d.text;
          T.w = 0;
        }
        T.el.classList.toggle('is-accent', !!d.accent);
      }
      if (tipFor && byId[tipFor]) tipFor = null; // refresh tooltip text (language, status)
      kick();
    }

    /* ---------------- per-frame */
    function step(t, dt) {
      var k = still ? 1 : 1 - Math.exp(-dt / 140);
      for (var i = 0; i < n; i++) {
        var c = cols[i];
        if (still) c.g = 1;
        else if (c.born >= 0) c.g = easeOut5((t - c.born) / 950);
        else c.g = easeOut5((t - introStart - 120 - c.rank * 900) / 820);
        var hv = hover === c || c.sel ? 1 : 0;
        c.hov += (hv - c.hov) * k;
        var dimT = Math.max(c.dimT, hover && hover !== c ? 0.28 : 0);
        c.dim += (dimT - c.dim) * k;
      }
      mx += (tmx - mx) * (still ? 1 : 1 - Math.exp(-dt / 260));
      my += (tmy - my) * (still ? 1 : 1 - Math.exp(-dt / 260));
    }

    function useQuad(prog) {
      gl.useProgram(prog.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.qv);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.qi);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.disableVertexAttribArray(1);
      gl.disableVertexAttribArray(2);
      gl.uniformMatrix4fv(prog.uVP, false, VP);
      if (prog.uPx) gl.uniform1f(prog.uPx, dpr);
    }
    function useBox() {
      var p = P.box;
      gl.useProgram(p.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.bv);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.bi);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.uniformMatrix4fv(p.uVP, false, VP);
      gl.uniform3f(p.uEye, EYE[0], EYE[1], EYE[2]);
      gl.uniform3f(p.uLime, LIME[0], LIME[1], LIME[2]);
      gl.uniform4f(p.uF, floorQ[2], floorQ[3], floorQ[1], 1);
      gl.uniform2f(p.uFog, fogN, fogF);
      gl.uniform1f(p.uPx, dpr);
    }
    function drawCol(c, mirror, alpha) {
      var p = P.box,
        h = c.h * c.g,
        C = COL[c.lane];
      if (h < 0.002) return;
      gl.uniform4f(p.uB, c.x, c.z, c.w, h);
      gl.uniform1f(p.uM, mirror ? -1 : 1);
      gl.uniform3f(p.uC, C[0], C[1], C[2]);
      gl.uniform4f(p.uS, c.dim, c.hov, mirror ? 1 : 0, alpha);
      gl.uniform1f(p.uThr, c.beacon ? -1 : hThr);
      gl.drawElements(gl.TRIANGLES, buf.bn, gl.UNSIGNED_SHORT, 0);
    }

    function draw(t) {
      if (lost || !model) return;
      var intro = still ? 1 : clamp01((t - introStart) / 1800);
      var ki = easeOut3(intro);
      var orbit = still
        ? 0
        : Math.sin(((t - introStart) / ORBIT_MS) * Math.PI * 2) *
          ORBIT *
          easeOut3((t - introStart) / 2600);
      var yaw = YAW + orbit + mx * PAR_Y * 2 + (1 - ki) * 9 * RAD;
      var pitch = PITCH - my * PAR_P * 2 + (1 - ki) * 3 * RAD;
      framePose(yaw, pitch);
      setCamera(
        yaw,
        pitch,
        cam.D * (1 + 0.16 * (1 - ki)),
        cam.sx,
        cam.sy * (0.6 + 0.4 * ki),
      );

      gl.viewport(0, 0, cv.width, cv.height);
      gl.clearColor(0, 0, 0, 0);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);

      var fa = still ? 1 : clamp01((t - introStart) / 700);
      // floor
      var pf = P.floor;
      useQuad(pf);
      gl.uniform4f(pf.uQ, floorQ[0], floorQ[1], floorQ[2], floorQ[3]);
      gl.uniform1f(pf.uY, 0);
      gl.uniform4f(pf.uF, floorQ[2], floorQ[3], floorQ[1], fa);
      gl.uniform4f(pf.uD, xStart, dayW, model.days, 0);
      gl.uniform4f(pf.uZ, zMin, zMax, LANE_Z[0], LANE_Z[1]);
      gl.uniform4f(pf.uT, xToday, xEnd, xNow, LANE_Z[2]);
      gl.uniform3f(pf.uC0, COL[0][0], COL[0][1], COL[0][2]);
      gl.uniform3f(pf.uC1, COL[1][0], COL[1][1], COL[1][2]);
      gl.uniform3f(pf.uC2, COL[2][0], COL[2][1], COL[2][2]);
      gl.uniform3f(pf.uLime, LIME[0], LIME[1], LIME[2]);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

      // depth order (far → near) — insertion sort on a reused index array
      var fx = cam.tx - EYE[0],
        fy = cam.ty - EYE[1],
        fz = cam.tz - EYE[2];
      for (var i = 0; i < n; i++) {
        var c0 = cols[i];
        c0.depth =
          (c0.x - EYE[0]) * fx +
          (c0.h * 0.5 - EYE[1]) * fy +
          (c0.z - EYE[2]) * fz;
      }
      for (var a = 1; a < n; a++) {
        var v = order[a],
          dv = cols[v].depth,
          b = a - 1;
        while (b >= 0 && cols[order[b]].depth < dv) {
          order[b + 1] = order[b];
          b--;
        }
        order[b + 1] = v;
      }

      // reflections (mirrored, faded with depth below the floor and with the floor's vignette)
      useBox();
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CW);
      for (var r = 0; r < n; r++) drawCol(cols[order[r]], true, fa);
      gl.frontFace(gl.CCW);

      // light pools + rings on the floor (additive)
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.disable(gl.CULL_FACE);
      var pd = P.decal;
      useQuad(pd);
      gl.uniform1f(pd.uY, 0.002);
      for (var d = 0; d < n; d++) {
        var c = cols[d],
          C = COL[c.lane],
          dimK = 1 - 0.75 * c.dim;
        var R = (c.beacon ? 0.16 : colW * 2.6) * (0.4 + 0.6 * c.g);
        gl.uniform4f(pd.uQ, c.x, c.z, R, R);
        gl.uniform2f(pd.uM, 0, 0);
        gl.uniform4f(
          pd.uK,
          C[0],
          C[1],
          C[2],
          (0.16 + 0.14 * c.hov) * c.g * dimK,
        );
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        if (c.hot && c.g > 0.5) {
          // waiting for a decision: two slow rings
          var RR = colW * 4.2;
          gl.uniform4f(pd.uQ, c.x, c.z, RR, RR);
          for (var w = 0; w < 2; w++) {
            var ph = still
              ? 0.42 + w * 0.3
              : (t / 2600 + c.phase + w * 0.5) % 1;
            gl.uniform2f(pd.uM, 1, 0.22 + 0.72 * ph);
            gl.uniform4f(
              pd.uK,
              C[0],
              C[1],
              C[2],
              1.1 * Math.pow(1 - ph, 1.5) * dimK,
            );
            gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
          }
        }
        if (c.flash >= 0 && !still) {
          // live arrival: one lime ring
          var pf2 = (t - c.flash) / 1400;
          if (pf2 < 1) {
            var R2 = colW * 5;
            gl.uniform4f(pd.uQ, c.x, c.z, R2, R2);
            gl.uniform2f(pd.uM, 1, 0.1 + 0.85 * easeOut3(pf2));
            gl.uniform4f(pd.uK, LIME[0], LIME[1], LIME[2], 1 - pf2);
            gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
          } else c.flash = -1;
        }
      }

      // columns
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      useBox();
      for (var o = 0; o < n; o++) drawCol(cols[order[o]], false, 1);

      // threshold level
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      var pl = P.level;
      useQuad(pl);
      var lx0 = xStart - 0.12,
        lx1 = xEnd + 0.08,
        lz0 = zMin + 0.04,
        lz1 = zMax - 0.06;
      gl.uniform4f(
        pl.uQ,
        (lx0 + lx1) / 2,
        (lz0 + lz1) / 2,
        (lx1 - lx0) / 2,
        (lz1 - lz0) / 2,
      );
      gl.uniform1f(pl.uY, hThr);
      gl.uniform4f(pl.uR, lx0, lx1, lz0, lz1);
      gl.uniform4f(
        pl.uK,
        LIME[0],
        LIME[1],
        LIME[2],
        still ? 1 : clamp01((t - introStart - 250) / 500),
      );
      gl.uniform1f(
        pl.uSw,
        still
          ? 99
          : lx0 + (lx1 - lx0 + 0.4) * easeOut3((t - introStart - 250) / 1100),
      );
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

      // glow on the lit tops (additive, no depth)
      gl.disable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ONE, gl.ONE);
      var ps = P.sprite;
      useQuad(ps);
      gl.uniform3f(ps.uRt, RT[0], RT[1], RT[2]);
      gl.uniform3f(ps.uUp, UP[0], UP[1], UP[2]);
      for (var gI = 0; gI < n; gI++) {
        var cc = cols[gI],
          CC = COL[cc.lane];
        if (cc.g < 0.05) continue;
        var dk = 1 - 0.8 * cc.dim;
        var breathe =
          cc.hot && !still
            ? 0.75 + 0.25 * Math.sin(t / 420 + cc.phase * 6.28)
            : 1;
        var size = cc.beacon ? 0.13 : colW * 1.9;
        gl.uniform4f(
          ps.uG,
          cc.x,
          cc.h * cc.g + (cc.beacon ? 0.012 : 0.004),
          cc.z,
          size * (1 + 0.25 * cc.hov),
        );
        gl.uniform4f(
          ps.uK,
          CC[0],
          CC[1],
          CC[2],
          (cc.beacon ? 1.1 + 0.4 * cc.hov : 0.38 + 0.3 * cc.hov) *
            breathe *
            dk *
            cc.g,
        );
        gl.uniform1f(
          ps.uCore,
          (cc.beacon ? 0.45 + 0.3 * cc.hov : 0.16 + 0.3 * cc.hov) * dk * cc.g,
        );
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      }
      gl.depthMask(true);

      placeLabels(t);
    }

    /* ---------------- overlay positions (projected from the scene; written only when they move) */
    function placeLabels(t) {
      var on = still || t - introStart > 650;
      if (on !== labelsIn) {
        labelsIn = on;
        ov.classList.toggle('is-in', on);
      }
      // threshold label: just above the level's front-left end
      if (!(elThr.__w > 1)) {
        elThr.__w = elThr.offsetWidth || 1;
        elThr.__h = elThr.offsetHeight || 1;
      }
      project(xStart - 0.12, hThr, zMax - 0.06);
      var lx, ly;
      if (thrOut) {
        lx = PJ[0] - elThr.__w - 8;
        ly = PJ[1] - elThr.__h / 2;
      } else {
        lx = W - elThr.__w - 2;
        ly = (host.__nskyTop || 0) + 8;
      }
      lx = Math.max(2, Math.min(W - elThr.__w - 2, lx));
      ly = Math.max(2, Math.min(H - elThr.__h - 2, ly));
      lx = Math.round(lx * 2) / 2;
      ly = Math.round(ly * 2) / 2;
      if (lx !== lastThrX || ly !== lastThrY) {
        lastThrX = lx;
        lastThrY = ly;
        elThr.style.transform = 'translate(' + lx + 'px,' + ly + 'px)';
      }
      // date ticks under the front edge; drop a tick that would collide with a more important one (accent first)
      var prevR = Infinity,
        firstT = true;
      for (var i = ticks.length - 1; i >= 0; i--) {
        var T = ticks[i];
        if (T.el.hidden) continue;
        if (!(T.w > 1)) T.w = T.el.offsetWidth || 1;
        var x =
          xStart + 2 * X * clamp01((T.t - model.start) / (model.days * DAY));
        project(x, 0, zMax + 0.08);
        var tx = Math.max(T.w / 2 + 2, Math.min(W - T.w / 2 - 2, PJ[0])),
          ty = PJ[1] + 6;
        var left = tx - T.w / 2,
          right = tx + T.w / 2;
        var ok = firstT || right + 14 < prevR;
        firstT = false;
        if (ok) prevR = left;
        if (ok !== T.on) {
          T.on = ok;
          T.el.classList.toggle('is-off', !ok);
        }
        tx = Math.round(tx * 2) / 2;
        ty = Math.round(ty * 2) / 2;
        if (tx !== T.x || ty !== T.y) {
          T.x = tx;
          T.y = ty;
          T.el.style.transform =
            'translate(' + tx + 'px,' + ty + 'px) translateX(-50%)';
        }
      }
      // hover (picked against this frame's camera) + tooltip
      if (px >= 0) pick(px, py, true);
      if (hover) {
        if (tipFor !== hover.id) {
          tipFor = hover.id;
          var html;
          try {
            html = opts.tip ? String(opts.tip(hover.id) || '') : '';
          } catch {
            html = '';
          }
          elTip.innerHTML = html;
          tipW = elTip.offsetWidth;
          tipH = elTip.offsetHeight;
          elTip.classList.add('is-on');
        }
        project(hover.x, hover.h * hover.g, hover.z);
        var ax = PJ[0],
          ay = PJ[1],
          bx,
          by;
        if (ay - tipH - 18 >= 4) {
          bx = ax - tipW / 2;
          by = ay - tipH - 18;
        } else {
          by = ay - 10;
          bx = ax + tipW + 26 <= W ? ax + 18 : ax - tipW - 18;
        }
        bx = Math.max(6, Math.min(W - tipW - 6, bx));
        by = Math.max(4, Math.min(H - tipH - 4, by));
        bx = Math.round(bx);
        by = Math.round(by);
        if (bx !== lastTipX || by !== lastTipY) {
          lastTipX = bx;
          lastTipY = by;
          elTip.style.transform = 'translate(' + bx + 'px,' + by + 'px)';
        }
      } else if (tipFor) {
        tipFor = null;
        elTip.classList.remove('is-on');
      }
    }

    /* picking: each column projects to a vertical strip; the nearest strip under the pointer wins */
    function pick(x, y, setHover) {
      var best = null,
        bestW = Infinity;
      for (var i = 0; i < n; i++) {
        var c = cols[i];
        if (c.g < 0.3) continue;
        project(c.x, 0, c.z);
        var bx = PJ[0],
          by = PJ[1],
          bw = PJ[2];
        project(c.x, c.h * c.g, c.z);
        var tx = PJ[0],
          ty = PJ[1];
        var half =
          Math.max(c.beacon ? 9 : 6, ((c.w / 2) * PR[0] * W) / 2 / bw) + 3;
        var top = Math.min(ty, by) - (c.beacon ? 10 : 4),
          bot = Math.max(ty, by) + 4;
        if (y < top || y > bot) continue;
        var u = (y - by) / (ty - by || 1),
          cx = bx + (tx - bx) * clamp01(u);
        if (Math.abs(x - cx) > half) continue;
        if (bw < bestW) {
          bestW = bw;
          best = c;
        }
      }
      if (setHover && best !== hover) {
        hover = best;
        host.style.cursor = best ? 'pointer' : '';
      }
      return best;
    }

    /* ---------------- loop */
    function frame(ts) {
      raf = 0;
      if (!alive || lost) return;
      if (!t0) {
        t0 = ts;
        tLast = ts;
      }
      tNow = ts - t0;
      if (introStart < 0) introStart = tNow;
      var dt = Math.min(64, ts - tLast);
      tLast = ts;
      step(tNow, dt);
      try {
        draw(tNow);
      } catch {
        /* keep the page alive */
      }
      if (!still && vis && alive) raf = requestAnimationFrame(frame);
    }
    function kick() {
      if (!raf && alive && !lost && (vis || still))
        raf = requestAnimationFrame(frame);
    }

    function size() {
      var r = host.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      var w = Math.round(W * dpr),
        h = Math.round(H * dpr);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      sig = ''; // relayout (aspect-dependent spans)
      if (model) data(model);
    }
    size();

    var ro =
      'ResizeObserver' in window
        ? new ResizeObserver(function () {
            if (alive) {
              size();
              kick();
            }
          })
        : null;
    if (ro) ro.observe(host);
    var io =
      'IntersectionObserver' in window
        ? new IntersectionObserver(function (es) {
            vis = es[es.length - 1].isIntersecting;
            if (vis) kick();
          })
        : null;
    if (io) io.observe(host);

    function local(e) {
      var r = host.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top, r.width, r.height];
    }
    function onMove(e) {
      var l = local(e);
      px = l[0];
      py = l[1];
      if (e.pointerType !== 'touch') {
        tmx = l[0] / l[2] - 0.5;
        tmy = l[1] / l[3] - 0.5;
      }
      if (still) {
        pick(px, py, true);
        kick();
      }
    }
    function onLeave() {
      px = -1;
      py = -1;
      tmx = 0;
      tmy = 0;
      if (hover) {
        hover = null;
        host.style.cursor = '';
      }
      kick();
    }
    function onClick(e) {
      var l = local(e),
        c =
          pick(l[0], l[1], false) || (e.pointerType !== 'touch' ? hover : null);
      if (c && opts.pick) {
        try {
          opts.pick(c.id);
        } catch {
          /* caller */
        }
      }
    }
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    host.addEventListener('click', onClick);

    function onLost(e) {
      e.preventDefault();
      lost = true;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }
    function onRestored() {
      if (!alive) return;
      try {
        P = {};
        buf = {};
        init();
        lost = false;
        kick();
      } catch {
        if (opts.fail) {
          try {
            opts.fail();
          } catch {
            /* caller */
          }
        }
      }
    }
    cv.addEventListener('webglcontextlost', onLost, false);
    cv.addEventListener('webglcontextrestored', onRestored, false);

    function destroy() {
      if (!alive) return;
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('click', onClick);
      cv.removeEventListener('webglcontextlost', onLost, false);
      cv.removeEventListener('webglcontextrestored', onRestored, false);
      try {
        var ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      } catch {
        /* ignore */
      }
      if (cv.parentNode) cv.parentNode.removeChild(cv);
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      host.classList.remove('nsky-host');
      host.style.cursor = '';
    }

    kick();
    return { data: data, destroy: destroy };
  }

  window.NotaSkyline3D = { mount: mount };
})();
