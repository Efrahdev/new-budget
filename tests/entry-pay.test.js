'use strict';
/* Add entry, owner Dec 2026: (1) a new entry opens with the cursor in Amount, on phones too, so a figure can be typed at
   once; editing an entry focuses nothing. (2) No default way of paying: Cash / Bank / Card start unpicked on every new
   entry and after Add another, the last-used bank or card is never filled in, and nothing saves until a way is picked
   (Save, Enter and Add another all go through saveEntry → entryPay). The real openEntry, renderPay, setPay and saveEntry
   run here against a small stand-in for the page. */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('./lib/extract');

const SRC = X.read('index.html');

test('entryPay: nothing picked is refused, with words that fit the kind of entry', () => {
  const f = X.load(SRC, ['entryPay']);
  for (const [ty, words] of [['Expense', 'how it was paid'], ['Income', 'where it was received'], ['Transfer', 'where it came from']]) {
    const r = f.entryPay({mode: '', acct: 'b1', card: 'k1', ty});
    assert.equal(r.need, 'mode', ty);
    assert.match(r.err, new RegExp(words), ty);
    assert.ok(!('acct' in r) && !('card' in r), 'a refused check gives nothing to store');
  }
  // An account or card left over from an earlier tap does not count as a choice when Cash/Bank/Card is blank.
  assert.equal(f.entryPay({mode: '', acct: 'b1', card: '', ty: 'Expense'}).need, 'mode');
});

test('entryPay: Bank or Card needs the bank or card; Cash needs nothing more', () => {
  const f = X.load(SRC, ['entryPay']);
  assert.deepEqual({...f.entryPay({mode: 'cash', acct: 'b1', card: 'k1'})}, {acct: 'cash', card: '', invTo: ''});
  assert.equal(f.entryPay({mode: 'bank', acct: ''}).need, 'acct');
  assert.deepEqual({...f.entryPay({mode: 'bank', acct: 'b1', card: 'k1'})}, {acct: 'b1', card: '', invTo: ''});
  assert.equal(f.entryPay({mode: 'card', card: ''}).need, 'card');
  assert.deepEqual({...f.entryPay({mode: 'card', acct: 'b1', card: 'k1'})}, {acct: '', card: 'k1', invTo: ''});
  // Card bill, investment, money back: the bank they move is still required.
  assert.equal(f.entryPay({mode: 'bank', pay: true, card: 'k1', acct: ''}).need, 'acct');
  assert.equal(f.entryPay({mode: 'bank', pay: true, card: '', acct: 'b1'}).need, 'card');
  assert.deepEqual({...f.entryPay({mode: 'bank', pay: true, card: 'k1', acct: 'b1'})}, {acct: 'b1', card: 'k1', invTo: ''});
  assert.equal(f.entryPay({mode: 'bank', isInv: true, inv: 'mf', acct: ''}).need, 'acct');
  assert.equal(f.entryPay({mode: 'bank', rd: true, inv: '', acct: 'b1'}).need, 'inv');
  assert.deepEqual({...f.entryPay({mode: 'bank', rd: true, inv: 'mf', acct: 'b1'})}, {acct: 'b1', card: '', invTo: 'mf'});
});

test('payPick: keeps a valid choice, fills in only when there is exactly one, otherwise blank', () => {
  const f = X.load(SRC, ['payPick']);
  const two = [{id: 'b1'}, {id: 'b2'}];
  assert.equal(f.payPick(two, 'b2'), 'b2');
  assert.equal(f.payPick(two, ''), '', 'two banks: nothing picked for you');
  assert.equal(f.payPick(two, 'gone'), '', 'a stale id is dropped, not swapped for the first bank');
  assert.equal(f.payPick([{id: 'b1'}], ''), 'b1', 'one bank: nothing to choose between');
  assert.equal(f.payPick([], 'b1'), '');
});

