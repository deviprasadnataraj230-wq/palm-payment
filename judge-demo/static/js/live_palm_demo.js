const $=id=>document.getElementById(id);
const video=$("video"), overlay=$("overlay"), ctx=overlay.getContext("2d");
const frame=document.createElement("canvas"), fctx=frame.getContext("2d",{willReadFrequently:true});
const patch=document.createElement("canvas");patch.width=patch.height=80;
const pc=patch.getContext("2d",{willReadFrequently:true});
let accountKey=null,accountRecord=null,accountId=null,authBusy=false,authMessage="",historyRecords=[],enrolledEngine=null;
let stablePose=null,stableSince=0,poseReady=false;
let frameSequence=0,scanCount=0,scanPhase="Log in to begin",storageMessage="",
username=null,separated=false,absentSince=null,quality="Waiting for hand",handCount=0;
let stream=null,detector=null,ort=null,session=null,run=0,starting=false,busy=false,latest=null,enrolled=null,balance=100000,tx=0,last=0,task=null,lastVideoTime=-1;
const edges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[17,0]];
const msg=t=>$("message").textContent=t;
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(n/100);
const enc=new TextEncoder(), dec=new TextDecoder();
const storeKey=name=>"palmpay-demo-v5:"+name.toLowerCase();
const b64=bytes=>{const a=new Uint8Array(bytes);let result="";for(let i=0;i<a.length;i+=8192)result+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(result);};
const un64=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
const randomBytes=n=>crypto.getRandomValues(new Uint8Array(n));
async function derive(password,salt){
 const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function saveAccount(){
 if(!accountKey||!username||!accountRecord)throw Error("Login required");
 const iv=randomBytes(12);
 const state={id:accountId,username,enrolled,enrolledEngine,balance,tx,historyRecords};
 const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(storeKey(username))},accountKey,enc.encode(JSON.stringify(state)));
 const rec={v:1,salt:accountRecord.salt,iv:b64(iv),data:b64(sealed)};
 const serialized=JSON.stringify(rec);localStorage.setItem(storeKey(username),serialized);if(localStorage.getItem(storeKey(username))!==serialized)throw Error("Browser storage read-back failed");accountRecord=rec;
}
function records(){
 return historyRecords.map(entry=>{
  if(typeof entry!=="string")return entry;
  const [id,,amount,kind=""]=entry.split(" • ");
  return {id,n:Math.round(Number((amount||"").replace(/[^0-9.]/g,""))*100),demo:/prototype|demo/i.test(kind)};
 });
}
function periodRows(period){
 const now=new Date(),month=now.getFullYear()*12+now.getMonth();
 return records().filter(r=>{
  if(period==="all")return true;
  const d=new Date(r.date);
  return d.getFullYear()*12+d.getMonth()===month-(period==="last"?1:0);
 });
}
const sumRows=rows=>rows.reduce((sum,r)=>sum+r.n,0);
function breakdown(rows){
 const groups=new Map();
 for(const r of rows){
  const key=r.category||"Uncategorised";
  groups.set(key,(groups.get(key)||0)+r.n);
 }
 return [...groups].sort((a,b)=>b[1]-a[1]);
}
function chart(){
 const rows=periodRows($("period").value),total=sumRows(rows);
 $("chartTotal").textContent=money(total)+" spent · "+rows.length+" virtual payment"+(rows.length===1?"":"s");
 $("bars").replaceChildren();
 for(const [label,n] of breakdown(rows)){
  const line=document.createElement("div"),meter=document.createElement("progress"),amount=document.createElement("b");
  line.textContent=label;amount.textContent=money(n);
  meter.max=total;meter.value=n;meter.setAttribute("aria-label",label+" share of spending");
  line.append(amount,meter);$("bars").append(line);
 }
 $("chartNote").textContent=rows.length?"":"No payments in this period.";
 if($("period").value!=="all"&&historyRecords.some(r=>!r.date))$("chartNote").textContent+=" Undated payments appear in All time.";
}
$("period").onchange=chart;
function respond(input){
 const q=input.trim().toLowerCase();
 if(/scan|palm|camera|enroll/.test(q))return enrolled?"Choose Pay, enter the amount, then tap Scan & Pay and show your enrolled palm.":"Tap Scan and start the camera. Hold one open palm steady in the guide to enrol.";
 if(/balance|credit/.test(q))return masked?"Your balance is hidden. Tap Show on Home to reveal it.":"Your virtual balance is "+money(balance)+".";
 const period=/last month|previous month/.test(q)?"last":/this month|current month/.test(q)?"current":"all";
 if(/today|yesterday|week|year/.test(q))return "Choose this month, last month or all time.";
 const rows=periodRows(period),when={last:"Last month",current:"This month",all:"All time"}[period];
 const group=["Food","Travel","Shopping","Personal","Bills"].find(c=>q.includes(c.toLowerCase()));
 if(group)return when+" · "+group+" spending is "+money(sumRows(rows.filter(r=>r.category===group)))+".";
 if(/last payment|latest|recent/.test(q))return rows.length?"Latest virtual payment was "+money(rows[0].n)+(rows[0].name?" to "+rows[0].name:"")+" ("+rows[0].id+").":"No payments found.";
 if(/top|largest|most|category/.test(q)){
  const first=breakdown(rows)[0];
  return first?when+" · "+first[0]+" leads with "+money(first[1])+".":"No spending in this period.";
 }
 if(/spend|spent|total|month|payment/.test(q))return when+" · "+money(sumRows(rows))+" across "+rows.length+" virtual payments.";
 return "Try asking about your balance, a spending category, last payment or palm scan.";
}
$("askPalm").onclick=()=>{
 $("answer").textContent="What would you like to check?";
 $("prompt").value="";$("helper").showModal();
};
$("question").onsubmit=e=>{e.preventDefault();$("answer").textContent=respond($("prompt").value)};
for(const btn of document.querySelectorAll(".suggest button"))btn.onclick=()=>{
 $("prompt").value=btn.textContent;$("answer").textContent=respond(btn.textContent);
};
let toastTimer;
function savedNotice(n,demo){
 const toast=$("paidToast");
 toast.textContent="✓  "+money(n)+" virtual payment saved · "+(demo?"Simulated verification":"Experimental match");
 toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,4000);
}
const people=["Deepak","Pavan","Ananya","Kavya","Arjun","Meera"].map((name,i)=>({
 name,phone:"00000 0000"+(i+1),id:"PP-"+(1001+i)
}));
let target=null;
function contactBalance(id){
 return historyRecords.reduce((total,r)=>total+(r.toId===id?r.n:0),0);
}
function findPeople(input){
 const compact=s=>s.toLowerCase().replace(/[\s-]/g,"");
 const q=compact(input);
 return people.filter(p=>[p.name,p.id,p.phone].some(v=>compact(v).includes(q)));
}
function showContacts(){
 const list=$("contacts");list.replaceChildren();
 const matches=findPeople($("lookup").value);
 for(const p of matches){
  const btn=document.createElement("button");btn.className="secondary contact";
  btn.setAttribute("aria-pressed",String(p.id===target?.id));
  btn.disabled=!!task||authBusy||starting;
  for(const [tag,value] of [["strong",p.name],["small",p.phone],["small",p.id],["b",masked?"₹ ••••":money(contactBalance(p.id))]]){
   const part=document.createElement(tag);part.textContent=value;btn.append(part);
  }
  btn.onclick=()=>{
   if(task||authBusy||starting)return;
   selectPerson(p);$("category").value="Personal";refresh();
   go(enrolled?"amount":"start");
  };
  list.append(btn);
 }
 $("findState").textContent=matches.length?"":"No demo account found. Clear the search to see all six accounts.";
}
function selectPerson(person){
 target=person;
 $("lookup").value="";
 $("recipient").readOnly=!!target;
 $("recipient").value=target?target.name+" · "+target.id:"";
 $("destName").textContent=target?"Paying "+target.name+" · "+target.id+(enrolled?"":" · Enrol your palm first"):"";
 $("destination").hidden=!target;
 $("changeDest").hidden=!target;
 $("payLabel").textContent=target?"Transfer to":"Payment label (optional)";
 $("labelHint").textContent=target?"Virtual credits will go to this demo account.":"Go back to select a demo account. A label only records spending.";
 showContacts();
}
$("lookup").oninput=()=>{
 const value=$("lookup").value;
 if(target){selectPerson(null);$("lookup").value=value;refresh()}
 showContacts();
};
$("removeDest").onclick=()=>{selectPerson(null);refresh()};
$("changeDest").onclick=()=>go("directory");
let masked=false;

