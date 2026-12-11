import {startCamera,stopCamera,scanOnce,compare,isOpen,isTracking,ensureTracking} from './scanner.js?v=16';
import {validTemplate} from './matcher.js?v=16';
const $=id=>document.getElementById(id);
const enc=new TextEncoder(),dec=new TextDecoder();
let user=null,key=null,template=null,ticket=null,expires=0,scanning=false,working=false,epoch=0,page=1,historyItems=[],hasMore=false,scanResult='idle',lastStage='Idle',localCheck='Not checked',repeatabilityReport='Not tested',savingEnrollment=false;
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n/100);
const note=(id,text)=>$(id).textContent=text;
function applyTheme(value){const light=value==='light';document.documentElement.dataset.theme=light?'light':'dark';$('themeToggle').textContent=light?'☾ Dark':'☀ Light';$('themeToggle').setAttribute('aria-pressed',String(light));try{localStorage.setItem('palmpay-theme',light?'light':'dark');}catch{}}
let initialTheme='dark';try{initialTheme=localStorage.getItem('palmpay-theme')||'dark';}catch{}
applyTheme(initialTheme);
$('themeToggle').onclick=()=>applyTheme(document.documentElement.dataset.theme==='light'?'dark':'light');
function passwordVisibility(show){$('password').type=show?'text':'password';$('showPassword').textContent=show?'Hide':'Show';$('showPassword').setAttribute('aria-pressed',String(show));}
$('showPassword').onclick=()=>passwordVisibility($('password').type==='password');
function comparisonState(saved,live,status){note('compareSaved',saved);note('compareLive',live);note('compareResult',status);}

