'use strict';
// II-owned common catalog for runtime, browser capture and external bridge.
(function(root,make){
  const api=make();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DeckHotkeys=api;
})(globalThis,function(){
const modifierNames = new Map(Object.entries({ctrl:'Ctrl',control:'Ctrl',alt:'Alt',shift:'Shift',win:'Win',meta:'Win',os:'Win'}));
const modifierVK = {Ctrl:17,Alt:18,Shift:16,Win:91};
const catalog = new Map(), byId = new Map();
function register(id, label, vk, extended=false, scan=0, category='', aliases=[]) {
  const entry = Object.freeze({id,label,vk,extended,scan,category});
  byId.set(id,entry);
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

// Explicit presentation order preserves the II inspector's existing optgroups.
const order=Object.keys(modifierVK);
const specialOrder='PrintScreen PageUp PageDown Home End Insert Delete Left Up Right Down Enter Space Tab Escape Backspace Pause ScrollLock CapsLock NumLock ContextMenu'.split(' ');
const keypadOrder=[...Array.from({length:10},(_,i)=>'Numpad'+i),...'Add Subtract Multiply Divide Decimal Enter'.split(' ').map(n=>'Numpad'+n)];
const functionOrder=Array.from({length:24},(_,i)=>'F'+(i+1));
const letters=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],digits=[...'0123456789'];
const symbolOrder='Minus Plus BracketLeft BracketRight Backslash Semicolon Quote Comma Period Slash Backquote'.split(' ');
const groups=[
  {label:'특수 키',keys:[...specialOrder,...keypadOrder].map(id=>byId.get(id))},
  {label:'기능 키',keys:functionOrder.map(id=>byId.get(id))},
  {label:'문자·숫자·기호',keys:[...letters,...digits,...symbolOrder].map(id=>byId.get(id))}
];
const browserCodes=new Map();
for(const id of [...specialOrder,...keypadOrder,...functionOrder])browserCodes.set(id,id);
for(const id of ['Left','Up','Right','Down'])browserCodes.set('Arrow'+id,id);
for(const id of letters)browserCodes.set('Key'+id,id);
for(const id of digits)browserCodes.set('Digit'+id,id);
for(const id of symbolOrder)browserCodes.set(id==='Plus'?'Equal':id,id);
function format(selected,key){
  const tokens=order.filter(name=>selected.includes(name));
  if(key)tokens.push(key);
  return tokens.join('+');
}
function capture(event){
  const fallback=event.key===' '?'Space':String(event.key||'');
  const id=browserCodes.get(event.code)||catalog.get(fallback.toLowerCase())?.id;
  if(!id)return '';
  const active=order.filter((name,i)=>event[['ctrlKey','altKey','shiftKey','metaKey'][i]]);
  return format(active,id);
}
function matchPreset(combo,presets){
  const normalized=canonical(combo);
  if(!normalized)return '';
  for(const id of Object.keys(presets))if(canonical(presets[id])===normalized)return id;
  return '';
}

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
  return result?format(result.mods,result.key.id):'';
}
function display(combo) {
  const result=parse(combo);
  return result?[...Object.keys(modifierVK).filter(name=>result.mods.includes(name)),result.key.label].join(' + '):String(combo||'');
}
// Preserve existing user-facing Windows shortcut advisory strings as data.
const noticeRows=[
 ['Win+A','빠른 설정'],['Win+B','시스템 트레이'],['Win+D','바탕화면 표시'],['Win+E','파일 탐색기'],
 ['Win+G','게임 바'],['Win+H','음성 입력'],['Win+I','Windows 설정'],['Win+K','무선 디스플레이 연결'],
 ['Win+L','화면 잠금 (Windows 보호 조합)'],['Win+M','모든 창 최소화'],['Win+N','알림 센터 및 달력'],
 ['Win+P','디스플레이 출력 선택'],['Win+R','실행 창'],['Win+S','검색'],['Win+T','작업 표시줄 앱 순환'],
 ['Win+U','접근성 설정'],['Win+V','클립보드 기록'],['Win+W','위젯'],['Win+X','빠른 링크 메뉴'],
 ['Win+Z','스냅 레이아웃'],['Win+Period','이모지 및 특수문자'],['Win+Tab','작업 보기'],
 ['Win+Pause','시스템 정보'],['Win+PrintScreen','전체 화면 캡처 후 저장'],
 ['Win+Up','창 최대화'],['Win+Down','창 복원·최소화'],['Win+Left','창 왼쪽 배치'],['Win+Right','창 오른쪽 배치'],
 ...digits.map(id=>['Win+'+id,'작업 표시줄 앱']),
 ['Alt+Tab','창 전환'],['Alt+Shift+Tab','역순 창 전환'],['Ctrl+Alt+Tab','창 전환 목록'],
 ['Ctrl+Shift+Escape','작업 관리자'],['Ctrl+Alt+Delete','보안 화면 · 일반 키 전송으로는 실행되지 않음'],
 ['Win+Shift+S','화면 영역 캡처'],['Win+Shift+Left','왼쪽 모니터로 이동'],['Win+Shift+Right','오른쪽 모니터로 이동'],
 ['Win+Ctrl+D','가상 데스크톱 추가'],['Win+Ctrl+F4','가상 데스크톱 닫기'],['Win+Ctrl+Left','이전 가상 데스크톱'],
 ['Win+Ctrl+Right','다음 가상 데스크톱'],['Win+Shift+M','최소화된 창 복원'],
 ['Win+Ctrl+Shift+B','그래픽 드라이버 재설정'],['Win+Space','입력 언어 전환'],
 ['Alt+PrintScreen','활성 창 캡처'],['PrintScreen','화면 캡처 (Windows 설정에 따름)']
];
const notices=new Map(noticeRows.map(([combo,label])=>[canonical(combo),'Windows 전역 단축키 · '+label]));
function advisory(combo,presets){
  if(matchPreset(combo,presets||{}))return '';
  return notices.get(canonical(combo))||'';
}
return Object.freeze({order,groups,parse,format,resolveHotkey,resolve:resolveHotkey,canonical,display,capture,matchPreset,advisory});
});
