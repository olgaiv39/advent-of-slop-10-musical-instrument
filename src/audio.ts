import { beatCount, playedKey, secondsPerBeat } from './music.ts';
import type { Hit, Project, Track } from './music.ts';

const rate = 24000;
const tau = Math.PI * 2;
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const release = [.60, .74, .28, 1.18, .09, 1.08] as const;
const level = [.74, .55, .81, .47, .77, .48] as const;
const lane = [-.12,.22,.0,-.09,.04,.17] as const;

function noise(seed: number) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed / 2147483648 - 1;
  };
}

type Sample = { samples: Float32Array; reference: number; loop?: [number,number] };
const library = new Map<string,Sample>();

function sample(track: Track, key: number): Sample {
  const part=track===4 || track===5 ? playedKey(track,key) : 0;
  const id=`${track}:${part}`;
  const existing=library.get(id);if(existing)return existing;
  const rand=noise(71944+track*65+part);
  const duration=[4.4,3.8,2.1,4.6,part===42?.27:part===38?.42:.57,part===50?6.6:8.0][track]!;
  const samples=new Float32Array(Math.round(rate*duration));
  const root=[57,55,45,57,0,0][track]!;
  const delay=new Float32Array(Math.round(rate/hz(55)));
  const reference=track===1?rate/(delay.length-.43):hz(root);
  let dark=0, smooth=0, thin=0, delayCursor=0;
  for(let i=0,pick=0;i<delay.length;i++){
    pick+=.48*(rand()-pick);
    delay[i]=pick*.83;
  }
  const pianoPartials=[.48,.23,.14,.065,.037,.018,.010,.006,.003];
  for(let i=0;i<samples.length;i++){
    const t=i/rate, angle=t*tau*reference;
    const random=rand();
    dark+=.045*(random-dark); smooth+=.28*(random-smooth);
    const tail=Math.min(1,(duration-t)*35);
    let wave=0;
    switch(track){
      case 0: {
        for(let n=1;n<=pianoPartials.length;n++){
          const phi=angle*n*(1+n*n*.00017)+n*.16;
          const decay=Math.exp(-t*(.70+n*.29+n*n*.13));
          // A slightly detuned companion string adds slow beating.
          const strings=.77*Math.sin(phi)+.23*Math.sin(phi+t*tau*n*.36+.41);
          wave+=pianoPartials[n-1]!*strings*decay;
        }
        wave=(wave+.095*dark*Math.exp(-t*52)+.025*smooth*Math.exp(-t*105))*(1-Math.exp(-t*310));
        break;
      }
      case 1: {
        const a=delay[delayCursor]!, b=delay[(delayCursor+1)%delay.length]!;
        thin+=.024*(a-thin);
        delay[delayCursor]=(.57*a+.43*b)*.99855+Math.sin(angle)*.00014;
        delayCursor=(delayCursor+1)%delay.length;
        const body=Math.sin(angle)*(.16+.13*Math.exp(-t*1.35))
          +Math.sin(angle*2+.16)*.082*Math.exp(-t*1.7)
          +Math.sin(angle*3+.25)*.025*Math.exp(-t*2.9);
        const pick=.046*smooth*Math.exp(-t*120);
        wave=Math.tanh((a*.58-thin*.20+body*.88+pick)*1.10)*.75*(1-Math.exp(-t*240));
        break;
      }
      case 2: {
        const finger=.081*smooth*Math.exp(-t*64);
        wave=(Math.sin(angle)*.51 + Math.sin(angle*2+.16)*(.11+.12*Math.exp(-t*4)) +
          Math.sin(angle*3+.4)*.08*Math.exp(-t*.73) + Math.sin(angle*4+.9)*.026*Math.exp(-t*2.9)+finger) *
          Math.min(1,t*175)*(.71+.29*Math.exp(-t*1.6));
        break;
      }
      case 3: {
        const phase=angle+.35*Math.sin(t*5.7)+.088*Math.sin(t*2.16);
        const detune=.51*Math.sin(t*.57)+angle*.0044;
        for(let n=1;n<9;n++){
          wave+=(Math.sin(n*phase+n*.32)+.49*Math.sin(n*(angle+detune)+.3)) / (n**1.15+1.5);
        }
        wave=(wave*.29 + dark*.038)*(1-.13*Math.sin(t*2.14));
        break;
      }
      case 4: {
        if(part===36) {
          const phase=tau*(49*t+58*(1-Math.exp(-t*49))/49);
          wave=Math.sin(phase)*.93*Math.exp(-t*8.4)+.094*smooth*Math.exp(-t*86);
        } else if(part===38) {
          wave=(random-smooth*.64)*.57*Math.exp(-t*18)+Math.sin(t*tau*177)*.29*Math.exp(-t*25);
        } else if(part===42) {
          wave=(random-smooth)*.37*Math.exp(-t*23)+.055*Math.sin(t*tau*3243)*Math.exp(-t*35);
        } else {
          const phase=tau*(112*t+42*(1-Math.exp(-t*31))/31);
          wave=Math.sin(phase)*.55*Math.exp(-t*11)+.21*dark*Math.exp(-t*23);
        }
        wave*=Math.min(1,t*1450);
        break;
      }
      case 5: {
        thin+=.004*(smooth-thin);
        const wind=dark*.57*(.54+.28*Math.sin(t*.93)+.19*Math.sin(t*1.82+.5))+thin*.70;
        const motion=Math.sin(Math.PI*t/duration)**2;
        const electric=Math.sin(t*tau*(89-t*2.6))*.073+Math.sin(t*tau*(146-t*4.4))*.036;
        wave=part===50 ? wind*.45 + motion*(electric+smooth*.149*(.63+.37*Math.sin(t*10))) : wind*.84 + Math.sin(t*tau*47)*.016;
        break;
      }
    }
    samples[i]=wave*tail;
  }
  const loop: [number,number] | undefined = track===1 ? [.80,3.54] : track===2 ? [.52,1.90] :
    track===3 ? [.71,4.36] : track===5 && part===48 ? [.73,7.66] : undefined;
  if(loop){
    // Align the loop end with the start over an overlap, across clicks and phase discontinuities.
    const start=Math.round(loop[0]*rate), end=Math.round(loop[1]*rate), overlap=Math.round(rate*.035);
    for(let i=0;i<overlap;i++){
      const n=end-overlap+i, f=(i+1)/overlap;
      samples[n]=samples[n]!*(1-f)+samples[start+i]!*f;
    }
    loop[0]+=overlap/rate;
  }
  const result={samples,reference,loop};
  library.set(id,result);
  return result;
}

