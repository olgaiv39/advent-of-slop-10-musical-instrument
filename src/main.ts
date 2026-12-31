import './style.css';
import { blank, beatCount, demo, inScale, mod, noteName, presets, readProject, secondsPerBeat, takeNote, tracks } from './music.ts';
import type { Project, Track } from './music.ts';
import { asWave, renderMix } from './audio.ts';
import type { Voice } from './audio.ts';
import { Transport } from './transport.ts';
import { album, winter } from './scene.ts';
import { SessionStorage, sessionKey } from './session-storage.ts';
import { tapeTime } from './timing.ts';

const root=document.querySelector<HTMLElement>('#app')!;
const starter=demo(0);
const session=new SessionStorage(
  ()=>localStorage.getItem(sessionKey),
  raw=>localStorage.setItem(sessionKey,raw),
);
const saved=session.restore();
let project=saved??starter;
let pristineStarter=!saved;
let chosen:Track=0;
let octave=48;
let chromatic=false;
let overdub=true;
let quantize=true;
let pedal=false;
let recording=false;
let lastTake:Project | null=null;
let recordingRequest: symbol | undefined;
let composingRequest: symbol | undefined;
let importRevision=0;
let uiTime=-Infinity;
let editEpoch=0;
let printed:{key:string; render:Promise<AudioBuffer>} | null=null;
let announceTime=0;
const bedKeys='asdfghjkl;z';
const chromaticKeys='awsedftgyhujkolp;';
const art=`${import.meta.env.BASE_URL}art/warsaw.webp`;

