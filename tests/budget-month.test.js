'use strict';
/* Budget month (Dec 2026, owner: the maid's advance). An entry has two dates with two jobs: its Date is when the money
   moved (bank, cash and card figures, statements, scheduled entries), and its budget month (t.for, a month key) is which
   month's budget it counts in. Blank means the month its date falls in, so older entries read exactly as before. */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('./lib/extract');
const {ledger} = require('./lib/ledger');
const {loadCode} = require('./lib/fakegas');

const SRC = X.read('index.html');
const FOR = ['MON', 'cycleLabel', 'shiftKey', 'MONTH_KEY', 'forKey', 'budgetKey', 'forText', 'yearOf', 'monthOf'];
const NAMES = ['pad', 'ymd', 'parseYmd', 'r2', 'cycleKeyOf'].concat(FOR, ['TIME_KEY', 'owedVal', 'isLiveAcct', 'afterRecord', 'isSched', 'countsLive',
  'acctResolver', 'namesDecide', 'isCardPay', 'isInvest', 'isRedeem', 'rdCost', 'rdTake', 'rdProfit', 'isAtm', 'isDisc', 'moneyMoves', 'cycleTotals', 'ctx',
  'INV_PFX', 'invSplit', 'invPack', 'txnBody']);
const CFG = {cycleStartDay: 25, migrations: {roles: 1},
  categories: [{id: 'maid', name: 'Maid', type: 'Expense', budget: 6000}, {id: 'groc', name: 'Groceries', type: 'Expense', budget: 12000},
    {id: 'sal', name: 'Salary', type: 'Income'}, {id: 'disc', name: 'Discretionary', type: 'Expense', unplanned: true},
    {id: 'cardpay', name: 'Card payment', type: 'Transfer', role: 'cardpay'}],
  accounts: [{id: 'b1', name: 'HDFC', cls: 'Bank', liquid: true}, {id: 'cash', name: 'Cash', cls: 'Cash', liquid: true}]};
function app(today, txns, balances) {
  const cycles = {x: {txns: {}}}; txns.forEach(t => { cycles.x.txns[t.id] = t; });
  const sb = {state: {config: CFG, cycles, balances: balances || {}}, todayStr: () => today, startDay: () => 25, Math, Date, Object, String, Number, Array, JSON, isFinite, parseInt};
  const f = X.load(SRC, NAMES, sb); Object.assign(sb, f);
  return {f, X: f.ctx()};
}
const cashBal = (date, v) => ({[date]: {date, values: {cash: v}}});
const e = (id, date, amount, o = {}) => Object.assign({id, date, amount, cat: 'maid', acct: 'cash', at: 1}, o);
const plain = o => JSON.parse(JSON.stringify(o));
const TODAY = '2026-12-14'; // in the Dec-26 budget month (25 Nov to 24 Dec)

test('the maid\'s advance: cash leaves today, the spending counts in January', () => {
  const {f, X: Xc} = app(TODAY, [e('adv', TODAY, 4000, {for: '2027-01'}), e('dec', '2026-12-01', 6000)], cashBal('2026-11-30', 20000));
  assert.equal(Xc.latest.cash.v, 10000, 'both payments left cash in hand: 20,000 − 6,000 − 4,000');
  assert.deepEqual(plain(Xc.byCycle['2026-12'].map(t => t.id)), ['dec'], 'December\'s budget has only December\'s pay');
  assert.deepEqual(plain(Xc.byCycle['2027-01'].map(t => t.id)), ['adv'], 'the advance counts in January');
  assert.equal(f.cycleTotals(Xc.byCycle['2027-01'], Xc).byCat.maid, 4000);
  assert.equal(f.forText(Xc.byCycle['2027-01'][0]), 'advance for Jan-27');
});

test('dated next month instead (the old way): January budget, but cash only moves on that day', () => {
  const t = [e('adv', '2026-12-26', 4000)];
  assert.equal(app(TODAY, t, cashBal('2026-11-30', 20000)).X.latest.cash.v, 20000, 'scheduled: not out of cash in hand yet');
  assert.equal(app('2026-12-26', t, cashBal('2026-11-30', 20000)).X.latest.cash.v, 16000, 'out on its day');
  assert.deepEqual(plain(app(TODAY, t).X.byCycle['2027-01'].map(x => x.id)), ['adv']);
});

