const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.argv[2]||process.env.PLAY_URL;
const key='olaf-day-v1';
const done={chapter:3,task:3,stats:[3,2,1,0,2,4],mess:[],seed:42,done:true};
const button=(page,action)=>page.locator('[data-action="'+action+'"]');
const checkpoint=page=>page.evaluate(key=>localStorage.getItem(key),key);
const install=(page,record)=>page.evaluate(([key,raw])=>localStorage.setItem(key,raw),[key,typeof record==='string'?record:JSON.stringify(record)]);
const notice=page=>page.locator('#save-status');
async function secure(page){
 for(const action of ['olaf','care','secure'])await button(page,action).click();
 const saved=await checkpoint(page);
 assert.equal(JSON.parse(saved).secure,true);
 assert.equal(JSON.parse(saved).boredom,.13);
 return saved;
}
async function twoPages(browser,work){
 const context=await browser.newContext();
 try{
  const a=await context.newPage(),b=await context.newPage();
  const errors=[];
  for(const page of [a,b])page.on('pageerror',e=>errors.push(String(e)));
  await work(a,b);
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
async function replay(browser){
 return twoPages(browser,async(a,b)=>{
  await a.goto(url);
  await install(a,done);
  await a.reload();
  await button(a,'continue').click();
  await button(a,'report').click();
  await b.goto(url);
  b.once('dialog',dialog=>dialog.accept());
  await button(b,'start').click();
  const newer=await secure(b);

  for(let i=0;i<2;i++){
   await button(a,'replay').click();
   assert.equal(await checkpoint(b),newer,'Stale replay must preserve newer checkpoint bytes');
   assert.equal(await button(a,'replay').count(),1);
  }
  assert.match(await notice(a).textContent(),/changed elsewhere/);
  a.once('dialog',dialog=>dialog.dismiss());
  await button(a,'replace-saved').click();
  assert.equal(await checkpoint(b),newer);

  const dialogReady=a.waitForEvent('dialog');
  const pending=button(a,'replace-saved').click();
  const review=await dialogReady;
  assert.match(review.message(),/Chapter 1/);
  const completed=JSON.stringify({...done,seed:99});
  await install(b,completed);
  await review.accept();
  await pending;
  assert.equal(await checkpoint(b),completed,'An explicit review cannot replace different bytes');
  await notice(a).filter({hasText:'changed elsewhere'}).waitFor();
  assert.equal(await checkpoint(b),completed);
  assert.equal(await button(a,'replay').count(),1);

  a.once('dialog',dialog=>dialog.accept());
  await button(a,'load-saved').click();
  await button(a,'report').click();
  assert.equal(await checkpoint(a),completed);
  let prompts=0;
  a.on('dialog',dialog=>{prompts++;return dialog.dismiss();});
  await button(a,'replay').click();
  assert.equal(prompts,0,'Uncontested replay remains prompt-free');
  const next=JSON.parse(await checkpoint(a));
  assert.equal(next.chapter,0);
  assert.equal(next.secure,false);
  assert.notEqual(next.seed,99);
 });
}
async function restart(browser){
 return twoPages(browser,async(a,b)=>{
  await a.goto(url);
  await button(a,'start').click();
  const original=await checkpoint(a);
  await b.goto(url);
  await button(b,'continue').click();
  const dialogReady=a.waitForEvent('dialog');
  const pending=button(a,'restart').click();
  const review=await dialogReady;
  const newer=await secure(b);
  await review.accept();
  await pending;
  assert.equal(await checkpoint(b),newer,'Restart must compare the bytes reviewed before opening the dialog');
  await notice(a).filter({hasText:'changed elsewhere'}).waitFor();
  assert.equal(await checkpoint(b),newer);

  const dialogs=[];
  const dismiss=dialog=>{dialogs.push(dialog.message());return dialog.dismiss();};
  a.on('dialog',dismiss);
  for(let i=0;i<2;i++)await button(a,'restart').click();
  a.off('dialog',dismiss);
  assert.deepEqual(dialogs,[],'A stale ordinary Restart must require the explicit recovery path');
  assert.equal(await checkpoint(b),newer);

  await install(b,original);
  for(const action of ['olaf','care','secure'])await button(a,action).click();
  await button(a,'save-retry').click();
  assert.equal(await checkpoint(b),original,'Restoring old bytes does not erase an observed conflict');
  await b.evaluate(key=>localStorage.removeItem(key),key);
  await button(a,'save-retry').click();
  a.once('dialog',dialog=>dialog.accept());
  await button(a,'load-saved').click();
  await notice(a).filter({hasText:'No saved day'}).waitFor();
  await button(a,'save-retry').click();
  assert.equal(await checkpoint(b),null,'No retry resurrects a deleted day');
 });
}
async function protectedRecovery(browser){
 return twoPages(browser,async(a,b)=>{
  await a.addInitScript(()=>{
   const original=Storage.prototype.getItem;
   Storage.prototype.getItem=function(key){
    if(window.denySave&&key==='olaf-day-v1')throw new DOMException('Denied fixture read','SecurityError');
    return original.call(this,key);
   };
  });
  await a.goto(url);
  await button(a,'start').click();
  const original=await checkpoint(a);
  await a.evaluate(()=>{window.denySave=true;});
  await button(a,'restart').click();
  assert.match(await notice(a).textContent(),/could not be read/);
  await a.evaluate(()=>{window.denySave=false;});
  assert.equal(await checkpoint(a),original);
  a.once('dialog',dialog=>dialog.dismiss());
  await button(a,'restart').click();
  assert.equal(await checkpoint(a),original);
  a.once('dialog',dialog=>dialog.accept());
  await button(a,'restart').click();
  await a.waitForFunction(([key,original])=>localStorage.getItem(key)!==original,[key,original]);
  const restarted=await checkpoint(a);
  assert.notEqual(restarted,original);

  await b.goto(url);
  for(const raw of ['{unreadable','{"version":7}']){
   await install(b,raw);
   await button(a,'restart').click();
   assert.equal(await checkpoint(b),raw);
   a.once('dialog',dialog=>dialog.accept());
   await button(a,'load-saved').click();
   await notice(a).filter({hasText:/could not be read|unsupported/}).waitFor();
   await button(a,'restart').click();
   assert.equal(await checkpoint(b),raw,'Failed Load saved day must not grant ownership');
   a.once('dialog',dialog=>dialog.dismiss());
   await button(a,'replace-saved').click();
   assert.equal(await checkpoint(b),raw);
  }
  a.once('dialog',dialog=>dialog.accept());
  await button(a,'replace-saved').click();
  await a.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).chapter===0,key);
  assert.equal(JSON.parse(await checkpoint(b)).chapter,0);
 });
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 try{
  const cases=[replay,restart,protectedRecovery];
  const selected=process.env.OLAF_REPLACEMENT_CASE;
  assert(!selected||cases.some(test=>test.name===selected),'Unknown replacement test case');
  for(const test of cases){
   if(selected&&test.name!==selected)continue;
   await test(browser);
   console.log(test.name+' passed');
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
