const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyMobileOverflow() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const width of [320, 360, 393]) {
      const tab = await browser.newPage({ viewport: { width, height: 800 }, isMobile: true });
      await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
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
        const overview = check('.todo-copy b, .todo-copy small', '.todo-item')
          .concat(check('.metric-second-line, .metric-ratio b', '.progress-card'));
        page = 1;
        render();
        return overview.concat(check('.income-integrated-metric, .income-integrated-metric strong', '.income-integrated-metrics'));
      });
      assert.deepEqual(violations, [], width + ' px layout');
      await tab.close();
      console.log('PASS overview and income layout at ' + width + ' px');
    }
  } finally {
    await browser.close();
  }
}

verifyMobileOverflow().catch(error => { console.error(error); process.exitCode = 1; });
