const assert = require('node:assert/strict');
const { boot } = require('./verify-harness.cjs');
const { readDesktopSource } = require('./test-v299-finance.cjs');
const { setup } = require('./test-sync-v14.cjs');
const { test } = require('./trio-harness.cjs');

const desktop = boot({}, readDesktopSource());
const android = boot();
const json = (app, expression) => JSON.parse(app.run(`JSON.stringify(${expression})`));
assert.equal(desktop.run('APP_VERSION'), '3.2.15');
const categories = json(desktop, "[...new Set([...Object.keys(expenseCategories),'transfer'])]");
const balances = total => ({ wechat: null, alipay: null, bank: null, total });
const daily = (date, total, bank) => ({
  date, amountCents: total * 100,
  ...(bank === undefined ? {} : {channelCents:{wechat1:(total-bank)*100,wechat2:0,alipay:0,bank:bank*100}}),
});
const refund = {date:'2026-11-20',received:'2026-12-04',amount:30000,after:false,category:'food',channel:'wechat',note:'退款示例',included:true};
const account = (id,name,amount,extra) => ({id,name,amount,balanceStartDate:'2026-11-01',...extra});
const seed = {
  schemaVersion:5,base:'2026-11',balance:0,incomes:[],budgets:[],debts:[],subsidies:[],monthBudgets:[],
  deposits:[
    account('A','支付宝荷包',10000),account('B','农行',0,{dailySpendingCard:true}),
    account('C','小额账户',80,{balanceStartDate:'2026-12-01'}),
    account('D','开始计入',200,{savingsInclusion:{initial:false,changes:[{date:'2026-12-04',included:true}]}}),
    account('F','新存款',150,{balanceStartDate:'2026-12-04'}),
  ],
  depositEntries:[
    {id:'manual-C',accountId:'C',kind:'manual',direction:1,amount:30,date:'2026-12-04',purpose:'补入小额账户'},
    {id:'void-C',accountId:'C',kind:'manual',direction:1,amount:999,date:'2026-12-04',voided:true,purpose:'已撤销样例'},
  ],
  incomeReceipts:[{id:'reserve',name:'到账收入',date:'2026-12-04',amount:200,received:true,
    allocations:[{id:'reserve-account',kind:'repayment',holdingAccountId:'A',name:'还款预留',amount:200}]}],
  transfers:[{id:'card-transfer',date:'2026-12-04',fromAccountId:'A',toAccountId:'B',amount:2000,purpose:'转入农行',voided:false}],
  dailyBalances:[daily('2026-11-19',900),daily('2026-11-20',500),daily('2026-12-01',450,30),daily('2026-12-03',400,50),daily('2026-12-04',2650,2060)],
  consumptionMonths:[{month:'2026-11',opening:balances(900),end:{date:'2026-11-30',balances:balances(500),outgoing:0,sinceMid:false}}],
  monthlySpendingReferences:Object.fromEntries(categories.map(key=>[key,3100])),
  purchaseRefunds:[refund],
  specialExpenses:[{event:'特殊花费',date:'2026-12-04',amount:1000,category:'food',note:'',included:false}],
};
desktop.ctx.seed=seed;
const ledger=json(desktop,'(seed.transfers.forEach(t=>rebuildTransferEntries(seed,t)), seed.incomeReceipts.forEach(r=>rebuildReceiptEntries(seed,r)), validateLedger(seed))');
for(const app of [android,desktop]){app.ctx.ledger=ledger;app.run('data=validateLedger(ledger)')}

