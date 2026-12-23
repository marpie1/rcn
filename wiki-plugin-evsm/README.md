# wiki-plugin-evsm

A Federated Wiki plugin that puts e-VSM survey answers on a page: one person's answers, or the answers a group has been sent.

The item holds the answers file the e-VSM Survey Tool saves (`.evsmanswers.json`), whole. On the page the answers are drawn exactly as the Survey Tool draws them, fitted to the page width: the drawing code is the tool's own, copied in by `build.js`. Click a sphere, an arrow's number or a tile to read what was said about it.

**Pop out ↗** opens the full Survey Tool in its own window with the item's answers loaded. Change them there and press **→ Save to wiki item**; the new answers come back into the item. Same handshake pattern as the Graph, Timeline and SD plugins (`toolType: 'rcn-evsm'`: the tool says `ready`, the plugin sends `loadAnswers`, the tool sends `saveAnswers`).

Every save is kept in the page journal. **Compare two dates** reads the journal, lets you pick any two saved answers, rings the spheres that moved, and lists what changed: better, worse, or the words only.

This plugin carries out the design note *Private e-VSM Sites From Person to Planet* (December 2026).

## Sharing with a group

- **Share with a group…** (owner only, on a person's item) makes a file ending in `.evsmshare.json`. Spheres and relationships always go; the other questions, the person's own words, their name, and their worlds and units go only if ticked. The item notes what was sent and to whom (`item.shared`).
- The file is signed with an Ed25519 key made in the person's browser the first time they share. It is kept in that browser's localStorage for the wiki (`rcn-evsm-identity`) and never leaves it. The file carries the public half as a `did:key`, written as SODOTO writes them, so anyone can check it without a server.
- **Make this a group's item** (on an empty item) makes a group's item. The steward drops the files people send on it. Each signature is checked; a changed file, or one made for a different group name, is turned away. A newer file from the same key replaces the older one.
- The group's drawing stays hidden until `group.min` people (default 5) have sent answers. Then the spheres are filled in bands as the e-VSM Aggregator fills them, and the arrows are coloured by what most people said. Words stay off the page.
- **Pop out ↗** on a group's item opens the e-VSM Aggregator with the answers people sent (`toolType: 'rcn-evsmagg'`: the Aggregator says `ready`, the plugin sends `loadResponses`). Nothing comes back.
- **Send totals up…** makes a signed file of counts only, for a bigger group: no names, no words. It is refused below `group.min` people. A bigger group's item adds totals files to the answers it was sent directly.
- **Compare two dates** on a group's item compares the counts at two saved dates when the group had enough people.
- Keep a group's page on a sign-in site: the answers people sent are stored in it and in its journal. **Remove** takes a file out of the counts, but an older copy stays in the journal.

File shapes: `{ rcn: { tool: 'evsmshare', format: 1 }, kind: 'answers', to, made, shared, answers, from, sig }` and `{ …, kind: 'totals', to, made, group, people, survey, config, nodes, edges, from, sig }`. `sig` is the Ed25519 signature over the rest of the file as canonical JSON (keys sorted, no spaces).

## Use

- Add an **Evsm** item from the Factory menu and press **Pop out the Survey Tool**, or drop an `.evsmanswers.json` file on it.
- Only the site owner can save.
- **Download answers** gives back the file. **Save a newer file…** takes a newer answers file.
- To change or remove the item, double-click the line under it ("double-click here to edit or remove"). FedWiki's text editor opens: delete all the text to remove the item, or press ⌘I there for the About page.

Item shapes: `{ type: 'evsm', id, text, answers, fileName, shared }` and `{ type: 'evsm', id, text, group: { name, min, packets, sent } }`. `text` is rebuilt on every save so the wiki's search finds the item.

The pop-out opens `http://localhost:8765/tools/evsm-svg-v3.html` on a local wiki, else `https://evsm.relocalizecreativity.net/assets/eVSM/evsm-svg-v3.html`. That copy must include the wiki handshake (December 2026) for Save to wiki item to appear. A group's Pop out opens `evsm-aggregator.html` from the same places, which needs its own wiki handshake (December 2026).

## Build and check

- `node build.js` pastes the Survey Tool's drawing code into `client/evsm.js` and rebuilds `pages/about-evsm-plugin` (made-up sample answers saved twice, and a made-up group of seven signed files; the sample keys come from fixed seeds and are for the About page only). Then stamp it: `node ~/rcn/.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-evsm-plugin`.
- `node build.js --check` fails if `client/evsm.js` no longer matches the tool, then runs `test.js`.
- After any change to the drawing in `tools/evsm-svg-v3.html`, run `node build.js` again.
- `dev/harness.html` tests the plugin without a wiki: `http://localhost:8765/wiki-plugin-evsm/dev/harness.html`.

## Licence

MIT (see LICENSE). Marc Pierson and Claude Opus 5.5 · December 2026.
