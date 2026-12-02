/* Nota — formulaires : demande d'échantillon, demande d'expert, commande, écrans de confirmation. */

import {
  E,
  Mo,
  NB,
  RM,
  Store,
  T,
  account,
  artOfRef,
  cap,
  chipClass,
  chipKind,
  colourOfValue,
  company,
  compo,
  contact,
  createdAt,
  day,
  dayLong,
  dec1,
  draft,
  esc,
  eurHT,
  flavourOfRef,
  flowbar,
  followHTML,
  has,
  ico,
  isFinal,
  itemNo,
  itemRef,
  kbdHTML,
  kg,
  laneLabels,
  laneOf,
  lang,
  loc,
  no,
  num,
  orderById,
  orders,
  own,
  perKg,
  previewRep,
  quote,
  reduced,
  refById,
  repHTML,
  repLead,
  reqById,
  safe,
  sig,
  state,
  sw,
  t,
  threshold,
  tx,
  typo,
} from '../ui.js';
import { go } from '../app.js';
import { recommendFor } from '../lab.js';
import {
  PROJECT_SLOTS,
  analyzeText,
  criteria,
  criteriaChips,
  ensureProject,
  estimate,
  horizons,
  missLabel,
  projectFormat,
  projectPayload,
  splitChipHTML,
  stages,
  summaryOf,
  unitsPhrase,
  withSplit,
  withSplitPayload,
} from '../views/flow.js';
import { reqUnit } from '../views/tracking.js';

