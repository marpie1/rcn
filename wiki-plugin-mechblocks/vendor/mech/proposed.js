// Blocks proposed from a reading of the 483 scripts in WardCunningham/assets.
// See the Block Census at mechblocks.relocalizecreativity.net/block-census.html
// Each block names what it reads and makes in state. List blocks (WHERE, TOP,
// GROUP, OUTLINE, TABLE, CHOOSE ...) act on state.latest, the list most recently
// made, so they work the same on rows, titles, pages, items or neighborhood.

import { run } from './blocks.js'
import { uniq, asSlug } from './mech.js'
import { Graph } from './graph/graph.js'

// H E L P E R S

const LISTS = ['rows', 'groups', 'titles', 'pages', 'items', 'actions', 'files', 'checked', 'neighborhood', 'aspect']

export function made(state, key, value) {
  state[key] = value
  state.latest = key
  return value
}

export function latest(state, wants = LISTS) {
  if (state.latest == 'page') return null
  if (state.latest && wants.includes(state.latest) && Array.isArray(state[state.latest])) return state.latest
  return wants.find(key => Array.isArray(state[key])) || null
}

export function field(row, name) {
  if (row == null) return undefined
  if (name in row) return row[name]
  if (row.props && name in row.props) return row.props[name]
  if (name == 'site' && 'domain' in row) return row.domain
  if (name == 'domain' && 'site' in row) return row.site
  return undefined
}

export function label(row) {
  if (row == null) return ''
  if (typeof row != 'object') return String(row)
  return String(row.title ?? row.key ?? row.name ?? row.props?.name ?? row.slug ?? row.type ?? JSON.stringify(row))
}

export const linkPattern = /\[\[(.*?)\]\]/g
export const linksIn = text => [...(text || '').matchAll(linkPattern)].map(m => m[1])
export const words = text =>
  (text || '')
    .replace(/<.*?>/g, ' ')
    .split(/\s+/)
    .filter(word => word.match(/\w/))
const number = value => (typeof value == 'string' && value.match(/^-?\d+(\.\d+)?$/) ? +value : value)
const escape = text =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
const epoch = value => (typeof value == 'number' ? value : Date.parse(value))
const titleOf = row => ({ title: row.title, slug: row.slug || asSlug(row.title), site: row.site || row.domain })
const fill = (template, row, state) =>
  template.replaceAll(/\{(\w+)\}/g, (m, key) => {
    const value = field(row || {}, key) ?? state?.[key]
    return value == null ? m : typeof value == 'object' ? JSON.stringify(value) : value
  })
const commands = body => (body || []).filter(code => 'command' in code).map(code => code.command)

// the page this mech sits on, freshly read from the lineup
export function thisPage(elem, state) {
  const key = state.api.thisLineupKey(elem)
  return state.api.lineupAtKey(key).getRawPage()
}

export function storyOf(state) {
  const key = latest(state, ['pages'])
  if (key)
    return state.pages.map(page => page.story.map(item => ({ ...item, page: page.title, site: page.site }))).flat()
  if (state.page) return state.page.story.map(item => ({ ...item, page: state.page.title, site: state.page.site }))
  return null
}

export function aspectsOf(state) {
  return (state.aspect || []).map(each => each.result || []).flat()
}

export function publishAspect(elem, command, state, aspects) {
  state.aspect = [{ id: elem.id, result: aspects, source: command }]
  state.latest = 'aspect'
  state.api.publishSourceData(elem, 'aspect', aspects)
  const nodes = aspects.reduce((sum, { graph }) => sum + graph.nodes.length, 0)
  state.api.status(elem, command, ` ⇒ ${aspects.length} aspects, ${nodes} nodes`)
}

// R E A D I N G   T H I S   P A G E

function items_emit({ elem, command, args, body, state }) {
  const story = storyOf(state)
  if (!story) return state.api.trouble(elem, `ITEMS expects "page" or "pages", like from FROM or PAGES.`)
  const items = args.length ? story.filter(item => args.includes(item.type)) : story
  made(state, 'items', items)
  state.api.status(elem, command, ` ⇒ ${items.length} items`)
  if (body) return run(body, state)
}

export function fold(story, name) {
  const start = story.findIndex(item => item.type == 'pagefold' && item.text == name)
  if (start < 0) return null
  const finish = story.findIndex((item, i) => i > start && item.type == 'pagefold')
  return story.slice(start + 1, finish < 0 ? story.length : finish)
}

function fold_emit({ elem, command, args, body, state }) {
  if (!args.length) return state.api.trouble(elem, `FOLD expects the label of a pagefold, like "questions".`)
  const story = storyOf(state)
  if (!story) return state.api.trouble(elem, `FOLD expects "page" or "pages", like from FROM.`)
  const items = fold(story, args.join(' '))
  if (!items) return state.api.trouble(elem, `FOLD expected a pagefold labeled "${args.join(' ')}".`)
  made(state, 'items', items)
  state.api.status(elem, command, ` ⇒ ${items.length} items`)
  if (body) return run(body, state)
}

export function links(items) {
  const titles = []
  for (const item of items) {
    // mech and code items are program text, their [[links]] are examples
    if (['mech', 'code'].includes(item.type)) continue
    if (item.type == 'reference') titles.push({ title: item.title, slug: item.slug, site: item.site })
    for (const title of linksIn(item.text)) titles.push({ title, slug: asSlug(title), site: item.site })
  }
  return titles.filter((t, i) => titles.findIndex(o => o.slug == t.slug) == i)
}

function links_emit({ elem, command, body, state }) {
  const items = state.latest == 'items' || !state.page ? state.items : storyOf(state)
  if (!items) return state.api.trouble(elem, `LINKS expects "items" or "page", like from ITEMS or FROM.`)
  const titles = made(state, 'titles', links(items))
  state.api.status(elem, command, ` ⇒ ${titles.length} titles`)
  if (body) return run(body, state)
}

// R E A C H I N G   T H E   F E D E R A T I O N

export function pickSite(title, neighborhood, way = 'first') {
  const have = (neighborhood || []).filter(info => info.slug == title.slug)
  if (way == 'first' && title.site) return title.site
  if (!have.length) return title.site || null
  const sorted = way == 'oldest' ? have.toSorted((a, b) => a.date - b.date) : have.toSorted((a, b) => b.date - a.date)
  return (way == 'first' ? have : sorted)[0].domain
}

async function pages_emit({ elem, command, args, body, state }) {
  const way = args[0] || 'first'
  if (!['first', 'oldest', 'newest'].includes(way))
    return state.api.trouble(elem, `PAGES expects first, oldest or newest, not "${way}".`)
  const key = latest(state, ['titles', 'neighborhood', 'rows'])
  if (!key) return state.api.trouble(elem, `PAGES expects "titles", like from LINKS or SEARCH.`)
  state.api.inspect(elem, key, state)
  const titles = state[key].filter(row => row.title || row.slug).map(titleOf)
  state.api.status(elem, command, ` ⇒ ${titles.length} titles ⏳`)
  const fetched = await Promise.all(
    titles.map(async title => {
      const site = pickSite(title, state.neighborhood, way)
      const url = site ? `//${site}/${title.slug}.json` : `/${title.slug}.json`
      const page = await state.api.jfetch(url).catch(() => null)
      return page ? Object.assign(page, { site: site || state.context?.site }) : title
    }),
  )
  const pages = fetched.filter(page => page.story)
  const missing = fetched.filter(page => !page.story).map(title => title.title || title.slug)
  made(state, 'pages', pages)
  state.api.status(elem, command, ` ⇒ ${pages.length} pages${missing.length ? `, ${missing.length} missing` : ''}`)
  if (missing.length) state.api.trouble(elem, `PAGES couldn't find ${missing.join(', ')}`)
  if (body) return run(body, state)
}

