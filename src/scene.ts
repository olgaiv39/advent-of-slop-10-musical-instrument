import type { Project } from './music.ts';

const clockAt=Date.now();
const rand=(i:number)=>((i*73.383+.29)%1+1)%1;
const flurries=Array.from({length:43},(_,i)=>({x:.324+rand(i+9)*.571,y:rand(i+21)*.56,rate:.009+rand(i+38)*.033,size:.42+rand(i+47)*1.12}));
const windows=[
  [.447,.106],[.447,.122],[.533,.205],[.534,.219],[.393,.272],[.394,.284],
  [.534,.367],[.526,.378],[.651,.27],[.666,.251],[.627,.292],[.701,.325],
] as const;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');

export function winter(image: HTMLImageElement, canvas: HTMLCanvasElement, levels: () => readonly number[], tick: () => void) {
  const c=canvas.getContext('2d')!;
  let previous=0,id=0,painted=0;
  let amount=[0,0,0,0,0,0];
  const draw=(now:number)=>{
    id=0;
    if(document.hidden)return;
    tick();
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(now-previous>=37 && w && h && image.naturalWidth && (!reduced.matches || !painted)){
      previous=now;
      const scale=Math.min(1.35,devicePixelRatio);
      const px=Math.round(w*scale),py=Math.round(h*scale);
      if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py;}
      c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);
      const k=Math.max(w/image.naturalWidth,h/image.naturalHeight);
      const iw=image.naturalWidth*k,ih=image.naturalHeight*k,ox=(w-iw)*.63,oy=(h-ih)*.57;
      const x=(p:number)=>ox+p*iw,y=(p:number)=>oy+p*ih;
      const time=reduced.matches?0:now/1000;
      const signal=levels();
      amount=amount.map((v,i)=>v*.90+(signal[i]??0)*.10);
      c.save();
      c.beginPath();c.rect(x(.318),y(.009),iw*.230,ih*.556);c.rect(x(.595),y(.008),iw*.298,ih*.550);c.clip();
      const colors=c.createLinearGradient(0,y(0),0,y(.60));
      colors.addColorStop(0,`rgba(147,171,193,${.019+amount[3]!*.19})`);
      colors.addColorStop(1,`rgba(233,148,88,${amount[2]!*.10})`);
      c.fillStyle=colors;c.fillRect(x(.31),y(0),iw*.59,ih*.58);
      c.fillStyle='#efe8d8';
      for(const [i,s] of flurries.entries()){
        const ay=(s.y+time*s.rate*(1+amount[4]!*1.3))%.56;
        const ax=s.x+Math.sin(ay*7.9+time*.31+i)*.019;
        c.globalAlpha=.13+(i%7)*.053+amount[4]!*.11;
        c.fillRect(x(ax),y(ay),s.size*(.65+iw/1550),s.size*.88);
      }
      c.globalAlpha=1;
      for(const [i,[ax,ay]] of windows.entries()){
        const glow=amount[0]!*(.43+.46*Math.sin(time*(.31+i*.023)+i*4.15));
        const intensity=Math.max(0,glow);
        if(intensity<.027)continue;
        c.fillStyle=`rgba(255,182,105,${intensity*.39})`;
        c.fillRect(x(ax),y(ay),Math.max(1,iw*.005),Math.max(1,ih*.0087));
      }
      if(amount[1]!>.022){
        c.lineWidth=1.1;
        c.strokeStyle=`rgba(241,195,147,${amount[1]!*.12})`;
        for(let i=0;i<5;i++){
          c.beginPath();c.moveTo(x(.603+i*.032),y(.497));c.lineTo(x(.763+i*.032),y(.07));c.stroke();
        }
      }
      if(!reduced.matches) {
        const pass=((time+4)%22)/22;
        if(pass>.76){
          const ax=.67+(pass-.76)*.89;
          const ay=.464-(ax-.70)*.049;
          c.globalAlpha=Math.sin((pass-.76)/.24*Math.PI)*.52;
          c.fillStyle='#ffd2a0';
          for(const d of [0,.013])c.fillRect(x(ax+d),y(ay),iw*.0034,ih*.003);
          c.globalAlpha=1;
        }
      }
      c.restore();
      if(!reduced.matches){
        c.save();c.lineWidth=1.16;
        for(let i=0;i<11;i++){
          const rise=((time*.33+i*.123)%1);
          const ax=.861+Math.sin(time*.49+i)*.008*rise;
          const ay=.813-rise*.109;
          c.strokeStyle=`rgba(234,216,185,${(.15+amount[5]!*.10)*Math.sin(rise*Math.PI)})`;
          c.beginPath();c.moveTo(x(ax),y(ay));
          c.quadraticCurveTo(x(ax-.012*rise),y(ay+.016),x(ax+.010*rise),y(ay+.026));c.stroke();
        }
        c.restore();
      }
      if(iw>560 && w>570){
        const minute=17+Math.floor((Date.now()-clockAt)/60000);
        c.save();c.translate(x(.910),y(.762));c.rotate(.082);
        const size=Math.max(8,iw*.016);
        c.fillStyle='#261715';c.fillRect(-size*1.72,-size*.68,size*3.44,size*1.12);
        c.font=`600 ${size}px monospace`;c.textAlign='center';c.textBaseline='middle';
        c.shadowBlur=4;c.shadowColor='#e84738';c.fillStyle='#e4654e';
        c.fillText(`${String(Math.floor(minute/60)%24).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`,0,0);
        c.restore();
      }
      painted=1;
    }
    id=requestAnimationFrame(draw);
  };
  new ResizeObserver(()=>{painted=0;}).observe(canvas);
  reduced.addEventListener('change',()=>{painted=0;});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){cancelAnimationFrame(id);id=0;}
    else if(!id)id=requestAnimationFrame(draw);
  });
  id=requestAnimationFrame(draw);
}

