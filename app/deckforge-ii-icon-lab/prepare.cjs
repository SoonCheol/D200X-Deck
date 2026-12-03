'use strict';
require('../deckforge-ii-seal/verify.cjs').verify();
const fs=require('node:fs'),path=require('node:path');
const stage=path.resolve(__dirname,'../deckforge-ii-lab-build'),lab=path.join(stage,'deckforge-ii-icon-lab');
const required=[
 'editor/index.html','editor/app-icon.ico','editor/assets/deckforge-tray.png',
 'editor/builtin-iconpacks.json','editor/bundled/DeckForge_IoT_COLOR_ON_OFF.streamDeckIconPack',
 'editor/bundled/DeckForge_IoT_LINE_ON_OFF.streamDeckIconPack','editor/bundled/DeckForge_Logo_Icons_White_Color.streamDeckIconPack',
 'fusion-manager/main.cjs','fusion-manager/fusion-menu-catalog.json',
 'fusion-manager/fusion-command-catalog-final.json','fusion-manager/fusion-command-english-names-v1.json',
 'qt-color/DeckForgeColor.exe','ii-input-helper.exe','ii-program-helper.exe','ii-folder-helper.exe','ii-registered-helper.exe',
 'elgato-node/20/node.exe','elgato-node/24/node.exe'
];
const missing=required.filter(n=>!fs.existsSync(path.join(lab,n)));
console.error('II_PACKAGE_BLOCKERS:\n'+missing.map(n=>' - '+n).join('\n'));
throw Error('II_PACKAGE_BLOCKED: '+missing.length+' required artifacts missing; full editor regression and install isolation still required. No publication.');
