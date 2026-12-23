'use strict'
// Smoke test: (1) the plugin registers + renders with a minimal DOM shim; a click
// with no key present doesn't throw; (2) the inlined restore decrypt matches the
// canonical tools/sodoto-crypto.js (encrypt there → decrypt here → same seed;
// wrong passphrase rejected).
const assert = require('assert')
const SodotoCrypto = require('../../../../tools/sodoto-crypto.js')
let pass = 0
const ok = (c, m) => { assert.ok(c, m); console.log('  ✓', m); pass++ }

// --- tiny DOM shim ---
function mkEl () {
  return {
    _kids: [], className: '', id: '', innerHTML: '', textContent: '', src: '', style: {},
    classList: { _s: new Set(), add (c) { this._s.add(c) }, contains (c) { return this._s.has(c) } },
    _handlers: {}, _q: {},
    addEventListener (ev, fn) { this._handlers[ev] = fn },
    appendChild (c) { this._kids.push(c); if (c.onerror && c.src) setTimeout(() => c.onerror(), 0); return c },
    querySelector (sel) { return (this._q[sel] = this._q[sel] || mkEl()) },
    get () { return this }
  }
}
global.window = {}
global.document = { _byId: {}, getElementById (id) { return this._byId[id] || null }, createElement () { return mkEl() }, head: mkEl(), body: mkEl() }

const P = require('../client/sodoto-signin.js')

;(async () => {
  // 1. registration + render
  ok(global.window.plugins && typeof global.window.plugins['sodoto-signin'] === 'object', 'registers window.plugins["sodoto-signin"]')
  ok(typeof P.emit === 'function' && typeof P.bind === 'function', 'exposes emit + bind')

  const el = mkEl(); P.render(el)
  ok(/Sign in with my SODOTO key/.test(el.innerHTML), 'render() writes the sign-in button')
  ok(/sodoto-signin-restore/.test(el.innerHTML) && /recovery file/.test(el.innerHTML), 'render() includes the (hidden) restore panel')
  ok(el.classList.contains('sodoto-signin'), 'render() marks the container .sodoto-signin')

  const btn = el.querySelector('.sodoto-signin-btn')
  await Promise.resolve(btn._handlers.click ? btn._handlers.click() : null)
  ok(true, 'clicking sign-in with no key/widget does not throw')

  // 2. inlined restore decrypt matches the canonical crypto
  const seed = 'b'.repeat(64)
  const phrase = 'correct horse battery staple'
  const blob = await SodotoCrypto.encryptSeed(seed, phrase)
  const back = await P.decryptSeed(blob, phrase)
  ok(back === seed, 'restore decryptSeed(blob, right passphrase) === original seed (matches sodoto-crypto.js)')
  try { await P.decryptSeed(blob, 'nope'); ok(false, 'wrong passphrase should throw') }
  catch (e) { ok(/wrong passphrase|corrupted/i.test(e.message), 'restore rejects a wrong passphrase') }

  // 3. the hand-off from joining: read from the # part, then taken out of the address bar
  const did = 'did:key:z6MkhandoffTESTxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
  const packed = Buffer.from(JSON.stringify({ did, name: 'Alex Rivera', recovery: blob })).toString('base64url')
  let replaced = null
  global.history = { state: null, replaceState (s, t, u) { replaced = u } }
  global.location = { pathname: '/view/alex-rivera-sodoto-portfolio', search: '', hash: '#sodoto-key=' + packed + '&next=' + encodeURIComponent('https://sodoto.example.net/') }
  let h = P.readHandoff()
  ok(h && h.did === did && h.name === 'Alex Rivera' && h.recovery.ct === blob.ct, 'readHandoff() unpacks the DID, name and locked recovery file')
  ok(h.next === 'https://sodoto.example.net', 'readHandoff() keeps an https tools address, without its trailing slash')
  ok(replaced === '/view/alex-rivera-sodoto-portfolio', 'readHandoff() takes the key out of the address bar')
  ok(await P.decryptSeed(h.recovery, phrase) === seed, 'the handed-off recovery file opens with the passphrase')
  global.location.hash = '#sodoto-key=' + packed + '&next=' + encodeURIComponent('javascript:alert(1)')
  ok(P.readHandoff().next === '', 'readHandoff() drops a next address that is not https')
  global.location.hash = '#sodoto-key=not-json'
  ok(P.readHandoff() === null, 'readHandoff() ignores a damaged hand-off')
  global.location.hash = ''
  ok(P.readHandoff() === null, 'no hand-off when the address has none')

  console.log('\n' + pass + ' checks passed.')
})().catch(e => { console.error('FAIL', e); process.exit(1) })
