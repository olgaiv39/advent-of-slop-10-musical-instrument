import assert from 'node:assert/strict';
import test from 'node:test';
import { blank } from '../src/music.ts';
import { compare, fixture, observe } from '../benchmarks/scheduler.mjs';

test('absolute time oracle checks steady and interrupted callbacks with one diagnostic key',()=>{
  const regular=fixture(32107421,0,0);
  const stalled=fixture(32107421,420,0);
  const a=compare(regular.project,regular.time);
  const b=compare(stalled.project,stalled.time);
  assert.equal(a.missed,0);
  assert.ok(b.expired>0);
  assert.equal(b.duplicate,0);
  assert.ok(b.phaseMs.max<1e-8);
  assert.equal(b.expected,b.scheduled+b.expired+b.guard);
});

test('fractional scheduling boundaries distinguish horizon and insufficient lead',()=>{
  const project=blank(120,4);
  for (const time of [.144999,.145001,.2]) {
    project.hits.push({track:0,key:48,beat:(time-.075)*2,length:.02,velocity:.2});
  }
  const nearGuard=compare(project,[0,.194],false);
  assert.equal(nearGuard.scheduled,2,'a note with 6 ms lead belongs in the schedule');
  const initial=observe(project,[0],false).soundEvents;
  assert.deepEqual(initial.map(event=>event.id),['n0']);
  for(const [callback,accepted] of [[.194999,true],[.195,true],[.195001,false]]){
    const observed=observe(project,[0,callback],false).soundEvents;
    assert.equal(observed.some(event=>event.id==='n2'),accepted,'note lead around 5 ms');
  }
});

test('absolute time oracle crosses a loop boundary without repeating event identities',()=>{
  const project=blank(120,4);
  project.hits=[{track:0,key:48,beat:.125,length:.05,velocity:.2},
    {track:0,key:48,beat:15.8125,length:.05,velocity:.2}];
  const callbacks=Array.from({length:365},(_,index)=>index*.024);
  const result=compare(project,callbacks,false);
  assert.equal(result.duplicate,0);
  assert.equal(result.missed,0);
  assert.ok(result.scheduledTrace.filter(event=>event.id==='n0').length>1);
});
