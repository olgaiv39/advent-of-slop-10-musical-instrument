const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');
const slug='advent-of-slop-10-musical-instrument';
const url=process.env.PLAY_URL || `http://127.0.0.1:4173/${slug}/`;
const capture=!process.env.PLAY_URL;
const storage='december-2000-v1';
const demos=['Snowfall','Things Unsaid','Somewhere to Go','Coming Home'];
const dim=b=>[b.readUInt32BE(16),b.readUInt32BE(20)];

function wav(bytes,expected){
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.toString('ascii',8,12),'WAVE');
  assert.equal(bytes.toString('ascii',12,16),'fmt ');
  assert.equal(bytes.readUInt16LE(20),1);
  assert.equal(bytes.readUInt16LE(22),2);
  assert.equal(bytes.readUInt32LE(24),44100);
  assert.equal(bytes.readUInt16LE(34),16);
  assert.equal(bytes.toString('ascii',36,40),'data');
  assert.equal(bytes.readUInt32LE(40),bytes.length-44);
  const duration=(bytes.length-44)/176400;
  assert.ok(duration>=expected+2.35 && duration<expected+12,`duration ${duration}, expected ${expected}`);
  let peak=0,sum=0,n=0,clipped=0, tail=0;
  for(let i=44;i+1<bytes.length;i+=2){
    const value=Math.abs(bytes.readInt16LE(i))/32768;
    peak=Math.max(peak,value);if(value>=.999)clipped++;
    if(i%20===4){sum+=value*value;n++;}
    if(i>bytes.length-17640)tail=Math.max(tail,value);
  }
  const rms=Math.sqrt(sum/n);
  assert.ok(peak>.025 && rms>.003,`quiet mix ${peak}, ${rms}`);
  assert.equal(clipped,0);
  assert.ok(tail<.005,`Tail is quiet at file end ${tail}`);
  return [duration.toFixed(2),peak.toFixed(3),rms.toFixed(3)];
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--autoplay-policy=user-gesture-required']});
  const errors=[];
  if(capture)await fs.mkdir('qa-output',{recursive:true});
  async function frame(page){
    const sizes=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,document.querySelector('#keys').clientWidth,document.querySelector('#keys').clientHeight]);
    assert.ok(sizes[1]<=sizes[0],`overflow at ${sizes.join(' ')}`);
    assert.ok(sizes[2]>280&&sizes[3]>=110);
  }
  async function open(w,h,mobile=false){
    const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile,acceptDownloads:true});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.addInitScript(()=>{
      window.contexts=[];window.starts=[];
      const Original=window.AudioContext;
      window.AudioContext=class extends Original {
        constructor(...args){super(...args);window.contexts.push(this);}
      };
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(at=0,...rest){
        if(this.context instanceof Original)window.starts.push({at,rate:this.playbackRate.value});
        return start.call(this,at,...rest);
      };
    });
    const result=await page.goto(url);assert.ok(result.ok());
    await page.locator('#room-art').evaluate(async image=>{await image.decode();if(!image.naturalWidth)throw Error('Room failed');});
    assert.equal(await page.evaluate(()=>window.contexts.length),0,'Page load is silent');
    await frame(page);
    return page;
  }
  async function exportFile(page,id){
    const pending=page.waitForEvent('download',{timeout:35000});
    await page.locator(id).click();
    const file=await pending;
    assert.equal(await file.failure(),null);
    const bytes=await fs.readFile(await file.path());
    return {file,bytes};
  }
  async function coverProof(page,bytes){
    const output=await page.evaluate(async data=>{
      const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
      assertDimensions(image);
      function assertDimensions(i){if(i.naturalWidth!==2400||i.naturalHeight!==2400)throw Error('Wrong cover size');}
      const c=document.createElement('canvas');c.width=c.height=630;c.getContext('2d').drawImage(image,0,0,630,630);
      return c.toDataURL('image/jpeg',.91).split(',')[1];
    },bytes.toString('base64'));
    if(capture)await fs.writeFile('qa-output/album-review.jpg',Buffer.from(output,'base64'));
  }
  async function project(page,cut){
    return page.waitForFunction(([key,num])=>JSON.parse(localStorage.getItem(key))?.hits.length===num,[storage,cut]);
  }
  async function take(page,key){
    await page.getByRole('button',{name:'Record',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#record').getAttribute('aria-pressed')==='true');
    await page.keyboard.down(key);
    await page.waitForTimeout(290);
    await page.keyboard.up(key);
    await page.getByRole('button',{name:'Record',exact:true}).click();
  }
  async function value(page,id,value){
    await page.locator(id).evaluate((input,n)=>{
      input.value=String(n);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
    }, value);
  }

  try {
    const page=await open(1440,900);
    assert.equal(await page.title(),'December, 2000');
    const badge=page.locator('advent-badge');
    assert.equal(await badge.getAttribute('day'),'10');
    assert.equal(await badge.getAttribute('name'),'Musical instrument');
    await badge.getByRole('button',{name:'Share'}).click();
    assert.match(await badge.getByRole('link',{name:'LinkedIn'}).getAttribute('href'),/linkedin.com/);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:/Play a demo/}).click();
    await page.waitForFunction(()=>window.contexts[0]?.state==='running'&&window.starts.length>0);
    if(capture){
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'qa-output/desktop.jpg',type:'jpeg',quality:92});
      await page.setViewportSize({width:1200,height:630});
      await page.evaluate(()=>scrollTo(0,0));
      await page.keyboard.down('f');
      await page.waitForTimeout(190);
      await frame(page);
      await page.screenshot({path:'public/preview.png'});
      assert.deepEqual(dim(await fs.readFile('public/preview.png')),[1200,630]);
      await page.keyboard.up('f');
      await page.setViewportSize({width:1440,height:900});
    }
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForTimeout(100);
    const paused=await page.locator('#tape-time').textContent();
    await page.waitForTimeout(170);
    assert.equal(await page.locator('#tape-time').textContent(),paused);
    await page.getByRole('button',{name:'Play',exact:true}).click();
    await page.getByRole('button',{name:'Stop',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#tape-time').textContent==='00:00.0');

    for(let i=0;i<6;i++) {
      await page.locator('#track-select').selectOption(String(i));
      await page.keyboard.down('a');
      await page.waitForFunction(track=>{
        const node=document.querySelector(`[data-channel="${track}"] .meter span`);
        return Number(node.style.transform.slice(7,-1))>.018;
      },i,{timeout:8500});
      await page.keyboard.up('a');
    }
    await page.locator('#track-select').selectOption('0');
    await page.getByRole('button',{name:'Sustain',exact:true}).click();
    await page.keyboard.down('a');
    await page.keyboard.up('a');
    assert.ok(await page.locator('.ringing').count()>0);
    await page.getByRole('button',{name:'Sustain',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('.ringing'));
    await page.getByRole('button',{name:'D minor pentatonic',exact:true}).click();
    assert.equal(await page.locator('.key:disabled').count(),0);
    await page.getByRole('button',{name:'Chromatic',exact:true}).click();
    const pointerKey=page.locator('button[data-note="57"]');
    await pointerKey.scrollIntoViewIfNeeded();
    const rect=await pointerKey.boundingBox();assert.ok(rect);
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height*.87);
    await page.mouse.down();
    await page.waitForFunction(()=>document.querySelector('[data-note="57"]').classList.contains('ringing'));
    await page.mouse.up();
    await page.getByRole('button',{name:'Stop',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('.ringing'));

    for(let i=0;i<4;i++){
      await page.locator(`[data-demo="${i}"]`).click();
      await page.waitForFunction(name=>document.querySelector('#tape-title').textContent===name&&document.querySelector('#play').getAttribute('aria-pressed')==='true',demos[i]);
      await page.getByRole('button',{name:'Stop',exact:true}).click();
      await page.getByRole('button',{name:'Burn a CD'}).click();
      const f=await exportFile(page,'#wav');
      const tempo=[72,78,76,70][i];
      console.log(demos[i],...wav(f.bytes,64*60/tempo));
      if(i===3){
        await page.locator('#song-title').fill('Coming Home');
        await page.locator('#artist').fill('Window Sessions');
        await page.locator('#dedication').fill('For the quiet hours.');
        if(capture)await page.locator('#cd').screenshot({path:'qa-output/cd-polish.jpg',type:'jpeg',quality:94});
        const print=await exportFile(page,'#cover');
        assert.equal(print.file.suggestedFilename(),'coming-home-cover.png');
        assert.deepEqual(dim(print.bytes),[2400,2400]);
        await coverProof(page,print.bytes);
        if(capture)await print.file.saveAs('qa-output/album.png');
        const saved=await exportFile(page,'#json');
        const project=JSON.parse(saved.bytes.toString());
        assert.equal(project.artist,'Window Sessions');assert.ok(project.hits.length>30);
        await page.getByRole('button',{name:'Close CD export'}).click();
        await page.locator('#import').setInputFiles({name:'saved.json',mimeType:'application/json',buffer:saved.bytes});
        await page.getByText('Project opened.',{exact:true}).waitFor();
      }else await page.getByRole('button',{name:'Close CD export'}).click();
    }

    await page.getByRole('button',{name:'Mute Bass',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Mute Bass',exact:true}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Solo Midnight Piano'}).click();
    await value(page,'[data-volume="0"]',.62);await value(page,'#master',.67);
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).master===.67,storage);
    await page.reload();
    assert.equal(await page.locator('#master').inputValue(),'.67'.replace(/^\./,'0.'));
    assert.equal(await page.getByRole('button',{name:'Mute Bass',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('button',{name:'Solo Midnight Piano'}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Mute Bass',exact:true}).click();
    await page.getByRole('button',{name:'Solo Midnight Piano'}).click();
    await page.getByRole('button',{name:'Clear composition'}).click();
    await page.getByRole('button',{name:'Clear tracks'}).click();
    await value(page,'#bars',4);await value(page,'#tempo',180);
    await take(page,'a');await project(page,1);
    await page.locator('#track-select').selectOption('1');
    await take(page,'s');await project(page,2);
    await page.getByRole('button',{name:'Undo last recording'}).click();
    await project(page,1);
    const hit=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).hits[0],storage);
    assert.equal(hit.track,0);
    await page.locator('#track-select').selectOption('0');
    await page.getByRole('checkbox',{name:'Overdub'}).uncheck();
    await take(page,'d');
    await page.waitForFunction(([k,key])=>{const p=JSON.parse(localStorage.getItem(k));return p?.hits.length===1&&p.hits[0].key!==key;},[storage,hit.key]);
    const replacement=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).hits[0],storage);
    assert.notEqual(replacement.key,hit.key);
    await page.getByRole('button',{name:'Clear selected track'}).click();await project(page,0);

    const cadence=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);
    cadence.title='Loop precision';
    cadence.hits=[{track:0,key:57,beat:.25,length:.4,velocity:.75}];
    await page.locator('#import').setInputFiles({name:'loop.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(cadence))});
    await page.waitForFunction(()=>document.querySelector('#tape-title').textContent==='Loop precision');
    await page.evaluate(()=>{window.starts=[];});
    await page.getByRole('button',{name:'Play',exact:true}).click();
    await page.waitForFunction(()=>window.starts.length>=2,undefined,{timeout:9500});
    const exact=await page.evaluate(()=>window.starts.slice(0,2));
    assert.ok(Math.abs((exact[1].at-exact[0].at)-16*60/180)<.009);
    await page.getByRole('button',{name:'Stop',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('.ringing') && [...document.querySelectorAll('.meter span')].every(n=>Number(n.style.transform.slice(7,-1))<.025));
    console.log('Recording replacement, silence after Stop, and exact 4-bar loop scheduling verified.');
    await page.setViewportSize({width:1280,height:800});
    await frame(page);
    await page.close();

    const mobile=await open(390,844,true);
    if(capture)await mobile.screenshot({path:'qa-output/mobile.jpg',type:'jpeg',quality:90});
    await mobile.getByRole('button',{name:'Start composing'}).tap();
    assert.equal(await mobile.locator('#tape-title').textContent(),'Untitled');
    await mobile.locator('button[data-note="57"]').tap();
    await mobile.waitForFunction(()=>window.contexts[0]?.state==='running');
    await mobile.locator('#mixer summary').tap();
    assert.equal(await mobile.locator('#mixer').evaluate(el=>el.open),true);
    await mobile.getByRole('button',{name:'Record',exact:true}).tap();
    await mobile.waitForFunction(()=>document.querySelector('#record').getAttribute('aria-pressed')==='true');
    await mobile.locator('button[data-note="57"]').tap();
    await mobile.getByRole('button',{name:'Record',exact:true}).tap();
    await project(mobile,1);
    await mobile.getByRole('button',{name:'Burn a CD'}).tap();
    const card=mobile.locator('#cd');
    await card.waitFor();
    assert.equal(await card.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
    if(capture)await card.screenshot({path:'qa-output/cd-mobile-polish.jpg',type:'jpeg',quality:92});
    await mobile.getByRole('button',{name:'Close CD export'}).tap();
    await mobile.setViewportSize({width:844,height:390});
    await frame(mobile);
    if(!capture){
      const og=await mobile.locator('meta[property="og:image"]').getAttribute('content');
      assert.equal(og, new URL('preview.png', process.env.PAGES_SITE_URL || url).href);
      const image=await mobile.request.get(new URL('preview.png', url).href);assert.ok(image.ok());
      assert.deepEqual(dim(await image.body()),[1200,630]);
    }
    await mobile.close();
    assert.deepEqual(errors,[]);
    console.log('Chromium desktop, laptop and mobile portrait/landscape: silent before interaction, six responsive instruments, four valid non-clipping WAV arrangements, exact loop scheduling, recording/overdub/replace/undo, mute/solo/volume, touch and keyboard voices, saved/imported JSON and a decoded 2400 × 2400 cover.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
