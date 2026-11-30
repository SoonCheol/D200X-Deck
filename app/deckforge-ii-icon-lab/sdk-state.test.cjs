'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {contextKey,parseState,dispatchState}=require('./sdk-state.cjs');
const gif=require('./fixture.cjs').gif().toString('base64'),uri='data:image/gif;base64,'+gif;
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';
const a={uuid:'a',key:'1',actionid:'a.dice'},b={uuid:'b',key:'1',actionid:'b.action'};
test('official state types, GIF raw Base64 and URL, no file access',()=>{
 assert.equal(parseState({...a,type:0,state:2}).state.state,2);
 assert.equal(parseState({...a,type:1,data:png}).state.data,png);
 assert.equal(parseState({...a,type:2,path:'./icon.png'}).state.path,'./icon.png');
 assert.equal(parseState({...a,type:3,gifdata:gif}).state.gifdata,uri);
 assert.equal(parseState({...a,type:3,gifdata:uri,showtext:true,textData:'Dice'}).state.showtext,true);
 assert.equal(parseState({...a,type:4,gifpath:'./dice.gif'}).state.gifpath,'./dice.gif');
 assert.throws(()=>parseState({...a,type:3,gifdata:png}),/format mismatch/);
 assert.throws(()=>parseState({...a,type:3,gifdata:'bad!'}),/Base64/);
});
test('full identity, batch isolation and notification suppression',()=>{
 const targets=new Map([[contextKey(a),'a'],[contextKey(b),'b']]),seen=[],errors=[];
 const msg={cmd:'state',param:{statelist:[{...a,type:3,gifdata:gif},{...a,actionid:'wrong',type:1,data:png},{...b,type:3,gifdata:'bad!'},{...b,type:1,data:png},{...a,type:0,state:1}]}};
 const hooks={lookup:k=>targets.get(k),apply:(target,state)=>seen.push([target,state.type]),onError:e=>errors.push(e.message)};
 assert.equal(dispatchState(msg,hooks),3);assert.deepEqual(seen,[['a',3],['b',1],['a',0]]);assert.equal(errors.length,1);
 assert.equal(dispatchState({...msg,code:0},hooks),0);
});
