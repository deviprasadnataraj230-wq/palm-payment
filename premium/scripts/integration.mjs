import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
const port=3217,base='http://127.0.0.1:'+port;
const proc=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,NODE_ENV:'test',PORT:String(port),HOST:'127.0.0.1'},stdio:'inherit'});
let cookie='',password='test-only-'+randomBytes(8).toString('hex'),username='test_'+randomBytes(6).toString('hex'),created=false;
async function req(path,method='GET',body,expected=200){const r=await fetch(base+path,{method,headers:{'X-PalmPay-Request':'1','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];assert.equal(r.status,expected,path+' '+r.status);return r.json();}
try{
 let healthy=false;for(let i=0;i<50;i++){try{const r=await fetch(base+'/health');if(r.ok){healthy=true;break}}catch{}await new Promise(r=>setTimeout(r,300));}
 assert(healthy,'test server unavailable');
 await req('/api/me','GET',undefined,401);
 await req('/api/register','POST',{username,password});created=true;
 await req('/api/admin/summary','GET',undefined,403);
 await req('/api/verify','POST',{accepted:true},409);
 await req('/api/enrollment','POST',{enrolled:true});
 const denied=await req('/api/verify','POST',{accepted:false});assert.equal(denied.ticket,null);
 const scan=await req('/api/verify','POST',{accepted:true});
 const paid=await req('/api/pay','POST',{amount:10000,merchant:'Integration test',ticket:scan.ticket});assert.equal(paid.balance,90000);
 await req('/api/pay','POST',{amount:10000,merchant:'Replay',ticket:scan.ticket},403);
 const history=await req('/api/transactions');assert.equal(history.items.length,1);
 const race=await req('/api/verify','POST',{accepted:true});
 const payload={amount:1000,merchant:'Concurrency test',ticket:race.ticket};
 const responses=await Promise.all([1,2].map(()=>fetch(base+'/api/pay',{method:'POST',headers:{Cookie:cookie,'X-PalmPay-Request':'1','Content-Type':'application/json'},body:JSON.stringify(payload)})));
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,403]);
 await req('/api/logout','POST',{});cookie='';
 await req('/api/login','POST',{username,password});
 const d=await req('/api/dashboard');assert.equal(d.user.balance,89000);assert.equal(d.stats.count,2);assert.equal(d.scans.attempts,3);
 await req('/api/profile','PATCH',{displayName:'Test profile'});
 await req('/api/account','DELETE',{password});created=false;
 await req('/api/me','GET',undefined,401);console.log('Integration checks passed: account, auth, enrollment metadata, rejected/accepted demo scan, replay, concurrency, persistence, profile, deletion.');
}finally{if(created){try{await req('/api/login','POST',{username,password});await req('/api/account','DELETE',{password});}catch{console.error('Disposable test cleanup failed')}}proc.kill('SIGTERM');}
