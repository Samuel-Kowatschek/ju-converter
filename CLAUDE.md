# CLAUDE.md – JU Toolbox

Statische Website (GitHub Pages) mit Video-Tools für JuicyUnderground. Alles läuft lokal im Browser (ffmpeg.wasm, Single-Thread). Kein Server, kein Upload, kein Tracking.

Tools:
- `01.Mono`: Tonspur Stereo -> Mono, Bild unverändert (`-c:v copy`).
- `02.Overlay`: Video hinter ein PNG legen, beide Ebenen verschieb-/skalierbar, Ausschnitt wählbar (15 s, 30 s, frei), Ausgabe MP4 (H.264/AAC, neu kodiert).
- Lautstärke (beide Tools, `volume-ui.js` + `loudness.js`): Regler -20..+20 dB, beim Anheben Limiter (Sample -2 dBFS -> ca. -1 dBTP nach AAC), Messung per `ebur128` (LUFS, True Peak), Knopf "Auf -14 LUFS". Overlay-Vorschau läuft über Web Audio (Verstärkung, Limiter, Live-Pegel).
- Mono-Mix: Stereo explizit per `pan=mono|c0=0.5*c0+0.5*c1` (ffmpeg.wasm mischt mit `-ac 1` je ~71 %, also +3 dB). Kette pro Tonspur: Mix -> Lautstärke -> Limiter.
- ffmpeg.wasm ist eine ältere ffmpeg-Version: z. B. kennt `ebur128` kein `framelog=quiet` (stattdessen `verbose`). Neue Filteroptionen immer im Browser testen, nicht nur mit nativem ffmpeg.
- Abbrechen: `engine.cancel()` beendet ffmpeg per `terminate()`, der nächste Lauf lädt die Engine neu.

- Vanilla JS, ES Modules, kein Build-Step. Alle Texte und `VERSION` in `text.js`, Farben nur als CSS-Variablen.
- Dateien: `index.html`, `style.css`, `app.js` (Rahmen, Tabs, UI Mono), `overlay-ui.js` (UI Overlay), `ui.js` (gemeinsame UI-Helfer), `engine.js` (eine gemeinsame ffmpeg-Instanz, lazy, ein Job gleichzeitig), `convert.js` (Mono-Logik), `overlay.js` (Overlay-Logik/Filtergraph), `loudness.js` (Messung, Audiofilter), `volume-ui.js` (Lautstärke-Block), `vendor/ffmpeg/` (selbst gehostet, `VERSION.txt`), `fonts/` (Bricolage Grotesque, OFL), `assets/` (JU-Logo), `tests/` (Testvideos + `frame.png`).
- Branding: JuicyUnderground Design-System (5 Markenfarben flächig, keine Verläufe/weichen Schatten, Bricolage Grotesque, runde Ecken, Kapitel-Titel wie `01.Mono`).
- Starten: `python3 -m http.server 8000` (file:// geht nicht).
- Prüfen: `node --check` auf JS, Playwright gegen den lokalen Server, `ffprobe` auf dem Ergebnis (Mono: 1 Audiokanal, Video-Codec/Dauer unverändert; Overlay: Maße = Format, Dauer = Video).
- Neues Tool: Tab + Panel in `index.html`, Texte in `text.js`, Logik über `engine.js` (`engine.lock`).
- Workflow: direkt auf `main` arbeiten und pushen (kein Feature-Branch, kein PR). Jeder Push deployt sofort auf GitHub Pages.
- Keine externen Requests (CSP im HTML), keine Speicherung, Dateien nur im Speicher.
- Grenzen: ~1 GB Warnung, 2 GB gesperrt, Overlay-Rendering in WASM ist langsam bei langen Videos.
