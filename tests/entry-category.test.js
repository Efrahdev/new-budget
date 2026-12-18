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

/* ---- (1) the tiles: one even grid, Discretionary in a middle row of the right-most column ---- */
// Arhaan's categories as his phone showed them on 16 Dec 2026: 10 spending + Discretionary + 6 income/transfers = 17.
const HIS = () => {
  const ex = ['Household', 'Misc', 'Car bike', 'School', 'Medical', 'Office', 'Home loan EMI', 'Maid', 'CESC', 'KMC'].map((n, i) => ({id: 'e' + i, name: n, type: 'Expense'}));
  const other = [['Salary', 'Income'], ['CC pay', 'Transfer', 'cardpay'], ['Other inc', 'Income'], ['Cash-in', 'Transfer', 'atm'], ['Invst Arhaan', 'Transfer', 'invest'], ['Invst rdeem', 'Transfer', 'redeem']]
    .map(([n, type, role], i) => Object.assign({id: 'o' + i, name: n, type}, role ? {role} : {}));
  return ex.slice(0, 6).concat([{id: 'disc', name: 'Discretion', type: 'Expense', unplanned: true}], ex.slice(6), other, [{id: 'cardadj', name: 'Card adjustment', type: 'Transfer', role: 'cardadj'}]);
};
function tiles(cfg, width = 380) {
  const box = {clientWidth: width, dataset: {}, style: {}};
  const sb = {state: {config: cfg}, $: s => s === '#eCatChips' ? box : {}, paint: (el, h) => { el.html = h; }, esc: s => String(s), Math, String, innerWidth: 412};
  const f = X.load(SRC, ['discIds', 'CAT_MIN', 'catGrid', 'fitCatTiles', 'fillCatChips'], sb); Object.assign(sb, f);
  const G = f.fillCatChips(), h = box.html;
  const ids = [...h.matchAll(/data-id="([^"]+)"/g)].map(m => m[1]);
  const spans = [...h.matchAll(/<button[^>]*>/g)].map(m => +((m[0].match(/grid-column:span (\d)/) || [])[1] || 1));
  return {G: plain(G), html: h, ids, spans, box, f};
}
// Where each tile lands (row, column) when the browser flows them into the grid, row by row.
function cells(spans, cols) {
  let r = 0, c = 0; return spans.map(s => { if (c + s > cols) { r++; c = 0; } const at = [r, c, s]; c += s; return at; });
}
function checkGrid(T, label) {
  const cols = T.G.cols, at = cells(T.spans, cols), rows = Math.max(...at.map(p => p[0])) + 1;
  for (let r = 0; r < rows; r++) assert.equal(at.filter(p => p[0] === r).reduce((a, p) => a + p[2], 0), cols, label + `: row ${r + 1} is full`);
  const d = T.ids.indexOf('disc');
  if (d >= 0) {
    const [dr, dc, ds] = at[d];
    assert.equal(dc + ds, cols, label + ': Discretionary in the right-most column');
    if (rows >= 3) assert.ok(dr > 0 && dr < rows - 1, label + `: Discretionary in a middle row (row ${dr + 1} of ${rows})`);
    assert.equal(ds, 1, label + ': Discretionary is a normal-size tile');
  }
  return {at, rows};
}

test('his 17 categories on his phone: 3 across, 6 full rows, Discretionary right column, third row, among spending', () => {
  const T = tiles({categories: HIS(), chips: []}, 380);
  assert.equal(T.G.cols, 3);
  const {at, rows} = checkGrid(T, 'his phone');
  assert.equal(rows, 6);
  assert.deepEqual(at[T.ids.indexOf('disc')].slice(0, 2), [2, 2]);
  assert.deepEqual(T.ids.slice(0, 9), ['e0', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'disc'], 'spending first; Discretionary ends the third row');
  assert.deepEqual(T.ids.slice(9), ['e8', 'e9', 'o0', 'o1', 'o2', 'o3', 'o4', 'o5'], 'then the rest of spending, then income/transfers, in order');
  assert.doesNotMatch(T.html, /chipsep|cardadj/, 'no divider line; card adjustments stay off');
  assert.deepEqual(T.spans.map((s, i) => s > 1 ? T.ids[i] : null).filter(Boolean), ['o4'], 'the longest name in the last row (Invst Arhaan) takes the spare cell');
  assert.equal(T.box.style.gridTemplateColumns, 'repeat(3,minmax(0,1fr))');
});

