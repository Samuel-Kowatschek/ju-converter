// Lautstärke: Messung (EBU R128 / LUFS, True Peak) und Filterkette für die Anpassung.
import { engine, getExt } from "./engine.js";

export const GAIN_MIN = -20; // dB
export const GAIN_MAX = 20; // dB
export const TARGET_LUFS = -14; // üblicher Zielwert für Instagram/Social Media
export const LIMIT_DBTP = -1; // Ziel-Decke (True Peak) nach dem Encoding
// Der Limiter arbeitet auf Sample-Peaks. AAC/Opus und Zwischenwerte (True Peak)
// schwingen ca. 1 dB darüber, daher 1 dB Reserve.
const LIMIT_SAMPLE_DB = LIMIT_DBTP - 1;

const sec = (n) => Math.max(0, n).toFixed(3);

// Tonspuren aus dem ffmpeg-Log lesen
export function parseAudioStreams(log) {
  const streams = [];
  for (const line of log.split("\n")) {
    const m = /Stream #\d+:\d+.*?: Audio: (\w+).*/.exec(line);
    if (!m) continue;
    const layout = /\d+ Hz, ([^,]+)/.exec(line);
    const kbps = /(\d+) kb\/s/.exec(line);
    const ch = layout ? layout[1].trim() : "";
    let channels = 2;
    if (/^mono/.test(ch) || /^1 channels?/.test(ch)) channels = 1;
    else if (/^stereo/.test(ch)) channels = 2;
    else {
      const n = /^(\d+)\.(\d)/.exec(ch);
      const c = /^(\d+) channels/.exec(ch);
      if (n) channels = Number(n[1]) + Number(n[2]);
      else if (c) channels = Number(c[1]);
      else channels = 3;
    }
    streams.push({ codec: m[1], channels, kbps: kbps ? Number(kbps[1]) : null });
  }
  return streams;
}

// Auf Mono mischen. Stereo: L und R je 50 % (ffmpeg.wasm würde mit -ac 1 je ~71 % nehmen,
// gleiche Kanäle würden so 3 dB lauter und könnten übersteuern). Andere Layouts: ffmpeg-Standard.
export function downmixFilter(channels) {
  if (channels === 1) return null;
  if (channels === 2) return "pan=mono|c0=0.5*c0+0.5*c1";
  return "aformat=channel_layouts=mono";
}

// Komplette Audiokette: optional erst Mono mischen, dann Lautstärke + Limiter
export function audioChain({ channels = null, gain = 0 } = {}) {
  const parts = [];
  if (channels != null) {
    const d = downmixFilter(channels);
    if (d) parts.push(d);
  }
  const g = gainFilter(gain);
  if (g) parts.push(g);
  return parts.length ? parts.join(",") : null;
}

// Audiofilter für ffmpeg. 0 dB -> null (Ton bleibt unverändert, außer -ac 1 im Mono-Tool).
// Beim Anheben fängt ein Limiter Spitzen ab (Sample-Peak -2 dBFS -> ca. -1 dBTP nach dem Encoding).
export function gainFilter(db) {
  if (!db) return null;
  const parts = [`volume=${db.toFixed(1)}dB`];
  if (db > 0) {
    const limit = Math.pow(10, LIMIT_SAMPLE_DB / 20).toFixed(4);
    parts.push(`alimiter=limit=${limit}:level=0`);
  }
  return parts.join(",");
}

// Werte aus der ebur128-Zusammenfassung lesen
export function parseEbur128(log) {
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const i = /I:\s+(-?[\d.]+|-inf) LUFS/.exec(summary);
  const lra = /LRA:\s+(-?[\d.]+) LU/.exec(summary);
  const peak = /Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(summary);
  if (!i) return null;
  const num = (m) => (m && m[1] !== "-inf" ? Number(m[1]) : -Infinity);
  return { lufs: num(i), lra: lra ? Number(lra[1]) : null, peak: num(peak) };
}

// Misst die erste Tonspur. trim = {start, end} misst nur den Ausschnitt.
// mono = true misst das auf Mono gemischte Signal (wie es das Mono-Tool ausgibt).
// Rückgabe: { lufs, lra, peak } oder null (keine Tonspur).
export async function measure(file, trim = null, { mono = false } = {}) {
  const name = "lu_in." + getExt(file.name);
  try {
    await engine.write(name, file);
    let pre = "";
    if (mono) {
      await engine.exec(["-hide_banner", "-i", name]);
      const s = parseAudioStreams(engine.log)[0];
      if (!s) return null;
      const d = downmixFilter(s.channels);
      if (d) pre = d + ",";
    }
    const cut = trim ? ["-ss", sec(trim.start), "-t", sec(trim.end - trim.start)] : [];
    // framelog=verbose: Einzelwerte nur im Verbose-Log, die Zusammenfassung kommt immer
    // ("quiet" kennt die ffmpeg-Version in ffmpeg.wasm noch nicht)
    const code = await engine.exec([
      "-hide_banner", "-nostats",
      ...cut,
      "-i", name,
      "-map", "0:a:0?",
      "-vn",
      "-af", pre + "ebur128=peak=true:framelog=verbose",
      "-f", "null", "-",
    ]);
    if (!/Stream #\d+:\d+.*?: Audio:/.test(engine.log)) return null; // keine Tonspur
    if (code !== 0) throw new Error("ffmpeg exit " + code);
    return parseEbur128(engine.log);
  } catch (e) {
    const log = engine.log;
    engine.reset();
    engine.log = log;
    throw e;
  } finally {
    await engine.remove(name);
  }
}

// Verstärkung, um auf TARGET_LUFS zu kommen (begrenzt auf den Reglerbereich)
export function gainToTarget(lufs) {
  if (!isFinite(lufs)) return 0;
  const g = Math.round((TARGET_LUFS - lufs) * 2) / 2;
  return Math.max(GAIN_MIN, Math.min(GAIN_MAX, g));
}
