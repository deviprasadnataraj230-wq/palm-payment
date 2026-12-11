// Local capture conditioning; temporary grayscale crops never leave the browser.
const N=80;
export function blurGray(gray){
 const tmp=new Float32Array(N*N),out=new Float32Array(N*N),w=[1,2,1];
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){let sum=0;for(let k=-1;k<=1;k++)sum+=w[k+1]*gray[y*N+Math.max(0,Math.min(N-1,x+k))];tmp[y*N+x]=sum/4;}
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){let sum=0;for(let k=-1;k<=1;k++)sum+=w[k+1]*tmp[Math.max(0,Math.min(N-1,y+k))*N+x];out[y*N+x]=sum/4;}
 return out;
}
export function compositeGray(frames){
 if(frames.length!==3||frames.some(a=>a.length!==N*N||Array.from(a).some(x=>!Number.isFinite(x))))throw Error("Three temporary frames required for one composite");
 const means=frames.map(a=>a.reduce((s,v)=>s+v,0)/a.length),mean=means.reduce((a,b)=>a+b,0)/3;
 const merged=new Float32Array(N*N);
 for(let i=0;i<merged.length;i++){const values=frames.map((f,k)=>f[i]-means[k]+mean).sort((a,b)=>a-b);merged[i]=Math.min(255,Math.max(0,values[1]));}
 return blurGray(merged);
}
export function lineContrast(gray){
 let ss=0,n=0;
 for(let y=8;y<N-8;y+=2)for(let x=8;x<N-8;x+=2){let mean=0;for(let dy=-4;dy<=4;dy+=2)for(let dx=-4;dx<=4;dx+=2)mean+=gray[(y+dy)*N+x+dx];mean/=25;ss+=(gray[y*N+x]-mean)**2;n++;}
 return Math.sqrt(ss/n);
}
