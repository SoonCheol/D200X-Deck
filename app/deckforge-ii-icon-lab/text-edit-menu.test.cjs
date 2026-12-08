'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{pathToFileURL}=require('node:url'),path=require('node:path');
const stage=process.env.DF_II_TEXT_MENU_STAGE||__dirname;
const {buildEditTemplate,installTextEditMenus}=require(path.join(stage,'text-edit-menu.cjs'));
const flags={canUndo:true,canRedo:true,canCut:true,canCopy:true,canPaste:true,canDelete:true,canSelectAll:true};
const params=(type='input-text',editFlags=flags)=>({isEditable:true,formControlType:type,editFlags});
test('all supported editable text fields use the same Korean menu and actions',()=>{
 for(const type of ['input-text','input-search','input-email','input-url','input-telephone','input-number','text-area','none']){
  const calls=[],rows=buildEditTemplate(params(type),id=>calls.push(id));
  assert.deepEqual(rows.map(r=>r.label||r.type),['실행 취소','다시 실행','separator','잘라내기','복사','붙여넣기','삭제','separator','모두 선택']);
  for(const row of rows)if(row.click)row.click();
  assert.deepEqual(calls,['undo','redo','cut','copy','paste','delete','selectAll']);
 }
});
test('disabled, read-only and nontext controls do not receive an editing menu',()=>{
 for(const type of ['input-checkbox','input-range','input-color','input-file','select-one','button-button'])assert.deepEqual(buildEditTemplate(params(type),()=>{}),[]);
 assert.deepEqual(buildEditTemplate({...params(),isEditable:false},()=>{}),[]);
});
test('password fields preserve masking and cannot copy or cut through the menu',()=>{
 const calls=[],rows=buildEditTemplate(params('input-password'),id=>calls.push(id));
 for(const row of rows)if(row.click)row.click();
 assert.equal(rows.find(r=>r.id==='cut').enabled,false);assert.equal(rows.find(r=>r.id==='copy').enabled,false);
 assert.deepEqual(calls,['undo','redo','paste','delete','selectAll']);
});
test('renderer edit capability flags control enablement and disabled callbacks',()=>{
 const calls=[],rows=buildEditTemplate(params('input-text',{canPaste:true,canSelectAll:true}),id=>calls.push(id));
 for(const row of rows)if(row.click)row.click();
 assert.deepEqual(calls,['paste','selectAll']);
});
test('native menu is attached once and routes commands only to the invoking first-party contents',()=>{
 const app=new EventEmitter(),editor=path.join(stage,'editor','index.html'),manager=path.join(stage,'fusion-manager','index.html');
 const editorURL=pathToFileURL(editor).href,managerURL=pathToFileURL(manager).href+'?embedded=1';
 const menus=[],calls=[],main={isDestroyed:()=>false};
 const Menu={buildFromTemplate:rows=>({popup:opts=>menus.push({rows,opts})})};
 const BrowserWindow={fromWebContents:c=>c.direct?main:null};
 const {attach}=installTextEditMenus({app,Menu,BrowserWindow,files:[editor,manager],owner:()=>main});
 function contents(url,direct){
  const c=new EventEmitter();c.url=url;c.direct=direct;c.dead=false;c.isDestroyed=()=>c.dead;c.getURL=()=>c.url;
  for(const id of ['undo','redo','cut','copy','paste','delete','selectAll'])c[id]=()=>calls.push([c,id]);
  app.emit('web-contents-created',{},c);attach(c);return c;
 }
 function open(c,overrides={}){
  let prevented=0;c.emit('context-menu',{preventDefault:()=>prevented++},{...params(),pageURL:c.url,frameURL:c.url,menuSourceType:'mouse',...overrides});return prevented;
 }
 const first=contents(editorURL,true),panel=contents(managerURL,false),external=contents('https://example.org/',false);
 assert.equal(first.listenerCount('context-menu'),1);
 assert.equal(open(first),1);assert.equal(menus[0].opts.window,main);
 assert.equal(open(panel),1);menus[1].rows.find(r=>r.id==='paste').click();
 assert.deepEqual(calls,[[panel,'paste']]);
 assert.equal(open(first,{isEditable:false}),0);assert.equal(open(external),0);
 assert.equal(open(first,{frame:{parent:{}}}),0);assert.equal(open(first,{frameURL:'https://example.org/'}),0);
 first.url='https://example.org/';menus[0].rows.find(r=>r.id==='paste').click();
 panel.dead=true;menus[1].rows.find(r=>r.id==='paste').click();
 assert.equal(calls.length,1);assert.equal(menus.length,2);
});
