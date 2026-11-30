# DeckForge II — Ulanzi host phase 01
Independent production-candidate Node host module. No editor integration, installer, USB, renderer or system execution bridge yet. Not a new SDK. Reference fixture and vendor SDK unchanged.
- Read-only manifest discovery; explicit trust before launch. JS/CJS/MJS Node entry only; other types not supported in this phase.
- Per-plugin ephemeral IPv4 loopback WebSocket port; expected main UUID only, reject browser Origin and additional clients. This is not strong authentication against other local processes.
- Launch original entry with address/port/language argv and original cwd; stop/restart direct child. Process-tree supervision, native executables and packaged Electron runtime require separate validation.
- Full UUID/key/actionid context identity, add/paramfromapp/setactive/clear, separate physical event forwarding, no synthetic click or delayed down. Route official state and display payloads; no rendering or file resolution in this phase. Unimplemented commands are reported, not silently acknowledged or executed. Settings are not persisted here.
- References inspected: UlanziTechnology/UlanziDeckPlugin-SDK UlanziDeckSimulator/server/clients.js; UlanziTechnology/plugin-common-node libs/ulanziApi.js; edufalcao/ulanzi-deck-open app/lib/plugin-host.js, plugins.js, plugin-protocol.js and MIT LICENSE. Independent implementation, no copied source blocks; future direct reuse preserves license.
- Test: stage unchanged Probe 0.1.4 using existing stage script, run host.test.cjs with staged folder. Actual child/SDK/WebSocket, not official simulator, physical device or editor integration. Node test does not establish packaged Electron support.

## Phase 02 — managed folder imports and catalog
- Explicit folder import into `userData/UlanziPlugins`, byte-copy SHA-256 verification, no original writes or npm install. Preserve source folder name; reject duplicate UUID/folder, links and nonordinary entries. Unsupported runtimes listed, not launched.
- Trust is an explicit installed-plugin decision, stored separately in II userData. Import/reimport is untrusted by default. Revocation stops the process. Remove stops the process and moves the folder to a unique `UlanziPluginRemoved` backup, not permanent deletion. Existing original and profiles are untouched.
- Catalog preserves manifest metadata, controller/device allow/exclude filters, state/icon/PI references and minimum Studio version for display (not compared with II version). Windows OS list checked; minimum Windows version not checked in this unit.
- Folder import only in this unit. ZIP/store package extraction, upgrade/restore UI, actual editor action panel, localization mapping and installation hooks still pending. No automatic launches. Trust is not sandboxing.
