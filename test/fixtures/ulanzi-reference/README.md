# DeckForge Reference Probe 0.1.2

Independent plugin, not Ulanzi-certified and not built into DeckForge II. Existing vendored Node SDK unchanged. No device access, application control, installer, or DeckForge-specific API.

Studio trial of 0.1.0: installed, mounted and alternated blue/green on each press; numbers did not display, including a newly mounted second button. Instance isolation is not yet confirmed. Body 0.3.16: user confirmed Qt dialog/unlock, continuous marquee speed/spacing, HA GIF. Long-term USB stability pending.

Install: exit Studio and DeckForge II; replace only the existing probe directory with the newly staged com.deckforge.reference.probe.ulanziPlugin directory (do not nest directories), restart Studio. Preserve profiles. Remove any manually entered title for display comparisons. Test separately and concurrently; compare on D200X.
- Reference Counter: original legacy state+text, preserved.
- 02 Counter: title-only 0,1,2 via setTitle.
- 03/04 PNG: same alternating blue/green raster image, path versus Base64.
- 05 Title: Korean / English / digits on successive presses.
- 06/07 GIF: same 12-frame 100 ms loop, path versus Base64; press to start/stop.
- 08 Marquee: 48-frame 100 ms looping pixel-text GIF (96px test asset), press to start/stop. Not a native title marquee or a hardware performance guarantee.

Studio trial 0.1.1: actions 02–08, simultaneous GIF and independent counters passed. Action 01 checklist contradicted narrative (same as 0.1.0); unresolved. Animation usable, not perfectly smooth. Windows CI #2 passed.
New actions (retain 01–08):
- 09 Clock: local HH:MM:SS, press to freeze/resume.
- 10 Timer: 10 seconds; press start, press while running to pause, press while paused or ended to reset; press again to start. Inactive timer continues by wall clock but sends no updates.
- 11 Settings: choose action, enter label in its inspector and press Save. Confirm button title, reopen inspector, restart Studio and verify saved title. Press physical key to request saved settings. Test two instances with distinct labels.
- 12 Key Down: counts only press events.
- 13 Key Up: counts only release events.
- 14 Long Press: HOLD while pressed, SHORT on release before 700ms, LONG on release at/after 700ms.
Official HTML SDK (unmodified) from https://github.com/UlanziTechnology/plugin-common-html/tree/0aeb6a26b43cd45b8a5426689ca6e59c1a36b43d, Apache-2.0 license included. Inspector structure based on official Analog Clock; settings messages compared with simulator clients.js. Mock tests do not establish actual inspector rendering or persistence.
 
Official V3.1 setTitle requires Studio 3.3.0+; legacy test actions remain available, manifest minimum unchanged to permit legacy comparisons. Report Studio version, editor and device results separately. Do not assume title failure is caused by version.
References: https://github.com/UlanziTechnology/plugin-common-node and https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK

Build from repository root:
```
node test/fixtures/ulanzi-reference/stage.cjs <fresh-output-directory>
node test/fixtures/ulanzi-reference/test.cjs <output-directory>/com.deckforge.reference.probe.ulanziPlugin
```
Automatic tests validate SDK WebSocket messages against an independent mock, not official simulator or rendering. Compare identical package in official simulator, Studio and later II when common host exists.