function wallet(){
 const greeting=username?"Hello, "+username:"";
 if($("hello").textContent!==greeting)$("hello").textContent=greeting;
 $("home").hidden=$("activity").hidden=!username;
 $("total").textContent=$("balance").textContent=masked?"₹ ••••••":money(balance);
 $("owner").textContent=username?"@"+username:"";
 for(const btn of $("contacts").children)btn.disabled=!!task||authBusy||starting;
 if(target)$("destName").textContent="Paying "+target.name+" · "+target.id+(enrolled?"":" · Enrol your palm first");
 for(const id of ["lookup","changeDest","removeDest","recipient","category","useShare","split"])$(id).disabled=!!task||authBusy||starting;
}
$("mask").onclick=()=>{
 masked=!masked;showContacts();
 $("mask").textContent=masked?"Show":"Hide";
 $("mask").setAttribute("aria-label",masked?"Show balance":"Hide balance");
 wallet();
};
$("scan").onclick=()=>go("cameraStage");
$("past").onclick=()=>go("activity");
$("payNow").onclick=()=>go(target?(enrolled?"amount":"start"):"directory");
function share(){
 const total=Math.round($("bill").valueAsNumber*100),count=$("count").valueAsNumber;
 const valid=$("bill").checkValidity()&&Number.isSafeInteger(total)&&Number.isInteger(count)&&count>=2&&count<=100&&total>=count*100;
 const mine=Math.ceil(total/count),others=Math.floor(total/count),extra=total%count;
 $("share").textContent=valid?"Your share is "+money(mine)+". "+(extra?extra+" people pay "+money(mine)+" and "+(count-extra)+" pay "+money(others)+".":"Everyone pays equally."):"Enter a bill of at least ₹1 per person and 2–100 people.";
 return valid?mine:null;
}
$("split").onclick=()=>{share();$("calculator").showModal()};
$("bill").oninput=$("count").oninput=share;
$("useShare").onclick=()=>{
 const n=share();if(!n)return;
 if(n>balance){$("share").textContent="Your share exceeds your virtual balance.";return}
 $("calculator").close();$("amount").value=(n/100).toFixed(2);refresh();$("payNow").click();
};
for(const option of $("category").options)$("filter").append(option.cloneNode(true));
$("search").oninput=$("filter").onchange=drawHistory;
function drawHistory(){
 const recent=$("recent"),list=$("history"),seen=new Set(),query=$("search").value.trim().toLowerCase();
 recent.replaceChildren();list.replaceChildren();
 let sum=0;
 showContacts();chart();
 for(const row of records()){
  const name=row.name||"Virtual payment";
  if(row.name&&!seen.has(row.toId||name)&&seen.size<6){
   seen.add(row.toId||name);
   const btn=document.createElement("button");btn.className="secondary";
   btn.textContent=name;btn.onclick=()=>{
    if(task||authBusy||starting)return;
    selectPerson(people.find(p=>p.id===row.toId)||null);
    if(!target)$("recipient").value=name;$("category").value=row.category;$("amount").value=(row.n/100).toFixed(2);
    refresh();go(enrolled?"recipient":"start");
   };recent.append(btn);
  }
  const meta=[row.id,row.toId,people.find(p=>p.id===row.toId)?.phone,row.category,row.date&&new Date(row.date).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"}),row.demo?"Simulated verification":"Experimental match"].filter(Boolean).join(" · ");
  if($("filter").value&&row.category!==$("filter").value)continue;
  if(![name,meta,people.find(p=>p.id===row.toId)?.phone.replace(/ /g,""),money(row.n),row.n/100].join(" ").toLowerCase().includes(query))continue;
  const li=document.createElement("li"),desc=document.createElement("div"),sub=document.createElement("small"),value=document.createElement("strong");
  desc.textContent=name;sub.textContent=meta;desc.append(sub);value.textContent="−"+money(row.n);
  li.append(desc,value);list.append(li);sum+=row.n;
 }
 $("spent").textContent=list.children.length?list.children.length+" shown · Virtual spending "+money(sum):historyRecords.length?"No matching payments.":"No virtual payments yet.";
 recent.parentElement.hidden=!seen.size;
}
function readAmount(){const raw=$("amount").value.trim(),a=Number(raw),n=Math.round(a*100);return raw&&Number.isFinite(a)&&Number.isSafeInteger(n)&&n>=100&&n<=balance&&Math.abs(a*100-n)<1e-5?n:null;}
function refresh(){
 $("workspace").hidden=!username;$("paymentPanel").hidden=!username||!enrolled;
 const amount=readAmount();$("amount").disabled=!username||!enrolled||!!task||authBusy;
 $("amountPreview").textContent=task?.type==="verify"?"Authorized amount: "+money(task.amount):amount===null?"Enter a valid amount within your virtual balance.":(chosenDemo()?"Amount to deduct after scan: ":"Amount to deduct on match: ")+money(amount);
const ready=!!username&&!!stream&&!task&&!authBusy;
$("start").disabled=!username||!!stream||starting||authBusy;$("start").textContent=enrolled?"Start live camera":"Start camera & enroll palm";$("scanPhase").textContent=task?(task.type==="enroll"?"Capturing enrollment":starting?"Starting camera":!separated?"Waiting for hand removal":"Capturing verification"):scanPhase;$("scanProgress").max=task?(task.target||MIN_FRAMES):Math.max(MIN_FRAMES,scanCount);$("scanProgress").value=task?task.samples.length:scanCount;$("captureFeedback").textContent=task?(starting?"Opening camera…":task.type==="verify"&&!separated?"Remove hand, then show it again when prompted.":task.samples.length+"/"+(task.target||MIN_FRAMES)+" usable frames • "+(latest?"Hold steady for the next frame.":quality)+" • "+Math.max(0,Math.ceil((35000-(performance.now()-task.start))/1000))+"s remaining"):"Capture: "+scanPhase;$("saveState").textContent=storageMessage||(enrolled?"Saved palm sample available for this account.":"No palm sample saved.");$("cancelScan").disabled=!task||authBusy;$("stop").disabled=(!stream&&!starting)||authBusy;
$("enroll").disabled=!ready||!!enrolled;$("verify").disabled=!username||!enrolled||authBusy||starting||!!task||amount===null;
 $("verify").textContent=task?.type==="verify"?"Payment scan in progress…":starting?"Starting camera…":"Scan and pay";
 $("paymentReadiness").textContent=authBusy?"Saving account state…":!username||!enrolled?"Sign in and enroll a palm first.":amount===null?"Enter an amount within your balance.":starting?"Starting the camera — allow access if prompted.":task?.type==="verify"&&!separated?"Remove your hand completely until the tracker requests a new scan.":task?.type==="verify"?"Show your enrolled palm to the camera.":!stream?"Ready: Scan and pay will open the camera.":!separated?"Ready: Scan and pay will guide you through a separate scan.":"Ready: click Scan and pay.";

$("cameraChoice").disabled=!!stream||starting||authBusy||!!task;$("engine").disabled=!!stream||starting||!!enrolled||authBusy;$("weights").disabled=!!stream||starting||authBusy;
$("username").disabled=!!username||authBusy;$("password").disabled=!!username||authBusy;$("register").disabled=!!username||authBusy;$("login").disabled=!!username||authBusy;
$("authForm").hidden=!!username;$("accountActions").style.display=username?"flex":"none";$("accountActions").hidden=!username;
$("logout").disabled=authBusy;$("resetAccount").disabled=authBusy;$("clear").disabled=!username||authBusy;
$("accountStatus").textContent=username?"Logged in: "+username+" • User ID: "+accountId:authMessage||"Register or log in to your local demo account.";
$("enrollmentStatus").textContent=enrolled?"Saved palm sample for "+username+".":"No sample enrolled.";
 $("verificationStatus").textContent=authBusy&&enrolled?"Saving demo state…":!enrolled?"Enroll first.":task?.type==="verify"?"Verifying the live palm for one payment.":!stream?"Start the camera to scan and pay.":!separated?"Remove your hand briefly, then show it again.":"Ready for a fresh payment scan.";
$("balance").textContent=money(balance);refreshUX();wallet();syncFlow();}
function chosenDemo(){return $("paymentMode").value==="demo";}
function refreshMode(){
 const selector=$("paymentMode");
 if(!username||!enrolled)selector.value="recognition";
 selector.disabled=!username||!enrolled||!!task||starting||authBusy;
 selector.parentElement.dataset.mode=chosenDemo()?"demo":"recognition";
 $("modeExplanation").textContent=chosenDemo()?"Prototype · Virtual credits · Simulated verification.":"Experimental biometric match required before virtual payment.";
 if(!task&&!starting)$("verify").textContent="Scan & Pay";
}
$("paymentMode").onchange=refresh;
function refreshUX(){
 $("accountPanel").dataset.signedIn=String(!!username);
 $("accountHeading").textContent=username?"Your demo account":"Welcome to PalmPay";
 $("lockedWallet").hidden=!!enrolled;
 $("stepAccount").dataset.state=username?"done":"current";
 $("stepEnroll").dataset.state=enrolled?"done":username?"current":"waiting";
 $("stepVerify").dataset.state=enrolled?"current":"waiting";
 $("cameraBadge").textContent=stream?"Camera live":starting?"Starting camera":"Camera off";
 $("cameraBadge").dataset.state=stream?"active":"waiting";
 for(const id of ["amount50","amount100","amount200"])$(""+id).disabled=$("amount").disabled;
 if(username||authBusy){$("password").type="password";$("showPassword").textContent="Show";$("showPassword").setAttribute("aria-pressed","false");}
 $("showPassword").disabled=!!username||authBusy;refreshMode();
}
$("showPassword").onclick=()=>{const p=$("password"),show=p.type==="password";p.type=show?"text":"password";$("showPassword").textContent=show?"Hide":"Show";$("showPassword").setAttribute("aria-pressed",String(show));};
for(const n of [50,100,200])$("amount"+n).onclick=()=>{if($("amount").disabled)return;$("amount").value=String(n);$("amountError").textContent="";refresh();};
async function authenticate(create){
 if(authBusy||username)return;
 const name=$("username").value.trim(),password=$("password").value;
 if(!/^[A-Za-z0-9_-]{3,24}$/.test(name)||password.length<8){authMessage="Use a 3–24 character username and a new demo password of at least 8 characters.";refresh();return;}
 authBusy=true;authMessage=create?"Creating encrypted local account…":"Checking local account…";refresh();
 try{
 const existing=localStorage.getItem(storeKey(name));
 if(create){
 if(existing)throw Error("Username already exists here. Log in instead.");
 const salt=randomBytes(16);accountKey=await derive(password,salt);accountRecord={salt:b64(salt)};username=name;accountId="PP-"+Array.from(randomBytes(5),v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();enrolled=null;enrolledEngine=null;balance=100000;tx=0;historyRecords=[];await saveAccount();
 }else{
 if(!existing)throw Error("No account found in this browser. Register first.");
 const record=JSON.parse(existing);const key=await derive(password,un64(record.salt));
 let state;try{state=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:un64(record.iv),additionalData:enc.encode(storeKey(name))},key,un64(record.data))));}catch(e){throw Error("Incorrect password or unreadable local account.");}
 accountKey=key;accountRecord=record;username=state.username;accountId=state.id;enrolled=state.enrolled;enrolledEngine=state.enrolledEngine;balance=state.balance;tx=state.tx;historyRecords=state.historyRecords||[];
 if(enrolledEngine){$("engine").value=enrolledEngine;$("modelBox").hidden=enrolledEngine!=="yolo";}
 }
 requireSeparateScan();separated=!!enrolled;drawHistory();$("receipt").textContent="Enter the amount and start a fresh scan.";$("password").value="";scanCount=0;scanPhase=enrolled?"Saved sample loaded — ready to verify":"Account ready — start enrollment";storageMessage=enrolled?"Encrypted palm sample loaded from this browser.":"";msg(enrolled?"Welcome back. Start camera and verify your saved palm before payment.":"Account ready. Start camera and enroll your palm once.");
 }catch(e){username=null;accountKey=null;accountRecord=null;accountId=null;enrolled=null;enrolledEngine=null;authMessage=e.message;}
 finally{authBusy=false;refresh();}
 if(username){resume="home";$("amount").value="";displayScreen(enrolled?"home":"setup");}
}
$("register").onclick=()=>authenticate(true);$("login").onclick=()=>authenticate(false);
$("password").addEventListener("keydown",e=>{if(e.key==="Enter")authenticate(false);});
function logout(){
 selectPerson(null);
 $("paidToast").hidden=true;$("answer").textContent=$("prompt").value="";$("period").value="current";
 $("recipient").value=$("search").value=$("filter").value="";
 $("category").selectedIndex=0;$("amount").value="100";$("bill").value="600";$("count").value="3";
$("matchDetails").textContent="";resetLiveResult();stop();scanCount=0;scanPhase="Log in to begin";storageMessage="";username=null;accountKey=null;accountRecord=null;accountId=null;enrolled=null;enrolledEngine=null;historyRecords=[];balance=100000;tx=0;authMessage="Signed out. Log in again to use your saved sample.";$("password").value="";drawHistory();msg("Sign in to continue.");displayScreen("login");refresh();}
$("logout").onclick=()=>{if(!authBusy)logout();};
$("resetAccount").onclick=()=>{if(!username||authBusy)return;if(!confirm("Delete this local demo account, saved palm template and demo transactions?"))return;try{localStorage.removeItem(storeKey(username));logout();authMessage="Local account deleted.";refresh();}catch(e){msg("Could not delete local account: "+e.message);}};
function resetPose(){stablePose=null;stableSince=0;poseReady=false;}
function requireSeparateScan(){separated=false;absentSince=null;resetPose();}
async function clearSample(){if(!username||authBusy||!confirm("Delete the saved palm sample for this account?"))return;const old=enrolled,oldEngine=enrolledEngine;authBusy=true;enrolled=null;enrolledEngine=null;requireSeparateScan();task=null;latest=null;refresh();try{await saveAccount();$("matchDetails").textContent="";resetLiveResult();storageMessage="Saved palm deleted.";scanCount=0;scanPhase="Enroll again";msg("Saved sample deleted. Enroll again.");}catch(e){enrolled=old;enrolledEngine=oldEngine;msg("Could not save deletion: "+e.message);}finally{authBusy=false;refresh();}}
$("engine").onchange=()=>{$("modelBox").hidden=$("engine").value!=="yolo";requireSeparateScan();};
$("clear").onclick=clearSample;
function stop(){run++;starting=false;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;$("cameraStage").dataset.mirror="false";$("cameraInfo").textContent="Camera stopped. Select a camera before starting again.";ctx.clearRect(0,0,overlay.width,overlay.height);pc.clearRect(0,0,80,80);fctx.clearRect(0,0,frame.width,frame.height);latest=null;if(task?.type==="verify"){$("receipt").textContent="Scan stopped. Balance unchanged.";liveResult("waiting","Camera stopped","No virtual amount deducted.");}task=null;requireSeparateScan();scanCount=0;scanPhase=enrolled?"Sample saved — camera stopped":"Camera stopped";$("tracking").textContent="Camera off. Saved enrollment retained.";$("surfaceStatus").textContent="21 anatomical landmarks + up to 128 detected palm texture points.";draw(null,640,480);updatePlacement(null,false);refresh();}
$("stop").onclick=()=>{if(!authBusy)stop();};window.addEventListener("pagehide",stop);
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
async function loadEngine(){
if($("engine").value==="mp"){
 if(!detector){const base="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
 const {FilesetResolver,HandLandmarker}=await import(base+"/vision_bundle.mjs");
 const files=await FilesetResolver.forVisionTasks(base+"/wasm");
 detector=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",delegate:"CPU"},runningMode:"VIDEO",numHands:2,minHandDetectionConfidence:.6,minHandPresenceConfidence:.6,minTrackingConfidence:.6});}
}else{
 const file=$("weights").files[0];if(!file)throw Error("Select compatible 21-keypoint YOLO Pose ONNX weights first.");
 ort=await import("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.min.mjs");
 ort.env.wasm.wasmPaths="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";ort.env.wasm.numThreads=1;
 if(session)await session.release();session=await ort.InferenceSession.create(await file.arrayBuffer(),{executionProviders:["wasm"]});
}}
function cameraConstraints(choice){
 const video={width:{ideal:1920},height:{ideal:1080}};
 if(choice==="rear")video.facingMode={exact:"environment"};
 else if(choice==="front")video.facingMode={exact:"user"};
 return {video,audio:false};
}
async function configureCamera(track){
 if(!track)return;
 try{const caps=track.getCapabilities?.();if(caps?.focusMode?.includes("continuous"))await track.applyConstraints({advanced:[{focusMode:"continuous"}]});}catch(e){/* Optional camera feature; unsupported devices continue normally. */}
}
// Mirror the selfie preview only. Never transform the captured pixel data.
function shouldMirrorCamera(choice,facingMode){
 if(facingMode==="environment")return false;
 if(facingMode==="user")return true;
 return choice==="front";
}
function applyCameraOrientation(track,choice){
 const facingMode=track?.getSettings?.()?.facingMode;
 const mirrored=shouldMirrorCamera(choice,facingMode);
 $("cameraStage").dataset.mirror=String(mirrored);
 return mirrored;
}
function reportCamera(track,w,h){
 const settings=track?.getSettings?.()||{};
 const name=settings.facingMode==="environment"?"Rear":settings.facingMode==="user"?"Front":"Selected";
 return name+" camera • "+w+" × "+h+" actual capture"+(settings.focusMode==="continuous"?" • continuous focus":"")+".";
}
async function startCamera(){if(!username||starting||stream)return;starting=true;const id=++run;refresh();msg("Loading selected hand model…");try{
 await loadEngine();if(id!==run)return;
 if(!navigator.mediaDevices?.getUserMedia)throw Error("Camera requires HTTPS and a supported browser.");
 const s=await navigator.mediaDevices.getUserMedia(cameraConstraints($("cameraChoice").value));
 if(id!==run){s.getTracks().forEach(t=>t.stop());return;}
 stream=s;const track=s.getVideoTracks()[0];await configureCamera(track);if(id!==run)return;lastVideoTime=-1;applyCameraOrientation(track,$("cameraChoice").value);video.srcObject=s;await video.play();if(id!==run)return;$("cameraInfo").textContent=reportCamera(track,video.videoWidth,video.videoHeight)+($("cameraStage").dataset.mirror==="true"?" Mirrored selfie preview.":" Normal, non-mirrored preview.");
 starting=false;if(task?.type==="verify"){task.start=performance.now();task.lastSeq=frameSequence;msg(separated?"Show your enrolled palm.":"Remove your hand completely, then show the enrolled palm when prompted.");}else if(!enrolled)begin("enroll");else msg("Camera ready. Choose the virtual amount, then select Scan and pay.");refresh();requestAnimationFrame(t=>loop(t,id));
}catch(e){if(id===run){stop();msg("Could not start: "+e.message);$("cameraInfo").textContent="Camera unavailable. If this device has no requested front/rear camera, select Default camera and try again.";$("receipt").textContent="Camera could not start. No virtual credits deducted. "+e.message;refresh();}}}
$("start").onclick=()=>startCamera();
const yc=document.createElement("canvas");yc.width=yc.height=640;const yctx=yc.getContext("2d",{willReadFrequently:true});
function snapshot(w,h){if(frame.width!==w||frame.height!==h){frame.width=w;frame.height=h;}fctx.drawImage(video,0,0,w,h);}
async function landmarks(w,h,t){
 if($("engine").value==="mp"){const r=detector.detectForVideo(frame,t);handCount=r.landmarks.length;if(handCount!==1)return null;return r.landmarks[0].map(p=>[p.x*w,p.y*h]);}
 const sc=Math.min(640/w,640/h),dx=(640-w*sc)/2,dy=(640-h*sc)/2;
 yctx.fillStyle="#727272";yctx.fillRect(0,0,640,640);yctx.drawImage(frame,dx,dy,w*sc,h*sc);
 const rgba=yctx.getImageData(0,0,640,640).data,n=640*640,arr=new Float32Array(n*3);
 for(let i=0;i<n;i++){arr[i]=rgba[4*i]/255;arr[i+n]=rgba[4*i+1]/255;arr[i+2*n]=rgba[4*i+2]/255;}
 const r=await session.run({[session.inputNames[0]]:new ort.Tensor("float32",arr,[1,3,640,640])});
 const out=r[session.outputNames[0]],d=out.dims;
 if(d.length!==3||d[0]!==1||(d[1]!==68&&d[2]!==68))throw Error("Incompatible YOLO model: expected raw [1,68,N] or [1,N,68] output.");
 const channelsFirst=d[1]===68,N=channelsFirst?d[2]:d[1],at=(c,i)=>out.data[channelsFirst?c*N+i:i*68+c];
 let best=-1,score=.55;
 for(let i=0;i<N;i++){const s=at(4,i);if(s>score){best=i;score=s;}}
 handCount=best<0?0:1;if(best<0)return null;
 const pts=[];for(let k=0;k<21;k++){if(at(7+k*3,best)<.45){quality="Some YOLO keypoints are uncertain";return null;}pts.push([(at(5+3*k,best)-dx)/sc,(at(6+3*k,best)-dy)/sc]);}return pts;
}

// Approximate placement target, drawn in actual camera coordinates.
// The canvas and video are mirrored together by CSS; text stays outside the canvas.
function drawPalmPlacementGuide(w,h,pts,ready=false){
 const scale=Math.min(w*.72/230,h*.82/300),cx=w/2,cy=h/2;
 const flip=pts&&pts.length===21?(pts[4][0]<pts[0][0]?1:-1):1;
 ctx.save();ctx.translate(cx,cy);ctx.scale(scale*flip,scale);
 ctx.lineWidth=2;ctx.strokeStyle=ready?"#00d878":"#e2f0fc";ctx.fillStyle=ready?"rgba(0,216,120,.07)":"rgba(226,240,252,.045)";
 ctx.setLineDash([7,5]);ctx.beginPath();
 ctx.moveTo(-36,141);ctx.lineTo(-36,111);
 ctx.bezierCurveTo(-63,97,-77,62,-88,39);
 ctx.lineTo(-112,5);ctx.quadraticCurveTo(-123,-11,-110,-18);ctx.quadraticCurveTo(-99,-23,-89,-9);ctx.lineTo(-63,19);
 ctx.lineTo(-68,-86);ctx.quadraticCurveTo(-69,-103,-55,-105);ctx.quadraticCurveTo(-41,-106,-39,-89);ctx.lineTo(-35,-37);
 ctx.lineTo(-30,-133);ctx.quadraticCurveTo(-29,-149,-15,-149);ctx.quadraticCurveTo(0,-149,0,-133);ctx.lineTo(2,-38);
 ctx.lineTo(13,-119);ctx.quadraticCurveTo(16,-135,30,-132);ctx.quadraticCurveTo(44,-129,42,-112);ctx.lineTo(33,-27);
 ctx.lineTo(53,-82);ctx.quadraticCurveTo(58,-96,70,-92);ctx.quadraticCurveTo(84,-87,79,-72);ctx.lineTo(61,31);
 ctx.bezierCurveTo(61,66,54,94,35,112);ctx.lineTo(35,141);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.setLineDash([4,5]);ctx.strokeStyle=ready?"#00d878":"#7c9cff";ctx.beginPath();ctx.ellipse(-4,47,44,50,0,0,Math.PI*2);ctx.stroke();
 ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(-36,130);ctx.lineTo(35,130);ctx.stroke();ctx.restore();
}
// Track only short-term pose motion in memory. No extra enrolled or verified images.
function steadyPose(pts,now){
 if(!pts||pts.length!==21){resetPose();return false;}
 const anchors=[0,5,9,13,17].map(i=>pts[i].slice(0,2));
 const span=Math.hypot(pts[5][0]-pts[17][0],pts[5][1]-pts[17][1]);
 if(!Number.isFinite(span)||span<1){resetPose();return false;}
 if(!stablePose||anchors.some((p,i)=>Math.hypot(p[0]-stablePose[i][0],p[1]-stablePose[i][1])>span*.085)){
  stablePose=anchors;stableSince=now;poseReady=false;return false;
 }
 poseReady=now-stableSince>=450;return poseReady;
}
function placementMessage(pts,ready){
 let message,good=false;
 if(!stream)message="Start the camera, then place one open palm over the outline.";
 else if(handCount>1)message="Show only one hand.";
 else if(task?.type==="verify"&&!separated)message="Remove your hand completely. When prompted, place it back inside the outline.";
 else if(!pts)message="Show one open palm facing the camera. Keep all five fingertips and wrist in view.";
 else if(ready){message="Good capture quality. Hold your palm steady.";good=true;}
 else if(quality==="Hold palm steady briefly")message="Position detected. Hold still until the indicator turns green.";
 else if(quality.includes("inside view"))message="Move slightly farther away until all fingertips and wrist are visible.";
 else if(quality.includes("Move closer"))message="Move your hand slightly closer, keeping the whole hand visible.";
 else if(quality.includes("Center palm"))message="Shift the hand toward the center of the outline.";
 else if(quality.includes("Face palm"))message="Face your palm straight toward the camera, without tilting it.";
 else if(quality.includes("straighten"))message="Open and straighten your fingers.";
 else if(quality.includes("lighting")||quality.includes("blurred"))message=quality+". Use even light from the front.";
 else message=quality+". Follow the outline and hold steady.";
 return {message,good};
}
function updatePlacement(pts,ready){
 const p=placementMessage(pts,ready),el=$("placementText");if(el.textContent!==p.message)el.textContent=p.message;
 $("placementGuide").dataset.state=p.good?"ready":"waiting";
}
function draw(pts,w,h){if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}ctx.clearRect(0,0,w,h);drawPalmPlacementGuide(w,h,pts);if(!pts)return;ctx.strokeStyle="#00d878";ctx.lineWidth=2;for(const [a,b] of edges){ctx.beginPath();ctx.moveTo(...pts[a]);ctx.lineTo(...pts[b]);ctx.stroke();}ctx.fillStyle="#e2ffed";for(const p of pts){ctx.beginPath();ctx.arc(p[0],p[1],3,0,Math.PI*2);ctx.fill();}}

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(...a);
const SIDE=80, TEMPLATE_VERSION=8, CAPTURE_FRAMES=1, MIN_FRAMES=1, MIN_TEXTURE=.60, MAX_GEOMETRY=.19;
function textureFeatures(gray){
 const n=SIDE,stride=n+1,features=new Array(n*n).fill(0);
 // Integral images give the same local 7x7 normalization with less per-frame work.
 const sum=new Float64Array(stride*stride),sq=new Float64Array(stride*stride);
 for(let y=0;y<n;y++){let row=0,rowSq=0;for(let x=0;x<n;x++){const v=gray[y*n+x],k=(y+1)*stride+x+1;row+=v;rowSq+=v*v;sum[k]=sum[k-stride]+row;sq[k]=sq[k-stride]+rowSq;}}
 for(let y=3;y<n-3;y++)for(let x=3;x<n-3;x++){
  const a=(y-3)*stride+x-3,b=(y-3)*stride+x+4,c=(y+4)*stride+x-3,d=(y+4)*stride+x+4;
  const mu=(sum[d]-sum[b]-sum[c]+sum[a])/49,sd=Math.sqrt(Math.max(0,(sq[d]-sq[b]-sq[c]+sq[a])/49-mu*mu));
  features[y*n+x]=Math.round(Math.max(-3,Math.min(3,(gray[y*n+x]-mu)/Math.max(6,sd)))*32);
 }return features;
}
function descriptor(p,w,h){
 const fail=t=>{quality=t;return null;};
 if(p.length!==21||p.some(q=>!q.every(Number.isFinite)||q[0]<0||q[0]>w||q[1]<0||q[1]>h))return fail("Keep all fingertips and wrist inside view");
 const wrist=p[0],mcpMid=p[5].map((v,i)=>(v+p[17][i])/2),across=sub(p[5],p[17]),up=sub(mcpMid,wrist);
 const width=len(across),height=len(up);
 if(width<Math.max(48,Math.min(w,h)*.10)||height<Math.max(48,Math.min(w,h)*.10))return fail("Move closer: palm lines must be visible");
 const det=across[0]*up[1]-across[1]*up[0];
 if(Math.abs(det)/(width*height)<.75||width/height<.4||width/height>1.5)return fail("Face palm directly toward camera");
 const axis=up.map(v=>v/height);
 for(const k of [8,12,16,20])if(dot(sub(p[k],wrist),axis)<height*1.03)return fail("Open and straighten fingers");
 const center=wrist.map((v,i)=>v+up[i]*.54);
 const u=across.map(v=>v*.76),v=up.map(v=>v*.76);
 for(const x of [-.5,.5])for(const y of [-.5,.5]){
  const cx=center[0]+x*u[0]+y*v[0],cy=center[1]+x*u[1]+y*v[1];
  if(cx<1||cx>w-1||cy<1||cy>h-1)return fail("Center palm in camera");
 }
 // The frame was frozen before landmark inference. Never draw the live video again here.
 const D=u[0]*v[1]-u[1]*v[0],a=SIDE*v[1]/D,c=-SIDE*v[0]/D,b=-SIDE*u[1]/D,d=SIDE*u[0]/D;
 pc.setTransform(a,b,c,d,SIDE/2-a*center[0]-c*center[1],SIDE/2-b*center[0]-d*center[1]);pc.drawImage(frame,0,0);pc.resetTransform();
 const rgba=pc.getImageData(0,0,SIDE,SIDE).data,gray=[];
 for(let i=0;i<rgba.length;i+=4)gray.push(.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2]);
 const mean=gray.reduce((x,y)=>x+y,0)/gray.length;
 if(mean<35||mean>225)return fail("Improve lighting; avoid glare");
 let energy=0,count=0;for(let y=4;y<SIDE-4;y++)for(let x=4;x<SIDE-4;x++){const i=y*SIDE+x;energy+=(gray[i-1]+gray[i+1]+gray[i-SIDE]+gray[i+SIDE]-4*gray[i])**2;count++;}
 if(energy/count<12)return fail("Palm lines are blurred: hold steady and move closer");
 const texture=textureFeatures(gray);
 drawSurface(texture,center,u,v);
 // Use relative skeletal segment lengths rather than raw fingertip positions.
 const bones=[[0,5],[0,9],[0,13],[0,17],[5,9],[9,13],[13,17],[5,6],[6,7],[7,8],[9,10],[10,11],[11,12],[13,14],[14,15],[15,16],[17,18],[18,19],[19,20]];
 const scale=Math.sqrt(width*height),geometry=bones.map(([i,j])=>len(sub(p[i],p[j]))/scale);
 quality="Ready — clear palm lines";return {version:TEMPLATE_VERSION,texture,geometry,orientation:Math.sign(det),time:performance.now(),seq:++frameSequence};
}
function alignedSimilarity(a,b){
 let best=-1;const n=SIDE;
 // Small shifts compensate for imperfect landmark alignment without accepting a geometry-only match.
 for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
  let dot=0,aa=0,bb=0;
  for(let y=12;y<n-12;y+=2)for(let x=12;x<n-12;x+=2){const u=a[y*n+x],v=b[(y+dy)*n+x+dx];dot+=u*v;aa+=u*u;bb+=v*v;}
  if(aa>1000&&bb>1000)best=Math.max(best,dot/Math.sqrt(aa*bb));
 }
 return best;
}
function refinedSimilarity(a,b,initial){
 let best=initial;const n=SIDE,mid=(n-1)/2;
 for(const scale of [.94,1,1.06])for(const angle of [-.065,0,.065]){
  if(scale===1&&angle===0)continue;
  const co=Math.cos(angle)*scale,si=Math.sin(angle)*scale;
  for(let dy=-6;dy<=6;dy+=2)for(let dx=-6;dx<=6;dx+=2){
   let ab=0,aa=0,bb=0;
   for(let y=14;y<n-14;y+=2)for(let x=14;x<n-14;x+=2){
    const bx=mid+co*(x-mid)-si*(y-mid)+dx,by=mid+si*(x-mid)+co*(y-mid)+dy,ix=Math.floor(bx),iy=Math.floor(by),fx=bx-ix,fy=by-iy,k=iy*n+ix;
    const v=(1-fy)*((1-fx)*b[k]+fx*b[k+1])+fy*((1-fx)*b[k+n]+fx*b[k+n+1]),u=a[y*n+x];
    ab+=u*v;aa+=u*u;bb+=v*v;
   }
   if(aa>1000&&bb>1000)best=Math.max(best,ab/Math.sqrt(aa*bb));
  }
 }
 return best;
}
// Compare crease patterns at two spatial scales. Smoothing suppresses sensor noise
// while keeping the signed palm-line pattern; no geometry-only acceptance.
function smoothTexture(a,radius){
 const n=SIDE,out=new Float64Array(n*n),tmp=new Float64Array(n*n),div=2*radius+1;
 for(let y=0;y<n;y++)for(let x=radius;x<n-radius;x++){let v=0;for(let k=-radius;k<=radius;k++)v+=a[y*n+x+k];tmp[y*n+x]=v/div;}
 for(let y=radius;y<n-radius;y++)for(let x=radius;x<n-radius;x++){let v=0;for(let k=-radius;k<=radius;k++)v+=tmp[(y+k)*n+x];out[y*n+x]=v/div;}
 return out;
}
function multiScaleSimilarity(a,b){
 const n=SIDE,mid=(n-1)/2,aa=[smoothTexture(a,1),smoothTexture(a,2)],bb=[smoothTexture(b,1),smoothTexture(b,2)];
 let best={fine:-1,coarse:-1,raw:-1,score:-1};
 // All three measurements must agree at the SAME alignment.
 for(const scale of [.92,1,1.08])for(const angle of [-.08,0,.08]){
  const co=Math.cos(angle)*scale,si=Math.sin(angle)*scale;
  for(let dy=-6;dy<=6;dy+=2)for(let dx=-6;dx<=6;dx+=2){
   const xy=[0,0,0],xx=[0,0,0],yy=[0,0,0],xs=[0,0,0],ys=[0,0,0];let count=0;
   for(let y=15;y<n-15;y+=2)for(let x=15;x<n-15;x+=2){
    const bx=mid+co*(x-mid)-si*(y-mid)+dx,by=mid+si*(x-mid)+co*(y-mid)+dy,ix=Math.floor(bx),iy=Math.floor(by),fx=bx-ix,fy=by-iy,k=iy*n+ix,p=y*n+x;
    const interp=v=>(1-fy)*((1-fx)*v[k]+fx*v[k+1])+fy*((1-fx)*v[k+n]+fx*v[k+n+1]);
    const u=[aa[0][p],aa[1][p],a[p]],v=[interp(bb[0]),interp(bb[1]),interp(b)];
    for(let z=0;z<3;z++){xy[z]+=u[z]*v[z];xx[z]+=u[z]*u[z];yy[z]+=v[z]*v[z];xs[z]+=u[z];ys[z]+=v[z];}count++;
   }
   const corr=xy.map((v,z)=>{const va=xx[z]-xs[z]*xs[z]/count,vb=yy[z]-ys[z]*ys[z]/count;return va>count*4&&vb>count*4?(v-xs[z]*ys[z]/count)/Math.sqrt(va*vb):-1;});
   const score=Math.min(corr[0]-.73,corr[1]-.80,corr[2]-.42);
   if(score>best.score)best={fine:corr[0],coarse:corr[1],raw:corr[2],score};
  }
 }
 return best;
}

