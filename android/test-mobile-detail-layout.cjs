const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function checkContained(locator) {
  assert(await locator.evaluate(root => {
    const bounds = root.getBoundingClientRect();
    return root.scrollWidth <= root.clientWidth + 1 &&
      [...root.querySelectorAll('td, dd, strong, button')].filter(el => el.getClientRects().length).every(el => {
        const child = el.getBoundingClientRect();
        return child.left >= bounds.left - 1 && child.right <= bounds.right + 1 &&
          el.scrollWidth <= el.clientWidth + 1;
      });
  }), 'Detail content must stay within the available width');
}

async function verifyDetails() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const width of [320, 393]) {
      const tab = await browser.newPage({ viewport: { width, height: 830 }, isMobile: true, hasTouch: true });
      const errors = [];
      tab.on('pageerror', error => errors.push(error.message));
      await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
      await tab.evaluate(() => {
        const m = '2026-11';
        month.value = m;
        data.incomes = [{ id: 'project', name: '工资、绩效奖金与跨月专项收入', amount: 12345678.90, day: 17 }];
        data.incomeReceipts = [{
          id: 'funding', name: '年度绩效与跨月专项拨入记录', date: m + '-15', amount: 2100, received: true,
          note: '多笔到账合并记录，保留原始收款说明以便核对',
          allocations: [{ id: 'daily', kind: 'expense', name: '日常消费', amount: 2100 }],
        }];
        data.consumptionMonths = [{
          month: m,
          opening: { wechat: null, alipay: null, bank: null, total: 1500000 },
          mid: { date: m + '-15', balances: { wechat: 90000, alipay: 1245000, bank: 150000 }, outgoing: 0 },
        }];
        render();
      });
      await tab.getByRole('button', { name: '资金明细', exact: true }).tap();
      const timeline = tab.locator('.timeline-compact');
      await tab.getByLabel('资金时间线排序').selectOption('amount-desc');
      const first = timeline.locator('tbody tr').first();
      assert.match(await first.innerText(), /12,345,678\.90/);
      const labels = await first.locator('td').evaluateAll(cells => cells.slice(2).map(cell => {
        const styles = getComputedStyle(cell, '::before');
        return [cell.dataset.label, styles.display];
      }));
      assert.deepEqual(labels, [['变动', 'block'], ['计划余额', 'block']]);
      await checkContained(timeline);

      await tab.locator('#nav').getByRole('button', { name: '支出', exact: true }).tap();
      await tab.getByRole('button', { name: '余额明细', exact: true }).tap();
      const detail = tab.locator('[data-compact-view="daily"]');
      const checkpoints = detail.locator('.mobile-balance-checkpoint');
      assert.equal(await checkpoints.count(), 3);
      assert.match(await checkpoints.nth(1).innerText(), /1,485,000\.00/);
      assert.match(await checkpoints.nth(1).innerText(), /支付宝/);
      assert.match(await detail.locator('.compact-funding-timeline').innerText(), /保留原始收款说明/);
      await checkContained(detail);
      await detail.getByRole('button', { name: '月中盘点', exact: true }).tap();
      assert(await tab.locator('#consumeDate').isVisible());
      assert.deepEqual(errors, []);
      await tab.close();
      console.log('PASS finance and balance detail layouts at ' + width + ' px');
    }
  } finally {
    await browser.close();
  }
}

verifyDetails().catch(error => { console.error(error); process.exitCode = 1; });
