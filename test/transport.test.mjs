import assert from 'node:assert/strict';
import test from 'node:test';
import { blank, readProject, takeNote } from '../src/music.ts';
import { tapeTime } from '../src/timing.ts';
import { Transport } from '../src/transport.ts';

const note = (beat, key=60) => ({ beat, key, track:0, length:.25, velocity:.42 });
const near = (actual, expected, tolerance=1e-10) => assert(Math.abs(actual-expected)<tolerance,`${actual} ≠ ${expected}`);

function fixture(tempo, hits, {loop=true,bars=4}={}) {
  const project={...blank(tempo,bars),hits};
  let callback, finished=0;
  globalThis.window={setInterval(fn,delay){assert.equal(delay,24);callback=fn;return 1;},clearInterval(){callback=undefined;}};
  const transport=new Transport(project,()=>{},()=>{finished++;});
  const context={currentTime:3,state:'running'};
  const events=[],clicks=[];
  const voice=(list,item)=>{
    list.push(item);
    return {end:item.at+.6,off(_time,fast){assert.equal(fast,true);item.cancelled=true;}};
  };
  transport.context=context;
  transport.sound={buffers(){},update(){},hit(h,at,unit){
    return voice(events,{h,at,unit,submitted:context.currentTime});
  },metronome(at,accent){return voice(clicks,{at,accent});}};
  transport.loop=loop;
  return {transport,context,events,clicks,project,finished:()=>finished,
    run(relative){context.currentTime=3+relative;callback?.();},active:()=>!!callback};
}

test('first onset, fractional steps, loop boundaries and click ordinals follow the audio clock', () => {
  const hits=[note(0),note(.125,61),note(1/3,63),note(15.9375,67)];
  for(const tempo of [40,73.5,120,180]) {
    const f=fixture(tempo,hits);
    f.transport.click=true;
    f.transport.startReady();
    const duration=32*60/tempo;
    let last=0;
    for(let i=1;i*.024<duration+.24;i++){last=i*.024;f.run(last);}
    const expected=[0,1,2].flatMap(loop=>hits.map(hit=>.075+(16*loop+hit.beat)*60/tempo))
      .filter(at=>at<last+.145);
    assert.equal(f.events.length,expected.length);
    for(const [index,event] of f.events.entries()){
      const beat=16*Math.floor(index/4)+hits[index%4].beat;
      near(event.at,3.075+beat*(60/tempo));
      near(event.unit,60/tempo);
    }
    for(const [i,event] of f.clicks.entries()){
      near(event.at,3.075+i*(60/tempo));
      assert.equal(event.accent,i%4===0);
    }
    f.transport.stop();
  }
});

test('one shot includes the final onset and finishes once', () => {
  const f=fixture(180,[note(0),note(15.9375)],{loop:false});
  f.transport.startReady();
  for(let i=1;i<230;i++)f.run(i*.024);
  assert.equal(f.events.length,2);
  near(f.events[1].at,3.075+15.9375/3);
  assert.equal(f.finished(),1);
  assert.equal(f.transport.position,16);
  assert.equal(f.active(),false);
});

test('Pause retains position and Stop cancels future voices and timer', () => {
  const f=fixture(120,[note(0),note(2)]);
  f.transport.startReady();
  f.run(1.075);
  f.transport.pause();
  near(f.transport.position,2);
  assert.equal(f.active(),false);
  f.transport.startReady();
  near(f.events.at(-1).at,4.15);
  f.transport.stop();
  assert.equal(f.transport.position,0);
  assert.equal(f.events.at(-1).cancelled,true);
  f.transport.stop();
  assert.equal(f.active(),false);
});

test('tempo and a longer loop preserve the old local beat, and replacement cancels scheduling', () => {
  const f=fixture(180,[note(0)]);
  f.transport.startReady();
  f.run(5.575);
  const position=f.transport.position;
  near(position,.5);
  f.project.bars=8;
  f.transport.positionAt(position);
  near(f.transport.position,.5);
  f.project.tempo=120;
  f.transport.retime();
  near(f.transport.position,.5);
  f.transport.replace(blank());
  assert.equal(f.active(),false);
  assert.equal(f.transport.position,0);
});

