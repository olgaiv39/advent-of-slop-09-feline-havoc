export type Point=[number,number];
export const rooms=['Living room','Kitchen','Bedroom','Bathroom','Hall'];
// Calibrated against the illustrated set at its original 1536 × 1024 resolution.
const floorPoints:Point[]=[
  [235,526],[541,466],[665,451],[975,455],[1215,478],
  [493,416],[493,336],[737,380],[830,318],[1269,391],
  [737,451],[355,602],[665,592],[440,318],[885,326],
  [576,448],[1278,501],[783,325],[653,538],[1269,458],
];
export const nodes:Point[]=floorPoints.map(([x,y])=>[x*1200/1536,y*800/1024]);
export const edges:readonly Point[]=[
  [0,1],[0,11],[1,15],[15,5],[5,6],[6,13],[15,2],[2,10],[10,7],[7,17],
  [17,8],[8,14],[10,3],[3,4],[4,19],[19,9],[19,16],[2,18],[18,12],
];
export function route(from:number,to:number){
  const paths=[[from]], seen=new Set([from]);
  for(const path of paths){
    const last=path.at(-1)!;
    if(last===to)return path.slice(1);
    for(const [a,b] of edges){ const next=a===last?b:b===last?a:undefined;if(next!==undefined&&!seen.has(next)){seen.add(next);paths.push([...path,next]);} }
  }
  return [];
}
export const chapters=['Good Morning','Working From Home','Just Five Minutes','A Quiet Evening'];
export const tasks=[
  [['Make tea',12],['Feed Olaf',12],['Get dressed',14],['Make the bed',14]],
  [['Work at the desk',17],['Join the video call',17],['Make lunch',12]],
  [['Clean up',15],['Store the groceries',12],['Collect the keys',16],['Step out and return',16]],
  [['Make dinner',12],['Tidy up',15],['Find the remote',11],['Watch TV',11]],
] as const;
export type Incident={name:string;hint:string;at:number;kind:number;mark:string};
export const incidents:Incident[]=[
  {name:'Breakfast plate',hint:'His ears turn towards breakfast.',at:12,kind:1,mark:'crumbs'},
  {name:'Clean duvet',hint:'The freshly made bed has caught his eye.',at:14,kind:0,mark:'duvet'},
  {name:'Keyboard',hint:'Olaf is lining up a jump onto the desk.',at:17,kind:4,mark:'desk'},
  {name:'Glass on the counter',hint:'A paw hovers beside the glass.',at:12,kind:2,mark:'glass'},
  {name:'Toilet roll',hint:'The loose end of the roll is moving.',at:13,kind:0,mark:'paper'},
  {name:'Front door',hint:'Olaf is watching the gap. Close it or call him away.',at:16,kind:3,mark:'door'},
  {name:'Remote',hint:'Two white paws are reaching across the remote.',at:11,kind:0,mark:'remote'},
  {name:'Sofa',hint:'Olaf tests the sofa with one hooked mitten.',at:11,kind:0,mark:'scratch'},
  {name:'Windowsill',hint:'A bird lands outside the closed window.',at:0,kind:-1,mark:'bird'},
  {name:'Fridge',hint:'Olaf peers into the open fridge. Call him back or close it.',at:12,kind:-1,mark:'fridge'}
];
