# wiki-plugin-rcntimeline

A small RCN timeline on a Federated Wiki page: intervals as bars with their fuzzy edges, the links between them, and a date axis. Hover a bar for its dates, source, confidence and note; click it to open its page in the lineup.

The full RCN Timeline (`tools/rcn-timeline.html` in the rcn repository) solves and edits. This plugin draws what the item holds — dates as stored, no solving — and its **Open ↗** button (hover: “Open full size to view and edit”) opens the item's timeline in the full tool, in its own tab. On a localhost wiki that is the working copy on port 8765; elsewhere the site's own `/assets/rcn-timeline/rcn-timeline.html` if it has one, otherwise the shared copy at `https://marc.relocalizecreativity.net/assets/Drag/rcn-timeline.html`, beside the Graph Tool, so one upload serves every site; an item's `tool` field overrides all of them. A second Open reuses the same tab. Edits made there do not come back to the page yet.

Install on a wiki server:

```
npm install -g wiki-plugin-rcntimeline
```

and restart the wiki. The Factory then offers **RCN Timeline**.

## The item

```json
{
  "type": "rcntimeline",
  "text": "Caption on the first line\nthen the intervals and links in words",
  "timeline": {
    "intervals": [
      {"id": "a1_pre", "label": "A-1 Builders (conventional firm)", "start": "Jul 1 1955", "end": "Jul 1 2017", "startFuzz": 0.5, "color": "#94a3b8", "row": 9, "page": "A1DesignBuild"},
      {"id": "a1", "label": "A1DesignBuild — worker co-op", "start": "Jul 1 2017", "end": "Sep 28 2026", "color": "#c0392b", "row": 9, "page": "A1DesignBuild"}
    ],
    "links": [ {"from": "a1_pre", "to": "a1", "rel": "meets", "who": "a1designbuild.coop"} ]
  }
}
```

- `timeline` is the RCN Timeline's own export format, so a timeline saved from the tool drops straight in. Fields the plugin does not use (`coops`, say) are left alone.
- `page` names the wiki page a bar opens. Clicking a bar without one opens a card under the drawing: its label, dates, source, note (addresses in it become links) and `sources`.
- `sources` (optional): `[{"label": "Wikipedia: Oak Flat (Arizona)", "url": "https://…"}]`, the pages a bar was read from. They show as links on the bar's card, and in the tool's panel.
- `props` (optional): `{"Funder": "County health fund", "Report": "https://…"}`, name and value pairs set under Properties in the tool. They show in the bar's hover text and on its card; a value that is a web address is a link.
- An item with no intervals shows **Open in RCN Timeline ↗**, so a new item can be drawn in the tool and saved back.
- `bands`, `band` and `sort` (optional): a timeline that names its story bands gets a **Rows: By band · By time** switch under the drawing. By band, each band's bars sit under its name; by time, one bar per row, earliest at the top. The file's `sort` is the default; the reader's choice is not saved.
- `rel` may be one relation (`meets`) or a list (`["before", "meets"]`, "one of"), drawn dashed. Lists are not built in the tool yet; the plugin accepts them so it will not break when they are.
- `text`: the first line is the caption; the rest lists the intervals and links in words, for search and for a wiki without this plugin.
- An item with no `timeline` — a fresh one from the Factory — is drawn from its text in the tool's own sentence form: `Label = Jan 2020 .. Jun 2021`, or `Label = 1970 .. 2026`.

## Status

Version 0.2: draws intervals, fuzz, links and an axis; bars open their pages; Open in RCN Timeline opens the item in the full tool, and the tool's **↩ Save to wiki** (shown only when a wiki opened it) saves the edited timeline back into the item — the item opened last — as an ordinary FedWiki edit.

## Lineup merging

- Every timeline offers its intervals and links to items to its right (class `rcntimeline-source`, `timelineData()`).
- A timeline whose text has a `LINEUP` line collects from every timeline to its left and draws them together. Intervals merge by id (the first copy wins); each source's lanes stay together, so a firm and the co-op it became stay on one row; links merge on from + to + relation.
- **❄** freezes the collection into the item (`item.frozen`); shift-click unfreezes. **↻** collects again.

Part of the [RCN toolset](https://github.com/marpie1/rcn), MIT.

Marc Pierson and Claude Opus 5.5 · September 2026

**Walks** (0.3.0). A timeline made in the full tool can carry `walks`: readings that play one step at a time. **▶ Walk** under the timeline redraws each step's years, fades the other bars, rings the step's bars, and moves one pointer from bar to bar as the words reach each one: a ▼ over the bar, a line up to the axis and the bar's dates there (0.3.5; the pointer glides and the ring pulses, unless the reader has asked for reduced motion), and reads the words aloud with a caption; Space, ← →, Esc. Open in RCN Timeline and Save to wiki carry the walks both ways.

**Recorded voices** (0.3.1). A step may carry `voices`, people's own recordings of its words, made with ● Record in the timeline's walk editor: `{"<name>": {audio, say}}`. The walk plays a step's recording when it has one and the computer voice otherwise; a chooser in the walk bar picks whose, or the computer voice only (kept in `rcnWalkPrefs.speaker`). On Save to wiki the plugin moves each recording into the site's assets, `assets/voice-files/<content hash>.webm`, uploaded once however often the page is saved, and the step keeps only the file's full address, so pages and their history never hold audio and a forked page still plays from the original site. If the upload fails (not signed in), the recording stays inside the walk until the next save that can upload it.
