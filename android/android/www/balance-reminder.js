(() => {
  const bridge = window.AndroidBalanceReminder;
  if (!bridge) return;

  let lastDates;
  window.refreshBalanceReminder = () => {
    if (!storageLoadFailed) {
      const dates = new Set((data.dailyBalances || []).map(entry => entry.date));
      for (const record of data.consumptionMonths || []) {
        for (const checkpoint of [record.mid, record.end]) {
          if (checkpoint && consumptionBalanceTotal(checkpoint.balances, 'daily') !== null) {
            dates.add(checkpoint.date);
          }
        }
      }
      const serialized = JSON.stringify([...dates].sort());
      if (serialized !== lastDates && bridge.setRecordedDates(serialized)) lastDates = serialized;
    }

    const settings = document.getElementById('balanceReminderSettings');
    if (!settings) return;
    const status = JSON.parse(bridge.status());
    if (settings.hidden) {
      settings.innerHTML = '<h3>每日余额提醒</h3><p class="muted">按本机时间提醒录入余额。当天已录入或已完成正式盘点时跳过，实际时间受系统省电影响。</p>' +
        '<label><input type="checkbox" id="balanceReminderEnabled"> 开启提醒</label> ' +
        '<label>提醒时间 <input type="time" id="balanceReminderTime" required></label><p class="muted" id="balanceReminderStatus"></p>';
      settings.hidden = false;
      const enabled = settings.querySelector('#balanceReminderEnabled');
      const time = settings.querySelector('#balanceReminderTime');
      enabled.onchange = () => bridge.configure(enabled.checked, time.value);
      time.onchange = () => {
        if (time.validity.valid) bridge.configure(enabled.checked, time.value);
      };
    }
    settings.querySelector('#balanceReminderEnabled').checked = status.enabled;
    settings.querySelector('#balanceReminderTime').value = status.time;
    settings.querySelector('#balanceReminderStatus').textContent =
      status.enabled && !status.allowed ? '系统通知权限未开启。可在系统设置中允许余量发送通知。' : '';
  };

  window.openBalanceReminderDate = date => {
    if (!validDate(date) || date > localDay()) return;
    if (modal.open) modal.close();
    openDailyBalanceLog(date);
  };
  window.refreshBalanceReminder();
})();
