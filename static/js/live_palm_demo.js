const $=id=>document.getElementById(id);
const video=$("video"), overlay=$("overlay"), ctx=overlay.getContext("2d");
const frame=document.createElement("canvas"), fctx=frame.getContext("2d",{willReadFrequently:true});
const patch=document.createElement("canvas");patch.width=patch.height=48;
const pc=patch.getContext("2d",{willReadFrequently:true});
let accountKey=null,accountRecord=null,accountId=null,authBusy=false,authMessage="",historyRecords=[],enrolledEngine=null;
let frameSequence=0,scanCount=0,scanPhase="Log in to begin",storageMessage="",
username=null,separated=false,absentSince=null,verifiedUntil=0,quality="Waiting for hand",handCount=0;
let stream=null,detector=null,ort=null,session=null,run=0,starting=false,busy=false,latest=null,enrolled=null,verified=false,balance=100000,tx=0,last=0,task=null;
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
function drawHistory(){const items=historyRecords.map(t=>{const li=document.createElement("li");li.textContent=t;return li;});if(!items.length){const li=document.createElement("li");li.textContent="No transactions.";items.push(li);}$("history").replaceChildren(...items);}
function refresh(){
if(verified&&performance.now()>=verifiedUntil){requireSeparateScan();$("receipt").textContent="Verification expired. Scan again.";}
const ready=!!username&&!!stream&&!task&&!authBusy;
$("start").disabled=!username||!!stream||starting||authBusy;$("start").textContent=enrolled?"Start camera & verify palm":"Start camera & enroll palm";$("scanPhase").textContent=task?(task.type==="enroll"?"Capturing enrollment":"Capturing verification"):scanPhase;$("scanProgress").value=task?task.samples.length:scanCount;$("saveState").textContent=storageMessage||(enrolled?"Saved palm sample available for this account.":"No palm sample saved.");$("cancelScan").disabled=!task||authBusy;$("stop").disabled=(!stream&&!starting)||authBusy;
$("enroll").disabled=!ready||!!enrolled;$("verify").disabled=!ready||!enrolled||!separated||verified;
$("pay").disabled=!username||!enrolled||!verified||!stream||!!task||authBusy;
$("engine").disabled=!!stream||starting||!!enrolled||authBusy;$("weights").disabled=!!stream||starting||authBusy;
$("username").disabled=!!username||authBusy;$("password").disabled=!!username||authBusy;$("register").disabled=!!username||authBusy;$("login").disabled=!!username||authBusy;
$("authForm").hidden=!!username;$("accountActions").style.display=username?"flex":"none";$("accountActions").hidden=!username;
$("logout").disabled=authBusy;$("resetAccount").disabled=authBusy;$("clear").disabled=!username||authBusy;
$("accountStatus").textContent=username?"Logged in: "+username+" • User ID: "+accountId:authMessage||"Register or log in to your local demo account.";
$("enrollmentStatus").textContent=enrolled?"Saved palm sample for "+username+".":"No sample enrolled.";
$("verificationStatus").textContent=verified?"Experimental match accepted. Payment unlocked.":!enrolled?"Enroll first.":!separated?"Remove your hand briefly, then show it again.":"Ready for a fresh verification scan.";
$("balance").textContent=money(balance);}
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
 requireSeparateScan();separated=!!enrolled;drawHistory();$("password").value="";scanCount=0;scanPhase=enrolled?"Saved sample loaded — ready to verify":"Account ready — start enrollment";storageMessage=enrolled?"Encrypted palm sample loaded from this browser.":"";msg(enrolled?"Welcome back. Start camera and verify your saved palm before payment.":"Account ready. Start camera and enroll your palm once.");
 }catch(e){username=null;accountKey=null;accountRecord=null;accountId=null;enrolled=null;enrolledEngine=null;authMessage=e.message;}
 finally{authBusy=false;refresh();}
}
$("register").onclick=()=>authenticate(true);$("login").onclick=()=>authenticate(false);
$("password").addEventListener("keydown",e=>{if(e.key==="Enter")authenticate(false);});
function logout(){stop();scanCount=0;scanPhase="Log in to begin";storageMessage="";username=null;accountKey=null;accountRecord=null;accountId=null;enrolled=null;enrolledEngine=null;historyRecords=[];balance=100000;tx=0;authMessage="Signed out. Log in again to use your saved sample.";$("password").value="";drawHistory();msg("Sign in to continue.");refresh();}
$("logout").onclick=()=>{if(!authBusy)logout();};
$("resetAccount").onclick=()=>{if(!username||authBusy)return;if(!confirm("Delete this local demo account, saved palm template and demo transactions?"))return;try{localStorage.removeItem(storeKey(username));logout();authMessage="Local account deleted.";refresh();}catch(e){msg("Could not delete local account: "+e.message);}};
function requireSeparateScan(){separated=false;absentSince=null;verified=false;verifiedUntil=0;}
async function clearSample(){if(!username||authBusy||!confirm("Delete the saved palm sample for this account?"))return;const old=enrolled,oldEngine=enrolledEngine;authBusy=true;enrolled=null;enrolledEngine=null;requireSeparateScan();task=null;latest=null;refresh();try{await saveAccount();storageMessage="Saved palm deleted.";scanCount=0;scanPhase="Enroll again";msg("Saved sample deleted. Enroll again.");}catch(e){enrolled=old;enrolledEngine=oldEngine;msg("Could not save deletion: "+e.message);}finally{authBusy=false;refresh();}}
$("engine").onchange=()=>{$("modelBox").hidden=$("engine").value!=="yolo";requireSeparateScan();};
$("clear").onclick=clearSample;
function stop(){run++;starting=false;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;ctx.clearRect(0,0,overlay.width,overlay.height);pc.clearRect(0,0,48,48);fctx.clearRect(0,0,frame.width,frame.height);latest=null;task=null;requireSeparateScan();separated=!!enrolled;scanCount=0;scanPhase=enrolled?"Sample saved — camera stopped":"Camera stopped";$("tracking").textContent="Camera off. Saved enrollment retained.";refresh();}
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
$("start").onclick=async()=>{if(!username||starting||stream)return;starting=true;const id=++run;refresh();msg("Loading selected hand model…");try{
 await loadEngine();if(id!==run)return;
 if(!navigator.mediaDevices?.getUserMedia)throw Error("Camera requires HTTPS and a supported browser.");
 const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:640},height:{ideal:480}},audio:false});
 if(id!==run){s.getTracks().forEach(t=>t.stop());return;}
 stream=s;video.srcObject=s;await video.play();if(id!==run)return;
 starting=false;separated=!!enrolled;begin(enrolled?"verify":"enroll");refresh();requestAnimationFrame(t=>loop(t,id));
}catch(e){if(id===run){stop();msg("Could not start: "+e.message);}}};
const yc=document.createElement("canvas");yc.width=yc.height=640;const yctx=yc.getContext("2d",{willReadFrequently:true});
async function landmarks(w,h,t){
 if($("engine").value==="mp"){const r=detector.detectForVideo(video,t);handCount=r.landmarks.length;if(handCount!==1)return null;return r.landmarks[0].map(p=>[p.x*w,p.y*h]);}
 const sc=Math.min(640/w,640/h),dx=(640-w*sc)/2,dy=(640-h*sc)/2;
 yctx.fillStyle="#727272";yctx.fillRect(0,0,640,640);yctx.drawImage(video,dx,dy,w*sc,h*sc);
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
function draw(pts,w,h){if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}ctx.clearRect(0,0,w,h);if(!pts)return;ctx.strokeStyle="#65e6b4";ctx.lineWidth=2;for(const [a,b] of edges){ctx.beginPath();ctx.moveTo(...pts[a]);ctx.lineTo(...pts[b]);ctx.stroke();}ctx.fillStyle="#d7ffef";for(const p of pts){ctx.beginPath();ctx.arc(p[0],p[1],3,0,Math.PI*2);ctx.fill();}}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(...a);
function descriptor(p,w,h){const fail=t=>{quality=t;return null;};if(p.some(q=>!q.every(Number.isFinite)||q[0]<0||q[0]>w||q[1]<0||q[1]>h))return fail("Keep all fingertips and wrist inside camera view");
const wrist=p[0],axis=sub(p[9],wrist),s=len(axis);if(s<Math.max(26,Math.min(w,h)*.065))return fail("Move palm closer to the camera");const y=axis.map(v=>v/s);let x=[y[1],-y[0]];if(dot(sub(p[5],p[17]),x)<0)x=x.map(v=>-v);
const width=Math.abs(dot(sub(p[5],p[17]),x));if(width<Math.max(22,Math.min(w,h)*.05)||width/s<.35)return fail("Face the palm directly toward camera");
for(const k of [8,12,16,20])if(dot(sub(p[k],wrist),y)<s*1.03)return fail("Straighten fingers and show open palm");
const cx=wrist[0]+axis[0]*.57,cy=wrist[1]+axis[1]*.57,side=Math.min(width*.72,s*.66);
for(const a of [-.5,.5])for(const b of [-.5,.5]){const px=cx+side*(x[0]*a+y[0]*b),py=cy+side*(x[1]*a+y[1]*b);if(px<1||px>w-1||py<1||py>h-1)return fail("Center your palm in the frame");}
if(frame.width!==w||frame.height!==h){frame.width=w;frame.height=h;}fctx.drawImage(video,0,0,w,h);
const k=48/side;pc.setTransform(k*x[0],k*y[0],k*x[1],k*y[1],24-k*(x[0]*cx+x[1]*cy),24-k*(y[0]*cx+y[1]*cy));pc.drawImage(frame,0,0);pc.resetTransform();
const data=pc.getImageData(0,0,48,48).data,g=[];let mean=0;for(let i=0;i<data.length;i+=4){const v=.299*data[i]+.587*data[i+1]+.114*data[i+2];g.push(v);mean+=v;}mean/=g.length;const sd=Math.sqrt(g.reduce((a,v)=>a+(v-mean)**2,0)/g.length);if(mean<35)return fail("Palm is too dark: add soft light");if(mean>225)return fail("Palm is overexposed: reduce glare");if(sd<5)return fail("Palm texture is unclear: hold steady and focus");
const hist=[];for(let by=0;by<4;by++)for(let bx=0;bx<4;bx++){const bins=Array(8).fill(0);for(let j=by*12+1;j<by*12+11;j++)for(let i=bx*12+1;i<bx*12+11;i++){const n=j*48+i,dx=g[n+1]-g[n-1],dy=g[n+48]-g[n-48],m=Math.hypot(dx,dy),bin=Math.floor((Math.atan2(dy,dx)+Math.PI)/(2*Math.PI)*8)%8;bins[bin]+=m;}const norm=Math.hypot(...bins)||1;hist.push(...bins.map(v=>v/norm));}
const texture=hist.map(v=>v/(Math.hypot(...hist)||1));const geometry=p.flatMap(q=>{const d=sub(q,wrist);return [dot(d,x)/s,dot(d,y)/s];});const orientation=Math.sign(axis[0]*sub(p[5],p[17])[1]-axis[1]*sub(p[5],p[17])[0]);quality="Ready";return {texture,geometry,orientation,time:performance.now(),seq:++frameSequence};}
function compare(a,b){const tex=a.texture.reduce((s,v,i)=>s+v*b.texture[i],0);const geo=Math.sqrt(a.geometry.reduce((s,v,i)=>s+(v-b.geometry[i])**2,0)/a.geometry.length);return {tex,geo,ok:a.orientation===b.orientation&&tex>=.84&&geo<=.105};}
async function collect(){if(!task)return;const now=performance.now();if(!latest){msg("Captured "+task.samples.length+"/5 usable frames. "+$("tracking").textContent);return;}if(now-task.last<350||latest.seq===task.lastSeq)return;task.last=now;task.lastSeq=latest.seq;task.samples.push(latest);scanCount=task.samples.length;msg((task.type==="enroll"?"Enrolling":"Verifying")+"… "+task.samples.length+"/5 usable frames");
if(task.samples.length<5)return;const t=task;task=null;
if(t.type==="enroll"){const consistent=t.samples.every(a=>t.samples.filter(b=>a.orientation===b.orientation&&compare(a,b).geo<=.12).length>=4);if(!consistent){scanPhase="Enrollment needs retry";msg("Enrollment frames were inconsistent. Keep the same hand still and retry enrollment.");refresh();return;}enrolled=t.samples;enrolledEngine=$("engine").value;requireSeparateScan();authBusy=true;scanPhase="Saving encrypted palm sample";storageMessage="Writing sample to local browser storage…";refresh();try{await saveAccount();scanPhase="Enrollment saved — verify separately";storageMessage="Saved successfully. Your sample will load on your next login.";msg("Palm sample saved for "+username+". Remove your hand, then verify.");}catch(e){enrolled=null;enrolledEngine=null;scanPhase="Save failed";storageMessage="Save failed: "+e.message;msg("Could not save sample: "+e.message);}finally{authBusy=false;}}
else{const comparisons=t.samples.map(a=>enrolled.map(b=>compare(a,b)));const passes=comparisons.filter(row=>row.filter(x=>x.ok).length>=3).length;verified=passes>=4;if(verified){scanPhase="Match accepted — payment unlocked";verifiedUntil=performance.now()+30000;msg("Experimental match accepted for "+username+" ("+passes+"/5 frames matched). One demo payment unlocked for 30 seconds.");}else{requireSeparateScan();scanPhase="Match rejected — payment locked";msg("Match rejected ("+passes+"/5 frames matched). Payment remains locked. Remove your hand, then retry in similar lighting.");}$("receipt").textContent=verified?"One simulated payment unlocked.":"Verification required.";}refresh();}
function begin(type){if(!username||!stream||authBusy||task||(type==="enroll"&&enrolled)||(type==="verify"&&(!enrolled||!separated||verified)))return;verified=false;verifiedUntil=0;scanCount=0;scanPhase=type==="enroll"?"Capturing enrollment":"Capturing verification";task={type,samples:[],last:0,lastSeq:frameSequence,start:performance.now()};msg("Waiting for five clear live palm frames. Hold one open palm in good light.");refresh();}
$("enroll").onclick=()=>begin("enroll");$("verify").onclick=()=>begin("verify");$("cancelScan").onclick=()=>{if(!task)return;task=null;scanCount=0;scanPhase="Scan canceled";verified=false;verifiedUntil=0;msg("Scan canceled. Click enrollment or verification to retry.");refresh();};
async function loop(t,id){if(id!==run||!stream)return;if(!busy&&t-last>140&&video.readyState>=2){last=t;busy=true;try{const w=video.videoWidth,h=video.videoHeight;quality="Waiting for reliable hand landmarks";const pts=await landmarks(w,h,t);if(id!==run)return;draw(pts,w,h);latest=pts?descriptor(pts,w,h):null;if(enrolled&&!separated&&!task){if(handCount===0){if(absentSince===null)absentSince=performance.now();if(performance.now()-absentSince>=750){separated=true;msg("Separate scan ready. Show the enrolled palm and click Verify.");}}else absentSince=null;}$("tracking").textContent=latest?"21/21 landmarks • palm quality ready":pts?"21/21 landmarks • "+quality:handCount>1?"Only one hand should be visible":handCount===1?quality:"No hand detected — show one open palm.";if(task&&performance.now()-task.start>35000){const count=task.samples.length;if(task.type==="verify")requireSeparateScan();task=null;scanPhase="Scan timed out — retry";msg("Scan timed out ("+count+"/5 usable frames). Check the camera quality message, then retry.");}await collect();refresh();}catch(e){if(id===run){stop();msg("Tracking error: "+e.message);}}finally{busy=false;}}
if(id===run&&stream)requestAnimationFrame(v=>loop(v,id));}
$("pay").onclick=async()=>{if(authBusy||!username||!enrolled||!stream||task||!verified||performance.now()>=verifiedUntil){refresh();return;}const a=Number($("amount").value),n=Math.round(a*100);if(!Number.isFinite(a)||n<100||n>balance||Math.abs(a*100-n)>1e-5){$("receipt").textContent="Enter a valid amount within your virtual balance.";return;}
authBusy=true;const prevBalance=balance,prevTx=tx;balance-=n;requireSeparateScan();tx++;historyRecords.unshift("DEMO-"+tx+" • "+username+" • "+money(n)+" • Simulated success");refresh();
try{await saveAccount();drawHistory();scanPhase="Demo payment saved";$("receipt").textContent="Simulated payment successful. Verify again for another payment.";}catch(e){balance=prevBalance;tx=prevTx;historyRecords.shift();$("receipt").textContent="Could not save payment. No virtual credits deducted. Verify again.";}finally{authBusy=false;refresh();}};
setInterval(refresh,500);refresh();