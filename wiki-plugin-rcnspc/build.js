#!/usr/bin/env node
'use strict';
/*
 * build.js — make client/rcnspc.js whole and write the About page.
 *
 *   node build.js            paste the shared parts in; rewrite the About page
 *   node build.js --check    say whether anything is out of date (exit 1 if so)
 *
 * Pastes, between the BEGIN/END lines in client/rcnspc.js:
 *   tools/rcn-spc-core.js            the arithmetic and the drawing (same file the tool pastes)
 *   the chart styles of tools/rcn-spc.html, scoped to .rcnspc so they touch nothing else on the page
 * and writes pages/about-rcnspc-plugin with the CHW home visits example.
 * After writing the page, stamp it:
 *   node ../.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-rcnspc-plugin
 *
 * Marc Pierson with Claude Opus 5.5, December 2026. MIT licence.
 */
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const RCN = path.join(HERE, '..');
const CLIENT = path.join(HERE, 'client/rcnspc.js');
const ABOUT = path.join(HERE, 'pages/about-rcnspc-plugin');
const check = process.argv.includes('--check');
let stale = 0;

// ── 1. the shared parts ──
const core = fs.readFileSync(path.join(RCN, 'tools/rcn-spc-core.js'), 'utf8').replace(/\s+$/, '');
const tool = fs.readFileSync(path.join(RCN, 'tools/rcn-spc.html'), 'utf8');
const style = (tool.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const KEEP = /^(\.card|\.verdict|\.stats|\.stat\b|table\.sig|\.none|\.varbar|\.legend2|svg\.chart|\.charthost)/;
const rules = style.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.trim()).filter(l => KEEP.test(l));
if (rules.length < 20) { console.error('found only ' + rules.length + ' chart style rules in tools/rcn-spc.html'); process.exit(2); }
const css = rules.map(r => '.rcnspc ' + r.replace(/,\s*(?=[.a-z])/g, ', .rcnspc ')).join('\n');

const before = fs.readFileSync(CLIENT, 'utf8');
let js = before;
function paste (name, body) {
  const e = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const finder = new RegExp('// BEGIN ' + e + '[^\\n]*\\n[\\s\\S]*?// END ' + e);
  if (!finder.test(js)) { console.error('no // BEGIN ' + name + ' … // END ' + name + ' lines in client/rcnspc.js'); process.exit(2); }
  js = js.replace(finder, () => '// BEGIN ' + name + ' — pasted by build.js. Edit the source in the rcn repo, never this block.\n' + body + '\n  // END ' + name);
}
paste('rcn-spc-core.js', core);
paste('chart css', 'const CSS = ' + JSON.stringify(css) + ';');
if (js !== before) { stale++; if (!check) fs.writeFileSync(CLIENT, js); console.log((check ? 'out of date  ' : 'pasted into  ') + 'client/rcnspc.js'); }
else console.log('up to date   client/rcnspc.js');

// ── 2. the About page ──
const visits = [41,44,39,43,45,40,38,44,42,46,39,41,43,40,45,42,38,44,53,56,52,58,55,57,54,59,53,56,55,58];
const session = {
  format: 'rcn-spc/1',
  data: { cols: ['week', 'visits'], rows: visits.map((v, i) => ['W' + String(i + 1).padStart(2, '0'), v]) },
  note: null,
  settings: { chartSel: 'xmr', orderSel: 'week', valueSel: 'visits', numSel: 'visits', denSel: 'visits', groupSel: '', scaleInput: '1000', baseInput: '' },
  flags: { splitChk: false, medianMR: false, laneyChk: false, nelsonChk: true },
  changePoints: [{ row: 19, note: 'A second community health worker joined the team', url: '' }]
};
const P = (id, text) => ({ type: 'paragraph', id, text });
const story = [
  P('c5d6e7f8a9b00001', 'The Rcnspc plugin puts a process behavior chart on a page: a measure over time with the limits that say how much it wobbles on its own, so a group can tell a real change from ordinary ups and downs. The item holds the numbers themselves, so the chart travels with the page wherever it is forked.'),
  P('c5d6e7f8a9b00002', 'It draws four kinds of chart. An XmR chart is for one number per period, like visits per week. A p chart is for a share, like plans completed out of plans started, when the number started changes from month to month. A u chart is for a count over a varying amount of opportunity, like emergency visits per 1,000 member-months. A run chart has no limits at all, only the middle line.'),
  P('c5d6e7f8a9b00003', 'A change point says where the work changed (a new worker, a simpler form) and what changed. The chart then gives each stretch its own middle line and limits, and prints the note under the chart so it stays with the chart when it is copied or printed.'),
  P('c5d6e7f8a9b00004', 'On the page you see the chart, its numbers and what the tool makes of them. The tables of signals and phases are folded under the chart; click to open them. Click the chart itself to see it full width, with its tables open; Esc closes it.'),
  P('c5d6e7f8a9b00005', '✎ Edit in the tool opens the full tool with this chart: change the data, the kind of chart, the subgroups or the change points, then press → Save to wiki item to put it back here.'),
  P('c5d6e7f8a9b0000a', '⧉ Make a page of this chart opens a new page beside this one, the way the Graph Tool sends a drawing: the charts as pictures (SVG), their numbers as text a search can find, and a link back here. Fork it to keep it. The picture does not change when the chart item does; make a new page for that. The same button is in the tool when it is opened from a page.'),
  P('c5d6e7f8a9b00006', 'To start one, add an RCN Process Behavior Chart item from the Factory and drop a CSV file on it (first row the column names, then one row per period, in time order), or a session saved from the tool (.spc.json). Or open the tool from the empty item and save a chart back.'),
  P('c5d6e7f8a9b00007', 'The example below is made up: home visits per week by community health workers. At week 19 a second worker joined. Read the two stretches: the visits did not drift up, they stepped up and stayed there.'),
  { type: 'rcnspc', id: 'c5d6e7f8a9b00008', text: 'Home visits per week (an invented example)\nXmR chart of visits by week: 30 rows.\nWhat changed: row 19 — A second community health worker joined the team.', session },
  P('c5d6e7f8a9b00009', 'The arithmetic and the drawing are the same code the full tool uses, so a chart looks the same in both. The tool\'s manual, rcn-spc-manual.html beside the tool, explains each chart, the rules that mark a signal, and why the limits never come from the standard deviation.')
];
let page = { title: 'About Rcnspc Plugin', story, journal: [{ type: 'create', item: { title: 'About Rcnspc Plugin', story: [] }, date: Date.UTC(2026, 11, 2), author: 'Marc Pierson with Claude Opus 5.5' }] };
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
if (!old || JSON.stringify(old, null, 2) + '\n' !== out) { stale++; if (!check) { fs.mkdirSync(path.dirname(ABOUT), { recursive: true }); fs.writeFileSync(ABOUT, out); } console.log((check ? 'out of date  ' : 'wrote        ') + 'pages/about-rcnspc-plugin' + (stamp ? '' : '  (now stamp it: see the top of build.js)')); }
else console.log('up to date   pages/about-rcnspc-plugin');

if (check && stale) process.exitCode = 1;
