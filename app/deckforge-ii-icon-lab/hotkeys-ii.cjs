'use strict';
// Win32 virtual-key values: Microsoft Learn, Virtual-Key Codes.
const modifiers=new Map([['ctrl',['Ctrl',17]],['control',['Ctrl',17]],['alt',['Alt',18]],['shift',['Shift',16]],['win',['Win',91]],['meta',['Win',91]]]);
const named=new Map(Object.entries({Backspace:8,Tab:9,Enter:13,Pause:19,CapsLock:20,Esc:27,Space:32,PageUp:33,PageDown:34,End:35,Home:36,Left:37,Up:38,Right:39,Down:40,PrintScreen:44,Insert:45,Delete:46,Menu:93,NumLock:144,ScrollLock:145,Multiply:106,Add:107,Subtract:109,Decimal:110,Divide:111,Semicolon:186,Equal:187,Comma:188,Minus:189,Period:190,Slash:191,Backtick:192,BracketLeft:219,Backslash:220,BracketRight:221,Quote:222}).map(([n,v])=>[n.toLowerCase(),[n,v]]));
for(const [alias,original] of [['escape','esc'],['return','enter'],['arrowleft','left'],['arrowright','right'],['arrowup','up'],['arrowdown','down'],['del','delete']])named.set(alias,named.get(original));
for(let n=1;n<=24;n++)named.set('f'+n,['F'+n,111+n]);
for(let n=0;n<=9;n++)named.set('numpad'+n,['Numpad'+n,96+n]);
function parse(value){
 if(typeof value!=='string'||!value.trim())return null;
 const tokens=value.split('+').map(s=>s.trim().toLowerCase());
 const held=[],labels=[];
 for(const token of tokens.slice(0,-1)){
  const mod=modifiers.get(token);if(!mod||held.includes(mod[1]))return null;
  held.push(mod[1]);labels.push(mod[0]);
 }
 const last=tokens.at(-1),key=modifiers.get(last)||named.get(last)||(/^[a-z0-9]$/.test(last)?[last.toUpperCase(),last.toUpperCase().charCodeAt(0)]:null);
 if(!key||held.includes(key[1]))return null;
 return {label:[...labels,key[0]].join('+'),held,key:key[1],extended:[44,93,111,144].includes(key[1])};
}
module.exports={canonical:value=>parse(value)?.label??null,resolveHotkey:value=>{const result=parse(value);if(!result)return null;const {held,key,extended}=result;return {held,key,extended};}};
