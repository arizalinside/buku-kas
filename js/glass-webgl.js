/* ============================================================
   Liquid Glass WebGL (ide dari archisvaze/liquid-glass, MIT).
   ------------------------------------------------------------
   Kaca dirender dengan shader: refraksi sinar melalui bezel
   melengkung (hukum Snell), blur sampling, sorot specular,
   shadow dalam, dan tint. Tanpa Three.js.

   Cara kerja di aplikasi ini: dua canvas WebGL penuh layar.
   Kanvas belakang menggambar wallpaper + scrim + panel konten
   (kartu, panel besar, tombol). Kanvas depan (transparan di luar
   panel) menggambar kaca chrome: sidebar, jam, kontrol, panel
   pengaturan, dan tab bar, supaya tidak tertutup kartu saat
   digulir. Semua memakai shader dan nilai slider yang sama.
   Elemen DOM-nya dibuat transparan sehingga kaca di kanvas
   terlihat di bawah teks.

   Bila WebGL tidak tersedia atau Reduce Transparency aktif,
   kanvas tidak dipakai dan CSS kaca biasa tetap berlaku.
   ============================================================ */
(function () {
  'use strict';

  var App = (window.App = window.App || {});

  var MAX_PANES = 32;
  var SMALL_PANES = '.btn:not(.btn-primary):not(.btn-danger), .big-btn:not(.primary), .chip:not(.active), .text-btn, .seg';
  var BIG_PANES = '.card, .today, .auth-box, .segmented';
  // Kaca chrome (sidebar, jam, kontrol, panel, tab bar) digambar di kanvas
  // depan di atas konten supaya tidak tertutup kartu saat digulir.
  // Saat header sedang digulir, jam dan tombol kontrol melebur ke blur
  // header (kacanya dilepas) supaya tidak tampak sebagai kaca terpisah.
  var CHROME_PANES = '.glass-panel, .sidebar, .tabbar, .clock, .glass-toggle';
  var CHROME_PANES_SCROLLED = '.glass-panel, .sidebar, .tabbar';
  var BACKGROUNDS = [
    { id: 'puncak-bogor', label: 'Puncak Bogor', url: 'assets/glass/bg-puncak-bogor.jpg' },
    { id: 'puncak-pangalengan', label: 'Puncak Pangalengan', url: 'assets/glass/bg-puncak-pangalengan.jpg' },
    { id: 'puncak-ciwidey', label: 'Puncak Ciwidey', url: 'assets/glass/bg-puncak-ciwidey.jpg' },
    { id: 'kebun-teh', label: 'Kebun Teh', url: 'assets/glass/bg-kebun-teh.jpg' }
  ];
  // Latar lama yang tersimpan di perangkat dipetakan ke preset baru.
  var OLD_BACKGROUNDS = {
    'assets/glass/wallpaper.jpg': 'assets/glass/bg-puncak-bogor.jpg',
    'assets/glass/bg-1018.jpg': 'assets/glass/bg-puncak-pangalengan.jpg',
    'assets/glass/bg-1039.jpg': 'assets/glass/bg-puncak-ciwidey.jpg',
    'assets/glass/bg-1044.jpg': 'assets/glass/bg-kebun-teh.jpg'
  };
  var DEFAULT_BG = BACKGROUNDS[0].url;
  var BG_KEY = 'kasbuku.glass.bg.v1';
  var currentBg = DEFAULT_BG;

  // Nilai default persis seperti demo archisvaze/liquid-glass.
  var DEFAULTS = {
    thickness: 50,
    bezel: 60,
    ior: 3.0,
    blur: 1.5,
    specular: 0.55,
    tint: 0.08,
    transparency: 0,
    shadow: 0.5,
    dim: false
  };
  var LOOK = {};
  // v2: kunci penyimpanan nilai kontrol; nilai lama v1 diabaikan supaya
  // semua perangkat mulai dari default yang sama dengan demo repo.
  var LOOK_KEY = 'kasbuku.glass.v2';
  var dirty = false;
  var toggleBtn = null;
  var panelEl = null;
  var cssProps = [];

  function setCssVar(name, value) {
    document.documentElement.style.setProperty(name, value);
    if (cssProps.indexOf(name) === -1) cssProps.push(name);
  }

  function clearCssVars() {
    cssProps.forEach(function (n) {
      document.documentElement.style.removeProperty(n);
    });
    cssProps = [];
  }

  // Menerapkan nilai kontrol ke semua permukaan kaca CSS (sidebar, tab bar,
  // topbar, modal, tombol, input): blur, tint, kekuatan rim (specular/IOR/
  // ketebalan/bezel), dan bayangan.
  function syncCssFromLook() {
    var dark = (document.documentElement.getAttribute('data-theme') || 'light') === 'dark';
    var t = Math.max(0, Math.min(1, LOOK.tint));
    var tr = Math.max(0, Math.min(1, LOOK.transparency || 0));

    function tinted(rgb, a) {
      var baseAlpha = (1 - t) * a + t;
      var alpha = baseAlpha * (1 - tr);
      if (alpha < 0.001) return 'rgba(' + rgb.join(',') + ',0)';
      var c = rgb.map(function (ch) {
        return Math.round(((1 - t) * a * ch + t * 255) / baseAlpha);
      });
      return 'rgba(' + c.join(',') + ',' + Math.round(alpha * 1000) / 1000 + ')';
    }

    var W = [255, 255, 255];
    var fills;
    if (!dark) {
      fills = {
        '--glass-bg': tinted(W, 0.62),
        '--glass-float': tinted(W, 0.58),
        '--glass-strong': tinted(W, 0.62),
        '--glass-control': tinted(W, 0.62),
        '--glass-control-hover': tinted(W, 0.7),
        '--glass-control-strong': tinted(W, 0.78),
        '--glass-soft': tinted(W, 0.06),
        '--glass-sheet-half': tinted(W, 0.55),
        '--glass-sheet-full': tinted(W, 0.78)
      };
    } else {
      fills = {
        '--glass-bg': tinted([26, 28, 32], 0.84),
        '--glass-float': tinted([26, 28, 32], 0.82),
        '--glass-strong': tinted([28, 30, 34], 0.86),
        '--glass-control': tinted(W, 0.04),
        '--glass-control-hover': tinted(W, 0.07),
        '--glass-control-strong': tinted(W, 0.12),
        '--glass-soft': tinted(W, 0.05),
        '--glass-sheet-half': tinted([30, 32, 36], 0.84),
        '--glass-sheet-full': tinted([26, 28, 32], 0.92)
      };
    }
    Object.keys(fills).forEach(function (k) { setCssVar(k, fills[k]); });

    setCssVar('--lg-blur', Math.max(0, LOOK.blur) + 'px');

    var spec = Math.max(0, LOOK.specular) / 0.55;
    var rimBoost = 0.7 + (LOOK.ior - 1) * 0.12 + LOOK.thickness * 0.001;
    var a = Math.max(0, Math.min(2, spec * rimBoost));
    var spread = Math.max(1, 2 + LOOK.bezel / 15);
    var glow = Math.max(1, LOOK.bezel / 7.5);
    var spreadSm = Math.max(1, spread / 2);
    var glowSm = Math.max(1, glow / 1.6);
    var sh = Math.max(0, Math.min(1, LOOK.shadow / 0.5));

    function al(base) {
      return Math.max(0, Math.min(1, base * a)).toFixed(3);
    }

    if (!dark) {
      setCssVar('--glass-rim-line',
        'inset ' + spread + 'px ' + spread + 'px 0px -' + spread + 'px rgba(255,255,255,' + al(0.7) + '), inset 0 0 ' + glow + 'px 1px rgba(255,255,255,' + al(0.7) + ')');
      setCssVar('--glass-rim-line-sm',
        'inset ' + spreadSm + 'px ' + spreadSm + 'px 0px -' + spreadSm + 'px rgba(255,255,255,' + al(0.75) + '), inset 0 0 ' + glowSm + 'px 0.5px rgba(255,255,255,' + al(0.65) + ')');
      setCssVar('--glass-shadow',
        '0 ' + Math.round(12 + (spread - 6)) + 'px ' + Math.round(30 + glow) + 'px -14px rgba(15,30,60,' + (0.34 * sh).toFixed(3) + ')');
    } else {
      setCssVar('--glass-rim-line',
        'inset ' + spread + 'px ' + spread + 'px 0px -' + spread + 'px rgba(255,255,255,' + al(0.34) + '), inset 0 0 ' + glow + 'px 1px rgba(255,255,255,' + al(0.2) + ')');
      setCssVar('--glass-rim-line-sm',
        'inset ' + spreadSm + 'px ' + spreadSm + 'px 0px -' + spreadSm + 'px rgba(255,255,255,' + al(0.36) + '), inset 0 0 ' + glowSm + 'px 0.5px rgba(255,255,255,' + al(0.22) + ')');
      setCssVar('--glass-shadow',
        '0 0 0 0.5px rgba(0,0,0,' + (0.35 * sh).toFixed(3) + '), 0 ' + Math.round(16 + (spread - 6)) + 'px ' + Math.round(40 + glow) + 'px -20px rgba(0,0,0,' + (0.65 * sh).toFixed(3) + ')');
    }
  }

  // Rentang tiap slider diambil dari webgl.html di repo itu.
  var SPEC = [
    { group: 'Pembiasan', key: 'thickness', label: 'Ketebalan', min: 10, max: 200, step: 1, fmt: function (v) { return String(Math.round(v)); } },
    { key: 'bezel', label: 'Bezel', min: 2, max: 60, step: 1, fmt: function (v) { return String(Math.round(v)); } },
    { key: 'ior', label: 'IOR', min: 1, max: 3, step: 0.05, fmt: function (v) { return Number(v).toFixed(2); } },
    { group: 'Tampilan', key: 'blur', label: 'Blur', min: 0, max: 40, step: 0.5, fmt: function (v) { return Number(v).toFixed(1); } },
    { key: 'specular', label: 'Specular', min: 0, max: 1, step: 0.05, fmt: function (v) { return Number(v).toFixed(2); } },
    { key: 'transparency', label: 'Transparansi', min: 0, max: 100, step: 1, fmt: function (v) { return Math.round(v * 100) + '%'; } },
    { key: 'tint', label: 'Tint', min: 0, max: 40, step: 1, fmt: function (v) { return Math.round(v * 100) + '%'; } },
    { key: 'shadow', label: 'Bayangan', min: 0, max: 1, step: 0.05, fmt: function (v) { return Number(v).toFixed(2); } }
  ];

  function cloneDefaults() {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = DEFAULTS[k]; });
    return out;
  }

  function loadLook() {
    LOOK = cloneDefaults();
    try {
      var raw = localStorage.getItem(LOOK_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      SPEC.forEach(function (sp) {
        var v = Number(saved[sp.key]);
        if (!isFinite(v)) return;
        if (sp.key === 'tint' || sp.key === 'transparency') {
          var max = sp.key === 'tint' ? 0.4 : 1;
          if (v >= 0 && v <= max) LOOK[sp.key] = v;
        } else if (v >= sp.min && v <= sp.max) {
          LOOK[sp.key] = v;
        }
      });
      if (typeof saved.dim === 'boolean') LOOK.dim = saved.dim;
    } catch (e) {
      /* penyimpanan diblokir: pakai default */
    }
  }

  function saveLook() {
    try {
      localStorage.setItem(LOOK_KEY, JSON.stringify(LOOK));
    } catch (e) {
      /* penyimpanan diblokir */
    }
  }
  loadLook();

  var back = null;
  var front = null;
  var bgAspect = 1.5;
  var bgImg = null;
  var bgSeq = 0;

  // Teks adaptif: tiap wadah kaca diberi data-tone light/dark sesuai
  // perkiraan terang-gelap kaca di belakang teksnya.
  var TONE_ROOTS = '.card, .today, .auth-box, .sidebar, .tabbar, .glass-panel, .clock, .glass-toggle, .topbar-heading';
  var TONE_THRESHOLD = 0.177;
  var lastToneKey = '';
  var tonesDirty = false;
  var viewObserver = null;
  var sampleCanvas = null;
  var sampleCtx = null;
  var sampleKey = '';
  var sampleData = null;
  var sampleW = 0;
  var sampleH = 0;
  var ready = false;
  var running = false;
  var lastSig = '';
  var lastTheme = null;
  var scrim = [1, 1, 1, 0.62];
  var reduceQuery = null;

  var VERT = [
    'attribute vec2 aPos;',
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = aPos * 0.5 + 0.5;',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform vec2 uRes;',
    'uniform sampler2D uBg;',
    'uniform float uBgAspect;',
    'uniform vec4 uScrim;',
    'uniform int uCount;',
    'uniform vec4 uPanes[' + MAX_PANES + '];',
    'uniform float uRadii[' + MAX_PANES + '];',
    'uniform float uBezel;',
    'uniform float uThickness;',
    'uniform float uIOR;',
    'uniform float uBlur;',
    'uniform float uLodBias;',
    'uniform float uSpecular;',
    'uniform float uTint;',
    'uniform float uShadow;',
    'uniform float uFront;',
    'uniform float uTransparency;',
    'uniform float uDark;',

    'float sdRound(vec2 p, vec2 h, float r) {',
    '  vec2 q = abs(p) - h + r;',
    '  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;',
    '}',

    'float surfaceHeight(float t) {',
    '  float s = 1.0 - t;',
    '  return pow(1.0 - s * s * s * s, 0.25);',
    '}',

    'vec3 sampleBgLod(vec2 uv, float bias) {',
    '  float screenAspect = uRes.x / uRes.y;',
    '  if (uBgAspect > screenAspect) {',
    '    float s = screenAspect / uBgAspect;',
    '    uv.x = uv.x * s + (1.0 - s) * 0.5;',
    '  } else {',
    '    float s = uBgAspect / screenAspect;',
    '    uv.y = uv.y * s + (1.0 - s) * 0.5;',
    '  }',
    '  vec2 suv = clamp(uv, 0.0, 1.0);',
    '  return texture2D(uBg, suv, bias).rgb;',
    '}',
    // Wallpaper + scrim. Sama dengan yang dilakukan body::before/::after di CSS.
    'vec3 sampleSceneLod(vec2 uv, float bias) {',
    '  return mix(sampleBgLod(uv, bias), uScrim.rgb, uScrim.a);',
    '}',
    'vec3 sampleScene(vec2 uv) {',
    '  return sampleSceneLod(uv, 0.0);',
    '}',

    // Blur frosted: ambil dari mipmap (prefilter) pada level sesuai radius,
    // lalu ratakan dengan 8 sampel kecil di sekelilingnya. Hasilnya halus
    // tanpa bayangan ganda seperti blur beberapa titik biasa.
    'vec3 sampleBlur(vec2 uv, float radius, float lod) {',
    '  if (radius < 0.35) return sampleScene(uv);',
    '  vec2 px = 1.0 / uRes;',
    '  float r = radius * 0.65;',
    '  vec3 sum = sampleSceneLod(uv, lod) * 2.0;',
    '  sum += sampleSceneLod(uv + vec2( 1.0,  0.0) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2(-1.0,  0.0) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2( 0.0,  1.0) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2( 0.0, -1.0) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2( 0.7,  0.7) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2(-0.7,  0.7) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2( 0.7, -0.7) * r * px, lod);',
    '  sum += sampleSceneLod(uv + vec2(-0.7, -0.7) * r * px, lod);',
    '  return sum / 10.0;',
    '}',

    'void main() {',
    // sp: koordinat CSS px dari kiri-atas layar.
    '  vec2 sp = vec2(vUv.x, 1.0 - vUv.y) * uRes;',
    '  vec2 uv0 = sp / uRes;',
    '  vec3 base = sampleScene(uv0);',
    '  vec3 col = base;',
    '  float shadow = 0.0;',
    '  float paneAlpha = 0.0;',
    '  bool hit = false;',

    '  for (int i = 0; i < ' + MAX_PANES + '; i++) {',
    '    if (i >= uCount) break;',
    '    vec4 pane = uPanes[i];',
    '    if (pane.z < 1.0 || pane.w < 1.0) continue;',
    '    vec2 center = pane.xy + pane.zw * 0.5;',
    '    vec2 halfSize = pane.zw * 0.5;',
    '    float rad = uRadii[i];',
    '    vec2 p = sp - center;',
    '    float sd = sdRound(p, halfSize, rad);',

    '    if (sd <= 0.0) {',
    '      float distFromEdge = -sd;',
    '      float bezel = min(uBezel, min(rad, min(halfSize.x, halfSize.y)) - 1.0);',
    '      bezel = max(bezel, 1.0);',
    '      float t = clamp(distFromEdge / bezel, 0.0, 1.0);',
    '      float h = surfaceHeight(t);',
    '      float dt = 0.001;',
    '      float h2 = surfaceHeight(min(t + dt, 1.0));',
    '      float dh = (h2 - h) / dt;',
    // Refraksi Snell lewat kemiringan bezel.
    '      float slopeAngle = atan(dh * (uThickness / bezel));',
    '      float sinR = clamp(sin(slopeAngle) / uIOR, -1.0, 1.0);',
    '      float thetaR = asin(sinR);',
    '      float displacement = h * uThickness * (tan(slopeAngle) - tan(thetaR));',
    '      vec2 grad;',
    '      float eps = 0.5;',
    '      grad.x = sdRound(p + vec2(eps, 0.0), halfSize, rad) - sd;',
    '      grad.y = sdRound(p + vec2(0.0, eps), halfSize, rad) - sd;',
    '      grad = normalize(grad + vec2(1e-5));',
    '      vec2 offset = -grad * displacement / uRes;',
    '      vec3 c = sampleBlur(uv0 + offset, uBlur, uLodBias);',
    // Tema gelap: kaca asap gelap di atas foto yang diredupkan, supaya teks
    // putih tetap terbaca tanpa menghilangkan refraksi fotonya.
    '      if (uDark > 0.5) {',
    '        c = mix(c, vec3(0.045, 0.05, 0.065), 0.72);',
    '      }',
    // Sorot cahaya di tepi kaca menuju arah kiri-atas.
    '      vec2 lightDir = normalize(vec2(0.5, -0.7));',
    '      float rimDot = abs(dot(grad, lightDir));',
    '      float rimFall = 1.0 - smoothstep(0.0, bezel * 0.4, distFromEdge);',
    '      float spec = pow(rimDot * rimFall, 1.5);',
    '      c += vec3(spec * uSpecular);',
    // Shadow tipis di sisi dalam tepi.
    '      float innerShadow = 1.0 - smoothstep(0.0, bezel * 0.6, distFromEdge);',
    '      c *= mix(1.0, 0.7, innerShadow * 0.3);',
    '      float innerRim = smoothstep(0.0, 2.0, distFromEdge) * (1.0 - smoothstep(2.0, 5.0, distFromEdge));',
    '      c += vec3(innerRim * 0.15 * uSpecular);',
    // Tint paling akhir, persis seperti webgl.html repo: selalu menambah
    // putih di atas hasil kaca.
    '      c = mix(c, vec3(1.0), uTint);',
    '      paneAlpha = smoothstep(0.0, 1.5, distFromEdge) * (1.0 - uTransparency);',
    '      col = (uFront > 0.5) ? c : mix(base, c, paneAlpha);',
    '      hit = true;',
    '      break;',
    '    } else {',
    // Bayangan luar lembut di sekitar panel.
    '      float f = exp(-sd * sd / 800.0);',
    '      shadow = max(shadow, f);',
    '    }',
    '  }',

    // Kanvas depan: hanya pane kaca yang digambar, sisanya transparan,
    // supaya kaca chrome bisa berada di atas kartu tanpa menutup layar.
    '  if (uFront > 0.5) {',
    '    if (hit) {',
    '      gl_FragColor = vec4(col * paneAlpha, paneAlpha);',
    '    } else {',
    '      gl_FragColor = vec4(0.0, 0.0, 0.0, shadow * uShadow * 0.45 * (1.0 - uTransparency));',
    '    }',
    '    return;',
    '  }',
    '  if (!hit) {',
    '    col = base * (1.0 - shadow * uShadow * 0.45 * (1.0 - uTransparency));',
    '  }',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function parseRGBA(str) {
    var m = String(str || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return [1, 1, 1, 0.62];
    var p = m[1].split(',').map(function (v) {
      return parseFloat(v);
    });
    return [
      (p[0] || 0) / 255,
      (p[1] || 0) / 255,
      (p[2] || 0) / 255,
      p.length > 3 ? p[3] : 1
    ];
  }

  function compile(g, type, src) {
    var sh = g.createShader(type);
    g.shaderSource(sh, src);
    g.compileShader(sh);
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) {
      console.warn('Glass WebGL: shader gagal', g.getShaderInfoLog(sh));
      g.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function buildProgram(g) {
    var vs = compile(g, g.VERTEX_SHADER, VERT);
    var fs = compile(g, g.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    var prog = g.createProgram();
    g.attachShader(prog, vs);
    g.attachShader(prog, fs);
    g.bindAttribLocation(prog, 0, 'aPos');
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) {
      console.warn('Glass WebGL: link gagal', g.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }

  function createState(canvasEl, opts, isFront) {
    var g = canvasEl.getContext('webgl', opts) || canvasEl.getContext('experimental-webgl', opts);
    if (!g) return null;
    var prog = buildProgram(g);
    if (!prog) return null;
    g.useProgram(prog);

    var u = {};
    [
      'uRes', 'uBg', 'uBgAspect', 'uScrim', 'uCount', 'uPanes', 'uRadii',
      'uBezel', 'uThickness', 'uIOR', 'uBlur', 'uLodBias', 'uSpecular', 'uTint', 'uShadow',
      'uFront', 'uTransparency', 'uDark'
    ].forEach(function (name) {
      u[name] = g.getUniformLocation(prog, name);
    });

    var buf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(
      g.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      g.STATIC_DRAW
    );

    return {
      canvas: canvasEl,
      gl: g,
      program: prog,
      buffer: buf,
      texture: null,
      uniforms: u,
      front: !!isFront
    };
  }

  function setCssWallpaper(url) {
    var u = String(url);
    // Jalur relatif harus jadi URL absolut: variabel CSS dipakai dari
    // css/styles.css, jadi url() relatif akan mengarah ke folder css/.
    if (!/^(data:|blob:|https?:|file:|\/)/i.test(u)) {
      try {
        u = new URL(u, document.baseURI).href;
      } catch (e) {
        /* biarkan apa adanya */
      }
    }
    document.documentElement.style.setProperty('--wallpaper', 'url("' + u.replace(/"/g, '\\"') + '")');
  }

  function setMsg(text) {
    var el = document.getElementById('glass-bg-msg');
    if (el) el.textContent = text || '';
  }

  function markActiveThumb(url) {
    var thumbs = document.querySelectorAll('.glass-bg-thumb');
    for (var i = 0; i < thumbs.length; i++) {
      var on = thumbs[i].getAttribute('data-bg') === url;
      thumbs[i].classList.toggle('active', on);
      thumbs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  // Tekstur latar disimpan di kanvas power-of-two supaya bisa punya mipmap.
  // Mipmap inilah yang membuat blur besar tetap halus (frosted), bukan
  // bayangan ganda dari beberapa sampel saja.
  var TEX_W = 2048;
  var TEX_H = 1024;
  var potCanvas = null;

  function uploadTexture(st, img) {
    var g = st.gl;
    if (!potCanvas) {
      potCanvas = document.createElement('canvas');
      potCanvas.width = TEX_W;
      potCanvas.height = TEX_H;
    }
    var ctx = potCanvas.getContext('2d');
    ctx.clearRect(0, 0, TEX_W, TEX_H);
    ctx.drawImage(img, 0, 0, TEX_W, TEX_H);

    if (!st.texture) st.texture = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, st.texture);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, potCanvas);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  }

  function loadImageTexture(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          bgAspect = img.naturalWidth / img.naturalHeight || 1.5;
          bgImg = img;
          sampleKey = '';
          sampleData = null;
          if (back) uploadTexture(back, img);
          if (front) uploadTexture(front, img);
          resolve(!!(back && back.texture));
        } catch (err) {
          resolve(false);
        }
      };
      img.onerror = function () { resolve(false); };
      img.src = url;
    });
  }

  function applyBackground(url, opts) {
    opts = opts || {};
    return loadImageTexture(url).then(function (ok) {
      if (!ok) {
        if (!opts.initial) {
          setMsg('Gambar gagal dimuat. Untuk URL luar, server gambar harus mengizinkan CORS.');
        }
        return false;
      }
      currentBg = url;
      bgSeq += 1;
      setCssWallpaper(url);
      markActiveThumb(url);
      dirty = true;
      if (!opts.initial) {
        try {
          localStorage.setItem(BG_KEY, url);
          setMsg('');
        } catch (e) {
          setMsg('Gambar dipakai, tapi terlalu besar untuk disimpan.');
        }
      }
      return true;
    });
  }

  function storedBackground() {
    try {
      var v = localStorage.getItem(BG_KEY);
      if (v) {
        if (OLD_BACKGROUNDS[v]) {
          v = OLD_BACKGROUNDS[v];
          localStorage.setItem(BG_KEY, v);
        }
        return v;
      }
    } catch (e) {
      /* diabaikan */
    }
    return DEFAULT_BG;
  }

  var markedPanes = [];

  function setMarked(list) {
    for (var i = 0; i < markedPanes.length; i++) {
      if (list.indexOf(markedPanes[i]) === -1) markedPanes[i].classList.remove('gl-pane');
    }
    for (var j = 0; j < list.length; j++) list[j].classList.add('gl-pane');
    markedPanes = list;
  }

  function collectFrom(selectors) {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var chosen = [];
    var panes = [];
    var radii = [];

    function addPanes(selector) {
      var nodes = document.querySelectorAll(selector);
      for (var i = 0; i < nodes.length && radii.length < MAX_PANES; i++) {
        var el = nodes[i];
        // Tombol di dalam modal/menu/panel kontrol tetap memakai kaca CSS.
        // Panel kontrol itu sendiri tetap boleh jadi pane.
        var anc = el.closest ? el.closest('.modal, .add-menu, .glass-panel') : null;
        if (anc && anc !== el) continue;
        var cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (parseFloat(cs.opacity) < 0.05) continue;
        var r = el.getBoundingClientRect();
        if (r.width < 12 || r.height < 12) continue;
        if (r.right < -2 || r.bottom < -2 || r.left > vw + 2 || r.top > vh + 2) continue;
        var rad = parseFloat(cs.borderTopLeftRadius) || 0;
        panes.push(r.left, r.top, r.width, r.height);
        radii.push(Math.min(rad, r.width / 2, r.height / 2));
        chosen.push(el);
      }
    }

    selectors.forEach(addPanes);

    while (radii.length < MAX_PANES) {
      panes.push(0, 0, 0, 0);
      radii.push(0);
    }
    return { panes: panes, radii: radii, count: Math.min(radii.length, MAX_PANES), chosen: chosen };
  }

  function emptySet() {
    var panes = [];
    var radii = [];
    for (var i = 0; i < MAX_PANES; i++) {
      panes.push(0, 0, 0, 0);
      radii.push(0);
    }
    return { panes: panes, radii: radii, count: 0, chosen: [] };
  }

  function collectPanes() {
    // Tombol kecil lebih dulu supaya menang atas kartu induknya.
    var b = collectFrom([SMALL_PANES, BIG_PANES]);
    var scrolled = !!document.querySelector('.topbar.is-scrolled');
    var f = front ? collectFrom([scrolled ? CHROME_PANES_SCROLLED : CHROME_PANES]) : emptySet();
    setMarked(b.chosen.concat(f.chosen));
    return { back: b, front: f };
  }

  function countReal(panes) {
    var n = 0;
    for (var i = 0; i < panes.length; i += 4) {
      if (panes[i + 2] > 0) n++;
    }
    return n;
  }

  function draw(st, data) {
    // Koordinat pane dihitung relatif terhadap kotak kanvas itu sendiri, bukan
    // window.innerWidth, supaya kaca selalu tepat di atas elemennya walau ada
    // scrollbar klasik atau lebar viewport yang berbeda dari innerWidth.
    var cr = st.canvas.getBoundingClientRect();
    var vw = cr.width || window.innerWidth;
    var vh = cr.height || window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.max(1, Math.round(vw * dpr));
    var ch = Math.max(1, Math.round(vh * dpr));
    var g = st.gl;
    var u = st.uniforms;

    if (st.canvas.width !== cw || st.canvas.height !== ch) {
      st.canvas.width = cw;
      st.canvas.height = ch;
    }

    g.viewport(0, 0, cw, ch);
    g.useProgram(st.program);
    if (st.front) {
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
    }

    g.uniform2f(u.uRes, vw, vh);
    g.uniform1f(u.uBgAspect, bgAspect);
    g.uniform4f(u.uScrim, scrim[0], scrim[1], scrim[2], scrim[3]);
    var panes = new Float32Array(data.panes);
    for (var i = 0; i < panes.length; i += 4) {
      panes[i] -= cr.left;
      panes[i + 1] -= cr.top;
    }
    g.uniform1i(u.uCount, countReal(data.panes));
    g.uniform4fv(u.uPanes, panes);
    g.uniform1fv(u.uRadii, new Float32Array(data.radii));
    g.uniform1f(u.uBezel, LOOK.bezel);
    g.uniform1f(u.uThickness, LOOK.thickness);
    g.uniform1f(u.uIOR, LOOK.ior);
    g.uniform1f(u.uBlur, LOOK.blur);
    var blurPx = Math.max(0, LOOK.blur || 0);
    // 0 pada blur default (1.5), naik logaritmis sampai 3 level mip di blur 12.
    var lodBias = blurPx <= 1.5 ? 0 : Math.log(blurPx / 1.5) / Math.LN2;
    g.uniform1f(u.uLodBias, lodBias);
    g.uniform1f(u.uSpecular, LOOK.specular);
    g.uniform1f(u.uTint, LOOK.tint);
    g.uniform1f(u.uShadow, LOOK.shadow);
    g.uniform1f(u.uTransparency, LOOK.transparency || 0);
    g.uniform1f(u.uDark, (document.documentElement.getAttribute('data-theme') || 'light') === 'dark' ? 1.0 : 0.0);
    g.uniform1f(u.uFront, st.front ? 1.0 : 0.0);

    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, st.texture);
    g.uniform1i(u.uBg, 0);

    g.bindBuffer(g.ARRAY_BUFFER, st.buffer);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);

    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }

  function render(data) {
    draw(back, data.back);
    if (front) draw(front, data.front);
  }

  function mix3(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function relLum(c) {
    function lin(v) {
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  }

  // Siapkan gambar latar kecil (cover, sama seperti shader) untuk sampling.
  function ensureSample(vw, vh) {
    if (!bgImg) return false;
    var key = bgSeq + ':' + vw + 'x' + vh;
    if (key === sampleKey && sampleData) return true;
    sampleKey = key;
    sampleW = 96;
    sampleH = Math.max(8, Math.round(sampleW * vh / vw));
    if (!sampleCanvas) {
      sampleCanvas = document.createElement('canvas');
      sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    var iw = bgImg.naturalWidth;
    var ih = bgImg.naturalHeight;
    var srcAspect = iw / ih;
    var dstAspect = sampleW / sampleH;
    var sx = 0;
    var sy = 0;
    var sw = iw;
    var sh = ih;
    if (srcAspect > dstAspect) {
      sw = ih * dstAspect;
      sx = (iw - sw) / 2;
    } else {
      sh = iw / dstAspect;
      sy = (ih - sh) / 2;
    }
    try {
      sampleCtx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, sampleW, sampleH);
      sampleData = sampleCtx.getImageData(0, 0, sampleW, sampleH).data;
      return true;
    } catch (e) {
      sampleData = null;
      return false;
    }
  }

  function avgColor(x, y, w, h, vw, vh) {
    var x0 = Math.max(0, x);
    var y0 = Math.max(0, y);
    var x1 = Math.min(vw, x + w);
    var y1 = Math.min(vh, y + h);
    if (x1 <= x0 || y1 <= y0) return null;
    var n = 5;
    var r = 0;
    var g = 0;
    var b = 0;
    var cnt = 0;
    for (var j = 0; j < n; j++) {
      for (var i = 0; i < n; i++) {
        var px = x0 + ((i + 0.5) / n) * (x1 - x0);
        var py = y0 + ((j + 0.5) / n) * (y1 - y0);
        var sx = Math.min(sampleW - 1, Math.floor((px / vw) * sampleW));
        var sy = Math.min(sampleH - 1, Math.floor((py / vh) * sampleH));
        var k = (sy * sampleW + sx) * 4;
        r += sampleData[k];
        g += sampleData[k + 1];
        b += sampleData[k + 2];
        cnt++;
      }
    }
    return [r / cnt / 255, g / cnt / 255, b / cnt / 255];
  }

  function toneLum(sceneRGB) {
    var darkTheme = (document.documentElement.getAttribute('data-theme') || 'light') === 'dark';
    var scene = sceneRGB;
    if (darkTheme && LOOK.dim) scene = mix3(scene, [8 / 255, 10 / 255, 14 / 255], 0.4);
    var glass = scene;
    if (darkTheme) glass = mix3(glass, [0.045, 0.05, 0.065], 0.72);
    glass = mix3(glass, [1, 1, 1], Math.max(0, Math.min(1, LOOK.tint || 0)));
    var tr = Math.max(0, Math.min(1, LOOK.transparency || 0));
    if (tr > 0) glass = mix3(glass, scene, tr);
    return relLum(glass);
  }

  function updateTones() {
    if (!ready || !back) return;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    if (!ensureSample(vw, vh)) return;
    var nodes = document.querySelectorAll(TONE_ROOTS);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') {
        if (el.hasAttribute('data-tone')) el.removeAttribute('data-tone');
        continue;
      }
      var r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) {
        if (el.hasAttribute('data-tone')) el.removeAttribute('data-tone');
        continue;
      }
      // Posisi sampel dihitung dari posisi elemen di dokumen (bukan posisi
      // viewport), jadi hasilnya tetap sama saat halaman digulir dan warna
      // teks tidak berubah-ubah.
      var fixedChrome = !!(el.closest && el.closest('.topbar, .sidebar, .tabbar, .glass-panel'));
      var sy = fixedChrome ? r.top : (r.top + (window.scrollY || 0)) % vh;
      if (sy < 0) sy += vh;
      var x0 = Math.max(0, Math.min(vw - 8, r.left));
      var x1 = Math.max(x0 + 8, Math.min(vw, r.left + r.width));
      var y0 = Math.max(0, Math.min(vh - 8, sy));
      var y1 = Math.max(y0 + 8, Math.min(vh, sy + Math.min(r.height, vh)));
      var avg = avgColor(x0, y0, x1 - x0, y1 - y0, vw, vh);
      if (!avg) continue;
      var lum = toneLum(avg);
      var prev = el.getAttribute('data-tone');
      var tone;
      // Histeresis: hanya berpindah palet kalau jelas melewati ambang.
      if (prev === 'light' && lum < 0.13) tone = 'dark';
      else if (prev === 'dark' && lum > 0.24) tone = 'light';
      else tone = lum >= TONE_THRESHOLD ? 'light' : 'dark';
      if (prev !== tone) el.setAttribute('data-tone', tone);
    }
  }

  function clearTones() {
    lastToneKey = '';
    var nodes = document.querySelectorAll('[data-tone]');
    for (var i = 0; i < nodes.length; i++) nodes[i].removeAttribute('data-tone');
  }

  function toneKey() {
    return [
      document.documentElement.getAttribute('data-theme') || 'light',
      bgSeq,
      LOOK.tint || 0,
      LOOK.transparency || 0,
      LOOK.dim ? 1 : 0,
      window.innerWidth,
      window.innerHeight,
      (App.uiState && App.uiState.route) || ''
    ].join('|');
  }

  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!ready || !back) return;

    var theme = document.documentElement.getAttribute('data-theme') || 'light';
    if (theme !== lastTheme) {
      lastTheme = theme;
      scrim = parseRGBA(getComputedStyle(document.body, '::after').backgroundColor);
      if (panelEl) syncCssFromLook();
      dirty = true;
    }

    var data = collectPanes();
    var rect = back ? back.canvas.getBoundingClientRect() : null;
    var sig = [
      theme,
      window.innerWidth, window.innerHeight,
      rect ? [rect.left, rect.top, rect.width, rect.height].join(',') : '',
      scrim.join(','),
      data.back.panes.map(function (v) { return Math.round(v * 2) / 2; }).join(','),
      data.front.panes.map(function (v) { return Math.round(v * 2) / 2; }).join(',')
    ].join('|');

    if (!dirty && sig === lastSig) return;
    lastSig = sig;
    dirty = false;

    var tk = toneKey();
    if (tonesDirty || tk !== lastToneKey) {
      tonesDirty = false;
      lastToneKey = tk;
      updateTones();
    }

    render(data);
  }

  // Panel ditempatkan tepat di bawah tombol kontrol, tepi kanannya sejajar.
  function applyDim() {
    document.body.classList.toggle('dim-bg', !!LOOK.dim);
    scrim = parseRGBA(getComputedStyle(document.body, '::after').backgroundColor);
    dirty = true;
  }

  function positionPanel() {
    if (!panelEl || !toggleBtn) return;
    var r = toggleBtn.getBoundingClientRect();
    if (!r.width && !r.height) return;
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var top = Math.round(r.bottom + 8);
    var right = Math.max(8, Math.round(vw - r.right));
    var bottom = window.innerHeight - 16;
    var tabbar = document.getElementById('tabbar');
    if (tabbar) {
      var cs = getComputedStyle(tabbar);
      if (cs.display !== 'none') {
        var tr = tabbar.getBoundingClientRect();
        if (tr.height > 0) bottom = Math.min(bottom, tr.top - 10);
      }
    }
    panelEl.style.top = top + 'px';
    panelEl.style.right = right + 'px';
    panelEl.style.maxHeight = Math.max(180, bottom - top) + 'px';
  }

  function togglePanel(open) {
    if (!panelEl || !toggleBtn) return;
    var show = typeof open === 'boolean' ? open : panelEl.classList.contains('hidden');
    panelEl.classList.toggle('hidden', !show);
    toggleBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
    if (show) {
      positionPanel();
      dirty = true;
    }
  }

  function syncLabel(sp) {
    var out = document.getElementById('glass-val-' + sp.key);
    if (out) out.textContent = sp.fmt(LOOK[sp.key]);
  }

  function syncSliders() {
    SPEC.forEach(function (sp) {
      var el = document.getElementById('glass-' + sp.key);
      if (!el) return;
      var frac = sp.key === 'tint' || sp.key === 'transparency';
      el.value = String(frac ? LOOK[sp.key] * 100 : LOOK[sp.key]);
      syncLabel(sp);
    });
  }

  function buildControls() {
    if (toggleBtn) return;
    var host = document.querySelector('.topbar-right') || document.querySelector('.topbar-left') || document.querySelector('.topbar');
    if (!host) return;

    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'glass-toggle';
    toggleBtn.className = 'icon-btn glass-toggle';
    toggleBtn.setAttribute('aria-label', 'Atur kaca');
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.innerHTML =
      '<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>' +
      '<line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>' +
      '<line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>' +
      '<line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/>' +
      '<line x1="17" y1="16" x2="23" y2="16"/></svg>';
    host.appendChild(toggleBtn);

    panelEl = document.createElement('aside');
    panelEl.id = 'glass-panel';
    panelEl.className = 'glass-panel hidden';
    panelEl.setAttribute('aria-label', 'Pengaturan kaca');

    var html =
      '<div class="glass-panel-head"><strong>Liquid Glass</strong>' +
      '<button type="button" class="icon-btn" id="glass-panel-close" aria-label="Tutup">' +
      '<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div>' +
      '<div class="glass-panel-body">';
    var group = '';
    SPEC.forEach(function (sp) {
      if (sp.group && sp.group !== group) {
        group = sp.group;
        html += '<div class="glass-group-title">' + group + '</div>';
      }
      html +=
        '<label class="glass-row">' +
        '<span class="glass-row-head"><span>' + sp.label + '</span>' +
        '<output id="glass-val-' + sp.key + '"></output></span>' +
        '<input type="range" id="glass-' + sp.key + '" min="' + sp.min + '" max="' + sp.max +
        '" step="' + sp.step + '" />' +
        '</label>';
    });
    html +=
      '<div class="glass-group-title">Latar</div>' +
      '<label class="glass-check">' +
      '<input type="checkbox" id="glass-dim" />' +
      '<span>Pelapis gelap di latar</span>' +
      '</label>' +
      '<div class="glass-bg-grid" id="glass-bg-grid">' +
      BACKGROUNDS.map(function (b) {
        return '<button type="button" class="glass-bg-thumb" data-bg="' + b.url +
          '" aria-label="Latar ' + b.label + '" aria-pressed="false" title="' + b.label + '">' +
          '<img src="' + b.url + '" alt="" width="52" height="52" /></button>';
      }).join('') +
      '</div>' +
      '<div class="glass-bg-url">' +
      '<input type="text" id="glass-bg-url" class="input" placeholder="Tempel URL gambar" autocomplete="off" />' +
      '<button type="button" class="btn btn-ghost btn-sm" id="glass-bg-apply">Pakai</button>' +
      '</div>' +
      '<div class="glass-bg-row">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="glass-bg-upload">Unggah gambar</button>' +
      '<input type="file" id="glass-bg-file" accept="image/*" hidden />' +
      '</div>' +
      '<p class="glass-bg-msg" id="glass-bg-msg" role="status"></p>' +
      '</div><div class="glass-panel-foot">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="glass-reset">Kembalikan default</button>' +
      '</div>';
    panelEl.innerHTML = html;
    document.body.appendChild(panelEl);

    SPEC.forEach(function (sp) {
      var el = document.getElementById('glass-' + sp.key);
      el.addEventListener('input', function () {
        var raw = parseFloat(el.value);
        LOOK[sp.key] = sp.key === 'tint' || sp.key === 'transparency' ? raw / 100 : raw;
        syncLabel(sp);
        saveLook();
        syncCssFromLook();
        dirty = true;
      });
    });

    // Latar: preset, URL, atau unggah berkas gambar.
    var bgGrid = document.getElementById('glass-bg-grid');
    bgGrid.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('.glass-bg-thumb') : null;
      if (!t) return;
      applyBackground(t.getAttribute('data-bg'));
    });
    var bgUrlEl = document.getElementById('glass-bg-url');
    function applyUrlInput() {
      var u = String(bgUrlEl.value || '').trim();
      if (!u) {
        setMsg('Tempel URL gambar dulu.');
        return;
      }
      applyBackground(u);
    }
    document.getElementById('glass-bg-apply').addEventListener('click', applyUrlInput);
    bgUrlEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyUrlInput();
      }
    });
    var bgFile = document.getElementById('glass-bg-file');
    document.getElementById('glass-bg-upload').addEventListener('click', function () { bgFile.click(); });
    bgFile.addEventListener('change', function () {
      var file = bgFile.files && bgFile.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () { applyBackground(String(reader.result)); };
      reader.readAsDataURL(file);
    });
    markActiveThumb(currentBg);
    if (/^https?:/i.test(currentBg)) bgUrlEl.value = currentBg;

    var dimEl = document.getElementById('glass-dim');
    dimEl.checked = !!LOOK.dim;
    dimEl.addEventListener('change', function () {
      LOOK.dim = dimEl.checked;
      applyDim();
      saveLook();
    });
    applyDim();

    toggleBtn.addEventListener('click', function () { togglePanel(); });
    document.getElementById('glass-panel-close').addEventListener('click', function () { togglePanel(false); });
    document.getElementById('glass-reset').addEventListener('click', function () {
      var d = cloneDefaults();
      Object.keys(d).forEach(function (k) { LOOK[k] = d[k]; });
      if (dimEl) dimEl.checked = !!LOOK.dim;
      saveLook();
      syncSliders();
      syncCssFromLook();
      applyDim();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panelEl && !panelEl.classList.contains('hidden')) togglePanel(false);
    });
    window.addEventListener('resize', function () {
      if (panelEl && !panelEl.classList.contains('hidden')) positionPanel();
      dirty = true;
    });
    syncSliders();
    syncCssFromLook();
  }

  function disable() {
    running = false;
    document.body.classList.remove('glass-webgl');
    ready = false;
    clearCssVars();
    clearTones();
    lastToneKey = '';
    tonesDirty = false;
    togglePanel(false);
    if (toggleBtn) toggleBtn.classList.add('hidden');
  }

  function enable() {
    if (!back || !front || !back.texture) return;
    buildControls();
    syncCssFromLook();
    if (toggleBtn) toggleBtn.classList.remove('hidden');
    document.body.classList.add('glass-webgl');
    ready = true;
    dirty = true;
    tonesDirty = true;
    if (!viewObserver && window.MutationObserver) {
      var viewEl = document.getElementById('view');
      if (viewEl) {
        viewObserver = new MutationObserver(function () {
          tonesDirty = true;
        });
        viewObserver.observe(viewEl, { childList: true, subtree: true });
      }
    }
    if (!running) {
      running = true;
      lastSig = '';
      requestAnimationFrame(frame);
    }
  }

  function removeEl(el) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function init() {
    reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
    if (reduceQuery && reduceQuery.matches) return;

    // Kanvas belakang: wallpaper + kartu dan panel konten.
    var backCanvas = document.createElement('canvas');
    backCanvas.className = 'glass-canvas';
    backCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backCanvas);
    back = createState(
      backCanvas,
      { alpha: false, antialias: false, depth: false, stencil: false },
      false
    );

    // Kanvas depan: kaca chrome (sidebar, jam, kontrol, panel, tab bar) di
    // atas konten supaya kacanya tidak tertutup kartu saat halaman digulir.
    var frontCanvas = document.createElement('canvas');
    frontCanvas.className = 'glass-canvas glass-canvas-front';
    frontCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frontCanvas);
    front = createState(
      frontCanvas,
      { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false },
      true
    );

    if (!back || !front) {
      removeEl(backCanvas);
      removeEl(frontCanvas);
      back = null;
      front = null;
      return;
    }

    // Bila konteks WebGL hilang (mis. tab tidur lama), kembali ke kaca CSS.
    var onLost = function (e) {
      e.preventDefault();
      disable();
    };
    backCanvas.addEventListener('webglcontextlost', onLost);
    frontCanvas.addEventListener('webglcontextlost', onLost);

    var savedBg = storedBackground();
    applyBackground(savedBg, { initial: true }).then(function (ok) {
      if (ok) {
        enable();
        return;
      }
      if (savedBg !== DEFAULT_BG) {
        return applyBackground(DEFAULT_BG, { initial: true }).then(function (ok2) {
          if (ok2) enable();
          else {
            removeEl(backCanvas);
            removeEl(frontCanvas);
          }
        });
      }
      removeEl(backCanvas);
      removeEl(frontCanvas);
    });

    if (reduceQuery) {
      var onChange = function () {
        if (reduceQuery.matches) disable();
        else if (back && back.texture) enable();
      };
      if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onChange);
      else if (reduceQuery.addListener) reduceQuery.addListener(onChange);
    }
  }

  App.glassWebGL = {
    ready: function () { return ready; },
    look: LOOK,
    defaults: DEFAULTS,
    backgrounds: BACKGROUNDS,
    background: function () { return currentBg; },
    setBackground: function (url) { return applyBackground(url); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
