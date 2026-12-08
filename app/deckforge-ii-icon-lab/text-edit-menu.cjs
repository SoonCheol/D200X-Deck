'use strict';
const {pathToFileURL}=require('node:url');
// Native editing commands, scoped to the first-party editor and embedded
// manager. Do not read clipboard contents or intercept renderer key events.
const TEXT_CONTROLS=new Set(['input-text','input-search','input-email','input-url','input-telephone','input-number','input-password','text-area','none']);
const COMMANDS=[
 ['undo','실행 취소','canUndo'],['redo','다시 실행','canRedo'],null,
 ['cut','잘라내기','canCut'],['copy','복사','canCopy'],['paste','붙여넣기','canPaste'],['delete','삭제','canDelete'],null,
 ['selectAll','모두 선택','canSelectAll']
];
function normalizedURL(value){
 try{const u=new URL(value);if(u.protocol!=='file:')return '';u.search='';u.hash='';return u.href;}catch{return '';}
}
function buildEditTemplate(params,invoke){
 if(params?.isEditable!==true||!TEXT_CONTROLS.has(params.formControlType))return [];
 const flags=params.editFlags||{},password=params.formControlType==='input-password';
 return COMMANDS.map(command=>{
  if(!command)return {type:'separator'};
  const [id,label,flag]=command;
  const enabled=flags[flag]===true&&!(password&&(id==='copy'||id==='cut'));
  return {id,label,enabled,click:()=>{if(enabled)invoke(id);}};
 });
}
function installTextEditMenus({app,Menu,BrowserWindow,files,owner=()=>null}){
 const pages=new Set(files.map(file=>pathToFileURL(file).href)),attached=new WeakSet();
 const allowed=value=>pages.has(normalizedURL(value));
 function attach(contents){
  if(attached.has(contents))return;
  attached.add(contents);
  contents.on('context-menu',(event,params)=>{
   if(contents.isDestroyed()||!allowed(contents.getURL())||!allowed(params?.pageURL))return;
   // Only first-party top-level content. Never intercept embedded plugin
   // frames or existing non-editable button/icon context menus.
   if(params.frame&&params.frame.parent)return;
   if(params.frameURL&&!allowed(params.frameURL))return;
   const template=buildEditTemplate(params,id=>{
    if(!contents.isDestroyed()&&allowed(contents.getURL()))contents[id]();
   });
   if(!template.length)return;
   const window=BrowserWindow.fromWebContents(contents)||owner(contents);
   if(!window||window.isDestroyed())return;
   event.preventDefault?.();
   Menu.buildFromTemplate(template).popup({window,sourceType:params.menuSourceType});
  });
 }
 app.on('web-contents-created',(_event,contents)=>attach(contents));
 return {attach};
}
module.exports={buildEditTemplate,installTextEditMenus};