// Browser-native corner detection and binary patch descriptors (not OpenCV ORB).
// All features are computed from actual image texture; no synthetic grid points.
const featureCache=new WeakMap();
const BRIEF_PAIRS=(()=>{let state=981723;const next=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state%13)-6;};return Array.from({length:128},()=>[next(),next(),next(),next()]);})();
function surfaceFeatures(texture){
 if(!Array.isArray(texture)||texture.length!==SIDE*SIDE)return [];
 if(featureCache.has(texture))return featureCache.get(texture);
 const n=SIDE,im=smoothTexture(texture,1),scores=new Float64Array(n*n),candidates=[];
 for(let y=9;y<n-9;y++)for(let x=9;x<n-9;x++){
  let xx=0,yy=0,xy=0;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const k=(y+dy)*n+x+dx,gx=im[k+1]-im[k-1],gy=im[k+n]-im[k-n];xx+=gx*gx;yy+=gy*gy;xy+=gx*gy;
  }
  scores[y*n+x]=(xx+yy-Math.hypot(xx-yy,2*xy))/2;
 }
 for(let y=10;y<n-10;y++)for(let x=10;x<n-10;x++){
  const k=y*n+x,s=scores[k];if(s<45)continue;let peak=true;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(scores[k+dy*n+dx]>s)peak=false;
  if(peak)candidates.push({x,y,s});
 }
 candidates.sort((a,b)=>b.s-a.s);
 const chosen=[];
 for(const p of candidates){
  if(chosen.some(q=>(p.x-q.x)**2+(p.y-q.y)**2<16))continue;
  const bits=new Uint32Array(4);
  BRIEF_PAIRS.forEach(([ax,ay,bx,by],i)=>{if(im[(p.y+ay)*n+p.x+ax]<im[(p.y+by)*n+p.x+bx])bits[i>>>5]|=1<<(i&31);});
  chosen.push({x:p.x,y:p.y,bits});if(chosen.length>=128)break;
 }
 featureCache.set(texture,chosen);return chosen;
}
function hamming(a,b){let d=0;for(let k=0;k<a.length;k++){let v=(a[k]^b[k])>>>0;while(v){v=(v&(v-1))>>>0;d++;}}return d;}
function featureAlignment(a,b){
 const A=surfaceFeatures(a),B=surfaceFeatures(b),empty={a:A.length,b:B.length,matches:0,inliers:0,transform:null};
 if(A.length<6||B.length<6)return empty;
 function nearest(from,to){
  return from.map(p=>{let best=Infinity,second=Infinity,index=-1;
   for(let i=0;i<to.length;i++){const q=to[i];if(Math.hypot(p.x-q.x,p.y-q.y)>18)continue;const d=hamming(p.bits,q.bits);
    if(d<best){second=best;best=d;index=i;}else if(d<second)second=d;}
   return index>=0&&best<=38&&Number.isFinite(second)&&best<.8*second?index:-1;
  });
 }
 const forward=nearest(A,B),reverse=nearest(B,A),pairs=[];
 forward.forEach((j,i)=>{if(j>=0&&reverse[j]===i)pairs.push([A[i],B[j]]);});
 const out={...empty,matches:pairs.length};if(pairs.length<6)return out;
 let best=[],transform=null;
 for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
  const [p,q]=pairs[i],[r,s]=pairs[j],ax=r.x-p.x,ay=r.y-p.y,bx=s.x-q.x,by=s.y-q.y,den=ax*ax+ay*ay;
  if(den<100)continue;const c=(ax*bx+ay*by)/den,d=(ax*by-ay*bx)/den,scale=Math.hypot(c,d),angle=Math.atan2(d,c);
  if(scale<.88||scale>1.12||Math.abs(angle)>.14)continue;
  const tx=q.x-c*p.x+d*p.y,ty=q.y-d*p.x-c*p.y,mid=(SIDE-1)/2;
  if(Math.hypot(c*mid-d*mid+tx-mid,d*mid+c*mid+ty-mid)>12)continue;
  const inside=pairs.filter(([u,v])=>Math.hypot(c*u.x-d*u.y+tx-v.x,d*u.x+c*u.y+ty-v.y)<=2.5);
  if(inside.length>best.length){best=inside;transform={c,d,tx,ty};}
 }
 const spread=best.length?Math.max(...best.map(([p])=>p.x))-Math.min(...best.map(([p])=>p.x)):0;
 const spreadY=best.length?Math.max(...best.map(([p])=>p.y))-Math.min(...best.map(([p])=>p.y)):0;
 return {...out,inliers:best.length,transform:best.length>=6&&best.length>=.6*pairs.length&&spread>=12&&spreadY>=12?transform:null};
}
function featureAlignedCorrelation(a,b,t){
 if(!t)return -1;let ab=0,aa=0,bb=0,count=0;const n=SIDE;
 for(let y=16;y<n-16;y+=2)for(let x=16;x<n-16;x+=2){
  const bx=t.c*x-t.d*y+t.tx,by=t.d*x+t.c*y+t.ty,ix=Math.floor(bx),iy=Math.floor(by);
  if(ix<4||iy<4||ix>=n-5||iy>=n-5)continue;
  const fx=bx-ix,fy=by-iy,k=iy*n+ix,v=(1-fy)*((1-fx)*b[k]+fx*b[k+1])+fy*((1-fx)*b[k+n]+fx*b[k+n+1]),u=a[y*n+x];
  ab+=u*v;aa+=u*u;bb+=v*v;count++;
 }
 return count>=400&&aa>1000&&bb>1000?ab/Math.sqrt(aa*bb):-1;
}
function drawSurface(texture,center,u,v){
 const points=surfaceFeatures(texture);ctx.fillStyle="#7c9cff";
 for(const p of points){const x=(p.x+.5)/SIDE-.5,y=(p.y+.5)/SIDE-.5;ctx.beginPath();ctx.arc(center[0]+x*u[0]+y*v[0],center[1]+x*u[1]+y*v[1],1.8,0,2*Math.PI);ctx.fill();}
 $("surfaceStatus").textContent="21 anatomical landmarks + "+points.length+" detected palm texture points (maximum 128).";
}

