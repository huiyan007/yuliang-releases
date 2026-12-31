let mobileSpendingDate = '';

function mobileSpendingReference(month, ledger) {
  const history = ledger.referenceHistory || {};
  const referenceMonth = Object.keys(history).sort().findLast(key => key <= month);
  const refs = referenceMonth ? history[referenceMonth] : ledger.monthlySpendingReferences || {};
  const categories = [...new Set([...Object.keys(expenseCategories), 'transfer'])];
  const values = categories.map(category => refs[category]);
  return values.every(Number.isSafeInteger) ? values.reduce((total, amount) => total + amount, 0) : null;
}

function mobileCheckpointBalance(date, record) {
  const checkpoint = [record.end, record.mid].find(row => row?.date === date);
  return consumptionBalanceTotal(checkpoint?.balances, 'daily');
}

function mobileClosingBalance(date, record, ledger) {
  return mobileCheckpointBalance(date, record) ?? dailyBalanceFor(date, ledger)?.amountCents ?? null;
}

function mobileSpendingPoint(date, end, stats, events, ledger) {
  const opening = date.endsWith('-01') ? stats.openingTotal : mobileClosingBalance(shiftDay(date, -1), stats.record, ledger);
  const interval = end === null ? null : consumptionInterval('daily', events, date, opening,
    { date, balances: { total: end / 100 } }, 0, 0);
  const rawSpent = interval ? interval.spent - specialSum(date, date, ledger) : null;
  const duplicate = duplicateClaimReceipts(ledger, date, date).length > 0;
  const review = duplicate || (rawSpent !== null && rawSpent < 0);
  return { date, opening, end, rawSpent, duplicate, review, spent: review ? null : rawSpent };
}

function mobileCumulativeInterval(date, end, stats, events) {
  if (end === null || stats.openingTotal === null) return null;
  const first = stats.month + '-01';
  return [stats.full, stats.first, stats.latest].find(item => item?.date === date && item.startDate === first)
    ?? consumptionInterval('daily', events, first, stats.openingTotal, { date, balances: { total: end / 100 } }, 0, 0);
}

function mobileDailySpendingSeries(through, range, ledger = data) {
  let stats, events, budget, days;
  return Array.from({ length: range }, (_, i) => {
    const date = shiftDay(through, i - range + 1);
    const month = date.slice(0, 7);
    if (stats?.month !== month) {
      stats = consumptionMonthStats(month, ledger, 'daily');
      events = consumptionEvents(month, ledger, 'daily');
      budget = mobileSpendingReference(month, ledger);
      days = Number(monthEnd(month).slice(-2));
    }
    const end = mobileClosingBalance(date, stats.record, ledger);
    const point = mobileSpendingPoint(date, end, stats, events, ledger);
    const dailyReference = budget === null ? null : budget / days;
    const daysLeft = days - Number(date.slice(-2));
    let allowance = null;
    if (daysLeft && budget !== null && !point.review) {
      const firstDay = month + '-01';
      const cumulative = mobileCumulativeInterval(date, end, stats, events);
      if (cumulative?.spent >= 0 && !duplicateClaimReceipts(ledger, firstDay, date).length) {
        allowance = (budget - cumulative.spent + specialSum(firstDay, date, ledger)) / daysLeft;
      }
    }
    return { ...point, dailyReference, allowance };
  });
}

function mobileSpendingMetrics(month, points, ledger = data) {
  const values = points.flatMap(point => point.spent === null ? [] : [point.spent]);
  const days = values.length;
  const average = days ? Math.round(values.reduce((total, amount) => total + amount, 0) / days) : null;
  const peak = days ? Math.max(...values) : null;
  const monthly = monthlySpendingDisplay(month, ledger);
  const { interval } = monthly;
  const firstDay = month + '-01';
  const routine = interval ? interval.spent - specialSum(firstDay, interval.date, ledger) : null;
  let projected = null;
  if (routine !== null && routine >= 0 && !duplicateClaimReceipts(ledger, firstDay, interval.date).length) {
    const monthDays = Number(monthEnd(month).slice(-2)), elapsed = Number(interval.date.slice(-2));
    projected = Math.round(routine * monthDays / elapsed);
  }
  return { days, average, peak, monthly, routine, projected };
}

