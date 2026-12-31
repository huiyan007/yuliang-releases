const assert = require('node:assert/strict');
const { boot } = require('./verify-harness.cjs');
const { readDesktopSource } = require('./test-v299-finance.cjs');
const { test } = require('./trio-harness.cjs');

const desktop = boot({}, readDesktopSource());
const android = boot();
assert.match(desktop.run('APP_VERSION'), /^3\.2\.(14|15)$/);
const json = (app, expression) => JSON.parse(app.run(`JSON.stringify(${expression})`));
const keys = json(desktop, 'Object.keys(expenseCategories)');
assert.deepEqual(json(android, 'Object.keys(expenseCategories)'), keys);
assert.deepEqual(json(android, 'Object.keys(spendingChannels)'), json(desktop, 'Object.keys(spendingChannels)'));
const total = amount => ({ wechat: null, alipay: null, bank: null, total: amount });
const refund = (override = {}) => ({
  date: '2026-11-20', received: '2026-12-01', amount: 30000, after: false,
  category: 'food', channel: 'wechat', note: '商品退货', included: true, ...override,
});
const startingLedger = {
  schemaVersion: 5, base: '2026-11', balance: 0,
  incomes: [], budgets: [], debts: [], subsidies: [], deposits: [], incomeReceipts: [],
  monthBudgets: [], depositEntries: [], transfers: [],
  dailyBalances: [
    { date: '2026-11-19', amountCents: 90000 }, { date: '2026-11-20', amountCents: 50000 },
    { date: '2026-12-01', amountCents: 65000 }, { date: '2026-12-02', amountCents: 70000 },
  ],
  consumptionMonths: [
    { month: '2026-11', opening: total(900), end: { date: '2026-11-30', balances: total(500), outgoing: 0, sinceMid: false } },
  ],
  spendingSummaries: [{ month: '2026-11', kind: 'end', from: '2026-11-01', through: '2026-11-30', items: [
    { channel: 'wechat', wechatAccount: 'wechat1', category: 'food', source: '餐饮', amount: 400 },
  ] }],
  monthlySpendingReferences: Object.fromEntries([...new Set([...keys, 'transfer'])].map(key => [key, 3100])),
  specialExpenses: [{ event: '聚会', date: '2026-12-02', amount: 1000, category: 'food', note: '', included: false }],
  platformExample: { preserved: true },
};
const splitRefunds = [
  refund({ amount: 20000, note: '第一次到账' }),
  refund({ amount: 10000, after: true, note: '第二次到账', windowsExtra: '保留' }),
  refund({ date: '2026-10-11', received: '2026-10-15', amount: 1500, note: '更早的退货' }),
];

