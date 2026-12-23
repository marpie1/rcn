# wiki-plugin-vester

A Federated Wiki plugin that puts a Vester sensitivity scoring on a page, read as its role chart: Active, Critical, Passive, Buffering. Click a circle to read it; press and hold to see the links it scores out (amber) and in (teal).

The scoring lives in the item (`item.vester`, the Vester app's own `.vester.json`), so it forks and keeps its history with the page. **Open ↗** (hover: “Open full size to view and edit”) opens the full app (`tools/vester.html`, built by `npm run build:single` in `~/rcn/vester`) with the item's scoring; its **Save to wiki** writes the scoring back. The Partial Scenario is reached only through the app.

On a local wiki the app comes from `http://localhost:8765/tools/vester.html`. On any other site it comes from the site's own `/assets/vester/vester.html` if there is one, otherwise from the shared copy at `https://marc.relocalizecreativity.net/assets/Drag/vester.html`, beside the Graph Tool, so one upload there serves every site. An item can name another copy in a `tool` field.

Tests: `node tests/roles.test.js` checks the plugin's role rule against the app's; `node tests/tool-url.test.js` checks which copy of the app opens.

Marc Pierson and Claude Opus 5.5, October 2026.
