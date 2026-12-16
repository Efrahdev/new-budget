'use strict';
/* Owner, 16 Dec 2026: tapping Discretionary showed a month-wise breakdown and stopped there. Each month (and each
   category, when there are several) now opens the next level: the charges themselves, date by date, newest on top
   down to the oldest, each with what it was, its date, tag and how it was paid. */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('./lib/extract');

const SRC = X.read('index.html');
const CATS = [
  {id: 'disc', name: 'Discretionary', type: 'Expense', unplanned: true, budget: 0},
  {id: 'gold', name: 'Gold', type: 'Expense', unplanned: true, budget: 0},
  {id: 'groc', name: 'Groceries', type: 'Expense', budget: 9000}];
const TX = [
  {id: 'a', date: '2026-11-03', amount: 12000, cat: 'disc', tag: 'Kashmir', note: 'Flights', card: 'c1', at: 1},
  {id: 'b', date: '2026-11-21', amount: 4500, cat: 'disc', tag: 'Kashmir', acct: 'cash', at: 5},
  {id: 'c', date: '2026-11-21', amount: 800, cat: 'disc', note: 'Dinner', acct: 'hdfc', at: 9},
  {id: 'd', date: '2026-11-25', amount: 1000, cat: 'disc', tag: 'Kashmir', refund: true, acct: 'hdfc', at: 3},
  {id: 'e', date: '2026-12-02', amount: 3000, cat: 'gold', note: 'Coin', acct: 'hdfc', at: 4},
  {id: 'f', date: '2026-11-30', amount: 600, cat: 'groc', acct: 'cash', at: 2},
  {id: 'g', date: '2026-12-20', amount: 9000, cat: 'disc', tag: 'Kashmir', note: 'Hotel', acct: 'hdfc', at: 6},
  {id: 'h', date: '2025-11-10', amount: 7000, cat: 'disc', acct: 'cash', at: 7}];
function load() {
  const cm = Object.fromEntries(CATS.map(c => [c.id, c]));
  const sb = {state: {config: {categories: CATS, discHist: [{from: '2026', v: 200000}]}}, todayStr: () => '2026-12-11', cycleKeyOf: d => d.slice(0, 7),
    cycleLabel: k => 'L' + k, rs: v => '₹' + Math.round(v), fmtDM: d => d.slice(8) + '/' + d.slice(5, 7), cardName: id => id === 'c1' ? 'Regalia' : '',
    isEntry: () => false, Math, Object, String, Number, Array, Set};
  const f = X.load(SRC, ['MON', 'r2', 'sum', 'byDateDesc', 'MONTH_KEY', 'forKey', 'forText', 'yearOf', 'monthOf', 'isDisc', 'discIds', 'DISC_YEAR', 'discBudget',
    'discYear', 'discLine', 'discListOf', 'whyDiscList', 'whyDiscYear'], sb);
  return {f, Xc: {cm, txns: TX, am: {hdfc: {id: 'hdfc', name: 'HDFC Arhaan'}}}};
}
const plain = v => JSON.parse(JSON.stringify(v));

test('the year view: every month line opens that month, every category line opens that category', () => {
  const {f, Xc} = load();
  const W = plain(f.whyDiscYear(Xc, '2026'));
  const months = W.sections.find(s => s.title === 'By month').lines;
  assert.deepEqual(months.map(l => [l.label, l.k]), [['Dec 2026', 'disc-mon:2026-12'], ['Nov 2026', 'disc-mon:2026-11']], 'newest month first');
  assert.deepEqual(W.sections[0].lines.map(l => l.k), ['disc-cat:2026:disc', 'disc-cat:2026:gold']);
});

test('a month lists its charges newest first; same day, the one added last on top; nothing from other months or years', () => {
  const {f, Xc} = load();
  const W = plain(f.whyDiscList(Xc, {year: '2026', month: '2026-11'}));
  assert.equal(W.title, 'Discretionary · Nov 2026');
  assert.equal(W.head, '4 charges');
  assert.equal(W.value, '₹16300', '12000 + 4500 + 800 − 1000 money back');
  const L = W.sections[0].lines;
  assert.equal(W.sections[0].title, 'Charges, newest first');
  assert.deepEqual(L.map(l => l.t.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(L.map(l => l.v), [-1000, 800, 4500, 12000]);
  assert.equal(W.sections[0].total.v, 16300);
  for (let i = 1; i < L.length; i++) assert.ok(L[i - 1].t.date >= L[i].t.date, 'never older above newer');
});

test('each charge says what it was, then date, tag and how it was paid', () => {
  const {f, Xc} = load();
  const L = plain(f.whyDiscList(Xc, {year: '2026', month: '2026-11'})).sections[0].lines;
  const by = id => L.find(l => l.t.id === id);
  assert.deepEqual([by('a').label, by('a').sub], ['Flights', '03/11 · Kashmir · Regalia']);
  assert.deepEqual([by('b').label, by('b').sub], ['Kashmir', '21/11 · Cash'], 'no note: the tag names it');
  assert.deepEqual([by('c').label, by('c').sub], ['Dinner', '21/11 · HDFC Arhaan']);
  assert.deepEqual([by('d').label, by('d').sub], ['Kashmir', '25/11 · HDFC Arhaan · money back']);
});

test('entries dated after today are kept apart as scheduled; a category view spans the year', () => {
  const {f, Xc} = load();
  const D = plain(f.whyDiscList(Xc, {year: '2026', month: '2026-12'}));
  assert.equal(D.value, '₹3000'); assert.equal(D.head, '1 charge', 'every Discretionary category counts in the month');
  assert.deepEqual(D.sections[0].lines.map(l => l.t.id), ['e']);
  assert.deepEqual(D.sections.map(s => s.title), ['Charges, newest first', 'Scheduled']);
  assert.deepEqual(D.sections[1].lines.map(l => l.t.id), ['g']);
  const G = plain(f.whyDiscList(Xc, {year: '2026', cat: 'gold'}));
  assert.equal(G.title, 'Gold · 2026'); assert.deepEqual(G.sections[0].lines.map(l => l.t.id), ['e']);
  const all = plain(f.whyDiscList(Xc, {year: '2026', cat: 'disc'}));
  assert.deepEqual(all.sections[0].lines.map(l => l.t.id), ['d', 'c', 'b', 'a'], 'the 2025 charge stays in 2025');
});

test('the breakdown sheet opens these lists from their keys, and each charge opens the entry', () => {
  const wb = X.fn(SRC, 'whyBuild');
  assert.match(wb, /kind === 'disc-mon' && \/\^\\d\{4\}-\\d\{2\}\$\/\.test\(arg\)\) return whyDiscList\(X, \{year: arg\.slice\(0, 4\), month: arg\}\)/);
  assert.match(wb, /kind === 'disc-cat'/);
  assert.match(X.fn(SRC, 'whyRow'), /if \(l\.k\) return `<button type="button" class="wrow go" data-act="why-go"/, 'a line with a key opens the next level, with Back');
  assert.match(X.fn(SRC, 'whyRow'), /if \(l\.t\) return `<button type="button" class="wrow go" data-act="edit"/, 'a charge opens the entry');
});
