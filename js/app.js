(function () {
  'use strict';

  var App = window.App;
  var ui = App.ui;

  var ROUTES = [
    { id: 'beranda', label: 'Beranda', sub: 'Sisa hutang dan belanja toko', icon: 'grid' },
    { id: 'catatan', label: 'Catatan', sub: 'Semua belanja dan pembayaran hutang', icon: 'list' },
    { id: 'rekap', label: 'Rekap', sub: 'Ringkasan belanja dan hutang', icon: 'chart' },
    { id: 'pengaturan', label: 'Pengaturan', sub: 'Akun, tampilan, dan data', icon: 'settings' }
  ];

  var PREF_KEY = 'kasbuku.nav.v1';
  var LIST_KEY = 'kasbuku.list.v1';

  App.uiState = { route: 'beranda' };

  function isRoute(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return true;
    return false;
  }

  function routeLabel(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i].label;
    return 'Buku Hutang';
  }

  function routeIndex(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return i;
    return 0;
  }

  function routeFromHash() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    return isRoute(h) ? h : '';
  }

  // Pil kaca di tab bar meluncur ke tab yang aktif.
  function positionTabIndicator(animate) {
    var tabbar = document.getElementById('tabbar');
    if (!tabbar) return;
    var ind = tabbar.querySelector('.tab-indicator');
    var active = tabbar.querySelector('.tab-item.active');
    if (!ind || !active) return;

    var to = { pos: active.offsetLeft, size: active.offsetWidth };
    var from = App._tabPill || to;
    var changed = !!App._tabPill && App._tabPill.pos !== to.pos;
    App._tabPill = to;

    ui.animatePill(
      ind,
      'x',
      from.pos,
      from.size,
      to.pos,
      to.size,
      !!animate && changed,
      tabbar.clientWidth
    );
  }

  // Pil kaca yang sama untuk menu sidebar, bergerak vertikal.
  function positionNavIndicator(animate) {
    var nav = document.getElementById('nav');
    if (!nav) return;
    var ind = nav.querySelector('.nav-indicator');
    var active = nav.querySelector('.nav-item.active');
    if (!ind || !active) return;

    var to = { pos: active.offsetTop, size: active.offsetHeight };
    var from = App._navPill || to;
    var changed = !!App._navPill && App._navPill.pos !== to.pos;
    App._navPill = to;

    ui.animatePill(
      ind,
      'y',
      from.pos,
      from.size,
      to.pos,
      to.size,
      !!animate && changed,
      nav.clientHeight
    );
  }

  function loadPrefs() {
    try {
      var rawList = localStorage.getItem(LIST_KEY);
      if (rawList) App.listState = JSON.parse(rawList);

      var raw = localStorage.getItem(PREF_KEY);
      if (!raw) return;
      var prefs = JSON.parse(raw);
      if (prefs && isRoute(prefs.route)) App.uiState.route = prefs.route;
      if (prefs && prefs.list && !App.listState) App.listState = prefs.list;
    } catch (e) {
      /* diabaikan */
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        PREF_KEY,
        JSON.stringify({ route: App.uiState.route, list: App.listState || null })
      );
    } catch (e) {
      /* diabaikan */
    }
  }

  App.go = function (route) {
    if (!isRoute(route)) route = 'beranda';
    if (location.hash !== '#/' + route) location.hash = '#/' + route;
    else App.render();
  };

  App.render = function () {
    if (App.closeAddMenu) App.closeAddMenu(false);
    var fromHash = routeFromHash();
    var nextRoute = fromHash || (isRoute(App.uiState.route) ? App.uiState.route : 'beranda');
    var prevRoute = App._renderedRoute || null;
    App.uiState.route = nextRoute;

    var view = document.getElementById('view');

    document.querySelectorAll('#nav .nav-item, #tabbar .tab-item').forEach(function (el) {
      var on = el.getAttribute('data-route') === nextRoute;
      el.classList.toggle('active', on);
      if (on) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });

    document.title = routeLabel(nextRoute) + ' · Buku Hutang';
    var routeInfo = ROUTES[routeIndex(nextRoute)] || ROUTES[0];
    var headTitle = document.getElementById('topbar-title');
    var headSub = document.getElementById('topbar-sub');
    if (headTitle) headTitle.textContent = routeInfo.label;
    if (headSub) headSub.textContent = routeInfo.sub || '';
    savePrefs();

    if (view) {
      view.innerHTML = '';
      var renderView = App.views[nextRoute];
      if (typeof renderView === 'function') renderView(view);
    }

    ui.renderSyncStatus();
    App._renderedRoute = nextRoute;

    // Menu dan pil kacanya bergerak langsung, tidak ikut dibekukan transisi
    // halaman. Keduanya dihitung setelah konten baru selesai digambar.
    requestAnimationFrame(function () {
      var move = !!prevRoute && prevRoute !== nextRoute;
      positionTabIndicator(move);
      positionNavIndicator(move);
    });

    var changed = !!(prevRoute && prevRoute !== nextRoute);
    var direction = routeIndex(nextRoute) >= routeIndex(prevRoute) ? 'forward' : 'back';
    var motionOff = App.motion && App.motion.reduced ? App.motion.reduced() : false;

    // Hanya lapisan konten halaman yang bergeser masuk dari arah menu;
    // sidebar, topbar, dan tab bar tetap hidup sehingga pil kaca meluncur
    // tanpa jeda.
    if (changed && !motionOff && view && typeof view.animate === 'function') {
      var offset = direction === 'forward' ? 44 : -44;
      view.animate(
        [
          { opacity: 0, transform: 'translateX(' + offset + 'px) scale(0.99)' },
          { opacity: 1, transform: 'translateX(0) scale(1)' }
        ],
        { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'backwards' }
      );

      var heading = document.getElementById('topbar-heading');
      if (heading && typeof heading.animate === 'function') {
        heading.animate(
          [
            { opacity: 0, transform: 'translateY(5px)' },
            { opacity: 1, transform: 'none' }
          ],
          { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'backwards' }
        );
      }
    }
  };

  function navHTML(cls, withLabels) {
    return ROUTES.map(function (r) {
      return (
        '<button type="button" class="' + cls + '" data-route="' + r.id + '">' +
        '<span class="nav-icon">' + ui.icon(r.icon, withLabels ? 19 : 22) + '</span>' +
        '<span class="' + (withLabels ? 'nav-label' : 'tab-label') + '">' + r.label + '</span>' +
        '</button>'
      );
    }).join('');
  }

  /* ---------- jam WIB ---------- */

  function tickClock() {
    var dateEl = document.getElementById('clock-date');
    var timeEl = document.getElementById('clock-time');
    if (!dateEl || !timeEl) return;
    var now = ui.wibNow();
    dateEl.textContent = now.date;
    timeEl.textContent = now.time + ' WIB';
  }

  /* ---------- alur masuk aplikasi ---------- */

  App.auth.enterApp = function () {
    App.auth.hide();
    App.store.load();
    loadPrefs();
    App.render();

    if (!App.cloud.configured || !App.cloud.user) {
      ui.renderSyncStatus();
      return;
    }

    App.cloud.pulling = true;
    App.cloud.status = 'syncing';
    ui.renderSyncStatus();
    App.cloud
      .pull(App.cloud.user.id)
      .then(function (remote) {
        // Catatan di akun dan di perangkat ini disatukan: yang terakhir diubah
        // menang, dan isi perangkat dikirim ke akun bila dialah yang terbaru.
        var action = App.store.reconcile(remote);

        App.cloud.status = 'saved';
        ui.renderSyncStatus();
        App.render();

        if (action === 'push') App.cloud.push();
      })
      .catch(function (err) {
        console.warn('Buku Hutang: penyimpanan akun tidak tersambung', err);
        App.cloud.status = 'error';
        ui.renderSyncStatus();
        // Catatan tetap aman di perangkat dan ikut terkirim pada perubahan
        // berikutnya, atau lewat Pengaturan → Simpan sekarang.
      })
      .then(function () {
        App.cloud.pulling = false;
        ui.renderSyncStatus();
      });
  };

  App.logout = function () {
    ui.confirm(
      'Keluar dari aplikasi? Catatan tetap tersimpan dan bisa dibuka lagi dengan masuk kembali.',
      function () {
        App.cloud
          .signOut()
          .catch(function (err) {
            console.warn('Buku Hutang: gagal keluar dari sesi', err);
          })
          .then(function () {
            App.auth.show();
          });
      },
      { title: 'Keluar', yesLabel: 'Keluar' }
    );
  };

  /* ---------- boot ---------- */

  var booted = false;

  function boot() {
    if (booted) return;
    booted = true;

    App.store.load();
    loadPrefs();

    var fabIcon = document.getElementById('fab-icon');
    if (fabIcon) fabIcon.innerHTML = ui.icon('plus', 24);

    var nav = document.getElementById('nav');
    var tabbar = document.getElementById('tabbar');
    if (nav) {
      nav.innerHTML =
        navHTML('nav-item', true) + '<span class="nav-indicator" aria-hidden="true"></span>';
    }
    if (tabbar) {
      tabbar.innerHTML =
        navHTML('tab-item', false) + '<span class="tab-indicator" aria-hidden="true"></span>';
    }

    document.addEventListener('click', function (e) {
      var routeEl = e.target.closest('[data-route]');
      if (routeEl) {
        e.preventDefault();
        App.go(routeEl.getAttribute('data-route'));
      }
    });

    var fab = document.getElementById('fab-add');
    if (fab) {
      fab.addEventListener('click', function () {
        App.openAddMenu();
      });
    }

    tickClock();
    setInterval(tickClock, 1000);

    // Tombol tambah disembunyikan saat daftar digulir ke bawah supaya
    // tidak menutupi angka, lalu muncul lagi saat berhenti menggulir.
    // Tab bar tetap dengan ukuran yang sama.
    if (fab) {
      var lastY = window.scrollY || 0;
      var hideTimer = null;

      function showFab() {
        fab.classList.remove('is-hidden');
      }

      window.addEventListener(
        'scroll',
        function () {
          var y = window.scrollY || 0;
          if (y > lastY + 6 && y > 120) fab.classList.add('is-hidden');
          else if (y < lastY - 6) showFab();
          lastY = y;

          clearTimeout(hideTimer);
          hideTimer = setTimeout(showFab, 900);
        },
        { passive: true }
      );
    }

    window.addEventListener('hashchange', function () {
      var appRoot = document.getElementById('app-root');
      if (appRoot && appRoot.classList.contains('hidden')) return;
      App.render();
      window.scrollTo(0, 0);
    });

    window.addEventListener('resize', function () {
      positionTabIndicator(false);
      positionNavIndicator(false);
    });

    // Topbar transparan di puncak halaman, lalu berubah jadi kaca lembut
    // tanpa garis saat konten mulai lewat di bawahnya.
    var topbarEl = document.querySelector('.topbar');
    function syncTopbar() {
      if (topbarEl) topbarEl.classList.toggle('is-scrolled', (window.scrollY || 0) > 6);
    }
    window.addEventListener('scroll', syncTopbar, { passive: true });
    syncTopbar();

    // Kaca interaktif: sorot cahaya di dalam kaca mengikuti posisi jari
    // atau pointer selama ditekan, seperti respons sentuh Liquid Glass.
    var glassPress = '.tab-item, .nav-item, .seg, .modal-top, .fab';

    function placeSheen(el, e) {
      var rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = ((e.clientX - rect.left) / rect.width) * 100;
      var y = ((e.clientY - rect.top) / rect.height) * 100;
      el.style.setProperty('--px', Math.max(0, Math.min(100, x)) + '%');
      el.style.setProperty('--py', Math.max(0, Math.min(100, y)) + '%');
    }

    document.addEventListener('pointerdown', function (e) {
      var el = e.target.closest ? e.target.closest(glassPress) : null;
      if (!el) return;
      placeSheen(el, e);
      el.classList.add('is-pressed');
    });

    document.addEventListener('pointermove', function (e) {
      var el = e.target.closest ? e.target.closest('.is-pressed') : null;
      if (el) placeSheen(el, e);
    });

    function releaseSheen() {
      document.querySelectorAll('.is-pressed').forEach(function (el) {
        el.classList.remove('is-pressed');
      });
    }
    document.addEventListener('pointerup', releaseSheen);
    document.addEventListener('pointercancel', releaseSheen);
    window.addEventListener('blur', releaseSheen);

    // Bounce overscroll: saat halaman sudah di puncak/dasar lalu digulir
    // lagi, seluruh antarmuka (termasuk kartu, tombol, menu, dan kaca)
    // memantul bersama teks lewat variabel --app-bounce.
    var appEl = document.getElementById('app-root');
    if (appEl) {
      var bounce = 0;
      var pull = 0;
      var springRaf = 0;
      var releaseTimer = 0;
      var BOUNCE_MAX = 88;
      var BOUNCE_RES = 0.0052;

      function bounceMotionOff() {
        return App.motion && typeof App.motion.reduced === 'function' && App.motion.reduced();
      }

      function setBounce(v) {
        if (Math.abs(v) < 0.05) v = 0;
        document.documentElement.style.setProperty('--app-bounce', v ? v.toFixed(2) + 'px' : '0px');
      }

      function rubber(dist) {
        return BOUNCE_MAX * (1 - 1 / (Math.abs(dist) * BOUNCE_RES + 1));
      }

      function scrollBounds() {
        var doc = document.scrollingElement || document.documentElement;
        var max = Math.max(0, doc.scrollHeight - window.innerHeight);
        var y = window.scrollY || doc.scrollTop || 0;
        return { y: y, max: max, atTop: y <= 0.5, atBottom: y >= max - 0.5 };
      }

      function stopSpring() {
        if (springRaf) {
          cancelAnimationFrame(springRaf);
          springRaf = 0;
        }
      }

      function releaseBounce() {
        clearTimeout(releaseTimer);
        if (springRaf) return;
        if (!bounce) {
          pull = 0;
          return;
        }
        var velocity = 0;
        var last = performance.now();
        function step(now) {
          var dt = Math.min(0.032, (now - last) / 1000);
          last = now;
          // Pegas kritis yang sangat cepat: lepas dalam ~0,1 detik, tanpa goyang.
          var k = 1100;
          var c = 66;
          velocity += (-k * bounce - c * velocity) * dt;
          bounce += velocity * dt;
          if (Math.abs(bounce) < 0.25 && Math.abs(velocity) < 8) {
            bounce = 0;
            pull = 0;
            springRaf = 0;
            setBounce(0);
            return;
          }
          setBounce(bounce);
          springRaf = requestAnimationFrame(step);
        }
        springRaf = requestAnimationFrame(step);
      }

      window.addEventListener(
        'wheel',
        function (e) {
          if (e.ctrlKey || bounceMotionOff()) return;
          var dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
          if (!dy) return;
          var b = scrollBounds();
          var outwardTop = b.atTop && dy < 0;
          var outwardBottom = b.atBottom && dy > 0;
          if (!outwardTop && !outwardBottom) {
            if (pull && !springRaf) releaseBounce();
            return;
          }
          e.preventDefault();
          stopSpring();
          clearTimeout(releaseTimer);
          pull += Math.abs(dy);
          bounce = (dy < 0 ? 1 : -1) * rubber(pull);
          setBounce(bounce);
          releaseTimer = setTimeout(releaseBounce, 40);
        },
        { passive: false }
      );

      var touchLastY = null;
      document.addEventListener(
        'touchstart',
        function (e) {
          if (e.touches.length !== 1) {
            touchLastY = null;
            return;
          }
          touchLastY = e.touches[0].clientY;
        },
        { passive: true }
      );
      document.addEventListener(
        'touchmove',
        function (e) {
          if (touchLastY == null || bounceMotionOff()) return;
          var y = e.touches[0].clientY;
          var step = y - touchLastY;
          touchLastY = y;
          if (!step) return;
          var b = scrollBounds();
          var outwardTop = b.atTop && step > 0;
          var outwardBottom = b.atBottom && step < 0;
          if (!outwardTop && !outwardBottom) {
            if (pull && !springRaf) {
              clearTimeout(releaseTimer);
              releaseTimer = setTimeout(releaseBounce, 0);
            }
            return;
          }
          e.preventDefault();
          stopSpring();
          clearTimeout(releaseTimer);
          pull += Math.abs(step) * 1.15;
          bounce = (step > 0 ? 1 : -1) * rubber(pull);
          setBounce(bounce);
        },
        { passive: false }
      );
      function endTouch() {
        if (touchLastY == null) return;
        touchLastY = null;
        releaseBounce();
      }
      document.addEventListener('touchend', endTouch, { passive: true });
      document.addEventListener('touchcancel', endTouch, { passive: true });
    }

    // Pilihan yang berubah lewat keyboard juga menggerakkan pil kaca.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var el = e.target.closest ? e.target.closest(glassPress) : null;
      if (!el) return;
      el.style.setProperty('--px', '50%');
      el.style.setProperty('--py', '50%');
      el.classList.add('is-pressed');
      setTimeout(function () {
        el.classList.remove('is-pressed');
      }, 220);
    });

    if (!App.cloud.configured) {
      App.auth.show('Penyimpanan akun belum disiapkan. Hubungi pengelola aplikasi.');
      return;
    }

    App.cloud
      .restoreSession()
      .then(function (session) {
        if (session) App.auth.enterApp();
        else App.auth.show();
      })
      .catch(function () {
        App.auth.show();
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