root.innerHTML=`
<header class="station"><a href="./" class="signature"><i aria-hidden="true"></i>December, 2000</a><span>Warsaw after midnight</span></header>
<main class="room">
  <section class="view" aria-labelledby="heading">
    <img id="room-art" src="${art}" width="1450" height="967" alt="A musician’s desk in a Warsaw apartment overlooks a red and yellow tram, wet streets and snowy concrete blocks.">
    <canvas id="winter" aria-hidden="true"></canvas>
    <div class="room-shade" aria-hidden="true"></div>
    <div class="opening"><p class="eyebrow"><i aria-hidden="true"></i> Warsaw after midnight.</p>
      <h1 id="heading">December,<br><em>2000</em></h1>
      <p class="question">What does your December sound like?</p>
      <div class="open-actions"><button type="button" class="warm" id="demo"><span id="demo-label"></span> <span aria-hidden="true">▶</span></button>
        <button type="button" class="ghost" id="compose">Start composing</button></div>
    </div>
    <p class="room-caption">WARSZAWA <span></span> XII 2000</p>
  </section>

  <section class="desk" id="studio" aria-label="Recording studio">
    <div class="transport">
      <div class="lcd" aria-label="Playback position"><span id="tape-title">Snowfall</span><strong id="clock">01·01</strong><small id="tape-time">00:00.0</small></div>
      <div class="transport-row" aria-label="Transport controls">
        <button type="button" id="play" aria-label="Play" title="Play"><span aria-hidden="true">▶</span><small>Play</small></button>
        <button type="button" id="pause" aria-label="Pause" title="Pause"><span aria-hidden="true">Ⅱ</span><small>Pause</small></button>
        <button type="button" id="stop" aria-label="Stop" title="Stop"><span aria-hidden="true">■</span><small>Stop</small></button>
        <button type="button" id="record" aria-label="Record" aria-pressed="false" title="Record"><span class="rec-dot" aria-hidden="true"></span><small>Record</small></button>
        <button type="button" id="loop" aria-pressed="true" title="Loop playback"><span aria-hidden="true">↻</span><small>Loop</small></button>
      </div>
      <label class="progress"><span class="screen-reader">Playback position in bars</span><input id="position" type="range" min="0" max="64" step=".05" value="0"></label>
      <button type="button" class="warm burn" id="burn"><span class="disc-icon" aria-hidden="true"></span>Burn a CD</button>
    </div>
    <div class="instrument">
      <div class="panel-top"><label for="track-select">Instrument</label><select id="track-select">${tracks.map((t,i)=>`<option value="${i}">${t.name}</option>`).join('')}</select>
        <div class="key-options">
          <button type="button" class="small" id="lower" title="Lower octave" aria-label="Lower octave">−</button>
          <span id="octave-text">C3</span>
          <button type="button" class="small" id="higher" title="Higher octave" aria-label="Higher octave">+</button>
          <button type="button" class="small" id="scale" aria-pressed="false" title="Toggle chromatic keyboard">D minor pentatonic</button>
          <button type="button" class="small" id="sustain" aria-pressed="false">Sustain</button>
        </div></div>
      <div class="keybed" id="keys" aria-label="Playable piano keyboard"></div>
    </div>

    <details id="session" class="rack">
      <summary>Session &amp; recording</summary>
      <div class="settings">
        <label for="tempo">Tempo <span class="inline"><input type="number" id="tempo" min="40" max="180" inputmode="numeric"> BPM</span></label>
        <label for="bars">Loop length <select id="bars"><option value="4">4 bars</option><option value="8">8 bars</option><option value="16">16 bars</option></select></label>
        <label class="check"><input id="metro" type="checkbox"> Metronome</label>
        <label class="check"><input id="quantize" type="checkbox" checked> Quantize 1/16</label>
        <label class="check"><input id="overdub" type="checkbox" checked> Overdub</label>
        <button type="button" class="small" id="undo">Undo last recording</button>
        <button type="button" class="small" id="clear-track">Clear selected track</button>
        <button type="button" class="small" id="clear">Clear composition</button>
      </div>
      <div class="tapes" aria-label="Original demo arrangements">${presets.map((p,i)=>`<button type="button" data-demo="${i}"><small>0${i+1}</small>${p.title}</button>`).join('')}</div>
    </details>

    <details id="mixer" class="rack">
      <summary>Six-channel mixer</summary>
      <div class="channels">${tracks.map((t,i)=>`<section class="channel" style="--ink:${t.color}" data-channel="${i}"><div class="channel-head"><button type="button" class="track-name" data-track="${i}" title="Play ${t.name}">${t.short}</button><i aria-hidden="true" class="meter"><span></span></i></div>
        <input type="range" step=".01" min="0" max="1" value="${t.volume}" data-volume="${i}" aria-label="${t.name} volume">
        <div><button type="button" class="small" data-mute="${i}" aria-label="Mute ${t.name}" aria-pressed="false">M</button><button type="button" class="small" data-solo="${i}" aria-label="Solo ${t.name}" aria-pressed="false">S</button></div></section>`).join('')}
        <section class="channel master"><div class="channel-head"><span>Master</span><output id="master-value">78%</output></div><input type="range" id="master" min="0" max="1" step=".01" aria-label="Master volume"></section></div>
    </details>

    <aside class="session-recovery" id="session-recovery" hidden aria-label="Session recovery">
      <p id="storage-status" role="status"></p>
      <button type="button" class="small" id="review-save">Review saved session</button>
      <button type="button" class="small" id="retry-save" hidden>Retry saving</button>
      <button type="button" class="small" id="load-save" hidden>Load saved session</button>
      <button type="button" class="small" id="replace-save" hidden>Save current session here</button>
      <button type="button" class="small" id="download-save" hidden>Download stored copy</button>
      <button type="button" class="small" id="download-current">Download current session</button>
    </aside>
    <div class="footer"><details class="help"><summary>Keyboard &amp; recording help</summary><p>Use the letter keys marked on the piano. Hold a key to sustain, or switch Sustain on for the pedal. Press Space to play or pause and R to record when focus is outside a control. Choose a layer before playing. Overdub adds notes to a take. With Overdub off, recording replaces that layer. In Pulse, the keys cycle through drum voices. In Winter, they alternate between wind and passing tram. Hide the tab to pause the session.</p></details>
      <label class="file-label" for="import">Open project</label><input class="screen-reader" id="import" type="file" accept=".json,application/json"><span id="status" role="status"></span></div>
  </section>
</main>

<dialog id="cd" aria-labelledby="cd-title">
  <form method="dialog" class="close"><button type="submit" class="small" aria-label="Close CD export">×</button></form>
  <div class="jewel">
    <div class="insert"><span>Warszawa · 00:17</span><p>December,<br><em>2000</em></p></div>
    <div class="tray"><div class="cdr"><small>Track 01</small><p id="written">Untitled</p><p id="written-artist"></p></div></div>
  </div>
  <h2 id="cd-title">Burn a CD</h2>
  <div class="credits">
    <label for="song-title">Track title<input id="song-title" type="text" maxlength="70" placeholder="Untitled"></label>
    <label for="artist">Artist <small>Optional</small><input id="artist" type="text" maxlength="70"></label>
    <label for="dedication">Dedication <small>Optional</small><input id="dedication" type="text" maxlength="140"></label>
  </div>
  <div class="exports"><button type="button" class="warm" id="wav">Download WAV</button><button type="button" class="ghost" id="cover">Album cover PNG</button><button type="button" class="ghost" id="json">Project JSON</button></div>
  <p id="export-status" role="status"></p>
</dialog>
<dialog id="confirm" aria-labelledby="clear-title">
  <h2 id="clear-title">Clear the composition?</h2><p>All six tracks in the current session will be erased.</p>
  <form method="dialog" class="exports"><button type="submit" class="ghost">Cancel</button><button type="button" class="warm" id="erase">Clear tracks</button></form>
</dialog>`;

