const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.argv[2]||process.env.PLAY_URL;
const key='olaf-day-v1';
const done={chapter:3,task:3,stats:[3,2,1,0,2,4],mess:[],seed:42,done:true};
const button=(page,action)=>page.locator('[data-action="'+action+'"]');

async function reports(browser){
 const page=await browser.newPage({acceptDownloads:true});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({key,done})=>localStorage.setItem(key,JSON.stringify(done)),{key,done});
 await page.goto(url);
 await button(page,'continue').click();
 await button(page,'report').click();
 await page.evaluate(()=>{
  const original=HTMLCanvasElement.prototype.toBlob;
  window.reports=[];
  HTMLCanvasElement.prototype.toBlob=function(callback){
   const canvas=this;
   original.call(canvas,blob=>window.reports.push(()=>callback(blob)));
  };
  window.downloadCount=0;
  const click=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){
   if(this.download==='olaf-daily-report.png')window.downloadCount++;
   return click.call(this);
  };
 });
 const generate=async count=>{
  await button(page,'download').click();
  await page.waitForFunction(count=>window.reports.length===count,count);
 };
 await generate(1);
 await generate(2);
 await page.evaluate(()=>window.reports[0]());
 const staleAfterNewer=await page.evaluate(()=>window.downloadCount);
 const downloadBody=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.reports[1]())]);
 assert.equal(downloadBody[0].suggestedFilename(),'olaf-daily-report.png');
 await generate(3);
 await button(page,'replay').click();
 await page.evaluate(()=>window.reports[2]());
 const countAfterReplay=await page.evaluate(()=>window.downloadCount);
 assert.deepEqual(errors,[]);
 await page.close();
 return {priorCompletedDownload:staleAfterNewer,completedDownloads:countAfterReplay};
}

async function recover(browser,previous){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({key,previous})=>{
  if(previous)localStorage.setItem(key,JSON.stringify(previous));
  window.denyRead=true;
  const get=Storage.prototype.getItem;
  Storage.prototype.getItem=function(keyName){
   if(window.denyRead&&keyName===key)throw new DOMException('Denied fixture read','SecurityError');
   return get.call(this,keyName);
  };
 },{key,previous});
 await page.goto(url);
 await button(page,'start').tap();
 await page.evaluate(()=>{window.denyRead=false;});
 const available=await button(page,'save-retry').count();
 if(available)await button(page,'save-retry').tap();
 const raw=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 assert.deepEqual(errors,[]);
 await page.close();
 return {available,raw};
}

async function replacementConsent(browser){
 const context=await browser.newContext();
 await context.addInitScript(({key,done})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(done));
 },{key,done});
 const page=await context.newPage();
 await page.goto(url);
 let asked=false;
 page.once('dialog',async dialog=>{asked=/replace the saved day/.test(dialog.message());await dialog.dismiss();});
 await button(page,'start').click();
 assert(asked,'Start must ask before replacing a valid checkpoint');
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),done);
 await button(page,'continue').click();
 await button(page,'report').waitFor();
 await context.close();
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 let report,empty,protectedSave;
 try{
  report=await reports(browser);
  empty=await recover(browser,null);
  protectedSave=await recover(browser,done);
  try { await replacementConsent(browser); } catch(error) {
   console.log(JSON.stringify({report,empty,protectedSave},null,2));
   throw error;
  }
 }finally{await browser.close();}
 console.log(JSON.stringify({report,empty,protectedSave},null,2));
 assert.deepEqual(report,{priorCompletedDownload:1,completedDownloads:3});
 assert.equal(empty.available,1);
 assert.equal(empty.raw.chapter,0);
 assert.equal(protectedSave.available,1);
 assert.deepEqual(protectedSave.raw,done);
})().catch(error=>{console.error(error);process.exitCode=1;});
