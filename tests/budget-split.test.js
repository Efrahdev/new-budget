'use strict';
/* One payment, two budget months (owner, 16 Dec 2026). Arhaan paid the maid ₹6,000 for December plus a ₹1,200 advance
   for January in one go. The budget month on an entry is one choice, so the whole ₹7,200 counted in December and the
   Spending card showed Maid over budget. The form can now split one payment: the rest in the month chosen above, the
   part in its own month, saved as two entries on the same date from the same money. Every month total reads the
   budget month through budgetKey, so the Spending card, the breakdowns and Trend all follow it; cash, bank and card
   still move by the full amount on the date. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const X = require('./lib/extract');

const SRC = X.read('index.html');
const TODAY = '2026-12-16'; // the Dec-26 budget month (25 Nov to 24 Dec)
const CFG = {cycleStartDay: 25, migrations: {roles: 1},
  categories: [{id: 'maid', name: 'MAID', type: 'Expense', budget: 6000, group: 'Fixed'}, {id: 'groc', name: 'HOUSEHOLD', type: 'Expense', budget: 12000},
    {id: 'sal', name: 'SALARY', type: 'Income'}, {id: 'disc', name: 'DISCRETION', type: 'Expense', unplanned: true}],
  accounts: [{id: 'b1', name: 'HDFC', cls: 'Bank', liquid: true}, {id: 'cash', name: 'Cash', cls: 'Cash', liquid: true}]};
const BASE = ['pad', 'ymd', 'parseYmd', 'r2', 'dayDiff', 'cycleKeyOf', 'cycleRange', 'elapsed', 'MON', 'cycleLabel', 'shiftKey', 'MONTH_KEY', 'forKey', 'budgetKey', 'forText', 'yearOf', 'monthOf'];
const CTX = BASE.concat(['TIME_KEY', 'owedVal', 'isLiveAcct', 'afterRecord', 'isSched', 'countsLive', 'acctResolver', 'namesDecide', 'isCardPay', 'isInvest', 'isRedeem',
  'rdCost', 'rdTake', 'rdProfit', 'isAtm', 'isDisc', 'moneyMoves', 'cycleTotals', 'ctx', 'INV_PFX', 'invSplit', 'invPack', 'txnBody',
  'budgetVer', 'isBudgetPlan', 'budgetList', 'budgetPlanned', 'budgetSync', 'budgetFor', 'budgetOf', 'isLumpy', 'catStatus', 'cycleOutlook', 'forChoices', 'splitChoices', 'splitPlan', 'discRowName']);
function app(txns, today = TODAY) {
  const cycles = {x: {txns: {}}}; txns.forEach(t => { cycles.x.txns[t.id] = t; });
  const sb = {state: {config: CFG, cycles, balances: {'2026-11-30': {date: '2026-11-30', values: {cash: 20000, b1: 50000}}}}, todayStr: () => today, startDay: () => 25,
    Math, Date, Object, String, Number, Array, JSON, isFinite, parseInt};
  const f = X.load(SRC, CTX.filter(n => SRC.includes('function ' + n + '(') || new RegExp('(const|let) ' + n + '\\b').test(SRC)), sb); Object.assign(sb, f);
  return {f, X: f.ctx()};
}
const e = (id, date, amount, o = {}) => Object.assign({id, date, amount, cat: 'maid', acct: 'cash', at: 1}, o);
const ids = list => JSON.parse(JSON.stringify((list || []).map(t => t.id).sort()));

test('the bug, as Arhaan saw it: one ₹7,200 entry counts all of it in December, so Maid shows over', () => {
  const {f, X: Xc} = app([e('pay', TODAY, 7200)]);
  const T = f.cycleTotals(Xc.byCycle['2026-12'], Xc);
  assert.equal(T.byCat.maid, 7200);
  assert.equal(f.catStatus(CFG.categories[0], T.byCat.maid, '2026-12'), 'bad', 'one budget month per entry: the advance has nowhere else to go');
});

test('the fix: split ₹1,200 to January, December shows ₹6,000 on budget, January ₹1,200, cash down by all ₹7,200', () => {
  const {f} = app([]);
  const P = f.splitPlan(7200, TODAY, '2026-12', 1200, '2027-01');
  assert.deepEqual(JSON.parse(JSON.stringify(P)), {rest: {amount: 6000, for: ''}, part: {amount: 1200, for: '2027-01'}});
  const rest = e('pay', TODAY, P.rest.amount), part = e('adv', TODAY, P.part.amount, {for: P.part.for});
  const {f: g, X: Xc} = app([rest, part]);
  const Tdec = g.cycleTotals(Xc.byCycle['2026-12'], Xc), Tjan = g.cycleTotals(Xc.byCycle['2027-01'], Xc);
  assert.equal(Tdec.byCat.maid, 6000); assert.equal(Tjan.byCat.maid, 1200);
  assert.equal(g.catStatus(CFG.categories[0], Tdec.byCat.maid, '2026-12'), 'good', 'December is on budget');
  assert.equal(g.cycleOutlook(Tdec, '2026-12').st === 'bad', false);
  assert.equal(Xc.latest.cash.v, 20000 - 7200, 'the money left cash in hand on the day, in full');
  assert.equal(g.forText(part), 'advance for Jan-27');
});

test('the same split works the other way round (arrears), for income, and into a month two ahead', () => {
  const {f} = app([]);
  assert.equal(f.splitPlan(9000, TODAY, '2026-12', 3000, '2026-11').part.for, '2026-11');
  assert.equal(f.splitPlan(9000, TODAY, '2027-01', 3000, '2027-02').rest.for, '2027-01', 'rest moved to January, part to February');
  assert.equal(f.splitPlan(9000, TODAY, '2027-01', 3000, '2026-12').part.for, '', 'the date\'s own month is stored as blank');
  const {f: g, X: Xc} = app([e('s1', TODAY, 60000, {cat: 'sal', acct: 'b1'}), e('s2', TODAY, 30000, {cat: 'sal', acct: 'b1', for: '2027-02'})]);
  assert.equal(g.cycleTotals(Xc.byCycle['2026-12'], Xc).inc, 60000);
  assert.equal(g.cycleTotals(Xc.byCycle['2027-02'], Xc).inc, 30000, 'a budget month in the future holds its part');
  assert.equal(Xc.latest.b1.v, 50000 + 90000);
});

test('a split that makes no sense is refused with plain words', () => {
  const {f} = app([]);
  assert.match(f.splitPlan(7200, TODAY, '2026-12', NaN, '2027-01').err, /how much/);
  assert.match(f.splitPlan(7200, TODAY, '2026-12', 0, '2027-01').err, /how much/);
  assert.match(f.splitPlan(7200, TODAY, '2026-12', 7200, '2027-01').err, /less than the whole amount/);
  assert.match(f.splitPlan(7200, TODAY, '2026-12', 9000, '2027-01').err, /less than the whole amount/);
  assert.match(f.splitPlan(7200, TODAY, '2026-12', 1200, '2026-12').err, /different month/);
  assert.match(f.splitPlan(7200, TODAY, '2026-12', 1200, 'junk').err, /different month/);
  assert.equal(f.splitPlan(100.1, TODAY, '2026-12', 33.33, '2027-01').rest.amount, 66.77, 'paise are kept exact');
});

test('the part\'s month: the offered months minus the rest\'s month, next month first; a far choice stays on offer', () => {
  const {f} = app([]);
  const c = f.splitChoices(TODAY, '2026-12', '');
  assert.deepEqual(JSON.parse(JSON.stringify(c.map(o => o.k))), ['2026-11', '2027-01', '2027-02']);
  assert.equal(c.find(o => o.on).k, '2027-01');
  assert.equal(f.splitChoices(TODAY, '2027-01', '').find(o => o.on).k, '2027-02');
  assert.ok(f.splitChoices(TODAY, '2026-12', '2027-05').some(o => o.k === '2027-05' && o.on));
  assert.ok(!f.splitChoices(TODAY, '2026-12', '2026-12').some(o => o.on && o.k === '2026-12'), 'never the rest\'s own month');
});

test('older entries with no budget month still follow their date; an unreadable one too', () => {
  const {f, X: Xc} = app([e('a', '2026-12-26', 100), e('b', '2026-12-10', 200), e('c', '2026-12-10', 300, {for: '2027-13'})]);
  assert.deepEqual(ids(Xc.byCycle['2027-01']), ['a'], 'dated on the 26th: January\'s budget month, from the date');
  assert.deepEqual(ids(Xc.byCycle['2026-12']), ['b', 'c']);
  assert.equal(f.budgetKey({date: '2026-12-10'}), '2026-12');
});

test('one rule: every month bucket in the app goes through budgetKey, never the raw date', () => {
  // The only places that read a month off the date are money (cash moves by the day) and the storage key.
  const hits = SRC.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /cycleKeyOf\((t|x|i|ch|e|r)\.date\)/.test(l) && !/budgetKey|forKey|placeTxn|moneyMoves|forText/.test(l));
  assert.deepEqual(hits, [], 'a month total that reads the date directly would miss an advance');
  assert.match(X.fn(SRC, 'ctx'), /budgetKey\(t\)/);
  assert.match(X.fn(SRC, 'renderOverview'), /X\.byCycle\[key\]/, 'the Spending card is built from the budget-month buckets');
});

test('the Discretionary row is written like the other budget names', () => {
  const {f} = app([]);
  assert.equal(f.discRowName(CFG.categories), 'DISCRETIONARY', 'all his names are in capitals');
  assert.equal(f.discRowName([{id: 'g', name: 'Groceries', type: 'Expense'}, {id: 'm', name: 'MAID', type: 'Expense'}]), 'Discretionary');
  assert.equal(f.discRowName([]), 'Discretionary');
  assert.match(X.fn(SRC, 'budgetChartHtml'), /discRowName\(state\.config\.categories\)/);
});

/* ---- Save with a split, on a stand-in form ---- */
function form() {
  const els = {}, log = [];
  const cl = () => { const s = new Set(); return {add: c => s.add(c), remove: c => s.delete(c), toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); }, contains: c => s.has(c)}; };
  const $ = sel => els[sel] || (els[sel] = {name: sel, value: '', textContent: '', hidden: false, checked: false, dataset: {}, classList: cl(), parentElement: {classList: cl()}, focus() {}});
  const {f: pure} = app([]);
  const cm = Object.fromEntries(CFG.categories.map(c => [c.id, c])), am = Object.fromEntries(CFG.accounts.map(a => [a.id, a]));
  const sb = Object.assign({}, pure, {console, Object, String, Number, Array, JSON, Math, Date, isFinite, $, state: {config: CFG, mine: {}, cur: '2026-12'},
    ctx: () => ({cm, am, res: id => id, latest: {}, txns: []}), readPref: () => ({}), writePref() {}, isCardPay: () => false, isInvest: () => false, isRedeem: () => false,
    todayStr: () => TODAY, startDay: () => 25, entryAmount: v => v === '' ? NaN : +v, forOk: () => true, arm: () => true, bankNoMove: () => '', isEntry: () => false,
    entryCheck: () => ({acct: 'cash', card: '', invTo: ''}), newId: (() => { let n = 0; return () => n++ ? 'part' + (n - 1) : 'new0'; })(), writeErr: e => String(e), focusBox() {}, focusAmount() {}, dropKeyboard() {}, reveal() {},
    API: {putTxn: async t => { log.push(JSON.parse(JSON.stringify(t))); }}, remAfterSave() {}, impactToast: h => { log.toast = h; }, buzz() {},
    rs: v => '₹' + v, closeEntry() {}, discIds: () => ['disc'], payMode: 'cash', payAcct: '', payCard: '', payInv: ''});
  const code = [X.fn(SRC, 'saveEntry'), X.decl(SRC, 'entryFor'), X.decl(SRC, 'entrySplit'), X.decl(SRC, 'editing')].join('\n') +
    '\n;({saveEntry, set entryFor(v) { entryFor = v; }, set entrySplit(v) { entrySplit = v; }, set editing(v) { editing = v; }})';
  const f = vm.runInNewContext(code, sb, {filename: 'save.js'});
  return {f, $, log};
}

