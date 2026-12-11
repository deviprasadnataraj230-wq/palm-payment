// Conservative classroom-demo matcher, not calibrated biometric authentication.
const N=80, VERSION=8;
const reject=reason=>({ok:false,reason,tex:0,geo:Infinity});
function valid(s){return [VERSION,9,10].includes(s?.version)&&[1,-1].includes(s.orientation)&&Array.isArray(s.texture)&&s.texture.length===N*N&&s.texture.every(x=>Number.isFinite(x)&&Math.abs(x)<=96)&&Array.isArray(s.geometry)&&s.geometry.length===19&&s.geometry.every(x=>Number.isFinite(x)&&x>0&&x<3);}
function correlation(a,b,transform,x0,y0,x1,y1){
 let dot=0,aa=0,bb=0,count=0;
 const {dx,dy,c,s}=transform;
 for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){
  const xx=39.5+c*(x-39.5)-s*(y-39.5)+dx,yy=39.5+s*(x-39.5)+c*(y-39.5)+dy;
  if(xx<3||yy<3||xx>=N-4||yy>=N-4)continue;
  const ix=Math.floor(xx),iy=Math.floor(yy),fx=xx-ix,fy=yy-iy,i=iy*N+ix;
  const u=a[y*N+x],v=(b[i]*(1-fx)+b[i+1]*fx)*(1-fy)+(b[i+N]*(1-fx)+b[i+N+1]*fx)*fy;
  dot+=u*v;aa+=u*u;bb+=v*v;count++;
 }
 return count>=100&&aa/count>=36&&bb/count>=36?dot/Math.sqrt(aa*bb):-1;
}
function align(a,b){
 let best={global:-1,weakest:-1,median:-1,score:-Infinity};
 for(const scale of [1,.95,1.05])for(const angle of [0,-.05236,.05236]){
  const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;
  for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
   const transform={dx,dy,c,s},g=correlation(a,b,transform,12,12,68,68);
   if(g<.60){if(best.score===-Infinity&&g>best.global)best.global=g;continue;}
   const regions=[[12,12,40,40],[40,12,68,40],[12,40,40,68],[40,40,68,68]].map(([x,y,x1,y1])=>correlation(a,b,transform,x,y,x1,y1)).sort((x,y)=>x-y);
   const weakest=regions[0],median=(regions[1]+regions[2])/2;
   const score=Math.min(g-.60,weakest-.36,median-.56);
   if(score>best.score)best={global:g,weakest,median,score};
   if(best.global>=.97&&best.weakest>=.94)return best;
  }
 }
 return best;
}
export function validTemplate(s){return valid(s);}
// Multiscale palm-line descriptor: remove broad lighting variation and retain
// local crease structure. This is an experimental descriptor, not a trained model.
export function lineFeatures(gray){
 if(gray.length!==N*N||Array.from(gray).some(v=>!Number.isFinite(v)))throw Error('Invalid palm crop');
 const integral=new Float64Array((N+1)*(N+1)),stride=N+1;
 for(let y=0;y<N;y++){let row=0;for(let x=0;x<N;x++){row+=gray[y*N+x];integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+row;}}
 const mean=(x,y,r)=>{const x0=Math.max(0,x-r),y0=Math.max(0,y-r),x1=Math.min(N,x+r+1),y1=Math.min(N,y+r+1);return (integral[y1*stride+x1]-integral[y0*stride+x1]-integral[y1*stride+x0]+integral[y0*stride+x0])/((x1-x0)*(y1-y0));};
 const signal=new Float64Array(N*N);let sum=0,sq=0,n=0;
 for(let y=3;y<N-3;y++)for(let x=3;x<N-3;x++){const v=mean(x,y,1)-.55*mean(x,y,4)-.45*mean(x,y,8);signal[y*N+x]=v;if(x>=10&&x<70&&y>=10&&y<70){sum+=v;sq+=v*v;n++;}}
 const mu=sum/n,sd=Math.sqrt(Math.max(0,sq/n-mu*mu));
 if(sd<1.5)throw Error('Palm crease detail is too weak for reliable comparison');
 return Array.from(signal,(v,i)=>{const x=i%N,y=Math.floor(i/N);return x<3||x>=N-3||y<3||y>=N-3?0:Math.round(Math.max(-96,Math.min(96,(v-mu)/sd*30)));});
}