// Bounded affine registration compensates for modest unequal horizontal/vertical
// stretching. Keep the existing texture and geometry acceptance thresholds.
function affineSimilarity(a,b,initial){
 const n=SIDE,mid=(n-1)/2;let best=initial,transform=null;
 // First search a coarse grid, then refine the best alignment at full sampling.
 function score(t,step){
  let ab=0,aa=0,bb=0,count=0;
  for(let y=16;y<n-16;y+=step)for(let x=16;x<n-16;x+=step){
   const bx=mid+t.sx*(x-mid)+t.sh*(y-mid)+t.dx,by=mid+t.sy*(y-mid)+t.sv*(x-mid)+t.dy;
   const ix=Math.floor(bx),iy=Math.floor(by);
   if(ix<4||iy<4||ix>=n-5||iy>=n-5)return -1;
   const fx=bx-ix,fy=by-iy,k=iy*n+ix,v=(1-fy)*((1-fx)*b[k]+fx*b[k+1])+fy*((1-fx)*b[k+n]+fx*b[k+n+1]),u=a[y*n+x];
   ab+=u*v;aa+=u*u;bb+=v*v;count++;
  }
  return aa>count*4&&bb>count*4?ab/Math.sqrt(aa*bb):-1;
 }
 const ranked=[];
 for(const sx of [.86,1,1.14])for(const sy of [.86,1,1.14])
 for(const sh of [-.10,0,.10])for(const sv of [-.10,0,.10])
 for(let dx=-8;dx<=8;dx+=4)for(let dy=-8;dy<=8;dy+=4){
  const t={sx,sy,sh,sv,dx,dy};ranked.push({t,r:score(t,4)});
 }
 ranked.sort((a,b)=>b.r-a.r);
 for(const {t} of ranked.slice(0,8)){
  for(const dsx of [-.05,0,.05])for(const dsy of [-.05,0,.05])
  for(const dx of [-2,0,2])for(const dy of [-2,0,2]){
   const q={...t,sx:t.sx+dsx,sy:t.sy+dsy,dx:t.dx+dx,dy:t.dy+dy};
   const r=score(q,2);if(r>best){best=r;transform=q;}
  }
 }
 // Require consistent texture across separate portions of the patch as well.
 if(!transform)return {score:initial,confirmed:false};
 const t=transform;let good=0;
 for(const [x0,y0] of [[16,16],[40,16],[16,40],[40,40]]){
  let ab=0,aa=0,bb=0;
  for(let y=y0;y<y0+24;y+=2)for(let x=x0;x<x0+24;x+=2){
   const bx=mid+t.sx*(x-mid)+t.sh*(y-mid)+t.dx,by=mid+t.sy*(y-mid)+t.sv*(x-mid)+t.dy,ix=Math.floor(bx),iy=Math.floor(by),fx=bx-ix,fy=by-iy,k=iy*n+ix;
   const v=(1-fy)*((1-fx)*b[k]+fx*b[k+1])+fy*((1-fx)*b[k+n]+fx*b[k+n+1]),u=a[y*n+x];ab+=u*v;aa+=u*u;bb+=v*v;
  }
  if(aa>576&&bb>576&&ab/Math.sqrt(aa*bb)>=.50)good++;
 }
 return {score:best,confirmed:good>=3,regions:good};
}
function compare(a,b){
 if(a?.version!==TEMPLATE_VERSION||b?.version!==TEMPLATE_VERSION)return {ok:false,reason:"Old palm template — re-enroll once",tex:0,geo:Infinity};
 if(a.orientation!==b.orientation)return {ok:false,reason:"Different hand orientation",tex:0,geo:Infinity};
 if(a.texture.length!==SIDE*SIDE||b.texture.length!==SIDE*SIDE||a.geometry.length!==b.geometry.length)return {ok:false,reason:"Invalid sample",tex:0,geo:Infinity};
 const geo=Math.sqrt(a.geometry.reduce((sum,v,i)=>sum+Math.log(Math.max(.001,v)/Math.max(.001,b.geometry[i]))**2,0)/a.geometry.length);
 let tex=alignedSimilarity(a.texture,b.texture);
 if(Number.isFinite(geo)&&geo<=MAX_GEOMETRY&&tex<MIN_TEXTURE)tex=refinedSimilarity(a.texture,b.texture,tex);
 // Experimental thresholds: require BOTH independent checks; not calibrated for identity assurance.
 const geometryOK=Number.isFinite(geo)&&geo<=MAX_GEOMETRY;
 const features=geometryOK?featureAlignment(a.texture,b.texture):null;
 const assisted=features?.transform?featureAlignedCorrelation(a.texture,b.texture,features.transform):-1;
 const standard=geometryOK&&Number.isFinite(tex)&&Math.max(tex,assisted)>=MIN_TEXTURE;
 const multi=geometryOK&&!standard?multiScaleSimilarity(a.texture,b.texture):null;
 const robust=!!multi&&multi.score>=0;
 const affine=geometryOK&&!standard&&!robust?affineSimilarity(a.texture,b.texture,Math.max(tex,assisted)):null;
 const affineOK=!!affine&&affine.confirmed&&affine.score>=MIN_TEXTURE;
 const ok=standard||robust||affineOK;
 return {tex,geo,ok,multi,features,assisted,affine,reason:standard?(assisted>=MIN_TEXTURE&&tex<MIN_TEXTURE?"Feature-aligned texture and geometry passed":"Standard texture and geometry passed"):robust?"Multiscale crease and geometry passed":affineOK?"Affine texture and geometry passed":!geometryOK?"Hand geometry differs":"Palm-line texture differs"};
}
function checkSavedTemplate(){
 const sample=enrolled?.[0];
 if(!sample)return "No saved template available.";
 if(sample.version!==TEMPLATE_VERSION||!Array.isArray(sample.texture)||sample.texture.length!==SIDE*SIDE||!sample.texture.every(Number.isFinite)||!Array.isArray(sample.geometry)||sample.geometry.length===0||!sample.geometry.every(v=>Number.isFinite(v)&&v>0)||![-1,1].includes(sample.orientation))return "Saved template is incomplete or incompatible. No payment attempted.";
 const result=compare(sample,sample);
 return result.ok?"Stored template self-check passed. The sample can be read and compared. This does not establish live recognition accuracy.":"Stored template self-check failed. The sample cannot reliably be compared. No payment attempted.";
}
function liveResult(state,title,detail){
 $("prototypeReceipt").hidden=true;$("paymentSuccessIcon").hidden=true;
 $("resultKicker").textContent=(state==="demo"||state==="prototype-paid")?"PROTOTYPE PAYMENT RESULT":"VERIFICATION RESULT";$("liveResult").dataset.state=state;$("liveResultTitle").textContent=title;$("liveResultText").textContent=detail;
}
function resetLiveResult(){liveResult("waiting","Waiting for live scan","Recognition feedback appears automatically after a camera scan. No manual scores needed.");$("templateReport").textContent="Saved template check runs automatically before verification.";}
function checkBeforeVerify(){
 const report=checkSavedTemplate();$("templateReport").textContent=report;
 if(!report.startsWith("Stored template self-check passed")){liveResult("reject","Saved template cannot be verified","The stored sample failed its local check. No virtual payment was made.");$("receipt").textContent="Saved template check failed. Balance unchanged.";return false;}
 return true;
}
function showScanResult(result){
 const r=result.scores[0];
 if(result.ok){liveResult("match","Match accepted — virtual payment authorized","The captured frame passed the experimental template comparison. Saving the virtual transaction.");return;}
 const why=r?.reason==="Hand geometry differs"?"The captured hand geometry differs from the saved sample.":r?.reason==="Different hand orientation"?"Hand orientation differs from the saved sample.":r?.reason==="Palm-line texture differs"?"The palm texture did not match the saved template closely enough.":"The captured sample could not be matched to the saved template.";
 liveResult("reject","Match rejected — virtual payment blocked",why+" No credits deducted.");
}

