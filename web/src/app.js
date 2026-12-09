/* src/app.js */
/* Nota V3 — client application (what Julien sees).
   Architecture: one in-memory `state`, one `go(view)` that repaints <main id="c-screen"> inside NotaMotion.transition(),
   click/input/keydown delegation on `data-act` / `data-in`, and small in-place painters for the live parts
   (composer understanding, history sheet, analysis card, volume read-out, routing banner) so they animate instead of
   re-rendering. Every V3 engine / motion function is feature-detected: the journey never breaks on a missing piece. */

import {
  $client,
  $main,
  $sales,
  $screen,
  CHECK_SVG,
  E,
  GUEST_KEY,
  I18N,
  LANGS,
  Mo,
  RM,
  STR,
  Store,
  buildFormats,
  company,
  contact,
  cssEsc,
  dec1,
  draft,
  esc,
  has,
  hideToast,
  i18nFn,
  ico,
  isExpert,
  isFinal,
  isGuest,
  itemRef,
  kbdHTML,
  lang,
  later,
  loc,
  newDraft,
  num,
  onLocale,
  orderById,
  orders,
  plain,
  reduced,
  regionCountry,
  regionId,
  regionObj,
  regions,
  reqById,
  requests,
  restoreSession,
  safe,
  saveSession,
  setRegion,
  state,
  syncStepper,
  t,
  teardown,
  toast,
  toastEl,
  tx,
} from './ui.js';
import { startVoice, stopVoice } from './voice.js';
import { analyseHTML, analyseMount, recommendFor } from './lab.js';
import {
  TRY,
  adjustText,
  countryName,
  homeHTML,
  homeMount,
  homeRefresh,
  homeRegionSwap,
  scrollToSub,
  trendsData,
  trendsMount,
  trendsPageHTML,
} from './views/home.js';
import {
  EXAMPLES,
  HIST_EX,
  U_MIN,
  answerQuestion,
  caretEnd,
  clampUnits,
  clar,
  clarifyHTML,
  clarifyMount,
  clearTaste,
  cmp,
  commitAnswer,
  companySearch,
  composerSubmit,
  dropNote,
  ensureProject,
  flavCard,
  focusSheet,
  gridGroups,
  histPick,
  historyOf,
  idcardHTML,
  markSug,
  needHTML,
  needMount,
  nextQ,
  onComposerInput,
  otherClose,
  otherOpen,
  paintAnalysis,
  paintCombo,
  paintComposer,
  paintHist,
  paintRight,
  paintSug,
  paintVolume,
  pairCommit,
  pairSet,
  pickCompany,
  projDone,
  projectChanged,
  projectDone,
  proposalsHTML,
  proposalsMount,
  reorderSame,
  resetHint,
  setComposerText,
  setUnits,
  skipToProject,
  studioClose,
  studioOpen,
  sugCommit,
  unitsAt,
} from './views/flow.js';
import {
  applyQty,
  doneHTML,
  doneMount,
  expertHTML,
  openOrderForm,
  ord,
  orderHTML,
  orderMount,
  paintOrder,
  parseQty,
  projectCells,
  requestHTML,
  sendExpert,
  sendOrder,
  sendSample,
} from './views/forms.js';
import {
  detailRefresh,
  fbTagFor,
  listHTML,
  listRefresh,
  listRowsHTML,
  orderDetailHTML,
  orderDetailMount,
  sampleHTML,
  sampleMount,
} from './views/tracking.js';

var guestSince = (function () {
  try {
    var v = +localStorage.getItem(GUEST_KEY);
    return v > 0 ? v : 0;
  } catch {
    return 0;
  }
})();

/* ───────────────────────── Router: one plain hash per client step + #givaudan (QA M1) ─────────────────────────
   Every screen change pushes #accueil, #besoin, #precisions… so browser Back / Forward move between steps; the journey
   (draft, screen, store actions) is snapshotted in sessionStorage and restored on reload. */
