(function () {
  'use strict';

  var App = (window.App = window.App || {});
  var motion = {};

  function reduceMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  motion.enabled = function () {
    return !!(window.gsap && !reduceMotion());
  };

  motion.reduced = reduceMotion;

  // Satu gerakan masuk yang tenang saat halaman berganti: konten naik
  // sedikit dan menguat perlahan, berurutan antarkartu. Tujuannya menjaga
  // kontinuitas saat berpindah halaman, bukan memamerkan animasi.
  motion.enter = function (root) {
    if (!motion.enabled() || !root) return;

    var items = root.querySelectorAll('.page-head, .today, .statement, .card, .stat');
    if (!items.length) return;

    window.gsap.from(items, {
      y: 10,
      opacity: 0,
      scale: 0.985,
      duration: 0.5,
      ease: 'power3.out',
      stagger: 0.045,
      clearProps: 'transform,opacity'
    });
  };

  // Angka besar dihitung naik supaya mata tahu ini angka utama.
  motion.countUp = function (el, value, format) {
    if (!el) return;

    var fmt = format || function (v) {
      return String(Math.round(v));
    };

    if (!motion.enabled() || !isFinite(value)) {
      el.textContent = fmt(value);
      return;
    }

    var counter = { value: 0 };
    window.gsap.to(counter, {
      value: value,
      duration: 0.9,
      ease: 'power3.out',
      onUpdate: function () {
        el.textContent = fmt(counter.value);
      }
    });
  };

  motion.bars = function (selector) {
    if (!motion.enabled()) return;
    var bars = document.querySelectorAll(selector);
    if (!bars.length) return;

    window.gsap.from(bars, {
      scaleY: 0,
      opacity: 0,
      transformOrigin: 'bottom center',
      duration: 0.5,
      ease: 'power2.out',
      stagger: 0.02
    });
  };

  // Progress bar mengisi dari nol supaya arah geraknya terbaca.
  motion.progress = function (el, percent) {
    if (!el) return;
    var target = Math.max(0, Math.min(100, Number(percent) || 0));

    if (!motion.enabled()) {
      el.style.width = target + '%';
      return;
    }

    el.style.width = '0%';
    window.gsap.to(el, {
      width: target + '%',
      duration: 0.8,
      ease: 'power3.out'
    });
  };

  // Garis grafik digambar dari kiri ke kanan, area menyusul perlahan.
  // Tujuannya menandai bahwa grafik adalah data waktu, bukan hiasan.
  motion.chart = function (svg) {
    if (!svg || !motion.enabled()) return;
    var line = svg.querySelector('.chart-line');
    var area = svg.querySelector('.chart-area');

    if (line && typeof line.getTotalLength === 'function') {
      var len = line.getTotalLength();
      if (len > 0) {
        window.gsap.fromTo(
          line,
          { strokeDasharray: len, strokeDashoffset: len },
          {
            strokeDashoffset: 0,
            duration: 0.7,
            ease: 'power2.out',
            clearProps: 'strokeDasharray,strokeDashoffset'
          }
        );
      }
    }

    if (area) {
      window.gsap.from(area, {
        opacity: 0,
        duration: 0.5,
        delay: 0.15,
        ease: 'power2.out',
        clearProps: 'opacity'
      });
    }
  };

  App.motion = motion;
})();
