// wiki-plugin-rcnsd — an RCN System Dynamics model on a Federated Wiki page.
//
// The item HOLDS the model, the way an rcngraph item holds its graph: the Vensim
// .mdl text in `mdl`, its walks in `walks`, and the knob, graph and run settings
// in `settings`. The page draws the model, runs it live (math.js, loaded from
// cdnjs on first use) and plays its walks. "Open ↗"
// opens the full tool with this model; its "→ Save to wiki item" sends the
// model, walks and settings back into the item.
//
// The drawing, the engine and the Vensim reader are the SAME files the tool
// uses, pasted below by build.js. Edit them in the rcn repo (tools/), then run
// `node build.js` here. Never edit a pasted block.
//
// Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
(function () {

  // BEGIN rcn-mdl.js — pasted from tools/rcn-mdl.js by build.js. Edit that file, never this block.
/*
 * rcn-mdl.js — read a Vensim .mdl file and turn each view into a Graph Tool graph.
 *
 * Pasted into the Graph Tool by tools/paste-mdl.js. Edit this file, never a
 * pasted block. Runs in a browser and in Node (plain JavaScript, no libraries).
 * tools/check-mdl.js runs it over every .mdl it is given and reports what
 * came across.
 *
 * A .mdl file is the model's equations, then the sketch: one or more views,
 * each a list of comma-separated records (Vensim's own reference:
 * vensim.com/documentation/24305.html):
 *   10  variable   10,id,name,x,y,w,h,shape,bits,hid,hasf,tpos,bw,nav1,nav2,box,fill,font
 *   11  valve      same layout; the flow's name is the variable that follows it
 *   12  comment    same layout; name 48 = cloud; bits&4 = its text is on the next line
 *    1  arrow      1,id,from,to,shape,hid,pol,thick,hasf,dtype,res,color,font,np|(x,y)|...
 * pol is the ASCII code of the sign drawn on the arrow (+ - S O ?), 0 for none.
 * Arrow shape 4 or 100 is a flow pipe (4 has the arrowhead, 100 runs back to
 * the source). Sizes w,h are half-widths.
 *
 * Signs: only what the file says. An arrow with no sign stays unsigned ('none'),
 * except in files written by RCN's own older exports, which marked negatives
 * with a red colour instead of a sign: those are read the way they were written,
 * and Marc's dotted-line habit: into a variable with no real equation, a dotted
 * arrow (style 2) is negative and, in a view that uses dotted arrows, a solid one
 * is positive.
 * A red unsigned arrow in such a file is negative even when other arrows carry
 * signs; only the "unsigned and not red = +" reading needs a file with no signs.
 *
 *   RCNMdl.read(text, fileName)  -> { views: [{title, variables, arrows, ...}],
 *                                     convert(i, opts) -> { graph, stats } }
 *   opts.thick2Negative  read Marc's dotted = -, solid = + (on unless set to false;
 *                        only into a variable with no real equation)
 *
 * Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
 */
(function (root) {
  'use strict';

  var RCN_EXPORT_HEADER = '$192-192-192,0,Times New Roman|12||0-0-0|0-0-0|0-0-255|-1--1--1|-1--1--1|96,96,5,0';
  var SIGNS = { 43: '+', 45: '-', 83: '+', 79: '-', 63: '?', 85: '?' };   // + - S(ame) O(pposite) ? U(nknown)
  // Vensim's menu also offers Y and N; its manual gives them no meaning, so they stay unsigned
  // (kept as props.vensimSign, like any other character typed into "Other").

  // ── small parsers ──────────────────────────────────────────────────────────
  function splitRecord(line) {   // commas, except inside "quoted names" (which escape \" )
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) {
        if (ch === '\\' && i + 1 < line.length) { cur += ch + line[++i]; continue; }
        if (ch === '"') q = false;
        cur += ch;
      } else if (ch === '"') { q = true; cur += ch; }
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }
  function isNum(s) { return /^\s*-?\d+(\.\d+)?\s*$/.test(s || ''); }
  function int(s) { var n = parseInt(s, 10); return isFinite(n) ? n : 0; }
  function vColor(s) {   // "255-7-21" -> "#ff0715"; "-1--1--1" or blank -> null
    var m = /^\s*(\d+)-(\d+)-(\d+)\s*$/.exec(s || '');
    if (!m) return null;
    return '#' + [m[1], m[2], m[3]].map(function (v) { return ('0' + Math.min(255, +v).toString(16)).slice(-2); }).join('');
  }
  function fontParts(s) {   // "face|size|attributes|color" -> {face,size,attrs,color}
    var p = String(s || '').split('|');
    return { face: p[0] || '', size: parseFloat(p[1]) || null, attrs: p[2] || '', color: vColor(p[3]) };
  }
  function cleanName(s) {   // what a person reads: no outer quotes, no \" escapes, no underscores
    s = String(s || '').trim();
    if (s.length > 1 && s[0] === '"' && s[s.length - 1] === '"') s = s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    return s.replace(/\\n/g, '\n').replace(/_/g, ' ').replace(/[ \t]+/g, ' ').trim();
  }
  function nameKey(s) { return cleanName(s).replace(/\s+/g, ' ').toLowerCase(); }

  // ── equations ──────────────────────────────────────────────────────────────
  // Each entry: "name = expression ~ units ~ comment |". Kept per variable as
  // its note (the comment), units and equation.
  function readEquations(text) {
    var eqs = {};
    text = text.replace(/^﻿/, '').replace(/^\{UTF-8\}\s*/, '').replace(/\\\r?\n\s*/g, '');
    text.split(/\|\s*(?:\r?\n|$)/).forEach(function (chunk) {
      if (!/~/.test(chunk)) return;
      // A group header ("*****" lines, and any notes under it) can come before a
      // definition in the same entry: keep what follows the last line of asterisks.
      var parts = chunk.split('~'), def = parts[0].replace(/^[\s\S]*\*{5,}[^\n]*(\n|$)/, '').trim();
      if (!def) return;                                                    // a group header alone
      var m = /^("(?:[^"\\]|\\.)*"|[^=(:\[]+?)\s*(\[[^\]]*\])?\s*(?:=|:=|==|\(|:)/.exec(def);
      if (!m) return;
      var key = nameKey(m[1]);
      if (!key || eqs[key]) return;
      var rhs = def.slice(m[0].length).trim();
      eqs[key] = {
        stock: /\bINTEG\s*\(/i.test(def),
        placeholder: /A FUNCTION OF/i.test(def),
        equation: def.replace(/\s+/g, ' ').trim(),
        units: (parts[1] || '').replace(/\s+/g, ' ').trim(),
        comment: (parts[2] || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(),
        rhs: rhs,
        parts: splitDef(def),
        raw: [def].concat(parts.slice(1)).join('~').trim()
      };
    });
    return eqs;
  }

  // The parts of one definition, for the boxes of an SFD drawing:
  // {rhs} an equation, {rate, init} a stock, {table} a lookup, {raw} anything else
  // (subscripts, data), kept whole. Same reading as tools/rcn-sfd-mdl.js.
  function matchParen(s, open) {
    var d = 0, q = false;
    for (var i = open; i < s.length; i++) {
      var c = s[i];
      if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
      if (c === '"') q = true;
      else if (c === '(') d++;
      else if (c === ')') { d--; if (!d) return i; }
    }
    return -1;
  }
  function splitTop(s) {
    var out = [], d = 0, q = false, cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) { cur += c; if (c === '\\') cur += s[++i] || ''; else if (c === '"') q = false; continue; }
      if (c === '"') q = true;
      if (c === '(' || c === '[') d++;
      if (c === ')' || c === ']') d--;
      if (c === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  function splitDef(def) {
    def = String(def || '').replace(/\{[^{}]*\}/g, ' ').trim();
    var i = 0, q = false;
    for (; i < def.length; i++) {
      var c = def[i];
      if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
      if (c === '"') { q = true; continue; }
      if (c === '=' || c === '(' || c === '[' || c === ':') break;
    }
    var rest = def.slice(i);
    if (rest[0] === '(') { var cl = matchParen(rest, 0); return { table: rest.slice(1, cl < 0 ? rest.length : cl).replace(/\s+/g, '') }; }
    if (/^=[^=]/.test(rest)) {
      var rhs = rest.slice(1).trim();
      if (/^A FUNCTION OF\b/i.test(rhs)) return {};
      if (/^INTEG\s*\(/i.test(rhs)) {
        var op = rhs.indexOf('('), args = splitTop(rhs.slice(op + 1, matchParen(rhs, op)));
        return args.length === 2 ? { rate: args[0].replace(/\s+/g, ' '), init: args[1].replace(/\s+/g, ' ') } : { raw: true };
      }
      return { rhs: rhs.replace(/\s+/g, ' ') };
    }
    return { raw: true };
  }

  // What the Graph Tool gives each SFD kind (its SFD palette). tools/rcn-sfd-mdl.js
  // writes only the style that differs from this, so keep the two in step.
  var SFD_LOOK = {
    stock: { shape: 'stock', color: '#dbeafe', fontColor: '#1e3a8a', borderColor: '#000000', borderWidth: 3 },
    aux:   { shape: 'ellipse', color: '#fef9c3', fontColor: '#713f12', borderColor: '#000000', borderWidth: 1.5 }
  };
  var CONTROL = { 'final time': 'final', 'initial time': 'initial', 'time step': 'step', 'saveper': 'saveper' };
  // Arrow shapes with 4 in them are flow pipes: 4 has an arrowhead, 100 (and anything
  // with 32) has none and runs back to the source; 68 is Vensim's two-headed pipe.
  function isPipe(shape) { return (shape & 4) !== 0; }
  // The flows a stock's INTEG adds (+) and takes away (-): {flow name key: '+'|'-'}
  function signedFlows(rate) {
    var out = {};
    function strip(x) { x = x.trim(); while (x[0] === '(' && matchParen(x, 0) === x.length - 1) x = x.slice(1, -1).trim(); return x; }
    function walk(x, sign) {
      x = strip(x);
      var d = 0, q = false, cur = '', op = sign;
      function flush() {
        var t = strip(cur);
        if (t) {
          if (/^\(/.test(cur.trim()) && /[+\-]/.test(t)) walk(t, op);
          else if (/^("(?:[^"\\]|\\.)*"|[A-Za-z_\u00C0-\uFFFF][A-Za-z0-9 _$'.&\u00C0-\uFFFF]*)$/.test(t)) out[nameKey(t)] = op;
        }
        cur = '';
      }
      for (var i = 0; i < x.length; i++) {
        var c = x[i];
        if (q) { cur += c; if (c === '\\') cur += x[++i] || ''; else if (c === '"') q = false; continue; }
        if (c === '"') q = true;
        if (c === '(') d++; else if (c === ')') d--;
        if (!d && (c === '+' || c === '-') && !/(^|[^A-Za-z_\d.])[\d.]+[eE]$/.test(cur.trim())) {   // not the - in 1e-5
          flush(); op = c === '-' ? (sign === '-' ? '+' : '-') : sign; continue;
        }
        cur += c;
      }
      flush();
    }
    walk(String(rate || ''), '+');
    return out;
  }

  // ── sketch ─────────────────────────────────────────────────────────────────
  function readViews(text) {
    var lines = text.replace(/\r\n?/g, '\n').split('\n'), views = [], v = null, i = 0;
    var start = -1;
    for (; i < lines.length; i++) if (/^\\\\\\---\/\/\//.test(lines[i].trim())) { start = i; break; }
    if (start < 0) return [];
    var legacyLayout = false;
    for (i = start; i < lines.length; i++) {
      var l = lines[i].replace(/\s+$/, '');
      var t = l.trim();
      if (/^\/\/\/---/.test(t)) break;                          // end of the sketch
      if (/^\\\\\\---\/\/\//.test(t) || /^V300/.test(t) || !t) continue;
      if (t[0] === '*') { v = { title: t.slice(1).trim() || 'View ' + (views.length + 1), header: '', records: [] }; views.push(v); continue; }
      if (t[0] !== '$' && !/^\d+,/.test(t)) continue;
      if (!v) { v = { title: 'View 1', header: '', records: [] }; views.push(v); }
      if (t[0] === '$') { if (!v.header) v.header = t; continue; }
      var f = splitRecord(t), type = int(f[0]);
      if (type === 10 && isNum(f[2]) && !isNum(f[f.length - 1])) legacyLayout = true;
      var rec = { type: type, f: f, text: null };
      if (type === 12 && (int(f[8]) & 4) && i + 1 < lines.length) rec.text = lines[++i].replace(/\s+$/, '');
      v.records.push(rec);
    }
    views = views.filter(function (vw) { return vw.records.length; });   // a view with nothing drawn in it
    views.forEach(function (vw) { vw.legacyLayout = legacyLayout; });
    return views;
  }

  // ── the sign of one arrow ──────────────────────────────────────────────────
  // The one place the sign rule lives, so the Graph Tool's import and the SD
  // tool's drawing always agree. Returns '+', '-', '?' or 'none'.
  function viewKind(view) {
    if (!view._kind) {
      var anySigned = view.records.some(function (r) { return r.type === 1 && int(r.f[6]) !== 0; });
      var rcnFile = view.header === RCN_EXPORT_HEADER || view.legacyLayout;
      var nameOf = {};
      view.records.forEach(function (r) {
        if (r.type === 10) nameOf[r.f[1]] = view.legacyLayout && isNum(r.f[2]) ? r.f[r.f.length - 1] : r.f[2];
      });
      view._kind = { rcnFile: rcnFile, rcnExport: rcnFile && !anySigned, nameOf: nameOf };
    }
    return view._kind;
  }
  function arrowSign(doc, view, f, opts) {
    opts = opts || {};
    var k = viewKind(view), pol = int(f[6]), thick = int(f[7]);
    if (SIGNS[pol]) return SIGNS[pol];
    if (pol !== 0) return 'none';
    if (k.rcnFile && vColor(f[11]) === '#ff0000') return '-';                 // old RCN exports: red = negative
    if (k.rcnExport) return '+';
    // Marc's drawings: a dotted line (style 2 in the file) is negative and a solid
    // one positive (checked against Homelessness v5.mdl in Vensim, Dec 4 2026).
    // Only into a variable with no real equation (an "A FUNCTION OF" drawing):
    // where there is real math, as in WorldChange.mdl, dotted means something
    // else. Solid = + only in a view that uses dotted arrows that way, so a
    // drawing with no marks at all stays unsigned.
    if (opts.thick2Negative === false || !drawingOnly(doc, k, f)) return 'none';
    if (thick === 2) return '-';
    if (k.dotted === undefined) k.dotted = view.records.some(function (r) {
      return r.type === 1 && int(r.f[6]) === 0 && int(r.f[7]) === 2 && drawingOnly(doc, k, r.f);
    });
    return k.dotted ? '+' : 'none';
  }
  function drawingOnly(doc, k, f) {
    var eq = doc && doc.eqs && doc.eqs[nameKey(k.nameOf[f[3]] || '')];
    return !eq || eq.placeholder;
  }

  // ── the code to write back for an arrow's sign ─────────────────────────────
  // polarity is the tool's '+', '-', '?' or 'none'; letter is props.vensimSign, the
  // character the arrow came with from Vensim. A drawing in S and O stays in S and O
  // (a sign changed here goes out as the other letter), U stays U while the sign is ?,
  // and a character the tool can't read (a digit, Y, N) goes back as it came while the
  // arrow has no sign. Every .mdl writer calls this, so they all agree.
  function polCode(polarity, letter) {
    var L = letter ? String(letter).charAt(0) : '', so = L === 'S' || L === 'O';
    if (polarity === '+') return so ? 83 : 43;
    if (polarity === '-') return so ? 79 : 45;
    if (polarity === '?') return L === 'U' ? 85 : 63;
    return L && '+-?SOU'.indexOf(L) < 0 ? L.charCodeAt(0) : 0;
  }

  // ── one view -> one graph ──────────────────────────────────────────────────
  function convertView(doc, vi, opts) {
    opts = opts || {};
    var view = doc.views[vi], recs = view.records;
    var stats = { variables: 0, stocks: 0, flows: 0, clouds: 0, comments: 0, arrows: 0, pipes: 0,
                  'signed +': 0, 'signed -': 0, 'signed ?': 0, unsigned: 0, delays: 0,
                  'arrows dropped': 0, 'read as old RCN export': 0 };
    // Old RCN exports wrote no signs and marked negatives red. A file from the same
    // writer that does carry signs (graphjson_to_vensim_cld.html since Dec 2026) is
    // read as written, so its unsigned arrows stay unsigned.
    var rcnExport = viewKind(view).rcnExport;
    if (rcnExport) stats['read as old RCN export'] = 1;

    // view defaults: "$iniarrow,n2,face|size|attributes|color|shape|arrow|fill|background|ppix,ppiy,zoom,tf"
    var hp = view.header.replace(/^\$/, '').split(','), hf = (hp[2] || '').split('|');
    var defSize = parseFloat(hf[1]) || 12, defText = vColor(hf[3]) || '#000000';
    var defShape = vColor(hf[4]) || '#000000', defArrow = vColor(hf[5]) || '#334155';
    var bg = vColor(hf[7]);

    // Which variables are stocks, and which word names each valve's flow.
    var byId = {}, flowOfValve = {}, pipeEnds = {};
    recs.forEach(function (r, k) {
      byId[r.f[1]] = r;
      if (r.type === 11) {   // the flow's name is the valve-attached variable right after it
        for (var j = k + 1; j < Math.min(recs.length, k + 4); j++) {
          var nx = recs[j];
          if (nx.type === 10 && (int(nx.f[7]) & 32)) { flowOfValve[r.f[1]] = nx; break; }
          if (nx.type === 11) break;
        }
      }
      if (r.type === 1 && isPipe(int(r.f[4]))) pipeEnds[r.f[3]] = true;
    });
    var flowWord = {};
    Object.keys(flowOfValve).forEach(function (vid) { flowWord[flowOfValve[vid].f[1]] = vid; });

    var nodes = [], nodeOf = {}, sfd = false;
    // A view with valves, pipes or stocks is a stock-and-flow drawing: its boxes
    // carry their equations, and its plain variables are Auxiliaries.
    var sfdView = recs.some(function (r) {
      if (r.type === 11) return true;
      if (r.type === 1) return isPipe(int(r.f[4]));
      var e = r.type === 10 && !view.legacyLayout && doc.eqs[nameKey(r.f[2])];
      return !!(e && e.stock);
    });
    var drawnKeys = {};
    function giveEquation(n, eq) {   // the box's own fields, so SFD mode shows and edits them
      var p = eq.parts || {};
      if (eq.placeholder) return;
      if (p.raw) { n.props.vensimEquation = eq.equation; return; }
      if (p.init != null) { n.initialValue = p.init; n.equation = p.rate; }
      else if (p.table != null) n.equation = p.table;
      else if (p.rhs != null) n.equation = p.rhs;
    }
    function baseNode(r, label) {
      var f = r.f, legacy = r.type === 10 && view.legacyLayout && isNum(f[2]);
      var x = parseFloat(legacy ? f[2] : f[3]) || 0, y = parseFloat(legacy ? f[3] : f[4]) || 0;
      var w = parseFloat(legacy ? f[4] : f[5]) || 30, h = parseFloat(legacy ? f[5] : f[6]) || 12;
      var k = legacy ? 1 : 2;   // Vensim stores half-sizes; the old RCN layout stored whole ones
      return { id: 'v' + f[1], label: label, x: x, y: y, w: Math.max(40, Math.round(w * k)), h: Math.max(24, Math.round(h * k)),
               shape: 'rounded', color: '#ffffff', icon: '', fontSize: defSize, fontColor: defText,
               borderColor: '#cbd5e1', borderWidth: 1, borderDash: 'solid', note: '', extraLabels: [], props: {} };
    }
    function styleFrom(n, f) {   // Vensim's own colours and font, when the variable has them
      var hasf = int(f[10]), font = fontParts(f[17]);
      if (hasf & 1) { var bc = vColor(f[15]); if (bc) n.borderColor = bc; }
      if (hasf & 4) { var fc = vColor(f[16]); if (fc) n.color = fc; }
      if ((hasf & 2) && font.color) n.fontColor = font.color;
      if ((hasf & 8) && font.size) n.fontSize = font.size;
    }

    recs.forEach(function (r) {
      var f = r.f;
      if (r.type === 10) {
        if (flowWord[f[1]]) return;                              // drawn as its valve
        var legacy = view.legacyLayout && isNum(f[2]);
        var raw = legacy ? f[f.length - 1] : f[2], label = cleanName(raw), eq = doc.eqs[nameKey(raw)];
        var shadow = /^<.*>$/.test(label) || (!legacy && !rcnExport && !(int(f[8]) & 1));   // bits without 1: a shadow
        var n = baseNode(r, label.replace(/^<(.*)>$/, '$1'));
        // A box at a pipe's end is a stock, unless its equation says otherwise (Vensim
        // lets SMOOTH and the like be drawn as a box with a pipe): then it's an
        // Auxiliary that keeps the box look.
        var pipeEnd = pipeEnds[f[1]] && !legacy, saysNot = !!(eq && !eq.stock && !eq.placeholder && eq.parts && !eq.parts.raw);
        var sh = int(legacy ? 8 : f[7]) & 31, stock = (eq && eq.stock) || (pipeEnd && !saysNot);
        if (stock) { n.shape = 'stock'; n.sfdType = 'stock'; n.color = '#dbeafe'; n.fontColor = '#1e3a8a'; n.borderColor = '#000000'; n.borderWidth = 3; stats.stocks++; sfd = true; }
        else if (sfdView && !shadow) {
          Object.keys(SFD_LOOK.aux).forEach(function (k) { n[k] = SFD_LOOK.aux[k]; }); n.sfdType = 'aux';
          if (pipeEnd || sh === 3) { n.shape = 'stock'; n.borderWidth = 3; }   // drawn as a box in the file
        }
        else if (sh === 3) { n.shape = 'rect'; n.borderColor = defShape; n.borderWidth = 1.5; }
        else if (sh === 2) { n.shape = 'ellipse'; n.borderColor = defShape; n.borderWidth = 1.5; }
        if (!legacy) styleFrom(n, f);
        if (shadow) { n.borderDash = 'dashed'; n.fontColor = '#64748b'; n.props.vensimShadow = 'yes'; }
        if (eq) {
          if (eq.comment) n.note = eq.comment;
          if (eq.units) n.props.vensimUnits = eq.units;
          if (sfdView && !shadow) giveEquation(n, eq);
          else if (!sfdView && !eq.placeholder && eq.rhs) n.props.vensimEquation = eq.equation;   // an SFD shadow's equation is with the real one, or in graph.sd.extra
        }
        if (!shadow) drawnKeys[nameKey(raw)] = true;
        if (int(f[9])) n.props.vensimHideLevel = String(int(f[9]));
        nodes.push(n); nodeOf[f[1]] = n.id; stats.variables++;
      } else if (r.type === 11) {
        var word = flowOfValve[f[1]], wl = word ? cleanName(word.f[2]) : sfdView ? '' : 'Flow';
        var vn = baseNode(r, wl), weq = word && doc.eqs[nameKey(word.f[2])];
        vn.shape = 'valve'; vn.sfdType = 'valve'; vn.w = 46; vn.h = 46; vn.borderColor = '#000000'; vn.borderWidth = 2;
        if (!view.legacyLayout) styleFrom(vn, f);
        if (word && word.f[17]) { var wf = fontParts(word.f[17]), wh = int(word.f[10]); if ((wh & 2) && wf.color) vn.fontColor = wf.color; if ((wh & 8) && wf.size) vn.fontSize = wf.size; }
        if (word && !(int(word.f[8]) & 1) && !rcnExport) vn.props.vensimShadow = 'yes';
        if (weq) {
          if (weq.comment) vn.note = weq.comment;
          if (weq.units) vn.props.vensimUnits = weq.units;
          giveEquation(vn, weq);
        }
        if (word) drawnKeys[nameKey(word.f[2])] = true;
        else if (sfdView) vn.props.vensimValveOnly = 'yes';   // a valve with no flow named on it: drawing only
        nodes.push(vn); nodeOf[f[1]] = vn.id; if (word) nodeOf[word.f[1]] = vn.id;
        stats.flows++; sfd = true;
      } else if (r.type === 12) {
        if (cleanName(f[2]) === '48') {
          var cn = baseNode(r, '');
          cn.shape = 'cloud'; cn.sfdType = 'cloud'; cn.color = '#e2e8f0'; cn.fontColor = '#475569'; cn.w = 70; cn.h = 50; cn.borderColor = '#000000'; cn.borderWidth = 1.5;
          nodes.push(cn); nodeOf[f[1]] = cn.id; stats.clouds++;
        } else if (r.text !== null && r.text.trim()) {
          var tn = baseNode(r, r.text.replace(/\\n/g, '\n').trim());
          tn.color = '#ffffff00'; tn.borderColor = '#ffffff00'; tn.borderWidth = 0;
          styleFrom(tn, f);
          nodes.push(tn); nodeOf[f[1]] = tn.id; stats.comments++;
        }
      }
    });

    // ── arrows
    var edges = [];
    recs.forEach(function (r) {
      if (r.type !== 1) return;
      var f = r.f, shape = int(f[4]), pipe = isPipe(shape);
      var from = nodeOf[f[2]], to = nodeOf[f[3]];
      if (!from || !to || from === to) { stats['arrows dropped']++; return; }
      var pol = int(f[6]), thick = int(f[7]), hasf = int(f[8]), dtype = int(f[9]);
      var color = ((hasf & 1) || rcnExport) && vColor(f[11]) || (rcnExport ? '#000000' : defArrow);
      var sign = arrowSign(doc, view, f, opts);
      var pts = (f.slice(13).join(',').match(/\((-?[\d.]+),(-?[\d.]+)\)/g) || []).map(function (p) {
        var m = /\((-?[\d.]+),(-?[\d.]+)\)/.exec(p); return [+m[1], +m[2]];
      });
      var e = { id: 'a' + f[1], src: from, tgt: to, label: '', color: color,
                width: pipe ? 5 : thick > 0 && thick < 10 ? 1.5 + thick * 0.75 : 1.5,
                dash: 'solid', fontSize: 11, fontColor: color, polarity: pipe ? 'none' : sign,
                curved: false, labelHoriz: true, labelWrap: true, note: '', props: {} };
      if (pipe) {   // shape 100 runs from the valve back to where the flow comes from
        e.sfdFlow = true; e.color = '#334155';
        if (shape & 32) { e.src = to; e.tgt = from; }   // no arrowhead: it runs back to where the flow comes from
        stats.pipes++;
      } else {
        stats.arrows++;
        stats[sign === 'none' ? 'unsigned' : 'signed ' + sign]++;
        // The character Vensim drew is kept whenever it isn't plain + - ?: S and O (Vensim's
        // other spelling of + and -) and U (read as ?) so an export writes the same letter
        // back; anything else (a digit, Y, N) so nothing is lost. See polCode below.
        if (pol && pol !== 43 && pol !== 45 && pol !== 63) e.props.vensimSign = String.fromCharCode(pol);
        if (dtype & 1) { e.delay = true; stats.delays++; }
        // An arc: Vensim stores a point ON the curve; the Graph Tool wants the bend's control point.
        if (pts.length === 1 && !(pts[0][0] === 0 && pts[0][1] === 0) && !view.legacyLayout) {
          var a = nodes.find(function (n) { return n.id === from; }), b = nodes.find(function (n) { return n.id === to; });
          var mx = pts[0][0], my = pts[0][1];
          var off = Math.abs((b.x - a.x) * (my - a.y) - (b.y - a.y) * (mx - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
          if (off > 4) { e.curved = true; e.cpxUser = Math.round(2 * mx - (a.x + b.x) / 2); e.cpyUser = Math.round(2 * my - (a.y + b.y) / 2); }
        }
      }
      if (int(f[5])) e.props.vensimHideLevel = String(int(f[5]));
      edges.push(e);
    });
    // The equation decides which way a flow runs, not the arrowhead (a pipe can have
    // heads at both ends, or the wrong one): point each pipe the way the stock's
    // INTEG adds or takes away its flow, so the drawing says what the model does.
    var keyOfNode = {};
    recs.forEach(function (r) {
      if (r.type === 10 && !view.legacyLayout && nodeOf[r.f[1]] && !flowWord[r.f[1]]) keyOfNode[nodeOf[r.f[1]]] = nameKey(r.f[2]);
      if (r.type === 11 && flowOfValve[r.f[1]]) keyOfNode[nodeOf[r.f[1]]] = nameKey(flowOfValve[r.f[1]].f[2]);
    });
    var byNode = {};
    nodes.forEach(function (n) { byNode[n.id] = n; });
    edges.forEach(function (e) {
      if (!e.sfdFlow) return;
      var a = byNode[e.src], b = byNode[e.tgt], valve = a.sfdType === 'valve' ? a : b, stock = valve === a ? b : a;
      if (valve.sfdType !== 'valve' || stock.sfdType !== 'stock') return;
      var se = doc.eqs[keyOfNode[stock.id]], p = se && se.parts;
      if (!p || p.rate == null) return;
      var sign = signedFlows(p.rate)[keyOfNode[valve.id]];
      var into = e.tgt === stock.id;
      if ((sign === '-' && into) || (sign === '+' && !into)) { var t = e.src; e.src = e.tgt; e.tgt = t; stats['pipes turned to match the equation'] = (stats['pipes turned to match the equation'] || 0) + 1; }
    });
    // A pipe at a valve's other end (cloud or stock) follows: one in, one out.
    nodes.forEach(function (v) {
      if (v.sfdType !== 'valve') return;
      var ps = edges.filter(function (e) { return e.sfdFlow && (e.src === v.id || e.tgt === v.id); });
      if (ps.length !== 2) return;
      var fixed = ps.filter(function (e) { var o = byNode[e.src === v.id ? e.tgt : e.src]; return o.sfdType === 'stock' && doc.eqs[keyOfNode[o.id]] && signedFlows((doc.eqs[keyOfNode[o.id]].parts || {}).rate)[keyOfNode[v.id]]; });
      if (fixed.length !== 1) return;
      var other = ps[0] === fixed[0] ? ps[1] : ps[0], inbound = fixed[0].tgt === v.id;
      if ((inbound && other.tgt === v.id) || (!inbound && other.src === v.id)) { var t = other.src; other.src = other.tgt; other.tgt = t; }
    });

    var base = String(doc.fileName || 'model.mdl').split('/').pop(), stem = base.replace(/\.[^.]*$/, '');
    var generic = /^view\s*\d*$/i.test(view.title);
    var graph = {
      rcn: { tool: 'graph', format: 1 },
      // Loop mode only when the view has signs: its loop finder counts an unsigned arrow as +,
      // so a sign-free drawing would show every loop as reinforcing.
      version: '1.0', mode: sfd ? 'sfd' : (stats['signed +'] + stats['signed -'] + stats['signed ?'] ? 'cld' : 'select'),
      modelName: doc.views.length === 1 || generic ? stem + (generic && doc.views.length > 1 ? ': ' + view.title : '') : stem + ': ' + view.title,
      modelNote: 'Imported from the Vensim file "' + base + '", view "' + view.title + '".',
      canvasBg: bg || '#ffffff',
      graphAttrs: {}, cldLoopNames: {}, legendEntries: [], legendVisible: false,
      nodes: nodes, edges: edges, lines: [], metaEdges: [], walks: []
    };
    // An SFD view keeps what the file says that the drawing doesn't show — the
    // run settings and the equations of things not drawn here — so writing the
    // drawing back out as a .mdl (tools/rcn-sfd-mdl.js) gives the same model.
    if (sfdView) {
      var sdTime = {}, extra = [];
      Object.keys(doc.eqs).forEach(function (k) {
        var e = doc.eqs[k];
        if (CONTROL[k]) {
          if (e.parts && e.parts.rhs != null) sdTime[CONTROL[k]] = e.parts.rhs;
          if (k === 'time step' && e.units) sdTime.units = e.units.replace(/\[.*$/, '').trim();
        } else if (!drawnKeys[k]) extra.push(e.raw);
      });
      graph.sd = { time: sdTime, extra: extra };
      if (doc.macros.length) graph.sd.macros = doc.macros.slice();
    }
    return { graph: graph, stats: stats };
  }

  // ── the document ───────────────────────────────────────────────────────────
  function read(text, fileName) {
    text = String(text || '');
    var cut = text.search(/^\\\\\\---\/\/\//m);
    var views = readViews(text);
    if (!views.length) throw new Error('no sketch in this file (is it a Vensim .mdl?)');
    // Macros (:MACRO: … :END OF MACRO:) are kept whole: what's inside them are the
    // macro's own parts, not the model's variables.
    var eqText = cut > 0 ? text.slice(0, cut) : '', macros = [];
    eqText = eqText.replace(/:MACRO:[\s\S]*?:END OF MACRO:/gi, function (m) { macros.push(m); return ''; });
    var doc = { fileName: fileName || 'model.mdl', eqs: readEquations(eqText), macros: macros, views: views };
    doc.views.forEach(function (v) {
      v.variables = v.records.filter(function (r) { return r.type === 10; }).length;
      v.arrows = v.records.filter(function (r) { return r.type === 1; }).length;
      v.valves = v.records.filter(function (r) { return r.type === 11; }).length;
    });
    doc.convert = function (i, opts) { return convertView(doc, i, opts); };
    return doc;
  }

  var api = { read: read, splitRecord: splitRecord, arrowSign: arrowSign, polCode: polCode, RCN_EXPORT_HEADER: RCN_EXPORT_HEADER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RCNMdl = api;
})(typeof window !== 'undefined' ? window : this);
  // END rcn-mdl.js

  // BEGIN rcn-sd-engine.js — pasted from tools/rcn-sd-engine.js by build.js. Edit that file, never this block.
/*
 * rcn-sd-engine.js — read the equations of a Vensim .mdl file and run them.
 *
 * Pasted into tools/rcn-sd.html by tools/paste-sd-engine.js. Edit this file,
 * never a pasted block. Runs in a browser (needs math.js loaded as `math`) and
 * in Node (needs `npm install mathjs`). tools/check-sd.js runs it over .mdl
 * files and, given a CSV from PySD or Vensim, compares the numbers.
 *
 * What it does, in order:
 *   1. Splits the equations into variables: constants and auxiliaries, stocks
 *      (INTEG), lookup tables, and the four control settings (INITIAL TIME,
 *      FINAL TIME, TIME STEP, SAVEPER).
 *   2. Turns each Vensim expression into math.js syntax. Names with spaces
 *      become short ids (v0, v1 …); Vensim's functions become ours.
 *      Functions that remember (SMOOTH, DELAY1, DELAY3, TREND, INITIAL,
 *      DELAY FIXED) become hidden stocks, the way Vensim itself defines them.
 *   3. math.js parses and compiles every expression. Its syntax tree tells us
 *      what each variable reads, so the variables can be put in an order
 *      where everything is worked out before it is needed.
 *   4. Runs: Euler (Vensim's default) or Runge-Kutta 4.
 *
 * Not handled yet, and reported by name when a model uses them: subscripts,
 * data variables, macros, and functions not in the FUNCTIONS list below.
 *
 *   RCNSD.compile(text) -> model { vars, problems, control, constants, run(opts) }
 *   model.run({ method: 'euler'|'rk4', overrides: {name: value}, final: n, dt: n })
 *     -> { time: [...], series: {name: [...]}, problems: [...] }
 *
 * Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
 */
(function (root) {
  'use strict';

  function getMath() {
    if (root && root.math) return root.math;
    if (typeof require === 'function') return require('mathjs');
    throw new Error('math.js is not loaded');
  }

  // ── names ──────────────────────────────────────────────────────────────────
  function unquote(s) {
    s = String(s || '').trim();
    if (s.length > 1 && s[0] === '"' && s[s.length - 1] === '"') s = s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    return s;
  }
  function nameKey(s) { return unquote(s).replace(/\\n/g, ' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function display(s) { return unquote(s).replace(/\\n/g, ' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim(); }

  // ── text helpers ───────────────────────────────────────────────────────────
  function matchParen(s, open) {   // index of the ) that closes the ( at `open`
    var depth = 0, q = false;
    for (var i = open; i < s.length; i++) {
      var c = s[i];
      if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
      if (c === '"') q = true;
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') { depth--; if (depth === 0) return i; }
    }
    return -1;
  }
  function splitTop(s) {   // split on commas that are not inside ( ) [ ] or quotes
    var out = [], depth = 0, q = false, cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) { cur += c; if (c === '\\') { cur += s[++i] || ''; } else if (c === '"') q = false; continue; }
      if (c === '"') q = true;
      if (c === '(' || c === '[') depth++;
      if (c === ')' || c === ']') depth--;
      if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out.map(function (a) { return a.trim(); });
  }

  // A lookup table: "[(0,0)-(10,1)],(0,0),(5,0.5),(10,1)" or the older
  // "x1,x2,…,y1,y2,…". The [range] part only sets the graph's frame in Vensim.
  function parseTable(s) {
    s = String(s || '').trim();
    if (s[0] === '(' && matchParen(s, 0) === s.length - 1 && /^\(\s*\[/.test(s)) s = s.slice(1, -1).trim();
    s = s.replace(/^\s*\[[^\]]*\]\s*,?/, '');
    var xs = [], ys = [], re = /\(\s*([-+]?[\d.]+(?:[eE][-+]?\d+)?)\s*,\s*([-+]?[\d.]+(?:[eE][-+]?\d+)?)\s*\)/g, m;
    while ((m = re.exec(s))) { xs.push(+m[1]); ys.push(+m[2]); }
    if (!xs.length) {
      var nums = (s.match(/[-+]?[\d.]+(?:[eE][-+]?\d+)?/g) || []).map(Number);
      var h = Math.floor(nums.length / 2);
      xs = nums.slice(0, h); ys = nums.slice(h, 2 * h);
    }
    if (!xs.length) throw new Error('a lookup table with no points');
    return { x: xs, y: ys };
  }
  function lookupFn(t, mode) {   // mode: '' hold the ends, 'x' extrapolate, 'f' forward, 'b' backward
    var X = t.x, Y = t.y, n = X.length;
    return function (v) {
      v = +v;
      if (n === 1) return Y[0];
      if (v <= X[0]) return mode === 'x' ? Y[0] + (v - X[0]) * (Y[1] - Y[0]) / (X[1] - X[0]) : Y[0];
      if (v >= X[n - 1]) return mode === 'x' ? Y[n - 1] + (v - X[n - 1]) * (Y[n - 1] - Y[n - 2]) / (X[n - 1] - X[n - 2]) : Y[n - 1];
      var i = 1; while (i < n - 1 && X[i] < v) i++;
      if (mode === 'b') return v === X[i] ? Y[i] : Y[i - 1];
      if (mode === 'f') return v === X[i - 1] ? Y[i - 1] : Y[i];
      return Y[i - 1] + (v - X[i - 1]) * (Y[i] - Y[i - 1]) / (X[i] - X[i - 1]);
    };
  }

  // ── 1. split the equations ─────────────────────────────────────────────────
  var CONTROL = { 'initial time': 1, 'final time': 1, 'time step': 1, 'saveper': 1 };

  function readEquations(text) {
    var cut = text.search(/^\\\\\\---\/\/\//m);
    if (cut >= 0) text = text.slice(0, cut);
    text = text.replace(/^﻿/, '').replace(/^\{UTF-8\}\s*/, '').replace(/\\\r?\n\s*/g, ' ');
    var out = [], problems = [];
    if (/:MACRO:/i.test(text)) problems.push({ kind: 'unsupported', what: 'macros (:MACRO:)' });
    text = text.replace(/:MACRO:[\s\S]*?:END OF MACRO:/gi, '');
    text.split(/\|\s*(?:\r?\n|$)/).forEach(function (chunk) {
      if (!/~/.test(chunk)) return;
      var parts = chunk.split('~');
      // A group header ("*****" lines) and any notes written under it come before the
      // definition in the same chunk: keep only what follows the last line of asterisks.
      var def = parts[0].replace(/^[\s\S]*\*{5,}[^\n]*(\n|$)/, '').replace(/\{[^{}]*\}/g, ' ').trim();   // {inline comments}
      if (!def) return;
      // find where the name ends: the first = ( : [ outside quotes
      var i = 0, q = false;
      for (; i < def.length; i++) {
        var c = def[i];
        if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
        if (c === '"') { q = true; continue; }
        if (c === '=' || c === '(' || c === '[') break;
        // a colon ends the name only for data (:=) or a subscript range (no = after it);
        // otherwise it is part of the name, as in "Male:Female Ratio"
        if (c === ':' && (def[i + 1] === '=' || def.indexOf('=', i) < 0)) break;
      }
      var name = def.slice(0, i).trim(), rest = def.slice(i);
      if (!name) return;
      var v = { name: display(name), key: nameKey(name), units: (parts[1] || '').replace(/\s+/g, ' ').trim(),
                comment: (parts[2] || '').replace(/[ \t]+/g, ' ').trim(), equation: def.replace(/\s+/g, ' ') };
      var range = /\[\s*([-\d.eE+]+|\?)\s*,\s*([-\d.eE+]+|\?)\s*(?:,\s*([-\d.eE+]+))?\s*\]/.exec(v.units);
      if (range) v.range = [range[1] === '?' ? null : +range[1], range[2] === '?' ? null : +range[2], range[3] ? +range[3] : null];
      if (rest[0] === '[') { v.kind = 'unsupported'; v.why = 'subscripts'; }
      else if (rest[0] === '(') {
        var close = matchParen(rest, 0);
        try { v.kind = 'table'; v.table = parseTable(rest.slice(1, close < 0 ? rest.length : close)); }
        catch (e) { v.kind = 'unsupported'; v.why = e.message; }
      } else if (/^:=/.test(rest)) { v.kind = 'unsupported'; v.why = 'data variable (:=)'; }
      else if (/^:/.test(rest) && !/^:=/.test(rest)) { v.kind = 'unsupported'; v.why = 'subscript range'; }
      else if (rest[0] === '=') {
        var rhs = rest.replace(/^==?/, '').trim();
        if (!rhs) { v.kind = 'unsupported'; v.why = 'data variable (no equation)'; }
        else if (/^A FUNCTION OF\b/i.test(rhs)) { v.kind = 'unsupported'; v.why = 'no equation yet (A FUNCTION OF)'; }
        else if (/^INTEG\s*\(/i.test(rhs)) {
          var op = rhs.indexOf('('), cl = matchParen(rhs, op), args = splitTop(rhs.slice(op + 1, cl));
          if (args.length !== 2) { v.kind = 'unsupported'; v.why = 'INTEG needs two parts: the flows and the starting value'; }
          else { v.kind = 'stock'; v.rate = args[0]; v.init = args[1]; }
        } else { v.kind = 'aux'; v.expr = rhs; }
      } else { v.kind = 'unsupported'; v.why = 'data variable (no equation)'; }
      if (CONTROL[v.key]) v.control = true;
      out.push(v);
    });
    return { vars: out, problems: problems };
  }

  // ── 2. Vensim expression -> math.js expression ─────────────────────────────
  // Plain functions: name -> the scope function that does it.
  var FUNCTIONS = {
    'MIN': 'F_MIN', 'MAX': 'F_MAX', 'ABS': 'F_ABS', 'EXP': 'F_EXP', 'LN': 'F_LN', 'LOG': 'F_LOG',
    'SQRT': 'F_SQRT', 'SIN': 'F_SIN', 'COS': 'F_COS', 'TAN': 'F_TAN', 'ARCSIN': 'F_ASIN', 'ARCCOS': 'F_ACOS',
    'ARCTAN': 'F_ATAN', 'TANH': 'F_TANH', 'SINH': 'F_SINH', 'COSH': 'F_COSH', 'INTEGER': 'F_INT', 'MODULO': 'F_MOD', 'POWER': 'F_POW', 'ZIDZ': 'F_ZIDZ',
    'XIDZ': 'F_XIDZ', 'SIGN': 'F_SIGN', 'QUANTUM': 'F_QUANTUM', 'STEP': 'F_STEP', 'PULSE': 'F_PULSE',
    'PULSE TRAIN': 'F_PULSE_TRAIN', 'RAMP': 'F_RAMP', 'RANDOM UNIFORM': 'F_RANDOM_UNIFORM',
    'RANDOM NORMAL': 'F_RANDOM_NORMAL'
  };
  // Functions that remember: handled by making hidden stocks.
  var STATEFUL = { 'SMOOTH': 1, 'SMOOTHI': 1, 'SMOOTH3': 1, 'SMOOTH3I': 1, 'DELAY1': 1, 'DELAY1I': 1,
                   'DELAY3': 1, 'DELAY3I': 1, 'DELAY FIXED': 1, 'INITIAL': 1, 'ACTIVE INITIAL': 1, 'TREND': 1 };
  var NA = '(-6.49037e32)';

  function Translator(model) { this.m = model; }
  Translator.prototype.tr = function (src) {
    var s = String(src), i = 0, out = '', m = this.m;
    function isNameStart(c) { return /[A-Za-z_$'À-￿]/.test(c); }
    function isNameChar(c) { return /[A-Za-z0-9_$'.&À-￿]/.test(c); }
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      var name = null;
      if (c === '"') {   // quoted name
        var j = i + 1;
        while (j < s.length && s[j] !== '"') { if (s[j] === '\\') j++; j++; }
        name = s.slice(i, j + 1); i = j + 1;
      } else if (isNameStart(c)) {   // a name, which may have spaces in it
        var k = i;
        while (k < s.length && isNameChar(s[k])) k++;
        name = s.slice(i, k); i = k;
        for (;;) {
          var w = i; while (w < s.length && /[ \t]/.test(s[w])) w++;
          if (w > i && w < s.length && (isNameStart(s[w]) || /[0-9]/.test(s[w]))) {
            var e = w; while (e < s.length && isNameChar(s[e])) e++;
            name += ' ' + s.slice(w, e); i = e;
          } else break;
        }
      }
      if (name !== null) {
        var p = i; while (p < s.length && /\s/.test(s[p])) p++;
        if (s[p] === '(') {   // a call: function or lookup table
          var close = matchParen(s, p);
          if (close < 0) throw new Error('a "(" with no ")" after ' + display(name));
          out += ' ' + this.call(display(name), s.slice(p + 1, close)) + ' ';
          i = close + 1;
        } else out += ' ' + this.symbol(name) + ' ';
        continue;
      }
      var num = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i));
      if (num) { out += num[0]; i += num[0].length; continue; }
      var two = s.substr(i, 2), kw = /^:(AND|OR|NOT|NA):/i.exec(s.slice(i));
      if (kw) { var k2 = kw[1].toUpperCase(); out += k2 === 'NA' ? NA : ' ' + k2.toLowerCase() + ' '; i += kw[0].length; continue; }
      if (two === '<>') { out += ' != '; i += 2; continue; }
      if (two === '<=' || two === '>=') { out += ' ' + two + ' '; i += 2; continue; }
      if (c === '=') { out += ' == '; i++; continue; }
      if ('+-*/^(),<>'.indexOf(c) >= 0) { out += c; i++; continue; }
      throw new Error('cannot read "' + c + '" in: ' + s.trim());
    }
    return out.replace(/\s+/g, ' ').trim();
  };
  Translator.prototype.symbol = function (raw) {
    var key = nameKey(raw);
    if (key === 'time') return 'T_';
    var v = this.m.byKey[key];
    if (!v) throw new Error('uses ' + display(raw) + ', which has no equation in this file');
    if (v.kind === 'table') throw new Error(v.name + ' is a lookup table; it needs a value in brackets after it');
    return v.id;
  };
  Translator.prototype.call = function (name, inner) {
    var self = this, m = this.m, fname = name.toUpperCase().replace(/\s+/g, ' ');
    var args = splitTop(inner);
    function a(n) { if (args[n] == null || args[n] === '') throw new Error(fname + ' is missing a part'); return '(' + self.tr(args[n]) + ')'; }
    if (fname === 'IF THEN ELSE') return '((' + a(0) + ') ? ' + a(1) + ' : ' + a(2) + ')';
    if (fname === 'WITH LOOKUP') return m.addTable(parseTable(args[1]), '') + '(' + a(0) + ')';
    var lk = /^LOOKUP (EXTRAPOLATE|FORWARD|BACKWARD)$/.exec(fname);
    if (lk) {
      var tv = m.byKey[nameKey(args[0])];
      if (!tv || tv.kind !== 'table') throw new Error(fname + ' needs a lookup table first');
      return m.tableFn(tv, lk[1][0].toLowerCase()) + '(' + a(1) + ')';
    }
    if (FUNCTIONS[fname]) return FUNCTIONS[fname] + '(' + args.map(function (x, n) { return a(n); }).join(', ') + ')';
    if (STATEFUL[fname]) return m.addState(fname, args.map(function (x, n) { return a(n); }));
    var v = m.byKey[nameKey(name)];
    if (v && v.kind === 'table') return m.tableFn(v, '') + '(' + a(0) + ')';
    if (v) throw new Error(v.name + ' is used like a function, but it is not a lookup table');
    m.unsupportedFns[fname] = true;
    throw new Error('function not handled yet: ' + fname);
  };

  // ── 3. compile ─────────────────────────────────────────────────────────────
  function compile(text) {
    var math = getMath();
    var read = readEquations(String(text || ''));
    var m = { vars: [], byKey: {}, hidden: [], problems: read.problems.slice(), unsupportedFns: {}, tables: {}, nTables: 0 };
    read.vars.forEach(function (v, n) {
      if (m.byKey[v.key]) return;
      v.id = 'v' + n; m.byKey[v.key] = v; m.vars.push(v);
    });
    m.addTable = function (t, mode) { var id = 'L' + (m.nTables++); m.tables[id] = lookupFn(t, mode); return id; };
    m.tableFn = function (v, mode) {
      var id = v.id + '_L' + mode;
      if (!m.tables[id]) m.tables[id] = lookupFn(v.table, mode);
      return id;
    };
    var hn = 0;
    function hid() { return 'h' + (hn++); }
    function hStock(rate, init) { var id = hid(); m.hidden.push({ id: id, kind: 'stock', rateM: rate, initM: init }); return id; }
    function hAux(expr) { var id = hid(); m.hidden.push({ id: id, kind: 'aux', exprM: expr }); return id; }
    m.addState = function (f, A) {
      var x = A[0], t = A[1], s1, s2, s3, L1, L2, L3, t3 = '(' + t + '/3)';
      switch (f) {
        case 'SMOOTH': case 'SMOOTHI': {
          var id = hid(); m.hidden.push({ id: id, kind: 'stock', rateM: '(' + x + ' - ' + id + ') / ' + t, initM: f === 'SMOOTHI' ? A[2] : x });
          return id;
        }
        case 'SMOOTH3': case 'SMOOTH3I': {
          var i0 = f === 'SMOOTH3I' ? A[2] : x;
          s1 = hid(); s2 = hid(); s3 = hid();
          m.hidden.push({ id: s1, kind: 'stock', rateM: '(' + x + ' - ' + s1 + ') / ' + t3, initM: i0 });
          m.hidden.push({ id: s2, kind: 'stock', rateM: '(' + s1 + ' - ' + s2 + ') / ' + t3, initM: i0 });
          m.hidden.push({ id: s3, kind: 'stock', rateM: '(' + s2 + ' - ' + s3 + ') / ' + t3, initM: i0 });
          return s3;
        }
        case 'DELAY1': case 'DELAY1I': {
          L1 = hid();
          m.hidden.push({ id: L1, kind: 'stock', rateM: x + ' - ' + L1 + ' / ' + t, initM: (f === 'DELAY1I' ? A[2] : x) + ' * ' + t });
          return hAux(L1 + ' / ' + t);
        }
        case 'DELAY3': case 'DELAY3I': {
          var d0 = (f === 'DELAY3I' ? A[2] : x) + ' * ' + t3;
          L1 = hid(); L2 = hid(); L3 = hid();
          m.hidden.push({ id: L1, kind: 'stock', rateM: x + ' - ' + L1 + ' / ' + t3, initM: d0 });
          m.hidden.push({ id: L2, kind: 'stock', rateM: L1 + ' / ' + t3 + ' - ' + L2 + ' / ' + t3, initM: d0 });
          m.hidden.push({ id: L3, kind: 'stock', rateM: L2 + ' / ' + t3 + ' - ' + L3 + ' / ' + t3, initM: d0 });
          return hAux(L3 + ' / ' + t3);
        }
        case 'TREND': {
          var avg = hid();
          m.hidden.push({ id: avg, kind: 'stock', rateM: '(' + x + ' - ' + avg + ') / ' + t, initM: x + ' / (1 + ' + A[2] + ' * ' + t + ')' });
          return hAux('F_ZIDZ(' + x + ' - ' + avg + ', ' + avg + ' * ' + t + ')');
        }
        case 'INITIAL': { var ii = hid(); m.hidden.push({ id: ii, kind: 'initial', exprM: x }); return ii; }
        case 'ACTIVE INITIAL': { var ai = hid(); m.hidden.push({ id: ai, kind: 'aux', exprM: x, initM: A[1] }); return ai; }
        case 'DELAY FIXED': { var df = hid(); m.hidden.push({ id: df, kind: 'fixed', inM: x, delayM: t, initM: A[2] }); return df; }
      }
      throw new Error('not handled: ' + f);
    };

    // translate every variable
    var tr = new Translator(m), bad = {};
    m.vars.forEach(function (v) {
      try {
        if (v.kind === 'unsupported') throw new Error(v.why);
        if (v.kind === 'stock') { v.rateM = tr.tr(v.rate); v.initM = tr.tr(v.init); }
        else if (v.kind === 'aux') v.exprM = tr.tr(v.expr);
      } catch (e) { bad[v.id] = true; v.error = e.message; m.problems.push({ kind: 'variable', name: v.name, what: e.message }); }
    });

    // parse with math.js, find what each expression reads, compile it
    var known = {};
    m.vars.concat(m.hidden).forEach(function (v) { if (v.kind !== 'table') known[v.id] = v; });
    function prep(src, owner) {
      var node = math.parse(src), deps = {};
      node.traverse(function (n, path, parent) {
        if (n.isSymbolNode && !(parent && parent.isFunctionNode && path === 'fn') && known[n.name]) deps[n.name] = true;
      });
      return { code: node.compile(), deps: Object.keys(deps), text: src, owner: owner };
    }
    m.vars.concat(m.hidden).forEach(function (v) {
      if (bad[v.id] || v.kind === 'table') return;
      try {
        if (v.exprM != null) v.expr_ = prep(v.exprM, v);
        if (v.rateM != null) v.rate_ = prep(v.rateM, v);
        if (v.initM != null) v.init_ = prep(v.initM, v);
        if (v.inM != null) v.in_ = prep(v.inM, v);
        if (v.delayM != null) v.delay_ = prep(v.delayM, v);
      } catch (e) {
        bad[v.id] = true; v.error = e.message;
        m.problems.push({ kind: 'variable', name: v.name || 'a hidden part', what: e.message });
      }
    });
    // anything that reads a broken variable cannot run either
    var changed = true;
    while (changed) {
      changed = false;
      m.vars.concat(m.hidden).forEach(function (v) {
        if (bad[v.id] || v.kind === 'table') return;
        var all = [].concat(v.expr_ ? v.expr_.deps : [], v.rate_ ? v.rate_.deps : [], v.init_ ? v.init_.deps : [], v.in_ ? v.in_.deps : [], v.delay_ ? v.delay_.deps : []);
        var hit = all.filter(function (d) { return bad[d]; })[0];
        if (hit) { bad[v.id] = true; v.error = 'reads ' + (known[hit].name || 'a broken part'); changed = true; }
      });
    }
    m.bad = bad;
    m.runnable = !Object.keys(bad).length && !read.problems.length;
    var fnList = Object.keys(m.unsupportedFns);
    if (fnList.length) m.problems.unshift({ kind: 'unsupported', what: 'functions not handled yet: ' + fnList.join(', ') });

    // the orders things are worked out in
    function order(nodes, depsOf, label) {
      var seen = {}, temp = {}, out = [];
      function visit(v, chain) {
        if (seen[v.id]) return;
        if (temp[v.id]) {
          var cyc = chain.slice(chain.indexOf(v.id)).map(function (id) { return known[id].name || 'a hidden part'; });
          throw new Error(label + ': these variables depend on each other with no stock between them: ' + cyc.join(' → '));
        }
        temp[v.id] = true;
        depsOf(v).forEach(function (d) { if (nodesById[d]) visit(nodesById[d], chain.concat(v.id)); });
        temp[v.id] = false; seen[v.id] = true; out.push(v);
      }
      var nodesById = {}; nodes.forEach(function (v) { nodesById[v.id] = v; });
      nodes.forEach(function (v) { visit(v, []); });
      return out;
    }
    var live = m.vars.concat(m.hidden).filter(function (v) { return !bad[v.id] && v.kind !== 'table' && v.kind !== 'unsupported'; });
    if (m.runnable) {
      try {
        m.initOrder = order(live, function (v) {
          if (v.kind === 'stock') return v.init_.deps;
          if (v.kind === 'fixed') return v.init_.deps.concat(v.delay_.deps);
          if (v.kind === 'aux' && v.init_) return v.init_.deps;
          return v.expr_.deps;
        }, 'At the start');
        m.stepOrder = order(live.filter(function (v) { return v.kind === 'aux'; }), function (v) { return v.expr_.deps; }, 'While running');
      } catch (e) { m.runnable = false; m.problems.push({ kind: 'loop', what: e.message }); }
    }
    m.stocks = live.filter(function (v) { return v.kind === 'stock'; });
    m.fixed = live.filter(function (v) { return v.kind === 'fixed'; });
    m.constants = m.vars.filter(function (v) {
      return v.kind === 'aux' && !v.control && v.expr_ && !v.expr_.deps.length && /^-?[\d.]+(e[-+]?\d+)?$/i.test(v.expr.trim());
    });
    m.control = {};
    m.run = function (opts) { return run(m, opts || {}); };
    return m;
  }

  // ── 4. run ─────────────────────────────────────────────────────────────────
  function run(m, opts) {
    if (!m.runnable) throw new Error('This model cannot run yet: ' + m.problems.map(function (p) { return (p.name ? p.name + ': ' : '') + p.what; }).join('; '));
    // clock.t is the time being evaluated (it moves through the RK4 sub-steps);
    // clock.step is the start of the current step. STEP, PULSE and PULSE TRAIN
    // read clock.step, so they hold one value for a whole step, as Vensim does:
    // checked against Vensim PLE 10.3.1 RK4 on hare-lynx.mdl, Nov 2026.
    var S = {}, clock = { t: 0, step: 0, dt: 1 }, seed = 1;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    var F = {
      F_MIN: Math.min, F_MAX: Math.max, F_ABS: Math.abs, F_EXP: Math.exp, F_LN: Math.log,
      F_LOG: function (x, b) { return Math.log(x) / Math.log(b == null ? 10 : b); },
      F_SQRT: Math.sqrt, F_SIN: Math.sin, F_COS: Math.cos, F_TAN: Math.tan, F_ASIN: Math.asin, F_ACOS: Math.acos, F_ATAN: Math.atan,
      F_TANH: Math.tanh, F_SINH: Math.sinh, F_COSH: Math.cosh,
      F_INT: function (x) { return Math.trunc(x); },
      F_MOD: function (a, b) { return a - b * Math.floor(a / b); },
      F_POW: Math.pow, F_SIGN: Math.sign,
      F_ZIDZ: function (a, b) { return b === 0 ? 0 : a / b; },
      F_XIDZ: function (a, b, x) { return b === 0 ? x : a / b; },
      F_QUANTUM: function (a, q) { return q <= 0 ? a : q * Math.trunc(a / q); },
      F_STEP: function (h, st) { return clock.step + clock.dt / 2 > st ? h : 0; },
      F_PULSE: function (st, w) { var t = clock.step + clock.dt / 2; return t > st && t < st + Math.max(w, clock.dt) ? 1 : 0; },
      F_PULSE_TRAIN: function (st, w, every, end) {
        var t = clock.step + clock.dt / 2; if (t < st || t > end) return 0;
        var into = (t - st) % every; return into < Math.max(w, clock.dt) ? 1 : 0;
      },
      F_RAMP: function (slope, st, end) {
        var t = clock.t; if (t <= st) return 0;
        return slope * (Math.min(t, end == null ? Infinity : end) - st);
      },
      F_RANDOM_UNIFORM: function (lo, hi, sd) { return lo + (hi - lo) * rand(); },
      F_RANDOM_NORMAL: function (lo, hi, mean, sd) {
        var u = rand() || 1e-12, v = rand(), z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
        return Math.min(hi, Math.max(lo, mean + sd * z));
      }
    };
    Object.keys(F).forEach(function (k) { S[k] = F[k]; });
    Object.keys(m.tables).forEach(function (k) { S[k] = m.tables[k]; });
    var over = {};
    Object.keys(opts.overrides || {}).forEach(function (name) {
      var v = m.byKey[nameKey(name)];
      if (v && isFinite(+opts.overrides[name])) over[v.id] = +opts.overrides[name];
    });
    function ev(c) { return +c.code.evaluate(S); }
    function valOf(v, phase) {
      if (over[v.id] != null) return over[v.id];
      if (phase === 'init' && v.init_ && v.kind === 'aux') return ev(v.init_);
      return ev(v.expr_);
    }

    // start: the control settings first, then everything at the initial time
    var byKey = m.byKey;
    function ctl(key, dflt) { var v = byKey[key]; return v && v.expr_ && !v.expr_.deps.length ? ev(v.expr_) : dflt; }
    var t0 = ctl('initial time', 0);
    S.T_ = t0; clock.t = t0; clock.step = t0;
    var dt0 = ctl('time step', 1);
    clock.dt = dt0;
    m.initOrder.forEach(function (v) {
      if (v.kind === 'stock') S[v.id] = ev(v.init_);
      else if (v.kind === 'initial') S[v.id] = ev(v.expr_);
      else if (v.kind === 'fixed') {
        var n = Math.max(1, Math.round(ev(v.delay_) / dt0)), i0 = ev(v.init_);
        v.queue = []; for (var q = 0; q < n; q++) v.queue.push(i0);
        S[v.id] = v.queue[0];
      } else S[v.id] = valOf(v, 'init');
    });
    var idOf = function (k) { return byKey[k] && byKey[k].id; };
    var tf = opts.final != null ? +opts.final : (idOf('final time') ? S[idOf('final time')] : 100);
    var dt = opts.dt != null ? +opts.dt : (idOf('time step') ? S[idOf('time step')] : 1);
    var saveper = idOf('saveper') ? S[idOf('saveper')] : dt;
    if (opts.dt != null) saveper = Math.max(saveper, dt);
    if (!(dt > 0)) throw new Error('TIME STEP must be more than 0');
    clock.dt = dt;
    m.control = { initial: t0, final: tf, dt: dt, saveper: saveper };

    var shown = m.vars.filter(function (v) { return !m.bad[v.id] && (v.kind === 'aux' || v.kind === 'stock'); });
    var res = { time: [], series: {}, names: shown.map(function (v) { return v.name; }), control: m.control };
    shown.forEach(function (v) { res.series[v.name] = []; });
    function record() { res.time.push(+S.T_.toFixed(10)); shown.forEach(function (v) { res.series[v.name].push(S[v.id]); }); }

    var stocks = m.stocks, aux = m.stepOrder, fixed = m.fixed;
    function auxAt(t) { S.T_ = t; clock.t = t; aux.forEach(function (v) { S[v.id] = valOf(v, 'step'); }); }
    function rates() { return stocks.map(function (v) { return ev(v.rate_); }); }

    var steps = Math.round((tf - t0) / dt), every = Math.max(1, Math.round(saveper / dt));
    var rk4 = opts.method === 'rk4';
    if (steps > 2e6) throw new Error('too many steps (' + steps + '): make TIME STEP bigger');
    for (var k = 0; k <= steps; k++) {
      var t = t0 + k * dt;
      clock.step = t;
      auxAt(t);
      if (k % every === 0 || k === steps) record();
      if (k === steps) break;
      var x0 = stocks.map(function (v) { return S[v.id]; }), r1 = rates(), fin = fixed.map(function (v) { return ev(v.in_); });
      if (!rk4) {
        stocks.forEach(function (v, j) { S[v.id] = x0[j] + dt * r1[j]; });
      } else {
        var set = function (r, h) { stocks.forEach(function (v, j) { S[v.id] = x0[j] + h * r[j]; }); };
        set(r1, dt / 2); auxAt(t + dt / 2); var r2 = rates();
        set(r2, dt / 2); auxAt(t + dt / 2); var r3 = rates();
        set(r3, dt); auxAt(t + dt); var r4 = rates();
        stocks.forEach(function (v, j) { S[v.id] = x0[j] + dt / 6 * (r1[j] + 2 * r2[j] + 2 * r3[j] + r4[j]); });
      }
      fixed.forEach(function (v, j) { v.queue.push(fin[j]); v.queue.shift(); S[v.id] = v.queue[0]; });
    }
    return res;
  }

  var api = { compile: compile, readEquations: readEquations, parseTable: parseTable, nameKey: nameKey, version: '0.1.1' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RCNSD = api;
})(typeof window !== 'undefined' ? window : this);
  // END rcn-sd-engine.js

  // BEGIN rcn-sd-sketch.js — pasted from tools/rcn-sd-sketch.js by build.js. Edit that file, never this block.
/*
 * rcn-sd-sketch.js — draw a Vensim model's sketch as SVG, put the run's values
 * on it, and light it for a walk.
 *
 * Shared by tools/rcn-sd.html (pasted in by tools/paste-sd-engine.js) and the
 * FedWiki plugin wiki-plugin-rcnsd (copied in by its build.js), so a model
 * looks and walks the same in both. Edit this file, never a pasted copy.
 * Needs tools/rcn-mdl.js (RCNMdl, reads the sketch) and tools/rcn-sd-engine.js
 * (RCNSD, the model) loaded first.
 *
 *   var sk = RCNSDSketch.draw(svg, doc, viewIndex, model, { onThing: fn(g, name, node) })
 *   sk.bounds                  {x, y, w, h} of everything drawn, padded
 *   sk.values(result, k, look) numbers, stock sparklines and dots at saved time k;
 *                              look = { color: fn(name) -> css colour, selected: fn(name) -> bool }
 *                              look.levels = true colours ranged things by level (e-VSM aggregator colours)
 *   sk.paint(z, edit)          z = RCNSDSketch.litSets(walk, k): lit / half lit / faint; null clears
 *   sk.nodes, sk.els           what was drawn
 *   RCNSDSketch.css            the styles; RCNSDSketch.injectCss(document) adds them once
 *
 * Colours come from CSS variables (--fg, --surface, --muted, --accent, --pipe,
 * --arrow, --cloud, --stock-fill, --stock-line, --accent-soft) when a page
 * sets them, and from light defaults when it doesn't (a wiki page).
 *
 * Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
 */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  var CSS = [
    '.rcnsd-sketch text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;fill:var(--fg,#1d2420);stroke:var(--surface,#fff);stroke-width:3.5px;stroke-linejoin:round;paint-order:stroke}',
    '.rcnsd-sketch .v-name{font-size:12px}',
    '.rcnsd-sketch .v-val{font-size:11px;fill:var(--muted,#5d6862);font-variant-numeric:tabular-nums}',
    '.rcnsd-sketch .v{cursor:pointer}',
    '.rcnsd-sketch .v .hit{fill:transparent;stroke:none}',
    '.rcnsd-sketch .v:hover .hit{fill:var(--accent-soft,#e2efe9)}',
    '.rcnsd-sketch .v.sel .v-name{font-weight:700}',
    '.rcnsd-sketch .stock rect.box{fill:var(--stock-fill,#eef4fb);stroke:var(--stock-line,#1f3b5c);stroke-width:1.5}',
    '.rcnsd-sketch .v.sel rect.box{stroke-width:3}',
    '.rcnsd-sketch .spark{fill:none;stroke-width:1.5}',
    '.rcnsd-sketch .spark-dot{stroke:var(--surface,#fff);stroke-width:1.5}',
    '.rcnsd-sketch .pipe-out{fill:none;stroke:var(--pipe,#33414f);stroke-width:6;stroke-linejoin:round}',
    '.rcnsd-sketch .pipe-in{fill:none;stroke:var(--surface,#fff);stroke-width:2.5;stroke-linejoin:round}',
    '.rcnsd-sketch .pipe-head{fill:var(--pipe,#33414f)}',
    '.rcnsd-sketch .valve{fill:var(--surface,#fff);stroke:var(--pipe,#33414f);stroke-width:1.5}',
    '.rcnsd-sketch .conn{fill:none;stroke:var(--arrow,#6b7f95);stroke-width:1.1}',
    '.rcnsd-sketch .conn-head{fill:var(--arrow,#6b7f95)}',
    '.rcnsd-sketch .cloud{fill:var(--surface,#fff);stroke:var(--cloud,#8a97a5);stroke-width:1.3}',
    '.rcnsd-sketch .sign{font-size:12px;font-weight:700;fill:var(--arrow,#6b7f95)}',
    '.rcnsd-sketch .comment{font-size:12px;fill:var(--muted,#5d6862)}',
    '.rcnsd-sketch .shadow .v-name{fill:var(--muted,#5d6862)}',
    '.rcnsd-sketch .w-el,.rcnsd-sketch .v{transition:opacity .35s}',
    '.rcnsd-sketch .v.w-new .v-name{fill:var(--accent,#2f6f5e)}',
    '.rcnsd-sketch .v.w-new rect.box{stroke:var(--accent,#2f6f5e);stroke-width:3}'
  ].join('\n');
  function injectCss(doc) {
    doc = doc || document;
    if (doc.getElementById('rcnsd-sketch-css')) return;
    var s = doc.createElement('style'); s.id = 'rcnsd-sketch-css'; s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }

  // ── small helpers ──
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function int(s) { var n = parseInt(s, 10); return isFinite(n) ? n : 0; }
  function cleanName(s) {
    s = String(s || '').trim();
    if (s.length > 1 && s[0] === '"' && s[s.length - 1] === '"') s = s.slice(1, -1).replace(/\\"/g, '"');
    return s.replace(/\\n/g, ' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function wrap(text, maxW, size) {
    var per = Math.max(4, Math.floor(maxW / (size * 0.55))), words = text.split(' '), lines = [], cur = '';
    words.forEach(function (w) {
      if (!cur) cur = w;
      else if ((cur + ' ' + w).length <= per) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function textBlock(parent, lines, x, y, cls, lh) {
    lh = lh || 14;
    var t = el('text', { x: x, y: y - (lines.length - 1) * lh / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: cls }, parent);
    lines.forEach(function (l, i) { var s = el('tspan', { x: x, dy: i ? lh : 0 }, t); s.textContent = l; });
    return t;
  }
  function pointsOf(f) {
    return (f.slice(13).join(',').match(/\((-?[\d.]+),(-?[\d.]+)\)/g) || []).map(function (p) {
      var m = /\((-?[\d.]+),(-?[\d.]+)\)/.exec(p); return [+m[1], +m[2]];
    });
  }
  function boxOf(n) {
    if (n.shape === 'stock') return { x: n.x, y: n.y, w: Math.max(n.w, 40), h: Math.max(n.h, 22) };
    if (n.shape === 'valve') return { x: n.x, y: n.y, w: 9, h: 9 };
    if (n.shape === 'cloud') return { x: n.x, y: n.y, w: 17, h: 11 };
    return { x: n.x, y: n.y, w: n.w + 2, h: n.h + 2 };
  }
  function insideBox(p, n) { var b = boxOf(n); return Math.abs(p[0] - b.x) < b.w && Math.abs(p[1] - b.y) < b.h; }
  // where a pipe coming from p meets the edge of n: straight across if p lines up with the box
  function edgePoint(p, n) {
    var b = boxOf(n);
    if (Math.abs(p[0] - b.x) <= b.w) return [p[0], p[1] < b.y ? b.y - b.h : b.y + b.h];
    if (Math.abs(p[1] - b.y) <= b.h) return [p[0] < b.x ? b.x - b.w : b.x + b.w, p[1]];
    var dx = p[0] - b.x, dy = p[1] - b.y, s = Math.min(b.w / Math.abs(dx || 1e-9), b.h / Math.abs(dy || 1e-9));
    return [b.x + dx * s, b.y + dy * s];
  }
  // Vensim keeps one point ON a connector's arc: draw the circle through the three points
  function arcPoints(A, P, B) {
    var ax = A[0], ay = A[1], bx = P[0], by = P[1], cx = B[0], cy = B[1];
    var d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-6) return [A, B];
    var ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
    var uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    var r = Math.hypot(ax - ux, ay - uy);
    if (r > 1e5) return [A, B];
    var t1 = Math.atan2(ay - uy, ax - ux), t2 = Math.atan2(by - uy, bx - ux), t3 = Math.atan2(cy - uy, cx - ux);
    function norm(t) { while (t < 0) t += 2 * Math.PI; while (t >= 2 * Math.PI) t -= 2 * Math.PI; return t; }
    var ccw = norm(t2 - t1) < norm(t3 - t1);   // going counter-clockwise from A meets P before B
    var span = ccw ? norm(t3 - t1) : -norm(t1 - t3);
    var out = [], n = 40;
    for (var i = 0; i <= n; i++) { var t = t1 + span * i / n; out.push([ux + r * Math.cos(t), uy + r * Math.sin(t)]); }
    return out;
  }
  function clipTo(line, a, b) {
    var i = 0, j = line.length - 1;
    while (i < j && insideBox(line[i], a)) i++;
    while (j > i && insideBox(line[j], b)) j--;
    return line.slice(i, j + 1);
  }
  function arrowHead(parent, from, to, kind, size) {
    var dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    var bx = to[0] - ux * size, by = to[1] - uy * size, w = size * 0.5;
    el('path', { d: 'M' + to[0] + ',' + to[1] + ' L' + (bx - uy * w) + ',' + (by + ux * w) + ' L' + (bx + uy * w) + ',' + (by - ux * w) + ' Z',
                 class: kind === 'pipe' ? 'pipe-head' : 'conn-head' }, parent);
  }
  function cloud(parent, x, y) {
    var d = 'M' + (x - 14) + ',' + (y + 6) +
      ' a6,6 0 0,1 2,-11 a7,7 0 0,1 12,-3 a6,6 0 0,1 10,2 a5,5 0 0,1 3,9 a5,5 0 0,1 -5,6 h-18 a5,5 0 0,1 -4,-3 z';
    return el('path', { d: d, class: 'cloud w-el' }, parent);
  }
  var fmt4 = (typeof Intl !== 'undefined') ? new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 }) : null;
  function num(v) {
    if (v == null || !isFinite(v)) return v == null ? '' : String(v);
    if (Math.abs(v) >= 1e9 || (Math.abs(v) < 1e-4 && v !== 0)) return v.toExponential(2);
    return fmt4 ? fmt4.format(v) : String(+v.toPrecision(4));
  }

  // the e-VSM aggregator's state colours (tools/evsm-aggregator.html NODE_COLORS), and light tints of them
  var LEVEL = { go: '#4a9a5a', caution: '#d4a020', stop: '#c04030' };
  var LEVEL_TINT = { go: '#dcefe0', caution: '#f7ebc8', stop: '#f4d5cf' };

  // ── draw one view ──
  function draw(svg, doc, vi, model, opts) {
    opts = opts || {};
    var nameKey = root.RCNSD.nameKey;
    svg.innerHTML = '';
    svg.classList.add('rcnsd-sketch');
    var NODES = {}, ELS = [], THINGS = [];
    var gPipes = el('g', {}, svg), gConn = el('g', {}, svg), gNodes = el('g', {}, svg);
    var view = doc && doc.views[vi || 0];
    if (!view) return { nodes: NODES, els: ELS, things: THINGS, bounds: { x: 0, y: 0, w: 400, h: 200 }, values: function () {}, paint: function () {} };
    var recs = view.records;
    // which variable record names each valve, and which records are pipe ends
    var flowOfValve = {}, isFlowWord = {}, pipeEnd = {};
    recs.forEach(function (r, k) {
      if (r.type === 11) {
        for (var j = k + 1; j < Math.min(recs.length, k + 4); j++) {
          var nx = recs[j];
          if (nx.type === 10 && (int(nx.f[7]) & 32)) { flowOfValve[r.f[1]] = nx; isFlowWord[nx.f[1]] = r.f[1]; break; }
          if (nx.type === 11) break;
        }
      }
      if (r.type === 1 && (int(r.f[4]) === 4 || int(r.f[4]) === 100)) pipeEnd[r.f[3]] = true;
    });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function grow(x, y, w, h) { minX = Math.min(minX, x - w); maxX = Math.max(maxX, x + w); minY = Math.min(minY, y - h); maxY = Math.max(maxY, y + h); }
    recs.forEach(function (r) {
      if (r.type !== 10 && r.type !== 11 && r.type !== 12) return;
      var f = r.f, x = +f[3] || 0, y = +f[4] || 0, w = +f[5] || 20, h = +f[6] || 10;
      var n = { id: f[1], x: x, y: y, w: w, h: h, type: r.type };
      if (r.type === 10) {
        n.name = cleanName(f[2]); n.key = nameKey(f[2]);
        var v = model && model.byKey[n.key];
        n.shape = (v && v.kind === 'stock') || pipeEnd[f[1]] ? 'stock' : isFlowWord[f[1]] ? 'flowword' : 'aux';
        n.shadow = !(int(f[8]) & 1) && n.shape !== 'flowword';
      } else if (r.type === 11) { n.shape = 'valve'; n.w = 9; n.h = 9; var fw = flowOfValve[f[1]]; if (fw) { n.key = nameKey(fw.f[2]); n.name = cleanName(fw.f[2]); } }
      else if (cleanName(f[2]) === '48') { n.shape = 'cloud'; n.w = 16; n.h = 10; }
      else if (r.text && r.text.trim()) { n.shape = 'comment'; n.text = r.text.replace(/\\n/g, ' ').trim(); }
      else return;
      NODES[f[1]] = n; grow(n.x, n.y, Math.max(n.w, 20), Math.max(n.h, 12) + 14);
    });

    // pipes first, so stocks and valves sit on top of them
    recs.forEach(function (r) {
      if (r.type !== 1) return;
      var f = r.f, shape = int(f[4]);
      if (shape !== 4 && shape !== 100) return;
      var a = NODES[f[2]], b = NODES[f[3]];
      if (!a || !b) return;
      var pts = pointsOf(f).filter(function (p) { return !(p[0] === 0 && p[1] === 0); });
      var path = [[a.x, a.y]].concat(pts);
      var last = path[path.length - 1], end = edgePoint(last, b);
      // if the last stored point sits inside the box, aim from the one before it
      if (insideBox(last, b) && path.length > 1) { path.pop(); end = edgePoint(path[path.length - 1], b); }
      path.push(end);
      var d = 'M' + path.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' L');
      var gp = el('g', { class: 'w-el' }, gPipes);
      el('path', { d: d, class: 'pipe-out' }, gp);
      el('path', { d: d, class: 'pipe-in' }, gp);
      if (shape === 4) arrowHead(gp, path[path.length - 2], end, 'pipe', 11);
      ELS.push({ el: gp, kind: 'pipe', a: a, b: b });
    });

    // connectors
    recs.forEach(function (r) {
      if (r.type !== 1) return;
      var f = r.f, shape = int(f[4]);
      if (shape === 4 || shape === 100) return;
      var a = NODES[f[2]], b = NODES[f[3]];
      if (!a || !b || a === b) return;
      var A = [a.x, a.y], B = [b.x, b.y];
      var p = pointsOf(f)[0];
      var line = (p && !(p[0] === 0 && p[1] === 0)) ? arcPoints(A, p, B) : [A, B];
      // a straight arrow: enough points along it that trimming off the ends inside
      // the two boxes still leaves a line (three points left only the middle one)
      if (line.length === 2) { line = []; for (var s = 0; s <= 40; s++) line.push([A[0] + (B[0] - A[0]) * s / 40, A[1] + (B[1] - A[1]) * s / 40]); }
      line = clipTo(line, a, b);
      if (line.length < 2) return;
      var gc = el('g', { class: 'w-el' }, gConn);
      ELS.push({ el: gc, kind: 'conn', a: a, b: b });
      el('path', { d: 'M' + line.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' L'), class: 'conn' }, gc);
      arrowHead(gc, line[line.length - 2], line[line.length - 1], 'conn', 7);
      // the same sign rule as the Graph Tool's import (tools/rcn-mdl.js arrowSign)
      var sg = (typeof RCNMdl !== 'undefined' && RCNMdl.arrowSign) ? RCNMdl.arrowSign(doc, view, f)
             : ({ 43: '+', 45: '-', 83: '+', 79: '-', 63: '?' }[int(f[6])] || 'none');
      var sign = sg === 'none' ? '' : sg === '-' ? '\u2212' : sg;
      if (sign) {
        var e = line[line.length - 1], pr = line[Math.max(0, line.length - 4)];
        var dx = e[0] - pr[0], dy = e[1] - pr[1], L = Math.hypot(dx, dy) || 1;
        var t = el('text', { x: e[0] - dx / L * 12 - dy / L * 9, y: e[1] - dy / L * 12 + dx / L * 9, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'sign' }, gc);
        t.textContent = sign;
      }
    });

    // the things themselves
    function thing(parent, n) {
      var v = model && model.byKey[n.key];
      var name = v ? v.name : n.name;
      var g = el('g', { class: 'v ' + n.shape + (n.shadow ? ' shadow' : ''), 'data-name': name, tabindex: 0 }, parent);
      g.__name = name; g.__node = n;
      if (n.shape === 'stock') {
        var w = Math.max(n.w, 40), h = Math.max(n.h, 22);
        g.__box = el('rect', { x: n.x - w, y: n.y - h, width: 2 * w, height: 2 * h, rx: 2, class: 'box' }, g);
        var lines = wrap(name, 2 * w - 8, 12);
        textBlock(g, lines, n.x, n.y - h + 6 + lines.length * 7, 'v-name');
        g.__spark = el('polyline', { class: 'spark', points: '' }, g);
        g.__spark.__box = { x: n.x - w + 6, y: n.y + h - 22, w: 2 * w - 12, h: 15 };
        g.__dot = el('circle', { class: 'spark-dot', r: 0 }, g);
        g.__val = el('text', { x: n.x + w - 4, y: n.y + h + 12, 'text-anchor': 'end', class: 'v-val' }, g);
      } else {
        var label = n.shadow ? '<' + name + '>' : name;
        var ls = wrap(label, Math.max(2 * n.w, 70), 12);
        el('rect', { class: 'hit', x: n.x - n.w - 4, y: n.y - n.h - 3, width: 2 * n.w + 8, height: 2 * n.h + 18, rx: 4 }, g);
        textBlock(g, ls, n.x, n.y, 'v-name');
        g.__val = el('text', { x: n.x, y: n.y + ls.length * 7 + 7, 'text-anchor': 'middle', class: 'v-val' }, g);
      }
      THINGS.push(g);
      if (opts.onThing) opts.onThing(g, name, n);
      return g;
    }
    Object.keys(NODES).forEach(function (id) {
      var n = NODES[id];
      if (n.shape === 'cloud') { ELS.push({ el: cloud(gNodes, n.x, n.y), kind: 'cloud', n: n }); return; }
      if (n.shape === 'comment') { ELS.push({ el: textBlock(gNodes, wrap(n.text, n.w * 2, 12), n.x, n.y, 'comment'), kind: 'comment', n: n }); return; }
      if (n.shape === 'valve') {
        var gv = el('g', { class: 'w-el' }, gNodes);
        el('path', { d: 'M' + (n.x - 7) + ',' + (n.y - 8) + ' L' + (n.x + 7) + ',' + (n.y + 8) + ' L' + (n.x + 7) + ',' + (n.y - 8) + ' L' + (n.x - 7) + ',' + (n.y + 8) + ' Z', class: 'valve' }, gv);
        ELS.push({ el: gv, kind: 'valve', n: n });
        return;
      }
      if (n.shape === 'flowword' || n.shape === 'aux' || n.shape === 'stock') ELS.push({ el: thing(gNodes, n), kind: 'thing', n: n });
    });

    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 400; maxY = 300; }
    var pad = 30;
    var bounds = { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };

    // numbers, sparklines and dots at saved time k
    // Colour by level (only when look.levels is true): anything whose units give a [min, max]
    // range is coloured by where its value sits in that range, with the e-VSM aggregator's
    // colours and thresholds (60% or more green, 40 to 60% amber, under 40% red). A flow takes
    // the colour of the lowest ranged non-stock thing it reads (its knobs): in e-VSM terms, how
    // well the arrow works. Stocks it reads show their own level on the stock.
    var byId = {};
    if (model && model.vars) model.vars.forEach(function (v) { byId[v.id] = v; });
    function levelAt(v, result, k) {
      if (!v || !v.range || v.range[0] == null || v.range[1] == null) return null;
      var s = result && result.series[v.name], x = s ? s[k] : null;
      if (x == null || !isFinite(x)) return null;
      var f = (x - v.range[0]) / ((v.range[1] - v.range[0]) || 1);
      return f >= 0.6 ? 'go' : f >= 0.4 ? 'caution' : 'stop';
    }
    var RANK = { stop: 0, caution: 1, go: 2 };
    function flowLevel(v, result, k) {
      if (!v || !v.expr_) return null;
      var worst = null;
      v.expr_.deps.forEach(function (id) {
        if (byId[id] && byId[id].kind === 'stock') return;   // a stock's level shows on the stock; the arrow shows its own knobs
        var b = levelAt(byId[id], result, k);
        if (b && (worst === null || RANK[b] < RANK[worst])) worst = b;
      });
      return worst;
    }
    function levelOf(name, result, k) {
      var v = model && model.byKey[nameKey(name)];
      return levelAt(v, result, k) || (isFlow(name) ? flowLevel(v, result, k) : null);
    }

    function values(result, k, look) {
      look = look || {};
      var on = !!look.levels;
      ELS.forEach(function (e) {   // valves and the pipes either side of them
        var n = e.kind === 'valve' ? e.n : e.kind === 'pipe' ? (e.a.shape === 'valve' ? e.a : e.b.shape === 'valve' ? e.b : null) : null;
        if (!n) return;
        var lv = on && n.name ? levelOf(n.name, result, k) : null;
        if (e.kind === 'valve') { var vp = e.el.querySelector('path.valve'); if (vp) vp.style.fill = lv ? LEVEL[lv] : ''; }
        else { var pin = e.el.querySelector('path.pipe-in'); if (pin) pin.style.stroke = lv ? LEVEL_TINT[lv] : ''; }
      });
      THINGS.forEach(function (g) {
        var name = g.__name, s = result && result.series[name];
        var sel = look.selected ? look.selected(name) : false;
        g.classList.toggle('sel', !!sel);
        if (g.__val) g.__val.textContent = s ? num(s[k]) : '';
        var lv = on ? levelOf(name, result, k) : null;
        g.__level = lv;
        if (g.__val) { g.__val.style.fill = lv ? LEVEL[lv] : ''; g.__val.style.fontWeight = lv ? '700' : ''; }
        var box = g.__box;
        if (box) { box.style.fill = lv ? LEVEL_TINT[lv] : ''; box.style.stroke = lv ? LEVEL[lv] : ''; box.style.strokeWidth = lv ? '2.5' : ''; }
        if (!g.__spark) return;
        var b = g.__spark.__box, color = look.color ? look.color(name, sel) : '#5d6862';
        if (!s || !s.length) { g.__spark.setAttribute('points', ''); g.__dot.setAttribute('r', 0); return; }
        var lo = Infinity, hi = -Infinity;
        for (var i = 0; i < s.length; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
        var span = hi - lo || 1;
        var X = function (j) { return b.x + b.w * j / Math.max(1, s.length - 1); };
        var Y = function (v) { return b.y + b.h - b.h * (v - lo) / span; };
        g.__spark.setAttribute('points', s.map(function (v, j) { return X(j).toFixed(1) + ',' + Y(v).toFixed(1); }).join(' '));
        g.__spark.setAttribute('stroke', color);
        g.__dot.setAttribute('cx', X(k)); g.__dot.setAttribute('cy', Y(s[k])); g.__dot.setAttribute('r', 3); g.__dot.setAttribute('fill', color);
      });
    }

    // a walk's lighting: 2 lit, 1 half lit (seen at an earlier step), 0 faint
    function paint(z, edit) {
      ELS.forEach(function (e) { e.el.style.opacity = ''; if (e.el.classList) e.el.classList.remove('w-new'); });
      if (!z) return;
      var op = edit ? { 2: 1, 1: 0.45, 0: 0.22 } : { 2: 1, 1: 0.38, 0: 0.09 };
      function ks(k) { return z.all ? 2 : !k ? 0 : z.lit[k] ? 2 : z.seen[k] ? 1 : 0; }
      var cloudState = {};
      function ns(n) { return n.shape === 'cloud' ? (cloudState[n.id] || 0) : n.shape === 'comment' ? (z.all ? 2 : 0) : ks(n.key); }
      ELS.forEach(function (e) {
        if (e.kind !== 'pipe') return;
        var va = ks(e.a.key);
        e.state = e.b.shape === 'cloud' ? va : Math.min(va, ns(e.b));
        if (e.b.shape === 'cloud') cloudState[e.b.id] = Math.max(cloudState[e.b.id] || 0, va);
        if (e.a.shape === 'cloud') cloudState[e.a.id] = Math.max(cloudState[e.a.id] || 0, ks(e.b.key));
      });
      ELS.forEach(function (e) {
        var st = e.kind === 'pipe' ? e.state : e.kind === 'conn' ? Math.min(ns(e.a), ns(e.b)) : ns(e.n);
        e.el.style.opacity = op[st];
        if (e.kind === 'thing' && !z.all && z.fresh[e.n.key]) e.el.classList.add('w-new');
      });
    }

    function isFlow(name) {
      var key = nameKey(name);
      return Object.keys(NODES).some(function (id) { return NODES[id].shape === 'valve' && NODES[id].key === key; });
    }

    return { nodes: NODES, els: ELS, things: THINGS, bounds: bounds, values: values, paint: paint, isFlow: isFlow };
  }

  // which names a walk lights at step k: this step's names lit, earlier steps' names
  // half lit ("seen"), names lit for the first time "fresh"; an all-step lights everything
  // and never counts as seen
  function litSets(walk, k) {
    if (!walk) return null;
    var nameKey = root.RCNSD.nameKey, lit = {}, seen = {}, fresh = {};
    walk.steps.forEach(function (st, i) {
      if (i > k || st.all) return;
      (st.names || []).forEach(function (n) { (i === k ? lit : seen)[nameKey(n)] = true; });
    });
    Object.keys(lit).forEach(function (key) { if (!seen[key]) fresh[key] = true; });
    var cur = walk.steps[k];
    return { lit: lit, seen: seen, fresh: fresh, all: !!(cur && cur.all) };
  }

  var api = { draw: draw, litSets: litSets, css: CSS, injectCss: injectCss, num: num, version: '0.1.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RCNSDSketch = api;
})(typeof window !== 'undefined' ? window : this);
  // END rcn-sd-sketch.js

  const RCNSD = window.RCNSD, RCNMdl = window.RCNMdl, Sketch = window.RCNSDSketch

  // Local wikis (localhost and *.localhost farm sites) get the working copy off the
  // sofi-proxy static server; everything else the shared copy beside the Graph Tool.
  const LOCAL = /(^|\.)localhost$/.test(window.location.hostname)
  const TOOL_URL = LOCAL
    ? 'http://localhost:8765/tools/rcn-sd.html'
    : 'https://marc.relocalizecreativity.net/assets/Drag/rcn-sd.html'
  const MATH_URL = 'https://cdnjs.cloudflare.com/ajax/libs/mathjs/12.4.2/math.min.js'
  const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948']

  // ── the words a reader sees ──
  const W = {
    title: 'RCN System Dynamics',
    empty: 'A stock-and-flow model that runs on the page.',
    emptyHow: 'Drop a Vensim <b>.mdl</b> file here, or open the tool and save a model back with <b>→ Save to wiki item</b>.',
    open: 'Open RCN System Dynamics ↗',
    edit: 'Open ↗',
    editTip: 'Open full size to view and edit',
    loading: 'Loading the model…',
    noMath: 'The model could not run: math.js did not load (it comes from cdnjs.cloudflare.com).',
    cannotRun: 'This model cannot run yet: ',
    at: 'Show the numbers at',
    hint: 'Click a name to graph it. Hover for its equation. Drag to move the drawing; + and − zoom.',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', zoomFit: 'Show the whole drawing', fit: 'Fit',
    walk: '▶ Walk',
    play: '▶', pause: '❚❚', prev: '◀', next: '▶|', close: '✕',
    voiceOn: '🔈', voiceOff: '🔇',
    count: (k, n) => 'Step ' + (k + 1) + ' of ' + n,
    ask: 'A question for the group',
    keys: 'Space plays · ← → step · Esc stops',
    end: 'End of the walk. ← to go back, Esc to stop.',
    over: 'Over to you. Press Space or ▶ to go on.',
    dropped: name => 'Opened ' + name + ' into this item.',
    walksAdded: n => n + ' walk' + (n === 1 ? '' : 's') + ' added to this item.',
    notMdl: 'That isn\'t a Vensim .mdl file or a walks file.',
    savedBack: 'Saved from RCN System Dynamics.',
    // writing walks on the page (the page's owner only)
    newWalk: '+ New walk',
    newWalkName: c => 'A walk through ' + c,
    editWalk: '✎ Edit walk',
    doneEdit: '✓ Done (save to page)',
    weSay: 'What to say at this step',
    weHow: 'Click names in the drawing to put them on the graph, then press "Light the names on the graph". Move the slider before "Show this time" or "Play the run up to this time".',
    weLight: 'Light the names on the graph',
    weAll: 'Light everything',
    weGraphs: 'Keep these graphs',
    weTime: 'Show this time',
    weRun: 'Play the run up to this time',
    weAsk: 'A question for the group',
    weAdd: '+ Step after this',
    weDel: 'Delete this step',
    weUp: '↑', weDown: '↓',
    weName: 'Walk name',
    weDelWalk: 'Delete this walk',
    weDelSure: 'Click "Delete this walk" again within 4 seconds to delete the whole walk.',
    weSaved: 'Saved to the page.',
    weSum: (lit, extra) => 'This step lights ' + lit + '.' + extra,
    weAllLit: 'everything',
    weNone: 'nothing yet',
    weTimeSum: t => ' Shows ' + t + '.',
    weRunSum: t => ' Plays the run to ' + t + '.',
    weGraphSum: g => ' Graphs ' + g + '.'
  }

  // ── math.js, once per page ──
  let mathP = null
  function needMath () {
    if (window.math) return Promise.resolve()
    if (!mathP) mathP = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = MATH_URL; s.onload = resolve
      s.onerror = () => { mathP = null; reject(new Error('math.js did not load')) }
      document.head.appendChild(s)
    })
    return mathP
  }

  function esc (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) }
  // Vensim writes dmnl (dimensionless) for a number with no unit: show it in words, with the meaning on hover
  const NO_UNIT_TIP = "dmnl is Vensim's short for dimensionless. The number has no unit. It is a ratio, a share or a multiplier, such as pollution compared with 1970. Often 1 means normal."
  const noUnit = u => /^(dmnl|dimensionless|1)$/i.test(String(u || '').trim())
  const unitHtml = u => { u = String(u || '').replace(/\s*\[.*$/, '').trim(); return noUnit(u) ? '<span title="' + esc(NO_UNIT_TIP) + '" style="border-bottom:1px dotted currentColor;cursor:help">no unit</span>' : esc(u) }
  const num = v => Sketch.num(v)
  const unitsOf = (model, name) => { const v = model.byKey[RCNSD.nameKey(name)]; return v && v.units ? v.units.replace(/\s*\[.*$/, '').trim() : '' }

  // ── the item's text: a caption, then the model in words (for search, and for a
  // wiki without this plugin) ──
  function describe (item) {
    const caption = String(item.text || '').split('\n')[0].trim() || (item.fileName || 'Model').replace(/\.mdl$/i, '')
    if (!item.mdl) return caption
    let vars = []
    try { vars = RCNSD.readEquations(item.mdl).vars } catch (e) {}
    const stocks = vars.filter(v => v.kind === 'stock')
    const flows = new Set()
    stocks.forEach(s => String(s.rate || '').split(/[+\-]/).forEach(p => {
      const k = RCNSD.nameKey(p.trim()); const v = vars.find(x => x.key === k); if (v && v.kind === 'aux') flows.add(v.name)
    }))
    const lines = [caption]
    if (stocks.length) lines.push('Stocks: ' + stocks.map(v => v.name).join(', ') + '.')
    if (flows.size) lines.push('Flows: ' + [...flows].join(', ') + '.')
    if (item.walks && item.walks.length) lines.push('Walks: ' + item.walks.map(w => w.name).join('; ') + '.')
    return lines.join('\n')
  }

  // ── drawing ──
  function emit ($item, item) {
    $item.empty()
    if (!item.mdl) {
      $item.append(`
        <div class="rcnsd-empty" style="background:#eee;padding:15px;text-align:center;border:2px dashed transparent">
          <p style="font-weight:bold;margin:0 0 6px">${W.title}</p>
          <p style="color:#666;font-size:.85em;margin:0 0 4px">${W.empty}</p>
          <p style="color:#666;font-size:.85em;margin:0 0 12px">${W.emptyHow}</p>
          <button class="rcnsd-open" style="cursor:pointer">${W.open}</button>
          <div class="rcnsd-msg" style="font-size:12px;color:#92400e;padding-top:6px"></div>
        </div>`)
      return
    }
    const caption = String(item.text || '').split('\n')[0].trim()
    $item.append(`
      <div class="rcnsd" style="background:#f5f5f5;padding:8px">
        ${caption ? `<div style="font-weight:600;font-size:14px;margin:0 0 4px">${esc(caption)}</div>` : ''}
        <div class="rcnsd-box" style="border:1px solid #ddd;background:#fff;position:relative">
          <svg class="rcnsd-svg" style="width:100%;height:300px;display:block" role="img" aria-label="Stock and flow drawing"></svg>
          <div class="rcnsd-status" style="position:absolute;left:8px;top:6px;font-size:12px;color:#64748b">${W.loading}</div>
          <div style="position:absolute;right:6px;top:6px;display:flex;gap:3px">
            <button class="rcnsd-zin" title="${W.zoomIn}" style="cursor:pointer;width:26px">+</button>
            <button class="rcnsd-zout" title="${W.zoomOut}" style="cursor:pointer;width:26px">−</button>
            <button class="rcnsd-zfit" title="${W.zoomFit}" style="cursor:pointer">${W.fit}</button>
          </div>
        </div>
        <div class="rcnsd-scrub" style="display:flex;gap:8px;align-items:center;font-size:12px;color:#475569;padding:6px 2px 0">
          <span>${W.at}</span><input type="range" class="rcnsd-range" min="0" max="0" value="0" style="flex:1"><b class="rcnsd-time" style="min-width:64px;text-align:right"></b>
        </div>
        <div class="rcnsd-info" style="font-size:12px;color:#475569;min-height:1.4em;padding:2px 2px 0">${W.hint}</div>
        <div class="rcnsd-charts"></div>
        <div class="rcnsd-walkbar" tabindex="0" style="outline:none"></div>
        <div style="padding:6px 0 0;display:flex;gap:6px;justify-content:center">
          <button class="rcnsd-edit" style="cursor:pointer" title="${W.editTip}">${W.edit}</button>
        </div>
        <div class="rcnsd-msg" style="font-size:12px;color:#92400e;padding-top:4px"></div>
      </div>`)
  }

  // ── a little line graph, one per kind of unit (never two scales on one graph) ──
  function charts ($item, st) {
    const box = $item.find('.rcnsd-charts')[0]
    if (!box) return
    const r = st.result, names = st.selected.filter(n => r && r.series[n])
    if (!names.length) { box.innerHTML = ''; return }
    const groups = []
    names.forEach(n => { const u = unitsOf(st.model, n); let g = groups.find(x => x.u === u); if (!g) groups.push(g = { u, names: [] }); g.names.push(n) })
    const Wd = 560, H = 120, L = 46, R = 120, T = 8, B = 20
    box.innerHTML = groups.map(g => {
      let lo = Infinity, hi = -Infinity
      g.names.forEach(n => r.series[n].forEach(v => { if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v) } }))
      if (lo > 0 && lo < hi * 0.5) lo = 0
      if (hi === lo) { hi = lo + 1 }
      const t0 = r.time[0], t1 = r.time[r.time.length - 1] || 1
      const X = t => L + (Wd - L - R) * (t - t0) / ((t1 - t0) || 1), Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo))
      // name each line at its right-hand end, nudged apart so the names don't overlap
      const ends = g.names.map(n => ({ n, y: Y(r.series[n][r.series[n].length - 1]) + 4 })).sort((a, b) => a.y - b.y)
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 11) ends[i].y = ends[i - 1].y + 11
      const lines = g.names.map(n => {
        const c = COLORS[st.colorOf[n] || 0]
        const pts = r.series[n].map((v, k) => X(r.time[k]).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')
        const y = ends.find(e => e.n === n).y
        return `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2"/>` +
          `<text x="${X(t1) + 5}" y="${y}" font-size="10" fill="#1d2420">${esc(n.length > 18 ? n.slice(0, 17) + '…' : n)}</text>`
      }).join('')
      const xt = X(r.time[st.k])
      return `<div style="font-size:11px;color:#64748b;margin:6px 0 0">${unitHtml(g.u)}</div>
        <svg viewBox="0 0 ${Wd} ${H}" style="width:100%;height:auto;display:block;background:#fff;border:1px solid #e5e7eb">
          <line x1="${L}" y1="${H - B}" x2="${Wd - R}" y2="${H - B}" stroke="#d8ded9"/>
          <text x="${L - 4}" y="${T + 8}" font-size="10" fill="#64748b" text-anchor="end">${esc(num(hi))}</text>
          <text x="${L - 4}" y="${H - B}" font-size="10" fill="#64748b" text-anchor="end">${esc(num(lo))}</text>
          <text x="${L}" y="${H - 6}" font-size="10" fill="#64748b">${esc(num(t0))}</text>
          <text x="${Wd - R}" y="${H - 6}" font-size="10" fill="#64748b" text-anchor="end">${esc(num(t1))} ${esc(st.timeUnit)}</text>
          <line x1="${xt}" y1="${T}" x2="${xt}" y2="${H - B}" stroke="#94a3b8" stroke-dasharray="3 3"/>
          ${lines}
        </svg>`
    }).join('')
  }

  // ── bind: run the model, wire the drawing, the walk and the editor ──
  let popup = null, pendingItem = null, pending$item = null

  function openTool ($item, item) {
    pendingItem = item; pending$item = $item
    popup = window.open(item.tool || TOOL_URL, 'rcnsd', 'popup,height=860,width=1440')
    if (popup) try { popup.focus() } catch (e) {}
  }

  function save ($item, item) {
    item.text = describe(item)
    wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
    emit($item, item); bind($item, item)
  }

  function canEdit ($item) {
    if (!window.isOwner) return false
    const $p = $item.parents('.page:first')
    return !$p.hasClass('remote') && !$p.hasClass('ghost')
  }

  function bind ($item, item) {
    $item.off('.rcnsd')
    $item.on('click.rcnsd', '.rcnsd-open, .rcnsd-edit', e => { e.stopPropagation(); openTool($item, item) })
    $item.on('dblclick.rcnsd', e => {
      if ($(e.target).closest('.rcnsd-box, .rcnsd-walkbar, .rcnsd-scrub, .rcnsd-charts').length) return
      wiki.textEditor($item, item)
    })
    // Drop a .mdl into an empty item, or a walks file onto a full one.
    $item.on('dragover.rcnsd', e => { e.preventDefault(); e.stopPropagation(); $item.find('.rcnsd-empty').css('border-color', '#2f6f5e') })
    $item.on('dragleave.rcnsd', () => $item.find('.rcnsd-empty').css('border-color', 'transparent'))
    $item.on('drop.rcnsd', e => {
      const dt = e.originalEvent && e.originalEvent.dataTransfer, f = dt && dt.files && dt.files[0]
      if (!f) return
      e.preventDefault(); e.stopPropagation()
      $item.find('.rcnsd-empty').css('border-color', 'transparent')
      if (!canEdit($item)) return
      const rd = new FileReader()
      rd.onload = () => {
        const text = String(rd.result)
        const msg = m => $item.find('.rcnsd-msg').text(m)
        if (/\.mdl$/i.test(f.name) || /\\\\\\---\/\/\//.test(text)) {
          if (item.mdl) { msg('This item already holds a model. Open it in the tool to replace it.'); return }
          item.mdl = text; item.fileName = f.name; item.walks = item.walks || []
          save($item, item); $item.find('.rcnsd-msg').text(W.dropped(f.name))
        } else {
          try {
            const d = JSON.parse(text), ws = d.walks || (Array.isArray(d) ? d : null)
            if (!ws || !item.mdl) throw new Error()
            item.walks = (item.walks || []).concat(ws)
            save($item, item); $item.find('.rcnsd-msg').text(W.walksAdded(ws.length))
          } catch (err) { msg(W.notMdl) }
        }
      }
      rd.readAsText(f)
    })
    if (!item.mdl) return

    const svg = $item.find('.rcnsd-svg')[0]
    const st = { model: null, doc: null, sk: null, result: null, k: 0, selected: [], colorOf: {}, timeUnit: 'Time', base: item.settings || {}, over: {}, final: null }
    const status = t => $item.find('.rcnsd-status').text(t || '')

    needMath().then(() => {
      st.model = RCNSD.compile(item.mdl)
      try { st.doc = RCNMdl.read(item.mdl, item.fileName) } catch (e) { st.doc = null }
      const ts = st.model.byKey['time step']
      st.timeUnit = ts && ts.units ? ts.units.replace(/\[.*$/, '').trim() : 'Time'
      st.over = Object.assign({}, st.base.overrides || {})
      st.final = st.base.final
      run()
      st.k = st.result ? st.result.time.length - 1 : 0
      const want = Array.isArray(st.base.graph) ? st.base.graph : st.model.vars.filter(v => v.kind === 'stock' && !st.model.bad[v.id]).slice(0, 4).map(v => v.name)
      want.forEach(n => pick(n, true))
      draw()
      status(st.model.runnable ? '' : W.cannotRun + st.model.problems.map(p => (p.name ? p.name + ': ' : '') + p.what).join('; '))
      if (!st.model.runnable) $item.find('.rcnsd-status').css({ position: 'static', padding: '6px 8px', color: '#92400e' })
    }).catch(err => { status(W.noMath); if (wiki.debug) console.log('rcnsd', err) })

    function run () {
      if (!st.model || !st.model.runnable) { st.result = null; return }
      const opts = { method: st.base.method || 'euler', overrides: st.over }
      if (st.final != null) opts.final = st.final
      if (st.base.dt != null) opts.dt = st.base.dt
      try { st.result = st.model.run(opts) } catch (e) { st.result = null; status(e.message) }
      const range = $item.find('.rcnsd-range')[0]
      if (range && st.result) { range.max = st.result.time.length - 1; st.k = Math.min(st.k, st.result.time.length - 1); range.value = st.k }
    }
    function pick (name, on) {
      const i = st.selected.indexOf(name)
      if (on && i < 0 && st.selected.length < 8 && (!st.result || st.result.series[name])) {
        const used = new Set(st.selected.map(n => st.colorOf[n]))
        let c = 0; while (used.has(c)) c++
        st.selected.push(name); st.colorOf[name] = c
      }
      if (!on && i >= 0) { st.selected.splice(i, 1); delete st.colorOf[name] }
    }
    function values () {
      if (!st.sk) return
      st.sk.values(st.result, st.k, { selected: n => st.selected.includes(n), color: (n, sel) => sel ? COLORS[st.colorOf[n] || 0] : '#5d6862' })
      $item.find('.rcnsd-time').text(st.result ? st.timeUnit + ' ' + num(st.result.time[st.k]) : '')
      $item.find('.rcnsd-range').val(st.k)
      charts($item, st)
    }
    function draw () {
      if (st.view == null) st.view = st.base.view || 0
      st.sk = Sketch.draw(svg, st.doc, st.view, st.model, {
        onThing: (g, name) => {
          g.addEventListener('click', ev => { ev.stopPropagation(); if (dragged) return; pick(name, !st.selected.includes(name)); values() })
          g.addEventListener('mouseenter', () => {
            const v = st.model.byKey[RCNSD.nameKey(name)]
            if (!v) return
            const val = st.result && st.result.series[v.name] ? ' = ' + num(st.result.series[v.name][st.k]) : ''
            $item.find('.rcnsd-info').html('<b>' + esc(v.name) + '</b>' + esc(val) + (v.units ? ' <span style="color:#94a3b8">' + (noUnit(v.units.replace(/\s*\[.*$/, '')) ? 'no unit (a ratio, a share or a multiplier)' : esc(v.units.replace(/\s*\[.*$/, ''))) + '</span>' : '') +
              ' · <code style="font-size:11px">' + esc(v.equation.replace(/^[^=]*=\s*/, '')) + '</code>')
          })
          g.addEventListener('mouseleave', () => $item.find('.rcnsd-info').text(W.hint))
        }
      })
      fit()
      values()
      walkBar()
    }
    $item.on('input.rcnsd', '.rcnsd-range', e => { st.k = +e.target.value; values() })

    // ── zoom and drag ──
    let vb = null, dragged = false
    const setVB = () => svg.setAttribute('viewBox', vb.x + ' ' + vb.y + ' ' + vb.w + ' ' + vb.h)
    function fit () {
      const b = st.sk.bounds
      vb = { x: b.x, y: b.y, w: b.w, h: b.h }
      // the box takes the drawing's own shape, within reason
      const wpx = svg.getBoundingClientRect().width || 420
      svg.style.height = Math.round(Math.max(220, Math.min(460, wpx * b.h / b.w))) + 'px'
      setVB()
    }
    function zoom (f) {
      if (!vb) return
      const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2
      vb.w *= f; vb.h *= f; vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2; setVB()
    }
    $item.on('click.rcnsd', '.rcnsd-zin', e => { e.stopPropagation(); zoom(1 / 1.4) })
    $item.on('click.rcnsd', '.rcnsd-zout', e => { e.stopPropagation(); zoom(1.4) })
    $item.on('click.rcnsd', '.rcnsd-zfit', e => { e.stopPropagation(); if (st.sk) fit() })
    svg.addEventListener('pointerdown', ev => {
      if (!vb || ev.button !== 0) return
      const r = svg.getBoundingClientRect(), k = Math.max(vb.w / r.width, vb.h / r.height)
      const s0 = { x: ev.clientX, y: ev.clientY, vx: vb.x, vy: vb.y }
      dragged = false
      const move = e => {
        const dx = e.clientX - s0.x, dy = e.clientY - s0.y
        if (!dragged && Math.hypot(dx, dy) < 4) return
        dragged = true; svg.style.cursor = 'grabbing'
        vb.x = s0.vx - dx * k; vb.y = s0.vy - dy * k; setVB()
      }
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); svg.style.cursor = ''; setTimeout(() => { dragged = false }, 0) }
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
    })

    // ── walks ──
    const wk = { w: null, i: 0, playing: false, token: 0, anim: 0, timer: 0, heard: null }
    const curWalk = () => (wk.w !== null && item.walks) ? item.walks[wk.w] : null
    const voiceOn = () => { try { return localStorage.getItem('rcnSdWalkVoice') !== 'off' } catch (e) { return true } }
    function stopAll () { wk.token++; clearTimeout(wk.timer); cancelAnimationFrame(wk.anim); try { speechSynthesis.cancel() } catch (e) {} }
    function walkBar () {
      const $b = $item.find('.rcnsd-walkbar'), ws = item.walks || [], owner = canEdit($item)
      const walk = curWalk(), btn = 'cursor:pointer;color:#2f6f5e'
      if (!ws.length && !owner) { $b.empty(); return }
      if (!walk) {
        $b.html(`<div style="padding:6px 0 0;display:flex;gap:6px;justify-content:center;flex-wrap:wrap">` +
          ws.map((w, i) => `<button class="rcnsd-wstart" data-w="${i}" style="${btn}">${W.walk}: ${esc(w.name || 'Walk ' + (i + 1))}</button>`).join('') +
          (owner ? `<button class="rcnsd-wnew" style="cursor:pointer;color:#64748b">${W.newWalk}</button>` : '') + `</div>` +
          (wk.note ? `<div class="rcnsd-wnote" style="font-size:11px;color:#64748b;text-align:center;padding-top:2px">${esc(wk.note)}</div>` : ''))
        return
      }
      const s = walk.steps[wk.i] || {}
      $b.html(`<div style="padding:6px 0 0;display:flex;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap">
          <button class="rcnsd-wprev" style="${btn}" title="Back (←)">${W.prev}</button>
          <button class="rcnsd-wplay" style="${btn};font-weight:700" title="Play or pause (Space)">${wk.playing ? W.pause : W.play}</button>
          <button class="rcnsd-wnext" style="${btn}" title="Next (→)">${W.next}</button>
          <span style="font-size:12px;color:#64748b;min-width:80px;text-align:center">${W.count(wk.i, walk.steps.length)}</span>
          <button class="rcnsd-wvoice" style="${btn}" title="Read aloud">${voiceOn() ? W.voiceOn : W.voiceOff}</button>
          ${owner ? `<button class="rcnsd-wedit" style="${btn}">${wk.edit ? W.doneEdit : W.editWalk}</button>` : ''}
          <button class="rcnsd-wclose" style="${btn}" title="Stop (Esc)">${W.close}</button>
        </div>
        ${wk.edit ? editPanel(walk, s) : `<div style="font-size:14px;line-height:1.5;padding:6px 4px 0;color:${s.ask ? '#7c2d12' : '#1e1b4b'};${s.ask ? 'font-style:italic' : ''}">
          ${s.ask ? `<span style="font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;border:1px solid currentColor;border-radius:3px;padding:0 4px;margin-right:6px;font-style:normal">${W.ask}</span>` : ''}${esc(s.say || '')}
        </div>`}
        <div class="rcnsd-wnote" style="font-size:11px;color:#64748b;text-align:center;padding-top:2px">${esc(wk.note || (wk.playing || wk.edit ? '' : W.keys))}</div>`)
    }
    function editPanel (walk, s) {
      const b = 'cursor:pointer;font-size:12px'
      const lit = s.all ? W.weAllLit : (s.names && s.names.length ? s.names.join(', ') : W.weNone)
      const extra = (s.run ? W.weRunSum(st.timeUnit + ' ' + num(s.run[1])) : s.time != null ? W.weTimeSum(st.timeUnit + ' ' + num(s.time)) : '') +
        (s.graph && s.graph.length ? W.weGraphSum(s.graph.join(', ')) : '')
      return `<div class="rcnsd-editor" style="display:grid;gap:5px;padding:6px 2px 0">
          <label style="font-size:12px;color:#475569;display:grid;gap:2px">${W.weSay}
            <textarea class="rcnsd-we-say" rows="3" style="width:100%;height:5.2em;min-height:0;font:inherit;font-size:14px;padding:4px 6px;box-sizing:border-box;resize:vertical">${esc(s.say || '')}</textarea></label>
          <div style="font-size:12px;color:#475569">${esc(W.weSum(lit, extra))}</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap">
            <button class="rcnsd-we-light" style="${b}">${W.weLight}</button>
            <button class="rcnsd-we-all" style="${b}">${W.weAll}</button>
            <button class="rcnsd-we-graphs" style="${b}">${W.weGraphs}</button>
            <button class="rcnsd-we-time" style="${b}">${W.weTime}</button>
            <button class="rcnsd-we-run" style="${b}">${W.weRun}</button>
            <label style="font-size:12px;display:inline-flex;gap:3px;align-items:center"><input type="checkbox" class="rcnsd-we-ask" ${s.ask ? 'checked' : ''}> ${W.weAsk}</label>
          </div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">
            <button class="rcnsd-we-add" style="${b}">${W.weAdd}</button>
            <button class="rcnsd-we-up" style="${b}" ${wk.i === 0 ? 'disabled' : ''}>${W.weUp}</button>
            <button class="rcnsd-we-down" style="${b}" ${wk.i >= walk.steps.length - 1 ? 'disabled' : ''}>${W.weDown}</button>
            <button class="rcnsd-we-del" style="${b}">${W.weDel}</button>
            <span style="flex:1"></span>
            <label style="font-size:12px;color:#475569">${W.weName} <input class="rcnsd-we-name" value="${esc(walk.name || '')}" style="width:12em;font-size:12px"></label>
            <button class="rcnsd-we-delwalk" style="${b};color:#9a3412">${W.weDelWalk}</button>
          </div>
          <div style="font-size:11px;color:#64748b">${W.weHow}</div>
        </div>`
    }
    // save the walks into the item, and the page; the walk stays open where it was
    function saveWalks (note) {
      item.text = describe(item)
      wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
      wk.dirty = false
      if (note !== false) wk.note = W.weSaved
    }
    function edited (redraw) {
      wk.dirty = true
      const walk = curWalk()
      if (redraw && walk && st.sk) st.sk.paint(Sketch.litSets(walk, wk.i), wk.edit)
      walkBar()
    }
    function walkShow (i) {
      const walk = curWalk(); if (!walk) return
      stopAll(); wk.note = ''
      wk.i = Math.max(0, Math.min(walk.steps.length - 1, i))
      const s = walk.steps[wk.i], tok = wk.token
      // the model as this step wants it
      st.over = Object.assign({}, st.base.overrides || {}, s.set || {})
      st.final = s.final != null ? s.final : st.base.final
      run()
      if (s.graph) { st.selected = []; st.colorOf = {}; s.graph.forEach(n => pick(n, true)) }
      // a model with several views: a step can name the one it talks about
      if (s.view != null && st.doc && st.doc.views[s.view] && st.view !== +s.view) { st.view = +s.view; draw() }
      if (st.sk) st.sk.paint(Sketch.litSets(walk, wk.i), !!wk.edit)
      const idx = t => { const r = st.result; if (!r) return 0; let b = 0; r.time.forEach((x, k) => { if (Math.abs(x - t) < Math.abs(r.time[b] - t)) b = k }); return b }
      let animDone = true, spoken = !wk.playing || !voiceOn() || !s.say
      if (s.run && st.result) {
        animDone = false
        const a = idx(s.run[0]), b = idx(s.run[1]), t0 = performance.now(), dur = (s.seconds || 5) * 1000
        const frame = () => {
          if (tok !== wk.token) return
          const f = Math.min(1, (performance.now() - t0) / dur)
          st.k = Math.round(a + (b - a) * f); $item.find('.rcnsd-range').val(st.k); values()
          if (f < 1) wk.anim = requestAnimationFrame(frame); else { animDone = true; onward() }
        }
        frame()
      } else { if (s.time != null) st.k = idx(s.time); $item.find('.rcnsd-range').val(st.k); values() }
      walkBar()
      if (wk.playing && voiceOn() && s.say) speak(s.say, tok, () => { spoken = true; onward() })
      else if (wk.playing) wk.timer = setTimeout(() => { if (tok === wk.token) { spoken = true; onward() } }, 2500 + (s.say || '').length * 55)
      function onward () {
        if (tok !== wk.token || !wk.playing || !spoken || !animDone) return
        const last = wk.i >= walk.steps.length - 1
        if (s.ask || last) { wk.playing = false; wk.heard = wk.i; wk.note = last && !s.ask ? W.end : W.over; walkBar(); return }
        wk.timer = setTimeout(() => { if (tok === wk.token && wk.playing) walkShow(wk.i + 1) }, 900)
      }
    }
    function speak (text, tok, done) {
      if (!window.speechSynthesis) { done(); return }
      const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [text]; let i = 0
      const safety = setTimeout(() => { if (tok === wk.token) done() }, 4000 + text.length * 90)
      // Chrome's speech can hang: it takes the words and never says them, and no end ever comes (Dec 12 2026). If the voice has not begun within 2.5 seconds, go on at the silent reading pace.
      let began = false, gaveUp = false
      setTimeout(() => {
        if (began || tok !== wk.token) return
        gaveUp = true; clearTimeout(safety)
        try { speechSynthesis.cancel() } catch (e) {}
        setTimeout(() => { if (tok === wk.token) done() }, text.split(/\s+/).length * 400)
      }, 2500)
      const next = () => {
        if (tok !== wk.token || gaveUp) return
        if (i >= parts.length) { clearTimeout(safety); done(); return }
        const u = new SpeechSynthesisUtterance(parts[i++].trim())
        u.onstart = () => { began = true }
        u.onend = u.onerror = () => { if (tok === wk.token) next() }
        speechSynthesis.speak(u)
      }
      next()
    }
    function walkEnd () {
      const was = wk.dirty
      stopAll(); wk.w = null; wk.playing = false; wk.note = ''; wk.edit = false
      if (was) saveWalks()
      st.over = Object.assign({}, st.base.overrides || {}); st.final = st.base.final
      if (st.view !== (st.base.view || 0)) { st.view = st.base.view || 0; draw() }
      run()
      st.selected = []; st.colorOf = {}
      const want = Array.isArray(st.base.graph) ? st.base.graph : st.model.vars.filter(v => v.kind === 'stock' && !st.model.bad[v.id]).slice(0, 4).map(v => v.name)
      want.forEach(n => pick(n, true))
      st.k = st.result ? st.result.time.length - 1 : 0
      $item.find('.rcnsd-range').val(st.k)
      if (st.sk) st.sk.paint(null)
      values(); walkBar()
    }
    function walkToggle () {
      const walk = curWalk(); if (!walk) return
      if (wk.playing) { wk.playing = false; stopAll(); walkBar(); return }
      wk.playing = true
      if (wk.heard === wk.i && wk.i < walk.steps.length - 1) walkShow(wk.i + 1); else walkShow(wk.i)
    }
    $item.on('click.rcnsd', '.rcnsd-wstart', e => { e.stopPropagation(); wk.w = +e.currentTarget.dataset.w; wk.i = 0; wk.playing = false; wk.heard = null; walkShow(0); $item.find('.rcnsd-walkbar').trigger('focus') })
    $item.on('click.rcnsd', '.rcnsd-wplay', e => { e.stopPropagation(); walkToggle() })
    $item.on('click.rcnsd', '.rcnsd-wprev', e => { e.stopPropagation(); walkShow(wk.i - 1) })
    $item.on('click.rcnsd', '.rcnsd-wnext', e => { e.stopPropagation(); walkShow(wk.i + 1) })
    $item.on('click.rcnsd', '.rcnsd-wclose', e => { e.stopPropagation(); walkEnd() })
    $item.on('click.rcnsd', '.rcnsd-wvoice', e => {
      e.stopPropagation()
      try { localStorage.setItem('rcnSdWalkVoice', voiceOn() ? 'off' : 'on') } catch (err) {}
      if (!voiceOn()) try { speechSynthesis.cancel() } catch (err) {}
      walkBar()
    })
    // ── writing walks ──
    const cur = () => { const w = curWalk(); return w && w.steps[wk.i] }
    const timeAt = k => st.result ? st.result.time[k] : 0
    $item.on('click.rcnsd', '.rcnsd-wnew', e => {
      e.stopPropagation()
      if (!canEdit($item)) return
      item.walks = item.walks || []
      const caption = String(item.text || '').split('\n')[0].trim() || (item.fileName || 'this model').replace(/\.mdl$/i, '')
      item.walks.push({ name: W.newWalkName(caption), steps: [{ say: '', all: true }] })
      wk.w = item.walks.length - 1; wk.i = 0; wk.playing = false; wk.edit = true; wk.dirty = true
      walkShow(0)
    })
    $item.on('click.rcnsd', '.rcnsd-wedit', e => {
      e.stopPropagation()
      stopAll(); wk.playing = false
      if (wk.edit) { wk.edit = false; if (wk.dirty) saveWalks() } else { wk.edit = true; wk.note = '' }
      const walk = curWalk(); if (walk && st.sk) st.sk.paint(Sketch.litSets(walk, wk.i), wk.edit)
      walkBar()
    })
    $item.on('input.rcnsd', '.rcnsd-we-say', e => { const s = cur(); if (s) { s.say = e.target.value; wk.dirty = true } })
    $item.on('input.rcnsd', '.rcnsd-we-name', e => { const w = curWalk(); if (w) { w.name = e.target.value; wk.dirty = true } })
    $item.on('click.rcnsd', '.rcnsd-we-light', e => { e.stopPropagation(); const s = cur(); delete s.all; s.names = st.selected.slice(); edited(true) })
    $item.on('click.rcnsd', '.rcnsd-we-all', e => { e.stopPropagation(); const s = cur(); s.all = true; s.names = []; edited(true) })
    $item.on('click.rcnsd', '.rcnsd-we-graphs', e => { e.stopPropagation(); cur().graph = st.selected.slice(); edited() })
    $item.on('click.rcnsd', '.rcnsd-we-time', e => { e.stopPropagation(); const s = cur(); delete s.run; s.time = timeAt(st.k); edited() })
    $item.on('click.rcnsd', '.rcnsd-we-run', e => { e.stopPropagation(); const s = cur(); delete s.time; s.run = [timeAt(0), timeAt(st.k)]; edited() })
    $item.on('change.rcnsd', '.rcnsd-we-ask', e => { const s = cur(); if (e.target.checked) s.ask = true; else delete s.ask; edited() })
    $item.on('click.rcnsd', '.rcnsd-we-add', e => { e.stopPropagation(); const w = curWalk(); w.steps.splice(wk.i + 1, 0, { say: '', names: [] }); wk.dirty = true; walkShow(wk.i + 1) })
    $item.on('click.rcnsd', '.rcnsd-we-del', e => {
      e.stopPropagation(); const w = curWalk()
      if (w.steps.length <= 1) w.steps[0] = { say: '', names: [] }; else w.steps.splice(wk.i, 1)
      wk.dirty = true; walkShow(Math.min(wk.i, w.steps.length - 1))
    })
    $item.on('click.rcnsd', '.rcnsd-we-up', e => { e.stopPropagation(); const s2 = curWalk().steps; if (wk.i < 1) return; s2.splice(wk.i - 1, 0, s2.splice(wk.i, 1)[0]); wk.dirty = true; walkShow(wk.i - 1) })
    $item.on('click.rcnsd', '.rcnsd-we-down', e => { e.stopPropagation(); const s2 = curWalk().steps; if (wk.i >= s2.length - 1) return; s2.splice(wk.i + 1, 0, s2.splice(wk.i, 1)[0]); wk.dirty = true; walkShow(wk.i + 1) })
    $item.on('click.rcnsd', '.rcnsd-we-delwalk', e => {
      e.stopPropagation()
      if (!wk.delArmed || Date.now() - wk.delArmed > 4000) { wk.delArmed = Date.now(); wk.note = W.weDelSure; walkBar(); return }
      wk.delArmed = 0
      item.walks.splice(wk.w, 1)
      wk.dirty = false; walkEnd(); saveWalks(false); walkBar()
    })

    $item.on('keydown.rcnsd', '.rcnsd-walkbar', e => {
      if (wk.w === null) return
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { if (e.key === 'Escape') e.target.blur(); e.stopPropagation(); return }
      if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); walkToggle() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); walkShow(wk.i + 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); walkShow(wk.i - 1) }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); walkEnd() }
    })
  }

  // ── the tool talks back ──
  // Only the popup this page opened is listened to.
  function listener (event) {
    const d = event.data
    if (!d || d.toolType !== 'rcn-sd' || !popup || event.source !== popup) return
    if (d.action === 'ready' && pendingItem) {
      const pageTitle = pending$item ? pending$item.parents('.page').data('title') : undefined
      popup.postMessage({ toolType: 'rcn-sd', action: 'loadModel', mdl: pendingItem.mdl || null, fileName: pendingItem.fileName || null,
                          walks: pendingItem.walks || [], settings: pendingItem.settings || null, pageTitle }, '*')
    } else if (d.action === 'saveModel' && pendingItem && pending$item) {
      if (typeof d.mdl !== 'string' || !d.mdl) return
      const item = pendingItem, $item = pending$item
      item.mdl = d.mdl
      item.fileName = d.fileName || item.fileName
      item.walks = Array.isArray(d.walks) ? d.walks : (item.walks || [])
      if (d.settings) item.settings = d.settings
      save($item, item)
      $item.find('.rcnsd-msg').text(W.savedBack)
    }
  }

  if (typeof window !== 'undefined') {
    window.plugins.rcnsd = { emit, bind }
    if (!window.rcnsdListener) {
      window.rcnsdListener = listener
      window.addEventListener('message', listener)
    }
    Sketch.injectCss(document)
  }
})()
