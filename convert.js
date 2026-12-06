// Tool 01: Tonspur Stereo -> Mono. Bild wird nicht neu kodiert.
import { engine, getExt, baseName } from "./engine.js";
import { audioChain, parseAudioStreams } from "./loudness.js";

export { parseAudioStreams };

// Endung -> Audio-Codec
export const CODECS = {
  mp4: "aac",
  mov: "aac",
  m4v: "aac",
  mkv: "aac",
  webm: "libopus",
};

const FALLBACK_BITRATE = "128k";

export function outputName(name) {
  return `${baseName(name)}_mono.${getExt(name)}`;
}


// Datei einlesen und Tonspuren analysieren. Die Eingabe bleibt im MEMFS liegen.
export async function analyze(file) {
  const inName = "mono_in." + getExt(file.name);
  try {
    await engine.write(inName, file);
    // Ohne Ausgabedatei endet ffmpeg mit Fehlercode, das Log reicht aber.
    await engine.exec(["-hide_banner", "-i", inName]);
    return parseAudioStreams(engine.log);
  } catch (e) {
    engine.reset();
    throw e;
  }
}

// Umwandeln. Setzt analyze() voraus.
// gain: Lautstärke-Anpassung in dB (0 = unverändert)
export async function convert(file, streams, gain = 0) {
  const ext = getExt(file.name);
  const inName = "mono_in." + ext;
  const outName = "mono_out." + ext;
  const bitrate = streams.find((s) => s.kbps)?.kbps;
  const br = bitrate ? `${bitrate}k` : FALLBACK_BITRATE;
  // Pro Tonspur: auf Mono mischen (je 50 %), dann Lautstärke + Limiter
  const filters = streams.flatMap((s, i) => {
    const chain = audioChain({ channels: s.channels, gain });
    return chain ? [`-filter:a:${i}`, chain] : [];
  });
  try {
    const code = await engine.exec([
      "-i", inName,
      // Bild, alle Tonspuren, Untertitel. Datenspuren (Timecode, Handy-Metadaten)
      // werden weggelassen, MP4 kann sie beim Kopieren oft nicht aufnehmen.
      "-map", "0:v?",
      "-map", "0:a",
      "-map", "0:s?",
      "-c:v", "copy",
      "-c:s", "copy",
      "-ac", "1",
      ...filters,
      "-c:a", CODECS[ext],
      "-b:a", br,
      outName,
    ]);
    if (code !== 0) throw new Error("ffmpeg exit " + code);
    const out = await engine.read(outName);
    return new Blob([out], { type: file.type || "video/" + ext });
  } catch (e) {
    const log = engine.log;
    engine.reset();
    engine.log = log;
    throw e;
  } finally {
    await engine.remove(inName, outName);
  }
}

// Eingabe wieder entfernen, ohne umzuwandeln
export async function discard(file) {
  await engine.remove("mono_in." + getExt(file.name));
}
