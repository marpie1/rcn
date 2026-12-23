# wiki-plugin-rcnspc

An RCN process behavior chart on a Federated Wiki page: an XmR, p, u or run chart, with change points that say what changed and when.

The item holds the chart's session, the same thing the full tool's **Save session as JSON** writes (format `rcn-spc/1`): the data, the chart settings, the flags and the change points with their notes. The page draws the chart, its numbers and its verdicts, and folds the tables of signals and phases under the chart. **✎ Edit in the tool** opens `rcn-spc.html` with the session; its **→ Save to wiki item** writes it back into the item.

To start one, add an RCN Process Behavior Chart from the Factory and drop a CSV (first row the column names, one row per period, in time order) or a saved `.spc.json` session on it. Only the wiki's owner can drop.

## Item

```json
{ "type": "rcnspc", "id": "…", "text": "caption\nwhat is charted\nwhat changed",
  "session": { "format": "rcn-spc/1", "data": { "cols": [], "rows": [] }, "note": null,
               "settings": {}, "flags": {}, "changePoints": [ { "row": 19, "note": "…", "url": "" } ] } }
```

`text` is rebuilt on every save: the first line is the caption (keep it as you like), the rest is for search.

## Building

The arithmetic and drawing are `tools/rcn-spc-core.js` in the rcn repo, the same file the tool pastes in, and the chart styles are copied out of `tools/rcn-spc.html`. After editing either: `node tools/paste-spc-core.js` (in the rcn repo), then `node build.js` here. `node build.js --check` says whether anything is out of date.

The tool opens from `localhost:8765/tools/rcn-spc.html` on a local wiki and from NDC Assets everywhere else.

Marc Pierson with Claude Opus 5.5, December 2026. MIT licence.