const at=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const switchState=(id:string,v:boolean)=>at(id).setAttribute('aria-pressed',String(v));
const keys=at('keys');
const tape=at<HTMLInputElement>('position');
const selection=at<HTMLSelectElement>('track-select');
const roomArt=at<HTMLImageElement>('room-art');
at('cd').style.setProperty('--cover-image',`url("${roomArt.src}")`);
const channelCards=[...document.querySelectorAll<HTMLElement>('[data-channel]')];
const audio=new Transport(project,display,()=>{
  finishRecording();
  releaseAll(true);
  setMessage('End of the take.');
});
const cells=new Map<number,HTMLButtonElement>();
type Held={key:number;track:Track;voice?:Voice;onset:number|null;generation:number};
const held=new Map<string,Held>();
const latched:Held[]=[];
const pointer=new Map<number,number>();
let mappings=new Map<string,number>();
let sustainKey=false;
let saveId=0;
let dirty=false;
let feedbackRevision=0;
let pendingTakeFeedback: number | undefined;

function showStorage() {
  const panel=at('session-recovery'), problem=session.issue, record=session.record;
  panel.hidden=!problem;
  if(!problem)return;
  const messages={
    unavailable:'Saved sessions could not be read. Automatic saving is paused.',
    'write-failed':'This session could not be saved. Your changes are still open here.',
    changed:'The saved session changed. Automatic saving is paused.',
    damaged:'The saved session is damaged. Its original copy has been kept.',
    unsupported:'This saved session uses an unsupported format. Its original copy has been kept.',
  };
  const reviewed=record?.kind==='valid' ? ` Saved session: “${record.project.title.trim()||'Untitled'}”.` :
    record?.kind==='missing' ? ' The saved slot is empty.' : '';
  at('storage-status').textContent=messages[problem]+reviewed;
  at('retry-save').hidden=!session.canRetry;
  at('load-save').hidden=record?.kind!=='valid';
  at('replace-save').hidden=!record;
  at('download-save').hidden=!record||record.kind==='missing';
}
function persist() {
  if(!dirty)return;
  if(session.save(project)){
    dirty=false;
    if(pendingTakeFeedback===feedbackRevision)setMessage('Take saved.');
    pendingTakeFeedback=undefined;
  }
  showStorage();
}
function protectSession() {
  if(!pristineStarter)return;
  pristineStarter=false;
  at('demo-label').textContent='Play session';
}
function save() {
  protectSession();
  importRevision++;
  pendingTakeFeedback=undefined;
  dirty=true;
  clearTimeout(saveId);
  saveId=window.setTimeout(persist,150);
}
function setMessage(text:string) {
  feedbackRevision++;
  at('status').textContent=text;
  announceTime=performance.now();
}
function display() {
  at('tape-title').textContent=project.title.trim()||'Untitled';
  switchState('play',audio.playing);
  switchState('record',recording);
  document.body.dataset.recording=String(recording);
  switchState('loop',audio.loop);
  switchState('scale',chromatic);
  switchState('sustain',pedal||sustainKey);
  at('scale').textContent=chromatic?'Chromatic':'D minor pentatonic';
  at('octave-text').textContent=noteName(octave);
  at<HTMLButtonElement>('undo').disabled=!lastTake || recording;
  at<HTMLButtonElement>('lower').disabled=octave<=36;
  at<HTMLButtonElement>('higher').disabled=octave>=72;
  selection.value=String(chosen);
  at<HTMLInputElement>('tempo').value=String(project.tempo);
  at<HTMLSelectElement>('bars').value=String(project.bars);
  at<HTMLInputElement>('master').value=String(project.master);
  at('master-value').textContent=Math.round(project.master*100)+'%';
  tape.max=String(beatCount(project));
  channelCards.forEach((card,i)=>{
    const m=project.mix[i]!;
    card.classList.toggle('selected',i===chosen);
    card.querySelector<HTMLInputElement>('input')!.value=String(m.volume);
    card.querySelector('[data-mute]')!.setAttribute('aria-pressed',String(m.mute));
    card.querySelector('[data-solo]')!.setAttribute('aria-pressed',String(m.solo));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((b,i)=>b.classList.toggle('active',presets[i]!.title===project.title));
}

function makeKeys(){
  keys.textContent=''; cells.clear();
  const available=Array.from({length:25},(_,i)=>octave+i);
  const mapped=chromatic?available:available.filter(inScale);
  mappings=new Map((chromatic?chromaticKeys:bedKeys).split('').flatMap((key,i)=>mapped[i]===undefined?[]:[[key,mapped[i]!] as const]));
  let whites=0;
  for(const key of available) {
    const black=[1,3,6,8,10].includes(mod(key,12));
    const b=document.createElement('button');b.type='button';
    const pos=black?whites:whites++;
    b.className=black?'key sharp':'key ivory';
    b.dataset.note=String(key);b.style.setProperty('--pos',String(pos));
    b.classList.toggle('in-scale',inScale(key)||chromatic);
    b.disabled=!chromatic&&!inScale(key);
    const mappedKey=[...mappings].find(([,note])=>note===key)?.[0];
    b.setAttribute('aria-label',noteName(key)+(mappedKey?`, key ${mappedKey.toUpperCase()}`:''));
    b.innerHTML=`<span>${noteName(key)}</span>${mappedKey?`<kbd>${mappedKey.toUpperCase()}</kbd>`:''}`;
    cells.set(key,b);keys.append(b);
  }
  keys.style.setProperty('--white',String(whites));
}
function changeOctave(step:number){
  releaseAll();octave=Math.max(36,Math.min(72,octave+step*12));makeKeys();display();
}
function pressed(key:number) {
  return [...held.values(),...latched].some(h=>h.key===key);
}
function inputSoundError(){setMessage('Audio could not start. Tap Play or a key to try again.');}
function down(token:string,key:number){
  if(held.has(token)||(!chromatic&&!inScale(key)))return;
  const h:Held={key,track:chosen,onset:recording?audio.absolute:null,generation:editEpoch};
  held.set(token,h);
  cells.get(key)?.classList.add('ringing');
  void soundHeld(token,h);
  return h;
}
async function soundHeld(token:string,h:Held){
  try {
    await audio.open();
    if(held.get(token)!==h)return;
    const sound=audio.readySound();
    h.voice=sound.voice(h.track,h.key,.73,sound.ctx.currentTime+.006);
  } catch {
    if(held.get(token)!==h)return;
    held.delete(token);
    if(!pressed(h.key))cells.get(h.key)?.classList.remove('ringing');
    inputSoundError();
  }
}
function write(h:Held,boundary=audio.absolute){
  if(h.onset===null||h.generation!==editEpoch||project.hits.length>=2048)return;
  const hit=takeNote(h.track,h.key,h.onset,boundary,beatCount(project),quantize);
  project.hits.push(hit);
  audio.heardThisPass(hit,h.onset);
  h.onset=null;
  save();
}
function unhold(h:Held,fast=false){
  h.voice?.off(undefined,fast);
  if(recording)write(h);
  if(!pressed(h.key))cells.get(h.key)?.classList.remove('ringing');
}
function up(token:string){
  const h=held.get(token);if(!h)return;
  held.delete(token);
  if(pedal||sustainKey) {
    latched.push(h);
    if(latched.length>32)unhold(latched.shift()!,true);
  }else unhold(h);
}
function clearPedal(){if(pedal||sustainKey)return;for(const h of latched.splice(0))unhold(h);}
function releaseAll(fast=false){
  pointer.clear();
  const notes=[...held.values(),...latched];
  held.clear();latched.length=0;
  notes.forEach(h=>unhold(h,fast));
  cells.forEach(key=>key.classList.remove('ringing'));
}
function finishRecording(){
  if(!recording)return;
  for(const h of [...held.values(),...latched])write(h);
  recording=false;
  display();save();
}
async function record(){
  if(recording){
    finishRecording();
    setMessage('Take complete.');
    pendingTakeFeedback=feedbackRevision;
    return;
  }
  if(recordingRequest)return;
  const request=Symbol(), track=chosen, add=overdub;
  recordingRequest=request;
  composingRequest=undefined;
  importRevision++;
  try {
    await audio.open();
    if(recordingRequest!==request)return;
    const previous=project.hits, before=structuredClone(project);
    try {
      if(!add){
        project.hits=previous.filter(h=>h.track!==track);
        if(audio.playing)audio.retime();
      }
      audio.startReady();
    } catch(error) {
      project.hits=previous;
      throw error;
    }
    lastTake=before;
    protectSession();
    recording=true;editEpoch++;
    display();setMessage(add?'Recording an overdub.':'Recording a replacement take.');
  } catch {
    if(recordingRequest===request)inputSoundError();
  } finally {
    if(recordingRequest===request)recordingRequest=undefined;
  }
}
function pause(){
  recordingRequest=undefined;
  composingRequest=undefined;
  finishRecording();releaseAll(true);audio.pause();
}
function stop(){
  recordingRequest=undefined;
  composingRequest=undefined;
  finishRecording();releaseAll(true);audio.stop();
}
async function play(){
  composingRequest=undefined;
  try{await audio.start();}catch{inputSoundError();}
}
function load(p:Project, saveLoaded=true) {
  stop();project=p;editEpoch++;importRevision++;
  protectSession();
  pendingTakeFeedback=undefined;
  printed=null;lastTake=null;
  audio.replace(project);
  if(saveLoaded)save();
  else {
    clearTimeout(saveId);
    dirty=false;
  }
  display();
}
function selectTrack(i:number){
  if(i!==chosen)recordingRequest=undefined;
  chosen=i as Track;display();
}
function exportName(p: Project){
  return (p.title.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55)||'december-2000');
}
function download(file:Blob,name:string){
  const link=document.createElement('a');
  const src=URL.createObjectURL(file);
  link.href=src;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(src),2200);
}
function printAudio(p: Project) {
  const key=JSON.stringify([p.tempo,p.bars,p.hits,p.master,p.mix]);
  if(printed?.key===key)return printed.render;
  const render=renderMix(p);
  printed={key,render};
  void render.catch(()=>{if(printed?.render===render)printed=null;});
  return render;
}
function lettering(){
  at('written').textContent=project.title.trim()||'Untitled';
  at('written-artist').textContent=project.artist.trim();
}
function openCD(){
  for(const [id,value] of [['song-title',project.title],['artist',project.artist],['dedication',project.dedication]] as const)at<HTMLInputElement>(id).value=value;
  lettering();
  at<HTMLButtonElement>('wav').disabled=!project.hits.length;
  at<HTMLButtonElement>('cover').disabled=!project.hits.length;
  at('export-status').textContent=project.hits.length?'':'Play a demo or record a take to make an audio CD.';
  at<HTMLDialogElement>('cd').showModal();
}
async function burn(format:'wav'|'png'){
  if(!project.hits.length)return;
  const buttons=['wav','cover'].map(id=>at<HTMLButtonElement>(id));
  buttons.forEach(b=>b.disabled=true);
  const session=structuredClone(project),status=at('export-status');
  status.textContent='Rendering the mix…';
  try {
    const mix=await printAudio(session);
    if(format==='wav')download(asWave(mix),exportName(session)+'.wav');
    else download(await album(roomArt,session,mix),exportName(session)+'-cover.png');
    status.textContent=format==='wav'?'WAV ready.':'Album cover ready.';
  } catch {
    status.textContent='The export could not be completed. Try again.';
  } finally {buttons.forEach(b=>b.disabled=!project.hits.length);}
}