export function backlinks(titles, neighborhood) {
  return titles.map(title => {
    const slug = title.slug || asSlug(title.title)
    const rows = neighborhood.filter(info => info.links && slug in info.links).map(titleOf)
    return { key: title.title || slug, count: rows.length, rows }
  })
}

function backlinks_emit({ elem, command, args, body, state }) {
  if (!state.neighborhood) return state.api.trouble(elem, `BACKLINKS expects "neighborhood", like from NEIGHBORS.`)
  const key = latest(state, ['titles', 'pages', 'rows', 'neighborhood'])
  state.api.inspect(elem, key, state)
  const groups = backlinks(
    state[key].filter(row => row.title || row.slug),
    state.neighborhood,
  )
  if (args[0] == 'each') {
    made(state, 'groups', groups)
    state.api.status(elem, command, ` ⇒ ${groups.length} groups`)
  } else {
    const all = groups.map(group => group.rows).flat()
    const titles = made(
      state,
      'titles',
      all.filter((t, i) => all.findIndex(o => o.slug == t.slug && o.site == t.site) == i),
    )
    state.api.status(elem, command, ` ⇒ ${titles.length} titles`)
  }
  if (body) return run(body, state)
}

export function journal(pages, filters = []) {
  const type = filters.find(word => !word.match(/^[0-9a-f]{16}$/))
  const id = filters.find(word => word.match(/^[0-9a-f]{16}$/))
  return pages
    .map(page => (page.journal || []).map(action => ({ ...action, site: action.site || page.site, title: page.title })))
    .flat()
    .filter(action => !type || action.type == type)
    .filter(action => !id || action.id == id || action.item?.id == id)
}

function journal_emit({ elem, command, args, body, state }) {
  const pages = latest(state, ['pages']) ? state.pages : state.page ? [state.page] : null
  if (!pages) return state.api.trouble(elem, `JOURNAL expects "page" or "pages", like from FROM or PAGES.`)
  const actions = made(state, 'actions', journal(pages, args))
  state.api.status(elem, command, ` ⇒ ${actions.length} actions`)
  if (body) return run(body, state)
}

async function search_emit({ elem, command, args, body, state }) {
  if (!args.length) return state.api.trouble(elem, `SEARCH expects words to find.`)
  const payload = `match=and&find=words&input=true&query=${args.map(encodeURIComponent).join('+')}`
  state.api.status(elem, command, ` ⇒ ⏳`)
  const found = await state.api.post('http://search.fed.wiki.org:3030/match', payload).catch(err => null)
  if (!found?.result) return state.api.trouble(elem, `SEARCH received no answer from search.fed.wiki.org.`)
  const known = slug => (state.neighborhood || []).find(info => info.slug == slug)?.title
  const titles = Object.entries(found.result).map(([slug, sites]) => ({
    title: known(slug) || slug.replaceAll('-', ' '),
    slug,
    site: sites[0],
    sites,
  }))
  made(state, 'titles', titles)
  state.api.status(elem, command, ` ⇒ ${titles.length} titles`)
  if (body) return run(body, state)
}

// the same changed-page test as code.fed.wiki/assets/v1/index.js update()
export function stale(sitemap, survey) {
  const old = slug => survey.find(info => info.slug == slug)
  return sitemap.filter(info => !old(info.slug) || old(info.slug).date != info.date)
}

async function probe_emit({ elem, command, args, body, state }) {
  if (!args.length) return state.api.trouble(elem, `PROBE expects a probe name, like ImageCaptionSurvey.`)
  if (!state.neighborhood) return state.api.trouble(elem, `PROBE expects "neighborhood", like from NEIGHBORS.`)
  const name = args[0]
  const title = name.replaceAll(/([a-z])([A-Z])/g, '$1 $2')
  let module
  try {
    module = await state.api.importModule(`//code.fed.wiki/assets/pages/site-survey-factory/probes/${name}.js`)
  } catch (err) {
    return state.api.trouble(elem, `PROBE could not load "${name}" from the Site Survey Factory.`)
  }
  const domains = state.neighborhood.map(info => info.domain).filter(uniq)
  const surveys = []
  for (const domain of domains) {
    const sitemap = state.neighborhood.filter(info => info.domain == domain)
    const was = await state.api.jfetch(`//${domain}/${asSlug(title)}.json`).catch(() => null)
    const survey = was?.story.find(item => item.type == 'frame')?.survey || []
    const todo = stale(sitemap, survey).slice(0, 500)
    let done = 0
    for (const info of todo) {
      const page = await state.api.jfetch(`//${domain}/${info.slug}.json`).catch(() => null)
      state.api.status(elem, command, ` ⇒ ${domain} ${++done} of ${todo.length}`)
      if (!page) continue
      const row = Object.assign({ date: info.date, slug: info.slug, title: page.title }, module.probe(page))
      const at = survey.findIndex(old => old.slug == info.slug)
      if (at < 0) survey.push(row)
      else survey[at] = row
    }
    surveys.push({ domain, survey, indexed: todo.length, pages: sitemap.length })
  }
  state.survey = surveys
  state.probe = { name, title, version: module.version, format: module.format, summary: module.summary }
  const indexed = surveys.reduce((sum, each) => sum + each.indexed, 0)
  const total = surveys.reduce((sum, each) => sum + each.pages, 0)
  state.api.status(elem, command, ` ⇒ ${indexed} of ${total} pages indexed`)
  if (body) return run(body, state)
}

export function datalogRows(text) {
  return text
    .trim()
    .split(/\n/)
    .filter(line => line.match(/\S/))
    .map(line => JSON.parse(line))
    .map(sample =>
      Array.isArray(sample.result)
        ? sample.result.map(each => ({ clock: sample.clock, name: each.name, ...each.data }))
        : [sample],
    )
    .flat()
}

async function datalog_emit({ elem, command, args, body, state }) {
  const [where, way = 'day', count = '1'] = args
  if (!['day', 'week', 'month'].includes(way)) return state.api.trouble(elem, `DATALOG expects day, week or month.`)
  if (!count.match(/^[1-9][0-9]?$/)) return state.api.trouble(elem, `DATALOG expects a count from 1 to 99.`)
  const [a, b] = (where || state.context.slug).split(/\//)
  const url = b ? `//${a}/plugin/datalog/${b}/${way}/${count}` : `/plugin/datalog/${a}/${way}/${count}`
  state.api.status(elem, command, ` ⇒ ⏳`)
  const text = await state.api.jtext(url).catch(() => null)
  if (text == null) return state.api.trouble(elem, `DATALOG could not fetch "${url}".`)
  let rows
  try {
    rows = made(state, 'rows', datalogRows(text))
  } catch (err) {
    return state.api.trouble(elem, `DATALOG expected JSON lines, ${err.message}`)
  }
  state.api.status(elem, command, ` ⇒ ${rows.length} rows`)
  if (body) return run(body, state)
}

// S H A P I N G   R E S U L T S

export function template(text) {
  const regex = text.match(/^\/(.*)\/([a-z]*)$/)
  if (regex) return new RegExp(regex[1], regex[2])
  const parts = text.split(/(\{\w+\})/)
  const source = parts
    .map((part, i) =>
      part.match(/^\{\w+\}$/)
        ? `(?<${part.slice(1, -1)}>${i == parts.length - 2 ? '.*' : '.*?'})`
        : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ +/g, '\\s+'),
    )
    .join('')
  return new RegExp(`^\\s*${source}\\s*$`)
}

