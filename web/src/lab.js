/* Nota — écran d'analyse (labo animé) et choix des références recommandées. */

import {
  E,
  Mo,
  artOfRef,
  draft,
  ico,
  later,
  loc,
  noteById,
  own,
  reduced,
  safe,
  sig,
  state,
  t,
  tx,
} from './ui.js';
import { go } from './app.js';
import { tasteOf } from './views/flow.js';

/* ───────────────────────── Analyse — the lab scene (3D catalogue galaxy inside the kit) ───────────────────────── */
function labTitles() {
  return [t('lab.1'), t('lab.2'), t('lab.3'), t('lab.4')];
}
function pickRefs(rec) {
  return (rec.picks || []).map(function (p, i) {
    return {
      id: p.ref.id,
      name: p.ref.accord ? p.ref.accordName : sig(p.ref),
      color: p.ref.color,
      tag: p.tag,
      best: i === 0,
      noteId: artOfRef(p.ref),
    };
  });
}
function recommendFor(d) {
  var acc = comboRec(d);
  if (acc) return acc;
  return (
    safe(function () {
      return E.recommend(d.q);
    }, null) || {
      picks: [],
      none: true,
      analyzed: (E.CATALOG || []).length,
      compatible: 0,
      relaxed: [],
    }
  );
}
/* V6.4 — an accord is answered with combos of 2–3 specific scents (src/accords.js), never with one product;
   a single flavour keeps the catalogue recommendation */
function accKit() {
  var A = window.NotaAccords;
  return A && typeof A.recommend === 'function' ? A : null;
}
function comboRec(d) {
  var A = accKit();
  if (!A || !d || !d.q || d.anchor) return null;
  var tt = tasteOf(d);
  if (tt.mode !== 'accord') return null;
  var notes = (tt.notes || []).filter(function (id) {
    return !!noteById(id);
  });
  if (notes.length < 2) return null;
  var r = safe(function () {
    return A.recommend({
      notes: notes,
      text: d.text,
      slots: (d.q && d.q.slots) || {},
      universe: d.universe,
      split: d.split || null,
    });
  }, null);
  if (!r || !r.combos || !r.combos.length) return null;
  var picks = r.combos
    .map(function (c) {
      var ref = safe(function () {
        return E.getRef(c.id);
      }, null);
      return ref
        ? {
            ref: ref,
            combo: c,
            score: c.score,
            tag: A.tagText(c),
            reasons: c.reasons.map(A.reasonText),
            source: ref.source,
          }
        : null;
    })
    .filter(Boolean);
  if (!picks.length) return null;
  return {
    picks: picks,
    none: false,
    analyzed: r.considered,
    compatible: r.candidates,
    relaxed: [],
    accord: true,
    dropped: r.dropped || [],
  };
}
function analyseHTML() {
  return (
    '<div class="c-labwrap">' +
    '<section class="ui-stage c-lab" data-lab aria-label="' +
    tx('lab.aria') +
    '"></section>' +
    '<p class="c-labnote">' +
    ico('shield', 'c-ico--18') +
    '<span>' +
    tx('lab.note') +
    '</span></p>' +
    '</div>'
  );
}
function analyseMount(root) {
  var d = draft();
  d.rec = recommendFor(d);
  var rec = d.rec,
    gone = false;
  var next = function () {
    if (gone || state.view !== 'analyse') return;
    gone = true;
    if (rec.none || !rec.picks.length) go('expert', { expertReason: 'none' });
    else go('proposals');
  };
  var lab = Mo.lab(root.querySelector('[data-lab]'), {
    total: rec.analyzed || (E.CATALOG || []).length,
    compatible: rec.compatible,
    refs: pickRefs(rec),
    catalog: (E.CATALOG || []).map(function (r) {
      return { id: r.id, color: r.color };
    }),
    text: d.text,
    keywords: ((d.analysis && d.analysis.spans) || [])
      .map(function (s) {
        return s.word;
      })
      .filter(Boolean),
    captions: labTitles(),
    duration: 6000,
    locale: loc(),
    label: t('lab.aria'),
    phases: [t('lab.p1'), t('lab.p2'), t('lab.p3'), t('lab.p4')],
    checks: [t('lab.c1'), t('lab.c2'), t('lab.c3')],
    labels: {
      skip: t('lab.skip'),
      read: [t('lab.read1'), t('lab.read')],
      compatible: [t('lab.compat1'), t('lab.compat')],
      kept: [t('lab.kept1'), t('lab.kept')],
    },
  });
  own({
    destroy: function () {
      gone = true;
      safe(function () {
        if (lab.skip) lab.skip();
      });
      safe(function () {
        if (lab.destroy) lab.destroy();
      });
    },
  });
  Promise.resolve(lab.done).then(function () {
    setTimeout(next, reduced() ? 0 : 250);
  }, next);
  // absolute safety net: the journey never stalls on an animation
  later(next, 12000);
}

export { accKit, analyseHTML, analyseMount, pickRefs, recommendFor };
