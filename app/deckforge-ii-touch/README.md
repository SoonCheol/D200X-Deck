# DeckForge II Touch
Independent Windows execution frontend for the existing DeckForge II local WebSocket API v1. Version 0.1.8 Beta. Separate process, app ID, userData, installer, release tag and workflow. Requires a running API-enabled DeckForge II (0.3.103 or later compatible version). Connects only to authenticated loopback discovery. Never starts, stops, updates, installs, edits or reads profiles of the host. No USB control or action engine. No settings UI. Tray opens the frameless 5×3 key display; close exits only Touch, minimize uses the normal taskbar window state. The existing editor supplies all visual nodes and action execution. Independent build number is the GitHub workflow run number. Windows touch focus, gestures, external plugin and physical-device coexistence require real testing.

0.1.1: prevent duplicate shutdown callbacks and stale Tray access; real quit regression self-test. Touch-only window chrome refinement and tray always-on-top checkbox (default off, persisted in Touch userData). No changes to host or API.

0.1.2: taskbar-visible nonactivating Windows style (APPWINDOW + NOACTIVATE), true minimize/restore, compact footer with a gray/purple pin synchronized with the tray and persisted preference. Installer includes a build-time compiled helper for Touch window style only. Shell hover preview, taskbar click and real touch hotkey focus require user Windows testing. No host/API changes.

0.1.3: fix native helper timeout by asynchronous invocation; dark purple draggable title bar with app name/version/pin/minimize/close; centered footer navigation; default key shell #484851, top-level legacy default #08090c mapped to #484851 only in Touch. Existing API v1 cannot distinguish a custom color identical to the legacy default; baked image backgrounds remain unchanged. No host/API/USB changes.

0.1.4: independent Touch updater checks at launch and every six hours, downloads newer verified Touch prerelease automatically, offers explicit install/restart in tray. Exact Touch tag and asset name, HTTPS redirect allowlist, size and SHA-256 checked before download publication and again before launch; never launches host installers. No automatic forced restart. Existing UI and main/API unchanged.

0.1.5: 3 CSS pixel muted purple-gray outer window frame, painted above the titlebar and body without changing key dimensions, window geometry, or pointer/drag handling. Packaged layout test checks thickness, color, and noninterception. No host/API changes.

0.1.6: compact dark purple-gray titlebar, app icon/name/version, pin/minimize/maximize-or-restore/close, retained 3px outer frame with rounded normal-state corners. Native draggable titlebar and maximize/restore; grid uniformly fits the available window, host visual updates cannot restore maximized window. Independent Touch only. Packaged self-test covers native window state, existing taskbar/nonactivation, control order, grid fit and frame updates; actual Windows user drag/double-click and touch still require testing.

0.1.8: match the editor's key-content flex layout and remove padding/gap for the editor's pre-rendered key bitmap. Touch-only presentation change; no host, API, profile or action-engine changes. Visual parity still requires packaged Windows comparison.

0.1.17: restore the standard Touch pointer down/up/cancel command flow for wide slot 13. The host frontend bridge now tracks the Touch-owned wide press and forwards its matching release; normal wide-button release does not use cancel-all.

0.1.18: register Touch for Windows login by default on first run of this version, verify the actual isolated Run entry and retain later user/Windows opt-out. Show and raise the nonactivating Touch window before host discovery; preserve taskbar, minimize and always-on-top behavior. No host/API changes. Windows login and desktop visibility still require user verification.