export function match(lines, pattern) {
  const rows = []
  let skipped = 0
  for (const { line, from } of lines) {
    let row = null
    if (pattern.global) {
      for (const m of line.matchAll(pattern)) {
        const g = m.groups || {}
        row ||= {}
        if ('key' in g && 'value' in g) row[g.key.toLowerCase()] = number(g.value.trim())
        else for (const k in g) row[k] = number(g[k]?.trim())
      }
    } else {
      const m = line.match(pattern)
      if (m)
        row = Object.fromEntries(Object.entries(m.groups || { match: m[0] }).map(([k, v]) => [k, number(v?.trim())]))
    }
    if (row) rows.push(Object.assign(row, from))
    else if (line.match(/\S/)) skipped++
  }
  return { rows, skipped }
}

export function textLines(state) {
  const key = state.latest
  const value = key && state[key]
  const split = (text, from = {}) => (text || '').split(/\r?\n/).map(line => ({ line, from }))
  if (typeof value == 'string') return split(value)
  if (Array.isArray(value) && value.length && value.every(row => typeof row?.text == 'string'))
    return value.map(row => split(row.text, row.page ? { page: row.page, site: row.site } : {})).flat()
  if (state.items) return state.items.map(item => split(item.text, { page: item.page, site: item.site })).flat()
  return null
}

function match_emit({ elem, command, args, body, state }) {
  if (!args.length) return state.api.trouble(elem, `MATCH expects a template, like {lat}, {lon} {label}.`)
  const lines = textLines(state)
  if (!lines) return state.api.trouble(elem, `MATCH expects text, like from ITEMS or FILE.`)
  let pattern
  try {
    pattern = template(command.replace(/^MATCH\s+/, ''))
  } catch (err) {
    return state.api.trouble(elem, `MATCH can't read this template, ${err.message}`)
  }
  const { rows, skipped } = match(lines, pattern)
  made(state, 'rows', rows)
  state.api.status(elem, command, ` ⇒ ${rows.length} rows${skipped ? `, ${skipped} lines skipped` : ''}`)
  if (!rows.length) return state.api.trouble(elem, `MATCH found no lines that fit the template.`)
  if (body) return run(body, state)
}

export function regionOf(state) {
  const region = state.region?.[0]?.result ?? state.region
  return region && 'north' in region ? region : null
}

export function test(row, name, how, value, state) {
  const have = name == 'marker' || name == 'row' ? row : field(row, name)
  const text = String(have ?? '')
  switch (how) {
    case 'is':
      return text == value
    case 'isnt':
      return text != value
    case 'has':
      return text.toLowerCase().includes(value.toLowerCase())
    case 'starts':
      return text.startsWith(value)
    case 'ends':
      return text.endsWith(value)
    case 'matches':
      return template(value).test(text)
    case 'more':
      return +have > +value.replace(/^than /, '')
    case 'less':
      return +have < +value.replace(/^than /, '')
    case 'within': {
      const [n, unit = 'days'] = value.split(/ +/)
      if (unit.match(/^mile/)) return +field(row, 'miles') <= +n
      const span = { hours: 36e5, days: 864e5, weeks: 6048e5, months: 2592e6, years: 31536e6 }[unit.replace(/s?$/, 's')]
      return Date.now() - epoch(have) <= +n * span
    }
    case 'inside': {
      const region = regionOf(state)
      const [lat, lon] = [+field(row, 'lat'), +field(row, 'lon')]
      return region && lat > region.south && lat < region.north && lon > region.west && lon < region.east
    }
  }
}

const TESTS = ['is', 'isnt', 'has', 'starts', 'ends', 'matches', 'more', 'less', 'within', 'inside']

function where_emit({ elem, command, args, body, state }) {
  const [name, how, ...rest] = args
  if (!TESTS.includes(how)) return state.api.trouble(elem, `WHERE expects field then one of ${TESTS.join(', ')}.`)
  if (how == 'inside' && !regionOf(state))
    return state.api.trouble(elem, `WHERE inside expects "region", like from SOURCE region.`)
  const key = latest(state)
  if (!key) return state.api.trouble(elem, `WHERE expects a list, like rows, titles or neighborhood.`)
  state.api.inspect(elem, key, state)
  const value = command.replace(/^WHERE\s+\S+\s+\S+\s*/, '')
  const kept = state[key].filter(row => test(row, name, how, value, state))
  // the neighborhood is the map of the federation, keep it whole
  const into = key == 'neighborhood' ? 'titles' : key
  made(state, into, into == 'titles' && key == 'neighborhood' ? kept.map(titleOf) : kept)
  state.api.status(elem, command, ` ⇒ ${kept.length} of ${state[key].length}${into != key ? ' titles' : ''}`)
  if (body) return run(body, state)
}

export function bucket(value, by) {
  const d = new Date(epoch(value))
  const pad = n => String(n).padStart(2, '0')
  switch (by) {
    case 'day':
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    case 'week': {
      const monday = new Date(d)
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
      return `week of ${bucket(monday.getTime(), 'day')}`
    }
    case 'month':
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    case 'year':
      return `${d.getFullYear()}`
    case 'ago': {
      const days = (Date.now() - d.getTime()) / 864e5
      return [1, 3, 7, 30, 90, 365, 3650].map(n => (days <= n ? `within ${n} days` : null)).find(x => x) || 'older'
    }
    case 'miles':
      return `${10 ** Math.max(0, Math.ceil(Math.log10(Math.max(1, +value))))} miles or less`
    case 'letter':
      return String(value).charAt(0).toUpperCase()
    case 'suffix':
      return String(value).split('.').slice(-2).join('.')
    default:
      return value == null ? '(none)' : String(value)
  }
}

export function group(rows, name, by) {
  const groups = []
  for (const row of rows) {
    const key = bucket(field(row, name), by)
    let group = groups.find(group => group.key == key)
    if (!group) groups.push((group = { key, count: 0, rows: [] }))
    group.count++
    group.rows.push(row)
  }
  return by && by != 'letter' && by != 'suffix'
    ? groups.sort((a, b) => (a.key < b.key ? -1 : 1))
    : groups.sort((a, b) => b.count - a.count)
}

function group_emit({ elem, command, args, body, state }) {
  const [name, word, by] = args
  if (!name) return state.api.trouble(elem, `GROUP expects a field to group by.`)
  if (word && word != 'by')
    return state.api.trouble(elem, `GROUP expects "by" before a bucket, like GROUP date by week.`)
  const key = latest(
    state,
    LISTS.filter(key => key != 'groups'),
  )
  if (!key) return state.api.trouble(elem, `GROUP expects a list, like rows or titles.`)
  state.api.inspect(elem, key, state)
  const groups = made(state, 'groups', group(state[key], name, by))
  const top = groups
    .slice(0, 3)
    .map(group => `${group.key} ${group.count}`)
    .join(', ')
  state.api.status(elem, command, ` ⇒ ${groups.length} groups${top ? `: ${top}` : ''}`)
  if (body) return run(body, state)
}

function top_emit({ elem, command, args, body, state }) {
  const [n, name, order] = args
  if (!n?.match(/^\d+$/)) return state.api.trouble(elem, `TOP expects a count, like TOP 10 date.`)
  const key = latest(state)
  if (!key) return state.api.trouble(elem, `TOP expects a list, like rows or groups.`)
  state.api.inspect(elem, key, state)
  const by = name || (key == 'groups' ? 'count' : null)
  const value = row => number(field(row, by))
  const sorted = by
    ? state[key].toSorted((a, b) => (value(a) < value(b) ? 1 : value(a) > value(b) ? -1 : 0))
    : state[key].slice()
  if (order == 'least') sorted.reverse()
  const kept = made(state, key, sorted.slice(0, +n))
  state.api.status(elem, command, ` ⇒ ${kept.length} of ${sorted.length}`)
  if (body) return run(body, state)
}

