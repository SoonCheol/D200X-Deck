import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
const path=process.env.DECKFORGE_PROBE_DIAL_LOG||join(tmpdir(),'DeckForge-Reference-Probe-dial.jsonl');
const session=randomUUID();let seq=0;
export const tick=()=>performance.now();
export function record(event,fields={},at=tick()){
 const row={version:'0.1.4',session,seq:++seq,utc:new Date(performance.timeOrigin+at).toISOString(),ms:Math.round(at*1000)/1000,event,...fields};
 try{appendFileSync(path,JSON.stringify(row)+'\n','utf8');}catch(e){console.error('Dial probe log write failed:',e.message);}
}
record('session-start',{pid:process.pid});
