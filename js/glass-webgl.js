/* ============================================================
   Liquid Glass WebGL (ide dari archisvaze/liquid-glass, MIT).
   ------------------------------------------------------------
   Kaca dirender dengan shader: refraksi sinar melalui bezel
   melengkung (hukum Snell), blur sampling, sorot specular,
   shadow dalam, dan tint. Tanpa Three.js.

   Cara kerja di aplikasi ini: satu canvas WebGL penuh layar
   menggambar wallpaper + scrim + semua panel kaca (kartu dan
   panel besar) yang sedang tampil. Elemen DOM-nya dibuat
   transparan sehingga kaca di kanvas terlihat di bawah teks.

   Bila WebGL tidak tersedia atau Reduce Transparency aktif,
   kanvas tidak dipakai dan CSS kaca biasa tetap berlaku.
   ============================================================ */
(function () {
  'use strict';

  var App = (window.App = window.App || {});

  var MAX_PANES = 16;
  var PANE_SELECTOR = '.card, .today, .auth-box, .empty';
  var BACKGROUNDS = [
    { id: 'fjord', label: 'Fjord', url: 'assets/glass/wallpaper.jpg' },
    { id: 'danau', label: 'Danau', url: 'assets/glass/bg-1018.jpg' },
    { id: 'air-terjun', label: 'Air terjun', url: 'assets/glass/bg-1039.jpg' },
    { id: 'hutan', label: 'Hutan', url: 'assets/glass/bg-1044.jpg' }
  ];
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
    shadow: 0.5
  };
  var LOOK = {};
  var LOOK_KEY = 'kasbuku.glass.v1';
  var dirty = false;
  var toggleBtn = null;
  var panelEl = null;

  // Rentang tiap slider diambil dari webgl.html di repo itu.
  var SPEC = [
    { group: 'Pembiasan', key: 'thickness', label: 'Ketebalan', min: 10, max: 200, step: 1, fmt: function (v) { return String(Math.round(v)); } },
    { key: 'bezel', label: 'Bezel', min: 2, max: 60, step: 1, fmt: function (v) { return String(Math.round(v)); } },
    { key: 'ior', label: 'IOR', min: 1, max: 3, step: 0.05, fmt: function (v) { return Number(v).toFixed(2); } },
    { group: 'Tampilan', key: 'blur', label: 'Blur', min: 0, max: 12, step: 0.5, fmt: function (v) { return Number(v).toFixed(1); } },
    { key: 'specular', label: 'Specular', min: 0, max: 1, step: 0.05, fmt: function (v) { return Number(v).toFixed(2); } },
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
        if (sp.key === 'tint') {
          if (v >= 0 && v <= 0.4) LOOK.tint = v;
        } else if (v >= sp.min && v <= sp.max) {
          LOOK[sp.key] = v;
        }
      });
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
  // Luminance minimum kaca di tema terang (linear). Shader mengangkat bagian
  // yang lebih gelap dari ini ke arah putih supaya teks gelap tetap terbaca,
  // sementara bagian yang sudah terang (langit, air) dibiarkan jernih.
  var MIN_LUM_LIGHT = 0.40;
  // Di tema gelap, teks terang butuh kaca cukup gelap. Shader menurunkan
  // luminance bagian terang kaca ke maksimum ini (skala di ruang linear).
  var MAX_LUM_DARK = 0.045;

  var canvas = null;
  var gl = null;
  var program = null;
  var buffer = null;
  var texture = null;
  var bgAspect = 1.5;
  var ready = false;
  var running = false;
  var lastSig = '';
  var lastTheme = null;
  var scrim = [1, 1, 1, 0.62];
  var uniforms = {};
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
    'uniform float uSpecular;',
    'uniform float uTint;',
    'uniform float uShadow;',
    'uniform float uMinLum;',
    'uniform float uMaxLum;',

    'float sdRound(vec2 p, vec2 h, float r) {',
    '  vec2 q = abs(p) - h + r;',
    '  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;',
    '}',

    'float surfaceHeight(float t) {',
    '  float s = 1.0 - t;',
    '  return pow(1.0 - s * s * s * s, 0.25);',
    '}',

    'vec3 sampleBg(vec2 uv) {',
    '  float screenAspect = uRes.x / uRes.y;',
    '  if (uBgAspect > screenAspect) {',
    '    float s = screenAspect / uBgAspect;',
    '    uv.x = uv.x * s + (1.0 - s) * 0.5;',
    '  } else {',
    '    float s = uBgAspect / screenAspect;',
    '    uv.y = uv.y * s + (1.0 - s) * 0.5;',
    '  }',
    '  vec2 suv = clamp(uv, 0.0, 1.0);',
    '  return texture2D(uBg, suv).rgb;',
    '}',
    // Wallpaper + scrim. Sama dengan yang dilakukan body::before/::after di CSS.
    'vec3 sampleScene(vec2 uv) {',
    '  return mix(sampleBg(uv), uScrim.rgb, uScrim.a);',
    '}',

    'vec3 sampleBlur(vec2 uv, float radius) {',
    '  if (radius < 0.5) return sampleScene(uv);',
    '  vec3 sum = vec3(0.0);',
    '  vec2 px = 1.0 / uRes;',
    '  sum += sampleScene(uv + vec2(-0.94, -0.40) * radius * px);',
    '  sum += sampleScene(uv + vec2( 0.95, -0.77) * radius * px);',
    '  sum += sampleScene(uv + vec2(-0.09, -0.93) * radius * px);',
    '  sum += sampleScene(uv + vec2( 0.34,  0.29) * radius * px);',
    '  sum += sampleScene(uv + vec2(-0.92, -0.46) * radius * px);',
    '  sum += sampleScene(uv + vec2(-0.82,  0.49) * radius * px);',
    '  sum += sampleScene(uv + vec2( 0.90,  0.41) * radius * px);',
    '  sum += sampleScene(uv + vec2( 0.18, -0.30) * radius * px);',
    '  return sum / 8.0;',
    '}',

    'void main() {',
    // sp: koordinat CSS px dari kiri-atas layar.
    '  vec2 sp = vec2(vUv.x, 1.0 - vUv.y) * uRes;',
    '  vec2 uv0 = sp / uRes;',
    '  vec3 base = sampleScene(uv0);',
    '  vec3 col = base;',
    '  float shadow = 0.0;',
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
    '      vec3 c = sampleBlur(uv0 + offset, uBlur);',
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
    '      c = mix(c, vec3(1.0), uTint);',
    // Angkat luminance ke target minimum di tema terang (per piksel, hanya
    // bagian gelap). Bagian terang tidak disentuh sehingga kaca tetap jernih.
    '      if (uMinLum > 0.001) {',
    '        vec3 lc = pow(max(c, vec3(0.0)), vec3(2.2));',
    '        float ll = dot(lc, vec3(0.2126, 0.7152, 0.0722));',
    '        if (ll < uMinLum) {',
    '          lc = min(lc * (uMinLum / max(ll, 0.0001)), vec3(1.0));',
    '          c = pow(lc, vec3(1.0 / 2.2));',
    '        }',
    '      } else if (uMaxLum > 0.001) {',
    '        vec3 lc = pow(max(c, vec3(0.0)), vec3(2.2));',
    '        float ll = dot(lc, vec3(0.2126, 0.7152, 0.0722));',
    '        if (ll > uMaxLum) {',
    '          lc = lc * (uMaxLum / max(ll, 0.0001));',
    '          c = pow(lc, vec3(1.0 / 2.2));',
    '        }',
    '      }',
    '      float alpha = smoothstep(0.0, 1.5, distFromEdge);',
    '      col = mix(base, c, alpha);',
    '      hit = true;',
    '      break;',
    '    } else {',
    // Bayangan luar lembut di sekitar panel.
    '      float f = exp(-sd * sd / 800.0);',
    '      shadow = max(shadow, f);',
    '    }',
    '  }',

    '  if (!hit) {',
    '    col = base * (1.0 - shadow * uShadow * 0.45);',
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

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('Glass WebGL: shader gagal', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function buildProgram() {
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Glass WebGL: link gagal', gl.getProgramInfoLog(prog));
      return false;
    }
    program = prog;
    gl.useProgram(program);

    [
      'uRes', 'uBg', 'uBgAspect', 'uScrim', 'uCount', 'uPanes', 'uRadii',
      'uBezel', 'uThickness', 'uIOR', 'uBlur', 'uSpecular', 'uTint', 'uShadow', 'uMinLum', 'uMaxLum'
    ].forEach(function (name) {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    return true;
  }

  function setCssWallpaper(url) {
    document.documentElement.style.setProperty('--wallpaper', 'url("' + String(url).replace(/"/g, '\\"') + '")');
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

  function loadImageTexture(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          bgAspect = img.naturalWidth / img.naturalHeight || 1.5;
          if (!texture) texture = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          resolve(true);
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
      if (v) return v;
    } catch (e) {
      /* diabaikan */
    }
    return DEFAULT_BG;
  }

  function collectPanes() {
    var nodes = document.querySelectorAll(PANE_SELECTOR);
    var panes = [];
    var radii = [];
    var vw = window.innerWidth;
    var vh = window.innerHeight;

    for (var i = 0; i < nodes.length && radii.length < MAX_PANES; i++) {
      var el = nodes[i];
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (parseFloat(cs.opacity) < 0.05) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) continue;
      if (r.right < -2 || r.bottom < -2 || r.left > vw + 2 || r.top > vh + 2) continue;
      var rad = parseFloat(cs.borderTopLeftRadius) || 0;
      panes.push(r.left, r.top, r.width, r.height);
      radii.push(Math.min(rad, r.width / 2, r.height / 2));
    }

    // Lengkapi sampai MAX_PANES dengan nol supaya uniform selalu penuh.
    while (radii.length < MAX_PANES) {
      panes.push(0, 0, 0, 0);
      radii.push(0);
    }
    return { panes: panes, radii: radii, count: Math.min(radii.length, MAX_PANES) };
  }

  function countReal(panes) {
    var n = 0;
    for (var i = 0; i < panes.length; i += 4) {
      if (panes[i + 2] > 0) n++;
    }
    return n;
  }

  function render(data) {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.max(1, Math.round(vw * dpr));
    var ch = Math.max(1, Math.round(vh * dpr));

    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    gl.viewport(0, 0, cw, ch);
    gl.useProgram(program);

    gl.uniform2f(uniforms.uRes, vw, vh);
    gl.uniform1f(uniforms.uBgAspect, bgAspect);
    gl.uniform4f(uniforms.uScrim, scrim[0], scrim[1], scrim[2], scrim[3]);
    gl.uniform1i(uniforms.uCount, countReal(data.panes));
    gl.uniform4fv(uniforms.uPanes, new Float32Array(data.panes));
    gl.uniform1fv(uniforms.uRadii, new Float32Array(data.radii));
    gl.uniform1f(uniforms.uBezel, LOOK.bezel);
    gl.uniform1f(uniforms.uThickness, LOOK.thickness);
    gl.uniform1f(uniforms.uIOR, LOOK.ior);
    gl.uniform1f(uniforms.uBlur, LOOK.blur);
    gl.uniform1f(uniforms.uSpecular, LOOK.specular);
    gl.uniform1f(uniforms.uTint, LOOK.tint);
    gl.uniform1f(uniforms.uShadow, LOOK.shadow);
    gl.uniform1f(uniforms.uMinLum, lastTheme === 'dark' ? 0.0 : MIN_LUM_LIGHT);
    gl.uniform1f(uniforms.uMaxLum, lastTheme === 'dark' ? MAX_LUM_DARK : 0.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(uniforms.uBg, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!ready || !gl) return;

    var theme = document.documentElement.getAttribute('data-theme') || 'light';
    if (theme !== lastTheme) {
      lastTheme = theme;
      scrim = parseRGBA(getComputedStyle(document.body, '::after').backgroundColor);
    }

    var data = collectPanes();
    var sig = [
      window.innerWidth, window.innerHeight,
      scrim.join(','),
      data.panes.map(function (v) { return Math.round(v * 2) / 2; }).join(',')
    ].join('|');

    if (!dirty && sig === lastSig) return;
    lastSig = sig;
    dirty = false;
    render(data);
  }

  function togglePanel(open) {
    if (!panelEl || !toggleBtn) return;
    var show = typeof open === 'boolean' ? open : panelEl.classList.contains('hidden');
    panelEl.classList.toggle('hidden', !show);
    toggleBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
  }

  function syncLabel(sp) {
    var out = document.getElementById('glass-val-' + sp.key);
    if (out) out.textContent = sp.fmt(LOOK[sp.key]);
  }

  function syncSliders() {
    SPEC.forEach(function (sp) {
      var el = document.getElementById('glass-' + sp.key);
      if (!el) return;
      el.value = String(sp.key === 'tint' ? LOOK.tint * 100 : LOOK[sp.key]);
      syncLabel(sp);
    });
  }

  function buildControls() {
    if (toggleBtn) return;
    var host = document.querySelector('.topbar-left') || document.querySelector('.topbar');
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
        LOOK[sp.key] = sp.key === 'tint' ? raw / 100 : raw;
        syncLabel(sp);
        saveLook();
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

    toggleBtn.addEventListener('click', function () { togglePanel(); });
    document.getElementById('glass-panel-close').addEventListener('click', function () { togglePanel(false); });
    document.getElementById('glass-reset').addEventListener('click', function () {
      var d = cloneDefaults();
      Object.keys(d).forEach(function (k) { LOOK[k] = d[k]; });
      saveLook();
      syncSliders();
      dirty = true;
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panelEl && !panelEl.classList.contains('hidden')) togglePanel(false);
    });
    syncSliders();
  }

  function disable() {
    running = false;
    document.body.classList.remove('glass-webgl');
    ready = false;
    togglePanel(false);
    if (toggleBtn) toggleBtn.classList.add('hidden');
  }

  function enable() {
    if (!canvas || !gl || !texture) return;
    buildControls();
    if (toggleBtn) toggleBtn.classList.remove('hidden');
    document.body.classList.add('glass-webgl');
    ready = true;
    dirty = true;
    if (!running) {
      running = true;
      lastSig = '';
      requestAnimationFrame(frame);
    }
  }

  function init() {
    reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
    if (reduceQuery && reduceQuery.matches) return;

    canvas = document.createElement('canvas');
    canvas.className = 'glass-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);

    gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false }) ||
      canvas.getContext('experimental-webgl');
    if (!gl) {
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      return;
    }

    if (!buildProgram()) {
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      return;
    }

    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    // Bila konteks WebGL hilang (mis. tab tidur lama), kembali ke kaca CSS.
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      disable();
    });

    var savedBg = storedBackground();
    applyBackground(savedBg, { initial: true }).then(function (ok) {
      if (ok) {
        enable();
        return;
      }
      if (savedBg !== DEFAULT_BG) {
        return applyBackground(DEFAULT_BG, { initial: true }).then(function (ok2) {
          if (ok2) enable();
          else if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
        });
      }
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    });

    if (reduceQuery) {
      var onChange = function () {
        if (reduceQuery.matches) disable();
        else if (texture) enable();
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
