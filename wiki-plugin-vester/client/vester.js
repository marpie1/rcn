(function () {

  // Vester — a Vester scoring on a wiki page, read as its role chart: each
  // variable a numbered circle placed by how much it drives the others (up)
  // and how much they drive it (right), so the four corners are the roles
  // Active, Critical, Passive and Buffering. Press and hold a circle to see the
  // links it scores out and in. "Open ↗" edits the scoring in the full
  // Vester app (tools/vester.html), including the Partial Scenario, and its
  // "Save to wiki" writes the scoring back into this item.
  //
  //   item.vester = the Vester app's own saved file (.vester.json):
  //     { modelName, modelPurpose, systemDescription, variables:[{id,number,name,
  //       description,scale}], criteria, criteriaDefinitions, criteriaLabels,
  //       notes, matrix:{from:{to:0-3}}, transferCurves, savedAt }
  //   item.text = first line the caption; the rest the variables by role in
  //               words, for search and for wikis without this plugin.

  const NS = 'http://www.w3.org/2000/svg'
  const ROLES = {
    active:    { label: 'Active',    color: '#ea580c', bg: '#fed7aa', text: '#7c2d12', says: 'drives the others more than it is driven' },
    critical:  { label: 'Critical',  color: '#dc2626', bg: '#fca5a5', text: '#7f1d1d', says: 'drives the others and is driven by them' },
    passive:   { label: 'Passive',   color: '#2563eb', bg: '#bfdbfe', text: '#1e3a5f', says: 'is driven by the others more than it drives them' },
    buffering: { label: 'Buffering', color: '#6b7280', bg: '#e5e7eb', text: '#374151', says: 'neither drives nor is driven much' }
  }
  const ORDER = ['active', 'critical', 'passive', 'buffering']
  const OUT = '#b45309', IN = '#0e7490'   // held circle: links it scores out, links scored into it
  const HOLD_MS = 300

  // The full Vester app. A local wiki opens the working copy served on :8765.
  // Anywhere else: the site's own copy in its assets if it has one, otherwise
  // the shared copy beside the Graph Tool in marc.relocalizecreativity.net's
  // Drag folder, so one upload serves every site. An item may name its own with a `tool` field. The app opens
  // any scoring passed as #vester=<base64 JSON>.
  const HERE = typeof window !== 'undefined' ? window.location : { hostname: '', origin: '' }
  const LOCAL = /(^|\.)localhost$/.test(HERE.hostname)
  const LOCAL_URL = 'http://localhost:8765/tools/vester.html'
  const SITE_URL = HERE.origin + '/assets/vester/vester.html'
  const SHARED_URL = 'https://marc.relocalizecreativity.net/assets/Drag/vester.html'
  function toolUrl (item) {
    if (item.tool) return Promise.resolve(item.tool)
    if (LOCAL) return Promise.resolve(LOCAL_URL)
    return fetch(SITE_URL, { method: 'HEAD', cache: 'no-store' })
      .then(r => (r.ok ? SITE_URL : SHARED_URL), () => SHARED_URL)
  }
  const b64 = str => btoa(unescape(encodeURIComponent(str)))

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const score = (m, a, b) => { const v = m && m[a] ? m[a][b] : undefined; return v == null ? 0 : v }

  // The Vester app's rule (vester/src/store.js computeRoles), copied because a
  // plugin is a classic script and cannot import the app's module.
  // tests/roles.test.js checks the two agree.
  function computeRoles (variables, matrix) {
    const n = variables.length
    const stats = {}
    if (!n) return stats
    variables.forEach(v => {
      let AS = 0, PS = 0
      variables.forEach(w => { if (w.id !== v.id) { AS += score(matrix, v.id, w.id); PS += score(matrix, w.id, v.id) } })
      stats[v.id] = { AS, PS, Q: AS * PS }
    })
    const vals = Object.keys(stats).map(k => stats[k])
    const meanAS = vals.reduce((s, r) => s + r.AS, 0) / n
    const meanPS = vals.reduce((s, r) => s + r.PS, 0) / n
    Object.keys(stats).forEach(id => {
      const { AS, PS } = stats[id]
      stats[id].role = AS >= meanAS && PS >= meanPS ? 'critical' : AS >= meanAS ? 'active' : PS >= meanPS ? 'passive' : 'buffering'
    })
    return stats
  }

  const docOf = item => (item.vester && Array.isArray(item.vester.variables)) ? item.vester : null
  const nameOf = v => v.name || ('Variable ' + v.number)
  const caption = item => {
    const first = String(item.text || '').split('\n')[0].trim()
    const d = docOf(item)
    return first || (d && d.modelName) || ''
  }

  // The text an item carries beside its scoring: the caption, then the
  // variables under their roles (search reads it; a wiki without the plugin shows it).
  function words (item, d) {
    const roles = computeRoles(d.variables, d.matrix || {})
    const lines = [caption(item) || d.modelName || 'Vester scoring']
    ORDER.forEach(r => {
      const names = d.variables.filter(v => roles[v.id].role === r).map(nameOf)
      if (names.length) lines.push(ROLES[r].label + ': ' + names.join('; '))
    })
    return lines.join('\n')
  }

  // Circles that land on the same spot are spread round it, so none hides another.
  function spread (pts) {
    const at = {}
    pts.forEach(p => { const k = p.x.toFixed(0) + ',' + p.y.toFixed(0); (at[k] = at[k] || []).push(p) })
    Object.keys(at).forEach(k => {
      const g = at[k]
      if (g.length < 2) return
      g.forEach((p, i) => { const a = 2 * Math.PI * i / g.length - Math.PI / 2; p.x += 13 * Math.cos(a); p.y += 13 * Math.sin(a) })
    })
  }

  function model (d, W) {
    const vars = d.variables
    const roles = computeRoles(vars, d.matrix || {})
    const H = Math.round(W * 0.78), PAD = 40
    const n = vars.length
    const maxAS = Math.max(1, ...vars.map(v => roles[v.id].AS))
    const maxPS = Math.max(1, ...vars.map(v => roles[v.id].PS))
    const meanAS = vars.reduce((s, v) => s + roles[v.id].AS, 0) / n
    const meanPS = vars.reduce((s, v) => s + roles[v.id].PS, 0) / n
    const px = ps => PAD + ps / maxPS * (W - PAD * 2)
    const py = as => H - PAD - as / maxAS * (H - PAD * 2)
    const pts = vars.map(v => ({ v, r: roles[v.id], x: px(roles[v.id].PS), y: py(roles[v.id].AS) }))
    spread(pts)
    const byId = {}; pts.forEach(p => { byId[p.v.id] = p })
    return { W, H, PAD, roles, pts, byId, mx: px(meanPS), my: py(meanAS), meanAS, meanPS }
  }

  function draw (m) {
    const { W, H, PAD, mx, my } = m
    const t = (x, y, s, a) => `<text x="${x}" y="${y}" font-size="11" font-weight="700" fill="${a.fill}" opacity="${a.op || 0.85}"${a.end ? ' text-anchor="end"' : ''}>${s}</text>`
    const parts = []
    parts.push(`<defs>
      <marker id="vst-out" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${OUT}"/></marker>
      <marker id="vst-in" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${IN}"/></marker></defs>`)
    parts.push(`<rect x="${PAD}" y="${PAD}" width="${mx - PAD}" height="${my - PAD}" fill="#fed7aa" opacity=".35"/>`)
    parts.push(`<rect x="${mx}" y="${PAD}" width="${W - PAD - mx}" height="${my - PAD}" fill="#fca5a5" opacity=".35"/>`)
    parts.push(`<rect x="${PAD}" y="${my}" width="${mx - PAD}" height="${H - PAD - my}" fill="#e5e7eb" opacity=".45"/>`)
    parts.push(`<rect x="${mx}" y="${my}" width="${W - PAD - mx}" height="${H - PAD - my}" fill="#bfdbfe" opacity=".35"/>`)
    parts.push(`<line x1="${mx}" y1="${PAD}" x2="${mx}" y2="${H - PAD}" stroke="#64748b" stroke-dasharray="6,4"/>`)
    parts.push(`<line x1="${PAD}" y1="${my}" x2="${W - PAD}" y2="${my}" stroke="#64748b" stroke-dasharray="6,4"/>`)
    parts.push(`<line x1="${PAD}" y1="${H - PAD}" x2="${W - PAD}" y2="${H - PAD}" stroke="#374151" stroke-width="1.5"/>`)
    parts.push(`<line x1="${PAD}" y1="${PAD}" x2="${PAD}" y2="${H - PAD}" stroke="#374151" stroke-width="1.5"/>`)
    parts.push(`<text x="${W / 2}" y="${H - 12}" text-anchor="middle" font-size="11" fill="#374151">driven by the others →</text>`)
    parts.push(`<text x="14" y="${H / 2}" text-anchor="middle" font-size="11" fill="#374151" transform="rotate(-90,14,${H / 2})">drives the others →</text>`)
    parts.push(t(PAD + 6, PAD + 15, 'Active', { fill: ROLES.active.text }))
    parts.push(t(W - PAD - 6, PAD + 15, 'Critical', { fill: ROLES.critical.text, end: true }))
    parts.push(t(PAD + 6, H - PAD - 7, 'Buffering', { fill: ROLES.buffering.text, op: 0.7 }))
    parts.push(t(W - PAD - 6, H - PAD - 7, 'Passive', { fill: ROLES.passive.text, end: true }))
    parts.push('<g class="vst-links"></g>')
    m.pts.forEach(p => {
      const R = ROLES[p.r.role]
      parts.push(`<g class="vst-dot" data-id="${esc(p.v.id)}" style="cursor:pointer;touch-action:none">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="11" fill="${R.bg}" stroke="${R.color}" stroke-width="1.8"/>
        <text x="${p.x.toFixed(1)}" y="${(p.y + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${R.text}" pointer-events="none">${esc(p.v.number)}</text>
        <title>${esc(p.v.number + '. ' + nameOf(p.v) + ' (' + R.label + ')')}</title></g>`)
    })
    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;font-family:system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none">${parts.join('')}</svg>`
  }

  // One line about a variable: its role in words, and its two sums.
  function about (d, m, id) {
    const p = m.byId[id], R = ROLES[p.r.role]
    return `<strong>${esc(p.v.number + '. ' + nameOf(p.v))}</strong> is <span style="color:${R.text};background:${R.bg};border:1px solid ${R.color};border-radius:3px;padding:0 5px">${R.label}</span>: it ${R.says}. Its links out score ${p.r.AS} in all, its links in ${p.r.PS} (averages ${m.meanAS.toFixed(1)} and ${m.meanPS.toFixed(1)}).`
  }

  // While a circle is held: its scored links, out in amber and in in teal,
  // thicker for a higher score, and the other circles faded unless linked.
  function showLinks ($item, d, m, id) {
    const svg = $item.find('svg').get(0)
    const g = svg.querySelector('.vst-links')
    const me = m.byId[id], mat = d.matrix || {}
    const outs = [], ins = []
    d.variables.forEach(v => {
      if (v.id === id) return
      const o = score(mat, id, v.id), i = score(mat, v.id, id)
      if (o > 0) outs.push({ v, s: o })
      if (i > 0) ins.push({ v, s: i })
    })
    const line = (a, b, s, col, mk, bend) => {
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1
      const x1 = a.x + dx / L * 12, y1 = a.y + dy / L * 12, x2 = b.x - dx / L * 13, y2 = b.y - dy / L * 13
      // Out and in links to the same circle bend opposite ways, so both show.
      const cx = (x1 + x2) / 2 - dy / L * bend, cy = (y1 + y2) / 2 + dx / L * bend
      return `<path d="M${x1.toFixed(1)},${y1.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${(0.6 + s * 0.9).toFixed(1)}" opacity=".85" marker-end="url(#${mk})"/>`
    }
    g.innerHTML = outs.map(o => line(me, m.byId[o.v.id], o.s, OUT, 'vst-out', 10)).join('') +
      ins.map(i => line(m.byId[i.v.id], me, i.s, IN, 'vst-in', 10)).join('')
    const near = {}; near[id] = 1; outs.concat(ins).forEach(x => { near[x.v.id] = 1 })
    svg.querySelectorAll('.vst-dot').forEach(el => { el.style.opacity = near[el.getAttribute('data-id')] ? 1 : 0.18 })
    const list = (xs, col) => xs.length
      ? xs.sort((a, b) => b.s - a.s).map(x => `<span style="color:${col}">${esc(nameOf(x.v))}</span> ${x.s}`).join('; ')
      : 'none'
    $item.find('.vst-detail').html(about(d, m, id) +
      `<br><span style="color:${OUT};font-weight:600">Drives →</span> ${list(outs, OUT)}` +
      `<br><span style="color:${IN};font-weight:600">Driven by ←</span> ${list(ins, IN)}`)
  }

  function clearLinks ($item) {
    const svg = $item.find('svg').get(0)
    if (!svg) return
    svg.querySelector('.vst-links').innerHTML = ''
    svg.querySelectorAll('.vst-dot').forEach(el => { el.style.opacity = 1 })
  }

  const HINT = 'Click a circle to read it. Press and hold one to see the links it scores out and in.'

  function emit ($item, item) {
    $item.empty()
    const d = docOf(item)
    const cap = wiki.resolveLinks ? wiki.resolveLinks(esc(caption(item))) : esc(caption(item))
    const open = d ? `<button class="vst-open" style="cursor:pointer;" title="Open full size to view and edit">Open ↗</button>` : `<button class="vst-open" style="cursor:pointer;">Start a scoring in Vester ↗</button>`
    if (!d || d.variables.length < 2) {
      $item.append(`<div style="background:#f5f5f5;padding:12px;color:#64748b">
        ${d ? 'This scoring has fewer than two variables, so there are no roles to show yet.' : 'No Vester scoring in this item yet.'}
        Open it in Vester, name the variables and score how strongly each drives each other, then press Save to wiki.
        <div style="padding:8px 0 0;text-align:center">${open}</div></div>`)
      return
    }
    const counts = {}; ORDER.forEach(r => { counts[r] = 0 })
    const roles = computeRoles(d.variables, d.matrix || {})
    d.variables.forEach(v => { counts[roles[v.id].role]++ })
    const chips = ORDER.map(r => `<span style="background:${ROLES[r].bg};border:1px solid ${ROLES[r].color};color:${ROLES[r].text};border-radius:10px;padding:1px 8px;font-size:12px;font-weight:600">${counts[r]} ${ROLES[r].label}</span>`).join(' ')
    const lists = ORDER.filter(r => counts[r]).map(r =>
      `<div style="margin:4px 0"><span style="color:${ROLES[r].text};font-weight:700">${ROLES[r].label}</span> — ${d.variables.filter(v => roles[v.id].role === r).map(v => esc(v.number + '. ' + nameOf(v))).join('; ')}</div>`).join('')
    $item.append(`<div style="background:#f5f5f5;padding:8px;">
      <div style="margin:0 0 6px">${chips}</div>
      <div class="vst-canvas" style="background:#fff;border:1px solid #ddd"></div>
      <div class="vst-detail" style="font-size:13px;line-height:1.5;color:#334155;margin:6px 0 0;min-height:2.6em">${HINT}</div>
      <details style="font-size:13px;margin:4px 0 0"><summary style="cursor:pointer;color:#475569">The variables by role</summary>${lists}</details>
      <p class="caption" style="margin:4px 0 0;">${cap}</p>
      <div style="padding:6px 0 0;text-align:center;">${open}</div></div>`)
    // Width is known only once the item is in the page.
    const paint = () => {
      const W = Math.max(260, Math.min(560, Math.floor($item.find('.vst-canvas').width() || 420)))
      const m = model(d, W)
      $item.get(0).vesterModel = m
      $item.find('.vst-canvas').html(draw(m))
    }
    paint()
    setTimeout(paint, 0)
  }

  // Open this item's scoring in the full app, in its own window. The app's
  // "Save to wiki" posts the edited scoring back; it lands in the item opened last.
  let pending = null      // {item, $item, win} — the item the app will save into
  function openTool ($item, item) {
    const d = docOf(item) || { modelName: caption(item) || 'My System Model' }
    const page = ($item.parents('.page:first').data('data') || {}).title || ''
    const hash = '#vester=' + encodeURIComponent(b64(JSON.stringify(d))) + '&page=' + encodeURIComponent(b64(page))
    // Open the window now, while the click still counts, and point it at the
    // app once we know which copy to use; otherwise popup blockers stop it.
    const win = window.open('', 'vester')
    pending = { item, $item, win }
    toolUrl(item).then(url => {
      if (win) { win.location.href = url + hash; win.focus() } else window.open(url + hash, 'vester')
    })
  }

  function save ($item, item) {
    wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
    emit($item, item)
  }

  // Save-back from the app. Only the window this page opened is heard, and it
  // saves into the item opened last.
  function toolListener (event) {
    if (!pending || !event.data || event.data.toolType !== 'vester') return
    if (pending.win && event.source !== pending.win) return
    if (event.data.action !== 'saveVester' || !event.data.vester || !Array.isArray(event.data.vester.variables)) return
    const { item, $item } = pending
    // The caption follows the model's name unless someone has written their own.
    const prev = docOf(item), first = String(item.text || '').split('\n')[0].trim()
    if (!first || (prev && first === prev.modelName)) item.text = ''
    item.vester = event.data.vester
    item.text = words(item, item.vester)
    save($item, item)
    try { event.source.postMessage({ toolType: 'vester', action: 'saved', page: ($item.parents('.page:first').data('data') || {}).title }, '*') } catch (e) {}
  }

  // ⓘ — this plugin's About page in one click (as in the other RCN plugins).
  function aboutMark ($item, type) {
    const el = $item.get(0)
    if (!el || el.__aboutMark) return
    el.__aboutMark = true
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative'
    const add = () => {
      if (el.querySelector(':scope > .rcn-about')) return
      const a = document.createElement('a')
      a.className = 'rcn-about'
      a.href = '/view/about-' + type + '-plugin'
      a.title = 'About this plugin'
      a.textContent = 'ⓘ'
      a.style.cssText = 'position:absolute;top:0;right:-18px;z-index:1000;font:15px/1 system-ui,sans-serif;color:#64748b;text-decoration:none;cursor:pointer;background:rgba(255,255,255,.75);border-radius:50%;padding:1px 2px'
      a.addEventListener('click', e => {
        e.preventDefault()
        e.stopPropagation()
        wiki.doInternalLink('about ' + type + ' plugin', $item.parents('.page:first'))
      })
      a.addEventListener('dblclick', e => e.stopPropagation())
      el.appendChild(a)
    }
    add()
    new MutationObserver(add).observe(el, { childList: true })
  }

  function bind ($item, item) {
    aboutMark($item, 'vester')
    $item.dblclick(e => { if (!$(e.target).closest('button,summary,.vst-dot').length) wiki.textEditor($item, item) })
    $item.on('click', '.vst-open', e => { e.stopPropagation(); openTool($item, item) })
    // A click reads a circle; holding it shows its links until let go.
    let timer = null, held = null
    const release = () => {
      clearTimeout(timer); timer = null
      if (held) { clearLinks($item); held = null }
    }
    $item.on('pointerdown', '.vst-dot', function (e) {
      const d = docOf(item), m = $item.get(0).vesterModel
      if (!d || !m) return
      e.preventDefault()
      const id = this.getAttribute('data-id')
      $item.find('.vst-detail').html(about(d, m, id))
      clearTimeout(timer)
      timer = setTimeout(() => { held = id; showLinks($item, d, m, id) }, HOLD_MS)
    })
    $(document).on('pointerup pointercancel', release)
    $item.on('pointerleave', '.vst-dot', () => { if (!held) { clearTimeout(timer); timer = null } })
  }

  if (typeof window !== 'undefined') {
    window.plugins.vester = { emit, bind }
    if (!window.vesterListener) {
      window.vesterListener = toolListener
      window.addEventListener('message', toolListener)
    }
  }
  if (typeof module !== 'undefined') {
    module.exports = { computeRoles, words, caption, model, toolUrl }
  }

})()
