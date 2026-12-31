function validateSpecialExpenses(ledger) {
  const items = ledger.specialExpenses;
  if (items === undefined) return;
  if (!Array.isArray(items) || items.some(item => !item || typeof item.event !== 'string' ||
      !item.event.trim() || !validDate(item.date) || !Number.isSafeInteger(item.amount) ||
      item.amount <= 0 || !Object.hasOwn(expenseCategories, item.category) || typeof item.note !== 'string')) {
    throw Error('特殊支出记录格式错误');
  }
}

function validateClaims(ledger) {
  if (ledger.reimbursements === undefined) return;
  if (!Array.isArray(ledger.reimbursements)) throw Error('报销记录格式错误');
  const positive = amount => Number.isSafeInteger(amount) && amount > 0 && amount <= consumptionMoneyLimit * 100;
  const ids = new Set();
  for (const item of ledger.reimbursements) {
    if (!item || typeof item.id !== 'string' || ids.has(item.id) || typeof item.name !== 'string' ||
        !item.name.trim() || !validDate(item.date) || !positive(item.amount) ||
        !Object.hasOwn(spendingChannels, item.channel) || !Object.hasOwn(expenseCategories, item.category) ||
        typeof item.included !== 'boolean' || !Array.isArray(item.payments)) {
      throw Error('请检查垫付日期、金额及分类');
    }
    ids.add(item.id);
    let settled = 0;
    for (const payment of item.payments) {
      if (!payment || !validDate(payment.date) || payment.date < item.date || !positive(payment.amount) ||
          (payment.channel !== 'self' && !Object.hasOwn(spendingChannels, payment.channel))) {
        throw Error('到账或自付日期不能早于垫付日，金额须大于零');
      }
      settled += payment.amount;
    }
    if (settled > item.amount) throw Error('累计到账和自付金额超过垫付金额');
  }
}

function claimEvents(ledger, month) {
  const events = [];
  for (const item of ledger.reimbursements || []) {
    if (item.date.startsWith(month)) events.push({ date: item.date, kind: 'advance', amount: item.amount });
    for (const payment of item.payments) {
      if (payment.date.startsWith(month)) {
        events.push({ date: payment.date, kind: payment.channel === 'self' ? 'selfPaid' : 'refunded', amount: payment.amount });
      }
    }
  }
  return events;
}

function specialSum(from, through, ledger = data) {
  return (ledger.specialExpenses || []).reduce((sum, item) =>
    sum + (item.date >= from && item.date <= through ? item.amount : 0), 0);
}

function personalSpendingTable(summaries, ledger) {
  const deductions = [...(ledger.reimbursements || []), ...(ledger.purchaseRefunds || []).map(record => ({ ...record, payments: [] }))];
  if (!deductions.length) return spendingTableData(summaries);
  const adjusted = summaries.map(summary => {
    const items = summary.items.map(row => ({ ...row }));
    const covers = date => date >= summary.from && date <= summary.through;
    for (const claim of deductions) {
      if (claim.included && covers(claim.date)) {
        let left = claim.amount;
        for (const row of items) {
          if (row.channel !== claim.channel || row.category !== claim.category) continue;
          const amount = cents(row.amount);
          const deduct = Math.min(amount, left);
          row.amount = (amount - deduct) / 100;
          left -= deduct;
        }
      }
      for (const payment of claim.payments) {
        if (payment.channel === 'self' && covers(payment.date)) {
          items.push({ channel: claim.channel, category: claim.category, amount: payment.amount / 100 });
        }
      }
    }
    return { ...summary, items };
  });
  return spendingTableData(adjusted);
}

function routineBreakdown(summaries, ledger = data) {
  const result = spendingBreakdown(summaries, ledger);
  let excluded = 0, unmatched = 0;
  for (const summary of summaries) {
    const marked = (ledger.specialExpenses || []).filter(item =>
      item.included && item.date >= summary.from && item.date <= summary.through);
    if (!marked.length) continue;
    for (const category of spendingBreakdown([summary], ledger).categories) {
      const amount = marked.reduce((sum, item) => sum + (item.category === category.key ? item.amount : 0), 0);
      if (!amount) continue;
      const deduction = Math.min(amount, category.amount ?? 0);
      const target = result.categories.find(item => item.key === category.key);
      if (target.amount !== null) target.amount -= deduction;
      if (target.adjustable !== null) {
        const adjustable = marked.reduce((sum, item) =>
          sum + (item.category === category.key && item.adjustable ? item.amount : 0), 0);
        target.adjustable = Math.min(target.amount, Math.max(0, target.adjustable - Math.min(adjustable, category.adjustable || 0)));
      }
      excluded += deduction;
      unmatched += amount - deduction;
    }
  }
  if (result.total !== null) result.total -= excluded;
  return { ...result, excluded, unmatched };
}

function duplicateClaimReceipts(ledger, from, through) {
  return ledger.incomeReceipts.filter(receipt => {
    if (receipt.date < from || receipt.date > through || !receiptIsReceived(receipt) || !receipt.name.includes('报销')) return false;
    const daily = receiptAllocations(receipt).filter(consumptionAllocationMatches);
    if (!daily.length || cents(sum(daily)) !== cents(receipt.amount)) return false;
    return (ledger.reimbursements || []).some(item => item.payments.some(payment =>
      payment.date === receipt.date && payment.channel !== 'self' && payment.amount === cents(receipt.amount)));
  });
}

function openSpendingCalculation() {
  const month = selectedMonth();
  const stats = consumptionMonthStats(month);
  const { interval, caption } = monthlySpendingDisplay(month, data, stats);
  if (!interval) return openInsight('本月消费计算', '<p>' + esc(caption) + '</p>');

  const entries = compactFundingEntries(stats)
    .filter(entry => entry.date >= interval.startDate && entry.date <= interval.date);
  const special = specialSum(interval.startDate, interval.date);
  const fmt = amount => money(amount / 100);
  const values = [
    ['月初余额', fmt(stats.openingTotal)], ['期间拨入', fmt(interval.funded)],
    ['期末或实录余额', fmt(interval.balance)],
  ];
  if (interval.cardOut) values.push(['减 · 日常消费卡转出', fmt(interval.cardOut)]);
  if (interval.advance) values.push(['减 · 垫付', fmt(interval.advance)]);
  if (interval.refunded) values.push(['加 · 报销到账', fmt(interval.refunded)]);
  if (interval.refundReceived) values.push(['加 · 消费退款到账', fmt(interval.refundReceived)]);
  if (interval.refundOffset) values.push(['减 · 原消费退款', fmt(interval.refundOffset)]);
  if (interval.selfPaid) values.push(['加 · 确认自付', fmt(interval.selfPaid)]);
  values.push(['本月实际支出', fmt(interval.spent)]);
  if (special) {
    values.push(['减 · 特殊支出', fmt(special)]);
    values.push(['本月日常消费', interval.spent >= special ? fmt(interval.spent - special) : '待核对']);
  }
  const duplicates = duplicateClaimReceipts(data, interval.startDate, interval.date).length;
  const note = duplicates ? '<p class="muted">有 ' + duplicates + ' 笔收入与报销到账同日同额，可能重复计入。请在 Windows 核对。</p>' : '';
  openInsight('本月消费计算', '<p>' + esc(caption) + '</p>' + note +
    table(['计算依据', '金额'], values.map(row)) + '<h4>纳入计算的拨入</h4>' + compactFundingRows(entries));
}
