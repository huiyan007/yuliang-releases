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
      settings.innerHTML = `
        <label class="balance-reminder-row balance-reminder-toggle">
          <span class="balance-reminder-title" id="balanceReminderTitle" role="heading" aria-level="3">每日余额提醒</span>
          <span class="balance-reminder-control">
            <input type="checkbox" id="balanceReminderEnabled" role="switch" aria-labelledby="balanceReminderTitle" aria-describedby="balanceReminderHelp">
            <span class="balance-reminder-track" aria-hidden="true"></span>
          </span>
        </label>
        <p class="muted" id="balanceReminderHelp">当天已录入余额或完成正式盘点时跳过。提醒可能受系统省电影响。</p>
        <label class="balance-reminder-row balance-reminder-time">
          <span>提醒时间</span>
          <input type="time" id="balanceReminderTime" required>
        </label>
        <p class="muted" id="balanceReminderStatus" role="status" hidden></p>
        <button type="button" id="balanceReminderPermission" hidden>打开通知设置</button>`;
      settings.hidden = false;
      const enabled = settings.querySelector('#balanceReminderEnabled');
      const time = settings.querySelector('#balanceReminderTime');
      settings.querySelector('#balanceReminderPermission').onclick = () => bridge.openNotificationSettings?.();
      enabled.onchange = () => bridge.configure(enabled.checked, time.value);
      time.onchange = () => {
        if (time.validity.valid) bridge.configure(enabled.checked, time.value);
      };
    }
    settings.querySelector('#balanceReminderEnabled').checked = status.enabled;
    settings.querySelector('#balanceReminderTime').value = status.time;
    const permission = settings.querySelector('#balanceReminderStatus');
    permission.hidden = !status.enabled || status.allowed;
    permission.textContent = permission.hidden ? '' : '通知已被系统关闭，开启系统通知后才能收到提醒。';
    settings.querySelector('#balanceReminderPermission').hidden = permission.hidden || !bridge.openNotificationSettings;
  };

  window.openBalanceReminderDate = date => {
    if (!validDate(date) || date > localDay()) return;
    if (modal.open) {
      if (!modal.dispatchEvent(new Event('cancel',{cancelable:true}))) return;
      modal.close();
    }
    openDailyBalanceLog(localDay());
  };
  window.refreshBalanceReminder();
})();