const fromPointer=(e:PointerEvent)=>{
  const key=(document.elementFromPoint(e.clientX,e.clientY) as HTMLElement | null)?.closest<HTMLButtonElement>('[data-note]');
  return key && keys.contains(key) && !key.disabled ? Number(key.dataset.note) : undefined;
};
keys.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  const note=fromPointer(e);if(note===undefined)return;
  e.preventDefault();pointer.set(e.pointerId,note);
  keys.setPointerCapture(e.pointerId);
  void down('p'+e.pointerId,note);
});
keys.addEventListener('pointermove',e=>{
  if(!pointer.has(e.pointerId))return;
  const note=fromPointer(e);
  if(note===pointer.get(e.pointerId))return;
  up('p'+e.pointerId);
  pointer.set(e.pointerId,note??-1);
  if(note!==undefined)void down('p'+e.pointerId,note);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'] as const)keys.addEventListener(event,e=>{
  if(!pointer.has(e.pointerId))return;
  pointer.delete(e.pointerId);
  up('p'+e.pointerId);
});
keys.addEventListener('click',e=>{
  const event=e as MouseEvent;
  if(event.detail!==0)return;
  const button=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-note]');
  if(!button||button.disabled)return;
  const note=Number(button.dataset.note),token='button'+note;
  const noteHeld=down(token,note);
  if(noteHeld)setTimeout(()=>{
    if(held.get(token)===noteHeld)up(token);
  },270);
});
document.addEventListener('keydown',e=>{
  if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||document.querySelector('dialog[open]'))return;
  if(e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]'))return;
  const code=e.key.toLowerCase();
  if(code==='shift'){sustainKey=true;display();return;}
  if(code==='r'){e.preventDefault();void record();return;}
  if(e.code==='Space' && !(e.target instanceof HTMLButtonElement)){e.preventDefault();if(audio.playing)pause();else void play();return;}
  const note=mappings.get(code);
  if(note===undefined)return;
  e.preventDefault();void down('k'+code,note);
});
document.addEventListener('keyup',e=>{
  if(e.key==='Shift'){sustainKey=false;clearPedal();display();}
  up('k'+e.key.toLowerCase());
});
window.addEventListener('blur',()=>{sustainKey=false;releaseAll(true);});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pause();void audio.context?.suspend().catch(()=>{});}
});
window.addEventListener('pagehide',persist);
window.addEventListener('storage',event=>{
  if(event.key!==sessionKey&&event.key!==null)return;
  if(event.storageArea!==localStorage)return;
  session.changed();showStorage();
});