export function measure(row, what) {
  const story = row.story || (row.text != null ? [row] : null)
  const text = story ? story.map(item => item.text || '').join(' ') : row.synopsis || ''
  switch (what) {
    case 'words':
      return words(text).length
    case 'links':
      return story ? links(story).length : Object.keys(row.links || {}).length
    case 'items':
      return story ? story.length : null
    case 'images':
      return story ? story.filter(item => item.type == 'image').length : null
    case 'markers':
      return story
        ? story
            .filter(item => item.type == 'map')
            .map(item => item.text.split(/\n/).filter(line => line.match(/^-?\d+\.?\d*, *-?\d+\.?\d*/)))
            .flat().length
        : null
    case 'edits':
      return row.journal ? row.journal.filter(action => action.type == 'edit').length : null
  }
}

const MEASURES = ['words', 'links', 'items', 'images', 'markers', 'edits']

function measure_emit({ elem, command, args, body, state }) {
  const wants = args.length ? args : ['words']
  const bad = wants.find(what => !MEASURES.includes(what))
  if (bad) return state.api.trouble(elem, `MEASURE doesn't know "${bad}", try ${MEASURES.join(', ')}.`)
  const key = latest(state, ['pages', 'items', 'neighborhood', 'titles', 'rows']) || (state.page ? 'page' : null)
  if (!key) return state.api.trouble(elem, `MEASURE expects pages or items, like from PAGES or ITEMS.`)
  state.api.inspect(elem, key, state)
  const rows = key == 'page' ? [state.page] : state[key]
  const totals = {}
  for (const what of wants) {
    totals[what] = 0
    for (const row of rows) {
      const count = measure(row, what)
      if (count == null) continue
      if (key != 'items') row[what] = count
      totals[what] += count
    }
    state[what] = totals[what]
  }
  const say = Object.entries(totals).map(([what, n]) => `${n} ${what}`)
  if ('words' in totals) say.push(`${((totals.words * 5) / 750).toFixed(1)} minutes`)
  state.api.status(elem, command, ` ⇒ ${say.join(', ')}`)
  if (body) return run(body, state)
}

// great circle, as pasted into 12 scripts from js.ward.asia.wiki.org
export function miles([lat1, lon1], [lat2, lon2]) {
  const rad = d => (d * Math.PI) / 180
  const dlat = rad(lat2 - lat1)
  const dlon = rad(lon2 - lon1)
  const a = Math.sin(dlat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dlon / 2) ** 2
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function bearing([lat1, lon1], [lat2, lon2]) {
  const rad = d => (d * Math.PI) / 180
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2))
  const x =
    Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

export const octant = degrees => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8]

export function points(state) {
  if (state.latest == 'rows' || !state.marker) return state.rows
  return state.marker
    .map(source => [source.result])
    .flat(2)
    .map(m => ({ lat: +m.lat, lon: +m.lon, label: m.label }))
}

function distance_emit({ elem, command, args, body, state }) {
  const way = args[0]
  const rows = points(state)
  if (!rows) return state.api.trouble(elem, `DISTANCE expects rows with lat and lon, like from MATCH or SOURCE marker.`)
  const at = row => [+field(row, 'lat'), +field(row, 'lon')]
  let total = 0
  if (way == 'from') {
    const origin = args.slice(1).join('').split(',').map(Number)
    if (origin.length != 2 || origin.some(isNaN))
      return state.api.trouble(elem, `DISTANCE from expects lat,lon, like DISTANCE from 45.5,-122.7.`)
    for (const row of rows) {
      row.miles = +miles(origin, at(row)).toFixed(2)
      row.bearing = Math.round(bearing(origin, at(row)))
      row.compass = octant(row.bearing)
    }
    state.api.status(elem, command, ` ⇒ ${rows.length} measured`)
  } else if (way == 'path' || way == 'around') {
    const stops = way == 'around' ? [...rows, rows[0]] : rows
    for (let i = 1; i < stops.length; i++) {
      total += miles(at(stops[i - 1]), at(stops[i]))
      if (i < rows.length) rows[i].miles = +total.toFixed(2)
    }
    if (rows.length) rows[0].miles = 0
    state.miles = +total.toFixed(2)
    state.api.status(elem, command, ` ⇒ ${state.miles} miles`)
  } else return state.api.trouble(elem, `DISTANCE expects from lat,lon, or path, or around.`)
  made(state, 'rows', rows)
  if (body) return run(body, state)
}

export function find(items, wanted) {
  const found = []
  for (const item of items) {
    const sentences = (item.text || '').split(/(?<=[.!?])\s+|\n+/)
    for (const sentence of sentences) {
      const lower = sentence.toLowerCase()
      if (!wanted.every(word => lower.includes(word.toLowerCase()))) continue
      const title = item.page || ''
      found.push({ type: 'reference', title, slug: asSlug(title), site: item.site, text: sentence.trim() })
    }
  }
  return found
}

function find_emit({ elem, command, args, body, state }) {
  if (!args.length) return state.api.trouble(elem, `FIND expects words to look for.`)
  const items = state.latest == 'items' ? state.items : storyOf(state)
  if (!items) return state.api.trouble(elem, `FIND expects "pages" or "items", like from PAGES or ITEMS.`)
  const found = made(state, 'items', find(items, args))
  state.api.status(elem, command, ` ⇒ ${found.length} found`)
  if (body) return run(body, state)
}

// G R A P H S

export function freeform(text) {
  const g = new Graph()
  let here
  const node = word => {
    const [type, name] = word.split(/:/)
    return g.addUniqNode(type, { name })
  }
  for (const line of text.split(/\n+/)) {
    const words = line.trim().split(/ +/)
    if (!words[0]) continue
    if (words[0].includes(':')) here = node(words[0])
    else if (words[1]?.includes(':')) {
      const to = node(words[1])
      g.addRel(words[0][0].toUpperCase() + words[0].slice(1), here, to, {})
      if (words[2] == 'which') here = to
    }
  }
  return g
}

export function chain(lines, type = 'Line') {
  const g = new Graph()
  let prev = null
  for (const line of lines.filter(line => line.trim())) {
    const nid = g.addUniqNode(type, { name: line.trim() })
    if (prev != null) g.addRel('next', prev, nid, {})
    prev = nid
  }
  return g
}

export function here(text, title) {
  const g = new Graph()
  for (const line of text.split(/\n/)) {
    const names = line.split(/\s*-->\s*/).map(name => (name.trim() == 'HERE' ? title : name.trim()))
    if (names.length < 2 || names.some(name => !name)) continue
    for (let i = 1; i < names.length; i++)
      g.addRel('', g.addUniqNode('Page', { name: names[i - 1] }), g.addUniqNode('Page', { name: names[i] }), {})
  }
  return g
}

export function arrows(json) {
  const g = new Graph()
  const at = {}
  for (const node of json.nodes || [])
    at[node.id] = g.addNode(node.labels?.[0] || 'Node', { name: node.caption, ...node.properties })
  for (const rel of json.relationships || []) g.addRel(rel.type, at[rel.fromId], at[rel.toId], rel.properties || {})
  return g
}

