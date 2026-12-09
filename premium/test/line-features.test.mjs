import test from 'node:test';import assert from 'node:assert/strict';import {compare,lineFeatures} from '../public/matcher.js';
test('multiscale descriptor: shifted synthetic crease pattern, changed lighting, unrelated pattern and blank crop',()=>{const result=(()=>{
let seed=12345;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
function crop(kind,shift,lighting,noise){return Array.from({length:6400},(_,i)=>{const x=i%80-shift,y=Math.floor(i/80);const curves=kind===0?[y-18-.23*x-.004*(x-40)**2,y-51+.31*x,x-25-.32*y]:[x-17-.18*y,y-35+.12*x+.004*(x-40)**2,y-65+.48*x];return 125+lighting*(x*.45-y*.23)-curves.reduce((v,d)=>v+19*Math.exp(-d*d/5),0)+noise*(random()-.5);});}
const make=(gray,seq)=>({version:10,orientation:1,geometry:Array(19).fill(.5),seq,texture:lineFeatures(gray)});
const a=make(crop(0,0,0,3),1),b=make(crop(0,2,1,5),2),c=make(crop(1,0,0,3),3);
const match=compare(a,b),different=compare(a,c);let blankRejected=false;try{lineFeatures(Array(6400).fill(100))}catch{blankRejected=true;}
return {match,different,blankRejected};})();assert(result.match.ok);assert(!result.different.ok);assert(result.blankRejected);});
