'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(process.env.DF_II_TIMER_STAGE,'editor','editor.js'),'utf8');
function span(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return source.slice(i,j);}
const action=span("  if(outcome.kind==='timer'){","  if(outcome.kind==='media-control'){");
function fixture({url=async()=> 'file:///alert.wav',rejectPlay=false}={}){
 const made=[],statuses=[],timeouts=new Map();let next=0;
 class Audio{
  constructor(url){this.url=url;this.paused=true;this.currentTime=0;this.listeners={};made.push(this);}
  addEventListener(name,fn){this.listeners[name]=fn;}
  pause(){this.paused=true;}
  async play(){if(rejectPlay)throw Error('play failed');this.paused=false;}
  emit(name){this.listeners[name]?.();}
 }
 const ctx=vm.createContext({Audio,window:{deckBridge:{audioFileUrl:url},d200xActionStatus:s=>statuses.push(s)},cancelAudioFade(){},renderGrid(){},refreshSelectedVisual(){},setTimeout(fn){const id=++next;timeouts.set(id,fn);return id;},clearTimeout(id){timeouts.delete(id);},setInterval(){return 0;},clearInterval(){},state:{},DeckCore:{runtimeActionKey:(_s,i,g)=>i+':'+g},playTimerChime(){}});
 vm.runInContext("const activeAudioPlayers=new Map(),activeActionTimers=new Map(),timerDeadlines=new WeakMap();\n"+span('const allPlayingAudio=new Set();','const AUDIO_FADE_MS=')+span('function stopAudio(audio){','async function playAudioAction(')+span('function timerVolume(settings){','function playTimerChime(')+"\nfunction click(index,settings){const resolved={gesture:'down',action:{settings}};const outcome={kind:'timer',seconds:1};"+action+"}\n",ctx);
 return {made,statuses,timeouts,run:s=>vm.runInContext(s,ctx),finish(){const [id,fn]=timeouts.entries().next().value;timeouts.delete(id);fn();}};
}
const settings="{sound:'custom',soundFile:'alert.wav',soundVolume:80}";
test('same timer stops alert without starting a countdown',async()=>{const f=fixture();f.run('click(1,'+settings+')');f.finish();await new Promise(r => setTimeout(r, 0));assert.equal(f.made.length,1);assert.equal(f.run('allPlayingAudio.size'),1);assert.equal(f.run('click(1,'+settings+')'),'타이머 알림음 정지');assert.equal(f.made[0].paused,true);assert.equal(f.timeouts.size,0);assert.equal(f.run('timerAlertPlayers.size'),0);f.run('click(1,'+settings+')');assert.equal(f.timeouts.size,1);});
test('stop all stops timer alerts and ordinary audio, without stopping countdowns',async()=>{const f=fixture();await f.run('playTimerAlert('+settings+', "a")');await f.run('playTimerAlert('+settings+', "b")');f.run('allPlayingAudio.add(new Audio("ordinary"));click(1,'+settings+');stopAllAudio()');assert.equal(f.run('allPlayingAudio.size'),0);assert.equal(f.run('timerAlertPlayers.size'),0);assert.ok(f.made.every(a=>a.paused));assert.equal(f.timeouts.size,1);});
test('stop while URL pending prevents late playback',async()=>{let resolve;const f=fixture({url:()=>new Promise(r=>resolve=r)});const task=f.run('playTimerAlert('+settings+', "1:down")');assert.equal(f.run('click(1,'+settings+')'),'타이머 알림음 정지');resolve('file:///alert.wav');await task;assert.equal(f.made.length,0);assert.equal(f.timeouts.size,0);});
test('natural end, error and rejected play release alert key',async()=>{for(const event of ['ended','error']){const f=fixture();await f.run('playTimerAlert('+settings+', "a")');f.made[0].emit(event);assert.equal(f.run('timerAlertPlayers.size'),0);assert.equal(f.run('allPlayingAudio.size'),0);}const f=fixture({rejectPlay:true});await f.run('playTimerAlert('+settings+', "a")');assert.equal(f.run('timerAlertPlayers.size'),0);assert.equal(f.run('allPlayingAudio.size'),0);assert.equal(f.statuses.length,1);});
test('another timer can start independently; cancelled countdown stays cancelled',async()=>{const f=fixture();await f.run('playTimerAlert('+settings+', "1:down")');f.run('click(2,'+settings+')');assert.equal(f.timeouts.size,1);assert.equal(f.run('click(2,'+settings+')'),'타이머 중지');assert.equal(f.timeouts.size,0);assert.equal(f.made[0].paused,false);});