function impulse(ctx: BaseAudioContext) {
  const samples=Math.floor(ctx.sampleRate*1.87);
  const buffer=ctx.createBuffer(2,samples,ctx.sampleRate);
  for(let c=0;c<2;c++) {
    const data=buffer.getChannelData(c), rand=noise(7246+c*31);
    let color=0;
    for(let i=0;i<samples;i++){
      const t=i/samples;
      color+=.26*(rand()-color);
      data[i]=i<ctx.sampleRate*.019?0:color*(1-t)**3.65*.63;
    }
    for(const [offset,strength] of [[.023,.35],[.039,.26],[.062,.17],[.09,.12]] as const) {
      const index=Math.floor(ctx.sampleRate*(offset+c*.006));
      data[index]=data[index]!+strength;
    }
  }
  return buffer;
}

export type Voice = { off: (time?: number, fast?: boolean) => void; end: number };

export class StudioSound {
  private bank=new Map<Sample,AudioBuffer>();
  private master: GainNode;
  private inputs: GainNode[]=[];
  private analyzers: AnalyserNode[]=[];
  private timeData=new Float32Array(128);
  private click: GainNode;
  readonly ctx: BaseAudioContext;

  constructor(ctx: BaseAudioContext, project: Project, meters = true) {
    this.ctx=ctx;
    this.master=ctx.createGain();
    const compression=ctx.createDynamicsCompressor();
    compression.threshold.value=-16;compression.knee.value=19;compression.ratio.value=3.7;
    compression.attack.value=.007;compression.release.value=.24;
    const limiter=ctx.createWaveShaper();
    const curve=new Float32Array(4096);
    for(let i=0;i<curve.length;i++){const x=i/(curve.length-1)*2-1;curve[i]=Math.tanh(x*1.42)*.94;}
    limiter.curve=curve;
    this.master.connect(compression).connect(limiter).connect(ctx.destination);
    const convolution=ctx.createConvolver();convolution.buffer=impulse(ctx);
    const reverb=ctx.createGain();reverb.gain.value=.36;
    convolution.connect(reverb).connect(this.master);
    const echo=ctx.createDelay(.8);echo.delayTime.value=.285;
    const dark=ctx.createBiquadFilter();dark.type='lowpass';dark.frequency.value=2220;
    const feedback=ctx.createGain();feedback.gain.value=.235;
    echo.connect(dark).connect(feedback).connect(echo);
    const echoLevel=ctx.createGain();echoLevel.gain.value=.13;
    dark.connect(echoLevel).connect(this.master);
    for(let i=0;i<6;i++) {
      const input=ctx.createGain();this.inputs.push(input);
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=[6400,4320,1240,5090,9820,2280][i]!;
      const low=ctx.createBiquadFilter();low.type='highpass';low.frequency.value=i===2?31:i===5?53:29;
      const panner=ctx.createStereoPanner();panner.pan.value=lane[i as Track];
      input.connect(low).connect(filter).connect(panner).connect(this.master);
      if(meters){const a=ctx.createAnalyser();a.fftSize=128;filter.connect(a);this.analyzers.push(a);}
      const send=ctx.createGain();send.gain.value=[.40,.31,.11,.44,.17,.28][i]!;
      panner.connect(send).connect(convolution);
      if(i===1){
        const chorus=ctx.createDelay(.05);chorus.delayTime.value=.017;
        const vibrato=ctx.createOscillator(), detune=ctx.createGain();
        vibrato.frequency.value=.68;detune.gain.value=.0027;
        vibrato.connect(detune).connect(chorus.delayTime);vibrato.start();
        const wet=ctx.createGain();wet.gain.value=.23;
        filter.connect(chorus).connect(wet).connect(this.master);
        filter.connect(echo);
      }
    }
    this.click=ctx.createGain();this.click.gain.value=.19;this.click.connect(this.master);
    this.update(project,true);
  }
  update(project: Project, instant=false) {
    const solo=project.mix.some(m=>m.solo);
    for(const [i,input] of this.inputs.entries()){
      const mixer=project.mix[i]!;
      const v=mixer.mute || (solo && !mixer.solo) ? 0 : mixer.volume;
      if(instant)input.gain.value=v;
      else input.gain.setTargetAtTime(v,this.ctx.currentTime,.017);
    }
    if(instant)this.master.gain.value=project.master;
    else this.master.gain.setTargetAtTime(project.master,this.ctx.currentTime,.018);
  }
  meters() {
    return this.analyzers.map(a=>{
      a.getFloatTimeDomainData(this.timeData);
      const peak=this.timeData.reduce((p,n)=>Math.max(p,Math.abs(n)),0);
      return Math.min(1,peak*2.8);
    });
  }
  buffers(project: Project) {
    for(const h of project.hits) this.bufferFor(h.track,h.key);
  }
  private bufferFor(track:Track,key:number) {
    const model=sample(track,key);
    let buffer=this.bank.get(model);
    if(!buffer){buffer=this.ctx.createBuffer(1,model.samples.length,rate);buffer.getChannelData(0).set(model.samples);this.bank.set(model,buffer);}
    return {model,buffer};
  }
  voice(track: Track,key: number,velocity: number,when: number,duration?: number): Voice {
    const {ctx}=this;
    const {model,buffer}=this.bufferFor(track,key);
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=buffer;
    if(track<4)source.playbackRate.value=hz(key)/model.reference;
    if(model.loop){source.loop=true;[source.loopStart,source.loopEnd]=model.loop;}
    source.connect(gain).connect(this.inputs[track]!);
    const attack=[.006,.008,.014,.44,.003,.48][track]!;
    const amplitude=velocity*level[track];
    gain.gain.setValueAtTime(0,when);
    gain.gain.linearRampToValueAtTime(amplitude,when+attack);
    if(track===3)gain.gain.setTargetAtTime(amplitude*.76,when+attack,.60);
    let ending=Infinity, stopped=false;
    const voice: Voice = {
      get end(){return ending;},
      off(time=ctx.currentTime,fast=false){
        if(!fast && stopped)return;
        if(fast && time>=ending)return;
        stopped=true;
        const next=Math.max(ctx.currentTime,time);
        const fade=fast?.035:release[track];
        ending=next+fade;
        if(next<when){source.stop(next);return;}
        if(typeof gain.gain.cancelAndHoldAtTime==='function')gain.gain.cancelAndHoldAtTime(next);
        else gain.gain.cancelScheduledValues(next);
        gain.gain.setTargetAtTime(0,next,fade/5);
        source.stop(ending+.014);
      },
    };
    const disconnect=()=>{source.disconnect();gain.disconnect();ending=ctx.currentTime;};
    source.onended=disconnect;
    let started=false;
    try {
      source.start(when);
      started=true;
      if(duration!==undefined)voice.off(when+Math.max(.035,duration));
      else if(!model.loop)ending=when+buffer.duration/Math.max(.1,source.playbackRate.value);
      return voice;
    } catch(error) {
      source.onended=null;
      disconnect();
      if(started)source.stop();
      throw error;
    }
  }
  hit(h: Hit, when: number, beatSeconds: number) {
    return this.voice(h.track,h.key,h.velocity,when,h.length*beatSeconds);
  }
  metronome(when:number,down:boolean): Voice {
    const osc=this.ctx.createOscillator(),gain=this.ctx.createGain();
    osc.type='sine';osc.frequency.value=down?1160:830;
    gain.gain.setValueAtTime(.0001,when);
    gain.gain.exponentialRampToValueAtTime(down?.18:.10,when+.005);
    gain.gain.exponentialRampToValueAtTime(.0001,when+.072);
    osc.connect(gain).connect(this.click);osc.start(when);osc.stop(when+.08);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
    return {
      end:when+.08,
      off:(time=this.ctx.currentTime)=>{
        if(time>=when+.08)return;
        if(time<when){osc.stop(time);return;}
        if(typeof gain.gain.cancelAndHoldAtTime==='function')gain.gain.cancelAndHoldAtTime(time);
        else gain.gain.cancelScheduledValues(time);
        gain.gain.setTargetAtTime(.0001,time,.006);
        osc.stop(Math.min(when+.08,time+.027));
      },
    };
  }
}

