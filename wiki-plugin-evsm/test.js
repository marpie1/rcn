// Plain checks for the parts of client/evsm.js that need no browser: node test.js
'use strict'
const assert = require('assert')
const path = require('path')
const fs = require('fs')
const E = require('./client/evsm.js')

const page = JSON.parse(fs.readFileSync(path.join(__dirname, 'pages', 'about-evsm-plugin'), 'utf8'))
const item = page.story.find(i => i.type === 'evsm')
assert(item && E.isAnswers(item.answers), 'About page holds an answers item')

// the journal holds spring then autumn
const vs = E.versions(page.journal, item)
assert.strictEqual(vs.length, 2, 'two saved versions')
assert(vs[0].answers.meta.exportedAt < vs[1].answers.meta.exportedAt, 'oldest first')

const d = E.diff(vs[0].answers, vs[1].answers)
const byId = Object.fromEntries(d.spheres.map(s => [s.id, s]))
assert.strictEqual(byId['S-1'].way, 'better', 'caution → go is better')
assert.strictEqual(byId['S-2'].way, 'better', 'stop → caution is better')
assert.strictEqual(byId['S-7'].way, 'words only', 'still stop, new words')
assert.strictEqual(byId['S-8'].way, 'changed', 'unsure → caution has no direction')
assert(!byId['S-3'], 'unchanged sphere not listed')
assert(d.relationships.some(r => r.id === '5->8' && r.from === 'unknown' && r.to === 'agree'))
assert(d.relationships.some(r => r.id === '5->2' && r.from === '' && r.to === 'agree'))
assert.strictEqual(E.diff(vs[1].answers, vs[1].answers).spheres.length, 0, 'same answers, nothing moved')

// the Survey Tool's own drawing code is pasted in
assert.strictEqual(E.Tool.EDGE_LIST.length, 66, 'sixty-six relationships')
assert.strictEqual(Object.keys(E.Tool.DEFAULT_NODE_LABELS).length, 11, 'eleven spheres')
assert(/--go:/.test(E.Tool.TOOL_CSS_VARS) && /fonts\.googleapis/.test(E.Tool.FONT_LINK), 'colours and fonts from the tool')

assert(/^e-VSM answers: .*Spheres: /.test(E.describe(item)), 'caption')
assert(/empty/.test(E.describe({ type: 'evsm' })), 'empty caption')

// a real Survey Tool file, if one is on this machine
const dl = path.join(require('os').homedir(), 'Downloads')
let read = 0
if (fs.existsSync(dl)) for (const f of fs.readdirSync(dl).filter(f => /\.evsmanswers\.json$/.test(f))) {
  let r; try { r = JSON.parse(fs.readFileSync(path.join(dl, f), 'utf8')) } catch (e) { continue }   // not every download is plain JSON
  if (!E.isAnswers(r)) continue
  assert(!/undefined|NaN/.test(E.describe({ answers: r })), f + ' reads cleanly')
  E.diff(r, r); read++
}

