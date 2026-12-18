const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyMobileOverflow() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const [width, zoom] of [[288, 1], [320, 1], [360, 1], [393, 1], [393, 1.35]]) {
      const tab = await browser.newPage({ viewport: { width, height: 800 }, isMobile: true, timezoneId: 'Asia/Shanghai' });
      await tab.clock.setFixedTime(new Date('2026-12-09T09:00:00+08:00'));
      await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
      if (zoom !== 1) await tab.addStyleTag({ content: `html { zoom: ${zoom}; }` });
      await tab.evaluate(() => {
        data.incomes = [{ id: 'salary', name: '工资', amount: 4100, day: 10 }];
        data.distributionMemos = [{ kind: 'source', target: 'salary', month: '2026-12', note: '', items: [
          { name: '还款账户', amount: 300000 }, { name: '支付宝荷包', amount: 50000 },
        ] }];
        data.consumptionMonths = [{ month: '2026-12', opening: { wechat: null, alipay: null, bank: null, total: 4000 } }];
        data.dailyBalances = [{ date: '2026-12-08', amountCents: 324110 }];
        data.reimbursements = [{ id: 'claim', name: '报销测试', date: '2026-12-02', amount: 30000,
          category: 'food', channel: 'wechat', included: false, payments: [
            { date: '2026-12-07', amount: 10000, channel: 'wechat' },
            { date: '2026-12-08', amount: 5000, channel: 'self' },
          ] }];
        data.specialExpenses = [{ event: '特殊支出测试', date: '2026-12-06', amount: 8000, category: 'food', note: '' }];
        data.debts = [{ id: 'bill', name: '近期入账前的待付款'.repeat(4), amount: 3281.04, date: '2026-12-09', paid: false }];
        render();
      });
      assert.deepEqual(await tab.locator('.overview-cards .metric-second-line .overview-money-token').allTextContents(), ['¥ 4,100.00', '¥ 3,281.04']);
      assert.deepEqual(await tab.locator('.overview-consumption-status span').allTextContents(), ['截至 12-08', '余额估算']);
      assert.deepEqual(await tab.locator('.todo-purpose .overview-money-token').allTextContents(), ['¥ 3,000.00', '¥ 500.00']);
      assert.match(await tab.locator('.repayment-preparation-link').innerText(), /暂无已录待还/);
      assert.equal(await tab.locator('.overview-consumption-card > *').count(), 3);
      const trigger = tab.getByRole('button', { name: '查看本月消费计算依据' });
      const verifyCalculation = async title => {
        assert.equal(await trigger.innerText(), title);
        assert.equal(await trigger.locator('svg').count(), 1);
        await trigger.click();
        assert.equal(await tab.locator('#formTitle').innerText(), '本月消费计算');
        const details = await tab.locator('#fields').innerText();
        assert.match(details, /本月实际支出\s*¥ 608\.90/);
        assert.match(details, /本月日常消费\s*¥ 528\.90/);
        await tab.getByRole('button', { name: '关闭', exact: true }).click();
      };
      await verifyCalculation('本月消费');
      await tab.locator('#nav').getByRole('button', { name: '支出', exact: true }).click();
      await verifyCalculation('本月实际支出');
      assert.match(await tab.locator('.compact-consumption-cards').innerText(), /本月日常消费\s*¥ 528\.90/);
      await tab.evaluate(() => {
        const date = localDay();
        const monthKey = date.slice(0, 7);
        const name = '测试超长收入和分配用途'.repeat(6);
        const amount = 99999999.99;
        data.debts = [{ id: 'debt', name, amount, date, paid: false }];
        data.incomes = [{ id: 'source', name, amount, day: 5 }];
        data.incomeReceipts = [{
          id: 'receipt', sourceId: 'source', name, date, amount, received: true,
          allocations: [{ name, amount: 100, kind: 'expense' }],
        }];
        data.distributionMemos = [{
          kind: 'source', target: 'source', month: monthKey, note: name,
          items: [{ name, amount: 9999999999 }],
        }];
        page = 0;
        render();
      });

      const violations = await tab.evaluate(() => {
        const check = (selector, container) => [...document.querySelectorAll(selector)].filter(node => {
          const box = node.getBoundingClientRect();
          const parent = node.closest(container).getBoundingClientRect();
          return box.width && (box.left < parent.left - 1 || box.right > parent.right + 1
            || node.scrollWidth > node.clientWidth + 1);
        }).map(node => node.textContent);
        const overview = check('.todo-copy b, .todo-copy small, .todo-value', '.todo-item')
          .concat(check('.metric-second-line, .metric-ratio b, .overview-consumption-status > span', '.progress-card'));
        for (const element of document.querySelectorAll('.overview-right, .repayment-preparation-link, .todo-item, .spending-calculation-trigger')) {
          if (element.scrollWidth > element.clientWidth + 1) overview.push(element.className);
        }
        for (const token of document.querySelectorAll('.overview-money-token, .overview-consumption-status > span')) {
          const range = document.createRange();
          range.selectNodeContents(token);
          const lines = [...range.getClientRects()].map(rect => Math.round(rect.top));
          if (new Set(lines).size !== 1) overview.push(token.textContent);
        }
        page = 1;
        render();
        return overview.concat(check('.income-integrated-metric, .income-integrated-metric strong', '.income-integrated-metrics'));
      });
      assert.deepEqual(violations, [], width + ' px layout, zoom ' + zoom);
      await tab.close();
      console.log('PASS overview and income layout at ' + width + ' px, zoom ' + zoom);
    }
  } finally {
    await browser.close();
  }
}

verifyMobileOverflow().catch(error => { console.error(error); process.exitCode = 1; });
