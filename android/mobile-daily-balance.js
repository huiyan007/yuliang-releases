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
  const amountAttrs = `type="text" inputmode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" autocomplete="off" required`;
  if(storageLoadFailed||modal.open||syncBusy)return;
  if(window.maskAmounts){
    if(!confirm('录入需要显示金额，是否关闭隐私模式？'))return;
    window.togglePrivacy();
  }
  formTitle.textContent='每日余额';
  fields.innerHTML=`<label>余额日期<input id="dailyBalanceDate" type="date" required max="${today}" value="${esc(date||today)}"></label>
    <div id="dailyBalanceEditor"></div><p id="dailyBalanceError" role="alert"></p>`;
  const dateInput=fields.querySelector('#dailyBalanceDate'), editor=fields.querySelector('#dailyBalanceEditor');
  const error=fields.querySelector('#dailyBalanceError'), total=document.getElementById('dailyBalanceTotal');
  const estimate=document.getElementById('dailySpendingEstimate');
  function showEstimate(day, amount){
    if(amount===null){estimate.textContent='填写后预估';return}
    const point=mobileTrialSpending(day,amount);
    if(point.opening===null){estimate.textContent=day.endsWith('-01')?'缺少月初余额':'缺少前日余额';return}
    const value=money(point.rawSpent/100);
    const notes=[point.formal?'按正式盘点':'',point.rawSpent<0?'请核对入账':'',point.duplicate?'请核对重复报销':''].filter(Boolean);
    estimate.textContent=value+(notes.length?' · '+notes.join('、'):'');
  }
  function showChannels(day,current,legacy=false){
    const prefill=!current && day===today && !dailyBalanceFor(day) && dailyBalanceFor(shiftDay(day,-1))?.channelCents;
    const values=current||prefill;
    const rows=legacy?[['total','旧版合计']]:dailyBalanceChannels;
    editor.innerHTML=rows.map(([key,label])=>`<label class="amountLine"><span>${window.channelIcon(key)}${label}</span><em aria-hidden="true">¥</em>
      <input ${amountAttrs} ${legacy?'id="dailyBalanceAmount"':'data-balance-channel="'+key+'"'} placeholder="0.00" value="${values?(values[key]/100).toFixed(2):''}"></label>`).join('')+
      (legacy?'<button type="button">改为分项录入</button>':prefill?'<small>已带入昨日余额，请核对</small>':'');
    if(legacy)editor.querySelector('button').onclick=()=>{if(discard())showChannels(day)};
    const inputs=Array.from(editor.querySelectorAll('input'));
    function update(){
      const filled=inputs.filter(i=>i.value!=='');
      const submit=document.getElementById('modalSubmit');
      submit.disabled=true;
      if(filled.length!==inputs.length){total.textContent='已填 '+filled.length+'/'+inputs.length;showEstimate(day,null);return}
      try{
        const sum=filled.reduce((n,i)=>n+cents(readMoney(i.value)),0);
        if(sum>cents(consumptionMoneyLimit)||!filled.every(i=>i.validity.valid))throw Error();
        total.textContent=money(sum/100);showEstimate(day,sum);submit.disabled=false;
      }catch{total.textContent='请核对金额';showEstimate(day,null)}
    }
    inputs.forEach((input,index)=>{
      const next=inputs[index+1];
      input.enterKeyHint=next?'next':'done';
      input.onfocus=()=>{input.select();requestAnimationFrame(()=>input.parentElement.scrollIntoView({block:'nearest'}))};
      input.onclick=()=>input.select();
      input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(next)next.focus();else input.blur()}};
      input.oninput=update;
    });
    update();
  }
  function refresh(){
    error.textContent='';editor.replaceChildren();
    const day=dateInput.value;
    if(!validDate(day)||day>today){total.textContent='日期无效';showEstimate(day,null);document.getElementById('modalSubmit').disabled=true;return}
    const old=dailyBalanceFor(day);
    if(old&&!old.channelCents)showChannels(day,{total:old.amountCents},true);
    else showChannels(day,old?.channelCents);
  }
  const fingerprint=()=>Array.from(editor.querySelectorAll('input'),i=>i.value).join('|');
  let dayShown=dateInput.value,initial='',saving=false;
  const discard=()=>fingerprint()===initial||confirm('放弃未保存的余额修改？');
  dateInput.oninput=()=>{
    if(dateInput.value===dayShown)return;
    if(!discard()){dateInput.value=dayShown;return}
    dayShown=dateInput.value;
    refresh(); initial=fingerprint();
  };
  const guard=e=>{
    if(!editor.isConnected||saving)return;
    if(e.type==='click'&&!e.target.closest('#cancelEntry'))return;
    if(!discard()){e.preventDefault();e.stopImmediatePropagation()}
  };
  modal.addEventListener('cancel',guard,true);
  modal.addEventListener('click',guard,true);
  modal.addEventListener('close',()=>{
    if(!modal.open)window.AndroidAppearance?.setBalanceEditorOpen?.(false);
    modal.removeEventListener('cancel',guard,true);
    modal.removeEventListener('click',guard,true);
  },{once:true});
  form.onsubmit = event => {
    event.preventDefault();
    if(saving||!modal.open)return;
    try {
      ensureEditorFresh(snapshot);
      const day = dateInput.value;
      if (!validDate(day) || day > today) throw Error('请填写有效日期。');
      if(!editor.querySelector('input')||!form.checkValidity())throw Error('请核对余额和日期。');
      const record = { ...dailyBalanceFor(day), date: day, amountCents: 0 };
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
        if (!confirm(day+' 已有记录，确认修改？')) return;
      }
      const next = structuredClone(data);
      next.dailyBalances = (next.dailyBalances || []).filter(entry => entry.date !== day)
        .concat(record).sort((a, b) => a.date.localeCompare(b.date));
      saving=true;
      if (commitFinance(next)) modal.close();
      else throw Error('保存失败，输入已保留，请重试。');

    } catch (failure) {
      saving=false;error.textContent = failure.message;
      error.scrollIntoView({ block: 'nearest' });
    }
  };
  refresh(); initial=fingerprint();
  window.AndroidAppearance?.setBalanceEditorOpen?.(true);
  try { modal.showModal(); }
  finally { if(!modal.open)window.AndroidAppearance?.setBalanceEditorOpen?.(false); }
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
