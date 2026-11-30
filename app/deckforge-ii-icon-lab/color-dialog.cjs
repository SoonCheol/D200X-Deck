'use strict';
const path=require('node:path'),fs=require('node:fs');
const {execFile}=require('node:child_process');
const valid=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
function createColorDialog({getWindow,getTestChoice=()=>undefined,onError=()=>{}}){
 let active=null;
 // Qt requires a real executable, DLL directory and working directory, not ASAR paths.
 const physicalRoot=path.basename(__dirname)==='app.asar'?path.join(path.dirname(__dirname),'app.asar.unpacked'):__dirname;
 const executable=path.join(physicalRoot,'qt-color','DeckForgeColor.exe');
 async function select(initial,custom){
   if(!valid(initial)||!Array.isArray(custom)||custom.length>16||!custom.every(valid))throw Error('색상 선택 형식 오류');
   if(active)throw Error('색상 선택창이 이미 열려 있습니다.');
   if(!fs.existsSync(executable))throw Error('Qt 색상 선택 모듈이 설치되지 않았습니다.');
   const parent=getWindow(),visible=parent&&!parent.isDestroyed()&&parent.isVisible();
   const owner=visible?parent.getNativeWindowHandle().readBigUInt64LE(0).toString(16):'0';
   const wasEnabled=visible&&parent.isEnabled();
   const args=[initial,owner,custom.join(',')],test=getTestChoice();
   if(test!==undefined)args.push(test);
   const env={...process.env};for(const key of ['QT_PLUGIN_PATH','QT_QPA_PLATFORM_PLUGIN_PATH','QT_QPA_PLATFORM','QT_STYLE_OVERRIDE'])delete env[key];
   if(wasEnabled)parent.setEnabled(false);
   try{
     const result=await new Promise((resolve,reject)=>{
       active=execFile(executable,args,{cwd:path.dirname(executable),env,windowsHide:true,maxBuffer:16384},(err,stdout)=>{
         if(err){reject(Error('Qt 색상 선택 실행 실패: '+(err.code||err.message)));return;}
         try{
           const data=JSON.parse(stdout);
           if(data.color===null){resolve(null);return;}
           if(!valid(data.color)||!Array.isArray(data.custom)||data.custom.length!==16||!data.custom.every(valid))throw Error('잘못된 색상 선택 결과');
           resolve(data);
         }catch(error){reject(error);}
       });
     });
     return result;
   }catch(error){onError(error);throw error;}
   finally{active=null;if(wasEnabled&&!parent.isDestroyed()){parent.setEnabled(true);parent.focus();}}
 }
 return {select,close(){active?.kill();}};
}
module.exports={createColorDialog};
