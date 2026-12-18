const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyDailyBalance() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    const tab = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    const url = pathToFileURL(path.join(__dirname, 'android/www/index.html')).href;
    await tab.goto(url);
    const today = await tab.evaluate(() => localDay());
    const yesterday = await tab.evaluate(() => shiftDay(localDay(), -1));
    const legacy = await tab.evaluate(() => shiftDay(localDay(), -2));
    await tab.evaluate(date => commitFinance({ ...data, dailyBalances: [{ date, amountCents: 49000 }] }), legacy);
    const date = tab.locator('#dailyBalanceDate');
    const channel = key => tab.locator(`[data-balance-channel="${key}"]`);
    const carry = key => tab.locator(`[data-balance-carry="${key}"]`);
    const total = tab.locator('#dailyBalanceTotal');
    const save = async () => {
      await tab.getByRole('button', { name: '保存每日余额', exact: true }).click();
      await tab.locator('#modal').waitFor({ state: 'hidden' });
    };
    await tab.locator('#content').getByText('今日余额待录').waitFor();
    await tab.evaluate(() => openDailyBalanceLog());
    assert.equal(await date.inputValue(), today);
    assert(await carry('wechat1').isDisabled());
    await date.fill(legacy);
    assert.equal(await tab.locator('#dailyBalanceAmount').inputValue(), '490');
    await save();
    await tab.evaluate(() => openDailyBalanceLog());
    await date.fill(yesterday);
    assert(await carry('wechat1').isDisabled());
    await channel('wechat1').fill('100.01');
    await channel('wechat2').fill('0');
    await channel('alipay').fill('199.99');
    await channel('bank').fill('200');
    assert.equal(await total.textContent(), '¥ 500.00');
    await save();
    await tab.evaluate(() => openDailyBalanceLog());
    await channel('wechat1').fill('110.01');
    for (const [key, expected] of [['bank', '200.00'], ['wechat2', '0.00'], ['alipay', '199.99']]) {
      await carry(key).click();
      assert.equal(await channel(key).inputValue(), expected);
      assert.equal(await channel('wechat1').inputValue(), '110.01');
    }
    assert.equal(await total.textContent(), '¥ 510.00');
    await save();
    assert.equal(await tab.locator('#content').getByText('今日余额待录').count(), 0);
    await tab.reload();
    assert.deepEqual(await tab.evaluate(() => data.dailyBalances), [
      { date: legacy, amountCents: 49000 },
      { date: yesterday, amountCents: 50000, channelCents: { wechat1: 10001, wechat2: 0, alipay: 19999, bank: 20000 } },
      { date: today, amountCents: 51000, channelCents: { wechat1: 11001, wechat2: 0, alipay: 19999, bank: 20000 } },
    ]);
    await tab.evaluate(day => openDailyBalanceLog(day), today);
    assert.equal(await channel('wechat1').inputValue(), '110.01');
    await carry('wechat1').click();
    assert.equal(await total.textContent(), '¥ 500.00');
    await date.fill(legacy);
    await tab.getByRole('button', { name: '改为分渠道录入' }).click();
    assert.equal(await channel('wechat1').inputValue(), '');
    assert.match(await tab.locator('#dailyBalanceEditor').innerText(), /490\.00/);
    await tab.evaluate(() => modal.close());
    assert.equal(await tab.evaluate(() => (data.consumptionMonths || []).length), 0);
    await tab.evaluate(() => { page = 2; render(); });
    await tab.getByRole('button', { name: '余额走势', exact: true }).tap();
    assert.equal(await tab.getByRole('button', { name: '近 7 天', exact: true }).getAttribute('aria-pressed'), 'true');
    const chart = tab.locator('.analysis-balance-content');
    const point = chart.locator('.annual-trend-hit').last();
    await point.dispatchEvent('pointerdown', { pointerType: 'touch', buttons: 1 });
    await point.dispatchEvent('pointerup', { pointerType: 'touch' });
    assert.match(await chart.locator('.annual-trend-tooltip').innerText(), /510/);
    const tip = chart.locator('.annual-trend-tooltip');
    await tip.waitFor({ state: 'hidden', timeout: 2500 });
    await point.dispatchEvent('pointermove', { pointerType: 'touch', buttons: 1 });
    await tip.waitFor({ state: 'visible' });
    await point.dispatchEvent('pointercancel', { pointerType: 'touch' });
    assert.equal(await tip.isVisible(), false);
    await point.tap();
    assert.equal(await tab.locator('#dailyBalanceDate').inputValue(), today);
    await tab.evaluate(()=>modal.close());
    await tab.getByRole('button', { name: '近 30 天', exact: true }).tap();
    assert.equal(await tab.getByRole('button', { name: '近 30 天', exact: true }).getAttribute('aria-pressed'), 'true');

    await tab.evaluate(() => openConsumptionEditor('mid', false, 'daily'));
    await tab.locator('#consumeDate').fill(today);
    await tab.locator('#dailyBalanceCarry button').click();
    assert.equal(await tab.locator('#consume-total').inputValue(), '510');
    await tab.locator('#consumeDate').fill(legacy);
    assert.equal(await tab.locator('#consume-total').inputValue(), '');
    assert.equal(await tab.evaluate(() => (data.consumptionMonths || []).length), 0);
    console.log('PASS daily balance entry, correction, reload, touch chart and checkpoint carry');
    await verifyCheckpointSeparation(browser, url);
    await verifyMonthlyEstimate(browser, url);
  } finally {
    await browser.close();
  }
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
  await tab.getByText('今日余额待录', { exact: true }).click();
  for (const [key, amount] of [['wechat1', '100'], ['wechat2', '0'], ['alipay', '200'], ['bank', '300']]) {
    await tab.locator(`[data-balance-channel="${key}"]`).fill(amount);
  }
  await tab.getByRole('button', { name: '保存每日余额', exact: true }).click();
  await tab.locator('#nav').getByRole('button', { name: '支出', exact: true }).click();
  const dailyOnly = { ...before, daily: 60000 };
  assert.deepEqual(await read(), dailyOnly);
  const monthlySpent = tab.locator('.compact-consumption-cards .card').filter({ hasText: '本月实际支出' });
  assert.match(await monthlySpent.innerText(), /600\.00.*截至 12-07 · 余额估算/s);
  await tab.getByRole('button', { name: /月中盘点.*余额待录/ }).click();
  await tab.locator('#dailyBalanceCarry button').click();
  assert.deepEqual(await read(), dailyOnly);

  const respond = async (button, expected, accept) => {
    await Promise.all([
      tab.waitForEvent('dialog').then(async dialog => {
        assert.equal(dialog.type(), 'confirm');
        assert.match(dialog.message(), expected);
        if (accept) await dialog.accept();
        else await dialog.dismiss();
      }),
      button.click(),
    ]);
  };
  const save = tab.getByRole('button', { name: '保存月中盘点', exact: true });
  await respond(save, /2026-12-07.*月中盘点/, false);
  assert.deepEqual(await read(), dailyOnly);
  await respond(save, /2026-12-07.*月中盘点/, true);
  assert.deepEqual(await read(), { ...dailyOnly, mid: '2026-12-07', spent: 60000 });
  assert.match(await monthlySpent.innerText(), /600\.00/);
  assert.doesNotMatch(await monthlySpent.innerText(), /余额估算/);

  await tab.getByRole('button', { name: /月中盘点.*余额已录/ }).click();
  const revoke = tab.getByRole('button', { name: '撤销月中盘点余额', exact: true });
  await respond(revoke, /撤销 2026-12-07.*每日余额、分类花费和月末盘点会保留/, true);
  await tab.reload();
  assert.deepEqual(await read(), dailyOnly);

  const end = { date: '2026-12-31', balances: { wechat: null, alipay: null, bank: null, total: 400 }, outgoing: 50, sinceMid: true };
  await tab.evaluate(end => {
    const next = structuredClone(data);
    const record = next.consumptionMonths[0];
    record.mid = { date: '2026-12-07', balances: { ...end.balances, total: 600 }, outgoing: 0 };
    record.end = end;
    commitFinance(next);
  }, end);
  await tab.locator('#nav').getByRole('button', { name: '支出', exact: true }).click();
  await tab.getByRole('button', { name: /月中盘点.*余额已录/ }).click();
  await respond(revoke, /撤销 2026-12-07/, true);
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
  const dashboard = tab.locator('.overview-consumption-card');
  assert.match(await dashboard.innerText(), /500\.00.*截至 12-07/s);
  assert.doesNotMatch(await dashboard.innerText(), /余额估算/);
  await tab.getByText('今日余额待录', { exact: true }).click();
  for (const [key, amount] of [['wechat1', '200'], ['wechat2', '0'], ['alipay', '400'], ['bank', '300']]) {
    await tab.locator(`[data-balance-channel="${key}"]`).fill(amount);
  }
  await tab.getByRole('button', { name: '保存每日余额', exact: true }).click();
  assert.match(await dashboard.innerText(), /800\.00.*截至 12-08\s+余额估算/s);
  assert(await dashboard.evaluate(card => card.scrollWidth <= card.clientWidth + 1));
  await tab.locator('#nav').getByRole('button', { name: '支出', exact: true }).click();
  const monthlySpent = tab.locator('.compact-consumption-cards .card').filter({ hasText: '本月实际支出' });
  assert.match(await monthlySpent.innerText(), /800\.00.*截至 12-08 · 余额估算/s);
  assert.deepEqual(await tab.evaluate(() => {
    const formal = consumptionYearStats('2026').rows.at(-1);
    return [formal.latest.spent, formal.latest.date, formal.full, formal.record.end];
  }), [50000, '2026-12-07', null, undefined]);

  await tab.evaluate(() => {
    const next = structuredClone(data);
    next.consumptionMonths = next.consumptionMonths.filter(row => row.month !== '2026-11');
    commitFinance(next);
  });
  assert.match(await monthlySpent.innerText(), /—.*待录月初余额/s);
  await tab.evaluate(() => {
    const next = structuredClone(data);
    const balances = total => ({ wechat: null, alipay: null, bank: null, total });
    const record = next.consumptionMonths[0];
    record.opening = balances(1200);
    record.end = { date: '2026-12-31', balances: balances(1000), outgoing: 0, sinceMid: false };
    next.dailyBalances.push({ date: '2026-12-31', amountCents: 90000 });
    commitFinance(next);
  });
  assert.match(await monthlySpent.innerText(), /1,450\.00.*整月已结算/s);
  assert.doesNotMatch(await monthlySpent.innerText(), /余额估算/);
  console.log('PASS both monthly cards, funding cutoff, formal priority, missing opening, and settled totals');
  await tab.close();
}

verifyDailyBalance().catch(error => { console.error(error); process.exitCode = 1; });
