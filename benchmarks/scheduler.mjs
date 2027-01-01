import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { cpus,platform,release,arch } from 'node:os';
import { Transport } from '../src/transport.ts';
import { blank } from '../src/music.ts';
import { distribution } from './summary.mjs';

export const policy = {horizon:.145, originLead:.075, noteLead:.005, clickLead:.003};
export const stalls = [25,50,100,145,200,300,420,500,750,1000];
const rnd = seed => () => {
  seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
  return seed / 4294967296;
};

export function fixture(seed, stallMs, index) {
  const rand=rnd((seed+index*71237)>>>0);
  const tempo=[60,80,120,150][index%4];
  const project=blank(tempo,4);
  // One diagnostic key and deterministic onset offsets. The bench never plays this project.
  for(let i=0;i<64;i++){
    const beat=i*.25+.015625+Math.floor(rand()*10)*.00390625;
    project.hits.push({track:0,key:48,beat,length:.05,velocity:.2});
  }
  const time=[0];
  const stallAt=.45+rand()*.45;
  let delayUsed=false;
  while(time.at(-1)<3.05){
    const previous=time.at(-1);
    const dt=(index%2===0?24:12+Math.floor(rand()*26))/1000;
    if(stallMs&&!delayUsed&&previous>=stallAt){
      time.push(previous+dt+stallMs/1000);
      delayUsed=true;
    }else time.push(previous+dt);
  }
  return {project,time,stallMs,index,tempo};
}

export function oracle(project, callbacks, includeClicks=true) {
  const unit=60/project.tempo;
  const events=[];
  for(let pass=0;pass<1+Math.ceil((callbacks.at(-1)+policy.horizon)/(project.bars*4*unit));pass++){
    const start=policy.originLead+pass*project.bars*4*unit;
    project.hits.forEach((hit,i)=>events.push({id:'n'+i,at:start+unit*hit.beat,lead:policy.noteLead}));
    if(includeClicks)for(let beat=0;beat<project.bars*4;beat++)events.push({id:'click',at:start+unit*beat,lead:policy.clickLead});
  }
  return events.flatMap(event=>{
    const called=callbacks.find(cb=>event.at < cb+policy.horizon);
    if(called===undefined)return [];
    return [{...event,callback:called,classification:event.at<called?'expired':event.at<called+event.lead?'lead':'scheduled'}];
  });
}

export function observe(project, callbacks, includeClicks=true) {
  const prior=globalThis.window;
  const soundEvents=[];
  const durations=[];
  const context={currentTime:0,state:'running'};
  let callback;
  globalThis.window={setInterval:fn=>{callback=fn;return 7;},clearInterval:()=>{}};
  const transport=new Transport(project,()=>{},()=>{});
  transport.context=context;
  transport.click=includeClicks;
  const fakeVoice=()=>({end:0,off(){}});
  transport.sound={buffers(){},hit(hit,time){
    soundEvents.push({id:'n'+project.hits.indexOf(hit),at:time,callback:context.currentTime});
    return fakeVoice();
  },metronome(time){
    soundEvents.push({id:'click',at:time,callback:context.currentTime});
    return fakeVoice();
  }};
  try{
    const start=performance.now();
    transport.startReady();
    durations.push(performance.now()-start);
    for(const now of callbacks.slice(1)){
      context.currentTime=now;
      const at=performance.now();
      callback();
      durations.push(performance.now()-at);
    }
    transport.stop();
    return {soundEvents,durations};
  }finally{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;}
}

export function compare(project,time,click=true) {
  const expected=oracle(project,time,click);
  const actual=observe(project,time,click);
  const match=expected.filter(r=>r.classification==='scheduled');
  const key=r=>r.id+':'+r.at.toFixed(8);
  const sorted=rows=>[...rows].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  const ok=sorted(match); const events=sorted(actual.soundEvents);
  assert.deepEqual(events.map(key),ok.map(key),'event identity and phase against absolute-time oracle');
  const duplicate=events.length-new Set(events.map(key)).size;
  assert.equal(duplicate,0);
  const missed=expected.filter(r=>r.classification!=='scheduled');
  const lastMissed=missed.slice().sort((a,b)=>a.at-b.at).at(-1);
  const resumed=lastMissed&&events.find(e=>e.at>lastMissed.at);
  const recoveryMs=resumed?(resumed.at-lastMissed.callback)*1000:null;
  const arrivals=new Map();
  for(const event of events)arrivals.set(event.callback,(arrivals.get(event.callback)??0)+1);
  return {expected:expected.length,scheduled:events.length,missed:missed.length,duplicate,
    expired:missed.filter(r=>r.classification==='expired').length,guard:missed.filter(r=>r.classification==='lead').length,
    phaseMs:distribution(events.map((r,i)=>Math.abs(r.at-ok[i].at)*1000)),
    callbackMs:distribution(actual.durations),rawCallbackMs:actual.durations,
    leadMs:distribution(events.map(r=>(r.at-r.callback)*1000)),
    bunching:Math.max(0,...arrivals.values()),recoveryMs,
    timeline:expected,scheduledTrace:events,callbacks:time};
}

export function evaluate(seed,count) {
  for(let i=0;i<12;i++){
    const {project,time}=fixture(seed,0,i);
    compare(project,time);
  }
  const rows=[0,...stalls].flatMap(stallMs=>Array.from({length:count},(_,i)=>{
    const {project,time,tempo}=fixture(seed,stallMs,i);
    return {stallMs,index:i,tempo,...compare(project,time)};
  }));
  const summary=Object.fromEntries([0,...stalls].map(stall=>{
    const group=rows.filter(row=>row.stallMs===stall);
    return [stall,{workloads:group.length,expected:group.reduce((sum,row)=>sum+row.expected,0),
      scheduled:group.reduce((sum,row)=>sum+row.scheduled,0),missed:group.reduce((sum,row)=>sum+row.missed,0),
      expired:group.reduce((sum,row)=>sum+row.expired,0),guard:group.reduce((sum,row)=>sum+row.guard,0),
      maxPhaseMs:Math.max(...group.map(row=>row.phaseMs.max??0)),recoveryMs:distribution(group.map(row=>row.recoveryMs).filter(v=>v!==null)),
      callbackMs:distribution(group.flatMap(row=>row.rawCallbackMs))}];
  }));
  return {schema:1,seed,count,policy,environment:{node:process.version,v8:process.versions.v8,cpu:cpus()[0]?.model,arch:arch(),os:platform(),release:release()},summary,rows};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [seed='32107421',count='24']=process.argv.slice(2);
  assert(Number.isInteger(+seed)&&+seed>0&&+seed<=0xffffffff&&Number.isInteger(+count)&&+count>0&&+count<=100);
  process.stdout.write(JSON.stringify(evaluate(+seed,+count))+'\n');
}
