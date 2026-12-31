const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = __dirname;
const web = path.join(root, 'android/www');
const desktopRoot = path.resolve(process.argv[2] || path.join(root, '../../.android-release-work/windows-source-323/yuliang-source-v3.2.3-public/build'));
const version = '5.0.4';
const read = file => fs.readFileSync(file, 'utf8');
const replace = (text, from, to) => {
  assert(text.includes(from), 'Missing integration point: ' + String(from).slice(0, 120));
  return text.replace(from, () => to);
};

const desktopHtml = read(path.join(desktopRoot, '余量.html')).replace(/\r\n/g, '\n');
const scriptPattern = /<script>([\s\S]*?)<\/script>/;
const match = desktopHtml.match(scriptPattern);
assert(match, 'Windows v3.2.3 application script was not found.');
let app = match[1];
app = replace(app, 'const APP_VERSION="3.2.3"', 'const APP_VERSION=' + JSON.stringify(version));

// Android upgrades must keep the existing empty starter ledger and storage identity.
for (const batch of ['TRIP_BATCH', 'HISTORY_BATCH', 'ACCOUNT_BATCH']) {
  const pattern = new RegExp('^const ' + batch + '=.*?;\\r?$', 'm');

  app = app.replace(pattern, 'const ' + batch + '=[];');
}
const initialPattern = /^const initial=\{[\s\S]*?\};\s*(?=function normalizeLedger)/m;
assert(initialPattern.test(app), 'Missing starter ledger.');
app = app.replace(initialPattern,
  "const initial={schemaVersion:4,base:new Date().toLocaleDateString('sv-SE').slice(0,7),balance:0,incomes:[],budgets:[],debts:[],subsidies:[],deposits:[],incomeReceipts:[],monthBudgets:[],depositEntries:[]};\n");
app = replace(app, "const KEY='yuliang-finance-v1'", "const KEY='yuliang-finance-android-test-v1'");

// Keep the native mobile layout pass after every shared render.
app = replace(app,
  'decorateInterface();hydrateDepositChart();hydrateOverviewChart();alignMoneyColumns();',
  'decorateInterface();hydrateDepositChart();hydrateOverviewChart();alignMoneyColumns();if(window.mobileLayout)window.mobileLayout();if(window.refreshBalanceReminder)window.refreshBalanceReminder();');

// Leave the twelve points and their hit targets intact. Only thin the income axis.
app = replace(app, 'function annualTrendSvg(plot,label,emptyText){',
  'function annualTrendSvg(plot,label,emptyText,metric){');
app = replace(app, 'annualTrendSvg(plot,label,empty)', 'annualTrendSvg(plot,label,empty,figure.dataset.metric)');
app = replace(app, '  const months=points.map((point,index)=>(every?index%every===0:width>=414||index%2===0||index===points.length-1)?',
  `  const lastMonth=points.length-1;
  const step=Math.max(1,Math.ceil(34/slot));
  const intervals=Math.max(1,Math.floor(lastMonth/step));
  const incomeMonths=new Set(Array.from({length:intervals+1},(_,i)=>Math.round(i*lastMonth/intervals)));
  const months=points.map((point,index)=>(every?index%every===0:metric==='income'?incomeMonths.has(index):width>=414||index%2===0||index===points.length-1)?`);
app = replace(app, '<text x="${point.x}" y="${height-7}" text-anchor="middle">${esc(point.axisLabel||((point.month||index+1)+\'月\'))}</text>',
  '<text class="annual-month-label" x="${point.x}" y="${height-7}" text-anchor="middle">${esc(point.axisLabel||((point.month||index+1)+\'月\'))}</text>');

const chartTooltipLifecycle = `
const chartTooltipTimers = new WeakMap();
function clearChartTooltipTimer(chart) {
  clearTimeout(chartTooltipTimers.get(chart));
  chartTooltipTimers.delete(chart);
}
function finishChartPointer(event, hide) {
  if (event.pointerType === 'mouse') return;
  const chart = event.currentTarget;
  clearChartTooltipTimer(chart);
  if (event.type === 'pointercancel') hide();
  else chartTooltipTimers.set(chart, setTimeout(() => {
    chartTooltipTimers.delete(chart);
    if (chart.isConnected) hide();
  }, 900));
}
`;
app = chartTooltipLifecycle + app;
app = replace(app, "  frame.addEventListener('pointermove',event=>{",
  "  const pointAtPointer=event=>{\n    clearChartTooltipTimer(frame);");
