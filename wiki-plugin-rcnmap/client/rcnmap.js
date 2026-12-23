(function () {

  // BEGIN rcn-lineup-follow — pasted from tools/rcn-lineup-follow.js by tools/paste-lineup-follow.js. Edit that file, never this block.
  /* rcn-lineup-follow — the timeline, map and drawing items on a wiki page follow
   * each other, across the whole lineup and into the full tools open in other tabs.
   *
   * ONE SOURCE. tools/paste-lineup-follow.js pastes this file into the three
   * plugins (rcntimeline, rcnmap, rcngraph) between the BEGIN/END marker lines,
   * so each plugin stays one file. Edit this file, then run
   *   node tools/paste-lineup-follow.js
   *
   * WHY IT IS EASY ON A WIKI. A FedWiki lineup is one browser document: every
   * page beside the others is a .page inside .main, even pages from other sites.
   * So items on different pages can call each other directly. The first plugin
   * to load makes window.rcnLineup; the others use it.
   *
   * WHAT GOES OUT. The same two messages the full tools send (tools/rcn-switch.js):
   *   { type:'rcn-walk',   src, lead, k, all, label, ids, places, eips }   a walk step
   *   { type:'rcn-walk',   src, lead, k, end:true }                        the walk stopped
   *   { type:'rcn-follow', src, k, click:true, id, place, eip, ids, places, eips, clear? }
   * ids are timeline bars, places map points, eips drawing nodes. The sender
   * widens what it lights one hop through every timeline in the lineup: each bar
   * names a place and a node, so a map step on the Magma mine lights the Magma
   * bars and the Magma Copper box. x:1 marks a message already widened.
   *
   * HOW IT TRAVELS. As a bubbling DOM event 'rcnwalkStream' from the item (the
   * naming FedWiki's Frame plugin uses for its LINEUP topics), heard once at the
   * document and handed to every joined item but the sender; and over the
   * BroadcastChannel 'rcn-follow', where the full tools of the same site listen.
   *
   * Marc Pierson with Claude Opus 5.5, Nov 2026. MIT licence.
   */
  const RL = (function () {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null
    if (window.rcnLineup) return window.rcnLineup
    const R = window.rcnLineup = { v: 1, members: [], heard: {} }
    const CH = ('BroadcastChannel' in window) ? new BroadcastChannel('rcn-follow') : null
    const none = () => ({ ids: [], places: [], eips: [] })

    // The bridges: every bar of every timeline item in the lineup.
    R.bars = function () {
      const out = []
      document.querySelectorAll('.rcntimeline-source').forEach(el => {
        if (!el.timelineData) return
        try {
          (el.timelineData().intervals || []).forEach(iv => {
            const x = iv.extra || {}
            out.push({ id: String(iv.id), place: iv.place || x.place || null, eip: iv.eip || x.eip || null })
          })
        } catch (e) {}
      })
      return out
    }
    // One hop: a bar named, or at a lit place, or about a lit node, adds its bar, place and node.
    R.expand = function (o) {
      const I = {}, P = {}, E = {}, i0 = {}, p0 = {}, e0 = {}
      ;(o.ids || []).filter(Boolean).forEach(x => { I[x] = i0[x] = 1 })
      ;(o.places || []).filter(Boolean).forEach(x => { P[x] = p0[x] = 1 })
      ;(o.eips || []).filter(Boolean).forEach(x => { E[x] = e0[x] = 1 })
      R.bars().forEach(b => {
        if (i0[b.id] || (b.place && p0[b.place]) || (b.eip && e0[b.eip])) {
          I[b.id] = 1; if (b.place) P[b.place] = 1; if (b.eip) E[b.eip] = 1
        }
      })
      return { ids: Object.keys(I), places: Object.keys(P), eips: Object.keys(E) }
    }

    // An item joins: fn(m) hears the others and returns true when it lit something.
    // Joining again (a redraw) replaces the item's old listener.
    R.join = function (el, src, fn) {
      R.members = R.members.filter(x => x.el !== el && document.contains(x.el))
      R.members.push({ el, src, fn })
    }
    R.others = el => R.members.filter(x => x.el !== el && document.contains(x.el)).length

    function deliver (m, fromEl) {
      if (!m || !m.k || R.heard[m.k]) return 0
      R.heard[m.k] = 1
      R.members = R.members.filter(x => document.contains(x.el))
      let n = 0
      R.members.slice().forEach(x => {
        if (x.el === fromEl) return
        try { if (x.fn(m)) n++ } catch (e) { console.warn('rcn-lineup-follow:', e) }
      })
      return n
    }
    // Returns how many items in this lineup lit something.
    function send (el, m) {
      m.k = Date.now() + ':' + Math.random()
      let n = 0
      try {
        const ev = new CustomEvent('rcnwalkStream', { bubbles: true, detail: m })
        el.dispatchEvent(ev)
        n = ev.rcnLit || 0
      } catch (e) {}
      try { if (CH) CH.postMessage(m) } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('rcn-walk-local', { detail: m })) } catch (e) {}   // the video recorder
      return n
    }
    document.addEventListener('rcnwalkStream', e => { e.rcnLit = deliver(e.detail, e.target) })
    // The full tools in other tabs: their walks come widened through their set;
    // their clicks name one thing, so widen those here.
    if (CH) CH.addEventListener('message', ev => {
      const m = ev.data
      if (!m || !m.k) return
      if (m.type === 'rcn-walk') { deliver(m, null); return }
      if (m.type !== 'rcn-follow' || !m.click) return
      if (m.x) { deliver(m, null); return }
      const x = m.id ? R.expand({ ids: m.src === 'timeline' ? [m.id] : [], places: [m.place], eips: [m.eip] }) : none()
      deliver(Object.assign({}, m, x, { x: 1, clear: !m.id }), null)
    })

    // A step of this item's walk. o: {ids|places|eips: [...], all, label}
    R.step = function (el, src, o) {
      if (!el.rcnLead) el.rcnLead = src + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      const x = o.all ? none() : R.expand(o)
      return send(el, Object.assign({ type: 'rcn-walk', src, lead: el.rcnLead, all: !!o.all, pointer: false, label: o.label || null, x: 1 }, x))
    }
    // This item's walk has read its last step (it stays open there). Only the
    // video recorder (tools/rcn-record.js) listens; the items don't follow it.
    R.done = function (el, src) {
      if (!el.rcnLead) return
      const m = { type: 'rcn-walk-done', src, lead: el.rcnLead, k: Date.now() + ':' + Math.random() }
      try { if (CH) CH.postMessage(m) } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('rcn-walk-local', { detail: m })) } catch (e) {}
    }
    // This item's walk stopped. Sends nothing if it was not leading.
    R.end = function (el, src) {
      if (!el.rcnLead) return
      const lead = el.rcnLead
      el.rcnLead = null
      send(el, { type: 'rcn-walk', src, lead, end: true })
    }
    // A click on one thing, or {clear:true} to let go. o: {id} for a bar (it
    // lights the bar's own place and node), {place} for a map point (the bars there
    // and their nodes), {eip} for a drawing box (the bars about it and their places).
    // Returns how many items in this lineup lit something.
    R.click = function (el, src, o) {
      el.rcnClicked = !o.clear
      const x = o.clear ? none() : R.expand({ ids: o.id ? [o.id] : [], places: [o.place], eips: [o.eip] })
      const bar = o.id && R.bars().find(b => b.id === String(o.id))
      return send(el, Object.assign({ type: 'rcn-follow', src, click: true, clear: !!o.clear,
        id: o.clear ? null : (o.id || o.place || o.eip || null), label: o.label || null,
        place: o.place || (bar && bar.place) || null, eip: o.eip || (bar && bar.eip) || null, x: 1 }, x))
    }

    // A follower's state after hearing m. f: {lead, lit:Set|null, seen:Set, click}
    // or null. mine: the ids of this item that m names. Returns the new state; the
    // same object means nothing changes (a step about nothing here leaves it be).
    R.update = function (f, m, mine) {
      if (m.type === 'rcn-walk' && m.end) return f && f.lead === m.lead ? null : f
      if (m.type === 'rcn-follow' && m.clear) return f && f.click ? null : f
      const same = f && m.lead && f.lead === m.lead
      if (m.all) return { lead: m.lead || null, lit: null, seen: same ? f.seen : new Set(), click: false }
      if (!mine.length) return f
      const seen = same ? new Set([...f.seen, ...(f.lit || [])]) : new Set()
      return { lead: m.lead || null, lit: new Set(mine), seen, click: m.type === 'rcn-follow' }
    }
    // How strongly to draw one thing: lit full, seen half, the rest faded
    // (less faded after a click than in a walk).
    R.op = function (f, id) {
      if (!f || !f.lit || f.lit.has(id)) return 1
      if (f.seen.has(id)) return 0.42
      return f.click ? 0.3 : 0.13
    }
    // Whole or Step, item by item (Nov 17 2026), the same choice as the explorer's
    // panes (tools/rcn-together.html). Step: a walk — this item's or one it
    // follows — zooms the item to each step. Whole: the item shows the whole
    // timeline, map or drawing and stays where you put it; steps light things in
    // place, and you pan and zoom by hand. A click elsewhere still brings the item
    // to what was clicked. ⤢ shows the whole thing again. Each kind of item
    // (timeline, map, sketch) remembers its last choice in this browser.
    const FRAME_KEY = 'rcnLineupFrame'
    const frameSaved = () => { try { return JSON.parse(localStorage.getItem(FRAME_KEY)) || {} } catch (e) { return {} } }
    R.frame = el => el.rcnFrame || (el.rcnFrame = frameSaved()[el.rcnKind] === 'whole' ? 'whole' : 'step')
    R.whole = el => R.frame(el) === 'whole'
    const frameHTML = fr => {
      const b = 'font:inherit;font-size:12px;border:0;padding:2px 8px;cursor:pointer;'
      const on = 'background:#4f46e5;color:#fff;', off = 'background:#fff;color:#334155;'
      return `<button data-fr="whole" style="${b}${fr === 'whole' ? on : off}" title="Show the whole thing; a walk lights things where they are and leaves the view to you. Drag to pan, pinch or ⌘-scroll to zoom.">Whole</button>` +
        `<button data-fr="step" style="${b}border-left:1px solid #cbd5e1;${fr === 'step' ? on : off}" title="Zoom in on each step of a walk">Step</button>` +
        (fr === 'whole' ? `<button data-fr="fit" style="${b}border-left:1px solid #cbd5e1;${off}" title="Show the whole thing again">⤢</button>` : '')
    }
    // The switch, for an item's button row. kind: 'timeline' | 'map' | 'sketch'.
    R.frameSwitch = kind => `<span class="rcn-frame" data-kind="${kind}" style="display:inline-flex;vertical-align:middle;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden" role="group" aria-label="During a walk"></span>`
    // Wire an item's switch. fn(frame, fit) redraws the item for the new choice.
    R.bindFrame = function (el, kind, fn) {
      el.rcnKind = kind
      const draw = () => el.querySelectorAll('.rcn-frame').forEach(s => { s.innerHTML = frameHTML(R.frame(el)) })
      draw()
      if (el.rcnFrameBound) { el.rcnFrameFn = fn; return }
      el.rcnFrameBound = true; el.rcnFrameFn = fn
      el.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('.rcn-frame button')
        if (!b) return
        e.stopPropagation()
        const v = b.dataset.fr, was = R.frame(el)
        if (v !== 'fit') {
          el.rcnFrame = v
          const s = frameSaved(); s[kind] = v
          try { localStorage.setItem(FRAME_KEY, JSON.stringify(s)) } catch (err) {}
        }
        el.querySelectorAll('.rcn-frame').forEach(s => { s.innerHTML = frameHTML(R.frame(el)) })
        if (v === 'fit' || v !== was) try { el.rcnFrameFn(R.frame(el), v === 'fit') } catch (err) { console.warn('rcn-frame:', err) }
      })
    }
    // Hand pan and zoom on an element, for items without their own (the timeline
    // and the drawing; the map has Leaflet's). Only while on() says so. Drag pans,
    // pinch or ⌘/Ctrl-scroll zooms about the pointer, double-click shows the whole.
    // A drag swallows the click that ends it, so it never counts as a click on a box.
    // h: {on(), pan(dxPx, dyPx), zoom(factor, xPx, yPx), reset()}; positions are
    // relative to the element's top-left corner.
    R.handView = function (box, h) {
      if (box.rcnHand) { box.rcnHand = h; return }
      box.rcnHand = h
      let drag = null, moved = false
      box.addEventListener('pointerdown', e => {
        if (!box.rcnHand.on() || e.button !== 0) return
        drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; moved = false
      })
      box.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y
        if (!moved && Math.hypot(dx, dy) < 4) return
        if (!moved) { moved = true; try { box.setPointerCapture(e.pointerId) } catch (err) {} box.style.cursor = 'grabbing' }
        drag.x = e.clientX; drag.y = e.clientY
        box.rcnHand.pan(dx, dy)
      })
      const up = () => { if (drag) { drag = null; box.style.cursor = '' } }
      box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up)
      box.addEventListener('click', e => { if (moved) { moved = false; e.stopPropagation(); e.preventDefault() } }, true)
      box.addEventListener('wheel', e => {
        if (!box.rcnHand.on() || !(e.ctrlKey || e.metaKey)) return   // a plain scroll still scrolls the wiki page
        e.preventDefault()
        const r = box.getBoundingClientRect()
        box.rcnHand.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002) * (e.ctrlKey ? 10 : 1)), e.clientX - r.left, e.clientY - r.top)   // a pinch arrives as ctrl+wheel in small steps
      }, { passive: false })
      box.addEventListener('dblclick', e => { if (box.rcnHand.on()) { e.preventDefault(); e.stopPropagation(); box.rcnHand.reset() } }, true)
    }
    // Hover text on or off for the whole lineup (Nov 17 2026): the text that pops
    // up when the pointer rests on a bar, a point or a box, in every timeline, map
    // and drawing item at once. Off suits a room watching a walk, where a stray
    // pointer keeps covering the picture. Any item's 💬 button flips it for all;
    // remembered in this browser. body.rcn-lineup-nohover hides the map's
    // tooltips; the timeline and the drawing ask R.hoverOff() and redraw.
    const HOVER_KEY = 'rcnLineupHover', hoverFns = []
    R.hoverOff = () => document.body.classList.contains('rcn-lineup-nohover')
    const hoverHTML = () => {
      const off = R.hoverOff()
      return `💬 Hover text: ${off ? 'off' : 'on'}`
    }
    R.hoverSwitch = () => `<button class="rcn-hover" aria-pressed="${!R.hoverOff()}" style="cursor:pointer;font-size:12px;padding:2px 8px;${R.hoverOff() ? 'color:#64748b;text-decoration:line-through;' : ''}" title="The text that pops up when the pointer rests on a bar, a point or a box, in every timeline, map and drawing on these pages. Turn it off when a room is watching a walk.">${hoverHTML()}</button>`
    // fn(on) redraws an item for the new setting; el is the item, so a removed item is let go.
    R.onHover = (el, fn) => { for (let i = hoverFns.length - 1; i >= 0; i--) if (hoverFns[i].el === el || !document.contains(hoverFns[i].el)) hoverFns.splice(i, 1); hoverFns.push({ el, fn }) }
    const hoverApply = off => {
      document.body.classList.toggle('rcn-lineup-nohover', off)
      document.querySelectorAll('.rcn-hover').forEach(b => { b.outerHTML = R.hoverSwitch() })
      hoverFns.forEach(h => { if (document.contains(h.el)) try { h.fn(!off) } catch (e) { console.warn('rcn-hover:', e) } })
    }
    {
      const css = document.createElement('style')
      css.textContent = 'body.rcn-lineup-nohover .rcnmap .leaflet-tooltip{display:none!important}'
      document.head.appendChild(css)
      let off = false
      try { off = localStorage.getItem(HOVER_KEY) === 'off' } catch (e) {}
      const go = () => document.body.classList.toggle('rcn-lineup-nohover', off)
      if (document.body) go(); else document.addEventListener('DOMContentLoaded', go)
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('.rcn-hover')
        if (!b) return
        e.stopPropagation()
        const nowOff = !R.hoverOff()
        try { localStorage.setItem(HOVER_KEY, nowOff ? 'off' : 'on') } catch (err) {}
        hoverApply(nowOff)
      }, true)
      // Another tab of this wiki flipped it: follow.
      window.addEventListener('storage', e => { if (e.key === HOVER_KEY) hoverApply(e.newValue === 'off') })
    }
    // "⧉ Open together": the Time Place Causality Explorer on an item's set file
    // (item.set). A bare file name lives in the site's /assets/NDC/ folder beside
    // the explorer and the full tools; a full address may point anywhere, and the
    // explorer is then looked for in that set's own folder. A local wiki opens the
    // working copy on :8765.
    R.together = function (set) {
      const local = /(^|\.)localhost$/.test(location.hostname)
      const s = new URL(set, location.origin + '/assets/NDC/')
      const page = local ? 'http://localhost:8765/tools/rcn-together.html' : new URL('rcn-together.html', s).href
      return page + '?set=' + encodeURIComponent(new URL(page).origin === s.origin ? s.pathname : s.href)
    }
    R.togetherButton = item => item && typeof item.set === 'string' && item.set.trim()
      ? '<button class="rcn-together" style="cursor:pointer;font-size:12px;padding:2px 8px" title="Open this with its timeline, map and sketch side by side in the Time Place Causality Explorer">⧉ Open together ↗</button>'
      : ''
    R.openTogether = item => { const w = window.open(R.together(item.set.trim()), 'rcntogether'); if (w) try { w.focus() } catch (e) {} }
    return R
  })()
  // END rcn-lineup-follow

  // BEGIN rcn-record — pasted from tools/rcn-record.js by tools/paste-lineup-follow.js. Edit that file, never this block.
