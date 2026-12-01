/* Nota — écran d'analyse (labo animé) et choix des références recommandées. */
import {
  E,
  Mo,
  artOfRef,
  draft,
  ico,
  later,
  loc,
  own,
  reduced,
  safe,
  state,
  t,
  tx,
} from './ui.js';
import { go } from './app.js';

/* ───────────────────────── Analyse — the lab scene (3D catalogue galaxy inside the kit) ───────────────────────── */
function labTitles() {
  return [t('lab.1'), t('lab.2'), t('lab.3'), t('lab.4')];
}
function pickRefs(rec) {
  return (rec.picks || []).map(function (p, i) {
    return {
      id: p.ref.id,
      name: p.ref.name,
      color: p.ref.color,
      tag: p.tag,
      best: i === 0,
      noteId: artOfRef(p.ref),
    };
  });
}
function recommendFor(d) {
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

export { analyseHTML, analyseMount, pickRefs, recommendFor };
