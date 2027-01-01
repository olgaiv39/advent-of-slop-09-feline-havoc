import './style.css';
import { apartmentUrl, catSheetUrl, cuddleUrl, eveningUrl, kittenUrl, paintReportCat, paintedCat, paintedOwner, sceneWidth, sceneHeight, type CatPose } from './presentation';
import { depthDefs, depthMask, marksAt, objects, roomBoxes, roomAt } from './stage-map';
import { chapters, incidents, nodes, rooms } from './world';
import { freshCheckpoint, saveKey, SaveStore, type CheckpointView } from './save';
import { Simulation, type Command, type Effect } from './simulation';

const root=document.querySelector<HTMLElement>('#app')!;
const dedication='Inspired by Olaf, a very real cat my ex and I adopted and raised together, helping him grow into a healthy, energetic little troublemaker.';
const labels=['Damage','Food stolen','Objects knocked over','Escape attempts','Meetings interrupted','Cuddles'];
const nextSeed = () => Date.now() >>> 0;
const saves = new SaveStore(() => localStorage, nextSeed);
let coverSave = saves.read();
let storageNotice = saveMessage(coverSave);
let persist = true;
let replacementChoices = false;
let confirmingReplacement = false;
let pendingCheckpoint: CheckpointView | null = null;
let session = new Simulation(freshCheckpoint(nextSeed()), handleEffect);
let view:'cover'|'game'|'quiet'|'report'|'memory'='cover', paused=false, menu=false,sound=false;
let last=0,painted=0,focusRoom=-2;
let tab:'company'|'care'='company';
let camera=[0,0,sceneWidth,sceneHeight];
const memory='He used to fit in a little cardboard box.<br>Somehow, he ended up taking up my entire heart.';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let ctx:AudioContext|undefined,purr:GainNode|undefined;
let audioRequest = 0;
let reportRequest = 0;
function audioLevel(value:number){if(ctx&&purr)purr.gain.setTargetAtTime(sound&&!document.hidden&&!paused?value:0,ctx.currentTime,.12);}
function note(hz:number){if(!sound||ctx?.state!=='running')return;const o=ctx.createOscillator(),g=ctx.createGain(),now=ctx.currentTime;o.frequency.value=hz;o.type='sine';g.gain.setValueAtTime(.035,now);g.gain.exponentialRampToValueAtTime(.0001,now+.14);o.connect(g).connect(ctx.destination);o.start();o.stop(now+.15);}
async function audio() {
  const request = ++audioRequest;
  sound = !sound;
  if (sound) {
    try {
      if (!ctx) {
        ctx = new AudioContext();
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = 31;
        purr = ctx.createGain();
        purr.gain.value = 0;
        o.connect(purr).connect(ctx.destination);
        o.start();
      }
      await ctx.resume();
    } catch {
      if (request === audioRequest) sound = false;
    }
  } else audioLevel(0);
  if (request === audioRequest) update();
}
const task = () => session.objective;
const button=(id:string,label:string)=>`<button data-action="${id}" type="button">${label}</button>`;
function cover(){
  const saved = coverSave.kind === 'valid' || (coverSave.kind === 'unavailable' && coverSave.cached);
  return `<section class="cover"><div><p class="eyebrow">A day at home</p><h1>OLAF!</h1><p class="tag">One apartment. One cat.<br>Absolutely no supervision.</p><div class="actions">${button('start','Start the day')}${saved?button('continue','Continue'):''}${button('help','How to play')}${button('sound',sound?'Sound on':'Sound off')}</div></div></section>`;}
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
  const { save: s } = session.state;
  document.body.dataset.view=view;
  if(view!=='game'&&view!=='quiet')audioLevel(0);
  if(view==='quiet'){
    const childhood=new Image();
    childhood.src=kittenUrl;
  }
  camera=[0,0,sceneWidth,sceneHeight];
  if(view==='cover'){
    root.innerHTML=cover();
    if (coverSave.kind === 'unavailable' && !coverSave.cached) {
      root.querySelector('.cover .actions')?.insertAdjacentHTML('beforeend', button('continue', 'Retry saved day'));
    }
  }
  else if(view==='quiet')root.innerHTML=mast()+cinematic('evening',eveningUrl,'Olaf asleep against a patterned blanket on a grey sofa in blue television light',`
    <p class="eyebrow">20:36 · A quiet room</p><h1>A little closer</h1><p>White mittens, then a long, slow blink.</p><div class="actions">${button('report','Read the daily report')}${button('memory','A little memory')}</div>`);
  else if(view==='memory')root.innerHTML=mast()+cinematic('memory',kittenUrl,'Olaf as a tiny tabby kitten sitting in a cardboard box lined with a beige towel',`
    <p class="eyebrow">Olaf, a little earlier</p><p class="memory-lines">${memory}</p><div class="actions">${button('quiet','Return to the quiet room')}${button('report','Daily report')}</div>`);
  else if(view==='report')root.innerHTML=`<article class="report"><figure><img src="${eveningUrl}" alt="Olaf settling on the sofa after a busy day"></figure><section><p class="eyebrow">A day with Olaf</p><h1>OLAF’S DAILY REPORT</h1><dl>${labels.map((l,i)=>`<div><dt>${l}</dt><dd>${s.stats[i]}</dd></div>`).join('')}</dl><p class="forgiven">Times forgiven: Every single time.</p><p class="dedication">${dedication}</p><div class="actions">${button('replay','Play again')}${button('quiet','Return to the quiet room')}${button('memory','A little memory')}${button('download','Download PNG report')}</div></section></article>`;
  else root.innerHTML=mast()+`<main class="spread">${world()}<aside><p class="eyebrow" id="chapter"></p><h1 id="objective"></h1><p id="activity" role="status"></p><div class="actions" id="actions"></div><div class="cat-menu" id="cat-menu"></div><label class="rooms">Camera<select id="room"><option value="-2">Follow the action</option><option value="-1">Apartment overview</option>${rooms.map((r,i)=>`<option value="${i}">${r}</option>`).join('')}</select></label><div class="quiet-actions">${button('help','How to play')}${button('restart','Restart')}</div></aside></main>`;
  const cameraControl=root.querySelector<HTMLSelectElement>('#room');if(cameraControl)cameraControl.value=String(focusRoom);
  update();draw();showStorageNotice();
}
function update(){
  const { save: s, job, held, activity, caption } = session.state;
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
  const { save: s, person, olaf, time, held, job, attempt, finishAt, cuddleAt, pickedAt, awakeAt, sofaAt } = session.state;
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
    else if(held||job?.kind==='cuddle'||job?.kind==='pick')current=roomAt(person.x,person.y);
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
  const woman=person.moving?'walk':held?'hold':ending||job?.kind==='task'&&s.chapter===1&&s.task<2?'sit':job?'bend':'stand';
  const layer=(x:number,y:number,svg:string)=>{const mask=depthMask(x,y);return mask?`<g mask="url(#${mask})">${svg}</g>`:svg;};
  const actors=[
    {x:person.x,y:person.y,svg:`<g transform="translate(${person.x} ${person.y}) scale(${person.facing} 1)"><ellipse rx="23" ry="7" fill="#352f2755"/>${paintedOwner(time,woman,reduced||paused)}</g>`},
    {x:displayX,y:held?person.y+1:olaf.y,svg:`<g data-cat="true" role="button" aria-label="Olaf" transform="translate(${displayX} ${displayY})">${held?'':'<ellipse rx="37" ry="7" fill="#352f274c"/>'}<g transform="translate(0 ${-up}) scale(${held?person.facing:olaf.facing} 1)">${paintedCat(pose,held?time-pickedAt:time,reduced||paused)}</g><rect x="-58" y="-75" width="116" height="85" fill="transparent"/></g>`}
  ].sort((a,b)=>a.y-b.y);
  document.getElementById('actors')!.innerHTML=actors.map(a=>layer(a.x,a.y,a.svg)).join('');
  const marks=new Set<string>(s.mess);
  if(attempt&&[5,8,9].includes(attempt.id))marks.add(incidents[attempt.id]!.mark);
  document.getElementById('effects')!.innerHTML=[...marks].map(m=>marksAt[m]??'').join('');
  map.querySelectorAll<SVGGElement>('.hotspot').forEach(button=>button.classList.toggle('available',Number(button.dataset.object)===task()[1]));
  map.style.filter=ending?'saturate(.91) brightness(.77) hue-rotate(7deg)':s.chapter===2?'sepia(.14) brightness(.94)':'';
}
function showNotice(parent: Element | null, id: string, message: string) {
  if (!parent) return;
  let element = parent.querySelector('#' + id);
  if (!message) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('p');
    element.id = id;
    element.setAttribute('role', 'status');
    parent.append(element);
  }
  element.textContent = message;
}

