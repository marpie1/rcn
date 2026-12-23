# wiki-plugin-rcnmap

A small RCN map on a Federated Wiki page that draws points **and the ties between them**. Each point is coloured by its kind, each tie by its kind of link, and clicking a point opens that point's page in the lineup beside this one.

FedWiki's own Map plugin draws points only. The full RCN Map is a full-screen tool that lives in a site's assets. This plugin sits between them: the item carries its own subject — a few KB in the RCN Map issue-file shape — and draws it in the page column.

Install on a wiki server:

```
npm install -g wiki-plugin-rcnmap
```

and restart the wiki. The Factory then offers **RCN Map**.

## The item

```json
{
  "type": "rcnmap",
  "text": "Caption on the first line\nthen the points and ties in words",
  "map": {
    "types":     { "worker": {"label": "Worker co-op", "color": "#c0392b"} },
    "linkKinds": { "trade":  {"label": "Trade — supplies goods", "color": "#1a7a4a", "weight": 3.5, "dash": "8 4"} },
    "parcels":   [ {"id": "tyl", "label": "Cooperativa Tierra y Libertad", "wikiTitle": "Cooperativa Tierra y Libertad", "type": "worker", "latLng": [48.8769, -122.4344], "photo": "https://example.site/assets/photo-files/74ec363bbc3b8dbb95b94333.jpg"} ],
    "links":     [ {"from": "tyl", "to": "cfc", "kind": "trade", "label": "Supplies produce"} ],
    "view":      {"lat": 48.8, "lng": -122.4, "zoom": 10}
  }
}
```

- `map` is the RCN Map issue-file format (`types`, `linkKinds`, `parcels`, `links`), so the full RCN Map can draw the same data. `view` is optional; without it the map fits its points.
- A point opens the page named by `wikiTitle`, or by `label` when there is none.
- `text`: the first line is the caption. The rest lists the points and ties in plain words, so FedWiki search finds them and a wiki without this plugin still shows something readable.
- An item with no `map` — a fresh one from the Factory — is drawn from its text: every `lat, lon label` line is a point, as in the native Map plugin. Ties need `map`. Such an item may carry its own `view` (set by ⌖ Open here).
- A point's `photo` is the full address of a picture in the site's assets, `assets/photo-files/<content hash>.jpg`.

Double-click the item to edit its text. Editing the text changes the caption; the points and ties live in `map`, so change them with the buttons below or in the full RCN Map.

## Points: where you are, names, photos (0.5.10)

