/* Nota — Mes demandes, suivi d'un échantillon, suivi d'une commande. */

import {
  $screen,
  E,
  Mo,
  NB,
  STR,
  T,
  asDate,
  cap,
  colourOfValue,
  createdAt,
  day,
  dayTime,
  dot,
  esc,
  eur,
  eurHT,
  followHTML,
  ico,
  isExpert,
  isFinal,
  itemName,
  itemNo,
  itemRef,
  kg,
  laneLabels,
  laneOf,
  lang,
  no,
  orderById,
  orders,
  own,
  plain,
  previewRep,
  repHTML,
  reqById,
  requests,
  safe,
  state,
  statusPill,
  stepDetail,
  stepLabel,
  t,
  th,
  tl,
  tlAt,
  tlIndex,
  tx,
  typo,
} from '../ui.js';
import { listTabNow, paintNav } from '../app.js';
import { againHTML, tintVars, trackHTML } from '../views/home.js';
import { criteria, unitsPhrase } from '../views/flow.js';
import { horizonLabel, stageLabel } from '../views/forms.js';

/* ───────────────────────── Mes demandes ───────────────────────── */
function rowHTML(kind, x, withProgress) {
  var ref = itemRef(x);
  var lead =
    '<span class="c-tint" style="' +
    tintVars(ref) +
    '" aria-hidden="true"></span>';
  var meta =
    kind === 'order'
      ? t('item.order', { no: no(itemNo(x)) }) +
        ' · ' +
        kg(x.qtyKg) +
        (x.amountEur != null ? ' · ' + eurHT(x.amountEur) : '') +
        ' · ' +
        dayTime(createdAt(x))
      : (kind === 'expert' ? laneLabels('expert').name : t('item.sample')) +
        ' ' +
        no(itemNo(x)) +
        ' · ' +
        dayTime(createdAt(x));
  var lane =
    kind === 'order'
      ? laneOf(x)
      : kind === 'expert'
        ? laneLabels('expert')
        : null;
  return (
    '<button type="button" class="ui-card c-row" data-act="' +
    (kind === 'order' ? 'open-order' : 'open-request') +
    '" data-id="' +
    esc(x.id) +
    '">' +
    lead +
    '<span class="c-row__main"><strong>' +
    T(itemName(x)) +
    '</strong><span class="c-row__meta">' +
    esc(meta) +
    '</span></span>' +
    '<span class="c-row__side">' +
    statusPill(x) +
    (lane && kind === 'order'
      ? '<span class="c-lane" data-lane="' +
        lane.id +
        '">' +
        esc(lane.name) +
        '</span>'
      : '') +
    (withProgress ? progressHTML(x) : '') +
    '</span>' +
    '</button>'
  );
}
function progressHTML(x) {
  var steps = tl(x),
    at = tlIndex(x);
  return (
    '<span class="c-progress" role="img" aria-label="' +
    tx('step.of', { n: at + 1, total: steps.length }) +
    '">' +
    steps
      .map(function (s, i) {
        return (
          '<i class="' +
          (i < at ? 'is-on' : i === at ? 'is-now' : '') +
          '"></i>'
        );
      })
      .join('') +
    '</span>'
  );
}
function activeItems() {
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
  return items;
}
function doneItems() {
  var items = [];
  orders().forEach(function (o) {
    if (isFinal(o)) items.push({ kind: 'order', x: o });
  });
  requests().forEach(function (r) {
    if (isFinal(r))
      items.push({ kind: isExpert(r) ? 'expert' : 'sample', x: r });
  });
  items.sort(function (a, b) {
    return (asDate(createdAt(b.x)) || 0) - (asDate(createdAt(a.x)) || 0);
  });
  return items;
}
function listRowsHTML() {
  if (listTabNow() === 'done') {
    var rows = doneItems().map(function (it) {
      return rowHTML(it.kind, it.x, false);
    });
    return (
      '<section class="c-lsec" aria-labelledby="h-again"><h2 class="c-lsec__h" id="h-again">' +
      tx('again.title') +
      '</h2><p class="c-lsec__p">' +
      tx('again.aside') +
      '</p>' +
      '<div data-again>' +
      againHTML() +
      '</div></section>' +
      '<section class="c-lsec" aria-labelledby="h-hist"><h2 class="c-lsec__h" id="h-hist">' +
      tx('list.history') +
      '</h2>' +
      (rows.length
        ? '<div class="c-stack">' + rows.join('') + '</div>'
        : '<div class="ui-card ui-card--dashed c-empty">' +
          tx('list.emptyDone') +
          '</div>') +
      '</section>'
    );
  }
  return '<div data-inprogress>' + trackHTML(activeItems()) + '</div>';
}
function listHTML() {
  var tab = listTabNow(),
    na = activeItems().length,
    nd = doneItems().length;
  return (
    '<div class="c-headrow" data-reveal>' +
    '<header class="c-head"><p class="ui-eyebrow">' +
    tx('track.eyebrow') +
    '</p><h1>' +
    tx('nav.list') +
    '</h1><p class="ui-lead">' +
    tx('list.lead') +
    '</p></header>' +
    '<button type="button" class="ui-btn ui-btn--primary" data-act="nav" data-view="need" data-fresh="1">' +
    ico('plus') +
    tx('nav.new') +
    '</button>' +
    '</div>' +
    '<div class="c-tabs" role="tablist" aria-label="' +
    tx('list.state') +
    '" data-reveal>' +
    '<button type="button" class="c-tab" role="tab" id="c-tab-active" aria-controls="c-tabpanel" aria-selected="' +
    (tab === 'active') +
    '" data-act="tab" data-tab="active">' +
    tx('nav.active') +
    '<span class="c-count" data-count-active>' +
    na +
    '</span></button>' +
    '<button type="button" class="c-tab" role="tab" id="c-tab-done" aria-controls="c-tabpanel" aria-selected="' +
    (tab === 'done') +
    '" data-act="tab" data-tab="done">' +
    tx('nav.done') +
    '<span class="c-count" data-count-done>' +
    nd +
    '</span></button>' +
    '</div>' +
    '<div id="c-tabpanel" role="tabpanel" aria-labelledby="c-tab-' +
    tab +
    '" data-rows data-reveal>' +
    listRowsHTML() +
    '</div>'
  );
}
function listRefresh() {
  var rows = $screen.querySelector('[data-rows]');
  if (!rows) return;
  rows.innerHTML = listRowsHTML();
  var a = $screen.querySelector('[data-count-active]'),
    b = $screen.querySelector('[data-count-done]');
  if (a) a.textContent = activeItems().length;
  if (b) b.textContent = doneItems().length;
  paintNav('list');
}