function showStorageNotice() {
  const container = { cover: '.cover > div', game: 'aside', quiet: '.scene-copy', memory: '.scene-copy', report: '.report section' }[view];
  const parent = root.querySelector(container);
  showNotice(parent, 'save-status', storageNotice);
  const retry = parent?.querySelector('[data-action="save-retry"]');
  if (pendingCheckpoint && !retry) {
    parent?.querySelector('#save-status')?.insertAdjacentHTML('afterend', button('save-retry', 'Retry saving'));
  } else if (!pendingCheckpoint) retry?.remove();
  const choices = parent?.querySelector('[data-save-choices]');
  if (replacementChoices && !choices) {
    parent?.querySelector('#save-status')?.insertAdjacentHTML('afterend',
      '<div class="actions" data-save-choices>' +
      button('load-saved', 'Load saved day') + button('replace-saved', 'Review replacement') + '</div>');
  } else if (!replacementChoices) choices?.remove();
}

function saveMessage(result: ReturnType<SaveStore['read']>): string {
  switch (result.kind) {
    case 'missing': return '';
    case 'valid': return result.repaired ? 'Some saved details needed repair. Your place in the day was kept.' : '';
    case 'malformed': return 'This saved day could not be read.';
    case 'unsupported': return 'This saved day uses an unsupported format.';
    case 'unavailable': return result.cached
      ? 'Saved progress is temporarily inaccessible. Your last verified checkpoint is available.'
      : 'Saved progress is temporarily inaccessible.';
  }
}