// Local coarse-to-fine palm-line matcher. Experimental thresholds, not calibrated biometric security.
function smooth(texture){
 const horizontal=new Float32Array(N*N),out=new Float32Array(N*N),weights=[1,4,6,4,1];
 for(let y=2;y<N-2;y++)for(let x=2;x<N-2;x++){let sum=0;for(let k=-2;k<=2;k++)sum+=weights[k+2]*texture[y*N+x+k];horizontal[y*N+x]=sum/16;}
 for(let y=4;y<N-4;y++)for(let x=2;x<N-2;x++){let sum=0;for(let k=-2;k<=2;k++)sum+=weights[k+2]*horizontal[(y+k)*N+x];out[y*N+x]=sum/16;}
 return out;
}
function robustAlign(a,b){
 const sa=smooth(a),sb=smooth(b);
 let best={score:-Infinity,global:-1,weakest:-1,median:-1,fine:-1};
 for(const scale of [1,.94,1.06])for(const angle of [0,-.0698132,.0698132]){
  const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;
  for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){
   const tr={dx,dy,c,s},g=correlation(sa,sb,tr,12,12,68,68);
   if(g<.72)continue;
   const regions=[[12,12,40,40],[40,12,68,40],[12,40,40,68],[40,40,68,68]].map(([x,y,x1,y1])=>correlation(sa,sb,tr,x,y,x1,y1)).sort((x,y)=>x-y);
   const weakest=regions[0],median=(regions[1]+regions[2])/2,fine=correlation(a,b,tr,12,12,68,68);
   const score=Math.min(g-.72,weakest-.47,median-.68,fine-.35);
   if(score>best.score)best={score,global:g,weakest,median,fine};
   if(score>=.18)return best;
  }
 }
 return best;
}
function regionalAlignment(a,b){
 const sa=smooth(a),sb=smooth(b);
 const regions=[[12,12,40,40],[40,12,68,40],[12,40,40,68],[40,40,68,68]];
 let best={score:-Infinity,global:-1,weakest:-1,median:-1,fine:-1};
 for(let dy=-6;dy<=6;dy+=2)for(let dx=-6;dx<=6;dx+=2){
  const scores=regions.map(([x,y,x1,y1])=>{
   let candidate={score:-Infinity,coarse:-1,fine:-1};
   for(let sy=-2;sy<=2;sy++)for(let sx=-2;sx<=2;sx++){
    const tr={dx:dx+sx,dy:dy+sy,c:1,s:0};
    const coarse=correlation(sa,sb,tr,x,y,x1,y1),fine=correlation(a,b,tr,x,y,x1,y1);
    const score=Math.min(coarse-.72,fine-.40);
    if(score>candidate.score)candidate={score,coarse,fine};
   }
   return candidate;
  });
  const weakest=Math.min(...scores.map(r=>r.coarse)),fine=Math.min(...scores.map(r=>r.fine)),mean=scores.reduce((s,r)=>s+r.coarse,0)/4,score=Math.min(weakest-.72,fine-.40,mean-.80);
  if(score>best.score)best={score,global:mean,weakest,median:mean,fine};
 }
 return best;
}
export function compare(a,b){
 if(!valid(a)||!valid(b))return reject("Saved or live sample is invalid; check enrollment");
 if(a.version!==b.version)return reject("Capture format changed: re-enroll one improved sample after repeatability passes");
 if(a.orientation!==b.orientation)return reject("Different hand orientation — use the enrolled hand, palm facing camera");
 const geo=Math.sqrt(a.geometry.reduce((sum,v,i)=>sum+Math.log(v/b.geometry[i])**2,0)/19);
 if(!Number.isFinite(geo)||geo>.16)return {ok:false,reason:"Hand geometry differs — hold the same hand flat",tex:0,geo};
 const t=align(a.texture,b.texture);
 if(t.global>=.60&&t.weakest>=.36&&t.median>=.56)return {ok:true,reason:"Fine palm-line pattern and geometry agree",tex:t.global,geo,weakest:t.weakest,median:t.median,mode:"fine"};
 const r=robustAlign(a.texture,b.texture),ok=r.score>=0&&geo<=.13;
 if(ok)return {ok:true,reason:"Aligned palm lines and geometry agree",tex:r.global,geo,weakest:r.weakest,median:r.median,fine:r.fine,mode:"robust"};
 const q=geo<=.13?regionalAlignment(a.texture,b.texture):{score:-Infinity,global:-1,weakest:-1,median:-1,fine:-1};
 const accepted=q.score>=0;
 return {ok:accepted,reason:accepted?"All four locally aligned palm regions and geometry agree":geo>.13?"Palm geometry differs and fine texture did not match":"Palm-line features disagree; no verified match",tex:Math.max(t.global,r.global,q.global),geo,weakest:q.weakest,median:q.median,fine:q.fine,mode:accepted?"regional":"no-match"};
}
export function verifyScan(samples,template){
 if(!Array.isArray(samples)||samples.length!==2||samples[0]?.seq===samples[1]?.seq)return reject("Two distinct live frames required");
 const results=samples.map(s=>compare(s,template));
 if(!results.every(r=>r.ok))return reject(results.find(r=>!r.ok).reason);
 if(!compare(samples[0],samples[1]).ok)return reject("Live scan is inconsistent; hold still and retry");
 return {ok:true,reason:"Both live frames match the enrolled palm",tex:Math.min(...results.map(r=>r.tex)),geo:Math.max(...results.map(r=>r.geo))};
}
