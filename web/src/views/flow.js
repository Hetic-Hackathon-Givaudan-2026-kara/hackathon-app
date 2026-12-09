/* Nota — parcours de demande : composeur et analyse du texte, besoin, précisions (questions, « Autre… »,
   projet), propositions. */

import {
  AI,
  Art,
  CHECK_SVG,
  E,
  FAMILY_FALLBACK,
  ICON,
  Mo,
  NB,
  NN,
  RM,
  STR,
  T,
  account,
  ago,
  aiSlotsOf,
  artIdOf,
  artSVG,
  asDate,
  cap,
  chipClass,
  chipKind,
  colourOfValue,
  company,
  compo,
  contact,
  contrastInk,
  createdAt,
  cssEsc,
  cur2,
  day,
  dayLong,
  dec1,
  dot,
  draft,
  esc,
  eur,
  familyMeta,
  flavourOfRef,
  flowbar,
  has,
  ico,
  iconOf,
  initials,
  itemName,
  itemNo,
  itemRef,
  kbdHTML,
  kg,
  kgDecimals,
  label,
  lang,
  later,
  li,
  loc,
  nIcon,
  newDraft,
  no,
  nodeFrom,
  noteById,
  noteFlavour,
  noteList,
  noteStyle,
  num,
  optMeta,
  orderById,
  orders,
  own,
  pct,
  perKg,
  plain,
  quote,
  reduced,
  rowOf,
  safe,
  saveSession,
  sig,
  state,
  statusPill,
  sw,
  syncChips,
  t,
  tn,
  toast,
  tx,
  typo,
  uiIcon,
  unitsShort,
} from '../ui.js';
import { go } from '../app.js';
import { startVoice, stopVoice } from '../voice.js';
import { accKit, pickRefs, recommendFor } from '../lab.js';
import { openOrderForm } from '../views/forms.js';

/* ───────────────────────── Analysis with history (orders) ───────────────────────── */
var EMPTY_A = {
  spans: [],
  understood: [],
  precision: 0,
  status: '',
  slots: {},
  deductions: [],
  missing: [],
};
/* opts (v2) : aiFrom = phrase dont la lecture de Qwen est reprise (texte d'origine quand des saveurs ont été
   effacées du texte analysé) ; dropNotes = saveurs retirées par le client ; noTaste = sans aucune saveur. */
function analyzeText(text, opts) {
  var o = opts || {};
  var ctx = { orders: orders(), today: new Date() };
  var ai = AI ? AI.peek(o.aiFrom || text) : null;
  if (ai && ai.used) {
    var slots = Object.assign({}, ai.slots);
    if (o.noTaste) {
      delete slots.notes;
      delete slots.custom;
      delete slots.family;
    } else if (o.dropNotes && slots.notes)
      slots.notes = slots.notes.filter(function (n) {
        return o.dropNotes.indexOf(n) < 0;
      });
    ctx.ai = { slots: slots, evidence: ai.evidence, model: ai.model };
  }
  return (
    safe(function () {
      return E.analyze(text, ctx);
    }, null) ||
    safe(function () {
      return E.analyze(text);
    }, null) ||
    EMPTY_A
  );
}
function historyOf(a) {
  var h = a && a.history;
  return h && h.mentioned ? h : null;
}
/* exactly one past order fits and the sentence is complete ⇒ treat it as the anchor right away */
function singleMatch(h) {
  if (!h || h.incomplete || h.noMatch) return null;
  var m = h.matches || [];
  if (m.length !== 1) return null;
  return orderById(typeof m[0] === 'object' ? m[0].id : m[0]);
}
/* what the anchored brief already knows (taste, product, format…) as composer chips */
function anchoredChips(order, h, a) {
  var st =
    typeof E.createStateFromOrder === 'function'
      ? safe(function () {
          return E.createStateFromOrder(order, (h && h.modifiers) || [], a);
        }, null)
      : null;
  var sum = st
    ? safe(function () {
        return E.summary(st);
      }, null)
    : null;
  return ((sum && sum.understood) || []).filter(function (u) {
    return u && u.label && u.slot !== 'term' && u.kind !== 'synonym';
  });
}
function recentOrders(n) {
  return orders()
    .slice()
    .sort(function (x, y) {
      return (asDate(createdAt(y)) || 0) - (asDate(createdAt(x)) || 0);
    })
    .slice(0, n || 5);
}
function modLabel(m) {
  return typo(
    m.label || t(m.dir > 0 ? 'mod.more' : 'mod.less', { attr: m.attr || '' }),
  );
}
/* QA M4 — one precision everywhere: the composer shows the gauge the Précisions screen will open with
   (same engine state, same pre-filled contact, same anchor). The engine's own number wins when it has one. */
function previewPrecision(text, a, anchor) {
  if (!text.trim()) return 0;
  if (typeof E.precisionPreview === 'function') {
    var pp = safe(function () {
      return E.precisionPreview(a, {
        orders: orders(),
        anchor: anchor || null,
        account: account(),
      });
    }, null);
    if (typeof pp === 'number') return pp;
  }
  var tmp = newDraft(text);
  tmp.analysis = a;
  tmp.q =
    anchor && typeof E.createStateFromOrder === 'function'
      ? safe(function () {
          return E.createStateFromOrder(
            anchor,
            (a.history && a.history.modifiers) || [],
            a,
          );
        }, null)
      : null;
  if (!tmp.q)
    tmp.q = safe(function () {
      return E.createState(a);
    }, null);
  if (!tmp.q) return Math.round(a.precision || 0);
  if (anchor)
    tmp.anchor = {
      orderId: anchor.id,
      refId: anchor.refId,
      modifiers: (a.history && a.history.modifiers) || [],
    };
  safe(function () {
    ensureProject(tmp);
  });
  var sum = summaryOf(tmp);
  return typeof sum.precision === 'number'
    ? sum.precision
    : Math.round(a.precision || 0);
}

/* ───────────────────────── Composer (Accueil hero + Besoin) ─────────────────────────
   One surface: auto-growing textarea with a mirror that marks what is understood, the history anchor / sheet under
   the text, a compact understanding row, and a slim toolbar (hint · dictation · small mic · Continuer). */
var cmp = null;
function composerHTML(o) {
  o = o || {};
  return (
    '<div class="c-cmp' +
    (o.glass ? ' c-cmp--glass' : '') +
    ' is-empty" data-cmp>' +
    '<div class="c-cmp__field">' +
    '<div class="c-mirror" data-mirror aria-hidden="true"></div>' +
    '<textarea class="c-ta" data-in="need" data-need data-enter="submit" rows="' +
    (o.rows || 3) +
    '" spellcheck="false" autocomplete="off" ' +
    'aria-label="' +
    esc(o.label || t('cmp.aria')) +
    '" aria-describedby="c-cmp-hint" placeholder="' +
    esc(o.placeholder || t('cmp.ph')) +
    '"></textarea>' +
    '</div>' +
    '<div class="c-hist" data-hist><div class="c-hist__in"><div class="c-hist__pad" data-hist-body></div></div></div>' +
    '<div class="c-cmp__live" data-live>' +
    '<div class="c-cmp__chips"><span class="c-cmp__tray" data-tray aria-live="polite"></span><span class="c-cmp__notes" data-notes></span></div>' +
    '<div class="c-meter" aria-hidden="true"><span class="c-meter__k">' +
    tx('cmp.meter') +
    '</span><b class="c-meter__n" data-meter-n>' +
    esc(pct(0)) +
    '</b><div class="c-meter__bar" data-meter><i></i></div></div>' +
    '</div>' +
    '<div class="c-cmp__bar">' +
    '<span class="c-cmp__hint" id="c-cmp-hint" data-hint>' +
    kbdHTML('hint.continue') +
    '</span>' +
    '<span class="c-cmp__dict" data-dict role="status"><i class="c-rec" aria-hidden="true"></i><span class="c-cmp__wave" data-wave aria-hidden="true"></span>' +
    '<span data-dict-label>' +
    tx('cmp.listening') +
    '</span><small data-dict-sim hidden>' +
    tx('cmp.simMic') +
    '</small></span>' +
    '<button type="button" class="c-mic" data-act="mic" data-mic aria-pressed="false" aria-label="' +
    tx('cmp.mic') +
    '" title="' +
    tx('cmp.mic') +
    '">' +
    '<span class="c-mic__g">' +
    uiIcon('mic', 'mic') +
    '</span><i class="c-mic__stop" aria-hidden="true"></i></button>' +
    '<button type="button" class="c-go" data-act="cmp-go" data-go data-empty="true"><span>' +
    tx('cmp.go') +
    '</span>' +
    ico('arrowRight') +
    '</button>' +
    '</div>' +
    '</div>'
  );
}
function mountComposer(root, o) {
  o = o || {};
  var el = root.querySelector('[data-cmp]');
  if (!el) return null;
  var q = function (s) {
    return el.querySelector(s);
  };
  cmp = {
    el: el,
    ctx: o.ctx || 'need',
    field: o.field || null,
    glass: !!o.glass,
    ta: q('[data-need]'),
    mirror: q('[data-mirror]'),
    tray: q('[data-tray]'),
    notes: q('[data-notes]'),
    hist: q('[data-hist]'),
    histBody: q('[data-hist-body]'),
    hint: q('[data-hint]'),
    dictLabel: q('[data-dict-label]'),
    dictSim: q('[data-dict-sim]'),
    mic: q('[data-mic]'),
    go: q('[data-go]'),
    waveHost: q('[data-wave]'),
    seen: {},
    pulsed: {},
    timer: 0,
    typing: null,
    voice: null,
    wave: null,
    lastPct: 0,
    a: null,
    anchorId: null,
    picked: false,
    dismissed: false,
    forceSheet: false,
    histSig: null,
    histKey: '',
    histMode: 'none',
    hintTimer: 0,
    histReady: false,
    histTimer: 0,
    typingText: null,
  };
  var c = cmp;
  c.ta.addEventListener('scroll', function () {
    c.mirror.scrollTop = c.ta.scrollTop;
  });
  own({
    destroy: function () {
      stopVoice(true);
      if (c.typing && c.typing.cancel)
        safe(function () {
          c.typing.cancel();
        });
      clearTimeout(c.timer);
      clearTimeout(c.hintTimer);
      clearTimeout(c.histTimer);
      safe(function () {
        if (c.wave && c.wave.destroy) c.wave.destroy();
      });
      if (cmp === c) cmp = null;
    },
  });
  return cmp;
}
/* QA m1 — the field grows up to its CSS max-height, then scrolls inside: « Continuer » never leaves the screen. */
function growTextarea() {
  if (!cmp) return;
  var ta = cmp.ta;
  ta.style.height = 'auto';
  var max = parseFloat(getComputedStyle(ta).maxHeight) || Infinity;
  var h = Math.min(Math.max(ta.scrollHeight, 0), max);
  ta.style.height = h + 'px';
  cmp.mirror.style.height = h + 'px';
  cmp.el.classList.toggle('is-scrolling', ta.scrollHeight > max + 1);
  cmp.mirror.scrollTop = ta.scrollTop;
  keepCtaVisible();
}
/* « Continuer » never leaves the screen while the composer grows or the chooser opens (QA m1) */
function keepCtaVisible() {
  if (
    !cmp ||
    (document.activeElement !== cmp.ta &&
      !cmp.el.contains(document.activeElement))
  )
    return;
  var b = cmp.go.getBoundingClientRect().bottom,
    over = b - (window.innerHeight - 16);
  if (over > 0)
    window.scrollBy({ top: over, behavior: reduced() ? 'auto' : 'smooth' });
}
/* QA M6 — a warning never outlives its cause */
function resetHint() {
  if (!cmp) return;
  clearTimeout(cmp.hintTimer);
  if (cmp.hint.classList.contains('is-warn')) {
    cmp.hint.innerHTML = kbdHTML('hint.continue');
    cmp.hint.classList.remove('is-warn');
  }
  cmp.el.classList.remove('is-shake');
}
function onComposerInput(fromUser) {
  if (!cmp) return;
  growTextarea();
  var filled = !!cmp.ta.value.trim();
  cmp.go.setAttribute('data-empty', String(!filled));
  cmp.el.classList.toggle('is-empty', !filled);
  if (filled) resetHint();
  if (cmp.ctx === 'need') draft().typed = cmp.ta.value;
  else if (cmp.ctx === 'home') {
    state.homeText = cmp.ta.value;
    saveSession();
  }
  // QA M3 — the history chooser waits for a pause in typing (or Entrée), never opens mid-word
  if (fromUser) {
    cmp.histReady = false;
    clearTimeout(cmp.histTimer);
    var c = cmp;
    cmp.histTimer = setTimeout(function () {
      if (cmp === c) {
        c.histReady = true;
        paintHist(c.a);
      }
    }, 700);
  }
  clearTimeout(cmp.timer);
  cmp.timer = setTimeout(function () {
    paintComposer(true);
  }, 120);
  if (fromUser !== false) scheduleAi(cmp);
}
/* ADR 0005 — Qwen lit la demande pendant que le client marque une pause (1 s) ; ses critères
   s'ajoutent à ceux des règles dès qu'ils arrivent. */
function scheduleAi(c) {
  if (!AI || !c) return;
  clearTimeout(c.aiTimer);
  c.aiTimer = setTimeout(function () {
    askAi(c);
  }, 1000);
}
function askAi(c) {
  var text = c.ta.value.trim();
  if (!AI || !text || AI.peek(text))
    return Promise.resolve(AI && AI.peek(text));
  c.el.classList.add('is-ai');
  return AI.understand(text, lang()).then(function (res) {
    if (cmp === c) {
      c.el.classList.remove('is-ai');
      if (c.ta.value.trim() === text) paintComposer(true);
    }
    return res;
  });
}
function paintComposer(animated) {
  if (!cmp) return null;
  var text = cmp.ta.value;
  var a = text.trim() ? analyzeText(text) : EMPTY_A;
  cmp.a = a;
  growTextarea();
  var filled = !!text.trim();
  cmp.go.setAttribute('data-empty', String(!filled));
  cmp.el.classList.toggle('is-empty', !filled);

  // 1. mirror: same text, recognised words marked in place (flavours in their own colour)
  var spans = (a.spans || []).slice().sort(function (x, y) {
    return x.start - y.start;
  });
  var pos = 0,
    html = '',
    fresh = {};
  spans.forEach(function (s) {
    if (s.start < pos || s.end > text.length) return;
    var key =
      s.slot +
      ':' +
      s.value +
      ':' +
      String(s.word || text.slice(s.start, s.end)).toLowerCase();
    var isNew = animated && !cmp.seen[key];
    fresh[key] = 1;
    var col =
      s.kind === 'direct' || !s.kind ? colourOfValue(s.slot, s.value) : null;
    html +=
      esc(text.slice(pos, s.start)) +
      '<mark data-kind="' +
      esc(s.kind || 'direct') +
      '" data-slot="' +
      esc(s.slot) +
      '" data-value="' +
      esc(s.value) +
      '"' +
      (s.ai ? ' data-ai' : '') +
      (col ? ' data-mc style="--mc:' + esc(col.color) + '"' : '') +
      (isNew ? ' class="is-new"' : '') +
      '>' +
      esc(text.slice(s.start, s.end)) +
      '</mark>';
    pos = s.end;
  });
  cmp.mirror.innerHTML = html + esc(text.slice(pos)) + '\u200B';
  cmp.seen = fresh;

  // 2. compact understanding chips (new ones fly from their word)
  var hist = historyOf(a);
  var chips = (a.understood || []).filter(function (u) {
    return (
      u.kind !== 'synonym' &&
      u.slot !== 'term' &&
      u.kind !== 'history' &&
      u.slot !== 'history' &&
      !(
        hist &&
        (u.kind === 'modifier' ||
          u.slot === 'modifier' ||
          u.slot === 'modifiers')
      )
    );
  });
  var anchorNow =
    (cmp.histMode === 'pill' && cmp.anchorId
      ? orderById(cmp.anchorId)
      : null) || singleMatch(hist);
  if (anchorNow && !chips.length) chips = anchoredChips(anchorNow, hist, a);
  syncChips(
    cmp.tray,
    chips.map(function (u) {
      var kind = chipKind(a, u),
        key = u.slot + ':' + u.value,
        col = colourOfValue(u.slot, u.value);
      return {
        key: key,
        label: typo(u.label),
        slot: u.slot,
        value: u.value,
        from: u.from,
        html:
          '<span class="ui-chip c-chip' +
          chipClass(kind) +
          '" data-key="' +
          esc(key) +
          '">' +
          (col ? dot(col.color) : '') +
          T(u.label) +
          '</span>',
      };
    }),
    {
      animated: animated,
      rectFor: function (it) {
        var mark =
          cmp.mirror.querySelector(
            'mark[data-slot="' +
              cssEsc(it.slot) +
              '"][data-value="' +
              cssEsc(it.value) +
              '"]',
          ) || findMarkByWord(it.from);
        return mark ? mark.getBoundingClientRect() : null;
      },
      emptyClass: 'c-cmp__idle',
      emptyKey: (filled ? 'nothing' : 'idle') + ':' + lang(),
      emptyHTML: filled ? tx('cmp.nothing') : tx('cmp.idle'),
    },
  );

  // 3. synonym notes ("parfum → arôme alimentaire")
  var notes = [],
    seenNote = {};
  spans.forEach(function (sp) {
    if (sp.kind !== 'synonym') return;
    var w = String(sp.word || text.slice(sp.start, sp.end)).toLowerCase();
    if (!sp.label || seenNote[w]) return;
    seenNote[w] = 1;
    notes.push(
      '<span' +
        (sp.note ? ' title="' + esc(typo(sp.note)) + '"' : '') +
        '>' +
        tx('tip.from', { words: w }).replace(/^[^«“„]*/, '') +
        ' → ' +
        T(String(sp.label).toLowerCase()) +
        '</span>',
    );
  });
  if (cmp.notes.innerHTML !== notes.join(' · '))
    cmp.notes.innerHTML = notes.join(' · ');

  // 4. precision meter — the same number as the gauge on the next screen (QA M4)
  var p = Math.max(
    0,
    Math.min(100, Math.round(previewPrecision(text, a, anchorNow))),
  );
  var bar = cmp.el.querySelector('[data-meter]'),
    n = cmp.el.querySelector('[data-meter-n]');
  if (bar) bar.style.setProperty('--p', p / 100);
  if (n) {
    if (animated && p !== cmp.lastPct && lang() === 'fr')
      Mo.countUp(n, p, {
        from: cmp.lastPct,
        duration: 500,
        suffix: NB + '%',
      });
    else n.textContent = pct(p);
  }
  cmp.lastPct = p;

  // 5. history: anchor pill or disambiguation sheet
  paintHist(a);

  // 6. landing: the nebula pulses in the colour of every newly recognised flavour
  if (cmp.field && animated) {
    var now = {};
    chips.forEach(function (u) {
      var col = colourOfValue(u.slot, u.value);
      if (!col) return;
      now[u.value] = 1;
      if (!cmp.pulsed[u.value])
        safe(function () {
          cmp.field.pulse(col.color, 1);
        });
    });
    var anchor =
      cmp.histMode === 'pill' && cmp.anchorId ? orderById(cmp.anchorId) : null;
    if (anchor) {
      var af = flavourOfRef(itemRef(anchor));
      if (!cmp.pulsed['@' + anchor.id])
        safe(function () {
          cmp.field.pulse(af.color, 1.2);
        });
      now['@' + anchor.id] = 1;
    }
    cmp.pulsed = now;
  }
  return a;
}
function findMarkByWord(words) {
  if (!cmp || !words || !words.length) return null;
  var marks = cmp.mirror.querySelectorAll('mark');
  for (var i = 0; i < marks.length; i++) {
    for (var j = 0; j < words.length; j++) {
      if (marks[i].textContent.toLowerCase() === String(words[j]).toLowerCase())
        return marks[i];
    }
  }
  return null;
}