root.addEventListener('click',e=>{
  const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if(!b||b.disabled)return;
  if(b.dataset.demo!==undefined){
    load(demo(Number(b.dataset.demo)));void play();return;
  }
  if(b.dataset.track!==undefined){selectTrack(Number(b.dataset.track));return;}
  if(b.dataset.mute!==undefined||b.dataset.solo!==undefined){
    const type=b.dataset.mute!==undefined?'mute':'solo';
    const m=project.mix[Number(b.dataset[type])]!;
    m[type]=!m[type];audio.sound?.update(project);save();display();return;
  }
  switch(b.id){
    case 'demo': void play(); break;
    case 'compose': {
      if(pristineStarter && !recordingRequest && !audio.playing)load(blank());
      const request=Symbol();
      composingRequest=request;
      void audio.open().catch(()=>{
        if(composingRequest===request)inputSoundError();
      }).finally(()=>{
        if(composingRequest===request)composingRequest=undefined;
      });
      keys.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
      if(innerWidth<740)at('studio').scrollIntoView({block:'start'});
      break;
    }
    case 'play': void play();break;
    case 'pause': pause();break;
    case 'stop': stop();break;
    case 'record': void record();break;
    case 'loop': {recordingRequest=undefined;const beat=audio.position;audio.loop=!audio.loop;audio.positionAt(beat);display();break;}
    case 'lower': changeOctave(-1);break;
    case 'higher': changeOctave(1);break;
    case 'scale': releaseAll();chromatic=!chromatic;makeKeys();display();break;
    case 'sustain': pedal=!pedal;clearPedal();display();break;
    case 'undo': if(lastTake){load(lastTake);setMessage('Last recording undone.');}break;
    case 'clear-track':
      recordingRequest=undefined;finishRecording();project.hits=project.hits.filter(h=>h.track!==chosen);audio.retime();save();setMessage(`${tracks[chosen].name} cleared.`);break;
    case 'clear': at<HTMLDialogElement>('confirm').showModal();break;
    case 'erase':
      stop();project.hits=[];project.title='Untitled';lastTake=null;save();display();at<HTMLDialogElement>('confirm').close();setMessage('All tracks cleared.');break;
    case 'burn':openCD();break;
    case 'wav':void burn('wav');break;
    case 'cover':void burn('png');break;
    case 'json':
    case 'download-current':download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),exportName(project)+'.json');break;
    case 'review-save':session.review();showStorage();break;
    case 'retry-save':persist();break;
    case 'load-save': {
      const record=session.record;
      if(record?.kind!=='valid'||!window.confirm('Load the reviewed saved session and discard the current in-memory session? Download the current session first to keep it.'))break;
      const restored=session.loadReviewed(record);
      if(restored)load(restored,false);
      showStorage();
      break;
    }
    case 'replace-save': {
      const record=session.record;
      if(!record)break;
      const message=record.kind==='missing' ? 'Save the current session into the reviewed empty slot?' :
        'Replace the reviewed saved session? Download its stored copy first if you need to keep it.';
      if(window.confirm(message)&&session.replaceReviewed(record,project)){
        dirty=false;
        pendingTakeFeedback=undefined;
        setMessage('Current session saved.');
      }
      showStorage();
      break;
    }
    case 'download-save': {
      const raw=session.record?.raw;
      if(raw!=null)download(new Blob([raw],{type:'application/json'}),'december-2000-stored-copy.json');
      break;
    }
  }
});
root.addEventListener('input',e=>{
  const input=e.target as HTMLInputElement;
  if(input.dataset.volume!==undefined){
    project.mix[Number(input.dataset.volume)]!.volume=Number(input.value);audio.sound?.update(project);save();
  }else if(input.id==='master'){
    project.master=Number(input.value);audio.sound?.update(project);at('master-value').textContent=Math.round(project.master*100)+'%';save();
  }else if(input.id==='song-title'||input.id==='artist'||input.id==='dedication'){
    const field=input.id==='song-title'?'title':input.id;
    project[field]=input.value;lettering();at('tape-title').textContent=project.title.trim()||'Untitled';save();
  }
});
root.addEventListener('change',async e=>{
  const input=e.target as HTMLInputElement;
  switch(input.id){
    case 'track-select':selectTrack(Number(input.value));break;
    case 'tempo':{
      const value=Number(input.value);if(!Number.isFinite(value)||!input.value){display();break;}
      recordingRequest=undefined;finishRecording();project.tempo=Math.max(40,Math.min(180,Math.round(value)));audio.retime();save();display();break;
    }
    case 'bars':{
      const next=Number(input.value) as Project['bars'];
      const clipped=project.hits.filter(h=>h.beat>=next*4).length;
      if(clipped && !window.confirm(`Shortening this loop removes ${clipped} notes beyond bar ${next}. Continue?`)){display();break;}
      recordingRequest=undefined;
      const position=audio.position;
      finishRecording();project.bars=next;project.hits=project.hits.filter(h=>h.beat<beatCount(project)).map(h=>({...h,length:Math.min(h.length,beatCount(project))}));
      audio.positionAt(position);save();display();break;
    }
    case 'metro':audio.click=input.checked;break;
    case 'quantize':quantize=input.checked;break;
    case 'overdub':recordingRequest=undefined;overdub=input.checked;break;
    case 'position':recordingRequest=undefined;finishRecording();audio.positionAt(Number(input.value));break;
    case 'import':{
      const file=input.files?.[0];if(!file)return;
      const request=++importRevision;
      input.value='';
      try{
        const imported=file.size<1_000_000?readProject(JSON.parse(await file.text())):null;
        if(request!==importRevision)break;
        if(!imported){setMessage('That file is not a December, 2000 project.');break;}
        load(imported);setMessage('Project opened.');
      }catch{
        if(request===importRevision)setMessage('That project could not be opened.');
      }
      break;
    }
  }
});