function checkpoint(value: CheckpointView, retry = false) {
  pendingCheckpoint = value;
  if (!persist && !retry) {
    storageNotice = 'Saved progress is temporarily inaccessible. Retry to save this day if no saved day exists.';
    showStorageNotice();
    return;
  }
  const result = persist ? saves.write(value) : saves.writeIfMissing(value);
  if (result === 'saved') {
    persist = true;
    replacementChoices = false;
    pendingCheckpoint = null;
  }
  if (result === 'changed') {
    showSaveConflict();
    return;
  }
  storageNotice = result === 'saved' ? '' : 'This session’s progress could not be saved.';
  showStorageNotice();
}

function handleEffect(effect: Effect) {
  switch (effect.kind) {
    case 'checkpoint': checkpoint(effect.checkpoint); break;
    case 'note': note(effect.hz); break;
    case 'preload-evening': {
      const night = new Image();
      night.src = eveningUrl;
      break;
    }
    case 'finish-day': view = 'quiet'; render(); break;
  }
}

function showSaveConflict() {
  replacementChoices = true;
  storageNotice = 'The saved day changed elsewhere. This session is still open. Load the saved day or review a replacement.';
  showStorageNotice();
}

async function confirmSaveAction(message: string): Promise<boolean> {
  if (!confirm(message)) return false;
  // Chromium can retain a stale Storage snapshot until the native dialog's task ends.
  confirmingReplacement = true;
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  confirmingReplacement = false;
  return true;
}

async function loadSavedDay(fromRecovery = false) {
  if (confirmingReplacement) return;
  if (fromRecovery && !await confirmSaveAction('Load the saved day and discard unsaved progress in this tab?')) return;
  const result = saves.read(fromRecovery);
  const recovered = result.kind === 'valid' ? result :
    !fromRecovery && result.kind === 'unavailable' ? result.cached : undefined;
  if (recovered) {
    enterDay(recovered.checkpoint, true, saveMessage(result));
    return;
  }
  storageNotice = result.kind === 'missing' ? 'No saved day was found.' : saveMessage(result);
  if (view === 'cover') {
    coverSave = result;
    render();
  } else showStorageNotice();
}

