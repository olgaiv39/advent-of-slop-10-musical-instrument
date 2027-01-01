const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {cpus,platform,release,arch}=require('node:os');
const {createServer}=require('node:http');
const runs=[0,25,50,100,145,200,300,420,500,750,1000];

async function origin(){
  if(process.env.BENCH_MODULE_URL)return {url:process.env.BENCH_MODULE_URL,close(){}};
  const {stripTypeScriptTypes}=require('node:module');
  assert.equal(typeof stripTypeScriptTypes,'function','Use the repository-pinned Node version.');
  const sources=new Map();
  for(const name of ['audio.ts','music.ts','transport.ts']){
    const source=await fs.readFile(path.join(__dirname,'../src',name),'utf8');
    sources.set('/'+name,stripTypeScriptTypes(source));
  }
  const server=createServer((req,res)=>{
    const file=new URL(req.url,'http://127.0.0.1').pathname;
    if(file==='/')res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><button id="start">Run synthetic clock</button>');
    else if(sources.has(file))res.writeHead(200,{'Content-Type':'text/javascript'}).end(sources.get(file));
    else res.writeHead(404).end();
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  return {url:'http://127.0.0.1:'+server.address().port+'/',close(){server.closeAllConnections();server.close();}};
}

(async()=>{
  const repetitions=Number(process.argv[2]||3);
  assert(Number.isInteger(repetitions)&&repetitions>=2&&repetitions<=10);
  const local=await origin();
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--mute-audio']});
  const rows=[];
  try{
    for(let i=-1;i<repetitions;i++){
      const population=i%2===0?runs:[...runs].reverse();
      for(const stall of (i<0?[25,300]:population)){
        const page=await browser.newPage({viewport:{width:1280,height:800}});
        await page.goto(local.url);
        await page.evaluate(async({stall,index})=>{
          const {Transport}=await import('./transport.ts');
          const {blank}=await import('./music.ts');
          function run(){
            window.benchResult=(async()=>{
              const context=new AudioContext();
              await context.resume();
              const gate=context.createGain();
              gate.gain.value=0;
              gate.connect(context.destination);
              const project=blank(120,4);
              const counts=180;
              for(let n=0;n<counts;n++)project.hits.push({track:0,key:48,beat:n/16+.02,length:.02,velocity:.2});
              const transport=new Transport(project,()=>{},()=>{});
              transport.context=context;
              const scheduled=[];
              const callbacks=[];
              const voices=new Set();
              transport.sound={
                buffers(){},
                hit(hit,at){
                  const id=project.hits.indexOf(hit);
                  const wave=context.createOscillator();
                  wave.frequency.value=233;
                  wave.connect(gate);
                  const submitted=context.currentTime;
                  wave.start(at);
                  wave.stop(at+.013);
                  scheduled.push({id,at,submitted});
                  voices.add(wave);
                  wave.onended=()=>{wave.disconnect();voices.delete(wave);};
                  return {end:at+.013,off(){
                    try{wave.stop();}catch{}
                  }};
                },
              };
              const schedule=transport.schedule.bind(transport);
              transport.schedule=()=>{
                const from=performance.now(),current=context.currentTime;
                schedule();
                callbacks.push({time:current,wall:from,costMs:performance.now()-from});
              };
              transport.startReady();
              const start=transport.originTime;
              const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
              await delay(240+(index<0?0:index*13));
              const stallStarted=performance.now();
              const before=context.currentTime;
              while(performance.now()-stallStarted<stall){ /* deliberate main-thread block */ }
              const after=context.currentTime;
              const actualStall=performance.now()-stallStarted;
              await delay(280);
              const end=context.currentTime;
              transport.stop();
              const remaining=voices.size;
              for(const voice of voices)voice.disconnect();
              gate.disconnect();
              const sampleRate=context.sampleRate;
              await context.close();
              return {stall,index,actualStall,blockAudioMs:(after-before)*1000,origin:start,stopTime:end,
                before,after,scheduled,callbacks,sampleRate,voicesAtStop:remaining};
            })();
          }
          document.querySelector('#start').addEventListener('click',run,{once:true});
        },{stall,index:i});
        await page.locator('#start').click();
        const raw=await page.evaluate(()=>window.benchResult);
        const first=raw.callbacks[0].time;
        const last=raw.callbacks.at(-1).time;
        const candidates=Array.from({length:180},(_,id)=>({id,time:raw.origin+(id/16+.02)/2})).filter(e=>e.time<last+.145);
        const ids=new Map(raw.scheduled.map(event=>[event.id,event]));
        const duplicate=raw.scheduled.length-ids.size;
        const missed=candidates.filter(event=>!ids.has(event.id));
        const firstRecovered=raw.scheduled.find(event=>event.submitted>=raw.after);
        const phaseMs=Math.max(0,...raw.scheduled.map(e=>Math.abs(e.at-(raw.origin+(e.id/16+.02)/2))*1000));
        assert.equal(duplicate,0);
        assert(phaseMs<1e-6);
        if(i>=0)rows.push({...raw,first,last,expected:candidates.length,missed:missed.length,duplicate,phaseMs,
          peakBatch:Math.max(...Object.values(raw.scheduled.reduce((b,e)=>(b[e.submitted]=(b[e.submitted]??0)+1,b),{}))),
          recoveryMs:firstRecovered?(firstRecovered.at-raw.after)*1000:null});
        await page.context().close();
      }
    }
  }finally{await browser.close();local.close();}
  console.log(JSON.stringify({schema:1,nativeAudio:true,repetitions,environment:{chrome:browser.version(),
    node:process.version,cpu:cpus()[0]?.model,arch:arch(),os:platform(),release:release()},rows}));
})().catch(err=>{console.error(err);process.exitCode=1;});
