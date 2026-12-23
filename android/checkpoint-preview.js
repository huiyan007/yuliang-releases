// Injected inside openConsumptionEditor. Use the submit handler's draft builder without committing.
if(spendingEnabled && !showSpending){
  const preview=document.createElement('section');
  preview.className='yl-preview';
  fields.querySelector('#dailyBalanceCarry').after(preview);
  const current=monthlySpendingDisplay(m).interval;
  const fmt=value=>money(value/100);
  function updatePreview(){
    try{
      const date=fields.querySelector('#consumeDate');
      if(!date.validity.valid)throw Error();
      const draft=checkpointDraft(false);
      const stats=consumptionMonthStats(m,draft,'daily');
      const result=monthlySpendingDisplay(m,draft).interval;
      const item=isMid?stats.first:stats.full||stats.latest;
      if(!item||item.date!==date.value||!result)throw Error();
      const diff=current?result.spent-current.spent:null;
      const open=preview.querySelector('details')?.open;
      preview.innerHTML='<small>'+esc(date.value)+' · '+(stats.full?'结算后':'盘点后')+'本月已花</small><strong>'+fmt(result.spent)+'</strong>'+
        (diff===null?'此前暂无估算':diff===0?'与当前金额一致':'当前 '+fmt(current.spent)+' · '+(diff>0?'增加 ':'减少 ')+fmt(Math.abs(diff)))+
        '<details '+(open?'open':'')+'><summary>查看区间明细</summary>'+
        result.startDate+' 至 '+result.date+'<br>月初余额 '+fmt(stats.openingTotal)+'<br>期间拨入 '+fmt(result.funded)+
        '<br>采用余额 '+fmt(result.balance)+'<br>非消费转出（含在支出中） '+fmt(result.outgoing)+
        '<br>垫付 '+fmt(result.advance)+' · 报销 '+fmt(result.refunded)+' · 自付 '+fmt(result.selfPaid)+'</details>';
    }catch{preview.textContent='请核对月初余额、盘点日期和金额后查看预览。'}
  }
  fields.querySelector('#dailyBalanceCarry button').addEventListener('click',updatePreview);
  for(const input of fields.querySelectorAll('input,select,button')) {
    input.addEventListener(input.tagName==='BUTTON'?'click':'input',updatePreview);
  }
  updatePreview();
}