function representative(samples){
 if(samples.length!==CAPTURE_FRAMES)return null;
 const sample=samples[0];
 return sample&&compare(sample,sample).ok?sample:null;
}
function verifyFrames(samples,template){
 const scores=samples.map(s=>compare(s,template)),passes=scores.filter(r=>r.ok).length;
 return {ok:samples.length===CAPTURE_FRAMES&&samples.every(s=>s.orientation===template.orientation)&&passes===CAPTURE_FRAMES,passes,scores};
}
async function collect(){if(!task||starting||(task.type==="verify"&&!separated))return;const now=performance.now();if(!latest){if(handCount>1||(handCount===0&&task.samples.length&&now-task.last>1000)){task.samples=[];scanCount=0;}msg("Captured "+task.samples.length+"/"+(task.target||MIN_FRAMES)+" usable frames. "+$("tracking").textContent);return;}if(task.samples.length&&latest.orientation!==task.samples[0].orientation){task.samples=[];scanCount=0;}if(now-task.last<180||latest.seq<=task.lastSeq)return;task.last=now;task.lastSeq=latest.seq;task.samples.push(latest);scanCount=task.samples.length;msg((task.type==="enroll"?"Enrolling":"Verifying")+"… "+task.samples.length+"/"+(task.target||MIN_FRAMES)+" usable frames — hold steady");
if(task.samples.length<MIN_FRAMES)return;
 const precheck=task.type==="enroll"?{chosen:representative(task.samples)}:verifyFrames(task.samples,enrolled[0]);
 const t=task;task=null;
if(t.type==="enroll"){const chosen=precheck.chosen;if(!chosen){scanPhase="Enrollment capture inconsistent";storageMessage="No template saved. Hold one palm steady and retry enrollment.";msg(storageMessage);scanCount=0;refresh();return;}enrolled=[chosen];enrolledEngine=$("engine").value;requireSeparateScan();authBusy=true;scanPhase="Saving encrypted palm sample";storageMessage="Writing sample to local browser storage…";refresh();try{await saveAccount();scanPhase="Enrollment saved — verify separately";storageMessage="Saved successfully. Your sample will load on your next login.";stop();msg("Palm saved. Select Continue for the next step.");}catch(e){enrolled=null;enrolledEngine=null;scanPhase="Save failed";storageMessage="Save failed: "+e.message;msg("Could not save sample: "+e.message);}finally{authBusy=false;}}
 else{const result=precheck;if(t.demo){liveResult("demo","Scan completed — saving virtual payment","Virtual credits only · Identity not verified.");}else showScanResult(result);const metric=r=>r.reason+" [texture "+Math.max(0,r.tex).toFixed(2)+", geometry "+(Number.isFinite(r.geo)?r.geo.toFixed(2):"—")+(r.features?", surface points "+r.features.a+"/"+r.features.b+", consistent matches "+r.features.inliers+", aligned texture "+Math.max(0,r.assisted).toFixed(2):"")+(r.affine?", affine texture "+Math.max(0,r.affine.score).toFixed(2)+", consistent regions "+(r.affine.regions??0)+"/4":"")+(r.multi?", fine "+r.multi.fine.toFixed(2)+", coarse "+r.multi.coarse.toFixed(2)+", raw "+r.multi.raw.toFixed(2):"")+"]";$("matchDetails").textContent=(result.ok?"Match accepted":"Match rejected")+" • "+result.passes+"/"+t.samples.length+" frames matched • "+result.scores.map(metric).join(", ")+" (experimental scores, not accuracy percentages)";requireSeparateScan();if(result.ok||t.demo){await completePayment(t.amount,!!t.demo,result.ok);}else{scanPhase="Match rejected — payment blocked";msg("No virtual credits deducted. Use the original palm, similar lighting and a steady open hand, then retry.");$("receipt").textContent="Payment blocked. "+result.passes+"/"+t.samples.length+" frames matched. Balance unchanged.";}}refresh();}
