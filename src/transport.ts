import { StudioSound } from './audio.ts';
import type { Voice } from './audio.ts';
import { beatCount, mod, secondsPerBeat } from './music.ts';
import type { Hit, Project } from './music.ts';

const lookAhead = .145;
const interval = 24;
const lead = .075;
const noteLead = .005;
const clickLead = .003;

export class Transport {
  context: AudioContext | undefined;
  sound: StudioSound | undefined;
  loop = true;
  click = false;
  playing = false;
  private originTime = 0;
  private originBeat = 0;
  private unit = 60/74;
  private scanned = 0;
  private pulse = 0;
  private timer = 0;
  private revision = 0;
  private planned = new Set<Voice>();
  private scheduledPass = new WeakMap<Hit,number>();
  private opening: Promise<void> | undefined;
  project: Project;
  private changed: () => void;
  private finished: () => void;

  constructor(project: Project, changed: () => void, finished: () => void) {
    this.project=project;
    this.changed=changed;
    this.finished=finished;
  }

  async open() {
    if(this.opening)return this.opening;
    this.opening=(async()=>{
      if(this.context?.state==='closed'){
        this.sound=undefined;
        this.context=undefined;
      }
      this.context??=new AudioContext({latencyHint:'interactive'});
      if(this.context.state!=='running')await this.context.resume();
    })();
    try {return await this.opening;} finally {this.opening=undefined;}
  }
  get absolute() {
    if(!this.playing||!this.context)return this.originBeat;
    return this.originBeat+Math.max(0,this.context.currentTime-this.originTime)/this.unit;
  }
  get position() {
    const time=this.absolute, beats=beatCount(this.project);
    return this.loop && this.playing ? mod(time,beats) : Math.min(time,beats);
  }
  readySound() {
    const context=this.context;
    if(!context||context.state!=='running')throw new Error('Audio is not ready');
    return this.sound??=new StudioSound(context,this.project);
  }
  async start() {
    if(this.playing && this.context?.state==='closed')this.pause();
    if(this.playing)return;
    const revision=this.revision;
    try {await this.open();}
    catch(error) {
      if(revision===this.revision)throw error;
      return;
    }
    if(this.playing||revision!==this.revision)return;
    this.startReady();
  }
  startReady() {
    if(this.playing)return;
    this.readySound().buffers(this.project);
    this.activate();
  }
  private activate() {
    const ctx=this.context;
    if(!ctx)return;
    this.unit=secondsPerBeat(this.project);
    if(this.originBeat>=beatCount(this.project))this.originBeat=0;
    this.originTime=ctx.currentTime+lead;
    this.scanned=this.originBeat;
    this.pulse=Math.ceil(this.originBeat-.00001);
    this.playing=true;
    try {
      this.schedule();
      this.timer=window.setInterval(()=>this.schedule(),interval);
    } catch(error) {
      this.silence();
      throw error;
    }
    this.changed();
  }
  private silence(){
    this.revision++;
    window.clearInterval(this.timer);
    this.timer=0;
    for(const voice of this.planned)voice.off(undefined,true);
    this.planned.clear();
    this.playing=false;
  }
  pause() {
    if(this.playing)this.originBeat=this.position;
    this.silence();
    this.changed();
  }
  stop(){
    this.silence();
    this.originBeat=0;
    this.scheduledPass=new WeakMap();
    this.changed();
  }
  positionAt(beat:number) {
    const playback=this.playing;
    this.silence();
    this.originBeat=Math.max(0,Math.min(beatCount(this.project),beat));
    this.scheduledPass=new WeakMap();
    if(playback && this.originBeat<beatCount(this.project))this.activate();
    else this.changed();
  }
  retime() { this.positionAt(this.position); }
  replace(project: Project){
    this.stop();
    this.project=project;
    this.unit=secondsPerBeat(project);
    this.sound?.update(project);
  }
  heardThisPass(note: Hit, onset:number) {
    if(this.playing) this.scheduledPass.set(note,Math.floor(onset/beatCount(this.project)));
  }
  private schedule() {
    const {context,sound,project}=this;
    if(!context||!sound||!this.playing)return;
    const t=context.currentTime, beats=beatCount(project);
    const now=this.absolute;
    if(!this.loop && now>=beats) {
      this.originBeat=beats;
      this.silence();
      this.finished();
      return;
    }
    const ahead = this.originBeat+(t+lookAhead-this.originTime)/this.unit;
    if(ahead<=this.scanned)return;
    // A missed note cannot be submitted on its original timestamp. Skip it
    // instead of moving several distinct notes onto the same recovery instant.
    const start=Math.max(this.scanned,now);
    const end=this.loop?ahead:Math.min(ahead,beats);
    const first=this.loop?Math.floor(start/beats):0, last=this.loop?Math.floor(end/beats):0;
    for(let n=first;n<=last;n++)for(const hit of project.hits){
      const beat=n*beats+hit.beat;
      if(beat<start||beat>=end||this.scheduledPass.get(hit)===n)continue;
      const at=this.originTime+(beat-this.originBeat)*this.unit;
      if(at>=t+noteLead)this.planned.add(sound.hit(hit,at,this.unit));
    }
    if(this.click){
      for(let pulse=Math.max(this.pulse,Math.ceil(start));pulse<end;pulse++){
        const at=this.originTime+(pulse-this.originBeat)*this.unit;
        if(at>=t+clickLead)this.planned.add(sound.metronome(at,pulse%4===0));
      }
    }
    this.pulse=Math.ceil(end);
    for(const voice of this.planned)if(voice.end<t)this.planned.delete(voice);
    this.scanned=end;
  }
}
