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
      await tab.getByRole('button', { name: '保存余额', exact: true }).click();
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
    await point.tap();
    assert.match(await chart.locator('.annual-trend-tooltip').innerText(), /510/);
    const tip = chart.locator('.annual-trend-tooltip');
    await tip.waitFor({ state: 'hidden', timeout: 2500 });
    await point.dispatchEvent('pointermove', { pointerType: 'touch', buttons: 1 });
    await tip.waitFor({ state: 'visible' });
    await point.dispatchEvent('pointercancel', { pointerType: 'touch' });
    assert.equal(await tip.isVisible(), false);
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
  } finally {
    await browser.close();
  }
}

verifyDailyBalance().catch(error => { console.error(error); process.exitCode = 1; });
