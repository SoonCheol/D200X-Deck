'use strict';
// Independent runtime resolver. Existing editor catalog is a test oracle only.
const modifierNames = new Map(Object.entries({ctrl:'Ctrl',control:'Ctrl',alt:'Alt',shift:'Shift',win:'Win',meta:'Win',os:'Win'}));
const modifierVK = {Ctrl:17,Alt:18,Shift:16,Win:91};
const catalog = new Map();
function register(id, label, vk, extended=false, scan=0, category='', aliases=[]) {
  const entry = Object.freeze({id,label,vk,extended,scan,category});
  for (const name of [id,...aliases]) catalog.set(name.toLowerCase(),entry);
}
// Windows virtual-key identities; distinguish extended navigation and keypad Enter.
const special = [
  ['Backspace','Backspace',8], ['Tab','Tab',9], ['Enter','Enter',13],
  ['Pause','Pause',19], ['CapsLock','Caps Lock',20], ['Escape','Esc',27,false,0,'',['Esc']],
  ['Space','Space',32,false,0,'',['Spacebar']], ['PageUp','PgUp',33,true,0,'',['PgUp']],
  ['PageDown','PgDn',34,true,0,'',['PgDn']], ['End','End',35,true], ['Home','Home',36,true],
  ['Left','←',37,true,0,'',['ArrowLeft']], ['Up','↑',38,true,0,'',['ArrowUp']],
  ['Right','→',39,true,0,'',['ArrowRight']], ['Down','↓',40,true,0,'',['ArrowDown']],
  ['PrintScreen','PrtSc',44,true,69,'',['PrtSc','PrtScr']], ['Insert','Insert',45,true],
  ['Delete','Delete',46,true,0,'',['Del']], ['ContextMenu','Menu',93,true,0,'',['Apps','Menu']],
  ['NumLock','Num Lock',144,true], ['ScrollLock','Scroll Lock',145]
];
for (const row of special) register(...row);
for (let n=0;n<=9;n++) {
  register(`Numpad${n}`,`Num ${n}`,96+n,false,0,'숫자 키패드',[`Num ${n}`]);
  register(String(n),String(n),48+n,false,0,'숫자');
}
for (const [name,label,vk,extended,scan] of [
  ['Multiply','*',106,false,0],['Add','+',107,false,0],['Subtract','-',109,false,0],
  ['Decimal','.',110,false,0],['Divide','/',111,true,0],['Enter','Enter',13,true,28]
]) register(`Numpad${name}`,`Num ${label}`,vk,extended,scan,'숫자 키패드');
for (let n=1;n<=24;n++) register(`F${n}`,`F${n}`,111+n);
for (let n=65;n<=90;n++) { const ch=String.fromCharCode(n); register(ch,ch,n,false,0,'영문'); }
for (const [id,symbol,vk,extra=[]] of [
  ['Semicolon',';',186],['Plus','=',187,['Equal']],['Comma',',',188],['Minus','-',189],
  ['Period','.',190],['Slash','/',191],['Backquote','`',192],['BracketLeft','[',219],
  ['Backslash','\\',220],['BracketRight',']',221],['Quote',"'",222]
]) register(id,symbol,vk,false,0,'기호',[symbol,...extra]);

function parse(combo) {
  if (typeof combo!=='string'||combo.length>60) return null;
  // Keep the historical treatment of empty separators and modifier ordering.
  const tokens=combo.split('+').map(token=>token.trim()).filter(token=>token.length);
  if (tokens.length===0||tokens.length>5) return null;
  const mods=[];
  let key=null;
  for (const token of tokens) {
    const name=token.toLowerCase();
    const modifier=modifierNames.get(name);
    if (modifier) {
      if (mods.includes(modifier)) return null;
      mods.push(modifier);
    } else {
      if (key||!catalog.has(name)) return null;
      key=catalog.get(name);
    }
  }
  return key?{mods,key}:null;
}
function resolveHotkey(combo) {
  const result=parse(combo);
  if (!result) return null;
  const {mods,key}=result;
  return {held:mods.map(name=>modifierVK[name]),key:key.vk,extended:key.extended,scan:key.scan};
}
function canonical(combo) {
  const result=parse(combo);
  return result?[...Object.keys(modifierVK).filter(name=>result.mods.includes(name)),result.key.id].join('+'):'';
}
function display(combo) {
  const result=parse(combo);
  return result?[...Object.keys(modifierVK).filter(name=>result.mods.includes(name)),result.key.label].join(' + '):String(combo||'');
}
module.exports=Object.freeze({parse,resolveHotkey,canonical,display});