// ── sharing: keys, signatures, groups ──
async function sharing () {
  const id = await E.identityFromSeed('11'.repeat(32))
  assert(/^did:key:z6Mk/.test(id.did), 'an Ed25519 did:key starts z6Mk')
  assert.deepStrictEqual([...E.pubFromDid(E.didFromPub(E.pubFromDid(id.did)))], [...E.pubFromDid(id.did)], 'did:key round trip')
  assert.strictEqual(E.canon({ b: 1, a: [2, { d: 3, c: 4 }] }), '{"a":[2,{"c":4,"d":3}],"b":1}', 'canonical text')

  // what a person sends: only what they ticked
  const full = vs[1].answers
  const bare = E.shareBody(full, 'Test Group', {})
  assert(!bare.answers.respondent.name && !bare.answers.respondent.worlds, 'no name or worlds unless ticked')
  assert(!JSON.stringify(bare.answers.assessments).includes('evidence'), 'no words unless ticked')
  assert.strictEqual(bare.answers.assessments.nodes['S-1'].status, 'go', 'sphere answers always go')
  assert(!('respondentId' in bare.answers.surveyMeta) && !('attribution' in bare.answers.surveyMeta), 'surveyMeta trimmed')
  const told = E.shareBody(full, 'Test Group', { words: true, name: true })
  assert(told.answers.respondent.name && JSON.stringify(told.answers.assessments).includes('evidence'), 'name and words when ticked')

  // signed, checked, and a change after signing is caught
  const p = await E.signPacket(bare, id)
  assert(E.isPacket(p) && await E.checkPacket(p), 'a signed packet checks')
  const sent = JSON.parse(JSON.stringify(p))
  assert(await E.checkPacket(sent), 'still checks after being written to a file and read back')
  sent.answers.assessments.nodes['S-1'].status = 'stop'
  assert(!(await E.checkPacket(sent)), 'a changed packet fails')
  const other = await E.identityFromSeed('22'.repeat(32))
  assert(!(await E.checkPacket(Object.assign({}, p, { from: other.did }))), 'someone else\'s key fails')

  // the group: wrong name refused, newest per key wins
  const g = { name: 'test group', packets: [] }
  assert(E.addPacket(g, p).ok === 'added', 'added')
  assert(E.addPacket(g, p).err, 'same file twice refused')
  assert(E.addPacket({ name: 'Another Group', packets: [] }, p).err, 'made for a different group: refused')
  const later = await E.signPacket(Object.assign({}, bare, { made: '2099-01-01T00:00:00.000Z' }), id)
  assert(E.addPacket(g, later).ok === 'replaced' && g.packets.length === 1, 'newer file from the same key replaces')
  assert.throws(() => E.totalsBody(g, 'County'), /needs 5/, 'one person: no totals')

  // the About page's group: every signature checks, counts add up, totals climb a level
  const grp = page.story.find(i => i.type === 'evsm' && i.group)
  assert(grp, 'About page holds a group item')
  for (const q of grp.group.packets) assert(await E.checkPacket(q), 'sample packet checks: ' + q.from.slice(-6))
  const t = E.groupTotals(grp.group)
  assert.strictEqual(t.people, 7, 'seven made-up neighbours')
  for (const c of Object.values(t.nodes)) assert(c.total <= 7 && c.go + c.caution + c.stop + c.unsure === c.total, 'counts add up')
  const gv = E.groupVersions(page.journal, grp)
  assert.deepStrictEqual(gv.map(v => E.groupTotals(v.group).people), [4, 5, 7], 'the group grew 4, 5, 7')
  assert(E.groupDiff(E.groupTotals(gv[1].group), t).length > 0, 'something moved between spring and autumn')
  const steward = await E.identityFromSeed('33'.repeat(32))
  const up = await E.signPacket(E.totalsBody(grp.group, 'County'), steward)
  assert(await E.checkPacket(up) && up.people === 7 && !JSON.stringify(up).includes('neighbour'), 'totals: signed, counts only, no names')
  const county = { name: 'County', packets: [] }
  assert(E.addPacket(county, up).ok && E.addPacket(county, p.to === 'County' ? p : await E.signPacket(E.shareBody(full, 'County', {}), id)).ok, 'county takes totals and a person')
  const ct = E.groupTotals(county)
  assert.strictEqual(ct.people, 8, 'county: 7 from the group plus 1 sent directly')
  assert.strictEqual(ct.nodes['S-1'].total, t.nodes['S-1'].total + 1, 'county counts add the group\'s')
  assert(/^e-VSM group: County\. 1 person has sent answers, and 1 smaller group sent totals for 7 people: 8 people in all\./.test(E.describe({ group: county })), 'group caption')
  assert(/show once 5/.test(E.describe({ group: { name: 'x', packets: [p] } })), 'small group caption hides the answers')
}

sharing().then(() => console.log('evsm checks passed' + ' (' + read + ' real Survey Tool files read cleanly)'))
  .catch(e => { console.error(e); process.exit(1) })