/* History block: one match ⇒ anchor pill; several ⇒ sheet « De quelle commande parlez-vous ? » */
function paintHist(a) {
  if (!cmp) return;
  var h = historyOf(a);
  var matches = h
    ? (h.matches || [])
        .map(function (id) {
          return typeof id === 'object' ? id : orderById(id);
        })
        .filter(Boolean)
    : [];
  var sig = h
    ? matches
        .map(function (o) {
          return o.id;
        })
        .join(',')
    : null;
  if (sig !== cmp.histSig) {
    cmp.histSig = sig;
    if (
      !h ||
      (!cmp.picked &&
        cmp.anchorId &&
        !matches.some(function (o) {
          return o.id === cmp.anchorId;
        }))
    ) {
      cmp.anchorId = null;
      cmp.picked = false;
    }
    if (!h) {
      cmp.dismissed = false;
      cmp.forceSheet = false;
    }
  }
  var mode = 'none',
    list = matches;
  var noMatch =
    h && !matches.length && (h.noMatch || h.nomatch)
      ? h.noMatch || h.nomatch
      : null;
  if (h && !cmp.dismissed) {
    if (cmp.forceSheet) {
      mode = 'sheet';
      if (matches.length < 2) list = recentOrders(5);
    } else if (cmp.anchorId) mode = 'pill';
    else if (!cmp.histReady || h.incomplete) mode = 'none';
    else if (matches.length === 1) {
      cmp.anchorId = matches[0].id;
      mode = 'pill';
    } else if (matches.length >= 2) mode = 'sheet';
    else if (noMatch) mode = 'nomatch';
    else {
      mode = 'sheet';
      list = recentOrders(5);
    }
  }
  var mods = h ? h.modifiers || [] : [];
  var key =
    mode +
    '|' +
    list
      .map(function (o) {
        return o.id;
      })
      .join(',') +
    '|' +
    cmp.anchorId +
    '|' +
    mods.map(modLabel).join(',') +
    '|' +
    lang();
  if (key === cmp.histKey) return;
  var prev = cmp.histMode;
  cmp.histKey = key;
  cmp.histMode = mode;
  if (mode === 'none') {
    cmp.hist.classList.remove('is-open');
    later(function () {
      if (cmp && cmp.histMode === 'none') cmp.histBody.innerHTML = '';
    }, 420);
    return;
  }
  if (mode === 'pill') {
    var o = orderById(cmp.anchorId);
    if (!o) {
      cmp.histBody.innerHTML = '';
      cmp.hist.classList.remove('is-open');
      return;
    }
    cmp.histBody.innerHTML = anchorPillHTML(o, mods);
    if (prev === 'sheet') {
      var pill = cmp.histBody.firstElementChild;
      if (pill) pill.classList.add('c-spring');
    }
  } else if (mode === 'nomatch') {
    cmp.histBody.innerHTML = noMatchHTML(noMatch, h);
  } else {
    cmp.histBody.innerHTML = sheetHTML(
      list,
      matches.length >= 1 && list === matches,
    );
  }
  cmp.hist.classList.add('is-open');
  later(keepCtaVisible, 380);
}
/* « comme ma commande de mangue » with no mango order: say so, and offer to start fresh with the same words */
function noMatchHTML(nm, h) {
  // the engine says it in the active language (« Aucune commande de mangue dans votre historique : je pars d'une nouvelle demande. »)
  if (
    h &&
    h.message &&
    (!cmp || !cmp.a || !cmp.a.lang || cmp.a.lang === lang())
  ) {
    return (
      '<div class="c-nomatch" data-nomatch>' +
      ico('info', 'c-ico--18') +
      '<span class="c-nomatch__t">' +
      T(h.message) +
      '</span>' +
      '<span class="c-nomatch__acts"><button type="button" class="c-linkbtn c-linkbtn--sm c-linkbtn--muted" data-act="hist-change"><span>' +
      tx('hist.seeOrders') +
      '</span></button></span></div>'
    );
  }
  var what =
    typeof nm === 'object'
      ? nm.label || nm.noteLabel || nm.note || ''
      : typeof nm === 'string'
        ? nm
        : (h && h.missingCue) || '';
  var n = what ? noteById(what) : null;
  if (n && n.label) what = n.label;
  return (
    '<div class="c-nomatch" data-nomatch>' +
    ico('info', 'c-ico--18') +
    '<span class="c-nomatch__t">' +
    (what
      ? tx('hist.noMatch', { what: String(what).toLowerCase() })
      : tx('hist.noMatchAny')) +
    '</span>' +
    '<span class="c-nomatch__acts"><button type="button" class="c-linkbtn c-linkbtn--sm" data-act="hist-new"><span>' +
    tx('hist.startNew') +
    '</span></button>' +
    '<button type="button" class="c-linkbtn c-linkbtn--sm c-linkbtn--muted" data-act="hist-change"><span>' +
    tx('hist.seeOrders') +
    '</span></button></span></div>'
  );
}
function orderWhen(o) {
  var c = createdAt(o);
  return ago(c) + ' · ' + day(c);
}
function anchorPillHTML(o, mods) {
  var ref = itemRef(o);
  return (
    '<div class="c-anchor" data-anchor="' +
    esc(o.id) +
    '">' +
    sw(flavourOfRef(ref), 'c-sw--sm') +
    '<span class="c-anchor__txt"><strong>' +
    tx('hist.anchor', { no: no(itemNo(o)), name: itemName(o) }) +
    '</strong>' +
    '<span class="c-anchor__meta"><span>' +
    esc(orderWhen(o)) +
    ' · ' +
    esc(kg(o.qtyKg)) +
    '</span>' +
    (mods.length
      ? '<span class="c-anchor__mods">' +
        mods
          .map(function (m) {
            return (
              '<span class="ui-chip c-chip--mod">' +
              esc(modLabel(m)) +
              '</span>'
            );
          })
          .join('') +
        '</span>'
      : '') +
    '</span></span>' +
    '<button type="button" class="c-linkbtn c-linkbtn--sm" data-act="hist-change"><span>' +
    tx('common.change') +
    '</span></button>' +
    '</div>'
  );
}
function sheetHTML(list, matched) {
  return (
    '<div class="c-sheet" role="group" aria-label="' +
    tx('hist.which') +
    '" data-sheet>' +
    '<div class="c-sheet__h"><strong>' +
    tx('hist.which') +
    '</strong><span>' +
    esc(matched ? tn('hist.matches', list.length) : t('hist.recent')) +
    '</span></div>' +
    '<div class="c-sheet__list">' +
    list
      .map(function (o, i) {
        var ref = itemRef(o);
        return (
          '<button type="button" class="c-sheet__row" data-act="hist-pick" data-id="' +
          esc(o.id) +
          '" data-hist-row tabindex="' +
          (i === 0 ? '0' : '-1') +
          '">' +
          sw(flavourOfRef(ref), 'c-sw--sm') +
          '<span class="c-sheet__main"><strong>' +
          T(itemName(o)) +
          '</strong><span>' +
          esc(
            [ref ? ref.id : '', no(itemNo(o)), orderWhen(o)]
              .filter(Boolean)
              .join(' · '),
          ) +
          '</span></span>' +
          '<span class="c-sheet__qty">' +
          esc(kg(o.qtyKg)) +
          '</span>' +
          statusPill(o) +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    '<div class="c-sheet__foot"><button type="button" class="c-linkbtn c-linkbtn--muted c-linkbtn--sm" data-act="hist-none" data-hist-row tabindex="-1"><span>' +
    tx('hist.none') +
    '</span></button>' +
    '<small>' +
    kbdHTML('hint.sheet') +
    '</small></div>' +
    '</div>'
  );
}
function focusSheet() {
  if (!cmp) return;
  var first = cmp.histBody.querySelector('[data-hist-row]');
  if (first)
    safe(function () {
      first.focus({ preventScroll: false });
    });
}
function histPick(id) {
  if (!cmp) return;
  cmp.anchorId = id;
  cmp.picked = true;
  cmp.forceSheet = false;
  cmp.dismissed = false;
  cmp.histKey = '';
  resetHint();
  paintHist(cmp.a);
  clearTimeout(cmp.timer);
  paintComposer(false);
  if (cmp.field) {
    var o = orderById(id);
    if (o)
      safe(function () {
        cmp.field.pulse(flavourOfRef(itemRef(o)).color, 1.2);
      });
    cmp.pulsed['@' + id] = 1;
  }
  caretEnd();
}
function caretEnd() {
  if (!cmp) return;
  var ta = cmp.ta,
    n = ta.value.length;
  safe(function () {
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(n, n);
  });
}
function nudge(msg) {
  if (!cmp) return;
  var el = cmp.el;
  el.classList.remove('is-shake');
  void el.offsetWidth;
  el.classList.add('is-shake');
  cmp.hint.innerHTML = esc(msg);
  cmp.hint.classList.add('is-warn');
  clearTimeout(cmp.hintTimer);
  var c = cmp;
  cmp.hintTimer = setTimeout(function () {
    if (cmp === c) {
      c.hint.innerHTML = kbdHTML('hint.continue');
      c.hint.classList.remove('is-warn');
      c.el.classList.remove('is-shake');
    }
  }, 2600);
  if (!el.classList.contains('is-dictating'))
    safe(function () {
      cmp.ta.focus({ preventScroll: true });
    });
}
function composerSubmit() {
  if (!cmp) return;
  // a sentence still being typed (example, trend, dictation) is completed at once (QA m13)
  if (cmp.typing && cmp.typingText != null) {
    var full = cmp.typingText;
    if (typeof cmp.typing.cancel === 'function')
      safe(function () {
        cmp.typing.cancel();
      });
    cmp.typing = null;
    cmp.typingText = null;
    cmp.ta.value = full;
    onComposerInput(false);
  }
  var text = cmp.ta.value.trim();
  if (!text) {
    nudge(t('cmp.empty'));
    return;
  }
  clearTimeout(cmp.timer);
  var wasReady = cmp.histReady;
  cmp.histReady = true;
  clearTimeout(cmp.histTimer);
  var a = paintComposer(false);
  // Entrée is the explicit moment to ask « which order? »
  if (cmp.histMode === 'sheet') {
    if (wasReady) nudge(t('cmp.pickFirst'));
    focusSheet();
    return;
  }
  if (cmp.histMode === 'nomatch' && !wasReady) return; // first Entrée shows « no such order », the next one goes on
  stopVoice(true);
  var c = cmp;
  var proceed = function (fresh) {
    if (cmp !== c) return;
    var anchor =
      c.histMode === 'pill' && c.anchorId ? orderById(c.anchorId) : null;
    startDraftFrom(text, fresh || a, anchor);
    if (c.ctx === 'home') state.lastStep = 1;
    go('clarify');
  };
  var known = AI ? AI.peek(text) : null;
  if (!AI || known) {
    if (AI && !known.used) toast(t('ai.off', { model: AI.model() }));
    proceed(null);
    return;
  }
  clearTimeout(c.aiTimer);
  c.go.disabled = true;
  c.go.setAttribute('aria-busy', 'true');
  c.hint.innerHTML = esc(t('ai.reading', { model: AI.model() }));
  c.hint.classList.remove('is-warn');
  askAi(c).then(function (res) {
    if (cmp !== c) return;
    c.go.disabled = false;
    c.go.removeAttribute('aria-busy');
    c.hint.innerHTML = kbdHTML('hint.continue');
    if (!res || !res.used) toast(t('ai.off', { model: AI.model() }));
    proceed(paintComposer(false));
  });
}
function startDraftFrom(text, a, anchorOrder) {
  var old = state.draft;
  var d = old && !old.sentId ? old : newDraft('');
  var sameAnchor =
    (d.anchor && anchorOrder && d.anchor.orderId === anchorOrder.id) ||
    (!d.anchor && !anchorOrder);
  if (d.text !== text || !d.q || !sameAnchor) {
    d.text = text;
    d.typed = text;
    d.analysis = a;
    d.stack = [];
    d.rec = null;
    d.pick = 0;
    d.note = null;
    d.dropNotes = [];
    // ADR 0005 (v2) : l'univers du produit lu par Qwen (« sauce barbecue » → salé) évite la question ;
    // une réponse du client n'est jamais remplacée, une ancienne lecture du modèle si.
    var aiRead = AI ? AI.peek(text) : null;
    var aiUni =
      aiRead && aiRead.used && aiRead.slots ? aiRead.slots.universe : null;
    if (aiUni && UNI[aiUni] && (!d.universe || d.universeAi)) {
      d.universe = aiUni;
      d.universeAi = {
        model: aiRead.model,
        words: (aiRead.evidence && aiRead.evidence.universe) || '',
      };
    } else if (d.universeAi) {
      d.universe = null;
      d.universeAi = null;
    }
    var mods = (a.history && a.history.modifiers) || [];
    if (anchorOrder) {
      d.anchor = {
        orderId: anchorOrder.id,
        refId: anchorOrder.refId,
        modifiers: mods,
      };
      d.q =
        typeof E.createStateFromOrder === 'function'
          ? safe(function () {
              return E.createStateFromOrder(anchorOrder, mods, a);
            }, null)
          : null;
      if (!d.q) d.q = E.createState(a);
    } else {
      d.anchor = null;
      d.q = E.createState(a);
    }
    if (d.project) d.project.fromText = false;
  }
  ensureProject(d);
  d.phase = nextQ(d.q) ? 'questions' : 'project';
  state.draft = d;
  return d;
}
/* Type a text into the composer (examples, Ajuster, Inspirations, simulated dictation). */
function setComposerText(text, opts) {
  if (!cmp) return Promise.resolve();
  opts = opts || {};
  if (cmp.typing && cmp.typing.cancel)
    safe(function () {
      cmp.typing.cancel();
    });
  cmp.ta.value = '';
  cmp.seen = {};
  cmp.dismissed = false;
  cmp.forceSheet = false;
  cmp.anchorId = null;
  cmp.picked = false;
  cmp.histReady = false;
  resetHint();
  onComposerInput();
  if (opts.instant || reduced()) {
    cmp.ta.value = text;
    cmp.histReady = true;
    onComposerInput();
    clearTimeout(cmp.timer);
    paintComposer(true);
    if (opts.caret) caretEnd();
    return Promise.resolve();
  }
  var c = cmp;
  var p = Mo.typeInto(cmp.ta, text, {
    cps: opts.fast ? 70 : 20,
    onTick: function () {
      if (cmp === c) onComposerInput();
    },
  });
  cmp.typing = p;
  cmp.typingText = text;
  return Promise.resolve(p).then(
    function () {
      if (cmp !== c) return;
      c.typing = null;
      c.typingText = null;
      c.histReady = true;
      if (c.ta.value !== text && !c.userTyped) c.ta.value = text;
      clearTimeout(c.timer);
      paintComposer(true);
      if (opts.caret) caretEnd();
    },
    function () {},
  );
}

/* ───────────────────────── Step 1 — Besoin ───────────────────────── */
var EXAMPLES = ['ex.demo', 'ex.2', 'ex.3', 'ex.4'];
var HIST_EX = ['ex.hist1', 'ex.hist2'];
function needHTML() {
  return (
    '<section class="c-needstage" data-needstage><div class="c-hero__fallback" data-hero-fallback aria-hidden="true"></div><div class="c-needstage__in">' +
    flowbar(1) +
    '<div class="c-need">' +
    '<header class="c-head" data-reveal>' +
    '<h1>' +
    tx('need.h1') +
    '</h1>' +
    '<p class="ui-lead">' +
    tx('need.lead') +
    '</p>' +
    '</header>' +
    '<div data-reveal>' +
    composerHTML({ rows: 3, glass: true }) +
    '</div>' +
    '<div class="c-under" data-reveal>' +
    '<div class="c-legend"><span><i data-kind="direct"></i>' +
    tx('legend.direct') +
    '</span><span><i data-kind="generic"></i>' +
    tx('legend.generic') +
    '</span><span><i data-kind="history"></i>' +
    tx('legend.history') +
    '</span></div>' +
    '</div>' +
    '<div class="c-examples" data-reveal>' +
    '<div class="c-examples__h"><span class="ui-eyebrow">' +
    tx('need.examples') +
    '</span></div>' +
    '<div class="c-examples__list">' +
    EXAMPLES.map(function (k, i) {
      return (
        '<button type="button" class="c-ex" data-act="example" data-i="' +
        i +
        '">' +
        esc(cap(t(k))) +
        '</button>'
      );
    }).join('') +
    HIST_EX.map(function (k, i) {
      return (
        '<button type="button" class="c-ex c-ex--hist" data-act="example" data-i="h' +
        i +
        '">' +
        ico('history') +
        esc(cap(t(k))) +
        '</button>'
      );
    }).join('') +
    '</div>' +
    '</div>' +
    '</div></div></section>'
  );
}
var NEED_PALETTE = [
  '#F3EBD3',
  '#DAE15A',
  '#E8C98A',
  '#C8374F',
  '#7FB069',
  '#F2A65A',
];
function needMount(root) {
  var d = draft();
  var stage = root.querySelector('[data-needstage]');
  var field = stage
    ? Mo.aromaField(stage, {
        interactive: true,
        palette: NEED_PALETTE,
        origin: root.querySelector('[data-need]') || undefined,
      })
    : null;
  if (field) {
    own(field);
    if (field.renderer !== 'none') {
      var fb = root.querySelector('[data-hero-fallback]');
      if (fb) fb.remove();
    }
  }
  mountComposer(root, { ctx: 'need', field: field, glass: true });
  cmp.ta.value = d.typed != null ? d.typed : d.text || '';
  if (d.anchor && cmp.ta.value) {
    cmp.anchorId = d.anchor.orderId;
    cmp.picked = true;
  }
  // First paint is silent: what was already understood is simply there.
  paintComposer(false);
  if (state.seed) {
    var s = state.seed;
    state.seed = null;
    later(function () {
      setComposerText(s.text, { caret: true, fast: true });
    }, 300);
  } else if (state.startMode === 'voice') {
    state.startMode = null;
    later(startVoice, 420);
  } else if (state.startMode === 'text') {
    state.startMode = null;
    later(caretEnd, 60);
  }
}

/* ───────────────────────── Step 2 — Précisions (taste block, questions by impact, then « Votre projet ») ───────────────────────── */
var MISS_KEY = {
  family: 'taste',
  familyGroup: 'taste',
  taste: 'taste',
  tasteMode: 'tasteMode',
  note: 'note',
  pairing: 'pairing',
  product: 'product',
  productGroup: 'product',
  format: 'format',
  natural: 'natural',
  target: 'target',
  stage: 'stage',
  company: 'company',
  volume: 'volume',
};
function missLabel(slot) {
  return MISS_KEY[slot] ? t('miss.' + MISS_KEY[slot]) : slot;
}
var PROJECT_SLOTS = {
  company: 1,
  contact: 1,
  stage: 1,
  volume: 1,
  project: 1,
};
var clar = null;
function summaryOf(d) {
  var proj = d.project ? projectPayload(d) : undefined;
  return (
    safe(function () {
      return E.summary(d.q, proj);
    }, null) ||
    safe(function () {
      return E.summary(d.q);
    }, null) || {
      understood: [],
      deductions: [],
      missing: [],
      precision: 0,
      status: t('common.tbd'),
    }
  );
}
function understoodChip(u) {
  var from = (u.from || []).filter(Boolean);
  var byAi = aiSlotsOf(state.draft && state.draft.analysis);
  var tip = from.length
    ? byAi[u.slot]
      ? t('tip.ai', { model: byAi[u.slot], words: from.join(', ') })
      : t('tip.from', { words: from.join(', ') })
    : t(
        u.source === 'order' || u.source === 'anchor'
          ? 'tip.order'
          : 'tip.answer',
      );
  var kind = chipKind(null, u),
    col = colourOfValue(u.slot, u.value);
  return (
    '<button type="button" class="ui-chip c-understood' +
    chipClass(kind) +
    '" data-act="chip-src" data-key="' +
    esc(u.slot + ':' + u.value) +
    '" data-tip="' +
    esc(tip) +
    '">' +
    (col ? dot(col.color) : '') +
    T(u.label) +
    '</button>'
  );
}
function analysisLine(sum, d) {
  var p = sum.precision || 0;
  if (p >= 100) return [t('an.full.t'), t('an.full.s')];
  if (d.phase === 'project' && p >= 60) return [t('an.proj.t'), t('an.proj.s')];
  if (p >= 50) return [t('an.good.t'), t('an.good.s')];
  return [t('an.start.t'), t('an.start.s')];
}
function anchorOrder(d) {
  return d && d.anchor ? orderById(d.anchor.orderId) : null;
}
function anchorLineHTML(d) {
  var o = anchorOrder(d);
  if (!o) return '';
  return (
    '<div class="c-an__anchor">' +
    sw(flavourOfRef(itemRef(o)), 'c-sw--xs') +
    '<span><strong>' +
    tx('an.anchor', { date: dayLong(createdAt(o)) }) +
    '</strong> <span>· ' +
    T(itemName(o)) +
    ', ' +
    esc(no(itemNo(o))) +
    '</span></span></div>'
  );
}
function clarifyHTML() {
  var d = draft();
  return (
    flowbar(2) +
    '<div class="c-split">' +
    '<div class="c-split__left">' +
    '<section class="ui-card c-an" data-reveal aria-label="' +
    tx('an.aria') +
    '" data-an>' +
    '<div class="c-an__quote">' +
    '<div class="c-an__qtop"><span class="ui-eyebrow">' +
    tx('an.yours') +
    '</span>' +
    '<button type="button" class="c-linkbtn c-linkbtn--sm" data-act="edit-need">' +
    ico('pencil', 'c-ico--16') +
    '<span>' +
    tx('common.edit') +
    '</span></button></div>' +
    '<p class="c-an__qtext" title="' +
    esc(d.text) +
    '">' +
    esc(quote(d.text)) +
    '</p>' +
    anchorLineHTML(d) +
    '</div>' +
    '<div class="c-an__top"><div class="c-an__gauge" data-gauge></div><div class="c-an__title"><strong data-an-title></strong><span data-an-sub></span></div></div>' +
    '<div class="c-block"><span class="ui-eyebrow">' +
    tx('an.understood') +
    '</span><div class="c-block__chips" data-understood></div></div>' +
    '<div class="c-block"><span class="ui-eyebrow">' +
    tx('an.deduce') +
    '</span><div data-deductions></div></div>' +
    '<div class="c-block"><span class="ui-eyebrow">' +
    tx('an.missing') +
    '</span><ul class="c-missing" data-missing></ul></div>' +
    '</section>' +
    '</div>' +
    '<div data-right></div>' +
    '</div>'
  );
}
function clarifyMount(root) {
  var d = draft();
  if (!d.q) {
    d.analysis = analyzeText(d.text);
    d.q = E.createState(d.analysis);
  }
  ensureProject(d);
  clar = {
    root: root,
    right: root.querySelector('[data-right]'),
    busy: false,
    knownDed: null,
    dedsOpen: false,
    proj: null,
    rh: [],
    other: null,
    filter: null,
  };
  if (state.restoreClar) {
    clar.dedsOpen = !!state.restoreClar.dedsOpen;
    clar.filter = state.restoreClar.filter;
    clar.qslot = (nextQ(d.q) || {}).slot;
    state.restoreClar = null;
  }
  clar.gauge = Mo.gauge(root.querySelector('[data-gauge]'), { size: 84 });
  var c = clar;
  own({
    destroy: function () {
      rightTeardown(c);
      safe(function () {
        if (c.gauge.destroy) c.gauge.destroy();
      });
      if (clar === c) clar = null;
    },
  });
  paintAnalysis(false, null);
  paintRight(false);
}
/* « 13 références du catalogue à départager » — the count line, in any language */
var COUNT_RX =
  /r[ée]f[ée]ren|referenc|referenz|catalog|katalog|cat[áa]logo|d[ée]partager|aroma|flavou?r|aromen|aromi/i;
function paintAnalysis(animated, fromRect) {
  if (!clar) return;
  var d = draft(),
    sum = summaryOf(d),
    root = clar.root;
  var p = Math.max(0, Math.min(100, Math.round(sum.precision || 0)));
  safe(function () {
    clar.gauge.set(p, typo(sum.status || ''));
  });
  var line = analysisLine(sum, d);
  root.querySelector('[data-an-title]').textContent = line[0];
  root.querySelector('[data-an-sub]').textContent = line[1];

  // understood chips — new ones land from the option that was just chosen
  var box = root.querySelector('[data-understood]');
  var und = (sum.understood || []).filter(function (u) {
    return u.slot !== 'history';
  });
  var chipItems = und.map(function (u) {
    return {
      key: u.slot + ':' + u.value,
      label: typo(u.label),
      html: understoodChip(u),
    };
  });
  if (d.universe && UNI[d.universe])
    chipItems.unshift({
      key: 'universe:' + d.universe,
      label: t('uni.' + d.universe),
      html:
        '<span class="ui-chip c-understood c-chip--uni" data-key="universe:' +
        esc(d.universe) +
        '"' +
        (d.universeAi
          ? ' data-ai title="' +
            esc(
              t('tip.ai', {
                model: d.universeAi.model,
                words: d.universeAi.words,
              }),
            ) +
            '"'
          : '') +
        '>' +
        nIcon(UNI[d.universe].icon, 'c-ico--16') +
        esc(t('uni.' + d.universe)) +
        '</span>',
    });
  if (d.pairCustom && d.pairCustom.length)
    chipItems.push({
      key: 'bespoke:' + d.pairCustom.join(','),
      label: d.pairCustom.join(', '),
      html:
        '<span class="ui-chip c-understood c-chip--bespoke" data-key="bespoke:' +
        esc(d.pairCustom.join(',')) +
        '">' +
        esc(t('pair.custom')) +
        ' · ' +
        esc(d.pairCustom.join(', ')) +
        '</span>',
    });
  var sp = splitParts(d); // V5.2: the split set in the studio, right after the accord
  if (sp) {
    var sk =
        'split:' +
        sp
          .map(function (x) {
            return x.id + x.pct;
          })
          .join(','),
      at = chipItems.findIndex(function (x) {
        return /^taste:/.test(x.key);
      });
    chipItems.splice(at >= 0 ? at + 1 : chipItems.length, 0, {
      key: sk,
      label: splitText(sp),
      html: splitChipHTML(d, sk),
    });
  }
  syncChips(box, chipItems, {
    animated: animated,
    rectFor: function () {
      return fromRect;
    },
    emptyKey: 'none:' + lang(),
    emptyHTML: tx('an.none'),
  });

  // deductions: the three most useful as one-liners, the rest behind « +N » (scrolls inside the card when open)
  var deds = sum.deductions || [];
  var known = clar.knownDed || {},
    first = !clar.knownDed,
    seen = {};
  deds.forEach(function (x) {
    seen[x.id || x.label] = 1;
  });
  var isNew = function (x) {
    return !first && !known[x.id || x.label];
  };
  var count = deds
    .filter(function (x) {
      return (
        (x.id === 'count' || x.kind === 'count' || COUNT_RX.test(x.label)) &&
        /\d/.test(x.label)
      );
    })
    .slice(0, 1);
  var rest = deds
    .filter(function (x) {
      return count.indexOf(x) < 0;
    })
    .reverse();
  rest.sort(function (a, b) {
    return (isNew(b) ? 1 : 0) - (isNew(a) ? 1 : 0);
  });
  var ranked = count.concat(rest);
  var dl = root.querySelector('[data-deductions]');
  dl.innerHTML = ranked.length
    ? '<ul class="c-deds' +
      (clar.dedsOpen ? ' is-all' : '') +
      '">' +
      ranked
        .map(function (x, i) {
          return (
            '<li class="' +
            (i >= 3 ? 'is-extra' : '') +
            (animated && isNew(x) && i < 3 ? ' c-enter' : '') +
            '" title="' +
            esc(typo(x.because || '')) +
            '">' +
            ico('bulb') +
            '<span>' +
            T(x.label) +
            '</span></li>'
          );
        })
        .join('') +
      '</ul>' +
      (ranked.length > 3
        ? '<button type="button" class="c-deds__more" data-act="deds-more" aria-expanded="' +
          clar.dedsOpen +
          '">' +
          esc(clar.dedsOpen ? t('an.less') : tn('an.more', ranked.length - 3)) +
          '</button>'
        : '')
    : '<p class="c-block__none">' + tx('an.noDed') + '</p>';
  clar.knownDed = seen;

  // open slots, including the project items — each one is a question to come
  var q = d.phase === 'questions' ? nextQ(d.q) : null;
  var detail = {};
  (sum.missingDetail || []).forEach(function (m) {
    detail[m.slot] = m.label;
  });
  if (fmtNeutral(d)) detail.format = t('fmt.miss');
  var miss = (sum.missing || []).slice();
  // older engines do not count the project: add its open items so the list stays honest
  var pr = d.project;
  if (
    pr &&
    miss.indexOf('company') < 0 &&
    miss.indexOf('project') < 0 &&
    !(sum.precisionParts || []).some(function (x) {
      return PROJECT_SLOTS[x.slot];
    })
  ) {
    if (!pr.companyName) miss.push('company');
    if (!pr.stage) miss.push('stage');
    if (!(pr.volumeKnown && pr.unitsPerYear)) miss.push('volume');
  }
  var ml = root.querySelector('[data-missing]');
  var items = miss.map(function (slot) {
    var proj = !!PROJECT_SLOTS[slot];
    var now = q
      ? q.slot === slot || (q.slot === 'note' && slot === 'taste')
      : proj && d.phase === 'project';
    return (
      '<li class="' +
      (now ? 'is-now' : '') +
      (proj ? ' is-proj' : '') +
      '">' +
      T(detail[slot] || missLabel(slot)) +
      '</li>'
    );
  });
  ml.innerHTML = items.length
    ? items.join('')
    : '<li class="c-missing__none">' + tx('an.allSet') + '</li>';
}

/* ── questions ── */
function slotOf(d, name) {
  return d.q && d.q.slots ? d.q.slots[name] : undefined;
}
function qKind(q) {
  if (q.kind) return q.kind;
  if (q.slot === 'tasteMode') return 'mode';
  if (q.slot === 'note' || q.slot === 'family') return 'grid';
  if (q.slot === 'pairing') return 'pairing';
  return 'cards';
}
function allowCustom(q) {
  if (q.allowCustom != null) return !!q.allowCustom;
  return (
    ['note', 'pairing', 'product', 'target', 'family'].indexOf(q.slot) >= 0
  );
}
var CHECK =
  '<span class="c-check" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="' +
  ICON.check +
  '"/></svg></span>';
function modeFallback() {
  return [
    { value: 'unique', label: t('mode.unique'), sub: t('mode.unique.sub') },
    { value: 'accord', label: t('mode.accord'), sub: t('mode.accord.sub') },
  ];
}
function tasteOf(d) {
  var tt =
    typeof E.taste === 'function'
      ? safe(function () {
          return E.taste(d.q);
        }, null)
      : null;
  return (
    tt || (d.q && d.q.taste) || (d.q && d.q.slots && d.q.slots.taste) || {}
  );
}
/* the two notes that illustrate « Saveur unique » / « Accord de saveurs » for this request */
function modeNotes(d) {
  var fam = slotOf(d, 'family'),
    notesK = tasteOf(d).notes || [];
  var base =
    noteById(notesK[0]) ||
    noteList().find(function (n) {
      return fam && n.family === fam;
    }) ||
    noteById('fraise');
  var second = notesK[1] ? noteById(notesK[1]) : null; // V6.6: the accord the words already hold
  if (!second && base && typeof E.pairings === 'function') {
    var pr = safe(function () {
      return E.pairings(base.id);
    }, null);
    second = pr && pr[0] ? noteById(pr[0].value || pr[0].id) : null;
  }
  if (!second) second = noteById('basilic');
  return [base, second];
}
function modeColours(d) {
  var n = modeNotes(d);
  return [
    (n[0] && n[0].color) ||
      (familyMeta(slotOf(d, 'family')) || {}).color ||
      '#D8475C',
    (n[1] && n[1].color) || '#5E9F4E',
  ];
}
/* the answer given last time this question was on screen (after « back »), shown selected */
function preselected(q) {
  var p = draft().preselect;
  return p && p.slot === q.slot ? p.value : null;
}
function pressedAttr(q, value) {
  var on = preselected(q) === value;
  return ' aria-pressed="' + on + '"' + (on ? ' data-was="1"' : '');
}
/* V5.7 — what the words already chose (a note or a family) stays visible above « une saveur ou un accord ? »,
   removable in one click; « saveur unique » then needs no second pick */
function preselItems(d) {
  var st = d && d.q,
    sl = (st && st.slots) || {},
    tt = sl.taste,
    out = [];
  if (tt && tt.notes && tt.notes.length)
    tt.notes.forEach(function (id) {
      var n = noteById(id);
      if (n) out.push({ id: id, label: n.label, color: n.color });
    });
  else if (sl.family) {
    var fm = familyMeta(sl.family) || {};
    out.push({
      label: fm.label || label('family', sl.family),
      color: fm.color || '#929C00',
    });
  }
  return out;
}
function preselHTML(d) {
  var it = preselItems(d);
  if (!it.length)
    return d.tasteCleared
      ? '<p class="c-presel c-presel--none">' + tx('presel.none') + '</p>'
      : '';
  var nm = it
    .map(function (x) {
      return x.label;
    })
    .join(' + ');
  if (
    it.length > 1 &&
    it.every(function (x) {
      return x.id;
    })
  ) {
    return (
      '<div class="c-presel"><span class="c-presel__k">' +
      tx('presel.k') +
      '</span>' +
      it
        .map(function (x) {
          return (
            '<span class="c-presel__chip"><i style="--c:' +
            esc(x.color) +
            '"></i><span>' +
            esc(x.label) +
            '</span>' +
            '<button type="button" data-act="taste-rm" data-note="' +
            esc(x.id) +
            '" aria-label="' +
            esc(t('presel.rm1', { name: x.label })) +
            '" title="' +
            esc(t('presel.rm1', { name: x.label })) +
            '">' +
            ico('x', 'c-ico--14') +
            '</button></span>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  return (
    '<div class="c-presel"><span class="c-presel__k">' +
    tx('presel.k') +
    '</span>' +
    '<span class="c-presel__chip">' +
    it
      .map(function (x) {
        return '<i style="--c:' + esc(x.color) + '"></i>';
      })
      .join('') +
    '<span>' +
    esc(nm) +
    '</span>' +
    '<button type="button" data-act="taste-clear" aria-label="' +
    esc(t('presel.rm', { name: nm })) +
    '" title="' +
    esc(t('presel.rm', { name: nm })) +
    '">' +
    ico('x', 'c-ico--14') +
    '</button></span></div>'
  );
}
function dropNote(st, id) {
  var d = draft(),
    text = d.text || st.text || '';
  d.dropNotes = (d.dropNotes || []).concat([id]);
  // ADR 0005 : les critères lus par Qwen (produit, cible…) restent ; seules les saveurs retirées partent
  var a0 = analyzeText(text, { dropNotes: d.dropNotes });
  if (!a0 || a0 === EMPTY_A) return null;
  var blank = text;
  (a0.spans || [])
    .filter(function (x) {
      return x.noteId && d.dropNotes.indexOf(x.noteId) >= 0;
    })
    .sort(function (x, y) {
      return y.start - x.start;
    })
    .forEach(function (x) {
      blank =
        blank.slice(0, x.start) +
        new Array(x.end - x.start + 1).join(' ') +
        blank.slice(x.end);
    });
  var a = analyzeText(blank, { aiFrom: text, dropNotes: d.dropNotes });
  if (!a || a === EMPTY_A) return null;
  var ns = safe(function () {
    return E.createState(a);
  }, null);
  if (!ns) return null;
  var ans = st.answers || {};
  Object.keys(ans).forEach(function (k) {
    if (/^(tasteMode|note|pairing|family)$/.test(k)) return;
    var v = ans[k];
    ns =
      safe(function () {
        return E.answer(ns, k, v);
      }, ns) || ns;
  });
  return ns;
}
function clearTaste(st) {
  var d = draft();
  var a = analyzeText(d.text || st.text || '', { noTaste: true });
  if (!a || a === EMPTY_A) return null;
  a = JSON.parse(JSON.stringify(a));
  ['taste', 'family', 'familyGroup'].forEach(function (k) {
    if (a.slots) delete a.slots[k];
  });
  a.understood = (a.understood || []).filter(function (u) {
    return !/^(taste|family|familyGroup)$/.test(u.slot);
  });
  a.spans = (a.spans || []).filter(function (x) {
    return !/^(taste|family|familyGroup)$/.test(x.slot || '');
  });
  var ns = safe(function () {
    return E.createState(a);
  }, null);
  if (!ns) return null;
  var ans = st.answers || {};
  Object.keys(ans).forEach(function (k) {
    if (/^(tasteMode|note|pairing|family)$/.test(k)) return;
    var v = ans[k];
    ns =
      safe(function () {
        return E.answer(ns, k, v);
      }, ns) || ns;
  });
  var cu = st.custom || {};
  Object.keys(cu).forEach(function (k) {
    if (
      /^(note|pairing|family|taste)$/.test(k) ||
      typeof E.answerCustom !== 'function'
    )
      return;
    ns =
      safe(function () {
        return E.answerCustom(
          ns,
          k,
          cu[k] && (cu[k].text || cu[k].label || cu[k]),
        );
      }, ns) || ns;
  });
  return ns;
}
function modesHTML(q) {
  var d = draft(),
    cols = modeColours(d),
    ns = modeNotes(d),
    art = !!Art();
  var opts = q.options && q.options.length ? q.options : modeFallback();
  var orb = function (c) {
    return '<i class="c-orb" style="--c:' + esc(c) + '"></i>';
  };
  return (
    (q.slot === 'tasteMode' ? preselHTML(d) : '') +
    '<div class="c-modes" role="group" aria-label="' +
    esc(typo(q.title)) +
    '">' +
    opts
      .map(function (o) {
        var fb =
          modeFallback().find(function (m) {
            return m.value === o.value;
          }) || {};
        var cs =
          o.colors && o.colors.length
            ? o.colors
            : o.value === 'accord'
              ? cols
              : [cols[0]];
        var accord = o.value === 'accord';
        var vis = art
          ? accord
            ? '<span class="c-mode__art c-mode__art--a">' +
              artSVG(ns[0] ? ns[0].id : 'drop', 112, cs[0]) +
              '</span><span class="c-mode__art c-mode__art--b">' +
              artSVG(ns[1] ? ns[1].id : 'drop', 96, cs[1] || cols[1]) +
              '</span>'
            : '<span class="c-mode__art">' +
              artSVG(ns[0] ? ns[0].id : 'drop', 124, cs[0]) +
              '</span>'
          : accord
            ? orb(cs[0]) + orb(cs[1] || cols[1])
            : orb(cs[0]);
        return (
          '<button type="button" class="c-mode c-mode--' +
          esc(o.value) +
          (art ? ' m-surface c-mode--art' : '') +
          '" data-act="answer" data-slot="' +
          esc(q.slot) +
          '" data-value="' +
          esc(o.value) +
          '"' +
          pressedAttr(q, o.value) +
          (art
            ? ' style="' +
              noteStyle(cs[0]) +
              (accord && (cs[1] || cols[1])
                ? ';--note2:' + esc(cs[1] || cols[1])
                : '') +
              '"'
            : '') +
          '>' +
          '<span class="c-mode__vis" aria-hidden="true" data-sheen-depth>' +
          vis +
          '</span>' +
          '<span class="c-mode__txt m-over"><strong>' +
          T(o.label || fb.label) +
          '</strong><span>' +
          T(o.sub || o.need || fb.sub || '') +
          '</span></span>' +
          CHECK +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
/* V4 flavour tile: .m-flavour (NotaArt illustration on a nuanced surface), same footprint as the V3 tile */
function flavCard(q, o) {
  var m = optMeta(q.slot, o);
  var color = m.color || '#929C00',
    ink = m.ink || contrastInk(color);
  var nn = q.slot === 'note' || q.slot === 'pairing' ? noteById(o.value) : null;
  var sub =
    o.sub ||
    o.kindLabel ||
    (nn && nn.groupLabel) ||
    (m.family && q.slot === 'note'
      ? (familyMeta(m.family) || {}).label || label('family', m.family)
      : '');
  if (Art()) {
    return (
      '<button type="button" class="m-flavour c-fcard" data-act="answer" data-slot="' +
      esc(q.slot) +
      '" data-value="' +
      esc(o.value) +
      '"' +
      pressedAttr(q, o.value) +
      ' style="' +
      noteStyle(color) +
      '">' +
      '<span class="m-flavour__art" aria-hidden="true">' +
      artSVG(artIdOf(q.slot, o.value, m.family), 84, color) +
      '</span>' +
      '<span class="m-flavour__text"><span class="m-flavour__label">' +
      T(o.label) +
      '</span>' +
      (sub ? '<span class="m-flavour__family">' + T(sub) + '</span>' : '') +
      '</span>' +
      '<span class="m-flavour__check" aria-hidden="true">' +
      CHECK_SVG +
      '</span>' +
      '</button>'
    );
  }
  return (
    '<button type="button" class="c-flav" data-act="answer" data-slot="' +
    esc(q.slot) +
    '" data-value="' +
    esc(o.value) +
    '"' +
    pressedAttr(q, o.value) +
    ' style="--c:' +
    esc(color) +
    ';--k:' +
    esc(ink) +
    '">' +
    '<span class="c-flav__ico">' +
    nIcon(m.icon) +
    '</span>' +
    '<span class="c-flav__l"><strong>' +
    T(o.label) +
    '</strong>' +
    (sub ? '<small>' + T(sub) + '</small>' : '') +
    '</span>' +
    CHECK +
    '</button>'
  );
}
/* Long grids (the accord base note: 40+ notes) show one family at a time behind filter chips, never a 2 500 px scroll. */
var LONG_GRID = 14;
function gridGroups(q) {
  var byVal = {};
  q.options.forEach(function (o) {
    byVal[o.value] = o;
  });
  var groups = (q.groups || [])
    .filter(function (g) {
      return g.values && g.values.length;
    })
    .map(function (g) {
      return {
        id: g.family || g.id || g.label,
        label: g.label || label('family', g.family),
        opts: g.values
          .map(function (v) {
            return byVal[v];
          })
          .filter(Boolean),
      };
    })
    .filter(function (g) {
      return g.opts.length;
    });
  if (groups.length < 2) {
    var byFam = {},
      order = [];
    q.options.forEach(function (o) {
      var m = optMeta(q.slot, o),
        f = m.family || 'autres';
      if (!byFam[f]) {
        byFam[f] = [];
        order.push(f);
      }
      byFam[f].push(o);
    });
    groups = order.map(function (f) {
      return { id: f, label: label('family', f) || f, opts: byFam[f] };
    });
  }
  var popular = q.options.filter(function (o) {
    return o.popular || o.featured;
  });
  if (popular.length < 4) {
    popular = [];
    for (var r = 0; popular.length < 8 && r < 4; r++)
      groups.forEach(function (g) {
        if (g.opts[r] && popular.length < 8) popular.push(g.opts[r]);
      });
  }
  return [
    {
      id: '__pop',
      label: rowOf('grid.popular') ? t('grid.popular') : '★',
      opts: popular,
    },
  ].concat(groups);
}
function flavsHTML(q) {
  if (q.options.length > LONG_GRID) {
    var gs = gridGroups(q);
    var cur =
      clar &&
      clar.filter &&
      gs.some(function (g) {
        return g.id === clar.filter;
      })
        ? clar.filter
        : '__pop';
    var pre = preselected(q);
    if (
      pre &&
      cur === '__pop' &&
      !gs[0].opts.some(function (o) {
        return o.value === pre;
      })
    ) {
      var hit = gs.find(function (g) {
        return g.opts.some(function (o) {
          return o.value === pre;
        });
      });
      if (hit) cur = hit.id;
    }
    var g =
      gs.find(function (x) {
        return x.id === cur;
      }) || gs[0];
    return (
      '<div class="c-flavgroups" role="group" aria-label="' +
      esc(typo(q.title)) +
      '">' +
      otherHTML(q, true) +
      '<div class="c-gridfilter" role="group" aria-label="' +
      tx('grid.filter') +
      '">' +
      gs
        .map(function (x) {
          return (
            '<button type="button" class="ui-chip" data-act="grid-filter" data-filter="' +
            esc(x.id) +
            '" aria-pressed="' +
            (x.id === g.id) +
            '">' +
            T(x.label) +
            '<span class="c-gridfilter__n">' +
            x.opts.length +
            '</span></button>'
          );
        })
        .join('') +
      '</div>' +
      '<div class="c-flavs" data-flavs>' +
      g.opts
        .map(function (o) {
          return flavCard(q, o);
        })
        .join('') +
      '</div></div>'
    );
  }
  return (
    '<div class="c-flavs" role="group" aria-label="' +
    esc(typo(q.title)) +
    '">' +
    q.options
      .map(function (o) {
        return flavCard(q, o);
      })
      .join('') +
    otherHTML(q) +
    '</div>'
  );
}
function pcardsHTML(q, bin) {
  return (
    '<div class="' +
    (bin ? 'c-bin' : 'c-pcards') +
    '" role="group" aria-label="' +
    esc(typo(q.title)) +
    '">' +
    q.options
      .map(function (o, i) {
        var m = optMeta(q.slot, o);
        return (
          '<button type="button" class="c-pcard" data-act="answer" data-slot="' +
          esc(q.slot) +
          '" data-value="' +
          esc(o.value) +
          '"' +
          pressedAttr(q, o.value) +
          '>' +
          '<i class="c-pcard__light" aria-hidden="true"></i>' +
          (i < 9
            ? '<kbd class="c-key" aria-hidden="true">' + (i + 1) + '</kbd>'
            : '') +
          '<span class="c-pcard__ico">' +
          nIcon(m.icon) +
          '</span>' +
          '<span class="c-pcard__t"><strong>' +
          T(o.label) +
          '</strong>' +
          (m.need ? '<span>' + T(m.need) + '</span>' : '') +
          '</span>' +
          CHECK +
          '</button>'
        );
      })
      .join('') +
    (bin ? '' : otherHTML(q)) +
    '</div>'
  );
}
function pairBase(q) {
  if (q.center && q.center.color)
    return {
      label: q.center.label,
      color: q.center.color,
      ink: q.center.ink || contrastInk(q.center.color),
      icon: iconOf(q.center.icon || q.center.value, q.center.iconFallback),
      noteId: q.center.value,
    };
  var d = draft();
  var id = q.base || (tasteOf(d).notes || [])[0];
  var n = noteById(id);
  if (n) {
    var nf = noteFlavour(n);
    nf.noteId = n.id;
    return nf;
  }
  var lbl =
    q.baseLabel || (id ? cap(String(id).replace(/-/g, ' ')) : t('pair.yours'));
  return {
    label: lbl,
    color: '#D8475C',
    ink: '#FFFFFF',
    icon: id || 'drop',
    noteId: id,
  };
}
function pairingHTML(q) {
  var b = pairBase(q);
  // the orbit and its bar share one frame, so the dosing studio can grow out of the bar over the orbit
  return (
    '<div class="c-accord" data-accord>' +
    '<div class="ui-stage c-orbit" data-orbit style="--c:' +
    esc(b.color) +
    '"></div>' +
    '<div class="c-pairbar" data-pairbar></div>' +
    '</div>' +
    (allowCustom(q)
      ? '<div class="c-orbit-other">' + otherHTML(q) + '</div>'
      : '')
  );
}
/* V5 — an accord holds as many notes as the client wants; a bar shows the blend and validates it.
   V5.2 — the selection and the studio (split, application, open) live in d.pairDraft while the step is on screen,
   so a language switch or a reload gives the same accord back. */
function pairSelInit(q) {
  var pre = preselected(q),
    pd = draft().pairDraft,
    base = pairBase(q).noteId;
  var src =
    pd && pd.base === base && !pre ? pd.sel : pre ? String(pre).split('+') : [];
  clar.pairSel = (src || []).filter(function (id) {
    return (!!noteById(id) || !!pairExtraOf(id)) && id !== base;
  });
  clar.pairQ = q;
  var d = draft(),
    ids = [base].concat(clar.pairSel);
  // a split validated earlier for the same notes (back navigation) comes back as « touched »
  var prev =
    pd && pd.base === base && pd.split
      ? pd.split
      : d.split && sameSet(Object.keys(d.split), ids)
        ? d.split
        : null;
  clar.studio = {
    split: prev,
    app: (pd && pd.base === base && pd.app) || d.splitApp || null,
    touched: !!(pd && pd.base === base ? pd.touched : prev),
    focus: pd && pd.base === base ? pd.focus : null,
    open: false,
    h: null,
  };
}
function sameSet(a, b) {
  return (
    a.length === b.length &&
    a.every(function (x) {
      return b.indexOf(x) >= 0;
    })
  );
}
function pairNote(id) {
  var n = noteById(id);
  if (n) return noteFlavour(n);
  var x = pairExtraOf(id);
  return x
    ? { label: x.label, color: x.color }
    : { label: cap(String(id).replace(/-/g, ' ')), color: '#929C00' };
}
/* V5.7 — notes added from « Autre arôme… » join the orbit as satellites (catalogue notes outside the suggestions,
   or bespoke words marked « Sur mesure »); nothing is committed until « Valider l'accord » */
function pairExtras() {
  var d = draft(),
    q = clar && clar.pairQ,
    b = q ? pairBase(q).noteId : null,
    px = d.pairExtra;
  return px && px.base === b ? px.items : [];
}
function pairExtraOf(id) {
  return (
    pairExtras().find(function (x) {
      return x.id === id;
    }) || null
  );
}
function isBespoke(id) {
  return /^x:/.test(String(id || ''));
}
function pairSats(q) {
  var sats = q.options.map(function (o) {
    var m = optMeta('pairing', o);
    return {
      value: o.value,
      label: o.label,
      color: m.color,
      ink: m.ink,
      icon: m.icon,
      art: artIdOf('pairing', o.value, m.family),
      kindLabel: m.kindLabel || '',
      why: m.why || '',
    };
  });
  pairExtras().forEach(function (x) {
    if (
      sats.some(function (s) {
        return s.value === x.id;
      })
    )
      return;
    if (isBespoke(x.id))
      sats.push({
        value: x.id,
        label: x.label,
        color: x.color,
        ink: contrastInk(x.color),
        icon: x.art || 'drop',
        art: x.art || 'drop',
        kindLabel: t('pair.custom'),
        why: t('pair.customWhy'),
      });
    else {
      var m = optMeta('pairing', { value: x.id }),
        n = noteById(x.id);
      sats.push({
        value: x.id,
        label: n ? n.label : x.label,
        color: m.color,
        ink: m.ink,
        icon: m.icon,
        art: artIdOf('pairing', x.id, m.family),
        kindLabel: t('pair.added'),
        why: t('pair.addedWhy'),
      });
    }
  });
  return sats;
}
function mountPairOrbit(el, q) {
  if (clar.pairOrb) {
    var old = clar.pairOrb;
    safe(function () {
      old.destroy();
    });
    clar.rh = clar.rh.filter(function (h) {
      return h !== old;
    });
    clar.pairOrb = null;
  }
  el.innerHTML = '';
  var b = pairBase(q);
  var orb = Mo.orbit(el, {
    center: {
      label: b.label,
      color: b.color,
      ink: b.ink,
      icon: b.icon,
      art: b.noteId,
      id: b.noteId,
      value: b.noteId,
    },
    satellites: pairSats(q),
    label: typo(q.title),
    multi: true,
    values: clar.pairSel.slice(),
    onChange: function (vals, v, on) {
      pairSet(v, on);
    },
  });
  clar.pairOrb = orb;
  if (orb) clar.rh.push(orb);
  else {
    el.classList.remove('ui-stage');
    el.classList.add('c-orbit--flat');
    el.innerHTML = pairFallbackHTML(q);
  }
  return orb;
}
/* V6.4 — an accord holds 3 scents at most: the base note and two partners */
var PAIR_MAX = 3;
function pairFull() {
  return !!clar && (clar.pairSel || []).length >= PAIR_MAX - 1;
}
function pairMaxNote(id) {
  if (clar && clar.pairOrb && clar.pairOrb.set && id)
    safe(function () {
      clar.pairOrb.set(id, false);
    });
  var fb =
    id &&
    clar &&
    clar.right &&
    clar.right.querySelector('.c-pair[data-value="' + cssEsc(id) + '"]');
  if (fb) {
    fb.setAttribute('aria-pressed', 'false');
    fb.classList.remove('is-on');
  }
  var A = accKit(),
    b = clar && clar.pairQ ? pairBase(clar.pairQ) : null;
  toast(A ? A.t('maxPair', { base: b ? b.label : '' }) : '2');
}
function pairAdd(item) {
  if (!clar || !clar.pairQ || !item || !item.id) return;
  var d = draft(),
    q = clar.pairQ,
    base = pairBase(q).noteId;
  if (item.id === base) return;
  if ((clar.pairSel || []).indexOf(item.id) < 0 && pairFull()) {
    pairMaxNote(null);
    if (clar.other) {
      clar.other.input.value = '';
      safe(paintSug);
      safe(otherClose);
    }
    return;
  }
  var inSats = q.options.some(function (o) {
    return o.value === item.id;
  });
  if (!inSats) {
    if (!d.pairExtra || d.pairExtra.base !== base)
      d.pairExtra = { base: base, items: [] };
    if (
      !d.pairExtra.items.some(function (x) {
        return x.id === item.id;
      })
    )
      d.pairExtra.items.push(item);
  }
  if ((clar.pairSel || []).indexOf(item.id) < 0)
    (clar.pairSel = clar.pairSel || []).push(item.id);
  var el = clar.right && clar.right.querySelector('[data-orbit]');
  if (!inSats && el) mountPairOrbit(el, q);
  else if (clar.pairOrb && clar.pairOrb.set)
    safe(function () {
      clar.pairOrb.set(item.id, true);
    });
  if (clar.other) {
    clar.other.input.value = '';
    safe(paintSug);
    safe(otherClose);
  }
  studioNotesChanged();
  paintPairBar();
  saveSession();
}
function paintPairBar() {
  if (!clar) return;
  var bar = clar.right && clar.right.querySelector('[data-pairbar]');
  if (!bar) return;
  var q = clar.pairQ,
    b = q ? pairBase(q) : null,
    sel = clar.pairSel || [];
  var all = (
    b
      ? [{ id: b.noteId, f: { label: b.label, color: b.color }, base: true }]
      : []
  ).concat(
    sel.map(function (id) {
      return { id: id, f: pairNote(id) };
    }),
  );
  var grad = all
    .map(function (x) {
      return x.f.color;
    })
    .filter(Boolean);
  var sp =
      sel.length && clar.studio && clar.studio.touched ? studioShares() : null,
    can = studioIds().length > 1 && !!studioKit();
  bar.style.setProperty(
    '--blend',
    grad.length > 1
      ? 'linear-gradient(90deg,' + grad.join(',') + ')'
      : grad[0] || 'var(--olive)',
  );
  bar.innerHTML =
    '<div class="c-pairbar__in">' +
    '<span class="c-pairbar__k"><i class="c-pairbar__orb" aria-hidden="true"></i><span><strong>' +
    tx('pair.bar') +
    '</strong><small>' +
    tx(sel.length ? (sp ? 'studio.barSet' : 'pair.hint') : 'pair.none') +
    '</small></span></span>' +
    '<span class="c-pairbar__chips" aria-live="polite">' +
    all
      .map(function (x, i) {
        var share = sp
          ? ' <b class="c-pairbar__pct">' + esc(pct(sp[i])) + '</b>'
          : '';
        // V5.2: a chip opens the studio on its note (once the accord has a partner)
        var label = can
          ? '<button type="button" class="c-pairbar__cbtn" data-act="studio-open" data-value="' +
            esc(x.id) +
            '" aria-label="' +
            esc(t('studio.openFocus', { name: x.f.label })) +
            '"><i aria-hidden="true"></i>' +
            esc(x.f.label) +
            share +
            '</button>'
          : '<i aria-hidden="true"></i>' + esc(x.f.label) + share;
        return (
          (i
            ? '<span class="c-pairbar__plus" aria-hidden="true">+</span>'
            : '') +
          '<span class="c-pairbar__chip' +
          (x.base ? ' is-base' : '') +
          (can ? ' has-btn' : '') +
          '" style="--c:' +
          esc(x.f.color || '#929C00') +
          '">' +
          label +
          (x.base
            ? ''
            : '<button type="button" data-act="pair-rm" data-value="' +
              esc(x.id) +
              '" aria-label="' +
              esc(t('pair.rm', { name: x.f.label })) +
              '">' +
              ico('x', 'c-ico--14') +
              '</button>') +
          '</span>'
        );
      })
      .join('') +
    '</span>' +
    (studioKit()
      ? '<button type="button" class="ui-btn c-pairbar__dose' +
        (sp ? ' is-set' : '') +
        '" data-act="studio-open" aria-haspopup="dialog" aria-label="' +
        tx('studio.open') +
        '"' +
        (sel.length ? '' : ' disabled') +
        '>' +
        ico('sliders') +
        '<span class="c-pairbar__dl">' +
        tx('studio.open') +
        '</span><span class="c-pairbar__ds" aria-hidden="true">' +
        tx('studio.openShort') +
        '</span></button>'
      : '') +
    '<button type="button" class="ui-btn ui-btn--primary c-pairbar__go" data-act="pair-commit"' +
    (sel.length ? '' : ' disabled') +
    '>' +
    tx('pair.go') +
    (sel.length
      ? ' <span class="c-pairbar__n">' + (sel.length + 1) + '</span>'
      : '') +
    ico('arrowRight') +
    '</button>' +
    '</div>';
}
function pairSet(id, on) {
  if (!clar || !id) return;
  var sel = (clar.pairSel = clar.pairSel || []),
    at = sel.indexOf(id);
  if (on == null) on = at < 0;
  if (on && at < 0 && pairFull()) {
    pairMaxNote(id);
    return;
  }
  if (on && at < 0) sel.push(id);
  else if (!on && at >= 0) sel.splice(at, 1);
  if (clar.pairOrb && clar.pairOrb.set)
    safe(function () {
      clar.pairOrb.set(id, on);
    });
  var fb =
    clar.right &&
    clar.right.querySelector('.c-pair[data-value="' + cssEsc(id) + '"]');
  if (fb) {
    fb.setAttribute('aria-pressed', String(on));
    fb.classList.toggle('is-on', on);
  }
  studioNotesChanged();
  paintPairBar();
}
function pairCommit() {
  if (!clar || clar.busy || !(clar.pairSel || []).length) return;
  var d = draft(),
    all = clar.pairSel.join('+');
  var known = clar.pairSel.filter(function (id) {
      return !!noteById(id);
    }),
    bespoke = clar.pairSel.filter(isBespoke);
  var labels = bespoke.map(function (id) {
    return (pairExtraOf(id) || {}).label || id.slice(2);
  });
  clar.busy = true;
  studioStore(d);
  d.pairCustom = known.length && labels.length ? labels : null;
  var host = clar.right.querySelector('[data-orbit]');
  var neu = known.length
    ? safe(function () {
        return E.answer(d.q, 'pairing', known.join('+'));
      }, null)
    : typeof E.answerCustom === 'function'
      ? safe(function () {
          return E.answerCustom(d.q, 'pairing', labels.join(' + '));
        }, null)
      : null;
  if (!neu) {
    clar.busy = false;
    return;
  }
  commitAnswer(
    neu,
    host ? host.getBoundingClientRect() : null,
    reduced() ? 0 : 420,
    { slot: 'pairing', value: all },
  );
}

/* ───────── V5.2 · Studio d'accord: dose the accord (split, application, harmony, profile, price) — optional, never a step ───────── */
function studioKit() {
  var S = window.NotaStudio;
  return S && S.model && typeof S.mount === 'function' ? S : null;
}
function studioIds() {
  var q = clar && clar.pairQ;
  return q
    ? [pairBase(q).noteId].concat(
        (clar.pairSel || []).filter(function (id) {
          return !!noteById(id);
        }),
      )
    : [];
}
/* the current split as integers aligned with studioIds(): what the client set, reconciled with the current notes */
function studioShares() {
  var S = studioKit(),
    ids = studioIds();
  if (!S || ids.length < 2) return null;
  return safe(function () {
    return S.model.reconcile(ids, clar.studio && clar.studio.split);
  }, null);
}
function studioNotes() {
  var q = clar.pairQ,
    b = pairBase(q),
    opts = q.options || [];
  var pl =
    safe(function () {
      return typeof E.pairings === 'function' ? E.pairings(b.noteId) : [];
    }, []) || [];
  var bn = noteById(b.noteId);
  return [
    {
      id: b.noteId,
      label: b.label,
      color: b.color || '#D8475C',
      sub: (bn && (bn.groupLabel || bn.familyLabel)) || '',
    },
  ].concat(
    (clar.pairSel || []).map(function (id) {
      var o =
          opts.find(function (x) {
            return x.value === id;
          }) ||
          pl.find(function (x) {
            return x.value === id;
          }) ||
          {},
        f = pairNote(id),
        n = noteById(id);
      return {
        id: id,
        label: f.label,
        color: f.color || '#929C00',
        kindLabel: o.kindLabel || '',
        why: o.why || '',
        sub: (n && (n.groupLabel || n.familyLabel)) || '',
      };
    }),
  );
}
function studioApp() {
  var S = studioKit(),
    st = clar.studio || {};
  if (st.app) return st.app;
  return S ? S.model.appFromSlots((draft().q || {}).slots) : 'eau';
}
/* engine count of compatible references for the accord, as if the client had answered the application */
function studioCompat(appId) {
  var S = studioKit(),
    st = clar && clar.studio;
  if (!S || !st) return null;
  var key = (clar.pairSel || []).join('+') + '|' + appId + '|' + lang();
  if (st.cc && st.cc.key === key) return st.cc.v;
  var A = S.model.APPS[appId] || {},
    d = draft();
  var v = safe(function () {
    var s = E.answer(d.q, 'pairing', clar.pairSel.join('+'));
    if (A.product) s = E.answer(s, 'product', A.product);
    if (A.format) s = E.answer(s, 'format', A.format);
    var r = E.recommend(s) || {};
    return {
      count:
        typeof r.compatible === 'number'
          ? r.compatible
          : (r.picks || []).length,
      top: r.picks && r.picks[0] ? sig(r.picks[0].ref) : null,
    };
  }, null);
  st.cc = { key: key, v: v };
  return v;
}
function studioSave() {
  if (!clar || !clar.pairQ || !clar.studio) return;
  var st = clar.studio;
  draft().pairDraft = {
    base: pairBase(clar.pairQ).noteId,
    sel: (clar.pairSel || []).slice(),
    split: st.split || null,
    app: st.app || null,
    touched: !!st.touched,
    open: !!st.open,
    focus: st.focus || null,
  };
  saveSession();
}
/* « Valider l'accord » / « Valider ce dosage »: the split goes into the draft only if the client set it */
function studioStore(d) {
  var st = clar && clar.studio,
    sh = st && st.touched ? studioShares() : null;
  if (sh) {
    var ids = studioIds(),
      out = {};
    ids.forEach(function (id, i) {
      out[id] = sh[i];
    });
    d.split = out;
    d.splitApp = studioApp();
  } else {
    delete d.split;
    delete d.splitApp;
  }
  d.pairDraft = null;
}
function studioNotesChanged() {
  var st = clar && clar.studio;
  if (!st) return;
  var sh = studioShares();
  if (st.touched && sh) {
    var ids = studioIds(),
      m = {};
    ids.forEach(function (id, i) {
      m[id] = sh[i];
    });
    st.split = m;
  }
  if (st.h) {
    if (!(clar.pairSel || []).length) studioClose(true);
    else
      safe(function () {
        st.h.setNotes(studioNotes(), sh);
      });
  }
  studioSave();
}
/* tablets, phones and short screens get the studio as a full-height sheet */
function studioMobile() {
  return window.matchMedia
    ? window.matchMedia('(max-width: 1024px), (max-height: 640px)').matches
    : window.innerWidth <= 1024;
}
function studioInert(on) {
  document.documentElement.classList.toggle(
    'is-studio-lock',
    !!on && studioMobile(),
  );
  var wrap = clar && clar.right && clar.right.querySelector('[data-accord]');
  if (!wrap) return;
  wrap.classList.toggle('is-studio', on);
  [
    wrap.querySelector('.m-orbit'),
    wrap.querySelector('[data-orbit] .c-pairs'),
    wrap.querySelector('[data-pairbar]'),
  ].forEach(function (el) {
    if (!el) return;
    if (on) {
      el.setAttribute('inert', '');
      el.setAttribute('aria-hidden', 'true');
    } else {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
    }
  });
}
function studioOpen(focusId, o) {
  o = o || {};
  var S = studioKit();
  if (!S || !clar || !clar.pairQ || clar.busy || studioIds().length < 2) return;
  var st = (clar.studio = clar.studio || {
    split: null,
    app: null,
    touched: false,
    focus: null,
    open: false,
    h: null,
  });
  if (st.h) {
    if (focusId) st.h.setFocus(focusId);
    return;
  }
  var wrap = clar.right.querySelector('[data-accord]'),
    bar = wrap && wrap.querySelector('[data-pairbar]');
  if (!wrap) return;
  var mobile = studioMobile(),
    inset = 0;
  if (!mobile && bar) {
    // when the bar is stuck above its slot, the panel ends where the bar visibly ends
    var wr = wrap.getBoundingClientRect(),
      bi = bar.querySelector('.c-pairbar__in'),
      orb = wrap.querySelector('[data-orbit]');
    if (bi && orb)
      inset = Math.max(
        0,
        Math.min(
          wr.bottom - bi.getBoundingClientRect().bottom,
          wr.bottom - orb.getBoundingClientRect().bottom - 12,
        ),
      );
  }
  st.focus = focusId || (o.restore ? st.focus : null);
  st.open = true;
  var reducedNow = reduced() || !!o.instant;
  var h = safe(function () {
    return S.mount(wrap, {
      notes: studioNotes(),
      shares: studioShares(),
      app: studioApp(),
      focus: st.focus,
      touched: st.touched,
      mobile: mobile,
      bottom: inset,
      t: t,
      fmt: {
        pct: pct,
        pct2: function (v) {
          return fmtPct2(v);
        },
        perKg: perKg,
        eur: eur,
        num: num,
        dec1: dec1,
      },
      art: function (id, size, color) {
        return artSVG(artIdOf('pairing', id), size, color);
      },
      noteStyle: noteStyle,
      reduced: function () {
        return reducedNow || reduced();
      },
      compat: studioCompat,
      refName: function (r) {
        return sig(r);
      },
      from: function () {
        var c = wrap.querySelector('.c-pairbar__in');
        return c ? c.getBoundingClientRect() : null;
      },
      chips: function () {
        var out = {};
        wrap.querySelectorAll('.c-pairbar__chip').forEach(function (c) {
          var b = c.querySelector('[data-value]'),
            i = c.querySelector('i');
          if (b && i)
            out[b.getAttribute('data-value')] = i.getBoundingClientRect();
        });
        return out;
      },
      onChange: function (s) {
        st.split = s.shares;
        st.app = s.app;
        st.focus = s.focus;
        st.touched = s.touched;
        studioSave();
      },
      onClose: function () {
        studioClose();
      },
      onCommit: function (s) {
        st.split = s.shares;
        st.app = s.app;
        st.touched = true;
        studioCommit();
      },
      onGrow: function () {
        if (st.h) studioFit(st.h, !reduced());
      },
    });
  }, null);
  if (!h) {
    st.open = false;
    return;
  }
  st.h = h;
  clar.rh.push({
    destroy: function () {
      if (st.h === h) {
        st.h = null;
      }
      studioInert(false);
      h.destroy();
    },
  });
  studioInert(true);
  if (bar) bar.classList.add('is-under');
  // bring the whole studio into view; after a language switch, once the screen has put its scroll back
  if (!mobile) {
    if (o.restore)
      later(function () {
        if (st.h === h) studioFit(h, false);
      }, 0);
    else studioFit(h, !reducedNow);
  }
  if (!o.restore || o.focusTitle)
    later(
      function () {
        if (st.h === h) h.focusTitle();
      },
      reducedNow ? 0 : 80,
    );
  studioSave();
}
function studioFit(h, smooth) {
  var r = h.el.getBoundingClientRect(),
    vh = window.innerHeight,
    dy = 0;
  if (r.height <= vh - 20) {
    if (r.bottom > vh - 8) dy = r.bottom - (vh - 8);
    if (r.top - dy < 8) dy = r.top - 8;
  } else dy = r.top - 8;
  if (Math.abs(dy) > 2)
    window.scrollTo({
      top: Math.max(0, window.scrollY + dy),
      behavior: smooth ? 'smooth' : 'auto',
    });
}
function studioClose(instant) {
  var st = clar && clar.studio;
  if (!st || !st.h) return;
  var h = st.h,
    wrap = clar.right.querySelector('[data-accord]'),
    bar = wrap && wrap.querySelector('[data-pairbar]');
  st.open = false;
  st.h = null;
  studioSave();
  var done = function () {
    studioInert(false);
    if (bar) bar.classList.remove('is-under');
    paintPairBar();
    var back = bar && bar.querySelector('.c-pairbar__dose');
    if (back && !back.disabled)
      safe(function () {
        back.focus({ preventScroll: true });
      });
  };
  if (instant) {
    h.destroy();
    done();
  } else h.close(done);
}
function studioCommit() {
  var st = clar && clar.studio;
  if (!st || clar.busy) return;
  st.touched = true;
  // the phone sheet folds back into the bar as the answer lands; the desktop panel leaves with the question
  if (st.h && studioMobile()) {
    var h = st.h;
    st.h = null;
    st.open = false;
    h.close(function () {
      studioInert(false);
    });
  }
  pairCommit();
}
function fmtPct2(v) {
  // « 0,09 % »: liquid dosages need two decimals
  try {
    return new Intl.NumberFormat(loc(), {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format((v || 0) / 100);
  } catch {
    return pct(v);
  }
}
/* « Fraise 50 % · Rhubarbe 28 % · Vanille 22 % » — the validated split of the current accord, when there is one */
function splitParts(d) {
  var s = d && d.split;
  if (!s) return null;
  var notes = tasteOf(d).notes || [],
    ids = Object.keys(s);
  if (notes.length < 2 || !sameSet(ids, notes)) return null;
  return notes.map(function (id) {
    var f = pairNote(id);
    return {
      id: id,
      label: f.label,
      color: f.color || '#929C00',
      pct: +s[id] || 0,
    };
  });
}
function splitText(parts) {
  return parts
    .map(function (p) {
      return p.label + NB + pct(p.pct);
    })
    .join(' · ');
}
function splitChipHTML(d, key) {
  var parts = splitParts(d);
  if (!parts) return '';
  return (
    '<span class="ui-chip c-splitchip"' +
    (key ? ' data-key="' + esc(key) + '"' : '') +
    ' title="' +
    tx('split.tip') +
    '">' +
    '<i class="c-splitchip__bar" aria-hidden="true">' +
    parts
      .map(function (p) {
        return (
          '<i style="--c:' + esc(p.color) + ';flex:' + p.pct + ' 1 0"></i>'
        );
      })
      .join('') +
    '</i>' +
    esc(splitText(parts)) +
    '</span>'
  );
}
function withSplit(text, d) {
  if (d && d.pairCustom && d.pairCustom.length) {
    var cl = t('pair.req', { list: d.pairCustom.join(', ') });
    text = String(text == null ? '' : text);
    if (text.indexOf(cl) < 0)
      text = (text.trim() ? text.trim() + ' — ' : '') + cl;
  }
  var parts = splitParts(d);
  if (!parts) return text;
  var line = t('split.req', { list: splitText(parts) });
  text = String(text == null ? '' : text);
  return text.indexOf(line) >= 0
    ? text
    : (text.trim() ? text.trim() + ' — ' : '') + line;
}
function withSplitPayload(p, d) {
  var parts = splitParts(d);
  if (!parts || !p) return p;
  p.accordSplit = {
    notes: parts.map(function (x) {
      return { id: x.id, pct: x.pct };
    }),
    application: d.splitApp || null,
    indicative: true,
  };
  return p;
}
function pairFallbackHTML(q) {
  return (
    '<div class="c-pairs" role="group" aria-label="' +
    esc(typo(q.title)) +
    '">' +
    q.options
      .map(function (o) {
        var m = optMeta('pairing', o);
        return (
          '<button type="button" class="c-pair" data-act="pair-toggle" data-slot="pairing" data-value="' +
          esc(o.value) +
          '" aria-pressed="' +
          (((clar && clar.pairSel) || []).indexOf(o.value) >= 0) +
          '">' +
          sw({
            color: m.color,
            ink: m.ink,
            icon: m.icon,
            art: noteById(o.value) ? o.value : null,
          }) +
          '<span class="c-pair__t">' +
          (m.kindLabel ? '<em>' + T(m.kindLabel) + '</em>' : '') +
          '<strong>' +
          T(o.label) +
          '</strong>' +
          (m.why ? '<span>' + T(m.why) + '</span>' : '') +
          '</span>' +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
function otherCopy(slot) {
  var s =
    {
      note: 'note',
      family: 'family',
      pairing: 'pairing',
      product: 'product',
      target: 'target',
    }[slot] || 'note';
  return [
    t(s === 'pairing' ? 'other.pairing.t' : 'other.note.t'),
    t('other.' + s + '.s'),
    t('other.' + s + '.p'),
  ];
}
/* `search`: long grids put the same control first, already open, as a search field */
function otherHTML(q, search) {
  if (!allowCustom(q)) return '';
  var c = otherCopy(q.slot);
  if (search)
    return (
      '<div class="c-other c-other--search" data-other="' +
      esc(q.slot) +
      '" data-other-search></div>'
    );
  return (
    '<div class="c-other" data-other="' +
    esc(q.slot) +
    '"><button type="button" class="c-other__btn" data-act="other-open">' +
    '<strong>' +
    ico('plus') +
    esc(c[0]) +
    '</strong><span>' +
    esc(c[1]) +
    '</span></button></div>'
  );
}
function questionHTML(q) {
  var n = q.remaining != null ? q.remaining : 1;
  var eyebrow = q.eyebrow
    ? typo(q.eyebrow)
    : q.isLast || n <= 1
      ? t('q.last')
      : tn('q.left', n);
  var kind = qKind(q),
    body;
  if (kind === 'mode') body = modesHTML(q);
  else if (kind === 'grid') body = flavsHTML(q);
  else if (kind === 'pairing') body = pairingHTML(q);
  else if (q.slot === 'format' || q.slot === 'natural')
    body = pcardsHTML(q, true);
  else body = pcardsHTML(q, false);
  var head =
    '<p class="ui-eyebrow">' +
    esc(eyebrow) +
    '</p>' +
    '<h1 tabindex="-1">' +
    T(q.title) +
    '</h1>' +
    (q.help ? '<p class="ui-lead">' + T(q.help) + '</p>' : '');
  // the accord step is a stage: header + compact analysis side by side, the orbit full width below
  if (kind === 'pairing')
    head =
      '<div class="c-qtop"><div class="c-qhead">' +
      head +
      '</div><div class="c-qside" data-an-slot></div></div>';
  return (
    '<section class="c-question' +
    (kind === 'pairing' ? ' c-question--stage' : '') +
    '" data-question="' +
    esc(q.slot) +
    '" data-kind="' +
    esc(kind) +
    '">' +
    head +
    body +
    '<div class="c-question__foot">' +
    '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="skip-q" data-slot="' +
    esc(q.slot) +
    '"><span>' +
    tx('q.skip') +
    '</span></button>' +
    '<button type="button" class="ui-btn ui-btn--ghost" data-act="see-props">' +
    tx('q.props') +
    '</button>' +
    '</div>' +
    '</section>'
  );
}
function rightTeardown(c) {
  (c || clar || { rh: [] }).rh.splice(0).forEach(function (h) {
    safe(function () {
      if (h.destroy) h.destroy();
    });
  });
}
function paintRight(animated, opts) {
  if (!clar) return;
  opts = opts || {};
  var d = draft();
  var q = d.phase === 'questions' ? nextQ(d.q) : null;
  if (!q) d.phase = 'project';
  if (
    !opts.keepFilter &&
    clar.qslot !== undefined &&
    clar.qslot !== (q && q.slot)
  )
    clar.filter = null;
  clar.qslot = q && q.slot;
  var html = q ? questionHTML(q) : projectHTML();
  var host = clar.right;
  var stage = !!q && qKind(q) === 'pairing';
  var swap = function () {
    if (!clar) return;
    rightTeardown();
    clar.other = null;
    // the analysis card lives in the left column, except on the accord stage where it sits beside the header
    var card = clar.root.querySelector('[data-an]'),
      left = clar.root.querySelector('.c-split__left');
    if (card && left && card.parentNode !== left) left.appendChild(card);
    if (card) card.classList.remove('is-compact');
    clar.root.querySelector('.c-split').classList.toggle('is-stage', stage);
    host.innerHTML = html;
    var slotEl = host.querySelector('[data-an-slot]');
    if (card && slotEl) {
      slotEl.appendChild(card);
      card.classList.add('is-compact');
    }
    var first = host.firstElementChild;
    if (animated && first) first.classList.add('c-slide-in');
    clar.proj = null;
    if (!q) projectMount(host);
    else mountQuestion(host, q);
    clar.busy = false;
    paintAnalysis(false, null);
    if (animated) {
      var top = host.getBoundingClientRect().top;
      if (top < 60 || top > window.innerHeight * 0.6)
        window.scrollTo({
          top: Math.max(0, window.scrollY + top - 96),
          behavior: reduced() ? 'auto' : 'smooth',
        });
      var h = host.querySelector('h1');
      if (h)
        safe(function () {
          h.focus({ preventScroll: true });
        });
    }
  };
  if (animated && host.firstElementChild && !reduced()) {
    host.firstElementChild.classList.add('c-slide-out');
    later(swap, 170);
  } else swap();
}
function mountQuestion(host, q) {
  var kind = qKind(q);
  clar.pairQ = null;
  clar.pairOrb = null;
  clar.studio = null;
  var pc = host.querySelectorAll('.c-pcard');
  if (pc.length && !reduced()) {
    var lit = function (e) {
      var b = e.target.closest && e.target.closest('.c-pcard');
      if (!b) return;
      var r = b.getBoundingClientRect();
      b.style.setProperty(
        '--mx',
        (((e.clientX - r.left) / r.width) * 100).toFixed(1) + '%',
      );
      b.style.setProperty(
        '--my',
        (((e.clientY - r.top) / r.height) * 100).toFixed(1) + '%',
      );
    };
    host.addEventListener('pointermove', lit);
    clar.rh.push({
      destroy: function () {
        host.removeEventListener('pointermove', lit);
      },
    });
  }
  if (kind === 'grid') {
    var search = host.querySelector('[data-other-search]');
    if (search) otherOpen(search, true);
    var cards = host.querySelectorAll('.c-flav');
    if (cards.length) {
      var tt = Mo.tilt(cards, { max: 6 });
      if (tt) clar.rh.push(tt);
    }
    var tiles = host.querySelectorAll('.m-flavour');
    if (tiles.length && has('sheen') && !reduced()) {
      var sh = safe(function () {
        return RM.sheen(tiles, { strength: 1 });
      }, null);
      if (sh) clar.rh.push(sh);
    }
  } else if (kind === 'mode') {
    var modes = host.querySelectorAll('.c-mode.m-surface');
    if (modes.length && has('sheen') && !reduced()) {
      var ms = safe(function () {
        return RM.sheen(modes, { strength: 0.8 });
      }, null);
      if (ms) clar.rh.push(ms);
    }
  } else if (kind === 'pairing') {
    var el = host.querySelector('[data-orbit]');
    pairSelInit(q);
    mountPairOrbit(el, q);
    paintPairBar();
    // V5.2: the studio was open (language switch, reload): it comes back as it was, without the entrance
    var pd = draft().pairDraft;
    if (pd && pd.open && pd.base === pairBase(q).noteId && clar.pairSel.length)
      studioOpen(pd.focus, { restore: true, instant: true });
  }
}
function pickPairing(value) {
  if (clar && clar.pairQ && noteById(value)) {
    var inSats =
      clar.pairQ.options.some(function (o) {
        return o.value === value;
      }) || !!pairExtraOf(value);
    if (inSats) {
      pairSet(value, true);
      if (clar.other) {
        clar.other.input.value = '';
        paintSug();
      }
    } else pairAdd({ id: value, label: noteById(value).label });
    return;
  }
  if (!clar || clar.busy) return;
  clar.busy = true;
  var c = clar;
  setTimeout(
    function () {
      if (clar !== c || state.view !== 'clarify') return;
      var d = draft();
      var host = c.right.querySelector('[data-orbit]');
      d.pairDraft = null;
      delete d.split;
      delete d.splitApp; // a free-text accord: no studio split applies
      commitAnswer(
        E.answer(d.q, 'pairing', value),
        host ? host.getBoundingClientRect() : null,
        0,
        { slot: 'pairing', value: value },
      );
    },
    reduced() ? 0 : 650,
  );
}
function commitAnswer(newQ, rect, delay, ans) {
  var d = draft();
  if (!newQ) {
    if (clar) clar.busy = false;
    return;
  }
  d.stack.push(d.q);
  (d.answers = d.answers || []).push(ans || null);
  d.preselect = null;
  d.q = newQ;
  d.rec = null;
  if (!nextQ(d.q)) d.phase = 'project';
  saveSession();
  paintAnalysis(true, rect);
  later(function () {
    paintRight(true);
  }, delay || 0);
}
function answerQuestion(el, value) {
  if (!clar || clar.busy) return;
  var d = draft(),
    slot = el.getAttribute('data-slot');
  clar.busy = true;
  var rect = null;
  if (value !== null) {
    var grp = el.parentNode;
    if (grp)
      grp.querySelectorAll('[aria-pressed="true"]').forEach(function (b) {
        if (b !== el) {
          b.setAttribute('aria-pressed', 'false');
          b.classList.remove('is-on');
        }
      });
    el.classList.add('is-on');
    el.setAttribute('aria-pressed', 'true');
    rect = el.getBoundingClientRect();
  }
  if (slot === 'pairing' && value !== null) {
    clar.busy = false;
    pickPairing(value);
    return;
  }
  if (slot === 'tasteMode' && value === 'unique') {
    var sl0 = (d.q && d.q.slots) || {},
      mix =
        !(sl0.taste && sl0.taste.notes && sl0.taste.notes.length) && sl0.family
          ? (E.NOTES || []).find(function (n) {
              return n.family === sl0.family && /-melange$/.test(n.id);
            })
          : null;
    if (mix) {
      var s1 = safe(function () {
        return E.answer(d.q, 'tasteMode', 'unique');
      }, null);
      var s2 =
        s1 &&
        safe(function () {
          return E.answer(s1, 'note', mix.id);
        }, null);
      if (s2) {
        commitAnswer(s2, rect, reduced() ? 0 : 360, {
          slot: slot,
          value: value,
        });
        return;
      }
    }
  }
  if (slot === 'universe') {
    d.universe = value || 'any';
    d.universeAi = null;
    commitAnswer(d.q, rect, value === null || reduced() ? 0 : 360, {
      slot: slot,
      value: value,
    });
    return;
  }
  if (
    slot === 'product' &&
    /^custom:/.test(value || '') &&
    typeof E.answerCustom === 'function'
  ) {
    var lbl = t('px.' + value.slice(7));
    commitAnswer(
      safe(function () {
        return E.answerCustom(d.q, 'product', lbl);
      }, null),
      rect,
      reduced() ? 0 : 360,
      { slot: slot, value: value },
    );
    return;
  }
  commitAnswer(
    safe(function () {
      return E.answer(d.q, slot, value);
    }, null),
    rect,
    value === null || reduced() ? 0 : 360,
    { slot: slot, value: value },
  );
}
/* V5.6 — the product category comes first: Nota is not a drinks-only tool. Answered app-side (d.universe), it
   filters the product question, adapts the pairing copy, and is inferred when the words already name a product. */
var UNI = {
  boissons: {
    icon: 'bouteille',
    products: [
      'eau-aromatisee',
      'soda',
      'boisson-energisante',
      'boisson-vegetale',
      'the-infusion',
      'boisson-proteinee',
    ],
    extra: [],
  },
  laitier: {
    icon: 'verre-de-lait',
    products: ['produit-laitier', 'boisson-vegetale'],
    extra: [
      ['yaourt', 'verre-de-lait'],
      ['glace', 'vanille'],
    ],
  },
  nutrition: {
    icon: 'shaker',
    products: ['boisson-proteinee', 'boisson-energisante'],
    extra: [
      ['barre', 'sportifs'],
      ['gummies', 'sparkle'],
    ],
  },
  confiserie: {
    icon: 'chocolat',
    products: [],
    extra: [
      ['bonbons', 'fraise'],
      ['chocolat', 'chocolat'],
      ['biscuits', 'sachet'],
      ['gum', 'menthe'],
    ],
  },
  sale: {
    icon: 'piment-doux',
    products: [],
    extra: [
      ['snacks', 'sachet'],
      ['sauces', 'drop'],
      ['plats', 'piment-doux'],
    ],
  },
};
var UNI_IDS = ['boissons', 'laitier', 'nutrition', 'confiserie', 'sale'];
function uniOfProduct(pid) {
  if (!pid) return null;
  if (pid === 'produit-laitier') return 'laitier';
  return /boisson|eau|soda|the-|infusion/.test(pid) ? 'boissons' : null;
}
function universeOf(d, st) {
  if (d && d.universe) return d.universe;
  var sl = (st && st.slots) || {},
    p = sl.product,
    pid =
      typeof p === 'string' ? p : p && (p.value || (p.values && p.values[0]));
  if (
    !pid &&
    (sl.productGroup === 'boisson' ||
      (sl.productGroup && sl.productGroup.value === 'boisson'))
  )
    return 'boissons';
  return uniOfProduct(typeof pid === 'string' ? pid : null);
}
/* outside beverages, « poudre ou prêt à boire ? » becomes the flavour's own form: powder or liquid */
function fmtNeutral(d) {
  var u = d && d.universe;
  return !!(u && UNI[u] && u !== 'boissons' && u !== 'nutrition');
}
function universeQ(st, q) {
  var d = state.draft;
  if (!d || !st || !q || d.anchor || universeOf(d, st)) return null;
  var a = st.answers || {};
  if (a.product) return null;
  return {
    slot: 'universe',
    kind: 'cards',
    universe: true,
    title: t('uni.t'),
    help: t('uni.h'),
    options: UNI_IDS.map(function (u) {
      return {
        value: u,
        label: t('uni.' + u),
        sub: t('uni.' + u + '.s'),
        icon: UNI[u].icon,
      };
    }),
    remaining: (q.remaining || 1) + 1,
    isLast: false,
    allowCustom: false,
  };
}
function adaptQ(st, q) {
  if (!q) return q;
  var d = state.draft,
    u = universeOf(d, st);
  if (u && !UNI[u]) u = null;
  if (q.slot === 'pairing' && u)
    return Object.assign({}, q, {
      help: t('pair.helpU', { u: t('uni.in.' + u) }),
    });
  if (q.slot === 'pairing')
    return Object.assign({}, q, {
      help: t('pair.helpU', { u: '' }).replace(/\s+\./, '.'),
    });
  if (q.slot === 'tasteMode' && !q.confirm && d && preselItems(d).length) {
    var pn = preselItems(d)
      .map(function (x) {
        return x.label;
      })
      .join(' + ');
    return Object.assign({}, q, { help: t('mode.hPre', { name: pn }) });
  }
  if (q.slot === 'format' && fmtNeutral(d)) {
    return Object.assign({}, q, {
      title: t('fmt.t'),
      help: t('fmt.h'),
      options: (q.options || []).map(function (o) {
        return Object.assign({}, o, {
          label: t(o.value === 'poudre' ? 'fmt.poudre' : 'fmt.liquide'),
          sub: t(o.value === 'poudre' ? 'fmt.poudre.s' : 'fmt.liquide.s'),
          need: t(o.value === 'poudre' ? 'fmt.poudre.s' : 'fmt.liquide.s'),
        });
      }),
    });
  }
  if (q.slot === 'product' && u && UNI[u]) {
    var keep = (q.options || []).filter(function (o) {
      return UNI[u].products.indexOf(o.value) >= 0;
    });
    var extra = UNI[u].extra.map(function (x) {
      return {
        value: 'custom:' + x[0],
        label: t('px.' + x[0]),
        icon: x[1],
        custom: true,
      };
    });
    return Object.assign({}, q, { options: keep.concat(extra) });
  }
  return q;
}
/* V5 — one note understood from the words: confirm it alone, or open the accord (as many notes as wanted) */
function confirmQ(st, q) {
  if (!st || !st.slots || (state.draft && state.draft.anchor)) return null;
  var tt = st.slots.taste,
    a = st.answers || {};
  // V6.6 — an accord read in the words (« orange et fraise ») is shown too: keep it, keep one flavour, or remove a note
  if (
    tt &&
    tt.notes &&
    tt.notes.length >= 2 &&
    !tt.custom &&
    tt.mode === 'accord' &&
    !a.tasteMode &&
    !a.note &&
    !a.pairing &&
    (st.skipped || []).indexOf('tasteMode') < 0 &&
    !(
      q &&
      (q.slot === 'tasteMode' || q.slot === 'note' || q.slot === 'pairing')
    )
  ) {
    var ns = tt.notes.map(noteById).filter(Boolean);
    if (ns.length < 2) return null;
    var all = ns
        .map(function (n) {
          return n.label;
        })
        .join(' + '),
      first = ns[0].label;
    return {
      slot: 'tasteMode',
      kind: 'mode',
      confirm: true,
      multi: true,
      title: t('conf.mt', { notes: all }),
      help: t('conf.mh'),
      options: [
        {
          value: 'accord',
          label: t('conf.ma', { notes: all }),
          sub: t('conf.mas'),
        },
        {
          value: 'unique',
          label: t('conf.u', { note: first }),
          sub: t('conf.mus'),
        },
      ],
      remaining: q ? (q.remaining || 1) + 1 : 1,
      isLast: !q,
    };
  }
  if (
    !tt ||
    !tt.notes ||
    tt.notes.length !== 1 ||
    tt.custom ||
    (tt.mode && tt.mode !== 'unique')
  )
    return null;
  if (
    a.tasteMode ||
    a.note ||
    a.pairing ||
    (st.skipped || []).indexOf('tasteMode') >= 0
  )
    return null;
  if (
    q &&
    (q.slot === 'tasteMode' || q.slot === 'note' || q.slot === 'pairing')
  )
    return null;
  var n = noteById(tt.notes[0]);
  if (!n) return null;
  var nm = n.label;
  return {
    slot: 'tasteMode',
    kind: 'mode',
    confirm: true,
    title: t('conf.t', { note: nm }),
    help: t('conf.h', { note: nm.toLowerCase() }),
    options: [
      {
        value: 'unique',
        label: t('conf.u', { note: nm }),
        sub: t('conf.us'),
      },
      {
        value: 'accord',
        label: t('conf.a', { note: nm }),
        sub: t('conf.as'),
      },
    ],
    remaining: q ? (q.remaining || 1) + 1 : 1,
    isLast: !q,
  };
}
function nextQ(st) {
  var q = E.nextQuestion(st);
  return universeQ(st, q) || confirmQ(st, q) || adaptQ(st, q);
}
function skipToProject() {
  if (!clar || clar.busy) return;
  var d = draft(),
    guard = 0,
    q;
  d.stack.push(d.q);
  (d.answers = d.answers || []).push(null);
  while ((q = E.nextQuestion(d.q)) && guard++ < 12)
    d.q = E.answer(d.q, q.slot, null);
  d.phase = 'project';
  d.rec = null;
  saveSession();
  paintAnalysis(true, null);
  paintRight(true);
}

/* ── « Autre… »: free text with live suggestions from the first letter ── */
function localSuggest(slot, query) {
  var qn = plain(query).trim();
  if (!qn) return [];
  var pool;
  if (slot === 'note' || slot === 'pairing' || slot === 'family') {
    pool = noteList().map(function (n) {
      return {
        value: n.id,
        label: n.label,
        color: n.color,
        ink: n.ink,
        icon: n.icon || n.id,
        family: n.family,
        aliases: n.aliases || [],
      };
    });
    if (!pool.length || slot === 'family')
      pool = pool.concat(
        ((E.VOCAB || {}).family || Object.keys(FAMILY_FALLBACK)).map(
          function (f) {
            var m = familyMeta(f) || {};
            return {
              value: f,
              label: label('family', f),
              color: m.color,
              ink: m.ink,
              icon: f,
              aliases: [],
            };
          },
        ),
      );
  } else {
    pool = ((E.VOCAB || {})[slot] || []).map(function (v) {
      var m = optMeta(slot, { value: v });
      return { value: v, label: label(slot, v), icon: m.icon, aliases: [] };
    });
  }
  var out = [];
  pool.forEach(function (it) {
    var l = plain(it.label),
      rank = -1,
      at;
    if (l.indexOf(qn) === 0) {
      rank = 0;
      at = 0;
    } else {
      var w = l.search(
        new RegExp(
          "(^|[\\s\\-’'])" + qn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        ),
      );
      if (w >= 0) {
        rank = 1;
        at = l.charAt(w) === qn.charAt(0) ? w : w + 1;
      } else if ((at = l.indexOf(qn)) >= 0) rank = 2;
      else if (
        (it.aliases || []).some(function (a) {
          return plain(a).indexOf(qn) === 0;
        })
      )
        rank = 3;
    }
    if (rank >= 0)
      out.push({
        value: it.value,
        label: it.label,
        color: it.color,
        ink: it.ink,
        icon: it.icon,
        family: it.family,
        match: at >= 0 ? [at, at + qn.length] : null,
        _r: rank,
      });
  });
  out.sort(function (a, b) {
    return a._r - b._r || a.label.localeCompare(b.label, lang());
  });
  return out.slice(0, 6);
}
/* V5: the wider client vocabulary (NotaLexicon) completes the catalogue suggestions — answered as the client's own words */
function lexSuggest(slot, query, taken) {
  var L = window.NotaLexicon,
    key = slot === 'pairing' ? 'note' : slot;
  var pool = L && L[key];
  if (!pool) return [];
  var qn = plain(query).trim();
  if (!qn) return [];
  var i = li(),
    out = [];
  pool.forEach(function (e) {
    var lbl = e.l[i] || e.l[1] || e.l[0],
      pl = plain(lbl);
    if (taken[pl]) return;
    var at = pl.indexOf(qn),
      rank =
        at === 0
          ? 0
          : at > 0 && /[\s\-’']/.test(pl.charAt(at - 1))
            ? 1
            : at > 0
              ? 2
              : -1;
    if (
      rank < 0 &&
      e.l.some(function (x) {
        return plain(x).indexOf(qn) === 0;
      })
    ) {
      rank = 3;
      at = -1;
    }
    if (rank < 0) return;
    var fm = e.family ? familyMeta(e.family) || {} : {};
    out.push({
      value: null,
      lex: true,
      label: lbl,
      family: e.family,
      color: fm.color,
      ink: fm.ink,
      icon: e.family || null,
      match: at >= 0 ? [at, at + qn.length] : null,
      _r: rank,
    });
  });
  out.sort(function (a, b) {
    return a._r - b._r || a.label.localeCompare(b.label, lang());
  });
  return out;
}
function suggestFor(slot, query) {
  var d = draft(),
    base = null;
  if (typeof E.suggest === 'function') {
    var r = safe(function () {
      return E.suggest(slot, query, d.q);
    }, null);
    if (Array.isArray(r)) base = r;
  }
  if (!base) base = localSuggest(slot, query);
  base = base.slice(0, 6);
  var taken = {};
  base.forEach(function (x) {
    taken[plain(x.label)] = 1;
  });
  return base.concat(lexSuggest(slot, query, taken)).slice(0, 8);
}
function boldMatch(text, match, query) {
  text = String(text || '');
  var s = -1,
    e = -1;
  if (match && match.length === 2 && match[1] > match[0]) {
    s = match[0];
    e = match[1];
  } else {
    var i = plain(text).indexOf(plain(query).trim());
    if (i >= 0 && query.trim()) {
      s = i;
      e = i + query.trim().length;
    }
  }
  if (s < 0) return esc(text);
  return (
    esc(text.slice(0, s)) +
    '<b>' +
    esc(text.slice(s, e)) +
    '</b>' +
    esc(text.slice(e))
  );
}
function otherOpen(box, noFocus) {
  if (!clar || !box) return;
  if (clar.other && clar.other.box !== box) otherClose();
  var slot = box.getAttribute('data-other');
  var c = otherCopy(slot);
  box.classList.add('is-typing');
  box.innerHTML =
    '<div class="c-other__field">' +
    ico('search') +
    '<input class="ui-input" type="text" data-in="other" data-other-input data-slot="' +
    esc(slot) +
    '" role="combobox" aria-expanded="false" aria-controls="c-sug" aria-autocomplete="list" autocomplete="off" spellcheck="false" ' +
    'placeholder="' +
    esc(c[2]) +
    '" aria-label="' +
    esc(c[2]) +
    '">' +
    '<div class="c-other__act"><button type="button" class="c-other__x" data-act="other-close">' +
    tx('common.cancel') +
    '</button><button type="button" class="c-other__ok" data-act="other-ok" disabled>' +
    tx('common.confirm') +
    '</button></div>' +
    '<ul class="c-sug" id="c-sug" role="listbox" aria-label="' +
    tx('other.sug') +
    '" hidden></ul>' +
    '</div>';
  if (!noFocus) box.classList.add('c-enter');
  clar.other = {
    box: box,
    slot: slot,
    input: box.querySelector('input'),
    list: box.querySelector('.c-sug'),
    ok: box.querySelector('[data-act="other-ok"]'),
    results: [],
    active: -1,
  };
  if (box.hasAttribute('data-other-search')) {
    clar.other.input.placeholder = t('other.searchPh');
    clar.other.input.setAttribute('aria-label', t('other.searchAria'));
    box.querySelector('.c-other__x').hidden = true;
  }
  if (!noFocus)
    safe(function () {
      clar.other.input.focus({ preventScroll: true });
    });
}
function otherClose() {
  if (!clar || !clar.other) return;
  var o = clar.other,
    slot = o.slot,
    c = otherCopy(slot);
  if (o.box.hasAttribute('data-other-search')) {
    o.input.value = '';
    paintSug();
    return;
  }
  clar.other = null;
  o.box.classList.remove('is-typing', 'c-enter');
  o.box.innerHTML =
    '<button type="button" class="c-other__btn" data-act="other-open"><strong>' +
    ico('plus') +
    esc(c[0]) +
    '</strong><span>' +
    esc(c[1]) +
    '</span></button>';
  var btn = o.box.querySelector('button');
  if (btn)
    safe(function () {
      btn.focus({ preventScroll: true });
    });
}
function paintSug() {
  if (!clar || !clar.other) return;
  var o = clar.other,
    q = o.input.value;
  var has = !!q.trim();
  o.results = has ? suggestFor(o.slot, q) : [];
  o.aiTried = false; // nouvelle saisie : Qwen sera de nouveau consulté
  o.active = o.results.length ? 0 : has ? o.results.length : -1;
  var rows = o.results.map(function (r, i) {
    var m = optMeta(o.slot, r),
      fam = r.family ? label('family', r.family) : r.familyLabel || '';
    var col = r.color || m.color;
    var swatch = col
      ? sw({
          color: col,
          ink: r.ink || m.ink || contrastInk(col),
          icon: r.icon || m.icon,
          art:
            o.slot === 'note' || o.slot === 'pairing' || o.slot === 'family'
              ? artIdOf(o.slot, r.value, r.family)
              : null,
        })
      : '<span class="c-sw" style="--c:var(--paper-2);--k:var(--ink)">' +
        nIcon(r.icon || m.icon || 'drop') +
        '</span>';
    return (
      '<li class="c-sug__opt" role="option" id="c-sug-' +
      i +
      '" aria-selected="false" data-act="sug-pick" data-i="' +
      i +
      '">' +
      swatch +
      '<span>' +
      boldMatch(
        r.label,
        r.match && r.match[1] > r.match[0] ? r.match : r.alias ? null : r.match,
        r.alias ? '' : q,
      ) +
      (r.alias ? ' <small>· «' + NN + esc(r.alias) + NN + '»</small>' : '') +
      '</span><small>' +
      T(fam) +
      '</small></li>'
    );
  });
  if (has)
    rows.push(
      '<li class="c-sug__opt c-sug__free" role="option" id="c-sug-free" aria-selected="false" data-act="sug-free">' +
        '<span class="c-sw" aria-hidden="true">' +
        ico('pencil', 'c-ico--16') +
        '</span><span>' +
        tx('other.asIs', { q: q.trim() }) +
        '</span></li>',
    );
  o.list.innerHTML = rows.join('');
  o.list.hidden = !has;
  o.input.setAttribute('aria-expanded', String(has));
  o.ok.disabled = !has;
  markSug();
}
function markSug() {
  var o = clar && clar.other;
  if (!o) return;
  var lis = o.list.querySelectorAll('.c-sug__opt');
  lis.forEach(function (li, i) {
    var on = i === o.active;
    li.classList.toggle('is-active', on);
    li.setAttribute('aria-selected', String(on));
    if (on)
      safe(function () {
        li.scrollIntoView({ block: 'nearest' });
      });
  });
  var act = lis[o.active];
  if (act) o.input.setAttribute('aria-activedescendant', act.id);
  else o.input.removeAttribute('aria-activedescendant');
}
function sugCommit(index) {
  if (!clar || !clar.other || clar.busy) return;
  var o = clar.other,
    text = o.input.value.trim();
  if (!text) return;
  var d = draft(),
    r = index != null && index < o.results.length ? o.results[index] : null;
  clar.busy = true;
  var rect = o.box.getBoundingClientRect();
  if (o.slot === 'pairing' && clar.pairQ) {
    // V5.7: the note joins the orbit (catalogue or bespoke); the accord is committed only from the bar
    clar.busy = false;
    if (r && !r.lex && noteById(r.value)) {
      pickPairing(r.value);
      return;
    }
    var fam = r && r.lex ? r.family : null,
      lbl = cap(r && r.lex ? r.label : text);
    var kn = (E.NOTES || []).find(function (n) {
      return plain(n.label) === plain(lbl);
    });
    if (kn) {
      pickPairing(kn.id);
      return;
    }
    var fmx = fam ? familyMeta(fam) : null;
    pairAdd({
      id:
        'x:' +
        plain(lbl)
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      label: lbl,
      color: (fmx && fmx.color) || '#B9A27A',
      art: fam || 'drop',
    });
    return;
  }
  // Un mot du lexique reste le mot du client (un expert le confirme) : Qwen n'est consulté que pour une
  // saisie qu'aucune liste ne connaît.
  var lexPick = !!(r && r.lex);
  if (lexPick) {
    text = r.label;
    r = null;
  }
  var neu = null,
    ans = { slot: o.slot, value: r ? r.value : text };
  if (r) {
    if (o.slot === 'pairing') {
      clar.busy = false;
      pickPairing(r.value);
      return;
    }
    neu = safe(function () {
      return E.answer(d.q, o.slot, r.value);
    }, null);
  } else if (AI && !o.aiTried && !lexPick) {
    // ADR 0005 : Qwen cherche l'option qui veut dire la même chose ; sinon les règles prennent la main
    o.aiTried = true;
    AI.suggest(o.slot, text, lang()).then(function (res) {
      clar.busy = false;
      if (!clar || clar.other !== o) return;
      if (res && res.used && res.confident && res.value) {
        var hit = suggestFor(o.slot, '').filter(function (x) {
          return x.value === res.value;
        })[0];
        o.results = [hit || { value: res.value, label: res.value }].concat(
          o.results || [],
        );
        sugCommit(0);
      } else sugCommit(null);
    });
    return;
  } else if (typeof E.answerCustom === 'function') {
    neu = safe(function () {
      return E.answerCustom(d.q, o.slot, text);
    }, null);
  }
  if (!neu) {
    // engine without custom answers: keep the words for the expert, move on
    d.customs = d.customs || {};
    d.customs[o.slot] = text;
    var best = suggestFor(o.slot, text)[0];
    neu =
      best && plain(best.label) === plain(text)
        ? E.answer(d.q, o.slot, best.value)
        : E.answer(d.q, o.slot, null);
  }
  commitAnswer(neu, rect, reduced() ? 0 : 260, ans);
}

/* ── « Votre projet »: entreprise, contact (pré-rempli), stade, volume in the client's own units ── */
var U_MIN = 1000,
  U_MAX = 5000000,
  U_SPAN = Math.log(U_MAX / U_MIN);
function pairs(map, fallback) {
  var k = map ? Object.keys(map) : [];
  return k.length
    ? k.map(function (x) {
        return [x, map[x]];
      })
    : fallback;
}
/* read at render time: NotaEngine.LABELS is a live getter in the active language */
function stages() {
  return pairs(
    (E.LABELS || {}).stageChoice,
    ['test', 'lancement', 'production'].map(function (k) {
      return [k, t('stage.' + k)];
    }),
  );
}
function horizons() {
  return pairs(
    (E.LABELS || {}).horizon,
    ['moins-3-mois', '3-6-mois', 'plus-6-mois'].map(function (k) {
      return [k, t('hz.' + k)];
    }),
  );
}
var QUICK = [5000, 50000, 500000, 2000000];
function posOf(u) {
  return Math.max(0, Math.min(1, Math.log(u / U_MIN) / U_SPAN));
}
function unitsAt(p) {
  var v = U_MIN * Math.exp(U_SPAN * p);
  var mag = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.max(U_MIN, Math.min(U_MAX, Math.round(v / mag) * mag));
}
function clampUnits(u) {
  return Math.max(U_MIN, Math.min(U_MAX, Math.round(u || 0)));
}
function unitFormatsFor(d) {
  var f = slotOf(d, 'format');
  var list = safe(function () {
    return E.unitFormats(f);
  }, null);
  if (!list || !list.length)
    list =
      safe(function () {
        return E.unitFormats('pret-a-boire');
      }, []) || [];
  return list;
}
/* "Sachet 30 g" → { one: 'sachet', many: 'sachets', size: '30 g' } */
function unitWords(fmt) {
  var sPlural = /^(fr|en|es)$/.test(lang());
  if (fmt && fmt.noun)
    return {
      one: fmt.noun,
      many: fmt.nounPlural || (sPlural ? fmt.noun + 's' : fmt.noun),
      size: typo(fmt.size || ''),
    };
  var m = /^(\S+)\s+(.*)$/.exec((fmt && fmt.label) || '');
  if (!m && !(fmt && fmt.label))
    return { one: t('unit.one'), many: t('unit.many'), size: '' };
  var one = m ? m[1] : fmt.label;
  if (lang() !== 'de') one = one.toLowerCase();
  return {
    one: one,
    many: !sPlural || /s$/.test(one) ? one : one + 's',
    size: m ? typo(m[2]) : '',
  };
}
function unitsWord(w, n) {
  var u = n != null && n <= 1 ? w.one : w.many;
  return w.size ? t('unit.of', { unit: u, size: w.size }) : u;
}
function unitsPhrase(n, fmt) {
  var w = unitWords(fmt),
    u = n > 1 ? w.many : w.one;
  return w.size
    ? t('unit.phrase', { n: num(n), unit: u, size: w.size })
    : num(n) + NB + u;
}
function ensureProject(d) {
  var formats = unitFormatsFor(d);
  var hints = (d.analysis && d.analysis.hints) || {};
  var p = d.project;
  if (!p) {
    var c = contact();
    p = d.project = {
      companyName: company().name || '',
      company: company().id ? company() : null,
      contact: {
        name: c.name || '',
        role: c.role || '',
        email: c.email || '',
        phone: c.phone || '',
      },
      stage: null,
      stageDeduced: false,
      unitsPerYear: null,
      fromText: false,
      unitFormatId: null,
      horizon: null,
      volumeKnown: false,
      done: false,
    };
  }
  // signals carried by the anchor order's project (NotaEngine.defaultProject) …
  if (d.anchor && !p.fromOrderDone && typeof E.defaultProject === 'function') {
    var dp = safe(function () {
      return E.defaultProject(d.q);
    }, null);
    p.fromOrderDone = true;
    if (dp) {
      if (dp.stage && !p.stageTouched) {
        p.stage = dp.stage;
        p.stageDeduced = true;
      }
      if (dp.unitsPerYear && !dp.volumeUnknown && !p.touchedUnits) {
        p.unitsPerYear = clampUnits(dp.unitsPerYear);
        p.volumeKnown = true;
        p.fromText = true;
        p.fromOrder = dp.fromOrder || true;
      }
      if (dp.unitId) p.unitFormatId = dp.unitId;
    }
  }
  // … and by the sentence
  var stage = slotOf(d, 'stage');
  if (!p.stage && stage && !p.stageTouched) {
    p.stage = stage;
    p.stageDeduced = true;
  }
  if (hints.unitsPerYear && !p.touchedUnits) {
    p.unitsPerYear = clampUnits(hints.unitsPerYear);
    p.fromText = true;
    p.volumeKnown = true;
  }
  if (
    !formats.some(function (f) {
      return f.id === p.unitFormatId;
    })
  ) {
    var guess = hints.unitId
      ? formats.find(function (f) {
          return f.id === hints.unitId;
        })
      : null;
    if (!guess && hints.unitLabel)
      guess = formats.find(function (f) {
        return (
          f.label
            .toLowerCase()
            .indexOf(
              String(hints.unitLabel).toLowerCase().replace(/s$/, ''),
            ) === 0
        );
      });
    p.unitFormatId = (guess || formats[0] || {}).id || null;
  }
  return p;
}
function projectFormat(d) {
  var formats = unitFormatsFor(d),
    p = d.project;
  return (
    formats.find(function (f) {
      return p && f.id === p.unitFormatId;
    }) ||
    formats[0] || { id: 'unite', label: t('unit.label'), grams: 0 }
  );
}
/* Top catalogue match for the current answers: its dosage makes the conversion exact and traceable. */
function leadRef(d) {
  if (!d.rec) d.rec = recommendFor(d);
  var picks = d.rec && d.rec.picks;
  return picks && picks.length && !d.rec.none ? picks[0].ref : null;
}
function estimate(d, ref) {
  var p = d.project;
  if (!p || !p.volumeKnown || !p.unitsPerYear) return null;
  var fmt = projectFormat(d);
  return safe(function () {
    return E.estimateVolume({
      unitsPerYear: p.unitsPerYear,
      unitGrams: fmt.grams,
      format: slotOf(d, 'format'),
      ref: ref || leadRef(d) || undefined,
    });
  }, null);
}
function registryLine(co) {
  if (!co)
    return (
      '<p class="c-registry c-registry--none" data-registry>' +
      ico('building', 'c-ico--18') +
      '<span>' +
      tx('reg.none') +
      '</span></p>'
    );
  var bits = [
    co.activity,
    co.headcountLabel ||
      (co.headcount != null ? t('reg.staff', { n: co.headcount }) : ''),
    co.city,
  ]
    .filter(Boolean)
    .map(typo)
    .join(' · ');
  return (
    '<p class="c-registry" data-registry>' +
    ico('building', 'c-ico--18') +
    '<span>' +
    tx('reg.found', { bits: bits }) +
    '</span></p>'
  );
}
function projDone(p) {
  var c = p.contact || {};
  return {
    company: !!(p.companyName && c.name && (c.email || c.phone)),
    stage: !!p.stage,
    volume: !!(p.volumeKnown && p.unitsPerYear),
  };
}
function cfHTML(id, lbl, icon, value, type) {
  return (
    '<div class="c-cf"><label for="c-pc-' +
    id +
    '">' +
    lbl +
    '</label>' +
    icon +
    '<input class="ui-input" id="c-pc-' +
    id +
    '" type="' +
    (type || 'text') +
    '" data-in="pc" data-field="' +
    id +
    '" value="' +
    esc(value || '') +
    '" autocomplete="off" spellcheck="false"></div>'
  );
}
function projectHTML() {
  var d = draft(),
    p = ensureProject(d),
    c = p.contact || {},
    formats = unitFormatsFor(d),
    fmt = projectFormat(d);
  var w = unitWords(fmt),
    done = projDone(p),
    known = done.volume;
  var ticks = [
    [1000, num(1000)],
    [10000, num(10000)],
    [100000, num(100000)],
    [1000000, unitsShort(1000000)],
    [5000000, unitsShort(5000000)],
  ];
  var pos = posOf(known ? p.unitsPerYear : 10000);
  return (
    '<section class="c-project" data-project>' +
    '<p class="ui-eyebrow">' +
    tx('proj.eyebrow') +
    '</p>' +
    '<h1 tabindex="-1">' +
    tx('proj.h1') +
    '</h1>' +
    '<p class="ui-lead">' +
    tx('proj.lead') +
    '</p>' +
    '<div class="ui-card c-project__card">' +
    // 1 — entreprise & contact (pre-filled from the logged-in account, editable)
    '<div class="c-psec c-psec--company' +
    (done.company ? ' is-done' : '') +
    (done.company && !d.contactEdit ? '' : ' is-edit') +
    '" data-psec="company">' +
    '<div class="c-psec__h"><h3><span class="c-psec__n">1</span>' +
    tx('miss.company') +
    '</h3><span class="c-psec__tag">' +
    tx('proj.prefilled') +
    '</span>' +
    '<button type="button" class="c-linkbtn c-linkbtn--sm c-psec__edit" data-act="proj-contact" aria-expanded="' +
    !!(d.contactEdit || !done.company) +
    '">' +
    ico('pencil', 'c-ico--16') +
    '<span>' +
    tx(d.contactEdit || !done.company ? 'req.finish' : 'common.edit') +
    '</span></button></div>' +
    '<div class="c-idcard" data-idcard>' +
    idcardHTML(p) +
    '</div>' +
    '<div class="c-psec__fields">' +
    '<div class="c-combo" data-combo>' +
    ico('building', 'c-combo__ico') +
    '<input class="ui-input" type="text" data-in="company" data-company value="' +
    esc(p.companyName) +
    '" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="c-co-list" aria-autocomplete="list" aria-label="' +
    tx('proj.coAria') +
    '">' +
    '<ul class="c-combo__list" id="c-co-list" role="listbox" data-colist hidden></ul>' +
    '</div>' +
    registryLine(p.company) +
    '<div class="c-contactf">' +
    cfHTML('name', tx('cf.name'), uiIcon('user', 'person'), c.name) +
    cfHTML('role', tx('cf.role'), ico('team'), c.role) +
    cfHTML('email', tx('cf.email'), uiIcon('mail', 'mail'), c.email, 'email') +
    cfHTML('phone', tx('cf.phone'), uiIcon('phone', 'phone'), c.phone, 'tel') +
    '</div>' +
    '</div>' +
    '</div>' +
    // 2 — stade
    '<div class="c-psec' +
    (done.stage ? ' is-done' : '') +
    '" data-psec="stage">' +
    '<div class="c-psec__h"><h3><span class="c-psec__n">2</span>' +
    tx('proj.where') +
    '</h3>' +
    '<span class="c-psec__tag" data-stage-tag' +
    (p.stageDeduced ? '' : ' hidden') +
    '>' +
    tx(p.fromOrder ? 'proj.fromOrder' : 'proj.fromReq') +
    '</span></div>' +
    '<div class="c-chips" role="group" aria-label="' +
    tx('proj.stageAria') +
    '">' +
    stages()
      .map(function (s) {
        return (
          '<button type="button" class="ui-chip" data-act="stage" data-value="' +
          s[0] +
          '" aria-pressed="' +
          (p.stage === s[0]) +
          '">' +
          T(s[1]) +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    '</div>' +
    // 3 — volume
    '<div class="c-psec' +
    (known ? ' is-done' : '') +
    '" data-psec="volume">' +
    '<div class="c-psec__h"><h3><span class="c-psec__n">3</span>' +
    tx('proj.units') +
    '</h3></div>' +
    '<div class="c-volume__read">' +
    '<input class="c-volume__num ui-num" type="text" inputmode="numeric" data-in="units" data-units value="' +
    (known ? esc(num(p.unitsPerYear)) : '') +
    '" placeholder="' +
    tx('proj.unitsPh') +
    '" aria-label="' +
    tx('proj.unitsAria') +
    '">' +
    '<span class="c-volume__unit" data-unit-words>' +
    esc(unitsWord(w)) +
    '</span>' +
    '<span class="c-volume__src" data-units-src' +
    (p.fromText ? '' : ' hidden') +
    '>' +
    (p.fromOrder
      ? tx('tip.order') +
        (p.fromOrder !== true ? ' ' + esc(no(p.fromOrder)) : '')
      : tx('tip.request')) +
    '</span>' +
    '</div>' +
    '<div class="c-range' +
    (known ? '' : ' is-unset') +
    '" data-rangebox>' +
    '<input type="range" min="0" max="1000" step="1" value="' +
    Math.round(pos * 1000) +
    '" data-in="range" data-range aria-label="' +
    tx('proj.range') +
    '" style="--p:' +
    (known ? (pos * 100).toFixed(1) : 0) +
    '%">' +
    '<div class="c-range__ticks" aria-hidden="true">' +
    ticks
      .map(function (t) {
        return (
          '<span style="left:' +
          (posOf(t[0]) * 100).toFixed(2) +
          '%">' +
          t[1] +
          '</span>'
        );
      })
      .join('') +
    '</div>' +
    '</div>' +
    '<div class="c-chips c-chips--sm c-chips--quick" role="group" aria-label="' +
    tx('proj.quick') +
    '">' +
    QUICK.map(function (qv) {
      return (
        '<button type="button" class="ui-chip" data-act="quick-units" data-value="' +
        qv +
        '" aria-pressed="' +
        (known && p.unitsPerYear === qv) +
        '">' +
        unitsShort(qv) +
        '</button>'
      );
    }).join('') +
    '</div>' +
    '<span class="c-sublabel">' +
    tx('proj.unitFmt') +
    '</span>' +
    '<div class="c-chips c-chips--sm c-chips--fmt" role="group" aria-label="' +
    tx('proj.unitFmt') +
    '">' +
    formats
      .map(function (f) {
        return (
          '<button type="button" class="ui-chip" data-act="unit-format" data-value="' +
          esc(f.id) +
          '" aria-pressed="' +
          (f.id === fmt.id) +
          '">' +
          T(f.label) +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    '<div class="c-readout' +
    (known ? '' : ' is-unset') +
    '" aria-live="polite" data-readout>' +
    '<div class="c-readout__cell"><span class="c-readout__v"><span data-ro-kg>—</span></span><span class="c-readout__k">' +
    tx('proj.kgYear') +
    '</span></div>' +
    '<div class="c-readout__cell"><span class="c-readout__v"><span data-ro-first>—</span></span><span class="c-readout__k">' +
    tx('proj.first') +
    '</span></div>' +
    '<div class="c-readout__foot" data-ro-basis></div>' +
    '</div>' +
    '</div>' +
    // 4 — horizon (optional)
    '<div class="c-psec c-psec--horizon">' +
    '<div class="c-psec__h"><h3>' +
    tx('proj.horizon') +
    '</h3><span class="c-psec__opt">' +
    tx('common.optional') +
    '</span></div>' +
    '<div class="c-chips c-chips--sm" role="group" aria-label="' +
    tx('proj.horizon') +
    '">' +
    horizons()
      .map(function (h) {
        return (
          '<button type="button" class="ui-chip" data-act="horizon" data-value="' +
          h[0] +
          '" aria-pressed="' +
          (p.horizon === h[0]) +
          '">' +
          T(h[1]) +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="c-project__foot">' +
    '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="project-unknown"><span>' +
    tx('proj.unknown') +
    '</span></button>' +
    '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg" data-act="project-done">' +
    tx('proj.done') +
    ico('arrowRight') +
    '</button>' +
    '</div>' +
    '</section>'
  );
}
function idcardHTML(p) {
  var c = p.contact || {},
    co = p.company || {};
  var bits = [c.role, c.email, c.phone]
    .filter(Boolean)
    .map(function (x) {
      return '<span>' + esc(x) + '</span>';
    })
    .join('<i aria-hidden="true">·</i>');
  return (
    '<span class="c-idcard__co">' +
    ico('building') +
    '<span><strong>' +
    esc(p.companyName || co.name || '') +
    '</strong>' +
    (co.activity || co.city
      ? '<small>' +
        esc([co.activity, co.city].filter(Boolean).join(' · ')) +
        '</small>'
      : '') +
    '</span></span>' +
    '<span class="c-idcard__who"><span class="c-idcard__av" aria-hidden="true">' +
    esc(initials(c.name || '')) +
    '</span><span><strong>' +
    esc(c.name || '') +
    '</strong><small>' +
    bits +
    '</small></span></span>'
  );
}
function projectMount(host) {
  if (!clar) return;
  clar.proj = { host: host, kg: null, first: null, active: -1, results: [] };
  paintVolume(false);
}
/* every project change: the sections' check state and the gauge (the project counts in the precision) */
function projectChanged() {
  if (!clar || !clar.proj) return;
  var p = draft().project,
    done = projDone(p),
    host = clar.proj.host;
  ['company', 'stage', 'volume'].forEach(function (k) {
    var s = host.querySelector('[data-psec="' + k + '"]');
    if (s) s.classList.toggle('is-done', !!done[k]);
  });
  paintAnalysis(true, null);
}
function paintVolume(animated) {
  if (!clar || !clar.proj) return;
  var d = draft(),
    p = d.project,
    host = clar.proj.host,
    fmt = projectFormat(d);
  var w = unitWords(fmt);
  var range = host.querySelector('[data-range]');
  if (!range || !p) return;
  var known = !!(p.volumeKnown && p.unitsPerYear);
  var pos = posOf(known ? p.unitsPerYear : 10000);
  range.style.setProperty('--p', known ? (pos * 100).toFixed(1) + '%' : '0%');
  range.setAttribute(
    'aria-valuetext',
    known ? unitsPhrase(p.unitsPerYear, fmt) : t('proj.unset'),
  );
  host.querySelector('[data-rangebox]').classList.toggle('is-unset', !known);
  host.querySelector('[data-readout]').classList.toggle('is-unset', !known);
  host.querySelector('[data-unit-words]').textContent = unitsWord(w);
  host.querySelector('[data-units-src]').hidden = !p.fromText;
  host.querySelectorAll('[data-act="quick-units"]').forEach(function (b) {
    b.setAttribute(
      'aria-pressed',
      String(known && +b.getAttribute('data-value') === p.unitsPerYear),
    );
  });
  host.querySelectorAll('[data-act="unit-format"]').forEach(function (b) {
    b.setAttribute(
      'aria-pressed',
      String(b.getAttribute('data-value') === fmt.id),
    );
  });

  var est = estimate(d);
  var kgEl = host.querySelector('[data-ro-kg]'),
    firstEl = host.querySelector('[data-ro-first]'),
    basis = host.querySelector('[data-ro-basis]');
  if (!est) {
    kgEl.textContent = '—';
    firstEl.textContent = '—';
    basis.textContent = known ? '' : t('proj.basisHint');
    clar.proj.kg = null;
    clar.proj.first = null;
    return;
  }
  var k = est.kgPerYear,
    f = est.suggestedOrderKg;
  var kd = kgDecimals(k),
    fd = kgDecimals(f);
  if (animated && clar.proj.kg != null && lang() === 'fr') {
    Mo.countUp(kgEl, k, {
      from: clar.proj.kg,
      duration: 520,
      decimals: kd,
      prefix: '≈' + NB,
      suffix: NB + 'kg',
    });
    Mo.countUp(firstEl, f, {
      from: clar.proj.first,
      duration: 520,
      decimals: fd,
      suffix: NB + 'kg',
    });
  } else {
    kgEl.textContent = '≈' + NB + kg(k);
    firstEl.textContent = kg(f);
  }
  clar.proj.kg = k;
  clar.proj.first = f;
  var dose = est.dosagePct != null ? pct(est.dosagePct) : '';
  basis.textContent = t('proj.calc', {
    what: dose
      ? t('proj.dose', { units: unitsPhrase(p.unitsPerYear, fmt), pct: dose })
      : unitsPhrase(p.unitsPerYear, fmt),
    basis: typo(est.basis || t('proj.basis')),
  });
}
function setUnits(u, opts) {
  var d = draft(),
    p = d.project;
  if (!clar || !clar.proj || !p) return;
  var wasKnown = !!(p.volumeKnown && p.unitsPerYear);
  p.unitsPerYear = clampUnits(u);
  p.fromText = false;
  p.touchedUnits = true;
  p.volumeKnown = true;
  var host = clar.proj.host;
  if (!opts || !opts.keepInput)
    host.querySelector('[data-units]').value = num(p.unitsPerYear);
  if (!opts || !opts.keepRange)
    host.querySelector('[data-range]').value = Math.round(
      posOf(p.unitsPerYear) * 1000,
    );
  paintVolume(wasKnown);
  projectChanged();
}
/* company autocomplete on the simulated registry */
function companySearch(input) {
  if (!clar || !clar.proj) return;
  var d = draft(),
    p = d.project,
    q = input.value.trim();
  p.companyName = q;
  var all = E.COMPANIES || [];
  var exact = all.find(function (c) {
    return c.name.toLowerCase() === q.toLowerCase();
  });
  p.company = exact || null;
  var res = q
    ? (
        safe(function () {
          return E.searchCompanies(q);
        }, []) || []
      ).slice(0, 5)
    : [];
  clar.proj.results = res;
  clar.proj.active = -1;
  paintCombo(res.length > 0 && !(res.length === 1 && exact));
  swapRegistry(p.company);
  projectChanged();
}
function paintCombo(open) {
  if (!clar || !clar.proj) return;
  var host = clar.proj.host,
    list = host.querySelector('[data-colist]'),
    input = host.querySelector('[data-company]');
  if (!list || !input) return;
  var res = clar.proj.results;
  list.innerHTML = res
    .map(function (c, i) {
      return (
        '<li class="c-combo__opt' +
        (i === clar.proj.active ? ' is-active' : '') +
        '" role="option" id="c-co-' +
        i +
        '" aria-selected="' +
        (i === clar.proj.active) +
        '" data-act="company-pick" data-i="' +
        i +
        '">' +
        '<strong>' +
        esc(c.name) +
        '</strong><span>' +
        esc([c.activity, c.city].filter(Boolean).join(' · ')) +
        '</span></li>'
      );
    })
    .join('');
  list.hidden = !open;
  input.setAttribute('aria-expanded', String(!!open));
  if (clar.proj.active >= 0)
    input.setAttribute('aria-activedescendant', 'c-co-' + clar.proj.active);
  else input.removeAttribute('aria-activedescendant');
}
function pickCompany(c) {
  if (!clar || !clar.proj || !c) return;
  var p = draft().project,
    host = clar.proj.host;
  p.company = c;
  p.companyName = c.name;
  host.querySelector('[data-company]').value = c.name;
  clar.proj.results = [];
  paintCombo(false);
  swapRegistry(c);
  projectChanged();
}
function swapRegistry(co) {
  var old = clar.proj.host.querySelector('[data-registry]');
  if (!old) return;
  var neu = nodeFrom(registryLine(co));
  if (old.textContent === neu.textContent) return;
  neu.classList.add('c-enter');
  old.replaceWith(neu);
}
/* The project as the engine and the store read it + display helpers. */
function projectPayload(d) {
  var p = d.project || {};
  var fmt = projectFormat(d),
    est = estimate(d);
  var known = !!(p.volumeKnown && p.unitsPerYear);
  return {
    stage: p.stage || null,
    stageDeduced: !!p.stageDeduced,
    unitsPerYear: known ? p.unitsPerYear : null,
    unitsDeduced: !!p.fromText,
    volumeUnknown: !known,
    volumeKnown: known,
    unitId: fmt.id,
    unitGrams: fmt.grams,
    unitLabel: unitWords(fmt).many,
    unitSize: unitWords(fmt).size,
    horizon: p.horizon || null,
    company: p.company || (p.companyName ? { name: p.companyName } : null),
    companyId: p.company ? p.company.id : null,
    companyName: p.companyName || '',
    contact: p.contact || contact(),
    kgPerYear: est ? est.kgPerYear : null,
    suggestedOrderKg: est ? est.suggestedOrderKg : null,
    packKg: est ? est.packKg : null,
  };
}
function projectDone(known) {
  var d = draft(),
    p = d.project;
  if (!p) return;
  if (!known) p.volumeKnown = false;
  p.done = true;
  d.rec = null;
  go('analyse');
}

/* ───────────────────────── Step 3 — Propositions ───────────────────────── */
/* product criteria only: the vocabulary note and the project stage live elsewhere */
function criteria(sum) {
  return ((sum && sum.understood) || []).filter(function (u) {
    return (
      u.slot !== 'term' &&
      u.slot !== 'stage' &&
      u.slot !== 'volume' &&
      u.slot !== 'history' &&
      u.kind !== 'synonym' &&
      !PROJECT_SLOTS[u.slot]
    );
  });
}
function criteriaChips(d) {
  var sum = summaryOf(d);
  var cs = criteria(sum),
    withTaste = cs.some(function (u) {
      return u.slot === 'taste';
    });
  return (
    cs
      .map(function (u) {
        var col = colourOfValue(u.slot, u.value);
        return (
          '<span class="ui-chip' +
          chipClass(chipKind(null, u)) +
          '">' +
          (col ? dot(col.color) : '') +
          T(u.label) +
          '</span>' +
          (u.slot === 'taste' ? splitChipHTML(d) : '')
        );
      })
      .join('') + (withTaste ? '' : splitChipHTML(d))
  );
}
function familyLabel(ref) {
  return ref.familyLabel || label('family', ref.family) || ref.family;
}
function listText(a) {
  return (a || [])
    .map(function (x) {
      return typo(x);
    })
    .join(', ');
}
function fmtLabel(f) {
  var l = label('format', f);
  return l && l !== f ? l : STR['fmt.' + f] ? t('fmt.' + f) : f;
}
function formatsText(ref) {
  if (ref.formatLabels) return listText(ref.formatLabels);
  return (ref.formats || []).map(fmtLabel).join(', ');
}
function dosageText(ref, d) {
  var dp = ref.dosagePct || {};
  var keys = Object.keys(dp);
  if (!keys.length) return '';
  var f = d && slotOf(d, 'format');
  if (f && dp[f] != null) return t('dose.of', { pct: pct(dp[f]) });
  return keys
    .map(function (k) {
      return pct(dp[k]) + ' (' + fmtLabel(k).toLowerCase() + ')';
    })
    .join(' · ');
}
function forProjectHTML(d, ref) {
  var est = estimate(d, ref);
  if (!est) return '';
  var w = unitWords(projectFormat(d));
  var perUnit =
    est.eurPerUnit != null
      ? '<span><b>' +
        esc(
          est.eurPerUnit < 0.01
            ? '< ' + cur2.format(0.01)
            : '≈ ' + cur2.format(est.eurPerUnit),
        ) +
        '</b><small>' +
        tx('fp.per', { unit: w.one }) +
        '</small></span>'
      : '';
  return (
    '<div class="c-forproject"><span class="ui-eyebrow">' +
    tx('fp.eyebrow') +
    '</span><div class="c-forproject__row">' +
    perUnit +
    '<span><b>≈' +
    NB +
    esc(kg(est.kgPerYear)) +
    '</b><small>' +
    tx('fp.year') +
    '</small></span>' +
    '<span><b>' +
    esc(perKg(ref.pricePerKg)) +
    '</b><small>' +
    tx('fp.price') +
    '</small></span>' +
    '<span><b>' +
    esc(tn('days', ref.leadDays)) +
    '</b><small>' +
    tx('fp.lead') +
    '</small></span>' +
    '</div></div>'
  );
}
/* Terms that actually appear on this card first. */
function glossaryFor(ref, d) {
  var all = E.GLOSSARY || [],
    f = (d && slotOf(d, 'format')) || (ref.formats || [])[0];
  var wantIds = [
    ref.natural ? 'arome-naturel' : 'arome',
    f === 'pret-a-boire' ? 'pret-a-boire' : 'poudre',
    'conditionnement',
    'dosage',
    'mention',
  ];
  var want = [
    ref.natural ? 'Arôme naturel' : 'Arôme',
    f === 'pret-a-boire' ? 'Prêt à boire' : 'Poudre à mélanger',
    'Conditionnement',
    'Dosage',
    'Mention d’étiquette',
  ];
  var pl = function (x) {
    return String(x).replace(/[’']/g, "'").toLowerCase();
  };
  var out = want
    .map(function (w, i) {
      return all.find(function (g) {
        return (
          (g.id &&
            (g.id === wantIds[i] || pl(g.id).indexOf(wantIds[i]) === 0)) ||
          pl(g.term) === pl(w)
        );
      });
    })
    .filter(Boolean);
  return out.length >= 3 ? out : all.slice(0, 5);
}
function glossaryHTML(i, ref, d) {
  var g = glossaryFor(ref, d);
  if (!g.length) return '';
  return (
    '<div class="c-glossary"><span class="ui-eyebrow">' +
    tx('gl.eyebrow') +
    '</span>' +
    g
      .map(function (gt, j) {
        var id = 'c-gl-' + i + '-' + j;
        return (
          '<div><button type="button" class="c-gloss__btn" data-act="gloss" aria-expanded="false" aria-controls="' +
          id +
          '">' +
          ico('info', 'c-ico--18') +
          '<span>' +
          T(gt.term) +
          '</span></button>' +
          '<div class="c-gloss__def" id="' +
          id +
          '"><p>' +
          T(gt.definition) +
          '</p></div></div>'
        );
      })
      .join('') +
    '</div>'
  );
}
/* comparison vs the anchor order: sensory bars before → after (§D3) */
var ATTR_KEYS = [
  'sucre',
  'fruite',
  'intensite',
  'acidite',
  'fraicheur',
  'gourmand',
];
function attrLabel(k) {
  var s = ((E.LABELS || {}).sensory || {})[k];
  return typeof s === 'string' ? s : STR['attr.' + k] ? t('attr.' + k) : cap(k);
}
function vsHTML(p, anchorRef) {
  if (!anchorRef) return '';
  var r = p.ref,
    f = flavourOfRef(r);
  if (r.id === anchorRef.id) {
    return (
      '<div class="c-vs" data-vs><div class="c-vs__h"><span class="ui-eyebrow">' +
      tx('vs.yours') +
      '</span></div>' +
      '<p class="c-vs__same">' +
      tx('vs.same') +
      '</p></div>'
    );
  }
  var a0 = anchorRef.sensory || {},
    a1 = r.sensory || {},
    rows = [];
  if (p.delta && p.delta.length)
    rows = p.delta.map(function (x) {
      return { attr: x.attr, from: x.from, to: x.to };
    });
  var seen = {};
  rows.forEach(function (x) {
    seen[x.attr] = 1;
  });
  ATTR_KEYS.forEach(function (k) {
    if (seen[k] || a0[k] == null || a1[k] == null || a0[k] === a1[k]) return;
    rows.push({ attr: k, from: a0[k], to: a1[k], extra: true });
  });
  rows = rows.filter(function (x) {
    return x.from != null && x.to != null;
  });
  rows.sort(function (x, y) {
    return (
      (x.extra ? 1 : 0) - (y.extra ? 1 : 0) ||
      Math.abs(y.to - y.from) - Math.abs(x.to - x.from)
    );
  });
  rows = rows.slice(0, 3);
  if (!rows.length) return '';
  /* before → after: muted hatched « before », note colour « after » (QA polish) */
  return (
    '<div class="c-vs' +
    (f.ink === '#0B1215' ? ' is-light' : '') +
    '" data-vs><div class="c-vs__h"><span class="ui-eyebrow">' +
    tx('vs.compare', { name: anchorRef.name }) +
    '</span><span>' +
    tx('vs.of5') +
    '</span></div><div class="c-vs__rows">' +
    rows
      .map(function (x) {
        return (
          '<div class="c-vs__row' +
          (x.to > x.from ? ' is-up' : '') +
          '"><span>' +
          esc(attrLabel(x.attr)) +
          '</span>' +
          '<span class="m-delta c-vs__delta" role="img" style="--note:' +
          esc(f.color) +
          ';--from:' +
          (x.from / 5) * 100 +
          '%;--to:' +
          (x.to / 5) * 100 +
          '%" aria-label="' +
          tx('vs.aria', { attr: attrLabel(x.attr), from: x.from, to: x.to }) +
          '"><i class="m-delta__from"></i><i class="m-delta__to"></i></span>' +
          '<b>' +
          x.from +
          ' → ' +
          x.to +
          '</b></div>'
        );
      })
      .join('') +
    '</div></div>'
  );
}
function accMembersHTML(r) {
  var A = accKit();
  if (!A || !r.members) return '';
  return (
    '<ul class="c-accm" aria-label="' +
    esc(A.t('count', { n: r.members.length })) +
    '">' +
    r.members
      .map(function (m) {
        var sc = A.scent(m.id) || { tags: [] };
        return (
          '<li class="c-accm__row" style="--c:' +
          esc(m.color) +
          ';--w:' +
          m.pct +
          '%">' +
          '<span class="c-accm__t"><strong>' +
          esc(A.scentName(m.id)) +
          '</strong><small>' +
          esc([A.noteLabel(m.note), m.id].join(' · ')) +
          '</small></span>' +
          '<span class="c-accm__pct ui-num">' +
          esc(A.pct(m.pct)) +
          '</span>' +
          '<span class="c-accm__bar" aria-hidden="true"><i></i></span>' +
          '<span class="c-accm__tags">' +
          sc.tags
            .slice(0, 2)
            .map(function (x) {
              return '<span>' + esc(A.tagLabel(x)) + '</span>';
            })
            .join('') +
          '</span>' +
          '</li>'
        );
      })
      .join('') +
    '</ul>'
  );
}
function propCardHTML(d, p, i, anchorRef) {
  var r = p.ref,
    best = i === 0,
    f = flavourOfRef(r);
  if (r.accord) return accCardHTML(d, p, i);
  var rows = [
    [t('fiche.notes'), listText(r.notes)],
    [t('fiche.formats'), formatsText(r)],
    [t('fiche.usages'), listText(r.usageLabels || r.usages)],
    [
      t('fiche.packs'),
      (r.packsKg || [])
        .map(function (k) {
          return kg(k);
        })
        .join(', '),
    ],
    [t('fiche.dosage'), dosageText(r, d)],
    [t('fiche.mention'), typo(r.labelMention || '')],
    [t('fiche.price'), t('money.perKgNet', { price: eur(r.pricePerKg) })],
    [t('fiche.lead'), tn('days.business', r.leadDays)],
  ].filter(function (x) {
    return x[1];
  });
  var isAnchor = anchorRef && r.id === anchorRef.id;
  var cta = isAnchor
    ? '<button type="button" class="ui-btn ui-btn--block ' +
      (best ? 'ui-btn--primary' : 'ui-btn--ghost') +
      '" data-act="reorder-same">' +
      ico('refresh') +
      tx('prop.same') +
      '</button>'
    : '<button type="button" class="ui-btn ui-btn--block ' +
      (best ? 'ui-btn--primary' : 'ui-btn--ghost') +
      '" data-act="ask-sample" data-i="' +
      i +
      '">' +
      ico('flask') +
      tx('prop.sample') +
      '</button>';
  return (
    '<article class="ui-card c-prop' +
    (best ? ' ui-card--selected' : '') +
    '" data-prop="' +
    esc(r.id) +
    '">' +
    '<div class="c-prop__head">' +
    (best
      ? '<span class="ui-pill ui-pill--lime">' +
        ico('spark', 'c-ico--16') +
        T(p.tag || t('prop.best')) +
        '</span>'
      : '<span class="ui-pill ui-pill--soft">' +
        T(p.tag || t('prop.option', { n: i + 1 })) +
        '</span>') +
    '<div class="c-prop__name">' +
    sw(f, 'c-sw--sm') +
    '<h3>' +
    T(sig(r)) +
    '</h3></div>' +
    '<span class="c-prop__compo">' +
    T(compo(r)) +
    '</span>' +
    '<span class="c-prop__ref">' +
    esc(r.id) +
    ' · ' +
    T(familyLabel(r)) +
    '</span>' +
    '</div>' +
    '<p class="c-prop__desc">' +
    T(r.description) +
    '</p>' +
    vsHTML(p, anchorRef) +
    '<div class="c-prop__why"><span class="ui-eyebrow">' +
    tx('prop.why') +
    '</span>' +
    '<ul class="ui-checks">' +
    (p.reasons || [])
      .map(function (x) {
        return '<li>' + T(x) + '</li>';
      })
      .join('') +
    '</ul></div>' +
    forProjectHTML(d, r) +
    '<div class="c-disc">' +
    '<button type="button" class="c-disc__btn" data-act="fiche" aria-expanded="false" aria-controls="c-fiche-' +
    i +
    '">' +
    ico('chevron', 'c-ico--16') +
    '<span>' +
    tx('prop.sheet') +
    '</span></button>' +
    '<div class="c-disc__panel" id="c-fiche-' +
    i +
    '"><div class="c-disc__inner"><div class="c-fiche">' +
    '<dl class="c-kv">' +
    rows
      .map(function (x) {
        return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>';
      })
      .join('') +
    '</dl>' +
    glossaryHTML(i, r, d) +
    '</div></div></div>' +
    '</div>' +
    '<div class="c-sources">' +
    '<div>' +
    ico('doc', 'c-ico--16') +
    '<span>' +
    tx('prop.source', {
      src: p.source || r.source || t('prop.sourceDef', { id: r.id }),
    }) +
    '</span></div>' +
    '<div class="is-ok">' +
    ico('shield', 'c-ico--16') +
    '<span>' +
    tx('prop.trust') +
    '</span></div>' +
    '</div>' +
    cta +
    '</article>'
  );
}
function accCardHTML(d, p, i) {
  var r = p.ref,
    best = i === 0,
    A = accKit();
  var rows = [
    [t('fiche.formats'), formatsText(r)],
    [t('fiche.usages'), listText(r.usageLabels || r.usages)],
    [
      t('fiche.packs'),
      (r.packsKg || [])
        .map(function (k) {
          return kg(k);
        })
        .join(', '),
    ],
    [t('fiche.dosage'), dosageText(r, d)],
    [t('fiche.mention'), typo(r.labelMention || '')],
    [t('fiche.price'), t('money.perKgNet', { price: eur(r.pricePerKg) })],
    [t('fiche.lead'), tn('days.business', r.leadDays)],
  ].filter(function (x) {
    return x[1];
  });
  var grad = r.members.map(function (m) {
    return m.color;
  });
  return (
    '<article class="ui-card c-prop c-prop--acc' +
    (best ? ' ui-card--selected' : '') +
    '" data-prop="' +
    esc(r.id) +
    '" style="--acc:linear-gradient(90deg,' +
    esc(grad.join(',')) +
    ')">' +
    '<div class="c-prop__head">' +
    (best
      ? '<span class="ui-pill ui-pill--lime">' +
        ico('spark', 'c-ico--16') +
        esc(p.tag) +
        '</span>'
      : '<span class="ui-pill ui-pill--soft">' + esc(p.tag) + '</span>') +
    '<div class="c-prop__name"><span class="c-accsw" aria-hidden="true">' +
    grad
      .map(function (c) {
        return '<i style="background:' + esc(c) + '"></i>';
      })
      .join('') +
    '</span><h3>' +
    esc(r.accordName) +
    '</h3></div>' +
    '<span class="c-prop__compo">' +
    esc(A ? A.t('count', { n: r.members.length }) : '') +
    ' · ' +
    T(compo(r)) +
    '</span>' +
    '<span class="c-prop__ref">' +
    esc(r.id) +
    '</span>' +
    '</div>' +
    accMembersHTML(r) +
    '<div class="c-prop__why"><span class="ui-eyebrow">' +
    esc(A ? A.t('why') : t('prop.why')) +
    '</span>' +
    '<ul class="ui-checks">' +
    (p.reasons || [])
      .map(function (x) {
        return '<li>' + esc(x) + '</li>';
      })
      .join('') +
    '</ul></div>' +
    forProjectHTML(d, r) +
    '<div class="c-disc">' +
    '<button type="button" class="c-disc__btn" data-act="fiche" aria-expanded="false" aria-controls="c-fiche-' +
    i +
    '">' +
    ico('chevron', 'c-ico--16') +
    '<span>' +
    tx('prop.sheet') +
    '</span></button>' +
    '<div class="c-disc__panel" id="c-fiche-' +
    i +
    '"><div class="c-disc__inner"><div class="c-fiche">' +
    '<dl class="c-kv">' +
    rows
      .map(function (x) {
        return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>';
      })
      .join('') +
    '</dl>' +
    '</div></div></div>' +
    '</div>' +
    '<div class="c-sources">' +
    '<div>' +
    ico('doc', 'c-ico--16') +
    '<span>' +
    esc(r.source) +
    '</span></div>' +
    '<div class="is-ok">' +
    ico('shield', 'c-ico--16') +
    '<span>' +
    tx('prop.trust') +
    '</span></div>' +
    '</div>' +
    '<button type="button" class="ui-btn ui-btn--block ' +
    (best ? 'ui-btn--primary' : 'ui-btn--ghost') +
    '" data-act="ask-sample" data-i="' +
    i +
    '">' +
    ico('flask') +
    tx('prop.sample') +
    '</button>' +
    '</article>'
  );
}
function anchorBarHTML(d, rec) {
  var o = anchorOrder(d);
  if (!o) return '';
  var ref = itemRef(o) || {},
    mods = (d.anchor && d.anchor.modifiers) || [];
  var bestIsAnchor =
    rec.picks && rec.picks[0] && rec.picks[0].ref.id === o.refId;
  return (
    '<section class="ui-card c-anchorbar" data-reveal data-anchorbar>' +
    sw(flavourOfRef(ref)) +
    '<div class="c-anchorbar__t"><strong>' +
    tx('prop.anchor', {
      no: no(itemNo(o)),
      date: dayLong(createdAt(o)),
      name: itemName(o),
    }) +
    '</strong>' +
    '<span>' +
    esc([kg(o.qtyKg), ref.id, ago(createdAt(o))].filter(Boolean).join(' · ')) +
    '</span>' +
    (mods.length
      ? '<div class="c-anchor__mods">' +
        mods
          .map(function (m) {
            return (
              '<span class="ui-chip c-chip--mod">' +
              esc(modLabel(m)) +
              '</span>'
            );
          })
          .join('') +
        '</div>'
      : '') +
    '</div>' +
    (bestIsAnchor
      ? ''
      : '<button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" data-act="reorder-same">' +
        ico('refresh') +
        tx('prop.same') +
        '</button>') +
    '</section>'
  );
}
function proposalsHTML() {
  var d = draft();
  if (!d.rec) d.rec = recommendFor(d);
  var rec = d.rec,
    picks = rec.picks || [];
  var ao = anchorOrder(d),
    anchorRef = (rec.anchor && rec.anchor.ref) || (ao ? itemRef(ao) : null);
  var relaxed = (rec.relaxed || []).map(function (s) {
    return STR['relax.' + s]
      ? t('relax.' + s)
      : String(((E.LABELS || {}).slot || {})[s] || s).toLowerCase();
  });
  var count =
    rec.accord && accKit()
      ? accKit().t('countAcc', { n: picks.length })
      : tn('prop.count', picks.length || 1);
  return (
    flowbar(3) +
    '<div class="c-prophead">' +
    '<header class="c-head" data-reveal>' +
    '<p class="ui-eyebrow">' +
    esc(count) +
    '</p>' +
    '<h1>' +
    tx('prop.h1') +
    '</h1>' +
    '<p class="ui-lead">' +
    tx('prop.lead') +
    '</p>' +
    '</header>' +
    '<aside class="ui-card c-recapcard" data-reveal aria-label="' +
    tx('prop.criteria') +
    '">' +
    '<div class="c-recapcard__chips">' +
    (criteriaChips(d) ||
      '<span class="ui-muted ui-small">' + tx('prop.noCriteria') + '</span>') +
    '</div>' +
    '<div><button type="button" class="c-linkbtn c-linkbtn--sm" data-act="edit-need">' +
    ico('pencil', 'c-ico--16') +
    '<span>' +
    tx('prop.edit') +
    '</span></button></div>' +
    '</aside>' +
    '</div>' +
    anchorBarHTML(d, rec) +
    (relaxed.length
      ? '<div class="ui-banner c-relaxed" data-reveal>' +
        ico('info') +
        '<div><strong>' +
        tx('prop.relaxT') +
        '</strong> ' +
        esc(tn('prop.relaxB', relaxed.length, { list: relaxed.join(', ') })) +
        '</div></div>'
      : '') +
    '<div class="c-showcase" data-reveal>' +
    '<div class="ui-stage c-showcase__stage" data-tubes aria-hidden="true"></div>' +
    '<div class="c-showcase__cards' +
    (rec.accord && picks.length === 3 ? ' c-showcase__cards--3' : '') +
    '"' +
    (picks.length < 2
      ? ' style="grid-template-columns:minmax(0,560px);justify-content:center"'
      : '') +
    '>' +
    picks
      .map(function (p, i) {
        return propCardHTML(d, p, i, anchorRef);
      })
      .join('') +
    '</div>' +
    '</div>' +
    '<div class="ui-card ui-card--dashed c-altcard" data-reveal>' +
    ico('relay') +
    '<div class="c-altcard__txt"><strong>' +
    tx('prop.noneFits') +
    '</strong><span>' +
    tx('prop.noneFitsB') +
    '</span></div>' +
    '<button type="button" class="ui-btn ui-btn--ghost" data-act="to-expert">' +
    tx('prop.talk') +
    '</button>' +
    '</div>'
  );
}
function proposalsMount(root) {
  var d = draft();
  var el = root.querySelector('[data-tubes]');
  if (el && d.rec) {
    // V5.5 — a chemist fills the proposed vials (WebGL scene); the V4 tubes remain the fallback
    var ch =
      window.NotaChemist3D && !reduced()
        ? safe(function () {
            return window.NotaChemist3D.mount(el, {
              refs: pickRefs(d.rec),
              label: t('tubes.aria'),
              locale: loc(),
            });
          }, null)
        : null;
    if (ch) {
      el.classList.add('has-chemist');
      own(ch);
    } else own(Mo.tubes(el, { refs: pickRefs(d.rec), label: t('tubes.aria') }));
  }
  // V5.6: the proposal cards stay still (no tilt): they carry the CTAs
}
function reorderSame() {
  var d = draft(),
    o = anchorOrder(d);
  if (!o) return;
  openOrderForm(o.refId, null, true, {
    qtyKg: o.qtyKg,
    packKg: o.packKg,
    fromOrder: o.id,
  });
}

export {
  EXAMPLES,
  HIST_EX,
  PROJECT_SLOTS,
  U_MIN,
  analyzeText,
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
  composerHTML,
  composerSubmit,
  criteria,
  criteriaChips,
  dropNote,
  ensureProject,
  estimate,
  flavCard,
  focusSheet,
  gridGroups,
  histPick,
  historyOf,
  horizons,
  idcardHTML,
  markSug,
  missLabel,
  mountComposer,
  needHTML,
  needMount,
  nextQ,
  nudge,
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
  projectFormat,
  projectPayload,
  proposalsHTML,
  proposalsMount,
  recentOrders,
  reorderSame,
  resetHint,
  setComposerText,
  setUnits,
  skipToProject,
  splitChipHTML,
  stages,
  studioClose,
  studioOpen,
  sugCommit,
  summaryOf,
  tasteOf,
  unitsAt,
  unitsPhrase,
  withSplit,
  withSplitPayload,
};