/* ---- the real form functions on a stand-in page ---- */
function page(opts = {}) {
  const els = {}, log = [];
  const classList = () => { const s = new Set(); return {add: c => s.add(c), remove: c => s.delete(c), toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); }, contains: c => s.has(c)}; };
  const mk = name => ({name, value: '', textContent: '', hidden: false, checked: false, open: false, scrollLeft: 0, scrollTop: 0, dataset: {}, attrs: {},
    classList: classList(), parentElement: {name: name + '^', classList: classList(), hidden: false},
    setAttribute(k, v) { this.attrs[k] = v; }, contains: n => !!n && n.inForm === true, inForm: true, focus() {}});
  const $ = sel => els[sel] || (els[sel] = mk(sel));
  $('#entryScrim').hidden = true;
  const segs = ['cash', 'bank', 'card'].map(v => Object.assign(mk('seg-' + v), {dataset: {v}}));
  const accounts = opts.accounts || [{id: 'b1', name: 'HDFC', cls: 'Bank'}, {id: 'b2', name: 'SBI', cls: 'Bank'}];
  const cats = [{id: 'groc', name: 'Groceries', type: 'Expense'}, {id: 'sal', name: 'Salary', type: 'Income'}, {id: 'ccpay', name: 'Card bill payment', type: 'Transfer', role: 'cardpay'}];
  const cm = Object.fromEntries(cats.map(c => [c.id, c])), am = Object.fromEntries(accounts.map(a => [a.id, a]));
  const pref = Object.assign({cat: 'groc', bank: 'b2', card: 'k2', inv: ''}, opts.pref); // what an older version remembered
  const sb = {
    console, setTimeout: fn => { log.push('timer'); sb.timers.push(fn); }, timers: [], Object, String, Number, Array, JSON, Math, Date, Set, isFinite,
    $, document: {activeElement: null, querySelectorAll: sel => sel === '#ePaySeg .segb' ? segs : []},
    state: {config: {accounts, categories: cats, payBanks: []}, mine: {}, cur: '2026-12'},
    ctx: () => ({cm, am, res: id => id, latest: {}, txns: []}),
    readPref: () => pref, writePref: p => { log.push(['writePref', p]); Object.assign(pref, p); },
    isCardPay: (c, m) => (m[c] || {}).role === 'cardpay', isInvest: () => false, isRedeem: () => false,
    cardList: () => opts.cards || [{id: 'k1', name: 'Amex'}, {id: 'k2', name: 'HDFC card'}], cardName: id => id, invAccts: () => [],
    paint: (el, h) => { el.html = h; }, esc: s => String(s), acctHint: () => '', rdHint: () => '', bankNoMove: () => '', isEntry: () => false, chipsShow() {},
    fmtDate: d => d, dayOf: () => 1, stmtFor: d => d, dueOf: () => '',
    ensureInvestCat() {}, fillCatOptions() {}, discIds: () => ['disc'], fillCatChips() {}, rdCost: () => 0, redeemPlan: () => ({}), rdTake: () => 0, forKey: () => '', budgetKey: () => '2026-12',
    setCat: id => { $('#eCat').value = id; sb.renderPay(); }, setEntryDate: d => { $('#eDate').value = d; }, todayStr: () => '2026-12-16', remFillFor() {}, remFill() {},
    dropKeyboard: () => log.push('dropKeyboard'), focusBox: (el, quiet) => { log.push(['focus', el.name, !!quiet]); sb.document.activeElement = el; },
    reveal: el => log.push(['reveal', el.name]),
    entryAmount: v => v === '' ? NaN : +v, forOk: () => true, arm: () => true, newId: () => 'new1', writeErr: e => String(e),
    API: {putTxn: async (t, doc) => { log.push(['putTxn', t]); }}, remAfterSave() {}, impactToast: h => log.push(['toast', h]), cycleLabel: k => k, buzz() {},
    renderFor() {}, closeEntry: () => { log.push('closeEntry'); $('#entryScrim').hidden = true; sb.editing = null; }
  };
  // The page's own state lives in let-bindings; expose them through getters so the test can read and set them.
  const names = ['payMode', 'payAcct', 'payCard', 'payInv', 'payWas'];
  const code = [X.decl(SRC, 'payMode'), X.decl(SRC, 'payPick'), X.fn(SRC, 'entryPay'), X.fn(SRC, 'entryCheck'), X.decl(SRC, 'discAuto'), X.fn(SRC, 'payBanks'), X.fn(SRC, 'renderPay'), X.fn(SRC, 'setPay'),
    X.decl(SRC, 'ENTRY_DEFAULT_DISC').replace('= true', '= ' + !!opts.defaultDisc), X.decl(SRC, 'entryStartCat'), X.fn(SRC, 'openEntry'), X.fn(SRC, 'focusAmount'), X.fn(SRC, 'saveEntry'), X.decl(SRC, 'entryFor'), X.decl(SRC, 'editing')].join('\n') +
    `\n;({renderPay, setPay, openEntry, saveEntry, get editing() { return editing; }, ${names.map(n => `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }`).join(', ')}})`;
  const vm = require('node:vm');
  const f = vm.runInNewContext(code, sb, {filename: 'entry-form.js'});
  sb.renderPay = f.renderPay;
  const focused = () => log.filter(x => Array.isArray(x) && x[0] === 'focus').map(x => x[1]);
  const saved = () => log.filter(x => Array.isArray(x) && x[0] === 'putTxn').map(x => x[1]);
  const pressed = () => segs.filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.dataset.v);
  return {f, $, log, sb, focused, saved, pressed, segs};
}

