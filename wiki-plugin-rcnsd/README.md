# wiki-plugin-rcnsd

An RCN System Dynamics model on a Federated Wiki page. The item **holds the model**, the Vensim `.mdl` text, the way an RCN Graph item holds its graph, so the page carries it wherever it is forked. The page draws the model as Vensim laid it out, runs it, shows each stock's change and every value at a moment you choose, graphs what you click, and plays the model's walks: step-by-step readings, read aloud if you like, that light the names they talk about, play the run forward and turn knobs.

**Open ↗** (hover: “Open full size to view and edit”) opens the full tool (`tools/rcn-sd.html` in the rcn repository) with this model loaded: knobs for every fixed number, graphs and a table, run settings, and the walk editor. Its **→ Save to wiki item** sends the model, its walks, and the knobs, graphs and run settings back into the item. On a localhost wiki the tool is the working copy on port 8765. Elsewhere it is the shared copy at `https://marc.relocalizecreativity.net/assets/Drag/rcn-sd.html`. An item's `tool` field overrides both.

The drawing, the engine and the Vensim reader are the same files the tool uses (`tools/rcn-mdl.js`, `tools/rcn-sd-engine.js`, `tools/rcn-sd-sketch.js`), pasted into `client/rcnsd.js` by `node build.js`. The page loads math.js 12.4.2 from cdnjs.cloudflare.com on first use to run the equations.

Install on a wiki server:

```
npm install -g wiki-plugin-rcnsd
```

and restart the wiki. The Factory then offers **RCN System Dynamics**.

## The item

```json
{
  "type": "rcnsd",
  "text": "Caption on the first line\nStocks: …\nFlows: …\nWalks: …",
  "mdl": "{UTF-8}\n\"Ave. Time Spent Doing\"=\n\t2\n…the whole Vensim .mdl file…",
  "fileName": "SODOTOv4.mdl",
  "walks": [ { "name": "…", "steps": [ { "say": "…", "names": ["Certified Teachers"], "run": [0, 100] } ] } ],
  "settings": { "overrides": { "Certified Teacher Abandon Rate": 0.05 }, "final": 150, "dt": 1, "method": "euler", "graph": ["Certified Teachers"], "view": 0 }
}
```

- `mdl` is the Vensim file exactly as saved, sketch and all.
- `walks` is the tool's walk format (see the tool's manual, "The walk file").
- `settings` (optional) is how the page shows the model: knob values that differ from the model's own, run length, time step, method, what is graphed, and which view is drawn. The tool writes it on save.
- `text`: the first line is the caption. The rest names the stocks, flows and walks, for search and for a wiki without this plugin. The plugin rewrites it on every save and keeps your caption.
- `tool` (optional): where Edit opens the full tool.

## Writing walks on the page

The page's owner can write and change walks without opening the tool. **+ New walk** starts one. **✎ Edit walk** on an open walk turns the step's words into a box and adds buttons:

- **Light the names on the graph**: the step lights exactly the names graphed now. Click names in the drawing to choose them.
- **Light everything**: an overview step.
- **Keep these graphs**: the step puts these names on the graph.
- **Show this time**, **Play the run up to this time**: set from the slider.
- **A question for the group**: marks a closing question.
- **+ Step after this**, **↑ ↓**, **Delete this step**, the walk's name, and **Delete this walk** (a second click within 4 seconds).

**✓ Done** saves the walk to the page; closing the walk saves too. Steps that turn knobs (`set`, `final`) are written in the full tool; the page keeps them.

## Starting one

Add **RCN System Dynamics** from the Factory, then drop a Vensim `.mdl` file on the empty item. Or press **Open RCN System Dynamics ↗**, open a model there and press **→ Save to wiki item**. Dropping a walks file (`.sdwalks.json`) on an item that holds a model adds its walks. Only the page's owner can drop.

## Signs on the arrows

The + or − near an arrowhead comes from the same rule the Graph Tool uses when it imports a `.mdl` (`RCNMdl.arrowSign` in `tools/rcn-mdl.js`): a sign drawn in Vensim always wins; in files from older RCN tools a red arrow is −; in a drawing with no real equations a dotted arrow is − and a solid one + (since 0.1.5). In a model with real equations dotted lines are ignored. Vensim's U (unknown) shows as ? (since 0.1.7).

Units that Vensim writes as `dmnl` (dimensionless) show as "no unit"; point at the words for what they mean (since 0.1.7).

## Building

```
node build.js            # paste the shared files in; rewrite pages/about-rcnsd-plugin
node build.js --check    # exit 1 if anything is out of date
node ../.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-rcnsd-plugin
```

Run the stamp after a build that rewrote the About page from scratch. A rebuild keeps an existing stamp.

Marc Pierson with Claude Opus 5.5, November 2026. Software under the MIT licence (`LICENSE`).
