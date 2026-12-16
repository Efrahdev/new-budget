'use strict';
/* Add entry, owner Dec 2026 (second round):
   (1) Discretionary is the last category tile, bottom row, right-most column (near the thumb), whatever the number of
       categories or columns.
   (2) Picking Discretionary picks the Kashmir tag by itself ("by default Kashmir, the tag should be chosen").
   (3) Amount opens the number keyboard (inputmode decimal: digits and a point for paise).
   (4) No category is picked for a new entry, nor after Add another, and nothing saves until one is (the same check as
       Cash/Bank/Card, with the same red ring). The real fillCatChips, setCat, discDefaultTag, discTagChips, entryCheck,
       openEntry and saveEntry run here against a small stand-in for the page. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const X = require('./lib/extract');

const SRC = X.read('index.html');
const plain = o => JSON.parse(JSON.stringify(o));

const CATS = () => [
  {id: 'groc', name: 'Groceries', short: 'Household', type: 'Expense'},
  {id: 'disc', name: 'Discretionary', type: 'Expense', unplanned: true},
  {id: 'misc', name: 'Miscellaneous', short: 'Misc', type: 'Expense'},
  {id: 'fuel', name: 'Fuel', type: 'Expense'},
  {id: 'sal', name: 'Salary', type: 'Income'},
  {id: 'atm', name: 'ATM cash', type: 'Transfer', role: 'atm'},
  {id: 'ccpay', name: 'Card bill payment', type: 'Transfer', role: 'cardpay'},
  {id: 'cardadj', name: 'Card adjustment', type: 'Transfer', role: 'cardadj'}
];

/* ---- (1) the tiles ---- */
function tiles(cfg) {
  const out = {};
  const sb = {state: {config: cfg}, $: s => out[s] || (out[s] = {}), paint: (el, h) => { el.html = h; }, esc: s => String(s)};
  const f = X.load(SRC, ['discIds', 'fillCatChips'], sb); Object.assign(sb, f);
  f.fillCatChips();
  const h = out['#eCatChips'].html;
  return {html: h, ids: [...h.matchAll(/data-id="([^"]+)"/g)].map(m => m[1]), pinned: [...h.matchAll(/class="chipb cdisc"[^>]*data-id="([^"]+)"/g)].map(m => m[1])};
}

test('Discretionary is the last tile, pinned to the last column; the others keep their order', () => {
  const T = tiles({categories: CATS(), chips: ['misc', 'groc']});
  assert.deepEqual(T.ids, ['misc', 'groc', 'fuel', 'sal', 'atm', 'ccpay', 'disc'], 'pinned first, then spending, then income/transfers, Discretionary last');
  assert.deepEqual(T.pinned, ['disc']);
  assert.ok(T.html.indexOf('chipsep') < T.html.indexOf('data-id="disc"'), 'after the line too, so it is the very last tile');
  assert.doesNotMatch(T.html, /cardadj/, 'card adjustments stay off the tiles');
});

test('Discretionary stays last even when it is one of the pinned quick picks, or when there are no income/transfer tiles', () => {
  assert.deepEqual(tiles({categories: CATS(), chips: ['disc', 'groc']}).ids.slice(-1), ['disc']);
  const only = tiles({categories: CATS().filter(c => c.type === 'Expense'), chips: []});
  assert.deepEqual(only.ids, ['groc', 'misc', 'fuel', 'disc']);
  assert.doesNotMatch(only.html, /chipsep/);
});

test('two unplanned categories: both at the end, only the last one pinned to the corner', () => {
  const cats = CATS(); cats.splice(3, 0, {id: 'gift', name: 'Gifts', type: 'Expense', unplanned: true});
  const T = tiles({categories: cats, chips: []});
  assert.deepEqual(T.ids.slice(-2), ['disc', 'gift']);
  assert.deepEqual(T.pinned, ['gift']);
});

