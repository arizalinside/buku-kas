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
  var WALLPAPER = 'assets/glass/wallpaper.jpg';

  // Nilai kaca mengikuti default demo repo (disesuaikan untuk kartu kecil).
  var LOOK = {
    bezel: 34,
    thickness: 30,
    ior: 2.6,
    blur: 0.8,
    specular: 0.6,
    tint: 0.02,
    shadow: 0.5
  };
  // Luminance minimum kaca di tema terang (linear). Shader mengangkat bagian
  // yang lebih gelap dari ini ke arah putih supaya teks gelap tetap terbaca,
  // sementara bagian yang sudah terang (langit, air) dibiarkan jernih.
  var MIN_LUM_LIGHT = 0.40;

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
      'uBezel', 'uThickness', 'uIOR', 'uBlur', 'uSpecular', 'uTint', 'uShadow', 'uMinLum'
    ].forEach(function (name) {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    return true;
  }

  function loadWallpaper() {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        bgAspect = img.naturalWidth / img.naturalHeight || 1.5;
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        resolve(true);
      };
      img.onerror = function () {
        console.warn('Glass WebGL: wallpaper gagal dimuat');
        resolve(false);
      };
      img.src = WALLPAPER;
    });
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

    if (sig === lastSig) return;
    lastSig = sig;
    render(data);
  }

  function disable() {
    running = false;
    document.body.classList.remove('glass-webgl');
    ready = false;
  }

  function enable() {
    if (!canvas || !gl || !texture) return;
    document.body.classList.add('glass-webgl');
    ready = true;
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

    loadWallpaper().then(function (ok) {
      if (!ok) {
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        return;
      }
      enable();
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
    look: LOOK
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
