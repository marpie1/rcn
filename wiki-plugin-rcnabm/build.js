#!/usr/bin/env node
'use strict';
/*
 * build.js — make client/rcnabm.js whole and write the About page.
 *
 *   node build.js            paste the model in; rewrite the About page
 *   node build.js --check    say whether anything is out of date (exit 1 if so)
 *
 * Pastes the model from the rcn repo's tools/housing-abm.html (the block between
 * // MODEL-START and // MODEL-END: plain functions, no page code) between the
 * BEGIN/END lines in client/rcnabm.js, so the plugin runs exactly the model the
 * tool runs. Then runs the pasted model once here, to be sure it works on its
 * own, and writes pages/about-rcnabm-plugin with two example items. After
 * writing the page, stamp it:
 *   node ../.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-rcnabm-plugin
 *
 * Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HERE = __dirname;
const RCN = path.join(HERE, '..');
const CLIENT = path.join(HERE, 'client/rcnabm.js');
const ABOUT = path.join(HERE, 'pages/about-rcnabm-plugin');
const check = process.argv.includes('--check');
let stale = 0;

// ── 1. the model ──
const MODELS = [
  { key: 'housing', file: 'housing-abm.html',
    exports: 'COLS, ROWS, NB, CUTS, DEFAULTS, MEASURE_KEYS, makeTown, startWorld, luckOf, stepYear, measure, runMany, runCut, isTrustLand, priceOf' }
];
const before = fs.readFileSync(CLIENT, 'utf8');
let js = before;
for (const m of MODELS) {
  const html = fs.readFileSync(path.join(RCN, 'tools', m.file), 'utf8');
  const got = html.match(/\/\/ MODEL-START\n([\s\S]*?)\/\/ MODEL-END/);
  if (!got) { console.error('no // MODEL-START … // MODEL-END block in tools/' + m.file); process.exit(2); }
  const label = m.key + '-abm model';
  const finder = new RegExp('// BEGIN ' + label + '[^\\n]*\\n[\\s\\S]*?// END ' + label);
  if (!finder.test(js)) { console.error('no // BEGIN ' + label + ' … // END ' + label + ' lines in client/rcnabm.js'); process.exit(2); }
  const block = 'MODELS.' + m.key + ' = (function () {\n' + got[1].replace(/\s+$/, '') + '\n  return { ' + m.exports + ' }\n  })()';
  js = js.replace(finder, () => '// BEGIN ' + label + ' — pasted from tools/' + m.file + ' (MODEL-START to MODEL-END) by build.js. Edit that file, never this block.\n' + block + '\n  // END ' + label);
}
if (js !== before) { stale++; if (!check) fs.writeFileSync(CLIENT, js); console.log((check ? 'out of date  ' : 'pasted into  ') + 'client/rcnabm.js'); }
else console.log('up to date   client/rcnabm.js');

// ── 2. run the pasted plugin once, outside a browser ──
const win = { location: { hostname: 'example.org' }, plugins: {}, addEventListener () {} };
vm.runInNewContext(js, { window: win, Math, JSON, Object, Array, Uint8Array, String, Number, Promise, setTimeout, console });
const plugin = win.plugins.rcnabm;
if (!plugin || !plugin.describe) { console.error('the plugin did not load outside a browser'); process.exit(2); }

// ── 3. the About page ──
const P = (id, text) => ({ type: 'paragraph', id, text });
const A = (id, text, settings) => { const it = { type: 'rcnabm', id, model: 'housing', settings, text }; it.text = plugin.describe(it); return it; };
const story = [
  P('b7c1d2e3f4a50001', 'The Rcnabm plugin puts an agent-based model on a page: invented households who each follow a few rules, year by year, so a group can see what a rule might do before anyone signs it. The first model is the Housing ABM: three invented neighbourhoods, about 600 households, and a land trust, sell and stay, and co-op homes as the rules a group could choose.'),
  P('b7c1d2e3f4a50002', 'The item holds the rules, not the results. Every random draw in the model comes from the town number and the run number, so the same rules give the same people and the same years on every wiki, every time. Fork a page, change one rule, and you have a new rehearsal with the same people and the same luck, ready to compare with the first.'),
  P('b7c1d2e3f4a50003', 'On the page the rules are said as sentences, and two copies of the same town are drawn: one under today\'s rules, one with the changed rules. Press Play, or move the slider, to watch the years go by. The chart below follows one thing at a time, chosen from the list: households from year 0 still here, outside landlords, low-income households, neighbour ties, homes off the market.'),
  P('b7c1d2e3f4a50004', 'One run is one story. Run 50 times runs both towns 50 times with different luck, shades where the middle 80% of runs fell, and compares each changed-rule run with its twin that had the same luck. The table then says, for each thing watched and each neighbourhood, whether the difference is clear, leaning, or within the noise.'),
  P('b7c1d2e3f4a50005', 'Open ↗ opens the full tool with these rules: every rule and guess can be changed there, a house can be pointed at to meet who lives in it, an arrow can be cut to test it, and the run can be shown on the loop drawing or saved as slides. Its → Save to wiki item button sends the rules back into this item.'),
  P('b7c1d2e3f4a50006', 'Two examples follow, the same rules in one neighbourhood and in all three. Compare what happens next door.'),
  A('b7c1d2e3f4a50007', 'Millbrook alone: first refusal, sell and stay, co-ops', { sellStay: true, coopTrust: true, tenantFirst: true }),
  A('b7c1d2e3f4a50008', 'All three neighbourhoods adopt the same rules', { ruleIn: { E: true, M: true, O: true }, sellStay: true, coopTrust: true, tenantFirst: true }),
  P('b7c1d2e3f4a50009', 'The model is the same code the full tool runs, pasted into the plugin when it is built, so a run looks the same in both. Every household is invented: this shows how a rule could play out, not what will happen in any real place. The evidence behind the rules is on the FedWiki pages Co-op Housing Evidence and Vienna Housing Evidence.'),
  P('b7c1d2e3f4a5000a', 'To start one, add an RCN Agent-Based Model item from the Factory. It begins with the tool\'s starting values: the land trust in Millbrook. Press Open ↗, set the rules, and press → Save to wiki item.')
];
let page = { title: 'About Rcnabm Plugin', story, journal: [{ type: 'create', item: { title: 'About Rcnabm Plugin', story: [] }, date: Date.UTC(2026, 10, 21), author: 'Marc Pierson with Claude Opus 5.5' }] };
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
if (!old || JSON.stringify(old, null, 2) + '\n' !== out) { stale++; if (!check) { fs.mkdirSync(path.dirname(ABOUT), { recursive: true }); fs.writeFileSync(ABOUT, out); } console.log((check ? 'out of date  ' : 'wrote        ') + 'pages/about-rcnabm-plugin' + (stamp ? '' : '  (now stamp it: see the top of build.js)')); }
else console.log('up to date   pages/about-rcnabm-plugin');

if (check && stale) process.exitCode = 1;
