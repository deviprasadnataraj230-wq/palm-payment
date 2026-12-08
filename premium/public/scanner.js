import {compare,verifyScan} from './matcher.js?v=11';
import {compositeGray,lineContrast} from './capture-quality.js?v=8';
// Adapted from the original PalmPay prototype. All biometric processing stays local.
const $=id=>document.getElementById(id);
const video=$("video"),overlay=$("overlay"),ctx=overlay.getContext("2d");
const frame=document.createElement("canvas"),fctx=frame.getContext("2d",{willReadFrequently:true});
const patch=document.createElement("canvas");patch.width=patch.height=80;const pc=patch.getContext("2d",{willReadFrequently:true});const roi=$("roiPreview"),rc=roi.getContext("2d");
let detector=null,ort=null,session=null,quality="",handCount=0,frameSequence=0,stream=null,starting=false,pending=null,generation=0,busy=false,last=0,trackingReady=false,modelLoading=null;
const edges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[17,0]];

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

const yc=document.createElement("canvas");yc.width=yc.height=640;const yctx=yc.getContext("2d",{willReadFrequently:true});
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
function draw(pts,w,h){if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}ctx.clearRect(0,0,w,h);if(!pts)return;ctx.strokeStyle="#65e6b4";ctx.lineWidth=Math.max(3,w/360);ctx.lineCap="round";ctx.lineJoin="round";for(const [a,b] of edges){ctx.beginPath();ctx.moveTo(...pts[a]);ctx.lineTo(...pts[b]);ctx.stroke();}ctx.fillStyle="#d7ffef";for(const p of pts){ctx.beginPath();ctx.arc(p[0],p[1],Math.max(4,w/250),0,Math.PI*2);ctx.fill();}}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(...a);
const SIDE=80, TEMPLATE_VERSION=9;
function textureFeatures(gray){
 const n=SIDE,features=new Array(n*n).fill(0);
 for(let y=3;y<n-3;y++)for(let x=3;x<n-3;x++){
  const i=y*n+x;let sum=0,sq=0;
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){const v=gray[i+dy*n+dx];sum+=v;sq+=v*v;}
  const mu=sum/49,sd=Math.sqrt(Math.max(0,sq/49-mu*mu));
  features[i]=Math.round(Math.max(-3,Math.min(3,(gray[i]-mu)/Math.max(6,sd)))*32);
 }
 return features;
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
 // The inference loop already froze this exact frame before obtaining landmarks.
 const D=u[0]*v[1]-u[1]*v[0],a=SIDE*v[1]/D,c=-SIDE*v[0]/D,b=-SIDE*u[1]/D,d=SIDE*u[0]/D;
 pc.setTransform(a,b,c,d,SIDE/2-a*center[0]-c*center[1],SIDE/2-b*center[0]-d*center[1]);pc.drawImage(frame,0,0);pc.resetTransform();rc.clearRect(0,0,roi.width,roi.height);rc.drawImage(patch,0,0,roi.width,roi.height);
 const rgba=pc.getImageData(0,0,SIDE,SIDE).data,gray=[];
 for(let i=0;i<rgba.length;i+=4)gray.push(.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2]);
 const mean=gray.reduce((x,y)=>x+y,0)/gray.length;
 if(mean<35||mean>225)return fail("Improve lighting; avoid glare");
 let energy=0,count=0;for(let y=4;y<SIDE-4;y++)for(let x=4;x<SIDE-4;x++){const i=y*SIDE+x;energy+=(gray[i-1]+gray[i+1]+gray[i-SIDE]+gray[i+SIDE]-4*gray[i])**2;count++;}
 if(energy/count<12)return fail("Palm lines are blurred: hold steady and move closer");
 // Texture is extracted only after combining the temporary frames.
 // Use relative skeletal segment lengths rather than raw fingertip positions.
 const bones=[[0,5],[0,9],[0,13],[0,17],[5,9],[9,13],[13,17],[5,6],[6,7],[7,8],[9,10],[10,11],[11,12],[13,14],[14,15],[15,16],[17,18],[18,19],[19,20]];
 const scale=Math.sqrt(width*height),geometry=bones.map(([i,j])=>len(sub(p[i],p[j]))/scale);
 quality="Ready — clear palm lines";const diagnostics={sourceWidth:w,sourceHeight:h,palmWidth:Math.round(width),palmHeight:Math.round(height),focus:Math.round(energy/count),brightness:Math.round(mean)};return {gray,diagnostics,version:TEMPLATE_VERSION,geometry,orientation:Math.sign(det),time:performance.now(),seq:++frameSequence,captureQuality:Math.min(80,energy/count)*Math.min(1,width/160)*Math.min(1,height/160)};
}
export {compare,verifyScan};
export function isOpen(){return !!stream;}
export function isTracking(){return !!stream&&trackingReady;}
export function stopCamera(){generation++;starting=false;trackingReady=false;modelLoading=null;if(pending){clearTimeout(pending.timer);pending.reject(Error("Scan canceled"));pending=null;}stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;ctx.clearRect(0,0,overlay.width,overlay.height);pc.clearRect(0,0,80,80);rc.clearRect(0,0,roi.width,roi.height);fctx.clearRect(0,0,frame.width,frame.height);$("tracking").textContent="Camera off";$("engine").disabled=false;$("weights").disabled=false;$("cameraFacing").disabled=false;}
export async function startCamera(){
 if(stream&&stream.getVideoTracks().some(t=>t.readyState==='live'))return;
 if(starting)throw Error("Camera is already opening");
 starting=true;const id=++generation;
 $("engine").disabled=true;$("weights").disabled=true;$("cameraFacing").disabled=true;
 $("tracking").textContent="Opening camera — allow access in your browser";
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error("Camera requires a secure HTTPS page and browser camera support");
  let s;
  try{s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:$("cameraFacing").value},width:{ideal:1280},height:{ideal:720}},audio:false});}
  catch(e){if(e.name==='OverconstrainedError'||e.name==='NotFoundError')s=await navigator.mediaDevices.getUserMedia({video:true,audio:false});else throw e;}
  if(id!==generation){s.getTracks().forEach(t=>t.stop());throw Error("Camera canceled");}
  stream=s;video.srcObject=s;video.muted=true;video.playsInline=true;await video.play();
  if(id!==generation)throw Error("Camera canceled");
  for(const track of s.getVideoTracks())track.addEventListener('ended',()=>{if(id===generation){stopCamera();$("tracking").textContent="Camera disconnected — open camera again";}});
  starting=false;$("tracking").textContent="Camera preview active — ready to verify";
 }catch(e){if(id===generation){stopCamera();const hints={NotAllowedError:"Camera permission denied. Allow camera access using the browser address-bar permissions.",NotReadableError:"Camera is busy or unavailable. Close other camera apps and retry.",NotFoundError:"No camera found. Connect or enable a camera."};$("tracking").textContent=hints[e.name]||"Camera error: "+e.message;throw Error($("tracking").textContent);}throw e;}
}
export async function ensureTracking(){
 if(trackingReady)return;
 if(modelLoading)return modelLoading;
 const id=generation;$("tracking").textContent="Camera active — loading recognition model…";
 const task=(async()=>{try{await loadEngine();if(id!==generation||!stream)throw Error("Camera canceled");trackingReady=true;$("tracking").textContent="Landmark model loaded — show one open palm";requestAnimationFrame(t=>loop(t,id));}
 catch(e){if(id===generation)$("tracking").textContent="Camera works; recognition model failed to load: "+e.message;throw Error("Recognition model unavailable: "+e.message);}
 finally{if(id===generation)modelLoading=null;}})();
 modelLoading=task;return task;
}
async function loop(t,id){if(id!==generation||!stream||!trackingReady)return;if(!busy&&t-last>160&&video.readyState>=2){busy=true;last=t;try{const w=video.videoWidth,h=video.videoHeight;if(!w||!h){requestAnimationFrame(v=>loop(v,id));return;}if(frame.width!==w||frame.height!==h){frame.width=w;frame.height=h;}fctx.drawImage(video,0,0,w,h);quality="Waiting for landmarks";const pts=await landmarks(w,h,t);if(id!==generation)return;draw(pts,w,h);let sample=null;if(pending&&pts){const prev=pending.previous;pending.previous=pts.map(p=>p.slice());const scale=Math.max(1,len(sub(pts[5],pts[17])));const motion=prev?Math.sqrt(pts.reduce((sum,p,i)=>sum+len(sub(p,prev[i]))**2,0)/21)/scale:Infinity;if(motion>.065){pending.stable=0;pending.burst=[];}else pending.stable++;if(pending.stable>=1&&performance.now()-pending.started>=800){sample=descriptor(pts,w,h);}else quality='Hold still briefly for a clear capture';}else if(pending){pending.previous=null;pending.stable=0;pending.burst=[];}
$("tracking").textContent=pts?"21 landmarks · "+(sample?"Clear sample captured":pending?quality:"Ready to scan"):handCount>1?"Show exactly one hand":"Show one open palm";
if(pending){if(performance.now()-pending.started>35000){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error("Scan timed out. "+$("tracking").textContent));}else if(sample){const p=pending;const prior=p.burst.at(-1);
 if(prior&&(prior.orientation!==sample.orientation||sample.time-prior.time>900))p.burst=[];
 if(!p.burst.length||sample.time-p.burst.at(-1).time>=140)p.burst.push(sample);
 if(p.burst.length===3){
  const combined=compositeGray(p.burst.map(f=>f.gray)),contrast=lineContrast(combined),middle=p.burst[1];
  p.burst=[];
  if(contrast<2.0){quality="Palm lines have too little usable contrast. Add diffuse light in front of you or try another camera."; $("tracking").textContent=quality;}
  else{
   const {gray,...base}=middle;
   const result={...base,texture:textureFeatures(combined),diagnostics:{...base.diagnostics,lineContrast:Number(contrast.toFixed(2)),compositeFrames:3}};
   p.samples.push(result);
   if(p.samples.length===p.count){pending=null;clearTimeout(p.timer);$("tracking").textContent="One composite palm sample captured";p.resolve(p.count===1?p.samples[0]:p.samples);}
   else $("tracking").textContent="First temporary capture complete; checking repeatability";
  }
 }else $("tracking").textContent="Improving palm detail — hold still ("+p.burst.length+"/3 temporary frames)";
}}

}catch(e){if(id===generation){if(pending){clearTimeout(pending.timer);pending.reject(e);pending=null;}trackingReady=false;ctx.clearRect(0,0,overlay.width,overlay.height);$("tracking").textContent="Tracking error: "+e.message+" — click Retry landmarks";}}finally{busy=false;}}
if(id===generation&&stream)requestAnimationFrame(t=>loop(t,id));}
export async function scanOnce(count=1){if(![1,2].includes(count))throw Error("Invalid scan mode");await startCamera();await ensureTracking();if(pending)throw Error("A scan is already running");return new Promise((resolve,reject)=>{const p={resolve,reject,started:performance.now(),count,samples:[],timer:null,previous:null,stable:0,burst:[]};pending=p;p.timer=setTimeout(()=>{if(pending===p){pending=null;reject(Error('Scan timed out: '+$("tracking").textContent));}},35000);$("tracking").textContent=count===1?"Waiting for one clear palm sample…":"Checking live palm against saved sample…";});}
window.addEventListener("pagehide",stopCamera);
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopCamera();});
