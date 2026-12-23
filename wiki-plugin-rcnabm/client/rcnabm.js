// wiki-plugin-rcnabm — an RCN agent-based model (ABM) on a Federated Wiki page.
//
// The item HOLDS the rules, not the results: which model, and the settings that
// differ from the model's own starting values. Every random draw in the model
// comes from the town number and the run number, so the same settings give the
// same invented households and the same years on every wiki, every time. A fork
// that changes one rule is a new rehearsal with the same people and the same luck.
//
// The page shows the rules as sentences, the two towns side by side (today's
// rules, and the changed rules) year by year, a chart of what is watched, and
// on request 50 runs with different luck, each against its twin with the same
// luck. "Open ↗" opens the full tool with these settings; its
// "→ Save to wiki item" sends them back.
//
// The model is the SAME code the tool runs: the block between // MODEL-START and
// // MODEL-END in tools/housing-abm.html, pasted below by build.js. Edit it in the
// tool, then run `node build.js` here. Never edit a pasted block.
//
// Marc Pierson with Claude Opus 5.5, November 2026. MIT licence.
(function () {

  const MODELS = {}

  // BEGIN housing-abm model — pasted from tools/housing-abm.html (MODEL-START to MODEL-END) by build.js. Edit that file, never this block.
MODELS.housing = (function () {
// ---------- The model: pure functions, no DOM. ----------
const COLS = 14, ROWS = 15;
const NB = [
  { id: 'E', name: 'Eastridge', price: 340, own: { home: .42, local: .36, outside: .22 }, inc: { low: .50, mid: .40, high: .10 }, old: .15 },
  { id: 'M', name: 'Millbrook', price: 420, own: { home: .72, local: .20, outside: .08 }, inc: { low: .32, mid: .48, high: .20 }, old: .38 },
  { id: 'O', name: 'Old Town',  price: 560, own: { home: .60, local: .25, outside: .15 }, inc: { low: .18, mid: .45, high: .37 }, old: .25 },
];
const INC = { low: [22, 42], mid: [45, 85], high: [90, 170] };   // $k a year at year 0
const LOW_LINE = 44, HIGH_LINE = 88;                               // band lines at year 0, grow with incomes
const RENT_FRAC = 0.045;                                           // market rent a year = 4.5% of the price
const BUYER_MIX = { low: .30, mid: .45, high: .25 };               // people looking to buy a home to live in

// Arrows on the loop drawing (What Moves The Five Measures) that have no switch of their own.
// Cutting one is a test, not a policy: it asks how much that arrow matters. Each cut leaves the
// number of random draws alone where it can, so the twin towns keep the same luck.
const CUTS = [
  { k: 'pricePush', arrow: 'Outside buyers win sales → house prices', say: 'Prices stop rising faster where outside money wins.', loops: 'Outside money wins; Buyers chase cheaper places' },
  { k: 'borrow', arrow: 'House prices → households who can buy', say: 'Households can bid as if prices had only kept pace with incomes.', loops: 'Outside money wins' },
  { k: 'chase', arrow: 'House prices → outside buyers (chase cheaper places)', say: 'Outside buyers stop preferring cheaper neighbourhoods.', loops: 'Buyers chase cheaper places' },
  { k: 'avoid', arrow: 'The trust matches offers → buyers go next door', say: 'A buyer beaten by the trust gives up for the year instead of trying again, and comes back next year as if they had not lost.', loops: 'the spill next door' },
  { k: 'fasterRent', arrow: 'Outside landlords → rents (4× faster)', say: 'Outside landlords raise rents at the local landlords\' pace.', loops: 'the chain down the middle' },
  { k: 'marketRent', arrow: 'House prices → rents (market rent)', say: 'Market rent rises with incomes, not with house prices.', loops: 'the chain down the middle' },
  { k: 'pricedOut', arrow: 'Rents → renters priced out', say: 'No renter is priced out, however high the rent.', loops: 'the chain down the middle' },
  { k: 'pickPayer', arrow: 'Renters priced out → replaced by who can pay', say: 'Landlords take the next renter whatever their income.', loops: 'the chain down the middle' },
  { k: 'nextMember', arrow: 'Co-op homes → next member low or middle income', say: 'The next co-op member can have any income.', loops: 'co-ops' },
];
const cutOn = (P, k) => !!(P.cut && P.cut[k]);

const DEFAULTS = {
  years: 15, town: 7,
  // today's rules
  sellBase: 3, sellOld: 6, renterMove: 8, outsidePace: 40, localPace: 10, leaveAt: 50,
  // guesses
  outsideBuyers: 18, chase: 1.5, priceGrowth: 3, incomeGrowth: 2,
  // the changed rule and the trust's money
  ruleIn: { E: false, M: true, O: false },
  trustPerYear: 3, revolve: true, upkeep: 1.5, trustRent: 60,
  // sell and stay
  sellStay: false, stayPerYear: 2,
  // co-op homes
  coopTrust: false, tenantFirst: false, tenantAlone: 10, trustLand: true, landShare: 40, tenantWithTrust: 50,
  shareStart: 3, shareGrowth: 1.25, coopCharge: 1, groundLease: 1, cashOut: 10,
};

function rngOf(seed) {                  // mulberry32
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Luck that only the changed-rule town asks for comes from here, so it never shifts the shared stream:
// both towns keep drawing the same luck for the same events.
const hashRand = (a, b, c) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = (rng, w) => { let r = rng() * Object.values(w).reduce((s, v) => s + v, 0); for (const k in w) { r -= w[k]; if (r <= 0) return k; } return Object.keys(w).pop(); };
const between = (rng, a, b) => a + (b - a) * rng();
const bandOf = (income, year, P) => { const m = Math.pow(1 + P.incomeGrowth / 100, year); return income < LOW_LINE * m ? 'low' : income < HIGH_LINE * m ? 'mid' : 'high'; };

function newHousehold(rng, income, year, P, tenure, orig) {
  return { income, band: bandOf(income, year, P), age: Math.round(between(rng, 25, 48)), yearsIn: 0, tenure, orig };
}

// The starting town. Same town number, same people.
function makeTown(P) {
  const rng = rngOf(P.town * 9973 + 11);
  const houses = [];
  NB.forEach((nb, n) => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const owner = pick(rng, nb.own);
      const base = nb.price * between(rng, .85, 1.15);
      const income = between(rng, ...INC[pick(rng, nb.inc)]);
      const tenure = owner === 'home' ? 'own' : 'rent';
      const hh = { income, band: 'mid', age: 0, yearsIn: Math.round(between(rng, 1, 25)), tenure, orig: true };
      hh.age = owner === 'home' ? (rng() < nb.old ? Math.round(between(rng, 66, 85)) : Math.round(between(rng, 32, 65))) : Math.round(between(rng, 22, 60));
      const h = { n, c, r, base, owner, hh, rent: 0 };
      if (tenure === 'rent') {
        const market = base * RENT_FRAC;
        h.rent = market * (owner === 'local' ? between(rng, .65, .9) : between(rng, .85, 1));
        if (h.rent / hh.income > .45) hh.income = h.rent / .45;        // everyone here today is managing, just
      }
      hh.band = bandOf(hh.income, 0, P);
      houses.push(h);
    }
  });
  // Neighbour ties: every pair of side-by-side houses in the same neighbourhood, between the households there today.
  const ties = [];
  houses.forEach((h, i) => {
    if (h.c < COLS - 1) ties.push([i, i + 1]);
    if (h.r < ROWS - 1) ties.push([i, i + COLS]);
  });
  const per = f => NB.map(f);
  return {
    year: 0, seed: 1, houses, ties, mult: per(() => 1), lastOutsideShare: per(() => .2), lastLoss: per(() => 0),
    fund: per(() => 0), money: per(() => ({ grant: 0, rent: 0 })), coopOut: per(() => ({ n: 0, took: 0, gain: 0 })), flipped: per(() => 0),
    log: [], history: [],
  };
}

const priceOf = (w, h) => h.base * w.mult[h.n];
const marketRent = (w, h) => priceOf(w, h) * RENT_FRAC;
const isTrustLand = h => h.owner === 'trust' || (h.owner === 'coop' && h.coop.trustLand);

function newRenter(w, h, rng, P, forTrust) {
  const year = w.year, m = Math.pow(1 + P.incomeGrowth / 100, year);
  if (forTrust) return newHousehold(rng, between(rng, ...INC[rng() < .6 ? 'low' : 'mid']) * m, year, P, 'rent', false);
  const drawn = between(rng, ...INC[pick(rng, BUYER_MIX)]) * m;
  return newHousehold(rng, cutOn(P, 'pickPayer') ? drawn : Math.max(drawn, h.rent / .33), year, P, 'rent', false);  // a landlord picks someone who can pay
}
// The next co-op member: low or middle income, and able to pay for the share (up to 60% of a year's income in savings).
function newMember(w, h, P, lr) {
  const m = Math.pow(1 + P.incomeGrowth / 100, w.year);
  let inc = between(lr, ...INC[cutOn(P, 'nextMember') ? pick(lr, BUYER_MIX) : lr() < .6 ? 'low' : 'mid']) * m;
  if (h.coop.share > .6 * inc) inc = Math.max(inc, between(lr, ...INC.mid) * m);
  if (h.coop.share > .6 * inc) inc = h.coop.share / .6;                 // only someone with more money can join
  return newHousehold(lr, inc, w.year, P, 'member', false);
}

function makeCoop(w, h, P, trustLand, price) {
  h.owner = 'coop'; h.hh.tenure = 'member';
  const share = P.shareStart / 100 * price;
  h.coop = { share, paid: share, since: w.year, base: price, trustLand };
  if (!h.rent) h.rent = P.trustRent / 100 * marketRent(w, h);
}
function memberLeaves(w, h, P, e, i) {
  const o = w.coopOut[h.n];
  o.n++; o.took += h.coop.share; o.gain += h.coop.share - h.coop.paid; e.coopLeft++;
  const lr = rngOf((w.seed * 7919 + w.year * 131 + i * 17 + 5) >>> 0);
  h.hh = newMember(w, h, P, lr);
  h.coop.paid = h.coop.share;
}

// One year. Mutates the world. ruleOn=false gives today's rules.
function stepYear(w, P, rng, ruleOn) {
  w.year++;
  const g = P.incomeGrowth / 100;
  const has = n => ruleOn && P.ruleIn[NB[n].id];
  const ev = NB.map(() => ({ sold: 0, toOutside: 0, toTrust: 0, toHome: 0, stayed: 0, toCoop: 0, coopLeft: 0, flipped: 0, renterLeft: 0, renterMoved: 0, ownersLeft: 0, outsideTried: 0, outsideLost: 0, grant: 0, surplus: 0,
    // counted only to show a run on the loop drawing
    pushed: 0, shutOut: 0, noRival: 0, rentUp: 0, rentUpOut: 0, payerPicked: 0, origPricedOut: 0, origSold: 0, retryElsewhere: 0, earning: 0, trustYears: 0, surplusIn: 0, trustPricedOut: 0, memberYears: 0, cashVotes: 0 }));
  for (const h of w.houses) { h.hh.income *= 1 + g; h.hh.age++; h.hh.yearsIn++; }

  // Prices: steady rise, plus pressure where outside money won last year.
  NB.forEach((_, n) => { w.mult[n] *= 1 + Math.max(-.03, P.priceGrowth / 100 + (cutOn(P, 'pricePush') ? 0 : .06 * (w.lastOutsideShare[n] - .2))); if (!cutOn(P, 'pricePush') && w.lastOutsideShare[n] > .2) ev[n].pushed++; });
  const avgN = NB.map((_, n) => { const hs = w.houses.filter(h => h.n === n); return hs.reduce((s, h) => s + priceOf(w, h), 0) / hs.length; });
  const avgAll = avgN.reduce((s, v) => s + v, 0) / NB.length;

  // The trust's money: this year's grant, plus (revolving fund) what its houses brought in above their costs last year.
  NB.forEach((_, n) => {
    if (!has(n)) return;
    const grant = (P.trustPerYear + (P.sellStay ? P.stayPerYear : 0)) * avgN[n];
    let surplus = 0;
    for (const h of w.houses) {
      if (h.n !== n) continue;
      if (h.owner === 'trust') { surplus += h.rent - P.upkeep / 100 * priceOf(w, h); ev[n].earning++; ev[n].trustYears++; }
      else if (h.owner === 'coop' && h.coop.trustLand) { surplus += P.groundLease / 100 * priceOf(w, h); ev[n].earning++; }
    }
    if (!P.revolve) surplus = 0;
    if (surplus > 0) ev[n].surplusIn++;
    w.fund[n] = Math.max(0, w.fund[n] + grant + surplus);
    w.money[n].grant += grant; w.money[n].rent += surplus;
    ev[n].grant = grant; ev[n].surplus = surplus;
  });
  const canPay = (n, amount) => has(n) && w.fund[n] >= amount;
  const spend = (n, amount) => { w.fund[n] -= amount; };

  // Who sells this year. An owner sells for one of three reasons: moving on, age (over 70), or money trouble (low income).
  const listings = [];
  const stayLeft = NB.map((_, n) => (has(n) && P.sellStay) ? P.stayPerYear : 0);
  w.houses.forEach((h, i) => {
    const n = h.n, price = priceOf(w, h);
    let p = 0, pMove = 0;
    if (h.owner === 'home' || h.owner === 'coop') { pMove = P.sellBase / 100; p = pMove + (h.hh.age > 70 ? P.sellOld / 100 : 0) + (h.hh.band === 'low' ? .015 : 0); }
    else if (h.owner === 'local') p = .06;
    else if (h.owner === 'outside') p = .04;
    const r = rng();
    if (r >= p) return;
    if (h.owner === 'coop') { memberLeaves(w, h, P, ev[n], i); return; }   // a co-op home is never on the market: the share passes on
    // Sell and stay.
    if (h.owner === 'home' && r >= pMove && stayLeft[n] > 0 && canPay(n, price)) {
      stayLeft[n]--; spend(n, price); ev[n].sold++; ev[n].stayed++;
      h.owner = 'trust'; h.hh.tenure = 'rent'; h.hh.stayedSince = w.year; h.rent = P.trustRent / 100 * marketRent(w, h);
      if (P.coopTrust) makeCoop(w, h, P, true, price);
      return;
    }
    // Tenants' first chance: the sitting tenant buys the house as a co-op home.
    if ((h.owner === 'local' || h.owner === 'outside') && h.hh.tenure === 'rent' && has(n) && P.tenantFirst) {
      const land = P.landShare / 100 * price, backed = P.trustLand && canPay(n, land);
      if (hashRand(w.seed, w.year * 1000 + i, 7) < (backed ? P.tenantWithTrust : P.tenantAlone) / 100) {
        if (backed) spend(n, land);
        makeCoop(w, h, P, backed, price);
        ev[n].sold++; ev[n].toCoop++;
        return;
      }
    }
    listings.push({ h, outsideBid: 0, open: true });
  });

  // Outside buyers: each picks a neighbourhood (cheaper and less often beaten = more likely), then a house.
  const pull = NB.map((_, n) => (cutOn(P, 'chase') ? 1 : Math.exp(-P.chase * 2 * (avgN[n] / avgAll - 1))) * (cutOn(P, 'avoid') ? 1 : 1 - .7 * w.lastLoss[n]));
  const sell = (L, winner, price, n) => { L.open = false; applySale(w, L.h, winner, price, rng, P, ev[n]); };
  for (let b = 0; b < P.outsideBuyers; b++) {
    let lostAt = -1;
    for (let tries = 0; tries < 3; tries++) {
      const free = NB.map((_, n) => listings.filter(L => L.open && !L.outsideBid && L.h.n === n));
      const wts = {}; NB.forEach((_, n) => { if (free[n].length) wts[n] = pull[n] * free[n].length; });
      if (!Object.keys(wts).length) break;
      const n = +pick(rng, wts), L = free[n][Math.floor(rng() * free[n].length)];
      if (lostAt >= 0 && n !== lostAt) ev[lostAt].retryElsewhere++;
      const bid = priceOf(w, L.h) * between(rng, 1.02, 1.12);
      ev[n].outsideTried++;
      if (canPay(n, bid)) { spend(n, bid); ev[n].outsideLost++; sell(L, 'trust', bid, n); if (cutOn(P, 'avoid')) break; lostAt = n; continue; }  // the changed rule; a beaten buyer tries again, often elsewhere
      L.outsideBid = bid; break;
    }
  }

  // Everything else goes to the highest offer.
  const m = Math.pow(1 + g, w.year);
  for (const L of listings) {
    if (!L.open) continue;
    const price = priceOf(w, L.h);
    const offers = [];
    if (L.outsideBid) offers.push(['outside', L.outsideBid]);
    if (rng() < .5) offers.push(['local', price * between(rng, .95, 1.04)]);
    for (let k = 0; k < 3; k++) {
      const inc = between(rng, ...INC[pick(rng, BUYER_MIX)]) * m;
      if (inc * 4.5 >= (cutOn(P, 'borrow') ? L.h.base * m : price)) offers.push([{ income: inc }, price * between(rng, .98, 1.05)]);
      else ev[L.h.n].shutOut++;
    }
    const rival = offers.some(o => typeof o[0] === 'object');
    if (!offers.length) offers.push(['local', price * .9]);
    offers.sort((a, b) => b[1] - a[1]);
    if (offers[0][0] === 'outside' && !rival) ev[L.h.n].noRival++;
    sell(L, offers[0][0], offers[0][1], L.h.n);
  }

  // Rents and charges move; whoever can't pay leaves. Co-ops off trust land may vote to go to market.
  w.houses.forEach((h, i) => {
    const t = h.hh.tenure;
    const u1 = rng(), u2 = rng();          // drawn for every house, so both towns stay on the same luck
    if (t === 'member') {
      ev[h.n].memberYears++;
      h.rent *= 1 + P.coopCharge / 100;
      h.coop.share *= 1 + P.shareGrowth / 100;
      if (h.rent / h.hh.income > P.leaveAt / 100 && hashRand(w.seed, w.year * 1000 + i, 3) < .35) memberLeaves(w, h, P, ev[h.n], i);
      if (!h.coop.trustLand && w.year - h.coop.since >= 5) {
        ev[h.n].cashVotes++;
        const price = priceOf(w, h), formula = h.coop.base * Math.pow(1 + P.shareGrowth / 100, w.year - h.coop.since);
        const gap = Math.max(0, 1 - formula / price);
        if (hashRand(w.seed, w.year * 1000 + i, 11) < P.cashOut / 100 * Math.min(1, gap / .3)) {
          h.owner = 'home'; h.hh.tenure = 'own'; h.rent = 0; delete h.coop;
          ev[h.n].flipped++; w.flipped[h.n]++;
        }
      }
      return;
    }
    if (t !== 'rent') return;
    const mk = cutOn(P, 'marketRent') ? h.base * Math.pow(1 + g, w.year) * RENT_FRAC : marketRent(w, h);
    if (h.owner === 'trust') { const tg = P.trustRent / 100 * mk; h.rent = h.rent > tg ? tg : h.rent + (P.localPace / 100) * (tg - h.rent); }
    else { const pace = (h.owner === 'outside' && !cutOn(P, 'fasterRent') ? P.outsidePace : P.localPace) / 100; if (mk > h.rent) { h.rent += pace * (mk - h.rent); ev[h.n].rentUp++; if (h.owner === 'outside') ev[h.n].rentUpOut++; } }
    if (!cutOn(P, 'pricedOut') && h.rent / h.hh.income > P.leaveAt / 100 && u1 < .35) {
      ev[h.n].renterLeft++;
      if (h.hh.orig) ev[h.n].origPricedOut++;
      if (h.owner === 'trust') ev[h.n].trustPricedOut++;
      h.hh = newRenter(w, h, rng, P, h.owner === 'trust');
      if (h.owner !== 'trust' && Math.abs(h.hh.income * .33 - h.rent) < 1e-6) ev[h.n].payerPicked++;
    } else if (u2 < P.renterMove / 100) {   // moving on for their own reasons: a job, a family, a bigger place
      ev[h.n].renterMoved++;
      h.hh = newRenter(w, h, rng, P, h.owner === 'trust');
    }
  });

  NB.forEach((_, n) => {
    const e = ev[n];
    const market = e.sold - e.stayed - e.toCoop;
    w.lastOutsideShare[n] = market ? e.toOutside / market : 0;
    w.lastLoss[n] = e.outsideTried ? e.outsideLost / e.outsideTried : 0;
  });
  w.log.push(ev);
  w.history.push(measure(w));
}

function applySale(w, h, winner, price, rng, P, e) {
  e.sold++;
  const sellerLived = h.owner === 'home';
  if (sellerLived) e.ownersLeft++;
  if (sellerLived && h.hh.orig) e.origSold++;
  if (winner === 'outside') e.toOutside++;
  if (winner === 'trust') e.toTrust++;
  if (typeof winner === 'object') {          // a household buys it to live in
    e.toHome++;
    h.owner = 'home'; h.rent = 0;
    h.hh = newHousehold(rng, winner.income, w.year, P, 'own', false);
    return;
  }
  h.owner = winner;
  const mk = marketRent(w, h);
  if (winner === 'trust') {
    const tg = P.trustRent / 100 * mk;
    if (sellerLived) { h.rent = tg; h.hh = newRenter(w, h, rng, P, true); }
    else h.rent = Math.min(h.rent, tg);                    // the sitting tenant stays; rent never rises on the sale
    if (P.coopTrust) makeCoop(w, h, P, true, price);
    return;
  }
  if (sellerLived) { h.rent = winner === 'outside' ? mk : .9 * mk; h.hh = newRenter(w, h, rng, P, false); }
  // a sitting tenant stays with the new landlord; rent moves at the yearly step
}

function measure(w) {
  return NB.map((_, n) => {
    const hs = w.houses.filter(h => h.n === n), N = hs.length;
    const ties = w.ties.filter(([a]) => w.houses[a].n === n);
    const intact = ties.filter(([a, b]) => w.houses[a].hh.orig && w.houses[b].hh.orig).length;
    return {
      orig: 100 * hs.filter(h => h.hh.orig).length / N,
      outside: 100 * hs.filter(h => h.owner === 'outside').length / N,
      low: 100 * hs.filter(h => h.hh.band === 'low').length / N,
      ties: 100 * intact / ties.length,
      offmkt: 100 * hs.filter(h => h.owner === 'trust' || h.owner === 'coop').length / N,
      trust: hs.filter(h => h.owner === 'trust').length,
      coop: hs.filter(h => h.owner === 'coop').length,
      land: hs.filter(isTrustLand).length,
    };
  });
}

const MEASURE_KEYS = ['orig', 'outside', 'low', 'ties', 'offmkt'];
const clone = w => JSON.parse(JSON.stringify(w));
function startWorld(town, seed) { const w = clone(town); w.seed = seed; w.history = [measure(w)]; return w; }
const luckOf = s => rngOf(s * 7919 + 3);

// Many runs: the same town, different luck. Bands per world, per neighbourhood, per measure; paired differences at the end.
function runMany(P, runs) {
  const town = makeTown(P);
  const out = { today: [], rule: [] }, ends = { today: [], rule: [] };
  for (let s = 1; s <= runs; s++) {
    for (const [key, on] of [['today', false], ['rule', true]]) {
      const w = startWorld(town, s), rng = luckOf(s);
      for (let y = 0; y < P.years; y++) stepYear(w, P, rng, on);
      out[key].push(w.history); ends[key].push(w);
    }
  }
  const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
  const sum = {};
  for (const key of ['today', 'rule']) {
    sum[key] = NB.map((_, n) => {
      const o = {};
      for (const k of MEASURE_KEYS) {
        o[k] = [];
        for (let y = 0; y <= P.years; y++) {
          const vals = out[key].map(hist => hist[y][n][k]);
          o[k].push({ lo: pct(vals, .1), mid: pct(vals, .5), hi: pct(vals, .9) });
        }
      }
      return o;
    });
  }
  sum.diff = NB.map((_, n) => {
    const o = {};
    for (const k of MEASURE_KEYS) {
      const d = out.rule.map((hist, i) => hist[P.years][n][k] - out.today[i][P.years][n][k]);
      o[k] = { lo: pct(d, .1), mid: pct(d, .5), hi: pct(d, .9), up: d.filter(x => x > 0).length, down: d.filter(x => x < 0).length };
    }
    return o;
  });
  // The middle run's money and co-op ledger, for the table.
  sum.ledger = NB.map((_, n) => {
    const ws = ends.rule;
    const mid = f => pct(ws.map(f), .5);
    return { rent: mid(w => w.money[n].rent), grant: mid(w => w.money[n].grant), land: mid(w => measure(w)[n].land), coop: mid(w => measure(w)[n].coop), took: mid(w => w.coopOut[n].took), gain: mid(w => w.coopOut[n].gain), left: mid(w => w.coopOut[n].n), flipped: mid(w => w.flipped[n]) };
  });
  return sum;
}
// Cut arrows: the same 50 twin pairs, run with and without the cut, under today's rules and the changed rules.
function pairStats(d) {
  const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
  return { lo: pct(d, .1), mid: pct(d, .5), hi: pct(d, .9), up: d.filter(x => x > 0).length, down: d.filter(x => x < 0).length };
}
function runCut(P, cut, runs) {
  const town = makeTown(P), Pc = Object.assign({}, P, { cut });
  const ends = { today: [[], []], rule: [[], []] };
  for (let s = 1; s <= runs; s++) for (const [key, on] of [['today', false], ['rule', true]]) [P, Pc].forEach((PP, j) => {
    const w = startWorld(town, s), rng = luckOf(s);
    for (let y = 0; y < P.years; y++) stepYear(w, PP, rng, on);
    ends[key][j].push(w.history[P.years]);
  });
  const mid = a => pairStats(a).mid, out = {};
  for (const key of ['today', 'rule']) out[key] = NB.map((_, n) => {
    const o = {};
    for (const k of MEASURE_KEYS) {
      const a = ends[key][0].map(m => m[n][k]), b = ends[key][1].map(m => m[n][k]);
      o[k] = { with: mid(a), cut: mid(b), d: pairStats(b.map((v, i) => v - a[i])) };
    }
    return o;
  });
  return out;
}
  return { COLS, ROWS, NB, CUTS, DEFAULTS, MEASURE_KEYS, makeTown, startWorld, luckOf, stepYear, measure, runMany, runCut, isTrustLand, priceOf }
  })()
  // END housing-abm model

  // Local wikis (localhost and *.localhost farm sites) get the working copy off the
  // sofi-proxy static server; everything else the shared copy beside the Graph Tool.
  const LOCAL = /(^|\.)localhost$/.test(window.location.hostname)
  const TOOLS = {
    housing: LOCAL ? 'http://localhost:8765/tools/housing-abm.html' : 'https://marc.relocalizecreativity.net/assets/Drag/housing-abm.html'
  }
  const RUNS = 50

  // ── the words a reader sees ──
  const W = {
    tag: 'Invented people · a rehearsal, not a forecast',
    title: 'Housing ABM',
    invented: 'Every household here is invented. This shows how a rule could play out, not what will happen in any real place.',
    today: 'Today\'s rules',
    changed: 'With the changed rules',
    rulesHead: 'The changed rules',
    otherHead: 'Set differently from the tool\'s starting values',
    noRules: 'No neighbourhood has adopted the changed rules. Open the tool, tick one, and save it back.',
    town: (t, y) => 'Town number ' + t + ', watched for ' + y + ' years. Both towns start with the same people and the same luck, so any difference comes from the changed rules.',
    year: (k, n) => 'Year ' + k + ' of ' + n,
    play: '▶ Play', pause: '❚❚ Pause',
    runs: '⟳ Run ' + RUNS + ' times',
    running: 'Running ' + RUNS + ' times…',
    open: 'Open ↗',
    openTip: 'Open full size to view and edit',
    chartOne: 'Lines: this one run. Dashed = today\'s rules, solid green = with the changed rules. One run is one story: press Run ' + RUNS + ' times to see how much is luck.',
    chartMany: 'Lines: this one run. Shaded: where the middle 80% of ' + RUNS + ' runs fell, grey for today\'s rules, green with the changed rules.',
    verdictHead: y => 'After ' + y + ' years, across ' + RUNS + ' runs (middle run shown). Each run is compared with its twin that had the same luck; clear = 9 runs in 10 go the same way.',
    clear: (way, pts, k) => 'Clear: ' + way + ' about ' + pts + ' points (' + k + ' of ' + RUNS + ' runs)',
    leaning: (way, k) => 'Leaning ' + way + ': ' + k + ' of ' + RUNS + ' runs, not enough to be sure',
    noise: (u, d) => 'Within the noise: up in ' + u + ' runs, down in ' + d,
    th: ['Where', 'Today\'s rules', 'Changed rules', 'Bigger than luck?'],
    hint: 'Each square is a house. The black dot means the household who lived there in year 0 still does.',
    savedBack: 'Saved from the Housing ABM.',
    adopted: '· rules adopted', nextDoor: '· next door',
    measures: [
      { k: 'orig', label: 'Households from year 0 still here' },
      { k: 'outside', label: 'Houses owned by outside landlords' },
      { k: 'low', label: 'Low-income households living here' },
      { k: 'ties', label: 'Neighbour ties still unbroken' },
      { k: 'offmkt', label: 'Homes off the market (trust or co-op)' }
    ],
    look: {
      home: { fill: '#efe3c8', name: 'Lived in by its owner' },
      local: { fill: '#9cc3e6', name: 'Local landlord' },
      outside: { fill: '#9f1d1d', name: 'Outside landlord' },
      trust: { fill: '#2f855a', name: 'Land trust rents it out' },
      coop: { fill: '#7c5cbf', name: 'Co-op home: members own it' }
    },
    ring: 'Ring: the land trust owns the land',
    dot: 'Dot: the year-0 household still lives here',
    chase: ['not at all', 'a little', 'somewhat', 'hard', 'very hard'],
    // The settings that are not part of a changed rule, said as sentences. A guess is marked as one.
    other: {
      sellBase: v => 'An owner sells with a chance of ' + v + '% a year.',
      sellOld: v => 'Owners over 70 sell ' + v + '% a year more often.',
      outsidePace: v => 'Outside landlords close ' + v + '% of the gap to market rent each year.',
      localPace: v => 'Local landlords close ' + v + '% of the gap to market rent each year.',
      renterMove: v => 'Renters move on for their own reasons ' + v + '% of the time each year.',
      leaveAt: v => 'A renter can\'t stay once rent takes more than ' + v + '% of their income.',
      outsideBuyers: v => 'Outside buyers arriving each year: ' + v + ' (a guess).',
      chase: v => 'How hard outside buyers chase cheaper prices: ' + W.chase[Math.round(v / 0.75)] + ' (a guess).',
      priceGrowth: v => 'Prices rise ' + v + '% a year, plus more where outside money is winning.',
      incomeGrowth: v => 'Incomes rise ' + v + '% a year.',
      upkeep: v => 'Upkeep, taxes and running costs take ' + v + '% of a house\'s value a year.',
      landShare: v => 'When the trust puts the land under a tenants\' co-op, it pays ' + v + '% of the price.',
      shareStart: v => 'A new co-op member pays a share worth ' + v + '% of the house\'s value.',
      shareGrowth: v => 'The co-op share grows ' + v + '% a year.',
      coopCharge: v => 'The co-op\'s monthly charge rises ' + v + '% a year, at cost.',
      cashOut: v => 'A co-op not on trust land may vote to sell at market: up to ' + v + '% a year (a guess).'
    }
  }

  function esc (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) }
  const listSay = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : (a[0] || '')
  const plural = (k, one) => k + ' ' + (k === 1 ? one : one + 's')

  // ── the item's settings over the model's own ──
  function settingsOf (M, item) {
    const P = JSON.parse(JSON.stringify(M.DEFAULTS)), s = item.settings
    if (s && typeof s === 'object') for (const k in s) {
      if (!(k in M.DEFAULTS)) continue
      if (k === 'ruleIn') P.ruleIn = Object.assign({}, M.DEFAULTS.ruleIn, s.ruleIn)
      else if (typeof s[k] === typeof M.DEFAULTS[k]) P[k] = s[k]
    }
    return P
  }

  // ── the rules as sentences ──
  function ruleSentences (M, P) {
    const where = M.NB.filter(nb => P.ruleIn[nb.id]).map(nb => nb.name)
    if (!where.length) return []
    const out = []
    out.push((where.length > 1
      ? 'Each of ' + listSay(where) + ' has its own land trust, which may match the best offer on any house for sale there, with a grant that buys ' + plural(P.trustPerYear, 'house') + ' a year.'
      : 'The land trust may match the best offer on any house for sale in ' + where[0] + ', with a grant that buys ' + plural(P.trustPerYear, 'house') + ' a year.') +
      ' It never sells, and charges ' + P.trustRent + '% of market rent.' +
      (P.revolve ? ' What its houses bring in above their costs goes back into buying more (a revolving fund).' : ''))
    if (P.sellStay) out.push('Sell and stay: an owner selling because of age or money trouble may sell to the trust and stay on as a renter (money for ' + P.stayPerYear + ' such homes a year).')
    if (P.coopTrust) out.push('The people living in the trust\'s houses become co-op members and own the buildings; the trust keeps the land for a ground rent of ' + P.groundLease + '% a year.')
    if (P.tenantFirst) out.push('Tenants\' first chance: when a landlord sells, the sitting tenant may buy the house as a co-op home' +
      (P.trustLand ? ', with the trust putting the land under it; they manage it ' + P.tenantWithTrust + '% of the time (a guess).' : ' on their own; they manage it ' + P.tenantAlone + '% of the time (a guess).'))
    return out
  }
  function otherSentences (M, P) {
    return Object.keys(W.other).filter(k => JSON.stringify(P[k]) !== JSON.stringify(M.DEFAULTS[k])).map(k => W.other[k](P[k]))
  }
  function question (M, P) {
    const where = M.NB.filter(nb => P.ruleIn[nb.id]).map(nb => nb.name)
    if (!where.length) return ''
    return 'If ' + (where.length > 1 ? 'the land trusts in ' + listSay(where) : where[0] + '\'s land trust') + ' could match any sale, who would still be here in ' + P.years + ' years — ' +
      (where.length === M.NB.length ? 'in all three neighbourhoods' : 'there, and next door') + '?'
  }

  // ── the item's text: a caption, then the rules in words (for search, and for a
  // wiki without this plugin) ──
  function describe (item) {
    const M = MODELS[item.model || 'housing'], P = settingsOf(M, item)
    const caption = String(item.text || '').split('\n')[0].trim() || W.title
    return [caption].concat(ruleSentences(M, P), otherSentences(M, P), [W.town(P.town, P.years)]).join('\n')
  }

  // ── one run, every year kept, so the slider can move back and forth ──
  // Per house per year one byte: owner (0-4), +8 if the year-0 household is still there, +16 if the trust owns the land.
  const OWNERS = ['home', 'local', 'outside', 'trust', 'coop']
  function runOnce (M, P) {
    const town = M.makeTown(P)
    const worlds = [M.startWorld(town, 1), M.startWorld(town, 1)], rngs = [M.luckOf(1), M.luckOf(1)]
    const snap = w => Uint8Array.from(w.houses, h => OWNERS.indexOf(h.owner) | (h.hh.orig ? 8 : 0) | (M.isTrustLand(h) ? 16 : 0))
    const frames = [[snap(worlds[0]), snap(worlds[1])]]
    for (let y = 0; y < P.years; y++) {
      M.stepYear(worlds[0], P, rngs[0], false); M.stepYear(worlds[1], P, rngs[1], true)
      frames.push([snap(worlds[0]), snap(worlds[1])])
    }
    return { frames, history: [worlds[0].history, worlds[1].history], worlds }
  }

  // ── the towns ──
  const CS = 11, GAP = 20, TOP = 20
  function drawHouse (ctx, x, y, owner, orig, ring, s) {
    s = s || CS
    ctx.fillStyle = W.look[owner].fill; ctx.fillRect(x + 0.5, y + 0.5, s - 1, s - 1)
    ctx.lineWidth = 1
    if (owner === 'local') { ctx.strokeStyle = '#3f6e99'; ctx.beginPath(); ctx.moveTo(x + 2, y + s / 2); ctx.lineTo(x + s - 2, y + s / 2); ctx.stroke() }
    if (owner === 'outside') { ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.moveTo(x + 2, y + s - 2); ctx.lineTo(x + s - 2, y + 2); ctx.stroke() }
    if (owner === 'coop') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(x + 2.5, y + s / 2 + 1); ctx.lineTo(x + s / 2, y + 2.5); ctx.lineTo(x + s - 2.5, y + s / 2 + 1); ctx.stroke() }
    if (ring) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s / 2 - 1.6, 0, 7); ctx.stroke() }
    if (orig) { ctx.fillStyle = '#111'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x + 3, y + 3, 1.7, 0, 7); ctx.fill(); ctx.stroke() }
  }
  function drawTown (cv, M, P, frame, ruleWorld) {
    const CW = M.NB.length * M.COLS * CS + (M.NB.length - 1) * GAP, CH = TOP + M.ROWS * CS + 2
    const dpr = window.devicePixelRatio || 1
    cv.width = CW * dpr; cv.height = CH * dpr; cv.style.aspectRatio = CW + '/' + CH
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, CW, CH)
    M.NB.forEach((nb, n) => {
      const x0 = n * (M.COLS * CS + GAP), on = ruleWorld && P.ruleIn[nb.id]
      ctx.font = '700 12px system-ui,sans-serif'; ctx.fillStyle = '#0f172a'; ctx.fillText(nb.name, x0, 14)
      if (on) {
        const tw = ctx.measureText(nb.name).width
        ctx.font = '600 10px system-ui,sans-serif'; ctx.fillStyle = '#047857'; ctx.fillText(W.adopted, x0 + tw + 5, 14)
        ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2; ctx.strokeRect(x0 - 1.5, TOP - 1.5, M.COLS * CS + 3, M.ROWS * CS + 3)
      }
    })
    const per = M.ROWS * M.COLS
    for (let i = 0; i < frame.length; i++) {
      const n = Math.floor(i / per), r = Math.floor((i % per) / M.COLS), c = i % M.COLS, b = frame[i]
      drawHouse(ctx, n * (M.COLS * CS + GAP) + c * CS, TOP + r * CS, OWNERS[b & 7], b & 8, b & 16)
    }
  }
  function keyHTML () {
    const sw = (k, orig, ring) => `<canvas width="${CS * 2}" height="${CS * 2}" data-sw="${k}" data-orig="${orig ? 1 : ''}" data-ring="${ring ? 1 : ''}" style="width:${CS + 2}px;height:${CS + 2}px;vertical-align:-2px"></canvas>`
    return Object.keys(W.look).map(k => `<span style="white-space:nowrap">${sw(k, false, k === 'trust')} ${esc(W.look[k].name)}</span>`).join(' ') +
      ` <span style="white-space:nowrap">${sw('coop', false, true)} ${esc(W.ring)}</span> <span style="white-space:nowrap">${sw('home', true, false)} ${esc(W.dot)}</span>`
  }
  function paintKey ($item) {
    $item.find('canvas[data-sw]').each((_, cv) => { const ctx = cv.getContext('2d'); ctx.setTransform(2, 0, 0, 2, 0, 0); drawHouse(ctx, 0, 0, cv.dataset.sw, !!cv.dataset.orig, !!cv.dataset.ring) })
  }

  // ── the chart: one small panel per neighbourhood ──
  function chartSVG (M, P, st) {
    const key = st.mKey, PW = 170, H = 165, L = 32, R = 6, T = 30, B = 22, Y = P.years
    let s = `<svg viewBox="0 0 ${PW * M.NB.length} ${H}" style="width:100%;height:auto;display:block;background:#fff" font-family="system-ui,sans-serif" role="img" aria-label="${esc(W.measures.find(m => m.k === key).label)}">`
    M.NB.forEach((nb, n) => {
      const ox = n * PW, sx = y => ox + L + (PW - L - R) * y / Y, sy = v => T + (H - T - B) * (1 - v / 100)
      s += `<text x="${ox + L}" y="13" font-size="13" font-weight="700" fill="#0f172a">${esc(nb.name)}</text><text x="${ox + L}" y="26" font-size="11" fill="${P.ruleIn[nb.id] ? '#047857' : '#64748b'}">${esc(P.ruleIn[nb.id] ? W.adopted.replace(/^· /, '') : W.nextDoor.replace(/^· /, ''))}</text>`
      for (const v of [0, 50, 100]) s += `<line x1="${ox + L}" x2="${ox + PW - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e2e8f0"/><text x="${ox + L - 3}" y="${sy(v) + 3}" font-size="11" text-anchor="end" fill="#64748b">${v}%</text>`
      s += `<text x="${sx(0)}" y="${H - 6}" font-size="11" fill="#64748b">year 0</text><text x="${sx(Y)}" y="${H - 6}" font-size="11" text-anchor="end" fill="#64748b">${Y}</text>`
      if (st.bands) {
        const band = (b, fill) => `<polygon fill="${fill}" points="${b.map((p, y) => sx(y) + ',' + sy(p.hi)).concat(b.map((p, y) => sx(y) + ',' + sy(p.lo)).reverse()).join(' ')}"/>`
        s += band(st.bands.today[n][key], 'rgba(100,116,139,.18)') + band(st.bands.rule[n][key], 'rgba(16,185,129,.2)')
      }
      const line = (hist, attrs) => `<polyline fill="none" ${attrs} points="${hist.slice(0, st.k + 1).map((m, y) => sx(y) + ',' + sy(m[n][key])).join(' ')}"/>`
      s += line(st.run.history[0], 'stroke="#475569" stroke-width="1.6" stroke-dasharray="4 3"') + line(st.run.history[1], 'stroke="#059669" stroke-width="2"')
      const a = st.run.history[0][st.k][n][key], b = st.run.history[1][st.k][n][key], x = sx(st.k)
      s += `<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="#94a3b8" stroke-dasharray="2 3"/>`
      const ax = Math.max(ox + L + 40, Math.min(x, ox + PW - R) - 2)
      s += `<text x="${ax}" y="${sy(a) + (a > b ? -5 : 12)}" font-size="12" text-anchor="end" fill="#475569" paint-order="stroke" stroke="#fff" stroke-width="3">${Math.round(a)}%</text>`
      s += `<text x="${ax}" y="${sy(b) + (b >= a ? -5 : 12)}" font-size="12" text-anchor="end" fill="#047857" font-weight="700" paint-order="stroke" stroke="#fff" stroke-width="3">${Math.round(b)}%</text>`
    })
    return s + '</svg>'
  }

  // ── the verdict: each changed-rule run against its twin with the same luck ──
  function verdictHTML (M, P, bands) {
    const Y = P.years
    let rows = ''
    for (const m of W.measures) {
      let group = ''
      M.NB.forEach((nb, n) => {
        const a = bands.today[n][m.k][Y], b = bands.rule[n][m.k][Y], d = bands.diff[n][m.k]
        if (m.k === 'offmkt' && a.mid === 0 && b.mid === 0) return
        const clear = d.lo > 0 || d.hi < 0, way = d.mid > 0 ? 'up' : 'down', most = Math.max(d.up, d.down)
        const say = clear ? W.clear(way, Math.abs(Math.round(d.mid)), most) : most >= RUNS * 0.7 ? W.leaning(way, most) : W.noise(d.up, d.down)
        const col = clear ? 'color:#065f46;font-weight:700' : most >= RUNS * 0.7 ? 'color:#92400e' : 'color:#64748b'
        group += `<tr><td style="padding:2px 6px 2px 0">${esc(nb.name)}${P.ruleIn[nb.id] ? ' <span style="color:#047857">(rules)</span>' : ''}</td><td style="padding:2px 6px">${Math.round(a.mid)}%</td><td style="padding:2px 6px">${Math.round(b.mid)}%</td><td style="padding:2px 0 2px 6px;${col}">${esc(say)}</td></tr>`
      })
      if (group) rows += `<tr><td colspan="4" style="padding:6px 0 1px;font-weight:700;color:#334155;border-bottom:1px solid #e2e8f0">${esc(m.label)}</td></tr>` + group
    }
    return `<p style="margin:8px 0 4px;font-size:12px;color:#334155">${esc(W.verdictHead(Y))}</p>
      <table style="border-collapse:collapse;width:100%;font-size:12px"><tr>${W.th.map(t => `<th style="text-align:left;font-size:10.5px;color:#64748b;padding:2px 6px 2px 0">${esc(t)}</th>`).join('')}</tr>${rows}</table>`
  }

  // ── drawing the item ──
  function emit ($item, item) {
    const M = MODELS[item.model || 'housing']
    $item.empty()
    if (!M) { $item.append(`<p style="background:#eee;padding:15px">There is no model called "${esc(item.model)}" in this version of the plugin.</p>`); return }
    const P = settingsOf(M, item)
    const caption = String(item.text || '').split('\n')[0].trim() || W.title
    const rules = ruleSentences(M, P), other = otherSentences(M, P), q = question(M, P)
    const btn = 'cursor:pointer;font:inherit;font-size:12px;padding:3px 10px'
    $item.append(`
      <div class="rcnabm" style="background:#f5f5f5;padding:8px;font-size:13px;line-height:1.45">
        <div style="font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#92400e">${esc(W.tag)}</div>
        <div style="font-weight:600;font-size:14px;margin:0 0 4px">${esc(caption)}</div>
        ${q ? `<p style="margin:0 0 6px;font-size:14px;color:#0f172a">${esc(q)}</p>` : ''}
        <div style="background:#ecfdf5;border:1px solid #34d399;border-radius:6px;padding:6px 9px;margin:0 0 6px">
          <div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#334155">${esc(W.rulesHead)}</div>
          ${rules.length ? `<ul style="margin:2px 0 0;padding-left:18px">${rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : `<p style="margin:2px 0 0">${esc(W.noRules)}</p>`}
        </div>
        ${other.length ? `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:6px 9px;margin:0 0 6px">
          <div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#334155">${esc(W.otherHead)}</div>
          <ul style="margin:2px 0 0;padding-left:18px">${other.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
        <p style="margin:0 0 6px;font-size:12px;color:#475569">${esc(W.town(P.town, P.years))}</p>
        <div style="background:#fef3c7;border:1px solid #fcd34d;color:#78350f;border-radius:6px;padding:4px 9px;font-size:12px;margin:0 0 6px">${esc(W.invented)}</div>
        <div style="background:#fff;border:1px solid #ddd;padding:6px">
          <div style="font-size:12px;font-weight:700">${esc(W.today)}</div>
          <canvas class="rcnabm-cv0" style="width:100%;display:block"></canvas>
          <div style="font-size:12px;font-weight:700;color:#047857;margin-top:4px">${esc(W.changed)}</div>
          <canvas class="rcnabm-cv1" style="width:100%;display:block"></canvas>
          <div style="font-size:11px;color:#475569;margin-top:4px">${esc(W.hint)}</div>
          <div style="font-size:11px;color:#334155;margin-top:3px">${keyHTML()}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;padding:6px 0">
          <button class="rcnabm-play" style="${btn};font-weight:700">${W.play}</button>
          <input type="range" class="rcnabm-range" min="0" max="${P.years}" value="${P.years}" style="flex:1">
          <b class="rcnabm-year" style="min-width:86px;text-align:right;font-size:12px"></b>
        </div>
        <div style="background:#fff;border:1px solid #ddd;padding:6px">
          <select class="rcnabm-measure" style="font:inherit;font-size:12px;margin-bottom:4px">${W.measures.map(m => `<option value="${m.k}">${esc(m.label)}</option>`).join('')}</select>
          <div class="rcnabm-chart"></div>
          <div class="rcnabm-chartnote" style="font-size:11px;color:#64748b;margin-top:3px"></div>
          <div class="rcnabm-verdict"></div>
        </div>
        <div style="padding:6px 0 0;display:flex;gap:6px;justify-content:center;flex-wrap:wrap">
          <button class="rcnabm-runs" style="${btn}">${W.runs}</button>
          <button class="rcnabm-open" style="${btn}" title="${W.openTip}">${W.open}</button>
        </div>
        <div class="rcnabm-msg" style="font-size:12px;color:#92400e;padding-top:4px;text-align:center"></div>
      </div>`)
  }

  let popup = null, pendingItem = null, pending$item = null

  function openTool ($item, item) {
    pendingItem = item; pending$item = $item
    popup = window.open(item.tool || TOOLS[item.model || 'housing'], 'rcnabm', 'popup,height=900,width=1440')
    if (popup) try { popup.focus() } catch (e) {}
  }

  function save ($item, item) {
    item.text = describe(item)
    wiki.pageHandler.put($item.parents('.page:first'), { type: 'edit', id: item.id, item })
    emit($item, item); bind($item, item)
  }

  function bind ($item, item) {
    $item.off('.rcnabm')
    const M = MODELS[item.model || 'housing']
    if (!M) return
    const P = settingsOf(M, item)
    const st = { run: runOnce(M, P), k: P.years, mKey: 'orig', bands: null, timer: 0 }

    function show () {
      const f = st.run.frames[st.k]
      drawTown($item.find('.rcnabm-cv0')[0], M, P, f[0], false)
      drawTown($item.find('.rcnabm-cv1')[0], M, P, f[1], true)
      $item.find('.rcnabm-year').text(W.year(st.k, P.years))
      $item.find('.rcnabm-range').val(st.k)
      $item.find('.rcnabm-chart').html(chartSVG(M, P, st))
      $item.find('.rcnabm-chartnote').text(st.bands ? W.chartMany : W.chartOne)
    }
    function stop () { clearInterval(st.timer); st.timer = 0; $item.find('.rcnabm-play').text(W.play) }
    function play () {
      if (st.timer) return stop()
      if (st.k >= P.years) st.k = 0
      $item.find('.rcnabm-play').text(W.pause)
      show()
      st.timer = setInterval(() => { st.k++; show(); if (st.k >= P.years) stop() }, 550)
    }

    paintKey($item)
    show()

    $item.on('click.rcnabm', '.rcnabm-play', e => { e.stopPropagation(); play() })
    $item.on('input.rcnabm', '.rcnabm-range', e => { stop(); st.k = +e.target.value; show() })
    $item.on('change.rcnabm', '.rcnabm-measure', e => { st.mKey = e.target.value; show() })
    $item.on('click.rcnabm', '.rcnabm-runs', e => {
      e.stopPropagation()
      const $b = $item.find('.rcnabm-runs'); $b.prop('disabled', true).text(W.running)
      setTimeout(() => {   // let "Running…" show before the browser is busy
        st.bands = M.runMany(P, RUNS)
        $item.find('.rcnabm-verdict').html(verdictHTML(M, P, st.bands))
        $b.prop('disabled', false).text(W.runs)
        show()
      }, 30)
    })
    $item.on('click.rcnabm', '.rcnabm-open', e => { e.stopPropagation(); openTool($item, item) })
    $item.on('dblclick.rcnabm', e => {
      if ($(e.target).closest('canvas, input, select, button, .rcnabm-chart, .rcnabm-verdict').length) return
      wiki.textEditor($item, item)
    })
  }

  // ── the tool talks back ──
  // Only the popup this page opened is listened to.
  function listener (event) {
    const d = event.data
    if (!d || d.toolType !== 'rcn-abm' || !popup || event.source !== popup) return
    if (d.action === 'ready' && pendingItem) {
      const $page = pending$item ? pending$item.parents('.page:first') : null
      const pageTitle = $page ? (($page.data('data') || {}).title || $page.find('h1').first().text().trim()) : undefined
      popup.postMessage({ toolType: 'rcn-abm', action: 'loadSettings', model: pendingItem.model || 'housing', settings: pendingItem.settings || {}, pageTitle }, '*')
    } else if (d.action === 'saveSettings' && pendingItem && pending$item) {
      if (!d.settings || typeof d.settings !== 'object' || (d.model || 'housing') !== (pendingItem.model || 'housing')) return
      const item = pendingItem, $item = pending$item
      item.model = item.model || 'housing'
      item.settings = d.settings
      save($item, item)
      $item.find('.rcnabm-msg').text(W.savedBack)
    }
  }

  if (typeof window !== 'undefined') {
    window.plugins.rcnabm = { emit, bind, describe }
    if (!window.rcnabmListener) {
      window.rcnabmListener = listener
      window.addEventListener('message', listener)
    }
  }
})()