test('every count and width: full rows, Discretionary in a middle row of the right-most column', () => {
  for (let extra = 0; extra <= 16; extra++) for (const width of [300, 340, 380, 410, 460, 528, 600]) {
    const cats = HIS(); for (let k = 0; k < extra; k++) cats.push({id: 'x' + k, name: 'Extra ' + k, type: k % 2 ? 'Income' : 'Expense'});
    for (let drop = 0; drop <= 8; drop++) {
      const list = cats.filter((c, i) => !(c.id.startsWith('e') && +c.id.slice(1) < drop));
      const T = tiles({categories: list, chips: []}, width);
      assert.ok(T.G.cols >= 3 && T.G.cols <= 5);
      checkGrid(T, `${T.ids.length} tiles at ${width}px`);
    }
  }
});

test('columns follow the room there is: 3 on a phone, more on a wider screen, choosing the fewest spare cells', () => {
  assert.equal(tiles({categories: HIS()}, 380).G.cols, 3);
  const f = tiles({categories: HIS()}, 380).f;
  assert.equal(plain(f.catGrid(17, 380, 10)).cols, 3);
  assert.equal(plain(f.catGrid(16, 420, 10)).cols, 4, '16 at 4 across fills 4 rows exactly');
  assert.equal(plain(f.catGrid(15, 420, 10)).cols, 3, '15 at 3 across fills 5 rows exactly (4 across would leave one)');
  assert.equal(plain(f.catGrid(20, 540, 10)).cols, 5);
  assert.ok(plain(f.catGrid(17, 0, 10)).cols === 3, 'no measurement yet: a phone width');
});

test('Discretionary stays in the corner of a middle row even when pinned as a quick pick; two unplanned: only the last is placed', () => {
  const a = tiles({categories: HIS(), chips: ['disc', 'e1']});
  checkGrid(a, 'pinned');
  assert.equal(a.ids[0], 'e1');
  const cats = HIS(); cats.splice(2, 0, {id: 'gift', name: 'Gifts', type: 'Expense', unplanned: true});
  const b = tiles({categories: cats, chips: []});
  checkGrid(b, 'two unplanned');
  assert.ok(b.ids.indexOf('gift') >= 0 && b.html.match(/cdisc/g).length === 1);
});

