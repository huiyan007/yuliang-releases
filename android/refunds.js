function validateRefunds(ledger) {
  const list = ledger.purchaseRefunds;
  if (list === undefined) return;
  if (!Array.isArray(list)) throw Error('退款记录格式错误');
  for (const record of list) {
    if (!record || !validDate(record.date) || !validDate(record.received) || record.received < record.date ||
        !Number.isSafeInteger(record.amount) || record.amount <= 0 || record.amount > consumptionMoneyLimit * 100 ||
        typeof record.after !== 'boolean' || typeof record.included !== 'boolean' || typeof record.note !== 'string' ||
        !Object.hasOwn(expenseCategories, record.category) || !Object.hasOwn(spendingChannels, record.channel)) {
      throw Error('请核对退款金额和分类，到账日不能早于原消费日。');
    }
  }
}

function refundEvents(ledger, month) {
  const events = [];
  for (const record of ledger.purchaseRefunds || []) {
    const effective = record.after ? shiftDay(record.received, 1) : record.received;
    if (record.date.startsWith(month)) {
      events.push({ date: record.date, kind: 'refundOffset', amount: record.amount });
    }
    if (effective.startsWith(month)) {
      events.push({ date: effective, kind: 'refundReceived', amount: record.amount });
    }
  }
  return events;
}
