(function () {
  // ═════════════════════════════════════════════════════════════════════
  // RCN TABLE — the in-column half of the table callout.
  //
  // ONE NAME ONLY. wiki-plugin-rcngraph ships client/rcngraph.js AND
  // client/rcn-graph.js, and the two have already drifted apart. FedWiki loads
  // /plugins/<type>/<type>.js, so a second spelling is a second file that must
  // be kept in step by hand. The factory declares "Rcntable", the item type is
  // `rcntable`, and this is the only implementation.
  //
  // WHAT GOES IN THE COLUMN. Not the table — 189 rows by 34 columns will never
  // fit a 40em column, and shrinking it only produces something unreadable that
  // still does not fit. Ward's data plugin answers this by rendering the
  // DIMENSIONS ("55x8") and letting the reader scrub the columns by hovering.
  // We do the same, plus the first few subject names, because those are the
  // links — and links are what a wiki page is for.
  //
  // TWO CHANNELS, BOTH ALREADY IN FEDWIKI. A table has rows and columns, and
  // FedWiki has a coordination mechanism for each:
  //   rows    -> a.internal -> the slug -> the lineup moves
  //   columns -> the `thumb` event on .main -> chart/rollup/reduce/method react
  // So this needs no selection bus. The subject links are plain <a
  // class="internal"> and FedWiki's own handler navigates them; hovering a
  // column chip fires the thumb that Ward's downstream plugins already listen
  // for. Nothing here knows about the graph tool, and they still stay in step,
  // because they name the same things.
  // ═════════════════════════════════════════════════════════════════════

  // Farm sites are alice.localhost, scp-experiment.localhost, … so match the
  // suffix rather than the bare hostname.
  const LOCAL = /(^|\.)localhost$/.test(window.location.hostname)

  // THE SITE'S OWN ASSETS, NOT A CENTRAL SERVER. Deployed, the table reads a
  // folder that substrate/export.py wrote and the site owner dropped into
  // /assets/rcn-table/ — the tools beside one subfolder per database:
  //
  //   assets/rcn-table/rcn-table.html
  //   assets/rcn-table/rcn-table-map.html
  //   assets/rcn-table/graph-tool-v22.html     (the self-contained dist build)
  //   assets/rcn-table/<database>/index.json, table-<kind>.json, geo.json, graph.json
  //
  // So every site is its own substrate: whoever owns the site is the DBA, and
  // anyone who can read the page can read the table. Nothing talks to Neo4j.
  // An item may override either path (`tool`, `src`) to read another site's
  // folder — federation for tables. At home the popup keeps reading the live
  // api.py on 8768 so a steward sees Neo4j as it is, not as it was exported.
  const ASSETS = window.location.origin + '/assets/rcn-table/'
  // At home the substrate itself serves the tools (api.py serves the repo root),
  // so the popup and the projections share one origin and no second server is
  // needed — the same three containers as deploy/steward/.
  // A made item (Make from…) has no substrate behind it, so even at home it
  // opens the site's own copy of the tool and hands its rows over inline.
  const isMade = item => !!(item.made && !item.database)
  const tableURL = item => item.tool || (LOCAL && !isMade(item)
    ? 'http://localhost:8768/tools/rcn-table.html'
    : ASSETS + 'rcn-table.html')
  const tableSrc = item => item.src || (LOCAL ? null
    : ASSETS + encodeURIComponent(item.database || 'whatcom') + '/')
  const WINDOW_NAME = 'rcntable'
  const SAMPLE_ROWS = 3

  let pendingItem = null
  let pending$item = null

  // MUST match wiki-client lib/page.js asSlug() and the same function in
  // rcn-table.html and graph-tool-v22.html. One rule, or the join silently fails.
  function asSlug (name) {
    return String(name).replace(/\s/g, '-').replace(/[^A-Za-z0-9-]/g, '').toLowerCase()
  }

  function esc (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  function columnsOf (item) { return item.columns || [] }
  function rowsOf (item) { return item.data || [] }

  // THE TEXT IS THE CONTROL PANEL. Double-click opens FedWiki's own text editor
  // on item.text (and Cmd-I inside it opens About Rcntable Plugin, which the
  // editor does for every plugin). A line of the form `key: value` for one of
  // these four keys sets that field; every other line is left alone, so the
  // search-index text the popup writes on save keeps working, and a person can
  // put `kind: Program` above it. An empty value clears the field, which is how
  // to go back to the site's own folder after pointing at another site's.
  const CONFIG_KEYS = ['database', 'kind', 'src', 'tool']
  function configFromText (item) {
    String(item.text || '').split('\n').forEach(line => {
      const m = line.match(/^\s*(database|kind|src|tool)\s*:\s*(.*?)\s*$/i)
      if (!m) return
      const key = m[1].toLowerCase()
      if (m[2]) item[key] = m[2]; else delete item[key]
    })
  }

  function renderContent ($item, item) {
    configFromText(item)
    $item.empty()
    const cols = columnsOf(item)
    const rows = rowsOf(item)

    if (!rows.length) {
      const where = [item.database, item.kind].filter(Boolean).join(' · ')
      $item.append(`
        <div style="background:#eee;padding:15px;text-align:center;">
          <p style="font-weight:bold;margin:0 0 6px;">RCN Table${where ? ' — ' + esc(where) : ''}</p>
          <p style="color:#666;font-size:0.85em;margin:0 0 12px;">
            Rows from the substrate — scan, select, click through</p>
          <button class="open-table" style="cursor:pointer;">Open Table ↗</button>
          <button class="make-from" style="cursor:pointer;">Make from…</button>
          <div class="rcnt-sources"></div>
          <p style="color:#888;font-size:0.75em;margin:12px 0 0;">
            double-click to edit · ⌘I in the editor for help</p>
        </div>`)
      return
    }

    const subject = item.subject && cols.indexOf(item.subject) >= 0 ? item.subject : null
    const shown = rows.length
    const total = item.total || shown
    const made = item.made && item.made.from
    const caption = [item.database || (made && made.title), item.kind].filter(Boolean).join(' · ')

    const chips = cols.map(c =>
      `<span class="rcnt-col" data-col="${esc(c)}" title="${esc(c)}">${esc(c)}</span>`).join('')

    const samples = rows.slice(0, SAMPLE_ROWS).map(r => {
      const name = subject ? String(r[subject] || '') : ''
      if (!name) return ''
      // A wikiTitle column names the page when it differs from the record's name.
      const page = r.wikiTitle ? String(r.wikiTitle) : name
      // A plain internal link: FedWiki's own click handler takes it from here.
      return `<div class="rcnt-row"><a class="internal" href="/${esc(asSlug(page))}.html"
                data-page-name="${esc(page)}" title="${esc(page)}">${esc(name)}</a></div>`
    }).join('')

    const more = total > shown
      ? `<div class="rcnt-more">showing ${shown} of ${total} — open the table for the rest</div>`
      : ''

    $item.append(`
      <div class="rcnt">
        <div class="rcnt-head">
          <span class="rcnt-caption">${esc(caption || 'Table')}</span>
          <span class="rcnt-dim">${shown}&times;${cols.length}</span>
        </div>
        <div class="rcnt-cols">${chips}</div>
        <div class="rcnt-rows">${samples}</div>
        ${more}
        <div class="rcnt-actions"><button class="open-table" title="Open full size to view and edit">Open ↗</button></div>
        ${made ? madeNote(item.made) : ''}
      </div>`)
  }

  // ═════════════════════════════════════════════════════════════════════
  // MAKE FROM… — fill an empty table item from a table already on a page.
  // See docs/make-from/ (the Make From pages). Rules kept here:
  //   - the source is never touched; this item is new and stands beside it
  //   - the item names its source (site, page, item) and how it was made
  //   - the item lists what the conversion dropped, where a reader sees it
  //   - the rows ride inside the item, so a fork carries them and Open Table
  //     needs no records folder (the popup takes them as `inline`)
  // Exact copies only: html tables, markdown pipe tables, data items. Anything
  // that needs judgment to read is not offered.
  // ═════════════════════════════════════════════════════════════════════
  const MAKER = 'wiki-plugin-rcntable 0.3.0'

  function madeNote (made) {
    const f = made.from
    const site = f.site && f.site !== window.location.host ? ` data-site="${esc(f.site)}"` : ''
    const lost = (made.lost || []).length ? ` · lost: ${esc(made.lost.join('; '))}` : ''
    return `<div class="rcnt-made">made from <a class="internal" href="/${esc(f.slug)}.html"
      data-page-name="${esc(f.title)}"${site} title="${esc(f.site || '')}">${esc(f.title)}</a>
      · ${esc(f.what)} · ${esc(made.method)}${lost}</div>`
  }

  // Header names must be distinct and non-empty: they are the record's keys.
  function cleanHeader (cells) {
    const seen = {}
    return cells.map((c, i) => {
      let h = String(c || '').trim() || `Column ${i + 1}`
      if (seen[h]) h = `${h} ${++seen[h]}`; else seen[h] = 1
      return h
    })
  }

  function grid (header, body, what, lost) {
    const columns = cleanHeader(header)
    const data = body
      .filter(r => r.some(v => String(v).trim()))
      .map(r => Object.fromEntries(columns.map((c, i) => [c, String(r[i] == null ? '' : r[i]).trim()])))
    return { columns, data, what, lost }
  }

  function fromHTML (text) {
    const doc = new DOMParser().parseFromString(text, 'text/html')
    return [...doc.querySelectorAll('table')].map(table => {
      // Nested tables belong to their own entry, not this one's rows.
      const trs = [...table.querySelectorAll('tr')].filter(tr => tr.closest('table') === table)
      const cells = tr => [...tr.children].filter(c => /^T[HD]$/.test(c.tagName))
      const lost = []
      if (table.querySelector('[colspan],[rowspan]')) lost.push('merged cells')
      if (table.querySelector('td a, th a')) lost.push('links in cells')
      if (table.querySelector('td img, th img')) lost.push('images in cells')
      // The header is the first row made of th cells, else the first row.
      const hi = Math.max(0, trs.findIndex(tr => cells(tr).length && cells(tr).every(c => c.tagName === 'TH')))
      const text = tr => cells(tr).map(c => c.textContent.replace(/\s+/g, ' ').trim())
      return trs.length > 1 ? grid(text(trs[hi]), trs.slice(hi + 1).map(text), 'html table', lost) : null
    }).filter(Boolean)
  }

  function fromMarkdown (text) {
    const lines = String(text).split('\n')
    const isRow = l => /^\s*\|.*\|\s*$/.test(l)
    const isRule = l => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l)
    const split = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
    const out = []
    for (let i = 0; i + 1 < lines.length; i++) {
      if (!isRow(lines[i]) || !isRule(lines[i + 1])) continue
      const body = []
      let j = i + 2
      for (; j < lines.length && isRow(lines[j]); j++) body.push(split(lines[j]))
      const raw = body.flat().join(' ')
      const lost = []
      if (/\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\)/.test(raw)) lost.push('links in cells')
      if (/\*\*|__|`/.test(raw)) lost.push('formatting')
      const plain = c => c.replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*|__|`/g, '')
      out.push(grid(split(lines[i]).map(plain), body.map(r => r.map(plain)), 'markdown table', lost))
      i = j - 1
    }
    return out
  }

  // Ward's data plugin: {columns:[…], data:[{…}]}.
  function fromData (item) {
    if (!Array.isArray(item.data) || !item.data.length) return []
    const columns = Array.isArray(item.columns) && item.columns.length ? item.columns : Object.keys(item.data[0])
    return [grid(columns, item.data.map(r => columns.map(c => r[c])), 'data item', [])]
  }

  function tablesIn (story) {
    const found = []
    ;(story || []).forEach(it => {
      let grids = []
      if (it.type === 'html' && /<table/i.test(it.text || '')) grids = fromHTML(it.text)
      else if (it.type === 'markdown' && /\|/.test(it.text || '')) grids = fromMarkdown(it.text)
      else if (it.type === 'data') grids = fromData(it)
      grids.forEach((g, n) => { if (g.columns.length && g.data.length) found.push({ ...g, itemId: it.id, itemType: it.type, n }) })
    })
    return found
  }

  // This page and every page to its left, nearest first: the lineup is where a
  // reader has gathered what they mean by "from".
  function lineupTables ($item) {
    const pages = [...document.querySelectorAll('.page')]
    const mine = $item.parents('.page:first').get(0)
    const upto = pages.indexOf(mine)
    return pages.slice(0, upto + 1).reverse().flatMap(el => {
      const $page = $(el)
      let page
      try { page = wiki.lineup.atKey($page.data('key')).getRawPage() } catch (e) { page = $page.data('data') }
      if (!page) return []
      const site = ($page.data('site') && $page.data('site') !== 'origin') ? $page.data('site') : window.location.host
      return tablesIn(page.story).map(t => ({ ...t, site, slug: el.id, title: page.title }))
    })
  }

  // The subject is the column whose values become links: the first whose
  // values are all present, all different, and not just numbers. On Block
  // Census that is Block, not Day.
  function pickSubject (columns, data) {
    return columns.find(c => {
      const v = data.map(r => String(r[c] || '').trim())
      return v.every(Boolean) && new Set(v).size === v.length && !v.every(x => /^[-+.\d\s%$,]+$/.test(x))
    }) || columns[0]
  }

  function makeFrom ($item, item, t) {
    const subject = pickSubject(t.columns, t.data)
    const names = t.data.map(r => r[subject]).filter(Boolean)
    Object.assign(item, {
      columns: t.columns,
      data: t.data,
      subject,
      kind: subject,
      total: t.data.length,
      made: {
        from: { site: t.site, slug: t.slug, title: t.title, item: t.itemId, type: t.itemType, what: t.what },
        method: 'converter',
        by: MAKER,
        date: Date.now(),
        lost: t.lost
      },
      // Only items with `text` are indexed by the wiki server's search.
      text: `made from: ${t.title}\n${subject} — ${t.columns.join(', ')} — ${names.join(', ')}`
    })
    delete item.database
    const $page = $item.parents('.page:first')
    wiki.pageHandler.put($page, { type: 'edit', id: item.id, item })
    renderContent($item, item)
  }

  function showSources ($item, item) {
    const $list = $item.find('.rcnt-sources')
    const found = lineupTables($item)
    if (!found.length) {
      $list.html(`<p class="rcnt-none">No tables on this page or the pages to its left.
        Open the page with the table, then drop this item to its right.</p>`)
      return
    }
    $list.html(found.map((t, i) => `<button class="rcnt-source" data-i="${i}"
        title="${esc(t.site)}">${esc(t.title)} — ${esc(t.what)}, ${t.data.length} × ${t.columns.length}</button>`).join(''))
    $list.find('.rcnt-source').on('click', function () {
      makeFrom($item, item, found[+$(this).attr('data-i')])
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

  function bind ($item, item) {
    aboutMark($item, 'rcntable')
    $item.on('click', '.open-table', () => {
      pendingItem = item
      pending$item = $item
      const popup = window.open(tableURL(item), WINDOW_NAME, 'popup,height=820,width=1440')
      if (popup) popup.focus()
    })
    $item.on('click', '.make-from', e => {
      e.stopPropagation()
      showSources($item, item)
    })

    // COLUMN CHANNEL. `thumb` is Ward's existing page-wide event and its unit is
    // the column name — exactly what a table has to offer. Publishing it here
    // means chart, rollup, reduce and method respond to this table with no
    // adapter and no knowledge of it.
    $item.on('mouseenter', '.rcnt-col', function () {
      $item.trigger('thumb', $(this).attr('data-col'))
    })
    $('.main').on('thumb', (evt, thumb) => {
      $item.find('.rcnt-col').each(function () {
        $(this).toggleClass('rcnt-col-lit', $(this).attr('data-col') === thumb)
      })
    })

    // Double-click anywhere opens the editor, as every FedWiki item does — except
    // on a link or the button, which have their own click and would fight it.
    $item.on('dblclick', e => {
      if ($(e.target).closest('a, button').length) return
      wiki.textEditor($item, item)
    })
  }

  function emit ($item, item) { renderContent($item, item) }

  function tableListener (event) {
    if (!event.source || !event.source.opener) return
    if (!event.data || event.data.toolType !== 'rcn-table') return

    const { data } = event

    switch (data.action) {
      case 'tableReady': {
        if (!pendingItem || !pending$item) return
        const made = isMade(pendingItem)
        event.source.postMessage({
          action: 'loadTable',
          database: pendingItem.database || null,
          kind: pendingItem.kind || null,
          src: made ? null : tableSrc(pendingItem),
          inline: made ? {
            database: pendingItem.made.from.slug,
            sourceName: pendingItem.made.from.title,
            kind: pendingItem.kind,
            subject: pendingItem.subject,
            columns: pendingItem.columns,
            data: pendingItem.data
          } : null,
          pageKey: pending$item.parents('.page').data('key')
        }, '*')
        break
      }
      case 'saveTable': {
        if (!pendingItem || !pending$item) return
        const incoming = data.item || {}
        // Copy the fields the item owns; leave FedWiki's own (id, type) alone.
        // A made item's rows ARE its table — there is no folder to reread — so
        // a filtered or capped send from the popup must not shrink them, and
        // it must not gain a `database:` that points at a folder nobody wrote.
        const keys = isMade(pendingItem)
          ? ['subject', 'kind']
          : ['columns', 'data', 'subject', 'kind', 'database', 'total', 'fetched', 'text']
        keys.forEach(k => { if (incoming[k] !== undefined) pendingItem[k] = incoming[k] })
        const $page = pending$item.parents('.page:first')
        wiki.pageHandler.put($page, { type: 'edit', id: pendingItem.id, item: pendingItem })
        renderContent(pending$item, pendingItem)
        bind(pending$item, pendingItem)
        break
      }
      case 'doInternalLink': {
        // ROW CHANNEL. The callout does not update a pane; it moves the lineup
        // on the page that opened it.
        const { title, site, pageKey, keepLineup } = data
        const $page = keepLineup
          ? null
          : $('.page').filter((i, el) => $(el).data('key') == pageKey)
        wiki.doInternalLink(title, $page, site)
        break
      }
      default:
        if (wiki.debug) console.log('rcntable listener — unknown action:', data)
    }
  }

  const STYLE = `
.rcnt { background:#f7f8fa; border:1px solid #dfe3e8; border-radius:4px; padding:8px 10px;
        font-family:system-ui,sans-serif; }
.rcnt-head { display:flex; align-items:baseline; gap:8px; margin-bottom:6px; }
.rcnt-caption { font-weight:700; font-size:12px; color:#16233b; flex:1;
        overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.rcnt-dim { font-size:16px; font-weight:700; color:#0f766e; letter-spacing:.02em; }
.rcnt-cols { display:flex; flex-wrap:wrap; gap:3px; margin-bottom:7px; }
.rcnt-col { font-size:10px; color:#64748b; background:#fff; border:1px solid #e2e8f0;
        border-radius:3px; padding:1px 5px; cursor:default; white-space:nowrap; }
.rcnt-col-lit { background:#cdf3ee; border-color:#0f766e; color:#0f766e; }
.rcnt-rows { border-top:1px solid #e2e8f0; padding-top:5px; }
.rcnt-row { font-size:12px; padding:1px 0; overflow:hidden;
        text-overflow:ellipsis; white-space:nowrap; }
.rcnt-more { font-size:10px; color:#94a3b8; padding-top:4px; font-style:italic; }
.rcnt-actions { margin-top:7px; text-align:center; }
.rcnt-actions button { font-size:11px; padding:2px 8px; border:1px solid #bbb;
        background:#fff; border-radius:3px; cursor:pointer; }
.rcnt-actions button:hover { background:#e8f0fe; border-color:#0f766e; }
.rcnt-made { font-size:10px; color:#64748b; margin-top:6px; line-height:1.4; }
.rcnt-sources { margin-top:10px; text-align:left; }
.rcnt-source { display:block; width:100%; text-align:left; margin:3px 0; font-size:11px;
        padding:4px 6px; border:1px solid #bbb; background:#fff; border-radius:3px; cursor:pointer; }
.rcnt-source:hover { background:#e8f0fe; border-color:#0f766e; }
.rcnt-none { font-size:11px; color:#666; margin:0; }
`

  if (typeof window !== 'undefined') {
    if (!document.getElementById('rcntable-style')) {
      const el = document.createElement('style')
      el.id = 'rcntable-style'
      el.textContent = STYLE
      document.head.appendChild(el)
    }
    window.plugins['rcntable'] = { emit, bind }
    if (!window.rcnTableListener) {
      window.rcnTableListener = tableListener
      window.addEventListener('message', tableListener)
    }
  }
})()
