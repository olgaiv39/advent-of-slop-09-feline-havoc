import './style.css';
import { apartmentUrl, catSheetUrl, cuddleUrl, eveningUrl, kittenUrl, paintReportCat, paintedCat, paintedOwner, sceneWidth, sceneHeight, type CatPose } from './presentation';
import { depthDefs, depthMask, marksAt, objects, roomBoxes, roomAt } from './stage-map';
import { chapters,incidents,nodes,rooms,route,tasks,type Point } from './world';

const root=document.querySelector<HTMLElement>('#app')!;
const key='olaf-day-v1';
const dedication='Inspired by Olaf, a very real cat my ex and I adopted and raised together, helping him grow into a healthy, energetic little troublemaker.';
const labels=['Damage','Food stolen','Objects knocked over','Escape attempts','Meetings interrupted','Cuddles'];
function fresh(){return {chapter:0,task:0,stats:[0,0,0,0,0,0],mess:[] as string[],seed:Date.now()>>>0,done:false,hunger:.65,energy:.9,boredom:.55,affection:.35,water:false,secure:false};}
type Save=ReturnType<typeof fresh>;
function read():Save|null{
  try {
    const p=JSON.parse(localStorage.getItem(key)??'null');
    if(p&&Number.isInteger(p.chapter)&&p.chapter>=0&&p.chapter<4&&Number.isInteger(p.task)&&p.task>=0&&p.task<tasks[p.chapter]!.length&&Array.isArray(p.stats)&&p.stats.length===6&&p.stats.every(Number.isFinite)&&Array.isArray(p.mess))return {...fresh(),...p};
  }catch{}
  return null;
}
let saved=read(),s=saved??fresh(), view:'cover'|'game'|'quiet'|'report'|'memory'='cover', paused=false, menu=false,sound=false;
let activity='',caption='',time=0,last=0,painted=0,lastDecision=0,chapterTime=0;
let job:{text:string;at:number;left:number;run:()=>void}|null=null;
let attempt:{id:number;at:number}|null=null, recent:number[]=[];
let cling=0,held=false,finishAt=0,focusRoom=-2;
let pickedAt=-1, cuddleAt=-1, awakeAt=-1, sofaAt=-1;
let tab:'company'|'care'='company';
let camera=[0,0,sceneWidth,sceneHeight];
const memory='He used to fit in a little cardboard box.<br>Somehow, he ended up taking up my entire heart.';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
type Actor={x:number;y:number;node:number;path:number[];facing:number;target:number;moving:boolean;speed:number};
function actor(node:number,speed:number):Actor{const [x,y]=nodes[node]!;return {x,y,node,path:[],facing:1,target:node,moving:false,speed};}
let person=actor(16,190),olaf=actor(11,154);
let ctx:AudioContext|undefined,purr:GainNode|undefined,stepBeat=0;
function audioLevel(value:number){if(ctx&&purr)purr.gain.setTargetAtTime(sound&&!document.hidden&&!paused?value:0,ctx.currentTime,.12);}
function note(hz:number){if(!sound||ctx?.state!=='running')return;const o=ctx.createOscillator(),g=ctx.createGain(),now=ctx.currentTime;o.frequency.value=hz;o.type='sine';g.gain.setValueAtTime(.035,now);g.gain.exponentialRampToValueAtTime(.0001,now+.14);o.connect(g).connect(ctx.destination);o.start();o.stop(now+.15);}
async function audio(){sound=!sound;if(sound){try{if(!ctx){ctx=new AudioContext();const o=ctx.createOscillator();o.type='triangle';o.frequency.value=31;purr=ctx.createGain();purr.gain.value=0;o.connect(purr).connect(ctx.destination);o.start();}await ctx.resume();}catch{sound=false;}}else audioLevel(0);update();}
function save(){try{localStorage.setItem(key,JSON.stringify(s));saved=s;}catch{}}
function roll(){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296;}
function go(a:Actor,target:number){
  const first=a.path.length?[a.path[0]!]:[];
  const from=first[0]??a.node;
  a.path=[...first,...route(from,target)];a.target=target;
}
function walk(a:Actor,dt:number){
  const next=a.path[0]; a.moving=next!==undefined;
  if(next===undefined)return;
  const [x,y]=nodes[next]!,dx=x-a.x,dy=y-a.y,d=Math.hypot(dx,dy),delta=a.speed*dt;
  if(Math.abs(dx)>2)a.facing=Math.sign(dx);
  if(d<=delta){a.x=x;a.y=y;a.node=next;a.path.shift();}
  else{a.x+=dx*delta/d;a.y+=dy*delta/d;}
}
const task=()=>tasks[s.chapter]![s.task]!;
const button=(id:string,label:string)=>`<button data-action="${id}" type="button">${label}</button>`;
function cover(){return `<section class="cover"><div><p class="eyebrow">A day at home</p><h1>OLAF!</h1><p class="tag">One apartment. One cat.<br>Absolutely no supervision.</p><div class="actions">${button('start','Start the day')}${saved?button('continue','Continue'):''}${button('help','How to play')}${button('sound',sound?'Sound on':'Sound off')}</div></div></section>`;}
function cinematic(name:string,src:string,description:string,inner:string){
  const breathing=name==='evening'||name==='cuddle'?`<img class="breathing" src="${src}" alt="" aria-hidden="true">`:'';
  return `<section class="cinematic ${name}"><img src="${src}" alt="${description}">${breathing}<div class="scene-copy">${inner}</div></section>`;
}
function world(){
  const hotspots=objects.map(({at,x,y,name})=>`<g class="hotspot" data-object="${at}" transform="translate(${x} ${y})" aria-label="${name}"><title>${name}</title><circle class="target-hit" r="31"/><circle class="target-ring" r="10"/><circle class="target-dot" r="3"/></g>`).join('');
  return `<section class="stage"><div class="set"><svg id="map" viewBox="0 0 ${sceneWidth} ${sceneHeight}" aria-label="Illustrated apartment cutaway" role="group">${depthDefs}<image href="${apartmentUrl}" width="${sceneWidth}" height="${sceneHeight}" preserveAspectRatio="none"/><g id="effects"></g>${hotspots}<g id="actors"></g></svg><div id="cuddle-shot" hidden>${cinematic('cuddle',cuddleUrl,'Olaf cradled in both arms beside the sofa','<p class="eyebrow">A moment with Olaf</p><p id="cuddle-caption"></p>'+button('end-cuddle','Back to the apartment'))}</div></div><p id="caption" role="status"></p></section>`;
}
function mast(){
  return `<header class="mast"><a href="./" aria-label="Olaf home">OLAF!</a><span id="clock"></span><div class="actions">${view==='game'?button('pause','Pause'):''}${button('sound',sound?'Sound on':'Sound off')}</div></header>`;
}
function render(){
  document.body.dataset.view=view;
  if(view!=='game'&&view!=='quiet')audioLevel(0);
  if(view==='quiet'){
    const childhood=new Image();
    childhood.src=kittenUrl;
  }
  camera=[0,0,sceneWidth,sceneHeight];
  if(view==='cover')root.innerHTML=cover();
  else if(view==='quiet')root.innerHTML=mast()+cinematic('evening',eveningUrl,'Olaf asleep against a patterned blanket on a grey sofa in blue television light',`
    <p class="eyebrow">20:36 · A quiet room</p><h1>A little closer</h1><p>White mittens, then a long, slow blink.</p><div class="actions">${button('report','Read the daily report')}${button('memory','A little memory')}</div>`);
  else if(view==='memory')root.innerHTML=mast()+cinematic('memory',kittenUrl,'Olaf as a tiny tabby kitten sitting in a cardboard box lined with a beige towel',`
    <p class="eyebrow">Olaf, a little earlier</p><p class="memory-lines">${memory}</p><div class="actions">${button('quiet','Return to the quiet room')}${button('report','Daily report')}</div>`);
  else if(view==='report')root.innerHTML=`<article class="report"><figure><img src="${eveningUrl}" alt="Olaf settling on the sofa after a busy day"></figure><section><p class="eyebrow">A day with Olaf</p><h1>OLAF’S DAILY REPORT</h1><dl>${labels.map((l,i)=>`<div><dt>${l}</dt><dd>${s.stats[i]}</dd></div>`).join('')}</dl><p class="forgiven">Times forgiven: Every single time.</p><p class="dedication">${dedication}</p><div class="actions">${button('replay','Play again')}${button('quiet','Return to the quiet room')}${button('memory','A little memory')}${button('download','Download PNG report')}</div></section></article>`;
  else root.innerHTML=mast()+`<main class="spread">${world()}<aside><p class="eyebrow" id="chapter"></p><h1 id="objective"></h1><p id="activity" role="status"></p><div class="actions" id="actions"></div><div class="cat-menu" id="cat-menu"></div><label class="rooms">Camera<select id="room"><option value="-2">Follow the action</option><option value="-1">Apartment overview</option>${rooms.map((r,i)=>`<option value="${i}">${r}</option>`).join('')}</select></label><div class="quiet-actions">${button('help','How to play')}${button('restart','Restart')}</div></aside></main>`;
  const cameraControl=root.querySelector<HTMLSelectElement>('#room');if(cameraControl)cameraControl.value=String(focusRoom);
  update();draw();
}
function update(){
  const set=(id:string,text:string)=>{const e=document.getElementById(id);if(e&&e.textContent!==text)e.textContent=text;};
  root.querySelectorAll<HTMLButtonElement>('[data-action=sound]').forEach(b=>b.textContent=sound?'Sound on':'Sound off');
  set('clock',view==='quiet'||view==='memory'?'20:36':['08:10','11:25','15:40','20:15'][s.chapter]!);
  set('chapter',view==='quiet'?'20:36 · A quiet room':`Chapter ${s.chapter+1} · ${chapters[s.chapter]}`);
  set('objective',view==='quiet'?'A little closer':task()[0]);
  set('activity',activity|| (view==='quiet'?'Olaf settles beside you under the blanket.':'Choose an action or tap an object in the apartment.'));
  set('caption',caption);
  const a=document.getElementById('actions');
  const content=view==='quiet'?button('report','Read the daily report'):button('task',task()[0])+(job?button('cancel','Cancel action'):'')+button('olaf','Olaf');
  if(a&&a.innerHTML!==content)a.innerHTML=content;
  const m=document.getElementById('cat-menu');
  const tools=menu&&view==='game'?`<div class="menu-head"><p class="eyebrow">With Olaf</p>${button('company','Company')}${button('care','Care')}</div>
    <div class="actions">${tab==='company'?(held?button('put','Put down'):button('pet','Pet')+button('pick','Pick up'))+button('cuddle','Cuddle')+button('play','Distract with toy'):
      button('feed','Feed')+button('water','Refill water')+button('post','Scratching post')+button('secure','Secure openings')+(s.mess.length?button('clean','Clean up'):'')}</div>`:'';

  if(m&&m.innerHTML!==tools)m.innerHTML=tools;
  const p=root.querySelector<HTMLButtonElement>('[data-action=pause]');if(p)p.textContent=paused?'Resume':'Pause';
}
function draw(){
  const map=document.getElementById('map');if(!map)return;
  const shot=document.getElementById('cuddle-shot')!;
  const elapsed=time-cuddleAt;
  // The held pose plays in the set before cutting closer as Olaf settles.
  const close=held&&cuddleAt>=0&&elapsed>=1.15&&elapsed<8.9;
  shot.hidden=!close;
  if(close){
    shot.dataset.phase=elapsed<3.2?'settling':'purring';
    const line=shot.querySelector('#cuddle-caption')!;
    const text=elapsed<3.2?'A small wriggle. Then he leans into your arms.':'His eyelids soften. The purr stays.';
    if(line.textContent!==text)line.textContent=text;
  }
  const mobile=innerWidth<700, ending=finishAt>0;
  let current=focusRoom>=0?focusRoom:-1;
  if(focusRoom===-2){
    if(ending)current=0;
    else if(held||job?.text==='Settle together'||job?.text==='Pick up Olaf')current=roomAt(person.x,person.y);
    else if(attempt?.at)current=roomAt(olaf.x,olaf.y);
    else if(mobile)current=roomAt(person.x,person.y);
  }
  const target=current>=0?roomBoxes[current]!: [0,0,sceneWidth,sceneHeight];
  camera=camera.map((value,i)=>value+(target[i]!-value)*(reduced?1:.19));
  const viewBox=camera.map(v=>v.toFixed(1)).join(' ');
  if(map.getAttribute('viewBox')!==viewBox)map.setAttribute('viewBox',viewBox);
  const endingPose=sofaAt<0?0:time-sofaAt;
  const posed=attempt?.at?time-attempt.at:0;
  const spring=ending&&sofaAt>=0&&endingPose<.62||!!attempt?.at&&[1,2,7].includes(attempt.id)&&posed>.65&&posed<1.27;
  const flight=spring?(ending?endingPose:posed-.65)/.62:0;
  const up=spring?Math.sin(Math.PI*flight)*27:0;
  const pose:CatPose=held?'held':spring?'jump':ending&&sofaAt>=0?endingPose<2.1?'stretch':'sleep':
    olaf.moving?(attempt?'run':'walk'):attempt?.at&&attempt.id===7&&posed>=1.27?'scratch':
    attempt?.at&&attempt.id===1&&posed>=1.27?'stretch':awakeAt>=0&&time-awakeAt>15?'sleep':'sit';
  const displayX=held?person.x+person.facing*19:olaf.x,displayY=held?person.y-64:olaf.y-(ending&&sofaAt>=0?Math.min(1,endingPose/.57)*22:0);
  const woman=person.moving?'walk':held?'hold':ending||job?.text==='Work at the desk'||job?.text==='Join the video call'?'sit':job?'bend':'stand';
  const layer=(x:number,y:number,svg:string)=>{const mask=depthMask(x,y);return mask?`<g mask="url(#${mask})">${svg}</g>`:svg;};
  const actors=[
    {x:person.x,y:person.y,svg:`<g transform="translate(${person.x} ${person.y}) scale(${person.facing} 1)"><ellipse rx="23" ry="7" fill="#352f2755"/>${paintedOwner(time,woman,reduced||paused)}</g>`},
    {x:displayX,y:held?person.y+1:olaf.y,svg:`<g data-cat="true" role="button" aria-label="Olaf" transform="translate(${displayX} ${displayY})">${held?'':'<ellipse rx="37" ry="7" fill="#352f274c"/>'}<g transform="translate(0 ${-up}) scale(${held?person.facing:olaf.facing} 1)">${paintedCat(pose,held?time-pickedAt:time,reduced||paused)}</g><rect x="-58" y="-75" width="116" height="85" fill="transparent"/></g>`}
  ].sort((a,b)=>a.y-b.y);
  document.getElementById('actors')!.innerHTML=actors.map(a=>layer(a.x,a.y,a.svg)).join('');
  const marks=new Set(s.mess);
  if(attempt&&[5,8,9].includes(attempt.id))marks.add(incidents[attempt.id]!.mark);
  document.getElementById('effects')!.innerHTML=[...marks].map(m=>marksAt[m]??'').join('');
  map.querySelectorAll<SVGGElement>('.hotspot').forEach(button=>button.classList.toggle('available',Number(button.dataset.object)===task()[1]));
  map.style.filter=ending?'saturate(.91) brightness(.77) hue-rotate(7deg)':s.chapter===2?'sepia(.14) brightness(.94)':'';
}
function queue(text:string,at:number,left:number,run:()=>void){job={text,at,left,run};go(person,at);activity=text;update();}
function calm(){attempt=null;lastDecision=time;caption='Olaf looks up, as though this was his plan all along.';s.affection=Math.min(1,s.affection+.11);}
function taskAction(){
  queue(task()[0],task()[1],s.chapter===1?10:7,()=>{
    if(s.chapter===0&&s.task===1){s.hunger=.1;if(attempt?.id===0)calm();}
    if(task()[0]==='Clean up'||task()[0]==='Tidy up')s.mess=[];
    if(task()[0]==='Find the remote'){s.mess=s.mess.filter(m=>m!=='remote');calm();}
    if(s.task+1>=tasks[s.chapter]!.length){
      if(s.chapter===3){finishAt=time+7;sofaAt=-1;held=false;attempt=null;go(olaf,11);activity='The TV comes on. Olaf is on his way.';caption='White mittens, then a long, slow blink.';}
      else {
        s.chapter++;s.task=0;s.secure=false;chapterTime=time;lastDecision=time-6;caption='';
        if(s.chapter===3){const night=new Image();night.src=eveningUrl;}
      }
    }else s.task++;
    note(380);save();
  });
}
function decide(){
  const selections=[[0,1,7,8],[2,3,7,9],[4,5,9,7],[6,7,8]][s.chapter]!;
  const weighted=selections.filter(i=>!recent.includes(i)&&!(s.secure&&[5,9].includes(i)));
  if(!weighted.length){recent=[];lastDecision=time;return;}
  if(s.energy<.22){go(olaf,0);s.energy+=.38;lastDecision=time;caption='Olaf finds the warmth below the window.';return;}
  if(s.affection>.67&&roll()<.54){go(olaf,person.target);s.affection-=.12;lastDecision=time;caption='Olaf follows the familiar footsteps.';return;}
  const choices=weighted.map(id=>({id,score:roll()*.76+s.boredom*.32+(id===0?s.hunger*.85:id===8?.35:.22)-Math.hypot(nodes[incidents[id]!.at]![0]-olaf.x,nodes[incidents[id]!.at]![1]-olaf.y)/2800}));
  choices.sort((a,b)=>b.score-a.score);const id=choices[0]!.id;
  attempt={id,at:0};go(olaf,incidents[id]!.at);caption=incidents[id]!.hint;
}
function simulation(dt:number){
  time+=dt;walk(person,dt);if(!held)walk(olaf,dt);
  if(person.moving&&time-stepBeat>.31){stepBeat=time;note(107);}
  if(job&&person.path.length===0){job.left-=dt;if(job.left<=0){const done=job;job=null;activity='';done.run();}}
  if(finishAt){
    if(olaf.path.length===0&&sofaAt<0)sofaAt=time;
    if(time>=finishAt&&sofaAt>=0&&time-sofaAt>=2.8){finishAt=0;s.done=true;save();view='quiet';activity='';render();}
    return;
  }
  if(olaf.moving||attempt||held)awakeAt=time;else if(awakeAt<0)awakeAt=time;
  s.hunger=Math.min(1,s.hunger+dt*.002);s.boredom=Math.min(1,s.boredom+dt*.003);s.energy=Math.max(.12,s.energy-dt*.0016);
  if(held&&time>cling){held=false;olaf.x=person.x;olaf.y=person.y;olaf.node=person.node;olaf.path=[];caption='Olaf wriggles down to stretch.';}
  if(attempt){
    if(olaf.path.length===0&&!attempt.at)attempt.at=time;
    if(attempt.at&&time-attempt.at>=7.5){
      const id=attempt.id,event=incidents[id]!;
      if(event.kind>=0)s.stats[event.kind]=(s.stats[event.kind]??0)+1;
      if(![5,8,9].includes(id)&&!s.mess.includes(event.mark))s.mess.push(event.mark);
      if(id===0){s.hunger=Math.max(.1,s.hunger-.2);caption='A missing morsel. An extraordinarily innocent face.';}
      else if(id===2)caption='The meeting has a new participant.';
      else if(id===5||id===9){caption='Olaf backs away. The opening is safely closed.';s.secure=true;go(olaf,4);}
      else caption=id===8?'The bird flies away. Olaf stays inside.':`Olaf investigates the ${event.name.toLowerCase()} and strolls away.`;
      recent=[id,...recent].slice(0,2);attempt=null;lastDecision=time;s.boredom=Math.max(.22,s.boredom-.16);save();note(195);
    }
  }else if(!held&&time>cling&&time-lastDecision>12){
    if(s.chapter===0&&time-chapterTime<30&&s.hunger>.48&&!recent.includes(0)){attempt={id:0,at:0};go(olaf,12);caption=incidents[0]!.hint;}
    else decide();
  }
}
function begin(again:boolean){
  if(again)s=fresh();else s=read()??fresh();
  view=s.done?'quiet':'game';paused=false;menu=false;person=actor(s.done?11:16,190);olaf=actor(11,154);job=null;attempt=null;held=false;cling=0;finishAt=0;caption='';activity='';time=0;lastDecision=-8;recent=[];chapterTime=0;focusRoom=-2;pickedAt=-1;cuddleAt=-1;awakeAt=-1;sofaAt=-1;tab='company';save();render();
}
function reportDownload(){
  const c=document.createElement('canvas');c.width=1400;c.height=1000;const g=c.getContext('2d')!;
  const img=new Image();img.onload=()=>{
    g.fillStyle='#efe0c2';g.fillRect(0,0,1400,1000);g.fillStyle='#cbbd98';g.fillRect(735,118,570,578);paintReportCat(g,img);
    g.strokeStyle='#7a634c';g.strokeRect(35,35,1330,930);
    g.fillStyle='#263c33';g.font='62px Georgia';g.fillText('OLAF’S DAILY REPORT',75,150);
    g.font='33px Georgia';labels.forEach((l,i)=>g.fillText(l+'   '+s.stats[i],78,230+i*64));
    g.font='italic 40px Georgia';g.fillText('Times forgiven: Every single time.',75,785);
    g.font='25px Georgia';g.fillText('Inspired by Olaf, a very real cat my ex and I adopted and raised together,',75,863);g.fillText('helping him grow into a healthy, energetic little troublemaker.',75,899);
    c.toBlob(b=>{if(!b)return;const url=URL.createObjectURL(b);Object.assign(document.createElement('a'),{href:url,download:'olaf-daily-report.png'}).click();setTimeout(()=>URL.revokeObjectURL(url),20000);});
  };
  img.src=catSheetUrl;
}
root.addEventListener('click',event=>{
  const target=event.target as Element, action=target.closest<HTMLElement>('[data-action]')?.dataset.action;
  if(target.closest('[data-cat]')){menu=!menu;update();return;}
  if(action==='sound'){void audio();return;}
  if(action==='help'){document.querySelector<HTMLDialogElement>('#help')?.showModal();return;}
  if(action==='start'||action==='replay'){begin(true);return;}
  if(action==='continue'){begin(false);return;}
  if(action==='restart'){if(confirm('Start a new day with Olaf?'))begin(true);return;}
  if(action==='pause'){paused=!paused;audioLevel(0);update();return;}
  if(action==='report'||action==='quiet'||action==='memory'){if(s.done){view=action;render();}return;}
  if(action==='download'){reportDownload();return;}
  if(view!=='game'||paused||finishAt)return;
  if(action==='task'){if(!job||job.text!==task()[0])taskAction();}
  else if(action==='cancel'){job=null;go(person,person.path[0]??person.node);activity='';}
  else if(action==='olaf'){menu=!menu;tab='company';}
  else if(action==='company'||action==='care'){tab=action;}
  else if(action==='end-cuddle'){cuddleAt=-1;}
  else if(action==='put'){held=false;olaf.x=person.x;olaf.y=person.y;olaf.node=person.node;olaf.path=[];caption='Olaf steps down onto the parquet.';}
  else if(action==='play'||action==='post'||action==='secure'){
    calm();s.boredom=.13;
    if(action==='secure')s.secure=true;
    if(action==='post')go(olaf,11);else if(action==='play')go(olaf,0);
    save();
  }else if(action==='pet'||action==='pick'||action==='cuddle'){
    const at=held?person.node:olaf.path[0]??olaf.node;
    calm();if(!held)go(olaf,at);
    queue(action==='cuddle'?'Settle together':action==='pick'?'Pick up Olaf':'Pet Olaf',at,2.1,()=>{
      if(action==='pick'){held=true;pickedAt=time;cuddleAt=time;cling=time+16;caption='Olaf wiggles, then rests in both arms.';}
      if(action==='pet'){cling=time+5;s.affection=Math.min(1,s.affection+.19);caption='Olaf leans into your hand and blinks.';}
      if(action==='cuddle'){held=true;pickedAt=time;cuddleAt=time;cling=time+13;s.stats[5]=(s.stats[5]??0)+1;s.affection=Math.min(1,s.affection+.34);caption='A brief wiggle. His eyes soften. Then a low purr.';}
      save();
    });
  }else if(action==='feed'||action==='water'||action==='clean'){
    queue(action==='feed'?'Fill Olaf’s bowl':action==='water'?'Refill water':'Clean up',action==='clean'?15:12,3,()=>{
      if(action==='clean')s.mess=[];
      else if(action==='feed'){s.hunger=.08;calm();go(olaf,12);}
      else{s.water=true;s.affection=Math.min(1,s.affection+.06);caption='Fresh water in the ceramic bowl.';}
      save();
    });
  }else if(target.closest('[data-object]')){
    const at=Number(target.closest<SVGGElement>('[data-object]')!.dataset.object);
    if(at===task()[1])taskAction();else{job=null;activity='';go(person,at);}
  }else if(target.closest('#map')){
    const svg=document.querySelector<SVGSVGElement>('#map')!, e=event as MouseEvent;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const near=nodes.reduce((best,[x,y],i)=>Math.hypot(x-p.x,y-p.y)<Math.hypot(nodes[best]![0]-p.x,nodes[best]![1]-p.y)?i:best,0);
    if(near===task()[1])taskAction();else{job=null;activity='';go(person,near);}
  }
  update();
});
root.addEventListener('change',e=>{const target=e.target as HTMLSelectElement;if(target.id==='room'){focusRoom=Number(target.value);draw();}});
document.addEventListener('keydown',e=>{if(e.target instanceof HTMLElement&&['INPUT','SELECT','BUTTON'].includes(e.target.tagName)||document.querySelector<HTMLDialogElement>('#help')?.open)return;
  if(view==='game'&&e.key==='Escape'){paused=!paused;update();}
  if(view==='game'&&!paused&&e.key.toLowerCase()==='e')taskAction();
  if(view==='game'&&e.key.toLowerCase()==='o'){menu=!menu;update();}
});
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)audioLevel(0);});
function tick(now:number){
  const dt=last?Math.min(.06,(now-last)/1000):0;last=now;
  if(view==='game'&&!paused&&!document.hidden&&!document.querySelector<HTMLDialogElement>('#help')?.open)simulation(dt);
  if(now-painted>43&&!document.hidden&&(view==='game'||view==='quiet')){
    painted=now;draw();update();audioLevel((view==='quiet'||cling>time)&&!paused?.032:0);
  }
  requestAnimationFrame(tick);
}
render();requestAnimationFrame(tick);
