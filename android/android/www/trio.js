(() => {
// The Android route table never dispatches a ledger management action.
// Reject stale desktop callbacks as well as legacy shortcuts.
for(const name of ['edit','remove','financeRemove','toggleDebtPaid','toggleDebtPaidLegacy','voidAccountEntryBase','voidAccountEntryByKey','openHeaderMenu','openPocketToAlipay','openOverviewConsumption','openSpendingCalculation','openInsight','openRepaymentBreakdown','openSpendingAnalysisDetails','toggleReceiptReceived','toggleSubsidy','recordIncome',
 'moveDeposit','moveDepositBase','openRowMenu','rowMenuAction','openConsumptionEditor','openDailyBalanceComparison',
 'openSpendingScreenshotImport','openDistributionMemo','openSpendingSummary','openDisplayNames','openCompactDetails',
 'openCompactInventory','openUpcomingPayments','openAccountTransfer','openAccountMovement','openDepositAccount',
 'openDebtPayment','openReceiptEditor','openPlanAllocation','openPocketTransfers','openPocketTransferEditor',
 'openAllocationPreset','openAllocationPresets','openFixedReceiptRemainder','openCoveredReceipt','fixedIncomeMonthAction',
 'confirmDailyBalanceCheckpoint','revokeMidCheckpointBalance','voidAccountTransfer','voidAccountEntry','saveDebtPayment','saveAccountTransfer']){
 if(typeof window[name]==='function')window[name]=()=>false;
}
const today=()=>localDay(), current=()=>today().slice(0,7);
const titles=['首页','统计','我的'], overview=['本月收入','净存款','本月待还'];
const paths=['M3 10 12 3 21 10V21H15V14H9V21H3Z','M4 20V12M12 20V4M20 20V9','M4 21C4 11 20 11 20 21M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7','M2 12Q12 -3 22 12Q12 27 2 12M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12','M20 12H4M11 5 4 12 11 19','M9 5 16 12 9 19'];
const icon=i=>`<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[i]}"/>${i===3&&window.maskAmounts?'<path d="M3 3 21 21"/>':''}</svg>`;
let tab=0,detail='',period=current(),range=0,metric='spent',day='',offset=0;
let analysisView='daily',progressDate='',savingsMode='day',savingsDate='',savingsOffset=0;
let status='',failure=false;
const themeKey='yuliang-android-theme-v1',system=matchMedia('(prefers-color-scheme: dark)');
function theme(){
 const choice=localStorage.getItem(themeKey);
 const dark=choice?choice==='dark':(window.AndroidAppearance?.isSystemDark()??system.matches);
 document.body.classList.toggle('dark',dark);window.AndroidAppearance?.setDark(dark);
}
theme();system.addEventListener('change',theme);
window.maskAmounts=localStorage.getItem('yl-mask')==='1';
window.togglePrivacy=()=>{window.maskAmounts=!window.maskAmounts;localStorage.setItem('yl-mask',window.maskAmounts?'1':'0');render()};
const num=v=>v==null?'—':window.maskAmounts?'••••':Number(v).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const amt=c=>num(c==null?null:c/100);
const signedAmt=c=>c>0&&!window.maskAmounts?'+'+amt(c):amt(c);
// Local Simple Icons and the bank marks bundled with the Windows app.
const brands=[
 ['huabei',/花呗|^huabei\b/i],['jd',/京东|^(?:白条|金条|jd\b)/i],
 ['wechat',/微信|^wechat\b/i],['alipay',/支付宝|^alipay\b/i],
 ['abc',/农业银行|^(?:农行|abc\b)/i],['boc',/中国银行|^(?:中行|boc\b)/i],
 ['icbc',/工商银行|^(?:工行|icbc\b)/i],['ccb',/建设银行|^(?:建行|ccb\b)/i],
 ['cmb',/招商银行|^(?:招行|cmb\b)/i],['psbc',/邮政储蓄|邮储|^psbc\b/i],
 ['comm',/交通银行|^(?:交行|comm\b)/i],['citic',/中信银行|^(?:中信|citic\b)/i],
 ['ceb',/光大银行|^(?:光大|ceb\b)/i],['cmbc',/民生银行|^(?:民生|cmbc\b)/i],
 ['spabank',/平安银行|^(?:平安信用卡|spabank\b)/i],
 ['spdb',/浦发|上海浦东发展银行|^spdb\b/i],['cib',/兴业银行|^(?:兴业|cib\b)/i],
 ['hxb',/华夏银行|^(?:华夏|hxb\b)/i],['gdb',/广发银行|^(?:广发|gdb\b)/i],
 ['bob',/北京银行|^bob\b/i],['bosc',/上海银行|^bosc\b/i],
 ['zzbank',/郑州银行|^zzbank\b/i],['mybank',/网商银行|^mybank\b/i],
];
const accountBrand=name=>brands.find(([,pattern])=>pattern.test((name||'').trim()))?.[0];
const brandIcon=key=>{
 const style=key==='wechat'||key==='alipay'?key:'branded';
 return '<span class="channel '+style+'"><img src="brand-'+key+'.svg" width="21" height="21" draggable="false" alt=""></span>';
};
const cardIcon='<span class="channel card"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10H22M6 15H10"/></svg></span>';
window.channelIcon=key=>{
 if(key==='wechat1'||key==='wechat2')return brandIcon('wechat');
 if(key==='alipay')return brandIcon('alipay');
 if(key==='bank'){
  const brand=accountBrand(dailySpendingCard(data)?.name);
  return brand?brandIcon(brand):cardIcon;
 }
 return '';
};
const accountIcon=name=>{
 const brand=accountBrand(name);
 if(brand)return brandIcon(brand);
 return /银行|信用卡|储蓄卡/.test(name)?cardIcon:'';
};
document.addEventListener('contextmenu',e=>{
 if(!e.target.closest('#davUser,#davPassword,#davServer'))e.preventDefault();
});
const safe=s=>esc(String(s||'').replace(/(?:\d[ -]?){8,}\d/g,v=>'•••• '+v.slice(-4)));
const btn=(key,label,cls='',aria='')=>`<button class="${cls}" data-go="${key}" ${aria?'aria-label="'+esc(aria)+'"':''}>${label}</button>`;
const row=(name,value='',hint='')=>`<div class="row"><span>${name}${hint?'<small>'+hint+'</small>':''}</span><b>${value}</b></div>`;
const box=(name,body)=>`<section><h3>${name}</h3>${body||'<p>暂无记录</p>'}</section>`;
const more=(name,body)=>`<details><summary><span>${name}</span>${icon(5)}</summary><div class="fold">${body||'<p>暂无记录</p>'}</div></details>`;
const item=(action,name,value='')=>btn(action,`<span>${name}</span><small>${value}</small>${icon(5)}`,'item');
const clock=()=>{const time=localStorage.getItem('yuliang-last-sync');return time?'上次同步 '+new Date(time).toLocaleString('zh-CN',{hour12:false}):'尚未同步 · 仅本机数据'};
const hero=(label,value,sub='')=>`<div class="hero"><small>${label}</small><strong>${value}</strong><small>${sub}</small></div>`;
const picker=()=>`<label class="picker"><input type="month" aria-label="查询月份" value="${period}" max="${current()}" id="period"></label>`;
const header=title=>`<header>${detail?btn('back',icon(4),'back','返回'):''}<h2>${title}</h2>${['day','savings-change'].includes(detail)?'':picker()}</header>`;
const through=m=>m===current()?today():monthEnd(m);
const series=(m,n)=>mobileDailySpendingSeries(through(m),n||Number(through(m).slice(-2)));
const summary=(m,display=monthlySpendingDisplay(m))=>{
 const {interval,caption,estimated}=display;
 const state=estimated||!interval?'':caption.includes('结算')?'已结算':'盘点';
 return {amount:amt(interval?.spent),tag:state?'<span class="source">'+state+'</span>':'',
  note:caption==='待录月初余额'?'请在电脑完善月初余额并同步':''};
};
function label(p){
 if(p.end===null)return '待更新';
 if(p.review)return '待核对';
 if(p.opening===null)return p.date.endsWith('-01')?'缺少月初余额':'缺少前日余额';
 return amt(p.spent);
}
function totals(m){
 const known=!!localStorage.getItem('yuliang-last-sync');
 const states=m===current()?savingsSnapshot():savingsSnapshot(data,monthEnd(m));
 return [known||data.incomes.length||data.incomeReceipts.length?monthlyIncomeProgress(m).actual:null,
  [...states.values()].some(x=>x.balance!==null)?depositTotal(states):null,
  known||data.debts.length?monthlyRepaymentProgress(m).remaining:null];
}
function chart(points,key,compact=false){
 if(window.maskAmounts)return '<p>金额已隐藏</p>';
 const max=Math.max(1,...points.map(p=>p[key]??0));
 const bars=points.map((p,index)=>{
  const v=p[key],review=key==='spent'&&p.review;
  const mark=review?'!':v===null?'–':v===0?'0':`<i style="height:${Math.max(4,v/max*100)}%"></i>`;
  const text=(p.date===today()?'今':p.date.slice(-2));
  let line='';
  if(key==='end'&&v!==null){
   const next=points[index+1]?.end;
   if(next!=null)line='<svg class="line" width="50" height="100" viewBox="0 0 50 100"><path d="M0 '+(96-v/max*92)+' L50 '+(96-next/max*92)+'"/></svg>';
   if(v!==0)line+='<i class="point" style="bottom:'+(v/max*92)+'px"></i>';
  }
  return btn('day:'+p.date,'<span>'+line+(key==='end'&&v>0?'':mark)+'</span>'+text,p.date===today()?'now':'',p.date+' '+(key==='spent'?label(p):amt(v)));
 }).join('');
 return `<div class="plot ${compact?'short':key==='end'?'lines':''}">${bars}</div><small class="key">– 缺记录　0 零值${points.some(p=>key==='spent'&&p.review)?'　! 待核对':''}</small>`;
}
function home(){
 const now=today(),m=current(),points=series(m,7),point=points.at(-1),monthView=summary(m);
 const dates=[...(data.dailyBalances||[]).map(x=>x.date),...(data.consumptionMonths||[]).flatMap(x=>[x.mid?.date,x.end?.date])].filter(d=>d&&d<=now).sort().reverse();
 let latest;
 for(const d of dates){const p=mobileDailySpendingSeries(d,1)[0];if(p.end!==null){latest=p;break}}
 const values=totals(m),date=new Date(now+'T12:00:00');
 return `<header><h2 class="brand">余量</h2><small>${date.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})}</small>${btn('privacy',icon(3),'eye',window.maskAmounts?'显示金额':'隐藏金额')}</header>
 <div class="lead">${hero('日常余额（元）'+(latest?' · '+latest.date:''),amt(latest?.end))}
 <div class="pair">${btn('day:'+now,'今日花费<b>'+label(point)+'</b>')}${btn('tab:1','本月已花'+monthView.tag+'<b>'+monthView.amount+'</b>')}</div>
 ${monthView.note?'<small class="caption">'+monthView.note+'</small>':''}
 ${btn('edit:'+now,(dailyBalanceFor(now)?'修改':latest?'更新':'录入')+'今日余额','primary')}</div>
 ${failure||!window.syncReady?btn('tab:2',failure?'同步异常，前往重试 ›':'连接坚果云，同步电脑账本 ›','notice'):''}
 <section class="quick">${overview.map((s,i)=>btn('view:'+i,s+'<b>'+num(values[i])+'</b>')).join('')}</section>
 <section><header><h3>近七天花费</h3>${btn('seven','更多 ›')}</header>${chart(points,'spent',true)}</section>`;
}
function choice(key,options,selected,label){
 return '<div class="switch" role="group" aria-label="'+label+'">'+options.map(([value,name])=>
  `<button type="button" data-go="${key}:${value}" class="${value===selected?'on':''}" aria-pressed="${value===selected}">${name}</button>`).join('')+'</div>';
}
function insightChart(points,curves,{action,key,selected='',label,zero=false}){
 if(window.maskAmounts)return '<p>金额已隐藏</p>';
 const values=curves.flatMap(curve=>curve.values.filter(value=>value!==null));
 if(!values.length)return '<p>暂无可绘制数据。</p>';
 if(zero)values.push(0);
 const min=Math.min(...values),max=Math.max(...values),width=360,height=160;
 const x=i=>points.length===1?width/2:15+(width-30)*i/(points.length-1);
 const y=value=>min===max?height/2:height-13-(height-27)*(value-min)/(max-min);
 const selectedIndex=points.findIndex(point=>point.date===selected);
 const drawn=curves.map(curve=>{
  let connected=false,path='',dots='';
  for(const [i,value] of curve.values.entries()){
   if(value===null){if(!curve.bridge)connected=false;continue}
   path+=(connected?' L':' M')+x(i)+' '+y(value);
   connected=true;
   if(curve.dots)dots+=`<circle class="insight-dot${i===selectedIndex?' picked':''}" cx="${x(i)}" cy="${y(value)}" r="${i===selectedIndex?5:3}"/>`;
  }
  return '<g class="insight-'+curve.style+'"><path class="insight-line" d="'+path+'"/>'+dots+'</g>';
 }).join('');
 const hits=points.map((point,i)=>point[key]===null?'':`<button type="button" tabindex="-1" data-go="${action}:${point.date}"
  aria-label="${point.date} ${label} ${amt(point[key])}" style="left:${x(i)/width*100}%"></button>`).join('');
 return `<div class="insight-chart" style="--point-width:${Math.min(100,90/points.length)}%">
  <svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
   <path class="insight-grid" d="M15 15H345 M15 57H345 M15 100H345 M15 147H345"/>${drawn}
  </svg><div class="insight-hits">${hits}</div></div>
  <div class="insight-axis"><span>${points[0].date}</span><span>${points.at(-1).date}</span></div>`;
}
function chartDateChoice(points,key,action,selected,label){
 const choices=points.filter(point=>point[key]!==null);
 if(!choices.length)return '';
 return `<label class="insight-picker">${label}<select data-chart-date="${action}"><option value="" disabled ${selected?'':'selected'}>选择日期</option>
  ${choices.map(point=>`<option value="${point.date}" ${point.date===selected?'selected':''}>${point.date}</option>`).join('')}</select></label>`;
}
function progressAnalysis(){
 const report=mobileMonthProgress(period),{points,latest,projected,settled,budget}=report;
 const chosen=points.find(point=>point.date===progressDate&&point.actual!==null)||latest;
 const diff=latest&&latest.reference!==null?latest.actual-latest.reference:null;
 const delta=diff===null?'':row(diff>0?'超出参考进度':diff<0?'低于参考进度':'与参考进度持平',amt(Math.abs(diff)));
 const forecast=points.map(point=>point.date===latest?.date&&projected!==null?latest.actual:point===points.at(-1)?projected:null);
 const chart=insightChart(points,[
  {style:'reference',values:points.map(point=>point.reference)},
  {style:'actual',values:points.map(point=>point.actual),dots:true},
  {style:'projection',values:forecast,bridge:true},
 ],{key:'actual',action:'progress-point',label:'累计日常消费',selected:chosen?.date||'',zero:true});
 return row('累计日常消费',amt(latest?.actual),latest?'截至 '+latest.date:'暂无有效数据')+delta+
  row(settled?'月末日常结算':'预计日常消费',amt(settled?latest?.actual:projected))+
  (budget===null?'<p>请在 Windows 补全每月分类参考值并同步。</p>':'')+
  chart+'<div class="insight-legend"><span class="actual">累计消费</span>'+
  (budget===null?'':'<span class="reference">预算进度</span>')+
  (projected===null?'':'<span class="projection">月末预计</span>')+'</div>'+
  chartDateChoice(points,'actual','progress-point',chosen?.date||'','查看数据点')+
  (chosen?row('该日累计',amt(chosen.actual),chosen.reference===null?'':'预算参考 '+amt(chosen.reference)):'')+
  btn('data-check','数据检查','notice');
}
function categoryAnalysis(){
 const {total,categories}=routineBreakdown((data.spendingSummaries||[]).filter(summary=>summary.month===period));
 if(total===null)return '<p>当月暂无分类花费。</p>';
 return row('分类日常花费',amt(total))+categories.filter(category=>category.amount!==null)
  .map(category=>row(safe(category.label),amt(category.amount))+
   (total>0&&category.amount>0&&!window.maskAmounts?'<span class="track" aria-hidden="true" style="width:'+Math.min(100,category.amount/total*100)+'%"></span>':'')).join('');
}
function statsPage(){
 const all=series(period,0),points=range&&analysisView==='daily'?series(period,range):all;
 const metrics=mobileSpendingMetrics(period,all),summaryView=summary(period,metrics.monthly);
 const analysis=analysisView==='progress'?progressAnalysis():analysisView==='categories'?categoryAnalysis():
  choice('metric',[['spent','花费走势'],['end','余额走势']],metric,'每日图表')+
  choice('range',[[7,'近 7 天'],[30,'近 30 天'],[0,'本月']],range,'日期范围')+
  '<small>'+points[0].date+' 至 '+points.at(-1).date+'</small>'+chart(points,metric);
 return header('统计')+hero((period===current()?'本月':'当月')+'已花（元）'+summaryView.tag,summaryView.amount,summaryView.note)+
 row('日均 · '+metrics.days+' 天',amt(metrics.average))+
 row('单日最高',amt(metrics.peak))+
 '<div class="spending-shortcuts">'+
 btn('special-expenses','<span>特殊支出</span><b>'+amt(specialSum(period+'-01',monthEnd(period)))+'</b>')+
 btn('refunds','<span>消费退款</span><b>'+amt(refundsReceived(period))+'</b>')+'</div>'+
 '<section>'+choice('analysis',[['categories','花费构成'],['daily','每日花费'],['progress','累计进度']],analysisView,'花费分析')+analysis+'</section>'+
 '<section class="spending-review">'+spendingReview(all,metrics)+'</section>'+
 (analysisView==='daily'?box(metric==='spent'?'每日花费':'日常余额','<small>日常花费不含特殊支出</small>'+
  [...points].reverse().map(p=>item('day:'+p.date,p.date,metric==='spent'?label(p):amt(p.end))).join('')):'');
}
function spendingReview(points,metrics){
 const observed=points.find(p=>p.date===metrics.monthly.interval?.date);
 const budget=mobileSpendingReference(period,data);
 const year=period.slice(0,4),actual=consumptionYearStats(year).spent;
 const body=row('日常消费',metrics.routine!==null&&metrics.routine<0?'待核对':amt(metrics.routine))+
  row(metrics.monthly.caption.includes('结算')?'日常结算':'预计日常消费',amt(metrics.projected))+
  (budget===null?'':row('每月参考',amt(budget))+row('剩余日均',amt(observed?.allowance)))+
  (actual===null?'':row(year+' 年已结算消费',amt(actual)));
 return more('消费统计详情',body);
}

function ledgerReviewPage(){
 const issues=mobileLedgerReview(period);
 const rows=issues.map(issue=>'<article class="audit-issue"><b>'+issue.date+' · '+safe(issue.description)+
  (issue.difference===null?'':' '+amt(issue.difference))+'</b><small>'+safe(issue.position)+'</small></article>').join('');
 return header('数据检查')+box(issues.length?issues.length+' 项待核对':'未发现异常',rows||'<p>所选月份未发现异常。</p>');
}

let refundAll=false,refundListSnapshot='';
function refundsReceived(month){
 return (data.purchaseRefunds||[]).reduce((sum,record)=>sum+(record.received.startsWith(month)?record.amount:0),0);
}
function refundsPage(){
 refundListSnapshot=JSON.stringify(data);
 const records=(data.purchaseRefunds||[]).map((record,index)=>({record,index}))
  .filter(({record})=>refundAll||record.date.startsWith(period)||record.received.startsWith(period))
  .sort((a,b)=>b.record.received.localeCompare(a.record.received));
 const cards=records.map(({record,index})=>'<article class="refund-entry">'+
  row(safe(expenseCategories[record.category].label)+' · '+safe(spendingChannels[record.channel].label),amt(record.amount),
   '<span class="refund-date">原消费 '+record.date+'</span><span class="refund-date">到账 '+record.received+'</span>')+
  (record.after?'<small>实录后到账 · 次日计入</small>':'')+
  (record.note?'<p>'+safe(record.note)+'</p>':'')+
  '<div class="refund-actions">'+btn('refund-edit:'+index,'编辑')+btn('refund-delete:'+index,'删除','refund-delete')+'</div></article>').join('');
 return header('消费退款')+'<section class="refund-list">'+row('当月到账',amt(refundsReceived(period)))+
  '<div class="switch" role="group" aria-label="退款记录范围">'+
  `<button type="button" data-go="refund-scope:month" class="${refundAll?'':'on'}" aria-pressed="${!refundAll}">本月</button>
   <button type="button" data-go="refund-scope:all" class="${refundAll?'on':''}" aria-pressed="${refundAll}">全部记录</button></div>`+
  btn('refund-new','登记退款','primary')+(cards||'<p>暂无退款记录</p>')+'</section>';
}
function specialExpensesPage(){
 const entries=(data.specialExpenses||[]).filter(record=>record.date.startsWith(period))
  .sort((a,b)=>b.date.localeCompare(a.date));
 return header('特殊支出')+'<section>'+row('当月合计',amt(specialSum(period+'-01',monthEnd(period))))+
  (entries.map(record=>row(safe(record.event),amt(record.amount),record.date+' · '+safe(expenseCategories[record.category].label)+
   (record.note?' · '+safe(record.note):''))).join('')||'<p>暂无特殊支出</p>')+'</section>';
}
function openRefundEditor(index){
 if(storageLoadFailed||modal.open||syncBusy)return;
 if(window.maskAmounts){
  if(!confirm('录入需要显示金额，是否关闭隐私模式？'))return;
  window.togglePrivacy();
 }
 const snapshot=JSON.stringify(data),record=data.purchaseRefunds?.[index];
 const todayDate=today(),original=period===current()?todayDate:monthEnd(period);
 const options=(choices,selected)=>Object.entries(choices).map(([key,{label}])=>
  `<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(label)}</option>`).join('');
 modal.dataset.editor='refund';
 formTitle.textContent=record?'编辑消费退款':'登记消费退款';
 const submit=document.getElementById('modalSubmit');
 submit.textContent='保存退款';submit.disabled=false;
 fields.innerHTML=`<div class="refund-fields">
  <div class="refund-dates"><label>原消费日期<input required name="date" type="date" max="${todayDate}" value="${record?.date||original}"></label>
   <label>退款到账日期<input required name="received" type="date" max="${todayDate}" value="${record?.received||todayDate}"></label></div>
  <label>退款金额（元）<input required name="amount" type="text" inputmode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" autocomplete="off" value="${record?(record.amount/100).toFixed(2):''}"></label>
  <label>到账时间<select name="after"><option value="0">实录前或已入余额</option>
   <option value="1" ${record?.after?'selected':''}>实录后 · 次日计入</option></select></label>
  <div class="refund-dates"><label>原支付渠道<select name="channel">${options(spendingChannels,record?.channel)}</select></label>
   <label>原消费分类<select name="category">${options(expenseCategories,record?.category)}</select></label></div>
  <label>退款说明<input name="note" type="text" maxlength="120" value="${esc(record?.note||'')}"></label>
  <label class="refund-check">原分类账单包含退款前金额<input type="checkbox" name="included" ${record?.included===false?'':'checked'}></label>
  <p id="refund-error" role="alert"></p>
 </div>`;
 const error=fields.querySelector('#refund-error');
 const draft=()=>JSON.stringify([...new FormData(form)]);
 const initial=draft();
 const guard=event=>{
  if(event.type==='click'&&!event.target.closest('#cancelEntry'))return;
  if(initial!==draft()&&!confirm('放弃未保存的退款修改？')){
   event.preventDefault();event.stopImmediatePropagation();
  }
 };
 modal.addEventListener('cancel',guard,true);
 modal.addEventListener('click',guard,true);
 modal.addEventListener('close',()=>{
  modal.removeEventListener('cancel',guard,true);
  modal.removeEventListener('click',guard,true);
 },{once:true});
 form.onsubmit=event=>{
  event.preventDefault();
  if(!modal.open||submit.disabled)return;
  try{
   ensureEditorFresh(snapshot);
   const input=new FormData(form),next=structuredClone(data);
   const item={...record,date:input.get('date'),received:input.get('received'),
    amount:cents(readMoney(input.get('amount'),false)),after:input.get('after')==='1',
    category:input.get('category'),channel:input.get('channel'),note:input.get('note'),included:input.has('included')};
   next.purchaseRefunds??=[];
   if(record)next.purchaseRefunds[index]=item;
   else next.purchaseRefunds.push(item);
   validateRefunds(next);
   submit.disabled=true;
   if(commitFinance(next))modal.close();
   else throw Error('退款未保存，修改已保留。');
  }catch(problem){
   submit.disabled=false;
   error.textContent=problem.message;error.scrollIntoView({block:'nearest'});
  }
 };
 modal.showModal();fields.scrollTop=0;
}

function datePage(){
 const p=mobileDailySpendingSeries(day,1)[0],record=dailyBalanceFor(day);
 const checkpoint=consumptionRecord(day.slice(0,7),data,'daily');
 const formal=[checkpoint?.mid,checkpoint?.end].some(x=>x?.date===day&&consumptionBalanceTotal(x.balances,'daily')!==null);
 const flow=consumptionEventTotals(consumptionEvents(day.slice(0,7),data,'daily'),day,day);
 const adjustments=[['收入拨入',flow.income],['转入',flow.transferIn],['日常消费卡转出',flow.cardOut],
  ['垫付',flow.advance],['报销到账',flow.refunded],['确认自付',flow.selfPaid],
  ['退款到账校正',flow.refundReceived],['原消费退款冲减',flow.refundOffset]].filter(([,v])=>v).map(([k,v])=>row(k,amt(v))).join('');
 return header(day)+hero('日常花费（元）',label(p))+box('计算依据',
 row(day.endsWith('-01')?'月初余额':'前日余额',amt(p.opening))+row(formal?'正式盘点余额':'当日余额',amt(p.end))+
 (formal&&record?row('每日实录',amt(record.amountCents)):'')+
 adjustments+row('特殊支出',amt(specialSum(day,day,data)))+
 '<p>同日以正式盘点为准。退款按原消费日冲减，到账金额用于校正余额差额。</p>')+
 (record?.channelCents?box('余额明细',dailyBalanceChannels.map(([key,name])=>row(channelIcon(key)+name,amt(record.channelCents[key]))).join('')):'')+
 btn('edit:'+day,(record?'修改':'补录')+'当日余额','primary')+
 (p.opening===null?(day.endsWith('-01')?'<p>请在电脑完善月初余额并同步</p>':btn('edit:'+shiftDay(day,-1),'补录前日余额','notice')):'');
}
const byDate=(a,b)=>a.date.localeCompare(b.date);
function income(m){
 const {expected,remaining}=monthlyIncomeProgress(m);
 const fixed=data.incomes.reduce((s,x)=>s+cents(planMonthStatus(x,m).actual),0);
 const pending=forecastIncomeEvents(m).filter(x=>x.name.endsWith('（待收）')).sort(byDate);
 const receipts=data.incomeReceipts.filter(receiptIsReceived).flatMap(x=>receiptIncomeParts(x).filter(p=>p.month===m).map(p=>row(safe(x.name),amt(p.countedCents),x.date+' 到账 · 归属 '+m)));
 const yearly=months(m.slice(0,4)+'-01',12).map(month=>monthlyCountedIncome(month));
 const next=pending.find(x=>x.date>=today());
 return box('固定收入',row('固定应收',num(expected))+row('固定待收',num(remaining))+
 row('收款进度',expected&&!window.maskAmounts?(fixed/cents(expected)*100).toFixed(1)+'%':'—')+
 row('下一笔预计到账',next?num(next.amount):'—',next?next.date+' '+safe(next.name):''))+
 box('已收 · 按归属计入',receipts.join(''))+
 box('待收',pending.map(x=>row(safe(x.name),num(x.amount),x.date+' 预计')).join(''))+
 '<section>'+more('补贴明细 · 全部',data.subsidies.map(x=>row(safe(x.name),num(x.amount),(x.start||x.date||'')+(x.received?' 已到账':' 待到账'))).join(''))+
 more(m.slice(0,4)+' 年收入',row('年度合计',yearly.some(x=>x!==null)?amt(yearly.reduce((s,x)=>s+(x||0),0)):'—')+yearly.map((v,i)=>row((i+1)+' 月',amt(v))).join(''))+'</section>';
}
const sheet=document.getElementById('accountSheet');
const snapshot=m=>m===current()?savingsSnapshot():savingsSnapshot(data,monthEnd(m));
const accountGlyph=a=>accountIcon(a.name)||cardIcon;
const yuan=c=>c===null||window.maskAmounts?amt(c):'¥'+amt(c);
function savings(m){
 const states=snapshot(m);
 const groups=[false,true].map(special=>{
  const items=data.deposits.map((a,i)=>{
   const state=states.get(a);
   if(state.repaymentOnly!==special)return '';
   return btn('account:'+i,accountGlyph(a)+'<span class="accountName">'+safe(accountLabel(a))+'</span><b>'+yuan(state.balance)+'</b>'+icon(5),'account');
  }).join('');
  return items?'<h3 class="groupTitle">'+(special?'还款专用':'普通账户')+'</h3><section class="accounts">'+items+'</section>':'';
 }).join('');
 const points=mobileSavingsHistory(m,savingsMode);
 const trend=insightChart(points,[{style:'savings',values:points.map(point=>point.value),dots:true}],
  {key:'value',action:'savings-point',label:'净存款'});
 return '<section class="net">'+hero('净存款（元）',num(totals(m)[1]))+'</section>'+
  box('净存款变化',choice('savings-mode',[['day','日'],['month','月']],savingsMode,'净存款时间范围')+
   trend+chartDateChoice(points,'value','savings-point','','查看变化明细'))+(groups||'<p>暂无账户</p>');
}
function savingsChangePage(){
 const report=mobileSavingsChange(savingsDate,savingsMode);
 const names=new Map(data.deposits.map(account=>[account.id,accountLabel(account)]));
 const flowName=entry=>({
  transfer:entry.direction>0?'互转转入':'互转转出','income-allocation':'收入分配存入','debt-payment':'还款扣款',
 })[entry.kind]||(entry.direction>0?'存入':'取用');
 const journal=(entries,withAccount=false)=>entries.map(entry=>
  row(safe(withAccount?(names.get(entry.accountId)||'账户'):flowName(entry)),signedAmt(entry.direction*cents(entry.amount)),
   entry.date+' · '+safe(entry.purpose||flowName(entry)))).join('');
 const accountCard=({account,opening,closing,change,reasons,entries})=>'<article class="savings-account-change"><h3>'+
  accountGlyph(account)+safe(accountLabel(account))+'</h3><dl class="savings-change-values">'+
  `<div><dt>期初计入</dt><dd>${amt(opening)}</dd></div><div><dt>期末计入</dt><dd>${amt(closing)}</dd></div>
   <div><dt>变化</dt><dd>${signedAmt(change)}</dd></div></dl>`+
  (reasons.length?'<small>'+reasons.join(' · ')+'</small>':'')+
  (entries.length?more('账户关联流水',journal(entries)):'')+'</article>';
 const changed=report.accounts.filter(item=>item.change!==0||item.reasons.length||item.entries.length);
 const unchanged=report.accounts.filter(item=>!changed.includes(item));
 const reserves=report.reserves.map(entry=>row(safe(names.get(entry.accountId)||'账户')+' · 还款预留',
  signedAmt(cents(entry.amount)),entry.date)).join('');
 return header('净存款变化')+hero('净变化（元）',signedAmt(report.change),report.from===report.date?report.date:report.from+' 至 '+report.date)+
  box('计入净存款',row('期初净存款',amt(report.opening))+row('期末净存款',amt(report.closing)))+
  box('账户归因',(changed.map(accountCard).join('')||'<p>该时段计入金额没有变化。</p>')+
   (unchanged.length?more('未变化账户',unchanged.map(accountCard).join('')):''))+
  '<section>'+more('查看全部关联流水',journal(report.movements,true)+reserves)+'</section>';
}
function showAccount(index){
 const a=data.deposits[index];if(!a||sheet.open)return;
 const state=snapshot(period).get(a);
 const journal=data.depositEntries.filter(x=>x.accountId===a.id&&x.date.startsWith(period)).reverse().sort((a,b)=>byDate(b,a));
 sheet.innerHTML='<div class="grab"></div><header>'+accountGlyph(a)+'<h2 id="accountTitle">'+safe(accountLabel(a))+'</h2>'+btn('dismiss','关闭')+'</header>'+
 hero((period===current()?'当前余额':period+' 月末余额')+'（元）',amt(state.balance))+
 (state.reserved?row('还款预留',yuan(state.reserved)):'')+
 '<h3>'+period+' · 账户变动</h3><div class="journal">'+
 (journal.map(x=>row(x.date,window.maskAmounts?'••••':(x.direction>0?'+':'−')+yuan(cents(x.amount)),x.voided?'已撤销':safe(x.purpose||x.name||(x.direction>0?'存入':'取用')))).join('')||'<p>本月暂无变动</p>')+'</div><small>'+clock()+'</small>';
 sheet.showModal();sheet.scrollTop=0;
}
sheet.addEventListener('click',e=>{if(e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top)sheet.close()});
sheet.addEventListener('close',()=>{if(!sheet.open)sheet.replaceChildren()});

function debts(m){
 const plan=monthlyRepaymentProgress(m),next=months(m,2)[1],all=[...data.debts].sort(byDate);
 const list=rows=>rows.map(x=>row(accountIcon(x.name)+safe(x.name),num(x.amount),x.date+' · '+(x.paid?'已还':x.date<today()?'逾期':x.date===today()?'今日到期':x.date<=shiftDay(today(),7)?'近期到期':'待还'))).join('');
 return box('当月还款',row('应还',num(plan.expected))+row('已还',num(plan.paid)))+
 box('到期明细',list(all.filter(x=>x.date.startsWith(m))))+
 '<section>'+more('下月预计还款 · '+num(monthlyRepaymentProgress(next).remaining),list(all.filter(x=>!x.paid&&x.date.startsWith(next))))+
 more('全部剩余待还 · '+amt(all.reduce((s,x)=>s+(x.paid?0:cents(x.amount)),0)),list(all.filter(x=>!x.paid)))+more('全部分期',list(all))+'</section>';
}
function finance(i){
 const title=['收入','存款','还款'][i];
 if(i===1)return header(title)+savings(period);
 return header(title)+hero(overview[i].replace('本月','当月')+'（元）',num(totals(period)[i]),period+(i===1&&period===current()?' · 当前账户快照':' · 全月')+'<br>'+clock())+[income,savings,debts][i](period);
}
function mine(){
 const choice=localStorage.getItem(themeKey)||'';
 return '<header><h2>我的</h2></header>'+box('坚果云 · '+(window.syncReady?'已配置':'未连接'),'<small>'+clock()+'</small><p role="status">'+safe(window.maskAmounts&&failure?'同步异常，请重试':status)+'</p>'+btn('sync',syncBusy?'同步中…':!window.syncReady?'连接坚果云':failure?'重试同步':'立即同步','primary'))+
 box('数据管理',item('connection','同步连接与自动同步')+item('backup','备份与恢复')+item('data-check','数据检查'))+
 box('偏好设置',item('reminder','每日余额提醒')+
 '<label>外观<select id="theme">'+[['','跟随系统'],['light','浅色'],['dark','深色']].map(([v,s])=>'<option value="'+v+'" '+(choice===v?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
 item('privacy','金额隐私',window.maskAmounts?'已隐藏':'已显示'))+
 box('关于',item('updates','检查更新',updateState.status==='available'?'有新版本':'v'+APP_VERSION)+item('notes','更新日志')+item('about','关于余量'));
}
const historyExports=[[BEFORE_UPDATE,'2.5','exportBeforeUpdate'],[KEY+'-before-v271','2.7.1','exportBefore271'],[KEY+'-before-v272','2.7.2','exportBefore272'],[KEY+'-before-v280','2.8','exportBefore280']]
 .filter(([key])=>localStorage.getItem(key)).map(([,v,fn])=>'<button onclick="'+fn+'()">导出 v'+v+' 更新前备份</button>').join('');
const settings={
 connection:['同步连接',`<label>自动同步<input type="checkbox" id="autoSync" onchange="localStorage.setItem('yuliang-auto-sync',this.checked)"></label>
 <p>启动时、每 5 分钟及保存后约 30 秒同步完整账本。云端数据未做端到端加密。</p>
 WebDAV 地址<input aria-label="WebDAV 地址" id="davServer" type="url" value="https://dav.jianguoyun.com/dav/">
 坚果云账号<input aria-label="坚果云账号" id="davUser" autocomplete="off">
 应用密码<input aria-label="应用密码" id="davPassword" type="password" autocomplete="new-password">
 <p id="davFeedback" role="status"></p><button class="primary" onclick="saveSyncConfig()">保存配置</button>
 <button onclick="testSync()">测试连接</button><button onclick="disconnectSync()">断开连接</button>`],
 backup:['备份与恢复','<button class="primary" onclick="backup()">导出完整备份</button><button onclick="restore.click()">从备份恢复</button><p>恢复会覆盖当前账本，建议先导出备份。</p>'+(historyExports?more('历史备份',historyExports):'')],
 reminder:['每日余额提醒','<div id="balanceReminderSettings" hidden></div>'+(window.AndroidBalanceReminder?'':'请在 Android 应用内设置提醒时间。')],
 updates:['检查更新',updatePanel()],
 notes:['更新日志','<h3>v5.0.4</h3><p>新增余额录入实时预估、数据检查、累计消费进度和净存款变化归因。</p><h3>v5.0.3</h3><p>消费退款按原消费日冲减，兼容 Windows v3.2.14。</p><h3>v5.0.2</h3><p>存款、还款和余额录入支持本地品牌图标。</p>'],
 about:['关于余量','<h2>余量</h2><p>Android v'+APP_VERSION+'</p><p>手机记录日常余额，电脑管理完整账本。</p><small>微信、支付宝图标来自 Simple Icons。银行及还款品牌图标沿用 Windows 版的本地资源。</small>']
};
function drawNav(){
 nav.hidden=!!detail||storageLoadFailed;
 nav.innerHTML=titles.map((s,i)=>btn('tab:'+i,icon(i)+s+(i===2&&failure?'<i aria-label="同步异常"></i>':''),i===tab?'active':'')).join('');
 nav.children[tab].setAttribute('aria-current','page');
}
function fit(){
 for(const node of document.querySelectorAll('.hero strong,.pair b,.row b,.item small')){
   node.style.fontSize='';
   const size=parseFloat(getComputedStyle(node).fontSize);
   if(/[0-9]/.test(node.textContent)){
    let px=size;
    while(px>14&&node.offsetHeight>px*1.7){px-=1;node.style.fontSize=px+'px'}
   }
 }
 const group=document.querySelector('.quick');
 if(group){
  group.classList.remove('stack');
  if([...group.querySelectorAll('b')].some(b=>b.scrollWidth>b.clientWidth||b.offsetHeight>parseFloat(getComputedStyle(b).fontSize)*1.7))group.classList.add('stack');
 }
}
render=function(){
 content.classList.toggle('home',!detail&&!tab&&!storageLoadFailed);
 content.classList.toggle('savings-attribution',detail==='savings-change');
 if(sheet.open)sheet.close();
 drawNav();
 if(storageLoadFailed){content.innerHTML=box('账本读取失败','已暂停保存和同步。<button onclick="restore.click()">从完整备份恢复</button>');return}
 if(Object.hasOwn(settings,detail)){
  const [name,body]=settings[detail];
  content.innerHTML='<header>'+btn('back',icon(4),'back','返回')+'<h2>'+name+'</h2></header><section>'+body+'</section>';
  if(detail==='connection')loadSyncConfig();
  if(detail==='updates')renderUpdateStatus();
 }else if(detail==='refunds')content.innerHTML=refundsPage();
 else if(detail==='special-expenses')content.innerHTML=specialExpensesPage();
 else if(detail==='data-check')content.innerHTML=ledgerReviewPage();
 else if(detail==='savings-change')content.innerHTML=savingsChangePage();
 else content.innerHTML=detail==='day'?datePage():detail?finance(Number(detail)): [home,statsPage,mine][tab]();
 fit();
 document.querySelectorAll('.plot').forEach(el=>el.scrollLeft=el.scrollWidth);
 window.refreshBalanceReminder?.();
};
function back(){
 const dlg=document.activeElement?.closest('dialog[open]')||document.querySelector('dialog[open]');
 if(dlg){if(dlg.dispatchEvent(new Event('cancel',{cancelable:true})))dlg.close();return true}
 const expanded=Array.from(content.querySelectorAll('details[open]')).at(-1);
 if(expanded){expanded.open=false;return true}
 if(detail==='savings-change'){detail='1';render();scrollTo(0,savingsOffset);return true}
 if(detail){detail='';render();scrollTo(0,offset);return true}
 if(tab){tab=0;render();scrollTo(0,0);return true}
 return false;
}
window.mobileBack=back;
modal.addEventListener('close',()=>{if(!modal.open){delete modal.dataset.editor;fields.replaceChildren();document.getElementById('dailyBalanceTotal').textContent='';document.getElementById('dailySpendingEstimate').textContent='';form.onsubmit=null}});
modal.onclick=e=>{if(e.target===modal)back()};
function chooseChartDate(key,date){
 if(!validDate(date)||date>today())return;
 if(key==='progress-point'&&tab===1&&!detail){progressDate=date;render();return}
 if(key==='savings-point'&&detail==='1'){
  savingsDate=date;savingsOffset=scrollY;detail='savings-change';render();scrollTo(0,0);
 }
}
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-go]');if(!target)return;
 const [key,arg]=target.dataset.go.split(':');
 if(key==='progress-point'||key==='savings-point')return chooseChartDate(key,arg);
 if(key==='analysis'&&['categories','daily','progress'].includes(arg)){analysisView=arg;render();return}
 if(key==='savings-mode'&&['day','month'].includes(arg)){savingsMode=arg;render();return}
 if(key==='account'&&detail==='1')return showAccount(Number(arg));
 if(key==='dismiss')return sheet.close();
 if(key==='privacy')return window.togglePrivacy();
 if(key==='back'){content.querySelectorAll('details').forEach(el=>el.open=false);return back()}
 if(key==='sync'&&window.syncReady)return syncNow();
 if(key==='edit'&&validDate(arg)&&arg<=today())return openDailyBalanceLog(arg);
 if(detail==='refunds'){
  if(key==='refund-scope'){
   refundAll=arg==='all';render();return;
  }
  if(key==='refund-new'||key==='refund-edit'||key==='refund-delete'){
   try{
    ensureEditorFresh(refundListSnapshot);
    if(key==='refund-new')return openRefundEditor();
    const index=Number(arg);
    if(!Number.isInteger(index)||!data.purchaseRefunds?.[index])return;
    if(key==='refund-edit')return openRefundEditor(index);
    if(syncBusy||!confirm('删除这笔退款并恢复原消费统计？'))return;
    const next=structuredClone(data);
    next.purchaseRefunds.splice(index,1);
    commitFinance(next);
   }catch(problem){alert(problem.message);render()}
   return;
  }
 }
 if(key==='range'||key==='metric'){
  const before=document.querySelector('.plot')?.scrollLeft;
  if(key==='range'&&['0','7','30'].includes(arg))range=+arg;
  if(key==='metric'&&['spent','end'].includes(arg))metric=arg;
  render();
  if(key==='metric'&&before!==undefined)document.querySelector('.plot').scrollLeft=before;
  return;
 }
 if(key==='seven'||(key==='tab'&&['0','1','2'].includes(arg))){
  tab=key==='seven'?1:+arg;period=current();detail='';range=key==='seven'?7:0;metric='spent';
  if(key==='seven')analysisView='daily';
 }else{
  offset=scrollY;
  if(key==='view'&&['0','1','2'].includes(arg)){detail=arg;period=current()}
  else if(key==='day'&&validDate(arg)&&arg<=today()){detail='day';day=arg}
  else if(tab===1&&(key==='refunds'||key==='special-expenses')){detail=key;refundAll=false}
  else if(key==='data-check')detail=key;
  else if(Object.hasOwn(settings,key)||key==='sync')detail=key==='sync'?'connection':key;
  else return;
 }
 render();scrollTo(0,0);
});
document.addEventListener('change',e=>{
 if(e.target.dataset.chartDate)chooseChartDate(e.target.dataset.chartDate,e.target.value);
 if(e.target.id==='period'&&validMonth(e.target.value)&&e.target.value<=current()){period=e.target.value;render()}
 if(e.target.id==='theme'){localStorage.setItem(themeKey,e.target.value);theme()}
});
const oldStatus=setSyncStatus;
setSyncStatus=message=>{
 oldStatus(message);status=message;failure=/未完成|不同版本|检查同步|失败/.test(message);
 drawNav();
 if(!detail&&tab!==1)render();
};
const finish=closeSync;
closeSync=()=>{finish();if(!detail&&tab===2)render()};

addEventListener('resize',fit);
let last=today();
function rollover(){if(last!==today()){if(period===last.slice(0,7))period=current();last=today();if(!detail||tab!==2)render()}}
document.addEventListener('visibilitychange',rollover);setInterval(rollover,60000);
render();
if(window.AndroidSync&&!storageLoadFailed)nativeCall('/config').then(c=>{
 window.syncReady=!!c.hasPassword;
 setSyncStatus(c.hasPassword?'':'尚未配置同步');
 if(c.hasPassword&&localStorage.getItem('yuliang-auto-sync')==='true')syncNow('','',true);
}).catch(e=>setSyncStatus('检查同步配置失败 · '+e.message));
})();
