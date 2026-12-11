import {randomBytes,scrypt as rawScrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(rawScrypt);
export const tokenHash=t=>createHash('sha256').update(t).digest('hex');
export const newToken=()=>randomBytes(32).toString('hex');
export const validUsername=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{3,24}$/.test(s);
export const validPassword=s=>typeof s==='string'&&s.length>=10&&s.length<=128;
export const validAmount=n=>Number.isSafeInteger(n)&&n>=100&&n<=100000;
export async function hashPassword(password){
 const salt=randomBytes(16).toString('hex');
 const out=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return salt+':'+out.toString('hex');
}
export async function checkPassword(password,encoded){
 if(!validPassword(password)||typeof encoded!=='string')return false;
 const [salt,hex]=encoded.split(':');
 if(!/^[0-9a-f]{32}$/.test(salt||'')||!/^[0-9a-f]{128}$/.test(hex||''))return false;
 const actual=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return timingSafeEqual(actual,Buffer.from(hex,'hex'));
}
