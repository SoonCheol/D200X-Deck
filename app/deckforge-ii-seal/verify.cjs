'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const allowed=p=>/^(app\/deckforge-ii-(?:icon-lab|plugin-host|elgato-host|seal)\/|test\/fixtures\/ulanzi-reference\/|test\/deckforge-ii-[^/]+\.test\.cjs$|\.github\/workflows\/deckforge-ii-[^/]+\.yml$)/.test(p)||['AGENTS.md','README.md','LICENSE','.gitignore','docs/D200X-CURRENT-STATUS.md','docs/DECKFORGE-II-PLAN.md','docs/DECKFORGE-II-REAL-VERIFICATION.md','docs/DECKFORGE-UI-CONTRACT.md','docs/DECKFORGE-DATA-CONTRACT.md'].includes(p);
const legal=new Set(['LICENSE','app/deckforge-ii-icon-lab/vendor/ulanzi/LICENSE','test/fixtures/ulanzi-reference/inspector/sdk/LICENSE']);
const spec=new Set(['docs/DECKFORGE-UI-CONTRACT.md','docs/DECKFORGE-DATA-CONTRACT.md','docs/DECKFORGE-II-PLAN.md','docs/DECKFORGE-II-REAL-VERIFICATION.md','docs/D200X-CURRENT-STATUS.md']);
const deny=/(?:deckforge-editor|codex\/streamdeck-761-clean-editor|0cae44b47ceab299d53b8be4c2fef2732b4fb860|app[\\/]+lib[\\/]|tools[\\/]+fusion-(?:manager|mcp)|app-control\.ps1|build-app-focus-helper\.cjs|build-folder-helper\.cjs)/i;
const digest=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
function check({path:p,sha,mode,bytes},blocked){
 const errors=[];
 if(!allowed(p)||p.split('/').some(x=>x==='..'||x==='.'))return ['Forbidden path: '+p];
 if(!['100644','100755'].includes(mode))return ['Forbidden file mode: '+p];
 if(!legal.has(p)&&!spec.has(p)){
  const candidates=[sha,digest(bytes)];
  if(!bytes.includes(0))candidates.push(digest(Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'))));
  if(candidates.some(h=>blocked.has(h)))errors.push('Sealed blob: '+p);
 }
 if(!p.startsWith('app/deckforge-ii-seal/')&&/\.(?:cjs|mjs|js|ts|cs|py|ps1|json|yml|yaml|html|css)$/i.test(p)&&deny.test(bytes.toString('utf8')))errors.push('Legacy source reference: '+p);
 return errors;
}
function verify(){
 const manifest=fs.readFileSync(path.join(__dirname,'legacy-blobs.txt'),'utf8').split(/\r?\n/).filter(s=>s&&!s.startsWith('#'));
 if(manifest.length<500||manifest.some(s=>!/^[a-f0-9]{40}$/.test(s)))throw Error('Seal manifest invalid');
 const blocked=new Set(manifest),errors=[];
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
 const rows=git('ls-files','--stage','-z').split('\0').filter(Boolean);
 const seen=new Set();
 for(const row of rows){
  const m=/^(\d+) ([a-f0-9]{40}) (\d)\t([\s\S]+)$/.exec(row);
  if(!m||m[3]!=='0'){errors.push('Unmerged or invalid index record');continue;}
  const p=m[4];seen.add(p);
  if(!allowed(p)){errors.push('Forbidden path: '+p);continue;}
  const file=path.resolve(root,p);
  try{
   const st=fs.lstatSync(file);
   if(!st.isFile()||st.isSymbolicLink()||!fs.realpathSync(file).startsWith(root+path.sep)){errors.push('Nonlocal or nonregular file: '+p);continue;}
   errors.push(...check({path:p,sha:m[2],mode:m[1],bytes:fs.readFileSync(file)},blocked));
  }catch(e){errors.push('Missing or unreadable tracked file: '+p);}
 }
 for(const p of git('ls-files','--others','--exclude-standard','-z').split('\0').filter(Boolean)){
  if(!seen.has(p))errors.push('Untracked file must be reviewed before build: '+p);
 }
 for(const p of ['app/deckforge-editor','app/lib','app/native','app/renderer','app/scripts','app/test','app/main.js','app/ipc.js','app/preload.js','app/plugin-hosts.js','tools','store','ulanzi_deck','research','examples','.opencode']){
  if(fs.existsSync(path.join(root,p)))errors.push('Legacy location physically present: '+p);
 }
 if(errors.length){console.error(errors.join('\n'));throw Error('DECKFORGE_I_SEAL_BLOCKED: '+errors.length+' violation(s). Independent implementation required.');}
 console.log('DECKFORGE_I_SEAL_OK: '+rows.length+' tracked files; '+blocked.size+' sealed blob IDs; no detected direct legacy references.');
}
if(require.main===module)verify();
module.exports={verify,check,digest,allowed};
