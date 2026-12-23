# wiki-plugin-rcnabm

An RCN agent-based model (ABM) on a Federated Wiki page. In an agent-based model, many invented people each follow a few rules, year by year, and the group watches what happens to the whole place. The first model is the **Housing ABM**: three invented neighbourhoods, about 600 households, and a land trust, sell and stay, and co-op homes as the rules a group could choose.

The item **holds the rules, not the results**. Every random draw in the model comes from the town number and the run number, so the same rules give the same invented people and the same years on every wiki, every time. Fork a page, change one rule, and you have a new rehearsal with the same people and the same luck, ready to compare with the first.

On the page:

- the changed rules, said as sentences, and anything else set differently from the tool's starting values;
- two copies of the same town, one under today's rules and one with the changed rules, with **▶ Play** and a slider through the years;
- a chart of one thing watched at a time (households from year 0 still here, outside landlords, low-income households, neighbour ties, homes off the market), one small panel per neighbourhood;
- **⟳ Run 50 times**: both towns 50 times with different luck, the spread shaded, and a table saying for each thing watched and each neighbourhood whether the difference is clear, leaning, or within the noise. Each changed-rule run is compared with its twin that had the same luck. It runs only when pressed and takes a second or two.

**Open ↗** (hover: “Open full size to view and edit”) opens the full tool (`tools/housing-abm.html` in the rcn repository) with these rules. Every rule and guess can be changed there. You can point at a house to meet who lives in it, cut an arrow to test it, and show the run on the loop drawing or save it as slides. Its **→ Save to wiki item** sends the rules back into the item. On a localhost wiki the tool is the working copy on port 8765. Elsewhere it is the shared copy at `https://marc.relocalizecreativity.net/assets/Drag/housing-abm.html`. An item's `tool` field overrides both.

The model is the same code the tool runs: the block between `// MODEL-START` and `// MODEL-END` in `tools/housing-abm.html`, pasted into `client/rcnabm.js` by `node build.js`. No network is needed to run it.

Install on a wiki server:

```
npm install -g wiki-plugin-rcnabm
```

and restart the wiki. The Factory then offers **RCN Agent-Based Model**.

## The item

```json
{
  "type": "rcnabm",
  "model": "housing",
  "settings": { "sellStay": true, "coopTrust": true, "tenantFirst": true },
  "text": "Caption on the first line\nThe changed rules, one sentence a line…"
}
```

- `model`: which model. Only `housing` so far. An item without it is a Housing ABM.
- `settings`: only what differs from the model's own starting values (`DEFAULTS` in the tool), so a page stays short. `ruleIn` names the neighbourhoods that adopt the changed rules (`E` Eastridge, `M` Millbrook, `O` Old Town); `town` is the town number and `years` how long to watch. An empty or missing `settings` is the tool as it opens: the land trust in Millbrook.
- `text`: the first line is the caption. The rest says the rules in words, for search and for a wiki without this plugin. The plugin rewrites it on every save and keeps your caption. Double-click the item (not on the towns or chart) to edit it.
- `tool` (optional): where Open sends you.

## Building

```
node build.js            # paste the model in; rewrite pages/about-rcnabm-plugin
node build.js --check    # exit 1 if anything is out of date
node ../.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-rcnabm-plugin
```

After any change to the model in `tools/housing-abm.html`, run `node build.js` here, or the plugin and the tool will disagree. Run the stamp after a build that rewrote the About page from scratch. A rebuild keeps an existing stamp.

Marc Pierson with Claude Opus 5.5, November 2026. Software under the MIT licence (`LICENSE`).
