const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const key = 'december-2000-v1';
const url = process.env.PLAY_URL || 'http://127.0.0.1:4173/advent-of-slop-10-musical-instrument/';
const select = process.env.DAY10_SCENARIO;
const fixture = (changes={}) => ({
  version:1,title:'Synthetic session',artist:'',dedication:'',bars:4,tempo:120,master:.55,
  mix:Array.from({length:6},()=>({volume:.5,mute:false,solo:false})),
  hits:[{track:0,key:60,beat:0,length:.5,velocity:.42}],...changes,
});

function install({key,seed,options}) {
  if(seed && !sessionStorage.getItem('seeded')){
    localStorage.setItem(key,JSON.stringify(seed));
    sessionStorage.setItem('seeded','1');
  }
  const control=window.control={readFailure:!!options.read,writeFailure:!!options.write,
    holdResume:!!options.resume,rejectResume:!!options.reject,resumes:0,
    starts:[],disconnects:0,oscillators:0,buttonTimers:[],files:new Map(),contexts:[]};
  const get=Storage.prototype.getItem, set=Storage.prototype.setItem;
  Storage.prototype.getItem=function(name){
    if(name===key&&control.readFailure){control.readFailure=false;throw Error('Controlled read failure');}
    return get.call(this,name);
  };
  Storage.prototype.setItem=function(name,value){
    if(name===key&&control.writeFailure)throw Error('Controlled write failure');
    return set.call(this,name,value);
  };
  const Base=window.AudioContext;
  const state=Object.getOwnPropertyDescriptor(BaseAudioContext.prototype,'state').get;
  const audioClock=Object.getOwnPropertyDescriptor(BaseAudioContext.prototype,'currentTime').get;
  window.AudioContext=class extends Base{
    constructor(...args){super(...args);control.contexts.push(this);}
    get state(){return control.holdResume||control.rejectResume?'suspended':state.call(this);}
    get currentTime(){return control.clock ?? audioClock.call(this);}
    resume(){
      control.resumes++;
      if(control.rejectResume){
        control.rejectResume=false;
        return Promise.reject(Error('Controlled resume failure'));
      }
      const ready=super.resume();
      if(!control.holdResume)return ready;
      return new Promise((resolve,reject)=>{
        control.resume=()=>{control.holdResume=false;return ready.then(()=>resolve(),reject);};
      });
    }
  };
  const start=AudioBufferSourceNode.prototype.start;
  const disconnect=AudioNode.prototype.disconnect;
  const oscillator=OscillatorNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(at=0,...rest){
    if(this.context instanceof Base){
      control.starts.push({at,t:this.context.currentTime});
      if(control.rejectSource)throw Error('Controlled source failure');
    }
    return start.call(this,at,...rest);
  };
  AudioNode.prototype.disconnect=function(...args){
    if(this.context instanceof Base)control.disconnects++;
    return disconnect.apply(this,args);
  };
  OscillatorNode.prototype.start=function(...args){
    if(this.context instanceof Base)control.oscillators++;
    return oscillator.apply(this,args);
  };
  if(options.buttonTimers){
    const schedule=window.setTimeout;
    window.setTimeout=function(fn,delay,...args){
      if(delay!==270)return schedule.call(this,fn,delay,...args);
      control.buttonTimers.push(()=>fn(...args));
      return undefined;
    };
  }
  if(options.holdSave){
    const schedule=window.setTimeout, cancel=window.clearTimeout, held=new Map();
    let next=1000000;
    window.setTimeout=function(fn,delay,...args){
      if(delay!==150)return schedule.call(this,fn,delay,...args);
      const id=++next;
      held.set(id,()=>fn(...args));
      return id;
    };
    window.clearTimeout=function(id){
      if(!held.delete(id))return cancel.call(this,id);
    };
  }
  const text=File.prototype.text;
  File.prototype.text=function(){
    const value=text.call(this);
    if(!this.name.startsWith('hold-'))return value;
    return new Promise((resolve,reject)=>control.files.set(this.name,()=>value.then(resolve,reject)));
  };
  if(options.clock!==undefined)control.clock=options.clock;
}

const read = page => page.evaluate(name=>JSON.parse(localStorage.getItem(name)),key);
const raw = page => page.evaluate(name=>localStorage.getItem(name),key);
const pressed = (page,id) => page.locator(id).getAttribute('aria-pressed');
const waitPressed = (page,id,pressedValue) => page.waitForFunction(([selector,value])=>
  document.querySelector(selector).getAttribute('aria-pressed')===value,[id,pressedValue?'true':'false']);