async function verifyModels() {
  const baseline=json(android,'data');
  const preview=json(android,"mobileTrialSpending('2026-12-04',265000)");
  const official=json(android,"mobileDailySpendingSeries('2026-12-04',1)[0]");
  assert.deepEqual([preview.opening,preview.rawSpent,preview.spent],[40000,4000,4000]);
  assert.equal(preview.spent,official.spent);
  assert.match(desktop.run("trialEstimate('2026-12-04',265000)"),/40\.00/);
  assert.equal(android.run("mobileTrialSpending('2026-12-04',275000).rawSpent"),-6000);
  assert.equal(android.run("mobileTrialSpending('2026-12-02',45000).rawSpent"),0);
  assert.equal(android.run("mobileTrialSpending('2026-12-03',40000).opening"),null);
  assert.equal(android.run("mobileTrialSpending('2026-12-01',45000).opening"),50000);
  const formal=json(android,`mobileTrialSpending('2026-12-04',300000,{...data,consumptionMonths:[...data.consumptionMonths,
    {month:'2026-12',mid:{date:'2026-12-04',balances:{total:2650},outgoing:0}}]})`);
  assert.deepEqual([formal.formal,formal.rawSpent],[true,4000]);
  assert.equal(android.run("mobileTrialSpending('2026-12-04',265000,{...data,purchaseRefunds:[]}).rawSpent"),-26000);
  assert.equal(android.run("monthlySpendingDisplay('2026-11').interval.spent"),10000);
  assert.equal(desktop.run("monthlySpendingDisplay('2026-11').interval.spent"),10000);

  const progress=json(android,"mobileMonthProgress('2026-12',data,'2026-12-18')");
  assert.deepEqual(progress.points.slice(0,5).map(point=>point.actual),[5000,null,10000,14000,null]);
  assert.equal(progress.latest.reference,categories.length*400);
  assert.equal(progress.latest.actual,android.run("mobileSpendingMetrics('2026-12',[]).routine"));
  assert.equal(progress.projected,108500);
  assert.equal(progress.projected,desktop.run("spendingForecast('2026-12',dailySpendingSeries('2026-12-04',4)).projected"));
  const missing=json(android,"mobileMonthProgress('2026-12',{...data,monthlySpendingReferences:{food:3100}},'2026-12-18')");
  assert(missing.points.every(point=>point.reference===null));
  assert.equal(android.run("mobileMonthProgress('2026-12',{...data,dailyBalances:[]},'2026-12-18').projected"),null);
  const settled=json(android,`mobileMonthProgress('2026-12',{...data,consumptionMonths:[...data.consumptionMonths,
    {month:'2026-12',end:{date:'2026-12-31',balances:{total:2650},outgoing:0,extraIn:50,sinceMid:false}}]},'2027-01-01')`);
  assert.equal(settled.settled,true);
  assert.equal(settled.projected,null);
  assert.equal(settled.latest.actual,19000);

  for(const mode of ['day','month']){
    const change=json(android,`mobileSavingsChange('2026-12-04','${mode}')`);
    assert.equal(change.change,32000);
    assert.equal(change.accounts.reduce((sum,item)=>sum+item.change,0),change.change);
    assert.deepEqual(change.accounts.map(item=>item.change),[-220000,206000,11000,20000,15000]);
    assert(change.accounts[0].reasons.includes('还款预留变化'));
    assert(change.accounts[1].reasons.includes('关联日常消费卡余额'));
    assert(change.accounts[2].reasons.includes('单账户净额不足 100 元时不计入'));
    assert(change.accounts[3].reasons.includes('开始计入总存款'));
    assert(change.accounts[4].reasons.includes('初始余额'));
    assert.deepEqual(change.movements.map(entry=>entry.amount).sort((a,b)=>a-b),[30,2000,2000]);
    assert.deepEqual([change.opening,change.closing],json(desktop,
      `[cents(depositTotalOn('${mode==='day'?'2026-12-03':'2026-11-30'}')),cents(depositTotalOn('2026-12-04'))]`));
  }
  assert.equal(android.run("mobileSavingsHistory('2026-12','month',data,'2026-12-18').at(-1).date"),'2026-12-18');

  const anomaly={
    ...ledger,consumptionMonths:[],dailyBalances:[...ledger.dailyBalances,daily('2026-12-05',2800)],
    purchaseRefunds:[refund,{...refund,note:'疑似第二笔'}],
    specialExpenses:[...ledger.specialExpenses,{event:'待核对',date:refund.date,amount:30000,category:'food',note:''}],
    reimbursements:[{id:'claim',name:'报销',date:'2026-12-03',amount:40000,channel:'wechat',category:'food',included:false,
      payments:[{date:'2026-12-04',amount:30000,channel:'wechat'},{date:'2026-12-05',amount:10000,channel:'wechat'}]}],
    incomeReceipts:[...ledger.incomeReceipts,{id:'claim-income',name:'报销到账',date:'2026-12-05',amount:100,received:true,
      allocations:[{id:'claim-income-daily',kind:'expense',name:'日常消费',amount:100}]}],
  };
  // Higher closing balance still produces a negative residual after the duplicate receipt pair.
  anomaly.dailyBalances.at(-1).amountCents=305000;
  android.ctx.anomaly=anomaly;
  const issues=json(android,"mobileLedgerReview('2026-12',anomaly,'2026-12-07')");
  assert.deepEqual([...new Set(issues.map(issue=>issue.kind))].sort(),
    ['balance','claim-income','negative','opening','refund-claim','refund-duplicate','refund-special']);
  assert.deepEqual(json(android,"mobileLedgerReview('2026-12',data,'2026-12-01')"),[]);
  assert.deepEqual(json(android,'data'),baseline);

  const sync=setup();
  sync.state.cloud={format:5,revision:'desktop-insights',data:JSON.stringify(ledger)};
  assert.equal((await sync.sync()).status,'conflict');
  const downloaded=await sync.sync(sync.raw,'cloud','desktop-insights');
  sync.a.ctx.download=JSON.parse(downloaded.data);
  assert.deepEqual(json(sync.a,'data=validateLedger(download)'),ledger);
  assert.deepEqual(json(sync.a,"mobileMonthProgress('2026-12',data,'2026-12-18')"),progress);
  assert.equal(sync.a.run("mobileSavingsChange('2026-12-04','day').change"),32000);
  assert.equal(sync.state.writes.length,0);
  sync.state.baseline={revision:downloaded.revision,hash:sync.hash(downloaded.data)};
  const phoneEdit={...ledger,dailyBalances:[...ledger.dailyBalances,daily('2026-12-05',2600,2050)]};
  assert.equal((await sync.sync(JSON.stringify(phoneEdit))).status,'ok');
  assert.equal(sync.state.writes.length,1);
  const returned=JSON.parse(sync.state.writes[0].data);
  assert.deepEqual(returned,phoneEdit);
  desktop.ctx.returned=returned;
  assert.deepEqual(json(desktop,'data=validateLedger(returned)'),returned);
  android.ctx.returned=returned;android.run('data=validateLedger(returned)');
  assert.equal(android.run("mobileMonthProgress('2026-12',data,'2026-12-18').latest.actual"),19000);
  assert.equal(android.run("mobileMonthProgress('2026-12',data,'2026-12-18').latest.actual"),
    desktop.run("spendingForecast('2026-12',dailySpendingSeries('2026-12-05',5)).spent"));
  return ledger;
}