export async function album(image: HTMLImageElement, project: Project, audio: AudioBuffer) {
  await image.decode();
  const cover=document.createElement('canvas');
  cover.width=cover.height=2400;
  const c=cover.getContext('2d')!;
  c.scale(2.4,2.4);
  const k=Math.max(1000/image.naturalHeight,1000/image.naturalWidth);
  c.drawImage(image,(1000-image.naturalWidth*k)*.59,0,image.naturalWidth*k,image.naturalHeight*k);
  const shade=c.createLinearGradient(0,0,0,1000);
  shade.addColorStop(0,'#111313bc');shade.addColorStop(.24,'#17151445');
  shade.addColorStop(.50,'#18141316');shade.addColorStop(1,'#100e0bea');
  c.fillStyle=shade;c.fillRect(0,0,1000,1000);
  const side=c.createLinearGradient(0,0,790,0);
  side.addColorStop(0,'#1914109e');side.addColorStop(1,'#17130e00');
  c.fillStyle=side;c.fillRect(0,0,1000,1000);
  c.strokeStyle='#e6d1a26d';c.lineWidth=1;c.strokeRect(45,45,910,910);
  c.fillStyle='#e3c797';c.font='15px monospace';c.fillText('WARSZAWA  /  00:17',77,95);
  c.fillStyle='#f0e2c9';c.font='400 84px Georgia';c.fillText('December,',72,192);
  c.font='italic 93px Georgia';c.fillText('2000',77,276);

  const first=audio.getChannelData(0),second=audio.getChannelData(Math.min(1,audio.numberOfChannels-1));
  const slices=188;
  const amplitudes=Array.from({length:slices},(_,i)=>{
    const start=Math.floor(i*first.length/slices),end=Math.floor((i+1)*first.length/slices);
    let sum=0,peak=0,n=0;
    for(let j=start;j<end;j+=5){
      const s=(first[j]!+second[j]!)*.5;
      sum+=s*s;peak=Math.max(peak,Math.abs(s));n++;
    }
    return Math.sqrt(sum/Math.max(1,n))*.65+peak*.35;
  });
  const peak=Math.max(.001,...amplitudes);
  c.strokeStyle='#e4bb83a8';c.lineWidth=1.8;c.beginPath();
  const left=79,right=921,base=693;
  amplitudes.forEach((v,i)=>{
    const x=left+(right-left)*i/(slices-1),h=Math.max(.55,v/peak*40);
    c.moveTo(x,base-h);c.lineTo(x,base+h);
  });c.stroke();
  c.fillStyle='#dab486';c.font='12px monospace';c.fillText('TRACK 01',79,772);
  const title=project.title.trim()||'Untitled';
  c.font='italic 54px Georgia';c.fillStyle='#f3e7d4';
  c.fillText(title,76,834,840);
  c.font='17px monospace';c.fillStyle='#e2cda7';
  if(project.artist.trim())c.fillText(project.artist.trim(),79,868,790);
  c.font='italic 24px Georgia';c.fillStyle='#dbc3a1';
  if(project.dedication.trim())c.fillText(project.dedication.trim(),79,910,840);
  const png=await new Promise<Blob | null>(resolve=>cover.toBlob(resolve,'image/png'));
  if(!png)throw new Error('The album cover did not encode.');
  return png;
}