/* ───────────────────────── Step 4 — Demande d'échantillon ───────────────────────── */
function stageLabel(v) {
  var s = stages().find(function (x) {
    return x[0] === v;
  });
  return s ? s[1] : '';
}
function horizonLabel(v) {
  var s = horizons().find(function (x) {
    return x[0] === v;
  });
  return s ? typo(s[1]) : '';
}
function projectCells(d) {
  var p = d.project || ensureProject(d),
    c = p.contact || {},
    est = estimate(d, pickedRef(d)),
    fmt = projectFormat(d);
  var vol =
    p.volumeKnown && p.unitsPerYear
      ? '<strong>' +
        esc(unitsPhrase(p.unitsPerYear, fmt)) +
        '</strong><small>' +
        (est ? tx('cell.kgYear', { kg: kg(est.kgPerYear) }) : tx('fp.year')) +
        '</small>'
      : '<strong>' +
        tx('cell.volTbd') +
        '</strong><small>' +
        tx('cell.volLater') +
        '</small>';
  return (
    '<div class="c-projrow__cell"><span>' +
    tx('cell.company') +
    '</span><strong>' +
    esc(p.companyName || '—') +
    '</strong><small>' +
    esc(
      p.company && p.company.city
        ? [p.company.city, p.company.headcountLabel]
            .filter(Boolean)
            .map(typo)
            .join(' · ')
        : t('cell.outside'),
    ) +
    '</small></div>' +
    '<div class="c-projrow__cell"><span>' +
    tx('cell.contact') +
    '</span><strong>' +
    esc(c.name || '—') +
    '</strong><small>' +
    esc([c.email, c.phone].filter(Boolean).join(' · ')) +
    '</small></div>' +
    '<div class="c-projrow__cell"><span>' +
    tx('cell.volume') +
    '</span>' +
    vol +
    '</div>'
  );
}
function pickedRef(d) {
  var p = d.rec && d.rec.picks && d.rec.picks[d.pick || 0];
  return p ? p.ref : null;
}
function taHint() {
  return '<span class="c-ta-hint">' + kbdHTML('hint.send') + '</span>';
}
function requestHTML() {
  var d = draft();
  if (!d.rec && d.q) d.rec = recommendFor(d);
  var r = pickedRef(d),
    p = d.project || ensureProject(d),
    c = (p && p.contact) || contact(),
    co = company();
  if (!r) return flowbar(4) + '<p class="ui-lead">' + tx('req.none') + '</p>';
  return (
    flowbar(4) +
    '<div class="c-narrow">' +
    '<header class="c-head" data-reveal>' +
    '<p class="ui-eyebrow">' +
    tx('req.eyebrow') +
    '</p>' +
    '<h1>' +
    tx('req.h1') +
    '</h1>' +
    '<p class="ui-lead">' +
    tx('req.lead') +
    '</p>' +
    '</header>' +
    '<section class="ui-card c-form" data-reveal>' +
    '<div class="c-form__ref">' +
    sw(flavourOfRef(r)) +
    '<div class="c-form__ref-txt"><strong>' +
    T(sig(r)) +
    '</strong><span>' +
    T(compo(r)) +
    ' · ' +
    esc(r.id) +
    '</span></div>' +
    '<button type="button" class="c-linkbtn" data-act="change-ref"><span>' +
    tx('common.change') +
    '</span></button></div>' +
    '<div class="ui-field"><label class="ui-label" for="c-req-need">' +
    tx('req.need') +
    '</label>' +
    '<textarea class="ui-textarea" id="c-req-need" data-in="req-note" data-enter="submit" rows="2">' +
    esc(d.note != null ? d.note : cap(d.text)) +
    '</textarea>' +
    taHint() +
    '</div>' +
    '<div class="ui-field"><span class="ui-label">' +
    tx('req.criteria') +
    '</span><div class="c-recapcard__chips">' +
    (criteriaChips(d) ||
      '<span class="ui-muted">' + tx('prop.noCriteria') + '</span>') +
    '</div></div>' +
    '<div class="c-projrow">' +
    '<div class="c-projrow__h"><span class="ui-label">' +
    tx('req.project') +
    '</span>' +
    '<button type="button" class="c-linkbtn" data-act="proj-edit" aria-expanded="' +
    !!d.projEditOpen +
    '" aria-controls="c-proj-edit"><span data-proj-edit-label>' +
    tx(d.projEditOpen ? 'req.finish' : 'common.edit') +
    '</span></button></div>' +
    '<div class="c-projrow__grid" data-projcells>' +
    projectCells(d) +
    '</div>' +
    '<div class="c-projrow__edit" id="c-proj-edit" data-projedit' +
    (d.projEditOpen ? '' : ' hidden') +
    '>' +
    '<div class="ui-field"><label class="ui-label ui-small" for="c-pe-co">' +
    tx('cell.company') +
    '</label><input class="ui-input" id="c-pe-co" data-in="pe-company" value="' +
    esc(p.companyName || '') +
    '" autocomplete="off"></div>' +
    '<div class="ui-field"><label class="ui-label ui-small" for="c-pe-name">' +
    tx('cell.contact') +
    '</label><input class="ui-input" id="c-pe-name" data-in="pe-contact" value="' +
    esc((p.contact || {}).name || '') +
    '" autocomplete="off"></div>' +
    '<div class="ui-field"><label class="ui-label ui-small" for="c-pe-units">' +
    tx('proj.range') +
    '</label><input class="ui-input ui-num" id="c-pe-units" inputmode="numeric" data-in="pe-units" value="' +
    (p.volumeKnown && p.unitsPerYear ? esc(num(p.unitsPerYear)) : '') +
    '" placeholder="' +
    tx('common.example', { x: num(50000) }) +
    '" autocomplete="off"></div>' +
    '</div>' +
    '</div>' +
    '<div class="ui-field"><span class="ui-label">' +
    tx('req.qty') +
    '</span><p class="c-form__static">' +
    tx('req.qtyStatic') +
    '</p></div>' +
    '<div class="ui-field"><label class="ui-label" for="c-req-addr">' +
    tx('req.addr') +
    '</label>' +
    '<textarea class="ui-textarea" id="c-req-addr" data-in="req-addr" rows="2" autocomplete="off">' +
    esc(d.address || '') +
    '</textarea></div>' +
    '<p class="c-form__signed">' +
    tx('req.signed', {
      name: c.name || '',
      company: (p && p.companyName) || co.name || '',
      contact: [c.email, c.phone].filter(Boolean).join(' · '),
    }) +
    '</p>' +
    '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg ui-btn--block" data-act="send-sample">' +
    tx('req.send') +
    ico('arrowRight') +
    '</button>' +
    '</section></div>'
  );
}
function sendSample() {
  if (state.view !== 'request') return;
  var d = draft(),
    r = pickedRef(d);
  if (!r || d.sending) return;
  d.sending = true;
  var req = safe(function () {
    return Store.createSample({
      text: withSplit(
        d.note != null && d.note.trim() ? d.note.trim() : d.text,
        d,
      ),
      state: d.q,
      project: withSplitPayload(projectPayload(d), d),
      refId: r.id,
      address: d.address,
      company: (d.project && d.project.company) || undefined,
      contact: (d.project && d.project.contact) || undefined,
    });
  }, null);
  d.sending = false;
  if (!req) return;
  state.draft = null;
  go('sent', { done: { kind: 'sample', id: req.id }, requestId: req.id });
}