const localId=id=>'palmpay-premium-template:'+id;
const b64=bytes=>{const a=new Uint8Array(bytes);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function api(path,method='GET',body){
 const res=await fetch('/api'+path,{method,signal:AbortSignal.timeout(20000),credentials:'same-origin',headers:{'Content-Type':'application/json','X-PalmPay-Request':'1'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 let data;try{data=await res.json()}catch{throw Error('Server response unavailable. Retry in a moment.');}
 if(!res.ok)throw Error(data.error||'Request failed');return data;
}
async function makeKey(password,id){
 const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('PalmPay premium '+id),iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function loadLocal(accountId=user.id,secret=key){
 const raw=localStorage.getItem(localId(accountId));if(!raw)return null;
 const r=JSON.parse(raw);
 const record=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(r.iv),additionalData:enc.encode(accountId)},secret,un64(r.data))));
 if(!validTemplate(record?.sample)||!['mp','yolo'].includes(record.engine))throw Error('Saved sample is invalid or incompatible');
 return record;
}
async function saveLocal(record,accountId,secret){
 const name=localId(accountId),previous=localStorage.getItem(name);
 const iv=crypto.getRandomValues(new Uint8Array(12)),json=JSON.stringify(record);
 const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(accountId)},secret,enc.encode(json));
 const raw=JSON.stringify({iv:b64(iv),data:b64(sealed)});
 try{
  localStorage.setItem(name,raw);
  if(localStorage.getItem(name)!==raw)throw Error('Browser storage write failed');
  const restored=await loadLocal(accountId,secret);
  if(!restored||JSON.stringify(restored)!==json)throw Error('Encrypted template read-back failed');
  return restored;
 }catch(e){if(previous===null)localStorage.removeItem(name);else localStorage.setItem(name,previous);throw e;}
}
async function persistEnrollment(record){
 const accountId=user.id,secret=key;
 // Only one stored encrypted template. Keep the old one until a new valid capture exists.
 if(!compare(record.sample,record.sample).ok)throw Error('Captured palm features are too weak to save as a usable template');
 const restored=await saveLocal(record,accountId,secret);
 template=restored;selfCheck();
 try{
  const response=await api('/enrollment','POST',{enrolled:true});
  if(response.ok!==true)throw Error('Server did not confirm enrollment');
  const state=await api('/me');
  if(state.user.id!==accountId||!state.user.enrolled)throw Error('Server enrollment confirmation missing');
  user=state.user;
 }catch(e){
  // Preserve the encrypted sample, even if the network response was lost.
  // Retry sync explicitly instead of deleting the only copy.
  throw Error('Palm saved on this device; server confirmation pending. Use Sync saved palm. '+e.message);
 }
 return restored;
}
function lock(){ticket=null;expires=0;note('authorizationStatus','Not authorized — fresh verified scan required');refreshPay();}
function result(state,message){scanResult=state;note('scanStatus',message);refreshPay();}
function stage(s){lastStage=s;note('diagnosticStage',s);}
function selfCheck(){if(!template){localCheck='No readable saved template';return;}const r=compare(template.sample,template.sample);localCheck=r.ok?'Saved template self-check passed':'Saved template self-check failed: '+r.reason;}
$('copyDiagnostics').onclick=async()=>{const report=['PalmPay matcher v16','Stage: '+lastStage,'Saved sample check: '+localCheck,'Camera repeatability: '+repeatabilityReport,'Tracking: '+$('tracking').textContent,'Result: '+$('scanStatus').textContent,$('scanDetails').textContent,'Authorization: '+$('authorizationStatus').textContent,'Payment: '+$('payState').textContent].join('\n');try{await navigator.clipboard.writeText(report);note('diagnosticCopy','Diagnostic text copied. No palm image, password or account ID included.');}catch{note('diagnosticCopy','Copy the diagnostic text shown here.');note('diagnosticStage',report);}};
async function revoke(){lock();if(user)await api('/verification','DELETE');}
function refreshPay(){
 if(ticket&&Date.now()>=expires){ticket=null;expires=0;scanResult='expired';note('scanStatus','Verification expired. Scan your enrolled palm again.');note('authorizationStatus','Authorization expired — scan again');note('compareResult','Expired — payment locked');}
 $('payButton').disabled=!ticket||working||scanning;
 note('payState',ticket?'MATCH — unlocked for '+Math.ceil((expires-Date.now())/1000)+' seconds':scanResult==='rejected'?'NO MATCH — payment locked':scanning?'SCANNING — payment locked':'LOCKED — verification required');$('payState').dataset.state=ticket?'match':scanResult==='rejected'?'reject':'locked';
 note('sampleState',template?(user?.enrolled?'Encrypted palm loaded and server enrollment active':'Encrypted palm stored locally — server confirmation pending'):user?.enrolled?'Server enrollment exists but this browser has no readable template. Use Enroll / replace palm.':'No sample enrolled yet');$('replacePalm').disabled=!user||working||scanning||savingEnrollment;$('syncPalm').hidden=!template||!!user?.enrolled;$('syncPalm').disabled=working||scanning||savingEnrollment;$('scanButton').disabled=scanning||working;
 $('scanButton').textContent=scanning?'Scanning…':'Verify enrolled palm';
 $('openCamera').disabled=!user||working||scanning;$('openCamera').textContent=isTracking()?'Tracking active':isOpen()?'Retry landmarks':'Open camera';$('stopCamera').disabled=!user||savingEnrollment;$('repeatability').disabled=!user||working||scanning;$('scanButton').disabled=!user||scanning||working||savingEnrollment||!template||!user.enrolled;
}
function screen(id){for(const name of ['landing','auth','workspace'])$(name).hidden=name!==id;window.scrollTo(0,0);}
function open(){if(user)showPage('dashboard');else screen('auth');}
$('openApp').onclick=open;$('getStarted').onclick=open;$('backHome').onclick=()=>screen('landing');
const titles={dashboard:'Overview',scan:'Palm & checkout',history:'Transactions',settings:'Account settings',admin:'Administration'};
async function showPage(name){
 if(!user||savingEnrollment)return;if(name==='scan')comparisonState(template?'Saved template loaded':'No saved template','Waiting for scan','Locked until verified');if(name==='admin'&&user.role!=='admin')return;
 if(name!=='scan'){epoch++;scanning=false;stopCamera();lock();scanResult='idle';}else if(!template&&user.enrolled){result('idle','Saved template unavailable on this device. Use Enroll / replace palm to capture a new sample.');}else if(template&&!scanning&&!ticket){result('idle','Saved palm loaded. Click Verify enrolled palm to compare a fresh capture.');}
 screen('workspace');for(const n of Object.keys(titles))$(n+'Page').hidden=n!==name;
 for(const b of document.querySelectorAll('[data-page]'))b.classList.toggle('active',b.dataset.page===name);
 note('pageTitle',titles[name]);note('globalStatus','');
 try{if(name==='dashboard')await dashboard();if(name==='history'){page=1;await history();}if(name==='settings')$('displayName').value=user.displayName;if(name==='admin'){const d=await api('/admin/summary');note('adminStats',d.users+' accounts · '+d.transactions+' virtual transactions');}}
 catch(e){note('globalStatus',e.message);}
}
for(const b of document.querySelectorAll('[data-page]'))b.onclick=()=>showPage(b.dataset.page);
async function dashboard(){
 const d=await api('/dashboard');user=d.user;note('accountBadge',user.username+' / '+user.role);
 note('balance',money(user.balance));note('totalTransactions',String(d.stats.count));note('spent',money(d.stats.spent)+' total spent');note('attempts',String(d.scans.attempts));note('accepted',d.scans.accepted+' accepted demo scans');
 note('enrollSummary',template?'Palm template saved on this device':user.enrolled?'Enroll on this device to continue':'No palm enrolled');
}
async function authenticate(create){
 if(working||!$('authForm').reportValidity())return;working=true;$('login').disabled=$('register').disabled=true;
 note('authStatus',create?'Creating account…':'Signing in…');const password=$('password').value;
 try{
 const d=await api(create?'/register':'/login','POST',{username:$('username').value.trim(),password});user=d.user;key=await makeKey(password,user.id);template=null;let localWarning='';
 try{template=await loadLocal();selfCheck();}catch{localCheck='Saved template could not be read';localWarning='Existing local template cannot be decrypted. Delete and enroll again in settings.';}
 if(!user.enrolled&&template)localWarning='Local encrypted palm found. Open Palm & checkout and select Sync saved palm.';
 if(template?.engine){$('engine').value=template.engine;$('weightsBox').hidden=template.engine!=='yolo';}
 $('password').value='';passwordVisibility(false);$('adminNav').hidden=user.role!=='admin';note('accountBadge',user.username+' / '+user.role);
 note('authStatus','');await showPage('dashboard');if(localWarning)note('globalStatus',localWarning);
 }catch(e){user=null;key=null;template=null;note('authStatus',e.message);}
 finally{working=false;$('login').disabled=$('register').disabled=false;refreshPay();}
}
$('authForm').onsubmit=e=>{e.preventDefault();authenticate(false);};$('register').onclick=()=>authenticate(true);
function reset(){epoch++;stopCamera();scanResult='idle';lock();user=null;key=null;template=null;scanning=false;working=false;historyItems=[];$('password').value='';passwordVisibility(false);comparisonState('No sample loaded','Not captured','Locked');screen('auth');}
$('logout').onclick=async()=>{if(working||savingEnrollment)return;epoch++;stopCamera();lock();try{await api('/logout','POST',{});reset();note('authStatus','Signed out.');}catch(e){note('globalStatus',e.message);}};
$('engine').onchange=()=>{$('weightsBox').hidden=$('engine').value!=='yolo';lock();};
$('openCamera').onclick=async()=>{if(!user||working||scanning)return;lock();scanning=true;const id=++epoch;stage('Opening camera preview');refreshPay();try{await startCamera();if(id!==epoch||!user)return;stage('Camera open — loading landmark model');result('idle','Camera opened. Loading hand tracking…');await ensureTracking();if(id===epoch){stage('Camera and landmark model ready');result('idle','Show your open palm. Green landmarks appear when one hand is detected. Click Verify enrolled palm to compare.');}}catch(e){if(id===epoch){stage(isOpen()?'Landmark model startup failed':'Camera preview failed');result('error',e.message);}}finally{if(id===epoch){scanning=false;refreshPay();}}};
$('stopCamera').onclick=async()=>{epoch++;stopCamera();lock();scanning=false;result('idle','Camera stopped. Saved enrollment remains.');refreshPay();try{await revoke();}catch(e){note('scanStatus','Camera stopped; server revoke failed. Retry before paying.');}};
function summarizeCapture(s){const d=s?.diagnostics;if(!d)return 'capture metadata unavailable';return d.sourceWidth+'×'+d.sourceHeight+' camera; palm ROI '+d.palmWidth+'×'+d.palmHeight+' px; focus '+d.focus+'; light '+d.brightness+(Number.isFinite(d.lineContrast)?'; line contrast '+d.lineContrast:'');}
$('repeatability').onclick=async()=>{
 if(!user||working||scanning)return;lock();scanning=true;const id=++epoch;repeatabilityReport='Running';stage('Camera repeatability check (no enrollment or payment)');result('scanning','Hold one palm flat and still. This checks two temporary captures; neither is saved.');
 try{await revoke();if(id!==epoch)return;const frames=await scanOnce(2,10);if(id!==epoch||!user)return;const r=compare(frames[0],frames[1]);repeatabilityReport=(r.ok?'PASS':'FAIL')+' · '+r.reason+' · texture '+(Number.isFinite(r.tex)?r.tex.toFixed(2):'—')+' · geometry '+(Number.isFinite(r.geo)?r.geo.toFixed(2):'—')+' | frame A: '+summarizeCapture(frames[0])+' | frame B: '+summarizeCapture(frames[1]);if(template?.sample.version===10){const a=compare(frames[0],template.sample),b=compare(frames[1],template.sample);repeatabilityReport+=' | stored-vs-A: '+(Number.isFinite(a.tex)?a.tex.toFixed(2):'—')+'; stored-vs-B: '+(Number.isFinite(b.tex)?b.tex.toFixed(2):'—');}
 note('scanDetails',repeatabilityReport);stage('Camera repeatability check completed');result('idle',r.ok?'Camera captures are repeatable. No payment authorization was requested.':'Camera capture or matcher is inconsistent. No payment authorization was requested.');
 }catch(e){if(id===epoch){repeatabilityReport='Error: '+e.message;stage('Camera repeatability error');result('error',repeatabilityReport);}}finally{if(id===epoch){scanning=false;lock();}}
};
async function runScan(enrolling=false){
 if(!user||scanning||working||savingEnrollment)return;if(!enrolling&&(!template||!user.enrolled)){result('idle','Enroll a palm or sync your saved sample before verifying.');return;}if(enrolling&&(template||user.enrolled)&&!confirm('Replace the enrolled palm on this browser? Your account and virtual wallet stay unchanged.'))return;lock();scanning=true;const id=++epoch;note('payStatus','');stage('01 / Checking session and saved enrollment');note('authorizationStatus',enrolling?'Enrollment only — no authorization requested':'Waiting for fresh palm capture');note('scanDetails','');result('scanning','Show one open palm and hold steady.');
 try{
 if(!enrolling){
  stage('01 / Reading registered palm from encrypted storage');
  const saved=await loadLocal();if(id!==epoch||!user)return;
  if(!saved||!compare(saved.sample,saved.sample).ok)throw Error('Registered palm missing or unusable; enroll a clear sample');
  template=saved;selfCheck();
  if(template.engine!==$('engine').value)throw Error('Use the same detection engine as enrollment');
  const state=await api('/me');if(id!==epoch||!user)return;
  user=state.user;if(!user.enrolled)throw Error('Server enrollment not confirmed; use Sync saved palm');
 }
 await startCamera();if(id!==epoch||!user)return;await ensureTracking();if(id!==epoch||!user)return;await revoke();if(id!==epoch||!user)return;stage('02 / Capturing a sharp palm frame');comparisonState(template?'Saved template loaded':'New enrollment','Capturing live sample','Waiting');const captured=await scanOnce(enrolling?2:1,enrolling?10:template.sample.version);if(id!==epoch||!user)return;
 const sample=enrolling?captured[0]:captured;
 if(enrolling){const check=compare(captured[0],captured[1]);if(!check.ok){note('scanDetails','Enrollment confirmation: '+check.reason+' · texture '+(Number.isFinite(check.tex)?check.tex.toFixed(2):'—'));throw Error('Two temporary captures did not agree. Existing enrollment was not replaced.');}}stage('03 / Palm frame captured');comparisonState(template?'Saved template loaded':'New enrollment','Live sample captured','Processing');
 if(enrolling){savingEnrollment=true;refreshPay();const record={engine:$('engine').value,sample};stage('04 / Encrypting and confirming enrollment');const restored=await persistEnrollment(record);stage('05 / Encrypted storage and server confirmed');comparisonState('Encrypted template saved and read back','Enrollment capture complete','Locked — verify a fresh scan');result('idle','Palm enrollment saved on this device and confirmed by server. Remove your hand, then Verify enrolled palm.');note('scanDetails','Storage read-back and two temporary enrollment captures passed; independent identity accuracy is unverified. '+summarizeCapture(restored.sample));stopCamera();}

 else{stage('04 / Comparing live frame to stored palm');note('authorizationStatus','Comparing saved and live palm — payment locked');result('scanning','Palm captured. Comparing with your saved enrollment…');await new Promise(resolve=>setTimeout(resolve,0));if(id!==epoch||!user)return;const r=compare(template.sample,sample);comparisonState('Saved template compared','Live sample compared',r.ok?'MATCH — awaiting authorization':'NO MATCH — payment locked');note('scanDetails','Comparison: '+r.reason+' · texture '+(Number.isFinite(r.tex)&&r.tex>=0?r.tex.toFixed(2):'—')+' · geometry difference '+(Number.isFinite(r.geo)?r.geo.toFixed(2):'—')+' · method '+(r.mode||'geometry/orientation check')+' (experimental scores, not accuracy percentages). Capture: '+summarizeCapture(sample));if(!r.ok)result('rejected','NO MATCH — '+r.reason+'. Payment remains locked.');else result('scanning','Local comparison passed. Requesting one-time demo payment authorization…');stage(r.ok?'05 / Local match accepted; waiting for demo authorization':'05 / Local matcher rejected; payment locked');note('authorizationStatus',r.ok?'Match passed — requesting authorization from server':'Authorization denied — palm did not match');let d;try{d=await api('/verify','POST',{accepted:r.ok});}catch(e){if(id!==epoch||!user)return;note('authorizationStatus',r.ok?'Authorization server error: '+e.message:'Authorization denied — no match (logging request failed)');stage(r.ok?'Authorization request failed':'No match; logging failed');result(r.ok?'error':'rejected',r.ok?'Palm comparison passed but authorization failed: '+e.message:'NO MATCH — payment remains locked.');return;}if(id!==epoch||!user)return;ticket=r.ok&&d.accepted===true&&typeof d.ticket==='string'&&d.ticket?d.ticket:null;expires=ticket?Date.now()+28000:0;note('authorizationStatus',ticket?'Authorized — one virtual payment permitted':r.ok?'Authorization not issued by server':'Authorization denied — palm did not match');comparisonState('Saved template compared','Live sample compared',ticket?'MATCH — payment unlocked':r.ok?'Authorization failed — locked':'NO MATCH — payment locked');stage(ticket?'06 / Demo authorization issued':r.ok?'06 / Server did not issue authorization':'06 / No match; authorization denied');result(ticket?'accepted':r.ok?'error':'rejected',ticket?'MATCH — saved palm comparison passed. Demo checkout unlocked.':r.ok?'Comparison passed, but payment authorization was not issued. Retry verification.':'NO MATCH — '+r.reason+'. Payment locked. Retry with your enrolled palm.');}
 }catch(e){if(id===epoch){lock();comparisonState(template?'Saved template loaded':'No saved template',lastStage.startsWith('03')||lastStage.startsWith('04')||lastStage.startsWith('05')?'Captured — processing failed':'Capture incomplete','Locked — '+e.message);stage(lastStage+' — error');note('authorizationStatus','Not authorized — '+e.message);result('error','Scan could not complete: '+e.message+'. Retry when ready.');}}
 finally{savingEnrollment=false;if(id===epoch){scanning=false;refreshPay();}}
}
$('scanButton').onclick=()=>runScan(false);
$('replacePalm').onclick=()=>runScan(true);
$('syncPalm').onclick=async()=>{if(!user||!template||scanning||working||savingEnrollment)return;savingEnrollment=true;lock();refreshPay();try{await persistEnrollment(template);stage('Saved palm synced');result('idle','Saved palm confirmed by server. Verify a fresh scan.');}catch(e){result('error',e.message);}finally{savingEnrollment=false;refreshPay();}};
$('payForm').onsubmit=async e=>{
 e.preventDefault();if(!ticket||working||scanning||Date.now()>=expires){lock();return;}
 const amount=Math.round(Number($('amount').value)*100),currentTicket=ticket;working=true;refreshPay();
 try{const d=await api('/pay','POST',{amount,ticket:currentTicket,merchant:$('merchant').value.trim()});user.balance=d.balance;note('payStatus','Virtual payment completed · '+money(amount)+' · reference '+d.id.slice(0,8));}
 catch(e){note('payStatus',e.message);}finally{working=false;scanResult='idle';lock();}
};
async function history(){
 const d=await api('/transactions?page='+page+'&q='+encodeURIComponent($('search').value));historyItems=d.items;hasMore=d.hasMore;
 const rows=historyItems.map(t=>{const tr=document.createElement('tr');for(const value of [t.merchant,money(t.amount),new Date(t.created_at).toLocaleString(),t.id.slice(0,8)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}return tr;});
 if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=4;td.textContent='No transactions found.';tr.append(td);rows.push(tr);}
 $('transactionRows').replaceChildren(...rows);note('pageNumber','Page '+page);$('prevPage').disabled=page<=1;$('nextPage').disabled=!hasMore;$('exportButton').disabled=!historyItems.length;
}
async function loadHistory(){try{await history()}catch(e){note('globalStatus',e.message);}}
$('searchButton').onclick=()=>{page=1;loadHistory();};$('search').onkeydown=e=>{if(e.key==='Enter'){page=1;loadHistory();}};
$('prevPage').onclick=()=>{if(page>1){page--;loadHistory();}};$('nextPage').onclick=()=>{if(hasMore){page++;loadHistory();}};
$('exportButton').onclick=()=>{const field=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';const csv=['Reference,Merchant,Amount INR,Date',...historyItems.map(t=>[t.id,t.merchant,(t.amount/100).toFixed(2),t.created_at].map(field).join(','))].join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='palmpay-transactions.csv';a.click();URL.revokeObjectURL(url);};
$('profileForm').onsubmit=async e=>{e.preventDefault();if(working)return;working=true;try{const d=await api('/profile','PATCH',{displayName:$('displayName').value});user=d.user;note('globalStatus','Profile saved.');}catch(e){note('globalStatus',e.message);}finally{working=false;}};
$('deletePalm').onclick=async()=>{if(working||!confirm('Delete your saved palm sample and reset enrollment?'))return;working=true;epoch++;stopCamera();lock();try{await api('/enrollment','DELETE');localStorage.removeItem(localId(user.id));template=null;user.enrolled=false;scanResult='idle';note('globalStatus','Palm sample deleted.');}catch(e){note('globalStatus',e.message);}finally{working=false;refreshPay();}};
$('deleteForm').onsubmit=async e=>{e.preventDefault();if(working||!confirm('Permanently delete your demo account and virtual history?'))return;working=true;const id=user.id;try{await api('/account','DELETE',{password:$('deletePassword').value});localStorage.removeItem(localId(id));reset();note('authStatus','Demo account deleted.');}catch(e){note('globalStatus',e.message);}finally{$('deletePassword').value='';working=false;}};
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(!savingEnrollment){epoch++;scanning=false;}lock();}});
setInterval(refreshPay,500);screen('landing');