export function pagelinks(pages) {
  const g = new Graph()
  for (const page of pages) g.addUniqNode('Page', { name: page.title, site: page.site })
  for (const page of pages)
    for (const { title } of links(page.story)) {
      const from = g.addUniqNode('Page', { name: page.title })
      const known = g.nodes.findIndex(node => asSlug(node.props.name) == asSlug(title))
      g.addRel('', from, known >= 0 ? known : g.addNode('Link', { name: title }), {})
    }
  return g
}

const GRAPHS = ['freeform', 'lines', 'links', 'arrows', 'here']

function graph_emit({ elem, command, args, body, state }) {
  const way = args[0] || 'freeform'
  if (!GRAPHS.includes(way)) return state.api.trouble(elem, `GRAPH expects one of ${GRAPHS.join(', ')}.`)
  let aspects
  try {
    if (way == 'links') {
      const pages = state.pages || (state.page ? [state.page] : null)
      if (!pages) return state.api.trouble(elem, `GRAPH links expects "pages", like from PAGES.`)
      aspects = [{ name: 'Links', graph: pagelinks(pages) }]
    } else {
      const items = state.latest == 'items' || !state.page ? state.items : storyOf(state)
      if (!items) return state.api.trouble(elem, `GRAPH expects "items", like from ITEMS code.`)
      const name = (item, i) => `${item.page || state.context?.title || 'Graph'}${items.length > 1 ? ` ${i + 1}` : ''}`
      if (way == 'lines') aspects = [{ name: 'Lines', graph: chain(items.map(item => item.text.split(/\n/)).flat()) }]
      else
        aspects = items.map((item, i) => ({
          name: name(item, i),
          graph:
            way == 'freeform'
              ? freeform(item.text)
              : way == 'here'
                ? here(item.text, item.page || state.context?.title)
                : arrows(JSON.parse(item.text)),
        }))
    }
  } catch (err) {
    return state.api.trouble(elem, `GRAPH ${way} can't read this text, ${err.message}`)
  }
  aspects = aspects.filter(({ graph }) => graph.nodes.length)
  publishAspect(elem, command, state, aspects)
  if (body) return run(body, state)
}

export function merge(aspects) {
  const g = new Graph()
  const seen = {}
  let joined = 0
  for (const { name, graph } of aspects) {
    const map = graph.nodes.map(node => {
      const nid = g.addUniqNode(node.type, { ...node.props })
      seen[nid] = (seen[nid] || 0) + 1
      if (seen[nid] == 2) joined++
      Object.assign(g.nodes[nid].props, Object.fromEntries(Object.entries(node.props).filter(([k, v]) => v)))
      return nid
    })
    for (const rel of graph.rels) g.addRel(rel.type, map[rel.from], map[rel.to], { ...rel.props, source: name })
  }
  return { graph: g, joined }
}

function merge_emit({ elem, command, body, state }) {
  const aspects = aspectsOf(state)
  if (!aspects.length) return state.api.trouble(elem, `MERGE expects "aspect", like from GRAPH or WALK.`)
  const { graph, joined } = merge(aspects)
  publishAspect(elem, command, state, [{ name: `Merged ${aspects.length}`, graph }])
  state.api.status(elem, command, ` ⇒ ${aspects.length} merged, ${graph.nodes.length} nodes, ${joined} joined`)
  if (body) return run(body, state)
}

export function subgraph(graph, keep) {
  const g = new Graph()
  const map = {}
  for (const nid of keep) map[nid] = g.addNode(graph.nodes[nid].type, { ...graph.nodes[nid].props })
  for (const rel of graph.rels)
    if (rel.from in map && rel.to in map) g.addRel(rel.type, map[rel.from], map[rel.to], { ...rel.props })
  return g
}

export function parts(graph) {
  const seen = new Set()
  const pieces = []
  for (let start = 0; start < graph.nodes.length; start++) {
    if (seen.has(start)) continue
    const piece = []
    const todo = [start]
    seen.add(start)
    while (todo.length) {
      const nid = todo.shift()
      piece.push(nid)
      for (const rel of graph.rels)
        for (const [a, b] of [
          [rel.from, rel.to],
          [rel.to, rel.from],
        ])
          if (a == nid && !seen.has(b)) {
            seen.add(b)
            todo.push(b)
          }
    }
    pieces.push(
      subgraph(
        graph,
        piece.sort((a, b) => a - b),
      ),
    )
  }
  return pieces.sort((a, b) => b.nodes.length - a.nodes.length)
}

function parts_emit({ elem, command, body, state }) {
  const aspects = aspectsOf(state)
  if (!aspects.length) return state.api.trouble(elem, `PARTS expects "aspect", like from GRAPH or WALK.`)
  const pieces = aspects
    .map(({ name, graph }) => parts(graph).map((graph, i) => ({ name: `${name} part ${i + 1}`, graph })))
    .flat()
  publishAspect(elem, command, state, pieces)
  if (body) return run(body, state)
}

export function reach(graph, roots, steps, way) {
  const keep = new Set(roots)
  let edge = roots
  for (let i = 0; i < steps && edge.length; i++) {
    const next = []
    for (const rel of graph.rels) {
      if (way != 'up' && edge.includes(rel.from) && !keep.has(rel.to)) next.push(rel.to)
      if (way != 'down' && edge.includes(rel.to) && !keep.has(rel.from)) next.push(rel.from)
    }
    next.forEach(nid => keep.add(nid))
    edge = next.filter(uniq)
  }
  return subgraph(
    graph,
    [...keep].sort((a, b) => a - b),
  )
}

function reach_emit({ elem, command, args, body, state }) {
  const [n = '1', way = 'down', from, ...rest] = args
  if (!n.match(/^\d+$/)) return state.api.trouble(elem, `REACH expects a number of steps, like REACH 2 up.`)
  if (!['up', 'down', 'both'].includes(way)) return state.api.trouble(elem, `REACH expects up, down or both.`)
  if (from && from != 'from') return state.api.trouble(elem, `REACH expects "from" before a node name.`)
  const aspects = aspectsOf(state)
  if (!aspects.length) return state.api.trouble(elem, `REACH expects "aspect", like from GRAPH or WALK.`)
  const name = rest.join(' ')
  const reached = []
  for (const aspect of aspects) {
    const roots = name
      ? aspect.graph.nodes.map((node, i) => (node.props.name == name ? i : null)).filter(i => i != null)
      : [0]
    if (roots.length)
      reached.push({
        name: `${name || aspect.graph.nodes[0]?.props.name} ${way} ${n}`,
        graph: reach(aspect.graph, roots, +n, way),
      })
  }
  if (!reached.length) return state.api.trouble(elem, `REACH expected a node named "${name}".`)
  publishAspect(elem, command, state, reached)
  if (body) return run(body, state)
}

export function loops(graph, max = 8, limit = 100) {
  const name = nid => graph.nodes[nid].props.name
  const out = nid => graph.rels.filter(rel => rel.from == nid).map(rel => rel.to)
  const found = []
  const keys = new Set()
  const visit = (start, path) => {
    for (const next of out(path.at(-1))) {
      if (found.length >= limit) return
      if (next == start) {
        // rotate to begin at the alphabetically first node so each loop is counted once
        const first = path.reduce((a, b) => (name(b) < name(a) ? b : a))
        const at = path.indexOf(first)
        const turned = [...path.slice(at), ...path.slice(0, at)]
        const key = turned.join(',')
        if (!keys.has(key)) keys.add(key) && found.push(turned)
      } else if (!path.includes(next) && path.length < max) visit(start, [...path, next])
    }
  }
  for (let start = 0; start < graph.nodes.length; start++) visit(start, [start])
  return found.sort((a, b) => a.length - b.length)
}