verifyModels().then(verified=>{
 console.log('PASS Windows v3.2.15 parity, seven read-only audit rules, gaps and forecast, and per-account attribution sum after format-5 sync');
 return test(async function insights({p,go,snap,width}){
  const draft=structuredClone(verified);draft.dailyBalances.pop();
  assert(await p.evaluate(payload=>commitFinance(payload),draft));
  if(width===320)await p.evaluate(()=>{document.documentElement.style.fontSize='135%'});
  const stored=()=>p.evaluate(()=>localStorage.getItem(KEY));
  const before=await stored();
  await p.click('.lead .primary');
  await p.fill('#dailyBalanceDate','2026-12-04');
  assert.match(await p.innerText('#dailySpendingEstimate'),/填写后/);
  for(const [key,value] of [['wechat1','500'],['wechat2','40'],['alipay','50'],['bank','2060']]){
    await p.fill('[data-balance-channel='+key+']',value);
  }
  assert.match(await p.innerText('#dailySpendingEstimate'),/40\.00/);
  await p.fill('[data-balance-channel=bank]','2160');
  assert.match(await p.innerText('#dailySpendingEstimate'),/-60\.00.*核对/);
  await p.fill('[data-balance-channel=bank]','2060');
  assert.equal(await stored(),before);
  await snap('spending-estimate');
  await p.click('#modalSubmit');
  assert.equal(await p.evaluate(()=>mobileDailySpendingSeries('2026-12-04',1)[0].spent),4000);
  const after=await stored();
  await p.locator('#nav [data-go="tab:1"]').click();
  await go('analysis:progress');
  await go('progress-point:2026-12-03');
  assert.match(await p.locator('main').innerText(),/该日累计[\s\S]*100\.00/);
  assert.equal(await p.locator('[data-go="progress-point:2026-12-02"]').count(),0);
  assert.equal(await p.locator('.insight-projection path').count(),1);
  await snap('cumulative-progress');
  await go('data-check');
  assert.match(await p.locator('main').innerText(),/缺少每日余额实录/);
  await p.fill('#period','2026-11');
  assert.equal(await stored(),after);
  await snap('data-check');
  await go('back');
  assert(await p.locator('[data-go="analysis:progress"]').getAttribute('aria-pressed')==='true');
  await p.locator('#nav [data-go="tab:2"]').click();
  await go('data-check');
  assert.equal(await p.locator('main h2').innerText(),'数据检查');
  await go('back');
  await go('tab:0');
  await go('view:1');
  await go('savings-point:2026-12-04');
  assert.match(await p.locator('.hero strong').innerText(),/320\.00/);
  assert.match(await p.locator('main').innerText(),/关联日常消费卡余额/);
  await p.getByText('查看全部关联流水',{exact:true}).click();
  assert.doesNotMatch(await p.locator('main').innerText(),/已撤销样例/);
  assert(await p.locator('.savings-attribution .row b').evaluateAll(nodes=>
    nodes.every(node=>getComputedStyle(node).whiteSpace==='nowrap')));
  await snap('savings-attribution');
  await go('back');
  await go('savings-mode:month');
  await p.selectOption('select[data-chart-date="savings-point"]','2026-12-18');
  assert.equal(await p.locator('main h2').innerText(),'净存款变化');
  assert.equal(await stored(),after);
  console.log(`PASS ${width}px draft estimate, touch chart and date picker, both audit entries, daily and monthly attribution`);
 },[320,393]);
}).catch(error=>{console.error(error);process.exitCode=1});
