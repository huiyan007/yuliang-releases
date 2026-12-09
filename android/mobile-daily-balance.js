const dailyBalanceChannels = [
  ['wechat1', '微信 1'],
  ['wechat2', '微信 2'],
  ['alipay', '支付宝'],
  ['bank', '银行卡'],
];

function validateAndroidDailyBalanceChannels(entry) {
  const channels = entry.channelCents;
  if (channels === undefined) return;
  if (!consumptionObject(channels) || Object.keys(channels).length !== dailyBalanceChannels.length)
    throw Error('每日余额的渠道记录格式无效。');
  const values = dailyBalanceChannels.map(([key]) => channels[key]);
  if (values.some(value => !Number.isSafeInteger(value) || value < 0 || value > consumptionMoneyLimit * 100) ||
      values.reduce((total, value) => total + value, 0) !== entry.amountCents)
    throw Error('每日余额的渠道金额与合计不符。');
}

function androidMonthlySpending(stats, ledger = data) {
  if (stats.full || stats.openingTotal === null) return { interval: stats.latest, estimated: false };
  const latest = latestObservedDailyBalance(stats.month, null, ledger);
  if (!latest || (stats.latest && latest.date <= stats.latest.date)) {
    return { interval: stats.latest, estimated: false };
  }
  const events = consumptionEvents(stats.month, ledger, 'daily');
  const snapshot = { date: latest.date, balances: { total: latest.amount / 100 } };
  const interval = consumptionInterval('daily', events, stats.month + '-01', stats.openingTotal, snapshot, 0, 0);
  return { interval, estimated: true };
}

