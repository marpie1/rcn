// Which copy of the RCN Timeline "Open in RCN Timeline" opens. Run: node wiki-plugin-rcntimeline/tests/tool-url.test.js
global.window = { location: { hostname: 'ndcgroup.relocalizecreativity.net', origin: 'https://ndcgroup.relocalizecreativity.net' }, plugins: {}, addEventListener () {} }
const { toolUrl } = require('../client/rcntimeline.js')
const SITE = 'https://ndcgroup.relocalizecreativity.net/assets/rcn-timeline/rcn-timeline.html'
const SHARED = 'https://marc.relocalizecreativity.net/assets/Drag/rcn-timeline.html'
const cases = [
  ['the site has its own copy', () => Promise.resolve({ ok: true }), {}, SITE],
  ['the site has none (404)', () => Promise.resolve({ ok: false }), {}, SHARED],
  ['the check fails (network)', () => Promise.reject(new Error('offline')), {}, SHARED],
  ['the item names its own', () => { throw new Error('should not fetch') }, { tool: 'https://x.example/v.html' }, 'https://x.example/v.html']
]
;(async () => {
  let fail = 0
  for (const [name, f, item, want] of cases) {
    global.fetch = f
    const got = await toolUrl(item)
    if (got !== want) { fail++; console.log('FAIL ' + name + ': ' + got) }
  }
  console.log(fail ? fail + ' failed' : 'OK: ' + cases.length + ' cases')
  process.exit(fail ? 1 : 0)
})()