function loops_emit({ elem, command, args, body, state }) {
  const max = +(args[0] || 8)
  if (!(max > 0)) return state.api.trouble(elem, `LOOPS expects a longest loop length, like LOOPS 8.`)
  const aspects = aspectsOf(state)
  if (!aspects.length) return state.api.trouble(elem, `LOOPS expects "aspect", like from GRAPH or MERGE.`)
  const result = []
  for (const { graph } of aspects)
    for (const loop of loops(graph, max)) {
      const names = loop.map(nid => graph.nodes[nid].props.name)
      const g = subgraph(graph, loop)
      result.push({ name: names.join(' → '), graph: g, chain: [...names, names[0]].join(' --> ') })
    }
  publishAspect(elem, command, state, result)
  state.api.status(elem, command, ` ⇒ ${result.length} loops`)
  if (body) return run(body, state)
}

export function schema(graph) {
  const g = new Graph()
  const keys = (list, type) =>
    list
      .filter(each => each.type == type)
      .map(each => Object.keys(each.props || {}))
      .flat()
      .filter(uniq)
      .join(', ')
  for (const type of graph.nodes.map(node => node.type).filter(uniq))
    g.addNode(type, {
      name: type,
      keys: keys(graph.nodes, type),
      count: graph.nodes.filter(n => n.type == type).length,
    })
  for (const rel of graph.rels) {
    const from = g.addUniqNode(graph.nodes[rel.from].type, { name: graph.nodes[rel.from].type })
    const to = g.addUniqNode(graph.nodes[rel.to].type, { name: graph.nodes[rel.to].type })
    if (!g.rels.find(r => r.type == rel.type && r.from == from && r.to == to)) g.addRel(rel.type, from, to, {})
  }
  return g
}

function schema_emit({ elem, command, body, state }) {
  const aspects = aspectsOf(state)
  if (!aspects.length) return state.api.trouble(elem, `SCHEMA expects "aspect", like from GRAPH or WALK.`)
  publishAspect(elem, command, state, [{ name: 'Schema', graph: schema(merge(aspects).graph) }])
  if (body) return run(body, state)
}

export function style(lines) {
  const emphasis = {}
  let layout
  for (const line of lines) {
    const m = line.match(/^(\w+):\s*(.*)$/)
    if (!m) continue
    if (m[1] == 'layout') layout = m[2].trim()
    else emphasis[m[1]] = m[2].trim()
  }
  const name = 'Page Colors'
  return { name, graph: new Graph([{ type: 'Graphviz', in: [], out: [], props: { name, emphasis, layout } }], []) }
}

function style_emit({ elem, command, body, state }) {
  const lines = commands(body)
  if (!lines.length) return state.api.trouble(elem, `STYLE expects indented lines, like Page: fillcolor=lightblue.`)
  const styled = style(lines)
  // add the style node to every aspect in hand, so PREVIEW graph colors each one
  const node = styled.graph.nodes[0]
  const have = aspectsOf(state)
  const aspects = have.length
    ? have.map(({ name, graph }) => ({
        name,
        graph: new Graph([...graph.nodes, { ...node, in: [], out: [] }], graph.rels),
      }))
    : [styled]
  publishAspect(elem, command, state, aspects)
  state.api.status(elem, command, ` ⇒ ${Object.keys(styled.graph.nodes[0].props.emphasis).length} types styled`)
}

// M A K I N G   P A G E S

// aspects show as one row each: name, nodes, relations
const aspectRows = state =>
  aspectsOf(state).map(({ name, graph }) => ({ name, nodes: graph.nodes.length, rels: graph.rels.length }))

export function tableHtml(key, rows, limit = 100) {
  if (key == 'groups')
    return `<table class=mech-table><tr><th>${escape('group')}<th>count</tr>${rows
      .slice(0, limit)
      .map((group, i) => `<tr><td>${escape(group.key)}<td><span class=drill data-row=${i}>${group.count}</span></tr>`)
      .join('')}</table>`
  const flat = row => (typeof row == 'object' ? row : { value: row })
  const keys = rows
    .slice(0, limit)
    .map(row => Object.keys(flat(row)).filter(k => !['story', 'journal', 'links', 'item', 'props'].includes(k)))
    .flat()
    .filter(uniq)
    .filter(k => rows.some(row => typeof flat(row)[k] != 'object'))
  const cell = (row, k) =>
    k == 'title'
      ? `<span class=link data-site="${escape(row.site || row.domain || '')}">${escape(row[k])}</span>`
      : escape(flat(row)[k])
  const more = rows.length > limit ? `<p>first ${limit} of ${rows.length}</p>` : ''
  return `<table class=mech-table><tr>${keys.map(k => `<th>${escape(k)}`).join('')}</tr>${rows
    .slice(0, limit)
    .map(row => `<tr>${keys.map(k => `<td>${cell(row, k) ?? ''}`).join('')}</tr>`)
    .join('')}</table>${more}`
}

function table_emit({ elem, command, state }) {
  const key = latest(state)
  if (!key) return state.api.trouble(elem, `TABLE expects a list, like rows or groups.`)
  state.api.inspect(elem, key, state)
  const rows = key == 'aspect' ? aspectRows(state) : state[key]
  state.api.report(elem, command, `<div class=report>${tableHtml(key, rows)}</div>`)
  state.api.clickable(elem, target => {
    if (target.classList.contains('drill')) {
      const group = rows[target.dataset.row]
      target
        .closest('table')
        .insertAdjacentHTML('afterend', `<b>${escape(group.key)}</b>${tableHtml('rows', group.rows)}`)
    }
    if (target.classList.contains('link')) state.api.link(elem, target.innerText, target.dataset.site)
  })
}

export function outlineHtml(key, rows, limit = 100) {
  const pre = value =>
    `<pre style="white-space:pre-wrap">${escape(JSON.stringify(value, null, 2)).slice(0, 2000)}</pre>`
  const inner = row => (key == 'groups' ? row.rows.map(each => `<div>${escape(label(each))}</div>`).join('') : pre(row))
  const summary = row => (key == 'groups' ? `${escape(row.key)} × ${row.count}` : escape(label(row)))
  return rows
    .slice(0, limit)
    .map(row => `<details><summary>${summary(row)}</summary><div style="margin-left:1em">${inner(row)}</div></details>`)
    .join('')
}

function outline_emit({ elem, command, state }) {
  const key = latest(state)
  if (key) {
    state.api.inspect(elem, key, state)
    const rows = key == 'aspect' ? aspectRows(state) : state[key]
    state.api.report(elem, command, `<div class=report>${outlineHtml(key, rows)}</div>`)
    return
  }
  if (!state.page) return state.api.trouble(elem, `OUTLINE expects a list or "page", like from GROUP or FROM.`)
  const { story, journal } = state.page
  const typed = list => list.map(item => ({ ...item, title: item.type }))
  state.api.report(
    elem,
    command,
    `<div class=report><h3>Story</h3>${outlineHtml('items', typed(story))}<h3>Journal</h3>${outlineHtml('actions', typed(journal || []))}</div>`,
  )
}

