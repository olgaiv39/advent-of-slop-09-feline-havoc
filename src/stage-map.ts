const ratio=1200/1536;
const box=(x:number,y:number,w:number,h:number)=>[x,y,w,h].map(n=>n*ratio);
export const roomBoxes=[
  box(58,350,627,590),box(523,425,720,552),box(560,45,865,470),box(95,50,646,430),box(968,345,568,620),
];
export function roomAt(x:number,y:number){
  const u=x/ratio,v=y/ratio;
  if(v<391)return u<560?3:2;
  if(u>1200)return 4;
  if(v>510&&u>605)return 1;
  return u<615?0:1;
}
const anchors:readonly [number,number,number,string][]=[
  [0,118,568,'Window and radiator'],[11,469,694,'Sofa and remote'],[12,737,666,'Kettle and kitchen counter'],
  [13,512,256,'Bathroom and toilet roll'],[14,1013,274,'Bed and wardrobe'],[15,571,468,'Clear the corridor'],
  [16,1281,530,'Entrance and keys'],[17,695,209,'Laptop and desk'],
];
export const objects=anchors.map(([at,x,y,name])=>({at,x:x*ratio,y:y*ratio,name}));
export const marksAt:Record<string,string>=Object.fromEntries(Object.entries({
  crumbs:'<g fill="#85522d"><circle cx="786" cy="703" r="3"/><circle cx="798" cy="709" r="2.8"/><circle cx="806" cy="701" r="2"/><circle cx="776" cy="711" r="2"/></g>',
  duvet:'<path d="M968 289q55-22 114 4t91-2l-8 26q-65 11-95 1t-100 0Z" fill="#ad6b53" opacity=".58" stroke="#dfae87" stroke-width="2"/>',
  desk:'<g fill="#a0745b" stroke="#473c34"><ellipse cx="693" cy="211" rx="18" ry="9"/><path d="M680 206h26l-5 8h-18Z" fill="#c6a37e"/></g>',
  glass:'<path d="M677 891l16-6 10 5-6 11-14-2Z" fill="#a2c0bc" stroke="#67807b" stroke-width="2"/>',
  paper:'<path d="M546 218q-25 16-9 38t-15 33q-18 17-11 38t-29 17" stroke="#fff4dd" stroke-width="10" stroke-dasharray="18 4" fill="none"/>',
  door:'<path d="M1233 555l-13 9 2 169 10-13Z" fill="#cfad7a" stroke="#674a33" stroke-width="3"/>',
  remote:'<rect x="486" y="648" width="31" height="9" rx="3" transform="rotate(18 486 648)" fill="#303530"/>',
  scratch:'<path d="M411 751l-13 15m22-12-13 15m22-12-12 15" stroke="#d7ccac" stroke-width="2.2" stroke-linecap="round"/>',
  fridge:'<path d="M1069 715q27 3 107-5l-3 15-104 7Z" fill="#8f7758"/><path d="M1072 717l36 6v83l-36-5Z" fill="#e1cfad" stroke="#ac8b61"/>',
  bird:'<path d="M90 499q8-11 14-1q8-12 16-8" fill="none" stroke="#454b3b" stroke-width="4"/>',
}).map(([name,markup])=>[name,`<g transform="scale(${ratio})">${markup}</g>`]));
export function depthMask(x:number,y:number){
  const u=x/ratio,v=y/ratio;
  if(u>608&&u<725&&v>513&&v<639)return 'kitchen-depth';
  if(u>=420&&u<=535&&v>285&&v<391)return 'bath-depth';
  return '';
}
export const depthDefs=`<defs>
  <mask id="kitchen-depth"><rect width="1200" height="800" fill="white"/><path transform="scale(${ratio})" d="M586 500h38v300h-38Z M714 518h458v82H714Z" fill="black"/></mask>
  <mask id="bath-depth"><rect width="1200" height="800" fill="white"/><path transform="scale(${ratio})" d="M447 309l22 4 3 93-15 4Z M190 344h252v60H190Z" fill="black"/></mask>
</defs>`;