export async function renderMix(project: Project) {
  const rate=44100, tempo=secondsPerBeat(project);
  const duration=beatCount(project)*tempo;
  const tail=Math.max(2.4,...project.hits.map(h=>(h.beat+h.length)*tempo-duration+1.9));
  const ctx=new OfflineAudioContext(2,Math.ceil((duration+tail)*rate),rate);
  const sound=new StudioSound(ctx,project,false);
  sound.buffers(project);
  for(const h of project.hits)sound.hit(h,h.beat*tempo,tempo);
  return ctx.startRendering();
}

export function asWave(buffer: AudioBuffer) {
  const channels=buffer.numberOfChannels, size=buffer.length*channels*2;
  const wav=new ArrayBuffer(44+size), data=new DataView(wav);
  const code=(at:number,value:string)=>{[...value].forEach((v,i)=>data.setUint8(at+i,v.charCodeAt(0)));};
  code(0,'RIFF');data.setUint32(4,size+36,true);code(8,'WAVE');code(12,'fmt ');
  data.setUint32(16,16,true);data.setUint16(20,1,true);data.setUint16(22,channels,true);
  data.setUint32(24,buffer.sampleRate,true);data.setUint32(28,buffer.sampleRate*channels*2,true);
  data.setUint16(32,channels*2,true);data.setUint16(34,16,true);code(36,'data');data.setUint32(40,size,true);
  const streams=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
  for(let i=0,at=44;i<buffer.length;i++)for(const samples of streams) {
    const n=Math.max(-1,Math.min(1,samples[i]!));data.setInt16(at,Math.round(n*(n<0?32768:32767)),true);at+=2;
  }
  return new Blob([wav],{type:'audio/wav'});
}