let meter=[0,0,0,0,0,0];
function updateTape(){
  const now=performance.now();
  if(now-uiTime<39)return;
  uiTime=now;
  const p=audio.position;
  if(document.activeElement!==tape)tape.value=String(p);
  const bar=Math.min(project.bars,Math.floor(p/4)+1),beat=Math.floor(p)%4+1;
  at('clock').textContent=`${String(bar).padStart(2,'0')}·${String(beat).padStart(2,'0')}`;
  at('tape-time').textContent=tapeTime(p*secondsPerBeat(project));
  const values=audio.sound?.meters()??[0,0,0,0,0,0];
  meter=meter.map((v,i)=>Math.max(values[i]!,v*.79));
  for(const [i,card] of channelCards.entries())card.querySelector<HTMLElement>('.meter span')!.style.transform=`scaleX(${meter[i]})`;
  const notes=new Set<number>();
  if(audio.playing)for(const h of project.hits){
    if(h.track===chosen && mod(p-h.beat,beatCount(project))<Math.min(h.length,.78)) notes.add(h.key);
  }
  cells.forEach((key,n)=>key.classList.toggle('tape-note',notes.has(n)));
  if(announceTime && now-announceTime>10000){at('status').textContent='';announceTime=0;}
}
at<HTMLDetailsElement>('mixer').open=innerWidth>=740;
at<HTMLDetailsElement>('session').open=innerWidth>=740;
at('demo-label').textContent=pristineStarter?'Play a demo':'Play session';
makeKeys();display();showStorage();
winter(roomArt,at<HTMLCanvasElement>('winter'),()=>meter,updateTape);
