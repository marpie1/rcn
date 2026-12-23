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

  // RCN Timeline — a small timeline on a wiki page: intervals as bars with their
  // fuzzy edges, the links between them, a date axis. The full RCN Timeline
  // (tools/rcn-timeline.html) solves and edits; this draws what the item holds.
  //
  //   item.timeline = { intervals:[{id,label,start,end,startFuzz,endFuzz,color,
  //                                 row,who,conf,note,page?,coops?}],
  //                     links:[{from,to,rel,who,note}] }
  //     — the Timeline tool's own export format. Dates are drawn as stored; no
  //       solving happens here. `page` names the wiki page a bar opens.
  //     — `rel` may be one relation ("meets") or a list (["before","meets"]),
  //       so the tool's parked relation-sets work does not break this plugin.
  //   item.text = first line the caption; the rest the intervals and links in
  //               words, for search and for wikis without this plugin.
  //
  // An item with no `timeline` is drawn from its text, in the tool's own
  // sentence form: "Label = Jan 2020 .. Jun 2021" (or "= 1970 .. 2026").

  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const MON_NAME = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const PALETTE = ['#2563eb', '#c0392b', '#1a7a4a', '#8e5cc4', '#d4a017', '#d4549a', '#0d9488', '#64748b']
  const ROW_H = 26, BAR_H = 14, AXIS_H = 22, PAD = 10
  const LINK_COLOR = '#7c3aed'
  const NS = 'http://www.w3.org/2000/svg'

  // The full RCN Timeline. A local wiki opens the working copy served on :8765.
  // Anywhere else: the site's own copy in its assets if it has one, otherwise
  // the shared copy beside the Graph Tool on marc.relocalizecreativity.net, so
  // one upload serves every site. An item may name its own with a `tool` field.
  // The tool opens any timeline passed as #tl=<base64 JSON>, so opening needs
  // nothing from the tool but that.
  const HERE = typeof window !== 'undefined' ? window.location : { hostname: '', origin: '' }
  const LOCAL = /(^|\.)localhost$/.test(HERE.hostname)
  const LOCAL_URL = 'http://localhost:8765/tools/rcn-timeline.html'
  const SITE_URL = HERE.origin + '/assets/rcn-timeline/rcn-timeline.html'
  const SHARED_URL = 'https://marc.relocalizecreativity.net/assets/Drag/rcn-timeline.html'
  function toolUrl (item) {
    if (item.tool) return Promise.resolve(item.tool)
    if (LOCAL) return Promise.resolve(LOCAL_URL)
    return fetch(SITE_URL, { method: 'HEAD', cache: 'no-store' })
      .then(r => (r.ok ? SITE_URL : SHARED_URL), () => SHARED_URL)
  }
  const b64 = str => btoa(unescape(encodeURIComponent(str)))

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  // "Jul 1 2019", "Jul 2019", "2019", "2019-07-01" -> fractional year.
  function toYear (d) {
    if (d == null || d === '') return null
    if (typeof d === 'number') return d
    const s = String(d).trim()
    let m
    if ((m = /^(-?\d{1,4})$/.exec(s))) return +m[1]
    if ((m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(s))) return frac(+m[1], +m[2] - 1, +(m[3] || 1))
    if ((m = /^([A-Za-z]{3})[a-z]*\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})$/.exec(s))) {
      const mo = MON.indexOf(m[1].toLowerCase())
      if (mo >= 0) return frac(+m[3], mo, +(m[2] || 1))
    }
    const t = Date.parse(s)
    return isNaN(t) ? null : frac(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate())
  }
  function frac (y, mo, day) {
    const a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1)
    return y + (Date.UTC(y, mo, day) - a) / (b - a)
  }
  function fmt (y) {
    const yr = Math.floor(y), ms = Date.UTC(yr, 0, 1) + (y - yr) * (Date.UTC(yr + 1, 0, 1) - Date.UTC(yr, 0, 1))
    const d = new Date(Math.round(ms / 864e5) * 864e5)   // to the nearest day, so Feb 1 never prints as Jan 31
    return MON_NAME[d.getUTCMonth()] + ' ' + d.getUTCDate() + ' ' + d.getUTCFullYear()
  }
  const relWords = r => Array.isArray(r) ? 'one of ' + r.join(', ') : (r || 'before')

  function caption (item) { return String(item.text || '').split('\n')[0] }

  // The item's own intervals and links, as stored (or read from its text).
  function rawOf (item) {
    if (item.timeline && Array.isArray(item.timeline.intervals)) {
      const t = item.timeline
      return Object.assign({ intervals: t.intervals, links: t.links || [] },
        Array.isArray(t.bands) && t.bands.length ? { bands: t.bands } : {}, t.sort ? { sort: t.sort } : {})
    }
    const ivs = []
    String(item.text || '').split('\n').forEach((line, i) => {
      const m = /^(.+?)\s*=\s*(.+?)\s*\.\.\s*(.+)$/.exec(line.trim())
      if (m) ivs.push({ id: 't' + i, label: m[1], start: m[2], end: m[3] })
    })
    return { intervals: ivs, links: [] }
  }

  const lineupOn = item => /^LINEUP\s*$/m.test(String(item.text || ''))

  // Merge timelines from several sources — this item's own, its frozen
  // collection, the pages to its left. An interval is the same interval when
  // its id is the same (the co-op timeline's ids are global), so the first copy
  // wins. Lanes are kept per source: a source's row N stays one lane, placed
  // after the lanes already taken, so a firm and the co-op it became stay side
  // by side. Links merge on from + to + relation.
  function merge (parts) {
    const seen = new Set(), lanes = new Map(), intervals = [], links = [], seenL = new Set()
    parts.forEach((part, pi) => {
      (part.intervals || []).forEach(v => {
        if (seen.has(v.id)) return
        seen.add(v.id)
        const key = pi + ':' + (v.row == null ? v.id : v.row)
        if (!lanes.has(key)) lanes.set(key, lanes.size)
        intervals.push(Object.assign({}, v, { row: lanes.get(key) }))
      })
      ;(part.links || []).forEach(l => {
        const k = l.from + '|' + l.to + '|' + JSON.stringify(l.rel || 'before')
        if (!seenL.has(k)) { seenL.add(k); links.push(l) }
      })
    })
    return { intervals, links }
  }

  // What this item draws: its own, then (frozen ? the frozen collection :
  // LINEUP ? what the pages to its left offer now : nothing).
  function effective ($item, item) {
    const parts = [rawOf(item)]
    if (item.frozen) parts.push(item.frozen)
    else if (lineupOn(item) && $item) parts.push(...collect($item))
    return parts.length === 1 ? parts[0] : merge(parts)
  }

  // Every timeline to the left of this item in the lineup — earlier pages, and
  // earlier items on this page — the way the native Map plugin's LINEUP reads
  // marker sources. Browser-side only: pages open in this window, nothing fetched.
  function collect ($item) {
    const all = $('.item'), here = all.index($item)
    const out = []
    all.slice(0, here).filter('.rcntimeline-source').each(function () {
      if (this.timelineData) out.push(this.timelineData())
    })
    return out
  }

  function model (item, $item) { return normalize(effective($item, item), rowsHow($item, item)) }

  // How the rows are arranged: 'band' (story bands, each under its name — only
  // when the timeline names bands), 'time' (one row per bar, earliest first), or
  // null (the rows as the file has them). The reader's choice is kept on the
  // item's element for this visit; the file's own "sort" is the default.
  function rowsHow ($item, item) {
    const t = item.timeline || {}, el = $item && $item.get(0)
    const how = (el && el.rcntRows) || t.sort || null
    return how === 'band' && !(Array.isArray(t.bands) && t.bands.length) ? null : how
  }

  // Dates as fractional years, lanes packed top to bottom.
  // how 'time': one lane per bar in date order. how 'band': each band (in the
  // file's order, then "Other") gets a heading lane with its name, then the rows
  // its bars use, in their order. heads: [{lane, label}].
  function normalize (raw, how) {
    const ivs = raw.intervals, links = raw.links
    const out = []
    ivs.forEach((v, i) => {
      const s = toYear(v.start != null ? v.start : v.s)
      if (s == null) return
      let e = toYear(v.end != null ? v.end : v.e)
      if (e == null) e = s + 1
      out.push(Object.assign({}, v, {
        s, e, sf: +(v.startFuzz != null ? v.startFuzz : v.sf) || 0, ef: +(v.endFuzz != null ? v.endFuzz : v.ef) || 0,
        color: v.color || PALETTE[i % PALETTE.length], row: v.row == null ? i : v.row
      }))
    })
    if (how === 'time') {
      out.slice().sort((a, b) => a.s - b.s || a.e - b.e).forEach((v, k) => { v.lane = k })
      return { intervals: out, links, lanes: out.length, heads: [] }
    }
    if (how === 'band' && raw.bands && raw.bands.length) {
      const ids = raw.bands.map(b => b.id), groups = raw.bands.map(b => ({ label: b.label || b.id, ivs: [] }))
      const other = { label: 'Other', ivs: [] }
      out.forEach(v => { const k = ids.indexOf(v.band); (k < 0 ? other : groups[k]).ivs.push(v) })
      if (other.ivs.length) groups.push(other)
      const heads = []
      let lane = 0
      groups.forEach(g => {
        if (!g.ivs.length) return
        const rows = Array.from(new Set(g.ivs.map(v => v.row))).sort((a, b) => a - b)
        heads.push({ lane: lane++, label: g.label, color: bandColor(g.ivs), last: lane + rows.length - 1 })
        g.ivs.forEach(v => { v.lane = lane + rows.indexOf(v.row) })
        lane += rows.length
      })
      return { intervals: out, links, lanes: lane, heads }
    }
    // Lanes in use, packed top to bottom in their original order.
    const lanes = Array.from(new Set(out.map(v => v.row))).sort((a, b) => a - b)
    out.forEach(v => { v.lane = lanes.indexOf(v.row) })
    return { intervals: out, links, lanes: lanes.length, heads: [] }
  }

  // A band's colour (Dec 2026): the colour most of its bars share, or slate when
  // that is too pale to read as text on white.
  function bandColor (ivs) {
    const n = {}; let best = null
    ivs.forEach(v => { n[v.color] = (n[v.color] || 0) + 1; if (!best || n[v.color] > n[best]) best = v.color })
    const m = /^#?([0-9a-f]{6})$/i.exec(best || '')
    if (!m) return '#334155'
    const c = [0, 2, 4].map(k => { const u = parseInt(m[1].substr(k, 2), 16) / 255; return u <= 0.03928 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4) })
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.2 ? '#334155' : '#' + m[1]
  }

  // A tick step that gives four to seven labels across the span.
  function ticks (lo, hi) {
    const span = hi - lo
    const D = 1 / 365.25, steps = [D, 2 * D, 7 * D, 14 * D, 1 / 12, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100]
    const step = steps.find(s => span / s <= 7) || 100
    const out = []
    if (step >= 1 / 12 && step < 1) {   // months on real month starts, not twelfths of a year
      const every = Math.round(step * 12)
      for (let y = Math.floor(lo), mo = 0; y <= Math.ceil(hi); mo += every) {
        if (mo >= 12) { y += Math.floor(mo / 12); mo %= 12 }
        const t = frac(y, mo, 1)
        if (t > hi + 1e-9) break
        if (t >= lo - 1e-9) out.push({ t, label: fmt(t).replace(/ \d+ /, ' ') })
      }
      return out
    }
    for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) {
      // years, or days and weeks as "Mon D"
      out.push({ t, label: step >= 1 ? String(Math.round(t)) : step >= 1 / 12 ? fmt(t).replace(/ \d+ /, ' ') : fmt(t).replace(/ \d+$/, '') })
    }
    return out
  }

  let measureCtx = null
  function textWidth (s) {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d')
    measureCtx.font = '600 11px system-ui, -apple-system, sans-serif'
    return measureCtx.measureText(s).width + 4
  }
  function fitText (s, w) {
    if (textWidth(s) <= w) return s
    if (w < textWidth(s.slice(0, 3) + '…')) return ''
    let lo = 3, hi = s.length
    while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (textWidth(s.slice(0, m).trimEnd() + '…') <= w) lo = m; else hi = m - 1 }
    return s.slice(0, lo).trimEnd() + '…'
  }

  // range: {lo, hi} in years, to draw just that stretch (a walk step); else the whole timeline.
  function draw ($item, item, m, range) {
    const titles = !(RL && RL.hoverOff && RL.hoverOff())   // the lineup's Hover text switch (rcn-lineup-follow)
    const W = Math.max(280, ($item.width() || 420) - 18)
    const H = AXIS_H + m.lanes * ROW_H + PAD
    let lo = Math.min(...m.intervals.map(v => v.s - v.sf)), hi = Math.max(...m.intervals.map(v => v.e + v.ef))
    const pad = Math.max((hi - lo) * 0.03, 0.25); lo -= pad; hi += pad
    if (range) { lo = range.lo; hi = range.hi }
    const offStage = v => range && (v.e + v.ef < lo || v.s - v.sf > hi)
    const x = t => PAD + (t - lo) / (hi - lo) * (W - 2 * PAD)
    const yMid = lane => AXIS_H + lane * ROW_H + ROW_H / 2
    const byId = {}; m.intervals.forEach(v => { byId[v.id] = v })

    const parts = []
    const defs = []
    // axis
    ticks(lo, hi).forEach(k => {
      parts.push(`<line x1="${x(k.t)}" y1="${AXIS_H - 4}" x2="${x(k.t)}" y2="${H - PAD / 2}" stroke="#eef2f7"/>`)
      parts.push(`<text x="${x(k.t) + 3}" y="${AXIS_H - 8}" font-size="10" fill="#94a3b8">${esc(k.label)}</text>`)
    })
    parts.push(`<line x1="0" y1="${AXIS_H - 4}" x2="${W}" y2="${AXIS_H - 4}" stroke="#e2e8f0"/>`)
    // band names, on their own lane at the left edge
    // (Dec 2026, Marc: make them readable) in the band's own colour, larger, in
    // ordinary capitals, with a faint stripe of that colour behind the whole band
    ;(m.heads || []).forEach(h => {
      const top = yMid(h.lane) - ROW_H / 2, bot = yMid(h.last) + ROW_H / 2, col = h.color || '#334155'
      parts.push(`<rect x="0" y="${top}" width="${W}" height="${bot - top}" fill="${col}" fill-opacity=".05"/>`)
      parts.push(`<line x1="0" y1="${top}" x2="${W}" y2="${top}" stroke="${col}" stroke-opacity=".5"/>`)
      parts.push(`<text x="${PAD}" y="${yMid(h.lane) + 4.5}" font-size="13" font-weight="700" fill="${col}">${esc(h.label)}</text>`)
    })

    // bars: the fuzz shoulders fade in and out, the core is solid
    m.intervals.forEach((v, i) => {
      const y = yMid(v.lane) - BAR_H / 2, gid = 'g' + Math.floor(Math.random() * 1e9) + i
      defs.push(`<linearGradient id="${gid}L"><stop offset="0" stop-color="${esc(v.color)}" stop-opacity="0"/><stop offset="1" stop-color="${esc(v.color)}" stop-opacity=".75"/></linearGradient>`)
      defs.push(`<linearGradient id="${gid}R"><stop offset="0" stop-color="${esc(v.color)}" stop-opacity=".75"/><stop offset="1" stop-color="${esc(v.color)}" stop-opacity="0"/></linearGradient>`)
      const xs = x(v.s), xe = Math.max(x(v.e), xs + 2)
      const tip = [v.label, fmt(v.s) + ' – ' + fmt(v.e),
        (v.sf || v.ef) ? 'uncertain by ' + [v.sf ? v.sf + ' yr before' : '', v.ef ? v.ef + ' yr after' : ''].filter(Boolean).join(', ') : '',
        v.who ? 'Source: ' + v.who : '', v.conf != null ? 'Confidence ' + Math.round(v.conf * 100) + '%' : '',
        v.note || '', ...propLines(v), v.page ? '— click to open ' + v.page : ''].filter(Boolean).join('\n')
      parts.push(`<g class="rcnt-bar" data-iv="${esc(v.id)}" data-page="${esc(v.page || '')}" style="cursor:${v.page ? 'pointer' : 'default'}">${titles ? `<title>${esc(tip)}</title>` : ''}`
        + (v.sf ? `<rect x="${x(v.s - v.sf)}" y="${y}" width="${xs - x(v.s - v.sf)}" height="${BAR_H}" fill="url(#${gid}L)"/>` : '')
        + (v.ef ? `<rect x="${xe}" y="${y}" width="${x(v.e + v.ef) - xe}" height="${BAR_H}" fill="url(#${gid}R)"/>` : '')
        + `<rect x="${xs}" y="${y}" width="${xe - xs}" height="${BAR_H}" rx="3" fill="${esc(v.color)}" fill-opacity=".85"/></g>`)
    })

    // links, over the bars: from the end of one to the start of the other
    m.links.forEach(l => {
      const a = byId[l.from], b = byId[l.to]
      if (!a || !b) return
      const rel = Array.isArray(l.rel) ? null : (l.rel || 'before')
      const x1 = rel === 'during' ? x((a.s + a.e) / 2) : x(a.e), y1 = yMid(a.lane)
      const x2 = rel === 'during' ? x((a.s + a.e) / 2) : x(b.s), y2 = yMid(b.lane)
      const dy = Math.max(12, Math.abs(y2 - y1) / 2)
      parts.push(`<path data-from="${esc(l.from)}" data-to="${esc(l.to)}" d="M${x1},${y1} C${x1},${y1 + (y2 > y1 ? dy : -dy)} ${x2},${y2 - (y2 > y1 ? dy : -dy)} ${x2},${y2}" fill="none" stroke="${LINK_COLOR}" stroke-width="1.2" stroke-opacity=".7"${Array.isArray(l.rel) ? ' stroke-dasharray="3 3"' : ''}>${titles ? `<title>${esc(a.label + ' ' + relWords(l.rel) + ' ' + b.label + (l.who ? '\nSource: ' + l.who : '') + (l.note ? '\n' + l.note : ''))}</title>` : ''}</path>`)
    })

    // labels last, on a white halo. At the bar's start when it fits there,
    // stopped short of the next bar in the same lane. A late, short bar whose
    // label runs off the right edge gets it just BEFORE the bar instead, ending
    // where the bar begins — pushed back over empty years it would read as a
    // bar that started decades early. Only when an earlier bar in the lane
    // fills that space does the label fall back to hugging the right edge.
    // Laid out right to left within each lane, so an earlier label stops where
    // a later one begins — a firm's label gives way to the co-op it became.
    const limit = {}
    m.intervals.slice().sort((a, b) => a.lane - b.lane || b.s - a.s).forEach(v => {
      if (offStage(v)) return   // zoomed in on a walk step: no label for a bar out of view
      let lx = Math.max(x(v.s) + 4, 4)
      const next = m.intervals.filter(o => o !== v && o.lane === v.lane && o.s > v.s).reduce((a, o) => Math.min(a, o.s), Infinity)
      const stop = Math.min(next < Infinity ? x(next) : W, limit[v.lane] != null ? limit[v.lane] : W)
      let room = stop - lx - 4
      const w = textWidth(v.label)
      if (next === Infinity && w > room) {
        const prevEnd = m.intervals.filter(o => o !== v && o.lane === v.lane && o.s < v.s)
          .reduce((a, o) => Math.max(a, x(o.e + o.ef)), 0)
        const before = x(v.s - v.sf) - 4 - w
        if (before >= Math.max(4, prevEnd + 4)) { lx = before; room = w }
        else { lx = Math.max(4, W - w - 4); room = W - lx - 4 }
      }
      const t = fitText(v.label, room)
      if (t) limit[v.lane] = Math.min(limit[v.lane] != null ? limit[v.lane] : W, lx - 6)
      if (t) parts.push(`<text data-iv="${esc(v.id)}" x="${lx}" y="${yMid(v.lane) + 4}" font-size="11" font-weight="600" fill="#1e293b" paint-order="stroke" stroke="#fff" stroke-width="3" stroke-linejoin="round" pointer-events="none">${esc(t)}</text>`)
    })

    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;font-family:system-ui,-apple-system,sans-serif"><defs>${defs.join('')}</defs>${parts.join('')}</svg>`
  }

  // ── Walk playback ──────────────────────────────────────────────────────
  // A walk, written in the RCN Timeline tool, is a list of steps: words to say
  // and the bars each step is about (item.timeline.walks = [{name, steps:[{say,
  // intervals:[ids], all?, ask?}]}]). Playing it here redraws the timeline over
  // just the years a step is about, fades the other bars (ones already visited
  // stay half lit), and speaks the words with the browser's own voice, shown as
  // a caption too. Same controls, keys and voice settings as the drawing plugin.
  const WALK_GHOST = 0.13, WALK_SEEN = 0.42

  function walkList (item) {
    const ws = item.timeline && item.timeline.walks
    return Array.isArray(ws) ? ws.filter(w => w && Array.isArray(w.steps) && w.steps.length) : []
  }
  const stepLit = st => (!st || st.all) ? null : new Set((st.intervals || []).map(String))

  // The years a step is about, with room either side; null = the whole timeline.
  function stepRange (m, st) {
    const lit = stepLit(st)
    const ivs = lit ? m.intervals.filter(v => lit.has(String(v.id))) : []
    if (!ivs.length) return null
    let lo = Math.min(...ivs.map(v => v.s - v.sf)), hi = Math.max(...ivs.map(v => v.e + v.ef))
    // at least 3 years, unless the bars are much shorter: then zoom in to them, down to 2 days (same rule as the tool)
    const ext = hi - lo, span = ext > 0 ? Math.max(ext, Math.min(3, 4 * ext), 2 / 365.25) : 3, mid = (lo + hi) / 2
    return { lo: mid - span * 0.62, hi: mid + span * 0.62 }
  }

  function walkFade ($item, m, walk, i) {
    const lit = stepLit(walk.steps[i])
    if (!lit) return
    const seen = new Set()
    walk.steps.slice(0, i).forEach(st => { const L = stepLit(st); if (L) L.forEach(id => seen.add(id)) })
    const op = id => lit.has(id) ? 1 : seen.has(id) ? WALK_SEEN : WALK_GHOST
    $item.find('.rcnt-canvas [data-iv]').each(function () { this.style.opacity = op(this.getAttribute('data-iv')) })
    $item.find('.rcnt-canvas [data-from]').each(function () {
      this.style.opacity = Math.min(op(this.getAttribute('data-from')), op(this.getAttribute('data-to')))
    })
    walkMark($item, lit)
  }

  // Following another item in the lineup (see rcn-lineup-follow): what it lights
  // here at full strength, what it lit before at half, the rest faded.
  function followFade ($item, f) {
    const op = id => RL.op(f, id)
    $item.find('.rcnt-canvas [data-iv]').each(function () { this.style.opacity = op(this.getAttribute('data-iv')) })
    $item.find('.rcnt-canvas [data-from]').each(function () {
      this.style.opacity = Math.min(op(this.getAttribute('data-from')), op(this.getAttribute('data-to')))
    })
    walkMark($item, f.lit)
  }

  // Each bar the step is about gets a pale ring. One pointer then moves to the bar the
  // words have reached: a ▼ over it, a line up to the date axis and its dates on the
  // axis, so it shows the thing and the time together; that bar's ring turns strong and
  // pulses as the pointer arrives. Indigo, like the caption box. Same as the tool.
  const PTR = '#4f46e5', PALE = '#c7d2fe'
  const still = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false } }
  const svgEl = (tag, a) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); return n }
  function walkMark ($item, lit) {
    const svg = $item.find('.rcnt-canvas svg')[0]
    if (!svg) return
    const W = +svg.getAttribute('width')
    $item.find('.rcnt-canvas g.rcnt-bar').each(function () {
      const id = this.getAttribute('data-iv')
      if (!lit.has(id)) return
      const b = this.getBBox()
      if (b.x + b.width < 0 || b.x > W) return
      svg.appendChild(svgEl('rect', { 'data-wkring': id, x: b.x - 3, y: b.y - 3, width: Math.max(8, b.width + 6), height: b.height + 6, rx: 5, fill: 'none', stroke: PALE, 'stroke-width': 1.5, 'pointer-events': 'none' }))
    })
    const wk = $item.get(0).rcntWalk
    if (wk && wk.ptr) ptrDraw($item, wk.ptr, false)
  }

  // Where the words reach each bar: the first place they use a clue only that bar's label
  // has. Clues, strongest first: acronyms (BHP), words (first five letters, so "reopens"
  // finds "reopened"), then the start year. A bar never named takes its turn in list order.
  const PTR_STOP = new Set(['with', 'from', 'that', 'this', 'into', 'over', 'again', 'first', 'begins', 'their', 'after', 'still', 'about'])
  function ptrClues (v) {
    const caps = (String(v.label).match(/\b[A-Z]{2,5}\b/g) || []).map(x => x.toLowerCase())
    const words = (String(v.label).toLowerCase().match(/[a-z\u00c0-\u024f]{4,}/g) || []).filter(x => !PTR_STOP.has(x)).map(x => x.slice(0, 5))
    return [caps, words, [fmt(v.s).split(' ').pop()]]
  }
  function ptrCues (m, st) {
    const byId = {}; m.intervals.forEach(v => { byId[String(v.id)] = v })
    const ids = (st.intervals || []).map(String).filter(id => byId[id]), text = String(st.say || '').toLowerCase(), n = ids.length
    const C = {}; ids.forEach(id => { C[id] = ptrClues(byId[id]) })
    const cues = ids.map((id, k) => {
      const others = new Set(); ids.forEach(o => { if (o !== id) C[o].forEach(t => t.forEach(x => others.add(x))) })
      let at = -1
      C[id].some(tier => {
        tier.forEach(x => {
          if (others.has(x)) return
          const i = x.length < 4 ? text.search(new RegExp('\\b' + x + '\\b')) : text.indexOf(x)
          if (i >= 0 && (at < 0 || i < at)) at = i
        })
        return at >= 0
      })
      return { id, k, at: at >= 0 ? at / Math.max(1, text.length) : k / n, v: byId[id] }
    })
    cues.sort((a, b) => a.at - b.at || a.k - b.k)
    if (cues.length) cues[0].at = 0
    return cues
  }
  // When: a recording's own clock, the voice's word boundaries when the browser sends
  // them, otherwise an estimate from the length of the words at the chosen rate.
  function ptrStart ($item, m, st) {
    const wk = $item.get(0).rcntWalk
    ptrStop(wk)
    if (!st || st.all) return
    const cues = ptrCues(m, st)
    if (!cues.length) return
    const len = Math.max(1, String(st.say || '').length)
    const p = wk.ptr = { cues, k: 0, len, t0: performance.now(), est: len * 1000 / (14 * walkPrefs().rate), spoken: null, geo: null, raf: 0 }
    ptrDraw($item, p, true)
    const tick = () => {
      if (wk.ptr !== p) return
      const f = recAudio && recAudio.duration > 0 && isFinite(recAudio.duration) ? recAudio.currentTime / recAudio.duration
        : p.spoken != null ? p.spoken / p.len : (performance.now() - p.t0) / p.est
      let k = p.k
      while (k + 1 < p.cues.length && p.cues[k + 1].at <= f) k++
      if (k !== p.k) { p.k = k; ptrDraw($item, p, true) }
      if (p.k < p.cues.length - 1) p.raf = requestAnimationFrame(tick)
    }
    tick()
  }
  function ptrStop (wk) { if (wk && wk.ptr) { cancelAnimationFrame(wk.ptr.raf); wk.ptr = null } }
  // The dates as the pointer shows them: the day when it is known, else the year.
  function ptrWhen (v) {
    const one = (y, f) => f >= 0.1 ? fmt(y).split(' ').pop() : fmt(y)
    return v.e - v.s < 1 / 365 ? one(v.s, v.sf) : one(v.s, v.sf) + ' – ' + one(v.e, v.ef)
  }
  function ptrDraw ($item, p, animate) {
    const svg = $item.find('.rcnt-canvas svg')[0]
    if (!svg) return
    $(svg).find('.rcnt-ptr').remove()
    const cue = p.cues[p.k], bar = $(svg).find('g.rcnt-bar').filter(function () { return this.getAttribute('data-iv') === cue.id })[0]
    if (!bar) return
    const W = +svg.getAttribute('width'), b = bar.getBBox(), core = bar.lastElementChild.getBBox()
    if (b.x + b.width < 0 || b.x > W) return
    const to = { x: Math.max(8, Math.min(W - 8, core.x)), y: b.y - 3 }
    const from = animate && p.geo && !still() ? p.geo : to
    p.geo = to
    const when = ptrWhen(cue.v), cw = textWidth(when) + 12
    const line = svgEl('line', { class: 'rcnt-ptr', stroke: PTR, 'stroke-width': 1.2, 'stroke-dasharray': '3 3', opacity: 0.8, 'pointer-events': 'none' })
    const tri = svgEl('path', { class: 'rcnt-ptr', fill: PTR, stroke: '#fff', 'stroke-width': 1, 'stroke-linejoin': 'round', 'pointer-events': 'none' })
    const cr = svgEl('rect', { class: 'rcnt-ptr', y: 2, height: 15, width: cw, rx: 7, fill: PTR, 'pointer-events': 'none' })
    const ct = svgEl('text', { class: 'rcnt-ptr', y: 13, fill: '#fff', 'font-size': 10, 'font-weight': 600, 'text-anchor': 'middle', 'pointer-events': 'none' })
    ct.textContent = when
    ;[line, tri, cr, ct].forEach(n => svg.appendChild(n))
    const place = (x, y) => {
      line.setAttribute('x1', x); line.setAttribute('x2', x); line.setAttribute('y1', AXIS_H - 4); line.setAttribute('y2', y - 9)
      tri.setAttribute('d', `M${x - 6},${y - 8} L${x + 6},${y - 8} L${x},${y} Z`)
      const cx = Math.max(cw / 2 + 2, Math.min(W - cw / 2 - 2, x)); cr.setAttribute('x', cx - cw / 2); ct.setAttribute('x', cx)
    }
    $(svg).find('[data-wkring]').each(function () {
      const on = this.getAttribute('data-wkring') === cue.id
      this.setAttribute('stroke', on ? PTR : PALE); this.setAttribute('stroke-width', on ? 2 : 1.5)
      if (on && animate && !still()) { const a = svgEl('animate', { attributeName: 'stroke-width', values: '5;2', dur: '0.9s', begin: 'indefinite', fill: 'freeze' }); this.appendChild(a); try { a.beginElement() } catch (e) {} }
    })
    if (from === to) { place(to.x, to.y); return }
    const t0 = performance.now()
    const step = now => {
      if (!line.parentNode) return
      const u = Math.min(1, (now - t0) / 450), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2
      place(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e)
      if (u < 1) requestAnimationFrame(step)
    }
    step(t0)
  }

  // Voice and speed are the listener's: kept in this browser, the same keys the Graph Tool uses.
  function walkPrefs () {
    let p = {}
    try { p = JSON.parse(localStorage.getItem('rcnWalkPrefs') || '{}') } catch (e) {}
    let on = true
    try { on = localStorage.getItem('rcnWalkVoice') !== 'off' } catch (e) {}
    return { voice: p.voice || '', rate: (+p.rate >= 0.6 && +p.rate <= 1.4) ? +p.rate : 0.95, on }
  }
  function walkSetPref (k, v) {
    let p = {}
    try { p = JSON.parse(localStorage.getItem('rcnWalkPrefs') || '{}') } catch (e) {}
    p[k] = v
    try { localStorage.setItem('rcnWalkPrefs', JSON.stringify(p)) } catch (e) {}
  }
  // The ⚙ Voice panel (Nov 8 2026): the Graph Tool's voice and speed controls, the
  // same rcnWalkPrefs keys, so a choice made here holds in the tools and other plugins.
  const goodVoice = v => /Enhanced|Premium|Natural|Neural/i.test(v.name)
  function voiceOptions () {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)) : []
    if (!vs.length) return '<option value="">No voices found in this browser</option>'
    const cur = walkVoice(walkPrefs().voice)
    return vs.slice().sort((a, b) => (goodVoice(b) - goodVoice(a)) || a.name.localeCompare(b.name))
      .map(v => `<option value="${esc(v.name)}"${cur && cur.name === v.name ? ' selected' : ''}>${goodVoice(v) ? '★ ' : ''}${esc(v.name)} (${esc(v.lang)})</option>`).join('')
  }
  function voiceHint () {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)) : []
    const mac = /Mac/i.test(navigator.platform || navigator.userAgent)
    return vs.some(goodVoice) ? '★ marks the more natural voices. Speed is for the computer voice; a recording plays as it was recorded.'
      : mac ? 'No natural-sounding voice is installed. On a Mac: System Settings → Accessibility → Spoken Content → System voice → Manage Voices… Download an English voice marked Enhanced or Premium, then quit the browser (⌘Q) and open it again: reloading the page is not enough.'
        : 'No natural-sounding voice is installed. Your system’s speech settings can add more voices; reload this page after.'
  }
  function voiceSample () {
    if (!window.speechSynthesis) return
    const p = walkPrefs(), v = walkVoice(p.voice), u = new SpeechSynthesisUtterance('This is how a walk will sound.')
    if (v) { u.voice = v; u.lang = v.lang }
    u.rate = p.rate
    speechSynthesis.speak(u)
  }
  function walkVoice (name) {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)) : []
    return vs.find(v => v.name === name) || vs.find(v => /Enhanced|Premium|Natural|Neural/i.test(v.name)) ||
      ['Samantha', 'Daniel', 'Karen', 'Moira', 'Google UK English Female', 'Google US English', 'Microsoft Aria']
        .map(p => vs.find(v => v.name.indexOf(p) === 0)).find(Boolean) || vs[0] || null
  }
  let spokenHook = null   // the walk pointer's ear on the voice's word boundaries
  const stopVoice = () => { recHush(); try { if (window.speechSynthesis) speechSynthesis.cancel() } catch (e) {} }
  // Say the words; done() runs once when they have been said. One utterance per
  // sentence, because Chrome stops a long one after about fifteen seconds.
  function walkSay (text, isCurrent, done) {
    const prefs = walkPrefs(), words = (text || '').split(/\s+/).length
    let fired = false
    const after = () => { if (fired || !isCurrent()) return; fired = true; done() }
    setTimeout(after, words * (prefs.on ? 650 : 420) + (prefs.on ? 6000 : 2500))  // if the voice never says it finished
    stopVoice()
    if (!prefs.on || !window.speechSynthesis || !text) { setTimeout(after, text ? words * 400 + 2000 : 1200); return }
    const v = walkVoice(prefs.voice)
    const parts = text.match(/[^.!?]+[.!?]+["'”’)]*\s*|[^.!?]+$/g) || [text]
    let off = 0
    // Chrome's speech can hang: it takes the words and never says them, and no end ever comes (Dec 12 2026). If the voice has not begun within 2.5 seconds, go on at the silent reading pace.
  let began = false
  setTimeout(() => { if (began || fired || !isCurrent()) return; try { speechSynthesis.cancel() } catch (e) {} setTimeout(after, words * 400) }, 2500)
  parts.forEach((s, k) => {
      const u = new SpeechSynthesisUtterance(s.trim()), o = off
      off += s.length
      if (v) { u.voice = v; u.lang = v.lang }
      u.rate = prefs.rate
      u.onboundary = e => { if (isCurrent() && spokenHook) spokenHook(o + (e.charIndex || 0)) }
      u.onstart = () => { began = true }; if (k === parts.length - 1) u.onend = after
      speechSynthesis.speak(u)
    })
  }

  // People's own recordings of a step, made in the Graph Tool, Map or Timeline walk
  // editor: step.voices = {name: {audio, say}}. A step plays its recording when it has
  // one, else the computer voice. The listener picks whose, kept in this browser with
  // the other walk settings (rcnWalkPrefs.speaker: '' any, '-' computer only, or a name).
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
  function walkSayStep (st, isCurrent, done) {
    // A recording made before the step's words changed (a renamed label, an edited step)
    // would say the old words: leave it out, so the listener hears the step as it now reads.
    const ns = recNames(st).filter(n => (st.voices[n].say || '') === (st.say || '')), want = recSpeaker()
    if (!walkPrefs().on || want === '-' || !ns.length) { walkSay(st.say, isCurrent, done); return }
    try { if (window.speechSynthesis) speechSynthesis.cancel() } catch (e) {}
    recHush()
    const a = new Audio(st.voices[ns.includes(want) ? want : ns[0]].audio)
    recAudio = a
    let out = false
    const fin = ok => {
      if (out || recAudio !== a) return
      out = true; recAudio = null
      if (!isCurrent()) return
      if (ok) done(); else walkSay(st.say, isCurrent, done)
    }
    a.onended = () => fin(true)
    a.onerror = () => fin(false)
    const p = a.play()
    if (p && p.catch) p.catch(() => fin(false))
  }

  // Rows: By band | By time — only for a timeline that names story bands.
  function rowsBar ($item, item) {
    const t = item.timeline || {}
    if (!(Array.isArray(t.bands) && t.bands.length)) return ''
    const how = rowsHow($item, item) || 'file'
    const b = (h, label, title) => `<button class="rcnt-rows" data-how="${h}" title="${title}" style="cursor:pointer;font-size:12px;padding:2px 8px;${how === h ? 'background:#dbeafe;color:#1d4ed8;font-weight:600;' : ''}">${label}</button>`
    return `<div style="display:flex;gap:6px;align-items:center;justify-content:center;padding:6px 0 0;font-size:12px;color:#475569">Rows:
      ${b('band', 'By band', 'One band of rows per story, each under its name')}${b('time', 'By time', 'One row per bar, earliest at the top')}</div>`
  }

  function walkBar (item) {
    const ws = walkList(item)
    if (!ws.length) return ''
    const b = 'cursor:pointer;font-size:12px;padding:2px 8px;'
    const pick = ws.length > 1
      ? `<select class="walk-pick" style="max-width:220px;font-size:12px" title="Which walk">${ws.map((w, i) => `<option value="${i}">${esc(w.name || 'Walk ' + (i + 1))} (${w.steps.length} steps)</option>`).join('')}</select>`
      : `<span style="font-size:12px;color:#475569">${esc(ws[0].name || 'Walk')}</span>`
    return `<div class="walk-bar" tabindex="0" title="Hear and see this timeline explained one part at a time. Space plays or pauses, ← → step, Esc stops." style="padding:8px 0 0;outline:none;">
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
          <button class="walk-voiceset" style="${b}" title="Choose which voice reads the walk, and how fast">⚙ Choose voice</button>
          <button class="walk-close" style="${b}display:none" title="Stop the walk (Esc)">■ Stop</button>
        </div>
        <div class="walk-voicepanel" style="display:none;margin:6px 4px 0;padding:8px 10px;background:#eef2ff;border-radius:8px;font-size:12px;color:#374151">
          <div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:center">
            <label>Voice <select class="walk-voicesel" style="font-size:12px;max-width:260px" title="Which computer voice reads the walk (kept in this browser)"></select></label>
            <label>Speed <input class="walk-rate" type="range" min="0.6" max="1.4" step="0.05" style="vertical-align:middle"> <span class="walk-rate-val"></span></label>
            <button class="walk-sample" style="${b}" title="Hear the chosen voice at the chosen speed">Hear a sample</button>
          </div>
          <div class="walk-voicehint" style="font-size:11px;color:#6b7280;text-align:center;margin-top:4px"></div>
        </div>
        <div class="walk-say" aria-live="polite" style="display:none;margin:8px 4px 0;padding:10px 12px;background:#fff;border:1px solid #c7d2fe;border-radius:8px;font-size:17px;line-height:1.45;color:#1e1b4b"></div>
        <div class="walk-note" style="font-size:11px;color:#64748b;text-align:center;margin-top:3px"></div>
      </div>`
  }

  // Playback for one item. w === null: no walk open. token guards every voice
  // callback, so a step that was skipped or stopped can never move the walk on.
  // One walk speaks at a time on the whole lineup, the drawing plugin's included.
  function bindWalk ($item, item) {
    const el = $item.get(0)
    const wk = el.rcntWalk = el.rcntWalk || { w: null, i: 0, playing: false, token: 0, heard: null }
    const cur = () => wk.w !== null ? walkList(item)[wk.w] : null
    const ui = note => {
      const walk = cur(), open = !!walk
      const $bar = $item.find('.walk-bar')
      $bar.find('.walk-prev, .walk-next, .walk-play, .walk-count, .walk-voice, .walk-close').toggle(open)
      $bar.find('.walk-voicepanel').toggle(!!wk.vp)   // before a walk starts too: choose first, then listen
      $bar.find('.walk-voiceset').css('background', wk.vp ? '#eef2ff' : '')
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
      if (!wk.ptr || wk.ptr.k > 0 || performance.now() - wk.ptr.t0 > 300) ptrStart($item, el.rcntModel, st)
      spokenHook = c => { if (wk.ptr) wk.ptr.spoken = c }
      walkSayStep(st, () => tok === wk.token && window.rcnActiveWalk === wk, () => {
        const last = wk.i >= walk.steps.length - 1
        if (last && RL && RL.done) RL.done(el, 'timeline')
        if (st.ask || last) { wk.playing = false; ui(last && !st.ask ? 'End of the walk. ← to go back, Esc to stop.' : 'Over to you. Press Space or ▶ to go on.'); return }
        setTimeout(() => { if (tok === wk.token && wk.playing) show(wk.i + 1) }, 800)
      })
    }
    const show = i => {
      const walk = cur()
      if (!walk) return
      wk.i = Math.max(0, Math.min(walk.steps.length - 1, i))
      wk.token++; stopVoice(); ptrStop(wk)
      el.rcntFollow = null   // leading now, not following
      if (el.rcntPaint) el.rcntPaint()
      const st = walk.steps[wk.i]
      if (RL) RL.step(el, 'timeline', { ids: st.all ? [] : (st.intervals || []).map(String), all: !!st.all, label: walk.name })
      ptrStart($item, el.rcntModel, st)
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
      wk.playing = false; wk.token++; wk.w = null; wk.heard = null; ptrStop(wk)
      if (window.rcnActiveWalk === wk) { stopVoice(); window.rcnActiveWalk = null }
      if (RL) RL.end(el, 'timeline')
      if (el.rcntPaint) el.rcntPaint()
      ui()
    }
    wk.end = end
    // Follow the other timeline, map and drawing items in the lineup, and the full
    // tools in other tabs. A walk played elsewhere stops this one; a click elsewhere
    // is ignored while this item's own walk is open.
    if (RL) RL.join(el, 'timeline', msg => {
      if (wk.w !== null) { if (msg.type !== 'rcn-walk' || msg.end) return false; end() }
      const have = new Set((el.rcntModel ? el.rcntModel.intervals : []).map(v => String(v.id)))
      const mine = (msg.ids || []).map(String).filter(id => have.has(id))
      const was = el.rcntFollow || null, f = RL.update(was, msg, mine)
      if (f === was) return false
      el.rcntFollow = f
      $item.find('.rcnt-card').hide().data('iv', null)
      if (el.rcntPaint) el.rcntPaint()
      return !!(f && f.lit)
    })
    // The walks, for ● Video (tools/rcn-record.js): it lists the walks of every
    // item on the lineup that has one, so several can be recorded in one video.
    el.rcnWalks = {
      label: 'Timeline',
      list: () => walkList(item).map((w, i) => w.name || 'Walk ' + (i + 1)),
      start: i => { $item.find('.walk-pick').val(String(i)); $item.find('.walk-start').trigger('click') },
      pause: () => { if (wk.playing) toggle() },
      resume: again => { if (wk.w === null || wk.playing) return; if (again) wk.heard = null; toggle() },
      playing: () => !!wk.playing
    }
    $item.off('.rcntwalk')
    $item.on('click.rcntwalk', '.walk-start', () => {
      wk.w = +($item.find('.walk-pick').val() || 0)
      wk.heard = null
      show(0)
      toggle()   // a click is a user gesture, so the browser will speak
      $item.find('.walk-bar').trigger('focus')
    })
    $item.on('click.rcntwalk', '.walk-play', () => toggle())
    // ● Video (tools/rcn-record.js): record the chosen walk as a video file. The
    // picture is this item's page, or the whole lineup when other items follow.
    $item.on('click.rcntwalk', '.walk-video', e => {
      e.stopPropagation()
      const R = window.RCNRecord, i = +($item.find('.walk-pick').val() || 0)
      const crop = () => (RL && RL.others(el)) ? document.querySelector('.main') : ($item.closest('.page')[0] || null)
      if (R.choose) R.choose({ walks: el.rcnWalks, walk: i, crop })   // an older copy of rcn-record.js may be serving the page
      else { const ws = walkList(item); R.cropEl = crop; R.open(() => $item.find('.walk-start').trigger('click'), (ws[i] || {}).name) }
    })
    $item.on('click.rcntwalk', '.walk-prev', () => show(wk.i - 1))
    $item.on('click.rcntwalk', '.walk-next', () => show(wk.i + 1))
    $item.on('click.rcntwalk', '.walk-close', () => end())
    $item.on('change.rcntwalk', '.walk-speaker', e => { recSetSpeaker(e.target.value); if (wk.playing) speak() })
    const fillVoices = () => {
      const p = walkPrefs()
      $item.find('.walk-voicesel').html(voiceOptions())
      $item.find('.walk-rate').val(p.rate)
      $item.find('.walk-rate-val').text(Math.round(p.rate * 100) + '%')
      $item.find('.walk-voicehint').text(voiceHint())
    }
    const sample = () => { pause(); voiceSample() }
    $item.on('click.rcntwalk', '.walk-voiceset', () => { wk.vp = !wk.vp; if (wk.vp) fillVoices(); ui() })
    $item.on('change.rcntwalk', '.walk-voicesel', e => { walkSetPref('voice', e.target.value); sample() })
    $item.on('input.rcntwalk', '.walk-rate', e => {
      const r = Math.max(0.6, Math.min(1.4, +e.target.value || 0.95))
      walkSetPref('rate', r)
      $item.find('.walk-rate-val').text(Math.round(r * 100) + '%')
    })
    $item.on('click.rcntwalk', '.walk-sample', () => sample())
    // Voices arrive late in Chrome; refresh an open panel when they do.
    // One listener per item however often it redraws; it calls this binding's fillVoices.
    el.rcntFillVoices = fillVoices
    if (!el.rcntVoiceListen && window.speechSynthesis && speechSynthesis.addEventListener) {
      el.rcntVoiceListen = true
      speechSynthesis.addEventListener('voiceschanged', () => { if (wk.vp && document.body.contains(el) && el.rcntFillVoices) el.rcntFillVoices() })
    }
    $item.on('click.rcntwalk', '.walk-voice', () => {
      const on = !walkPrefs().on
      try { localStorage.setItem('rcnWalkVoice', on ? 'on' : 'off') } catch (e) {}
      if (!on) stopVoice()
      if (wk.playing) speak()
      ui()
    })
    $item.on('keydown.rcntwalk', '.walk-bar', e => {
      if (wk.w === null || $(e.target).is('select, input')) return
      if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); show(wk.i + 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); show(wk.i - 1) }
      else if (e.key === 'Escape') { e.preventDefault(); end() }
    })
    // A save redraws the item; a walk left open would point at a stale step.
    if (wk.w !== null) end()
  }

  function emit ($item, item) {
    $item.empty()
    // Offer this item's timeline (its own, plus anything frozen into it) to any
    // LINEUP timeline to its right. Set before drawing, so a timeline further
    // right that renders first still finds it.
    $item.addClass('rcntimeline-source')
    const slug = $item.parents('.page:first').attr('id') || ''
    $item.get(0).timelineData = () => {
      const own = item.frozen ? merge([rawOf(item), item.frozen]) : rawOf(item)
      return { intervals: own.intervals, links: own.links, source: slug }
    }
    const m = model(item, $item)
    const cap = wiki.resolveLinks ? wiki.resolveLinks(esc(caption(item))) : esc(caption(item))
    const lineup = lineupOn(item)
    const controls = lineup
      ? `<button class="rcnt-freeze" title="${item.frozen ? 'Frozen: shift-click to unfreeze' : 'Freeze what the lineup shows into this page'}" style="cursor:pointer;${item.frozen ? 'color:#2563eb;' : ''}">❄︎</button>
         <button class="rcnt-refresh" title="Collect again from the pages to the left" style="cursor:pointer;"${item.frozen ? ' disabled' : ''}>↻</button> `
      : ''
    if (!m.intervals.length) {
      $item.append(`<div style="background:#f5f5f5;padding:12px;color:#64748b">`
        + (lineup ? `Nothing to collect yet. Open co-op pages to the left of this one, then press ↻. ${controls}`
          : `No intervals yet. Draw them in the full tool, or double-click and add lines of the form <code>Label = Jan 2020 .. Jun 2021</code>.`
            + `<div style="padding:8px 0 0;text-align:center;"><button class="rcnt-open" style="cursor:pointer;">Open in RCN Timeline ↗</button></div>`)
        + `</div>`)
      return
    }
    const note = lineup ? `<p class="caption" style="margin:2px 0 0;color:#64748b">${item.frozen
      ? 'Frozen: ' + m.intervals.length + ' intervals kept in this page.'
      : 'Collected from ' + collect($item).length + ' timeline(s) to the left.'}</p>` : ''
    $item.append(`<div style="background:#f5f5f5;padding:8px;">
      <div class="rcnt-canvas" style="background:#fff;border:1px solid #ddd;overflow-x:auto"></div>
      <div class="rcnt-card" style="display:none;margin:6px 0 0;padding:8px 26px 8px 10px;background:#fff;border:1px solid #c7d2fe;border-radius:6px;font-size:13px;line-height:1.45;position:relative"></div>
      ${rowsBar($item, item)}${walkBar(item)}
      <p class="caption" style="margin:4px 0 0;">${cap}</p>${note}
      <div style="padding:6px 0 0;text-align:center;">${controls}<button class="rcnt-open" style="cursor:pointer;" title="Open full size to view and edit">Open ↗</button> ${RL ? RL.togetherButton(item) : ''} ${RL && RL.frameSwitch ? RL.frameSwitch('timeline') : ''} ${RL && RL.hoverSwitch ? RL.hoverSwitch() : ''}</div></div>`)
    // Width is known only once the item is in the page. A walk step draws just
    // the years it is about and fades what it is not about.
    const el = $item.get(0)
    el.rcntModel = m
    // Whole (the Whole / Step switch, rcn-lineup-follow): the years shown are the
    // whole timeline, or wherever you have dragged and zoomed it (el.rcntUser), and a
    // walk lights its bars in place. A click elsewhere still slides the view to its bar.
    const whole = () => !!(RL && RL.whole && RL.whole(el))
    const paint = el.rcntPaint = () => {
      const wk = el.rcntWalk, walk = wk && wk.w !== null ? walkList(item)[wk.w] : null
      const st = walk && walk.steps[wk.i]
      const f = !st && el.rcntFollow && el.rcntFollow.lit ? el.rcntFollow : null
      let range
      if (whole()) {
        range = el.rcntUser || null
        const r = f && f.click && range && stepRange(m, { intervals: [...f.lit] })
        if (r && (r.lo < range.lo || r.hi > range.hi)) {   // the clicked bar is out of view: slide to it, same zoom
          const span = range.hi - range.lo, mid = (r.lo + r.hi) / 2
          range = el.rcntUser = { lo: mid - span / 2, hi: mid + span / 2 }
        }
      } else range = st ? stepRange(m, st) : f ? stepRange(m, { intervals: [...f.lit] }) : null
      $item.find('.rcnt-canvas').html(draw($item, item, m, range))
      if (st) walkFade($item, m, walk, wk.i)
      else if (f) followFade($item, f)
    }
    if (RL && RL.onHover) RL.onHover(el, () => paint())
    if (RL && RL.bindFrame) {
      RL.bindFrame(el, 'timeline', (fr, fit) => { if (fr === 'whole' || fit) el.rcntUser = null; paint() })
      // Hand pan and zoom, in Whole. The years on screen now, as draw() lays them out.
      const shown = () => {
        if (el.rcntUser) return el.rcntUser
        let lo = Math.min(...m.intervals.map(v => v.s - v.sf)), hi = Math.max(...m.intervals.map(v => v.e + v.ef))
        const pad = Math.max((hi - lo) * 0.03, 0.25)
        return { lo: lo - pad, hi: hi + pad }
      }
      const perPx = () => { const r = shown(), W = Math.max(280, ($item.width() || 420) - 18); return (r.hi - r.lo) / (W - 2 * PAD) }
      RL.handView($item.find('.rcnt-canvas').get(0), {
        on: whole,
        pan: dx => { const r = shown(), d = -dx * perPx(); el.rcntUser = { lo: r.lo + d, hi: r.hi + d }; paint() },
        zoom: (k, x) => {
          const r = shown(), at = r.lo + (x - PAD) * perPx(), span = Math.max(2 / 365.25, Math.min(1e4, (r.hi - r.lo) / k))
          const u = (at - r.lo) / (r.hi - r.lo)
          el.rcntUser = { lo: at - u * span, hi: at + (1 - u) * span }; paint()
        },
        reset: () => { el.rcntUser = null; paint() }
      })
    }
    paint()
    setTimeout(paint, 0)
  }

  // Open this item's timeline (what it draws, lineup included) in the full
  // tool, in its own window. The tool's "Save to wiki" posts the edited
  // timeline back; it lands in the item opened last.
  let pending = null      // {item, $item, win} — the item the tool will save into
  function openTool ($item, item) {
    const raw = effective($item, item)
    const tl = item.timeline && !item.frozen && !lineupOn(item) ? raw : {
      intervals: raw.intervals.map(v => Object.assign({}, v, v.start == null ? { start: fmt(toYear(v.s)), end: fmt(toYear(v.e)) } : {})),
      links: raw.links
    }
    const doc = Object.assign({ name: caption(item) || 'Timeline' }, tl, walkList(item).length ? { walks: item.timeline.walks } : {})
    // carry the file's own extras (story bands, sort, place/eip on the bars ride along already)
    if (item.timeline && !lineupOn(item)) ['bands', 'sort', 'note'].forEach(k => { if (item.timeline[k] != null && doc[k] == null) doc[k] = item.timeline[k] })
    const hash = '#tl=' + b64(JSON.stringify(doc))
    // Open the window now, while the click still counts, and point it at the
    // tool once we know which copy to use; otherwise popup blockers stop it.
    const win = window.open('', 'rcntimeline')
    pending = { item, $item, win }
    toolUrl(item).then(url => {
      if (win) { win.location.href = url + hash; win.focus() } else window.open(url + hash, 'rcntimeline')
    })
  }

  // The text an item carries beside its timeline: caption, then the intervals
  // and links in words (search reads it; a wiki without the plugin shows it).
  function words (item, tl) {
    const byId = {}; tl.intervals.forEach(v => { byId[v.id] = v })
    const keep = String(item.text || '').split('\n').filter(l => /^LINEUP\s*$/.test(l))
    return [caption(item)].concat(keep,
      tl.intervals.map(v => v.label + ': ' + v.start + ' – ' + v.end),
      tl.links.filter(l => byId[l.from] && byId[l.to])
        .map(l => byId[l.from].label + ' ' + relWords(l.rel) + ' ' + byId[l.to].label)).join('\n')
  }

  function save ($item, item) {
    wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
    emit($item, item)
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
  async function voiceFile (dataUrl) {
    const blob = await (await fetch(dataUrl)).blob()
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
    const hex = [...sum.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('')
    const ext = /mpeg|mp3/.test(blob.type) ? 'mp3' : /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /wav/.test(blob.type) ? 'wav' : /ogg/.test(blob.type) ? 'ogg' : 'webm'
    const name = hex + '.' + ext
    const url = location.origin + '/assets/' + VOICE_FOLDER + '/' + name
    const have = await fetch(url, { method: 'HEAD', cache: 'no-store' }).then(r => r.ok, () => false)
    if (!have) {
      const form = new FormData()
      form.append('assets', VOICE_FOLDER)   // before the file: the server reads the folder first
      form.append('uploads[]', blob, name)
      const r = await fetch('/plugin/assets/upload', { method: 'POST', body: form, credentials: 'same-origin' })
      if (!r.ok) throw new Error(r.status === 401 ? 'sign in to this wiki to save recordings as files' : 'upload failed (' + r.status + ')')
    }
    return url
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

  // Save-back from the full tool. Only the window this page opened is heard,
  // and it saves into the item opened last.
  function toolListener (event) {
    if (!pending || !event.data || event.data.toolType !== 'rcn-timeline') return
    if (pending.win && event.source !== pending.win) return
    if (event.data.action !== 'saveTimeline' || !event.data.timeline) return
    const { item, $item } = pending, src = event.source
    const tl = event.data.timeline
    voicesToFiles(tl.walks).then(note => {
      item.timeline = Object.assign({ intervals: tl.intervals || [], links: tl.links || [] }, Array.isArray(tl.walks) && tl.walks.length ? { walks: tl.walks } : {})
      // story bands, their order and the file's note come back too
      ;['bands', 'sort', 'note'].forEach(k => { if (tl[k] != null) item.timeline[k] = tl[k] })
      delete item.frozen   // what was frozen is now in the item's own timeline
      item.text = words(item, item.timeline)
      save($item, item)
      voiceNotice($item, note)
      try { src.postMessage({ toolType: 'rcn-timeline', action: 'saved', page: $item.parents('.page:first').data('data').title }, '*') } catch (e) {}
    })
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

  // A bar's `props` {name: value} from the tool's Properties, one line each for the hover tip.
  function propLines (v) {
    return Object.entries(v.props || {}).map(([k, p]) => k + (p == null || p === '' ? '' : ': ' + p))
  }

  // A bar's card: what the hover tip says, but with its note's addresses and its
  // `sources` [{label,url}] as links you can click. Click the bar again to close.
  function showCard ($item, id) {
    const $c = $item.find('.rcnt-card'), m = $item.get(0).rcntModel
    const v = m && m.intervals.find(w => w.id === id)
    if (!v || $c.data('iv') === id) { $c.hide().data('iv', null); return }
    const link = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`
    const note = esc(v.note || '').replace(/https?:\/\/[^\s<>"')]+/g, u => link(u.replace(/&amp;/g, '&'), u.replace(/^https?:\/\//, '').replace(/&amp;/g, '&')))
    const srcs = (v.sources || []).filter(s => s && /^https?:\/\//i.test(s.url || ''))
    const props = Object.entries(v.props || {}).map(([k, p]) => [k, String(p == null ? '' : p).trim()])
    $c.html(`<a class="rcnt-card-x" href="#" title="Close" style="position:absolute;right:8px;top:4px;color:#64748b;text-decoration:none">✕</a>`
      + `<b>${esc(v.label)}</b> <span style="color:#64748b">${esc(fmt(v.s) + (v.e - v.s > 1 / 365 ? ' – ' + fmt(v.e) : ''))}</span>`
      + (v.who ? `<div style="color:#475569;font-size:12px">Source: ${esc(v.who)}</div>` : '')
      + (note ? `<div style="margin-top:3px">${note}</div>` : '')
      + (props.length ? `<div style="margin-top:4px;font-size:12px">${props.map(([k, p]) => `<b>${esc(k)}</b>${p === '' ? '' : ': ' + (/^https?:\/\//i.test(p) ? '↗ ' + link(p, p.replace(/^https?:\/\//, '').replace(/\/+$/, '')) : esc(p))}`).join('<br>')}</div>` : '')
      + (srcs.length ? `<div style="margin-top:4px;font-size:12px">${srcs.map(s => '↗ ' + link(s.url, s.label || s.url)).join('<br>')}</div>` : ''))
      .show().data('iv', id)
  }

  function bind ($item, item) {
    aboutMark($item, 'rcntimeline')
    // Stepping a walk is quick clicking — never let it open the editor.
    $item.dblclick(e => { if (!$(e.target).closest('button, .walk-bar').length) wiki.textEditor($item, item) })
    bindWalk($item, item)
    $item.on('click', '.rcnt-open', e => { e.stopPropagation(); openTool($item, item) })
    $item.on('click', '.rcn-together', e => { e.stopPropagation(); RL.openTogether(item) })
    $item.on('click', '.rcnt-refresh', e => { e.stopPropagation(); emit($item, item) })
    $item.on('click', '.rcnt-rows', function (e) { e.stopPropagation(); $item.get(0).rcntRows = this.getAttribute('data-how'); emit($item, item) })
    $item.on('click', '.rcnt-freeze', e => {
      e.stopPropagation()
      if (e.shiftKey) { if (item.frozen) { delete item.frozen; save($item, item) } return }
      const got = merge(collect($item))
      if (!got.intervals.length) return
      item.frozen = item.frozen ? merge([item.frozen, got]) : got
      save($item, item)
    })
    // A bar click lights the bar's place and node in the items beside it. A bar
    // that names a page still opens it when nothing beside it lights up;
    // shift-click opens the page whatever happens, at the end of the lineup.
    $item.on('click', '.rcnt-bar', function (e) {
      const el = $item.get(0), page = this.getAttribute('data-page'), id = this.getAttribute('data-iv')
      e.stopPropagation()
      if (page && e.shiftKey) { wiki.doInternalLink(page, null); return }
      let lit = 0
      if (RL && !(el.rcntWalk && el.rcntWalk.w !== null)) {
        if (el.rcntFollow) { el.rcntFollow = null; if (el.rcntPaint) el.rcntPaint() }
        const v = el.rcntModel && el.rcntModel.intervals.find(w => String(w.id) === id)
        if (!page && $item.find('.rcnt-card').data('iv') === id) RL.click(el, 'timeline', { clear: true })
        else lit = RL.click(el, 'timeline', { id, label: v && v.label })   // the bar's own place and node, not everything else there
      }
      // beside items that follow, open it at the end so they stay open
      if (page && !lit) { wiki.doInternalLink(page, RL && RL.others(el) ? null : $item.parents('.page:first')); return }
      showCard($item, id)
    })
    $item.on('click', '.rcnt-card-x', e => {
      e.stopPropagation(); $item.find('.rcnt-card').hide().data('iv', null)
      const el = $item.get(0)
      if (RL && el.rcnClicked) RL.click(el, 'timeline', { clear: true })
    })
    $item.on('dblclick', '.rcnt-card', e => e.stopPropagation())
  }

  if (typeof window !== 'undefined') {
    window.plugins.rcntimeline = { emit, bind }
    if (!window.rcnTimelineListener) {
      window.rcnTimelineListener = toolListener
      window.addEventListener('message', toolListener)
    }
  }
  if (typeof module !== 'undefined') {
    module.exports = { model, rawOf, merge, normalize, lineupOn, toYear, fmt, ticks, relWords, caption, toolUrl, walkList, stepRange }
  }

})()
