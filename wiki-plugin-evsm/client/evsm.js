// wiki-plugin-evsm — one person's (or one group's) e-VSM answers on a FedWiki page.
//
// The item holds the answers file the e-VSM Survey Tool saves (.evsmanswers.json), whole, so it
// goes back into the tool unchanged. The page draws the eleven spheres and their relationships
// coloured by the answers. Every time newer answers are saved into the item, the page journal
// keeps the older ones, so Compare can show what moved between any two dates.
//
// A person's item: { type:'evsm', id, text, answers:<the .evsmanswers.json payload>, fileName, shared:[...] }
// A group's item:  { type:'evsm', id, text, group:{ name, min, packets:[...], sent:[...] } }
//
// Design note "Private e-VSM Sites From Person to Planet" (Dec 2026). A person keeps their answers on
// their own (sign-in) site. Share with a group… makes a file with only what they tick, signed with a
// key kept in their own browser. The group's steward drops it on the group's item, which checks the
// signature and counts it. The group's drawing stays hidden until enough people have sent answers.
// Send totals up… makes a signed file of counts only, for a bigger group: no names, no words.

(function () {
  'use strict'

  // The full tool opens in its own window: from this machine on a local wiki, else the e-VSM site's copy.
  const LOCAL = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$|\.localhost$/.test(location.hostname)
  const TOOL_URL = LOCAL ? 'http://localhost:8765/tools/evsm-svg-v3.html'
                         : 'https://evsm.relocalizecreativity.net/assets/eVSM/evsm-svg-v3.html'
  const AGG_URL = LOCAL ? 'http://localhost:8765/tools/evsm-aggregator.html'
                        : 'https://evsm.relocalizecreativity.net/assets/eVSM/evsm-aggregator.html'

  // ── the drawing: the e-VSM Survey Tool's own code, pasted in by build.js from tools/evsm-svg-v3.html ──
  // Do not edit between the markers; edit the tool and run node build.js. The tool's survey view is what
  // people already know, so the page draws exactly that: same circles, labels, arrows, colours and tiles.
  const Tool = (function () {
    let nodeLabels = {}, nodeStatus = {}, edgeStatus = {}, edgeDescriptions = {}, extraItems = [], operatingUnits = []
    let surveyResponse = { nodeAssessments: {}, edgeAssessments: {}, itemAssessments: {}, ouMembership: [] }
    // TOOL-DRAWING-START
// pasted by build.js from tools/evsm-svg-v3.html — do not edit here
const DEFAULT_NODE_LABELS = {
  "S-1":"COORDINATION ACROSS THE NHOOD",
  "S-2":"INVOLVEMENT",
  "S-3":"TOOLS AND WORKSPACES",
  "S-4":"AWARENESS OF THE WORLD AT HAND",
  "S-5":"QUALITY OF LEARNING AND CHANGE",
  "S-6":"ABILITY TO GET THINGS DONE WITHIN THE NHOOD",
  "S-7":"RESOURCES\n(FINANCE)",
  "S-8":"QUALITY OF NEIGHBORHOOD PLANNING",
  "S-9":"AWARENESS BEYOND THE NHOOD",
  "S-10":"LEADERSHIP IN THE NHOOD",
  "S-11":"CULTURE"
};
const nodeColor = {
  "unsure":"var(--unsure)","stop":"var(--stop)",
  "caution":"var(--caution)","go":"var(--go)","default":"var(--node-default)"
};
const edgeColor = {
  "agree":"var(--agree)","disagree":"var(--disagree)",
  "unknown":"var(--unknown)","default":"var(--edge-default)"
};


const EDGE_LIST = [
  [1,4],[1,3],[1,2],[2,1],[2,3],[2,4],[2,5],[2,6],[2,7],
  [3,1],[3,2],[3,4],[3,5],[3,6],[3,11],
  [4,1],[4,2],[4,3],[4,5],[4,7],[4,11],
  [5,2],[5,3],[5,4],[5,6],[5,7],[5,8],[5,9],[5,11],
  [6,2],[6,3],[6,5],[6,8],[6,7],[6,10],[6,11],
  [7,2],[7,4],[7,5],[7,6],[7,9],[7,11],[7,10],
  [8,5],[8,6],[8,9],[8,10],[8,11],
  [9,5],[9,7],[9,8],[9,10],[9,11],
  [10,6],[10,7],[10,8],[10,9],[10,11],
  [11,3],[11,4],[11,5],[11,6],[11,7],[11,8],[11,9],[11,10]
].map(([tail,head]) => ({tail,head}));

let radius = 45, space = 90, bend = 4, labelFontSize = 9;
const nudge = Math.PI / 40;
const mw = () => 3*space + 4.5*radius;
const ht = () => 10*radius + 4*space + 6;

// ══ NODE POSITIONS ════════════════════════════════════════════════════════════

function buildNodes() {
  const ex = 3;
  const oy = i => 2*radius*(i+1) + (i+0.5)*space + ex;
  const iy = i => (2*i+1)*radius + i*space + ex;
  return [
    ...[10,11,5,2,1].map((n,i) => ({n, x:mw()/2, y:iy(i)})),
    ...[8,6,3].map((n,i) => ({n, x:radius+3, y:oy(i)})),
    ...[9,7,4].map((n,i) => ({n, x:mw()-radius-3, y:oy(i)}))
  ].sort((a,b) => a.n - b.n);
}

// ── ENVIRONMENT COUPLINGS (Block F) as navigation tiles ──────────────────────
// Items with an envType are drawn beside the sphere they feed — left of S-8/S-6/S-3, right of the rest —
// uncoloured, as a way into that item's assessment. They are not nodes: no status, no EDGE_LIST entry.
// The aggregator draws the same tiles coloured by the latency input index.
const ENV_TILE = { w: 124, h: 34, gap: 6, margin: 26 };
const ENV_LEFT = new Set([8,6,3]);
const OU_ROW = { top: 40, gap: 8 };
function envItems() { return extraItems.filter(it => it.envType && (it.nodes||[]).length); }
function envSide(it) { return ENV_LEFT.has(Number(String(it.nodes[0]).replace('S-',''))) ? 'L' : 'R'; }
// Every outside link is asked both ways (Marc, Dec 9 2026): what comes in from them (direction 'in') and what goes
// out to them (direction 'out', with pair naming its partner). The two share one tile, split into an in half and an
// out half. Older files have no direction: one item, one whole tile, as before.
function envPairKey(it) { return it.pair ? it.pair + (it.ou ? '-' + it.ou : '') : it.id; }
function envGroups(list) {
  const m = new Map();
  for (const it of list) { const k = envPairKey(it); if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
  return [...m.values()].map(g => g.sort((a, b) => (a.direction === 'out') - (b.direction === 'out')));
}
function envDirTip(it, other) {
  return it.direction === 'out' ? `${other} → ${it.envType}: what they need from us` : `${it.envType} → ${other}: what we need from them`;
}
// One tile for a pair: the link's name on top, an in half and an out half below, each its own item to click.
function envPairTile(grp, x, y, mode, highlightId, otherName, clickable) {
  const serif = "'Libre Baskerville',serif", tile = el('g');
  const anyHi = grp.some(i => highlightId === i.id);
  tile.appendChild(el('rect', {x, y, width:ENV_TILE.w, height:ENV_TILE.h, rx:5, fill: mode==='survey' ? '#fff' : 'transparent',
    stroke: anyHi ? '#4a9' : (mode==='survey' ? '#888' : 'black'), 'stroke-width': anyHi ? 2.5 : 1}));
  const name = grp[0].envType, t1 = el('text', {x:x+7, y:y+11, 'font-size':'9', 'font-weight':'700', fill:'#1a1a18', 'font-family':serif});
  t1.textContent = name.length > 20 ? name.slice(0, 19) + '…' : name; tile.appendChild(t1);
  const cw = (ENV_TILE.w - 12) / 2, ch = ENV_TILE.h - 18;
  grp.forEach((it, k) => {
    const cx = x + 4 + k*(cw + 4), cy = y + 14;
    const done = mode === 'survey' && clickable && itemDone(it, surveyResponse.itemAssessments?.[it.id]), hi = highlightId === it.id;
    const g = el('g', clickable ? {'data-type':'item', 'data-id':it.id, style:'cursor:pointer;'} : {style:'pointer-events:none;'});
    g.appendChild(el('rect', {x:cx, y:cy, width:cw, height:ch, rx:3, fill: done ? '#e8e4d8' : (mode==='survey' ? '#f6f4ee' : 'transparent'),
      stroke: hi ? '#4a9' : '#bbb', 'stroke-width': hi ? 2 : 0.8}));
    const t = el('text', {x:cx + cw/2, y:cy + ch/2 + 3, 'font-size':'8', fill:'#1a1a18', 'text-anchor':'middle'});
    t.textContent = (it.direction === 'out' ? 'out' : 'in') + (done ? ' ✓' : ''); g.appendChild(t);
    const tt = el('title'); tt.textContent = envDirTip(it, otherName) + (clickable && mode==='survey' ? ' — click to answer' : ''); g.appendChild(tt);
    tile.appendChild(g);
  });
  return tile;
}

// ══ SVG ENGINE ════════════════════════════════════════════════════════════════

const NS  = 'http://www.w3.org/2000/svg';
const XNS = 'http://www.w3.org/1999/xhtml';

function el(tag, attrs={}) {
  const e = document.createElementNS(NS, tag);
  for (const [k,v] of Object.entries(attrs)) e.setAttribute(k,v);
  return e;
}

function colorFor(name, mode='setup') {
  if (name.startsWith('S-')) {
    const s = (mode==='survey'
      ? (surveyResponse.nodeAssessments[name]?.status || '')
      : nodeStatus[name]) || 'default';
    return nodeColor[s] || nodeColor.default;
  }
  const s = (mode==='survey'
    ? (surveyResponse.edgeAssessments[name]?.status || '')
    : edgeStatus[name]) || 'default';
  return edgeColor[s] || edgeColor.default;
}

function edgeConstructions({tail,head}, nodes) {
  const ename = `${tail}->${head}`;
  const described = !!edgeDescriptions[ename];
  const {sin,cos,atan2,PI} = Math;
  const hn = nodes.find(n => +n.n===+head);
  const tn = nodes.find(n => +n.n===+tail);
  const sl = atan2(hn.y-tn.y, hn.x-tn.x);
  const p  = sl + PI/2;
  const h  = {angle: sl-nudge};
  const ew = 1;
  const dtip  = radius+3, dtail = dtip+8+ew;
  h.x  = hn.x - cos(h.angle)*dtip;
  h.y  = hn.y - sin(h.angle)*dtip;
  h.ax = hn.x - cos(h.angle)*dtail;
  h.ay = hn.y - sin(h.angle)*dtail;
  const t = {angle: sl+nudge};
  t.x = tn.x + cos(t.angle)*(radius+3);
  t.y = tn.y + sin(t.angle)*(radius+3);
  const m = {x: t.x+(h.ax-t.x)/2, y: t.y+(h.ay-t.y)/2};
  const c = {x: cos(p)*bend+m.x,   y: sin(p)*bend+m.y};
  return {hn,tn,ename,ew,sl,p,t,h,m,c};
}

function arrowPath(x,y,deg,ew) {
  const r  = Math.atan2(3,8);
  const ln = Math.sqrt(73)+ew;
  const tx = Math.cos(r)*ln, ty = Math.sin(r)*ln;
  return el('path',{
    transform:`translate(${x} ${y}) rotate(${deg})`,
    d:`M -${tx} -${ty} L 0 0 L -${tx} ${ty} Z`
  });
}

function buildSVG(containerId, mode='setup', highlightId=null) {
  const env = envItems();
  const LW = env.some(it => envSide(it)==='L') ? ENV_TILE.w + ENV_TILE.margin : 0;
  const RW = env.some(it => envSide(it)==='R') ? ENV_TILE.w + ENV_TILE.margin : 0;
  const nodes = buildNodes().map(o => ({ ...o, x: o.x + LW }));
  const OUH = operatingUnits.length ? OU_ROW.top + operatingUnits.length*(ENV_TILE.h + OU_ROW.gap) : 0;
  const W = mw() + LW + RW, H = ht() + OUH;

  const svg = el('svg', {
    viewBox:`0 0 ${W} ${H}`,
    xmlns:NS, style:'position:relative;overflow:visible;'
  });

  // style
  const st = document.createElementNS(NS,'style');
  const bgNode = mode==='survey' ? '#2a2a26' : 'transparent';
  st.textContent = `
    .nodelabel { font-size:9px; }
    p { margin:0; }
    circle { transition: stroke-width 0.1s, stroke 0.1s; }
    circle:hover { stroke-width:2.5px !important; }
  `;
  svg.appendChild(st);

  // circles
  const cg = el('g',{stroke: mode==='survey'?'#888':'black', fill:'transparent'});
  for (const {n,x,y} of nodes) {
    const id   = `S-${n}`;
    const fill = colorFor(id, mode);
    const hi   = highlightId===id;
    const c    = el('circle',{
      r:radius, cx:0, cy:0, fill,
      transform:`translate(${x} ${y})`,
      'data-type':'node','data-id':id,
      style:`cursor:pointer;stroke-width:${hi?2.5:1}px;stroke:${hi?'#4a9':mode==='survey'?'#888':'black'};`
    });
    cg.appendChild(c);
  }
  svg.appendChild(cg);

  // edges
  const eg = el('g');
  for (const {tail,head} of EDGE_LIST) {
    const ec  = edgeConstructions({tail,head},nodes);
    const col = colorFor(ec.ename, mode);
    const hi  = highlightId===ec.ename;
    const deg = ec.h.angle*180/Math.PI;
    const g   = el('g',{
      stroke: hi ? '#4a9' : col,
      'data-type':'edge','data-id':ec.ename,
      style:'cursor:pointer;'
    });
    const ag = el('g',{fill: hi ? '#4a9' : col});
    ag.appendChild(arrowPath(ec.h.x,ec.h.y,deg,ec.ew));
    g.appendChild(ag);
    g.appendChild(el('path',{
      'stroke-width': hi ? Math.max(ec.ew,2) : ec.ew,
      fill:'transparent',
      d:`M ${ec.h.ax} ${ec.h.ay} Q ${ec.c.x} ${ec.c.y} ${ec.t.x} ${ec.t.y}`
    }));
    eg.appendChild(g);
  }
  svg.appendChild(eg);

  // environment tiles (Block F): navigation into the item, uncoloured; filled once answered
  let envLayer = null;
  if (env.length) {
    const tg = el('g');
    const byTarget = {};
    for (const it of env) { const k = String(it.nodes[0]); (byTarget[k] = byTarget[k] || []).push(it); }
    for (const [sid, list] of Object.entries(byTarget)) {
      const T = nodes.find(o => `S-${o.n}` === sid); if (!T) continue;
      const side = envSide(list[0]);
      const x = side === 'L' ? T.x - radius - ENV_TILE.margin - ENV_TILE.w : T.x + radius + ENV_TILE.margin;
      const groups = envGroups(list), sphereName = (nodeLabels[sid]||sid).replace(/\n/g,' ');
      let y = T.y - (groups.length*ENV_TILE.h + (groups.length-1)*ENV_TILE.gap)/2;
      for (const grp of groups) {
        const it = grp[0];
        if (grp.length > 1) {
          const tile = envPairTile(grp, x, y, mode, highlightId, sphereName, mode === 'survey');
          if (mode !== 'survey') tile.setAttribute('style', 'opacity:0.6;');
          const sx = side === 'L' ? x + ENV_TILE.w : x, ex = side === 'L' ? T.x - radius - 3 : T.x + radius + 3;
          tile.appendChild(el('line', {x1:sx, y1:y+ENV_TILE.h/2, x2:ex, y2:T.y, stroke:'#aaa', 'stroke-width':'1.2', 'stroke-dasharray':'3 3'}));
          tg.appendChild(tile);
          y += ENV_TILE.h + ENV_TILE.gap;
          continue;
        }
        const done = mode === 'survey' && itemDone(it, surveyResponse.itemAssessments?.[it.id]);
        const hi = highlightId === it.id;
        const g = el('g', {'data-type':'item', 'data-id':it.id, style: mode==='survey' ? 'cursor:pointer;' : 'pointer-events:none;opacity:0.6;'});
        g.appendChild(el('rect', {x, y, width:ENV_TILE.w, height:ENV_TILE.h, rx:5,
          fill: done ? '#e8e4d8' : (mode==='survey' ? '#fff' : 'transparent'),
          stroke: hi ? '#4a9' : (mode==='survey' ? '#888' : 'black'), 'stroke-width': hi ? 2.5 : 1}));
        const t1 = el('text', {x:x+7, y:y+14, 'font-size':'9', 'font-weight':'700', fill:'#1a1a18', 'font-family':"'Libre Baskerville',serif"});
        t1.textContent = it.envType.length > 16 ? it.envType.slice(0, 15) + '…' : it.envType; g.appendChild(t1);
        const t2 = el('text', {x:x+7, y:y+26, 'font-size':'7', fill:'#666'}); t2.textContent = ((it.edges||[])[0]||'').replace('->','→'); g.appendChild(t2);
        if (done) { const ck = el('text', {x:x+ENV_TILE.w-8, y:y+21, 'font-size':'11', fill:'#4a9', 'text-anchor':'end'}); ck.textContent = '✓'; g.appendChild(ck); }
        const tt = el('title'); tt.textContent = `${it.envType} → ${(nodeLabels[sid]||sid).replace(/\n/g,' ')} — click to answer`; g.appendChild(tt);
        const sx = side === 'L' ? x + ENV_TILE.w : x, ex = side === 'L' ? T.x - radius - 3 : T.x + radius + 3;
        g.appendChild(el('line', {x1:sx, y1:y+ENV_TILE.h/2, x2:ex, y2:T.y, stroke: hi ? '#4a9' : '#aaa', 'stroke-width':'1.2', 'stroke-dasharray':'3 3'}));
        tg.appendChild(g);
        y += ENV_TILE.h + ENV_TILE.gap;
      }
    }
    envLayer = tg;
  }

  // operating units: a row each below the spheres, with that unit's Suppliers and Customers coming into it
  let ouLayer = null;
  if (operatingUnits.length) {
    ouLayer = el('g');
    const cx = mw()/2 + LW, serif = "'Libre Baskerville',serif";
    const heading = el('text', {x:cx, y:ht()+OU_ROW.top-12, 'font-size':'9', fill:'#555', 'text-anchor':'middle', 'font-family':serif});
    heading.textContent = mode==='survey' ? 'Operating units — tick the ones you work with, in the left panel' : 'Operating units';
    ouLayer.appendChild(heading);
    operatingUnits.forEach((ou, i) => {
      const y = ht() + OU_ROW.top + i*(ENV_TILE.h + OU_ROW.gap), mine = mode==='survey' && surveyResponse.ouMembership.includes(ou.id);
      const bx = cx - ENV_TILE.w/2, row = el('g', {style: mine ? '' : 'opacity:0.55;'});
      row.appendChild(el('rect', {x:bx, y, width:ENV_TILE.w, height:ENV_TILE.h, rx:5, fill:'#fff', stroke:'#1a1a18', 'stroke-width':1.5}));
      const name = el('text', {x:cx, y:y+21, 'font-size':'10', 'font-weight':'700', fill:'#1a1a18', 'text-anchor':'middle', 'font-family':serif});
      name.textContent = ou.name.length > 18 ? ou.name.slice(0,17)+'…' : ou.name;
      const nameTip = el('title'); nameTip.textContent = ou.name; name.appendChild(nameTip);
      row.appendChild(name);
      envGroups(extraItems.filter(it => it.ou === ou.id)).forEach((grp, k) => {
        const it = grp[0], left = k % 2 === 0, x = left ? bx - ENV_TILE.margin - ENV_TILE.w : bx + ENV_TILE.w + ENV_TILE.margin;
        if (grp.length > 1) {   // both ways: a plain line between the tile and the unit, arrows at both ends
          const tile = envPairTile(grp, x, y, 'survey', highlightId, ou.name, mine);
          const sx = left ? x + ENV_TILE.w : x, ex = left ? bx - 1 : bx + ENV_TILE.w + 1, my = y + ENV_TILE.h/2;
          tile.appendChild(el('line', {x1:sx, y1:my, x2:ex, y2:my, stroke:'#888', 'stroke-width':'1.2'}));
          for (const [tip, dir] of [[ex, left ? 1 : -1], [sx, left ? -1 : 1]])
            tile.appendChild(el('path', {d:`M ${tip - dir*7} ${my-3.5} L ${tip} ${my} L ${tip - dir*7} ${my+3.5} Z`, fill:'#888'}));
          row.appendChild(tile);
          return;
        }
        const done = mine && itemDone(it, surveyResponse.itemAssessments?.[it.id]), hi = highlightId === it.id;
        const g = el('g', mine ? {'data-type':'item', 'data-id':it.id, style:'cursor:pointer;'} : {style:'pointer-events:none;'});
        g.appendChild(el('rect', {x, y, width:ENV_TILE.w, height:ENV_TILE.h, rx:5, fill: done ? '#e8e4d8' : '#fff', stroke: hi ? '#4a9' : '#888', 'stroke-width': hi ? 2.5 : 1}));
        const t1 = el('text', {x:x+7, y:y+14, 'font-size':'9', 'font-weight':'700', fill:'#1a1a18', 'font-family':serif}); t1.textContent = it.envType; g.appendChild(t1);
        if (done) { const ck = el('text', {x:x+ENV_TILE.w-8, y:y+21, 'font-size':'11', fill:'#4a9', 'text-anchor':'end'}); ck.textContent = '✓'; g.appendChild(ck); }
        const tt = el('title'); tt.textContent = `${it.envType} → ${ou.name}${mine ? ' — click to answer' : ''}`; g.appendChild(tt);
        const sx = left ? x + ENV_TILE.w : x, ex = left ? bx - 1 : bx + ENV_TILE.w + 1, my = y + ENV_TILE.h/2, col = hi ? '#4a9' : '#888';
        g.appendChild(el('line', {x1:sx, y1:my, x2: left ? ex-6 : ex+6, y2:my, stroke:col, 'stroke-width':'1.2'}));
        g.appendChild(el('path', {d: left ? `M ${ex-7} ${my-3.5} L ${ex} ${my} L ${ex-7} ${my+3.5} Z` : `M ${ex+7} ${my-3.5} L ${ex} ${my} L ${ex+7} ${my+3.5} Z`, fill:col}));
        row.appendChild(g);
      });
      ouLayer.appendChild(row);
    });
  }

  // Labels. Node names sit in one small foreignObject per circle, placed by SVG x/y, with plain
  // static HTML inside; edge numbers are SVG text turned by an SVG transform. Safari does not move
  // or scale HTML that is position:absolute or CSS-transformed inside a foreignObject along with
  // the drawing, so the old single full-size label layer came apart from the circles there.
  const lg = el('g');
  const labelColor = '#1a1a18';
  const idColor    = '#1a1a18';

  for (const {n,x,y} of nodes) {
    const id    = `S-${n}`;
    const title = (nodeLabels[id]||id).replace(/\\n/g,'\n');
    const div   = document.createElementNS(XNS,'div');
    div.setAttribute('xmlns',XNS);
    div.className='nodelabel';
    div.setAttribute('data-type','node');
    div.setAttribute('data-id',id);
    div.style.cssText=`width:${radius*2}px;height:${radius*2}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:'Libre Baskerville',serif;`;
    div.innerHTML=`<p style="color:${idColor};font-family:'Libre Baskerville',serif;font-size:${Math.max(6,labelFontSize-2)}px;font-weight:700;line-height:1.2;">${id}</p><p style="margin-top:2px;font-size:${labelFontSize}px;font-weight:700;color:${labelColor};line-height:1.25;white-space:pre-wrap;">${title}</p>`;
    const fo = el('foreignObject',{x:x-radius,y:y-radius,width:radius*2,height:radius*2});
    fo.appendChild(div);
    lg.appendChild(fo);
  }

  for (const {tail,head} of EDGE_LIST) {
    const ec  = edgeConstructions({tail,head},nodes);
    const {sin,cos,PI} = Math;
    const x = ec.t.x+cos(ec.t.angle)*25+cos(ec.p)*4;
    const y = ec.t.y+sin(ec.t.angle)*25+sin(ec.p)*4;
    const described = edgeDescriptions.hasOwnProperty(ec.ename) && !!edgeDescriptions[ec.ename];
    const fromFull = (nodeLabels[`S-${tail}`]||`S-${tail}`).replace(/\n/g,' ');
    const toFull   = (nodeLabels[`S-${head}`]||`S-${head}`).replace(/\n/g,' ');
    const tooltip  = `${fromFull} → ${toFull}`;

    let summary, angle, ta;
    if (ec.h.x-ec.t.x>0) { summary=`${tail}→${head}`; angle=ec.sl; ta='left'; }
    else { summary=`${head}←${tail}`; angle=ec.sl+PI; ta='right'; }
    // Same place as the old HTML label: a 36px box starting 20px back along the edge, text at its left or right end.
    const txt = el('text',{
      transform:`translate(${x} ${y}) rotate(${angle*180/PI})`,
      x: ta==='left' ? -20 : 16, y: 4,
      'text-anchor': ta==='left' ? 'start' : 'end',
      'font-size':'8', 'font-family':"'IBM Plex Sans',sans-serif",
      'font-weight': described ? 'bold' : 'normal',
      fill:'#1a1a18', class:'edgelabel',
      'data-type':'edge', 'data-id':ec.ename, style:'cursor:pointer;'
    });
    txt.textContent = summary;
    const tt = el('title'); tt.textContent = tooltip; txt.appendChild(tt);
    lg.appendChild(txt);
  }
  svg.appendChild(lg);
  // tiles go above the label layer so no label can catch their clicks
  if (envLayer) svg.appendChild(envLayer);
  if (ouLayer) svg.appendChild(ouLayer);

  const container = document.getElementById(containerId);
  container.innerHTML='';
  container.appendChild(svg);
  return svg;
}


function itemDone(it, a) {
  if(!a) return false;
  return it.scale==='free' ? !!(a.note&&a.note.trim()) : !!a.value;
}
const TOOL_CSS_VARS = "--go:          #b8d9b0; --caution:     #f0e4a0; --stop:        #e8b0a8; --unsure:      #a8c4d8; --agree:       #b8d9b0; --disagree:    #e8b0a8; --unknown:     #a8c4d8; --edge-default:#ccc; --node-default:#fff;"
const FONT_LINK = "https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@300;400;500&display=swap"
    // TOOL-DRAWING-END
    function draw (container, d, highlightId) {
      const c = (d && d.config) || {}, a = (d && d.assessments) || {}
      nodeLabels = Object.assign({}, DEFAULT_NODE_LABELS, c.nodeLabels || {})
      edgeDescriptions = c.edgeDescriptions || {}
      extraItems = c.extraItems || []
      operatingUnits = c.operatingUnits || []
      surveyResponse = { nodeAssessments: a.nodes || {}, edgeAssessments: a.edges || {}, itemAssessments: a.items || {},
                         ouMembership: (d && d.respondent && d.respondent.ous) || [] }
      if (!container.id) container.id = 'evsm-draw-' + Math.random().toString(36).slice(2)
      return buildSVG(container.id, 'survey', highlightId || null)
    }
    return { draw, EDGE_LIST, DEFAULT_NODE_LABELS, TOOL_CSS_VARS, FONT_LINK }
  })()
  const EDGE_LIST = Tool.EDGE_LIST

  const NODE_WORD = { go: 'go', caution: 'caution', stop: 'stop', unsure: 'unsure', '': 'not rated' }
  const EDGE_WORD = { agree: 'agree', disagree: 'disagree', unknown: "don't know", '': 'not rated' }
  const RANK = { stop: 1, caution: 2, go: 3 }

  const ITEM_SCALES = {
    ynd: { yes: 'Yes', no: 'No', dnc: "Didn't come up" },
    yn: { yes: 'Yes', no: 'No' },
    ynk: { yes: 'Yes', no: 'No', dk: "Don't know" },
    agree4: { 1: 'Disagree', 2: 'Somewhat disagree', 3: 'Somewhat agree', 4: 'Agree' },
    d5: { better: 'Better off', same: 'The same', worse: 'Worse off', dk: "Don't know", none: 'No one did' },
    free: {}
  }

  // ── reading an answers file ──
  function isAnswers (d) {
    return !!d && typeof d === 'object' && !!d.assessments && !!(d.config || d.respondent)
  }
  const A = d => (d && d.assessments) || {}
  const nodeStatus = (d, id) => ((A(d).nodes || {})[id] || {}).status || ''
  const edgeStatus = (d, id) => ((A(d).edges || {})[id] || {}).status || ''
  const label = (d, id) => String(((d && d.config && d.config.nodeLabels) || {})[id] || Tool.DEFAULT_NODE_LABELS[id] || id).replace(/\\n|\n/g, ' ')
  const who = d => (d && d.respondent && d.respondent.name) || (d && d.respondent && d.respondent.respondentId) || 'anonymous'
  const what = d => (d && d.surveyMeta && d.surveyMeta.enterprise) || 'e-VSM survey'
  const answeredAt = d => (d && d.meta && d.meta.exportedAt) || null

  function day (t) {
    if (!t) return 'date unknown'
    const dt = new Date(t)
    if (isNaN(dt)) return String(t)
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  function counts (d) {
    const n = { go: 0, caution: 0, stop: 0, unsure: 0, '': 0 }, e = { agree: 0, disagree: 0, unknown: 0, '': 0 }
    for (let i = 1; i <= 11; i++) n[nodeStatus(d, 'S-' + i)]++
    for (const { tail, head } of EDGE_LIST) { const s = edgeStatus(d, tail + '->' + head); e[s in e ? s : '']++ }
    const items = Object.values(A(d).items || {}).filter(a => a && (a.value || a.note)).length
    return { n, e, items }
  }

  function tally (obj, words) {
    return Object.keys(words).filter(k => obj[k]).map(k => obj[k] + ' ' + words[k]).join(', ') || 'none'
  }

  // The item's text: what the search index and a reader without the plugin see.
  function describe (item) {
    if (isGroup(item)) return describeGroup(item)
    const d = item.answers
    if (!isAnswers(d)) return 'e-VSM answers: empty. Drop an .evsmanswers.json file here.'
    const c = counts(d)
    return 'e-VSM answers: ' + what(d) + ', ' + who(d) + ', answered ' + day(answeredAt(d)) + '. ' +
      'Spheres: ' + tally(c.n, NODE_WORD) + '. Relationships: ' + tally(c.e, EDGE_WORD) + '.' +
      (c.items ? ' Other questions answered: ' + c.items + '.' : '')
  }

  // ── comparing two answers files ──
  function diff (a, b) {
    const out = { spheres: [], relationships: [], items: [] }
    for (let i = 1; i <= 11; i++) {
      const id = 'S-' + i, x = nodeStatus(a, id), y = nodeStatus(b, id)
      const ex = ((A(a).nodes || {})[id] || {}), ey = ((A(b).nodes || {})[id] || {})
      const wordsChanged = (ex.evidence || '') !== (ey.evidence || '') || (ex.suggestions || '') !== (ey.suggestions || '')
      if (x === y && !wordsChanged) continue
      let way = 'changed'
      if (x === y) way = 'words only'
      else if (RANK[x] && RANK[y]) way = RANK[y] > RANK[x] ? 'better' : 'worse'
      out.spheres.push({ id, name: label(b, id), from: x, to: y, way })
    }
    for (const { tail, head } of EDGE_LIST) {
      const id = tail + '->' + head, x = edgeStatus(a, id), y = edgeStatus(b, id)
      if (x !== y) out.relationships.push({ id, from: x, to: y })
    }
    const ia = A(a).items || {}, ib = A(b).items || {}
    const extra = (b && b.config && b.config.extraItems) || []
    for (const id of new Set([...Object.keys(ia), ...Object.keys(ib)])) {
      const x = (ia[id] || {}).value || '', y = (ib[id] || {}).value || ''
      if (x === y) continue
      const it = extra.find(e => e.id === id) || {}
      const words = ITEM_SCALES[it.scale] || {}
      out.items.push({ id, text: it.text || id, from: words[x] || x, to: words[y] || y })
    }
    return out
  }

  // Every saved version of this item, oldest first, read from the page journal.
  function versions (journal, item) {
    const list = [], seen = new Set()
    for (const act of journal || []) {
      const it = act && act.item
      if (!it || it.id !== item.id || !isAnswers(it.answers)) continue
      const key = JSON.stringify(it.answers.assessments) + '|' + answeredAt(it.answers)
      if (seen.has(key)) continue
      seen.add(key)
      list.push({ saved: act.date, answers: it.answers })
    }
    if (isAnswers(item.answers)) {
      const key = JSON.stringify(item.answers.assessments) + '|' + answeredAt(item.answers)
      if (!seen.has(key)) list.push({ saved: Date.now(), answers: item.answers })
    }
    return list
  }

  // ── keys and signatures ──
  // A person's key is made in their own browser the first time they share, and stays there (this wiki's
  // localStorage). Only its public half leaves: a did:key, written the way SODOTO writes them. Anyone can
  // check a packet with that did:key alone: no server, no account.
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  const KEY_STORE = 'rcn-evsm-identity'
  const utf8 = s => new TextEncoder().encode(s)
  const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('')
  const unhex = h => new Uint8Array((h.match(/.{2}/g) || []).map(b => parseInt(b, 16)))
  function b64url (u8) { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
  function unb64url (s) { return Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) }
  function b58 (u8) {
    let n = 0n, s = ''
    for (const b of u8) n = n * 256n + BigInt(b)
    while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n }
    for (const b of u8) { if (b) break; s = '1' + s }
    return s
  }
  function unb58 (s) {
    let n = 0n
    for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error('not a key'); n = n * 58n + BigInt(i) }
    let h = n.toString(16); if (h.length % 2) h = '0' + h
    return new Uint8Array([...new Array(s.match(/^1*/)[0].length).fill(0), ...unhex(h)])
  }
  const didFromPub = pub => 'did:key:z' + b58(new Uint8Array([0xed, 0x01, ...pub]))
  function pubFromDid (did) {
    const u = unb58(String(did).replace(/^did:key:z/, ''))
    if (u.length !== 34 || u[0] !== 0xed || u[1] !== 0x01) throw new Error('not an Ed25519 did:key')
    return u.slice(2)
  }
  function keyFromSeed (seedHex) {
    const pkcs8 = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20, ...unhex(seedHex)])
    return crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign'])
  }
  async function identityFromSeed (seedHex) {
    const jwk = await crypto.subtle.exportKey('jwk', await keyFromSeed(seedHex))
    return { did: didFromPub(unb64url(jwk.x)), seedHex }
  }
  async function myIdentity (make) {
    try { const id = JSON.parse(localStorage.getItem(KEY_STORE) || 'null'); if (id && id.did && id.seedHex) return id } catch (e) {}
    if (!make) return null
    const id = await identityFromSeed(hex(crypto.getRandomValues(new Uint8Array(32))))
    localStorage.setItem(KEY_STORE, JSON.stringify(id))
    return id
  }
  // The same packet always gives the same text to sign: keys sorted, no spaces.
  function canon (v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
    return JSON.stringify(v)
  }
  async function signPacket (body, id) {
    const p = JSON.parse(JSON.stringify(Object.assign({}, body, { from: id.did })))
    delete p.sig
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, await keyFromSeed(id.seedHex), utf8(canon(p)))
    p.sig = b64url(new Uint8Array(sig))
    return p
  }
  // True only if the packet is exactly what the holder of its did:key signed.
  async function checkPacket (p) {
    try {
      const body = Object.assign({}, p); delete body.sig
      const key = await crypto.subtle.importKey('raw', pubFromDid(p.from), { name: 'Ed25519' }, false, ['verify'])
      return await crypto.subtle.verify({ name: 'Ed25519' }, key, unb64url(p.sig), utf8(canon(body)))
    } catch (e) { return false }
  }

  // ── share packets: what goes from a person to a group, and from a group up a level ──
  // File: name.evsmshare.json. kind 'answers' = one person's answers, only the parts they ticked.
  // kind 'totals' = a group's counts per sphere and relationship, no words, no names.
  const isPacket = d => !!d && !!d.rcn && d.rcn.tool === 'evsmshare' && (d.kind === 'answers' || d.kind === 'totals') && !!d.from && !!d.sig
  const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const shortKey = did => 'key …' + String(did || '').slice(-6)
  const GROUP_MIN = 5   // a group's drawing and totals stay hidden until this many people have sent answers
  const NODE_KEYS = ['go', 'caution', 'stop', 'unsure'], EDGE_KEYS = ['agree', 'disagree', 'unknown']

  function shareBody (answers, to, opts) {
    const d = JSON.parse(JSON.stringify(answers)), a = d.assessments || {}
    const keep = (o, fields) => { const r = {}; for (const f of fields) if (o && o[f]) r[f] = o[f]; return r }
    const pick = (o, fields) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, keep(v, fields)]).filter(([, v]) => Object.keys(v).length))
    const f = opts.words ? ['status', 'evidence', 'suggestions'] : ['status']
    d.assessments = { nodes: pick(a.nodes, f), edges: pick(a.edges, f), items: opts.items ? pick(a.items, opts.words ? ['value', 'note'] : ['value']) : {} }
    const r = d.respondent || {}
    d.respondent = {}
    if (opts.name && r.name) d.respondent.name = r.name
    if (opts.worlds) { if (r.worlds) d.respondent.worlds = r.worlds; if (r.ous) d.respondent.ous = r.ous }
    d.surveyMeta = keep(d.surveyMeta, ['enterprise', 'focalPoint', 'timeFrame', 'surveyId', 'date'])
    d.meta = keep(d.meta, ['exportedAt', 'tool'])
    return {
      rcn: { tool: 'evsmshare', format: 1 }, kind: 'answers', to: String(to).trim(), made: new Date().toISOString(),
      shared: { spheres: true, relationships: true, words: !!opts.words, items: !!opts.items, name: !!opts.name, worlds: !!opts.worlds },
      answers: d
    }
  }
  function sharedWords (s) {
    s = s || {}
    return ['spheres', 'relationships'].concat(s.items ? ['other questions'] : [], s.words ? ['what was written'] : [],
      s.name ? ['name'] : [], s.worlds ? ['worlds and units'] : []).join(', ')
  }

  // ── a group's item: the packets people sent, counted ──
  // Item: { type:'evsm', id, text, group: { name, min, packets:[...], sent:[...] } }
  const isGroup = item => !!(item && item.group && typeof item.group === 'object')
  const groupMin = g => Math.max(3, +(g && g.min) || GROUP_MIN)

  function groupTotals (g) {
    const t = { people: 0, raw: 0, groups: 0, inGroups: 0, nodes: {}, edges: {}, surveys: new Set(), config: null }
    for (let i = 1; i <= 11; i++) t.nodes['S-' + i] = { go: 0, caution: 0, stop: 0, unsure: 0, total: 0 }
    for (const { tail, head } of EDGE_LIST) t.edges[tail + '->' + head] = { agree: 0, disagree: 0, unknown: 0, total: 0 }
    for (const p of (g && g.packets) || []) {
      if (p.kind === 'answers' && isAnswers(p.answers)) {
        t.raw++; t.people++; t.surveys.add(what(p.answers))
        if (!t.config) t.config = p.answers.config
        for (const id in t.nodes) { const s = nodeStatus(p.answers, id); if (NODE_KEYS.includes(s)) { t.nodes[id][s]++; t.nodes[id].total++ } }
        for (const id in t.edges) { const s = edgeStatus(p.answers, id); if (EDGE_KEYS.includes(s)) { t.edges[id][s]++; t.edges[id].total++ } }
      } else if (p.kind === 'totals') {
        const n = Math.max(0, +p.people || 0)
        t.groups++; t.people += n; t.inGroups += n
        if (p.survey) t.surveys.add(p.survey)
        if (!t.config && p.config) t.config = p.config
        for (const id in t.nodes) for (const k of NODE_KEYS) { const v = Math.max(0, +((p.nodes || {})[id] || {})[k] || 0); t.nodes[id][k] += v; t.nodes[id].total += v }
        for (const id in t.edges) for (const k of EDGE_KEYS) { const v = Math.max(0, +((p.edges || {})[id] || {})[k] || 0); t.edges[id][k] += v; t.edges[id].total += v }
      }
    }
    return t
  }

  // What a group sends up a level: counts only, and only from a group big enough that no one can be picked out.
  function totalsBody (g, to) {
    const t = groupTotals(g)
    if (t.people < groupMin(g)) throw new Error(`This group has answers from ${t.people} ${t.people === 1 ? 'person' : 'people'}. It needs ${groupMin(g)} before it can send totals, so no one can be picked out.`)
    const strip = o => Object.fromEntries(Object.entries(o).map(([k, v]) => { const c = Object.assign({}, v); delete c.total; return [k, c] }))
    return {
      rcn: { tool: 'evsmshare', format: 1 }, kind: 'totals', to: String(to).trim(), made: new Date().toISOString(),
      group: g.name, people: t.people, survey: [...t.surveys].join(' + '),
      config: t.config ? { nodeLabels: t.config.nodeLabels || {} } : {},
      nodes: strip(t.nodes), edges: strip(t.edges)
    }
  }

  // Put a checked packet in the group. The newest packet from each key wins. Returns words for the reader.
  function addPacket (g, p) {
    if (!isPacket(p)) return { err: 'That file is not an e-VSM share packet.' }
    if (norm(p.to) !== norm(g.name)) return { err: `That file was made for "${p.to}", not for "${g.name}". The sender can make one for this group: the name has to match.` }
    if (p.kind === 'totals' && norm(p.group) === norm(g.name)) return { err: 'Those are this group\'s own totals. They can go to a bigger group, not back into this one.' }
    const list = g.packets || (g.packets = [])
    const i = list.findIndex(q => q.from === p.from)
    if (i >= 0) {
      if (String(list[i].made) >= String(p.made)) return { err: 'This group already has the same or newer answers from that sender.' }
      list[i] = p
      return { ok: 'replaced' }
    }
    list.push(p)
    return { ok: 'added' }
  }

  function describeGroup (item) {
    const g = item.group, t = groupTotals(g), min = groupMin(g)
    let s = 'e-VSM group: ' + (g.name || 'unnamed') + '. ' + peopleLine(t) + ' '
    if (t.people < min) return s + `The answers show once ${min} people have sent them.`
    const most = Object.entries(t.nodes).map(([id, c]) => {
      if (!c.total) return null
      const k = NODE_KEYS.reduce((a, b) => (c[b] > c[a] ? b : a), 'go')
      return id + ' ' + k + ' ' + c[k] + ' of ' + c.total
    }).filter(Boolean)
    return s + 'Most common answer per sphere: ' + most.join('; ') + '.'
  }
  function peopleLine (t) {
    const p = n => n + (n === 1 ? ' person' : ' people')
    if (!t.raw && !t.groups) return 'No one has sent answers yet.'
    return (t.raw ? p(t.raw) + (t.raw === 1 ? ' has' : ' have') + ' sent answers' : '') +
      (t.raw && t.groups ? ', and ' : '') +
      (t.groups ? t.groups + (t.groups === 1 ? ' smaller group' : ' smaller groups') + ' sent totals for ' + p(t.inGroups) : '') +
      (t.raw && t.groups ? ': ' + p(t.people) + ' in all.' : '.')
  }

  // Every saved state of a group item, oldest first, read from the page journal.
  function groupVersions (journal, item) {
    const list = [], seen = new Set()
    const add = (g, saved) => {
      const key = ((g && g.packets) || []).map(p => p.sig).join('|')
      if (seen.has(key)) return
      seen.add(key); list.push({ saved, group: g })
    }
    for (const act of journal || []) { const it = act && act.item; if (it && it.id === item.id && isGroup(it)) add(it.group, act.date) }
    add(item.group, Date.now())
    return list
  }

  // ── drawing ──
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  // The tool's colours, said in words, since a page reader has no Survey Tool menus beside the drawing.
  const KEY = '<div class="evsm-key">Spheres: green = go · yellow = caution · red = stop · blue = unsure · white = not rated. Arrows: green = agree · red = disagree · blue = don\'t know · grey = not rated. Click a sphere, arrow number or tile to read what was said.</div>'

  // Draw into $draw; ring the spheres in moved (a Set of ids) when comparing.
  function paint ($draw, d, moved) {
    const box = $draw[0]
    box.innerHTML = ''
    const svg = Tool.draw(box, d)
    svg.removeAttribute('style')
    svg.setAttribute('class', 'evsm-svg')
    ring(svg, moved)
    return svg
  }
  function ring (svg, moved) {
    if (!moved || !moved.size) return
    for (const c of svg.querySelectorAll('circle[data-type="node"]')) {
      if (!moved.has(c.getAttribute('data-id'))) continue
      const r = c.cloneNode(false)
      r.setAttribute('r', +c.getAttribute('r') + 6)
      r.setAttribute('fill', 'none')
      r.setAttribute('style', 'stroke:#1a1a18;stroke-width:2px;stroke-dasharray:5 3;pointer-events:none;')
      c.parentNode.appendChild(r)
    }
  }

  // A group's drawing: the Survey Tool's layout, each sphere filled in bands the way the e-VSM Aggregator
  // fills them (bottom to top: unsure, go, caution, stop, each as tall as its share), each arrow
  // coloured by what most people said about it.
  const AGG_NODE = { stop: '#c04030', caution: '#d4a020', go: '#4a9a5a', unsure: '#5588bb' }
  const AGG_EDGE = { disagree: '#c04030', agree: '#4a9a5a', none: '#aaa8a0' }
  const NS = 'http://www.w3.org/2000/svg'
  function edgeColour (c) {
    const n = c ? c.agree + c.disagree : 0
    if (!n) return AGG_EDGE.none
    return c.agree / n >= 0.5 ? AGG_EDGE.agree : c.disagree / n >= 0.5 ? AGG_EDGE.disagree : AGG_EDGE.none
  }
  function paintGroup ($draw, t, moved) {
    const box = $draw[0]
    box.innerHTML = ''
    const cfg = Object.assign({}, t.config || {}, { extraItems: [], operatingUnits: [] })
    const svg = Tool.draw(box, { config: cfg, assessments: {} })
    svg.removeAttribute('style')
    svg.setAttribute('class', 'evsm-svg')
    const mk = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e }
    let defs = svg.querySelector('defs')
    if (!defs) { defs = mk('defs', {}); svg.insertBefore(defs, svg.firstChild) }
    const uid = Math.random().toString(36).slice(2, 8)
    for (const c of svg.querySelectorAll('circle[data-type="node"]')) {
      const id = c.getAttribute('data-id'), cnt = t.nodes[id], r = +c.getAttribute('r')
      const m = /translate\(\s*([-\d.]+)[\s,]+([-\d.]+)/.exec(c.getAttribute('transform') || '')
      const x = m ? +m[1] : 0, y = m ? +m[2] : 0
      const cp = mk('clipPath', { id: 'evsm-clip-' + uid + '-' + id })
      cp.appendChild(mk('circle', { r, cx: x, cy: y }))
      defs.appendChild(cp)
      const g = mk('g', { 'clip-path': 'url(#' + cp.id + ')', 'data-type': 'node', 'data-id': id, style: 'cursor:pointer' })
      if (cnt && cnt.total) {
        let top = y + r
        for (const k of ['unsure', 'go', 'caution', 'stop']) {
          if (!cnt[k]) continue
          const h = cnt[k] / cnt.total * 2 * r
          top -= h
          g.appendChild(mk('rect', { x: x - r, y: top, width: 2 * r, height: h, fill: AGG_NODE[k] }))
        }
      } else g.appendChild(mk('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, fill: '#fff' }))
      c.parentNode.insertBefore(g, c)
      c.setAttribute('fill', 'none')
      c.style.pointerEvents = 'none'
    }
    for (const g of svg.querySelectorAll('g[data-type="edge"]')) {
      const col = edgeColour(t.edges[g.getAttribute('data-id')])
      g.setAttribute('stroke', col)
      const ag = g.querySelector('g'); if (ag) ag.setAttribute('fill', col)
    }
    // the sphere names sit on the bands: give them a light halo so they stay readable
    svg.querySelectorAll('foreignObject').forEach(f => { f.style.textShadow = '0 0 3px #fff, 0 0 3px #fff'; f.style.pointerEvents = 'none' })
    ring(svg, moved)
    return svg
  }

  // ── emit and bind ──
  function css () {
    if (document.getElementById('evsm-plugin-css')) return
    if (!document.getElementById('evsm-plugin-fonts')) {   // the tool's own fonts
      const l = document.createElement('link'); l.id = 'evsm-plugin-fonts'; l.rel = 'stylesheet'; l.href = Tool.FONT_LINK
      document.head.appendChild(l)
    }
    const s = document.createElement('style')
    s.id = 'evsm-plugin-css'
    s.textContent = `
      .evsm-box { font-family: system-ui, sans-serif; font-size: 13px; }
      .evsm-head { font-weight: 600; margin-bottom: 2px; }
      .evsm-sub, .evsm-key, .evsm-msg { color: #555; font-size: 11.5px; }
      .evsm-edit { color: #888; font-size: 11px; text-align: center; padding: 6px 0 2px; cursor: pointer; user-select: none; }
      .evsm-msg { margin-top: 4px; }
      .evsm-draw { ${Tool.TOOL_CSS_VARS} background: #fff; }
      .evsm-draw p { margin: 0; }
      .evsm-svg { width: 100%; height: auto; display: block; margin: 6px 0; overflow: visible; }
      .evsm-bar { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
      .evsm-box button { font-size: 12px; padding: 3px 8px; border: 1px solid #999; border-radius: 4px; background: #f8f8f4; color: #1a1a18; cursor: pointer; text-decoration: none; }
      .evsm-empty { border: 2px dashed #bbb; border-radius: 6px; padding: 14px; text-align: center; color: #555; }
      .evsm-said, .evsm-compare, .evsm-panel, .evsm-who { background: #f6f4ee; border-radius: 6px; padding: 8px 10px; margin: 6px 0; }
      .evsm-panel label { display: block; margin: 3px 0; }
      .evsm-panel input[type=text] { width: 100%; box-sizing: border-box; font-size: 12.5px; padding: 3px 5px; }
      .evsm-key-id { font-family: 'IBM Plex Mono', monospace; font-size: 10.5px; word-break: break-all; color: #555; }
      .evsm-compare select { font-size: 12px; max-width: 100%; }
      .evsm-compare h4 { margin: 8px 0 2px; font-size: 12.5px; }
      .evsm-compare ul, .evsm-who ul, .evsm-shared ul { margin: 0; padding-left: 18px; }
      .evsm-who li { margin: 3px 0; }
      .evsm-who button { font-size: 11px; padding: 1px 6px; margin-left: 4px; }
      .evsm-ok { color: #2a6b2a; font-weight: 600; } .evsm-bad { color: #a0281c; font-weight: 600; }
      .evsm-better { color: #2a6b2a; font-weight: 600; } .evsm-worse { color: #a0281c; font-weight: 600; }
      .evsm-wait { border: 2px dashed #bbb; border-radius: 6px; padding: 18px 12px; margin: 6px 0; text-align: center; color: #555; }
      .evsm-shared { color: #555; font-size: 11.5px; margin: 4px 0; }
    `
    document.head.appendChild(s)
  }

  function canEdit ($item) {
    if (!window.isOwner) return false
    const $p = $item.parents('.page:first')
    return !$p.hasClass('remote') && !$p.hasClass('ghost')
  }

  const FILE_INPUT = '<input type="file" class="evsm-file" accept=".json,application/json" multiple style="display:none"><div class="evsm-msg"></div>'
  // The usual strip under the item: double-click it for FedWiki's text editor, where emptying the
  // text removes the item and ⌘I (Ctrl-I) opens the About e-VSM Plugin page.
  const EDIT_STRIP = '<div class="evsm-edit" title="Double-click to edit this item">double-click here to edit or remove · ⌘I in the editor for help</div>'

  function emit ($item, item) {
    css()
    if (isGroup(item)) return emitGroup($item, item)
    const d = item.answers
    if (!isAnswers(d)) {
      $item.html(`<div class="evsm-box"><div class="evsm-empty">
        <b>e-VSM answers</b><br>
        <button class="evsm-pop">Pop out the Survey Tool</button> to answer the survey, then press → Save to wiki item there.<br>
        <span class="evsm-sub">Or drop a saved answers file here (it ends in .evsmanswers.json), or <a href="#" class="evsm-choose">choose one</a>.</span>
        <div class="evsm-sub" style="margin-top:8px">Keeping answers for a group? <a href="#" class="evsm-start">Make this a group's item</a>, then drop on it the files people send.</div>
        <div class="evsm-panel evsm-start-panel" style="display:none;text-align:left">
          <label>The group's name, as people will type it when they share:<input type="text" class="evsm-gname" placeholder="for example: Holy Trinity Church"></label>
          <button class="evsm-start-go">Make the group's item</button>
        </div>
        </div>${FILE_INPUT}</div>${EDIT_STRIP}`)
      return
    }
    const c = counts(d)
    const shared = (item.shared || []).map(s => `<li>${esc(s.to)}: ${esc(day(s.made))} (${esc(sharedWords(s.what))})</li>`).join('')
    $item.html(`<div class="evsm-box">
      <div class="evsm-head">${esc(what(d))}: ${esc(who(d))}</div>
      <div class="evsm-sub">Answered ${esc(day(answeredAt(d)))}${d.surveyMeta && d.surveyMeta.timeFrame ? ' · ' + esc(d.surveyMeta.timeFrame) : ''}.
        Spheres: ${esc(tally(c.n, NODE_WORD))}. Relationships: ${esc(tally(c.e, EDGE_WORD))}.${c.items ? ' Other questions answered: ' + c.items + '.' : ''}</div>
      <div class="evsm-draw"></div>
      ${KEY}
      <div class="evsm-said" style="display:none"></div>
      ${shared ? `<div class="evsm-shared">Shared from this item:<ul>${shared}</ul></div>` : ''}
      <div class="evsm-bar">
        <button class="evsm-pop">Pop out ↗</button>
        <button class="evsm-cmp">Compare two dates</button>
        <button class="evsm-dl">Download answers</button>
        <button class="evsm-share owner-only" style="display:none">Share with a group…</button>
        <button class="evsm-newer owner-only" style="display:none">Save a newer file…</button>
      </div>
      <div class="evsm-compare" style="display:none"></div>
      <div class="evsm-panel evsm-share-panel" style="display:none">
        <b>Share these answers with a group</b>
        <label>The group's name, exactly as the group gave it to you:<input type="text" class="evsm-to" placeholder="for example: Holy Trinity Church"></label>
        <div class="evsm-sub">Your answers to the spheres and relationships are always sent. Tick anything else you want the group to have:</div>
        <label><input type="checkbox" class="evsm-o-items" checked> my answers to the other questions</label>
        <label><input type="checkbox" class="evsm-o-words"> what I wrote (my own words)</label>
        <label><input type="checkbox" class="evsm-o-name"> my name</label>
        <label><input type="checkbox" class="evsm-o-worlds"> which worlds and units I belong to</label>
        <button class="evsm-share-go">Make the signed file</button>
        <div class="evsm-sub" style="margin-top:6px">The file is signed with a key kept in this browser, so the group can tell it is really from you and nothing in it was changed. Send it to the group's steward any way you like: email, a USB stick, by hand. This item keeps a note of what you sent and to whom.</div>
        <div class="evsm-key-id"></div>
      </div>
      ${FILE_INPUT}</div>${EDIT_STRIP}`)
  }

  function emitGroup ($item, item) {
    const g = item.group, t = groupTotals(g), min = groupMin(g), surveys = [...t.surveys]
    const show = t.people >= min
    $item.data('totals', t)
    const sent = (g.sent || []).map(s => `<li>${esc(s.to)}: ${esc(day(s.made))}, totals for ${s.people} people</li>`).join('')
    $item.html(`<div class="evsm-box">
      <div class="evsm-head">Group: ${esc(g.name || 'unnamed')}</div>
      <div class="evsm-sub">${esc(peopleLine(t))}${surveys.length > 1 ? ' These answers come from ' + surveys.length + ' different surveys (' + esc(surveys.join('; ')) + '). The eleven spheres are the same in each, but the questions may be worded differently.' : ''}</div>
      ${show
        ? `<div class="evsm-draw"></div>
           <div class="evsm-key">Each sphere is filled in bands, as tall as each answer's share: green = go · yellow = caution · red = stop · blue = unsure. Arrows: green = most agree · red = most disagree · grey = split or not rated. Click a sphere or an arrow's number for the counts.</div>`
        : `<div class="evsm-wait">The drawing shows once ${min} people have sent answers, so that no one can be picked out.<br>${t.people} so far.</div>`}
      <div class="evsm-said" style="display:none"></div>
      ${sent ? `<div class="evsm-shared">Totals sent from this item:<ul>${sent}</ul></div>` : ''}
      <div class="evsm-bar">
        ${t.raw ? '<button class="evsm-agg owner-only" style="display:none">Pop out ↗</button>' : ''}
        <button class="evsm-gcmp">Compare two dates</button>
        <button class="evsm-whobtn">Who sent answers</button>
        <button class="evsm-add owner-only" style="display:none">Add files people sent…</button>
        <button class="evsm-up owner-only" style="display:none">Send totals up…</button>
      </div>
      <div class="evsm-compare" style="display:none"></div>
      <div class="evsm-who" style="display:none"></div>
      <div class="evsm-panel evsm-up-panel" style="display:none">
        <b>Send this group's totals to a bigger group</b>
        <label>The bigger group's name, exactly as it gave it to you:<input type="text" class="evsm-to" placeholder="for example: Whatcom County"></label>
        <div class="evsm-sub">Only the counts go: how many people said go, caution, stop or unsure for each sphere, and agree, disagree or don't know for each relationship. No names, no words, no single person's answers.</div>
        <button class="evsm-up-go">Make the signed totals file</button>
        <div class="evsm-key-id"></div>
      </div>
      <div class="evsm-sub owner-only" style="display:none;margin-top:4px">Keep this page on a sign-in site: the answers people sent are stored in it, and in its journal. To show the group's results to everyone, send the totals to an item on a public page.</div>
      ${FILE_INPUT}</div>${EDIT_STRIP}`)
  }

  function save ($item, item) {
    item.text = describe(item)
    wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
    emit($item, item); bind($item, item)
  }

  function download (obj, name) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
    a.download = name
    a.click()
  }
  const slugOf = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group'

  function readFile (f) {
    return new Promise(resolve => {
      const rd = new FileReader()
      rd.onload = () => { try { resolve(JSON.parse(String(rd.result))) } catch (e) { resolve(null) } }
      rd.onerror = () => resolve(null)
      rd.readAsText(f)
    })
  }

  // Files dropped or chosen: answers files into a person's item; share packets into a group's item.
  async function takeFiles ($item, item, files) {
    const msg = m => $item.find('.evsm-msg').text(m)
    if (!canEdit($item)) { msg('Only the owner of this site can save here.'); return }
    const said = []
    let changed = false
    for (const f of files) {
      const d = await readFile(f)
      if (isPacket(d)) {
        if (isAnswers(item.answers)) { said.push(f.name + ': this is a file someone shared with a group. Drop it on the group\'s item, not on a person\'s answers.'); continue }
        if (!(await checkPacket(d))) { said.push(f.name + ': the signature does not match. The file was changed after it was signed, or it is damaged. Not added.'); continue }
        if (!isGroup(item)) item.group = { name: d.to, min: GROUP_MIN, packets: [] }
        const r = addPacket(item.group, d)
        if (r.err) said.push(f.name + ': ' + r.err)
        else { changed = true; said.push(f.name + ': signature checked, ' + (r.ok === 'replaced' ? 'replaced the older one from the same sender.' : 'added.')) }
        continue
      }
      if (isGroup(item)) { said.push(f.name + ': not a shared file. People make these with Share with a group… on their own answers.'); continue }
      if (!isAnswers(d)) { said.push(f.name + ': not an e-VSM answers file. Save answers from the Survey Tool and drop that file.'); continue }
      const other = isAnswers(item.answers) && what(item.answers) !== what(d) ? what(item.answers) : null
      item.answers = d; item.fileName = f.name; changed = true
      said.push('Saved ' + f.name + '. The earlier answers stay in this page\'s journal.' +
        (other ? ' Note: the earlier answers were for a different survey, "' + other + '", so comparing the two may not mean much.' : ''))
    }
    if (changed) save($item, item)
    $item.find('.evsm-msg').html(said.map(esc).join('<br>'))
  }

  function pageJournal ($item) {
    const $p = $item.parents('.page:first')
    try {
      const po = wiki.lineup.atKey($p.data('key'))
      if (po && po.getRawPage) return Promise.resolve(po.getRawPage().journal || [])
    } catch (e) {}
    const slug = ($p.attr('id') || '').split('_rev')[0]
    return fetch('/' + slug + '.json').then(r => r.json()).then(p => p.journal || []).catch(() => [])
  }

  // What was said about a sphere, a relationship or an extra question, in the answers now drawn.
  function showSaid ($item, item, type, id) {
    if (isGroup(item)) return showCounts($item, type, id)
    const d = $item.data('shown') || item.answers, $s = $item.find('.evsm-said')
    let head, a
    if (type === 'node') { a = (A(d).nodes || {})[id] || {}; head = id + ' ' + label(d, id) + ': ' + NODE_WORD[a.status || ''] }
    else if (type === 'edge') {
      const [t, h] = String(id).split('->'); a = (A(d).edges || {})[id] || {}
      head = label(d, 'S-' + t) + ' → ' + label(d, 'S-' + h) + ': ' + (EDGE_WORD[a.status || ''] || a.status)
    } else {
      const it = ((d.config && d.config.extraItems) || []).find(e => e.id === id) || {}; a = (A(d).items || {})[id] || {}
      head = String(it.text || id).replace(/[*_]/g, '') + ': ' + (((ITEM_SCALES[it.scale] || {})[a.value]) || a.value || 'not answered')
      a = { evidence: a.note }
    }
    $s.html(`<b>${esc(head)}</b>` +
      (a.evidence ? `<div><i>What I see:</i> ${esc(a.evidence)}</div>` : '') +
      (a.suggestions ? `<div><i>What would help:</i> ${esc(a.suggestions)}</div>` : '') +
      (!a.evidence && !a.suggestions ? '<div class="evsm-sub">Nothing written about this.</div>' : '')).show()
  }

  // A group's counts for one sphere or relationship. Words stay out of the page; Pop out reads them.
  function showCounts ($item, type, id) {
    const t = $item.data('totals'), $s = $item.find('.evsm-said')
    if (!t) return
    const lab = i => String(((t.config && t.config.nodeLabels) || {})[i] || Tool.DEFAULT_NODE_LABELS[i] || i).replace(/\\n|\n/g, ' ')
    let head, c, words
    if (type === 'node') { c = t.nodes[id]; head = id + ' ' + lab(id); words = NODE_WORD; if (!c) return }
    else if (type === 'edge') { const [a, b] = String(id).split('->'); c = t.edges[id]; head = lab('S-' + a) + ' → ' + lab('S-' + b); words = EDGE_WORD; if (!c) return }
    else return
    const parts = Object.keys(words).filter(k => k && c[k]).map(k => c[k] + ' ' + words[k])
    const left = t.people - c.total
    $s.html(`<b>${esc(head)}</b><div>${c.total ? esc(parts.join(' · ')) + ', of ' + c.total + ' who rated it' : 'No one rated this.'}` +
      (left > 0 ? `; ${left} did not rate it` : '') + '.</div>' +
      '<div class="evsm-sub">What people wrote is not shown on the page. The steward can read it with Pop out ↗.</div>').show()
  }

  function showCompare ($item, item) {
    const $c = $item.find('.evsm-compare')
    if ($c.is(':visible')) { $c.hide(); $item.data('shown', null); paint($item.find('.evsm-draw'), item.answers); return }
    pageJournal($item).then(journal => {
      const vs = versions(journal, item)
      if (vs.length < 2) {
        $c.html('Only one set of answers has been saved in this item so far. Save newer answers later and they can be compared with these.').show()
        return
      }
      const opt = (v, i, sel) => `<option value="${i}"${sel ? ' selected' : ''}>answered ${esc(day(answeredAt(v.answers)))} (saved ${esc(day(v.saved))})</option>`
      $c.html(`<div>From <select class="evsm-a">${vs.map((v, i) => opt(v, i, i === vs.length - 2)).join('')}</select></div>
        <div>to <select class="evsm-b">${vs.map((v, i) => opt(v, i, i === vs.length - 1)).join('')}</select></div>
        <div class="evsm-moves"></div>`).show()
      const run = () => {
        const a = vs[+$c.find('.evsm-a').val()].answers, b = vs[+$c.find('.evsm-b').val()].answers
        const m = diff(a, b)
        const moved = new Set(m.spheres.map(s => s.id))
        $item.data('shown', b); paint($item.find('.evsm-draw'), b, moved)
        const sp = m.spheres.map(s => `<li>${esc(s.id + ' ' + s.name)}: ${esc(NODE_WORD[s.from])} → ${esc(NODE_WORD[s.to])}` +
          (s.way === 'better' ? ' <span class="evsm-better">better</span>' : s.way === 'worse' ? ' <span class="evsm-worse">worse</span>' : s.way === 'words only' ? ' (the words changed)' : '') + '</li>').join('')
        const rl = m.relationships.map(r => { const [t, h] = r.id.split('->'); return `<li>${esc(label(b, 'S-' + t))} → ${esc(label(b, 'S-' + h))}: ${esc(EDGE_WORD[r.from])} → ${esc(EDGE_WORD[r.to])}</li>` }).join('')
        const it = m.items.map(r => `<li>${esc(String(r.text).replace(/[*_]/g, ''))}: ${esc(r.from || 'not answered')} → ${esc(r.to || 'not answered')}</li>`).join('')
        $c.find('.evsm-moves').html(
          (!sp && !rl && !it ? '<p>Nothing moved between these two dates.</p>' : '') +
          (sp ? `<h4>Spheres (ringed in the drawing)</h4><ul>${sp}</ul>` : '') +
          (rl ? `<h4>Relationships</h4><ul>${rl}</ul>` : '') +
          (it ? `<h4>Other questions</h4><ul>${it}</ul>` : '') +
          '<p class="evsm-sub">The drawing now shows the later date. Click Compare two dates again to go back.</p>')
      }
      $c.find('select').on('change', run)
      run()
    })
  }

  // A group's two dates: how the counts moved, sphere by sphere. Only dates when the group was big enough.
  function groupDiff (ta, tb) {
    const out = []
    const line = c => NODE_KEYS.filter(k => c[k]).map(k => c[k] + ' ' + k).join(' · ') || 'not rated'
    for (let i = 1; i <= 11; i++) {
      const id = 'S-' + i, a = ta.nodes[id], b = tb.nodes[id]
      if (NODE_KEYS.every(k => a[k] === b[k])) continue
      const share = (c, k) => c.total ? c[k] / c.total : 0
      const shift = (share(b, 'go') - share(b, 'stop')) - (share(a, 'go') - share(a, 'stop'))
      out.push({ id, from: line(a) + ' of ' + a.total, to: line(b) + ' of ' + b.total, way: shift > 0.1 ? 'better' : shift < -0.1 ? 'worse' : '' })
    }
    return out
  }
  function showGroupCompare ($item, item) {
    const $c = $item.find('.evsm-compare'), min = groupMin(item.group)
    if ($c.is(':visible')) { $c.hide(); if ($item.find('.evsm-draw').length) paintGroup($item.find('.evsm-draw'), $item.data('totals')); return }
    pageJournal($item).then(journal => {
      const vs = groupVersions(journal, item).map(v => Object.assign(v, { t: groupTotals(v.group) })).filter(v => v.t.people >= min)
      if (vs.length < 2) { $c.html(`There are not yet two dates when this group had answers from ${min} or more people. Compare works from then on.`).show(); return }
      const upTo = g => (g.packets || []).reduce((m, p) => (String(p.made) > m ? String(p.made) : m), '')
      const opt = (v, i, sel) => `<option value="${i}"${sel ? ' selected' : ''}>files sent up to ${esc(day(upTo(v.group)))}: ${v.t.people} people</option>`
      $c.html(`<div>From <select class="evsm-a">${vs.map((v, i) => opt(v, i, i === vs.length - 2)).join('')}</select></div>
        <div>to <select class="evsm-b">${vs.map((v, i) => opt(v, i, i === vs.length - 1)).join('')}</select></div>
        <div class="evsm-moves"></div>`).show()
      const run = () => {
        const a = vs[+$c.find('.evsm-a').val()].t, b = vs[+$c.find('.evsm-b').val()].t
        const m = groupDiff(a, b)
        $item.data('totals', b)
        paintGroup($item.find('.evsm-draw'), b, new Set(m.map(s => s.id)))
        const lab = i => String(((b.config && b.config.nodeLabels) || {})[i] || Tool.DEFAULT_NODE_LABELS[i] || i).replace(/\\n|\n/g, ' ')
        $c.find('.evsm-moves').html(m.length
          ? '<h4>Spheres (ringed in the drawing)</h4><ul>' + m.map(s => `<li>${esc(s.id + ' ' + lab(s.id))}: ${esc(s.from)} → ${esc(s.to)}` +
            (s.way ? ` <span class="evsm-${s.way}">${s.way}</span>` : '') + '</li>').join('') + '</ul>' +
            '<p class="evsm-sub">Better or worse means the share saying go, less the share saying stop, moved by more than a tenth. The drawing now shows the later date. Click Compare two dates again to go back.</p>'
          : '<p>No sphere\'s counts changed between these two dates.</p>')
      }
      $c.find('select').on('change', run)
      run()
    })
  }

  // Who sent what, each signature checked again in this browser.
  function showWho ($item, item) {
    const $w = $item.find('.evsm-who')
    if ($w.is(':visible')) { $w.hide(); return }
    const ps = item.group.packets || [], own = canEdit($item)
    if (!ps.length) { $w.html('No files yet. People make one with Share with a group… on their own e-VSM answers, and send it to you. Drop it on this item.').show(); return }
    $w.html('<ul>' + ps.map((p, i) => {
      const name = p.kind === 'totals' ? 'Group: ' + (p.group || 'unnamed') + ', totals for ' + p.people + ' people'
        : ((p.answers && p.answers.respondent && p.answers.respondent.name) || 'Someone') + ' (' + shortKey(p.from) + ')'
      const sent = p.kind === 'totals' ? '' : ': ' + sharedWords(p.shared) + ', answered ' + day(answeredAt(p.answers))
      return `<li><span class="evsm-check" data-i="${i}">checking…</span> ${esc(name)}${esc(sent)}, sent ${esc(day(p.made))}` +
        (own ? ` <button class="evsm-remove" data-i="${i}">Remove</button>` : '') + '</li>'
    }).join('') + '</ul><div class="evsm-sub">✓ means the file is exactly what the holder of that key signed.</div>').show()
    ps.forEach((p, i) => checkPacket(p).then(ok => $w.find(`.evsm-check[data-i="${i}"]`)
      .attr('class', ok ? 'evsm-check evsm-ok' : 'evsm-check evsm-bad').text(ok ? '✓' : '✗ signature does not match')))
  }

  async function makeShare ($item, item) {
    const $p = $item.find('.evsm-share-panel'), to = $p.find('.evsm-to').val().trim(), msg = m => $item.find('.evsm-msg').text(m)
    if (!to) { msg('Type the group\'s name first.'); return }
    const opts = { items: $p.find('.evsm-o-items').prop('checked'), words: $p.find('.evsm-o-words').prop('checked'),
                   name: $p.find('.evsm-o-name').prop('checked'), worlds: $p.find('.evsm-o-worlds').prop('checked') }
    const id = await myIdentity(true)
    const p = await signPacket(shareBody(item.answers, to, opts), id)
    download(p, slugOf(to) + '-' + p.made.slice(0, 10) + '.evsmshare.json')
    item.shared = (item.shared || []).concat([{ to, made: p.made, from: id.did, what: p.shared }])
    save($item, item)
    $item.find('.evsm-msg').text('Made and downloaded the signed file for ' + to + '. Send it to the group\'s steward. This item now notes what you sent.')
  }

  async function makeTotals ($item, item) {
    const $p = $item.find('.evsm-up-panel'), to = $p.find('.evsm-to').val().trim(), msg = m => $item.find('.evsm-msg').text(m)
    if (!to) { msg('Type the bigger group\'s name first.'); return }
    let body
    try { body = totalsBody(item.group, to) } catch (e) { msg(e.message); return }
    const id = await myIdentity(true)
    const p = await signPacket(body, id)
    download(p, slugOf(item.group.name) + '-totals-' + p.made.slice(0, 10) + '.evsmshare.json')
    item.group.sent = (item.group.sent || []).concat([{ to, made: p.made, from: id.did, people: p.people }])
    save($item, item)
    $item.find('.evsm-msg').text('Made and downloaded the signed totals file for ' + to + '. Send it to that group\'s steward.')
  }

  async function showKey ($item) {
    const id = await myIdentity(false)
    $item.find('.evsm-key-id').text(id ? 'The key in this browser: ' + id.did
      : 'There is no key in this browser yet. One is made the first time you press the button, and stays in this browser.')
  }

  function bind ($item, item) {
    $item.off('.evsm')
    const on = (sel, fn) => $item.on('click.evsm', sel, e => { e.preventDefault(); e.stopPropagation(); fn(e) })
    $item.on('dblclick.evsm', e => {
      if ($(e.target).closest('.evsm-svg, .evsm-bar, .evsm-compare, .evsm-said, .evsm-empty, .evsm-panel, .evsm-who').length) return
      wiki.textEditor($item, item)
    })
    $item.on('click.evsm', '.evsm-draw [data-type]', e => {
      e.stopPropagation()
      const t = e.currentTarget
      showSaid($item, item, t.getAttribute('data-type'), t.getAttribute('data-id'))
    })
    on('.evsm-cmp', () => showCompare($item, item))
    on('.evsm-gcmp', () => showGroupCompare($item, item))
    on('.evsm-whobtn', () => showWho($item, item))
    on('.evsm-pop', () => openTool($item, item))
    on('.evsm-agg', () => openAgg($item, item))
    on('.evsm-dl', () => download(item.answers, item.fileName || 'answers.evsmanswers.json'))
    on('.evsm-choose, .evsm-newer, .evsm-add', () => $item.find('.evsm-file').trigger('click'))
    on('.evsm-share', () => { $item.find('.evsm-share-panel').toggle(); showKey($item) })
    on('.evsm-up', () => { $item.find('.evsm-up-panel').toggle(); showKey($item) })
    on('.evsm-share-go', () => makeShare($item, item))
    on('.evsm-up-go', () => makeTotals($item, item))
    on('.evsm-start', () => $item.find('.evsm-start-panel').toggle())
    on('.evsm-start-go', () => {
      const name = $item.find('.evsm-gname').val().trim()
      if (!name) { $item.find('.evsm-msg').text('Type the group\'s name first.'); return }
      if (!canEdit($item)) { $item.find('.evsm-msg').text('Only the owner of this site can save here.'); return }
      item.group = { name, min: GROUP_MIN, packets: [] }
      save($item, item)
    })
    on('.evsm-remove', e => {
      const i = +e.currentTarget.getAttribute('data-i'), p = (item.group.packets || [])[i]
      if (!p || !canEdit($item)) return
      item.group.packets.splice(i, 1)
      save($item, item)
      $item.find('.evsm-msg').text('Removed from the group\'s counts. An older copy stays in this page\'s journal; to clear that too, the page has to be deleted and made again.')
    })
    $item.on('change.evsm', '.evsm-file', e => { const fs = [...e.target.files]; if (fs.length) takeFiles($item, item, fs); e.target.value = '' })
    $item.on('dragover.evsm', e => { e.preventDefault(); e.stopPropagation() })
    $item.on('drop.evsm', e => {
      const dt = e.originalEvent && e.originalEvent.dataTransfer, fs = dt && dt.files ? [...dt.files] : []
      if (!fs.length) return
      e.preventDefault(); e.stopPropagation()
      takeFiles($item, item, fs)
    })
    if (canEdit($item)) $item.find('.owner-only').show()
    if (isGroup(item)) { const $d = $item.find('.evsm-draw'); if ($d.length) paintGroup($d, $item.data('totals')) }
    else if (isAnswers(item.answers)) { $item.data('shown', null); paint($item.find('.evsm-draw'), item.answers) }
  }

  // ── the pop-out windows ──
  // A person's item opens the Survey Tool, holding this item's answers; a group's item opens the
  // e-VSM Aggregator with the answers people sent. Only the window this page opened is listened to.
  let popup = null, pendingItem = null, pending$item = null, aggPopup = null, aggItem = null, agg$item = null
  function openTool ($item, item) {
    pendingItem = item; pending$item = $item
    popup = window.open(TOOL_URL, 'evsm', 'popup,height=900,width=1440')
    if (popup) try { popup.focus() } catch (e) {}
  }
  function openAgg ($item, item) {
    aggItem = item; agg$item = $item
    aggPopup = window.open(AGG_URL, 'evsmagg', 'popup,height=900,width=1440')
    if (aggPopup) try { aggPopup.focus() } catch (e) {}
  }
  // The answers people sent, as the Aggregator reads response files. A person who did not send their
  // name shows by the end of their key, so the steward can tell people apart without knowing who they are.
  function groupResponses (g) {
    return (g.packets || []).filter(p => p.kind === 'answers' && isAnswers(p.answers)).map(p => {
      const r = JSON.parse(JSON.stringify(p.answers))
      r.respondent = Object.assign({}, r.respondent, { respondentId: shortKey(p.from) })
      if (!r.respondent.name) r.respondent.name = 'Someone (' + shortKey(p.from) + ')'
      return r
    })
  }
  function listener (event) {
    const d = event.data
    if (!d) return
    if (d.toolType === 'rcn-evsmagg' && aggPopup && event.source === aggPopup && d.action === 'ready' && aggItem) {
      aggPopup.postMessage({ toolType: 'rcn-evsmagg', action: 'loadResponses', responses: groupResponses(aggItem.group), groupName: aggItem.group.name }, '*')
      return
    }
    if (d.toolType !== 'rcn-evsm' || !popup || event.source !== popup) return
    if (d.action === 'ready' && pendingItem) {
      const pageTitle = pending$item ? pending$item.parents('.page').data('title') : ''
      popup.postMessage({ toolType: 'rcn-evsm', action: 'loadAnswers', answers: isAnswers(pendingItem.answers) ? pendingItem.answers : null, pageTitle }, '*')
    } else if (d.action === 'saveAnswers' && pendingItem && pending$item) {
      if (!isAnswers(d.answers)) return
      if (!canEdit(pending$item)) { pending$item.find('.evsm-msg').text('Only the owner of this site can save answers here.'); return }
      const item = pendingItem, $item = pending$item
      item.answers = d.answers
      item.fileName = slugOf(who(d.answers)).replace(/^group$/, 'answers') + '-' + new Date().toISOString().slice(0, 10) + '.evsmanswers.json'
      save($item, item)
      $item.find('.evsm-msg').text('Saved from the Survey Tool. The earlier answers stay in this page\'s journal.')
    }
  }

  if (typeof window !== 'undefined' && window.plugins) {
    window.plugins.evsm = { emit, bind }
    if (!window.evsmListener) { window.evsmListener = listener; window.addEventListener('message', listener) }
  }
  if (typeof module !== 'undefined') {
    module.exports = { isAnswers, describe, diff, versions, counts, Tool, canon, signPacket, checkPacket, identityFromSeed,
      didFromPub, pubFromDid, shareBody, isPacket, groupTotals, totalsBody, addPacket, groupVersions, groupDiff, GROUP_MIN }
  }
})()
