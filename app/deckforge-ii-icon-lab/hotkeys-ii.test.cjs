'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const original=require('../deckforge-editor/hotkey-keys.js');
const ii=require('./hotkeys-ii.cjs');
const keys=original.groups.flatMap(group=>group.keys.map(key=>key.id));
const mods=['Ctrl','Alt','Shift','Win'];
function sequences(prefix=[],remaining=mods) {
  return [prefix,...remaining.flatMap(mod=>sequences([...prefix,mod],remaining.filter(other=>other!==mod)))];
}
function compare(value) {
  const message=JSON.stringify(value);
  assert.deepEqual(ii.resolveHotkey(value),original.resolve(value),`resolve ${message}`);
  assert.deepEqual(ii.parse(value),original.parse(value),`parse ${message}`);
  assert.equal(ii.canonical(value),original.canonical(value),`canonical ${message}`);
  assert.equal(ii.display(value),original.display(value),`display ${message}`);
}
test('all catalog keys and all ordered modifier subsets, including key-first and mixed case',()=>{
  const ordered=sequences();
  let cases=0;
  for(const key of keys)for(const sequence of ordered) {
    for(let i=0;i<=sequence.length;i++) {
      const tokens=[...sequence.slice(0,i),key,...sequence.slice(i)];
      compare(tokens.join('+'));
      compare(tokens.map(s=>s.toLowerCase()).join(' + '));
      cases+=2;
    }
  }
  console.log(`Catalog keys: ${keys.length}; ordered comparison cases: ${cases}`);
});
test('aliases and historical saved tokens',()=>{
  const aliases=['PrtSc','PrtScr','PgUp','PgDn','Del','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Spacebar','Esc','Apps','Menu','-','Equal','=','[',']','\\',';',"'",',','.','/','`',...Array.from({length:10},(_,i)=>`Num ${i}`)];
  for(const alias of aliases)for(const prefix of ['','control+','meta+','os+','Shift+Alt+'])compare(prefix+alias);
  for(const combo of ['Ctrl+C','Ctrl+V','Win+D','Ctrl+Shift+Esc','Alt+Tab','NumpadEnter','NumpadAdd','Numpad1','Ctrl++A','+A+','A+Ctrl','Ctrl+Alt+Shift+Win+F24'])compare(combo);
});
test('invalid and historically unsupported tokens retain exact behavior',()=>{
  for(const value of [null,undefined,0,{},[],true,'',' ','+','Ctrl','Ctrl+Alt','Ctrl+Ctrl+A','Ctrl+control+A','Win+meta+A','A+B','A+unknown','Ctrl+F25','Ctrl+Return','Backtick','Num +','Num Enter','__proto__','constructor','toString','Ctrl+Alt+Shift+Win+A+B',' '.repeat(60)+'A']) {
    compare(value);assert.equal(ii.resolveHotkey(value),null);
  }
});
test('critical scan codes and distinct Enter keys',()=>{
  assert.deepEqual(ii.resolveHotkey('PrintScreen'),{held:[],key:44,extended:true,scan:69});
  assert.deepEqual(ii.resolveHotkey('NumpadEnter'),{held:[],key:13,extended:true,scan:28});
  assert.deepEqual(ii.resolveHotkey('Enter'),{held:[],key:13,extended:false,scan:0});
});

test('complete UI catalog, categories, order, capture and preset/notice compatibility',()=>{
  assert.deepEqual(ii.order,original.order);
  assert.deepEqual(ii.groups,original.groups);
  assert.equal(ii.resolve,ii.resolveHotkey);
  const codes=[...keys,'ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Equal',
    ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',x=>'Key'+x),...Array.from('0123456789',x=>'Digit'+x),'Unknown',''];
  const presets={copy:'Ctrl+C',desktop:'Win+D',duplicateDesktop:'D+Win',print:'PrintScreen'};
  for(let mask=0;mask<16;mask++){
    const selected=mods.filter((_,i)=>mask&(1<<i));
    const flags={ctrlKey:!!(mask&1),altKey:!!(mask&2),shiftKey:!!(mask&4),metaKey:!!(mask&8)};
    for(const key of [...keys,'']){
      const combo=ii.format(selected.slice().reverse(),key);
      assert.equal(combo,original.format(selected.slice().reverse(),key));
      assert.equal(ii.matchPreset(combo,presets),original.matchPreset(combo,presets),combo);
      assert.equal(ii.advisory(combo,{}),original.advisory(combo,{}),combo);
      assert.equal(ii.advisory(combo,presets),original.advisory(combo,presets),combo);
      assert.deepEqual(ii.resolve(combo),original.resolve(combo),combo);
    }
    for(const code of codes)for(const key of ['z',' ','Unknown','']){
      const event={code,key,...flags};
      assert.equal(ii.capture(event),original.capture(event),JSON.stringify(event));
    }
    for(const key of [...keys,' ','Esc','PrtSc','PgDn','ArrowUp','=', 'Unknown']){
      const event={code:'Unknown',key,...flags};
      assert.equal(ii.capture(event),original.capture(event),JSON.stringify(event));
    }
  }
});
test('same source works as a browser global without Node globals',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const context=vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('./hotkeys-ii.cjs'),'utf8'),context);
  const api=context.DeckHotkeys;
  assert.ok(api);
  assert.deepEqual(JSON.parse(JSON.stringify(api.groups)),original.groups);
  for(const key of keys){
    assert.equal(api.canonical('Shift+Ctrl+'+key),ii.canonical('Shift+Ctrl+'+key));
    assert.equal(api.display(key),ii.display(key));
  }
  assert.equal(api.capture({code:'Equal',key:'+',shiftKey:true}),'Shift+Plus');
});
if(process.env.DF_II_HOTKEY_STAGE)test('staged editor and runtime use the identical II source, no I catalog',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const stage=path.resolve(process.env.DF_II_HOTKEY_STAGE);
  const nodeSource=fs.readFileSync(path.join(stage,'hotkeys-ii.cjs'));
  const browserSource=fs.readFileSync(path.join(stage,'editor','hotkeys-ii.js'));
  assert.deepEqual(nodeSource,fs.readFileSync(require.resolve('./hotkeys-ii.cjs')));
  assert.deepEqual(browserSource,nodeSource);
  assert.equal(fs.existsSync(path.join(stage,'editor','hotkey-keys.js')),false);
  const html=fs.readFileSync(path.join(stage,'editor','index.html'),'utf8');
  assert.ok(html.includes('<script src="./hotkeys-ii.js" defer></script>'));
  assert.ok(!html.includes('./hotkey-keys.js'));
  const main=fs.readFileSync(path.join(stage,'main.cjs'),'utf8');
  assert.ok(main.includes("hotkeys:require('./hotkeys-ii.cjs')"));
  const context=vm.createContext({});
  vm.runInContext(browserSource.toString('utf8'),context);
  assert.equal(context.DeckHotkeys.capture({code:'NumpadEnter',key:'Enter'}),'NumpadEnter');
});
