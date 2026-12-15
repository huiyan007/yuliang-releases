const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const url = pathToFileURL(path.join(__dirname, 'android/www/index.html')).href;
const date = iso => new Date(iso + '+08:00');

async function verifyRepayment(browser, width) {
  const page = await browser.newPage({
    viewport: { width, height: 820 }, isMobile: true, hasTouch: true,
    timezoneId: 'Asia/Shanghai', acceptDownloads: true,
  });
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({ time: date('2026-12-15T09:00:00') });
    await page.goto(url);
    assert(await page.evaluate(() => {
      const bill = (id, name, date, amount, paid = false) => ({ id, name, date, amount, paid });
      return commitFinance({
        ...data,
        deposits: [{ id: 'A', name: '还款卡 A', cardLast4: '1234', amount: 2804.63,
          balanceStartDate: '2026-11-01', repaymentOnly: true }],
        depositEntries: [{ id: 'in', accountId: 'A', kind: 'manual', direction: 1, amount: 200,
          date: '2026-12-03', purpose: '实际存入', voided: false }],
        incomeReceipts: [{ id: 'income', name: '到账', amount: 1000, date: '2026-12-04', received: true,
          allocations: [{ id: 'reserved', name: '还款预留', kind: 'repayment', amount: 1000, holdingAccountId: 'A' }] }],
        debts: [
          bill('jan', '一月账单', '2027-01-11', 3500),
          bill('dec', '本月待扣', '2026-12-19', 150),
          bill('late', '逾期待扣', '2026-11-29', 50),
          bill('paid', '已还账单', '2027-01-12', 1200, true),
          bill('feb', '二月账单', '2027-02-08', 720),
        ],
      });
    }));
    const banner = page.locator('.repayment-preparation-link');
    const totals = () => banner.locator('.repayment-preparation-totals strong').allTextContents();
    const panel = page.locator('.repayment-preparation-detail');
    const modal = page.locator('#modal');
    const close = () => modal.getByRole('button', { name: '关闭', exact: true }).click();
    const readState = () => page.evaluate(() => ({
      amounts: [...savingsSnapshot().values()].map(account => account.balance),
      debts: data.debts.map(({ plannedPaymentAccountId, ...actual }) => actual),
      entries: data.depositEntries,
    }));
    const assertWidth = async root => {
      const overflow = await root.evaluate(node => [node, ...node.querySelectorAll('dd, select, section, strong')]
        .filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.textContent));
      assert.deepEqual(overflow, []);
    };

    assert.match(await banner.innerText(), /1 月还款准备/);
    assert.deepEqual(await totals(), ['¥ 3,500.00', '¥ 2,804.63', '¥ 695.37']);
    await assertWidth(banner);
    await page.evaluate(() => { month.value = '2026-08'; render(); });
    assert.match(await banner.innerText(), /1 月还款准备/);
    assert(await page.evaluate(() => {
      const extra = structuredClone(data);
      const receipt = extra.incomeReceipts[0];
      receipt.allocations = [{ id: 'actual', name: '实际存入', kind: 'saving', accountId: 'A', amount: 1000 }];
      rebuildReceiptEntries(extra, receipt);
      return nextMonthRepaymentPlan(extra).covered === 350000;
    }));
    await banner.tap();
    assert.deepEqual(await panel.locator('.repayment-preparation-account dd').allTextContents(),
      ['¥ 3,004.63', '¥ 200.00', '¥ 3,500.00', '¥ 695.37']);
    assert.deepEqual(await panel.locator('.repayment-preparation-bill h4').allTextContents(),
      ['逾期待扣', '本月待扣', '一月账单']);
    await assertWidth(panel);
    await close();

    assert(await page.evaluate(() => {
      const next = structuredClone(data);
      next.deposits.push(
        { id: 'B', name: '余额充足的还款专用账户'.repeat(3), amount: 10000, repaymentOnly: true },
        { id: 'C', name: '待补录还款卡', amount: null, repaymentOnly: true },
      );
      for (const bill of next.debts.filter(bill => bill.date < '2027-01-01')) bill.plannedPaymentAccountId = 'A';
      return commitFinance(next);
    }));
    const before = await readState();
    assert.match(await banner.innerText(), /待核对账户或余额/);
    await banner.tap();
    const account = panel.getByLabel('一月账单的计划扣款账户');
    assert(await account.isEnabled());
    await assertWidth(panel);
    await account.selectOption('A');
    assert.deepEqual(await totals(), ['¥ 3,500.00', '¥ 2,804.63', '¥ 695.37']);
    await account.selectOption('C');
    assert.match(await banner.innerText(), /待核对账户或余额/);
    assert.match(await panel.innerText(), /待补录余额/);
    await account.selectOption('B');
    assert.deepEqual(await totals(), ['¥ 3,500.00', '¥ 3,500.00', '¥ 0.00']);
    assert.deepEqual(await readState(), before);
    const exported = page.waitForEvent('download');
    await page.evaluate(() => backup());
    const backup = await exported;
    const file = await backup.path();
    const readBackup = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(readBackup.debts.find(bill => bill.id === 'jan').plannedPaymentAccountId, 'B');
    await account.selectOption('');
    assert.match(await banner.innerText(), /待核对账户或余额/);
    assert.equal(await page.evaluate(() => Object.hasOwn(data.debts[0], 'plannedPaymentAccountId')), false);
    assert.deepEqual(await readState(), before);
    await close();
    const confirm = page.waitForEvent('dialog').then(async dialog => {
      assert.match(dialog.message(), /恢复将覆盖当前账本/);
      await dialog.accept();
    });
    await Promise.all([confirm, page.locator('#restore').setInputFiles(file)]);
    assert.deepEqual(await totals(), ['¥ 3,500.00', '¥ 3,500.00', '¥ 0.00']);
    assert.deepEqual(await readState(), before);

    await page.clock.setSystemTime(date('2027-01-01T00:00:00'));
    await page.clock.runFor(60000);
    assert.match(await banner.innerText(), /2 月还款准备/);
    assert.match(await banner.innerText(), /720\.00/);
    await page.clock.setSystemTime(date('2027-02-01T00:00:00'));
    await page.clock.runFor(60000);
    assert.match(await banner.innerText(), /3 月还款准备/);
    assert.match(await banner.innerText(), /暂无已录待还/);
    assert.deepEqual(errors, []);
    console.log('PASS', width, 'px: totals, month rollover, assignment, actual ledger invariance, export and restore');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const width of [320, 360, 393]) await verifyRepayment(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
