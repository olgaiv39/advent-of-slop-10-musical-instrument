export const tracks = [
  { name: 'Midnight Piano', short: 'Piano', color: '#c4aa7f', volume: .79 },
  { name: 'Electric Guitar', short: 'Guitar', color: '#8fa599', volume: .65 },
  { name: 'Bass', short: 'Bass', color: '#a6947d', volume: .68 },
  { name: 'Strings', short: 'Strings', color: '#a19aad', volume: .46 },
  { name: 'Electronic Pulse', short: 'Pulse', color: '#c69780', volume: .47 },
  { name: 'Winter Atmosphere', short: 'Winter', color: '#8c9da7', volume: .46 },
] as const;
export type Track = 0 | 1 | 2 | 3 | 4 | 5;
export type Hit = { track: Track; key: number; beat: number; length: number; velocity: number };
export type Mixer = { volume: number; mute: boolean; solo: boolean };
export type Project = {
  version: 1;
  title: string;
  artist: string;
  dedication: string;
  tempo: number;
  bars: 4 | 8 | 16;
  master: number;
  mix: Mixer[];
  hits: Hit[];
};

export const presets = [
  { title: 'Snowfall', tempo: 72 },
  { title: 'Things Unsaid', tempo: 78 },
  { title: 'Somewhere to Go', tempo: 76 },
  { title: 'Coming Home', tempo: 70 },
] as const;
export const beatCount = (p: Project) => p.bars * 4;
export const secondsPerBeat = (p: Project) => 60 / p.tempo;
export const mod = (x: number, y: number) => ((x % y) + y) % y;
export const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = (key: number) => names[mod(key, 12)]! + (Math.floor(key / 12) - 1);
export const inScale = (key: number) => [0, 2, 5, 7, 9].includes(mod(key, 12));

export function blank(tempo = 74, bars: Project['bars'] = 8): Project {
  return {
    version: 1, title: 'Untitled', artist: '', dedication: '', tempo, bars, master: .78,
    mix: tracks.map(t => ({ volume: t.volume, mute: false, solo: false })), hits: [],
  };
}

const chords = {
  d: { bass: 38, notes: [50, 57, 60, 65], top: [62, 69, 72, 77] },
  flat: { bass: 34, notes: [46, 53, 57, 60], top: [58, 65, 69, 72] },
  c: { bass: 36, notes: [48, 55, 60, 62], top: [60, 67, 72, 74] },
  g: { bass: 31, notes: [43, 53, 58, 62], top: [55, 65, 70, 74] },
  f: { bass: 41, notes: [48, 53, 57, 67], top: [60, 65, 69, 79] },
  a: { bass: 33, notes: [45, 52, 57, 62], top: [57, 64, 69, 74] },
} as const;
type Chord = keyof typeof chords;
const progressions: readonly (readonly Chord[])[] = [
  ['d','d','flat','flat','g','g','c','c','d','d','f','flat','g','flat','a','d'],
  ['d','c','flat','g','d','c','g','g','flat','c','d','a','flat','g','a','d'],
  ['g','g','flat','flat','d','c','g','a','d','flat','c','g','flat','f','a','d'],
  ['f','f','c','d','flat','flat','f','c','g','flat','f','c','flat','g','a','d'],
];