var HASH = {
  home: 'accueil',
  need: 'besoin',
  clarify: 'precisions',
  analyse: 'analyse',
  proposals: 'propositions',
  request: 'demande',
  sent: 'demande-envoyee',
  expert: 'expert',
  expertSent: 'expert-envoye',
  list: 'commandes',
  trends: 'tendances',
  sample: 'suivi',
  order: 'commande',
  orderDone: 'commande-envoyee',
  orderDetail: 'commande-suivi',
};
function safeId(id) {
  return String(id || '').replace(/[^A-Za-z0-9-]/g, '');
}
function hashOf(view) {
  var h = HASH[view] || 'accueil';
  if (view === 'sample' && state.requestId) h += '-' + safeId(state.requestId);
  if (view === 'orderDetail' && state.orderId) h += '-' + safeId(state.orderId);
  return '#' + h;
}
function parseHash(h) {
  h = String(h || '').replace(/^#/, '');
  if (!h || h === 'client') return null;
  if (h === 'givaudan') return { sales: true };
  if (h === 'demandes') return { view: 'list' }; // V6.4: « Mes demandes » became « Mes commandes »
  var views = Object.keys(HASH);
  for (var i = 0; i < views.length; i++)
    if (h === HASH[views[i]]) return { view: views[i] };
  if (h.indexOf('commande-suivi-') === 0)
    return { view: 'orderDetail', id: h.slice(15) };
  if (h.indexOf('suivi-') === 0) return { view: 'sample', id: h.slice(6) };
  return null;
}
function writeHash(view, replace) {
  var h = hashOf(view);
  if (location.hash === h) return;
  try {
    history[replace ? 'replaceState' : 'pushState'](null, '', h);
  } catch {
    /* file:// sandboxes */
  }
}
/* Can this screen be shown with the state we have? Otherwise the closest one that can. */
function viewFor(p) {
  var v = p.view,
    d = state.draft;
  if (v === 'sample') {
    if (p.id) state.requestId = p.id;
    return reqById(state.requestId) ? v : 'list';
  }
  if (v === 'orderDetail') {
    if (p.id) state.orderId = p.id;
    return orderById(state.orderId) ? v : 'list';
  }
  if (v === 'clarify' || v === 'expert') return d && d.text ? v : 'need';
  if (v === 'analyse') {
    if (d && d.q) {
      d.phase = 'project';
      return 'clarify';
    }
    return 'need';
  }
  if (v === 'proposals' || v === 'request')
    return d && d.q && d.project && d.project.done
      ? v
      : d && d.text
        ? 'clarify'
        : 'need';
  if (v === 'sent' || v === 'expertSent' || v === 'orderDone')
    return state.done ? v : 'home';
  if (v === 'order') return state.orderForm ? v : 'home';
  return v;
}
var salesMounted = false;
function showSales() {
  teardown();
  closeRegion(true);
  $client.hidden = true;
  $sales.hidden = false;
  if (window.NotaSales && typeof window.NotaSales.mount === 'function') {
    if (!salesMounted) {
      salesMounted = true;
      safe(function () {
        window.NotaSales.mount($sales);
      });
    }
  } else {
    $sales.innerHTML =
      '<div class="c-backstage-empty"><div><p class="ui-eyebrow">' +
      tx('backstage.k') +
      ' · ' +
      tx('backstage.v') +
      '</p>' +
      '<h1>' +
      tx('sales.title') +
      '</h1><p>' +
      tx('sales.body') +
      '</p>' +
      '<a class="ui-btn ui-btn--lime" href="#client">' +
      ico('arrowLeft') +
      tx('sales.back') +
      '</a></div></div>';
  }
  window.scrollTo(0, 0);
}
function route() {
  var p = parseHash(location.hash);
  if (p && p.sales) return showSales();
  if (salesMounted) {
    salesMounted = false;
    safe(function () {
      window.NotaSales.unmount();
    });
  }
  var was = $client.hidden;
  $sales.hidden = true;
  $client.hidden = false;
  if (p && p.view) {
    var v = viewFor(p);
    if (v !== state.view || (p.id && (v === 'sample' || v === 'orderDetail'))) {
      if (v === 'home' || v === 'list') state.lastStep = 0;
      return go(v, null, { fromHistory: true, replace: v !== p.view });
    }
  }
  if (was || !$screen.firstChild || state.stale) paint();
  writeHash(state.view, true);
}

function go(view, patch, opts) {
  opts = opts || {};
  if (patch)
    Object.keys(patch).forEach(function (k) {
      state[k] = patch[k];
    });
  var prev = state.view;
  state.view = view;
  if (FLOW[view]) state.flowView = view;
  if (
    view !== 'need' &&
    view !== 'clarify' &&
    view !== 'request' &&
    view !== 'expert'
  )
    clearUndo();
  if (!opts.fromHistory || opts.replace)
    writeHash(
      view,
      opts.replace ||
        prev === 'analyse' ||
        view === 'sent' ||
        view === 'expertSent' ||
        view === 'orderDone' ||
        prev === view,
    );
  saveSession();
  Mo.transition(function () {
    teardown();
    paint();
  });
}

function paint(opts) {
  opts = opts || {};
  state.stale = false;
  var v = VIEWS[state.view] || VIEWS.home;
  var landing = state.view === 'home';
  closeRegion(true);
  var immersive = state.view === 'need';
  $screen.classList.toggle('is-landing', landing);
  $screen.classList.toggle('is-immersive', immersive);
  if ($main) $main.classList.toggle('is-landing', landing || immersive);
  var shell = document.getElementById('view-client');
  if (shell) shell.setAttribute('data-view', state.view);
  try {
    $screen.innerHTML = v.html();
  } catch (err) {
    // never a dead end: a calm fallback with a way out
    if (window.console && console.warn)
      console.warn('[nota] screen', state.view, err);
    v = { nav: 'home' };
    $screen.classList.remove('is-landing', 'is-immersive');
    if ($main) $main.classList.remove('is-landing');
    $screen.innerHTML =
      '<div class="ui-card ui-card--dashed c-empty"><p>' +
      tx('err.screen') +
      '</p>' +
      '<p style="margin-top:16px"><button type="button" class="ui-btn ui-btn--ghost" data-act="quit">' +
      tx('common.backHome') +
      '</button></p></div>';
  }
  document.querySelectorAll('[data-nav]').forEach(function (b) {
    var on = b.getAttribute('data-nav') === v.nav;
    b.classList.toggle('is-active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  paintNav(v.nav);
  if (!opts.keepScroll) window.scrollTo(0, 0);
  syncStepper(v.step || 0);
  if (v.mount)
    safe(function () {
      v.mount($screen);
    });
  if (!opts.quiet) Mo.reveal($screen);
}
/* the sidebar: counts and the country of the trends, kept in step with the data and the region */
function paintNav(nav) {
  var side = document.querySelector('.c-side');
  if (!side) return;
  var act = 0;
  safe(function () {
    orders().forEach(function (o) {
      if (!isFinal(o)) act++;
    });
    requests().forEach(function (r) {
      if (!isFinal(r)) act++;
    });
  });
  side.querySelectorAll('[data-navcount="active"]').forEach(function (a) {
    a.textContent = act ? String(act) : '';
    a.hidden = !act;
  });
  var cn = side.querySelector('[data-navcountry]');
  if (cn) cn.textContent = countryName(regionCountry(regionObj()));
  var tab = listTabNow();
  side.querySelectorAll('[data-navsub]').forEach(function (b) {
    var v = b.getAttribute('data-view'),
      k = b.getAttribute('data-tab');
    var on =
      nav === (v === 'list' ? 'list' : 'trends') &&
      (v === 'list' ? k === tab : false);
    b.classList.toggle('is-on', on);
  });
  side.querySelectorAll('[data-navgrp]').forEach(function (g) {
    var id = g.getAttribute('data-navgrp'),
      open = navOpen(id);
    g.classList.toggle('is-open', open);
    var b = g.querySelector('[data-act="nav-grp"]');
    if (b) b.setAttribute('aria-expanded', String(open));
    var sub = g.querySelector('.c-nav__sub');
    if (sub) {
      if (open) sub.removeAttribute('inert');
      else sub.setAttribute('inert', '');
    }
  });
}
/* V6.5 — « Mes commandes » and « Tendances » open and close their sub-entries; the choice is remembered */
var NAV_KEY = 'nota.nav.v1',
  NAV_OPEN = null;
function navOpen(id) {
  if (!NAV_OPEN) {
    NAV_OPEN = { list: true, trends: true };
    try {
      var o = JSON.parse(localStorage.getItem(NAV_KEY) || 'null');
      if (o) {
        NAV_OPEN.list = o.list !== false;
        NAV_OPEN.trends = o.trends !== false;
      }
    } catch {
      /* storage off */
    }
  }
  return NAV_OPEN[id] !== false;
}
function setNavOpen(id, on) {
  navOpen(id);
  NAV_OPEN[id] = !!on;
  try {
    localStorage.setItem(NAV_KEY, JSON.stringify(NAV_OPEN));
  } catch {
    /* storage off */
  }
  paintNav((VIEWS[state.view] || {}).nav);
}
function listTabNow() {
  return state.listTab === 'done' ? 'done' : 'active';
}

/* ───────────────────────── View registry ───────────────────────── */
var VIEWS = {
  home: {
    nav: 'home',
    html: homeHTML,
    mount: homeMount,
    refresh: homeRefresh,
  },
  need: { nav: 'home', step: 1, html: needHTML, mount: needMount },
  clarify: { nav: 'home', step: 2, html: clarifyHTML, mount: clarifyMount },
  analyse: { nav: 'home', html: analyseHTML, mount: analyseMount },
  proposals: {
    nav: 'home',
    step: 3,
    html: proposalsHTML,
    mount: proposalsMount,
  },
  request: { nav: 'home', step: 4, html: requestHTML },
  sent: { nav: 'home', step: 5, html: doneHTML, mount: doneMount },
  expert: { nav: 'home', html: expertHTML },
  expertSent: { nav: 'home', html: doneHTML, mount: doneMount },
  list: { nav: 'list', html: listHTML, refresh: listRefresh },
  trends: { nav: 'trends', html: trendsPageHTML, mount: trendsMount },
  sample: {
    nav: 'list',
    html: sampleHTML,
    mount: sampleMount,
    refresh: detailRefresh,
  },
  order: { nav: 'list', html: orderHTML, mount: orderMount },
  orderDone: { nav: 'list', html: doneHTML, mount: doneMount },
  orderDetail: {
    nav: 'list',
    html: orderDetailHTML,
    mount: orderDetailMount,
    refresh: detailRefresh,
  },
};
var undoDraft = null;
function clearUndo() {
  if (undoDraft) {
    undoDraft = null;
    hideToast();
  }
}

/* ───────────────────────── Region selector (V4 §1): sidebar footer, popover / sheet ───────────────────────── */
var rsel = null;
function paintRegionButtons() {
  var r = regionObj();
  document.querySelectorAll('[data-region-btn]').forEach(function (b) {
    var c = b.querySelector('[data-region-country]'),
      l = b.querySelector('[data-region-lang]'),
      k = b.querySelector('[data-region-code]');
    if (c) c.textContent = r.countryLabel;
    if (l) l.textContent = r.langLabel;
    if (k) k.textContent = regionCountry(r);
    b.setAttribute(
      'aria-label',
      t('region.btn', { country: r.countryLabel, lang: r.langLabel }),
    );
  });
}
function regionMatches(query) {
  var q = plain(query).trim();
  if (!q) return regions();
  var s = i18nFn('search');
  if (s) {
    var hit = safe(function () {
      return s.call(I18N, q);
    }, null);
    if (Array.isArray(hit)) return hit;
  }
  return regions().filter(function (r) {
    var names = [r.countryLabel, r.langLabel, r.id].concat(
      LANGS.map(function (l, i) {
        var row = STR['country.' + regionCountry(r)];
        return row ? row[i] : '';
      }),
    );
    return names.some(function (n) {
      return plain(n)
        .split(/[^a-z0-9]+/)
        .some(function (w) {
          return w.indexOf(q) === 0;
        });
    });
  });
}
function regionListHTML(query) {
  var list = regionMatches(query),
    cur = regionId();
  if (!list.length)
    return '<p class="c-rpop__none">' + tx('region.none') + '</p>';
  var by = {};
  list.forEach(function (r) {
    (by[r.lang] = by[r.lang] || []).push(r);
  });
  return LANGS.filter(function (l) {
    return by[l];
  })
    .map(function (l) {
      var rs = by[l];
      return (
        '<div class="c-rpop__g" role="group" aria-labelledby="c-rg-' +
        l +
        '"><div class="c-rpop__gh" id="c-rg-' +
        l +
        '" lang="' +
        l +
        '">' +
        esc(rs[0].langLabel) +
        '</div>' +
        rs
          .map(function (r) {
            var local = countryName(regionCountry(r)),
              on = r.id === cur;
            return (
              '<div class="c-rpop__opt' +
              (on ? ' is-current' : '') +
              '" role="option" id="c-ro-' +
              esc(r.id) +
              '" aria-selected="' +
              on +
              '" data-act="region-pick" data-region="' +
              esc(r.id) +
              '">' +
              '<span class="c-rpop__c" lang="' +
              esc(r.locale || r.id) +
              '">' +
              esc(r.countryLabel) +
              '</span>' +
              (plain(local) !== plain(r.countryLabel)
                ? '<span class="c-rpop__alt">' + esc(local) + '</span>'
                : '<span class="c-rpop__alt"></span>') +
              '<span class="c-rpop__ck" aria-hidden="true">' +
              (on ? CHECK_SVG : '') +
              '</span></div>'
            );
          })
          .join('') +
        '</div>'
      );
    })
    .join('');
}
function openRegion(btn) {
  if (rsel) return closeRegion();
  var sheet = window.innerWidth <= 720;
  var pop = document.createElement('div');
  pop.className = 'c-rpop' + (sheet ? ' c-rpop--sheet' : '');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', sheet ? 'true' : 'false');
  pop.setAttribute('aria-labelledby', 'c-rpop-t');
  pop.setAttribute('lang', lang());
  pop.innerHTML =
    '<div class="c-rpop__h"><strong id="c-rpop-t">' +
    tx('region.title') +
    '</strong>' +
    '<button type="button" class="c-rpop__x" data-act="region-close" aria-label="' +
    tx('common.close') +
    '">' +
    ico('x', 'c-ico--16') +
    '</button></div>' +
    '<div class="c-rpop__search">' +
    ico('search', 'c-ico--16') +
    '<input type="text" class="c-rpop__in" data-rsearch role="combobox" aria-expanded="true" aria-controls="c-rlist" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="' +
    tx('region.search') +
    '" aria-label="' +
    tx('region.search') +
    '"></div>' +
    '<div class="c-rpop__list" id="c-rlist" role="listbox" aria-labelledby="c-rpop-t" data-rlist>' +
    regionListHTML('') +
    '</div>' +
    '<div class="c-rpop__foot"><p>' +
    tx('region.note') +
    '</p><small>' +
    kbdHTML('hint.region') +
    '</small></div>';
  var scrim = document.createElement('div');
  scrim.className = 'c-rscrim' + (sheet ? ' is-sheet' : '');
  scrim.setAttribute('data-act', 'region-close');
  document.body.appendChild(scrim);
  document.body.appendChild(pop);
  rsel = {
    pop: pop,
    scrim: scrim,
    btn: btn,
    input: pop.querySelector('[data-rsearch]'),
    list: pop.querySelector('[data-rlist]'),
    active: -1,
    sheet: sheet,
  };
  btn.setAttribute('aria-expanded', 'true');
  placeRegion();
  var opts = rsel.list.querySelectorAll('[role="option"]');
  rsel.active = Math.max(
    0,
    [].findIndex.call(opts, function (o) {
      return o.getAttribute('data-region') === regionId();
    }),
  );
  markRegion();
  requestAnimationFrame(function () {
    if (rsel) {
      pop.classList.add('is-open');
      scrim.classList.add('is-open');
    }
  });
  safe(function () {
    rsel.input.focus({ preventScroll: true });
  });
}
function placeRegion() {
  if (!rsel || rsel.sheet) return;
  var r = rsel.btn.getBoundingClientRect(),
    pop = rsel.pop;
  var w = Math.min(340, window.innerWidth - 24);
  pop.style.width = w + 'px';
  var left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
  pop.style.left = left + 'px';
  var above = r.top - 12,
    below = window.innerHeight - r.bottom - 12;
  if (above >= 360 || above > below) {
    pop.style.bottom = window.innerHeight - r.top + 8 + 'px';
    pop.style.top = 'auto';
    pop.style.maxHeight = Math.min(560, above - 8) + 'px';
    pop.classList.add('is-up');
  } else {
    pop.style.top = r.bottom + 8 + 'px';
    pop.style.bottom = 'auto';
    pop.style.maxHeight = Math.min(560, below - 8) + 'px';
    pop.classList.remove('is-up');
  }
}
function closeRegion(silent) {
  if (!rsel) return;
  var r = rsel;
  rsel = null;
  r.btn.setAttribute('aria-expanded', 'false');
  r.pop.classList.remove('is-open');
  r.scrim.classList.remove('is-open');
  setTimeout(
    function () {
      r.pop.remove();
      r.scrim.remove();
    },
    reduced() ? 0 : 200,
  );
  if (!silent)
    safe(function () {
      r.btn.focus({ preventScroll: true });
    });
}
function markRegion() {
  if (!rsel) return;
  var opts = rsel.list.querySelectorAll('[role="option"]');
  if (rsel.active >= opts.length) rsel.active = opts.length - 1;
  opts.forEach(function (o, i) {
    o.classList.toggle('is-active', i === rsel.active);
  });
  var a = opts[rsel.active];
  if (a) {
    rsel.input.setAttribute('aria-activedescendant', a.id);
    safe(function () {
      a.scrollIntoView({ block: 'nearest' });
    });
  } else rsel.input.removeAttribute('aria-activedescendant');
}
function pickRegion(id) {
  closeRegion();
  if (id && id !== regionId()) setRegion(id);
}

/* ───────────────────────── Language / region change: re-render in place, keep everything ───────────────────────── */
var curLang = lang(),
  curRegion = regionId();
function localiseStatic() {
  $client.querySelectorAll('[data-i18n]').forEach(function (n) {
    n.textContent = t(n.getAttribute('data-i18n'));
  });
  $client.querySelectorAll('[data-i18n-aria]').forEach(function (n) {
    n.setAttribute('aria-label', t(n.getAttribute('data-i18n-aria')));
  });
  var skip = document.querySelector('.c-skip[data-i18n]');
  if (skip) skip.textContent = t('skip');
  document.title = t('doc.title');
  if (document.documentElement.lang !== loc())
    document.documentElement.lang = loc();
}
function focusKey(el) {
  if (!el || !$screen.contains(el)) return null;
  if (el.id) return '#' + el.id;
  var din = el.getAttribute('data-in');
  if (din)
    return (
      '[data-in="' +
      din +
      '"]' +
      (el.getAttribute('data-field')
        ? '[data-field="' + el.getAttribute('data-field') + '"]'
        : '')
    );
  var act = el.getAttribute('data-act');
  if (!act) return null;
  var keys = [
    'data-value',
    'data-i',
    'data-id',
    'data-tab',
    'data-fb',
    'data-filter',
  ];
  for (var i = 0; i < keys.length; i++)
    if (el.hasAttribute(keys[i]))
      return (
        '[data-act="' +
        act +
        '"][' +
        keys[i] +
        '="' +
        cssEsc(el.getAttribute(keys[i])) +
        '"]'
      );
  return '[data-act="' + act + '"]';
}
function uiSnapshot() {
  var a = document.activeElement,
    s = { y: window.scrollY, focus: focusKey(a) };
  if (a && s.focus && typeof a.selectionStart === 'number')
    s.sel = [a.selectionStart, a.selectionEnd];
  if (cmp)
    s.cmp = {
      text: cmp.ta.value,
      anchorId: cmp.anchorId,
      picked: cmp.picked,
      dismissed: cmp.dismissed,
      forceSheet: cmp.forceSheet,
      histReady: cmp.histReady,
    };
  if (clar)
    state.restoreClar = { dedsOpen: clar.dedsOpen, filter: clar.filter };
  if (clar && clar.other && clar.other.input)
    s.other = { slot: clar.other.slot, text: clar.other.input.value };
  s.fiches = [].map.call(
    $screen.querySelectorAll('[data-act="fiche"][aria-expanded="true"]'),
    function (b) {
      return b.getAttribute('aria-controls');
    },
  );
  s.fb = [].map.call(
    $screen.querySelectorAll('[data-act="fb"][aria-pressed="true"]'),
    function (b) {
      return b.getAttribute('data-fb');
    },
  );
  return s;
}
function restoreUi(s) {
  if (s.cmp && cmp) {
    cmp.ta.value = s.cmp.text;
    cmp.anchorId = s.cmp.anchorId;
    cmp.picked = s.cmp.picked;
    cmp.dismissed = s.cmp.dismissed;
    cmp.forceSheet = s.cmp.forceSheet;
    cmp.histReady = s.cmp.histReady;
    cmp.histKey = '';
    onComposerInput(false);
    clearTimeout(cmp.timer);
    paintComposer(false);
  }
  if (s.other && clar) {
    var box = $screen.querySelector(
      '[data-other="' + cssEsc(s.other.slot) + '"]',
    );
    if (box && !box.querySelector('input')) otherOpen(box, true);
    if (clar.other && clar.other.input) {
      clar.other.input.value = s.other.text;
      paintSug();
    }
  }
  s.fiches.forEach(function (id) {
    var b = $screen.querySelector(
      '[data-act="fiche"][aria-controls="' + cssEsc(id) + '"]',
    );
    if (b) ACT.fiche(b);
  });
  if (s.fb.length)
    $screen.querySelectorAll('[data-act="fb"]').forEach(function (b) {
      b.setAttribute(
        'aria-pressed',
        String(s.fb.indexOf(b.getAttribute('data-fb')) >= 0),
      );
    });
  window.scrollTo(0, s.y);
  if (s.focus) {
    var el = $screen.querySelector(s.focus);
    if (el)
      safe(function () {
        el.focus({ preventScroll: true });
        if (s.sel && el.setSelectionRange)
          el.setSelectionRange(s.sel[0], s.sel[1]);
      });
  }
}
function relocalise(fade) {
  if (state.view === 'analyse') return; // the lab runs on; the next screen opens in the new language
  var d = state.draft;
  if (
    d &&
    d.rec &&
    d.q &&
    (state.view === 'proposals' || state.view === 'request')
  )
    d.rec = recommendFor(d); // same picks, new wording
  var snap = uiSnapshot();
  var run = function () {
    teardown();
    paint({ keepScroll: true, quiet: true });
    restoreUi(snap);
  };
  if (!fade || reduced()) return run();
  $client.classList.add('is-relocalising');
  setTimeout(function () {
    run();
    requestAnimationFrame(function () {
      $client.classList.remove('is-relocalising');
    });
  }, 150);
}
function onLocaleChange() {
  safe(paintUser);
  var nl = lang(),
    nr = regionId();
  if (nl === curLang && nr === curRegion) return;
  var langChanged = nl !== curLang;
  var SPELL = { 'en-US': 1, 'fr-CA': 1, 'de-CH': 1, 'de-AT': 1 };
  var spellChanged = !langChanged && (SPELL[nr] || SPELL[curRegion]); // en-GB ↔ en-US, Québec, Swiss/Austrian German
  curLang = nl;
  curRegion = nr;
  buildFormats();
  localiseStatic();
  paintRegionButtons();
  saveSession();
  if ($client.hidden) {
    state.stale = true;
    return;
  }
  if (langChanged) return relocalise(true);
  paintNav((VIEWS[state.view] || {}).nav);
  if (state.view === 'trends') {
    homeRegionSwap();
    if (spellChanged)
      later(function () {
        relocalise(false);
      }, 480);
  } else relocalise(false);
  toast(t('region.toast', { country: countryName(regionCountry()) }));
}

/* ───────────────────────── Actions (click delegation) ───────────────────────── */
var FLOW = { need: 1, clarify: 1, proposals: 1, request: 1, expert: 1 };
/* « Nouvelle demande » resumes a request in progress where it was left (QA m14); « Quitter » starts afresh. */
function startNew(mode) {
  var d = state.draft;
  if (d && !d.sentId && d.text && d.q && !mode) {
    var v =
      state.flowView && FLOW[state.flowView]
        ? viewFor({ view: state.flowView })
        : 'clarify';
    return go(v);
  }
  if (!d || d.sentId) state.draft = newDraft('');
  state.lastStep = 0;
  go('need', { startMode: mode || null });
}
/* the landing composer sits in the hero: bring it into view, then type */
function seedHome(text, instant) {
  if (state.view !== 'home' || !cmp) {
    state.seed = { text: text, instant: instant };
    return go('home');
  }
  var top = cmp.el.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight * 0.7)
    window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
  later(
    function () {
      setComposerText(text, { caret: true, instant: !!instant, fast: true });
    },
    top < 0 ? 380 : 0,
  );
}
function trendItem(el) {
  var d = state.trends || trendsData(),
    sec = d && d[el.getAttribute('data-scope')];
  return sec && sec.items ? sec.items[+el.getAttribute('data-i')] : null;
}
var ACT = {
  skip: function (el, ev) {
    ev.preventDefault();
    $screen.focus();
  },
  nav: function (el) {
    var view = el.getAttribute('data-view');
    if (view === 'need') return startNew(null);
    if (view === 'list') return go('list');
    state.lastStep = 0;
    go(view || 'home');
  },
  quit: function () {
    var d = state.draft;
    var u =
      d && d.text
        ? { draft: d, view: state.view, lastStep: state.lastStep }
        : null;
    state.draft = null;
    state.lastStep = 0;
    state.flowView = null;
    go('home');
    if (u)
      setTimeout(function () {
        undoDraft = u;
        toast(t('quit.toast'), { act: 'undo-quit', label: t('quit.undo') });
      }, 60);
  },
  'undo-quit': function () {
    var u = undoDraft;
    if (!u) return;
    undoDraft = null;
    hideToast();
    state.draft = u.draft;
    state.lastStep = 0;
    go(viewFor({ view: u.view }));
  },
  region: function (el) {
    openRegion(el);
  },
  'region-close': function () {
    closeRegion();
  },
  'region-pick': function (el) {
    pickRegion(el.getAttribute('data-region'));
  },
  'flow-back': function () {
    var d = draft();
    if (state.view === 'need') return go('home');
    if (state.view === 'clarify') {
      if (clar && clar.studio && clar.studio.h) return studioClose();
      if (
        clar &&
        clar.other &&
        !(
          clar.other.box.hasAttribute('data-other-search') &&
          !clar.other.input.value
        )
      )
        return otherClose();
      if (d.stack.length) {
        // undo the last answer (or leave the project panel) instead of leaving the step; the answer shows selected
        d.q = d.stack.pop();
        d.phase = 'questions';
        d.rec = null;
        d.preselect = (d.answers || []).pop() || null;
        if (d.preselect && d.preselect.slot === 'universe') d.universe = null;
        saveSession();
        paintAnalysis(false, null);
        paintRight(true);
        return;
      }
      return go('need');
    }
    if (state.view === 'proposals') {
      d.phase = 'project';
      return go('clarify');
    }
    if (state.view === 'request') return go('proposals');
    go('home');
  },
  step: function (el) {
    var n = +el.getAttribute('data-step'),
      d = draft();
    var at = (VIEWS[state.view] || {}).step || 0;
    if (!at || n >= at || at > 4) return;
    if (n === 1) go('need');
    else if (n === 2) {
      d.phase = nextQ(d.q) ? 'questions' : 'project';
      go('clarify');
    } else if (n === 3) go('proposals');
  },
  example: function (el) {
    var i = el.getAttribute('data-i');
    var k = i.charAt(0) === 'h' ? HIST_EX[+i.slice(1)] : EXAMPLES[+i];
    stopVoice(true);
    if (cmp) cmp.userTyped = false;
    setComposerText(t(k), { fast: true, caret: true });
  },
  try: function (el) {
    stopVoice(true);
    seedHome(t(TRY[+el.getAttribute('data-i')].text), false);
  },
  trend: function (el) {
    var it = trendItem(el);
    if (!it) return;
    stopVoice(true);
    seedHome(it.prefill || it.title, false);
  },
  adjust: function (el) {
    var o = orderById(el.getAttribute('data-id'));
    if (o) {
      stopVoice(true);
      seedHome(adjustText(o), true);
    }
  },
  mic: function () {
    startVoice();
  },
  'cmp-go': function () {
    composerSubmit();
  },
  'hist-pick': function (el) {
    histPick(el.getAttribute('data-id'));
  },
  'hist-none': function () {
    if (!cmp) return;
    cmp.dismissed = true;
    cmp.anchorId = null;
    cmp.picked = false;
    cmp.forceSheet = false;
    cmp.histKey = '';
    resetHint();
    paintHist(cmp.a);
    caretEnd();
  },
  'hist-change': function () {
    if (!cmp) return;
    cmp.forceSheet = true;
    cmp.histReady = true;
    cmp.histKey = '';
    paintHist(cmp.a);
    later(focusSheet, 60);
  },
  /* no such order: keep the sentence (or what the engine kept of it) and go on as a new request */
  'hist-new': function () {
    if (!cmp) return;
    var h = historyOf(cmp.a),
      nm = h && (h.noMatch || h.nomatch),
      rest = nm && typeof nm === 'object' ? nm.rest || nm.text : h && h.rest;
    cmp.dismissed = true;
    cmp.anchorId = null;
    cmp.picked = false;
    cmp.forceSheet = false;
    cmp.histKey = '';
    resetHint();
    if (rest && String(rest).trim()) {
      cmp.ta.value = String(rest).trim();
      onComposerInput(false);
      clearTimeout(cmp.timer);
    }
    paintComposer(true);
    caretEnd();
  },
  'edit-need': function () {
    go('need', { startMode: 'text' });
  },
  'chip-src': function (el) {
    var on = el.classList.contains('is-open');
    $screen.querySelectorAll('.c-understood.is-open').forEach(function (c) {
      c.classList.remove('is-open');
    });
    if (!on) el.classList.add('is-open');
  },
  'deds-more': function () {
    if (!clar) return;
    clar.dedsOpen = !clar.dedsOpen;
    paintAnalysis(false, null);
  },
  'grid-filter': function (el) {
    if (!clar) return;
    clar.filter = el.getAttribute('data-filter');
    var q = draft().phase === 'questions' ? nextQ(draft().q) : null;
    if (!q) return;
    var g = gridGroups(q).find(function (x) {
      return x.id === clar.filter;
    });
    var box = $screen.querySelector('[data-flavs]');
    if (!g || !box) return;
    el.parentNode
      .querySelectorAll('[data-act="grid-filter"]')
      .forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === el));
      });
    box.innerHTML = g.opts
      .map(function (o) {
        return flavCard(q, o);
      })
      .join('');
    if (!reduced()) {
      box.classList.remove('c-enter');
      void box.offsetWidth;
      box.classList.add('c-enter');
    }
    var tiles = box.querySelectorAll('.m-flavour');
    if (tiles.length && has('sheen') && !reduced()) {
      var sh = safe(function () {
        return RM.sheen(tiles, { strength: 1, sweep: false });
      }, null);
      if (sh) clar.rh.push(sh);
    }
  },
  answer: function (el) {
    answerQuestion(el, el.getAttribute('data-value'));
  },
  'pair-toggle': function (el) {
    pairSet(el.getAttribute('data-value'));
  },
  'pair-rm': function (el) {
    pairSet(el.getAttribute('data-value'), false);
  },
  'pair-commit': function () {
    pairCommit();
  },
  'taste-rm': function (el) {
    if (!clar || clar.busy) return;
    var d = draft(),
      ns = dropNote(d.q, el.getAttribute('data-note'));
    if (!ns) return;
    clar.busy = true;
    d.pairDraft = null;
    d.pairExtra = null;
    d.pairCustom = null;
    delete d.split;
    delete d.splitApp;
    commitAnswer(ns, null, 0, { slot: 'taste-clear', value: null });
  },
  'taste-clear': function () {
    if (!clar || clar.busy) return;
    var d = draft(),
      ns = clearTaste(d.q);
    if (!ns) return;
    clar.busy = true;
    d.tasteCleared = true;
    d.pairDraft = null;
    d.pairExtra = null;
    d.pairCustom = null;
    delete d.split;
    delete d.splitApp;
    commitAnswer(ns, null, 0, { slot: 'taste-clear', value: null });
  },
  'studio-open': function (el) {
    studioOpen(el.getAttribute('data-value') || null);
  },
  account: function (el) {
    openAccount(el);
  },
  'proj-contact': function (el) {
    var d = draft(),
      sec = el.closest('[data-psec="company"]');
    if (!sec) return;
    var open = !sec.classList.contains('is-edit');
    if (!open && !projDone(d.project || {}).company) return;
    d.contactEdit = open;
    sec.classList.toggle('is-edit', open);
    el.setAttribute('aria-expanded', String(open));
    el.querySelector('span').textContent = t(
      open ? 'req.finish' : 'common.edit',
    );
    if (!open) {
      var card = sec.querySelector('[data-idcard]');
      if (card) card.innerHTML = idcardHTML(d.project || {});
    } else {
      var first = sec.querySelector('input');
      if (first)
        safe(function () {
          first.focus({ preventScroll: true });
        });
    }
  },
  'skip-q': function (el) {
    answerQuestion(el, null);
  },
  'see-props': skipToProject,
  'other-open': function (el) {
    otherOpen(el.closest('[data-other]'));
  },
  'other-close': function () {
    otherClose();
  },
  'other-ok': function () {
    if (clar && clar.other)
      sugCommit(
        clar.other.active >= 0 && clar.other.active < clar.other.results.length
          ? clar.other.active
          : null,
      );
  },
  'sug-pick': function (el) {
    sugCommit(+el.getAttribute('data-i'));
  },
  'sug-free': function () {
    sugCommit(null);
  },
  stage: function (el) {
    var p = draft().project;
    if (!p) return;
    var v = el.getAttribute('data-value');
    p.stage = p.stage === v ? null : v;
    p.stageDeduced = false;
    p.stageTouched = true;
    el.parentNode.querySelectorAll('.ui-chip').forEach(function (b) {
      b.setAttribute(
        'aria-pressed',
        String(b.getAttribute('data-value') === p.stage),
      );
    });
    var tag = $screen.querySelector('[data-stage-tag]');
    if (tag) tag.hidden = true;
    projectChanged();
  },
  horizon: function (el) {
    var p = draft().project;
    if (!p) return;
    var v = el.getAttribute('data-value');
    p.horizon = p.horizon === v ? null : v;
    el.parentNode.querySelectorAll('.ui-chip').forEach(function (b) {
      b.setAttribute(
        'aria-pressed',
        String(b.getAttribute('data-value') === p.horizon),
      );
    });
    projectChanged();
  },
  'quick-units': function (el) {
    setUnits(+el.getAttribute('data-value'));
  },
  'unit-format': function (el) {
    var p = draft().project;
    if (!p) return;
    p.unitFormatId = el.getAttribute('data-value');
    paintVolume(true);
    projectChanged();
  },
  'company-pick': function (el) {
    if (clar && clar.proj)
      pickCompany(clar.proj.results[+el.getAttribute('data-i')]);
  },
  'project-done': function () {
    projectDone(true);
  },
  'project-unknown': function () {
    projectDone(false);
  },
  fiche: function (el) {
    var open = el.getAttribute('aria-expanded') !== 'true';
    el.setAttribute('aria-expanded', String(open));
    var panel = document.getElementById(el.getAttribute('aria-controls'));
    if (panel) panel.classList.toggle('is-open', open);
    el.querySelector('span').textContent = t(
      open ? 'prop.sheetHide' : 'prop.sheet',
    );
  },
  gloss: function (el) {
    var open = el.getAttribute('aria-expanded') !== 'true';
    el.setAttribute('aria-expanded', String(open));
    var def = document.getElementById(el.getAttribute('aria-controls'));
    if (def) def.classList.toggle('is-open', open);
  },
  'ask-sample': function (el) {
    var d = draft();
    d.pick = +el.getAttribute('data-i') || 0;
    if (!d.project) ensureProject(d);
    go('request');
  },
  'reorder-same': reorderSame,
  'change-ref': function () {
    go('proposals');
  },
  'to-expert': function () {
    go('expert', { expertReason: 'choice' });
  },
  'expert-back': function () {
    var d = draft();
    if (state.expertReason === 'none' || !d.rec || d.rec.none) {
      d.phase = 'project';
      state.lastStep = 0;
      go('clarify');
    } else go('proposals');
  },
  'send-expert': sendExpert,
  'proj-edit': function (el) {
    var box = $screen.querySelector('[data-projedit]');
    var open = box.hidden;
    box.hidden = !open;
    draft().projEditOpen = open;
    el.setAttribute('aria-expanded', String(open));
    $screen.querySelector('[data-proj-edit-label]').textContent = t(
      open ? 'req.finish' : 'common.edit',
    );
    if (open) {
      box.classList.add('c-enter');
      var i = box.querySelector('input');
      if (i) i.focus();
    }
  },
  'send-sample': sendSample,
  tab: function (el) {
    state.listTab = el.getAttribute('data-tab');
    paintNav('list');
    $screen.querySelectorAll('.c-tab').forEach(function (x) {
      x.setAttribute('aria-selected', String(x === el));
    });
    var panel = $screen.querySelector('[data-rows]');
    panel.setAttribute('aria-labelledby', el.id);
    panel.innerHTML = listRowsHTML();
    if (panel.firstElementChild)
      panel.firstElementChild.classList.add('c-enter');
    saveSession();
  },
  'open-request': function (el) {
    go('sample', { requestId: el.getAttribute('data-id') });
  },
  'open-order': function (el) {
    go('orderDetail', { orderId: el.getAttribute('data-id') });
  },
  /* a section of the sidebar: the first click opens it and shows its page, a click on the open section closes it */
  'nav-grp': function (el) {
    var g = el.getAttribute('data-grp'),
      v = el.getAttribute('data-view'),
      here = (VIEWS[state.view] || {}).nav === g;
    if (window.innerWidth <= 900) {
      if (!here) go(v);
      return;
    }
    if (navOpen(g) && here) return setNavOpen(g, false);
    setNavOpen(g, true);
    if (!here) {
      state.lastStep = 0;
      go(v);
    }
  },
  /* sidebar sub-entries: « En cours » / « Terminées », « Tendances · pays » / « Monde » */
  'nav-sub': function (el) {
    var v = el.getAttribute('data-view'),
      k = el.getAttribute('data-tab');
    if (v === 'list') {
      state.listTab = k;
      if (state.view === 'list') {
        var b = $screen.querySelector('.c-tab[data-tab="' + cssEsc(k) + '"]');
        if (b) ACT.tab(b);
        return;
      }
      return go('list');
    }
    state.navSub = k;
    if (state.view === v) return scrollToSub($screen);
    go(v);
  },
  advance: function (el) {
    safe(function () {
      Store.advance(el.getAttribute('data-id'));
    });
    refreshLive();
  },
  fb: function (el) {
    el.setAttribute(
      'aria-pressed',
      String(el.getAttribute('aria-pressed') !== 'true'),
    );
    var saved = $screen.querySelector('[data-saved]');
    if (saved) saved.hidden = true;
  },
  'fb-save': function (el) {
    var tags = [].map.call(
      $screen.querySelectorAll('[data-act="fb"][aria-pressed="true"]'),
      function (b) {
        return fbTagFor(+b.getAttribute('data-fb'));
      },
    );
    var saved = $screen.querySelector('[data-saved]');
    if (!tags.length) {
      saved.hidden = false;
      saved.style.color = 'var(--text-2)';
      saved.querySelector('span').textContent = t('fb.pick');
      return;
    }
    safe(function () {
      Store.setFeedback(el.getAttribute('data-id'), tags);
    });
    saved.style.color = '';
    saved.querySelector('span').textContent = t('fb.saved');
    saved.hidden = false;
    saved.classList.remove('c-enter');
    void saved.offsetWidth;
    saved.classList.add('c-enter');
  },
  'order-ref': function (el) {
    var r = reqById(el.getAttribute('data-id'));
    if (r) openOrderForm(r.refId || (itemRef(r) || {}).id, r.id);
  },
  reorder: function (el) {
    var refId = el.getAttribute('data-ref'),
      o = orderById(el.getAttribute('data-order'));
    if (o)
      return openOrderForm(refId, null, true, {
        qtyKg: o.qtyKg,
        packKg: o.packKg,
        fromOrder: o.id,
      });
    var req = requests().find(function (r) {
      return r.refId === refId && !isExpert(r);
    });
    openOrderForm(refId, req ? req.id : null, true);
  },
  'order-back': function () {
    var f = state.orderForm;
    if (f && f.requestId) return go('sample', { requestId: f.requestId });
    if (f && f.back === 'proposals' && state.draft && state.draft.rec)
      return go('proposals');
    if (f && f.back === 'orderDetail') return go('orderDetail');
    go('home');
  },
  'o-step': function (el) {
    var f = state.orderForm;
    if (!f) return;
    var step = f.packKg || 1,
      dir = +el.getAttribute('data-dir');
    var base = f.qtyError ? 0 : f.qtyKg;
    var q = Math.round((base + dir * step) / step) * step;
    f.packManual = true;
    applyQty(f, Math.max(step, q));
    ord.root.querySelector('[data-oqty]').value = dec1(f.qtyKg);
    paintOrder(true);
    saveSession();
  },
  'o-suggest': function () {
    var f = state.orderForm;
    if (!f || !ord || !ord.suggest) return;
    f.packManual = false;
    f.packKg = ord.suggest.packKg;
    applyQty(f, ord.suggest.qtyKg);
    ord.root.querySelector('[data-oqty]').value = dec1(f.qtyKg);
    paintOrder(true);
    saveSession();
  },
  'send-order': sendOrder,
};

