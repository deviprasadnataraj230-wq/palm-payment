// Conservative classroom-demo matcher, not calibrated biometric authentication.
const N=80, VERSION=8;
const reject=reason=>({ok:false,reason,tex:0,geo:Infinity});
function valid(s){return s?.version===VERSION&&[1,-1].includes(s.orientation)&&Array.isArray(s.texture)&&s.texture.length===N*N&&s.texture.every(x=>Number.isFinite(x)&&Math.abs(x)<=96)&&Array.isArray(s.geometry)&&s.geometry.length===19&&s.geometry.every(x=>Number.isFinite(x)&&x>0&&x<3);}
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
export function compare(a,b){
 if(!valid(a)||!valid(b))return reject("Invalid or outdated palm sample; re-enroll once if needed");
 if(a.orientation!==b.orientation)return reject("Different hand orientation");
 const geo=Math.sqrt(a.geometry.reduce((sum,v,i)=>sum+Math.log(v/b.geometry[i])**2,0)/19);
 if(!Number.isFinite(geo)||geo>.16)return {ok:false,reason:"Hand geometry differs",tex:0,geo};
 const t=align(a.texture,b.texture);
 const ok=t.global>=.60&&t.weakest>=.36&&t.median>=.56;
 return {ok,reason:ok?"Palm-line regions and hand geometry agree":"Palm-line pattern is different or unclear",tex:t.global,geo,weakest:t.weakest,median:t.median};
}
export function verifyScan(samples,template){
 if(!Array.isArray(samples)||samples.length!==2||samples[0]?.seq===samples[1]?.seq)return reject("Two distinct live frames required");
 const results=samples.map(s=>compare(s,template));
 if(!results.every(r=>r.ok))return reject(results.find(r=>!r.ok).reason);
 if(!compare(samples[0],samples[1]).ok)return reject("Live scan is inconsistent; hold still and retry");
 return {ok:true,reason:"Both live frames match the enrolled palm",tex:Math.min(...results.map(r=>r.tex)),geo:Math.max(...results.map(r=>r.geo))};
}
