const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { accountTransferFixture } = require('./test-v299-finance.cjs');

async function verifyDailyBalance() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    const tab = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    const url = pathToFileURL(path.join(__dirname, 'android/www/index.html')).href;
    await tab.goto(url);

    await tab.evaluate(()=>commitFinance({...data,dailyBalances:[{date:shiftDay(localDay(),-2),amountCents:49000}]}));
    await tab.click('.lead .primary');
    const date=tab.locator('#dailyBalanceDate'),inputs=tab.locator('[data-balance-channel]');
    const shift=i=>tab.evaluate(i=>shiftDay(localDay(),i),i);
    assert.equal(await date.inputValue(),await shift(0));assert.equal(await inputs.first().inputValue(),'');
    await date.fill(await shift(-2));assert.equal(await tab.inputValue('#dailyBalanceAmount'),'490.00');
    await tab.click('#dailyBalanceEditor button');assert.equal(await inputs.count(),4);
    tab.once('dialog',d=>d.accept());await date.fill(await shift(-1));
    for(const [i,v] of ['100.01','0','199.99','200'].entries())await inputs.nth(i).fill(v);
    assert.equal(await tab.innerText('#dailyBalanceTotal'),'¥ 500.00');
    await tab.click('#modalSubmit');await tab.click('.lead .primary');
    assert.deepEqual(await inputs.evaluateAll(ns=>ns.map(n=>n.value)),['100.01','0.00','199.99','200.00']);
    await inputs.first().fill('110.011');assert(await tab.isDisabled('#modalSubmit'));
    await inputs.first().fill('110.01');assert.equal(await tab.innerText('#dailyBalanceTotal'),'¥ 510.00');
    await tab.click('#modalSubmit');await tab.click('.lead .primary');
    assert.equal(await inputs.first().inputValue(),'110.01');
    await tab.evaluate(()=>mobileBack());
    assert.deepEqual(await tab.evaluate(()=>data.dailyBalances.map(x=>x.amountCents)),[49000,50000,51000]);
    assert.equal(await tab.evaluate(()=>(data.consumptionMonths||[]).length),0);
    await tab.close();
    await verifyCheckpointSeparation(browser,url);await verifyMonthlyEstimate(browser,url);
    await verifyCardTransfer(browser,url);
  }finally{await browser.close()}
}
async function verifyCardTransfer(browser, url) {
  const tab = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Shanghai' });
  await tab.clock.setFixedTime(new Date('2027-01-02T20:00:00+08:00'));
  await tab.goto(url);
  const keys = await tab.evaluate(() => [...new Set([...Object.keys(expenseCategories), 'transfer'])]);
  const ledger = accountTransferFixture(keys);
  for (const key of ['dailyBalances','transfers','depositEntries','specialExpenses']) {
    ledger[key] = ledger[key].filter(row => row.date <= '2027-01-02');
  }
  assert(await tab.evaluate(payload => {
    for (const transfer of payload.transfers) rebuildTransferEntries(payload, transfer);
    return commitFinance(payload);
  }, ledger));
  const before = await tab.evaluate(() => localStorage.getItem(KEY));
  assert.deepEqual(await tab.locator('.lead .pair b').allTextContents(), ['0.00','0.00']);
  await tab.locator('.lead [data-go="day:2027-01-02"]').click();
  assert.equal(await tab.locator('.hero strong').innerText(), '0.00');
  assert.match(await tab.getByText('转入',{exact:true}).locator('..').innerText(), /2,000\.00/);
  assert.equal(await tab.evaluate(() => localStorage.getItem(KEY)), before);
  await tab.close();
  console.log('PASS three-tab UI shows zero spending after the ¥2,000 transfer and explains the incoming amount');
}
async function verifyCheckpointSeparation(browser, url) {
  const tab = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Shanghai' });
  await tab.clock.setFixedTime(new Date('2026-12-07T23:00:00+08:00'));
  await tab.goto(url);
  await tab.evaluate(() => {
    commitFinance({
      ...data,
      consumptionMonths: [{ month: '2026-12', opening: { wechat: null, alipay: null, bank: null, total: 1200 } }],
      spendingSummaries: [{ month: '2026-12', kind: 'mid', from: '2026-12-01', through: '2026-12-07',
        items: [{ channel: 'wechat', wechatAccount: 'wechat1', source: '餐饮', category: 'food', amount: 80 }] }],
    });
  });
  const read = () => tab.evaluate(() => {
    const stats = consumptionMonthStats('2026-12');
    return {
      daily: dailyBalanceFor('2026-12-07')?.amountCents,
      mid: stats.record.mid?.date,
      spent: stats.latest?.spent,
      categories: spendingSummaryFor('2026-12', 'mid').items,
    };
  });
  const before = await read();
  await tab.getByText('录入今日余额', { exact: true }).click();
  for (const [key, amount] of [['wechat1', '100'], ['wechat2', '0'], ['alipay', '200'], ['bank', '300']]) {
    await tab.locator(`[data-balance-channel="${key}"]`).fill(amount);
  }
  await tab.getByRole('button', { name: '保存余额', exact: true }).click();
  await tab.locator('#nav').getByRole('button', { name: '统计', exact: true }).click();
  const dailyOnly = { ...before, daily: 60000 };
  assert.deepEqual(await read(), dailyOnly);
  const monthlySpent = tab.locator('.hero');
  assert.doesNotMatch(await monthlySpent.innerText(),/估算|盘点|已结算/);
  assert.match(await monthlySpent.innerText(), /600\.00/s);

  await tab.evaluate(()=>{const next=structuredClone(data);next.consumptionMonths[0].mid={date:'2026-12-07',balances:{total:600,wechat:null,alipay:null,bank:null},outgoing:0};commitFinance(next)});
  assert.deepEqual(await read(),{...dailyOnly,mid:'2026-12-07',spent:60000});
  await tab.evaluate(()=>{const next=structuredClone(data);delete next.consumptionMonths[0].mid;commitFinance(next)});
  assert.deepEqual(await read(),dailyOnly);
  const end = { date: '2026-12-31', balances: { wechat: null, alipay: null, bank: null, total: 400 }, outgoing: 50, sinceMid: true };
  await tab.evaluate(end => {
    const next = structuredClone(data);
    const record = next.consumptionMonths[0];
    record.mid = { date: '2026-12-07', balances: { ...end.balances, total: 600 }, outgoing: 0 };
    record.end = end;
    commitFinance(next);
  }, end);

  await tab.evaluate(()=>{const next=structuredClone(data);delete next.consumptionMonths[0].mid;next.consumptionMonths[0].end.sinceMid=false;commitFinance(next)});
  assert.deepEqual(await tab.evaluate(() => consumptionRecord('2026-12', data, 'daily').end), { ...end, sinceMid: false });
  assert.deepEqual(await read(), { ...dailyOnly, spent: 80000 });
  console.log('PASS Dec 7 daily record, checkpoint confirmation, reversal, categories, and month-end settlement');
  await tab.close();
}