function begin(type){if(type==="verify"&&enrolled&&enrolled[0]?.version!==TEMPLATE_VERSION){msg("Your saved sample uses the old matcher. Delete enrolled palm and capture one new sample.");scanPhase="New enrollment required";refresh();return;}if(!username||!stream||authBusy||task||(type==="enroll"&&enrolled)||(type==="verify"&&!enrolled))return;const amount=type==="verify"?readAmount():null;if(type==="verify"&&amount===null){$("receipt").textContent="Enter a valid virtual amount first.";refresh();return;}$("matchDetails").textContent="";scanCount=0;resetPose();scanPhase=type==="enroll"?"Capturing enrollment":"Capturing payment verification";task={type,amount,demo:type==="verify"&&chosenDemo(),samples:[],target:MIN_FRAMES,last:0,lastSeq:frameSequence,start:performance.now()};if(type==="verify")$("receipt").textContent="Scanning to authorize "+money(amount)+" in virtual credits…";msg("Capturing one clear live frame. Hold one open palm in good light.");refresh();}
$("enroll").onclick=()=>begin("enroll");$("verify").onclick=async()=>{
 if(!target&&/^(?:[+0-9 ()-]{7,}|pp-?\d+)$/i.test($("recipient").value.trim())){
 $("lookup").value=$("recipient").value.trim();$("recipient").value="";showContacts();
 }
 if($("lookup").value.trim()&&!target){$("findState").textContent="Select a demo recipient or clear your search first.";go("directory");return;}
 if(!username||!enrolled||authBusy||starting||task)return;const amount=readAmount();if(amount===null){$("receipt").textContent="Enter a valid virtual amount first.";refresh();return;}if(enrolled[0]?.version!==TEMPLATE_VERSION){scanPhase="New enrollment required";$("receipt").textContent="Your saved template is incompatible. Re-enroll once.";refresh();return;}if(!checkBeforeVerify()){$("receipt").textContent="Check your saved palm in the scanner settings before retrying.";return;}liveResult(chosenDemo()?"demo":"scan",chosenDemo()?"Prototype payment scan in progress":"Live verification in progress","Waiting for one fresh, quality-checked camera frame.");if(stream){begin("verify");if(!separated)msg("Remove your hand completely; the scan will continue automatically.");return;}$("matchDetails").textContent="";scanCount=0;requireSeparateScan();task={type:"verify",amount,demo:chosenDemo(),samples:[],target:MIN_FRAMES,last:0,lastSeq:frameSequence,start:performance.now()};$("receipt").textContent="Starting camera for "+money(amount)+" in virtual credits…";refresh();await startCamera();};$("cancelScan").onclick=()=>{if(!task)return;if(task.type==="verify"){$("receipt").textContent="Scan canceled. Balance unchanged.";liveResult("waiting","Scan canceled","No virtual amount deducted.");requireSeparateScan();}task=null;scanCount=0;scanPhase="Scan canceled";msg("Scan canceled. Click enrollment or verification to retry.");refresh();};
