import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {newToken,tokenHash,validUsername,validPassword,validAmount,hashPassword,checkPassword} from './security.mjs';
const {Pool}=pg;
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:5});
const production=process.env.NODE_ENV==='production';
await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const app=express();if(production)app.set('trust proxy',1);
app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'","https://cdn.jsdelivr.net","'wasm-unsafe-eval'"],styleSrc:["'self'"],connectSrc:["'self'","https://cdn.jsdelivr.net","https://storage.googleapis.com"],workerSrc:["'self'","blob:"],imgSrc:["'self'","data:"],objectSrc:["'none'"],frameAncestors:["'none'"]}},crossOriginEmbedderPolicy:false}));
app.use((req,res,next)=>{res.set('Permissions-Policy','camera=(self), microphone=(), geolocation=()');next()});
app.use(express.json({limit:'12kb'}));
app.use('/api',rateLimit({windowMs:60000,limit:90,standardHeaders:'draft-7',legacyHeaders:false}));
const authLimit=rateLimit({windowMs:600000,limit:12,standardHeaders:'draft-7',legacyHeaders:false});
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('X-PalmPay-Request')!=='1')return res.status(403).json({error:'Request rejected'});next()});
const cookieName='pp_session';
const cookieOptions={httpOnly:true,secure:production,sameSite:'strict',path:'/'};
const publicUser=u=>({id:u.id,username:u.username,displayName:u.display_name,role:u.role,balance:u.balance,enrolled:u.enrolled});
function cookie(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||''}
async function auth(req,res,next){const t=cookie(req);if(!/^[0-9a-f]{64}$/.test(t))return res.status(401).json({error:'Sign in required'});const hash=tokenHash(t);const {rows}=await pool.query('SELECT u.*, s.token_hash FROM pp_sessions s JOIN pp_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[hash]);if(!rows.length)return res.status(401).json({error:'Session expired'});req.user=rows[0];req.sessionHash=hash;next()}
async function signIn(req,res,u){const old=cookie(req);if(/^[0-9a-f]{64}$/.test(old))await pool.query('DELETE FROM pp_sessions WHERE token_hash=$1',[tokenHash(old)]);await pool.query('DELETE FROM pp_sessions WHERE expires_at<=now()');const token=newToken();await pool.query("INSERT INTO pp_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[tokenHash(token),u.id]);res.cookie(cookieName,token,{...cookieOptions,maxAge:8*60*60*1000});res.json({user:publicUser(u)})}
app.get('/health',async(req,res)=>{await pool.query('SELECT 1');res.json({status:'ok',mode:'demo'})});
app.post('/api/register',authLimit,async(req,res)=>{const {username,password}=req.body||{};if(!validUsername(username)||!validPassword(password))return res.status(400).json({error:'Use 3–24 letters/numbers and a unique demo password of 10+ characters.'});const name=username.toLowerCase();try{const {rows}=await pool.query('INSERT INTO pp_users(id,username,display_name,password_hash) VALUES($1,$2,$3,$4) RETURNING *',[randomUUID(),name,username,await hashPassword(password)]);await signIn(req,res,rows[0])}catch(e){if(e.code==='23505')return res.status(409).json({error:'Username already registered'});throw e}});
app.post('/api/login',authLimit,async(req,res)=>{const {username,password}=req.body||{};if(!validUsername(username)||!validPassword(password))return res.status(401).json({error:'Invalid username or password'});const {rows}=await pool.query('SELECT * FROM pp_users WHERE username=$1',[username.toLowerCase()]);if(!rows.length||!await checkPassword(password,rows[0].password_hash))return res.status(401).json({error:'Invalid username or password'});await signIn(req,res,rows[0])});
app.post('/api/logout',auth,async(req,res)=>{await pool.query('DELETE FROM pp_sessions WHERE token_hash=$1',[req.sessionHash]);res.clearCookie(cookieName,cookieOptions).json({ok:true})});
app.get('/api/me',auth,(req,res)=>res.json({user:publicUser(req.user)}));
app.patch('/api/profile',auth,async(req,res)=>{const n=req.body?.displayName;if(typeof n!=='string'||!n.trim()||n.trim().length>64)return res.status(400).json({error:'Display name must contain 1–64 characters'});const {rows}=await pool.query('UPDATE pp_users SET display_name=$1 WHERE id=$2 RETURNING *',[n.trim(),req.user.id]);res.json({user:publicUser(rows[0])})});
app.get('/api/dashboard',auth,async(req,res)=>{const {rows:[stats]}=await pool.query('SELECT count(*)::int AS count,coalesce(sum(amount),0)::int AS spent FROM pp_transactions WHERE user_id=$1',[req.user.id]);const {rows:[scans]}=await pool.query('SELECT count(*)::int AS attempts,count(*) FILTER(WHERE accepted)::int AS accepted FROM pp_verifications WHERE user_id=$1',[req.user.id]);res.json({user:publicUser(req.user),stats,scans})});
app.get('/api/transactions',auth,async(req,res)=>{const page=Math.max(1,Math.min(10000,parseInt(req.query.page,10)||1));const term=typeof req.query.q==='string'?req.query.q.slice(0,80):'';const {rows}=await pool.query("SELECT id,amount,merchant,created_at FROM pp_transactions WHERE user_id=$1 AND merchant ILIKE '%'||$2||'%' ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET $3",[req.user.id,term,(page-1)*20]);res.json({items:rows.slice(0,20),hasMore:rows.length>20,page})});
async function setEnrollment(req,res,enrolled){
 const c=await pool.connect();try{
  await c.query('BEGIN');
  const {rows}=await c.query('UPDATE pp_users SET enrolled=$1 WHERE id=$2 RETURNING enrolled',[enrolled,req.user.id]);
  if(!rows.length){await c.query('ROLLBACK');return res.status(404).json({error:'Account not found'});}
  await c.query('UPDATE pp_verifications SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[req.user.id]);
  await c.query('COMMIT');res.json({ok:true,enrolled:rows[0].enrolled});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
app.post('/api/enrollment',auth,async(req,res)=>{if(req.body?.enrolled!==true)return res.status(400).json({error:'Enrollment confirmation required'});await setEnrollment(req,res,true);});
app.delete('/api/enrollment',auth,async(req,res)=>{await setEnrollment(req,res,false);});
// Browser reports experimental match; this is NOT a trusted identity proof.
// The password-authenticated session is the real authorization boundary for virtual credits.
app.delete('/api/verification',auth,async(req,res)=>{const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT id FROM pp_users WHERE id=$1 FOR UPDATE',[req.user.id]);await c.query('UPDATE pp_verifications SET used_at=now() WHERE session_hash=$1 AND used_at IS NULL',[req.sessionHash]);await c.query('COMMIT');res.json({ok:true})}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}});
app.post('/api/verify',auth,async(req,res)=>{if(!req.user.enrolled)return res.status(409).json({error:'Enroll a palm first'});if(typeof req.body?.accepted!=='boolean')return res.status(400).json({error:'Invalid scan result'});const id=randomUUID(),accepted=req.body.accepted;const c=await pool.connect();try{await c.query('BEGIN');const {rows}=await c.query('SELECT enrolled FROM pp_users WHERE id=$1 FOR UPDATE',[req.user.id]);if(!rows[0]?.enrolled){await c.query('ROLLBACK');return res.status(409).json({error:'Enroll a palm first'})}await c.query('UPDATE pp_verifications SET used_at=now() WHERE session_hash=$1 AND used_at IS NULL',[req.sessionHash]);await c.query("INSERT INTO pp_verifications(id,user_id,session_hash,accepted,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 seconds')",[id,req.user.id,req.sessionHash,accepted]);await c.query('COMMIT');res.json({accepted,ticket:accepted?id:null})}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}});
app.post('/api/pay',auth,async(req,res)=>{const {amount,ticket,merchant}=req.body||{};if(!validAmount(amount)||typeof ticket!=='string'||!/^[0-9a-f-]{36}$/.test(ticket)||typeof merchant!=='string'||!merchant.trim()||merchant.length>80)return res.status(400).json({error:'Invalid demo payment'});const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT id FROM pp_users WHERE id=$1 FOR UPDATE',[req.user.id]);const t=await c.query('SELECT id FROM pp_verifications WHERE id=$1 AND user_id=$2 AND session_hash=$3 AND accepted=true AND used_at IS NULL AND expires_at>now() FOR UPDATE',[ticket,req.user.id,req.sessionHash]);if(!t.rowCount){await c.query('ROLLBACK');return res.status(403).json({error:'Fresh accepted verification required'})}const u=await c.query('UPDATE pp_users SET balance=balance-$1 WHERE id=$2 AND balance>=$1 AND enrolled=true RETURNING balance',[amount,req.user.id]);if(!u.rowCount){await c.query('ROLLBACK');return res.status(409).json({error:'Insufficient virtual balance or enrollment removed'})}const id=randomUUID();await c.query('INSERT INTO pp_transactions(id,user_id,amount,merchant) VALUES($1,$2,$3,$4)',[id,req.user.id,amount,merchant.trim()]);await c.query('UPDATE pp_verifications SET used_at=now() WHERE id=$1',[ticket]);await c.query('COMMIT');res.json({id,balance:u.rows[0].balance})}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}});
app.get('/api/admin/summary',auth,async(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'Administrator required'});const {rows:[stats]}=await pool.query('SELECT (SELECT count(*)::int FROM pp_users) users,(SELECT count(*)::int FROM pp_transactions) transactions');res.json(stats)});
app.delete('/api/account',auth,authLimit,async(req,res)=>{if(!await checkPassword(req.body?.password,req.user.password_hash))return res.status(403).json({error:'Incorrect password'});await pool.query('DELETE FROM pp_users WHERE id=$1',[req.user.id]);res.clearCookie(cookieName,cookieOptions).json({ok:true})});
app.use('/api',(req,res)=>res.status(404).json({error:'Not found'}));
app.use(express.static(fileURLToPath(new URL('../public',import.meta.url)),{maxAge:0}));
app.use((err,req,res,next)=>{console.error('Request failed',err.code||err.name);if(res.headersSent)return next(err);res.status(500).json({error:'Request failed. Please retry.'})});
const port=Number(process.env.PORT||3000);const server=app.listen(port,process.env.HOST||'0.0.0.0',()=>console.log('PalmPay premium demo listening on '+port));
process.on('SIGTERM',()=>server.close(()=>pool.end()));