function compareCases() {
  const interval = `([date,opening,end,records])=>{
    const ledger={purchaseRefunds:records,incomeReceipts:[],deposits:[],transfers:[]};
    return consumptionInterval('daily',consumptionEvents(date.slice(0,7),ledger,'daily'),date,
      opening*100,{date,balances:{total:end}},0,0).spent;
  }`;
  const cases = [
    ['2026-11-20', 900, 500, [refund()]],
    ['2026-12-01', 500, 750, [refund()]],
    ['2026-12-01', 500, 450, [refund({ after: true })]],
    ['2026-12-02', 450, 700, [refund({ after: true })]],
    ['2026-12-01', 500, 450, [refund({ date: '2026-12-01' })]],
    ['2027-01-01', 500, 750, [refund({ received: '2026-12-31', after: true })]],
    ['2026-11-20', 900, 500, splitRefunds],
  ];
  for (const app of [android, desktop]) {
    app.ctx.cases = cases;
    assert.deepEqual(json(app, `cases.map(${interval})`), [10000, 5000, 5000, 5000, 5000, 5000, 10000]);
    app.ctx.fixture = { ...startingLedger, purchaseRefunds: splitRefunds };
    app.run('data=validateLedger(fixture)');
    assert.deepEqual(json(app, "['2026-11','2026-12'].map(m=>monthlySpendingDisplay(m).interval.spent)"), [10000, 10000]);
    assert.equal(app.run("consumptionYearStats('2026').spent"), 10000);
    assert.equal(app.run("monthlyIncomeProgress('2026-12').actual"), 0);
    assert.equal(app.run("consumptionMonthStats('2026-12').funded"), 0);
    assert.equal(app.run("claimEvents(data,'2026-12').length"), 0);
    assert.equal(app.run('spendingBreakdown(data.spendingSummaries).total'), 10000);
    assert.equal(app.run(`spendingBreakdown(data.spendingSummaries,
      {...data,purchaseRefunds:data.purchaseRefunds.map(r=>({...r,included:false}))}).total`), 40000);
    assert.equal(app.run('validateLedger({...data,purchaseRefunds:undefined}).purchaseRefunds'), undefined);
    for (const bad of [
      { received: '2026-11-19' }, { after: 1 }, { included: 'true' }, { amount: 1.5 },
      { amount: 0 }, { channel: 'wechat1' }, { category: 'unknown' },
    ]) {
      app.ctx.invalid = [refund(bad)];
      assert.throws(() => app.run('validateLedger({...data,purchaseRefunds:invalid})'), /退款/);
    }
  }
  const windows = json(desktop, `dailySpendingSeries('2026-12-02',2).map(p=>[p.value,p.fixed,p.allowance])`);
  assert.deepEqual(json(android, `mobileDailySpendingSeries('2026-12-02',2).map(p=>[p.spent,p.dailyReference,p.allowance])`), windows);
  assert.deepEqual(windows.map(([spent]) => spent), [5000, 4000]);
  const metrics = json(android, "mobileSpendingMetrics('2026-12',mobileDailySpendingSeries('2026-12-02',2))");
  assert.deepEqual([metrics.days, metrics.average, metrics.routine, metrics.projected], [2, 4500, 9000, 139500]);
  assert.equal(metrics.projected, desktop.run("spendingForecast('2026-12',dailySpendingSeries('2026-12-02',2)).projected"));
  const flow = json(android, "consumptionMonthStats('2026-12').flow");
  assert.deepEqual([flow.refundReceived, flow.refundOffset, flow.refunded, flow.advance, flow.income, flow.transferIn],
    [30000, 0, 0, 0, 0, 0]);
  assert.deepEqual(json(android, 'data.dailyBalances'), startingLedger.dailyBalances);
  console.log('PASS Windows 3.2.14 parity for receipt, reversal, partial, same-day, after-recording and cross-year refunds, category inclusion, annual and forecast figures');
}

function windowsRegistration() {
  desktop.ctx.starting = startingLedger;
  desktop.ctx.registration = splitRefunds;
  desktop.run('data=validateLedger(starting);localStorage.setItem(KEY,JSON.stringify(data))');
  assert.equal(desktop.run('commitFinance({...data,purchaseRefunds:registration})'), true);
  return json(desktop, 'data');
}