// one item from a line like "paragraph From [[{title}]]" in a PREVIEW, REVISE or IMPORT body
export function itemFrom(line, row, state) {
  const [kind, ...rest] = line.split(/ +/)
  const text = fill(rest.join(' '), row, state)
  switch (kind) {
    case 'paragraph':
    case 'markdown':
    case 'html':
    case 'graphviz':
    case 'graph':
      return [{ type: kind, text }]
    case 'references':
      return (state.titles || state.pages || []).map(t => ({
        type: 'reference',
        site: t.site || t.domain || state.context?.site,
        slug: t.slug || asSlug(t.title),
        title: t.title,
        text: t.synopsis || t.story?.[0]?.text || '',
      }))
    case 'table': {
      const key = latest(state)
      return key ? [{ type: 'html', text: tableHtml(key, state[key]) }] : []
    }
    case 'outline': {
      const key = latest(state)
      return key ? [{ type: 'html', text: outlineHtml(key, state[key]) }] : []
    }
    case 'survey':
      return (state.survey || [])
        .map(({ domain, survey }) => [
          { type: 'paragraph', text: `Survey of ${domain} from ${new Date().toLocaleString()}.` },
          ...(state.probe?.format ? [{ type: 'html', text: state.probe.format(survey) }] : []),
          {
            type: 'frame',
            text: `//code.fed.wiki/assets/pages/site-survey-factory/update.html?probe=${state.probe?.name}\nHEIGHT 0`,
            survey,
          },
        ])
        .flat()
    default:
      return null
  }
}

export function ghost(title, story) {
  for (const item of story) item.id ||= (Math.random() * 10 ** 20).toFixed(0)
  const item = JSON.parse(JSON.stringify({ title, story }))
  return { title, story, journal: [{ type: 'create', date: Date.now(), item }] }
}

function revise_emit({ elem, command, args, body, state }) {
  if (!state.page) return state.api.trouble(elem, `REVISE expects "page", like from FROM.`)
  const lines = commands(body)
  if (!lines.length)
    return state.api.trouble(elem, `REVISE expects indented items to add, like paragraph {miles} miles.`)
  const [how = 'add', type] = args
  if (!['add', 'replace'].includes(how)) return state.api.trouble(elem, `REVISE expects add or replace type.`)
  const page = JSON.parse(
    JSON.stringify({ title: state.page.title, story: state.page.story, journal: state.page.journal || [] }),
  )
  let date = Date.now()
  for (const line of lines) {
    const items = itemFrom(line, null, state)
    if (!items) return state.api.trouble(elem, `REVISE doesn't know how to make "${line.split(/ /)[0]}".`)
    for (const item of items) {
      item.id = (Math.random() * 10 ** 20).toFixed(0)
      const at = how == 'replace' ? page.story.findIndex(each => each.type == (type || item.type)) : -1
      if (at >= 0) {
        item.id = page.story[at].id
        page.story[at] = item
        page.journal.push({ type: 'edit', id: item.id, item, date: date++ })
      } else {
        const after = page.story.at(-1)?.id
        page.story.push(item)
        page.journal.push({ type: 'add', id: item.id, item, after, date: date++ })
      }
    }
  }
  state.api.status(elem, command, ` ⇒ ${lines.length} changes to fork`)
  state.api.showResult(elem, page)
}

function import_emit({ elem, command, body, state }) {
  const lines = commands(body)
  const key = latest(state, ['rows', 'aspect', 'pages', 'titles', 'groups'])
  if (!key) return state.api.trouble(elem, `IMPORT expects a list, like rows, pages or aspect from LOOPS.`)
  state.api.inspect(elem, key, state)
  const rows = key == 'aspect' ? aspectsOf(state) : state[key]
  if (!lines.length && key != 'pages') return state.api.trouble(elem, `IMPORT expects a title line and item lines.`)
  const pages = {}
  for (const row of rows) {
    let page
    if (!lines.length) page = ghost(row.title, row.story)
    else {
      const story = lines
        .slice(1)
        .map(line => itemFrom(line, row, state) || [])
        .flat()
      page = ghost(fill(lines[0], row, state), story)
    }
    pages[asSlug(page.title)] = page
  }
  const count = Object.keys(pages).length
  const from = `From [[${state.context?.title}]], ${count} pages to fork one at a time.`
  state.api.status(elem, command, ` ⇒ ${count} pages`)
  state.api.showResult(
    elem,
    ghost('Mech Import', [
      { type: 'paragraph', text: from },
      { type: 'importer', pages },
    ]),
  )
}

