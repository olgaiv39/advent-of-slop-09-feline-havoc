const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require('playwright');
const url=process.env.PLAY_URL||'http://127.0.0.1:4173/advent-of-slop-09-feline-havoc/';
const capture=process.env.CAPTURE==='1';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 const errors=[];
 try{
  if(capture)await fs.mkdir('qa-output',{recursive:true});
  async function open(w,h,mobile=false){
   const p=await browser.newPage({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
   p.on('pageerror',e=>errors.push(String(e)));
   p.on('console',e=>{if(e.type()==='error')errors.push(e.text()+' '+e.location().url);});
   await p.clock.install();await p.goto(url,{waitUntil:'networkidle'});return p;
  }
  const act=(p,id)=>p.locator('[data-action='+id+']');
  const desktop=await open(1440,900);
  await desktop.getByRole('button',{name:'Share',exact:true}).click();
  await desktop.getByRole('link',{name:/LinkedIn/}).waitFor();await desktop.keyboard.press('Escape');
  await act(desktop,'start').click();
  await desktop.clock.runFor(25000);
  assert.match(await desktop.locator('#caption').textContent(),/morsel|innocent/);
  const state=()=>desktop.evaluate(()=>JSON.parse(localStorage.getItem('olaf-day-v1')));
  assert.equal((await state()).stats[1],1);
  await act(desktop,'pause').click();const pos=await desktop.locator('[data-cat]').getAttribute('transform');
  await desktop.clock.runFor(2000);assert.equal(await desktop.locator('[data-cat]').getAttribute('transform'),pos);
  await act(desktop,'pause').click();
  await act(desktop,'olaf').click();await act(desktop,'cuddle').click();await desktop.clock.runFor(18000);
  assert((await state()).stats[5]>=1);
  for(let i=0;i<15;i++){
   await act(desktop,'task').click();await desktop.clock.runFor(24500);
   if(i===4&&capture)await desktop.screenshot({path:'qa-output/gameplay.jpg',quality:85});
  }
  await act(desktop,'report').waitFor();
  if(capture)await desktop.screenshot({path:'qa-output/finale.jpg',quality:85});
  await act(desktop,'report').click();
  await desktop.getByText('Times forgiven: Every single time.').waitFor();
  const [down]=await Promise.all([desktop.waitForEvent('download'),act(desktop,'download').click()]);
  const data=await fs.readFile(await down.path());assert.equal(data.readUInt32BE(16),1400);assert.equal(data.readUInt32BE(20),1000);
  await desktop.reload();await act(desktop,'continue').click();await act(desktop,'report').waitFor();
  const mobile=await open(390,844,true);
  await act(mobile,'start').tap();await mobile.locator('#room').selectOption('0');
  await mobile.clock.runFor(6000);await act(mobile,'olaf').tap();await act(mobile,'play').tap();
  assert.match(await mobile.locator('#caption').textContent(),/innocent|looks up/);
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(capture)await mobile.screenshot({path:'qa-output/mobile.jpg',quality:85});
  mobile.once('dialog',d=>d.accept());await act(mobile,'restart').tap();
  await mobile.getByRole('heading',{name:'Make tea',exact:true}).waitFor();
  const social=await open(1200,630);
  if(capture){const png=await social.screenshot({path:'public/preview.png'});assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);}
  else{const response=await social.request.get(new URL('preview.png',url).href);assert(response.ok());const png=await response.body();assert.equal(png.readUInt32BE(16),1200);}
  assert.deepEqual(errors,[]);
  console.log('Passed full day, ignored and redirected mischief, cuddles, pause, restart, touch, save, report PNG and sharing.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
