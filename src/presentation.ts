import apartmentUrl from './art/apartment.webp?url';
import catUrl from './art/cat.webp?url';
import ownerUrl from './art/owner.webp?url';
import cuddleUrl from './art/cuddle.webp?url';
import eveningUrl from './art/evening.webp?url';
import kittenUrl from './art/kitten.webp?url';
import { atlases } from './atlases';

export { apartmentUrl,cuddleUrl,eveningUrl,kittenUrl };
export const sceneWidth=1200,sceneHeight=800;
type Atlas='cat'|'owner';
const urls={cat:catUrl,owner:ownerUrl};

function frame(actor:Atlas,index:number,x:number,y:number,width:number,height:number){
  const atlas=atlases[actor],piece=atlas.frames[index]!;
  return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="${piece.join(' ')}" overflow="hidden" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><image href="${urls[actor]}" width="${atlas.width}" height="${atlas.height}"/></svg>`;
}
function movingCat(index:number,w:number,h:number,phase:number){
  const [x,y,sw,sh]=atlases.cat.frames[index]!;
  const left=x+sw*.24, tailTop=y+sh*.50, footTop=y+sh*.75;
  const tail=`M${x} ${y}H${left}V${tailTop}H${x}Z`;
  const trunk=`M${left} ${y}H${x+sw}V${footTop}H${x}V${tailTop}H${left}Z`;
  const foot=(i:number)=>`M${x+sw*i/4} ${footTop}h${sw/4}v${sh*.25}h${-sw/4}Z`;
  const image=`<image href="${catUrl}" width="${atlases.cat.width}" height="${atlases.cat.height}"/>`;
  const leg=(i:number)=>`<g clip-path="url(#olaf-foot-${i})"><g transform="translate(${Math.sin(phase*Math.PI+i*2.7)*sw*.022} ${-Math.max(0,Math.sin(phase*Math.PI+i*2.7))*sh*.034})">${image}</g></g>`;
  return `<svg x="${-w*.53}" y="${-h}" width="${w}" height="${h}" viewBox="${x} ${y} ${sw} ${sh}" preserveAspectRatio="xMidYMax meet" overflow="hidden" aria-hidden="true">
    <defs><clipPath id="olaf-tail"><path d="${tail}"/></clipPath><clipPath id="olaf-trunk"><path d="${trunk}"/></clipPath>${[0,1,2,3].map(i=>`<clipPath id="olaf-foot-${i}"><path d="${foot(i)}"/></clipPath>`).join('')}</defs>
    <g clip-path="url(#olaf-tail)"><g transform="rotate(${Math.sin(phase*1.1)*3} ${left} ${tailTop})">${image}</g></g>
    <g clip-path="url(#olaf-trunk)">${image}</g>${[0,1,2,3].map(leg).join('')}</svg>`;
}
export type CatPose='walk'|'run'|'jump'|'sit'|'scratch'|'stretch'|'sleep'|'held';
export function paintedCat(pose:CatPose,t:number,still=false){
  const frames:Record<CatPose,number>={walk:0,run:0,jump:2,sit:3,scratch:4,stretch:5,sleep:6,held:7};
  const moving=pose==='walk'||pose==='run';
  const stride=pose==='run'?8.1:5.7;
  const phase=still?0:t*stride;
  const i=frames[pose]+(moving&&Math.floor(phase)%2?1:0);
  const dimensions:Record<CatPose,[number,number]>={walk:[111,66],run:[119,65],jump:[119,75],sit:[71,79],scratch:[86,95],stretch:[121,62],sleep:[119,59],held:[100,62]};
  const [w,h]=dimensions[pose];
  const bob=still?0:moving?Math.abs(Math.sin(phase*Math.PI))*2.7:Math.sin(t*2.7)*.8;
  const twist=still?0:pose==='held'?Math.sin(t*19)*Math.max(0,4-t*3):pose==='run'?Math.sin(phase*Math.PI)*3:0;
  const draw=moving&&!still?movingCat(i,w,h,phase):frame('cat',i,-w*.53,-h,w,h);
  const blink=pose==='sit'&&!still&&t%5.4>5.14&&t%5.4<5.34;
  return `<g transform="translate(0 ${-bob}) rotate(${twist})">${draw}${blink?'<path d="M8 -63q3.5-2 7 -2" stroke="#99775a" stroke-width="2.7" fill="none" stroke-linecap="round"/>':''}</g>`;
}
export function paintedOwner(t:number,pose:'walk'|'stand'|'bend'|'hold'|'sit',still=false){
  const i=pose==='walk'?Math.floor((still?0:t)*5.5)%2:pose==='stand'?2:pose==='bend'?3:pose==='hold'?4:5;
  const height=pose==='sit'?104:pose==='bend'?112:137;
  const width=pose==='bend'?94:82;
  const bob=pose==='walk'&&!still?Math.abs(Math.sin(t*5.5*Math.PI))*2.4:0;
  return frame('owner',i,-width/2,-height-bob,width,height);
}
export function paintReportCat(ctx:CanvasRenderingContext2D,img:HTMLImageElement){
  const [x,y,w,h]=atlases.cat.frames[3]!;
  const scale=Math.min(565/w,470/h);
  ctx.drawImage(img,x,y,w,h,1018-w*scale/2,135,w*scale,h*scale);
}
export const catSheetUrl=catUrl;
