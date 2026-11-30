'use strict';
const field=document.getElementById('label'),save=document.getElementById('save'),status=document.getElementById('status');
function load(settings){if(typeof settings?.label==='string')field.value=settings.label;status.textContent='설정 불러옴';}
$UD.onConnected(()=>{field.disabled=false;save.disabled=false;status.textContent='연결됨';$UD.getSettings();});
$UD.onAdd(m=>load(m.param));
$UD.onParamFromApp(m=>load(m.param));
$UD.onDidReceiveSettings(m=>load(m.settings));
save.addEventListener('click',()=>{$UD.setSettings({label:field.value});status.textContent='저장 요청 전송';});
$UD.onClose(()=>{field.disabled=true;save.disabled=true;status.textContent='연결 종료';});
$UD.connect();
