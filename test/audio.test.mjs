import assert from 'node:assert/strict';
import test from 'node:test';
import { StudioSound } from '../src/audio.ts';
import { blank } from '../src/music.ts';

const param = () => ({
  value:0, ramps:[], held:[], targets:[],
  setValueAtTime(){}, cancelAndHoldAtTime(at){this.held.push(at);},
  linearRampToValueAtTime(value,at){this.ramps.push({value,at});},
  setTargetAtTime(value,at,decay){this.targets.push({value,at,decay});},
});

function fakeGraph() {
  const nodes=[];
  function make(kind) {
    const node={kind,gain:param(),frequency:param(),pan:param(),delayTime:param(),playbackRate:param(),
      threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),
      starts:[],stops:[],disconnected:0,connect(other){return other;},
      disconnect(){this.disconnected++;},start(at){this.starts.push(at);},stop(at){this.stops.push(at);}};
    nodes.push(node);
    return node;
  }
  const context={currentTime:0,sampleRate:44100,
    createBuffer(channels,length,rate){
      const samples=Array.from({length:channels},()=>new Float32Array(length));
      return {duration:length/rate,getChannelData:i=>samples[i]};
    },
    destination:make('Destination'),
  };
  for (const kind of ['Gain','DynamicsCompressor','WaveShaper','Convolver','Delay','BiquadFilter',
    'StereoPanner','Analyser','Oscillator','BufferSource'])context['create'+kind]=()=>make(kind);
  return {context,nodes};
}

test('voice gain calibration, fast negative envelope, and native ended cleanup', () => {
  const {context,nodes}=fakeGraph();
  const sound=new StudioSound(context,blank(),false);
  const voice=sound.voice(0,57,.42,.25,.5);
  const [source,gain]=nodes.slice(-2);
  assert.deepEqual(source.starts,[.25]);
  assert.equal(gain.gain.ramps[0].at,.256);
  assert(Math.abs(gain.gain.ramps[0].value-.3108)<1e-12);
  voice.off(.4,true);
  assert.deepEqual(gain.gain.held,[.75,.4]);
  assert.equal(gain.gain.targets.at(-1).value,0);
  assert(Math.abs(gain.gain.targets.at(-1).decay-.007)<1e-12);
  source.onended();
  assert.equal(source.disconnected,1);
  assert.equal(gain.disconnected,1);
});

test('cancelling a pending hit ends its source before its scheduled onset', () => {
  const {context,nodes}=fakeGraph();
  const sound=new StudioSound(context,blank(),false);
  const voice=sound.voice(0,57,.42,.25,.5);
  const [source,gain]=nodes.slice(-2);
  voice.off(.05,true);
  assert.equal(source.stops.at(-1),.05);
  source.onended();
  assert.equal(source.disconnected,1);
  assert.equal(gain.disconnected,1);
});

test('a synchronous start failure releases both obsolete audio nodes', () => {
  const {context,nodes}=fakeGraph();
  const sound=new StudioSound(context,blank(),false);
  const create=context.createBufferSource;
  context.createBufferSource=()=>{
    const source=create();
    source.start=()=>{throw Error('Rejected by audio graph');};
    return source;
  };
  assert.throws(()=>sound.voice(0,57,.42,.25,.5),/Rejected by audio graph/);
  const [source,gain]=nodes.slice(-2);
  assert.equal(source.disconnected,1);
  assert.equal(gain.disconnected,1);
  assert.equal(source.onended,null);
});