export function demo(index: number): Project {
  const song = presets[index] ?? presets[0];
  const p = blank(song.tempo, 16);
  p.title = song.title;
  const progression = progressions[index] ?? progressions[0]!;
  const hits = p.hits;
  const add = (track: Track, key: number, beat: number, length: number, velocity: number) =>
    hits.push({track,key,beat,length,velocity});
  const chord = (track: Track, notes: readonly number[], beat: number, duration: number, velocity: number, spread = .017) => {
    notes.forEach((key, i) => add(track,key,beat+i*spread,duration-i*spread,velocity*(1-i*.085)));
  };
  const hush = (bar: number) => bar === 15 ? .66 : 1;
  for (let bar=0;bar<16;bar++) {
    const b=bar*4;
    const h=chords[progression[bar]!]!;
    const fade=hush(bar);
    if(index===0) {
      // An interrupted four-bar melody, answered across a wider register on the return.
      if(bar%4===0) {
        add(0,h.notes[0],b,2.4,.51*fade);
        add(0,h.top[1],b+.48,1.3,.73*fade);
        add(0,h.top[2],b+2.01,1.60,.55*fade);
      } else if(bar%4===1) {
        add(0,h.top[3]!,b+.99,2.32,.56);
        if(bar>=8)add(0,h.top[1],b+3.45,.46,.39);
      } else if(bar%4===2) {
        chord(0,h.notes.slice(0,3),b+.14,2.38,.47);
        add(0,h.top[0],b+2.36,1.48,.61);
      } else {
        add(0,h.top[1],b+.30,1.13,.53*fade);
        if(bar<15)add(0,h.top[0],b+2.32,.85,.39);
      }
      if([2,4,8,10,12,14].includes(bar))chord(3,h.notes.slice(1,3),b+.42,5.15,.22+(bar>=8?.08:0));
      if([0,5,10,14].includes(bar))add(5,48,b,10.8,.22);
      if(bar===9)add(5,50,b+2,5.2,.15);
      if(bar===15)chord(0,[50,57,62,65],b+1.5,2.35,.35,.052);
    } else if(index===1) {
      // Clean guitar answers a dotted bass figure; twice the beat falls away.
      const reply=bar%2===0 ? [[.27,1],[1.5,2],[2.99,0]] : [[.49,3],[2.25,2]];
      reply.forEach(([at,n],i)=>add(1,h.top[n!]!,b+at!,i===0?2.45:1.55,(.58-i*.063)*fade));
      if(bar>=2 && bar!==7 && bar!==15) {
        for(const [at,n] of [[0,0],[1.75,0],[2.55,7]])add(2,h.bass+n!,b+at!,1.0,at===0?.81:.47);
        add(4,36,b,.45,.82);add(4,38,b+2,.28,.66);
        if(bar%2===0)add(4,36,b+2.82,.38,.48);
        [.5,1.5,2.5,3.54].forEach((at,i)=>add(4,42,b+at,.18,.46-i*.053));
      }
      if(bar%4===0 || bar===15)chord(0,[h.notes[1],h.top[0],h.top[2]],b+1.06,2.20,.46*fade);
      if([5,12,14].includes(bar))chord(3,h.notes.slice(2),b,4.2,.27);
      if(bar===0||bar===10)add(5,48,b,9,.14);
    } else if(index===2) {
      // A low string entry, with a second piano phrase and a half-time rise.
      if(bar<15)chord(3,[h.notes[0],h.notes[2],h.top[1]],b+.02,3.92,.31+bar*.019);
      if(bar%2===0) {
        add(0,h.top[0],b+1.19,1.70,.57);
        if(bar>=4)add(0,h.top[2],b+2.96,1.03,.49);
      } else if(bar<15)chord(0,[h.notes[1],h.top[0]],b+.53,2.21,.40);
      if(bar>=4 && bar<15) {
        chord(1,[h.top[1],h.top[2]],b+.21,2.30,.48);
        add(1,h.top[0],b+2.38,1.65,.43);
        add(2,h.bass,b,1.84,.70);
        if(bar>7)add(2,h.bass+12,b+2.23,1.50,.50);
      }
      if(bar>=6 && bar<15) {
        add(4,36,b,.43,.70);
        add(4,38,b+2,.40,.50);
        if(bar>=10){add(4,36,b+1.51,.34,.50);add(4,38,b+3.38,.23,.26);}
        for(let i=0;i<4;i++)add(4,42,b+i+(i%2?.54:.49),.17,.26+bar*.013);
      }
      if([0,6,12].includes(bar))add(5,bar===6?50:48,b,8.5,.20);
      if(bar===15){chord(0,[50,57,60,65],b+.15,3.60,.56);add(1,69,b+1.50,2.3,.36);}
    } else {
      // A warmer descending answer with an open, unhurried cadence.
      chord(0,[h.notes[0],h.notes[2],h.notes[3]],b+.055,2.28,.47*fade,.024);
      if(bar<15){
        add(0,h.top[bar%3===0?2:1],b+1.51,1.28,.61);
        if(bar%4<3)add(0,h.top[0],b+2.64,.98,.44);
        add(1,h.top[1],b+.67,2.64,.39);
        if(bar%4===2)add(1,h.top[2],b+2.42,1.43,.34);
      }
      if(bar>=4 && bar%2===0) chord(3,h.notes.slice(1,3),b+.14,6.7,.28);
      if(bar>=4 && bar<=12 && bar!==7){add(2,h.bass,b,2.32,.53);if(bar%2===0)add(2,h.bass+7,b+2.5,1.43,.31);}
      if(bar===0 || bar===8)add(5,48,b,11,.17);
      if(bar===15)chord(0,[50,57,60,65,69],b+.42,3.41,.45,.043);
    }
  }
  return p;
}

const finite = (n: unknown, min: number, max: number): n is number =>
  typeof n==='number' && Number.isFinite(n) && n>=min && n<=max;

export function readProject(value: unknown): Project | null {
  if(!value || typeof value!=='object')return null;
  const p=value as Project;
  if(p.version!==1 || ![4,8,16].includes(p.bars) || !finite(p.tempo,40,180) || !finite(p.master,0,1) ||
    ![p.title,p.artist,p.dedication].every(s=>typeof s==='string' && s.length<=140) ||
    !Array.isArray(p.mix) || p.mix.length!==6 || !p.mix.every(m=>m && finite(m.volume,0,1) && typeof m.mute==='boolean' && typeof m.solo==='boolean') ||
    !Array.isArray(p.hits) || p.hits.length>2048) return null;
  const beats=beatCount(p);
  if(!p.hits.every(h=>h && Number.isInteger(h.track) && finite(h.track,0,5) && Number.isInteger(h.key) &&
    finite(h.key,24,96) && finite(h.beat,0,beats) && h.beat<beats && finite(h.length,.015,beats) && finite(h.velocity,.01,1)))return null;
  return {version:1,title:p.title,artist:p.artist,dedication:p.dedication,tempo:p.tempo,bars:p.bars,master:p.master,
    mix:p.mix.map(m=>({volume:m.volume,mute:m.mute,solo:m.solo})),hits:p.hits.map(h=>({track:h.track,key:h.key,beat:h.beat,length:h.length,velocity:h.velocity}))};
}

export const playedKey = (track: Track, key: number) => track===4 ? [36,38,42,45][mod(key,4)]! : track===5 ? (key%2===0?48:50) : key;
export function takeNote(track: Track, key: number, start: number, end: number, beats: number, quantize: boolean): Hit {
  const onset=quantize?Math.round(start*4)/4:start;
  const len=quantize?Math.max(.25,Math.round((end-start)*4)/4):Math.max(.05,end-start);
  return {track,key,beat:mod(onset,beats),length:Math.min(beats,len),velocity:.72};
}