test('arrears: paid today for last month counts in last month; income works the same way', () => {
  const {f, X: Xc} = app(TODAY, [e('late', TODAY, 6000, {for: '2026-11'}), e('pay', '2026-12-23', 90000, {cat: 'sal', acct: 'b1', for: '2027-01'})],
    {'2026-11-30': {date: '2026-11-30', values: {cash: 20000, b1: 1000}}});
  assert.deepEqual(plain(Xc.byCycle['2026-11'].map(t => t.id)), ['late']);
  assert.equal(f.forText(Xc.byCycle['2026-11'][0]), 'arrears for Nov-26');
  assert.equal(f.cycleTotals(Xc.byCycle['2027-01'], Xc).inc, 90000, 'salary paid early counts in January\'s income');
  assert.equal(Xc.latest.cash.v, 14000);
  assert.equal(Xc.latest.b1.v, 1000, 'the salary dated 23 Dec is still scheduled on 14 Dec');
});

test('older entries, and a budget month equal to the date\'s own, read exactly as before', () => {
  const {f, X: Xc} = app(TODAY, [e('a', '2026-12-26', 100), e('b', '2026-12-10', 200, {for: '2026-12'}), e('c', '2026-12-10', 300, {for: 'junk'})]);
  assert.deepEqual(plain(Object.keys(Xc.byCycle).sort()), ['2026-12', '2027-01']);
  assert.deepEqual(plain(Xc.byCycle['2026-12'].map(t => t.id).sort()), ['b', 'c']);
  assert.equal(f.txnBody(e('b', '2026-12-10', 200, {for: '2026-12'})).for, '', 'its own month is not stored');
  assert.equal(f.txnBody(e('c', '2026-12-10', 300, {for: '2027-1'})).for, '', 'only a proper month key is kept');
  assert.equal(f.txnBody(e('d', '2026-12-10', 300, {for: '2027-01'})).for, '2027-01');
  assert.equal(f.txnBody(e('o', '2026-12-10', 300)).for, '', 'every entry sent says it has none, so the sheet clears an old one');
});

test('Discretionary\'s year follows the budget month, so an advance for January counts in the new year', () => {
  const {f} = app(TODAY, []);
  assert.equal(f.yearOf(e('x', '2026-12-28', 1, {cat: 'disc'})), '2026', 'no budget month: the calendar year of its date, as before');
  assert.equal(f.yearOf(e('y', '2026-12-14', 1, {cat: 'disc', for: '2027-01'})), '2027');
  assert.equal(f.monthOf(e('y', '2026-12-14', 1, {cat: 'disc', for: '2027-01'})), '2027-01');
});

test('a card spend with a budget month stays on the bill of its purchase date', () => {
  const CARD = {id: 'c1', name: 'Regalia', stmtDay: 5, dueDay: 25};
  const {sb, ctx} = ledger({today: TODAY, cards: [CARD], names: FOR.concat(['cycleKeyOf']), sandbox: {startDay: () => 25}});
  const L = sb.cardLedger(CARD, ctx([{id: 's', date: '2026-12-10', amount: 4000, cat: 'groc', card: 'c1', acct: '', at: 1, for: '2027-01'}]));
  assert.equal(L.owed, 4000, 'owed from the day it was spent');
  assert.deepEqual(plain(L.charges.map(c => c.sd)), ['2027-01-05'], 'on the bill of 5 Jan, from its purchase date');
});

/* ---------- the entry form ---------- */
const form = () => X.load(SRC, ['pad', 'ymd', 'parseYmd', 'cycleKeyOf'].concat(FOR, ['forChoices', 'forHint']), {startDay: () => 25, fmtDM: d => d.slice(8) + '/' + d.slice(5, 7), Date, String, Number, Math});

test('the form offers the month before, the date\'s own and the two after; a far choice stays on offer', () => {
  const f = form();
  assert.deepEqual(plain(f.forChoices(TODAY, '').map(o => [o.k, o.on, o.own])), [['2026-11', false, false], ['2026-12', true, true], ['2027-01', false, false], ['2027-02', false, false]]);
  assert.deepEqual(plain(f.forChoices(TODAY, '2027-01').filter(o => o.on).map(o => o.label)), ['Jan-27']);
  assert.deepEqual(plain(f.forChoices(TODAY, '2027-05').map(o => o.k)), ['2026-11', '2026-12', '2027-01', '2027-02', '2027-05']);
});