test('Save with a split stores two entries: same date and money, the rest in December, the part in January', async () => {
  const P = form();
  P.$('#eAmt').value = '7200'; P.$('#eDate').value = TODAY; P.$('#eCat').value = 'maid'; P.$('#eNote').value = 'Salary + advance'; P.$('#eSplitAmt').value = '1200';
  P.f.entrySplit = {on: true, k: '2027-01'};
  await P.f.saveEntry(false);
  assert.equal(P.$('#eErr').textContent, '');
  assert.equal(P.log.length, 2);
  const [a, b] = P.log;
  assert.deepEqual([a.amount, a.for, a.date, a.acct, a.note], [6000, undefined, TODAY, 'cash', 'Salary + advance']);
  assert.deepEqual([b.amount, b.for, b.date, b.acct, b.note, b.id], [1200, '2027-01', TODAY, 'cash', 'Salary + advance', 'part1']);
  assert.notEqual(a.id, b.id);
  assert.match(P.log.toast, /₹6000 in Dec-26, ₹1200 in Jan-27/);
});

test('Save refuses a bad split and stores nothing; no split saves one entry as before', async () => {
  const P = form();
  P.$('#eAmt').value = '7200'; P.$('#eDate').value = TODAY; P.$('#eCat').value = 'maid'; P.$('#eSplitAmt').value = '8000';
  P.f.entrySplit = {on: true, k: '2027-01'};
  await P.f.saveEntry(false);
  assert.equal(P.log.length, 0); assert.match(P.$('#eErr').textContent, /less than the whole amount/);
  const Q = form();
  Q.$('#eAmt').value = '7200'; Q.$('#eDate').value = TODAY; Q.$('#eCat').value = 'maid'; Q.$('#eSplitAmt').value = '1200';
  Q.f.entrySplit = {on: false, k: '2027-01'};
  await Q.f.saveEntry(false);
  assert.equal(Q.log.length, 1); assert.equal(Q.log[0].amount, 7200);
});

test('editing the old ₹7,200 entry into a split keeps its ID for the December part', async () => {
  const P = form();
  P.f.editing = {id: 'old7200', date: TODAY, amount: 7200, cat: 'maid', acct: 'cash', at: 5, _doc: 'x'};
  P.$('#eAmt').value = '7200'; P.$('#eDate').value = TODAY; P.$('#eCat').value = 'maid'; P.$('#eSplitAmt').value = '1200';
  P.f.entrySplit = {on: true, k: '2027-01'};
  await P.f.saveEntry(false);
  assert.deepEqual(JSON.parse(JSON.stringify(P.log.map(t => [t.id, t.amount, t.for || '']))), [['old7200', 6000, ''], ['new0', 1200, '2027-01']], 'the January part is a new entry');
  assert.equal(P.log[0].at, 5, 'the original Created at stays');
});