test('expired events are skipped without changing the phase or bunching future onsets', () => {
  const f=fixture(180,Array.from({length:32},(_,i)=>note(i/8,60)));
  f.transport.click=true;
  f.transport.startReady();
  f.run(.44);
  f.run(.464);
  const recovered=f.events.filter(event=>event.submitted>=3.44);
  assert(recovered.length>=3);
  assert(recovered.every(event=>event.at>=event.submitted+.005));
  assert.equal(new Set(recovered.map(event=>event.at)).size,recovered.length);
  assert(!f.events.some(event=>event.h.beat===.75));
  for(const event of recovered)near(event.at,3.075+event.h.beat/3);
  f.transport.stop();
});

test('Stop, Pause and project replacement invalidate a delayed app-level Play', async () => {
  const actions=[t=>t.stop(),t=>t.pause(),t=>t.replace(blank())];
  for(const action of actions) {
    const f=fixture(120,[note(0)]);
    let finish;
    f.transport.open=()=>new Promise(resolve=>{finish=resolve;});
    const pending=f.transport.start();
    action(f.transport);
    finish();
    await pending;
    assert.equal(f.transport.playing,false);
    assert.equal(f.events.length,0);
  }
});

test('a stale rejected audio startup cannot publish a later playback failure', async () => {
  const f=fixture(120,[note(0)]);
  let reject;
  f.transport.open=()=>new Promise((_resolve,fail)=>{reject=fail;});
  const obsolete=f.transport.start();
  f.transport.stop();
  f.transport.startReady();
  reject(Error('Obsolete request failed'));
  await obsolete;
  assert(f.transport.playing);
  assert.equal(f.events.length,1);
  f.transport.stop();
});

test('V1 validation, quarter-beat rounding and minute carry', () => {
  assert.equal(readProject(blank(0,4)),null);
  assert.equal(readProject({...blank(),version:2}),null);
  assert(readProject(blank(40,4)));
  assert(readProject(blank(180,16)));
  for(const [beat,expected] of [[.124,0],[.125,.25],[.249,.25],[.375,.5],[.625,.75],[.875,1],[15.875,0]]){
    assert.equal(takeNote(0,60,beat,beat,16,true).beat,expected);
    assert.equal(takeNote(0,60,beat,beat,16,true).length,.25);
  }
  near(takeNote(0,60,.143,.173,16,false).beat,.143);
  assert.deepEqual([59.94,59.95,41*60/41.02,60.04,60.06].map(tapeTime),
    ['00:59.9','01:00.0','01:00.0','01:00.0','01:00.1']);
});

test('notes distinguish elapsed and short lead from an exact lead in the audio clock', () => {
  const edge=3.57, onset=edge+.005;
  const ulps=Number.EPSILON*edge;
  const cases=[
    [onset+.0001,false,'expired'],
    [onset,false,'exactly now'],
    [edge+.000001,false,'just below 5 ms'],
    [edge+ulps,false,'floating point below the boundary'],
    [edge,true,'exact guard expression'],
    [edge-ulps,true,'floating point above the boundary'],
    [edge-.000001,true,'just above 5 ms'],
  ];
  for (const [time,accepted,label] of cases){
    const f=fixture(60,[note(onset-3.075)]);
    f.transport.startReady();
    f.run(time-3);
    assert.equal(f.events.length,Number(accepted),label);
    if(accepted)assert.equal(f.events[0].at,onset,label);
    f.transport.stop();
  }
});

test('loop beat zero retains the note lead and metronome uses its separate lead', () => {
  const wrap=19.075;
  for (const [gap,notes,clicks] of [[.005001,2,2],[.005,2,2],[.004999,1,2],[.003,1,2],[.002999,1,1],[0,1,1]]){
    const f=fixture(60,[note(0)]);
    f.transport.click=true;
    f.transport.startReady();
    f.run(wrap-gap-3);
    assert.equal(f.events.length,notes,'note lead around wrap '+gap);
    assert.equal(f.clicks.length,clicks,'click lead around wrap '+gap);
    if(notes===2)assert.equal(f.events[1].at,wrap);
    if(clicks===2)assert.equal(f.clicks[1].at,wrap);
    f.transport.stop();
  }
});
