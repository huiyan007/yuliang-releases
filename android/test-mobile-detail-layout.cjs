const {test}=require('./trio-harness.cjs');
test(async function details({p,width,go,assert,seed,snap}){
 await seed();
 await p.evaluate(()=>{
  data.deposits.push({name:'还款专用长名称'.repeat(5),id:'z',amount:12345678.9,cardLast4:'0721',repaymentOnly:true});
  data.incomeReceipts=[{name:'年终收入',date:'2026-12-09',received:true,amount:998740000,allocations:[]}];
  data.incomes.push({id:'other',name:'零金额计划',amount:0,day:5});
  data.debts.push({name:'逾期账单',id:'old',date:'2026-12-01',paid:false,amount:2100});
  document.documentElement.style.fontSize='135%';render()
 });
 for(let i=0;i<3;i++){
  const value=await p.locator('.quick b').nth(i).innerText();
  await go('view:'+i);
  assert.equal(await p.innerText('.hero strong'),value);
  for(const summary of await p.locator('summary').all())await summary.click();
  assert.match(await p.innerText('main'),[/998,740,000\.00/,/12,345,678\.90/,/逾期账单/][i]);
  assert.doesNotMatch(await p.innerText('main'),/确认还款|编辑|录入|新增|排序|删除|NaN|Infinity/);
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('main strong,main b,main summary')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+1).map(x=>x.textContent)),[]);
  await snap('expanded'+i);await go('back');
 }
},[320,360,393,412]);
