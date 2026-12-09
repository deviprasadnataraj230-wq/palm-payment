import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compare,validTemplate} from '../public/matcher.js';
const source=(await readFile(new URL('../public/app.js',import.meta.url),'utf8')).replace(/^import[^\n]+\n/gm,'');
test('saved sample vs fresh live sample controls checkout authorization',async()=>{
 const nodes=new Map(),storage=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',value:id==='engine'?'mp':'',hidden:false,disabled:false,type:'password',dataset:{},setAttribute(){},classList:{toggle(){}}});return nodes.get(id);};
 const doc={getElementById:el,documentElement:{dataset:{}},querySelectorAll:()=>[],addEventListener(){}};
 const fn=new Function('document','window','localStorage','TextEncoder','TextDecoder','setInterval','setTimeout','startCamera','stopCamera','ensureTracking','scanOnce','isOpen','isTracking','compare','validTemplate',source+`
 return async()=>{
 let seed=19;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.round((seed/4294967296-.5)*120);};
 const sample={version:9,orientation:1,geometry:Array(19).fill(.5),texture:Array.from({length:6400},rnd),seq:1};
 const different={...sample,texture:Array.from({length:6400},rnd),seq:2};
 user={id:'test-account',enrolled:true,balance:100000};template={engine:'mp',sample};key={};let fresh={...sample,seq:3};let sent=[],fail=false,reads=0;
 loadLocal=async()=>{reads++;return {engine:'mp',sample};};
 scanOnce=async()=>fresh;
 api=async(path,method,body)=>{if(path==='/me')return {user:{id:'test-account',enrolled:true,balance:100000}};if(path==='/verification')return {ok:true};if(path==='/verify'){sent.push(body.accepted);if(fail)throw Error('test authorization failure');return {accepted:body.accepted,ticket:body.accepted?'fake-ticket':null};}throw Error(path);};
 await runScan(false);const match=!!ticket&&!$('payButton').disabled&&sent.at(-1)===true;
 fresh=different;await runScan(false);const reject=!ticket&&$('payButton').disabled&&sent.at(-1)===false;
 fresh={...sample,seq:4};fail=true;await runScan(false);const network=!ticket&&$('payButton').disabled&&$('authorizationStatus').textContent.includes('server error');
 return {match,reject,network,reads};
 };`);
 const run=fn(doc,{scrollTo(){}},{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},TextEncoder,TextDecoder,()=>{},f=>{f();},async()=>{},()=>{},async()=>{},async()=>{},()=>true,()=>true,compare,validTemplate);
 const result=await run();assert.deepEqual(result,{match:true,reject:true,network:true,reads:3});
});