/* ───────────────────────── Inputs (input delegation) ───────────────────────── */
var IN = {
  need: function () {
    if (cmp) cmp.userTyped = true;
    onComposerInput(true);
  },
  other: function () {
    paintSug();
  },
  company: function (el) {
    companySearch(el);
  },
  pc: function (el) {
    var p = draft().project;
    if (!p) return;
    p.contact = Object.assign({}, p.contact);
    p.contact[el.getAttribute('data-field')] = el.value.trim();
    projectChanged();
  },
  range: function (el) {
    setUnits(unitsAt(+el.value / 1000), { keepRange: true });
  },
  units: function (el) {
    var v = parseInt(String(el.value).replace(/\D/g, ''), 10);
    if (v >= U_MIN) setUnits(v, { keepInput: true });
  },
  'req-note': function (el) {
    draft().note = el.value;
    saveSession();
  },
  'req-addr': function (el) {
    draft().address = el.value;
    saveSession();
  },
  'ex-note': function (el) {
    draft().expertNote = el.value;
    saveSession();
  },
  'pe-company': function (el) {
    var p = draft().project;
    p.companyName = el.value.trim();
    p.company =
      (E.COMPANIES || []).find(function (c) {
        return c.name.toLowerCase() === p.companyName.toLowerCase();
      }) || null;
    repaintProjCells();
  },
  'pe-contact': function (el) {
    var p = draft().project;
    p.contact = Object.assign({}, p.contact, { name: el.value.trim() });
    repaintProjCells();
  },
  'pe-units': function (el) {
    var p = draft().project,
      v = parseInt(String(el.value).replace(/\D/g, ''), 10);
    if (v > 0) {
      p.unitsPerYear = clampUnits(v);
      p.volumeKnown = true;
      p.touchedUnits = true;
      p.fromText = false;
    } else p.volumeKnown = false;
    repaintProjCells();
  },
  'o-qty': function (el) {
    var f = state.orderForm;
    if (!f) return;
    var v = parseQty(el.value);
    if (!v) {
      f.qtyError = true;
      f.rawQty = el.value;
    } else {
      f.rawQty = null;
      applyQty(f, v);
    }
    paintOrder(true);
    saveSession();
  },
  'o-pack': function (el) {
    var f = state.orderForm;
    if (!f) return;
    f.packManual = true;
    f.packKg = parseFloat(el.value);
    if (!f.qtyError) applyQty(f, f.typedQty || f.qtyKg);
    paintOrder(true);
    saveSession();
  },
  'o-addr': function (el) {
    if (state.orderForm) {
      state.orderForm.address = el.value;
      saveSession();
    }
  },
  'o-ref': function (el) {
    if (state.orderForm) {
      state.orderForm.internalRef = el.value;
      saveSession();
    }
  },
  rsearch: function () {},
};
function repaintProjCells() {
  var box = $screen.querySelector('[data-projcells]');
  if (box) box.innerHTML = projectCells(draft());
  saveSession();
}
function onInput(ev) {
  var el = ev.target;
  if (rsel && el === rsel.input) {
    rsel.list.innerHTML = regionListHTML(el.value);
    rsel.active = 0;
    markRegion();
    return;
  }
  var name = el && el.getAttribute && el.getAttribute('data-in');
  if (name && IN[name]) IN[name](el, ev);
}

