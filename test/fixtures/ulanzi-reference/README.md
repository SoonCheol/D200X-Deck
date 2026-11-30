# DeckForge Reference Probe 0.1.0

Independent plugin, not a Ulanzi-certified release and not built into DeckForge II.
The existing vendored official Node SDK is copied without modifications (Apache-2.0).
Reference: https://github.com/UlanziTechnology/plugin-common-node and https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK/tree/main/UlanziDeckSimulator/server/clients.js.
The probe uses only official add/run/setactive/clear and setStateIcon calls.
No application control, USB access, installer, or DeckForge-specific API.

Build from repository root:
```
node test/fixtures/ulanzi-reference/stage.cjs <fresh-output-directory>
node test/fixtures/ulanzi-reference/test.cjs <output-directory>/com.deckforge.reference.probe.ulanziPlugin
```

The test uses an independent mock WebSocket host, not the actual official simulator.
After automatic tests, import the same staged plugin into the official simulator and Studio,
then compare with DeckForge II when the common external host is implemented.
A real D200X is needed for physical verification. No per-plugin host branches.