async function verifyMonthlyEstimate(browser, url) {
  const tab = await browser.newPage({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Shanghai' });
  await tab.clock.setFixedTime(new Date('2026-12-08T23:00:00+08:00'));
  await tab.goto(url);
  await tab.evaluate(() => {
    const total = amount => ({ wechat: null, alipay: null, bank: null, total: amount });
    const funding = (date, amount) => ({ id: date, date, amount, name: '日常拨入', received: true,
      allocations: [{ id: date, name: '日常消费', kind: 'expense', amount }] });
    commitFinance({
      ...data,
      consumptionMonths: [
        { month: '2026-11', end: { date: '2026-11-30', balances: total(1200), outgoing: 0, sinceMid: false } },
        { month: '2026-12', mid: { date: '2026-12-07', balances: total(700), outgoing: 0 } },
      ],
      dailyBalances: [{ date: '2026-12-07', amountCents: 61000 }],
      incomeReceipts: [funding('2026-12-08', 500), funding('2026-12-09', 750)],
    });
  });
  const dashboard = tab.locator('.lead');
  assert.match(await dashboard.innerText(), /盘点.*500\.00/s);
  assert.doesNotMatch(await dashboard.innerText(), /估算/);
  await tab.getByText('更新今日余额', { exact: true }).click();
  for (const [key, amount] of [['wechat1', '200'], ['wechat2', '0'], ['alipay', '400'], ['bank', '300']]) {
    await tab.locator(`[data-balance-channel="${key}"]`).fill(amount);
  }
  await tab.getByRole('button', { name: '保存余额', exact: true }).click();
  assert.match(await dashboard.innerText(), /800\.00/s);
  assert.doesNotMatch(await dashboard.innerText(),/截至|估算/);
  assert.deepEqual(await tab.evaluate(()=>{const v=monthlySpendingDisplay('2026-12');return [v.interval.date,v.estimated]}),['2026-12-08',true]);
  assert(await dashboard.evaluate(card => card.scrollWidth <= card.clientWidth + 1));
  await tab.locator('#nav').getByRole('button', { name: '统计', exact: true }).click();
  const monthlySpent = tab.locator('.hero');
  assert.match(await monthlySpent.innerText(), /800\.00/s);
  assert.deepEqual(await tab.evaluate(() => {
    const formal = consumptionYearStats('2026').rows.at(-1);
    return [formal.latest.spent, formal.latest.date, formal.full, formal.record.end];
  }), [50000, '2026-12-07', null, undefined]);

  await tab.evaluate(() => {
    const next = structuredClone(data);
    next.consumptionMonths = next.consumptionMonths.filter(row => row.month !== '2026-11');
    commitFinance(next);
  });
  assert.match(await monthlySpent.innerText(), /—.*请在电脑完善月初余额/s);
  await tab.evaluate(() => {
    const next = structuredClone(data);
    const balances = total => ({ wechat: null, alipay: null, bank: null, total });
    const record = next.consumptionMonths[0];
    record.opening = balances(1200);
    record.end = { date: '2026-12-31', balances: balances(1000), outgoing: 0, sinceMid: false };
    next.dailyBalances.push({ date: '2026-12-31', amountCents: 90000 });
    commitFinance(next);
  });
  assert.match(await monthlySpent.innerText(), /已结算.*1,450\.00/s);
  assert.doesNotMatch(await monthlySpent.innerText(), /估算/);
  console.log('PASS both monthly cards, funding cutoff, formal priority, missing opening, and settled totals');
  await tab.close();
}

verifyDailyBalance();
