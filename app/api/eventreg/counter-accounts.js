import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
const ok=r=>{if(r.error)throw Error(r.error.message);return r.data};
const key=()=>{const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!secret)throw Error('Counter password encryption is not configured');return createHash('sha256').update('eventreg-counter-password-v1\0'+secret).digest()};
const aad=(u)=>Buffer.from(u.event_id+':'+u.counter_id+':'+u.id);
export function sealCounterPassword(password,u){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);c.setAAD(aad(u));const encrypted=Buffer.concat([c.update(password,'utf8'),c.final()]);return ['v1',iv.toString('base64url'),c.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')}
export function openCounterPassword(cipher,u){try{const [version,iv,tag,data]=String(cipher).split('.');if(version!=='v1')throw Error();const d=createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'base64url'));d.setAAD(aad(u));d.setAuthTag(Buffer.from(tag,'base64url'));return Buffer.concat([d.update(Buffer.from(data,'base64url')),d.final()]).toString('utf8')}catch{throw Error('Stored counter password cannot be revealed. Regenerate the password.')}}
const password=()=>randomBytes(9).toString('base64url');
export const namedCounter=c=>c.login_mode==='named'||/^\s*registration\s+ic(?:\s+\d+)?\s*$/i.test(c.name||'');
async function shortUsername(db){for(let i=0;i<8;i++){const name='c'+randomBytes(4).toString('hex');if(!ok(await db.from('eventreg_users').select('id').eq('username',name).maybeSingle()))return name;}throw Error('Could not allocate a unique counter username');}
export async function managedCounterUser(db,eventId,counterId){return ok(await db.from('eventreg_users').select('*').eq('event_id',eventId).eq('counter_id',counterId).eq('managed_counter',true).maybeSingle())}
export async function provisionCounter(db,c){
 if(namedCounter(c))throw Error('Registration IC counters require an assigned named account.');
 const found=await managedCounterUser(db,c.event_id,c.id);if(found)return found;
 if(c.archived)throw Error('Counter is archived');
 const name=c.name,username=await shortUsername(db),email='counter-'+randomUUID()+'@eventreg.invalid',pw=password();
 const created=ok(await db.auth.admin.createUser({email,password:pw,email_confirm:true})).user;
 const u={id:created.id,name,username,email,role:'registration',event_id:c.event_id,counter_id:c.id,managed_counter:true,active:true,must_change_password:false};
 try{u.counter_password_ciphertext=sealCounterPassword(pw,u);ok(await db.from('eventreg_users').insert(u));return u}catch(e){try{await db.auth.admin.deleteUser(created.id)}catch{}const existing=await managedCounterUser(db,c.event_id,c.id);if(existing)return existing;throw e}
}
export async function revealCounter(db,c,rotate=false){
 let u=await provisionCounter(db,c);
 if(rotate){
  const old=u.counter_password_ciphertext||'',started=Date.now(),marker='rotating:'+started+':'+randomUUID();
  if(old.startsWith('rotating:')&&started-Number(old.split(':')[1])<120000)throw Error('Password regeneration is already in progress. Try again shortly.');
  const pw=password(),cipher=sealCounterPassword(pw,u),username=/^c[0-9a-f]{8}$/.test(u.username)?u.username:await shortUsername(db);
  const locked=ok(await db.from('eventreg_users').update({active:false,session_after:Math.floor(Date.now()/1000)+1,counter_password_ciphertext:marker}).eq('id',u.id).eq('managed_counter',true).eq('counter_password_ciphertext',old).select('id').maybeSingle());
  if(!locked)throw Error('Counter credentials changed. Retry regeneration.');
  try{
   ok(await db.auth.admin.updateUserById(u.id,{password:pw}));
   ok(await db.from('eventreg_users').update({active:true,must_change_password:false,counter_password_ciphertext:cipher,username}).eq('id',u.id).eq('counter_password_ciphertext',marker).select('id').single());
  }catch(e){await db.from('eventreg_users').update({counter_password_ciphertext:'rotation-failed'}).eq('id',u.id).eq('counter_password_ciphertext',marker);throw Error('Counter password regeneration failed. Retry to reactivate the account.')}
  return {username,password:pw};
 }
 if(!u.active)throw Error('Counter account is disabled. Regenerate its password to reactivate.');
 return {username:u.username,password:openCounterPassword(u.counter_password_ciphertext,u)};
}

// Only retired, disabled generic logins on a named counter with an enabled IC
// replacement are eligible. Never remove an individual user or active login.
export async function retireAssignedCounterLogin(db,eventId,counterId){
 if(!eventId||!counterId)return {};
 try{
  const c=ok(await db.from('registration_counters').select('id,name,login_mode').eq('event_id',eventId).eq('id',counterId).eq('archived',false).maybeSingle());
  if(!c||!namedCounter(c))return {};
  const assigned=ok(await db.from('eventreg_users').select('id,expires_at').eq('event_id',eventId).eq('counter_id',counterId).eq('role','registration_ic').eq('managed_counter',false).eq('active',true));
  if(!assigned.some(u=>!u.expires_at||Date.parse(u.expires_at)>Date.now()))return {};
  const obsolete=await managedCounterUser(db,eventId,counterId);
  if(!obsolete||obsolete.active||obsolete.role!=='registration')return {};
  const removed=ok(await db.from('eventreg_users').delete().eq('id',obsolete.id).eq('event_id',eventId).eq('counter_id',counterId).eq('role','registration').eq('managed_counter',true).eq('active',false).select('id').maybeSingle());
  if(!removed)return {};
  ok(await db.auth.admin.deleteUser(obsolete.id));return {retiredLogin:true};
 }catch{return {cleanupWarning:'Assignment saved, but obsolete login cleanup could not complete. Contact Super Admin.'}}
}