test('the line under it says when the money moves, and offers the one-tap fix for an entry dated ahead', () => {
  const f = form();
  assert.equal(f.forHint(TODAY, '2027-01', 'Expense', TODAY).text, 'The money leaves today, and the spending counts in Jan-27.');
  assert.equal(f.forHint('2026-12-23', '2027-01', 'Income', TODAY).text, 'The money comes in on 23/12, and the income counts in Jan-27.');
  const h = f.forHint('2027-01-01', '', 'Expense', TODAY);
  assert.equal(h.text, 'Dated ahead, so the money moves only on 01/01.'); assert.equal(h.act, 'Paid today? Count it in Jan-27');
  assert.equal(f.forHint('2026-12-20', '', 'Expense', TODAY), null, 'later this month: nothing to say');
  assert.equal(f.forHint(TODAY, '', 'Expense', TODAY), null);
});

test('the form only offers it once the sheet\'s script keeps it, and never for a transfer', () => {
  const body = X.fn(SRC, 'renderFor');
  assert.match(body, /forOk\(\) && ty !== 'Transfer'/);
  assert.match(X.fn(SRC, 'saveEntry'), /=== 'Transfer' \? '' : forOk\(\) \? forKey\(entryFor, date\) : editing \? forKey\(editing\.for, date\) : ''/);
  assert.equal(X.load(SRC, ['GS_NEED'], {}).GS_NEED, 6);
});

/* ---------- the sheet's script ---------- */
const USERS = [['Email', 'Name', 'Role', 'Added by', 'Added at'], ['owner@example.com', 'Owner', 'Owner', '', '']];
const PROPS = {BOUND_SHEET: 'sheet_test_copy', SHEET_MODE: 'test', APP_URL: 'https://efrahdev.github.io/new-budget/', 'sess:a': JSON.stringify({email: 'owner@example.com', at: 1})};
const OLD_HEAD = ['ID', 'Date', 'Cycle', 'Type', 'Category', 'Amount', 'Account', 'Card', 'Note', 'For whom', 'Tag', 'Refund', 'Category ID', 'Account ID', 'Card ID', 'Created at', 'Saved at'];
function sheet(tabs) {
  const gas = loadCode({tabs: Object.assign({Users: USERS}, tabs || {}), props: PROPS});
  assert.equal(gas.post({session: 'a', ops: [{t: 'config', config: CFG}]}).ok, true);
  return gas;
}
const row = (gas, id) => gas.ss.tab('Entries').find(r => r[0] === id);
const got = (r, id) => r.data.txns.find(t => t.id === id);

test('version 6 keeps the budget month in its own column and shows the month it counts in under Cycle', () => {
  const gas = sheet();
  const r = gas.post({session: 'a', ops: [{t: 'txn', txn: e('adv', TODAY, 4000, {for: '2027-01'})}, {t: 'txn', txn: e('dec', TODAY, 6000, {for: ''})}]});
  assert.equal(r.gs, 6);
  assert.equal(gas.ss.tab('Entries')[0][17], 'Budget month');
  assert.deepEqual([row(gas, 'adv')[2], row(gas, 'adv')[17]], ['Jan-27', '2027-01']);
  assert.deepEqual([row(gas, 'dec')[2], row(gas, 'dec')[17]], ['Dec-26', '']);
  assert.equal(got(r, 'adv').for, '2027-01'); assert.equal('for' in got(r, 'dec'), false);
  // Cleared again from the app: back to its date's month.
  const r2 = gas.post({session: 'a', ops: [{t: 'txn', txn: e('adv', TODAY, 4000, {for: ''})}]});
  assert.equal('for' in got(r2, 'adv'), false); assert.equal(row(gas, 'adv')[2], 'Dec-26');
});

test('an older app (no budget month in what it sends) keeps the one the row already has', () => {
  const gas = sheet();
  gas.post({session: 'a', ops: [{t: 'txn', txn: e('adv', TODAY, 4000, {for: '2027-01'})}]});
  const old = e('adv', TODAY, 4500, {note: 'edited on an old phone'}); delete old.for;
  const r = gas.post({session: 'a', ops: [{t: 'txn', txn: old}]});
  assert.equal(got(r, 'adv').for, '2027-01'); assert.equal(got(r, 'adv').amount, 4500);
  assert.deepEqual([row(gas, 'adv')[2], row(gas, 'adv')[17]], ['Jan-27', '2027-01']);
  // Moved by an old app into January itself: the budget month is then its own month, so nothing is kept.
  const moved = e('adv', '2027-01-02', 4500); delete moved.for;
  const r2 = gas.post({session: 'a', ops: [{t: 'txn', txn: moved}]});
  assert.equal('for' in got(r2, 'adv'), false); assert.deepEqual([row(gas, 'adv')[2], row(gas, 'adv')[17]], ['Jan-27', '']);
});