/* ───────────────────────── Détail (échantillon, expert, commande) ───────────────────────── */
/* Feedback tags are matched by position across languages (the store may hold them in any language). */
function fbIndex(tag) {
  var tg = plain(tag);
  if (/ajustement/.test(tg)) return 5;
  for (var i = 1; i <= 6; i++) {
    var row = STR['fb.' + i];
    if (
      row.some(function (v) {
        return plain(v) === tg;
      })
    )
      return i - 1;
  }
  var cur = E.FEEDBACK_TAGS || [];
  for (var j = 0; j < cur.length; j++) if (plain(cur[j]) === tg) return j;
  return -1;
}
function fbTagFor(i) {
  var cur = E.FEEDBACK_TAGS || [];
  return cur[i] || t('fb.' + (i + 1));
}
var detail = null;
function tlStepClass(i, at, n) {
  return i < at
    ? ' is-done'
    : i === at
      ? i === n - 1
        ? ' is-current is-done'
        : ' is-current'
      : '';
}
function tlStepInner(s, i, at, x) {
  var when = tlAt(s);
  return (
    '<span class="m-timeline__dot" aria-hidden="true"></span>' +
    '<div class="m-timeline__body"><strong class="m-timeline__title">' +
    T(stepLabel(x, s)) +
    '</strong>' +
    (stepDetail(x, s)
      ? '<p class="m-timeline__text">' + T(stepDetail(x, s)) + '</p>'
      : '') +
    (when && i <= at
      ? '<time class="m-timeline__date">' + esc(dayTime(when)) + '</time>'
      : '') +
    '</div>'
  );
}
function timelineHTML(x) {
  var steps = tl(x),
    at = tlIndex(x);
  return (
    '<ol class="m-timeline c-tl" data-timeline>' +
    steps
      .map(function (s, i) {
        return (
          '<li class="m-timeline__step' +
          tlStepClass(i, at, steps.length) +
          '" data-tl-status="' +
          esc(s.status || i) +
          '">' +
          tlStepInner(s, i, at, x) +
          '</li>'
        );
      })
      .join('') +
    '</ol>'
  );
}
function timelineSync(ol, x) {
  var steps = tl(x),
    at = tlIndex(x),
    lis = ol.querySelectorAll('.m-timeline__step');
  if (lis.length !== steps.length) {
    ol.outerHTML = timelineHTML(x);
    return $screen.querySelector('[data-timeline]');
  }
  steps.forEach(function (s, i) {
    var li = lis[i];
    li.classList.toggle(
      'is-done',
      i < at || (i === at && i === steps.length - 1),
    );
    li.classList.toggle('is-current', i === at);
    li.innerHTML = tlStepInner(s, i, at, x);
  });
  return ol;
}
function demoChip(x) {
  return isFinal(x)
    ? ''
    : '<button type="button" class="c-demo" data-act="advance" data-id="' +
        esc(x.id) +
        '" title="' +
        tx('demo.title') +
        '">' +
        ico('forward', 'c-ico--16') +
        '<b>' +
        tx('demo.k') +
        '</b>' +
        tx('demo.v') +
        '</button>';
}
function reqUnit(p) {
  var all =
    safe(function () {
      return E.unitFormats();
    }, []) || [];
  return (
    all.find(function (f) {
      return f.id === p.unitId;
    }) || {
      label: t('unit.label'),
      noun: t('unit.one'),
      nounPlural: p.unitLabel || t('unit.many'),
      size: p.unitSize || '',
      grams: p.unitGrams,
    }
  );
}
function reqProjectFacts(r) {
  var p = r.project || {};
  var bits = [];
  var coName =
    p.companyName ||
    (p.company && p.company.name) ||
    (r.company && r.company.name);
  if (coName) bits.push([tx('cell.company'), esc(coName)]);
  if (p.stage) bits.push([tx('cell.stage'), esc(stageLabel(p.stage))]);
  if (p.unitsPerYear && !p.volumeUnknown) {
    bits.push([
      tx('cell.volume'),
      esc(unitsPhrase(p.unitsPerYear, reqUnit(p))) +
        (p.kgPerYear
          ? ' · ' + esc(t('perYear.short', { v: '≈' + NB + kg(p.kgPerYear) }))
          : ''),
    ]);
  } else if (p.volumeUnknown) bits.push([tx('cell.volume'), tx('common.tbd')]);
  if (p.horizon) bits.push([tx('proj.horizon'), esc(horizonLabel(p.horizon))]);
  return bits;
}
function reqCriteria(r) {
  var sum = r.state
    ? safe(function () {
        return E.summary(r.state);
      }, null)
    : null;
  return criteria(sum);
}
function feedbackCardHTML(r) {
  var i = tlIndex(r),
    last = tl(r).length - 1;
  var received = i >= last;
  if (isExpert(r)) return '';
  if (!received) {
    return (
      '<section class="ui-card c-pad c-card-h"><span class="ui-eyebrow">' +
      tx('fb.eyebrow') +
      '</span>' +
      '<p class="c-waiting">' +
      tx('fb.waiting') +
      '</p></section>'
    );
  }
  var saved = (r.feedback || []).map(fbIndex);
  return (
    '<section class="ui-card c-pad c-feedback" data-feedback>' +
    '<div class="c-card-h"><span class="ui-eyebrow">' +
    tx('fb.eyebrow') +
    '</span><h3>' +
    tx('fb.h') +
    '</h3></div>' +
    '<div class="c-feedback__chips" role="group" aria-label="' +
    tx('fb.eyebrow') +
    '">' +
    [0, 1, 2, 3, 4, 5]
      .map(function (i) {
        return (
          '<button type="button" class="ui-chip" data-act="fb" data-fb="' +
          i +
          '" aria-pressed="' +
          (saved.indexOf(i) >= 0) +
          '">' +
          tx('fb.' + (i + 1)) +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    '<button type="button" class="ui-btn ui-btn--ghost ui-btn--block" data-act="fb-save" data-id="' +
    esc(r.id) +
    '">' +
    tx('fb.save') +
    '</button>' +
    '<p class="c-saved" data-saved role="status"' +
    (saved.length ? '' : ' hidden') +
    '>' +
    ico('check', 'c-ico--16') +
    '<span>' +
    tx('fb.saved') +
    '</span></p>' +
    '<hr class="ui-divider">' +
    '<button type="button" class="ui-btn ui-btn--primary ui-btn--block" data-act="order-ref" data-id="' +
    esc(r.id) +
    '">' +
    ico('box') +
    tx('fb.order') +
    '</button>' +
    '</section>'
  );
}
function sampleHTML() {
  var r = reqById(state.requestId);
  if (!r)
    return (
      '<div class="ui-card ui-card--dashed c-empty">' +
      tx('det.notFound') +
      '</div>'
    );
  var ref = itemRef(r),
    expert = isExpert(r);
  var crit = reqCriteria(r),
    facts = reqProjectFacts(r);
  return (
    '<div class="c-dethead" data-reveal>' +
    '<button type="button" class="ui-iconbtn" data-act="nav" data-view="list" aria-label="' +
    tx('det.back') +
    '">' +
    ico('arrowLeft') +
    '</button>' +
    '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
    esc(expert ? laneLabels('expert').name : t('item.sample')) +
    (ref ? ' · ' + esc(ref.id) : '') +
    ' · ' +
    esc(no(itemNo(r))) +
    '</p><h1>' +
    T(itemName(r)) +
    '</h1></div>' +
    '<div class="c-dethead__side" data-side>' +
    demoChip(r) +
    statusPill(r) +
    '</div>' +
    '</div>' +
    '<div class="c-detgrid">' +
    '<div class="c-detcol" data-reveal>' +
    '<section class="ui-card c-pad--lg" data-tlcard>' +
    timelineHTML(r) +
    '</section>' +
    (expert ? repHTML(r.assignee, 'expert') : followHTML(r)) +
    '</div>' +
    '<div class="c-detcol" data-reveal>' +
    '<div data-fbslot>' +
    feedbackCardHTML(r) +
    '</div>' +
    '<section class="ui-card c-pad c-card-h"><span class="ui-eyebrow">' +
    tx('an.yours') +
    '</span>' +
    '<p class="c-an__qtext" style="font-size:17px;-webkit-line-clamp:unset;display:block">' +
    T(cap(r.text || '')) +
    '</p>' +
    (crit.length
      ? '<div class="c-recapcard__chips">' +
        crit
          .map(function (u) {
            var col = colourOfValue(u.slot, u.value);
            return (
              '<span class="ui-chip">' +
              (col ? dot(col.color) : '') +
              T(u.label) +
              '</span>'
            );
          })
          .join('') +
        '</div>'
      : '') +
    (facts.length
      ? '<dl class="c-kv" style="margin-top:8px">' +
        facts
          .map(function (f) {
            return '<dt>' + f[0] + '</dt><dd>' + f[1] + '</dd>';
          })
          .join('') +
        '</dl>'
      : '') +
    (r.verbatimLang && r.verbatimLang !== lang()
      ? '<p class="c-verbatim-lang">' +
        esc(t('lang.' + r.verbatimLang)) +
        '</p>'
      : '') +
    '</section>' +
    '</div>' +
    '</div>'
  );
}
function sampleMount(root) {
  var r = reqById(state.requestId);
  detail = {
    kind: 'request',
    id: state.requestId,
    status: r ? String(r.status) : '',
    idx: r ? tlIndex(r) : -1,
  };
  var t = root.querySelector('[data-timeline]');
  if (t) own(Mo.timeline(t));
  own({
    destroy: function () {
      detail = null;
    },
  });
}
/* Live refresh of a detail screen when the store changes (demo advance, sales decision…). */
function detailRefresh() {
  if (!detail) return;
  var x = detail.kind === 'order' ? orderById(detail.id) : reqById(detail.id);
  if (!x) return;
  var idx = tlIndex(x),
    status = String(x.status);
  if (idx === detail.idx && status === detail.status) return;
  var changed = status !== detail.status;
  detail.idx = idx;
  detail.status = status;
  var side = $screen.querySelector('[data-side]');
  if (side) {
    side.innerHTML = demoChip(x) + statusPill(x);
    var pill = side.querySelector('.ui-pill');
    if (pill && changed) pill.classList.add('c-flash');
  }
  var ol = $screen.querySelector('[data-timeline]');
  if (ol) {
    ol = timelineSync(ol, x);
    if (ol) own(Mo.timeline(ol));
  }
  if (detail.kind === 'request') {
    var slot = $screen.querySelector('[data-fbslot]');
    if (slot && !slot.querySelector('[data-feedback]') === isFinal(x)) {
      slot.innerHTML = feedbackCardHTML(x);
      if (slot.firstElementChild)
        slot.firstElementChild.classList.add('c-enter');
    }
  } else {
    var facts = $screen.querySelector('[data-orderfacts]');
    if (facts) {
      facts.innerHTML = orderFactsHTML(x);
      if (changed) facts.classList.add('c-flash');
    }
  }
}
function orderFactsHTML(o) {
  var ref = itemRef(o) || {};
  var review = o.status === 'revue';
  var decided = o.decision || null,
    lane = laneOf(o);
  var note = '';
  (o.steps || []).forEach(function (st) {
    if (st.status === 'validee' && st.at) note = st.detail || '';
  });
  var cells = [
    [t('fact.type'), lane.name],
    [t('req.qty'), kg(o.qtyKg)],
    [t('order.pack'), o.packKg ? kg(o.packKg) : '—'],
    [t('fact.amount'), o.amountEur != null ? eurHT(o.amountEur) : '—'],
    [
      t('fact.price'),
      o.pricePerKg || ref.pricePerKg
        ? t('fact.priceV', { price: eur(o.pricePerKg || ref.pricePerKg) })
        : t('fiche.price'),
    ],
    [
      review
        ? t('fact.delivery')
        : t(
            o.deliveryEstimated === false
              ? 'fact.deliveredOn'
              : 'fact.deliveryEst',
          ),
      review
        ? t('fact.toConfirm', {
            who:
              o.assignee && o.assignee.name ? o.assignee.name : t('rep.yoursM'),
          })
        : o.deliveryDate
          ? day(o.deliveryDate)
          : '—',
    ],
  ];
  var h = '';
  var promise =
    lang() === 'fr' && o.promise
      ? String(o.promise).replace(/\.$/, '')
      : t('done.reply');
  if (review)
    h +=
      '<div class="ui-banner ui-banner--info c-statebanner">' +
      ico('team') +
      '<div>' +
      th('banner.review', { promise: promise }) +
      '</div></div>';
  else if (decided) {
    // QA m12 — the banner agrees with the rep's gender, like the status pill
    var fem = o.assignee && o.assignee.gender === 'f';
    var head = fem
      ? '<strong>' + esc(t('st.order.validee.f')) + '.</strong> {note}'
      : null;
    var nt = lang() === 'fr' && note ? note : t('banner.validatedNote');
    h +=
      '<div class="ui-banner c-statebanner">' +
      ico('check') +
      '<div>' +
      (head
        ? head.replace('{note}', esc(typo(nt)))
        : th('banner.validated', { note: typo(nt) })) +
      '</div></div>';
  } else if (o.mode !== 'review')
    h +=
      '<div class="ui-banner c-statebanner">' +
      ico('bolt') +
      '<div>' +
      t('banner.direct') +
      '</div></div>';
  h +=
    '<div class="c-facts">' +
    cells
      .map(function (c, i) {
        return (
          '<div class="c-fact' +
          (i === 5 ? ' c-fact--wide' : '') +
          '"><span>' +
          esc(c[0]) +
          '</span><strong>' +
          esc(c[1]) +
          '</strong></div>'
        );
      })
      .join('') +
    (o.address
      ? '<div class="c-fact c-fact--wide"><span>' +
        tx('req.addr') +
        '</span><strong style="font-weight:400">' +
        esc(o.address) +
        '</strong></div>'
      : '') +
    (o.internalRef
      ? '<div class="c-fact c-fact--wide"><span>' +
        tx('order.internal') +
        '</span><strong style="font-weight:400">' +
        esc(o.internalRef) +
        '</strong></div>'
      : '') +
    '</div>';
  return h;
}
function orderDetailHTML() {
  var o = orderById(state.orderId);
  if (!o)
    return (
      '<div class="ui-card ui-card--dashed c-empty">' +
      tx('det.orderNotFound') +
      '</div>'
    );
  var ref = itemRef(o),
    lane = laneOf(o);
  return (
    '<div class="c-dethead" data-reveal>' +
    '<button type="button" class="ui-iconbtn" data-act="nav" data-view="list" aria-label="' +
    tx('det.back') +
    '">' +
    ico('arrowLeft') +
    '</button>' +
    '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
    esc(lane.name) +
    (ref ? ' · ' + esc(ref.id) : '') +
    ' · ' +
    esc(no(itemNo(o))) +
    '</p><h1>' +
    T(itemName(o)) +
    '</h1></div>' +
    '<div class="c-dethead__side" data-side>' +
    demoChip(o) +
    statusPill(o) +
    '</div>' +
    '</div>' +
    '<div class="c-detgrid">' +
    '<div class="c-detcol" data-reveal><section class="ui-card c-pad--lg" data-tlcard>' +
    timelineHTML(o) +
    '</section></div>' +
    '<div class="c-detcol" data-reveal>' +
    (o.mode === 'review'
      ? repHTML(o.assignee || previewRep('order', ref), 'order')
      : '') +
    '<section class="ui-card c-pad c-card-h"><span class="ui-eyebrow">' +
    tx('det.yourOrder') +
    '</span><div data-orderfacts style="border-radius:16px">' +
    orderFactsHTML(o) +
    '</div></section>' +
    '<button type="button" class="ui-btn ui-btn--ghost" data-act="reorder" data-ref="' +
    esc(o.refId) +
    '" data-order="' +
    esc(o.id) +
    '">' +
    ico('refresh') +
    tx('again.title') +
    '</button>' +
    '</div>' +
    '</div>'
  );
}
function orderDetailMount(root) {
  var o = orderById(state.orderId);
  detail = {
    kind: 'order',
    id: state.orderId,
    status: o ? String(o.status) : '',
    idx: o ? tlIndex(o) : -1,
  };
  var t = root.querySelector('[data-timeline]');
  if (t) own(Mo.timeline(t));
  own({
    destroy: function () {
      detail = null;
    },
  });
}

export {
  detailRefresh,
  fbTagFor,
  listHTML,
  listRefresh,
  listRowsHTML,
  orderDetailHTML,
  orderDetailMount,
  reqUnit,
  sampleHTML,
  sampleMount,
};
