function repaymentPreparationMonth(today = localDay()) {
  return shiftDay(monthEnd(today.slice(0, 7)), 1).slice(0, 7);
}

function nextMonthRepaymentPlan(ledger = data, today = localDay()) {
  const next = repaymentPreparationMonth(today);
  const cutoff = monthEnd(next);
  const balances = savingsSnapshot(ledger);
  const groups = ledger.deposits.filter(isRepaymentOnlyAccount).map(account => ({
    account, balance: balances.get(account).balance, current: 0, next: 0,
  }));
  const byId = new Map(groups.map(group => [group.account.id, group]));
  const bills = ledger.debts.map((debt, index) => ({ debt, index }))
    .filter(({ debt }) => !debt.paid && debt.date <= cutoff)
    .sort((a, b) => a.debt.date.localeCompare(b.debt.date));

  let total = 0, unassigned = 0, covered = 0, unknown = false;
  for (const bill of bills) {
    const { debt } = bill;
    const amount = cents(debt.amount);
    const isNext = debt.date.startsWith(next);
    bill.group = debt.plannedPaymentAccountId ? byId.get(debt.plannedPaymentAccountId) :
      groups.length === 1 ? groups[0] : undefined;
    if (isNext) total += amount;
    if (bill.group) bill.group[isNext ? 'next' : 'current'] += amount;
    else unassigned += amount;
  }
  for (const group of groups) {
    group.available = group.balance === null ? null : Math.max(0, group.balance - group.current);
    group.shortfall = group.available === null ? null : Math.max(0, group.next - group.available);
    if (group.next > 0 && group.available === null) unknown = true;
    covered += Math.min(group.next, group.available ?? 0);
  }
  return { next, total, covered, unassigned, unknown, groups, bills };
}

function repaymentPreparationAmounts(plan) {
  return [
    ['已录待还', money(plan.total / 100)],
    ['已备', money(plan.covered / 100)],
    ['缺口', plan.total > 0 && (plan.unassigned > 0 || plan.unknown) ? '待核对' : money((plan.total - plan.covered) / 100)],
  ];
}

function upcomingPaymentButton() {
  const plan = nextMonthRepaymentPlan();
  const status = !plan.total ? '暂无已录待还' :
    plan.unassigned || plan.unknown ? '待核对账户或余额' : '';
  const amounts = repaymentPreparationAmounts(plan).map(([label, value]) =>
    '<span><small>' + label + '</small><strong>' + esc(value) + '</strong></span>').join('');
  return '<button type="button" class="repayment-preparation-link" data-repayment-month="' + plan.next +
    '" onclick="openUpcomingPayments()"><span class="repayment-preparation-heading"><b>' +
    Number(plan.next.slice(5)) + ' 月还款准备</b>' + uiIcon('arrow') + '</span>' +
    '<span class="repayment-preparation-totals">' + amounts + '</span>' +
    (status ? '<small class="repayment-preparation-status">' + status + '</small>' : '') + '</button>';
}

function openUpcomingPayments() {
  const plan = nextMonthRepaymentPlan();
  const snapshot = JSON.stringify(data);
  const fmt = amount => amount === null ? '待补录余额' : money(amount / 100);
  const amounts = pairs => '<dl>' + pairs.map(([label, value]) =>
    '<dt>' + label + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl>';
  const accounts = plan.groups.map(group => '<section class="repayment-preparation-account"><h4>' +
    esc(accountLabel(group.account)) + '</h4>' + amounts([
      ['当前余额', fmt(group.balance)], ['本月及逾期待扣', fmt(group.current)],
      ['下月已录待还', fmt(group.next)], ['还需备款', fmt(group.shortfall)],
    ]) + '</section>').join('');
  const options = '<option value="">' + (plan.groups.length === 1 ? '默认使用唯一专用账户' : '未指定 · 待确认') +
    '</option>' + plan.groups.map(({ account }) =>
      '<option value="' + esc(account.id) + '">' + esc(accountLabel(account)) + '</option>').join('');
  const bills = plan.bills.map(({ debt, index, group }) => {
    const invalid = !!debt.plannedPaymentAccountId && !group;
    return '<section class="repayment-preparation-bill"><h4>' + esc(debt.name) + '</h4>' +
      amounts([['到期日', debt.date], ['金额', fmt(cents(debt.amount))]]) +
      '<label>计划扣款账户<select data-planned-debt="' + index + '" aria-label="' +
      esc(debt.name + '的计划扣款账户') + '">' + options +
      (invalid ? '<option value="' + esc(debt.plannedPaymentAccountId) + '" disabled>原计划账户已不可用</option>' : '') +
      '</select></label></section>';
  }).join('');
  openInsight('下月还款准备', '<div class="repayment-preparation-detail" data-repayment-month="' + plan.next + '">' +
    '<h4>' + esc(plan.next) + '</h4>' + amounts(repaymentPreparationAmounts(plan)) +
    (plan.unassigned ? '<p class="muted">待确认账户的账单 ' + fmt(plan.unassigned) + '</p>' : '') +
    '<h4>还款专用账户</h4>' + (accounts || '<p>请先在存款页设置还款专用账户。</p>') +
    '<h4>待还账单</h4>' + (bills || '<p>暂无已录待还。</p>') + '</div>');

  for (const select of fields.querySelectorAll('[data-planned-debt]')) {
    const index = Number(select.dataset.plannedDebt);
    const previous = data.debts[index].plannedPaymentAccountId || '';
    select.value = previous;
    select.onchange = () => {
      try {
        ensureEditorFresh(snapshot);
        if (select.value && !plan.groups.some(({ account }) => account.id === select.value)) {
          throw Error('请选择有效的还款专用账户。');
        }
        const next = structuredClone(data);
        if (select.value) next.debts[index].plannedPaymentAccountId = select.value;
        else delete next.debts[index].plannedPaymentAccountId;
        if (commitFinance(next)) {
          const scrollTop = fields.scrollTop;
          openUpcomingPayments();
          fields.scrollTop = scrollTop;
          fields.querySelector('[data-planned-debt="' + index + '"]')?.focus({ preventScroll: true });
          return;
        }
      } catch (error) {
        alert(error.message);
      }
      select.value = previous;
    };
  }
}