test('the CSS pins .cdisc to the last column of the 3- and 4-column grids', () => {
  assert.match(SRC, /#entryForm #eCatChips \.cdisc\{grid-column:-2\/-1\}/);
  assert.match(SRC, /#entryForm \.gridchips\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}/);
  assert.match(SRC, /@media \(min-width:560px\)\{#entryForm \.gridchips\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}/);
  assert.match(SRC, /#entryForm \.chipsep\{grid-column:1\/-1;margin:2px 0\}/);
});

/* CSS Grid's auto-placement (sparse, row flow) for exactly the items the tiles use: plain tiles (span 1), the full-width
   line (grid-column 1/-1) and the last tile with a fixed column (grid-column -2/-1). Spec: css-grid-1 §8.5. */
function place(items, cols) {
  const used = new Set(), at = [], key = (r, c) => r + ':' + c; let row = 0, col = 0;
  for (const it of items) {
    if (it === 'line') { // definite column span 1/-1: column start 0
      if (col > 0) row++;
      while ([...Array(cols).keys()].some(c => used.has(key(row, c)))) row++;
      for (let c = 0; c < cols; c++) used.add(key(row, c));
      at.push([row, 0]); col = 0; continue;
    }
    if (it === 'corner') { // definite column: the last
      const c = cols - 1; if (c < col) row++; col = c;
      while (used.has(key(row, col))) row++;
      used.add(key(row, col)); at.push([row, col]); continue;
    }
    for (;;) { // auto: next free cell from the cursor
      if (col >= cols) { col = 0; row++; }
      if (!used.has(key(row, col))) break;
      col++;
    }
    used.add(key(row, col)); at.push([row, col]);
  }
  return at;
}

test('placed as a browser does, Discretionary always lands in the bottom row, right-most column (3 or 4 across, any count)', () => {
  for (const cols of [3, 4]) for (let spend = 0; spend <= 14; spend++) for (let rest = 0; rest <= 7; rest++) {
    const items = Array(spend).fill('tile').concat(rest ? ['line'].concat(Array(rest).fill('tile')) : [], ['corner']);
    const at = place(items, cols), last = at[at.length - 1], bottom = Math.max(...at.map(p => p[0]));
    const label = `${cols} across, ${spend} spending, ${rest} other`;
    assert.equal(last[0], bottom, label + ': on the bottom row');
    assert.equal(last[1], cols - 1, label + ': in the right-most column');
    assert.equal(at.filter(p => p[0] === last[0] && p[1] === last[1]).length, 1, label + ': on nothing else');
  }
});

/* ---- (2) the default tag ---- */
function tagger(tags, opts = {}) {
  const txns = {}; (opts.used || []).forEach(([tag, n], i) => { for (let k = 0; k < n; k++) txns['u' + i + '_' + k] = {cat: 'disc', tag}; });
  const sb = {state: {config: Object.assign({categories: CATS()}, opts.cfg), cycles: {c: {txns}}}, readPref: () => ({discTags: tags})};
  const f = X.load(SRC, ['discIds', 'discTagList', 'DISC_TAG_DEFAULT', 'discDefaultTag'], sb); Object.assign(sb, f);
  return f.discDefaultTag();
}

test('the default tag is your Kashmir tag, however it is spelt', () => {
  assert.equal(tagger(['Gold', 'Kashmir trip', 'Phone']), 'Kashmir trip');
  assert.equal(tagger(['kashmir', 'Gold']), 'kashmir');
  assert.equal(tagger(['Cachemire']), 'Cachemire');
  assert.equal(tagger(['Kashmir 2026', 'Kashmir', 'Gold']), 'Kashmir', 'several: the one named just Kashmir');
  assert.equal(tagger(['Kashmir hotel', 'Kashmir trip'], {used: [['Kashmir trip', 3], ['Kashmir hotel', 1]]}), 'Kashmir trip', 'several: the one used most');
  assert.equal(tagger(['Gold', 'Phone']), 'Kashmir', 'none yet: Kashmir itself');
  assert.equal(tagger([]), 'Kashmir');
  assert.equal(tagger(['Gold', 'Kashmir trip'], {cfg: {discTagDefault: 'gold'}}), 'Gold', 'config.discTagDefault names another default');
});

/* ---- the form on a stand-in page ---- */
function page(opts = {}) {
  const els = {}, log = [];
  const classList = () => { const s = new Set(); return {add: c => s.add(c), remove: c => s.delete(c), toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); }, contains: c => s.has(c)}; };
  const mk = name => ({name, value: '', textContent: '', className: '', hidden: false, checked: false, open: false, scrollLeft: 0, scrollTop: 0, dataset: {}, attrs: {},
    classList: classList(), parentElement: {name: name + '^', classList: classList(), hidden: false},
    setAttribute(k, v) { this.attrs[k] = v; }, contains: n => !!n && n.inForm === true, inForm: true, focus() {}});
  const $ = sel => els[sel] || (els[sel] = mk(sel));
  $('#entryScrim').hidden = true;
  const segs = ['cash', 'bank', 'card'].map(v => Object.assign(mk('seg-' + v), {dataset: {v}}));
  const accounts = [{id: 'b1', name: 'HDFC', cls: 'Bank'}, {id: 'b2', name: 'SBI', cls: 'Bank'}];
  const cats = CATS(), cm = Object.fromEntries(cats.map(c => [c.id, c])), am = Object.fromEntries(accounts.map(a => [a.id, a]));
  const pref = Object.assign({cat: 'groc', inv: '', discTags: ['Gold', 'Kashmir trip']}, opts.pref); // cat: what an older version remembered
  const catTiles = cats.map(c => Object.assign(mk('tile-' + c.id), {dataset: {id: c.id}}));
  const sb = {
    console, setTimeout: fn => { sb.timers.push(fn); }, timers: [], Object, String, Number, Array, JSON, Math, Date, Set, isFinite,
    $, document: {activeElement: null, querySelectorAll: sel => sel === '#ePaySeg .segb' ? segs : sel === '#eCatChips .chipb' ? catTiles : []},
    state: {config: {accounts, categories: cats, payBanks: [], chips: []}, mine: {}, cur: '2026-12', cycles: {}},
    ctx: () => ({cm, am, res: id => id, latest: {}, txns: []}),
    readPref: () => pref, writePref: p => { log.push(['writePref', p]); Object.assign(pref, p); },
    isCardPay: (c, m) => (m[c] || {}).role === 'cardpay', isInvest: () => false, isRedeem: () => false,
    cardList: () => [{id: 'k1', name: 'Amex'}, {id: 'k2', name: 'HDFC card'}], cardName: id => id, invAccts: () => [],
    paint: (el, h) => { el.html = h; }, esc: s => String(s), acctHint: () => '', rdHint: () => '', bankNoMove: () => '', isEntry: () => false, chipsShow() {},
    fmtDate: d => d, dayOf: () => 1, stmtFor: d => d, dueOf: () => '',
    ensureInvestCat() {}, fillCatOptions() {}, rdCost: () => 0, redeemPlan: () => ({}), rdTake: () => 0, forKey: () => '', budgetKey: () => '2026-12',
    setEntryDate: d => { $('#eDate').value = d; }, todayStr: () => '2026-12-16', remFillFor() {}, remFill() {},
    dropKeyboard: () => log.push('dropKeyboard'), focusBox: (el, quiet) => { log.push(['focus', el.name, !!quiet]); sb.document.activeElement = el; },
    reveal: el => log.push(['reveal', el.name]),
    entryAmount: v => v === '' ? NaN : +v, forOk: () => true, arm: () => true, newId: () => 'new' + log.length, writeErr: e => String(e),
    API: {putTxn: async t => { log.push(['putTxn', t]); }}, remAfterSave() {}, impactToast: h => log.push(['toast', h]), cycleLabel: k => k, buzz() {},
    renderFor() {}, closeEntry: () => { log.push('closeEntry'); $('#entryScrim').hidden = true; }
  };
  const names = ['payMode', 'payAcct', 'payCard', 'payInv', 'payWas', 'discAuto'];
  const code = [X.decl(SRC, 'payMode'), X.decl(SRC, 'payPick'), X.fn(SRC, 'entryPay'), X.fn(SRC, 'entryCheck'), X.fn(SRC, 'payBanks'), X.fn(SRC, 'renderPay'), X.fn(SRC, 'setPay'),
    X.fn(SRC, 'updCardHint'), X.decl(SRC, 'discIds'), X.fn(SRC, 'discTagList'), X.decl(SRC, 'DISC_TAG_DEFAULT'), X.fn(SRC, 'discDefaultTag'), X.decl(SRC, 'discAuto'), X.fn(SRC, 'discTagChips'),
    X.fn(SRC, 'setCat'), X.fn(SRC, 'fillCatChips'),
    X.fn(SRC, 'openEntry'), X.fn(SRC, 'focusAmount'), X.fn(SRC, 'saveEntry'), X.decl(SRC, 'entryFor'), X.decl(SRC, 'editing')].join('\n') +
    `\n;({renderPay, setPay, setCat, openEntry, saveEntry, entryCheck, ${names.map(n => `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }`).join(', ')}})`;
  const f = vm.runInNewContext(code, sb, {filename: 'entry-form.js'});
  const saved = () => log.filter(x => Array.isArray(x) && x[0] === 'putTxn').map(x => x[1]);
  const catRing = () => $('#eCatChips').parentElement.classList.contains('need'), payRing = () => $('#ePaySeg').parentElement.classList.contains('need');
  const lit = () => catTiles.filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.dataset.id);
  return {f, $, log, sb, saved, catRing, payRing, lit, pref};
}

test('a new entry starts with no category, even though an older version remembered one', () => {
  const P = page({pref: {cat: 'groc'}});
  P.f.openEntry();
  assert.equal(P.$('#eCat').value, '');
  assert.deepEqual(P.lit(), [], 'no tile lit');
  assert.equal(P.$('#eDiscTagBox').hidden, true);
});

test('editing keeps the stored category', () => {
  const P = page();
  P.f.openEntry({id: 't1', date: '2026-12-10', amount: 450, cat: 'fuel', acct: 'b1', card: ''});
  assert.equal(P.$('#eCat').value, 'fuel');
  assert.deepEqual(P.lit(), ['fuel']);
});

test('picking Discretionary picks the Kashmir tag; leaving it untouched and switching away takes it off', () => {
  const P = page();
  P.f.openEntry();
  P.f.setCat('groc');
  assert.equal(P.$('#eTag').value, '', 'other categories get no tag');
  P.f.setCat('disc');
  assert.equal(P.$('#eTag').value, 'Kashmir trip');
  assert.equal(P.$('#eDiscTagBox').hidden, false);
  assert.match(P.$('#eDiscTags').html, /data-v="Kashmir trip" aria-pressed="true"/, 'shown as the lit tag');
  P.f.setCat('disc'); // a second tap on the same tile changes nothing
  assert.equal(P.$('#eTag').value, 'Kashmir trip');
  P.f.setCat('fuel');
  assert.equal(P.$('#eTag').value, '', 'a Fuel entry does not carry the Kashmir tag');
  P.f.setCat('disc');
  assert.equal(P.$('#eTag').value, 'Kashmir trip', 'and back again');
});

test('a tag you chose yourself is never replaced or taken away', () => {
  const P = page();
  P.f.openEntry();
  P.$('#eTag').value = 'Gold'; P.f.setCat('disc');
  assert.equal(P.$('#eTag').value, 'Gold');
  P.f.setCat('disc'); P.$('#eTag').value = 'Phone'; P.f.setCat('groc');
  assert.equal(P.$('#eTag').value, 'Phone', 'changed by you, so it stays');
});

test('a brand new default tag still shows as a lit button', () => {
  const P = page({pref: {discTags: ['Gold']}});
  P.f.openEntry(); P.f.setCat('disc');
  assert.equal(P.$('#eTag').value, 'Kashmir');
  assert.match(P.$('#eDiscTags').html, /data-v="Kashmir" aria-pressed="true"/);
});

test('editing a Discretionary entry keeps its own tag, even none', () => {
  const P = page();
  P.f.openEntry({id: 't2', date: '2026-12-10', amount: 9000, cat: 'disc', acct: 'cash', card: '', tag: 'Gold'});
  assert.equal(P.$('#eTag').value, 'Gold');
  const Q = page();
  Q.f.openEntry({id: 't3', date: '2026-12-10', amount: 9000, cat: 'disc', acct: 'cash', card: '', tag: ''});
  assert.equal(Q.$('#eTag').value, '', 'an old untagged entry is not tagged behind your back');
});

test('entryCheck: no category is refused first; with no payment either, both are named', () => {
  const P = page();
  const a = plain(P.f.entryCheck({cat: '', mode: 'cash'}));
  assert.equal(a.need, 'cat'); assert.match(a.err, /Choose a category/); assert.ok(!('acct' in a));
  const b = plain(P.f.entryCheck({cat: '', mode: ''}));
  assert.equal(b.need, 'cat'); assert.equal(b.also, 'mode'); assert.match(b.err, /category, and how it was paid: Cash, Bank or Card/);
  assert.equal(plain(P.f.entryCheck({cat: 'groc', mode: ''})).need, 'mode');
  assert.deepEqual(plain(P.f.entryCheck({cat: 'groc', mode: 'cash'})), {acct: 'cash', card: '', invTo: ''});
});

test('Save with no category is refused: nothing stored, message shown, the category tiles ringed', async () => {
  const P = page();
  P.f.openEntry(); P.$('#eAmt').value = '450'; P.f.setPay('cash');
  await P.f.saveEntry(false);
  assert.deepEqual(P.saved(), []);
  assert.equal(P.$('#eErr').hidden, false); assert.match(P.$('#eErr').textContent, /Choose a category/);
  assert.ok(P.catRing()); assert.ok(!P.payRing());
  assert.ok(P.log.some(x => Array.isArray(x) && x[0] === 'reveal' && x[1] === '#eCatChips^'));
  assert.ok(!P.log.includes('closeEntry'));
  await P.f.saveEntry(true); // Add another: same check
  assert.deepEqual(P.saved(), []);
  P.f.setCat('groc');
  assert.ok(!P.catRing(), 'the ring goes once a category is tapped');
  await P.f.saveEntry(false);
  assert.equal(P.saved().length, 1); assert.equal(P.saved()[0].cat, 'groc');
});

test('nothing picked at all: both the category tiles and Cash/Bank/Card are ringed', async () => {
  const P = page();
  P.f.openEntry(); P.$('#eAmt').value = '450';
  await P.f.saveEntry(false);
  assert.deepEqual(P.saved(), []);
  assert.ok(P.catRing() && P.payRing());
});

test('a category that no longer exists counts as none', async () => {
  const P = page();
  P.f.openEntry({id: 'old', date: '2026-11-02', amount: 99, cat: 'gone', acct: 'cash', card: ''});
  await P.f.saveEntry(false);
  assert.deepEqual(P.saved(), []); assert.ok(P.catRing());
});

test('Add another clears the category and its Discretionary tag; the next one needs a category again', async () => {
  const P = page();
  P.f.openEntry(); P.$('#eAmt').value = '9000'; P.f.setCat('disc'); P.f.setPay('cash');
  await P.f.saveEntry(true);
  assert.equal(P.saved().length, 1); assert.equal(P.saved()[0].tag, 'Kashmir trip'); assert.equal(P.saved()[0].cat, 'disc');
  assert.equal(P.$('#eCat').value, ''); assert.deepEqual(P.lit(), []); assert.equal(P.$('#eTag').value, '');
  P.$('#eAmt').value = '300'; P.f.setPay('cash');
  await P.f.saveEntry(true);
  assert.equal(P.saved().length, 1, 'refused: no category');
  assert.ok(P.catRing());
  const w = P.log.filter(x => Array.isArray(x) && x[0] === 'writePref').map(x => x[1]);
  assert.ok(w.every(p => !('cat' in p)), 'the category is never remembered');
});

test('no stray default category anywhere', () => {
  assert.doesNotMatch(SRC, /pref\.cat\b/, 'the remembered category is never read');
  assert.doesNotMatch(SRC, /writePref\(\{cat\b/, 'nor written');
  assert.match(X.fn(SRC, 'openEntry'), /const startCat = t \? t\.cat : '';/);
  assert.doesNotMatch(X.fn(SRC, 'openEntry'), /categories\[0\]/, 'not the first category either');
});

/* ---- (3) the keyboard ---- */
test('Amount asks for the number keyboard (digits and a point for paise), and nothing switches it back', () => {
  const tag = SRC.match(/<div id="eAmt"[^>]*>/)[0];
  assert.match(tag, /inputmode="decimal"/);
  assert.doesNotMatch(tag, /inputmode="text"/);
  assert.doesNotMatch(SRC, /eAmt['"]?\)?\.setAttribute\(['"]inputmode/);
  assert.doesNotMatch(SRC, /#eAmt[^;\n]*inputMode/);
  assert.match(tag, /enterkeyhint="next"/, 'Next still adds a plus where the keyboard has one');
});
