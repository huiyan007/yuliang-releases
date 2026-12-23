const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyReminderPermissions() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    const tab = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    await tab.addInitScript(() => {
      const state = window.mockReminder = { enabled: false, allowed: false, time: '23:00', settingsOpened: 0 };
      window.AndroidBalanceReminder = {
        status: () => JSON.stringify(state),
        setRecordedDates: () => true,
        configure(enabled, time) { Object.assign(state, { enabled, time }); refreshBalanceReminder(); },
        openNotificationSettings() { state.settingsOpened++; },
      };
    });
    await tab.goto(pathToFileURL(path.join(__dirname, 'android/www/index.html')).href);
    await tab.click('[data-go="tab:2"]');await tab.click('[data-go="reminder"]');
    const card = tab.locator('#balanceReminderSettings');
    const toggle = card.getByRole('switch', { name: '每日余额提醒' });
    const systemSettings = card.getByRole('button', { name: '打开通知设置' });
    const time = card.getByLabel('提醒时间');
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await systemSettings.isVisible(), false);

    await toggle.tap();
    assert(await toggle.isChecked());
    assert.match(await card.getByRole('status').innerText(), /通知已被系统关闭/);
    await systemSettings.tap();
    assert.equal(await tab.evaluate(() => mockReminder.settingsOpened), 1);

    await tab.evaluate(() => { mockReminder.allowed = true; refreshBalanceReminder(); });
    assert.equal(await systemSettings.isVisible(), false);
    assert(await toggle.isChecked());
    await time.fill('22:30');
    assert.equal(await tab.evaluate(() => mockReminder.time), '22:30');

    await tab.evaluate(() => { mockReminder.allowed = false; refreshBalanceReminder(); });
    assert(await systemSettings.isVisible());
    await toggle.tap();
    assert.equal(await systemSettings.isVisible(), false);
    assert.equal(await toggle.isChecked(), false);
    console.log('PASS simulated denied, allowed, revoked and disabled reminder permission states');
  } finally {
    await browser.close();
  }
}

verifyReminderPermissions().catch(error => { console.error(error); process.exitCode = 1; });