const afterFrame = page => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const saveNow = page => page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
const setMaster = (page,value) => page.locator('#master').evaluate((node,v)=>{
  node.value=String(v);node.dispatchEvent(new Event('input',{bubbles:true}));
},value);
const importProject = (page,name,project)=>page.locator('#import').setInputFiles({
  name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project)),
});
const notice = page => page.locator('#storage-status');

async function take(page,key='a'){
  await page.locator('#record').click();
  await waitPressed(page,'#record',true);
  await page.keyboard.press(key);
  await page.locator('#record').click();
  await waitPressed(page,'#record',false);
}

async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--mute-audio']});
  let checks=0;
  async function scenario(name,work,{seed=fixture(),options={},viewport={width:1440,height:900}}={}){
    if(select&&name!==select)return;
    const touch=viewport.width<500;
    const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,reducedMotion:'reduce'});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      await page.addInitScript(install,{key,seed,options});
      assert((await page.goto(url)).ok());
      await page.locator('#tape-title').waitFor();
      await work(page,context);
      assert.deepEqual(errors,[]);
      checks++;
      console.log('Passed '+name);
    } finally {await context.close();}
  }

  try {
    await scenario('failed-read',async page=>{
      const original=JSON.stringify(fixture());
      assert.match(await notice(page).textContent(),/could not be read/);
      await setMaster(page,.47);
      await saveNow(page);
      assert.equal(await raw(page),original);
      await page.locator('#review-save').click();
      assert.match(await notice(page).textContent(),/Synthetic session/);
      assert.equal(await raw(page),original);
      page.once('dialog',dialog=>dialog.dismiss());
      await page.locator('#replace-save').click();
      assert.equal(await raw(page),original);
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#replace-save').click();
      assert.equal((await read(page)).master,.47);
      assert.equal(await page.locator('#session-recovery').isHidden(),true);
    },{options:{read:true}});

    await scenario('write-retry',async page=>{
      await setMaster(page,.47);await saveNow(page);
      assert.equal((await read(page)).master,.55);
      assert.equal(await page.locator('#master-value').textContent(),'47%');
      assert.match(await notice(page).textContent(),/could not be saved/);
      await page.evaluate(()=>{control.writeFailure=false;});
      await page.locator('#retry-save').click();
      assert.equal((await read(page)).master,.47);
      assert(await page.locator('#session-recovery').isHidden());
      await page.reload();
      assert.equal(await page.locator('#master-value').textContent(),'47%');
    },{options:{write:true,holdSave:true}});

    await scenario('shared-tabs',async(page,context)=>{
      const sibling=await context.newPage();
      await sibling.goto(url);
      await setMaster(sibling,.62);await saveNow(sibling);
      await notice(page).getByText(/changed/).waitFor();
      await setMaster(page,.41);await saveNow(page);
      assert.equal((await read(page)).master,.62);
      await page.locator('#review-save').click();
      await page.locator('#replace-save').waitFor();
      await sibling.evaluate(name=>localStorage.removeItem(name),key);
      await page.locator('#replace-save').waitFor({state:'hidden'});
      await saveNow(page);
      assert.equal(await raw(page),null);
      await page.locator('#review-save').click();
      assert.match(await notice(page).textContent(),/slot is empty/);
      const later=fixture({title:'Arrived during consent'});
      await page.evaluate(({name,later})=>{
        window.confirm=()=>{localStorage.setItem(name,JSON.stringify(later));return true;};
      },{name:key,later});
      await page.locator('#replace-save').click();
      assert.deepEqual(await read(page),later);
      await page.locator('#review-save').click();
      await page.evaluate(()=>{window.confirm=()=>true;});
      await page.locator('#load-save').click();
      assert.equal(await page.locator('#tape-title').textContent(),later.title);
      await sibling.close();
    });

    await scenario('record-stop',async page=>{
      await page.locator('#overdub').uncheck();
      await page.locator('#record').click();
      await page.waitForFunction(()=>!!control.resume);
      await page.locator('#stop').click();
      await page.evaluate(()=>control.resume());
      await afterFrame(page);
      assert.equal(await pressed(page,'#record'),'false');
      assert.equal(await pressed(page,'#play'),'false');
      assert.equal(await page.evaluate(()=>control.starts.length),0);
      assert.equal(await page.evaluate(()=>control.oscillators),0);
      await saveNow(page);
      assert.deepEqual((await read(page)).hits,fixture().hits);
    },{options:{resume:true}});

    await scenario('record-track-change',async page=>{
      await page.locator('#overdub').uncheck();
      await page.locator('#record').click();
      await page.waitForFunction(()=>!!control.resume);
      await page.locator('#track-select').selectOption('1');
      await page.evaluate(()=>control.resume());
      await afterFrame(page);
      assert.equal(await pressed(page,'#record'),'false');
      assert.equal(await pressed(page,'#play'),'false');
      await saveNow(page);
      assert.deepEqual((await read(page)).hits,fixture().hits);
    },{options:{resume:true}});

    await scenario('replacement-failure',async page=>{
      await page.locator('#overdub').uncheck();
      await page.evaluate(()=>{control.rejectSource=true;});
      await page.locator('#record').click();
      await page.locator('#status').getByText(/Audio could not start/).waitFor();
      assert.equal(await pressed(page,'#record'),'false');
      assert.equal(await pressed(page,'#play'),'false');
      assert(await page.evaluate(()=>control.disconnects>=2));
      await page.evaluate(()=>{control.rejectSource=false;});
      await page.locator('#burn').click();
      const session=await page.locator('#json').evaluate(async button=>{
        const create=URL.createObjectURL;
        let result;
        URL.createObjectURL=blob=>{result=blob.text();return create(blob);};
        try{button.click();return JSON.parse(await result);}finally{URL.createObjectURL=create;}
      });
      assert.deepEqual(session.hits,(await read(page)).hits);
    },{seed:fixture({hits:[...fixture().hits,{...fixture().hits[0],track:1}]})});

    await scenario('resume-failure',async page=>{
      await page.keyboard.down('a');await page.keyboard.up('a');
      await page.locator('#status').getByText(/Audio could not start/).waitFor();
      assert.equal(await page.locator('.ringing').count(),0);
      await page.locator('#play').click();await waitPressed(page,'#play',true);
      await page.locator('#stop').click();await waitPressed(page,'#play',false);
      assert.equal(await page.evaluate(()=>control.contexts.length),1);
    },{options:{reject:true}});

    await scenario('older-import',async page=>{
      await importProject(page,'hold-older.json',fixture({title:'Older'}));
      await page.waitForFunction(()=>control.files.has('hold-older.json'));
      await importProject(page,'new.json',fixture({title:'Newest'}));
      await page.locator('#tape-title').getByText('Newest',{exact:true}).waitFor();
      await page.evaluate(()=>control.files.get('hold-older.json')());
      await afterFrame(page);await saveNow(page);
      assert.equal(await page.locator('#tape-title').textContent(),'Newest');
      assert.equal((await read(page)).title,'Newest');
      await importProject(page,'hold-edit.json',fixture({title:'A delayed import'}));
      await page.waitForFunction(()=>control.files.has('hold-edit.json'));
      await setMaster(page,.48);await saveNow(page);
      await page.evaluate(()=>control.files.get('hold-edit.json')());
      await afterFrame(page);
      assert.equal((await read(page)).master,.48);
      assert.equal(await page.locator('#tape-title').textContent(),'Newest');
    });

    await scenario('keyboard-timer',async page=>{
      const button=page.locator('[data-note="57"]');
      await button.press('Enter');
      await page.waitForFunction(()=>control.starts.length===1 && control.buttonTimers.length===1);
      await page.locator('#stop').click();
      await button.press('Enter');
      await page.waitForFunction(()=>control.starts.length===2 && control.buttonTimers.length===2);
      await page.evaluate(()=>control.buttonTimers[0]());
      assert(await button.evaluate(el=>el.classList.contains('ringing')));
      await page.evaluate(()=>control.buttonTimers[1]());
      assert(!(await button.evaluate(el=>el.classList.contains('ringing'))));
    },{options:{buttonTimers:true}});

    await scenario('loop-edit',async page=>{
      await page.locator('#play').click();
      await waitPressed(page,'#play',true);
      await page.evaluate(()=>{control.clock=.175+16/3+.09;});
      await page.waitForFunction(()=>Number(document.querySelector('#position').value)>.1);
      const before=Number(await page.locator('#position').inputValue());
      assert(before<1);
      const after=await page.locator('#bars').evaluate(async select=>{
        const position=document.querySelector('#position'), clock=document.querySelector('#clock');
        const rendered=new Promise(resolve=>{
          const observer=new MutationObserver(()=>{
            observer.disconnect();resolve(Number(position.value));
          });
          observer.observe(clock,{childList:true});
        });
        select.value='8';
        select.dispatchEvent(new Event('change',{bubbles:true}));
        return await rendered;
      });
      assert(Math.abs(before-after)<=.05,`Loop edit moved from ${before} to ${after}`);
    },{seed:fixture({tempo:180}),options:{clock:.1}});

    await scenario('visual-phase',async page=>{
      await page.locator('#play').click();
      await waitPressed(page,'#play',true);
      await page.evaluate(()=>{control.clock=.275;});
      await page.waitForFunction(()=>Number(document.querySelector('#position').value)>.1);
      assert(await page.locator('[data-note="60"]').evaluate(el=>el.classList.contains('tape-note')));
    },{options:{clock:.1}});

    await scenario('tape-clock',async page=>{
      await page.locator('#position').evaluate(el=>{el.value='41';el.dispatchEvent(new Event('change',{bubbles:true}));});
      await page.waitForFunction(()=>document.querySelector('#clock').textContent==='11·02');
      assert.equal(await page.locator('#tape-time').textContent(),'01:00.0');
    },{seed:fixture({tempo:41.02,bars:16})});

    await scenario('touch-and-visibility',async(page,context)=>{
      await page.locator('#play').tap();
      await waitPressed(page,'#play',true);
      const button=page.locator('[data-note="57"]');
      await button.scrollIntoViewIfNeeded();
      const rect=await button.boundingBox();
      assert(rect);
      const session=await context.newCDPSession(page);
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+rect.width/2,y:rect.y+rect.height*.8}]});
      await page.waitForFunction(()=>document.querySelector('[data-note="57"]').classList.contains('ringing'));
      await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
      assert.equal(await page.locator('.ringing').count(),0);
      await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitPressed(page,'#play',false);
      await page.waitForFunction(()=>control.contexts[0].state==='suspended');
      await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
      assert.equal(await pressed(page,'#play'),'false');
    },{viewport:{width:390,height:844}});

    await scenario('compose-first-use-touch',async page=>{
      await page.locator('#compose').tap();
      assert.equal(await page.locator('#tape-title').textContent(),'Untitled');
      await saveNow(page);
      assert.equal((await read(page)).hits.length,0);
      const first=await raw(page);
      await page.locator('#compose').tap();await saveNow(page);
      assert.equal(await raw(page),first);
    },{seed:null,viewport:{width:390,height:844}});

    await scenario('compose-keeps-recordings',async page=>{
      await take(page);await page.locator('#stop').click();
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.hits.length>0,key);
      const overdub=await read(page);
      assert(overdub.hits.length>1);
      await page.locator('#overdub').uncheck();
      await take(page,'s');await page.locator('#stop').click();await saveNow(page);
      const replacement=await read(page);
      assert.notDeepEqual(replacement.hits,overdub.hits);
      await page.locator('#compose').press('Enter');
      await page.locator('#compose').click();await saveNow(page);
      assert.deepEqual(await read(page),replacement);
      assert.equal(await page.locator('#tape-title').textContent(),replacement.title);
      assert(await page.locator('#undo').isEnabled());
      await page.locator('#undo').click();await saveNow(page);
      assert.deepEqual(await read(page),overdub);
      await page.reload();
      assert.equal(await page.locator('#tape-title').textContent(),overdub.title);
      await page.locator('#compose').click();await saveNow(page);
      assert.deepEqual(await read(page),overdub);
    },{seed:null});

    await scenario('compose-keeps-pending-edits',async page=>{
      await setMaster(page,.47);
      await page.locator('#tempo').fill('126');
      await page.locator('#tempo').press('Tab');
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#bars').selectOption('8');
      await page.locator('#burn').click();
      await page.locator('#song-title').fill('Synthetic owner title');
      await page.locator('#artist').fill('Synthetic credit');
      await page.locator('#dedication').fill('Synthetic note');
      await page.getByRole('button',{name:'Close CD export'}).click();
      assert.equal(await raw(page),null);
      await page.locator('#compose').click();await saveNow(page);
      const restored=await read(page);
      assert.deepEqual([restored.title,restored.artist,restored.dedication,restored.tempo,restored.bars,restored.master],
        ['Synthetic owner title','Synthetic credit','Synthetic note',126,8,.47]);
      assert(restored.hits.length>1);
    },{seed:null,options:{holdSave:true}});

    await scenario('compose-keeps-unsaved-and-recovered-work',async page=>{
      await setMaster(page,.71);await saveNow(page);
      assert.equal((await read(page)).master,.55);
      await page.locator('#compose').click();
      assert.equal(await page.locator('#master-value').textContent(),'71%');
      await page.locator('#review-save').click();
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#load-save').click();
      await page.locator('#compose').click();
      assert.equal(await page.locator('#tape-title').textContent(),fixture().title);
      assert.equal(await page.locator('#master-value').textContent(),'55%');
    },{options:{read:true,write:true}});

    await scenario('compose-keeps-edit-after-write-denial',async page=>{
      await setMaster(page,.72);await saveNow(page);
      assert.match(await notice(page).textContent(),/could not be saved/);
      assert.equal(await raw(page),null);
      const title=await page.locator('#tape-title').textContent();
      await page.locator('#compose').click();
      assert.equal(await page.locator('#tape-title').textContent(),title);
      assert.equal(await page.locator('#master-value').textContent(),'72%');
      await page.evaluate(()=>{control.writeFailure=false;});
      await page.locator('#retry-save').click();
      assert.equal((await read(page)).master,.72);
      assert((await read(page)).hits.length>0);
    },{seed:null,options:{write:true,holdSave:true}});

    await scenario('compose-keeps-pending-recording',async page=>{
      await page.locator('#record').click();
      await page.waitForFunction(()=>!!control.resume);
      const title=await page.locator('#tape-title').textContent();
      await page.locator('#compose').click();
      assert.equal(await page.locator('#tape-title').textContent(),title);
      await page.evaluate(()=>control.resume());
      await waitPressed(page,'#record',true);
      await page.keyboard.press('a');
      await page.locator('#stop').click();await saveNow(page);
      const session=await read(page);
      assert.equal(session.title,title);
      assert(session.hits.length>1);
    },{seed:null,options:{resume:true}});

    await scenario('take-save-feedback',async page=>{
      await take(page);
      assert.equal(await page.locator('#status').textContent(),'Take complete.');
      await saveNow(page);
      assert.equal(await page.locator('#status').textContent(),'Take complete.');
      assert.match(await notice(page).textContent(),/could not be saved/);
      assert.equal((await read(page)).hits.length,0);
      await page.evaluate(()=>{control.writeFailure=false;});
      await page.locator('#retry-save').click();
      assert.equal((await read(page)).hits.length,1);
      assert.equal(await page.locator('#status').textContent(),'Take saved.');
    },{seed:fixture({hits:[]}),options:{write:true,holdSave:true}});

    await scenario('newer-edit-clears-take-feedback-ownership',async page=>{
      await take(page);await saveNow(page);
      assert.match(await notice(page).textContent(),/could not be saved/);
      await setMaster(page,.51);
      await page.evaluate(()=>{control.writeFailure=false;});
      await page.locator('#retry-save').click();
      const session=await read(page);
      assert.equal(session.hits.length,1);
      assert.equal(session.master,.51);
      assert.equal(await page.locator('#status').textContent(),'Take complete.');
    },{seed:fixture({hits:[]}),options:{write:true,holdSave:true}});

    await scenario('blocked-and-stale-take-feedback',async(page,context)=>{
      await take(page);await saveNow(page);
      assert.equal(await page.locator('#status').textContent(),'Take complete.');
      assert.equal((await read(page)).hits.length,0);
      assert.match(await notice(page).textContent(),/Automatic saving is paused/);
      await page.locator('#stop').click();
      await importProject(page,'new.json',fixture({title:'Different project'}));
      await page.locator('#tape-title').getByText('Different project',{exact:true}).waitFor();
      await page.locator('#review-save').click();
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#replace-save').click();
      assert.equal(await page.locator('#status').textContent(),'Current session saved.');
      const sibling=await context.newPage();await sibling.goto(url);
      assert.equal((await read(sibling)).title,'Different project');
    },{seed:fixture({hits:[]}),options:{read:true,holdSave:true}});

    await scenario('hero-plays-empty-session-without-replacement',async page=>{
      await page.locator('#clear-track').click();await saveNow(page);
      const before=await raw(page);
      assert.equal((await read(page)).hits.length,0);
      await page.locator('#demo').click();
      await waitPressed(page,'#play',true);
      await page.locator('#stop').click();await saveNow(page);
      assert.equal(await raw(page),before);
      assert.equal(await page.locator('#tape-title').textContent(),fixture().title);
    });

    assert(checks>0, 'At least one scenario ran');
    console.log(`${checks} session reliability scenarios passed in Chromium ${browser.version()}`);
  } finally {await browser.close();}
}

main().catch(error=>{console.error(error);process.exitCode=1;});
