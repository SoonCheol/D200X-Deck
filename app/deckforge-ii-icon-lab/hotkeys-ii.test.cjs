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
