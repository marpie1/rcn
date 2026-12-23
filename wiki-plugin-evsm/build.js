#!/usr/bin/env node
// Builds pages/about-evsm-plugin: the About page, with a person's item holding MADE-UP sample answers
// saved twice (spring, then autumn), and a group's item holding signed MADE-UP shared files, so Compare
// two dates and Who sent answers have something to show on any site.
// The answers come from the Neighborhood template; nothing in them is a real person's.
//
//   node build.js            then stamp:  node ~/rcn/.claude/skills/fedwiki-page/scripts/fedwiki-attribution.js pages/about-evsm-plugin
//   node build.js --check    fails if client/evsm.js no longer matches the tool, then runs test.js
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

// ── 1. paste the Survey Tool's drawing code into client/evsm.js ──
// The page draws exactly what the tool draws, so the code is copied, never rewritten. Each piece is found
// by its first line in tools/evsm-svg-v3.html; if the tool is reorganised and one is missing, this stops.
const TOOL = path.join(__dirname, '..', 'tools', 'evsm-svg-v3.html')
const CLIENT = path.join(__dirname, 'client', 'evsm.js')
function pasteBlock () {
  const src = fs.readFileSync(TOOL, 'utf8')
  const js = src.slice(src.indexOf("var EMBEDDED_CONFIG = null;"))   // the tool's main script, past the pasted report page
  const cut = (from, to, name) => {
    const a = js.indexOf(from); if (a < 0) throw new Error('not found in the tool: ' + name)
    const b = js.indexOf(to, a + from.length); if (b < 0) throw new Error('end not found in the tool: ' + name)
    return js.slice(a, b)
  }
  const labels = cut('let nodeLabels = {', '\n};', 'nodeLabels').replace('let nodeLabels', 'const DEFAULT_NODE_LABELS') + '\n};'
  const colours = cut('const nodeColor = {', 'let worldsCategories', 'nodeColor / edgeColor')
  const edges = cut('const EDGE_LIST = [', '\n// ', 'EDGE_LIST')
  const drawing = cut('let radius = 45', '// ══ SETUP MODE', 'radius … buildSVG')
  const done = cut('function itemDone(it, a) {', '\n}\n', 'itemDone') + '\n}'
  const head = src.slice(0, src.indexOf('<script'))
  const vars = (head.match(/--(go|caution|stop|unsure|agree|disagree|unknown|edge-default|node-default):\s*[^;]+;/g) || [])
  if (vars.length !== 9) throw new Error('expected 9 colour variables in the tool, found ' + vars.length)
  const font = (head.match(/href="(https:\/\/fonts\.googleapis\.com[^"]+)"/) || [])[1]
  if (!font) throw new Error('font link not found in the tool')
  return [
    '// pasted by build.js from tools/evsm-svg-v3.html — do not edit here',
    labels, colours, edges, drawing, done,
    'const TOOL_CSS_VARS = ' + JSON.stringify(vars.join(' ')),
    'const FONT_LINK = ' + JSON.stringify(font)
  ].join('\n')
}
const START = '    // TOOL-DRAWING-START\n', END = '    // TOOL-DRAWING-END'
const client = fs.readFileSync(CLIENT, 'utf8')
const a = client.indexOf(START), b = client.indexOf(END)
if (a < 0 || b < 0) throw new Error('markers missing in client/evsm.js')
const next = client.slice(0, a + START.length) + pasteBlock() + '\n' + client.slice(b)
if (process.argv.includes('--check')) {
  if (next !== client) { console.error('client/evsm.js is out of step with the Survey Tool: run node build.js'); process.exit(1) }
  require('./test.js'); return   // test.js finishes its checks and reports by itself
}
fs.writeFileSync(CLIENT, next)
console.log('pasted the Survey Tool drawing into client/evsm.js')

// ── 2. the About page ──

const T = require(path.join(__dirname, '..', 'tools', 'evsm-templates', 'template-neighborhood.evsm.json'))
const id = () => crypto.randomBytes(8).toString('hex')