app = replace(app,
  "  });\n  frame.addEventListener('pointerleave',()=>{if(keyboard==null)hide();else show(keyboard);});",
  `  };
  frame.addEventListener('pointermove',pointAtPointer);
  frame.addEventListener('pointerdown',pointAtPointer);
  frame.addEventListener('pointerup',event=>finishChartPointer(event,hide));
  frame.addEventListener('pointercancel',event=>finishChartPointer(event,hide));
  frame.addEventListener('pointerleave',event=>{
    if(event.pointerType==='mouse'){if(keyboard==null)hide();else show(keyboard);}
    else if(event.buttons)finishChartPointer(event,hide);
  });`);
app = replace(app,
  "frame.addEventListener('focusin',event=>{keyboard=hitIndex(event);",
  "frame.addEventListener('focusin',event=>{if(frame.matches(':has(:focus-visible)'))clearChartTooltipTimer(frame);keyboard=hitIndex(event);");

// Touch interaction and OCR entry points are Android-specific presentation adapters.
app = replace(app,
  "<div class=\"muted\">${x.date}${receiptIsReceived(x)?'':' · 未收'}</div>${receiptCoveredMonthsNote(x)}",
  `<div class="muted receipt-row-meta"><span>\${x.date}</span>\${stateToggle(receiptIsReceived(x),'已收','未收','openMobileReceiptStatus('+i+')',receiptIsReceived(x)?'改为未收':'改为已收','receipt-status-toggle')}</div>\${receiptCoveredMonthsNote(x)}`);
for (const [track, hide] of [['trackDepositChart', 'hideDepositChartPoint'], ['trackOverviewMonth', 'hideOverviewMonth']]) {
  const show = 'clearChartTooltipTimer(event.currentTarget);' + track + '(event)';
  app = replace(app, 'onpointermove="' + track + '(event)"',
    'onpointerdown="' + show + '" onpointermove="' + show + '"');
  app = replace(app, 'onpointerleave="' + hide + '()"',
    'onpointerleave="if(event.pointerType===\'mouse\')' + hide + '();else if(event.buttons)finishChartPointer(event,' + hide + ')" ' +
    'onpointerup="finishChartPointer(event,' + hide + ')" onpointercancel="finishChartPointer(event,' + hide + ')"');
}
app = replace(app,
  '<button type="button" id="openEndSpending">录入月末</button></div>',
  '<button type="button" id="openEndSpending">录入月末</button><button type="button" class="primary" id="openSpendingOcr">识别截图</button></div>');
app = replace(app,
  "  for(const [id,slot] of [['openMidSpending','mid'],['openEndSpending','end']]){",
  "  document.getElementById('openSpendingOcr').onclick=()=>{modal.close();window.openOcrImport(kind==='end'?'end':kind==='mid'?'mid':summaries.some(s=>s.kind==='mid')?'end':'mid');};\n  for(const [id,slot] of [['openMidSpending','mid'],['openEndSpending','end']]){");
app = replace(app,
  '<button type="button" data-compact-action="categories" onclick="openSpendingAnalysisDetails()">分类详情</button>',
  '<button type="button" data-compact-action="categories" onclick="openSpendingAnalysisDetails()">分类详情</button><button type="button" onclick="openOcrImport()">识别截图</button>');