export function split(text, way) {
  const blocks = text.replace(/\r/g, '')
  switch (way) {
    case 'paragraphs':
      return blocks
        .split(/\n\s*\n/)
        .map(text => text.trim())
        .filter(text => text)
        .map(text => ({ type: 'paragraph', text }))
    case 'headings': {
      const pages = []
      for (const line of blocks.split(/\n/)) {
        const m = line.match(/^#+\s+(.*)$/) || line.match(/^<h\d[^>]*>(.*?)<\/h\d>/i)
        if (m) pages.push({ title: m[1].trim(), story: [], lines: [] })
        else if (pages.length) pages.at(-1).lines.push(line)
      }
      for (const page of pages) {
        page.story = split(page.lines.join('\n'), 'paragraphs')
        delete page.lines
      }
      return pages
    }
    case 'speakers': {
      const items = []
      let who = null
      for (const line of blocks.split(/\n/)) {
        const m = line.match(/^(?:\[?[\d:]+\]?\s+)?([A-Z][\w .'-]{0,40}?):\s+(.*)$/)
        if (m && m[1] != who) {
          who = m[1]
          items.push({ type: 'paragraph', text: `${who}: ${m[2]}` })
        } else if (items.length && line.trim()) items.at(-1).text += ' ' + (m ? m[2] : line.trim())
      }
      return items
    }
  }
}

function split_emit({ elem, command, args, body, state }) {
  const way = args[0] || 'paragraphs'
  if (!['headings', 'paragraphs', 'speakers'].includes(way))
    return state.api.trouble(elem, `SPLIT expects headings, paragraphs or speakers.`)
  const lines = textLines(state)
  if (!lines) return state.api.trouble(elem, `SPLIT expects text, like from FILE or ITEMS.`)
  const result = split(lines.map(({ line }) => line).join('\n'), way)
  if (way == 'headings') made(state, 'pages', result)
  else made(state, 'items', result)
  state.api.status(elem, command, ` ⇒ ${result.length} ${way == 'headings' ? 'pages' : 'items'}`)
  if (body) return run(body, state)
}

async function record_emit({ elem, command, args, state }) {
  if (!args.length) return state.api.trouble(elem, `RECORD expects a page, like RECORD warming-the-house temperature.`)
  const [where, ...keys] = args
  const missing = keys.find(key => !(key in state))
  if (missing) return state.api.trouble(elem, `RECORD expected "${missing}" in state.`)
  const [a, b] = where.split(/\//)
  const url = b ? `//${a}/${b}.json` : `/${a}.json`
  const page = await state.api.jfetch(url)
  if (!page) return state.api.trouble(elem, `RECORD could not fetch "${url}".`)
  const row = { date: Date.now(), ...Object.fromEntries(keys.map(key => [key, state[key]])) }
  page.journal ||= []
  let item = page.story.find(item => item.type == 'data')
  if (item) {
    item.data ||= []
    item.data.unshift(row)
    item.columns = [...(item.columns || []), ...Object.keys(row)].filter(uniq)
    page.journal.push({ type: 'edit', id: item.id, item: JSON.parse(JSON.stringify(item)), date: Date.now() })
  } else {
    item = {
      type: 'data',
      id: (Math.random() * 10 ** 20).toFixed(0),
      text: 'Recorded by Mech',
      columns: Object.keys(row),
      data: [row],
    }
    page.story.push(item)
    page.journal.push({ type: 'add', id: item.id, item: JSON.parse(JSON.stringify(item)), date: Date.now() })
  }
  state.api.status(elem, command, ` ⇒ ${item.data.length} rows, fork to keep`)
  state.api.showResult(elem, page)
}

// P E O P L E   I N   T H E   L O O P

function choose_emit({ elem, command, body, state }) {
  const key = latest(state)
  if (!key) return state.api.trouble(elem, `CHOOSE expects a list, like titles, rows or aspect.`)
  state.api.inspect(elem, key, state)
  const all = state[key]
  const presets = commands(body)
    .map(line => line.match(/^- \[x\] \[?\[?(.*?)\]?\]?$/i)?.[1])
    .filter(x => x)
  const blocks = (body || []).filter(code => !('command' in code && code.command.match(/^- \[/)))
  const name = row => (key == 'aspect' ? row.source || label(row.result?.[0]) : label(row))
  const checked = all.map(row => (presets.length ? presets.includes(name(row)) : true))
  const chosen = all.filter((row, i) => checked[i])
  made(state, key, chosen)
  const html = all
    .map(
      (row, i) =>
        `<label><input type=checkbox data-row=${i} ${checked[i] ? 'checked' : ''}> ${escape(name(row))}</label>`,
    )
    .join('<br>')
  state.api.report(
    elem,
    command,
    `<span class=status> ⇒ ${chosen.length} of ${all.length}</span><div class=report>${html}</div>`,
  )
  state.api.clickable(elem, target => {
    if (!('row' in (target.dataset || {}))) return
    checked[target.dataset.row] = target.checked
    // change the list in place so blocks waiting on a CLICK below see the new choice
    chosen.splice(0, chosen.length, ...all.filter((row, i) => checked[i]))
    const status = target.closest?.('.block')?.querySelector('.status')
    if (status) status.textContent = ` ⇒ ${chosen.length} of ${all.length}`
  })
  if (blocks.length) return run(blocks, state)
}

export function checks(row, way, state) {
  const trouble = []
  const slugs = new Set((state.neighborhood || []).map(info => info.slug))
  switch (way) {
    case 'journal': {
      const story = row.story || []
      const journal = row.journal || []
      if (story.some(item => item == null)) trouble.push('null item in story')
      if (JSON.stringify(row).length > 1e6) trouble.push('too big to fork')
      if (journal.length > 1000) trouble.push(`bloated journal, ${journal.length} actions`)
      if (journal.some((action, i) => i && action.date < journal[i - 1].date)) trouble.push('journal out of order')
      const rebuilt = { story: [] }
      for (const action of journal) state.api.applyAction(rebuilt, action)
      const ids = list => list.map(item => item?.id).join(',')
      if (journal.length && ids(rebuilt.story) != ids(story)) trouble.push("journal doesn't rebuild the story")
      break
    }
    case 'links':
      for (const { title, slug } of links(row.story || [])) if (!slugs.has(slug)) trouble.push(`can't link to ${title}`)
      break
    case 'present':
      if (!slugs.has(row.slug || asSlug(row.title))) trouble.push('not found in the neighborhood')
      break
    case 'same': {
      const slug = row.slug || asSlug(row.title)
      const titles = (state.neighborhood || [])
        .filter(info => info.slug == slug)
        .map(info => info.title)
        .filter(uniq)
      if (titles.length > 1) trouble.push(`titles disagree: ${titles.join(' / ')}`)
      break
    }
  }
  return trouble
}

const CHECKS = ['journal', 'links', 'present', 'same']

function check_emit({ elem, command, args, body, state }) {
  const way = args[0]
  if (!CHECKS.includes(way)) return state.api.trouble(elem, `CHECK expects one of ${CHECKS.join(', ')}.`)
  if (way != 'journal' && !state.neighborhood) return state.api.trouble(elem, `CHECK ${way} expects "neighborhood".`)
  const key = latest(state, ['pages', 'titles', 'rows', 'neighborhood']) || (state.page ? 'page' : null)
  if (!key) return state.api.trouble(elem, `CHECK expects pages or titles, like from PAGES.`)
  state.api.inspect(elem, key, state)
  const rows = key == 'page' ? [state.page] : state[key]
  const checked = rows.map(row => ({
    title: label(row),
    site: row.site || row.domain,
    trouble: checks(row, way, state),
  }))
  made(state, 'checked', checked)
  const bad = checked.filter(row => row.trouble.length)
  const html = checked
    .map(row =>
      row.trouble.length
        ? `<div>✘ ${escape(row.title)} <span class=trouble>${escape(row.trouble.join('; '))}</span></div>`
        : `<div>✓ ${escape(row.title)}</div>`,
    )
    .join('')
  const summary = ` ⇒ ${checked.length - bad.length} passed, ${bad.length} in trouble`
  state.api.report(elem, command, `<span class=status>${summary}</span><div class=report>${html}</div>`)
  if (bad.length) state.api.trouble(elem, `CHECK ${way} found trouble on ${bad.length} of ${checked.length}.`)
  if (body) return run(body, state)
}

function reveal_emit({ elem, command, args, body, state }) {
  if (state.tick == null) return state.api.trouble(elem, `REVEAL expects to be indented below TICK.`)
  const step = +(args[0] || 1)
  state.revealed ||= {}
  const me = elem.id || elem
  const was = state.revealed[me]
  // a new TICK run starts again from nothing
  const going = was && state.tick < was.tick
  const shown = (going ? was.shown : 0) + step
  // what REVEAL made last tick is still in state; start again from what it was given
  const mine = going && state.aspect?.[0]?.id == me
  const aspects = mine ? was.aspects : aspectsOf(state)
  state.revealed[me] = { tick: state.tick, shown, aspects }
  if (aspects.length) {
    const partial = aspects.map(({ name, graph }) => ({
      name,
      graph: subgraph(graph, graph.nodes.map((n, i) => i).slice(0, shown)),
    }))
    state.aspect = [{ id: me, result: partial, source: command }]
    state.latest = 'aspect'
  } else {
    const key = latest(state)
    if (!key) return state.api.trouble(elem, `REVEAL expects "aspect" or a list, like from SOURCE aspect.`)
    const list = going && was.made === state[key] ? was.list : state[key]
    made(state, key, list.slice(0, shown))
    Object.assign(state.revealed[me], { list, made: state[key] })
  }
  state.api.status(elem, command, ` ⇒ ${shown} shown`)
  if (body) return run(body, state)
}

// C A T A L O G

export const proposed = {
  ITEMS: { emit: items_emit },
  FOLD: { emit: fold_emit },
  LINKS: { emit: links_emit },
  PAGES: { emit: pages_emit },
  BACKLINKS: { emit: backlinks_emit },
  JOURNAL: { emit: journal_emit },
  SEARCH: { emit: search_emit },
  PROBE: { emit: probe_emit },
  DATALOG: { emit: datalog_emit },
  MATCH: { emit: match_emit },
  WHERE: { emit: where_emit },
  GROUP: { emit: group_emit },
  TOP: { emit: top_emit },
  MEASURE: { emit: measure_emit },
  DISTANCE: { emit: distance_emit },
  FIND: { emit: find_emit },
  GRAPH: { emit: graph_emit },
  MERGE: { emit: merge_emit },
  PARTS: { emit: parts_emit },
  REACH: { emit: reach_emit },
  LOOPS: { emit: loops_emit },
  SCHEMA: { emit: schema_emit },
  STYLE: { emit: style_emit },
  TABLE: { emit: table_emit },
  OUTLINE: { emit: outline_emit },
  IMPORT: { emit: import_emit },
  SPLIT: { emit: split_emit },
  RECORD: { emit: record_emit },
  REVISE: { emit: revise_emit },
  CHOOSE: { emit: choose_emit },
  CHECK: { emit: check_emit },
  REVEAL: { emit: reveal_emit },
}