async function loop(t,id){if(id!==run||!stream)return;if(!busy&&t-last>100&&video.readyState>=2&&video.currentTime!==lastVideoTime){last=t;lastVideoTime=video.currentTime;busy=true;try{const w=video.videoWidth,h=video.videoHeight;quality="Waiting for reliable hand landmarks";snapshot(w,h);const pts=await landmarks(w,h,t);if(id!==run)return;draw(pts,w,h);const steady=steadyPose(pts,performance.now());latest=pts?descriptor(pts,w,h):null;if(latest&&!steady){latest=null;quality="Hold palm steady briefly";}if(!latest)$("surfaceStatus").textContent="Palm texture points waiting for a clear image.";if(!pts)quality=handCount>1?"Only one hand should be visible":handCount===0?"No hand detected — show one open palm":quality;if(enrolled&&!separated&&(!task||task.type==="verify")){if(handCount===0){if(absentSince===null)absentSince=performance.now();if(performance.now()-absentSince>=750){separated=true;if(task?.type==="verify"){task.lastSeq=frameSequence;task.last=performance.now();resetPose();msg("Now show your enrolled palm. Scanning automatically.");}else msg("Separate scan ready. Enter the amount and select Scan and pay.");}}else absentSince=null;}$("tracking").textContent=latest?"21/21 landmarks • palm quality ready":pts?"21/21 landmarks • "+quality:handCount>1?"Only one hand should be visible":handCount===1?quality:"No hand detected — show one open palm.";updatePlacement(pts,!!latest);checkCaptureTimeout();await collect();refresh();}catch(e){if(id===run){stop();msg("Tracking error: "+e.message);}}finally{busy=false;}}
if(id===run&&stream)requestAnimationFrame(v=>loop(v,id));}
async function completePayment(n,demo,matched){
 if((!demo&&!matched)||authBusy||!username||!enrolled||!Number.isSafeInteger(n)||n<100||n>balance){scanPhase="Payment blocked";$("receipt").textContent="Invalid virtual amount. Balance unchanged.";return;}
 authBusy=true;const prevBalance=balance,prevTx=tx,prevHistory=historyRecords.slice();balance-=n;tx++;historyRecords.unshift({id:"DEMO-"+tx,toId:target?.id,name:target?.name||$("recipient").value.trim(),category:$("category").value,date:Date.now(),n,demo,matched});scanPhase=demo?"Prototype payment — saving":"Match accepted — saving payment";$("receipt").textContent="Saving one virtual payment…";refresh();
 try{await saveAccount();drawHistory();receiptScreen();scanPhase=demo?"Payment successful":"Payment successful";if(demo){liveResult("prototype-paid","Payment Successful","Scan Verified — Prototype");$("prototypePaidAmount").textContent=money(n);$("prototypeBalance").textContent=money(balance);$("prototypeReceipt").hidden=false;$("paymentSuccessIcon").hidden=false;}else liveResult("match","Match accepted — virtual payment completed","The requested virtual amount was deducted once.");$("receipt").textContent=(demo?"Virtual payment: ":"")+money(n)+($("recipient").value.trim()?" to "+$("recipient").value.trim():"")+" deducted automatically. Virtual balance: "+money(balance)+". Start a new scan for another payment.";msg(demo?"Prototype payment completed. Virtual credits only · No identity verification claimed.":"Experimental match accepted. Virtual payment completed.");}
 catch(e){balance=prevBalance;tx=prevTx;historyRecords=prevHistory;drawHistory();scanPhase="Payment not confirmed";liveResult("reject","Payment not confirmed","The virtual transaction could not be saved. Balance restored on screen.");$("receipt").textContent="Payment could not be confirmed. Balance restored on screen; sign in again to check saved state.";msg("Could not save the transaction.");}
 finally{authBusy=false;refresh();}
}
$("amount").addEventListener("input",()=>{$("amountError").textContent="";refresh()});
function checkCaptureTimeout(){if(!task||starting||performance.now()-task.start<=35000)return;const count=task.samples.length,target=task.target||MIN_FRAMES;if(task.type==="verify"){requireSeparateScan();$("receipt").textContent="Incomplete scan — no payment. Balance unchanged.";liveResult("waiting","Incomplete camera scan",quality+". No virtual amount deducted.");}task=null;scanPhase="Incomplete scan — retry";msg("Only "+count+"/"+target+" usable frames captured. "+quality+". Retry with steady lighting and keep the palm in view.");}
// Screens share the existing scanner and wallet so navigation never copies the account state.
let screen="login",resume="home";
const steps=["directory","amount","review","scan","done"];
const titles={directory:"Choose a recipient",amount:"Enter amount",review:"Review payment",scan:"Scan your palm",done:"Virtual payment complete",setup:"Palm enrollment",profile:"Profile",activity:"History",insights:"Insights"};
$("reviewPage").append($("verify"));
$("cameraStage").before($("scanSummary"));
$("placementGuide").after($("receipt"),$("message"));
$("cameraStage").before($("continueSetup"));
$("directory").append($("labelOnly"));
$("home").prepend($("journey"));
function displayScreen(next){
 if(screen!==next&&(stream||starting||task))stop();
 screen=next;
 document.body.dataset.screen=next;
 const index=steps.indexOf(next);
 $("journey").hidden=["home","login"].includes(next);
 $("screenTitle").textContent=titles[next]||"";
 $("stepText").textContent=index<0?"":'Step '+(index+1)+' of 5';
 $("routeProgress").hidden=index<0;
 $("routeProgress").value=index+1;
 $("previous").hidden=next==="done";
 $("reviewPage").hidden=next!=="review";
 $("donePage").hidden=next!=="done";
 $("scanSummary").hidden=next!=="scan";
 $("receipt").hidden=next!=="scan";
 $("dock").hidden=!["home","profile","activity","insights"].includes(next);
 if(next==="setup")resetLiveResult();
 if(next==="amount")$("amountError").textContent="";
 if(next==="done")$("paidToast").hidden=true;
 syncFlow();
 window.scrollTo(0,0);
 if(!$("journey").hidden)$("screenTitle").focus({preventScroll:true});
}
function syncFlow(){
 $("continueSetup").hidden=screen!=="setup"||!enrolled||authBusy;
 $("continueSetup").textContent=resume==="amount"?"Continue to amount":"Continue to Home";
 $("previous").disabled=$("leave").disabled=$("continueSetup").disabled=authBusy;
 $("finishPay").disabled=$("seeHistory").disabled=authBusy;
 $("retryReview").hidden=screen!=="scan"||!!task||authBusy||starting;
}
function route(next){
 if(authBusy||!username)return;
 if(next==="amount"&&!enrolled){resume="amount";next="setup"}
 if(next==="home"){
  resume="home";selectPerson(null);$("amount").value="";$("category").value="Personal";refresh();
 }
 displayScreen(next);
}
function go(id){
 if(id==="cameraStage"&&screen==="scan")return;
 if(id==="cameraStage"){resume="home";route("setup");return}
 route(({recipient:"amount",start:"amount",accountPanel:"profile"})[id]||id);
}
for(const link of $("dock").querySelectorAll("a")){
 link.onclick=e=>{e.preventDefault();go(link.hash.slice(1))};
}
document.querySelector(".brand").onclick=e=>{if(username){e.preventDefault();route("home")}};
$("leave").onclick=$("finishPay").onclick=()=>route("home");
$("seeHistory").onclick=()=>{route("home");route("activity")};
$("previous").onclick=()=>route(({review:"amount",amount:"directory",scan:"review",setup:resume==="amount"?"directory":"home"})[screen]||"home");
$("continueSetup").onclick=()=>route(resume);
$("retryReview").onclick=()=>route("review");
$("labelOnly").onclick=()=>{selectPerson(null);route("amount")};
$("nextAmount").onclick=()=>{
 const n=readAmount();
 if(n===null){$("amountError").textContent="Enter at least ₹1, within your balance, with up to two decimal places.";$("amount").focus();return}
 if(!target&&/^(?:[+0-9 ()-]{7,}|pp-?\d+)$/i.test($("recipient").value.trim())){
  $("lookup").value=$("recipient").value.trim();$("recipient").value="";showContacts();route("directory");return;
 }
 const to=target?target.name+" · "+target.id:($("recipient").value.trim()||"Personal spending")+" (label only)";
 $("reviewSum").textContent=money(n);
 $("reviewWho").textContent=to;
 $("reviewType").textContent=$("category").value;
 $("reviewMode").textContent=chosenDemo()?"Simulated verification":"Experimental palm match";
 $("reviewLeft").textContent=masked?"Hidden":money(balance-n);
 $("reviewHint").textContent="Scan & Pay opens the camera. "+(chosenDemo()?"A completed scan deducts virtual credits without verifying identity.":"Only an accepted match deducts virtual credits.");
 $("scanSummary").textContent=money(n)+" · "+to+" · "+$("reviewMode").textContent;
 refresh();route("review");
};
const payFromReview=$("verify").onclick;
$("verify").onclick=async()=>{
 if(screen!=="review"||authBusy||task||starting||!enrolled||readAmount()===null)return;
 resetLiveResult();$("receipt").textContent="Preparing your payment scan…";
 route("scan");await payFromReview();syncFlow();
};
function receiptScreen(){
 const entry=historyRecords[0];
 $("paidSum").textContent=money(entry.n);
 $("paidTo").textContent=entry.toId?"To "+entry.name+" · "+entry.toId:entry.name||"Personal spending";
 $("paidInfo").textContent=entry.id+" · Virtual credits · "+(entry.demo?"Simulated verification":"Experimental palm match");
 displayScreen("done");
}

displayScreen("login");
setInterval(()=>{checkCaptureTimeout();refresh();},500);draw(null,640,480);updatePlacement(null,false);refresh();