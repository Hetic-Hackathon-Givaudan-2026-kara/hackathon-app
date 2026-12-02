/* src/intro.js */
/* Nota · V5.5 — opening logo motion (~1.1 s): the wordmark rises out of a blur, the lime dot drops in with a
   ripple, a hairline sweeps, then the night closes into the dot and reveals the app. Skipped for reduced motion
   and for automated browsers (add ?intro=1 to force it). Never blocks input. */
(function () {
  'use strict';
  try {
    var force = /[?&]intro=1\b/.test(location.search);
    var reduce =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!force && (reduce || navigator.webdriver)) return;
    var el = document.createElement('div');
    el.className = 'n-intro';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML =
      '<div class="n-intro__mark">' +
      'Nota'
        .split('')
        .map(function (c, i) {
          return '<span style="--i:' + i + '">' + c + '</span>';
        })
        .join('') +
      '<i class="n-intro__dot"></i><b class="n-intro__ring"></b></div><div class="n-intro__line"></div>';
    document.body.appendChild(el);
    var dot = el.querySelector('.n-intro__dot');
    // the timeline starts on the first painted frame (the app boots in the same task), so the motion is never eaten
    var start = function () {
      el.classList.add('is-play');
      setTimeout(function () {
        var r = dot.getBoundingClientRect();
        el.style.setProperty('--ix', r.left + r.width / 2 + 'px');
        el.style.setProperty('--iy', r.top + r.height / 2 + 'px');
        el.classList.add('is-out');
      }, 820);
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 1450);
    };
    requestAnimationFrame(function () {
      requestAnimationFrame(start);
    });
  } catch {
    /* the intro is decorative */
  }
})();
