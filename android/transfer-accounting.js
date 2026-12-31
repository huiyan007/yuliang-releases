function dailySpendingCard(ledger) {
  const accounts = ledger.deposits || [];
  const explicit = accounts.filter(account => account.dailySpendingCard === true);
  if (explicit.length) return explicit.length === 1 ? explicit[0] : null;
  const legacy = accounts.filter(account =>
    /^(?:中国农业银行|农业银行|农行|ABC\b)/i.test(account.name.trim()) &&
    !account.customPurpose && !isRepaymentOnlyAccount(account));
  return legacy.length === 1 && legacy[0].dailySpendingCard !== false ? legacy[0] : null;
}

function dailyCardReading(ledger, through = localDay()) {
  let latest = null;
  function consider(date, value, rank) {
    if (date && date <= through && Number.isSafeInteger(value) &&
        (!latest || date > latest.date || (date === latest.date && rank > latest.rank))) {
      latest = { date, value, rank };
    }
  }
  for (const entry of ledger.dailyBalances || []) consider(entry.date, entry.channelCents?.bank, 1);
  for (const month of ledger.consumptionMonths || []) {
    if (month.opening?.bank != null) consider(month.month + '-01', cents(month.opening.bank), 0);
    for (const checkpoint of [month.mid, month.end]) {
      if (checkpoint?.balances?.bank != null) consider(checkpoint.date, cents(checkpoint.balances.bank), 2);
    }
  }
  return latest;
}

function linkedCardBalance(account, ledger, through) {
  const reading = dailyCardReading(ledger, through);
  if (!reading || (account.balanceStartDate && reading.date < account.balanceStartDate)) return null;
  let balance = reading.value;
  for (const entry of ledger.depositEntries || []) {
    if (!entry.voided && entry.accountId === account.id && (!through || entry.date <= through) &&
        (entry.date > reading.date || (reading.rank === 0 && entry.date === reading.date))) {
      balance += entry.direction * cents(entry.amount);
    }
  }
  return balance;
}

function dailyCardTransfers(ledger, month) {
  const card = dailySpendingCard(ledger);
  if (!card?.id) return [];
  const accounts = new Map(ledger.deposits.map(account => [account.id, account.name]));
  const events = [];
  // Each original transfer contributes once. Its account journal entries are mirrors.
  for (const transfer of ledger.transfers || []) {
    if (transfer.voided || transfer.date.slice(0, 7) !== month) continue;
    const incoming = transfer.toAccountId === card.id;
    if (!incoming && transfer.fromAccountId !== card.id) continue;
    const other = incoming ? transfer.fromAccountId : transfer.toAccountId;
    if (other === card.id) continue;
    const name = other === pocketAccountId ? '荷包' : accounts.get(other) || '存款账户';
    events.push({
      date: transfer.date,
      kind: incoming ? 'transferIn' : 'transferOut',
      amount: cents(transfer.amount),
      source: incoming ? name + ' → ' + card.name : card.name + ' → ' + name,
      note: transfer.purpose,
      cardTransfer: true,
    });
  }
  return events;
}

function monthlyDepositFlow(month = selectedMonth(), ledger = data) {
  const accounts = new Map((ledger.deposits || []).map(account => [account.id, account]));
  const included = (id, date) => accounts.has(id) && accountIncluded(accounts.get(id), date);
  let incoming = 0, outgoing = 0;
  for (const transfer of ledger.transfers || []) {
    if (transfer.voided || transfer.date.slice(0, 7) !== month) continue;
    const from = included(transfer.fromAccountId, transfer.date);
    const to = included(transfer.toAccountId, transfer.date);
    if (from === to) continue;
    if (to) incoming += cents(transfer.amount);
    else outgoing += cents(transfer.amount);
  }
  for (const entry of ledger.depositEntries || []) {
    if (entry.voided || entry.kind === 'transfer' || entry.date.slice(0, 7) !== month ||
        !included(entry.accountId, entry.date)) continue;
    if (entry.direction === 1) incoming += cents(entry.amount);
    else if (entry.direction === -1) outgoing += cents(entry.amount);
  }
  return { incoming: incoming / 100, outgoing: outgoing / 100, net: (incoming - outgoing) / 100 };
}