test('a sheet made before version 6 gets the heading once; rows typed by hand are read in any usual form', () => {
  const rows = [OLD_HEAD,
    ['h1', '2026-12-14', 'Dec-26', 'Expense', 'Maid', 4000, 'Cash', '', '', '', '', '', 'maid', 'cash', '', '', ''],
    ['h2', '2026-12-14', 'Dec-26', 'Expense', 'Maid', 100, 'Cash', '', '', '', '', '', 'maid', 'cash', '', '', '', 'Jan-27'],
    ['h3', '2026-12-14', 'Dec-26', 'Expense', 'Maid', 100, 'Cash', '', '', '', '', '', 'maid', 'cash', '', '', '', new Date('2027-01-01T00:00:00+05:30')],
    ['h4', '2026-12-14', 'Dec-26', 'Expense', 'Maid', 100, 'Cash', '', '', '', '', '', 'maid', 'cash', '', '', '', 'Dec 2026']];
  const gas = sheet({Entries: rows});
  const head = gas.ss.tab('Entries')[0];
  assert.equal(head.length, 18); assert.equal(head[17], 'Budget month');
  assert.equal(gas.store.HEADS, 'E18', 'remembered, so later requests skip the check');
  const r = gas.post({session: 'a', ops: []});
  assert.equal('for' in got(r, 'h1'), false);
  assert.equal(got(r, 'h2').for, '2027-01'); assert.equal(got(r, 'h3').for, '2027-01');
  assert.equal('for' in got(r, 'h4'), false, 'its own month');
});

test('restoring a backup keeps budget months, and only a month other than the date\'s own is stored', () => {
  const gas = sheet();
  gas.post({session: 'a', ops: [{t: 'replace', config: CFG, txns: [e('adv', TODAY, 4000, {for: '2027-01'}), e('old', TODAY, 50)], balances: {}, cardfix: {}}]});
  assert.deepEqual([row(gas, 'adv')[2], row(gas, 'adv')[17]], ['Jan-27', '2027-01']);
  assert.equal(row(gas, 'old')[17], '');
  assert.equal(gas.gs.forOf({date: TODAY, for: '2027-01'}, CFG), '2027-01');
  assert.equal(gas.gs.forOf({date: '2026-12-26', for: '2027-01'}, CFG), '', 'the month the date falls in is not stored');
});

test('the form line: quiet until changed, then the months and what happens to the money', () => {
  const el = {}, $ = s => el[s] || (el[s] = {value: '', hidden: true, textContent: '', html: '', classList: {on: false, toggle(c, v) { this.on = !!v; }, add() { this.on = true; }, remove() { this.on = false; }}});
  const sb = {$, state: {config: CFG}, gsOk: true, startDay: () => 25, todayStr: () => TODAY, fmtDM: d => d.slice(8) + '/' + d.slice(5, 7), Date, String, Number, Math,
    esc: s => String(s), paint: (e, h) => { e.html = h; }, entryFor: '', entryForOpen: false, entrySplit: {on: false, k: ''}};
  sb.forOk = () => sb.gsOk;
  const f = X.load(SRC, ['pad', 'ymd', 'parseYmd', 'cycleKeyOf'].concat(FOR, ['forChoices', 'forHint', 'renderFor']), sb);
  $('#eDate').value = TODAY; $('#eCat').value = 'maid'; $('#eForF');
  f.renderFor();
  assert.equal(el['#eForF'].hidden, false); assert.equal(el['#eForNow'].textContent, 'Dec-26'); assert.equal(el['#eForSeg'].hidden, true); assert.equal(el['#eForChg'].hidden, false);
  $('#eDate').value = '2027-01-01'; f.renderFor();
  assert.match(el['#eForHint'].html, /data-act="e-for-today">Paid today\? Count it in Jan-27</);
  $('#eCat').value = 'cardpay'; f.renderFor(); assert.equal(el['#eForF'].hidden, true, 'a transfer is in no budget');
  $('#eCat').value = 'maid'; sb.gsOk = false; f.renderFor(); assert.equal(el['#eForF'].hidden, true, 'an older sheet script would drop it');
});
