const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function checkContained(locator) {
  const violations = await locator.evaluate(root => {
    const bounds = root.getBoundingClientRect();
    const children = [...root.querySelectorAll('h3, h4, td, dd, dt, strong, time, button, select')]
      .filter(el => el.getClientRects().length).filter(el => {
        const child = el.getBoundingClientRect();
        return child.left < bounds.left - 1 || child.right > bounds.right + 1 || el.scrollWidth > el.clientWidth + 1;
      }).map(el => el.textContent.trim());
    if (root.scrollWidth > root.clientWidth + 1) children.push('scroll width: ' + root.scrollWidth);
    return children;
  });
  assert.deepEqual(violations, [], 'Detail content must stay within the available width');
}

async function checkAmountLines(locator) {
  const wrapped = await locator.evaluateAll(elements => elements.filter(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size > 1;
  }).map(element => element.textContent));
  assert.deepEqual(wrapped, [], 'Currency symbol, sign, and decimals must stay on the same line');
}

async function verifyDetails() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const [width, textScale] of [[288, 1], [320, 1], [393, 1], [393, 1.35]]) {
      const tab = await browser.newPage({ viewport: { width, height: 830 }, isMobile: true, hasTouch: true });
      const errors = [];
      tab.on('pageerror', error => errors.push(error.message));
      await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
      if (textScale !== 1) await tab.addStyleTag({ content: `html { zoom: ${textScale}; }` });
      await tab.evaluate(() => {
        const m = '2026-11';
        month.value = m;
        data.base = m;
        data.balance = 24615.92;
        data.debts = [{ id: 'debt', name: '白条', amount: 154.79, date: m + '-05', paid: true }];
        data.incomes = [{ id: 'project', name: '工资、绩效奖金与跨月专项收入'.repeat(3), amount: 12345678.90, day: 17 }];
        data.incomeReceipts = [{
          id: 'funding', name: '年度绩效与跨月专项拨入记录', date: m + '-15', amount: 2100, received: true,
          note: '多笔到账合并记录，保留原始收款说明以便核对'.repeat(3),
          allocations: [{ id: 'daily', kind: 'expense', name: '日常消费', amount: 2100 }],
        }];
        data.consumptionMonths = [{
          month: m,
          opening: { wechat: null, alipay: null, bank: null, total: 999999999.99 },
          mid: { date: m + '-15', balances: { wechat: 90000, alipay: 998500000, bank: 150000 }, outgoing: 0 },
        }];
        render();
      });
      await tab.getByRole('button', { name: '资金明细', exact: true }).tap();
      const timeline = tab.locator('.mobile-finance-timeline');
      const budget = timeline.locator('li').filter({ hasText: '预留本月预算' });
      assert.deepEqual(await budget.locator('dd').allTextContents(), ['¥ -2,100.00', '¥ 22,515.92']);
      assert.deepEqual(await budget.locator('dt').allTextContents(), ['变动', '计划余额']);
      assert.equal(await budget.locator('time').getAttribute('datetime'), '2026-11-01');
      await tab.getByLabel('资金时间线排序').selectOption('amount-desc');
      const first = timeline.locator('li').first();
      assert.match(await first.innerText(), /12,345,678\.90/);
      await checkContained(tab.locator('.overview-right'));
      await checkAmountLines(timeline.locator('dd'));

      await tab.locator('#nav').getByRole('button', { name: '支出', exact: true }).tap();
      await tab.getByRole('button', { name: '余额明细', exact: true }).tap();
      const detail = tab.locator('[data-compact-view="daily"]');
      const checkpoints = detail.locator('.mobile-balance-checkpoint');
      assert.equal(await checkpoints.count(), 3);
      assert.match(await checkpoints.nth(1).innerText(), /998,740,000\.00/);
      assert.match(await checkpoints.nth(1).innerText(), /支付宝/);
      assert.match(await detail.locator('.compact-funding-timeline').innerText(), /保留原始收款说明/);
      await checkContained(tab.locator('#fields'));
      await checkAmountLines(detail.locator('dd, .mobile-balance-heading strong, .compact-period-details strong, .mobile-funding-table td:last-child'));
      await detail.getByRole('button', { name: '月中盘点', exact: true }).tap();
      assert(await tab.locator('#consumeDate').isVisible());
      assert.deepEqual(errors, []);
      await tab.close();
      console.log('PASS finance and balance detail layouts at ' + width + ' px, zoom ' + textScale);
    }
  } finally {
    await browser.close();
  }
}

verifyDetails().catch(error => { console.error(error); process.exitCode = 1; });
