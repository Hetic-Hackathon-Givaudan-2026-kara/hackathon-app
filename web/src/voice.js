/* Nota — dictée vocale du composeur (Web Speech, sinon dictée simulée). */

import { Mo, loc, safe, t } from './ui.js';
import {
  caretEnd,
  cmp,
  nudge,
  onComposerInput,
  paintComposer,
} from './views/flow.js';

/* Voice: real Web Speech when the browser grants it, otherwise a clearly labelled simulated dictation, inline. */
function startVoice() {
  if (!cmp) return;
  if (cmp.voice) {
    stopVoice(false);
    return;
  }
  var c = cmp;
  var v = (c.voice = {
    rec: null,
    got: false,
    sim: false,
    timer: 0,
    pulse: 0,
    base: c.ta.value.trim(),
  });
  c.el.classList.add('is-dictating');
  c.mic.classList.add('is-live');
  c.mic.setAttribute('aria-pressed', 'true');
  c.mic.setAttribute('aria-label', t('cmp.micStop'));
  c.dictLabel.textContent = t('cmp.listening');
  c.dictSim.hidden = true;
  if (!c.wave) c.wave = Mo.waveform(c.waveHost, { bars: 18 });
  safe(function () {
    c.wave.start();
  });
  v.pulse = setInterval(function () {
    safe(function () {
      c.wave.pulse(
        v.sim || v.got
          ? 0.35 + Math.random() * 0.65
          : 0.12 + Math.random() * 0.2,
      );
    });
  }, 110);

  // Pas de dictée simulée : si le navigateur ne transcrit rien, on le dit et le client écrit.
  var fallback = function () {
    if (cmp !== c || c.voice !== v || v.got) return;
    if (v.rec)
      safe(function () {
        v.rec.onresult = v.rec.onerror = v.rec.onend = null;
        v.rec.abort();
      });
    stopVoice(false);
    nudge(t('cmp.noVoice'));
  };
  try {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) throw new Error('unavailable');
    var rec = (v.rec = new SR());
    rec.lang = loc();
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = function (ev) {
      var out = '';
      for (var i = 0; i < ev.results.length; i++)
        out += ev.results[i][0].transcript;
      if (!out.trim()) return;
      v.got = true;
      clearTimeout(v.timer);
      c.ta.value = (v.base ? v.base + ' ' : '') + out.trim();
      onComposerInput();
    };
    rec.onerror = function () {
      fallback();
    };
    rec.onend = function () {
      if (v.got) {
        if (cmp === c && c.voice === v) stopVoice(false);
      } else fallback();
    };
    rec.start();
  } catch {
    fallback();
  }
}
function stopVoice(silent) {
  if (!cmp || !cmp.voice) return;
  var c = cmp,
    v = c.voice;
  c.voice = null;
  clearTimeout(v.timer);
  clearInterval(v.pulse);
  if (v.rec)
    safe(function () {
      v.rec.onresult = v.rec.onerror = v.rec.onend = null;
      v.rec.abort();
    });
  if (v.sim && c.typing && c.typing.cancel && !silent)
    safe(function () {
      c.typing.cancel();
    });
  safe(function () {
    if (c.wave) c.wave.stop();
  });
  c.el.classList.remove('is-dictating');
  c.mic.classList.remove('is-live');
  c.mic.setAttribute('aria-pressed', 'false');
  c.mic.setAttribute('aria-label', t('cmp.mic'));
  if (!silent) {
    clearTimeout(c.timer);
    paintComposer(true);
    caretEnd();
  }
}

export { startVoice, stopVoice };