compareCases();
test(async function refunds({p,go,snap,width}) {
  const source = windowsRegistration();
  await p.evaluate(ledger=>{
    window.syncReady=true;
    window.refundSync={cloud:{format:5,revision:'desktop-refund',data:JSON.stringify(ledger)},baseline:{},writes:[],backups:[]};
    androidCall=async(route,body)=>{
      if(route==='/baseline')return refundSync.baseline;
      if(route==='/ack'){refundSync.baseline=body;return {}}
      if(route==='/backup'){refundSync.backups.push(body);return {}}
      if(route!=='/request')throw Error(route);
      if(body.method==='PROPFIND')return {code:207,body:'<multistatus xmlns="DAV:"><response><propstat><status>HTTP/1.1 200 OK</status><collection/></propstat></response></multistatus>'};
      if(body.suffix!=='YuliangFinance/state.json')throw Error('wrong sync path');
      if(body.method==='GET')return {code:200,body:JSON.stringify(refundSync.cloud),etag:'"refund-win"'};
      if(body.method==='PUT'&&body.condition==='"refund-win"'){
        refundSync.cloud=JSON.parse(body.body);refundSync.writes.push(refundSync.cloud);return {code:201};
      }
      throw Error('unexpected refund sync operation');
    };
    return syncNow();
  },source);
  assert.equal(await p.evaluate(()=>syncConflict?.revision),'desktop-refund');
  await p.evaluate(()=>syncNow('cloud','desktop-refund'));
  assert.deepEqual(await p.evaluate(()=>data),source);

  await go('tab:1');
  assert.equal(await p.locator('.hero strong').innerText(),'100.00');
  assert.match(await p.locator('.row').filter({hasText:'日均 · 2 天'}).innerText(),/45\.00/);
  const [special,refundButton]=await p.locator('.spending-shortcuts button').evaluateAll(nodes=>nodes.map(el=>el.offsetTop));
  assert.equal(special,refundButton,'entries should share a row');
  await go('refunds');
  assert.equal(await p.locator('.refund-entry').count(),2);
  assert(await p.locator('.refund-entry .row b').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).whiteSpace==='nowrap')));
  await snap('refunds');
  await go('refund-scope:all');
  assert.equal(await p.locator('.refund-entry').count(),3);
  await go('refund-edit:1');
  assert.equal(await p.inputValue('input[name=amount]'),'100.00');
  assert.equal(await p.inputValue('select[name=after]'),'1');
  await p.fill('input[name=amount]','90.00');
  await p.fill('input[name=note]','手机修改');
  await p.uncheck('input[name=included]');
  await snap('refund-editor');
  await p.click('#modalSubmit');
  assert.equal(await p.locator('#modal').isVisible(),false);
  const edited=await p.evaluate(()=>data.purchaseRefunds[1]);
  assert.deepEqual(edited,{...source.purchaseRefunds[1],amount:9000,note:'手机修改',included:false});
  await p.evaluate(()=>syncNow('','',true));
  const writes=await p.evaluate(()=>refundSync.writes);
  assert.equal(writes.length,1);
  assert.equal(writes[0].format,5);
  const sent=JSON.parse(writes[0].data);
  desktop.ctx.returned=sent;
  assert.deepEqual(json(desktop,'data=validateLedger(returned)'),sent);
  assert.deepEqual(sent,{...source,purchaseRefunds:[source.purchaseRefunds[0],edited,source.purchaseRefunds[2]]});
  const observed=await p.evaluate(()=>['2026-11','2026-12'].map(m=>monthlySpendingDisplay(m).interval.spent));
  assert.deepEqual(observed,[11000,9000]);
  assert.deepEqual(observed,json(desktop,"['2026-11','2026-12'].map(m=>monthlySpendingDisplay(m).interval.spent)"));
  assert.equal(desktop.run('spendingBreakdown(data.spendingSummaries).total'),20000);

  await go('refund-new');
  await p.fill('input[name=date]','2026-11-20');
  await p.fill('input[name=received]','2026-12-03');
  await p.fill('input[name=amount]','20.50');
  await p.selectOption('select[name=category]','food');
  await p.selectOption('select[name=channel]','wechat');
  await p.fill('input[name=note]','第三次到账');
  await p.click('#modalSubmit');
  assert.equal(await p.evaluate(()=>data.purchaseRefunds.length),4);
  assert.equal(await p.evaluate(()=>monthlySpendingDisplay('2026-11').interval.spent),8950);
  p.once('dialog',dialog=>dialog.accept());
  await go('refund-delete:3');
  assert.deepEqual(await p.evaluate(()=>data),sent);
  await go('back');
  await go('special-expenses');
  assert.match(await p.locator('main').innerText(),/聚会/);
  console.log(`PASS ${width}px refund entry and editor, real ledger validation, simulated Windows/Android sync, create/edit/delete and uncoupled balance history`);
},[320,393]).catch(error=>{console.error(error);process.exitCode=1});
