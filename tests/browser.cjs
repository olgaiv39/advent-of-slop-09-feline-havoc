const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');
const url=process.env.PLAY_URL||'http://127.0.0.1:4173/advent-of-slop-09-feline-havoc/';
const capture=process.env.CAPTURE==='1';
const captureDir=process.env.QA_DIR||'qa-output/browser-candidate';
const capturePath=name=>join(captureDir,name);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 const errors=[];
 try{
  if(capture)await fs.mkdir(captureDir,{recursive:true});
  async function open(w,h,mobile=false,save){
   const p=await browser.newPage({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
   p.on('pageerror',e=>errors.push(String(e)));
   p.on('console',e=>{if(e.type()==='error')errors.push(e.text()+' '+e.location().url);});
   if(save)await p.addInitScript(checkpoint=>{
    const key='olaf-day-v1';
    localStorage.setItem(key,JSON.stringify(checkpoint));
    const get=Storage.prototype.getItem, set=Storage.prototype.setItem;
    Storage.prototype.getItem=function(key){
     if(window.blockSaveRead&&key==='olaf-day-v1')throw Error('fixture read denied');
     return get.call(this,key);
    };
    Storage.prototype.setItem=function(key,value){
     if(window.blockSaveWrite&&key==='olaf-day-v1')throw Error('fixture write denied');
     return set.call(this,key,value);
    };
   },save);
   await p.clock.install();await p.goto(url,{waitUntil:'networkidle'});return p;
  }
  const act=(p,id)=>p.locator('[data-action='+id+']');
  const desktop=await open(1440,900);
  await desktop.getByRole('button',{name:'Share',exact:true}).click();
  await desktop.getByRole('link',{name:/LinkedIn/}).waitFor();await desktop.keyboard.press('Escape');
  const share=desktop.getByRole('button',{name:'Share',exact:true});
  const copy=desktop.getByRole('button',{name:'Copy link',exact:true});
  const copied=desktop.getByRole('button',{name:'Link copied',exact:true});
  const copyStatus=desktop.locator('advent-badge [role="status"]');
  await desktop.evaluate(()=>{
   window.clipboardWrites=[];
   window.testClipboard={writeText(text){
    return new Promise((resolve,reject)=>window.clipboardWrites.push({
     text, succeed:resolve, fail:()=>reject(new DOMException('Fixture denied','NotAllowedError')),
    }));
   }};
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:window.testClipboard});
  });
  const finishCopy=(index,result)=>desktop.evaluate(async ([index,result])=>{
   const write=window.clipboardWrites[index];
   write[result]();
  },[index,result]);
  await share.click();
  await copy.click();
  assert.equal(await desktop.evaluate(()=>window.clipboardWrites[0].text),new URL(url).origin+new URL(url).pathname);
  await finishCopy(0,'succeed');
  await copied.waitFor();

  await copied.click();
  await finishCopy(1,'fail');
  await copy.waitFor();
  await copyStatus.filter({hasText:'Could not copy the link.'}).waitFor();
  await copy.click();
  await finishCopy(2,'succeed');
  await copied.waitFor();
  assert.equal(await copyStatus.textContent(),'');

  await desktop.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined}));
  await copied.click();
  await copyStatus.filter({hasText:'Could not copy the link.'}).waitFor();
  await copy.waitFor();
  await desktop.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:window.testClipboard}));

  await copy.click();
  await copy.click();
  await finishCopy(4,'succeed');
  await copied.waitFor();
  await finishCopy(3,'fail');
  assert.equal(await copyStatus.textContent(),'');
  await copied.waitFor();

  await copied.click();
  await copy.click();
  await finishCopy(6,'fail');
  await copyStatus.filter({hasText:'Could not copy the link.'}).waitFor();
  await finishCopy(5,'succeed');
  await copy.waitFor();
  assert.match(await copyStatus.textContent(),/Could not copy the link/);
  await desktop.keyboard.press('Escape');
  await act(desktop,'start').click();
  await desktop.locator('#room').selectOption('-1');
  if(capture)await desktop.screenshot({path:capturePath('overview.jpg'),quality:86});
  await act(desktop,'task').click();
  await desktop.clock.runFor(5200);
  const stride=await desktop.locator('[data-cat]').getAttribute('transform');
  await desktop.clock.runFor(280);
  assert.notEqual(await desktop.locator('[data-cat]').getAttribute('transform'),stride);
  if(capture)await desktop.screenshot({path:capturePath('moving.jpg'),quality:86});
  await desktop.clock.runFor(20600);
  assert.match(await desktop.locator('#caption').textContent(),/morsel|innocent/);
  const state=()=>desktop.evaluate(()=>JSON.parse(localStorage.getItem('olaf-day-v1')));
  assert.equal((await state()).stats[1],1);
  await act(desktop,'pause').click();const pos=await desktop.locator('[data-cat]').getAttribute('transform');
  await desktop.clock.runFor(2000);assert.equal(await desktop.locator('[data-cat]').getAttribute('transform'),pos);
  await act(desktop,'pause').click();
  await desktop.locator('#room').selectOption('-2');
  await act(desktop,'olaf').click();await act(desktop,'cuddle').click();
  for(let i=0;i<15&&!(await desktop.locator('#cuddle-shot').isVisible());i++)await desktop.clock.runFor(760);
  await desktop.locator('#cuddle-shot').waitFor();
  if(capture)await desktop.screenshot({path:capturePath('cuddle.jpg'),quality:86});
  await act(desktop,'end-cuddle').click();await desktop.clock.runFor(12000);
  assert((await state()).stats[5]>=1);
  for(let i=0;i<14;i++){
   await act(desktop,'task').click();await desktop.clock.runFor(24500);
   if(i===3&&capture){
      await desktop.locator('#room').selectOption('2');
      await desktop.clock.runFor(650);
      await desktop.screenshot({path:capturePath('gameplay.jpg'),quality:86});
      await desktop.locator('#room').selectOption('-2');
    }
  }
  await act(desktop,'report').waitFor();
  await desktop.locator('.evening > img').first().evaluate(img=>img.decode());
  if(capture)await desktop.screenshot({path:capturePath('finale.jpg'),quality:85});
  await act(desktop,'memory').click();
  await desktop.getByText('He used to fit in a little cardboard box.',{exact:false}).waitFor();
  await desktop.locator('.memory > img').evaluate(img=>img.decode());
  if(capture)await desktop.screenshot({path:capturePath('memory.jpg'),quality:86});
  await act(desktop,'report').click();
  await desktop.getByText('Times forgiven: Every single time.').waitFor();
  const [down]=await Promise.all([desktop.waitForEvent('download'),act(desktop,'download').click()]);
  const data=await fs.readFile(await down.path());assert.equal(data.readUInt32BE(16),1400);assert.equal(data.readUInt32BE(20),1000);
  if(capture)await fs.writeFile(capturePath('report.png'),data);
  await desktop.reload();await act(desktop,'continue').click();await act(desktop,'report').waitFor();
  const mobile=await open(390,844,true);
  await act(mobile,'start').tap();await mobile.locator('#room').selectOption('0');
  await mobile.clock.runFor(6000);await act(mobile,'olaf').tap();await act(mobile,'play').tap();
  assert.match(await mobile.locator('#caption').textContent(),/innocent|looks up/);
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(capture)await mobile.screenshot({path:capturePath('mobile.jpg'),quality:85});
  mobile.once('dialog',d=>d.accept());await act(mobile,'restart').tap();
  await mobile.getByRole('heading',{name:'Make tea',exact:true}).waitFor();
  const social=await open(1200,630);
  if(capture)await social.screenshot({path:capturePath('preview.png')});
  const response=await social.request.get(new URL('preview.png',url).href);
  assert(response.ok());
  const png=await response.body();
  assert.equal(png.readUInt32BE(16),1200);
  assert.equal(png.readUInt32BE(20),630);
  async function savedPage(checkpoint, mobile=false){
   return open(mobile?390:1440,mobile?844:900,mobile,checkpoint);
  }
  const fixture={chapter:0,task:0,stats:[0,0,0,0,0,0],mess:[],seed:42};
  const recovery=await savedPage({...fixture,chapter:1,task:2,hunger:'bad',done:true,
   mess:[{toString:null,valueOf:null},'crumbs','constructor']});
  await recovery.evaluate(()=>{window.blockSaveRead=true;});
  await act(recovery,'continue').click();
  await recovery.getByRole('heading',{name:'Make lunch',exact:true}).waitFor();
  assert.match(await recovery.locator('#save-status').textContent(),/temporarily inaccessible/);
  await recovery.evaluate(()=>{window.blockSaveRead=false;window.blockSaveWrite=true;});
  await act(recovery,'olaf').click();
  await act(recovery,'care').click();
  await act(recovery,'secure').click();
  assert.match(await recovery.locator('#save-status').textContent(),/could not be saved/);
  assert.equal(await recovery.evaluate(()=>JSON.parse(localStorage.getItem('olaf-day-v1')).hunger),'bad');
  await recovery.evaluate(()=>{window.blockSaveWrite=false;});
  await act(recovery,'secure').click();
  const recovered=await recovery.evaluate(()=>JSON.parse(localStorage.getItem('olaf-day-v1')));
  assert.equal(recovered.done,false);
  assert.deepEqual(recovered.mess,['crumbs']);
  assert.equal(recovered.seed,42);
  await recovery.close();

  const replacement=await savedPage({...fixture,version:2});
  await replacement.evaluate(()=>{window.blockSaveWrite=true;});
  replacement.once('dialog',dialog=>dialog.accept());
  await act(replacement,'start').click();
  assert.match(await replacement.locator('#save-status').textContent(),/could not be saved/);
  const newer=JSON.stringify({...fixture,chapter:2,task:2,version:3});
  await replacement.evaluate(raw=>{
   window.blockSaveWrite=false;
   localStorage.setItem('olaf-day-v1',raw);
  },newer);
  await act(replacement,'start').click();
  assert.match(await replacement.locator('#save-status').textContent(),/changed elsewhere/);
  replacement.once('dialog',dialog=>dialog.dismiss());
  await act(replacement,'replace-saved').click();
  assert.equal(await replacement.evaluate(()=>JSON.parse(localStorage.getItem('olaf-day-v1')).version),3);
  assert.equal(await replacement.evaluate(()=>localStorage.getItem('olaf-day-v1')),newer);
  assert.equal(await act(replacement,'start').count(),1);
  await replacement.close();

  const finale=await savedPage({...fixture,chapter:3,task:3,secure:true});
  await act(finale,'continue').click();
  await finale.evaluate(()=>document.activeElement?.blur());
  await finale.keyboard.press('e');
  await finale.clock.runFor(250);
  await act(finale,'task').click();
  await finale.evaluate(()=>document.activeElement?.blur());
  for(let i=0;i<60&&await finale.locator('#activity').isVisible();i++){
   await finale.keyboard.press('e');
   await finale.keyboard.down('e');
   await finale.keyboard.down('e');
   await finale.keyboard.up('e');
   await finale.clock.runFor(450);
  }
  await act(finale,'report').waitFor();
  assert.equal(await finale.evaluate(()=>JSON.parse(localStorage.getItem('olaf-day-v1')).done),true);
  await finale.close();

  const touch=await savedPage(fixture,true);
  await act(touch,'continue').tap();
  await touch.locator('#room').selectOption('-1');
  const tea=touch.locator('[data-object="12"] .target-hit');
  await touch.locator('[data-object="12"]').tap();
  await act(touch,'cancel').waitFor();
  const hit=await tea.boundingBox();
  assert(hit);
  for(let i=0;i<52&&await act(touch,'cancel').isVisible();i++){
   await touch.touchscreen.tap(hit.x+hit.width/2,hit.y+hit.height/2);
   await touch.clock.runFor(260);
  }
  await touch.getByRole('heading',{name:'Feed Olaf',exact:true}).waitFor();
  await touch.close();

  const exporting=await savedPage({...fixture,chapter:3,task:3,done:true,stats:[8,2,0,0,0,1]});
  await act(exporting,'continue').click();
  await act(exporting,'report').click();
  await exporting.evaluate(()=>{
   const NativeImage=window.Image;
   const source=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
   const context=HTMLCanvasElement.prototype.getContext;
   const encode=HTMLCanvasElement.prototype.toBlob;
   const text=CanvasRenderingContext2D.prototype.fillText;
   window.reportText=[];
   window.pendingReportBlobs=[];
   CanvasRenderingContext2D.prototype.fillText=function(value,...args){
    window.reportText.push(value);
    return text.call(this,value,...args);
   };
   window.Image=function(){
    const image=new NativeImage();
    Object.defineProperty(image,'src',{set(value){
     if(window.exportMode==='image')queueMicrotask(()=>image.onerror(new Event('error')));
     else if(window.exportMode==='delay')window.finishReportImage=()=>source.set.call(image,value);
     else source.set.call(image,value);
    }});
    return image;
   };
   HTMLCanvasElement.prototype.getContext=function(...args){
    return window.exportMode==='context'?null:context.apply(this,args);
   };
   HTMLCanvasElement.prototype.toBlob=function(callback,...args){
    if(window.exportMode==='throw')throw Error('fixture encode failure');
    if(window.exportMode==='encode')queueMicrotask(()=>callback(null));
    else if(window.exportMode==='queued')window.pendingReportBlobs.push(success=>{
     if(success)encode.call(this,callback,...args);
     else callback(null);
    });
    else encode.call(this,callback,...args);
   };
  });
  for (const mode of ['context','image','encode','throw']){
   await exporting.evaluate(mode=>{
    window.exportMode=mode;
    document.querySelector('#report-status')?.remove();
   },mode);
   await act(exporting,'download').click();
   await exporting.getByText('The PNG report could not be downloaded. Please try again.').waitFor();
  }
  const reportStatus=exporting.locator('#report-status');
  const exportMode=mode=>exporting.evaluate(mode=>{window.exportMode=mode;},mode);
  const queueExport=async()=>{
   await exportMode('queued');
   await act(exporting,'download').click();
   await exporting.waitForFunction(()=>window.pendingReportBlobs.length===1);
  };
  const settleExport=success=>exporting.evaluate(success=>window.pendingReportBlobs.shift()(success),success);

  await queueExport();
  await exportMode('normal');
  await Promise.all([exporting.waitForEvent('download'),act(exporting,'download').click()]);
  await settleExport(false);
  assert.equal(await reportStatus.count(),0,'An older failure must leave the report clear after a newer download.');

  await queueExport();
  await exportMode('context');
  await act(exporting,'download').click();
  await reportStatus.waitFor();
  await Promise.all([exporting.waitForEvent('download'),settleExport(true)]);
  assert.match(await reportStatus.textContent(),/could not be downloaded/);

  await queueExport();
  await act(exporting,'quiet').click();
  await act(exporting,'report').click();
  await settleExport(false);
  assert.equal(await reportStatus.count(),0,'A new report view must ignore feedback from the previous view.');

  await queueExport();
  await exporting.evaluate(()=>{window.exportMode='delay';window.reportText.length=0;});
  await act(exporting,'download').click();
  await act(exporting,'replay').click();
  await settleExport(false);
  assert.equal(await reportStatus.count(),0);
  const [delayed]=await Promise.all([
   exporting.waitForEvent('download'),
   exporting.evaluate(()=>window.finishReportImage()),
  ]);
  assert.equal(delayed.suggestedFilename(),'olaf-daily-report.png');
  assert((await exporting.evaluate(()=>window.reportText)).includes('Damage   8'));
  const delayedData=await fs.readFile(await delayed.path());
  assert.equal(delayedData.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(delayedData.readUInt32BE(16),1400);
  assert.equal(delayedData.readUInt32BE(20),1000);
  await exporting.close();
  assert.deepEqual(errors,[]);
  console.log('Passed save recovery, repeated keyboard and touch input, report snapshots, export feedback races and clipboard retries.');
  console.log('Passed painted apartment and camera, full day, ignored and redirected mischief, cuddle cut, evening and kitten memory, pause, restart, touch, save, report PNG and sharing.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