test('the CSS: one font size for every category tile, fitted (not cut) where it can be; no fixed corner rule left', () => {
  assert.match(SRC, /#entryForm #eCatChips \.chipb\{padding:10px 6px;font-size:calc\(13\.5px\*var\(--fs,1\)\*var\(--ct-k,1\)\)\}/);
  assert.doesNotMatch(SRC, /\.cdisc\{grid-column/);
  assert.match(X.fn(SRC, 'openEntry'), /\$\('#entryScrim'\)\.hidden = false; \/\/ shown first so the rows can measure themselves\n\s*fillCatChips\(\);/, 'laid out once the sheet can be measured');
});

test('fitCatTiles: shrinks every tile to the same size so the longest name fits, never below 80%', () => {
  const run = widths => {
    const props = {}, tilesEls = widths.map(([sw, cw]) => ({scrollWidth: sw, clientWidth: cw}));
    const box = {clientWidth: 380, style: {setProperty: (k, v) => { props[k] = v; }}, querySelectorAll: () => tilesEls};
    const f = X.load(SRC, ['fitCatTiles'], {$: () => box, Math, String}); f.fitCatTiles(); return +props['--ct-k'];
  };
  assert.equal(run([[100, 120], [80, 120]]), 1, 'all fit: normal size');
  assert.equal(run([[132, 120], [80, 120]]), 0.9, '120 wide with 108 of room for 120 of text: 90%');
  assert.equal(run([[300, 120]]), 0.8, 'never smaller than 80%: then the name is cut with … and the tooltip has it');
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
    X.fn(SRC, 'setCat'), X.decl(SRC, 'CAT_MIN'), X.fn(SRC, 'catGrid'), X.fn(SRC, 'fitCatTiles'), X.fn(SRC, 'fillCatChips'),
    X.decl(SRC, 'ENTRY_DEFAULT_DISC').replace('= true', '= ' + !!opts.defaultDisc), X.decl(SRC, 'entryStartCat'), X.fn(SRC, 'openEntry'), X.fn(SRC, 'focusAmount'), X.fn(SRC, 'saveEntry'), X.decl(SRC, 'entryFor'), X.decl(SRC, 'editing')].join('\n') +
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
  assert.match(X.fn(SRC, 'openEntry'), /const startCat = t \? t\.cat : entryStartCat\(\);/, 'a new entry starts where entryStartCat says (nothing, unless the temporary switch is on)');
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

/* ---- the temporary Discretionary start (owner, 18 Dec 2026), behind ENTRY_DEFAULT_DISC ---- */
test('the switch: one line, on for now, and every test above runs with it off (the 16 Dec behaviour to go back to)', () => {
  assert.match(SRC, /\nconst ENTRY_DEFAULT_DISC = (true|false);\n/);
  assert.match(X.decl(SRC, 'entryStartCat'), /ENTRY_DEFAULT_DISC \? discIds\(\)\[0\] \|\| '' : ''/);
});

test('switch on: a new entry opens on Discretionary with the Kashmir tag; Cash/Bank/Card still blank', () => {
  const P = page({defaultDisc: true});
  P.f.openEntry();
  assert.equal(P.$('#eCat').value, 'disc');
  assert.deepEqual(P.lit(), ['disc']);
  assert.equal(P.$('#eTag').value, 'Kashmir trip');
  assert.equal(P.$('#eDiscTagBox').hidden, false);
  assert.equal(P.f.payMode, '', 'how it was paid is still yours to pick');
});

test('switch on: saves as Discretionary + Kashmir once paid with is picked; Add another opens on them again', async () => {
  const P = page({defaultDisc: true});
  P.f.openEntry(); P.$('#eAmt').value = '1200';
  await P.f.saveEntry(true);
  assert.deepEqual(P.saved(), [], 'still refused until Cash/Bank/Card is picked');
  P.f.setPay('cash');
  await P.f.saveEntry(true);
  assert.equal(P.saved().length, 1); assert.equal(P.saved()[0].cat, 'disc'); assert.equal(P.saved()[0].tag, 'Kashmir trip');
  assert.equal(P.$('#eCat').value, 'disc', 'Add another: Discretionary again');
  assert.equal(P.$('#eTag').value, 'Kashmir trip', 'and the Kashmir tag again');
  P.$('#eTag').value = 'Gold'; P.$('#eAmt').value = '500'; P.f.setPay('cash');
  await P.f.saveEntry(true);
  assert.equal(P.saved()[1].tag, 'Gold');
  assert.equal(P.$('#eTag').value, 'Kashmir trip', 'a tag changed for one entry does not stick to the next');
});

test('switch on: changing the category takes the Kashmir tag off; edits keep their own category and tag', () => {
  const P = page({defaultDisc: true});
  P.f.openEntry(); P.f.setCat('groc');
  assert.equal(P.$('#eTag').value, '');
  const Q = page({defaultDisc: true});
  Q.f.openEntry({id: 't1', date: '2026-12-10', amount: 450, cat: 'fuel', acct: 'b1', card: '', tag: ''});
  assert.equal(Q.$('#eCat').value, 'fuel'); assert.equal(Q.$('#eTag').value, '');
});

test('switch on: Pay on a reminder or a card bill opens on its own category, never on Discretionary', () => {
  assert.match(X.fn(SRC, 'remPay'), /openEntry\(\); setCat\(''\);/);
  assert.match(SRC, /openEntry\(\); payCard = b\.dataset\.card; setCat\(pc\.id\);/);
});