- **⌖ Where am I?** under the zoom buttons asks the browser for this device's location (the browser asks the person first; https pages and localhost only). The map flies there and draws a pale circle for the device's accuracy. Nothing is saved unless the person presses **+ Add as a point** or **Open here** (the map's opening view); either rounds the spot to 4 decimals, about 11 m, because a saved spot stays in page history and travels with every fork. An empty item draws a map too, so a map can start where someone stands.
- **The name box** starts empty ("Name this spot"; blank means "Here"). **🎤** fills it by speech, using the browser's own speech recognition (Chrome sends the sound to Google, Safari to Apple; Firefox has none, so no button). The keyboard's own dictation works too.
- **📷** takes a photo or chooses one (a phone offers camera or library). The photo is shrunk to 1600 px on its long side and drawn afresh as a JPEG, which drops the camera's hidden data such as the exact place it was taken, then uploaded once to `assets/photo-files`, named by its content. Uploading needs the person signed in to the wiki; if not, nothing is saved and the box says why. Photos show as small pictures under the map (click for full size) and in a point's hover.
- **✎ Change a point**, then a tap on a point, fills the same box with its name and photo: rename it (type or 🎤), add, replace or remove the photo, and **Save**. **Remove this point…** sits apart and asks again; it removes the point's ties and drops it from walks. A text-only map stays text when a point is renamed.
- New names are added to the item's text, so wiki search finds them. Known gap: a rename only updates the text's lines that begin with the exact old name.

## Lineup merging

Like FedWiki's own Map plugin, this one combines maps across the lineup.

- **Every RCN map offers its data** to items to its right, two ways: the native way (class `marker-source`, `markerData()` — so a native Map item with `LINEUP` collects RCN points), and a richer RCN way (class `rcnmap-source`, `rcnMapData()` — points, ties, kinds and link kinds).
- **An RCN map whose text has a `LINEUP` line** collects from every item to its left — earlier pages, and earlier items on its own page: full data from RCN maps, points from native maps. Points merge when they name the same page (`wikiTitle`, else label); ties are remapped onto the merged points, so a tie whose ends come from different pages joins them. Kinds merge by key; two sources giving one key different colours keep both.
- **❄** freezes what is collected into the item (`item.frozen`, saved as an ordinary edit), so it stays when the lineup changes; shift-click ❄ unfreezes. **↻** collects again — the native plugin reads the lineup only when it draws.
- Browser-side only: it sees pages open in this window, to its left.

## Walks

A map can carry walks, written in the RCN Map (🚶 Walk, then ✎ Edit) and copied into the item: `item.map.walks = [{name, steps:[{say, points:[ids], ties:['from>to'], view?:{center:[lat,lng], zoom}, all?, ask?}]}]`. A lit tie lights its two ends.

**Recorded voices** (0.4.2). A step may carry `voices`, people's own recordings of its words, made with ● Record in the RCN Map's walk editor: `{"<name>": {audio, say}}`. The walk plays a step's recording when it has one and the computer voice otherwise; a chooser in the walk bar picks whose, or the computer voice only (kept in `rcnWalkPrefs.speaker`). Recordings travel inside the walks, so Open ↗ and Save to wiki carry them. On Save to wiki the plugin moves each recording into the site's assets, `assets/voice-files/<content hash>.webm`, uploaded once however often the page is saved, and the step keeps only the file's full address, so pages and their history never hold audio and a forked page still plays from the original site. If the upload fails (not signed in), the recording stays inside the walk until the next save that can upload it.

- **▶ Walk** under the map plays it: each step flies the map to what it lights (or to its own `view`), draws the lit ties heavier, names the lit points when there are eight or fewer, fades the rest (points and ties already visited stay half lit) and reads the words aloud, shown as a caption too. An `ask` step stops for the group.
- Space plays or pauses, ← → step, Esc or ■ Stop ends it and puts the map back.
- Same bar, keys and voice settings (localStorage `rcnWalkPrefs` / `rcnWalkVoice`) as the rcngraph and rcntimeline walks, and one walk speaks at a time on the page.
- A `LINEUP` or frozen map plays none: its ids are gathered from other pages, not the ones the walk names.

## Open ↗ — change walks and points, save them back (0.5.12)

**Open ↗** under the map (hover: “Open full size to view and edit”) opens the full RCN Map in its own window with this item's points, ties and walks (passed as `#rcnmap=<base64 JSON>&page=<base64 title>`; nothing is uploaded). A blue banner there says which page the map came from. Write or change walks with 🚶 Walk → ✎ Edit. Change points with **✎ Edit points** in the banner (or E): click a point for its box (name, 🎤, 📷, kind, Save, Move…, and Remove apart, asking twice), drag a point to move it, or **+ Place a point** and click the map. Then **⬆ Save to wiki**: the map posts `{toolType:'rcnmap', action:'saveMap', walks, parcels, links, view}` back to this page. `view` (0.5.18) is the area showing in the full map, `{lat, lng, zoom, bounds}`; it is kept as `map.view`, and this map opens on it. From 0.5.19 `view.basemap` carries the map style showing there; it comes before a reader's own stored choice when the map opens, and the style showing here is handed to the full map on Open ↗.

The page then:

- refuses with `{action:'refused', why}` if its own points or ties changed after it handed them over (a point added from a phone, say), so nothing done on the page is wiped;
- files any photo that arrives as data in its own `assets/photo-files` (refusing, with the reason, if it cannot);
- saves walks, points and ties into `item.map` as one ordinary edit, adds new names to the text, and answers `{action:'saved', points:true}`.

A full map talking to a plugin older than 0.5.12 gets an answer without `points:true` and says that only the walks were saved. An item drawn from its text alone gets a `map` of its own on its first save.

Which copy of the map opens: the working copy on `localhost:8765` from a local wiki; otherwise the site's own `/assets/NDC/rcn_map.html` if it has one; otherwise the live copy on ndcgroup, which has the map's base data beside it. An item's `tool` field overrides all three.

## Status

Version 0.5.12: draws points, ties and a legend; a point opens its page; lineup merging with ties, ❄ freeze, ↻ refresh; walks play; ⌖ Where am I?, names by typing or 🎤, 📷 photos on points, ✎ Change a point; Open ↗ round trip for walks, points and ties. Not yet: editing ties in the full map, and shared layers (`docs/rcn-map-plugin-plan.md`).

Part of the [RCN toolset](https://github.com/marpie1/rcn), MIT.

Marc Pierson and Claude Opus 5.5 · October–November 2026