async function startDay(intent: 'start' | 'restart' | 'replay' | 'replace-saved') {
  if (confirmingReplacement) return;
  const review = saves.reviewReplacement();
  if (!review) {
    if (intent === 'start') {
      enterDay(freshCheckpoint(nextSeed()), false, '');
      checkpoint(session.state.save);
    } else {
      storageNotice = 'The saved day could not be read. Your current day is still open. Try again when storage is available.';
      showStorageNotice();
    }
    return;
  }
  const explicit = intent === 'replace-saved';
  if (!review.belongsToSession && !explicit) {
    saves.cancelReplacement();
    showSaveConflict();
    return;
  }
  const { record } = review;
  const needsConsent = explicit || intent === 'restart' ||
    (intent === 'start' && record.kind !== 'missing');
  if (needsConsent) {
    const description = record.kind === 'valid'
      ? (record.checkpoint.done ? 'The saved day is complete.' : 'The saved day is at Chapter ' + (record.checkpoint.chapter + 1) + '.')
      : record.kind === 'missing' ? 'There is no saved day.' : saveMessage(record);
    const question = intent === 'restart' ? 'Start a new day with Olaf?' :
      record.kind === 'missing' ? 'Save a new day with Olaf?' : 'Start a new day and replace the saved day?';
    if (!await confirmSaveAction(description + ' ' + question)) {
      saves.cancelReplacement();
      return;
    }
  }
  const next = freshCheckpoint(nextSeed());
  const result = saves.replaceReviewed(next, review, needsConsent);
  if (result === 'saved') enterDay(next, true, '');
  else if (result === 'changed') showSaveConflict();
  else if (result === 'unavailable' && intent === 'start' && record.kind === 'missing') {
    enterDay(next, false, '');
    checkpoint(session.state.save);
  } else {
    storageNotice = 'The new day could not be saved. Your current day is still open.';
    showStorageNotice();
  }
}

function enterDay(checkpoint: CheckpointView, canSave: boolean, notice: string) {
  pendingCheckpoint = null;
  persist = canSave;
  if (!canSave) saves.startUnsaved();
  replacementChoices = false;
  storageNotice = notice;
  session = new Simulation(checkpoint, handleEffect);
  view = session.state.save.done ? 'quiet' : 'game';
  paused = false;
  menu = false;
  audioLevel(0);
  focusRoom = -2;
  tab = 'company';
  last = 0;
  painted = 0;
  render();
}

function reportDownload() {
  const stats = [...session.state.save.stats];
  const request = ++reportRequest;
  const section = root.querySelector('.report section');
  const showError = () => {
    if (request === reportRequest && section?.isConnected) {
      showNotice(section, 'report-status', 'The PNG report could not be downloaded. Please try again.');
    }
  };
  showNotice(section, 'report-status', '');
  try {
    const c = document.createElement('canvas');
    c.width = 1400;
    c.height = 1000;
    const g = c.getContext('2d');
    if (!g) {
      showError();
      return;
    }
    const img = new Image();
    img.onerror = showError;
    img.onload = () => {
      try {
        g.fillStyle='#efe0c2';g.fillRect(0,0,1400,1000);g.fillStyle='#cbbd98';g.fillRect(735,118,570,578);paintReportCat(g,img);
        g.strokeStyle='#7a634c';g.strokeRect(35,35,1330,930);
        g.fillStyle='#263c33';g.font='62px Georgia';g.fillText('OLAF’S DAILY REPORT',75,150);
        g.font='33px Georgia';labels.forEach((l,i)=>g.fillText(l+'   '+stats[i],78,230+i*64));
        g.font='italic 40px Georgia';g.fillText('Times forgiven: Every single time.',75,785);
        g.font='25px Georgia';g.fillText('Inspired by Olaf, a very real cat my ex and I adopted and raised together,',75,863);g.fillText('helping him grow into a healthy, energetic little troublemaker.',75,899);
        c.toBlob(blob => {
          if (!blob) {
            showError();
            return;
          }
          try {
            const url = URL.createObjectURL(blob);
            setTimeout(() => URL.revokeObjectURL(url), 20000);
            Object.assign(document.createElement('a'), { href: url, download: 'olaf-daily-report.png' }).click();
          } catch {
            showError();
          }
        });
      } catch {
        showError();
      }
    };
    img.src = catSheetUrl;
  } catch {
    showError();
  }
}