/* rcn-record.js — record walks as a video file to share.
 *
 * ONE SOURCE. tools/paste-switch.js pastes this file into the Graph Tool, the
 * Map, the Timeline and the Time Place Causality Explorer (rcn-together.html),
 * between BEGIN/END marker lines, and tools/paste-lineup-follow.js pastes it
 * into the three wiki plugins. Edit this file, then run both:
 *   node tools/paste-switch.js && node tools/paste-lineup-follow.js
 *
 * WHAT THE READER DOES. In a tool's list of walks, each walk has a "● Video"
 * button. In the Explorer, the header has "● Record video". The panel then:
 *
 *   1. lists every walk there is to record (in the Explorer, the walks of all
 *      three panes; on a wiki page, the walks of every item in the lineup).
 *      Tick the ones to record and put them in order with ↑ ↓;
 *   2. asks Chrome to share this tab (the picture), and the computer's sound
 *      and the microphone when ticked;
 *   3. says "Ready". ▶ Begin starts the first walk, and recording begins with
 *      its first step. Each walk follows the last by itself.
 *
 * KNOWING IT IS RECORDING. While recording, a small window stays on top of
 * everything (Chrome's Document Picture-in-Picture). It is not in the video.
 * It shows a red ● REC with the time, which walk and step is playing, and:
 *   ❚❚ Pause   — stops the walk, not the recording: people talk, and with the
 *                microphone ticked their voices are in the video. ▶ Go on
 *                carries on: the step again if it was cut off, else the next.
 *   ▶| Next walk, ■ Stop (and save).
 * Space in that window pauses and goes on. The tab's title starts with
 * "● REC" too. Where Chrome can't open the small window, the same controls
 * sit in the corner of the page, and are then in the video.
 *
 * It stops by itself a moment after the last walk's last step has been read
 * (unless paused: then it waits for ▶ Go on or ■ Stop), when a walk is closed
 * (✕ or Esc), or when Chrome's "Stop sharing" is clicked. The video downloads
 * as  <walk name> — <date>.mp4      (.webm where Chrome can't write .mp4)
 *
 * WHAT A TOOL PROVIDES. Its walks, as RCNRecord.walks (a wiki plugin puts the
 * same on its item element as el.rcnWalks):
 *   { label: 'Timeline',
 *     list()        → the walks' names, in the tool's order
 *     start(i)      → play walk i from its first step
 *     pause()       → stop the walk where it is
 *     resume(again) → play on; again = it was cut off mid-step, so say that step again
 *     playing()     → true while the walk is moving by itself }
 * The Explorer sets RCNRecord.sources to a function giving [{label, walks}]
 * for its panes.
 *
 * WHAT IS IN THE PICTURE. The whole tab, minus the ⇄ bar and this file's own
 * panels, fitted onto a 1920 × 1080 frame (see hdFrame: one fixed size is
 * what lets Chrome write an MP4 that QuickTime opens). In the Explorer, only
 * the three panes (Chrome's Region Capture crops off the header). A pane
 * popped out to its own window is not in the Explorer's video.
 *
 * WHAT IS IN THE SOUND. The computer's own sound when "Record the computer's
 * sound" is ticked (the default): a second share, of the Entire Screen with
 * "Also share system audio", whose picture is thrown away. That is the only
 * way to catch the Mac's own computer voice, which macOS speaks outside the
 * tab (Marc's first walk video, Nov 18 2026, was silent for that reason).
 * Skipped, the tab's own sound is used: recorded and AI voices only. The
 * microphone box mixes in the room. A meter on the mix warns, when the video
 * is saved, if the sound stayed silent.
 *
 * HOW IT KNOWS WHERE THE WALK IS. It listens for the walk messages of
 * tools/rcn-switch.js: { type:'rcn-walk' } for each step and for the end, and
 * { type:'rcn-walk-done' } when the last step has been read. They come from
 * this window (the 'rcn-walk-local' event), from frames (the Explorer's
 * panes), and over the BroadcastChannel 'rcn-follow' (other tabs).
 *
 * Needs Chrome or Edge (getDisplayMedia with preferCurrentTab). In a frame the
 * buttons don't show: the page around the frame records instead.
 *
 * Marc Pierson with Claude Opus 5.5, Nov 2026. MIT licence.
 */