/* ───────────────────────── Keyboard ───────────────────────── */
function rovingMove(list, el, dir) {
  var arr = [].slice.call(list),
    i = arr.indexOf(el);
  if (i < 0 || !arr.length) return;
  var next = arr[(i + dir + arr.length) % arr.length];
  arr.forEach(function (x) {
    x.setAttribute('tabindex', x === next ? '0' : '-1');
  });
  next.focus();
}

/* ───────────────────────── Live store updates ───────────────────────── */
function refreshLive() {
  if ($client.hidden) return;
  var v = VIEWS[state.view];
  if (v && v.refresh)
    safe(function () {
      v.refresh();
    });
  safe(function () {
    paintNav(v && v.nav);
  });
}

/* ───────────────────────── Boot ───────────────────────── */
/* V5 — the sidebar can be hidden and brought back (button, ⌘/Ctrl + B); the choice is remembered */
/* V5 — 1…9 answer the current question (the option cards carry their number) */
function digitPick(e) {
  if (
    state.view !== 'clarify' ||
    !clar ||
    clar.busy ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey
  )
    return;
  if (clar.studio && clar.studio.h) return; // the dosing studio is open over the orbit
  var tg = e.target;
  if (
    tg &&
    (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))
  )
    return;
  var n = /^[1-9]$/.test(e.key) ? +e.key : 0;
  if (!n) return;
  var qs = $screen.querySelector('[data-question]');
  if (!qs) return;
  var list = qs.querySelectorAll(
    '.c-pcard, .c-mode, .c-flav, .m-orbit__sat, .c-pair',
  );
  var el = list[n - 1];
  if (!el) return;
  e.preventDefault();
  el.click();
}
function paintUser() {
  var c = contact(),
    co = company(),
    g = isGuest();
  var n = document.querySelector('[data-user-name]'),
    k = document.querySelector('[data-user-company]'),
    av = document.querySelector('.c-user__avatar');
  var box = document.querySelector('.c-user');
  if (box) box.classList.toggle('is-guest', g);
  if (n)
    n.textContent = g ? t('acct.guest') : c.name || c.short || 'Julien Martin';
  if (k) k.textContent = g ? t('acct.guestSub') : co.name || '';
  if (av) av.textContent = g ? '?' : (c.short || c.name || 'J').charAt(0);
  var b = document.querySelector('.c-user__btn');
  if (b)
    b.setAttribute(
      'aria-label',
      t('acct.menu') + ' · ' + (n ? n.textContent : ''),
    );
}
var acctMenu = null;
function closeAccount() {
  if (!acctMenu) return;
  var m = acctMenu;
  acctMenu = null;
  m.el.classList.remove('is-open');
  setTimeout(function () {
    if (m.el.parentNode) m.el.parentNode.removeChild(m.el);
  }, 200);
  document.removeEventListener('pointerdown', m.out, true);
  document.removeEventListener('keydown', m.key, true);
  m.btn.setAttribute('aria-expanded', 'false');
}
function openAccount(btn) {
  if (acctMenu) {
    closeAccount();
    return;
  }
  var demo = Store.account || {},
    dc = demo.contact || {},
    dco = demo.company || {};
  var el = document.createElement('div');
  el.className = 'c-acct';
  el.setAttribute('role', 'menu');
  el.innerHTML = isGuest()
    ? '<p class="c-acct__k">' +
      tx('acct.as') +
      '</p>' +
      '<button type="button" class="c-acct__who" role="menuitem" data-acct="in"><span class="c-user__avatar" aria-hidden="true">' +
      esc((dc.short || dc.name || 'J').charAt(0)) +
      '</span><span><strong>' +
      esc(dc.name || 'Julien Martin') +
      '</strong><small>' +
      esc([dco.name, dc.email].filter(Boolean).join(' · ')) +
      '</small></span>' +
      ico('arrowRight', 'c-ico--18') +
      '</button>' +
      '<p class="c-acct__note">' +
      tx('acct.demo') +
      '</p>'
    : '<div class="c-acct__me"><span class="c-user__avatar" aria-hidden="true">' +
      esc((dc.short || dc.name || 'J').charAt(0)) +
      '</span><span><strong>' +
      esc(dc.name || '') +
      '</strong><small>' +
      esc(dc.email || '') +
      '</small></span></div>' +
      '<button type="button" class="c-acct__out" role="menuitem" data-acct="out"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4.5H5.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H8M12 6.5 15.5 10 12 13.5M15.5 10H8"/></svg>' +
      tx('acct.out') +
      '</button>';
  document.body.appendChild(el);
  var r = btn.getBoundingClientRect(),
    mobile = window.innerWidth <= 900;
  el.style.left =
    Math.max(
      8,
      Math.min(window.innerWidth - 288, mobile ? r.right - 280 : r.left),
    ) + 'px';
  if (mobile) el.style.top = r.bottom + 8 + 'px';
  else el.style.bottom = window.innerHeight - r.top + 8 + 'px';
  requestAnimationFrame(function () {
    el.classList.add('is-open');
  });
  var out = function (e) {
    if (!el.contains(e.target) && !btn.contains(e.target)) closeAccount();
  };
  var key = function (e) {
    if (e.key === 'Escape') {
      closeAccount();
      btn.focus();
    }
  };
  document.addEventListener('pointerdown', out, true);
  document.addEventListener('keydown', key, true);
  el.addEventListener('click', function (e) {
    var b = e.target.closest('[data-acct]');
    if (!b) return;
    var inn = b.getAttribute('data-acct') === 'in';
    closeAccount();
    setGuest(!inn);
  });
  acctMenu = { el: el, btn: btn, out: out, key: key };
  btn.setAttribute('aria-expanded', 'true');
  var f = el.querySelector('button');
  if (f)
    safe(function () {
      f.focus({ preventScroll: true });
    });
}
function setGuest(on) {
  var shell = document.getElementById('view-client');
  var apply = function () {
    guestSince = on ? Date.now() : 0;
    try {
      if (on) localStorage.setItem(GUEST_KEY, String(guestSince));
      else localStorage.removeItem(GUEST_KEY);
    } catch {
      /* private mode */
    }
    state.draft = null;
    state.done = null;
    state.homeText = '';
    paintUser();
    state.view = 'home';
    writeHash('home', true);
    teardown();
    paint();
    toast(
      on
        ? t('acct.bye')
        : t('acct.hello', { name: contact().short || contact().name || '' }),
    );
  };
  if (!on && shell && !reduced()) {
    shell.classList.add('is-signing');
    var veil = document.createElement('div');
    veil.className = 'c-signin';
    veil.innerHTML =
      '<span class="c-signin__ring" aria-hidden="true"></span><span>' +
      tx('acct.signing') +
      '</span>';
    document.body.appendChild(veil);
    requestAnimationFrame(function () {
      veil.classList.add('is-in');
    });
    setTimeout(function () {
      apply();
      veil.classList.remove('is-in');
      setTimeout(function () {
        veil.remove();
        shell.classList.remove('is-signing');
      }, 500);
    }, 900);
  } else apply();
}
function sideInit() {
  document.addEventListener('keydown', digitPick);
  var shell = document.getElementById('view-client'),
    inner = shell && shell.querySelector('.c-side__in'),
    main = shell && shell.querySelector('.c-main');
  if (!inner || !main) return;
  var PANEL =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="3"/><path d="M8 4v12"/></svg>';
  var close = document.createElement('button');
  close.type = 'button';
  close.className = 'c-sidetoggle';
  close.innerHTML = PANEL;
  var open = document.createElement('button');
  open.type = 'button';
  open.className = 'c-sideopen';
  open.innerHTML =
    PANEL +
    '<span class="c-brand__mark" aria-hidden="true"><i></i><i></i></span>';
  inner.insertBefore(close, inner.firstChild);
  main.insertBefore(open, main.firstChild);
  var key = 'nota.v5.side';
  var set = function (closed, user) {
    shell.classList.toggle('is-side-closed', closed);
    close.setAttribute('aria-expanded', String(!closed));
    open.setAttribute('aria-expanded', String(!closed));
    open.hidden = !closed;
    open.tabIndex = closed ? 0 : -1;
    if (user) {
      try {
        localStorage.setItem(key, closed ? '1' : '0');
      } catch {
        /* private mode */
      }
      safe(function () {
        (closed ? open : close).focus({ preventScroll: true });
      });
    }
  };
  var label = function () {
    close.setAttribute('aria-label', t('side.close'));
    close.title = t('side.close') + ' (⌘/Ctrl + B)';
    open.setAttribute('aria-label', t('side.open'));
    open.title = t('side.open') + ' (⌘/Ctrl + B)';
  };
  label();
  onLocale(label);
  close.addEventListener('click', function () {
    set(true, true);
  });
  open.addEventListener('click', function () {
    set(false, true);
  });
  document.addEventListener('keydown', function (e) {
    if (
      !(e.metaKey || e.ctrlKey) ||
      e.altKey ||
      e.shiftKey ||
      String(e.key).toLowerCase() !== 'b'
    )
      return;
    var tg = e.target,
      typing =
        tg &&
        (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName));
    if (typing || shell.hidden) return;
    e.preventDefault();
    set(!shell.classList.contains('is-side-closed'), true);
  });
  var saved = '0';
  try {
    saved = localStorage.getItem(key) || '0';
  } catch {
    /* ignore */
  }
  set(saved === '1', false);
}

