/* Nota — écran d'accueil : composeur, commandes à refaire, suivi, tendances. */

import {
  $screen,
  E,
  I18N,
  Mo,
  RM,
  STR,
  T,
  ago,
  asDate,
  company,
  contact,
  createdAt,
  day,
  dayLong,
  esc,
  has,
  i18nFn,
  ico,
  isExpert,
  isFinal,
  isGuest,
  itemName,
  itemNo,
  itemRef,
  kg,
  label,
  laneLabels,
  laneOf,
  lang,
  later,
  no,
  noteById,
  orders,
  own,
  reduced,
  regionCountry,
  regionId,
  regionObj,
  requests,
  safe,
  state,
  statusLabel,
  statusPill,
  stepLabel,
  t,
  th,
  tl,
  tlAt,
  tlIndex,
  tx,
} from '../ui.js';
import { startVoice } from '../voice.js';
import {
  cmp,
  composerHTML,
  mountComposer,
  onComposerInput,
  paintComposer,
  recentOrders,
  setComposerText,
} from '../views/flow.js';

/* ───────────────────────── Accueil — landing of the platform ───────────────────────── */
var TRY = [
  { key: 'try.1', text: 'ex.demo', icon: 'spark' },
  { key: 'try.2', text: 'ex.hist1', icon: 'history' },
  { key: 'try.3', text: 'ex.hist2', icon: 'history' },
];
function againItems() {
  var seen = {},
    out = [];
  recentOrders(60).forEach(function (o) {
    if (!o.refId || seen[o.refId] || !isFinal(o)) return;
    seen[o.refId] = 1;
    out.push(o);
  });
  return out.slice(0, 3);
}
function againHTML() {
  var items = againItems();
  if (!items.length)
    return (
      '<div class="ui-card ui-card--dashed c-empty">' +
      tx('again.empty') +
      '</div>'
    );
  return (
    '<div class="c-again">' +
    items
      .map(function (o) {
        var ref = itemRef(o) || {};
        return (
          '<article class="c-acard c-tk" style="' +
          tintVars(ref) +
          '">' +
          '<div class="c-acard__top"><span class="c-acard__ref">' +
          esc(ref.accord ? ref.accordName : ref.id || '') +
          '</span></div>' +
          '<div class="c-acard__body"><h3>' +
          T(itemName(o)) +
          '</h3>' +
          '<p>' +
          tx('again.last', { qty: kg(o.qtyKg), ago: ago(createdAt(o)) }) +
          '<br>' +
          esc(no(itemNo(o))) +
          ' · ' +
          T(statusLabel(o)) +
          '</p></div>' +
          '<div class="c-acard__acts">' +
          '<button type="button" class="c-acard__go" data-act="reorder" data-ref="' +
          esc(o.refId) +
          '" data-order="' +
          esc(o.id) +
          '">' +
          tx('again.order') +
          '</button>' +
          '<button type="button" class="c-acard__adj" data-act="adjust" data-id="' +
          esc(o.id) +
          '">' +
          tx('again.adjust') +
          '</button>' +
          '</div>' +
          '</article>'
        );
      })
      .join('') +
    '</div>'
  );
}
function trackItems() {
  var items = [];
  orders().forEach(function (o) {
    if (!isFinal(o)) items.push({ kind: 'order', x: o });
  });
  requests().forEach(function (r) {
    if (!isFinal(r))
      items.push({ kind: isExpert(r) ? 'expert' : 'sample', x: r });
  });
  items.sort(function (a, b) {
    return (asDate(createdAt(b.x)) || 0) - (asDate(createdAt(a.x)) || 0);
  });
  return items.slice(0, 3);
}
function shortStatus(x, s) {
  var key = 'short.' + s.status;
  if (STR[key]) return t(key);
  return stepLabel(x, s);
}
function railHTML(x) {
  var steps = tl(x),
    at = tlIndex(x);
  return (
    '<ol class="c-rail" style="--n:' +
    steps.length +
    '" aria-label="' +
    tx('step.of', { n: at + 1, total: steps.length }) +
    '">' +
    steps
      .map(function (s, i) {
        var when = tlAt(s);
        return (
          '<li class="' +
          (i < at ? 'is-done' : i === at ? 'is-now' : '') +
          '"><span>' +
          T(shortStatus(x, s)) +
          '</span>' +
          (when && i <= at
            ? '<span class="ui-num">' + esc(day(when)) + '</span>'
            : '') +
          '</li>'
        );
      })
      .join('') +
    '</ol>'
  );
}
function nextLine(it) {
  var x = it.x,
    steps = tl(x),
    at = tlIndex(x),
    nxt = steps[at + 1];
  if (it.kind === 'order') {
    if (x.status === 'revue') return th('track.review');
    if (x.deliveryDate)
      return th(
        x.deliveryEstimated === false ? 'track.delivered' : 'track.expected',
        { date: dayLong(x.deliveryDate) },
      );
  }
  return nxt
    ? th('track.next', { label: stepLabel(x, nxt) })
    : T(statusLabel(x));
}
/* V6.4 — cards carry no drawn icon: the flavour shows as a light tint of its colours */
function tintVars(ref) {
  if (!ref) return '--c1:#C9CFD2;--c2:#E4E7E8';
  var cs = ref.members
    ? ref.members.map(function (m) {
        return m.color;
      })
    : (ref.noteIds || [])
        .map(function (id) {
          var n = noteById(id);
          return n && n.color;
        })
        .filter(Boolean);
  var c1 = cs[0] || ref.color || '#C9BEA8',
    c2 = cs[1] || ref.color || c1;
  return '--c1:' + esc(c1) + ';--c2:' + esc(c2);
}
function trackHTML(items) {
  items = items || trackItems();
  if (!items.length)
    return (
      '<div class="ui-card ui-card--dashed c-empty">' +
      tx('track.empty') +
      '</div>'
    );
  return (
    '<div class="c-track' +
    (items.length > 1 ? ' c-track--multi' : '') +
    '">' +
    items
      .map(function (it) {
        var x = it.x,
          ref = itemRef(x);
        var what =
          it.kind === 'order'
            ? laneOf(x).name + ' ' + no(itemNo(x)) + ' · ' + kg(x.qtyKg)
            : (it.kind === 'expert'
                ? laneLabels('expert').name
                : t('item.sample')) +
              ' ' +
              no(itemNo(x));
        return (
          '<button type="button" class="ui-card c-tcard c-tk" style="' +
          tintVars(ref) +
          '" data-act="' +
          (it.kind === 'order' ? 'open-order' : 'open-request') +
          '" data-id="' +
          esc(x.id) +
          '">' +
          '<span class="c-tcard__h"><span class="c-tcard__t"><strong>' +
          T(itemName(x)) +
          '</strong><span>' +
          esc(what) +
          '</span></span>' +
          statusPill(x) +
          '</span>' +
          railHTML(x) +
          '<span class="c-tcard__next"><span>' +
          nextLine(it) +
          '</span>' +
          ico('arrowRight', 'c-ico--16') +
          '</span>' +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}

/* ── Trends (V4 §2): « Tendances · <pays> » and « Tendances · Monde », one editorial system ── */
function trendsData() {
  var r =
    typeof E.trends === 'function'
      ? safe(function () {
          return E.trends(regionId());
        }, null)
      : null;
  if (r && (r.country || r.world)) return r;
  return localTrends();
}
/* minimal fallback while the engine data is not there: the three V3 inspirations, as world trends */
function localTrends() {
  var L = {
    fr: [
      [
        'Fraise & basilic',
        'L’accord vert et fruité des eaux pétillantes premium',
        'Un accord fraise basilic naturel pour une eau pétillante',
      ],
      [
        'Yuzu & gingembre',
        'Agrume japonais et chaleur douce, pour un soda adulte',
        'Un arôme yuzu gingembre pour un soda premium',
      ],
      [
        'Pêche & thé vert',
        'Le classique du thé glacé, en version naturelle',
        'Une pêche thé vert naturelle pour un thé glacé prêt à boire',
      ],
    ],
    en: [
      [
        'Strawberry & basil',
        'The green, fruity pairing of premium sparkling waters',
        'A natural strawberry and basil pairing for a sparkling water',
      ],
      [
        'Yuzu & ginger',
        'Japanese citrus with gentle warmth, for a grown-up soda',
        'A yuzu and ginger flavour for a premium soda',
      ],
      [
        'Peach & green tea',
        'The iced-tea classic, in a natural version',
        'A natural peach and green tea flavour for a ready-to-drink iced tea',
      ],
    ],
  };
  var rows = L[lang()] || L.en;
  var ids = [
    ['fraise', 'basilic'],
    ['yuzu', 'gingembre'],
    ['peche', 'the-vert'],
  ];
  return {
    world: {
      items: rows.map(function (x, i) {
        return {
          id: 'w' + i,
          noteIds: ids[i],
          title: x[0],
          blurb: x[1],
          prefill: x[2],
          signal: '',
        };
      }),
    },
  };
}
function trendCardHTML(it, i, scope) {
  var notes = (it.noteIds || [])
    .map(function (id) {
      return noteById(id);
    })
    .filter(Boolean);
  var c1 = (notes[0] && notes[0].color) || it.color || '#C9BEA8',
    c2 = (notes[1] && notes[1].color) || (it.colors || [])[1] || c1;
  var hint =
    it.productLabel ||
    (it.productHint && label('product', it.productHint) !== it.productHint
      ? label('product', it.productHint)
      : '');
  return (
    '<button type="button" class="c-trend c-tk" data-act="trend" data-scope="' +
    scope +
    '" data-i="' +
    i +
    '" style="--c1:' +
    esc(c1) +
    ';--c2:' +
    esc(c2) +
    '" aria-label="' +
    tx('trends.open', { title: it.title }) +
    '">' +
    '<span class="c-trend__top">' +
    (hint
      ? '<span class="c-trend__hint">' + T(hint) + '</span>'
      : '<span></span>') +
    '</span>' +
    '<span class="c-trend__body">' +
    '<strong class="c-trend__title">' +
    T(it.title) +
    '</strong>' +
    (it.blurb
      ? '<span class="c-trend__blurb">' + T(it.blurb) + '</span>'
      : '') +
    '</span>' +
    '<span class="c-trend__foot">' +
    (it.signal
      ? '<span class="c-trend__signal">' +
        ico('trend', 'c-ico--16') +
        '<span>' +
        T(it.signal) +
        '</span></span>'
      : '<span></span>') +
    '<span class="c-tk__cta"><span>' +
    tx('tile.explore') +
    '</span>' +
    ico('arrowRight', 'c-ico--16') +
    '</span></span>' +
    '</button>'
  );
}
function trendSectionHTML(sec, scope) {
  if (!sec || !sec.items || !sec.items.length) return '';
  var r = regionObj();
  var title =
    scope === 'world'
      ? sec.label || t('trends.world')
      : sec.label ||
        t('trends.country', { country: countryName(regionCountry(r)) });
  return (
    '<section class="c-trendsec c-trendsec--' +
    scope +
    '" aria-labelledby="h-trends-' +
    scope +
    '" data-trendsec="' +
    scope +
    '">' +
    '<div class="c-trendsec__h">' +
    '<span class="c-trendsec__ico" aria-hidden="true">' +
    ico(scope === 'world' ? 'globe' : 'pin', 'c-ico--18') +
    '</span>' +
    '<h3 id="h-trends-' +
    scope +
    '">' +
    T(title) +
    '</h3>' +
    '<span class="c-demo-tag">' +
    T(sec.note || t('trends.demo')) +
    '</span>' +
    '</div>' +
    '<div class="c-trends c-trends--' +
    scope +
    '" style="--n:' +
    sec.items.length +
    '">' +
    sec.items
      .map(function (it, i) {
        return trendCardHTML(it, i, scope);
      })
      .join('') +
    '</div>' +
    '</section>'
  );
}
function trendsInnerHTML() {
  var d = trendsData();
  state.trends = d;
  return (
    trendSectionHTML(d.country, 'country') + trendSectionHTML(d.world, 'world')
  );
}
function countryName(code) {
  var f = i18nFn('countryName');
  if (f) {
    var s = safe(function () {
      return f.call(I18N, code);
    }, '');
    if (s) return s;
  }
  return STR['country.' + code] ? t('country.' + code) : code;
}
function homeHTML() {
  var c = contact(),
    co = company();
  // V6.4 — the home is the need, nothing else (orders and trends live in the sidebar)
  return (
    '<section class="c-hero c-hero--center" data-hero>' +
    '<div class="c-hero__fallback" data-hero-fallback aria-hidden="true"></div>' +
    '<div class="c-hero__in">' +
    '<div class="c-hero__copy">' +
    '<p class="ui-eyebrow c-hero__eyebrow">' +
    (isGuest()
      ? tx('home.eyebrowGuest')
      : tx('home.eyebrow', {
          name: c.short || 'Julien',
          company: co.name || 'PME Boissons',
        })) +
    '</p>' +
    '<h1>' +
    tx('home.h1') +
    '</h1>' +
    '<p class="c-hero__sub">' +
    tx('home.sub') +
    '</p>' +
    composerHTML({
      glass: true,
      rows: 2,
      label: t('home.cmpLabel'),
      placeholder: t('home.ph'),
    }) +
    '<div class="c-hero__try"><span>' +
    tx('try.label') +
    '</span>' +
    TRY.map(function (x, i) {
      return (
        '<button type="button" class="c-try" data-act="try" data-i="' +
        i +
        '">' +
        ico(x.icon) +
        tx(x.key) +
        '</button>'
      );
    }).join('') +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="c-hero__trust"><div class="c-hero__trustin">' +
    '<span>' +
    ico('shield') +
    tx('trust.1') +
    '</span>' +
    '<span>' +
    ico('bolt') +
    tx('trust.2') +
    '</span>' +
    '<span>' +
    ico('person') +
    tx('trust.3') +
    '</span>' +
    '</div></div>' +
    '</section>'
  );
}
/* V6.4 — « Tendances »: its own page, reached from the sidebar (France / Monde) */
function trendsPageHTML() {
  return (
    '<header class="c-head c-pagehead" data-reveal>' +
    '<p class="ui-eyebrow">' +
    tx('trends.eyebrow') +
    '</p><h1>' +
    tx('trends.title') +
    '</h1>' +
    '<p class="ui-lead">' +
    tx('trends.lead') +
    '</p>' +
    '</header>' +
    '<div class="c-trendsets" data-trends data-reveal>' +
    trendsInnerHTML() +
    '</div>'
  );
}
function trendsMount(root) {
  scrollToSub(root);
}
function scrollToSub(root) {
  var sub = state.navSub;
  state.navSub = null;
  if (!sub) return;
  var el = root.querySelector('[data-trendsec="' + sub + '"]');
  if (el)
    later(function () {
      el.scrollIntoView({
        behavior: reduced() ? 'auto' : 'smooth',
        block: 'start',
      });
    }, 60);
}
var HERO_PALETTE = ['#F3EBD3', '#DAE15A', '#929C00', '#E8C98A', '#C8374F'];
function sheenOn(nodes, o) {
  if (!nodes || !nodes.length) return null;
  if (has('sheen') && !reduced())
    return own(
      safe(function () {
        return RM.sheen(nodes, o || {});
      }, null),
    );
  return null;
}
function homeMount(root) {
  var hero = root.querySelector('[data-hero]');
  var ta = root.querySelector('[data-need]');
  var field = Mo.aromaField(hero, {
    interactive: true,
    palette: HERO_PALETTE,
    origin: ta || undefined,
  });
  if (field) {
    own(field);
    if (field.renderer !== 'none') {
      var fb = root.querySelector('[data-hero-fallback]');
      if (fb) fb.remove();
    }
  }
  mountComposer(root, { ctx: 'home', field: field, glass: true });
  paintComposer(false);
  var tilts = root.querySelectorAll('[data-tilt]');
  if (tilts.length) own(Mo.tilt(tilts, { max: 5 }));
  var acards = root.querySelectorAll('.c-acard.m-surface');
  if (acards.length) own(Mo.tilt(acards, { max: 3 }));
  sheenOn(root.querySelectorAll('.c-trend.m-surface'), { strength: 0.8 });
  if (state.seed) {
    var s = state.seed;
    state.seed = null;
    later(
      function () {
        setComposerText(s.text, {
          caret: true,
          instant: !!s.instant,
          fast: true,
        });
      },
      s.instant ? 0 : 380,
    );
  } else if (state.startMode === 'voice') {
    state.startMode = null;
    later(startVoice, 420);
  } else if (state.homeText && cmp) {
    cmp.ta.value = state.homeText;
    cmp.histReady = true;
    onComposerInput(false);
    clearTimeout(cmp.timer);
    paintComposer(false);
  }
}
function homeRefresh() {
  var box = $screen.querySelector('[data-inprogress]');
  if (box) box.innerHTML = trackHTML();
}
/* region changed (same language): the country section swaps in place, the rest only re-formats */
function homeRegionSwap() {
  var box = $screen.querySelector('[data-trends]');
  if (!box) return;
  var swap = function () {
    box.innerHTML = trendsInnerHTML();
    sheenOn(box.querySelectorAll('.c-trend.m-surface'), { strength: 0.8 });
    box.classList.remove('is-leaving');
    if (!reduced()) {
      box.classList.remove('is-entering');
      void box.offsetWidth;
      box.classList.add('is-entering');
    }
  };
  var again = $screen.querySelector('[data-again]');
  if (again) {
    again.innerHTML = againHTML();
    var ac = again.querySelectorAll('.c-acard.m-surface');
    if (ac.length) own(Mo.tilt(ac, { max: 3 }));
  }
  homeRefresh();
  if (reduced()) return swap();
  box.classList.add('is-leaving');
  later(swap, 220);
}
/* Ajuster: « Comme ma commande n° 503 de Vanille bourbon, mais » with the caret at the end */
function adjustText(o) {
  return t('adjust.text', { no: no(itemNo(o)), name: itemName(o) });
}

export {
  TRY,
  adjustText,
  againHTML,
  countryName,
  homeHTML,
  homeMount,
  homeRefresh,
  homeRegionSwap,
  scrollToSub,
  tintVars,
  trackHTML,
  trendsData,
  trendsMount,
  trendsPageHTML,
};
