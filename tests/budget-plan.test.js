'use strict';
/* Budget journaling with a start month (owner, 16 Dec 2026). He set Maid to ₹1,200 meaning January (he had already paid
   that advance), but Setup always applied a change from the current month, so December's budget became ₹1,200 too.
   Now Setup asks from which month a changed budget counts. A change for a later month is a plan in config.budgetHist
   (a version that carries set) and leaves this month alone; when its month comes the Owner's phone applies it. A change
   made this month by mistake can be moved to next month ("Keep ₹6,000 for Dec-26, ₹1,200 from Jan-27"). */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('./lib/extract');

const SRC = X.read('index.html');
const plain = v => JSON.parse(JSON.stringify(v));
const NAMES = ['pad', 'startDay', 'cycleKeyOf', 'MON', 'cycleLabel', 'shiftKey', 'MONTH_KEY', 'budgetVer', 'isBudgetPlan', 'budgetList',
  'budgetPlanned', 'budgetFor', 'budgetOf', 'budgetSnap', 'sameBudgets', 'budgetHistNext', 'budgetPlan', 'budgetSync', 'budgetSave',
  'budgetPlanNote', 'migrateConfig', 'setupDraft', 'budgetMovedHtml', 'esc', 'parseSigned'];
function app(cfg, today, extra) {
  const sb = {state: {config: cfg}, today, clone: v => JSON.parse(JSON.stringify(v)), rs: n => '₹' + Math.round(n || 0),
    Date, Math, Object, JSON, Array, String, Number, isFinite, parseFloat};
  sb.todayStr = () => sb.today;
  const f = X.load(SRC, NAMES.concat(extra || []), sb);
  Object.assign(sb, f);
  return {sb, f};
}
const CATS = () => [{id: 'maid', name: 'MAID', type: 'Expense', group: 'Fixed', budget: 6000}, {id: 'groc', name: 'GROCERIES', type: 'Expense', group: 'Variable', budget: 10000},
  {id: 'disc', name: 'Discretionary', type: 'Expense', unplanned: true, budget: 0}, {id: 'sal', name: 'Salary', type: 'Income', budget: 0}];
const START = () => ({cycleStartDay: 25, categories: CATS(), budgetHist: [{from: '', b: {maid: 6000, groc: 10000, disc: 0}}], migrations: {roles: 1, guess: 1, linkAsk: 1, budgetHist: 1}});
// Setup's Save, as the save-setup action does it: the typed budgets, the month picked and any "start it next month".
function setupSave(a, edit, from, later) {
  const cfg = a.sb.state.config, cur = a.f.cycleKeyOf(a.sb.today), next = plain(a.f.setupDraft(cfg).categories); edit(next);
  const bs = a.f.budgetSave(cfg, next, from || cur, cur, later || {});
  a.sb.state.config = Object.assign({}, cfg, bs ? {categories: bs.cats, budgetHist: bs.hist} : {categories: next});
  return bs;
}
const cat = (a, id) => a.sb.state.config.categories.find(c => c.id === id);
const bud = (a, id, key) => a.f.budgetOf(cat(a, id), 0, key);
const maidTo = v => cs => { cs.find(c => c.id === 'maid').budget = v; };

test('what went wrong: a change saved for this month reaches December too (how Setup worked until now)', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(1200)); // no month picked: this month, December
  assert.deepEqual([bud(a, 'maid', '2026-11'), bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01')], [6000, 1200, 1200], 'December became ₹1,200 too');
});

test('his case: Maid ₹1,200 from Jan-27 leaves December at ₹6,000; January and later are ₹1,200', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(1200), '2027-01');
  assert.equal(cat(a, 'maid').budget, 6000, 'this month\'s budget is unchanged');
  assert.deepEqual([bud(a, 'maid', '2026-11'), bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01'), bud(a, 'maid', '2027-06')], [6000, 6000, 1200, 1200]);
  assert.deepEqual([bud(a, 'groc', '2026-12'), bud(a, 'groc', '2027-01')], [10000, 10000], 'other categories untouched');
  const h = plain(a.sb.state.config.budgetHist);
  assert.deepEqual(h.map(v => v.from), ['', '2027-01']);
  assert.deepEqual(h[1].set, ['maid'], 'January\'s version is a plan for Maid only');
  assert.equal(a.f.budgetPlanNote(a.sb.state.config.budgetHist, 'maid', '2026-12'), '₹1200 from Jan-27', 'Setup shows the plan under Maid');
  // With the ₹1,200 advance split to January (round 2), January reads 1,200 of 1,200: on budget.
  assert.equal(bud(a, 'maid', '2027-01') - 1200, 0);
});

