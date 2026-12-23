#!/usr/bin/env node
'use strict';
/*
 * build.js — make client/rcnsd.js whole and write the About page.
 *
 *   node build.js            paste the shared files in; rewrite the About page
 *   node build.js --check    say whether anything is out of date (exit 1 if so)
 *
 * Pastes three files from the rcn repo's tools/ between the BEGIN/END lines in
 * client/rcnsd.js, so the plugin is one file and draws, runs and walks a model
 * exactly as tools/rcn-sd.html does:
 *   tools/rcn-mdl.js         reads a Vensim sketch
 *   tools/rcn-sd-engine.js   runs the equations (on math.js)
 *   tools/rcn-sd-sketch.js   draws the sketch and lights walks
 * and writes pages/about-rcnsd-plugin with the SODOTO model and its walk
 * (docs/rcn-sd/) as the example item. After writing the page, stamp it:
 *   node ../.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-rcnsd-plugin
 *
 * Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
 */
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const RCN = path.join(HERE, '..');
const CLIENT = path.join(HERE, 'client/rcnsd.js');
const ABOUT = path.join(HERE, 'pages/about-rcnsd-plugin');
const check = process.argv.includes('--check');
let stale = 0;

// ── 1. the shared files ──
const parts = ['rcn-mdl.js', 'rcn-sd-engine.js', 'rcn-sd-sketch.js'];
const before = fs.readFileSync(CLIENT, 'utf8');
let js = before;
for (const name of parts) {
  const src = fs.readFileSync(path.join(RCN, 'tools', name), 'utf8').replace(/\s+$/, '');
  const e = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const finder = new RegExp('// BEGIN ' + e + '[^\\n]*\\n[\\s\\S]*?// END ' + e);
  if (!finder.test(js)) { console.error('no // BEGIN ' + name + ' … // END ' + name + ' lines in client/rcnsd.js'); process.exit(2); }
  js = js.replace(finder, () => '// BEGIN ' + name + ' — pasted from tools/' + name + ' by build.js. Edit that file, never this block.\n' + src + '\n  // END ' + name);
}
if (js !== before) { stale++; if (!check) fs.writeFileSync(CLIENT, js); console.log((check ? 'out of date  ' : 'pasted into  ') + 'client/rcnsd.js'); }
else console.log('up to date   client/rcnsd.js');

// ── 2. the About page ──
const mdl = fs.readFileSync(path.join(RCN, 'docs/rcn-sd/SODOTOv4.mdl'), 'utf8');
const walks = JSON.parse(fs.readFileSync(path.join(RCN, 'docs/rcn-sd/SODOTOv4.sdwalks.json'), 'utf8')).walks;
const P = (id, text) => ({ type: 'paragraph', id, text });
const story = [
  P('a1b2c3d4e5f60001', 'The Rcnsd plugin puts a system dynamics model on a page: a stock-and-flow drawing that runs. The item holds the model itself, the Vensim .mdl text, so the page carries it wherever it is forked, the way an RCN Graph item holds its graph.'),
  P('a1b2c3d4e5f60002', 'On the page the model is drawn as Vensim laid it out, run, and shown: each stock has a small line of how it changed, every name shows its value, and a slider moves through time. Click a name to put it on the graph below; hover for its equation.'),
  P('a1b2c3d4e5f60003', 'A walk reads the model step by step, out loud if you like: it lights the names it talks about, can play the run forward and turn a knob to show what changes, and ends with a question for the group. Space plays, the arrows step, Esc stops.'),
  P('a1b2c3d4e5f6000a', 'The page\'s owner can write walks right here, without the full tool. + New walk starts one; ✎ Edit walk on an open walk turns its words into a box. For each step: write what to say, click names in the drawing to put them on the graph and press Light the names on the graph (or Light everything), move the slider and press Show this time or Play the run up to this time, and tick A question for the group for a closing question. + Step after this, the arrows and Delete this step arrange the steps. ✓ Done saves the walk to the page.'),
  P('a1b2c3d4e5f60004', 'Open ↗ opens the full tool with this model: knobs for every fixed number, graphs and a table, other run settings, and the walk editor. Its → Save to wiki item button sends the model, its walks, and the knobs, graphs and run settings back into this item.'),
  P('a1b2c3d4e5f60005', 'To start one, add an RCN System Dynamics item from the Factory and drop a Vensim .mdl file on it, or open the tool from it and save a model back. Dropping a walks file (.sdwalks.json) on an item that holds a model adds its walks.'),
  P('a1b2c3d4e5f60006', 'The example below is the model Marc Pierson and Kerry made to replace the consulting model with something that could reach a million neighbourhoods: See One, Do One, Teach One. Press its walk.'),
  { type: 'rcnsd', id: 'a1b2c3d4e5f60007', text: 'SODOTO: See One, Do One, Teach One', mdl, fileName: 'SODOTOv4.mdl', walks },
  P('a1b2c3d4e5f60008', 'The drawing, the engine and the Vensim reader are the same code the full tool uses, so a model looks and runs the same in both. The engine was checked against PySD, the open-source Python runner for Vensim models: on this model every variable matches at every week. The page loads math.js from cdnjs.cloudflare.com to run the equations.'),
  P('a1b2c3d4e5f60009', 'Not handled yet: subscripts, data variables and macros (the item names them when a model uses them). See the tool\'s manual for everything else: rcn-sd-manual.html beside the tool.')
];
let page = { title: 'About Rcnsd Plugin', story, journal: [{ type: 'create', item: { title: 'About Rcnsd Plugin', story: [] }, date: Date.UTC(2026, 10, 21), author: 'Marc Pierson with Claude Opus 5.5' }] };
// keep an attribution stamp the stamping script put on an earlier build
let old = null;
try { old = JSON.parse(fs.readFileSync(ABOUT, 'utf8')); } catch (e) {}
const stamp = old && old.story.find(i => i.attribution);
if (stamp) {
  page.story.push(stamp);
  const add = old.journal.find(a => a.type === 'add' && a.item && a.item.attribution);
  if (add) page.journal.push(add);
  const cr = old.journal.find(a => a.type === 'create'); if (cr) page.journal[0] = cr;
}
const out = JSON.stringify(page, null, 2) + '\n';
if (!old || JSON.stringify(old, null, 2) + '\n' !== out) { stale++; if (!check) { fs.mkdirSync(path.dirname(ABOUT), { recursive: true }); fs.writeFileSync(ABOUT, out); } console.log((check ? 'out of date  ' : 'wrote        ') + 'pages/about-rcnsd-plugin' + (stamp ? '' : '  (now stamp it: see the top of build.js)')); }
else console.log('up to date   pages/about-rcnsd-plugin');

if (check && stale) process.exitCode = 1;