test('a new entry opens with the cursor in Amount, right inside the tap (no phone-only exception), page not scrolled', () => {
  const P = page();
  P.f.openEntry();
  const iDrop = P.log.indexOf('dropKeyboard'), iFocus = P.log.findIndex(x => Array.isArray(x) && x[0] === 'focus');
  assert.ok(iDrop >= 0 && iFocus > iDrop, 'any old focus is let go first, then Amount is focused');
  assert.deepEqual(P.log[iFocus], ['focus', '#eAmt', true], 'Amount, with preventScroll');
  assert.ok(iFocus < P.log.indexOf('timer'), 'focused before any timer: still inside the tap, so a phone raises the keyboard');
  assert.doesNotMatch(X.fn(SRC, 'openEntry'), /coarse/, 'no "mouse only" condition left on the focus');
  // The retry after the slide-in does nothing when Amount already has the focus.
  P.sb.timers.forEach(fn => fn());
  assert.equal(P.focused().length, 1);
});

test('the retry focuses Amount if the first focus did not take', () => {
  const P = page();
  P.sb.focusBox = (el, q) => { P.log.push(['focus', el.name, !!q]); }; // the browser ignored it: nothing has the focus
  P.f.openEntry();
  P.sb.timers.forEach(fn => fn());
  assert.deepEqual(P.focused(), ['#eAmt', '#eAmt']);
});

test('editing an entry focuses nothing and keeps how it was paid', () => {
  const P = page();
  P.f.openEntry({id: 't1', date: '2026-12-10', amount: 450, cat: 'groc', acct: 'b1', card: ''});
  P.sb.timers.forEach(fn => fn());
  assert.deepEqual(P.focused(), []);
  assert.equal(P.f.payMode, 'bank'); assert.equal(P.f.payAcct, 'b1');
  assert.deepEqual(P.pressed(), ['bank']);
});

test('a new entry starts with Cash/Bank/Card unpicked, even though an older version remembered Bank + SBI', () => {
  const P = page({pref: {bank: 'b2', card: 'k2'}});
  P.f.openEntry();
  assert.equal(P.f.payMode, ''); assert.equal(P.f.payAcct, ''); assert.equal(P.f.payCard, '');
  assert.deepEqual(P.pressed(), [], 'no segment shown as chosen');
  assert.match(P.$('#ePayHint').textContent, /Pick Cash, Bank or Card/);
});

test('tapping Bank with two banks picks no bank for you; with one bank it is picked', () => {
  const P = page({pref: {bank: 'b2'}});
  P.f.openEntry(); P.f.setPay('bank');
  assert.equal(P.f.payAcct, '', 'not the remembered SBI, not the first bank');
  assert.doesNotMatch(P.$('#ePayChips').html, /aria-pressed="true"/);
  assert.match(P.$('#ePayHint').textContent, /Tap the bank account/);
  P.f.setPay('card');
  assert.equal(P.f.payCard, '', 'not the remembered card either');

  const one = page({accounts: [{id: 'b1', name: 'HDFC', cls: 'Bank'}], cards: [{id: 'k1', name: 'Amex'}]});
  one.f.openEntry(); one.f.setPay('bank');
  assert.equal(one.f.payAcct, 'b1');
  one.f.setPay('card');
  assert.equal(one.f.payCard, 'k1');
});