function openDailyBalanceLog(date) {
  const today = localDay();
  const snapshot = JSON.stringify(data);
  const amountAttrs = `type="number" inputmode="decimal" min="0" max="${consumptionMoneyLimit}" step="0.01" required`;
  modal.classList.remove('compact-detail-dialog');
  modal.classList.add('wide-dialog');
  formTitle.textContent = '每日余额';
  document.getElementById('modalSubmit').textContent = '保存每日余额';
  fields.innerHTML = `<div class="daily-balance-log">
    <label class="daily-balance-date">余额日期<input id="dailyBalanceDate" type="date" required max="${today}" value="${esc(date || today)}"></label>
    <div id="dailyBalanceEditor"></div>
    <p class="negative" id="dailyBalanceError" role="alert"></p>
    <p class="muted">每日余额用于估算「本月已花」。月末盘点后显示结算金额。</p>
    <h4>截至所选日的近 7 天</h4><div id="dailyBalanceTrend"></div>
  </div>`;
  const dateInput = fields.querySelector('#dailyBalanceDate');
  const editor = fields.querySelector('#dailyBalanceEditor');
  const error = fields.querySelector('#dailyBalanceError');
  const trend = fields.querySelector('#dailyBalanceTrend');

  function showChannels(day, current) {
    const previous = dailyBalanceFor(shiftDay(day, -1));
    const previousChannels = previous?.channelCents;
    const observed = observedDailyBalance(day);
    const carryNote = previousChannels ? '' :
      previous ? '前一天仅有余额合计，需手动填写各项。' : '前一天没有分渠道记录。';
    editor.innerHTML = `<div class="daily-balance-channels">
      ${!current ? '<p class="muted">金额以元为单位，没有余额的账户填 0。</p>' : ''}
      ${dailyBalanceChannels.map(([key, label]) => `<div class="daily-balance-channel">
        <label>${label}<input ${amountAttrs} data-balance-channel="${key}" aria-label="${label}余额（元）"></label>
        <button type="button" data-balance-carry="${key}" aria-label="${label}沿用前一天" ${previousChannels ? '' : 'disabled'}>沿用前一天</button>
      </div>`).join('')}
      <button type="button" id="dailyBalanceCopyAll" ${previousChannels?'':'disabled'}>沿用前一天全部分项</button>
      <div class="daily-balance-total"><span id="dailyBalanceTotalLabel">余额合计</span><output id="dailyBalanceTotal" aria-labelledby="dailyBalanceTotalLabel">—</output></div>
      ${observed && !current ? `<p class="muted">${esc(observed.source)}合计 ${money(observed.amountCents / 100)}</p>` : ''}
      ${carryNote ? `<p class="muted">${carryNote}</p>` : ''}
    </div>`;
    const total = editor.querySelector('#dailyBalanceTotal');
    const inputs = [...editor.querySelectorAll('[data-balance-channel]')];
    const updateTotal = () => {
      const filled = inputs.filter(input => input.value !== '');
      if (!filled.length || inputs.some(input => input.validity.badInput || (input.value !== '' && !input.validity.valid))) {
        total.value = '—';
        return;
      }
      total.value = money(filled.reduce((sum, input) => sum + cents(readMoney(input.value)), 0) / 100);
    };
    for (const input of inputs) {
      const key = input.dataset.balanceChannel;
      if (current) input.value = (current[key] / 100).toFixed(2);
      input.oninput = updateTotal;
      if (previousChannels) editor.querySelector(`[data-balance-carry="${key}"]`).onclick = () => {
        input.value = (previousChannels[key] / 100).toFixed(2);
        updateTotal();
      };
    }
    editor.querySelector('#dailyBalanceCopyAll').onclick = () => {
      if (!previousChannels) return;
      for (const input of inputs) input.value = (previousChannels[input.dataset.balanceChannel] / 100).toFixed(2);
      updateTotal();
    };
    updateTotal();
  }

  function refresh() {
    error.textContent = '';
    editor.replaceChildren();
    trend.replaceChildren();
    const day = dateInput.value;
    if (!validDate(day) || day > today) return;
    const existing = dailyBalanceFor(day);
    if (existing && !existing.channelCents) {
      editor.innerHTML = `<div class="daily-balance-legacy">
        <label>余额合计（元）<input id="dailyBalanceAmount" ${amountAttrs} value="${existing.amountCents / 100}"></label>
        <button type="button">改为分渠道录入</button>
      </div>`;
      editor.querySelector('button').onclick = () => showChannels(day);
    } else showChannels(day, existing?.channelCents);
    trend.innerHTML = dailyBalanceTrend(day);
  }

  dateInput.oninput = refresh;
  form.onsubmit = event => {
    event.preventDefault();
    try {
      ensureEditorFresh(snapshot);
      const day = dateInput.value;
      if (!validDate(day) || day > today) throw Error('请填写有效日期。');
      const record = { date: day, amountCents: 0 };
      const legacy = editor.querySelector('#dailyBalanceAmount');
      if (legacy) record.amountCents = cents(readMoney(legacy.value));
      else {
        record.channelCents = Object.fromEntries(dailyBalanceChannels.map(([key]) => [
          key, cents(readMoney(editor.querySelector(`[data-balance-channel="${key}"]`).value)),
        ]));
        record.amountCents = Object.values(record.channelCents).reduce((total, value) => total + value, 0);
      }
      if (record.amountCents > cents(consumptionMoneyLimit)) throw Error('余额合计不能超过 ' + money(consumptionMoneyLimit) + '。');
      const previous = dailyBalanceFor(day);
      if (previous && (previous.amountCents!==record.amountCents||
        dailyBalanceChannels.some(([key])=>previous.channelCents?.[key]!==record.channelCents?.[key]))) {
        const details = dailyBalanceChannels.map(([key,label])=>{
          const before=previous.channelCents?.[key],after=record.channelCents?.[key];
          return label+' '+(before===undefined?'无分项':money(before/100))+' → '+(after===undefined?'无分项':money(after/100));
        });
        if (!confirm(day+' 每日余额：'+money(previous.amountCents/100)+' → '+money(record.amountCents/100)+'\n'+details.join('\n'))) return;
      }
      const next = structuredClone(data);
      next.dailyBalances = (next.dailyBalances || []).filter(entry => entry.date !== day)
        .concat(record).sort((a, b) => a.date.localeCompare(b.date));
      if (commitFinance(next)) modal.close();
    } catch (failure) {
      error.textContent = failure.message;
      error.scrollIntoView({ block: 'nearest' });
    }
  };
  refresh();
  modal.showModal();
  fields.scrollTop = 0;
}

function revokeAndroidMidBalance(monthKey, date, snapshot) {
  if (!confirm(`撤销 ${date} 的月中盘点余额？已保存的每日余额和分类花费会保留。`)) return;
  try {
    ensureEditorFresh(snapshot);
    const next = structuredClone(data);
    const record = consumptionRecord(monthKey, next, 'daily');
    // Preserve the dated outgoing amount in older ledgers when clearing the balance.
    if (record.mid.outgoing !== 0) {
      record.mid.balances = Object.fromEntries(consumptionScopes.daily.accounts.map(([key]) => [key, null]));
    } else {
      if (record.end?.sinceMid) record.end.sinceMid = false;
      delete record.mid;
    }
    if (commitFinance(next)) modal.close();
  } catch (error) {
    alert(error.message);
  }
}