function mobileSpendingDayLabel(point) {
  if (point.review) return '待核对';
  if (point.end === null) return '待录当天余额';
  if (point.opening === null) return point.date.endsWith('-01') ? '待录月初余额' : '待录前一天余额';
  return money(point.spent / 100);
}

function mobileSpendingDayDetail(point) {
  const label = mobileSpendingDayLabel(point);
  if (point.spent === null) return '<span class="muted">' + label + '</span>';
  return '<strong>' + label + '</strong>' + (point.dailyReference === null ? ''
    : '<span class="muted">日均参考 ' + money(point.dailyReference / 100) + '</span>');
}

function selectMobileSpendingDay(host, date) {
  const range = [...host.querySelectorAll('[data-spending-day]')];
  const point = mobileDailySpendingSeries(range.at(-1).dataset.spendingDay, range.length).find(item => item.date === date);
  if (!point) return;
  mobileSpendingDate = date;
  host.querySelector('select').value = date;
  host.querySelector('.mobile-spending-day-detail').innerHTML = mobileSpendingDayDetail(point);
  for (const button of range) button.setAttribute('aria-pressed', String(button.dataset.spendingDay === date));
}

function mobileDailySpendingBody(month) {
  const today = localDay(), current = today.slice(0, 7);
  if (month > current) return '<p class="muted">所选月份还未开始。</p>';
  const through = month === current ? today : monthEnd(month);
  const points = mobileDailySpendingSeries(through, dailyBalanceRange);
  const selected = points.find(point => point.date === mobileSpendingDate) ?? points.at(-1);
  const empty = !points.some(point => point.spent !== null || point.dailyReference > 0);
  const limit = Math.max(1, ...points.map(point => Math.max(point.spent ?? 0, point.dailyReference ?? 0)));
  const shortDate = date => date.slice(5).replace('-', '/');
  const options = points.map(({ date }) => `<option value="${date}" ${date === selected.date ? 'selected' : ''}>${date}</option>`);
  const bars = points.map(point => {
    const label = esc(point.date + ' · ' + mobileSpendingDayLabel(point));
    const bar = point.spent === null
      ? (point.review ? '<i class="mobile-spending-review"></i>' : '')
      : `<i class="mobile-spending-bar" style="height:${point.spent / limit * 100}%"></i>`;
    const reference = point.dailyReference > 0
      ? `<i class="mobile-spending-reference" style="bottom:${point.dailyReference / limit * 100}%"></i>` : '';
    return `<button type="button" tabindex="-1" data-spending-day="${point.date}" aria-label="${label}"
      aria-pressed="${point.date === selected.date}" onclick="selectMobileSpendingDay(this.closest('.mobile-daily-spending'),this.dataset.spendingDay)">${bar}${reference}</button>`;
  });
  return `<div class="mobile-daily-spending">
    <div class="mobile-spending-selection">
      <select aria-label="每日花费日期" onchange="selectMobileSpendingDay(this.closest('.mobile-daily-spending'),this.value)">${options.join('')}</select>
      <div class="mobile-spending-day-detail" aria-live="polite">${mobileSpendingDayDetail(selected)}</div>
    </div>
    <div class="mobile-spending-plot${empty ? ' is-empty' : ''}" style="--spending-days:${points.length}">${bars.join('')}</div>
    <div class="mobile-spending-foot">
      <span class="muted">${shortDate(points[0].date)} – ${shortDate(through)}</span>
      <button type="button" onclick="openDailyBalanceLog(this.closest('.mobile-daily-spending').querySelector('select').value)">录入余额</button>
    </div>
  </div>`;
}