function isPlaying() {
  return view === 'game' && !paused && !document.hidden &&
    !document.querySelector<HTMLDialogElement>('#help')?.open;
}

function command(intent: Command) {
  if (!isPlaying()) return;
  session.command(intent);
  update();
}

root.addEventListener('click', event => {
  const target = event.target as Element;
  const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action === 'sound') { void audio(); return; }
  if (action === 'help') { document.querySelector<HTMLDialogElement>('#help')?.showModal(); audioLevel(0); return; }
  if (action === 'start' || action === 'replay' || action === 'restart' || action === 'replace-saved') {
    void startDay(action);
    return;
  }
  if (action === 'continue' || action === 'load-saved') { void loadSavedDay(action === 'load-saved'); return; }
  if (action === 'pause') { paused = !paused; audioLevel(0); update(); return; }
  if (action === 'report' || action === 'quiet' || action === 'memory') {
    if (session.state.save.done) { view = action; render(); }
    return;
  }
  if (action === 'save-retry' && pendingCheckpoint) { checkpoint(pendingCheckpoint, true); return; }
  if (action === 'download' && view === 'report') { reportDownload(); return; }
  if (!isPlaying() || !session.acceptingInput) return;
  if (target.closest('[data-cat]') || action === 'olaf') {
    if (action === 'olaf') tab = 'company';
    menu = !menu;
    update();
    return;
  }
  if (action === 'company' || action === 'care') {
    tab = action;
    update();
    return;
  }
  switch (action) {
    case 'task': case 'cancel': case 'end-cuddle': case 'put': case 'play': case 'post':
    case 'secure': case 'pet': case 'pick': case 'cuddle': case 'feed': case 'water': case 'clean':
      command({ kind: action });
      return;
  }

  const hotspot = target.closest<SVGGElement>('[data-object]');
  if (hotspot) {
    command({ kind: 'map', at: Number(hotspot.dataset.object) });
  } else if (target.closest('#map')) {
    const svg = document.querySelector<SVGSVGElement>('#map');
    const matrix = svg?.getScreenCTM();
    if (!matrix) return;
    const e = event as MouseEvent;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const near = nodes.reduce((best,[x,y],i)=>Math.hypot(x-p.x,y-p.y)<Math.hypot(nodes[best]![0]-p.x,nodes[best]![1]-p.y)?i:best,0);
    command({ kind: 'map', at: near });
  }
});
root.addEventListener('change',e=>{const target=e.target as HTMLSelectElement;if(target.id==='room'){focusRoom=Number(target.value);draw();}});
document.addEventListener('keydown', e => {
  if (e.repeat || (e.target instanceof HTMLElement && ['INPUT', 'SELECT', 'BUTTON'].includes(e.target.tagName)) ||
      document.querySelector<HTMLDialogElement>('#help')?.open) return;
  if (view === 'game' && e.key === 'Escape') { paused = !paused; audioLevel(0); update(); }
  if (e.key.toLowerCase() === 'e') command({ kind: 'task' });
  if (e.key.toLowerCase() === 'o' && isPlaying() && session.acceptingInput) { menu = !menu; update(); }
});
window.addEventListener('storage', event => {
  if (event.key === saveKey || event.key === null) saves.noteExternalChange(event.newValue);
});
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)audioLevel(0);});
function tick(now:number){
  const dt=last?(now-last)/1000:0;last=now;
  if(isPlaying())session.advance(dt);
  if(now-painted>43&&!document.hidden&&(view==='game'||view==='quiet')){
    const { cling, time } = session.state;
    const helpOpen = document.querySelector<HTMLDialogElement>('#help')?.open;
    painted=now;draw();update();audioLevel((view==='quiet'||cling>time)&&!paused&&!helpOpen?.032:0);
  }
  requestAnimationFrame(tick);
}
render();requestAnimationFrame(tick);