test('a plan two months ahead: December and January keep their budget, February takes the new one', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(7000), '2027-02');
  assert.deepEqual([bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01'), bud(a, 'maid', '2027-02'), bud(a, 'maid', '2027-03')], [6000, 6000, 7000, 7000]);
});

test('the fix for December as it is now: keep ₹6,000 for Dec-26 and start ₹1,200 from Jan-27', () => {
  // His data after the mistake: a December version with Maid ₹1,200, and the earlier ₹6,000 in the version before it.
  const cfg = START(); cfg.categories[0].budget = 1200; cfg.budgetHist.push({from: '2026-12', b: {maid: 1200, groc: 10000, disc: 0}});
  const a = app(cfg, '2026-12-16');
  assert.deepEqual([bud(a, 'maid', '2026-11'), bud(a, 'maid', '2026-12')], [6000, 1200], 'as he sees it today');
  a.sb.state.draft = a.f.setupDraft(a.sb.state.config); a.sb.state.budgetLater = {};
  const offer = a.f.budgetMovedHtml(a.sb.state.draft.categories[0]);
  assert.match(offer, /Changed this month from ₹6000 to ₹1200/, 'Setup finds the earlier figure in the history');
  assert.match(offer, /Keep ₹6000 for Dec-26, ₹1200 from Jan-27/);
  assert.match(offer, /data-was="6000" data-now="1200"/);
  assert.equal(a.f.budgetMovedHtml(a.sb.state.draft.categories[1]), '', 'not offered for a budget that did not change');
  // The button: the draft gets ₹6,000 for this month and ₹1,200 waits for January; then Save.
  setupSave(a, maidTo(6000), '2026-12', {maid: {v: 1200, from: '2027-01'}});
  assert.equal(cat(a, 'maid').budget, 6000);
  assert.deepEqual([bud(a, 'maid', '2026-11'), bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01'), bud(a, 'maid', '2027-04')], [6000, 6000, 1200, 1200]);
  a.sb.state.draft = a.f.setupDraft(a.sb.state.config);
  assert.equal(a.f.budgetMovedHtml(a.sb.state.draft.categories[0]), '', 'the offer goes once a plan is there');
});

test('another budget changed this month afterwards keeps the January plan, and takes January too', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(1200), '2027-01');
  setupSave(a, cs => { cs.find(c => c.id === 'groc').budget = 12000; });
  assert.deepEqual([bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01')], [6000, 1200], 'the plan is kept');
  assert.deepEqual([bud(a, 'groc', '2026-11'), bud(a, 'groc', '2026-12'), bud(a, 'groc', '2027-01')], [10000, 12000, 12000], 'groceries from this month on');
});

test('changing Maid again from this month replaces the plan from then on too', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(1200), '2027-01');
  setupSave(a, maidTo(5000));
  assert.deepEqual([bud(a, 'maid', '2026-11'), bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01')], [6000, 5000, 5000]);
});

test('when January comes: it reads ₹1,200 at once, and the Owner\'s phone makes it this month\'s budget', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(1200), '2027-01');
  setupSave(a, cs => { cs.find(c => c.id === 'groc').budget = 12000; }); // a December change after the plan
  a.sb.today = '2026-12-25'; // the January cycle starts on the 25th
  assert.equal(bud(a, 'maid', '2027-01'), 1200, 'before the phone applies it, January already reads the plan');
  assert.equal(bud(a, 'maid', '2026-12'), 6000, 'December, now closed, keeps ₹6,000');
  assert.equal(a.f.setupDraft(a.sb.state.config).categories[0].budget, 1200, 'Setup shows ₹1,200 as this month\'s budget');
  const done = a.f.migrateConfig(a.sb.state.config);
  assert.ok(done);
  assert.equal(done.categories.find(c => c.id === 'maid').budget, 1200, 'Maid\'s budget is now ₹1,200');
  assert.equal(done.categories.find(c => c.id === 'groc').budget, 12000);
  const jan = plain(done.budgetHist).find(v => v.from === '2027-01');
  assert.deepEqual(jan, {from: '2027-01', b: {maid: 1200, groc: 12000, disc: 0}}, 'the plan is applied: no set, the other figures up to date');
  a.sb.state.config = done;
  assert.equal(a.f.migrateConfig(done), null, 'once only');
  assert.deepEqual([bud(a, 'maid', '2026-11'), bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01'), bud(a, 'maid', '2027-02')], [6000, 6000, 1200, 1200]);
});

test('a budget changed without a version while a plan waits: this month gets a version, the plan stays', () => {
  const a = app(START(), '2026-12-16');
  setupSave(a, maidTo(1200), '2027-01');
  a.sb.state.config.categories.find(c => c.id === 'groc').budget = 9000; // typed into the sheet
  const healed = a.f.migrateConfig(a.sb.state.config);
  assert.deepEqual(plain(healed.budgetHist).map(v => [v.from, v.b.groc, v.set || null]), [['', 10000, null], ['2026-12', 9000, null], ['2027-01', 10000, ['maid']]]);
  a.sb.state.config = healed;
  assert.deepEqual([bud(a, 'groc', '2026-12'), bud(a, 'maid', '2026-12'), bud(a, 'maid', '2027-01')], [9000, 6000, 1200]);
  assert.equal(a.f.migrateConfig(healed), null);
});

test('saving with no budget changed adds nothing; the old whole-set change keeps plans for later months', () => {
  const a = app(START(), '2026-12-16');
  assert.equal(setupSave(a, () => {}), null);
  setupSave(a, maidTo(1200), '2027-01');
  const cats2 = plain(a.sb.state.config.categories); cats2[1].budget = 11000;
  const h = a.f.budgetHistNext(a.sb.state.config.budgetHist, a.sb.state.config.categories, cats2, '2026-12');
  assert.deepEqual(plain(h).map(v => v.from), ['', '2026-12', '2027-01'], 'the January plan is not dropped');
});

test('Setup asks from which month, offers to move this month\'s change, and everything reads the month\'s budget', () => {
  assert.match(SRC, /budgetSave\(state\.config, d\.categories, budgetFromKey\(cur\), cur, state\.budgetLater\)/, 'Save passes the month picked');
  assert.match(SRC, /<div id="bFrom">\$\{budgetFromHtml\(\)\}<\/div>/, 'the month choice sits under the categories');
  assert.match(SRC, /data-act="b-from"/); assert.match(SRC, /act === 'b-move'/); assert.match(SRC, /act === 'b-move-off'/);
  assert.match(SRC, /if \(k === 'budget'\) budgetFromRefresh\(\)/, 'the choice shows as soon as a budget is typed');
  assert.match(SRC, /state\.draft = setupDraft\(state\.config\)/, 'Setup edits this month\'s budgets');
  assert.match(SRC, /const srCatSub = c => c\.type \+ srPlanSub\(c\)/, 'a plan shows under the category');
  assert.doesNotMatch(SRC, /h\.c\.budget/, 'Trend reads this month\'s budget');
  assert.match(SRC, /reduce\(\(a, c\) => a \+ budgetFor\(c, nowKey\), 0\)/, 'the spending guess reads this month\'s budget');
  assert.match(SRC, /r = budgetSync\(c0\.budgetHist, c0\.categories, cycleKeyOf\(todayStr\(\)\)\)/, 'the Owner\'s phone applies plans');
});

test('the month choice appears once Maid is typed differently, names the change and says what each month gets', () => {
  const a = app(START(), '2026-12-16', ['budgetEdits', 'budgetFromChoices', 'budgetFromKey', 'budgetFromHtml']), g = a.f;
  a.sb.state.draft = g.setupDraft(a.sb.state.config); a.sb.state.budgetLater = {}; a.sb.state.budgetFrom = '';
  assert.equal(g.budgetFromHtml(), '', 'nothing changed: no choice');
  a.sb.state.draft.categories[0].budget = '1,200';
  let h = g.budgetFromHtml();
  assert.match(h, /data-k="2026-12" aria-checked="true">Dec-26<small>this month<\/small>/, 'this month is picked first');
  assert.match(h, /data-k="2027-01" aria-checked="false">Jan-27/); assert.match(h, /data-k="2027-02"/);
  assert.match(h, /MAID ₹6000 → ₹1200/);
  a.sb.state.budgetFrom = '2027-01'; h = g.budgetFromHtml();
  assert.match(h, /Dec-26 keeps the budget it has now; the new figure counts from Jan-27\./);
  a.sb.state.budgetFrom = '2027-02'; h = g.budgetFromHtml();
  assert.match(h, /Dec-26 to Jan-27 keep the budget they have now; the new figure counts from Feb-27\./);
  a.sb.state.budgetFrom = '2030-01';
  assert.equal(g.budgetFromKey('2026-12'), '2026-12', 'a stale pick falls back to this month');
});
