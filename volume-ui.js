// Lautstärke-Block (Regler, Messen, Auf -14 LUFS) für beide Tools.
// IDs mit Präfix, z. B. "mono-gain", "ov-measure".
import { TEXT } from "./text.js";
import { $ } from "./ui.js";
import { engine, BusyError } from "./engine.js";
import { measure, gainToTarget, GAIN_MIN, GAIN_MAX, TARGET_LUFS, LIMIT_DBTP } from "./loudness.js";

const T = () => TEXT.volume;

// -20.8 -> "-20,8"
export function fmtDb(n, sign = false) {
  if (!isFinite(n)) return "-∞";
  const s = n.toFixed(1).replace(".", ",");
  return sign && n > 0 ? "+" + s : s;
}

// opts: { getFile(), getTrim() -> {start,end}|null, onGain(db), mono: Messung als Mono-Mix }
export function createVolume(prefix, opts) {
  const el = {
    legend: $(`${prefix}-vol-legend`),
    gainLabel: $(`${prefix}-gain-label`),
    gain: $(`${prefix}-gain`),
    gainOut: $(`${prefix}-gain-out`),
    reset: $(`${prefix}-gain-reset`),
    measure: $(`${prefix}-measure`),
    auto: $(`${prefix}-gain-auto`),
    loud: $(`${prefix}-loud`),
    before: $(`${prefix}-loud-before`),
    after: $(`${prefix}-loud-after`),
    note: $(`${prefix}-loud-note`),
  };
  el.legend.textContent = T().legend;
  el.gainLabel.textContent = T().gain;
  el.reset.textContent = T().reset;
  el.measure.textContent = T().measure;
  el.auto.textContent = T().auto(TARGET_LUFS);
  el.gain.min = String(GAIN_MIN);
  el.gain.max = String(GAIN_MAX);

  let gain = 0;
  let measured = null; // { lufs, lra, peak }
  let stale = false;
  let measuring = false;

  function cell(target, title, lufs, peak, extra = "") {
    target.replaceChildren();
    const t = document.createElement("span");
    t.textContent = title;
    const v = document.createElement("b");
    v.textContent = `${fmtDb(lufs)} LUFS`;
    const p = document.createElement("small");
    p.textContent = `${T().peak} ${fmtDb(peak)} dBTP${extra}`;
    target.append(t, v, p);
  }

  function render() {
    el.gain.value = String(gain);
    el.gainOut.textContent = `${fmtDb(gain, true)} dB`;
    el.auto.disabled = !measured || measuring;
    el.measure.disabled = measuring;
    el.loud.hidden = !measured;
    if (measured) {
      cell(el.before, opts.mono ? T().beforeMono : T().before, measured.lufs, measured.peak);
      const peakRaw = measured.peak + gain;
      const limited = gain > 0 && peakRaw > LIMIT_DBTP;
      cell(el.after, T().after, measured.lufs + gain, limited ? LIMIT_DBTP : peakRaw, limited ? " · " + T().limited : "");
      el.after.classList.toggle("hot", measured.lufs + gain > -9);
    }
    if (!measuring) {
      el.note.textContent = stale ? T().stale : measured ? T().hint : gain > 0 ? T().limiterNote : "";
    }
  }

  function setGain(db) {
    gain = Math.max(GAIN_MIN, Math.min(GAIN_MAX, Math.round(db * 2) / 2));
    opts.onGain?.(gain);
    render();
  }

  el.gain.addEventListener("input", () => setGain(Number(el.gain.value)));
  el.reset.addEventListener("click", () => setGain(0));
  el.auto.addEventListener("click", () => { if (measured) setGain(gainToTarget(measured.lufs)); });

  el.measure.addEventListener("click", async () => {
    const file = opts.getFile();
    if (!file || measuring) return;
    measuring = true;
    render();
    try {
      el.note.textContent = engine.ff ? T().measuring : TEXT.loadingEngine;
      const res = await engine.lock(async () => {
        await engine.load();
        el.note.textContent = T().measuring;
        return measure(file, opts.getTrim?.() || null, { mono: !!opts.mono });
      });
      if (!res || !isFinite(res.lufs)) {
        measured = null;
        stale = false;
        measuring = false;
        render();
        el.note.textContent = res ? T().silent : T().noAudio;
        return;
      }
      measured = res;
      stale = false;
    } catch (e) {
      measuring = false;
      render();
      el.note.textContent = e instanceof BusyError ? TEXT.busyOther : T().measureError;
      return;
    }
    measuring = false;
    render();
  });

  render();

  return {
    get gain() { return gain; },
    // Neue Datei: Messung verwerfen, Regler auf 0 dB
    reset() { measured = null; stale = false; setGain(0); },
    // Ausschnitt geändert: Messung als veraltet markieren
    invalidate() { if (measured) { stale = true; render(); } },
  };
}