// Keep the mobile entry layout while using the shared ledger, chart, and checkpoint calculations.
const oldBalanceTodo=/^  if\(m===today.*今日余额待录.*$/m;
assert(oldBalanceTodo.test(app),'Missing daily task integration.');
app = app.replace(oldBalanceTodo,'');
app = replace(app,'priority:debt.date<today?0:3','priority:debt.date<=today?0:3');
app = replace(app,'class="todo-item" onclick=', 'class="todo-item" data-due="${task.type==="repay"&&task.date<=localDay()?(task.date===localDay()?"今天到期":"已逾期"):""}" onclick=');
// Separate the category-only submit path from inventory, including IME submit.
app=replace(app,'if(showSpending&&spendingEnabled)document.getElementById(\'spendingEntry\').scrollIntoView({block:\'start\'});',
  `if(showSpending&&spendingEnabled){
    const entry=document.getElementById('spendingEntry');
    entry.classList.add('yl-only');
    formTitle.textContent=m+' · '+(isMid?'月中':'月末')+'分类花费';
    const submit=document.getElementById('modalSubmit');
    submit.textContent='保存分类花费';
    form.onsubmit=e=>{e.preventDefault();document.getElementById('spendingSave').click()};
    fields.scrollTop=0;
  }`);
app=replace(app,'if(spendingEnabled){\n      fields.insertAdjacentHTML(\'beforeend\',spendingEntryMarkup(showSpending));',
  'if(spendingEnabled&&showSpending){\n      fields.insertAdjacentHTML(\'beforeend\',spendingEntryMarkup(true));');
app=replace(app,"status.textContent=saved?'分类花费已保存':'本段分类花费已清空';",
  "status.textContent=saved?'分类花费已保存':'本段分类花费已清空';if(fields.querySelector('#spendingEntry.yl-only'))modal.close();");
// Share exactly the same draft between preview and submission.
const editorStart=app.indexOf('function openConsumptionEditor(');
const submitStart=app.indexOf('  form.onsubmit=event=>{',editorStart);
const draftStart=app.indexOf('      const next=structuredClone(data);',submitStart);
const draftEnd=app.indexOf('      const saveSpending=spendingEditor',draftStart);
assert(editorStart>0 && submitStart>editorStart && draftStart>submitStart && draftEnd>draftStart);
const buildDraft=replace(app.slice(draftStart,draftEnd),'if(!pocket&&typeof confirmDailyBalanceCheckpoint','if(confirmDuplicate&&!pocket&&typeof confirmDailyBalanceCheckpoint');
app=app.slice(0,submitStart)+'  function checkpointDraft(confirmDuplicate){\n'+buildDraft+'      return next;\n  }\n'+
  read(path.join(root,'checkpoint-preview.js'))+'\n'+app.slice(submitStart,draftStart)+
  '      const next=checkpointDraft(true);if(!next)return;\n'+app.slice(draftEnd);
const dailyBalanceEditor = /function openDailyBalanceLog\(date=localDay\(\)\)\{[\s\S]*?(?=function confirmDailyBalanceCheckpoint\()/;
const mobileBalanceSource = read(path.join(root, 'mobile-daily-balance.js'));
const mobileEditor = mobileBalanceSource.match(/function openDailyBalanceLog\(date\)\s*\{[\s\S]*?(?=function revokeAndroidMidBalance\()/);
assert(dailyBalanceEditor.test(app) && mobileEditor, 'Missing daily balance editor.');
app = app.replace(dailyBalanceEditor, () => mobileEditor[0].trimEnd() + '\n\n');

// Keep overview amounts and short status phrases together at mobile widths.
app = replace(app, "'固定待收 '+money(income.remaining)",
  "'固定待收 <span class=\"overview-money-token\">'+money(income.remaining)+'</span>'");
app = replace(app, "'待还 '+money(debt.remaining)",
  "'待还 <span class=\"overview-money-token\">'+money(debt.remaining)+'</span>'");
app = replace(app, `<small>\${esc(task.note)}</small>`, `<small>\${task.noteHtml||esc(task.note)}</small>`);
app = replace(app, "  const outstanding=unresolved.map(item=>item.name+' '+money(item.left/100)).join('、');\n  return {\n    type:'income',title:state.name+' · '+status,",
  `  const outstanding=unresolved.map(item=>'<span class="todo-purpose">'+esc(item.name)+
    ' <span class="overview-money-token">'+money(item.left/100)+'</span></span>').join(' ');
  const noteHtml='<span class="todo-purpose">'+esc(memo.month)+(state.shared?' · 计划待核对：':' · 还需分：')+'</span> '+outstanding;
  return {
    type:'income',title:state.name+' · '+status,`);
app = replace(app, "    note:memo.month+' · '+(outstanding?(state.shared?'计划待核对：':'还需分：')+outstanding:memo.note||'查看分配备忘'),",
  "    noteHtml:outstanding?noteHtml:null,note:memo.month+' · '+(memo.note||'查看分配备忘'),");
const oldUpcomingButton = /function upcomingPaymentButton\(\)\{[\s\S]*?(?=function confirmSpendingRevision\()/;
const oldUpcomingPlan = /function upcomingPaymentPlan\(\)\{[\s\S]*?(?=function reviewLedgerDifferences\()/;
assert(oldUpcomingButton.test(app) && oldUpcomingPlan.test(app), 'Missing repayment preparation integration.');
app = app.replace(oldUpcomingButton, '').replace(oldUpcomingPlan,
  () => read(path.join(root, 'next-month-repayment.js')).trimEnd() + '\n\n');

app = replace(app, '    arrow:\'<path d="m9 5 7 7-7 7"/>\',',
  `    barChart:'<path d="M4 4v16h16M8 15v2m4-6v6m4-10v10"/>',
    arrow:'<path d="m9 5 7 7-7 7"/>',`);
app = replace(app, 'function openSpendingCalculation(){',
  `function spendingCalculationHeading(label,nameKey){
  return '<button type="button" class="spending-calculation-trigger" aria-label="查看本月消费计算依据" aria-haspopup="dialog" onclick="openSpendingCalculation()">'+
    '<span data-display-name="'+nameKey+'">'+label+'</span>'+uiIcon('barChart')+'</button>';
}

function openSpendingCalculation(){`);
const oldSpendingCalculation = /function openSpendingCalculation\(\)\{[\s\S]*?(?=function openDailyBalanceComparison\()/;
assert(oldSpendingCalculation.test(app), 'Missing spending calculation integration.');
app = app.replace(oldSpendingCalculation, () => ['refunds.js', 'spending-reconciliation.js']
  .map(file => read(path.join(root, file)).trimEnd()).join('\n\n') + '\n\n');

const dailyBalanceChart = 'function spendingDailyBalanceBody(month){';
app = replace(app, dailyBalanceChart,
  ['daily-spending-view.js', 'mobile-insights.js'].map(file => read(path.join(root, file)).trimEnd()).join('\n\n') +
  '\n\n' + dailyBalanceChart);
app = replace(app, "  const balance=!view.pocket&&spendingAnalysisTab==='balance';",
  "  const balance=!view.pocket&&spendingAnalysisTab==='balance';\n  const daily=!view.pocket&&spendingAnalysisTab==='daily';");
app = replace(app, "[['categories','花费构成'],['balance','余额走势']]",
  "[['categories','花费构成'],['daily','每日花费'],['balance','余额走势']]");
app = replace(app, "${balance?consumptionSwitch([['7','近 7 天'],['30','近 30 天']],String(dailyBalanceRange),",
  "${balance||daily?consumptionSwitch([['7','近 7 天'],['30','近 30 天']],String(dailyBalanceRange),");
app = replace(app, "'setDailyBalanceRange','余额走势范围','analysis-balance-range')+' <button type=\"button\" onclick=\"openDailyBalanceComparison()\">对比两天</button>'",
  "'setDailyBalanceRange',daily?'每日花费范围':'余额走势范围','analysis-balance-range')+(balance?' <button type=\"button\" onclick=\"openDailyBalanceComparison()\">对比两天</button>':'')");
app = replace(app, "balance?spendingDailyBalanceBody(m):spendingAnalysisBody(view)",
  "daily?mobileDailySpendingBody(m):balance?spendingDailyBalanceBody(m):spendingAnalysisBody(view)");
app = replace(app, "['categories','balance'].includes(tab)", "['categories','daily','balance'].includes(tab)");

app = replace(app, '  return events;\n}\n\nfunction consumptionEventTotals',
  "  if(!pocket)events.push(...refundEvents(ledger,m),...claimEvents(ledger,m),...dailyCardTransfers(ledger,m));\n  return events;\n}\n\nfunction consumptionEventTotals");
app = replace(app, '  const totals={income:0,transferIn:0,transferOut:0};',
  '  const totals={income:0,transferIn:0,transferOut:0,advance:0,refunded:0,selfPaid:0,cardOut:0,refundReceived:0,refundOffset:0};');
app = replace(app, '    if(entry.date>=from&&entry.date<=through)totals[entry.kind]+=entry.amount;',
  `    if(entry.date<from||entry.date>through)continue;
    totals[entry.kind]+=entry.amount;
    if(entry.cardTransfer&&entry.kind==='transferOut')totals.cardOut+=entry.amount;`);
app = replace(app, "  const spent=startBalance+funded-normalizedBalance-(scope==='pocket'?outgoing:0);\n  return {startDate,date:snapshot.date,funded,outgoing,balance,spent};",
  `  const {advance,refunded,selfPaid,cardOut,refundReceived,refundOffset}=totals;
  const spent=startBalance+funded-normalizedBalance-advance+refunded+selfPaid-(scope==='pocket'?outgoing:cardOut)
    +refundReceived-refundOffset;
  return {startDate,date:snapshot.date,funded,outgoing,balance,spent,advance,refunded,selfPaid,cardOut,refundReceived,refundOffset};`);
app = replace(app, "  if(entry.kind==='transferIn')return '荷包转回';",
  "  if(entry.kind==='transferIn')return entry.cardTransfer?entry.source:'荷包转回';");
const oldMonthlyDepositFlow = /function monthlyDepositFlow\(m=selectedMonth\(\),ledger=data\)\{[\s\S]*?(?=function depositWorkspace\()/;
assert(oldMonthlyDepositFlow.test(app), 'Missing monthly deposit flow integration.');
app = app.replace(oldMonthlyDepositFlow, () => read(path.join(root, 'transfer-accounting.js')).trimEnd() + '\n\n');
app = replace(app, '  return states;\n}\n\nfunction accountNetSavings',
  `  const card=dailySpendingCard(ledger);
  if(card){
    const linked=linkedCardBalance(card,ledger,through);
    if(linked!==null){
      const state=states.get(card);
      state.balance=linked;
      state.linkedDailyBalance=true;
    }
  }
  return states;
}

function accountNetSavings`);
app = replace(app, `function depositTotal(states=savingsSnapshot()){
  let total=0;
  for(const state of states.values()){
    if(!state.included)continue;
    const net=accountNetSavings(state);
    if(net!==null&&net>=10000)total+=net;
  }
  return total/100;
}`, `function countedSavingsCents(state){
  const net=accountNetSavings(state);
  return state.included&&net!==null&&net>=10000?net:0;
}

function depositTotal(states=savingsSnapshot()){
  let total=0;
  for(const state of states.values())total+=countedSavingsCents(state);
  return total/100;
}`);
app = replace(app, 'function balanceFor(account,ledger=data){',
  'function balanceFor(account,ledger=data){const linked=dailySpendingCard(ledger)===account?linkedCardBalance(account,ledger):null;if(linked!==null)return linked/100;');
app = replace(app, '  validateFinanceExtensions(d);validateConsumptionLedger(d);',
  '  validateRefunds(d);validateSpecialExpenses(d);validateClaims(d);validateFinanceExtensions(d);validateConsumptionLedger(d);');
app = replace(app, '  const {channels,values,totals,total}=spendingTableData(summaries);',
  '  const {channels,values,totals,total}=personalSpendingTable(summaries,ledger);');
app = replace(app, 'const adjustable=amount===null||splits.includes(null)?null:spendingSum(splits)??0;',
  'const adjustable=amount===null||splits.includes(null)?null:Math.min(amount,spendingSum(splits)??0);');
app = replace(app, '  const {categories,total}=spendingBreakdown(selected);',
  "  const {categories,total,excluded,unmatched}=scope==='daily'?routineBreakdown(selected):spendingBreakdown(selected);");
app = replace(app, 'return {key,kind,mode,labels,selected,categories,total,necessary,adjustable,missing,splitReady,',
  'return {key,kind,mode,labels,selected,categories,total,necessary,adjustable,missing,splitReady,excluded,unmatched,');
app = replace(app, "  if(typeof compactAnalysisBody==='function')return compactAnalysisBody(view);",
  `  if(typeof compactAnalysisBody==='function'){
    const note=view.unmatched?'特殊支出与分类金额待核对':view.excluded?'日常构成已扣除特殊支出 '+money(view.excluded/100):'';
    return compactAnalysisBody(view)+(note?'<p class="muted">'+note+'</p>':'');
  }`);

app = replace(app,
  `consumptionMetric('本月已花',latest?.spent??null,caption).replace('</small></div>','</small><button type="button" class="spending-calculation-action" onclick="openSpendingCalculation()">查看计算</button></div>')`,
  `consumptionMetric('本月实际支出',latest?.spent??null,caption).replace('<span>本月实际支出</span>',spendingCalculationHeading('本月实际支出','consumption-3'))`);
app = replace(app, "'本月已花','本月必要支出'", "'本月实际支出','本月必要支出'");
app = replace(app, "    spendingNecessaryMonthMetric(summaries)+balance+'</div>'+",
  `    (special?consumptionMetric('本月日常消费',latest.spent>=special?latest.spent-special:null,
      latest.spent>=special?'扣除特殊支出 '+money(special/100):'待核对特殊支出'):spendingNecessaryMonthMetric(summaries))+
    balance+'</div>'+`);
app = replace(app, "  const caption=sourceCaption+(transfer>0?consumptionOutgoingNote('含非消费转出',transfer):'');",
  `  const special=latest?specialSum(latest.startDate,latest.date):0;
  const caption=sourceCaption+(transfer>0?consumptionOutgoingNote('含非消费转出',transfer):'');`);
app = replace(app, '  const {interval:latest,caption:sourceCaption,estimated}=monthlySpendingDisplay(m,data,stats);',
  '  const {interval:latest,caption:sourceCaption}=monthlySpendingDisplay(m,data,stats);');
app = replace(app, "  const caption=sourceCaption+(hasOutgoing?' · 含非消费转出':'');",
  `  const caption=sourceCaption.split(' · ').concat(hasOutgoing?['含非消费转出']:[])
    .map(part=>'<span>'+esc(part)+'</span>').join('');`);
app = replace(app, `    <div class="metric-heading"><span>本月消费</span><span class="metric-state \${stats.full?'complete':''}">\${estimated?'估算':consumptionStatus(stats)}</span></div>
    <div class="metric-ratio"><b>\${consumptionMoney(latest?.spent??null)}</b></div><button class="finance-calculation-link" type="button" onclick="openSpendingCalculation()">查看计算</button>
    <div class="metric-caption">\${caption}</div>`,
  `    <div class="metric-heading">\${spendingCalculationHeading('本月消费','overview-9')}</div>
    <div class="metric-ratio"><b>\${consumptionMoney(latest?.spent??null)}</b></div>
    <div class="metric-second-line overview-consumption-status">\${caption}</div>`);

// Android timeline entries use a list with independent labels and amounts.
app = replace(app, `  const rows=sorted.map(event=>row([event.date,esc(event.name),money(event.amount),
    \`<span class="\${event.balance<0?'negative':''}">\${money(event.balance)}</span>\`]));
  return panel('本月资金时间线 · 按到账日',table(['日期','项目','变动','计划余额'],rows),`,
  `  const rows=sorted.map(event=>\`<li>
    <div class="mobile-timeline-context"><strong>\${esc(event.name)}</strong><time datetime="\${esc(event.date)}">\${event.date.slice(5).replace('-', ' / ')}</time></div>
    <dl class="mobile-timeline-amounts">
      <div><dt>变动</dt><dd>\${money(event.amount)}</dd></div>
      <div><dt>计划余额</dt><dd class="\${event.balance<0?'negative':''}">\${money(event.balance)}</dd></div>
    </dl>
  </li>\`).join('');
  return panel('本月资金时间线 · 按到账日', '<ul class="mobile-finance-timeline">'+rows+'</ul>',`);

// Android has no tray/window-close setting and uses a native APK installer.
app = replace(app, '    ${updatePanel()}', `    \${updatePanel()}
    <section class="settings-section settings-row" aria-labelledby="settingsPayments">
      <div><h3 id="settingsPayments">付款截图</h3><p class="muted">本机识别付款截图，核对后记账。</p></div>
      <button type="button" data-payment-inbox onclick="openPaymentInbox()">截图记账</button>
    </section>
    <section class="settings-section" id="balanceReminderSettings" hidden></section>`);
app = replace(app, 'onclick="openOcrImport()">识别截图</button>',
  'onclick="openOcrImport()">识别截图</button><button type="button" data-payment-inbox onclick="openPaymentInbox()">付款截图</button>');
const closeSettings = /\n    <section class="settings-section" aria-labelledby="settingsClose">[\s\S]*?<\/section>/;
assert(closeSettings.test(app), 'Missing Windows close setting.');
app = app.replace(closeSettings, '');
app = replace(app, "missing:`发现新版本 v${version}，但该版本缺少 Windows 安装包。`,",
  "missing:`发现新版本 v${version}，但该版本没有可用的 Android APK。`,\n    no_release:'GitHub 上暂无可用发布版。',\n    network_failed:`网络连接失败。${message}`,\n    rate_limited:`GitHub 请求已限流。${message}`,\n    invalid:`发布信息无效。${message}`,");
app = replace(app, "unverified:`发现新版本 v${version}，但安装包缺少有效的校验信息。`,",
  "unverified:`发现新版本 v${version}，但 Android APK 缺少有效的校验信息。`,");
app = replace(app, "document.getElementById('openReleaseButton').hidden=!window.NATIVE_SYNC||",
  "document.getElementById('openReleaseButton').hidden=(!window.NATIVE_SYNC&&!window.AndroidSync)||");
app = replace(app, "(!['failed','missing','unverified'].includes(status)&&pkg.status!=='failed');",
  "(!['failed','missing','unverified','no_release','network_failed','rate_limited','invalid'].includes(status)&&pkg.status!=='failed');");
app = replace(app, "if(!window.NATIVE_SYNC)throw Error('请从 Windows 桌面版打开余量。');",
  "if(!window.NATIVE_SYNC&&!window.AndroidSync)throw Error('请安装余量 Android 版后检查更新。');");
app = replace(app, 'id="installUpdateButton" onclick="installUpdate()" hidden>重启并安装</button>',
  'id="installUpdateButton" onclick="installUpdate()" hidden>打开系统安装器</button>');
app = replace(app, "    await nativeCall('/updates/install',{version:updateState.version});",
  "    const result=await nativeCall('/updates/install',{version:updateState.version});\n    if(result.package)updateState.package=result.package;\n    renderUpdateStatus();");
app = replace(app,
  '<button type="button" role="menuitem" onclick="closeRowMenu();openDisplayNames()">界面名称</button><button type="button" role="menuitem" onclick="closeRowMenu();fitWindow()">恢复16:9窗口</button><button type="button" role="menuitem" onclick="closeRowMenu();backup()">导出账本备份</button>',
  '<button type="button" role="menuitem" onclick="closeRowMenu();openDisplayNames()">界面名称</button><button type="button" role="menuitem" onclick="closeRowMenu();backup()">导出账本备份</button>');
app = app.replaceAll('每台电脑使用同一坚果云账号', '手机和电脑使用同一坚果云账号')
  .replaceAll('本机 YuliangFinance/Backups', '手机应用私有备份目录')
  .replaceAll('悬停查看', '轻触查看');

// Android owns these toolbar controls. The desktop renderer removes settings
// and overwrites the sync icon each time it renders.
app = replace(app,
  "  const sync=document.getElementById('syncButton');sync.classList.add('icon-button');sync.innerHTML=uiIcon('sync')+'立即同步';",
  '');
app = replace(app,
  `  const settings=document.querySelector('header button[onclick="page=6;render()"]');if(settings)settings.remove();`, '');

new vm.Script(app, { filename: `余量-Android-v${version}.js` });

// Only mount Android shell. Keep the complete validator and calculation dependencies.
app = replace(app, 'if(syncBusy&&!mode)return;', 'if(storageLoadFailed||syncBusy&&!mode)return;');
app = replace(app, "if(r.remoteData&&typeof reviewLedgerDifferences", "if(!window.maskAmounts&&r.remoteData&&typeof reviewLedgerDifferences");
app = replace(app, "setSyncStatus('同步未完成 · 可离线使用')", "setSyncStatus('同步未完成 · '+e.message)");
assert(/render\(\);\s*$/.test(app));
app=app.replace(/render\(\);\s*$/, '');
// Render the same escaped comparison values as labelled pairs on small screens.
app=replace(app,"changes.push(row([title+' · '+esc(id),esc(label(a)),esc(label(b))]))",
  "changes.push('<div class=diff><b>'+title+' · '+esc(id)+'</b><dl><dt>本机</dt><dd>'+esc(label(a))+'</dd><dt>云端</dt><dd>'+esc(label(b))+'</dd></dl></div>')");
app=replace(app,"table(['差异记录','本机','云端'],changes)","changes.join('')");
const shell=read(path.join(root,'shell.html'));
const html=shell.replace('<!--engine-->',()=>'<script>'+app+'</script>');
for (const [, asset] of html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="([\w.-]+\.(?:css|js))"/g)) {
  assert(fs.existsSync(path.join(web, asset)), 'Missing Android web asset: ' + asset);
  if (asset.endsWith('.js')) new vm.Script(read(path.join(web, asset)), { filename: asset });
}
for (const value of [html, read(path.join(web, 'mobile.js'))]) {
  assert(!value.includes('previewStorage') && !value.includes('travel-demo'));
}
fs.writeFileSync(path.join(web, 'index.html'), html.trimEnd() + '\n');
console.log(`Prepared Android v${version} from the verified Windows v3.2.3 core.`);
