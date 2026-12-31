function mobileTrialSpending(date, draftBalance, ledger = data) {
  const month = date.slice(0, 7);
  const stats = consumptionMonthStats(month, ledger, 'daily');
  const formal = mobileCheckpointBalance(date, stats.record);
  const point = mobileSpendingPoint(date, formal ?? draftBalance, stats, consumptionEvents(month, ledger, 'daily'), ledger);
  return { ...point, formal: formal !== null };
}

function mobileMonthProgress(month, ledger = data, today = localDay()) {
  const first = month + '-01', end = monthEnd(month), days = Number(end.slice(-2));
  const through = end < today ? end : today;
  const budget = mobileSpendingReference(month, ledger);
  const stats = consumptionMonthStats(month, ledger, 'daily');
  const events = consumptionEvents(month, ledger, 'daily');
  let lastObserved = '';
  const points = Array.from({ length: days }, (_, i) => {
    const date = dateInMonth(month, i + 1);
    const reference = budget === null ? null : Math.round(budget * (i + 1) / days);
    let actual = null;
    if (date <= through) {
      const closing = mobileClosingBalance(date, stats.record, ledger);
      if (closing !== null) lastObserved = date;
      const interval = mobileCumulativeInterval(date, closing, stats, events);
      if (interval && !duplicateClaimReceipts(ledger, first, date).length) {
        const routine = interval.spent - specialSum(first, date, ledger);
        // Carry the authoritative month-end result even when it needs review.
        if (routine >= 0 || (date === end && stats.full)) actual = routine;
      }
    }
    return { date, actual, reference };
  });
  const latest = points.findLast(point => point.actual !== null) ?? null;
  const settled = !!stats.full && end <= through;
  const projected = !settled && latest?.date === lastObserved && latest.date !== end
    ? Math.round(latest.actual * days / Number(latest.date.slice(-2))) : null;
  return { points, latest, settled, projected, budget };
}

function mobileLedgerReview(month, ledger = data, today = localDay()) {
  const first = month + '-01', end = monthEnd(month), through = end < today ? end : today;
  const issues = [];
  if (first > through) return issues;
  const add = (date, kind, description, position, difference = null) => issues.push({ date, kind, description, position, difference });
  const points = mobileDailySpendingSeries(through, Number(through.slice(-2)), ledger);
  if (points[0].opening === null) add(first, 'opening', '缺少月初余额', 'Windows · 支出 → 月初余额');
  for (const point of points) {
    if (point.duplicate) add(point.date, 'claim-income', '报销到账可能重复登记为收入', '收入与报销记录');
    if (point.rawSpent < 0) add(point.date, 'negative', '日常花费出现负差额', '每日余额、退款与拨入', point.rawSpent);
    if (point.end === null && point.date < today) add(point.date, 'balance', '缺少每日余额实录', '首页 → 每日余额记录');
  }
  const seen = new Set();
  for (const refund of ledger.purchaseRefunds || []) {
    if (!refund.date.startsWith(month) && !refund.received.startsWith(month)) continue;
    const key = JSON.stringify([refund.date, refund.received, refund.amount, refund.channel, refund.category]);
    if (seen.has(key)) add(refund.received, 'refund-duplicate', '退款日期、金额、渠道和分类相同', '统计 → 消费退款');
    seen.add(key);
    if ((ledger.reimbursements || []).some(claim => claim.payments.some(payment =>
      payment.date === refund.received && payment.amount === refund.amount && payment.channel !== 'self'))) {
      add(refund.received, 'refund-claim', '退款与报销同日同额', '消费退款与报销记录');
    }
    if ((ledger.specialExpenses || []).some(expense =>
      expense.date === refund.date && expense.category === refund.category && expense.amount === refund.amount)) {
      add(refund.date, 'refund-special', '退款与特殊支出同日同类同额', '统计 → 特殊支出、消费退款');
    }
  }
  return issues.sort((a, b) => a.date.localeCompare(b.date));
}

function mobileSavingsHistory(month, mode, ledger = data, today = localDay()) {
  const cutoff = m => m === today.slice(0, 7) ? today : monthEnd(m);
  const last = cutoff(month);
  const dates = mode === 'day'
    ? Array.from({ length: Number(last.slice(-2)) }, (_, i) => dateInMonth(month, i + 1))
    : months(String(Number(month.slice(0, 4)) - 1) + month.slice(4), 13).slice(1).map(cutoff);
  return dates.map(date => {
    const states = savingsSnapshot(ledger, date);
    const known = [...states.values()].some(state => state.balance !== null);
    return { date, value: known ? cents(depositTotal(states)) : null };
  });
}

function mobileSavingsChange(date, mode, ledger = data) {
  const from = mode === 'day' ? date : date.slice(0, 7) + '-01';
  const before = savingsSnapshot(ledger, shiftDay(from, -1)), after = savingsSnapshot(ledger, date);
  const within = entry => entry.date >= from && entry.date <= date;
  const movements = (ledger.depositEntries || []).filter(entry => !entry.voided && within(entry));
  const reserves = repaymentReservationEvents(ledger).filter(within);
  const accounts = ledger.deposits.map(account => {
    const start = before.get(account), end = after.get(account);
    const opening = countedSavingsCents(start), closing = countedSavingsCents(end);
    const entries = movements.filter(entry => entry.accountId === account.id);
    const initial = start.balance === null && end.balance !== null &&
      account.balanceStartDate >= from && account.balanceStartDate <= date;
    const reasons = [];
    if (start.included !== end.included) reasons.push(end.included ? '开始计入总存款' : '停止计入总存款');
    if (initial) reasons.push('初始余额');
    if (start.reserved !== end.reserved) reasons.push('还款预留变化');
    if ((start.linkedDailyBalance || end.linkedDailyBalance) && start.balance !== end.balance) reasons.push('关联日常消费卡余额');
    const underThreshold = [start, end].some(state => state.included && state.balance !== null && accountNetSavings(state) < 10000) ||
      (initial && end.included && account.amount !== null && cents(account.amount) < 10000);
    if (underThreshold &&
        (start.balance !== end.balance || start.reserved !== end.reserved || start.included !== end.included)) {
      reasons.push('单账户净额不足 100 元时不计入');
    }
    return { account, opening, closing, change: closing - opening, reasons, entries };
  });
  const opening = cents(depositTotal(before)), closing = cents(depositTotal(after));
  return { from, date, opening, closing, change: closing - opening, accounts, movements, reserves };
}