function answers (exportedAt, timeFrame, nodes, edges) {
  return {
    rcn: { tool: 'evsmanswers', format: 1 },
    schemaVersion: 3,
    meta: { exportedAt, tool: 'eVSM SVG v3' },
    respondent: { name: 'Sample answers (made up)', respondentId: null, worlds: ['Community Member'], ous: [], lessRelevant: [] },
    surveyMeta: Object.assign({}, T.surveyMeta, { timeFrame, surveyId: 'sample' }),
    config: { nodeLabels: T.nodeLabels, nodeDescriptions: T.nodeDescriptions, edgeDescriptions: T.edgeDescriptions,
              worldsCategories: T.worldsCategories, extraItems: [], operatingUnits: [], ouTemplates: [] },
    assessments: { nodes, edges, items: {} }
  }
}
const n = (status, evidence, suggestions) => Object.assign({ status }, evidence ? { evidence } : {}, suggestions ? { suggestions } : {})

const spring = answers('2026-04-15T17:00:00.000Z', 'Spring 2026', {
  'S-1': n('caution', 'Groups mostly hear about each other by accident.'),
  'S-2': n('stop', 'The same eight people come to everything.', 'Ask people in person, not by flyer.'),
  'S-3': n('go', 'The center has rooms and a working projector.'),
  'S-4': n('caution'), 'S-5': n('stop', 'We never look back at what we did.'),
  'S-6': n('caution'), 'S-7': n('stop', 'One grant pays for almost everything.'),
  'S-8': n('unsure'), 'S-9': n('caution'), 'S-10': n('caution'), 'S-11': n('go', 'People are kind to each other.')
}, {
  '1->2': n('agree'), '2->1': n('agree'), '2->6': n('agree'), '7->6': n('agree'),
  '5->8': n('unknown'), '11->2': n('agree'), '9->10': n('disagree'), '3->1': n('agree')
})

const autumn = answers('2026-10-20T17:00:00.000Z', 'Autumn 2026', {
  'S-1': n('go', 'There is now a shared calendar at the center.'),
  'S-2': n('caution', 'New faces since the block parties.', 'Keep asking in person.'),
  'S-3': n('go', 'The center has rooms and a working projector.'),
  'S-4': n('caution'), 'S-5': n('caution', 'We held our first look-back meeting in September.'),
  'S-6': n('caution'), 'S-7': n('stop', 'Still one grant.'),
  'S-8': n('caution'), 'S-9': n('caution'), 'S-10': n('go'), 'S-11': n('go', 'People are kind to each other.')
}, {
  '1->2': n('agree'), '2->1': n('agree'), '2->6': n('agree'), '7->6': n('agree'),
  '5->8': n('agree'), '11->2': n('agree'), '9->10': n('unknown'), '3->1': n('agree'), '5->2': n('agree')
})

const E = require('./client/evsm.js')
const { describe } = E

// ── a made-up group: people who sent their answers to "Sample Neighborhood Group (made up)" ──
// Each made-up person has a made-up key, made from a fixed seed so the page is the same on every build.
// These seeds are samples only: never use them for anything real.
const GROUP = 'Sample Neighborhood Group (made up)'
const seed = s => crypto.createHash('sha256').update('evsm-about-sample:' + s).digest('hex')
const LEVELS = ['stop', 'caution', 'go']
// One made-up person's answers: a base level per sphere, nudged by who they are; later dates go up a little.
function person (i, exportedAt, lift) {
  const base = { 'S-1': 1, 'S-2': 0, 'S-3': 2, 'S-4': 1, 'S-5': 0, 'S-6': 1, 'S-7': 0, 'S-8': 1, 'S-9': 1, 'S-10': 1, 'S-11': 2 }
  const nodes = {}
  for (const id in base) {
    const v = (i * 7 + +id.slice(2) * 3) % 5 === 0 ? 'unsure' : LEVELS[Math.max(0, Math.min(2, base[id] + ((i + +id.slice(2)) % 3) - 1 + lift))]
    nodes[id] = n(v)
  }
  const edges = {}
  for (const [k, j] of [['1->2', 0], ['2->1', 1], ['2->6', 2], ['7->6', 3], ['5->8', 4], ['11->2', 5], ['9->10', 6], ['3->1', 7]])
    edges[k] = n((i + j) % 4 === 0 ? 'disagree' : (i + j) % 5 === 0 ? 'unknown' : 'agree')
  const d = answers(exportedAt, lift ? 'Autumn 2026' : 'Spring 2026', nodes, edges)
  d.respondent = { name: 'Made-up neighbour ' + (i + 1), worlds: ['Community Member'] }
  return d
}
const OPTS = [{ items: true }, { items: true, words: true }, { items: true, name: true }, {}, { items: true }, { items: true, worlds: true }, { items: true, name: true, words: true }]
async function packet (i, exportedAt, lift, made) {
  const id = await E.identityFromSeed(seed('person-' + i))
  const body = E.shareBody(person(i, exportedAt, lift), GROUP, OPTS[i])
  body.made = made
  return E.signPacket(body, id)
}