/* ───────────────────────── Confirmation screens (sample sent, expert sent, order sent) ───────────────────────── */
function stepsHTML(keys) {
  return keys
    .map(function (k) {
      return (
        '<li><div>' +
        (typeof k === 'string' ? tx(k) : k[0]) +
        '<span>' +
        (typeof k === 'string' ? tx(k + 's') : k[1]) +
        '</span></div></li>'
      );
    })
    .join('');
}
function doneHTML() {
  var dn = state.done || {},
    r,
    html;
  if (dn.kind === 'order') {
    var o = orderById(dn.id) || {};
    var review = o.mode === 'review',
      lane = laneOf(o);
    r = itemRef(o) || {};
    var rep = review ? o.assignee || null : null;
    var who = rep ? repLead(rep, 'order') : t('rep.salesM');
    html =
      '<div class="c-done__fx" data-fx aria-hidden="true"></div>' +
      '<p class="ui-eyebrow c-done__kind" data-lane="' +
      lane.id +
      '">' +
      esc(lane.name) +
      ' · ' +
      esc(lane.sub) +
      '</p>' +
      (review
        ? '<h1 tabindex="-1">' +
          tx('done.toRep', { name: rep ? rep.name : t('rep.yoursM') }) +
          '</h1>' +
          '<p class="ui-lead">' +
          tx('done.reviewLead', { who: who }) +
          '</p>' +
          repHTML(rep, 'order') +
          '<div class="c-done__facts"><span class="ui-pill ui-pill--info">' +
          tx('done.reply') +
          '</span><span class="ui-pill ui-pill--soft">' +
          esc(eurHT(o.amountEur)) +
          ' · ' +
          esc(kg(o.qtyKg)) +
          '</span><span class="ui-pill ui-pill--soft">' +
          tx('done.noRetype') +
          '</span></div>'
        : '<h1 tabindex="-1">' +
          tx('done.confirmed') +
          '</h1>' +
          '<p class="ui-lead c-balance">' +
          tx('done.confirmedLead', { name: sig(r), qty: kg(o.qtyKg) }) +
          '</p>' +
          '<div class="c-done__facts"><span class="ui-pill">' +
          esc(eurHT(o.amountEur)) +
          '</span>' +
          (o.deliveryDate
            ? '<span class="ui-pill ui-pill--soft">' +
              tx('done.delivery', { date: day(o.deliveryDate) }) +
              '</span>'
            : '') +
          '</div>') +
      '<ol class="c-done__next">' +
      (review
        ? stepsHTML([
            'done.r1',
            [tx('done.r2', { who: rep ? rep.name : who }), tx('done.r2s')],
            'done.r3',
          ])
        : stepsHTML(['done.a1', 'done.a2'])) +
      '</ol>' +
      '<div class="c-done__actions"><button type="button" class="ui-btn ui-btn--primary ui-btn--lg" data-act="open-order" data-id="' +
      esc(dn.id) +
      '">' +
      tx('done.trackOrder') +
      ico('arrowRight') +
      '</button>' +
      '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="nav" data-view="home"><span>' +
      tx('common.backHome') +
      '</span></button></div>';
  } else {
    var req = reqById(dn.id) || {};
    var expert = dn.kind === 'expert';
    r = itemRef(req) || {};
    var erep = expert ? req.assignee || previewRep('expert', null) : null;
    var lx = laneLabels('expert');
    html =
      '<div class="c-done__fx' +
      (expert ? '' : ' c-done__fx--scent') +
      '" data-fx aria-hidden="true"></div>' +
      (expert
        ? '<p class="ui-eyebrow c-done__kind">' +
          esc(lx.name) +
          ' · ' +
          esc(lx.sub) +
          '</p>'
        : '') +
      '<h1 tabindex="-1">' +
      tx(expert ? 'done.expertT' : 'done.sentT') +
      '</h1>' +
      '<p class="ui-lead c-balance">' +
      (expert
        ? tx('done.expertLead')
        : tx('done.sampleLead', {
            name: sig(r),
            id: String(r.id || '').replace(/-/g, '-\u2060'),
          })) +
      '</p>' +
      (expert ? repHTML(erep, 'expert') : followHTML(req)) +
      '<ol class="c-done__next">' +
      (expert
        ? stepsHTML(['done.e1', 'done.e2'])
        : stepsHTML(['done.s1', 'done.s2', 'done.s3', 'done.s4'])) +
      '</ol>' +
      '<div class="c-done__actions"><button type="button" class="ui-btn ui-btn--primary ui-btn--lg" data-act="open-request" data-id="' +
      esc(dn.id) +
      '">' +
      tx('done.trackReq') +
      ico('arrowRight') +
      '</button>' +
      '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="nav" data-view="home"><span>' +
      tx('common.backHome') +
      '</span></button></div>';
  }
  var bar =
    dn.kind === 'sample'
      ? flowbar(5).replace(
          'data-act="flow-back"',
          'data-act="nav" data-view="home"',
        )
      : '';
  return (
    bar +
    '<section class="ui-card c-done' +
    (dn.kind === 'sample' ? ' c-done--scent' : '') +
    '" data-done>' +
    html +
    '</section>'
  );
}
function doneMount(root) {
  var dn = state.done || {};
  var variant = 'sent',
    color;
  var fx = root.querySelector('[data-fx]');
  if (dn.kind === 'sample' && fx) {
    // V4 §4: « from the flask to the nose » — the sample confirmation's one 3D moment (celebrate as fallback)
    var req = reqById(dn.id) || {},
      ref = itemRef(req) || {},
      f = flavourOfRef(ref);
    var s3 =
      window.NotaScent3D && !reduced()
        ? safe(function () {
            var cs =
              (
                (req.state &&
                  safe(function () {
                    return E.summary(req.state);
                  }, null)) ||
                {}
              ).understood || [];
            var notes = cs
              .map(function (u) {
                var c = colourOfValue(u.slot, u.value);
                return c && c.color;
              })
              .filter(Boolean);
            fx.classList.add('c-done__fx--3d');
            return window.NotaScent3D.mount(fx, {
              colors: (notes.length ? notes : [f.color]).slice(0, 3),
              finale: {
                title: t('sc.ok'),
                sub: t('sc.okSub', { name: sig(ref) }),
              },
              steps: [t('sc.s1'), t('sc.s2'), t('sc.s3')],
              eyebrow: t('sc.eyebrow'),
              label: t('sc.aria'),
              locale: loc(),
              duration: 2100,
            });
          }, null)
        : null;
    if (s3) {
      own(s3);
      fx.classList.add('has-scent');
    } else if (has('scent')) {
      fx.classList.remove('c-done__fx--3d');
      var sc = safe(function () {
        return RM.scent(fx, {
          color: f.color,
          label: t('done.sentT'),
          noteId: artOfRef(ref),
        });
      }, null);
      if (sc) {
        own(sc);
        fx.classList.add('has-scent');
      } else
        Mo.celebrate(fx, {
          variant: 'sent',
          label: t('done.sentT'),
          stamp: t('fx.stamp'),
        });
    } else
      Mo.celebrate(fx, {
        variant: 'sent',
        label: t('done.sentT'),
        stamp: t('fx.stamp'),
      });
  } else {
    if (dn.kind === 'order') {
      var o = orderById(dn.id) || {};
      variant = o.mode === 'review' ? 'review' : 'confirmed';
      if (variant === 'confirmed') color = flavourOfRef(itemRef(o)).color;
    }
    var fxo = {
      variant: variant,
      label:
        variant === 'review'
          ? t('fx.review')
          : variant === 'confirmed'
            ? t('done.confirmed')
            : t(dn.kind === 'expert' ? 'done.expertT' : 'done.sentT'),
      stamp: t('fx.stamp'),
    };
    if (color) fxo.color = color;
    if (fx) Mo.celebrate(fx, fxo);
  }
  var h = root.querySelector('h1');
  if (h)
    safe(function () {
      h.focus({ preventScroll: true });
    });
}