;(function () {   // the leading ; keeps it safe after code written without semicolons
  if (window.RCNRecord) return;   // the wiki plugins each carry a copy; the first one serves the page
  var R = window.RCNRecord = {
    can: !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder) && window.top === window,
    cropEl: null,      // function returning the element to crop the video to (the Explorer's panes), or null for the whole tab
    walks: null,       // this tool's walks (see WHAT A TOOL PROVIDES)
    sources: null,     // function → [{label, walks}]: a page holding several tools (the Explorer)
    choose: choose,    // choose({walks, walk, crop}): the panel, with that walk ticked first
    open: open,        // older plugin copies: open(startFn, name) records the one walk startFn starts
    stop: function () { stop(false); }
  };
  var cur = null;      // { state:'armed'|'rec', q, k, paused, after, ... }
  var TAIL = 2500;     // ms of picture kept after the last step of the last walk has been read
  var GAP = 2000;      // ms between one walk's last step and the next walk's first

  function css(doc) {
    doc = doc || document;
    if (doc.getElementById('rcn-rec-css')) return;
    var s = doc.createElement('style'); s.id = 'rcn-rec-css';
    s.textContent =
      '#rcn-rec-panel{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:100001;width:min(480px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;' +
      'background:#fff;color:#1e293b;border-radius:12px;box-shadow:0 8px 40px rgba(0,0,0,.35);padding:18px 20px;font:14px/1.45 system-ui,sans-serif}' +
      '#rcn-rec-panel h3{margin:0 0 8px;font-size:16px}#rcn-rec-panel p{margin:0 0 10px}#rcn-rec-panel .small{font-size:12.5px;color:#475569}' +
      '#rcn-rec-panel label.opt{display:flex;gap:8px;align-items:flex-start;margin:4px 0 12px;cursor:pointer}' +
      '#rcn-rec-panel .row{display:flex;gap:8px;justify-content:flex-end;margin-top:6px}' +
      '#rcn-rec-panel button,#rcn-rec-wait button{font:inherit;border:1px solid #cbd5e1;background:#fff;color:#1e293b;border-radius:8px;padding:6px 14px;cursor:pointer}' +
      '#rcn-rec-panel button.go{background:#b91c1c;border-color:#b91c1c;color:#fff;font-weight:600}#rcn-rec-panel button:disabled{opacity:.4;cursor:default}' +
      '#rcn-rec-panel .walks{border:1px solid #e2e8f0;border-radius:8px;margin:0 0 12px;max-height:240px;overflow:auto}' +
      '#rcn-rec-panel .wr{display:flex;align-items:center;gap:6px;padding:4px 8px;border-top:1px solid #f1f5f9}#rcn-rec-panel .wr:first-child{border-top:0}' +
      '#rcn-rec-panel .wr.on{background:#fef2f2}#rcn-rec-panel .wr label{flex:1;display:flex;gap:8px;align-items:center;cursor:pointer;min-width:0}' +
      '#rcn-rec-panel .wr .num{display:inline-block;min-width:1.4em;text-align:center;font-weight:700;color:#b91c1c}' +
      '#rcn-rec-panel .wr .src{color:#64748b;font-size:12px}#rcn-rec-panel .wr button{padding:1px 8px;font-size:13px}' +
      '#rcn-rec-wait,#rcn-rec-toast{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:100001;background:#fff;color:#1e293b;' +
      'border-radius:10px;box-shadow:0 2px 14px rgba(0,0,0,.3);padding:8px 14px;font:13px system-ui,sans-serif;display:flex;gap:10px;align-items:center}' +
      '#rcn-rec-wait b{color:#b91c1c}' +
      // The controls: in the small on-top window, or in the page's corner where that can't open.
      '.rcn-ctl{font:14px/1.35 system-ui,sans-serif;color:#1e293b;background:#fff;padding:10px 12px;box-sizing:border-box}' +
      '#rcn-rec-ctl{position:fixed;right:12px;bottom:12px;z-index:100002;width:340px;border-radius:12px;box-shadow:0 4px 24px rgba(0,0,0,.35)}' +
      '.rcn-ctl .top{display:flex;align-items:center;gap:8px;font-weight:700}' +
      '.rcn-ctl .dot{width:14px;height:14px;border-radius:50%;background:#dc2626;flex:none}' +
      '.rcn-ctl.live .dot{animation:rcnblink 1.2s step-start infinite}.rcn-ctl.held .dot{background:#f59e0b}.rcn-ctl.ready .dot{background:#94a3b8}' +
      '@keyframes rcnblink{50%{opacity:.25}}' +
      '.rcn-ctl .rec{color:#b91c1c;letter-spacing:.04em}.rcn-ctl.held .rec{color:#b45309}.rcn-ctl.ready .rec{color:#475569}' +
      '.rcn-ctl .time{font-variant-numeric:tabular-nums;margin-left:auto;font-weight:600}' +
      '.rcn-ctl .what{margin:6px 0 2px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.rcn-ctl .note{font-size:12.5px;color:#475569;min-height:2.6em}.rcn-ctl.held .note{color:#92400e}' +
      '.rcn-ctl .btns{display:flex;gap:6px;margin-top:8px}' +
      '.rcn-ctl button{font:inherit;font-size:13px;border:1px solid #cbd5e1;background:#fff;color:#1e293b;border-radius:8px;padding:6px 10px;cursor:pointer}' +
      '.rcn-ctl button.main{flex:1;font-weight:700;background:#1e293b;border-color:#1e293b;color:#fff}' +
      '.rcn-ctl button.main.go{background:#15803d;border-color:#15803d}' +
      '.rcn-ctl button.stop{color:#b91c1c;border-color:#fca5a5}' +
      '.rcn-ctl .inv{font-size:11px;color:#94a3b8;margin-top:6px}' +
      'body.rcn-recording #rcn-switch,body.rcn-recording #rcn-rec-toast{display:none!important}';
    doc.head.appendChild(s);
  }
  function el(id) { return document.getElementById(id); }
  function drop(id) { var e = el(id); if (e) e.remove(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toast(msg, ms) {
    css(); drop('rcn-rec-toast');
    var t = document.createElement('div'); t.id = 'rcn-rec-toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { if (t.parentNode) t.remove(); }, ms || 6000);
  }
  function pref(key, v, dflt) {
    try { if (v === undefined) { var x = localStorage.getItem(key); return x === null ? dflt : x === '1'; } localStorage.setItem(key, v ? '1' : '0'); } catch (e) {}
    return dflt;
  }
  function micPref(v) { return pref('rcnRecordMic', v, false); }
  function sysPref(v) { return pref('rcnRecordSystem', v, true); }
  function clock(ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  // ── Which walks there are ─────────────────────────────────────────────
  // [{label, walks, page}] — the Explorer's panes, a wiki lineup's items, or this tool.
  function sources() {
    var out = [];
    try { if (R.sources) out = R.sources() || []; } catch (e) { console.warn('rcn-record: sources', e); }
    if (!out.length) {
      var items = document.querySelectorAll('.item'), pages = [];
      for (var j = 0; j < items.length; j++) if (items[j].rcnWalks) {
        var pg = items[j].closest('.page'), h = pg && pg.querySelector('h1');
        out.push({ label: items[j].rcnWalks.label || 'Walks', walks: items[j].rcnWalks, page: pg, title: h ? h.textContent.trim() : '' });
        if (pg && pages.indexOf(pg) < 0) pages.push(pg);
      }
      if (pages.length > 1) out.forEach(function (s) { if (s.title) s.label += ' · ' + s.title; });
    }
    if (!out.length && R.walks) out.push({ label: R.walks.label || '', walks: R.walks });
    return out.filter(function (s) { try { return s.walks && s.walks.list().length; } catch (e) { return false; } });
  }

  // ── The panel: which walks, in which order, and what sound ────────────
  function choose(o) {
    o = o || {};
    if (!R.can) { toast('Recording a video needs Chrome or Edge, with the tool open in its own tab.'); return; }
    if (cur) { toast('Already recording — use the small ● REC window to stop.'); return; }
    var rows = [], first = null, srcs = sources(), many = srcs.length > 1;
    srcs.forEach(function (s) {
      s.walks.list().forEach(function (name, i) {
        var r = { walks: s.walks, i: i, name: name || 'Walk ' + (i + 1), label: many ? s.label : '', page: s.page || null, on: false };
        if (!first && o.walk != null && i === +o.walk && (!o.walks || o.walks === s.walks)) { r.on = true; first = r; } else rows.push(r);
      });
    });
    if (first) rows.unshift(first);
    if (!rows.length) { toast('There are no walks here to record yet.'); return; }
    if (rows.length === 1) rows[0].on = true;
    panel(rows, o.crop || R.cropEl);
  }
  function open(startFn, name) {   // one walk, started by startFn (the older plugins' call)
    if (!R.can) { toast('Recording a video needs Chrome or Edge, with the tool open in its own tab.'); return; }
    if (cur) { toast('Already recording — use the small ● REC window to stop.'); return; }
    panel([{ walks: startFn ? { start: startFn } : null, i: 0, name: name || '', label: '', on: true, fixed: true }], R.cropEl);
  }
  function panel(rows, crop) {
    css(); drop('rcn-rec-panel');
    var p = document.createElement('div'); p.id = 'rcn-rec-panel';
    var fixed = rows.length === 1 && rows[0].fixed;
    function list() {
      var n = 0;
      return '<div class="walks">' + rows.map(function (r, k) {
        return '<div class="wr' + (r.on ? ' on' : '') + '"><label><input type="checkbox" data-k="' + k + '"' + (r.on ? ' checked' : '') + '>' +
          '<span class="num">' + (r.on ? ++n : '') + '</span><span>' + (r.label ? '<span class="src">' + esc(r.label) + ' — </span>' : '') + esc(r.name) + '</span></label>' +
          '<button data-up="' + k + '" title="Earlier"' + (k ? '' : ' disabled') + '>↑</button><button data-dn="' + k + '" title="Later"' + (k < rows.length - 1 ? '' : ' disabled') + '>↓</button></div>';
      }).join('') + '</div>';
    }
    function draw(focusSel) {
      var on = rows.filter(function (r) { return r.on; }).length;
      var s0 = el('rcn-rec-sys'), m0 = el('rcn-rec-mic'), sys = s0 ? s0.checked : sysPref(), mic = m0 ? m0.checked : micPref();
      p.innerHTML =
        '<h3>● Record ' + (fixed ? (rows[0].name ? '“' + esc(rows[0].name) + '”' : 'a walk') : 'walks') + ' as a video</h3>' +
        (fixed ? '' : '<p>Tick the walks to record. They play in this order, one after another; ↑ ↓ change the order.</p>' + list()) +
        '<label class="opt"><input type="checkbox" id="rcn-rec-sys"' + (sys ? ' checked' : '') + '> <span>Record the computer’s sound' +
        '<br><span class="small">Needed for the computer voice. Chrome asks a second time: choose <b>Entire Screen</b> and turn on <b>Also share system audio</b>. Only the sound is kept; the picture comes from this tab.</span></span></label>' +
        '<label class="opt"><input type="checkbox" id="rcn-rec-mic"' + (mic ? ' checked' : '') + '> <span>Record the room (microphone)' +
        '<br><span class="small">So people’s voices are in the video — talking over the walk, or while it is paused.</span></span></label>' +
        '<p class="small">While recording, a small ● REC window stays on top, with ❚❚ Pause' + (fixed ? '' : ', Next walk') + ' and Stop. Pausing stops the walk, not the recording.</p>' +
        '<div class="row"><button data-x>Cancel</button><button class="go" data-go' + (on ? '' : ' disabled') + '>● Start recording' + (on > 1 ? ' ' + on + ' walks' : '') + '</button></div>';
      var f = p.querySelector(focusSel || '[data-go]'); if (f && !f.disabled) f.focus();
    }
    document.body.appendChild(p); draw();
    p.addEventListener('change', function (ev) {
      var k = ev.target.getAttribute('data-k'); if (k == null) return;
      rows[+k].on = ev.target.checked; draw('[data-k="' + k + '"]');
    });
    p.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-x')) { p.remove(); return; }
      var up = b.getAttribute('data-up'), dn = b.getAttribute('data-dn');
      if (up != null || dn != null) {
        var k = +(up != null ? up : dn), j = up != null ? k - 1 : k + 1, t = rows[k];
        rows[k] = rows[j]; rows[j] = t;
        draw('[data-' + (up != null ? 'up' : 'dn') + '="' + j + '"]');
        return;
      }
      if (!b.hasAttribute('data-go')) return;
      var mic = el('rcn-rec-mic').checked, sys = el('rcn-rec-sys').checked; micPref(mic); sysPref(sys); p.remove();
      var q = rows.filter(function (r) { return r.on; });
      // Walks from items on different wiki pages: the picture is the whole lineup.
      var pages = q.map(function (r) { return r.page; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
      if (pages.length > 1 && document.querySelector('.main')) crop = function () { return document.querySelector('.main'); };
      arm(q, mic, sys, crop);
    });
    p.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); p.remove(); } });
  }

  // ── Share the tab and the sound ───────────────────────────────────────
  // Sound, in order of preference:
  //   the computer's sound (system audio, from a second share of the Entire
  //     Screen: the only way to hear the Mac's own voice, which macOS speaks
  //     outside the tab; it already holds the tab's sound, so the tab's is
  //     then left out, or recorded voices would play twice);
  //   else the tab's sound (recorded and AI voices only);
  //   plus the microphone when ticked.
  // Each share needs its own click (Chrome's rule), hence the second button,
  // and the small on-top window needs one more: ▶ Begin.
  function arm(q, mic, sys, crop) {
    var ds, ss = null, ms = null;
    navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 }, audio: { suppressLocalAudioPlayback: false },
      preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude', systemAudio: 'exclude'
    }).then(function (s) {
      ds = s;
      var vt = ds.getVideoTracks()[0], target = crop && crop();
      if (target && window.CropTarget && vt.cropTo)
        return CropTarget.fromElement(target).then(function (ct) { return vt.cropTo(ct); }).catch(function (e) { console.warn('rcn-record: crop', e); });
    }).then(function () {
      if (sys) return askSystem().then(function (s) { ss = s; });
    }).then(function () {
      if (mic) return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (m) { ms = m; })
        .catch(function () { toast('The microphone was refused; recording without it.'); });
    }).then(function () {
      var vt = ds.getVideoTracks()[0], frame = hdFrame(vt), tracks = [frame.track], ins = [], from = [];
      if (ss && ss.getAudioTracks().length) { ins.push(new MediaStream(ss.getAudioTracks())); from.push('computer'); }
      else if (ds.getAudioTracks().length) { ins.push(new MediaStream(ds.getAudioTracks())); from.push('tab'); }
      if (ms) { ins.push(ms); from.push('microphone'); }
      // Every source goes through one mixer, with a meter, so a silent video can be told apart.
      var ctx = new AudioContext(), dest = ctx.createMediaStreamDestination(), meter = ctx.createAnalyser();
      meter.fftSize = 2048; meter.connect(dest);
      ins.forEach(function (st) { ctx.createMediaStreamSource(st).connect(meter); });
      if (ins.length) tracks.push(dest.stream.getAudioTracks()[0]);
      cur = { state: 'armed', ds: ds, ss: ss, mic: ms, ctx: ctx, meter: meter, peak: 0, frame: frame, stream: new MediaStream(tracks),
              q: q, k: -1, paused: false, again: false, after: null, timer: null, hold: 0, step: '',
              name: q.length > 1 ? q[0].name + ' and ' + (q.length - 1) + ' more' : q[0].name || null,
              chunks: [], from: from, title: document.title };
      document.title = '● REC — ' + cur.title;
      if (sys && !(ss && ss.getAudioTracks().length))
        toast(ss ? 'No computer sound came through. Check that “Also share system audio” is on, and that macOS lets Chrome record system audio (System Settings › Privacy & Security › Screen & System Audio Recording; then quit and reopen Chrome). Recording ' + (from.length ? 'the ' + from.join(' and ') : 'no sound') + '.'
                 : 'Recording without the computer’s sound' + (from.length ? ' — the ' + from.join(' and ') + ' only.' : '.'), 9000);
      vt.addEventListener('ended', function () { stop(false); });   // Chrome's "Stop sharing"
      ready();
      // A walk that never comes: give the tab back after two minutes.
      setTimeout(function () { if (cur && cur.state === 'armed') { stop(true); toast('No walk started, so nothing was recorded.'); } }, 120000);
    }).catch(function (e) {
      [ds, ss, ms].forEach(function (st) { if (st) st.getTracks().forEach(function (t) { t.stop(); }); });
      drop('rcn-rec-panel'); cur = null;
      if (e && e.name === 'NotAllowedError') toast('Not recorded: sharing this tab was cancelled.');
      else { console.warn('rcn-record', e); toast('Could not start recording: ' + (e && e.message || e)); }
    });
  }
  // The second share, for the computer's sound. Resolves to the stream, or null
  // (skipped, cancelled, or this Chrome can't share system audio).
  function askSystem() {
    return new Promise(function (done) {
      css(); drop('rcn-rec-panel');
      var p = document.createElement('div'); p.id = 'rcn-rec-panel';
      p.innerHTML = '<h3>🔊 Now the computer’s sound</h3>' +
        '<p>In Chrome’s box, choose <b>Entire Screen</b> and turn on <b>Also share system audio</b>. Only the sound is used.</p>' +
        '<p class="small">The first time, macOS may ask to let Chrome record the screen and system audio (System Settings › Privacy &amp; Security). After allowing it, quit and reopen Chrome.</p>' +
        '<div class="row"><button data-x>Skip</button><button class="go" data-go>🔊 Share the computer’s sound</button></div>';
      document.body.appendChild(p);
      p.querySelector('[data-go]').focus();
      p.addEventListener('click', function (ev) {
        if (ev.target.closest('[data-x]')) { p.remove(); done(null); return; }
        if (!ev.target.closest('[data-go]')) return;
        p.remove();
        navigator.mediaDevices.getDisplayMedia({
          video: true, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          systemAudio: 'include', selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'include', surfaceSwitching: 'exclude'
        }).then(function (s) {
          s.getVideoTracks().forEach(function (t) { t.enabled = false; });   // the picture is the tab's; this share is for its sound
          done(s);
        }, function (e) { console.warn('rcn-record: system audio', e); done(null); });
      });
    });
  }
  // Everything is shared. ▶ Begin opens the small on-top window (its own
  // click: Chrome's rule again) and starts the first walk.
  function ready() {
    css(); drop('rcn-rec-panel');
    var c = cur, q = c.q, p = document.createElement('div'); p.id = 'rcn-rec-panel';
    var noStart = q.length === 1 && !q[0].walks, mic = c.from.indexOf('microphone') >= 0;
    p.innerHTML = '<h3>● Ready to record</h3>' +
      '<p>' + (noStart ? 'After ▶ Begin, start the walk; recording begins with its first step.'
        : q.length > 1 ? 'The ' + q.length + ' walks play one after another. Recording begins with the first step of “' + esc(q[0].name) + '”.'
        : 'Recording begins with the walk’s first step.') + '</p>' +
      '<p class="small">A small ● REC window will stay on top of everything, with ❚❚ Pause, ' + (q.length > 1 ? 'Next walk ' : '') + 'and Stop. It is not in the video. ' +
      (mic ? 'Pause the walk whenever the room wants to talk: the microphone keeps recording.' : 'The microphone is off, so talk while paused is not recorded.') + '</p>' +
      '<div class="row"><button data-x>Cancel</button><button class="go" data-go>▶ Begin</button></div>';
    document.body.appendChild(p);
    p.querySelector('[data-go]').focus();
    p.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-x]')) { p.remove(); stop(true); toast('Not recorded.'); return; }
      if (!ev.target.closest('[data-go]')) return;
      p.remove();
      var dp = window.documentPictureInPicture, w = null;
      try { if (dp) w = dp.requestWindow({ width: 360, height: 196 }); } catch (e) { w = null; }
      Promise.resolve(w).catch(function (e) { console.warn('rcn-record: on-top window', e); return null; }).then(function (pip) {
        if (cur !== c) { if (pip) pip.close(); return; }
        controls(pip);
        if (noStart) waiting(); else next();
      });
    });
  }
  function waiting() {
    css(); drop('rcn-rec-wait');
    var w = document.createElement('div'); w.id = 'rcn-rec-wait';
    w.innerHTML = '<span><b>●</b> Ready to record — start a walk</span><button>Cancel</button>';
    w.querySelector('button').onclick = function () { stop(true); };
    document.body.appendChild(w);
  }

  // ── The walks, one after another ──────────────────────────────────────
  function walk() { return cur && cur.k >= 0 && cur.q[cur.k] ? cur.q[cur.k].walks : null; }
  function playing() { var w = walk(); try { return !!(w && w.playing && w.playing()); } catch (e) { return false; } }
  function next() {
    if (!cur) return;
    clearTimeout(cur.timer); cur.after = null; cur.paused = false; cur.again = false;
    if (cur.k + 1 >= cur.q.length) { stop(false); return; }
    var w0 = walk(); if (w0 && w0.pause) try { w0.pause(); } catch (e) {}
    cur.k++; cur.step = '';
    cur.hold = Date.now() + 2500;   // the walk before may close as this one starts: no reason to stop
    var r = cur.q[cur.k];
    try { r.walks.start(r.i); } catch (e) { console.warn('rcn-record: start', e); }
    draw();
  }
  // What happens once a walk's last step has been read: the next walk, or the end.
  function later(what, ms) {
    cur.after = what; clearTimeout(cur.timer);
    if (!cur.paused) cur.timer = setTimeout(then, ms);
    draw();
  }
  function then() { if (!cur) return; var a = cur.after; cur.after = null; if (a === 'next') next(); else if (a === 'end') stop(false); }
  function pause() {
    if (!cur || cur.paused) return;
    cur.paused = true; clearTimeout(cur.timer);
    var w = walk(), pl = playing();
    cur.again = pl;
    if (pl && w.pause) try { w.pause(); } catch (e) {}
    draw();
  }
  function goOn() {
    if (!cur) return;
    var was = cur.paused; cur.paused = false;
    if (cur.after) { then(); return; }
    var w = walk();
    if (w && w.resume) try { w.resume(was && cur.again); } catch (e) { console.warn(e); }
    cur.again = false; draw();
  }
  // The big button: Pause while the walk moves, Hold while the next walk or the end
  // is about to come, Go on while held or while the walk waits (an "over to you" step).
  function toggle() {
    if (!cur || cur.state !== 'rec') return;
    if (cur.paused) goOn(); else if (cur.after) pause(); else if (playing()) pause(); else goOn();
  }

  // ── The controls: ● REC, the time, Pause / Go on, Next walk, Stop ─────
  function controls(pip) {
    var c = cur; if (!c) return;
    var doc = pip ? pip.document : document, host;
    css(doc);
    if (pip) { doc.title = '● REC'; doc.body.style.margin = '0'; doc.body.style.background = '#fff'; host = doc.createElement('div'); doc.body.appendChild(host); }
    else { drop('rcn-rec-ctl'); host = document.createElement('div'); host.id = 'rcn-rec-ctl'; document.body.appendChild(host); }
    host.className = 'rcn-ctl ready';
    host.innerHTML = '<div class="top"><span class="dot"></span><span class="rec">READY</span><span class="time">0:00</span></div>' +
      '<div class="what"></div><div class="note"></div>' +
      '<div class="btns"><button class="main" data-p>❚❚ Pause</button><button data-n title="Skip to the next walk">▶| Next walk</button><button class="stop" data-s title="Stop recording and save the video">■ Stop</button></div>' +
      (pip ? '' : '<div class="inv">This box is in the video (Chrome could not open the small on-top window).</div>');
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b || cur !== c) return;
      if (b.hasAttribute('data-p')) toggle();
      else if (b.hasAttribute('data-n')) next();
      else if (b.hasAttribute('data-s')) { var w = walk(); if (w && w.pause) try { w.pause(); } catch (e) {} stop(false); }   // ■ Stop leaves the walk paused, not playing on
      b.blur();
    });
    // Space in the small window. (In the page, Space already belongs to the walk.)
    if (pip) doc.addEventListener('keydown', function (ev) {
      if (cur !== c || ev.key !== ' ') return;
      ev.preventDefault(); toggle();
    });
    c.ctl = { pip: pip, host: host };
    if (pip) pip.addEventListener('pagehide', function () {   // the small window was closed: keep the controls, in the page
      if (cur === c && c.ctl && c.ctl.pip === pip) { c.ctl = null; controls(null); }
    });
    clearInterval(c.tick); c.tick = setInterval(draw, 250);
    draw();
  }
  function draw() {
    var c = cur; if (!c || !c.ctl) return;
    var h = c.ctl.host, q = c.q, r = q[c.k], live = c.state === 'rec', pl = playing(), last = c.k >= q.length - 1, mic = c.from.indexOf('microphone') >= 0;
    var st = !live ? 'ready' : c.paused || (!pl && !c.after) ? 'held' : 'live';
    if (h.className !== 'rcn-ctl ' + st) h.className = 'rcn-ctl ' + st;
    function set(sel, t) { var e = h.querySelector(sel); if (e && e.textContent !== t) e.textContent = t; }
    set('.rec', !live ? 'READY' : c.paused ? 'REC · PAUSED' : 'REC');
    set('.time', live ? clock(Date.now() - c.t0) : '0:00');
    set('.what', r ? (q.length > 1 ? 'Walk ' + (c.k + 1) + ' of ' + q.length + ': ' : '') + (r.label ? r.label + ' — ' : '') + (c.step || r.name) : c.step || 'Start a walk');
    set('.note', !live ? 'Waiting for the walk’s first step…'
      : c.paused ? 'The walk is paused; the recording goes on' + (mic ? ' and hears the room. Talk, then ▶ Go on.' : ' (the microphone is off). ▶ Go on carries on.')
      : c.after === 'next' ? 'The next walk starts in a moment. ❚❚ Hold to talk first.'
      : c.after === 'end' ? 'Finishing — the video saves in a moment. ❚❚ Hold to keep recording.'
      : !pl ? 'The walk is waiting for you. ▶ Go on when ready.' : 'Space or ❚❚ pauses the walk so people can talk.');
    var p = h.querySelector('[data-p]'), w = walk();
    var label = c.paused ? '▶ Go on' : c.after ? '❚❚ Hold' : pl ? '❚❚ Pause' : '▶ Go on';
    if (p.textContent !== label) p.textContent = label;
    p.classList.toggle('go', label === '▶ Go on');
    p.hidden = !live || !(c.paused || c.after || (w && w.pause));
    h.querySelector('[data-n]').hidden = last || !live;
  }

  // ── One fixed picture size ────────────────────────────────────────────
  // The shared tab changes size during a walk (presentation view, full
  // screen, a resized window). Chrome's MP4 writer in the form QuickTime plays
  // (H.264 "avc1") stops when the size changes; the form that copes ("avc3")
  // QuickTime won't open (found Nov 18 2026 with Marc's first real video). So
  // the tab is drawn, fitted and centred, onto a 1920 × 1080 canvas, and the
  // canvas is what gets recorded: always HD, always the same size.
  var HD_W = 1920, HD_H = 1080;
  function hdFrame(vt) {
    var v = document.createElement('video'), cv = document.createElement('canvas'), on = true;
    v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([vt]);
    cv.width = HD_W; cv.height = HD_H;
    var g = cv.getContext('2d', { alpha: false });
    g.fillStyle = '#fff'; g.fillRect(0, 0, HD_W, HD_H);
    function paint() {
      if (!on) return;
      var w0 = v.videoWidth, h0 = v.videoHeight;
      if (w0 && h0) {
        var k = Math.min(HD_W / w0, HD_H / h0), w = Math.round(w0 * k), h = Math.round(h0 * k);
        g.fillStyle = '#fff'; g.fillRect(0, 0, HD_W, HD_H);
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(v, (HD_W - w) >> 1, (HD_H - h) >> 1, w, h);
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(paint); else requestAnimationFrame(paint);
    }
    v.play().then(paint, paint);
    return { track: cv.captureStream(30).getVideoTracks()[0],
             stop: function () { on = false; try { v.pause(); } catch (e) {} v.srcObject = null; } };
  }

  // ── Recording ─────────────────────────────────────────────────────────
  function mime() {
    // avc1 first: QuickTime, Keynote, phones and YouTube all take it.
    var list = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d0028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
                'video/mp4;codecs=avc3.640028,mp4a.40.2', 'video/mp4',
                'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function go() {
    drop('rcn-rec-wait'); drop('rcn-rec-toast');
    var type = mime(), rec;
    try { rec = new MediaRecorder(cur.stream, { mimeType: type, videoBitsPerSecond: 4000000, audioBitsPerSecond: 128000 }); }
    catch (e) { rec = new MediaRecorder(cur.stream); }
    cur.rec = rec; cur.state = 'rec'; cur.t0 = Date.now();
    var c = cur;
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) c.chunks.push(ev.data); };
    rec.onerror = function (ev) { console.warn('rcn-record: recorder', ev.error || ev); if (cur === c) stop(false); };
    rec.start(1000);
    c.meterTimer = setInterval(function () {   // loudest moment so far, to warn about a silent video
      if (!c.meter) return;
      var a = new Float32Array(c.meter.fftSize); c.meter.getFloatTimeDomainData(a);
      for (var i = 0; i < a.length; i++) { var v = Math.abs(a[i]); if (v > c.peak) c.peak = v; }
    }, 250);
    document.body.classList.add('rcn-recording');
    draw();
  }
  function stop(discard) {
    if (!cur) return;
    var c = cur; cur = null;
    clearTimeout(c.timer); clearInterval(c.tick); drop('rcn-rec-wait'); drop('rcn-rec-panel'); drop('rcn-rec-ctl');
    if (c.ctl && c.ctl.pip) { var pp = c.ctl.pip; c.ctl = null; try { pp.close(); } catch (e) {} }
    document.title = c.title;
    document.body.classList.remove('rcn-recording');
    var release = function () {
      if (c.frame) c.frame.stop();
      c.stream.getTracks().forEach(function (t) { t.stop(); });
      clearInterval(c.meterTimer);
      c.ds.getTracks().forEach(function (t) { t.stop(); });
      if (c.ss) c.ss.getTracks().forEach(function (t) { t.stop(); });
      if (c.mic) c.mic.getTracks().forEach(function (t) { t.stop(); });
      if (c.ctx) try { c.ctx.close(); } catch (e) {}
    };
    if (!c.rec || c.state !== 'rec' || discard) { if (c.rec && c.rec.state !== 'inactive') c.rec.stop(); release(); return; }
    c.rec.onstop = function () { release(); save(c); };
    c.rec.stop();
  }
  function save(c) {
    var type = (c.rec.mimeType || 'video/webm').split(';')[0];
    var blob = new Blob(c.chunks, { type: type });
    var d = new Date(), day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    var file = ((c.name || 'Walk') + ' — ' + day).replace(/[\\/:*?"<>|]+/g, '-') + (type === 'video/mp4' ? '.mp4' : '.webm');
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    var mb = (blob.size / 1048576).toFixed(1);
    toast('Saved “' + file + '” to Downloads — ' + clock(Date.now() - c.t0) + ', ' + mb + ' MB' +
          (!c.from.length ? '. No sound was shared, so the video is silent.'
            : c.peak < 0.003 ? '. ⚠ The sound was silent the whole time (from the ' + c.from.join(' and ') + ').'
            + (c.from[0] === 'tab' ? ' The computer voice is only heard with “Record the computer’s sound”.' : '') : ''), 12000);
  }

  // ── Hearing the walk ──────────────────────────────────────────────────
  var seen = {};
  function hear(m) {
    if (!cur || !m || (m.type !== 'rcn-walk' && m.type !== 'rcn-walk-done')) return;
    if (m.k) { if (seen[m.k]) return; seen[m.k] = 1; }
    var other = cur.lead && m.lead && m.lead !== cur.lead;   // a message about some other walk
    if (m.type === 'rcn-walk-done') {          // the last step has been read
      if (cur.state === 'rec' && !other) { var more = cur.k + 1 < cur.q.length; later(more ? 'next' : 'end', more ? GAP : TAIL); }
      return;
    }
    if (m.end) {                               // a walk was closed
      if (cur.state === 'rec' && !other && Date.now() > cur.hold) stop(false);
      return;
    }
    cur.lead = m.lead || cur.lead;             // the walk leading now is the one being recorded
    if (m.label) cur.step = String(m.label);
    if (!cur.name && m.label) cur.name = String(m.label).split(' — step ')[0];
    if (cur.state === 'armed') { if (cur.k < 0) cur.k = 0; go(); }
    else if (cur.after) { clearTimeout(cur.timer); cur.after = null; }  // went back a step after the end: keep going
    draw();
  }
  window.addEventListener('rcn-walk-local', function (ev) { hear(ev.detail); });
  window.addEventListener('message', function (ev) { if (ev.origin === location.origin || ev.origin === 'null') hear(ev.data); });
  if ('BroadcastChannel' in window) try { new BroadcastChannel('rcn-follow').addEventListener('message', function (ev) { hear(ev.data); }); } catch (e) {}
  window.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && cur && cur.state === 'armed' && !cur.ctl) stop(true); });
  window.addEventListener('pagehide', function () { if (cur) stop(false); });
})();
  // END rcn-record

  // RCN Map — a small map on a wiki page that draws points AND the ties between
  // them. FedWiki's own Map plugin draws points only; the full RCN Map is a
  // full-screen tool in the site's assets. This sits between the two: the item
  // holds its own subject (a few KB in the RCN Map issue-file shape) and draws
  // it in the page column.
  //
  //   item.map  = { types, linkKinds, parcels:[{id,label,wikiTitle,type,latLng}],
  //                 links:[{from,to,kind,label}], view? }
  //   item.text = first line is the caption; the rest is a plain-words list of
  //               the points and ties, so FedWiki search finds them and a wiki
  //               without this plugin still shows something readable.
  //
  // An item with no `map` (a fresh one from the Factory) is drawn from its text
  // instead: every "lat, lon label" line is a point, the way the native Map
  // plugin reads it. Ties need `map`.
  //
  // Plan and later steps (lineup merging, popup round trip): docs/rcn-map-plugin-plan.md
  //
  // item.map.walks, written in the RCN Map, play here: see "Walk playback".

  // Same Leaflet the native Map plugin loads, so the two share one copy on a
  // page instead of fighting over window.L.
  const LEAFLET_JS = 'https://unpkg.com/leaflet@1.7.1/dist/leaflet.js'
  const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.7.1/dist/leaflet.css'
  // Esri's light-grey canvas, the RCN Map's "Light" basemap: no key, and no
  // referrer requirement (tile.openstreetmap.org refuses referrer-less requests).
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/'
  const DEFAULT_COLOR = '#64748b'

  // ── Base maps ─────────────────────────────────────────────────────────
  // The full RCN Map's seven, no-key tile sources only. Light (Esri's grey
  // canvas) is the default: coloured points and ties read best on it. An item
  // may name its own first choice (item.basemap, e.g. "Topo"). Once a viewer
  // picks one, that choice is kept in this browser (localStorage rcnBasemap, the
  // key the full RCN Map uses too) and wins everywhere, and every map open on the
  // site follows a new pick: the items on this page and the full map in other tabs.
  // One thing comes before it: a style sent from the full map with Save to wiki
  // (map.view.basemap, 0.5.19). That map opens in it for every reader, who can still
  // pick another while looking.
  const BASEMAP_KEY = 'rcnBasemap'
  const OSM_CREDIT = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  function basemaps () {
    const L = window.L
    const esri = shade => L.layerGroup([
      L.tileLayer(ESRI + 'World_' + shade + '_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 16, maxZoom: 19, attribution: 'Tiles © Esri — Esri, HERE, Garmin, © OpenStreetMap contributors' }),
      L.tileLayer(ESRI + 'World_' + shade + '_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 })
    ])
    return {
      Light: esri('Light'),
      OpenStreetMap: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM_CREDIT }),
      Satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19, attribution: 'Tiles © Esri — Source: Esri, USGS, NOAA' }),
      Topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17, attribution: '© <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' }),
      CyclOSM: L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '© <a href="https://www.cyclosm.org">CyclOSM</a> — ' + OSM_CREDIT }),
      Transport: L.tileLayer('https://tile.memomaps.de/tilegen/{z}/{x}/{y}.png', {
        maxZoom: 18, attribution: '© <a href="https://memomaps.de">MeMoMaps</a> — ' + OSM_CREDIT }),
      Dark: esri('Dark')
    }
  }
  const BASE_NAMES = ['Light', 'OpenStreetMap', 'Satellite', 'Topo', 'CyclOSM', 'Transport', 'Dark']
  function storedBase () {
    try { const k = localStorage.getItem(BASEMAP_KEY); return BASE_NAMES.includes(k) ? k : null } catch (e) { return null }
  }
  // Say what the style button holds: a heading in its list, and every name in its tooltip.
  function labelStyles (ctl, names, now) {
    const box = ctl.getContainer(), list = box.querySelector('.leaflet-control-layers-list'), btn = box.querySelector('.leaflet-control-layers-toggle')
    let h = list.querySelector('.style-head')
    if (!h) {
      h = document.createElement('div'); h.className = 'style-head'; h.style.cssText = 'font-weight:600;margin-bottom:3px'
      list.insertBefore(h, list.firstChild)
    }
    h.textContent = 'Map style (' + names.length + ' to choose from)'
    btn.title = 'Map style: ' + now + '. Also: ' + names.filter(n => n !== now).join(', ')
  }
  // Every RCN map item drawn on this page moves to base map `name`.
  function followBase (name) {
    document.querySelectorAll('.rcnmap-source').forEach(el => { if (el.rcnmDrawn && el.rcnmDrawn.setBase) el.rcnmDrawn.setBase(name) })
  }
  if (typeof window !== 'undefined' && !window.rcnmapBaseListen) {
    window.rcnmapBaseListen = true
    window.addEventListener('storage', e => { if (e.key === BASEMAP_KEY && BASE_NAMES.includes(e.newValue)) followBase(e.newValue) })
  }

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  // A "lat, lon label" line, as the native Map plugin reads it.
  const POINT = /^(-?\d{1,3}\.?\d*)[, ] *(-?\d{1,3}\.?\d*)\s*(.*)$/

  function caption (item) {
    return String(item.text || '').split('\n')[0]
  }

  // The data to draw: item.map, or points read from the text.
  function model (item) {
    if (item.map && Array.isArray(item.map.parcels)) return item.map
    const parcels = []
    String(item.text || '').split('\n').forEach((line, i) => {
      const m = POINT.exec(line.trim())
      if (!m) return
      const label = m[3].replace(/\[\[(.*?)\]\]/g, '$1').trim()
      parcels.push({ id: 'p' + i, label: label || (m[1] + ', ' + m[2]), latLng: [+m[1], +m[2]] })
    })
    // A text map's opening view, set by ⌖ Open here, lives on the item itself.
    const view = item.view && item.view.lat != null ? item.view : undefined
    return { types: {}, linkKinds: {}, parcels, links: [], view }
  }

  // ── Lineup merging ────────────────────────────────────────────────────
  // FedWiki's own Map plugin: each map item adds class `marker-source` and a
  // markerData() of its points; a map whose text has a LINEUP line collects
  // them from every item to its left and draws them with its own; ❄ freezes
  // the collection into the page. This plugin takes part both ways — it is a
  // native marker source, so a native LINEUP map collects RCN points — and it
  // adds a richer offer, `rcnmap-source` / rcnMapData(), so an RCN map
  // collecting from RCN maps merges the TIES as well as the points: a tie whose
  // ends come from different pages joins them into one network.
  const lineupOn = item => /^LINEUP\s*$/m.test(String(item.text || ''))
  const keyOf = p => String(p.wikiTitle || p.label || '').replace(/\s+/g, ' ').trim().toLowerCase()

  // Merge maps. A point is the same point when it names the same page (else the
  // same label); the first copy wins. Kinds and link kinds merge by key; if two
  // sources give one key different colours, the later one is renamed so each
  // keeps its own. Ties are remapped onto the merged points and deduplicated.
  function merge (parts) {
    const out = { types: {}, linkKinds: {}, parcels: [], links: [] }
    const byKey = new Map(), seenL = new Set()
    const same = (a, b) => a && b && a.color === b.color && a.label === b.label
    parts.forEach((part, pi) => {
      const tmap = {}, kmap = {}, idmap = {}
      Object.entries(part.types || {}).forEach(([k, t]) => {
        let kk = k; if (out.types[kk] && !same(out.types[kk], t)) kk = k + '@' + pi
        out.types[kk] = out.types[kk] || t; tmap[k] = kk
      })
      Object.entries(part.linkKinds || {}).forEach(([k, t]) => {
        let kk = k; if (out.linkKinds[kk] && !same(out.linkKinds[kk], t)) kk = k + '@' + pi
        out.linkKinds[kk] = out.linkKinds[kk] || t; kmap[k] = kk
      })
      ;(part.parcels || []).forEach(p => {
        const key = keyOf(p)
        if (!byKey.has(key)) {
          const id = 'p' + out.parcels.length
          byKey.set(key, id)
          out.parcels.push(Object.assign({}, p, { id, type: p.type != null ? (tmap[p.type] || p.type) : p.type }))
        }
        idmap[p.id] = byKey.get(key)
      })
      ;(part.links || []).forEach(l => {
        const a = idmap[l.from], b = idmap[l.to]
        if (!a || !b) return
        const kind = kmap[l.kind] || l.kind, k = a + '|' + b + '|' + kind
        if (!seenL.has(k)) { seenL.add(k); out.links.push(Object.assign({}, l, { from: a, to: b, kind })) }
      })
    })
    return out
  }

  // Every map to the left of this item: full data from RCN maps, points only
  // from native Map items.
  function collect ($item) {
    const all = $('.item'), here = all.index($item), out = []
    all.slice(0, here).each(function () {
      if (this.rcnMapData) out.push(this.rcnMapData())
      else if ($(this).hasClass('marker-source') && this.markerData) {
        out.push({ parcels: this.markerData().map((mk, i) => ({
          id: 'm' + i, label: String(mk.label || '').replace(/<[^>]*>/g, '').replace(/\[\[(.*?)\]\]/g, '$1').trim() || (mk.lat + ', ' + mk.lon),
          latLng: [mk.lat, mk.lon] })) })
      }
    })
    return out
  }

  // What this item draws: its own, then (frozen ? the frozen collection :
  // LINEUP ? what the maps to its left offer now : nothing).
  function effective ($item, item) {
    const own = model(item)
    if (item.frozen) return merge([own, item.frozen])
    if (lineupOn(item) && $item) return merge([own, ...collect($item)])
    return own
  }

  // ── Walk playback ──────────────────────────────────────────────────────
  // A walk, written in the RCN Map, is a list of steps: words to say and the
  // points and ties each step is about (item.map.walks = [{name, steps:[{say,
  // points:[ids], ties:['from>to'], view?:{center,zoom}, all?, ask?}]}]).
  // Playing it here flies this small map to what a step lights (or to the
  // step's own view), names the lit points, fades the rest (ones already
  // visited stay half lit) and speaks the words with the browser's own voice,
  // shown as a caption too. Same controls, keys and voice settings as the
  // drawing and timeline plugins, and one walk speaks at a time on the page.
  // Walk ids are this item's own, so a LINEUP or frozen map plays none.
  const WALK_GHOST = 0.13, WALK_SEEN = 0.42, WALK_LABELS_MAX = 8

  function walkList (item) {
    if (lineupOn(item) || item.frozen) return []
    const ws = item.map && item.map.walks
    return Array.isArray(ws) ? ws.filter(w => w && Array.isArray(w.steps) && w.steps.length) : []
  }
  // null = everything lit. A lit tie lights its two ends.
  function stepLit (st) {
    if (!st || st.all) return null
    const P = new Set((st.points || []).map(String)), T = new Set((st.ties || []).map(String))
    T.forEach(k => k.split('>').forEach(id => P.add(id)))
    return { P, T }
  }

  // Voice and speed are the listener's: kept in this browser, the same keys the Graph Tool uses.
  function walkPrefs () {
    let p = {}
    try { p = JSON.parse(localStorage.getItem('rcnWalkPrefs') || '{}') } catch (e) {}
    let on = true
    try { on = localStorage.getItem('rcnWalkVoice') !== 'off' } catch (e) {}
    return { voice: p.voice || '', rate: (+p.rate >= 0.6 && +p.rate <= 1.4) ? +p.rate : 0.95, on }
  }
  function walkVoice (name) {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)) : []
    return vs.find(v => v.name === name) || vs.find(v => /Enhanced|Premium|Natural|Neural/i.test(v.name)) ||
      ['Samantha', 'Daniel', 'Karen', 'Moira', 'Google UK English Female', 'Google US English', 'Microsoft Aria']
        .map(p => vs.find(v => v.name.indexOf(p) === 0)).find(Boolean) || vs[0] || null
  }
  const stopVoice = () => { recHush(); try { if (window.speechSynthesis) speechSynthesis.cancel() } catch (e) {} }
  // Say the words; done() runs once when they have been said. One utterance per
  // sentence, because Chrome stops a long one after about fifteen seconds.
  // onAt(i), if given, hears how far through the words the voice is (a character
  // index), so the map can ring a place as its name is said (Marc, Dec 12 2026).
  // Without a voice, the same is paced at the silent reading speed.
  function walkPace (len, ms, isCurrent, onAt) {
    if (!onAt || !len) return
    const t0 = Date.now()
    const tick = () => {
      if (!isCurrent()) return
      const k = Math.min(1, (Date.now() - t0) / ms)
      onAt(Math.floor(k * len))
      if (k < 1) setTimeout(tick, 200)
    }
    tick()
  }
  function walkSay (text, isCurrent, done, onAt) {
    const prefs = walkPrefs(), words = (text || '').split(/\s+/).length
    let fired = false
    const after = () => { if (fired || !isCurrent()) return; fired = true; done() }
    setTimeout(after, words * (prefs.on ? 650 : 420) + (prefs.on ? 6000 : 2500))  // if the voice never says it finished
    stopVoice()
    if (!prefs.on || !window.speechSynthesis || !text) { setTimeout(after, text ? words * 400 + 2000 : 1200); walkPace((text || '').length, words * 400, isCurrent, onAt); return }
    const v = walkVoice(prefs.voice)
    const parts = text.match(/[^.!?]+[.!?]+["'”’)]*\s*|[^.!?]+$/g) || [text]
    // Chrome's speech can hang: it takes the words and never says them, and no end
    // ever comes (Dec 12 2026). If the voice has not begun within 2.5 seconds, go
    // on at the silent reading pace, so the walk still moves.
    let began = false
    setTimeout(() => {
      if (began || fired || !isCurrent()) return
      try { speechSynthesis.cancel() } catch (e) {}
      setTimeout(after, words * 400)
      walkPace(text.length, words * 400, isCurrent, onAt)
    }, 2500)
    let off = 0
    parts.forEach((s, k) => {
      const u = new SpeechSynthesisUtterance(s.trim()), o = off + (s.length - s.replace(/^\s+/, '').length)
      off += s.length
      if (v) { u.voice = v; u.lang = v.lang }
      u.rate = prefs.rate
      u.onstart = () => { began = true; if (onAt && isCurrent()) onAt(o) }
      u.onboundary = e => { if (onAt && isCurrent()) onAt(o + (e.charIndex || 0)) }
      if (k === parts.length - 1) u.onend = after
      speechSynthesis.speak(u)
    })
  }

  // People's own recordings of a step, made in the Graph Tool, Map or Timeline walk
  // editor: step.voices = {name: {audio, say}}. A step plays its recording when it has
  // one, else the computer voice. The listener picks whose, kept in this browser with
  // the other walk settings (rcnWalkPrefs.speaker: '' any, '-' computer only, or a name).
  // ── The walk's words follow the names (Dec 2026) ──
  // Rename a point and every walk step that quotes its old name says the new one, as in
  // the RCN Map, Graph Tool and Timeline: any capitals or line breaks match, whole words
  // only, the new words take the sentence's own capitals; names under 4 letters are left alone.
  const wfNorm = t => String(t || '').replace(/\s+/g, ' ').trim()
  function wfCase (hit, o, nw) {
    const h = wfNorm(hit)
    if (h === o) return nw
    if (h === o.toLowerCase()) return nw.toLowerCase()
    if (h === o.toUpperCase()) return nw.toUpperCase()
    if (h.charAt(0) !== h.charAt(0).toLowerCase() && h.slice(1) === h.slice(1).toLowerCase()) return nw.charAt(0).toUpperCase() + nw.slice(1).toLowerCase()
    return nw
  }
  function walkFollowWords (list, oldL, newL) {
    const o = wfNorm(oldL), nw = wfNorm(newL)
    let n = 0
    if (!o || !nw || o === nw || o.length < 4 || !Array.isArray(list)) return n
    const pat = o.split(' ').map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')
    const re = new RegExp('(^|[^\\w])(' + pat + ')(?!\\w)', 'gi')
    list.forEach(w => (w.steps || []).forEach(st => {
      if (!st.say) return
      const t = st.say.replace(re, (m, pre, hit) => pre + wfCase(hit, o, nw))
      if (t !== st.say) { st.say = t; n++ }
    }))
    return n
  }
  let recAudio = null
  const recOk = src => typeof src === 'string' && /^(data:audio\/|https?:\/\/|\/)/.test(src)
  const recNames = st => st && st.voices ? Object.keys(st.voices).filter(n => st.voices[n] && recOk(st.voices[n].audio)) : []
  const recSpeakers = walk => [...new Set(((walk && walk.steps) || []).flatMap(recNames))].sort()
  function recSpeaker () {
    try { return JSON.parse(localStorage.getItem('rcnWalkPrefs') || '{}').speaker || '' } catch (e) { return '' }
  }
  function recSetSpeaker (v) {
    let p = {}
    try { p = JSON.parse(localStorage.getItem('rcnWalkPrefs') || '{}') } catch (e) {}
    p.speaker = v
    try { localStorage.setItem('rcnWalkPrefs', JSON.stringify(p)) } catch (e) {}
  }
  function recSpeakerOptions (walk) {
    const ns = recSpeakers(walk), cur = recSpeaker()
    if (!ns.length) return ''
    const opt = (v, label) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(label)}</option>`
    return opt('', 'Recorded voices') + ns.map(n => opt(n, 'Recorded: ' + n)).join('') + opt('-', 'Computer voice only')
  }
  function recHush () {
    const a = recAudio
    recAudio = null
    if (a) { a.onended = a.onerror = null; try { a.pause() } catch (e) {} }
  }
  // Say a step: a person's recording when it has one, else the computer voice.
  function walkSayStep (st, isCurrent, done, onAt) {
    // A recording made before the step's words changed (a renamed label, an edited step)
    // would say the old words: leave it out, so the listener hears the step as it now reads.
    const ns = recNames(st).filter(n => (st.voices[n].say || '') === (st.say || '')), want = recSpeaker()
    if (!walkPrefs().on || want === '-' || !ns.length) { walkSay(st.say, isCurrent, done, onAt); return }
    try { if (window.speechSynthesis) speechSynthesis.cancel() } catch (e) {}
    recHush()
    const a = new Audio(st.voices[ns.includes(want) ? want : ns[0]].audio)
    recAudio = a
    let out = false
    const fin = ok => {
      if (out || recAudio !== a) return
      out = true; recAudio = null
      if (!isCurrent()) return
      if (ok) done(); else walkSay(st.say, isCurrent, done, onAt)
    }
    a.ontimeupdate = () => { if (onAt && isCurrent() && a.duration > 0 && isFinite(a.duration)) onAt(Math.floor((st.say || '').length * a.currentTime / a.duration)) }
    a.onended = () => fin(true)
    a.onerror = () => fin(false)
    const p = a.play()
    if (p && p.catch) p.catch(() => fin(false))
  }

  function walkBar (item) {
    const ws = walkList(item)
    if (!ws.length) return ''
    const b = 'cursor:pointer;font-size:12px;padding:2px 8px;'
    const pick = ws.length > 1
      ? `<select class="walk-pick" style="max-width:220px;font-size:12px" title="Which walk">${ws.map((w, i) => `<option value="${i}">${esc(w.name || 'Walk ' + (i + 1))} (${w.steps.length} steps)</option>`).join('')}</select>`
      : `<span style="font-size:12px;color:#475569">${esc(ws[0].name || 'Walk')}</span>`
    return `<div class="walk-bar" tabindex="0" title="Hear and see this map explained one part at a time. Space plays or pauses, ← → step, Esc stops." style="padding:8px 0 0;outline:none;">
        <div style="display:flex;gap:6px;align-items:center;justify-content:center;flex-wrap:wrap">
          <button class="walk-start" style="${b}font-weight:600">▶ Walk</button>
          ${pick}
          ${window.RCNRecord && window.RCNRecord.can ? `<button class="walk-video" style="${b}" title="Record this walk as a video file to share">● Video</button>` : ''}
          <button class="walk-prev" style="${b}display:none" title="Back a step (←)">◀</button>
          <button class="walk-play" style="${b}display:none" title="Play or pause (Space)">❚❚</button>
          <button class="walk-next" style="${b}display:none" title="Next step (→)">▶</button>
          <span class="walk-count" style="display:none;font-size:12px;color:#64748b;min-width:70px;text-align:center"></span>
          <button class="walk-voice" style="${b}display:none" title="Read the words aloud, or show them only"></button>
          <select class="walk-speaker" style="font-size:12px;max-width:170px;display:none" title="Whose voice reads the walk (kept in this browser)"></select>
          <button class="walk-close" style="${b}display:none" title="Stop the walk (Esc)">■ Stop</button>
        </div>
        <div class="walk-say" aria-live="polite" style="display:none;margin:8px 4px 0;padding:10px 12px;background:#fff;border:1px solid #c7d2fe;border-radius:8px;font-size:17px;line-height:1.45;color:#1e1b4b"></div>
        <div class="walk-note" style="font-size:11px;color:#64748b;text-align:center;margin-top:3px"></div>
      </div>`
  }

  // Restyle the drawn map for the open step, or put it back (no walk open).
  // el.rcnmDrawn is what draw() made: {map, markers:{id}, ties:[{key,layer,weight}], home()}.
  // stay: put the styles back but leave the view where it is.
  function walkPaint (el, item, stay) {
    const d = el.rcnmDrawn, wk = el.rcnmWalk
    if (!d) return
    const L = window.L, walk = wk && wk.w !== null ? walkList(item)[wk.w] : null
    const f = !walk && el.rcnmFollow && el.rcnmFollow.lit ? el.rcnmFollow : null
    if (f) { followPaint(d, item, f, RL.whole && RL.whole(el) && !f.click); return }
    const st = walk && walk.steps[wk.i], lit = st ? stepLit(st) : null
    const seenP = new Set(), seenT = new Set()
    if (walk) walk.steps.slice(0, wk.i).forEach(s => { const x = stepLit(s); if (x) { x.P.forEach(v => seenP.add(v)); x.T.forEach(v => seenT.add(v)) } })
    const op = (set, seen, k) => !walk || !lit || set.has(k) ? 1 : seen.has(k) ? WALK_SEEN : WALK_GHOST
    // A tie the step is about is drawn heavier, so a short or dotted one still reads.
    d.ties.forEach(t => {
      const on = lit && lit.T.has(t.key)
      t.layer.setStyle({ opacity: on ? 1 : 0.85 * op(lit ? lit.T : null, seenT, t.key), weight: on ? Math.max(5, t.weight * 2) : t.weight })
      if (on) t.layer.bringToFront()
    })
    Object.keys(d.markers).forEach(id => {
      const f = op(lit ? lit.P : null, seenP, id)
      d.markers[id].setStyle({ opacity: f, fillOpacity: 0.95 * f })
      if (f === 1) d.markers[id].bringToFront()
    })
    const tiles = d.map.getPane('tilePane')
    if (tiles) tiles.style.opacity = walk ? '0.55' : ''
    walkLabels(d, item, lit ? lit.P : null)
    walkFlash(el, d, walk && lit ? (wk.w + ':' + wk.i) : null, lit ? lit.P : null,
      wk.playing && lit ? new Set(walkMentions(st.say, item, lit.P).map(m => m.id)) : null)
    // Whole (the Whole / Step switch, rcn-lineup-follow): the walk lights its points
    // where they are and the map stays where you put it.
    if (RL && RL.whole && RL.whole(el)) return
    if (!walk) { if (!stay) d.home(); return }
    if (st.view && Array.isArray(st.view.center)) { d.map.flyTo(st.view.center, st.view.zoom || 12, { duration: 1.1 }); return }
    const pts = lit ? [...lit.P].map(id => d.markers[id] && d.markers[id].getLatLng()).filter(Boolean) : []
    if (!pts.length) d.home()
    else if (pts.length === 1) d.map.flyTo(pts[0], Math.max(d.map.getZoom(), 13), { duration: 1.1 })
    else d.map.flyToBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14, duration: 1.1 })
  }
  // As a step opens, each point it is about gets the standard amber ring (the ⌖ Focus ring's
  // colour), which blinks twice and fades in WALK_FLASH_MS, as the Graph Tool's walks do (Marc,
  // Dec 12 2026). Once per step: repainting the same step does not flash again. It waits for the
  // map to arrive, so the ring is seen where the point lands.
  const WALK_FLASH_MS = 2000
  // Ring these points once: the amber ring blinks twice and fades.
  function walkRing (d, ids) {
    const L = window.L
    if (!d || !ids.length) return null
    if (!d.map.getPane('rcnmFlash')) { const pane = d.map.createPane('rcnmFlash'); pane.style.zIndex = 650; pane.style.pointerEvents = 'none' }
    const g = L.layerGroup(ids.filter(id => d.markers[id]).map(id => L.circleMarker(d.markers[id].getLatLng(),
      { pane: 'rcnmFlash', radius: 15, color: '#f59e0b', weight: 4, fill: false, className: 'rcnm-flash', interactive: false }))).addTo(d.map)
    setTimeout(() => { if (d.map.hasLayer(g)) d.map.removeLayer(g) }, WALK_FLASH_MS + 100)
    return g
  }
  // Where a step's words name its points, in the order they are said: [{at, id}]. A point
  // is found by any of its names, as a whole phrase, any capitals: A walk that is playing rings each point as its name is said; the
  // points the words never name ring as the step opens, and so do all of them when
  // the walk is stepped by hand.
  function walkMentions (text, item, P) {
    const t = String(text || '').toLowerCase(), out = [], taken = []
    if (!t || !P || !P.size) return out
    const byId = {}
    model(item).parcels.forEach(p => { byId[p.id] = p })
    const names = []
    ;[...P].forEach(id => {
      const p = byId[id]
      if (!p || !p.label) return
      // its label; the label before a bracket, comma or dash; what is in its brackets; what
      // follows a dash ("Oak Flat — Chí’chil Biłdagoteel"). Not what follows a comma: ", Deming"
      // would ring the church whenever the words say Deming.
      const full = wfNorm(p.label), alt = [full, full.replace(/\([^)]*\)/g, ' ').split(/,| — | – | - /)[0]]
      ;(full.match(/\(([^)]*)\)/g) || []).forEach(b => alt.push(b.slice(1, -1)))
      const dash = full.replace(/\([^)]*\)/g, ' ').split(/ — | – | - /)
      if (dash.length > 1) alt.push(dash[dash.length - 1])
      new Set(alt.map(wfNorm)).forEach(n => { if (n.length >= 4) names.push({ id, n: n.toLowerCase() }) })
    })
    names.sort((a, b) => b.n.length - a.n.length)
    names.forEach(({ id, n }) => {
      let i = 0
      while ((i = t.indexOf(n, i)) >= 0) {
        const e = i + n.length
        if (!/\w/.test(t[i - 1] || '') && !/\w/.test(t[e] || '') && !taken.some(([a, b]) => i < b && e > a)) { taken.push([i, e]); out.push({ at: i, id }) }
        i = e
      }
    })
    return out.sort((a, b) => a.at - b.at)
  }
  function walkFlash (el, d, key, P, named) {
    if (key === el.rcnmFlashKey) return
    el.rcnmFlashKey = key
    if (d.flash) { d.map.removeLayer(d.flash); d.flash = null }
    clearTimeout(d.flashT)
    if (!key || !P || !P.size || P.size > WALK_LABELS_MAX) return
    const ids = [...P].filter(id => !(named && named.has(id)))
    if (!ids.length) return
    const show = () => {
      if (el.rcnmFlashKey !== key) return
      d.flash = walkRing(d, ids)
    }
    let done = false
    const go = () => { if (!done) { done = true; show() } }
    d.map.once('moveend', go)
    setTimeout(go, 1500)   // the map may not move at all (the point is already in view)
  }

  // Name the points a step is about, unless so many are lit the names would pile up.
  function walkLabels (d, item, P) {
    const L = window.L
    if (d.labels) { d.map.removeLayer(d.labels); d.labels = null }
    if (!P || P.size > WALK_LABELS_MAX) return
    const byId = {}
    model(item).parcels.forEach(p => { byId[p.id] = p })
    d.labels = L.layerGroup([...P].filter(id => d.markers[id] && byId[id]).map(id =>
      L.marker(d.markers[id].getLatLng(), { interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'rcnm-label', iconSize: [0, 0], html: `<span>${esc(byId[id].label)}</span>` }) }))).addTo(d.map)
    walkDeclutter(d)
  }

  // Following another item in the lineup (see rcn-lineup-follow): the points it
  // lights here at full strength and named, a tie between two of them heavier,
  // what it lit before at half, the rest faded; the map flies to the lit points.
  function followPaint (d, item, f, stay) {   // stay: light them in place (Whole), don't fly
    const L = window.L, op = id => RL.op(f, id)
    d.ties.forEach(t => {
      const [a, b] = t.key.split('>'), on = f.lit.has(a) && f.lit.has(b)
      t.layer.setStyle({ opacity: on ? 1 : 0.85 * Math.min(op(a), op(b)), weight: on ? Math.max(5, t.weight * 2) : t.weight })
      if (on) t.layer.bringToFront()
    })
    Object.keys(d.markers).forEach(id => {
      const o = op(id)
      d.markers[id].setStyle({ opacity: o, fillOpacity: 0.95 * o })
      if (o === 1) d.markers[id].bringToFront()
    })
    const tiles = d.map.getPane('tilePane')
    if (tiles) tiles.style.opacity = '0.55'
    walkLabels(d, item, f.lit)
    if (stay) return
    const pts = [...f.lit].map(id => d.markers[id] && d.markers[id].getLatLng()).filter(Boolean)
    if (pts.length === 1) d.map.flyTo(pts[0], Math.max(d.map.getZoom(), 13), { duration: 1.1 })
    else if (pts.length) d.map.flyToBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14, duration: 1.1 })
  }

  // Downtown, lit points sit within a block of each other: try each name right
  // of its dot, then left, above and below, and keep the first place that
  // covers no name already placed. Runs again whenever the map settles.
  const LABEL_SPOTS = ['translate(9px,-50%)', 'translate(calc(-100% - 9px),-50%)', 'translate(9px,-125%)', 'translate(9px,25%)',
    'translate(calc(-100% - 9px),-125%)', 'translate(calc(-100% - 9px),25%)']
  function walkDeclutter (d) {
    if (!d.labels) return
    const placed = [], hit = (a, b) => a.left < b.right + 2 && b.left < a.right + 2 && a.top < b.bottom + 2 && b.top < a.bottom + 2
    d.labels.eachLayer(mk => {
      const sp = mk.getElement() && mk.getElement().querySelector('span')
      if (!sp) return
      let best = LABEL_SPOTS[0]
      for (const t of LABEL_SPOTS) {
        sp.style.transform = t
        const r = sp.getBoundingClientRect()
        if (!placed.some(q => hit(r, q))) { best = t; break }
      }
      sp.style.transform = best
      placed.push(sp.getBoundingClientRect())
    })
  }

  // Playback for one item. w === null: no walk open. token guards every voice
  // callback, so a step that was skipped or stopped can never move the walk on.
  function bindWalk ($item, item) {
    const el = $item.get(0)
    const wk = el.rcnmWalk = el.rcnmWalk || { w: null, i: 0, playing: false, token: 0, heard: null }
    const cur = () => wk.w !== null ? walkList(item)[wk.w] : null
    const ui = note => {
      const walk = cur(), open = !!walk
      const $bar = $item.find('.walk-bar')
      $bar.find('.walk-prev, .walk-next, .walk-play, .walk-count, .walk-voice, .walk-close').toggle(open)
      $bar.find('.walk-start, .walk-pick, .walk-video').toggle(!open)
      $bar.find('.walk-say').toggle(open)
      $bar.find('.walk-play').text(wk.playing ? '❚❚' : '▶')
      $bar.find('.walk-voice').text(walkPrefs().on ? '🔈 Voice on' : '🔇 Voice off')
      const so = open ? recSpeakerOptions(walk) : '', $sp = $bar.find('.walk-speaker')
      if ($sp.data('opts') !== so) $sp.html(so).data('opts', so)
      $sp.toggle(!!so)
      $bar.find('.walk-count').text(open ? 'Step ' + (wk.i + 1) + ' of ' + walk.steps.length : '')
      $bar.find('.walk-note').text(note || (open && !wk.playing ? 'Space plays · ← → step · Esc stops' : ''))
    }
    const speak = () => {
      const tok = ++wk.token, walk = cur(), st = walk && walk.steps[wk.i]
      if (!st) return
      wk.heard = wk.i
      const lit = stepLit(st), said = lit ? walkMentions(st.say, item, lit.P) : []
      const onAt = said.length ? i => {
        const now = []
        while (said.length && said[0].at <= i) now.push(said.shift().id)
        if (now.length && tok === wk.token) walkRing(el.rcnmDrawn, [...new Set(now)])
      } : null
      walkSayStep(st, () => tok === wk.token && window.rcnActiveWalk === wk, () => {
        const last = wk.i >= walk.steps.length - 1
        if (last && RL && RL.done) RL.done(el, 'map')
        if (st.ask || last) { wk.playing = false; ui(last && !st.ask ? 'End of the walk. ← to go back, Esc to stop.' : 'Over to you. Press Space or ▶ to go on.'); return }
        setTimeout(() => { if (tok === wk.token && wk.playing) show(wk.i + 1) }, 1300)   // time for the map to land
      }, onAt)
    }
    const show = i => {
      const walk = cur()
      if (!walk) return
      wk.i = Math.max(0, Math.min(walk.steps.length - 1, i))
      wk.token++; stopVoice()
      el.rcnmFollow = null   // leading now, not following
      walkPaint(el, item)
      const st = walk.steps[wk.i]
      if (RL) { const lit = stepLit(st); RL.step(el, 'map', { places: lit ? [...lit.P] : [], all: !lit, label: walk.name }) }
      $item.find('.walk-say').text(st.say || '').css({ color: st.ask ? '#7c2d12' : '#1e1b4b', fontStyle: st.ask ? 'italic' : 'normal' })
      ui()
      if (wk.playing) speak()
    }
    const pause = () => { wk.playing = false; wk.token++; stopVoice(); ui() }
    const toggle = () => {
      if (!cur()) return
      if (wk.playing) { pause(); return }
      const other = window.rcnActiveWalk
      if (other && other !== wk && other.end) other.end()
      window.rcnActiveWalk = wk
      wk.playing = true
      // Space after a step has been heard moves on; otherwise it says the step.
      if (wk.heard === wk.i && wk.i < cur().steps.length - 1) { show(wk.i + 1); return }
      ui(); speak()
    }
    const end = () => {
      wk.playing = false; wk.token++; wk.w = null; wk.heard = null
      if (window.rcnActiveWalk === wk) { stopVoice(); window.rcnActiveWalk = null }
      if (RL) RL.end(el, 'map')
      walkPaint(el, item)
      ui()
    }
    wk.end = end
    // Follow the other timeline, map and drawing items in the lineup, and the full
    // tools in other tabs. A walk played elsewhere stops this one; a click elsewhere
    // is ignored while this item's own walk is open. A point is lit by its own id,
    // as a place or as a drawing node (a sketch area and its map area share one id).
    if (RL) RL.join(el, 'map', msg => {
      if (wk.w !== null) { if (msg.type !== 'rcn-walk' || msg.end) return false; end() }
      const have = el.rcnmDrawn ? el.rcnmDrawn.markers : {}
      const mine = [...new Set([...(msg.places || []), ...(msg.eips || [])])].filter(id => have[id])
      const was = el.rcnmFollow || null, f = RL.update(was, msg, mine)
      if (f === was) return false
      el.rcnmFollow = f
      walkPaint(el, item)
      return !!(f && f.lit)
    })
    // The walks, for ● Video (tools/rcn-record.js): it lists the walks of every
    // item on the lineup that has one, so several can be recorded in one video.
    el.rcnWalks = {
      label: 'Map',
      list: () => walkList(item).map((w, i) => w.name || 'Walk ' + (i + 1)),
      start: i => { $item.find('.walk-pick').val(String(i)); $item.find('.walk-start').trigger('click') },
      pause: () => { if (wk.playing) toggle() },
      resume: again => { if (wk.w === null || wk.playing) return; if (again) wk.heard = null; toggle() },
      playing: () => !!wk.playing
    }
    $item.off('.rcnmwalk')
    $item.on('click.rcnmwalk', '.walk-start', e => {
      e.stopPropagation()
      wk.w = +($item.find('.walk-pick').val() || 0)
      wk.heard = null
      show(0)
      toggle()   // a click is a user gesture, so the browser will speak
      $item.find('.walk-bar').trigger('focus')
    })
    $item.on('click.rcnmwalk', '.walk-play', e => { e.stopPropagation(); toggle() })
    // ● Video (tools/rcn-record.js): record the chosen walk as a video file. The
    // picture is this item's page, or the whole lineup when other items follow.
    $item.on('click.rcnmwalk', '.walk-video', e => {
      e.stopPropagation()
      const R = window.RCNRecord, i = +($item.find('.walk-pick').val() || 0)
      const crop = () => (RL && RL.others(el)) ? document.querySelector('.main') : ($item.closest('.page')[0] || null)
      if (R.choose) R.choose({ walks: el.rcnWalks, walk: i, crop })   // an older copy of rcn-record.js may be serving the page
      else { const ws = walkList(item); R.cropEl = crop; R.open(() => $item.find('.walk-start').trigger('click'), (ws[i] || {}).name) }
    })
    $item.on('click.rcnmwalk', '.walk-prev', e => { e.stopPropagation(); show(wk.i - 1) })
    $item.on('click.rcnmwalk', '.walk-next', e => { e.stopPropagation(); show(wk.i + 1) })
    $item.on('click.rcnmwalk', '.walk-close', e => { e.stopPropagation(); end() })
    $item.on('change.rcnmwalk', '.walk-speaker', e => { recSetSpeaker(e.target.value); if (wk.playing) speak() })
    $item.on('click.rcnmwalk', '.walk-voice', e => {
      e.stopPropagation()
      const on = !walkPrefs().on
      try { localStorage.setItem('rcnWalkVoice', on ? 'on' : 'off') } catch (err) {}
      if (!on) stopVoice()
      if (wk.playing) speak()
      ui()
    })
    $item.on('keydown.rcnmwalk', '.walk-bar', e => {
      if (wk.w === null || $(e.target).is('select')) return
      if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); show(wk.i + 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); show(wk.i - 1) }
      else if (e.key === 'Escape') { e.preventDefault(); end() }
    })
    // A save or ↻ redraws the item; a walk left open would point at a stale map.
    if (wk.w !== null) end()
  }

  // ── Open ↗ (full RCN Map): write walks in the full map and save them back ────────
  // A local wiki opens the working copy on :8765. Anywhere else: the site's own
  // copy in its NDC assets folder if it has one, otherwise the live copy on
  // ndcgroup, where the map's 5 MB of base data sits beside it (one shared copy
  // serves every site). An item may name its own with a `tool` field. The map
  // opens the item's map passed as #rcnmap=<base64 JSON>&page=<base64 title>,
  // and its Save to wiki posts back {toolType:'rcnmap', action:'saveMap', walks,
  // parcels, links, view}. view is the area showing there: this map opens on it.
  const HERE = typeof window !== 'undefined' ? window.location : { hostname: '', origin: '' }
  const LOCAL = /(^|\.)localhost$/.test(HERE.hostname)
  const LOCAL_URL = 'http://localhost:8765/maps/rcn_map.html'
  const SITE_URL = HERE.origin + '/assets/NDC/rcn_map.html'
  const SHARED_URL = 'https://ndcgroup.relocalizecreativity.net/assets/NDC/rcn_map.html'
  function toolUrl (item) {
    if (item.tool) return Promise.resolve(item.tool)
    if (LOCAL) return Promise.resolve(LOCAL_URL)
    return fetch(SITE_URL, { method: 'HEAD', cache: 'no-store' })
      .then(r => (r.ok ? SITE_URL : SHARED_URL), () => SHARED_URL)
  }
  const b64 = str => btoa(unescape(encodeURIComponent(str)))
  const canOpen = item => !lineupOn(item) && !item.frozen

  let pending = null      // {item, $item, win} — the item the map will save into
  function openTool ($item, item) {
    const m = model(item)
    const page = ($item.parents('.page:first').data('data') || {}).title || ''
    const hand = { caption: caption(item), types: m.types, linkKinds: m.linkKinds, parcels: m.parcels, links: m.links, walks: m.walks || [], view: m.view }
    const shown = $item.get(0).rcnmDrawn   // open in the style showing here
    if (shown && shown.base) hand.basemap = shown.base
    const hash = '#rcnmap=' + encodeURIComponent(b64(JSON.stringify(hand))) + '&page=' + encodeURIComponent(b64(page))
    // Open the window now, while the click still counts, and point it at the
    // map once we know which copy to use; otherwise popup blockers stop it.
    const win = window.open('', 'rcnmap')
    pending = { item, $item, win, handed: pointsSig(item) }
    toolUrl(item).then(url => {
      if (win) { win.location.href = url + hash; win.focus() } else window.open(url + hash, 'rcnmap')
    })
  }

  // Recordings live as files in this site's assets (assets/voice-files), one file per
  // recording, named by its content. On save, any recording still held inside a walk
  // (a data: URL from a walk editor) is uploaded there and replaced by the file's full
  // address, so a page and its history keep only addresses, a recording is never
  // stored twice, and a forked page still plays from the site that has the file.
  // If the upload fails (not signed in, say) the recording stays inside the walk, so
  // nothing is lost, and the next save that can upload moves it out.
  const VOICE_FOLDER = 'voice-files'
  function voiceSteps (walks) {
    const out = []
    for (const w of walks || []) for (const st of (w && w.steps) || []) {
      for (const n of Object.keys((st && st.voices) || {})) {
        const v = st.voices[n]
        if (v && typeof v.audio === 'string' && /^data:audio\//.test(v.audio)) out.push(v)
      }
    }
    return out
  }
  // Put a file in this site's assets/<folder>, named by its content, once; resolves to its address.
  async function assetFile (blob, folder, ext, what) {
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
    const hex = [...sum.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('')
    const name = hex + '.' + ext
    const url = location.origin + '/assets/' + folder + '/' + name
    const have = await fetch(url, { method: 'HEAD', cache: 'no-store' }).then(r => r.ok, () => false)
    if (!have) {
      const form = new FormData()
      form.append('assets', folder)   // before the file: the server reads the folder first
      form.append('uploads[]', blob, name)
      const r = await fetch('/plugin/assets/upload', { method: 'POST', body: form, credentials: 'same-origin' })
      if (!r.ok) throw new Error(r.status === 401 ? 'sign in to this wiki to save ' + what + ' as files' : 'upload failed (' + r.status + ')')
    }
    return url
  }
  async function voiceFile (dataUrl) {
    const blob = await (await fetch(dataUrl)).blob()
    const ext = /mpeg|mp3/.test(blob.type) ? 'mp3' : /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /wav/.test(blob.type) ? 'wav' : /ogg/.test(blob.type) ? 'ogg' : 'webm'
    return assetFile(blob, VOICE_FOLDER, ext, 'recordings')
  }

  // Photos of points live as files too (assets/photo-files), one per point, in
  // p.photo. A photo is shrunk to 1600 px on its long side and drawn afresh as a
  // JPEG, which also drops what the camera hid inside it (the exact place it was
  // taken, the phone's make). Adding one needs the person signed in, as recordings do.
  const PHOTO_FOLDER = 'photo-files'
  async function shrinkPhoto (file) {
    let img
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch (e) {
      throw new Error('this browser cannot read that photo' + (/heic|heif/i.test(file.type + file.name) ? ' (an iPhone HEIC photo; Safari can, or save it as JPEG)' : ''))
    }
    const k = Math.min(1, 1600 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    return new Promise((ok, bad) => c.toBlob(b => b ? ok(b) : bad(new Error('could not read that photo')), 'image/jpeg', 0.82))
  }
  const photoFile = blob => assetFile(blob, PHOTO_FOLDER, 'jpg', 'photos')
  // Open the phone's choice of camera or photo library (a file on a computer).
  function pickPhoto (then) {
    const inp = document.createElement('input')
    inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none'
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) then(f) })
    document.body.appendChild(inp)
    inp.click()
  }
  // The item's own copy of point `pid`, giving a text-only map a map field first.
  function ownParcel (item, pid) {
    if (!item.map) item.map = model(item)
    return item.map.parcels.find(p => p.id === pid)
  }
  function photoStrip (m) {
    const ps = m.parcels.filter(p => p.photo)
    if (!ps.length) return ''
    return ps.map(p => `<figure style="display:inline-block;margin:0 6px 6px 0;vertical-align:top;width:96px;text-align:center">`
      + `<a href="${esc(p.photo)}" target="_blank" rel="noopener" title="Open the photo full size"><img src="${esc(p.photo)}" alt="${esc(p.label)}" loading="lazy" style="width:96px;height:72px;object-fit:cover;border-radius:4px;border:1px solid #cbd5e1;display:block"></a>`
      + `<figcaption style="font-size:11px;line-height:1.3;color:#334155;overflow-wrap:anywhere">${esc(p.label)}`
      + `</figcaption></figure>`).join('')
  }
  // Move every embedded recording in these walks to a file; resolves to a note
  // for the reader when some could not be moved, else ''.
  async function voicesToFiles (walks) {
    const vs = voiceSteps(walks)
    let failed = '', n = 0
    for (const v of vs) {
      try { v.audio = await voiceFile(v.audio); n++ } catch (e) { failed = e.message || String(e) }
    }
    if (n) console.log('voice files: ' + n + ' recording' + (n === 1 ? '' : 's') + ' now point to assets/' + VOICE_FOLDER + ' (each file is uploaded once)')
    return failed ? 'Recordings were kept inside the page: ' + failed + '.' : ''
  }
  function voiceNotice ($item, msg) {
    $item.find('.voice-note').remove()
    if (msg) $item.append($('<div class="voice-note" style="font-size:12px;color:#92400e;padding:4px 0"></div>').text(msg))
  }

  // Save-back from the full map. Only the window this page opened is heard,
  // and it saves into the item opened last. An item drawn from its text alone
  // gets a map of its own, so the walks have somewhere to live.
  // The item's own points and ties, to tell whether the page changed while the
  // full map was open (a point added from a phone, say).
  const pointsSig = item => { const m = model(item); return JSON.stringify({ parcels: m.parcels, links: m.links || [] }) }

  // The area showing in the full map (0.5.18): its middle, zoom and edges, or null if unusable.
  function cleanView (v) {
    const ok = x => typeof x === 'number' && isFinite(x)
    if (!v || !ok(v.lat) || !ok(v.lng)) return null
    const out = { lat: v.lat, lng: v.lng, zoom: ok(v.zoom) ? v.zoom : 11 }
    const b = v.bounds
    if (Array.isArray(b) && b.length === 2 && b.every(c => Array.isArray(c) && ok(c[0]) && ok(c[1]))) out.bounds = b.map(c => [c[0], c[1]])
    if (BASE_NAMES.includes(v.basemap)) out.basemap = v.basemap
    return out
  }

  function toolListener (event) {
    if (!pending || !event.data || event.data.toolType !== 'rcnmap') return
    if (pending.win && event.source !== pending.win) return
    if (event.data.action !== 'saveMap' || !Array.isArray(event.data.walks)) return
    const { item, $item } = pending, src = event.source, walks = event.data.walks
    const reply = msg => { try { src.postMessage(Object.assign({ toolType: 'rcnmap', page: ($item.parents('.page:first').data('data') || {}).title }, msg), '*') } catch (e) {} }
    // Points and ties come too from a full map that edits them (rcn_map.html, Nov 2026).
    const parcels = Array.isArray(event.data.parcels) ? event.data.parcels : null
    const links = Array.isArray(event.data.links) ? event.data.links : null
    const pointsChanged = parcels && JSON.stringify({ parcels, links: links || [] }) !== pending.handed
    if (pointsChanged && pointsSig(item) !== pending.handed) {
      return reply({ action: 'refused', why: 'the map on the wiki page changed after it was opened here. Close this window, press Open ↗ on the page again, and redo the change.' })
    }
    ;(async () => {
      // Photos added in the full map arrive as data; file them in this site's assets first.
      if (pointsChanged) {
        try {
          for (const p of parcels) {
            if (typeof p.photo === 'string' && /^data:image\//.test(p.photo)) p.photo = await photoFile(await (await fetch(p.photo)).blob())
          }
        } catch (err) { return reply({ action: 'refused', why: 'a photo could not be saved: ' + (err.message || err) + '.' }) }
      }
      const note = await voicesToFiles(walks)
      if (!item.map) item.map = model(item)
      if (walks.length) item.map.walks = walks
      else delete item.map.walks
      if (pointsChanged) {
        item.map.parcels = parcels
        item.map.links = links || []
        // new names get a line in the text, so wiki search finds them
        const lines = String(item.text || '').split('\n')
        parcels.forEach(p => {
          if (!lines.some((ln, k) => k && ln.includes(p.label))) lines.push(p.latLng[0] + ', ' + p.latLng[1] + ' ' + p.label)
        })
        item.text = lines.join('\n')
      }
      const view = cleanView(event.data.view)
      if (view) item.map.view = view
      save($item, item)
      voiceNotice($item, note)
      pending.handed = pointsSig(item)
      reply({ action: 'saved', points: true, view: !!view, basemap: !!(view && view.basemap) })
    })()
  }

  function loadLeaflet (done) {
    if (!document.querySelector(`link[href='${LEAFLET_CSS}']`)) {
      $(`<link rel="stylesheet" href="${LEAFLET_CSS}">`).appendTo('head')
    }
    if (window.L && window.L.map) return done()
    // A plain script tag, not wiki.getScript: newer wiki-clients load through
    // import(), and Leaflet's UMD wrapper then never sets window.L.
    let s = document.querySelector(`script[src='${LEAFLET_JS}']`)
    if (!s) {
      s = document.createElement('script')
      s.src = LEAFLET_JS
      document.head.appendChild(s)
    }
    s.addEventListener('load', () => done())
    s.addEventListener('error', () => console.log('rcnmap: could not load Leaflet from', LEAFLET_JS))
  }

  function legendHTML (m) {
    const usedTypes = new Set(m.parcels.map(p => p.type))
    const usedKinds = new Set((m.links || []).map(l => l.kind))
    const rows = []
    Object.keys(m.types || {}).filter(k => usedTypes.has(k)).forEach(k => {
      const t = m.types[k]
      rows.push(`<span class="rcnm-key"><span class="rcnm-dot" style="background:${esc(t.color)}"></span>${esc(t.label)}</span>`)
    })
    Object.keys(m.linkKinds || {}).filter(k => usedKinds.has(k)).forEach(k => {
      const lk = m.linkKinds[k]
      rows.push(`<span class="rcnm-key"><svg width="20" height="8"><line x1="0" y1="4" x2="20" y2="4" stroke="${esc(lk.color)}" stroke-width="${Math.min(3, lk.weight || 2)}" stroke-dasharray="${esc(lk.dash || '')}"/></svg>${esc(lk.label)}</span>`)
    })
    return rows.join('')
  }

  function emit ($item, item) {
    $item.empty()
    // Offer this map to any LINEUP map to its right — the native way (points)
    // and the RCN way (points and ties). Set before drawing.
    const el = $item.get(0), slug = $item.parents('.page:first').attr('id') || ''
    const offered = () => item.frozen ? merge([model(item), item.frozen]) : model(item)
    $item.addClass('marker-source rcnmap-source')
    el.markerData = () => offered().parcels.map(p => ({ lat: p.latLng[0], lon: p.latLng[1], label: p.wikiTitle ? '[[' + p.wikiTitle + ']]' : p.label }))
    el.markerGeo = () => ({ type: 'FeatureCollection', features: offered().parcels.map(p => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [p.latLng[1], p.latLng[0]] }, properties: { label: p.label } })) })
    el.rcnMapData = () => Object.assign({ source: slug }, offered())
    const m = effective($item, item)
    const lineup = lineupOn(item)
    const controls = lineup
      ? `<div style="padding:6px 0 0;text-align:center;font-size:11px;color:#64748b;">`
        + (item.frozen ? `Frozen: ${m.parcels.length} points and ${m.links.length} ties kept in this page. `
          : `Collected from ${collect($item).length} map(s) to the left. `)
        + `<button class="rcnm-freeze" title="${item.frozen ? 'Frozen: shift-click to unfreeze' : 'Freeze what the lineup shows into this page'}" style="cursor:pointer;${item.frozen ? 'color:#2563eb;' : ''}">❄︎</button> `
        + `<button class="rcnm-refresh" title="Collect again from the maps to the left" style="cursor:pointer;"${item.frozen ? ' disabled' : ''}>↻</button></div>`
      : ''
    const id = 'rcnmap-' + Math.floor(Math.random() * 1e9)
    $item.append(`
      <div style="background:#f5f5f5;padding:8px;">
        <div id="${id}" style="height:320px;border:1px solid #ddd;background:#e5e7eb;"></div>
        <div class="rcnm-here" style="display:none;font-size:12px;color:#334155;padding:6px 2px 0;line-height:1.8;"></div>
        <div class="rcnm-legend" style="font-size:11px;color:#475569;padding:6px 2px 0;line-height:1.7;">${legendHTML(m)}</div>
        <div class="rcnm-photos" style="padding:6px 0 0">${photoStrip(m)}</div>
        <p class="caption" style="margin:4px 0 0;">${wiki.resolveLinks ? wiki.resolveLinks(esc(caption(item))) : esc(caption(item))}</p>
        ${controls}
        ${walkBar(item)}
        ${canOpen(item) || (RL && (RL.togetherButton(item) || RL.frameSwitch)) ? `<div style="text-align:center;padding-top:6px">${canOpen(item) ? `<button class="rcnm-open" style="cursor:pointer;font-size:12px;padding:2px 8px" title="Open full size to view and edit">Open ↗</button> ` : ''}${canOpen(item) && m.parcels.length ? `<button class="rcnm-photo-pick" style="cursor:pointer;font-size:12px;padding:2px 8px" title="Then tap a point to change its name or photo, or remove it">✎ Change a point</button> ` : ''}${RL ? RL.togetherButton(item) : ''} ${RL && RL.frameSwitch ? RL.frameSwitch('map') : ''} ${RL && RL.hoverSwitch ? RL.hoverSwitch() : ''}</div>` : ''}
      </div>
      <style>
        .rcnm-label{background:none;border:0}
        .rcnm-flash{animation:rcnmFlash 2s ease-out forwards}
        @keyframes rcnmFlash{0%,30%,60%{stroke-opacity:1;stroke-width:6px}15%,45%{stroke-opacity:.25;stroke-width:3px}100%{stroke-opacity:0;stroke-width:9px}}
        .rcnm-label span{display:inline-block;transform:translate(9px,-50%);white-space:nowrap;font:600 11px system-ui,sans-serif;color:#1e1b4b;background:rgba(255,255,255,.88);border-radius:4px;padding:1px 4px;box-shadow:0 1px 3px rgba(0,0,0,.2);pointer-events:none}
        .rcnm-key{display:inline-flex;align-items:center;gap:4px;margin-right:10px;white-space:nowrap}
        .rcnm-dot{display:inline-block;width:9px;height:9px;border-radius:50%;border:1px solid #fff;box-shadow:0 0 0 1px #cbd5e1}
      </style>`)
    if (!m.parcels.length && lineup) {
      $item.find('#' + id).html('<p style="padding:12px;color:#64748b">Nothing to collect yet. Open co-op pages to the left of this one, then press ↻.</p>')
      return
    }
    // An empty map still draws, so ⌖ can start it from where you stand.
    if (!m.parcels.length) $item.find('.rcnm-legend').html('No points yet. Press ⌖ on the map to find where you are, or double-click to add lines of the form <code>48.75, -122.48 Name</code>.')
    loadLeaflet(() => draw($item, item, m, id))
  }

  function draw ($item, item, m, id) {
    const L = window.L
    const map = L.map(id, { scrollWheelZoom: false, zoomControl: true, attributionControl: true })
    const bases = basemaps()
    const sent = m.view && m.view.basemap
    const first = (BASE_NAMES.includes(sent) && sent) || storedBase() || (BASE_NAMES.includes(item.basemap) ? item.basemap : 'Light')
    bases[first].addTo(map)
    const styles = L.control.layers(bases, null, { position: 'topleft', collapsed: true }).addTo(map)
    labelStyles(styles, BASE_NAMES, first)

    const byId = {}
    m.parcels.forEach(p => { byId[p.id] = p })
    const drawn = { map, markers: {}, ties: [], labels: null, base: first }
    drawn.setBase = name => {
      if (name === drawn.base || !bases[name]) return
      map.removeLayer(bases[drawn.base]); bases[name].addTo(map); drawn.base = name
    }
    map.on('baselayerchange', e => {
      if (e.name === drawn.base) return   // the map's own first style arriving, not a pick by the reader
      drawn.base = e.name
      labelStyles(styles, BASE_NAMES, e.name)
      try { localStorage.setItem(BASEMAP_KEY, e.name) } catch (err) {}
      followBase(e.name)
    })

    // Ties first, so the points sit on top and stay clickable.
    ;(m.links || []).forEach(l => {
      const a = byId[l.from], b = byId[l.to]
      if (!a || !b) return
      const k = (m.linkKinds || {})[l.kind] || {}
      const line = L.polyline([a.latLng, b.latLng], {
        color: k.color || DEFAULT_COLOR, weight: k.weight || 2.5,
        dashArray: k.dash || null, opacity: 0.85
      }).bindTooltip(esc(l.label || k.label || ''), { sticky: true }).addTo(map)
      drawn.ties.push({ key: l.from + '>' + l.to, layer: line, weight: k.weight || 2.5 })
    })

    const $page = $item.parents('.page:first'), el = $item.get(0)
    m.parcels.forEach(p => {
      const t = (m.types || {})[p.type] || {}
      const c = p.contact || {}
      const tip = `<b>${esc(p.label)}</b>` + (t.label ? `<br>${esc(t.label)}` : '')
        + (c.website ? `<br>${esc(c.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}` : '')
        + (c.phone ? `<br>${esc(c.phone)}` : '')
        + (p.photo ? `<br><img src="${esc(p.photo)}" alt="" style="width:160px;max-height:120px;object-fit:cover;border-radius:4px;margin-top:4px">` : '')
      const hint = () => RL && RL.others(el)
        ? '<br><i style="color:#64748b">click to light it beside · shift-click to open its page</i>'
        : '<br><i style="color:#64748b">click to open its page</i>'
      // A click lights the point in the items beside it; it opens the point's page
      // when nothing beside it lights up. Shift-click opens the page at the end of
      // the lineup, keeping the pages already open.
      drawn.markers[p.id] = L.circleMarker(p.latLng, {
        radius: 7, fillColor: t.color || DEFAULT_COLOR, color: '#fff', weight: 1.5, fillOpacity: 0.95
      }).bindTooltip(() => tip + hint(), { direction: 'top', offset: [0, -6] })
        .on('click', e => {
          L.DomEvent.stopPropagation(e)
          if (el.rcnmPhotoFor) { el.rcnmPhotoFor(p); return }   // ✎ Change a point is waiting for a tap
          if (e.originalEvent && e.originalEvent.shiftKey) { wiki.doInternalLink(p.wikiTitle || p.label, null); return }
          if (RL && !(el.rcnmWalk && el.rcnmWalk.w !== null)) {
            if (el.rcnmFollow) { el.rcnmFollow = null; walkPaint(el, item, true) }
            if (RL.click(el, 'map', { place: p.id, label: p.label })) return
          }
          // beside items that follow, open it at the end so they stay open
          wiki.doInternalLink(p.wikiTitle || p.label, RL && RL.others(el) ? null : $page)
        })
        .addTo(map)
    })

    // The item's own view: where the map opens, and where a walk's overview steps return to.
    const v = m.view
    drawn.home = () => {
      if (v && Array.isArray(v.bounds)) {
        // An area saved from the full map: show all of it, in half steps of zoom so this
        // small map does not show up to twice as much; the buttons keep whole steps.
        const snap = map.options.zoomSnap
        map.options.zoomSnap = 0.5
        map.fitBounds(v.bounds, { animate: false })
        map.options.zoomSnap = snap
      } else if (v && v.lat != null) map.setView([v.lat, v.lng], v.zoom || 11)
      else if (!m.parcels.length) map.setView([39, -98], 3)
      else if (m.parcels.length === 1) map.setView(m.parcels[0].latLng, 13)
      else map.fitBounds(L.latLngBounds(m.parcels.map(p => p.latLng)), { padding: [24, 24], maxZoom: 15 })
    }
    drawn.home()
    locateControl($item, item, map)
    changeLater($item, item, el)
    el.rcnmDrawn = drawn
    // Whole / Step (rcn-lineup-follow). Whole and ⤢ go back to the item's own view,
    // then pan and zoom are yours; Step goes to what is lit now.
    if (RL && RL.bindFrame) RL.bindFrame(el, 'map', (fr, fit) => { if (fr === 'whole' || fit) drawn.home(); else walkPaint(el, item, true) })
    // A click on the map itself lets go of what this map last lit beside it.
    map.on('click', () => { if (RL && el.rcnClicked) RL.click(el, 'map', { clear: true }) })
    map.on('zoomend moveend', () => walkDeclutter(drawn))

    // Dragging the map must not drag the item, and a double-click on the map
    // should open the editor, as it does anywhere else on the item.
    // (Not L.DomEvent.disableClickPropagation: its one-shot click guard makes the
    // map ignore every second click, so a click on the map could not let go.)
    L.DomEvent.on(document.getElementById(id), 'mousedown touchstart dblclick', L.DomEvent.stopPropagation)
    map.doubleClickZoom.disable()
  }

  // ⌖ Where am I? The browser asks the person first, then this map flies to the
  // device's spot and shows how sure it is (the pale circle). Nothing is saved and
  // the spot goes nowhere unless the person presses + Add as a point or Open here;
  // either one rounds it to 4 decimals (about 11 m), since a saved spot stays in the
  // page's history and travels with every fork. Works on phones too: browsers only
  // share location with https pages (and localhost), which wiki sites are.
  function locateControl ($item, item, map) {
    const L = window.L
    const box = $item.find('.rcnm-here')
    let mark = null, spot = null, photo = null
    const close = ' <button class="rcnm-here-x" title="Close" style="cursor:pointer">×</button>'
    const say = html => box.html(html + close).show()
    const r4 = x => Math.round(x * 1e4) / 1e4
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    const far = m => m < 1000 ? `${m} m (${Math.round(m * 3.281)} ft)` : `${(m / 1000).toFixed(1)} km (${(m / 1609).toFixed(1)} mi)`
    const SETTINGS = 'On a phone or Mac, Location Services must also be on for your browser: '
      + 'iPhone: Settings → Privacy &amp; Security → Location Services → Safari Websites. '
      + 'Android: Settings → Location. Mac: System Settings → Privacy &amp; Security → Location Services.'

    const Ctl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd () {
        const div = L.DomUtil.create('div', 'leaflet-bar')
        const a = L.DomUtil.create('a', 'rcnm-locate', div)
        a.href = '#'
        a.setAttribute('role', 'button')
        a.title = 'Where am I? Show this device on the map'
        a.textContent = '⌖'
        a.style.fontSize = '18px'
        L.DomEvent.disableClickPropagation(div)
        L.DomEvent.on(a, 'click', e => { L.DomEvent.preventDefault(e); find() })
        return div
      }
    })
    new Ctl().addTo(map)

    function find () {
      if (!navigator.geolocation) return say('This browser cannot tell where it is.')
      if (!window.isSecureContext) return say('Browsers only share location with https pages, and this page is not https.')
      say('Finding where you are… Your browser may ask first.')
      navigator.geolocation.getCurrentPosition(found, failed, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 })
    }

    function failed (err) {
      if (err.code === 1) say('Location is turned off for this site. To allow it, use the site settings beside the address bar, then press ⌖ again. ' + SETTINGS)
      else if (err.code === 3) say('It took too long to find where you are. Press ⌖ to try again.')
      else say('This device could not work out where it is. ' + SETTINGS)
    }

    function found (pos) {
      const lat = pos.coords.latitude, lng = pos.coords.longitude
      const acc = Math.max(1, Math.round(pos.coords.accuracy || 0))
      spot = { lat, lng }
      photo = null
      if (mark) map.removeLayer(mark)
      const ring = L.circle([lat, lng], { radius: acc, color: '#2563eb', weight: 1, fillOpacity: 0.12, interactive: false })
      mark = L.layerGroup([ring,
        L.circleMarker([lat, lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('You are here')
      ]).addTo(map)
      map.flyToBounds(ring.getBounds(), { maxZoom: 17, padding: [24, 24], duration: 1 })
      const keep = canOpen(item)
        ? '<br><input class="rcnm-here-name" placeholder="Name this spot" aria-label="Name for this point" enterkeyhint="done" autocomplete="off" style="font-size:16px;width:11em;max-width:60%;padding:2px 6px"> '
          + (Speech ? '<button class="rcnm-here-mic" style="cursor:pointer;font-size:15px" title="Say the name instead of typing it">🎤</button> ' : '')
          + '<button class="rcnm-here-cam" style="cursor:pointer;font-size:15px" title="Take a photo of this spot, or choose one">📷</button><span class="rcnm-here-pic"></span> '
          + '<button class="rcnm-here-add" style="cursor:pointer" title="Save this spot as a point on this map">+ Add as a point</button> '
          + '<button class="rcnm-here-view" style="cursor:pointer" title="Save this spot as the place this map opens">Open here</button>'
          + '<br><i style="color:#64748b">Nothing is saved unless you press one of these. Saving puts this spot, rounded to about 11 m, into the page and its history.</i>'
        : ''
      say(`<b style="color:#2563eb">●</b> You are here, give or take ${far(acc)}.` + keep)
    }

    box.on('click', '.rcnm-here-x', e => {
      e.stopPropagation()
      if (listening) listening.abort()
      if (mark) { map.removeLayer(mark); mark = null }
      box.hide().empty()
    })
    box.on('click', '.rcnm-here-cam', e => {
      e.stopPropagation()
      pickPhoto(file => {
        const pic = box.find('.rcnm-here-pic').text(' reading…')
        shrinkPhoto(file).then(b => {
          photo = b
          pic.html(`<img src="${URL.createObjectURL(b)}" alt="" style="height:32px;vertical-align:middle;border-radius:3px;margin-left:4px">`)
        }, err => pic.text(' ' + err.message))
      })
    })
    box.on('click', '.rcnm-here-add', async e => {
      e.stopPropagation()
      if (!spot) return
      const label = String(box.find('.rcnm-here-name').val() || '').replace(/\s+/g, ' ').trim() || 'Here'
      const lat = r4(spot.lat), lng = r4(spot.lng)
      let url = null
      if (photo) {
        const btn = $(e.currentTarget).prop('disabled', true).text('Saving photo…')
        try { url = await photoFile(photo) } catch (err) {
          btn.prop('disabled', false).text('+ Add as a point')
          box.find('.rcnm-here-pic').text(' Photo not saved: ' + err.message + '.')
          return
        }
      }
      if (url || item.map) {
        if (!item.map) item.map = model(item)   // a photo needs the map field; the text lines stay for search
        const ids = new Set(item.map.parcels.map(p => p.id))
        let n = item.map.parcels.length, pid
        do { pid = 'p' + n++ } while (ids.has(pid))
        item.map.parcels.push(Object.assign({ id: pid, label, latLng: [lat, lng] }, url ? { photo: url } : {}))
        item.text = String(item.text || '').replace(/\s+$/, '') + '\n' + lat + ', ' + lng + ' ' + label   // so wiki search finds it
      } else {
        const t = String(item.text || '').replace(/\s+$/, '')
        item.text = (t ? t + '\n' : 'Map\n') + lat + ', ' + lng + ' ' + label   // first line is the caption
      }
      save($item, item)
    })
    box.on('click', '.rcnm-here-view', e => {
      e.stopPropagation()
      if (!spot) return
      const v = { lat: r4(spot.lat), lng: r4(spot.lng), zoom: map.getZoom() }
      const was = model(item).view
      if (was && was.basemap) v.basemap = was.basemap   // Open here moves the area, not the style
      if (item.map) item.map.view = v
      else item.view = v
      save($item, item)
    })
    // 🎤 Say the name. The browser's own speech recognition (Chrome, Edge, Safari,
    // phones included); it asks for the microphone first. Chrome sends the sound to
    // Google to turn it into words, Safari to Apple. Where there is no such thing
    // (Firefox) the button is not shown, and the keyboard's own dictation still works.
    let listening = null
    box.on('click', '.rcnm-here-mic', e => {
      e.stopPropagation()
      const mic = $(e.currentTarget), input = box.find('.rcnm-here-name')
      if (listening) { listening.stop(); return }
      const rec = new (window.SpeechRecognition || window.webkitSpeechRecognition)()
      rec.lang = navigator.language || 'en-US'
      rec.interimResults = true
      rec.maxAlternatives = 1
      rec.onresult = ev => {
        const words = Array.from(ev.results).map(r => r[0].transcript).join('')
        input.val(words.replace(/[.!?]+$/, '').trim())
      }
      rec.onerror = ev => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') input.attr('placeholder', 'Microphone is off for this site')
        else if (ev.error === 'no-speech') input.attr('placeholder', 'Heard nothing — press 🎤 again')
      }
      rec.onend = () => { listening = null; mic.text('🎤').attr('title', 'Say the name instead of typing it') }
      listening = rec
      mic.text('● Stop').attr('title', 'Listening… press to stop')
      input.val('').attr('placeholder', 'Listening…')
      try { rec.start() } catch (err) { rec.onend() }
    })
    box.on('keydown', '.rcnm-here-name', e => { if (e.key === 'Enter') box.find('.rcnm-here-add').click() })
  }

  // ✎ Change a point: the next tap on a point fills the box under the map with
  // its name (type or 🎤), its photo (📷 to add or replace), Save, and — kept apart,
  // needing a second press — remove the point with its ties.
  function changeLater ($item, item, el) {
    const box = $item.find('.rcnm-here')
    const X = ' <button class="rcnm-here-x" title="Close" style="cursor:pointer">×</button>'
    const say = html => box.html(html + X).show()
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    let cur = null   // { p, photo: Blob|null, dropPhoto: bool }
    const stop = () => { el.rcnmPhotoFor = null; $item.find('.rcnm-photo-pick').css('outline', '') }
    const btn = 'cursor:pointer;font-size:15px'

    $item.find('.rcnm-photo-pick').on('click', e => {
      e.stopPropagation()
      if (el.rcnmPhotoFor) { stop(); box.hide().empty(); return }
      $item.find('.rcnm-photo-pick').css('outline', '2px solid #2563eb')
      say('Tap the point to change.')
      el.rcnmPhotoFor = p => { stop(); open(p) }
    })

    function open (p) {
      cur = { p, photo: null, dropPhoto: false }
      say(`<b>Change this point</b><br>`
        + `<input class="rcnm-here-name" value="${esc(p.label)}" aria-label="Name of this point" enterkeyhint="done" autocomplete="off" style="font-size:16px;width:11em;max-width:60%;padding:2px 6px"> `
        + (Speech ? `<button class="rcnm-here-mic" style="${btn}" title="Say the name instead of typing it">🎤</button> ` : '')
        + `<button class="rcnm-chg-cam" style="${btn}" title="${p.photo ? 'Replace the photo' : 'Take a photo of this point, or choose one'}">📷</button><span class="rcnm-chg-pic"></span> `
        + `<button class="rcnm-chg-save" style="cursor:pointer">Save</button>`
        + `<div style="margin-top:8px;padding-top:6px;border-top:1px dashed #cbd5e1">`
        + `<button class="rcnm-chg-del" style="cursor:pointer;font-size:11px;color:#b91c1c;background:none;border:1px solid #fca5a5;border-radius:4px;padding:1px 6px">Remove this point…</button></div>`)
      pic()
      box.find('.rcnm-here-name').trigger('focus')
    }
    function pic () {
      const p = cur.p, span = box.find('.rcnm-chg-pic')
      const thumb = src => `<img src="${src}" alt="" style="height:32px;vertical-align:middle;border-radius:3px;margin-left:4px">`
      if (cur.photo) span.html(thumb(URL.createObjectURL(cur.photo)) + ' <button class="rcnm-chg-nopic" style="cursor:pointer;font-size:11px;background:none;border:0;color:#64748b;text-decoration:underline">undo</button>')
      else if (p.photo && !cur.dropPhoto) span.html(thumb(esc(p.photo)) + ' <button class="rcnm-chg-nopic" style="cursor:pointer;font-size:11px;background:none;border:0;color:#64748b;text-decoration:underline">remove photo</button>')
      else if (p.photo) span.html(' <i style="color:#64748b">photo will be removed</i> <button class="rcnm-chg-nopic" style="cursor:pointer;font-size:11px;background:none;border:0;color:#64748b;text-decoration:underline">undo</button>')
      else span.empty()
    }

    box.on('click', '.rcnm-chg-cam', e => {
      e.stopPropagation()
      pickPhoto(file => {
        box.find('.rcnm-chg-pic').text(' reading…')
        shrinkPhoto(file).then(b => { cur.photo = b; cur.dropPhoto = false; pic() }, err => box.find('.rcnm-chg-pic').text(' ' + err.message))
      })
    })
    box.on('click', '.rcnm-chg-nopic', e => {
      e.stopPropagation()
      if (cur.photo) cur.photo = null
      else cur.dropPhoto = !cur.dropPhoto
      pic()
    })
    box.on('keydown', '.rcnm-here-name', e => { if (e.key === 'Enter' && cur) box.find('.rcnm-chg-save').click() })

    box.on('click', '.rcnm-chg-save', async e => {
      e.stopPropagation()
      if (!cur) return
      const p = cur.p
      const label = String(box.find('.rcnm-here-name').val() || '').replace(/\s+/g, ' ').trim() || p.label
      let url = null
      if (cur.photo) {
        const b = $(e.currentTarget).prop('disabled', true).text('Saving photo…')
        try { url = await photoFile(cur.photo) } catch (err) {
          b.prop('disabled', false).text('Save')
          box.find('.rcnm-chg-pic').text(' Photo not saved: ' + err.message + '.')
          return
        }
      }
      if (!item.map && !url) {
        // A text-only map stays text: rewrite the point's own line.
        const lines = String(item.text || '').split('\n'), i = +String(p.id).slice(1)
        const m = POINT.exec((lines[i] || '').trim())
        if (m) lines[i] = m[1] + ', ' + m[2] + ' ' + label
        item.text = lines.join('\n')
      } else {
        const own = ownParcel(item, p.id)
        if (!own) return say('That point is not part of this map.')
        if (own.label !== label) {
          // keep the search copy in the text in step: lines that begin with the old name
          const old = own.label
          item.text = String(item.text || '').split('\n').map((ln, k) => k && ln.startsWith(old) ? label + ln.slice(old.length) : ln).join('\n')
          own.label = label
          // and the walks: a step that names the point now says its new name (Dec 2026)
          walkFollowWords(item.map.walks, old, label)
        }
        if (url) own.photo = url
        else if (cur.dropPhoto) delete own.photo
      }
      cur = null
      save($item, item)
    })

    // Remove: the first press only asks; the second, on a different button, does it.
    box.on('click', '.rcnm-chg-del', e => {
      e.stopPropagation()
      if (!cur) return
      $(e.currentTarget).replaceWith(`<span style="font-size:12px;color:#b91c1c">Remove <b>${esc(cur.p.label)}</b>${item.map && (item.map.links || []).some(l => l.from === cur.p.id || l.to === cur.p.id) ? ' and its ties' : ''}? Page history keeps it. </span>`
        + `<button class="rcnm-chg-del2" style="cursor:pointer;font-size:12px;color:#fff;background:#b91c1c;border:0;border-radius:4px;padding:2px 8px">Yes, remove it</button> `
        + `<button class="rcnm-chg-keep" style="cursor:pointer;font-size:12px">Keep it</button>`)
    })
    box.on('click', '.rcnm-chg-keep', e => { e.stopPropagation(); if (cur) open(cur.p) })
    box.on('click', '.rcnm-chg-del2', e => {
      e.stopPropagation()
      if (!cur) return
      const p = cur.p
      if (!item.map) {
        const lines = String(item.text || '').split('\n'); lines.splice(+String(p.id).slice(1), 1)
        item.text = lines.join('\n')
      } else {
        const id = p.id
        item.map.parcels = item.map.parcels.filter(q => q.id !== id)
        item.map.links = (item.map.links || []).filter(l => l.from !== id && l.to !== id)
        ;(item.map.walks || []).forEach(w => (w.steps || []).forEach(st => {
          if (st.points) st.points = st.points.filter(x => String(x) !== String(id))
          if (st.ties) st.ties = st.ties.filter(t => !String(t).split('>').includes(String(id)))
        }))
        item.text = String(item.text || '').split('\n').filter((ln, k) => !(k && p.label && ln.startsWith(p.label))).join('\n')
      }
      cur = null
      save($item, item)
    })
    box.on('click', '.rcnm-here-x', () => { stop(); cur = null })
  }

  function save ($item, item) {
    const wk = $item.get(0).rcnmWalk
    if (wk && wk.w !== null && wk.end) wk.end()   // the walk being played may have just changed
    wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
    emit($item, item)
  }


  // ⓘ — this plugin's About page in one click. FedWiki opens it with Cmd/Ctrl-I,
  // but only from the item's text editor, which people seldom open when the real
  // work happens elsewhere. Redraws empty the item, so the mark puts itself back.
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
    aboutMark($item, 'rcnmap')
    bindWalk($item, item)
    $item.on('click', '.rcnm-open', e => { e.stopPropagation(); openTool($item, item) })
    $item.on('click', '.rcn-together', e => { e.stopPropagation(); RL.openTogether(item) })
    $item.dblclick(e => { if (!$(e.target).closest('button, .walk-bar, .rcnm-here, .rcnm-photos').length) wiki.textEditor($item, item) })
    $item.on('click', '.rcnm-refresh', e => { e.stopPropagation(); emit($item, item) })
    $item.on('click', '.rcnm-freeze', e => {
      e.stopPropagation()
      if (e.shiftKey) { if (item.frozen) { delete item.frozen; save($item, item) } return }
      const got = merge(collect($item))
      if (!got.parcels.length) return
      item.frozen = item.frozen ? merge([item.frozen, got]) : got
      save($item, item)
    })
  }

  if (typeof window !== 'undefined') {
    window.plugins.rcnmap = { emit, bind }
    if (!window.rcnmapListener) {
      window.rcnmapListener = toolListener
      window.addEventListener('message', toolListener)
    }
  }
  if (typeof module !== 'undefined') {
    module.exports = { model, caption, merge, lineupOn, walkList, stepLit, toolUrl }
  }

})()