/* Démarrage (anciennement le corps de l'IIFE) : sans écran, moteur ou store, l'interface ne démarre pas. */
function start() {
  if (!$screen || !E || !Store) return;
  window.addEventListener('resize', function () {
    if (rsel) {
      if (window.innerWidth <= 720 !== rsel.sheet) closeRegion(true);
      else placeRegion();
    }
  });

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    // close floating bits when clicking elsewhere
    if (
      clar &&
      clar.proj &&
      !(ev.target.closest && ev.target.closest('[data-combo]'))
    )
      safe(function () {
        paintCombo(false);
      });
    if (!el || el.disabled) return;
    var inPop = rsel && rsel.pop.contains(el);
    if (
      !$client.contains(el) &&
      !el.classList.contains('c-skip') &&
      !inPop &&
      !(toastEl && toastEl.contains(el)) &&
      !el.classList.contains('c-rscrim')
    )
      return;
    var fn = ACT[el.getAttribute('data-act')];
    if (fn) fn(el, ev);
  });
  document.addEventListener('input', onInput);
  document.addEventListener('change', function (ev) {
    var el = ev.target,
      name = el && el.getAttribute && el.getAttribute('data-in');
    if (name === 'o-pack') onInput(ev);
    if (name === 'units') {
      var p = draft().project;
      if (p && p.volumeKnown && p.unitsPerYear) el.value = num(p.unitsPerYear);
    }
    if (name === 'o-qty' && state.orderForm && !state.orderForm.qtyError)
      el.value = dec1(state.orderForm.qtyKg);
    if (name === 'pe-units') {
      var pp = draft().project;
      if (pp && pp.volumeKnown) el.value = num(pp.unitsPerYear);
    }
  });
  document.addEventListener('keydown', function (ev) {
    var el = ev.target;
    if (!el || !el.hasAttribute) return;
    // region selector: ↑/↓ browse, Entrée choose, Échap close, typing filters (type-ahead)
    if (rsel && rsel.pop.contains(el)) {
      var opts = rsel.list.querySelectorAll('[role="option"]'),
        n0 = opts.length;
      if (ev.key === 'ArrowDown' && n0) {
        ev.preventDefault();
        rsel.active = (rsel.active + 1) % n0;
        markRegion();
      } else if (ev.key === 'ArrowUp' && n0) {
        ev.preventDefault();
        rsel.active = (rsel.active - 1 + n0) % n0;
        markRegion();
      } else if (ev.key === 'Home' && n0 && el !== rsel.input) {
        ev.preventDefault();
        rsel.active = 0;
        markRegion();
      } else if (ev.key === 'End' && n0 && el !== rsel.input) {
        ev.preventDefault();
        rsel.active = n0 - 1;
        markRegion();
      } else if (ev.key === 'Enter') {
        if (ev.isComposing) return;
        ev.preventDefault();
        var a = opts[rsel.active];
        if (a) pickRegion(a.getAttribute('data-region'));
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeRegion();
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        safe(function () {
          (el === rsel.input
            ? rsel.pop.querySelector('.c-rpop__x')
            : rsel.input
          ).focus();
        });
      }
      return;
    }
    if (
      el.hasAttribute('data-region-btn') &&
      (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')
    ) {
      ev.preventDefault();
      openRegion(el);
      return;
    }
    // company combobox
    if (el.hasAttribute('data-company') && clar && clar.proj) {
      var pr = clar.proj,
        n = pr.results.length;
      if (ev.key === 'ArrowDown' && n) {
        ev.preventDefault();
        pr.active = (pr.active + 1) % n;
        paintCombo(true);
      } else if (ev.key === 'ArrowUp' && n) {
        ev.preventDefault();
        pr.active = (pr.active - 1 + n) % n;
        paintCombo(true);
      } else if (ev.key === 'Enter' && pr.active >= 0) {
        ev.preventDefault();
        pickCompany(pr.results[pr.active]);
      } else if (ev.key === 'Escape') paintCombo(false);
      return;
    }
    // « Autre… » combobox: ↑/↓/Entrée/Échap
    if (el.hasAttribute('data-other-input') && clar && clar.other) {
      var o = clar.other,
        total = o.results.length + (o.input.value.trim() ? 1 : 0);
      if (ev.key === 'ArrowDown' && total) {
        ev.preventDefault();
        o.active = (o.active + 1 + total) % total;
        markSug();
      } else if (ev.key === 'ArrowUp' && total) {
        ev.preventDefault();
        o.active = (o.active - 1 + total) % total;
        markSug();
      } else if (ev.key === 'Enter') {
        if (ev.isComposing || ev.keyCode === 229) return;
        ev.preventDefault();
        sugCommit(
          o.active >= 0 && o.active < o.results.length ? o.active : null,
        );
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        otherClose();
      }
      return;
    }
    // history sheet rows: ↑/↓ move, Échap back to the text (Entrée = the button itself)
    if (el.hasAttribute('data-hist-row') && cmp) {
      var rows = cmp.histBody.querySelectorAll('[data-hist-row]');
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        rovingMove(rows, el, 1);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        rovingMove(rows, el, -1);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        caretEnd();
      }
      return;
    }
    // Entrée validates a description field, Maj + Entrée makes a new line (never while an IME is composing)
    if (ev.key === 'Enter' && el.getAttribute('data-enter') === 'submit') {
      if (ev.isComposing || ev.keyCode === 229 || ev.shiftKey) return;
      ev.preventDefault();
      var name = el.getAttribute('data-in');
      if (name === 'need') composerSubmit();
      else if (name === 'req-note') sendSample();
      else if (name === 'ex-note') sendExpert();
      return;
    }
    // from the composer, ↓ at the end of the text reaches the open sheet
    if (
      ev.key === 'ArrowDown' &&
      el.hasAttribute('data-need') &&
      cmp &&
      cmp.histMode === 'sheet' &&
      el.selectionStart === el.value.length
    ) {
      ev.preventDefault();
      focusSheet();
      return;
    }
    if (ev.key === 'Escape') {
      $screen.querySelectorAll('.c-understood.is-open').forEach(function (c) {
        c.classList.remove('is-open');
      });
      if (cmp && cmp.voice) stopVoice(false);
    }
  });
  if (typeof Store.subscribe === 'function')
    Store.subscribe(function () {
      refreshLive();
    });
  (function boot() {
    paintUser();
    if (!I18N) {
      try {
        var saved = localStorage.getItem('nota.region');
        if (saved && regionObj(saved).id === saved) setRegion(saved);
      } catch {
        /* ignore */
      }
    }
    restoreSession();
    curLang = lang();
    curRegion = regionId();
    buildFormats();
    localiseStatic();
    paintRegionButtons();
    onLocale(onLocaleChange);
    sideInit();
    window.addEventListener('hashchange', route);
    var p = parseHash(location.hash);
    if (p && p.view) state.view = viewFor(p);
    if (p && p.sales) {
      route();
      return;
    }
    paint();
    route();
  })();
}
start();

export { VIEWS, go, guestSince, listTabNow, paintNav };
