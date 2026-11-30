# DeckForge Reference Probe 0.1.4

Independent plugin, not Ulanzi-certified and not built into DeckForge II. Existing vendored Node SDK unchanged. No direct device access, installer, or DeckForge-specific API. Explicit test actions can send OS media keys, launch Calculator, send Ctrl+A and open a browser.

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
 
Studio trial 0.1.2: user confirmed all 12 checks (clock, timer, inspector, saved settings after restart, down/up/short/long). Windows CI #3 passed.
New actions (retain 01–14):
- 15 Dial: assign to a physical encoder, not keypad. R/L count +1/-1 per event, DOWN/UP, HR/HL held rotation; feedback icon alternates on each recognized event. D200X encoder display capability must be tested; not inferred from mock.
- 16/17/18: Windows volume up/down/mute via ordinary Node child-process and Windows media virtual keys (not a proprietary SDK). Compare Windows volume indicator. OK means process returned successfully, not verified volume change.
- 19: launch Calculator. OK means process spawned, not verified UI.
- 20: GET a private ephemeral loopback HTTP endpoint in the plugin; verify WAIT then OK. No external internet dependency; remote HTTP untested.
- 21/22: mount both, 21 increments host-stored global count, 22 requests saved count. Both should agree after response; restart Studio and verify persistence.
- 23: press twice, change page and return, check P 2 and press again. If host clears rather than deactivates, counter resets by design; report event behavior instead of claiming persistence.
- 24: focus a disposable Notepad document before pressing; Ctrl+A via official SDK. SENT means request sent.
- 25: open example.com via official SDK. SENT means request sent.
CI uses a mock host, actual loopback HTTP and mocked OS process dispatch; no volume/launch/hotkey changes on CI. Official simulator and real rendering separate.
 
Studio trial 0.1.3: 17/18 checks passed. Dial down appeared only briefly at release, immediately followed by UP; while held the display remained UP. Rotation, held rotation, release, encoder display and every other check passed. Cause unknown. Windows CI #4 passed.
0.1.4 retains all 25 actions and the original 15 feedback behavior. Dial trace appends JSONL to the Node OS temp directory (normally %TEMP% on Windows), filename DeckForge-Reference-Probe-dial.jsonl. Each session has unique ID; raw WebSocket receive, SDK callback, feedback request, elapsed down/up and held rotations recorded. No claim that feedback request means physical display; no USB timing capture. Test short click, 3s and 5s holds without rotation, then held rotations; observe editor and device while held and report. Close Studio before copying log; optional prior log rename while closed. CI mock tests distinguish 850ms hold from immediately consecutive messages. Logging adds small overhead. 
Official V3.1 setTitle requires Studio 3.3.0+; legacy test actions remain available, manifest minimum unchanged to permit legacy comparisons. Report Studio version, editor and device results separately. Do not assume title failure is caused by version.
References: https://github.com/UlanziTechnology/plugin-common-node and https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK

Build from repository root:
```
node test/fixtures/ulanzi-reference/stage.cjs <fresh-output-directory>
node test/fixtures/ulanzi-reference/test.cjs <output-directory>/com.deckforge.reference.probe.ulanziPlugin
```
Automatic tests validate SDK WebSocket messages against an independent mock, not official simulator or rendering. Compare identical package in official simulator, Studio and later II when common host exists.
