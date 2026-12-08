import test from 'node:test';import assert from 'node:assert/strict';import {compare,verifyScan} from '../public/matcher.js';
let seed=91;const next=()=>{seed=(seed*1664525+1013904223)>>>0;return Math.round((seed/4294967296-.5)*120)};
const base=Array.from({length:6400},next),other=Array.from({length:6400},next);
const sample=(seq,texture=base,orientation=1,geometry=Array(19).fill(.5))=>({version:8,texture,orientation,geometry,seq});
const shifted=Array.from({length:6400},(_,i)=>i%80>=3?base[i-3]:0);
const partial=base.map((v,i)=>i%80>=40&&Math.floor(i/80)>=40?other[i]:v);
test('matching synthetic texture with small shift passes',()=>assert(compare(sample(2,shifted),sample(1)).ok));
test('different texture and partial regional mismatch fail',()=>{assert(!compare(sample(2,other),sample(1)).ok);assert(!compare(sample(2,partial),sample(1)).ok)});
test('opposite hand, different geometry and invalid samples fail',()=>{assert(!compare(sample(2,base,-1),sample(1)).ok);assert(!compare(sample(2,base,1,Array(19).fill(.9)),sample(1)).ok);assert(!compare(sample(2,Array(6400).fill(0)),sample(1)).ok);assert(!compare({version:7},sample(1)).ok)});
test('two distinct consistent frames required; one mismatch locks',()=>{assert(verifyScan([sample(2),sample(3,shifted)],sample(1)).ok);assert(!verifyScan([sample(2),sample(3,other)],sample(1)).ok);assert(!verifyScan([sample(2),sample(2)],sample(1)).ok);assert(!verifyScan([sample(2)],sample(1)).ok)});

test('small scale and angle variation can pass with texture checks intact',()=>{const scale=1.05,angle=.05236,c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;const warped=Array.from({length:6400},(_,i)=>{const x=i%80-39.5,y=Math.floor(i/80)-39.5,xx=39.5+c*x-s*y,yy=39.5+s*x+c*y;const ix=Math.floor(xx),iy=Math.floor(yy);if(ix<0||iy<0||ix>=79||iy>=79)return 0;const fx=xx-ix,fy=yy-iy,k=iy*80+ix;return Math.round((base[k]*(1-fx)+base[k+1]*fx)*(1-fy)+(base[k+80]*(1-fx)+base[k+81]*fx)*fy);});assert(compare(sample(4,warped),sample(1)).ok)});

test('coarse line structure survives independent sensor noise without accepting unrelated patterns',()=>{let seed=1234;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*120};const clamp=n=>Math.max(-96,Math.min(96,Math.round(n)));const structure=i=>{const x=i%80,y=Math.floor(i/80);return 24*Math.sin((x+.22*y+.005*y*y)*.64)+17*Math.sin((y-.26*x)*.53)+12*Math.cos((x+y)*.27)};const pattern=Array.from({length:6400},(_,i)=>clamp(structure(i)+rnd()*.8)),noisy=Array.from({length:6400},(_,i)=>clamp(structure(i)+rnd()*.8)),other=Array.from({length:6400},(_,i)=>clamp(30*Math.sin((i%80-Math.floor(i/80))*.93)+20*Math.cos(Math.floor(i/80)*.39)+rnd()*.8));assert(compare(sample(1,pattern),sample(2,noisy)).ok);assert(!compare(sample(1,pattern),sample(2,other)).ok)});

test('legacy and composite templates cannot cross-match',()=>{assert(!compare({...sample(1),version:9},sample(2)).ok);assert(compare({...sample(1),version:9},{...sample(2),version:9}).ok)});