const P = t => ({ type: 'paragraph', id: id(), text: t })

async function main () {
  const story = [
    P('The Evsm plugin puts e-VSM answers on a page. e-VSM is the RCN survey drawn on Stafford Beer\'s Viable System Model: eleven spheres of how a person, a household, a neighbourhood or a county keeps itself going, and how each sphere affects the others.'),
    P('An Evsm item holds one of two things: one person\'s answers, or the answers a group has been sent. This page shows one of each, with made-up answers.'),
    { type: 'markdown', id: id(), text: '## One person\'s answers' },
    P('The item holds the answers file the e-VSM Survey Tool saves, the one ending in .evsmanswers.json, whole. So the answers travel with the page, and Download answers gives back the same file to open in the Survey Tool again.'),
    P('The page draws the answers exactly as the Survey Tool draws them, small enough to fit the page: the same circles, labels, arrows and colours. Click a sphere, an arrow\'s number or a tile to read what was said about it.'),
    P('Pop out opens the full Survey Tool in its own window with these answers loaded. Change the answers there and press Save to wiki item: the new answers come back into this item. Only the site owner can save.'),
    P('To start, add an Evsm item from the Factory and press Pop out the Survey Tool. Or drop a saved answers file on the item, or click choose one.'),
    P('Every save is kept in the page journal. Compare two dates reads the journal, lets you pick any two saved answers, rings the spheres that moved, and lists what changed: better, worse, or the words only. Nothing is thrown away, so a person can see how their answers moved over a year.'),
    P('The item below holds made-up sample answers for a neighbourhood, saved twice: in spring and in autumn. Click Compare two dates to see what moved.')
  ]
  const live = { type: 'evsm', id: id(), answers: spring, fileName: 'sample-spring-2026.evsmanswers.json' }
  live.text = describe(live)
  story.push(JSON.parse(JSON.stringify(live)))

  story.push({ type: 'markdown', id: id(), text: '## Sharing with a group' })
  story.push(P('A person\'s answers stay on their own site, which can be a sign-in site that only they can read. To share with a group (a church, a neighbourhood, a town, a business, an association), the owner presses Share with a group… on their own item. They type the group\'s name and tick what to send. Their answers to the spheres and relationships always go. Their answers to the other questions, what they wrote, their name, and which worlds and units they belong to go only if ticked.'))
  story.push(P('The plugin makes a file ending in .evsmshare.json and signs it with a key kept in the person\'s own browser. The key is made there the first time they share and never leaves it. The file carries the public half of the key, a did:key, so anyone can check the signature without a server or an account. The person sends the file to the group\'s steward any way they like. Their own item keeps a note of what they sent and to whom.'))
  story.push(P('The group keeps a page on its own sign-in site, with an Evsm item made with Make this a group\'s item. The steward drops the files people send on it. Each signature is checked: a file changed after it was signed is turned away, and so is a file made for a different group. A newer file from the same key replaces the older one, so each person counts once.'))
  story.push(P('The group\'s drawing stays hidden until five people have sent answers, so that no one can be picked out. Then each sphere is filled in bands, as the e-VSM Aggregator fills them: green for go, yellow for caution, red for stop and blue for unsure, each band as tall as its share. Each arrow is green if most agree, red if most disagree. Click a sphere for the counts. What people wrote stays off the page; the steward reads it with Pop out, which opens the e-VSM Aggregator with the answers people sent.'))
  story.push(P('Send totals up… makes a signed file of counts only, for a bigger group: how many people said go, caution, stop or unsure for each sphere, and how many agreed with each relationship. No names, no words, no one person\'s answers. A group can send totals only once it has answers from five people. The bigger group drops the totals file on its own item, and adds the counts to the answers it was sent directly. So the counts can climb from a household to a neighbourhood, a town, a county, and up.'))
  story.push(P('The item below is a made-up group. Seven made-up neighbours sent answers between spring and autumn; two of them sent newer answers later. Click Who sent answers to see each signature checked, and Compare two dates to see how the counts moved.'))

  // the group, as it grew: 4 people (too few to show), then 5 in spring, then 7 in autumn with two newer
  const spr = '2026-04-20T17:00:00.000Z', aut = '2026-10-22T17:00:00.000Z'
  const ps = []
  for (let i = 0; i < 5; i++) ps.push(await packet(i, '2026-04-1' + i + 'T17:00:00.000Z', 0, spr.replace('20T', (20 + i) + 'T')))
  const g1 = { name: GROUP, min: E.GROUP_MIN, packets: ps.slice(0, 4) }
  const g2 = { name: GROUP, min: E.GROUP_MIN, packets: ps.slice(0, 5) }
  const g3 = { name: GROUP, min: E.GROUP_MIN, packets: ps.slice(0, 5).map(p => p) }
  for (const i of [0, 2]) E.addPacket(g3, await packet(i, '2026-10-1' + i + 'T17:00:00.000Z', 1, aut.replace('22T', (22 + i) + 'T')))
  for (const i of [5, 6]) E.addPacket(g3, await packet(i, '2026-10-1' + i + 'T17:00:00.000Z', 1, aut.replace('22T', (22 + i) + 'T')))
  const grp = { type: 'evsm', id: id(), group: g1 }
  grp.text = describe(grp)
  story.push(JSON.parse(JSON.stringify(grp)))

  story.push(P('This plugin carries out the design note Private e-VSM Sites From Person to Planet. Still open there: who holds a group\'s key, whether five is the right smallest group for every part of the survey, and whether any of this counts as health data.'))

  const t0 = Date.UTC(2026, 11, 12, 18, 0, 0)
  const journal = [{ type: 'create', item: { title: 'About Evsm Plugin', story: [] }, date: t0 }]
  let after
  story.forEach((it, i) => { journal.push(Object.assign({ type: 'add', id: it.id, item: JSON.parse(JSON.stringify(it)), date: t0 + i + 1 }, after ? { after } : {})); after = it.id })
  // the autumn save of the person's answers, and their note of sharing the spring answers with the group
  const later = story.find(it => it.type === 'evsm' && it.answers)
  later.answers = autumn; later.fileName = 'sample-autumn-2026.evsmanswers.json'
  later.shared = [{ to: GROUP, made: '2026-04-21T17:00:00.000Z', from: (await E.identityFromSeed(seed('sample-person'))).did, what: { spheres: true, relationships: true, items: true } }]
  later.text = describe(later)
  journal.push({ type: 'edit', id: later.id, item: JSON.parse(JSON.stringify(later)), date: t0 + 100 })
  // the group in spring, then autumn
  const gi = story.find(it => it.type === 'evsm' && it.group)
  for (const [g, k] of [[g2, 101], [g3, 102]]) {
    gi.group = g; gi.text = describe(gi)
    journal.push({ type: 'edit', id: gi.id, item: JSON.parse(JSON.stringify(gi)), date: t0 + k })
  }

  const page = { title: 'About Evsm Plugin', story, journal }
  fs.mkdirSync(path.join(__dirname, 'pages'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, 'pages', 'about-evsm-plugin'), JSON.stringify(page, null, 2))
  console.log('wrote pages/about-evsm-plugin:', story.length, 'items,', journal.length, 'journal actions')
}
main().catch(e => { console.error(e); process.exit(1) })
