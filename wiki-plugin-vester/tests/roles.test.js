// The plugin's copy of the role rule must agree with the Vester app's own
// (vester/src/store.js computeRoles). Run: node wiki-plugin-vester/tests/roles.test.js
const path = require('path'), fs = require('fs')
const plugin = require('../client/vester.js')
const root = path.join(__dirname, '..', '..')
;(async () => {
  const store = await import(path.join(root, 'vester', 'src', 'store.js'))
  const files = [path.join(root, 'docs/patterns-of-meaning/political-cataclysm.vester.json')]
  let fail = 0
  // A made-up scoring too, with ties at the means and unscored cells.
  const vars = [1, 2, 3, 4, 5].map(i => ({ id: 'v' + i, number: i, name: 'V' + i }))
  const tiny = { variables: vars, matrix: { v1: { v2: 3, v3: 2 }, v2: { v1: 1 }, v3: { v4: 2, v5: null }, v4: { v1: 2, v3: 0 } } }
  const docs = files.map(f => JSON.parse(fs.readFileSync(f, 'utf8'))).concat([tiny])
  docs.forEach((d, k) => {
    const a = store.computeRoles(d.variables, d.matrix), b = plugin.computeRoles(d.variables, d.matrix)
    d.variables.forEach(v => {
      if (a[v.id].role !== b[v.id].role || a[v.id].AS !== b[v.id].AS || a[v.id].PS !== b[v.id].PS) { fail++; console.log('FAIL doc ' + k + ' ' + v.name + ': app ' + JSON.stringify(a[v.id]) + ' plugin ' + JSON.stringify(b[v.id])) }
    })
  })
  const w = plugin.words({ text: '' }, docs[0])
  if (!/^The Political Cataclysm/.test(w) || !/Critical: .*Authoritarian power/.test(w)) { fail++; console.log('FAIL words:\n' + w) }
  console.log(fail ? fail + ' failed' : 'OK: plugin roles match the Vester app on ' + docs.length + ' scorings')
  process.exit(fail ? 1 : 0)
})()
