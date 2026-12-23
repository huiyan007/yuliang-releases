const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyFunding() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    for (const width of [320, 360, 393]) {
      const tab = await browser.newPage({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
      await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
      await tab.evaluate(() => {
        const date = day => '2026-11-' + day;
        const receipt = (day, name, amount, coveredMonths) => ({
          date: date(day), name, amount, received: true, coveredMonths,
          allocations: [{ kind: 'expense', name: '日常消费', amount }],
        });
        data.consumptionMonths = [{
          month: '2026-11',
          mid: { date: date('15'), balances: { wechat: null, alipay: null, bank: null, total: 12345.67 }, outgoing: 0 },
        }];
        data.incomeReceipts = [
          receipt('10', '其他收入', 850.44),
          receipt('15', '盘点当日收入', 15),
          receipt('20', '测试低保', 1234.56, [
            { month: '2026-09', amountCents: 60000 },
            { month: '2026-10', amountCents: 63456 },
          ]),
        ];
        month.value = '2026-11';
        page = 2;
        render();
      });


      const result=await tab.evaluate(()=>{
        const stats=consumptionMonthStats('2026-11',data,'daily'),rows=compactFundingEntries(stats);
        return [rows.map(x=>[x.date,compactFundingSource(x)]),stats.flow.income,compactFundingTimeline(stats),monthlyCountedIncome('2026-11')];
      });
      assert.deepEqual(result[0],[['2026-11-20','测试低保2609 / 2610'],['2026-11-15','盘点当日收入'],['2026-11-10','其他收入']]);
      assert.equal(result[1],210000);assert.match(result[2],/月中盘点当日 · 顺序未确认/);assert.equal(result[3],86544);
      assert.equal(await tab.locator('[data-compact-action]').count(),0);
      await tab.close();
    }
    console.log('PASS funding by date, attribution and checkpoint tie');
  }finally{await browser.close()}
}
verifyFunding();