test('Save with no payment picked is refused: nothing stored, message shown, Cash/Bank/Card ringed, keyboard put away', async () => {
  const P = page();
  P.f.openEntry(); P.$('#eAmt').value = '450'; P.sb.setCat('groc');
  await P.f.saveEntry(false);
  assert.deepEqual(P.saved(), [], 'nothing reaches the store');
  assert.equal(P.$('#eErr').hidden, false);
  assert.match(P.$('#eErr').textContent, /Choose how it was paid: Cash, Bank or Card/);
  assert.ok(P.$('#ePaySeg').parentElement.classList.contains('need'));
  assert.ok(P.log.some(x => Array.isArray(x) && x[0] === 'reveal'));
  assert.ok(!P.log.includes('closeEntry'));
  // Add another goes through the same check.
  await P.f.saveEntry(true);
  assert.deepEqual(P.saved(), []);
  // Bank tapped but no bank: still refused.
  P.f.setPay('bank');
  assert.ok(!P.$('#ePaySeg').parentElement.classList.contains('need'), 'the ring goes once a way is tapped');
  await P.f.saveEntry(false);
  assert.deepEqual(P.saved(), []);
  assert.match(P.$('#eErr').textContent, /Choose the bank account/);
});

test('Enter (form submit) runs the same saveEntry', () => {
  assert.match(SRC, /\$\('#entryForm'\)\.addEventListener\('submit', ev => \{ ev\.preventDefault\(\); saveEntry\(false\); \}\);/);
  assert.match(SRC, /\$\('#eAgain'\)\.addEventListener\('click', \(\) => saveEntry\(true\)\);/);
});

test('once picked it saves; the way it was paid is not remembered for next time', async () => {
  const P = page();
  P.f.openEntry(); P.$('#eAmt').value = '450'; P.sb.setCat('groc'); P.f.setPay('bank');
  P.f.payAcct = 'b2'; P.f.renderPay(); // the e-acct chip tap
  await P.f.saveEntry(false);
  assert.equal(P.saved().length, 1);
  assert.equal(P.saved()[0].acct, 'b2'); assert.equal(P.saved()[0].card, '');
  const w = P.log.filter(x => Array.isArray(x) && x[0] === 'writePref').map(x => x[1]);
  assert.ok(w.length && w.every(p => !('bank' in p) && !('card' in p) && !('cat' in p)), 'no bank, card or category remembered');
  assert.ok(P.log.includes('closeEntry'));
});

test('Add another: saved, then category and Cash/Bank/Card back to blank, cursor in Amount', async () => {
  const P = page();
  P.f.openEntry(); P.$('#eAmt').value = '120'; P.sb.setCat('groc'); P.f.setPay('cash');
  await P.f.saveEntry(true);
  assert.equal(P.saved().length, 1); assert.equal(P.saved()[0].acct, 'cash');
  assert.equal(P.f.payMode, ''); assert.equal(P.f.payAcct, ''); assert.equal(P.f.payCard, '');
  assert.deepEqual(P.pressed(), []);
  assert.equal(P.$('#eCat').value, '', 'no category carried over (owner, Dec 2026)');
  assert.equal(P.$('#eAmt').value, '');
  const f = P.focused(); assert.equal(f[f.length - 1], '#eAmt');
  // and the next one is refused until a way is picked again
  P.$('#eAmt').value = '80';
  await P.f.saveEntry(true);
  assert.equal(P.saved().length, 1);
});

test('an older entry saved with no payment must be given one before it saves again', async () => {
  const P = page();
  P.f.openEntry({id: 'old', date: '2026-11-02', amount: 99, cat: 'groc', acct: '', card: ''});
  assert.equal(P.f.payMode, '');
  await P.f.saveEntry(false);
  assert.deepEqual(P.saved(), []);
  P.f.setPay('cash');
  await P.f.saveEntry(false);
  assert.equal(P.saved().length, 1); assert.equal(P.saved()[0].acct, 'cash');
});

test('card bill: only Bank is offered and the bank is not filled in; going back to spending restores the blank', () => {
  const P = page({pref: {bank: 'b2'}});
  P.f.openEntry();
  P.f.payCard = 'k1'; P.sb.setCat('ccpay');
  assert.equal(P.f.payMode, 'bank');
  assert.equal(P.f.payAcct, '', 'the bank it is paid from is yours to pick');
  assert.equal(P.f.payCard, 'k1', 'the card being paid stays');
  P.sb.setCat('groc');
  assert.equal(P.f.payMode, '', 'back to unpicked, not left on Bank');
  assert.deepEqual(P.pressed(), []);
});

test('no stray defaults elsewhere: the remembered bank/card prefs are never read for the form', () => {
  assert.doesNotMatch(SRC, /pref\.bank|pref\.card/);
  assert.doesNotMatch(X.fn(SRC, 'remPay'), /payMode = p\.mode/, 'Pay from a reminder does not bring back how it was paid');
  assert.match(X.fn(SRC, 'openEntry'), /if \(!t\) payMode = '';/, 'a new entry is not set to Bank');
});
