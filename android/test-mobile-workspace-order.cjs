const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyWorkspaceOrder() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const width of [320, 393]) {
      const tab = await browser.newPage({ viewport: { width, height: 850 }, isMobile: true, hasTouch: true });
      const errors = [];
      tab.on('pageerror', error => errors.push(error.message));
      await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
      const bar = await tab.locator('aside:has(#nav)').boundingBox();
      assert(bar.x >= 20 && bar.x + bar.width <= width - 20, 'Floating navigation must leave room at both edges');
      assert(bar.width <= 324 && bar.height <= 64, 'Floating navigation should stay compact');
      const destinations = await tab.locator('#nav > button').all();
      assert.equal(destinations.length, 4);
      for (const destination of destinations) {
        const box = await destination.boundingBox();
        assert(box.width >= 48 && box.height >= 48, 'Navigation targets must stay easy to tap');
        assert(box.x >= bar.x && box.x + box.width <= bar.x + bar.width, 'A navigation target extends beyond the bar');
      }
      const above = async (first, second) => {
        const [upper, lower] = await Promise.all([tab.locator(first).boundingBox(), tab.locator(second).boundingBox()]);
        assert(upper && lower && upper.y + upper.height <= lower.y + 1, first + ' should appear above ' + second);
      };

      await tab.evaluate(() => {
        const today = localDay();
        data.incomes = [
          { id: 'income-a', name: '测试固定收入 A', amount: 2100, day: 9 },
          { id: 'income-b', name: '测试固定收入 B', amount: 800, day: 15 },
        ];
        data.debts = [
          { id: 'debt-a', name: '测试还款 A', amount: 200, date: today, paid: false },
          { id: 'debt-b', name: '测试还款 B', amount: 350, date: today, paid: false },
        ];
        data.deposits = [{ id: 'deposit-a', name: '测试储蓄', amount: 5000, balanceStartDate: today }];
        render();
      });
      await above('.overview-cards', '.overview-right');
      const netSavings = tab.locator('.net-savings-card');
      const overviewSavingsHeight = (await netSavings.boundingBox()).height;
      assert.equal(await netSavings.locator('.metric-caption').count(), 0);
      assert.equal(await tab.locator("#nav [aria-current='page']").innerText(), '总览');
      await above('.overview-right', '.overview-panel');
      assert.equal(await tab.locator('.overview-right .todo-item:visible').count(), 3);
      const disclosure = tab.locator('.mobile-overview-more');
      await disclosure.locator('summary').tap();
      assert(await disclosure.locator('.todo-item').first().isVisible());

      await tab.getByRole('button', { name: '收入', exact: true }).tap();
      assert.equal(await tab.locator("#nav [aria-current='page']").innerText(), '收入');
      const plans = tab.locator('.income-plan-list');
      await above('.income-integrated-summary', '.income-record-toolbar');
      await above('.income-record-toolbar', '.income-plan-list');
      const trend = tab.locator('.income-integrated-trend');
      assert(await trend.locator('.annual-trend').isVisible());
      await above('.income-plan-list', '.income-integrated-trend');
      const register = tab.getByRole('button', { name: /登记收入/ });
      assert.equal(await register.count(), 1);
      await register.tap();
      await tab.getByRole('dialog').filter({ hasText: /到账项目/ }).waitFor();
      await tab.evaluate(() => modal.close());
      assert.equal(await plans.locator('.income-plan').count(), 2);

      await tab.getByRole('button', { name: '支出', exact: true }).tap();
      assert.equal(await tab.locator("#nav [aria-current='page']").innerText(), '支出');
      await above('.compact-daily-panel', '.spending-analysis-panel');
      await tab.getByRole('button', { name: /每日余额/ }).tap();
      assert(await tab.locator('#dailyBalanceDate').isVisible());
      await tab.evaluate(() => modal.close());

      await tab.getByRole('button', { name: '存款', exact: true }).tap();
      assert.equal(await tab.locator("#nav [aria-current='page']").innerText(), '存款');
      await above('.deposit-chart', '.deposit-accounts');
      assert.equal((await netSavings.boundingBox()).height, overviewSavingsHeight);
      assert.equal(await netSavings.locator('.metric-caption').count(), 0);
      await netSavings.getByRole('button', { name: '查看存款合计统计规则' }).tap();
      const savingsHelp = tab.locator('#mobileInfoDialog');
      assert.match(await savingsHelp.innerText(), /扣除尚未使用的还款预留/);
      await savingsHelp.getByRole('button', { name: '知道了' }).tap();
      await tab.getByRole('button', { name: '账户互转', exact: true }).first().tap();
      assert(await tab.locator('#modal').isVisible());
      await tab.evaluate(() => modal.close());

      await tab.getByRole('button', { name: '总览', exact: true }).tap();
      await tab.evaluate(() => {
        month.value = '2099-01';
        data.incomes = [];
        render();
      });
      assert(await tab.locator('.todo-empty').isVisible());
      await above('.overview-panel', '.overview-right');
      assert.deepEqual(errors, []);
      await tab.close();
      console.log('PASS task-first layouts, navigation, and primary controls at ' + width + ' px');
    }
  } finally {
    await browser.close();
  }
}

verifyWorkspaceOrder().catch(error => { console.error(error); process.exitCode = 1; });
