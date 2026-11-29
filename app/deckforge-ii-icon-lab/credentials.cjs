'use strict';
// Each integration owns a separate encrypted record. No secret is returned to the renderer.
const fs=require('node:fs');
function createCredentialStore(file,secure){
 return {
  read(){const value=JSON.parse(fs.readFileSync(file,'utf8'));return {url:value.url,token:secure.decryptString(Buffer.from(value.token,'base64'))};},
  write({url,token}){if(!secure.isEncryptionAvailable())throw Error('인증정보 암호화 사용 불가');const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify({url,token:secure.encryptString(token).toString('base64')}));fs.renameSync(tmp,file);}
 };
}
module.exports={createCredentialStore};