/* ───────────────────────── Commande ───────────────────────── */
var ord = null;
function openOrderForm(refId, requestId, reorder, preset) {
  var ref = refById(refId);
  if (!ref) return;
  var req = requestId ? reqById(requestId) : null;
  var p = (req && req.project) || null;
  var packs = (ref.packsKg || [1]).slice().sort(function (a, b) {
    return a - b;
  });
  var est = null;
  if (p && p.unitsPerYear && p.unitGrams && !p.volumeUnknown) {
    est = safe(function () {
      return E.estimateVolume({
        unitsPerYear: p.unitsPerYear,
        unitGrams: p.unitGrams,
        format:
          req.state && req.state.slots ? req.state.slots.format : undefined,
        ref: ref,
      });
    }, null);
  }
  var qty, pack;
  var past = orders().find(function (o) {
    return o.refId === refId;
  });
  if (preset && preset.qtyKg) {
    qty = preset.qtyKg;
    pack = preset.packKg;
  } else if (est && est.suggestedOrderKg && !(reorder && past)) {
    qty = est.suggestedOrderKg;
    pack = est.packKg;
  } else {
    qty = past ? past.qtyKg : ref.moqKg || packs[0];
    pack = past ? past.packKg : null;
  }
  // QA B1 — the pack always fits the quantity: the engine's bestPack() picks the fiche's pack that covers it best
  var bp = bestPackFor(ref, qty);
  if (
    bp &&
    (packs.indexOf(pack) < 0 ||
      Math.abs(qty / pack - Math.round(qty / pack)) > 1e-9)
  ) {
    pack = bp.packKg;
    qty = bp.qtyKg;
  }
  if (packs.indexOf(pack) < 0)
    pack =
      packs
        .filter(function (k) {
          return k <= qty;
        })
        .pop() || packs[0];
  go('order', {
    orderForm: {
      refId: refId,
      requestId: requestId || null,
      qtyKg: qty,
      typedQty: qty,
      packKg: pack,
      packManual: false,
      address: account().address || '',
      internalRef: '',
      est: est,
      project: p,
      fromOrder:
        (preset && preset.fromOrder) || (reorder && past ? past.id : null),
      back: state.view,
    },
  });
}
function bestPackFor(ref, qty) {
  if (!ref || !(qty > 0)) return null;
  if (typeof E.bestPack === 'function') {
    var b = safe(function () {
      return E.bestPack(ref, qty);
    }, null);
    if (b && b.packKg) return b;
  }
  var need = Math.max(qty, ref.moqKg || 0),
    best = null;
  (ref.packsKg || [1]).forEach(function (p) {
    var q = Math.round(Math.ceil(need / p - 1e-9) * p * 1000) / 1000;
    if (
      !best ||
      q < best.qtyKg - 1e-9 ||
      (Math.abs(q - best.qtyKg) < 1e-9 && p > best.packKg)
    )
      best = { packKg: p, packCount: Math.round(q / p), qtyKg: q };
  });
  if (best) {
    best.roundedUp = best.qtyKg > qty + 1e-9;
    best.requestedQtyKg = qty;
  }
  return best;
}
/* typed quantity → the quantity actually ordered (whole packs of the fiche, minimum order) */
function applyQty(f, typed) {
  var ref = refById(f.refId);
  f.typedQty = typed;
  f.qtyError = !(typed > 0);
  if (f.qtyError) return null;
  var bp;
  if (f.packManual) {
    var q =
      Math.round(
        Math.ceil(Math.max(typed, ref.moqKg || 0) / f.packKg - 1e-9) *
          f.packKg *
          1000,
      ) / 1000;
    bp = {
      packKg: f.packKg,
      packCount: Math.round(q / f.packKg),
      qtyKg: q,
      roundedUp: q > typed + 1e-9,
    };
  } else bp = bestPackFor(ref, typed);
  if (!bp) {
    f.qtyKg = typed;
    return null;
  }
  f.packKg = bp.packKg;
  f.qtyKg = bp.qtyKg;
  f.rounded = bp.roundedUp ? bp : null;
  return bp;
}
function orderRoute(f) {
  var ref = refById(f.refId);
  return (
    safe(function () {
      return E.route({
        ref: ref,
        qtyKg: f.qtyKg,
        packKg: f.packKg,
        thresholdEur: threshold(),
      });
    }, null) || {
      mode: 'auto',
      amountEur: f.qtyKg * ref.pricePerKg,
      leadDays: ref.leadDays,
      deliveryDate: null,
      reasons: [],
    }
  );
}
function packLine(bp) {
  return {
    qty: kg(bp.qtyKg),
    count: num(bp.packCount || Math.round(bp.qtyKg / bp.packKg)),
    pack: kg(bp.packKg),
  };
}
function orderHTML() {
  var f = state.orderForm;
  var ref = f && refById(f.refId);
  if (!ref)
    return (
      '<div class="ui-card ui-card--dashed c-empty">' +
      tx('order.notFound') +
      '</div>'
    );
  var req = f.requestId ? reqById(f.requestId) : null;
  var packs = (ref.packsKg || [1]).slice().sort(function (a, b) {
    return a - b;
  });
  var p = f.project,
    helper = '';
  if (p && p.unitsPerYear && f.est) {
    helper =
      '<p class="ui-hint" data-order-helper>' +
      tx('order.helper', {
        units: unitsPhrase(p.unitsPerYear, reqUnit(p)),
        kg: kg(f.est.kgPerYear),
      }) +
      '</p>';
  }
  var from = f.fromOrder ? orderById(f.fromOrder) : null;
  var sub = from
    ? t('order.subFrom', {
        no: no(itemNo(from)),
        date: dayLong(createdAt(from)),
      })
    : req
      ? t(isFinal(req) ? 'order.subReceived' : 'order.subPending')
      : t('order.subCatalog');
  var rep = previewRep('order', ref);
  var auto = laneLabels('auto'),
    rev = laneLabels('review');
  return (
    '<div class="c-narrow">' +
    '<div class="c-dethead" data-reveal>' +
    '<button type="button" class="ui-iconbtn" data-act="order-back" aria-label="' +
    tx('common.back') +
    '">' +
    ico('arrowLeft') +
    '</button>' +
    '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
    tx('order.eyebrow') +
    '</p><h1>' +
    T(sig(ref)) +
    '</h1></div>' +
    '</div>' +
    '<section class="ui-card c-form" data-reveal>' +
    '<div class="c-form__ref">' +
    sw(flavourOfRef(ref)) +
    '<div class="c-form__ref-txt"><strong>' +
    T(sig(ref)) +
    '</strong><span>' +
    esc(ref.id) +
    ' · ' +
    esc(sub) +
    '</span></div></div>' +
    '<div class="c-form__grid">' +
    '<div class="ui-field"><label class="ui-label" for="c-o-qty">' +
    tx('order.qty') +
    '</label>' +
    '<div class="c-qty"><input class="ui-input" id="c-o-qty" type="text" inputmode="decimal" data-in="o-qty" data-oqty value="' +
    esc(
      f.qtyError
        ? f.rawQty || ''
        : dec1(f.typedQty != null ? f.typedQty : f.qtyKg),
    ) +
    '" autocomplete="off" aria-describedby="c-o-qty-msg" aria-invalid="' +
    !!f.qtyError +
    '">' +
    '<div class="c-qty__steps"><button type="button" data-act="o-step" data-dir="-1" aria-label="' +
    tx('order.dec') +
    '">' +
    ico('minus', 'c-ico--16') +
    '</button><button type="button" data-act="o-step" data-dir="1" aria-label="' +
    tx('order.inc') +
    '">' +
    ico('plus', 'c-ico--16') +
    '</button></div></div>' +
    '<p class="c-qty__msg" id="c-o-qty-msg" data-qty-msg role="status"></p></div>' +
    '<div class="ui-field"><label class="ui-label" for="c-o-pack">' +
    tx('order.pack') +
    '</label>' +
    '<div class="c-select"><select class="ui-select" id="c-o-pack" data-in="o-pack" data-opack>' +
    packs
      .map(function (k) {
        return (
          '<option value="' +
          k +
          '"' +
          (k === f.packKg ? ' selected' : '') +
          '>' +
          kg(k) +
          '</option>'
        );
      })
      .join('') +
    '</select>' +
    ico('chevron', 'c-ico--16') +
    '</div></div>' +
    '</div>' +
    helper +
    '<div class="c-total" aria-live="polite">' +
    '<div class="c-total__line"><span class="c-total__calc" data-o-calc></span><span class="c-total__amount"><span data-o-amount></span></span></div>' +
    '<div class="c-total__meta"><span>' +
    tx('order.priceFrom', { id: ref.id }) +
    '</span><span>' +
    tx('order.delivery') +
    ' <b data-o-delivery></b></span></div>' +
    '</div>' +
    '<div class="ui-field"><label class="ui-label" for="c-o-addr">' +
    tx('req.addr') +
    '</label>' +
    '<textarea class="ui-textarea" id="c-o-addr" data-in="o-addr" rows="2" autocomplete="off">' +
    esc(f.address) +
    '</textarea></div>' +
    '<div class="ui-field"><label class="ui-label" for="c-o-ref">' +
    tx('order.internal') +
    '<span class="c-label-opt">' +
    tx('common.optional') +
    '</span></label>' +
    '<input class="ui-input" id="c-o-ref" data-in="o-ref" value="' +
    esc(f.internalRef) +
    '" placeholder="' +
    tx('common.example', { x: 'BC-2026-114' }) +
    '" autocomplete="off"></div>' +
    '<div class="c-route" data-route data-mode="auto" role="status">' +
    '<span class="c-route__ico"><span data-for="auto">' +
    ico('bolt') +
    '</span><span data-for="review">' +
    ico('team') +
    '</span></span>' +
    '<div class="c-route__msg">' +
    '<div data-for="auto"><small>' +
    esc(auto.name) +
    '</small><strong>' +
    tx('order.autoT') +
    '</strong><p>' +
    tx('order.autoP') +
    '</p></div>' +
    '<div data-for="review"><small>' +
    esc(rev.name) +
    '</small><strong>' +
    tx('order.reviewT') +
    '</strong>' +
    '<p><span data-route-why></span> ' +
    tx('order.reviewP2') +
    '</p>' +
    '<button type="button" class="c-linkbtn c-linkbtn--sm c-route__fix" data-act="o-suggest" data-route-fix hidden><span></span></button>' +
    repHTML(rep, 'order') +
    '</div>' +
    '</div>' +
    '</div>' +
    '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg ui-btn--block" data-act="send-order" data-send-order>' +
    tx('order.send') +
    ico('arrowRight') +
    '</button>' +
    '</section></div>'
  );
}
function orderMount(root) {
  ord = { root: root, amount: null, mode: null };
  own({
    destroy: function () {
      ord = null;
    },
  });
  paintOrder(false);
}
function paintOrder(animated) {
  if (!ord) return;
  var f = state.orderForm,
    ref = refById(f.refId),
    root = ord.root;
  var msg = root.querySelector('[data-qty-msg]'),
    input = root.querySelector('[data-oqty]'),
    send = root.querySelector('[data-send-order]');
  // QA m5 — 0, letters or a negative quantity: an inline error and no sending
  if (f.qtyError) {
    msg.textContent = t('order.qtyErr');
    msg.className = 'c-qty__msg is-error';
    input.setAttribute('aria-invalid', 'true');
    send.disabled = true;
    return;
  }
  input.setAttribute('aria-invalid', 'false');
  send.disabled = false;
  msg.className = 'c-qty__msg';
  msg.textContent = f.rounded ? t('order.rounded', packLine(f.rounded)) : '';
  var sel = root.querySelector('[data-opack]');
  if (sel && +sel.value !== f.packKg) sel.value = String(f.packKg);
  var rt = orderRoute(f);
  root.querySelector('[data-o-calc]').textContent =
    kg(f.qtyKg) + ' × ' + perKg(ref.pricePerKg);
  var amountEl = root.querySelector('[data-o-amount]');
  if (
    animated &&
    ord.amount != null &&
    ord.amount !== rt.amountEur &&
    lang() === 'fr'
  )
    Mo.countUp(amountEl, rt.amountEur, {
      from: ord.amount,
      duration: 480,
      suffix: NB + '€' + NB + 'HT',
    });
  else amountEl.textContent = eurHT(rt.amountEur);
  ord.amount = rt.amountEur;
  var del = root.querySelector('[data-o-delivery]');
  del.textContent = rt.deliveryDate
    ? day(rt.deliveryDate)
    : t('days.within', { n: rt.leadDays || ref.leadDays });
  var banner = root.querySelector('[data-route]');
  if (banner.getAttribute('data-mode') !== rt.mode)
    banner.setAttribute('data-mode', rt.mode);
  // QA B1 — the reason shown is the rule that actually fired (engine route()), never a fixed « Volume important »
  var why = root.querySelector('[data-route-why]'),
    fix = root.querySelector('[data-route-fix]');
  var reason = rt.primaryReason || (rt.reasons && rt.reasons[0]) || '';
  if (why)
    why.textContent =
      rt.mode === 'review' && reason
        ? t('order.why', { reason: typo(reason) })
        : '';
  var sug =
    rt.mode === 'review' &&
    (rt.primaryRule === 'pack' || rt.primaryRule === 'moq')
      ? rt.suggestion || bestPackFor(ref, f.qtyKg)
      : null;
  if (sug && Math.abs(sug.qtyKg * ref.pricePerKg) >= threshold()) sug = null;
  if (fix) {
    fix.hidden = !sug;
    if (sug) {
      ord.suggest = sug;
      fix.querySelector('span').textContent =
        t('order.suggest', packLine(sug)) + ' ' + t('order.suggestWhy');
    }
  }
  ord.mode = rt.mode;
}
function parseQty(s) {
  var raw = String(s).replace(/[\s\u00a0\u202f\u2019']/g, '');
  if (!/^\d+([.,]\d+)?$/.test(raw)) return 0;
  var v = parseFloat(raw.replace(',', '.'));
  return isFinite(v) && v > 0 ? Math.min(v, 100000) : 0;
}
function sendOrder() {
  var f = state.orderForm;
  if (state.view !== 'order' || !f || !f.qtyKg || f.qtyError || f.sending)
    return;
  f.sending = true;
  var o = safe(function () {
    return Store.createOrder({
      requestId: f.requestId || undefined,
      refId: f.refId,
      qtyKg: f.qtyKg,
      packKg: f.packKg,
      address: f.address,
      internalRef: f.internalRef,
    });
  }, null);
  f.sending = false;
  if (!o) return;
  state.listTab = 'active';
  if (state.draft && state.draft.anchor) state.draft = null;
  go('orderDone', {
    done: { kind: 'order', id: o.id },
    orderId: o.id,
    orderForm: null,
  });
}

/* ───────────────────────── Demande d'expert (relay) ───────────────────────── */
function expertHTML() {
  var d = draft();
  if (!d.q) {
    d.analysis = analyzeText(d.text || '');
    d.q = E.createState(d.analysis);
  }
  var sum = summaryOf(d),
    p = d.project,
    none = state.expertReason === 'none';
  var fmt = p ? projectFormat(d) : null,
    est = p ? estimate(d) : null;
  var proj = [];
  if (p) {
    proj.push([
      tx('cell.company'),
      esc(p.companyName || '—') +
        (p.company && p.company.activity
          ? ' · ' +
            esc([p.company.activity, p.company.city].filter(Boolean).join(', '))
          : ''),
    ]);
    proj.push([
      tx('cell.contact'),
      esc((p.contact || {}).name || '') +
        ((p.contact || {}).email ? ' · ' + esc(p.contact.email) : '') +
        ((p.contact || {}).phone ? ' · ' + esc(p.contact.phone) : ''),
    ]);
    if (p.stage) proj.push([tx('cell.stage'), esc(stageLabel(p.stage))]);
    proj.push([
      tx('cell.volume'),
      p.volumeKnown && p.unitsPerYear
        ? esc(unitsPhrase(p.unitsPerYear, fmt)) +
          (est
            ? ' · ' +
              esc(t('perYear.short', { v: '≈' + NB + kg(est.kgPerYear) }))
            : '')
        : tx('common.tbd'),
    ]);
    if (p.horizon)
      proj.push([tx('proj.horizon'), esc(horizonLabel(p.horizon))]);
  } else {
    proj.push([tx('cell.company'), esc(company().name || '')]);
    proj.push([
      tx('cell.contact'),
      esc(contact().name || '') + ' · ' + esc(contact().email || ''),
    ]);
  }
  var lx = laneLabels('expert');
  var customs = d.customs
    ? Object.keys(d.customs).map(function (k) {
        return d.customs[k];
      })
    : [];
  var rep = previewRep('expert', null);
  return (
    '<div class="c-narrow">' +
    '<div class="c-dethead" data-reveal>' +
    '<button type="button" class="ui-iconbtn" data-act="expert-back" aria-label="' +
    tx('common.back') +
    '">' +
    ico('arrowLeft') +
    '</button>' +
    '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
    esc(lx.name) +
    ' · ' +
    esc(lx.sub) +
    '</p><h1>' +
    tx('ex.h1') +
    '</h1></div>' +
    '</div>' +
    (none
      ? '<div class="ui-banner" data-reveal style="margin-bottom:20px">' +
        ico('info') +
        '<div>' +
        t('ex.none') +
        '</div></div>'
      : '') +
    '<p class="ui-lead" data-reveal style="margin-bottom:24px">' +
    tx('ex.lead') +
    '</p>' +
    '<section class="ui-card c-synth" data-reveal>' +
    '<div class="c-synth__h"><span class="c-tile c-tile--dark">' +
    ico('doc') +
    '</span><div class="c-synth__h-txt"><strong>' +
    tx('ex.synth') +
    '</strong><span>' +
    tx('ex.synthSub') +
    '</span></div></div>' +
    '<div class="c-synth__sec"><span class="ui-eyebrow">' +
    tx('ex.words') +
    '</span><p class="c-synth__quote">' +
    esc(quote(d.text || '')) +
    '</p>' +
    (customs.length
      ? '<p class="ui-small ui-muted">' +
        tx('ex.spelled', { list: customs.map(quote).join(', ') }) +
        '</p>'
      : '') +
    '</div>' +
    '<div class="c-synth__sec"><span class="ui-eyebrow">' +
    tx('ex.criteria') +
    '</span><div class="c-recapcard__chips">' +
    (criteria(sum)
      .map(function (u) {
        return (
          '<span class="ui-chip' +
          chipClass(chipKind(null, u)) +
          '">' +
          T(u.label) +
          '</span>'
        );
      })
      .join('') + splitChipHTML(d) ||
      '<span class="ui-muted">' + tx('ex.noCriteria') + '</span>') +
    '</div>' +
    ((sum.missing || []).filter(function (s) {
      return !PROJECT_SLOTS[s];
    }).length
      ? '<p class="ui-small ui-muted">' +
        tx('ex.toRefine', {
          list: sum.missing
            .filter(function (s) {
              return !PROJECT_SLOTS[s];
            })
            .map(function (s) {
              return missLabel(s).toLowerCase();
            })
            .join(', '),
        }) +
        '</p>'
      : '') +
    '</div>' +
    ((sum.deductions || []).length
      ? '<div class="c-synth__sec"><span class="ui-eyebrow">' +
        tx('ex.deds') +
        '</span><ul class="c-deductions">' +
        sum.deductions
          .map(function (x) {
            return (
              '<li><div class="c-ded">' +
              ico('bulb') +
              '<span class="c-ded__txt"><strong>' +
              T(x.label) +
              '</strong><span class="c-ded__why">' +
              T(x.because) +
              '</span></span></div></li>'
            );
          })
          .join('') +
        '</ul></div>'
      : '') +
    '<div class="c-synth__sec"><span class="ui-eyebrow">' +
    tx('ex.project') +
    '</span><dl class="c-kv">' +
    proj
      .map(function (x) {
        return '<dt>' + x[0] + '</dt><dd>' + x[1] + '</dd>';
      })
      .join('') +
    '</dl></div>' +
    '<div class="c-synth__sec"><label class="ui-eyebrow" for="c-ex-note">' +
    tx('ex.note') +
    ' <span class="c-label-opt" style="text-transform:none;letter-spacing:0">' +
    tx('common.optional') +
    '</span></label>' +
    '<textarea class="ui-textarea" id="c-ex-note" data-in="ex-note" data-enter="submit" rows="2" placeholder="' +
    tx('ex.notePh') +
    '">' +
    esc(d.expertNote || '') +
    '</textarea>' +
    taHint() +
    '</div>' +
    '<div class="c-synth__foot">' +
    repHTML(rep, 'expert') +
    '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg ui-btn--block" data-act="send-expert">' +
    tx('ex.send') +
    ico('arrowRight') +
    '</button></div>' +
    '</section></div>'
  );
}
function sendExpert() {
  if (state.view !== 'expert') return;
  var d = draft();
  if (d.sending) return;
  d.sending = true;
  var text = withSplit(
    d.text +
      (d.expertNote && d.expertNote.trim() ? ' — ' + d.expertNote.trim() : ''),
    d,
  );
  var req = safe(function () {
    return Store.createExpert({
      text: text,
      state: d.q,
      project: withSplitPayload(
        d.project
          ? projectPayload(d)
          : {
              company: company(),
              companyName: company().name,
              contact: contact(),
              volumeKnown: false,
            },
        d,
      ),
    });
  }, null);
  d.sending = false;
  if (!req) return;
  state.draft = null;
  go('expertSent', {
    done: { kind: 'expert', id: req.id },
    requestId: req.id,
  });
}

export {
  applyQty,
  doneHTML,
  doneMount,
  expertHTML,
  horizonLabel,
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
  stageLabel,
};
