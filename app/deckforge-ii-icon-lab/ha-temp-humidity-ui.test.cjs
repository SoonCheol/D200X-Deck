'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`expected ${expected}, got ${actual}`);
function loadLayout(){
 const window={addEventListener(){}};
 const document={fonts:{addEventListener(){}}};
 vm.runInNewContext(read('view.js'),{window,document});
 return window.iiHASensorLayout;
}
test('values-only HA layout groups temperature and humidity as one compact, larger item',()=>{
 const layout=loadLayout()(2,'실외',{visible:true},true);
 assert.equal(layout.top,.39);
 close(layout.bottom,.22);
 close(layout.step,.195);
 assert.equal(Object.hasOwn(layout,'icon'),false);
 close(layout.valueSize,.185);
});
test('values-only HA readings remain grouped when the title is hidden',()=>{
 const layout=loadLayout()(2,'',{visible:false},true);
 assert.equal(layout.top,.45);
 close(layout.bottom,.12);
 close(layout.step,.215);
 close(layout.valueSize,.185);
});
test('single selected reading stays centered without action artwork',()=>{
 const layout=loadLayout()(1,'실외',{visible:true},true);
 assert.equal(layout.top,.52);
 close(layout.bottom,.22);
 close(layout.step,.26);
 close(layout.valueSize,.208);
 assert.equal(Object.hasOwn(layout,'icon'),false);
});
test('ordinary HA sensor layout remains unchanged',()=>{
 const layout=loadLayout()(2,'일반 센서',{visible:true},false);
 assert.equal(layout.top,.06);
 close(layout.bottom,.22);
 close(layout.step,.36);
});
test('preview and D200X compositor hide action artwork and move/scale the readings as one group',()=>{
 const view=read('view.js'),device=read('device-sync-ii.js'),css=read('lab.css');
 assert.match(view,/haSensorLayout\(rows\.length,p\.text,p\.style,p\.haValuesOnly===true\)/);
 assert.match(view,/img\.hidden=p\.haValuesOnly===true/);
 assert.match(view,/readings\.style\.transform=p\.haValuesOnly\?/);
 assert.match(device,/haValuesOnly:item\.haValuesOnly===true/);
 assert.match(device,/if\(item\.haValuesOnly\)/);
 assert.match(device,/const valuesTransform=item\.haValuesOnly&&\(factor!==1\|\|moved\)/);
 assert.match(device,/ctx\.translate\(width\/2\+position\.x,height\/2\+position\.y\);ctx\.scale\(factor,factor\)/);
 assert.ok(css.includes('.ii-ha-readings.ii-ha-values-only>div{display:flex;'));
 assert.ok(css.includes('.ii-ha-readings.ii-ha-values-only strong{'));
});
test('independent HA action keeps its default artwork and title presentation',()=>{
 const action=read('action-lab.js');
 assert.match(action,/sensorDisplay:false,haValuesOnly:true,haRows:rows/);
 assert.doesNotMatch(action,/title:'',titleStyle:\{\.\.\.item\.titleStyle,visible:false\}/);
});
test('independent HA action does not receive the generic HA other-device settings',()=>{
 const action=read('action-lab.js');
 assert.match(action,/if\(haKinds\.has\(draft\.type\)&&draft\.type!=='ha-temp-humidity'\)haFields\(fields,draft\)/);
});
test('Electron smoke test checks hidden key artwork, auto titles and removed generic HA fields',()=>{
 const smoke=read('main.cjs');
 assert.match(smoke,/titleValues/);
 assert.match(smoke,/selectedDeviceName:s\.selectedDeviceName/);
 assert.match(smoke,/genericFields:!!document\.querySelector\('\.ordered-multi-dialog \.ii-ha-fields'\)/);
 assert.match(smoke,/imageHidden,true/);
 assert.match(smoke,/iconPixels/);
});
test('independent HA action hides the redundant connected status while preserving other status messages',()=>{
 const editor=read('editor/editor.js');
 assert.match(editor,/status\.textContent=ordered\.length\?\(info\.online\?'':'HA 연결 확인 중'\)/);
 assert.doesNotMatch(editor,/info\.online\?'HA 연결됨'/);
 assert.match(editor,/온도\/습도 센서가 등록된 HA 기기가 없습니다\./);
});
test('selected HA device name auto-fills untouched Key Up and Key Down titles',()=>{
 const editor=read('editor/editor.js'),action=read('action-lab.js');
 assert.match(editor,/draft\.settings\.selectedDeviceName=group\.name/);
 assert.match(editor,/if\(item\?\.type==='ha-temp-humidity'\)/);
 assert.match(editor,/function defaultStateTitlePair\(item\)\{\s*if\(item\?\.type==='ha-temp-humidity'\)\{\s*const title=item\.settings\?\.autoEntityTitle\|\|item\.settings\?\.selectedDeviceName\|\|'';/);
 assert.match(action,/const selectedName=String\(item\.settings\.selectedDeviceName\|\|''\)\.trim\(\)/);
 assert.match(action,/item\.settings\.autoEntityTitle=selectedName/);
});

test('independent HA options align with the device selector, share one row with refresh, and reuse the 15px circular checkbox contract',()=>{
 const editor=read('editor/editor.js'),css=read('editor/style.css');
 assert.match(editor,/const leadingCheck=\(field,label\)=>/);
 assert.ok(editor.includes('class="ha-temp-humidity-option"><input'));
 assert.ok(editor.includes('<div class="field ha-temp-humidity-options-field"><span aria-hidden="true"></span><div class="ha-temp-humidity-controls-row">'));
 assert.ok(editor.includes('<div class="ha-temp-humidity-options-row" role="group" aria-label="표시 항목">'));
 assert.ok(editor.includes('leadingCheck("showTemperature","온도 표시")+leadingCheck("showHumidity","습도 표시")'));
 assert.ok(editor.includes('<div class="ha-temp-humidity-refresh"><span class="hint" data-ha-device-status aria-live="polite"></span><button type="button" data-ha-device-refresh>기기 목록 새로고침</button></div>'));
 assert.ok(!editor.includes('ha-temp-humidity-display-title'));
 assert.ok(!editor.includes('class="field ha-device-refresh"'));
 assert.ok(editor.includes("if(item.type==='ha-temp-humidity')bindHaTempHumidityFields(root,item,root);"));
 assert.ok(editor.includes('const alive=()=>picker.isConnected&&(!dialog||dialog.open!==false);'));
 assert.ok(css.includes('.ordered-multi-dialog input[type="checkbox"]{'));
 assert.ok(css.includes('width:15px!important;height:15px!important;min-width:15px;'));
 assert.ok(css.includes('border-radius:50%!important;background:#272d35!important'));
 assert.ok(css.includes('.ordered-multi-dialog input[type="checkbox"]:checked'));
 assert.ok(css.includes('background:#2676c1 url("data:image/svg+xml,'));
 assert.ok(css.includes('.ordered-multi-dialog .ha-temp-humidity-controls-row{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;justify-content:space-between;'));
 assert.ok(css.includes('.ordered-multi-dialog .ha-temp-humidity-options-field{min-width:0}'));
 assert.ok(css.includes('.ordered-multi-dialog .ha-temp-humidity-option>input[type=checkbox]{flex:0 0 15px;margin:0}'));
 assert.ok(css.includes('.ordered-multi-dialog .ha-temp-humidity-refresh button{flex:0 0 auto;white-space:nowrap}'));
 assert.match(editor,/refreshButton\.classList\.add\('is-loading'\)/);
 assert.match(editor,/refreshButton\.textContent='새로고침 중\.\.\.'/);
 assert.match(editor,/status\.textContent='기기 목록 새로고침 중\.\.\.'/);
 assert.match(editor,/목록 갱신 완료/);
 assert.match(editor,/새로고침 실패:/);
 assert.match(editor,/refreshButton\.classList\.remove\('is-loading'\)/);
 assert.ok(css.includes('.ordered-multi-dialog .ha-temp-humidity-refresh button:active:not(:disabled)'));
 assert.ok(css.includes('.ordered-multi-dialog .ha-temp-humidity-refresh button.is-loading::before'));
 assert.ok(!css.includes('width:18px!important;height:18px!important;'));
});
