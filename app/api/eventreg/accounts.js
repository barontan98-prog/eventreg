import {createClient} from '@supabase/supabase-js';
import {namedCounter,retireAssignedCounterLogin} from './counter-accounts';
import {randomUUID} from 'node:crypto';
import {BUILTIN,validPermissions,eventAccess,isEventManager,isSuperAdmin} from '../../access-model';
const ok=r=>{if(r.error)throw Error(r.error.message);return r.data};
const str=(v,n=200)=>String(v??'').trim().slice(0,n);
const fail=(m,s=400)=>Response.json({error:m},{status:s});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safe=p=>({id:p.id,name:p.name,username:p.username,email:p.email?.endsWith('@eventreg.invalid')?undefined:p.email,role:p.role,event_ids:p.event_ids||[],event_id:p.event_id,counter_id:p.counter_id,usher_id:p.usher_id,zone_id:p.zone_id,active:p.active,expires_at:p.expires_at,must_change_password:p.must_change_password,managed_counter:!!p.managed_counter});
export async function roleInfo(db,role){return Object.hasOwn(BUILTIN,role)?BUILTIN[role]:ok(await db.from('eventreg_roles').select('name,permissions').eq('id',role).maybeSingle())}
async function profile(db,id){const p=ok(await db.from('eventreg_users').select('*').eq('id',id).maybeSingle());if(!p||!p.active||p.expires_at&&Date.parse(p.expires_at)<=Date.now()||!isEventManager(p)&&!p.event_id)return null;if(p.managed_counter){if(p.role!=='registration'||!p.counter_id||!p.event_id)return null;const c=ok(await db.from('registration_counters').select('id,name,login_mode').eq('event_id',p.event_id).eq('id',p.counter_id).eq('archived',false).maybeSingle());if(!c||namedCounter(c))return null;}const r=await roleInfo(db,p.role);if(!r)return null;const event_ids=p.role==='coordinator'?ok(await db.from('eventreg_coordinator_events').select('event_id').eq('user_id',p.id)).map(x=>x.event_id).sort():[];return {...p,event_ids,role_name:r.name,permissions:r.permissions}}
export async function accountActor(db,key){if(!key.startsWith('acct:'))return null;const token=key.slice(5);if(token.length>8192)return null;const r=await db.auth.getUser(token);if(r.error||!r.data?.user)return null;const p=await profile(db,r.data.user.id);if(!p)return null;let iat;try{iat=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).iat}catch{return null}if(!Number.isFinite(iat)||iat<(p.session_after||0))return null;return p;}
const client=()=>createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const newPassword=v=>{if(typeof v!=='string'||v.length<12||v.length>128)throw Error('Password must contain 12–128 characters');return v};
// Supabase password authentication needs an email identity. Generate a unique
// reserved-domain alias on the server; it is not a mailbox or user input.
async function identity(db,b){
 const name=str(b.name),username=String(b.username??'').trim().toLowerCase();
 if(!name||!/^[a-z0-9._-]{3,64}$/.test(username))throw Error('Provide a name and username (3–64 letters, numbers, dots, underscores or hyphens)');
 if(ok(await db.from('eventreg_users').select('id').eq('username',username).maybeSingle()))throw Error('Username already exists');
 return {name,username,email:'user-'+randomUUID()+'@eventreg.invalid'};
}
async function assigned(db,b){const role=str(b.role,100),r=await roleInfo(db,role);if(!r)throw Error('Unknown role');if(['coordinator','super_admin'].includes(role))return {role,event_id:null,counter_id:null,usher_id:null,zone_id:'',expires_at:null};const event_id=b.event_id;if(!uuid.test(event_id||''))throw Error('Select assigned event');const e=ok(await db.from('events').select('id,seating_layout').eq('id',event_id).single());const counter_id=r.permissions.includes('Attendance:view')?b.counter_id||null:null,usher_id=r.permissions.includes('Usher Dashboard:view')?b.usher_id||null:null,zone_id=r.permissions.includes('Usher Dashboard:view')?str(b.zone_id,80):'';if(counter_id){if(!uuid.test(counter_id))throw Error('Invalid counter');const c=ok(await db.from('registration_counters').select('id,name,login_mode').eq('event_id',event_id).eq('id',counter_id).eq('archived',false).single());if(namedCounter(c)&&role!=='registration_ic')throw Error('Select a named Registration IC account for this counter')}if(usher_id){if(!uuid.test(usher_id))throw Error('Invalid usher');ok(await db.from('event_ushers').select('id').eq('event_id',event_id).eq('id',usher_id).eq('active',true).single())}if(zone_id&&!(e.seating_layout?.targets||[]).some(t=>t.id===zone_id&&t.type==='zone'))throw Error('Invalid zone');if(role==='registration'&&!counter_id)throw Error('Select assigned registration counter');if(role==='usher'&&!usher_id)throw Error('Select assigned usher station');const expires_at=b.expires_at?new Date(b.expires_at).toISOString():null;if(expires_at&&Date.parse(expires_at)<=Date.now())throw Error('Expiry must be in the future');return {role,event_id,counter_id,usher_id,zone_id,expires_at}}
export async function accountAction(db,a,b,key,actor,bootstrapKey){
 if(a==='accountStatus'){const {count,error}=await db.from('eventreg_users').select('id',{count:'exact',head:true}).in('role',['super_admin','coordinator']);if(error)throw Error(error.message);return Response.json({setupRequired:!count})}
 if(a==='accountLogin'){const login=str(b.login,254).toLowerCase();if(typeof b.password!=='string'||b.password.length>128)return fail('Invalid username or password',401);const col=login.includes('@')?'email':'username';const p=ok(await db.from('eventreg_users').select('id,email').eq(col,login).maybeSingle());if(!p)return fail('Invalid username or password',401);const r=await client().auth.signInWithPassword({email:p.email,password:b.password});if(r.error||!r.data.session)return fail('Invalid username or password',401);const session=r.data.session,active=await accountActor(db,'acct:'+session.access_token);if(!active)return fail('Account disabled, expired, unassigned or session revoked. If you just changed your password, retry in a moment.',403);return Response.json({key:'acct:'+session.access_token,profile:{...safe(active),permissions:active.permissions,role_name:active.role_name},expires_at:session.expires_at});}
 if(a==='accountBootstrap'){if(!bootstrapKey)return fail('Invalid setup key',403);const id=await identity(db,b),password=newPassword(b.password);const {count,error}=await db.from('eventreg_users').select('id',{count:'exact',head:true}).in('role',['super_admin','coordinator']);if(error)throw Error(error.message);if(count)return fail('Setup already completed',403);const u=ok(await db.auth.admin.createUser({email:id.email,password,email_confirm:true})).user;try{ok(await db.rpc('eventreg_bootstrap',{profile:{id:u.id,...id}}))}catch(e){await db.auth.admin.deleteUser(u.id);throw e}return Response.json({ok:true});}
 if(!actor)return fail('Sign in again',401);
 if(a==='accountMe')return Response.json({...safe(actor),permissions:actor.permissions,role_name:actor.role_name});
 if(a==='accountLogout'){if(actor.managed_counter){try{await db.auth.admin.signOut(key.slice(5),'local')}catch{}return Response.json({ok:true})}ok(await db.from('eventreg_users').update({session_after:Math.floor(Date.now()/1000)+1}).eq('id',actor.id));try{await db.auth.admin.signOut(key.slice(5),'global')}catch{}return Response.json({ok:true})}
 if(a==='accountPassword'){if(actor.managed_counter)return fail('Counter passwords are managed by registration management.',403);const password=newPassword(b.password);if(typeof b.current!=='string'||b.current.length>128)return fail('Current password required');const r=await client().auth.signInWithPassword({email:actor.email,password:b.current});if(r.error)return fail('Incorrect current password',403);ok(await db.from('eventreg_users').update({must_change_password:true,session_after:Math.floor(Date.now()/1000)+1}).eq('id',actor.id));ok(await db.auth.admin.updateUserById(actor.id,{password}));ok(await db.from('eventreg_users').update({must_change_password:false}).eq('id',actor.id));return Response.json({ok:true});}
 if(actor.must_change_password)return fail('Change your temporary password first',403);
 if(!isEventManager(actor))return fail('Event management permission required',403);
 const global=isSuperAdmin(actor),scope=actor.event_ids||[];
 const permittedEvent=id=>global||eventAccess(actor,id);
 const manageable=u=>global||!!u&&!isEventManager(u)&&permittedEvent(u.event_id);
 if(['accountRoleSave','accountRoleDelete','accountCoordinatorEvents'].includes(a)&&!global)return fail('Super Admin only',403);
 if(a==='accountUsers'){
  let usersQuery=db.from('eventreg_users').select('*').order('name'),countersQuery=db.from('registration_counters').select('id,name'),ushersQuery=db.from('event_ushers').select('id,name');
  if(!global&&scope.length){usersQuery=usersQuery.in('event_id',scope);countersQuery=countersQuery.in('event_id',scope);ushersQuery=ushersQuery.in('event_id',scope);}
  const users=global||scope.length?ok(await usersQuery).filter(manageable):[],roles=ok(await db.from('eventreg_roles').select('*').order('name')),counters=global||scope.length?ok(await countersQuery):[],ushers=global||scope.length?ok(await ushersQuery):[],memberships=global?ok(await db.from('eventreg_coordinator_events').select('user_id,event_id')):[];
  return Response.json({users:users.map(u=>({...safe(u),event_ids:memberships.filter(x=>x.user_id===u.id).map(x=>x.event_id).sort(),counter_name:counters.find(c=>c.id===u.counter_id)?.name||'',usher_name:ushers.find(c=>c.id===u.usher_id)?.name||''})),roles,defaults:BUILTIN});
 }
 if(a==='accountCoordinatorEvents'){
  if(!uuid.test(b.id||'')||!Array.isArray(b.event_ids)||b.event_ids.length>1000||b.event_ids.some(x=>!uuid.test(x)))throw Error('Invalid event assignment');
  ok(await db.rpc('eventreg_assign_coordinator_events',{uid:b.id,eids:[...new Set(b.event_ids)]}));return Response.json({ok:true});
 }
 if(a==='accountCreate'){
  if(!global&&(isEventManager({role:str(b.role,100)})||!permittedEvent(b.event_id)))return fail('Cannot create this account or assign it to this event',403);
  const id=await identity(db,b),assignment=await assigned(db,b),password=newPassword(b.password);const u=ok(await db.auth.admin.createUser({email:id.email,password,email_confirm:true})).user;
  try{ok(await db.from('eventreg_users').insert({id:u.id,...id,...assignment,active:b.active!==false,must_change_password:true}))}catch(e){await db.auth.admin.deleteUser(u.id);throw e}return Response.json({ok:true,...(assignment.role==='registration_ic'&&b.active!==false?await retireAssignedCounterLogin(db,assignment.event_id,assignment.counter_id):{})});
 }
 if(a==='accountUpdate'){
  if(!uuid.test(b.id||''))throw Error('Invalid user');const previous=ok(await db.from('eventreg_users').select('*').eq('id',b.id).single());
  if(previous.managed_counter)return fail('Manage this generic account from Registration Counters.',403);if(!manageable(previous)||!global&&(isEventManager({role:str(b.role,100)})||!permittedEvent(b.event_id)))return fail('Cannot manage this account or assign it to this event',403);
  const assignment=await assigned(db,b),name=str(b.name);if(!name)throw Error('Name required');
  if(b.id===actor.id&&(assignment.role!=='super_admin'||b.active===false))throw Error('You cannot remove your own Super Admin access');
  let q=db.from('eventreg_users').update({...assignment,name,active:b.active!==false,...(b.id===actor.id?{}:{session_after:Math.floor(Date.now()/1000)+1})}).eq('id',previous.id);
  if(!global)q=q.eq('role',previous.role).eq('event_id',previous.event_id);
  ok(await q.select('id').single());return Response.json({ok:true,...(assignment.role==='registration_ic'&&b.active!==false?await retireAssignedCounterLogin(db,assignment.event_id,assignment.counter_id):{})});
 }
 if(a==='accountAssignIC'){
  if(!uuid.test(b.id||'')||!uuid.test(b.event||'')||!uuid.test(b.counter_id||'')||!permittedEvent(b.event))return fail('Invalid or unauthorised assignment',403);
  const c=ok(await db.from('registration_counters').select('id,name,login_mode').eq('event_id',b.event).eq('id',b.counter_id).eq('archived',false).maybeSingle());
  if(!c||!namedCounter(c))return fail('Select a Registration IC counter',400);
  const u=ok(await db.from('eventreg_users').update({counter_id:c.id,session_after:Math.floor(Date.now()/1000)+1}).eq('id',b.id).eq('event_id',b.event).eq('role','registration_ic').eq('managed_counter',false).eq('active',true).select('id').maybeSingle());
  if(!u)return fail('Select an enabled Registration IC user assigned to this event',403);
  return Response.json({ok:true,...await retireAssignedCounterLogin(db,b.event,c.id)});
 }
 if(a==='accountDelete'){
  if(!uuid.test(b.id||'')||b.id===actor.id)return fail('You cannot delete your own account',403);
  const previous=ok(await db.from('eventreg_users').select('*').eq('id',b.id).maybeSingle());
  if(!previous||!manageable(previous)||previous.role==='super_admin'||previous.managed_counter)return fail('Cannot delete this account. Super Admin and generic counter accounts are protected.',403);
  // Remove the authorised profile first so its JWT cannot authorise requests after deletion.
  let q=db.from('eventreg_users').delete().eq('id',previous.id).eq('role',previous.role).eq('managed_counter',false);
  if(!global)q=q.eq('event_id',previous.event_id);
  if(!ok(await q.select('id').maybeSingle()))return fail('Account changed; refresh and retry',409);
  const deleted=await db.auth.admin.deleteUser(previous.id);
  if(deleted.error)throw Error('User access was removed, but authentication cleanup failed. Contact Super Admin.');
  return Response.json({ok:true});
 }
 if(a==='accountReset'||a==='accountRevoke'){
  if(!uuid.test(b.id||''))throw Error('Invalid user');if(b.id===actor.id)throw Error('Use My Account for your own password');
  const previous=ok(await db.from('eventreg_users').select('id,role,event_id,managed_counter').eq('id',b.id).single());if(!manageable(previous))return fail('Cannot manage this account',403);if(previous.managed_counter&&a==='accountReset')return fail('Regenerate this generic password from Registration Counters.',403);
  const password=a==='accountReset'?newPassword(b.password):null;let q=db.from('eventreg_users').update({session_after:Math.floor(Date.now()/1000)+1,...(a==='accountReset'?{must_change_password:true}:{})}).eq('id',b.id);
  if(!global)q=q.eq('role',previous.role).eq('event_id',previous.event_id);
  if(!ok(await q.select('id').single()))throw Error('Account changed; refresh and retry');if(password)ok(await db.auth.admin.updateUserById(b.id,{password}));return Response.json({ok:true});
 }
 if(a==='accountRoleSave'){const name=str(b.name,80),permissions=b.permissions;if(!name||!Array.isArray(permissions)||permissions.some(p=>!validPermissions.has(p)||!permissions.includes(p.split(':')[0]+':view')))throw Error('Invalid role');const id=b.id||'custom_'+crypto.randomUUID();if(!/^custom_[a-f0-9-]{36}$/.test(id))throw Error('Built-in roles cannot be modified');ok(await db.from('eventreg_roles').upsert({id,name,permissions:[...new Set(permissions)]}));return Response.json({ok:true});}
 if(a==='accountRoleDelete'){if(!/^custom_[a-f0-9-]{36}$/.test(b.id||''))throw Error('Built-in roles cannot be removed');const {count,error}=await db.from('eventreg_users').select('id',{count:'exact',head:true}).eq('role',b.id);if(error)throw Error(error.message);if(count)throw Error('Reassign users before deleting role');ok(await db.from('eventreg_roles').delete().eq('id',b.id));return Response.json({ok:true});}
 if(a==='accountLinks'){if(!permittedEvent(b.event))return fail('Not authorised for this event',403);if(!uuid.test(b.event||'')||typeof b.enabled!=='boolean')throw Error('Invalid event link setting');ok(await db.from('events').update({allow_station_links:b.enabled}).eq('id',b.event).select('id').single());return Response.json({ok:true});}
 if(a==='accountActivity'){if(!global&&!scope.length)return Response.json([]);let q=db.from('eventreg_user_activity').select('*').order('recorded_at',{ascending:false}).limit(200);if(!global)q=q.in('event_id',scope);return Response.json(ok(await q));}
 if(a==='accountAssignments'){if(!permittedEvent(b.event))return fail('Not authorised for this event',403);if(!uuid.test(b.event||''))throw Error('Invalid event');const e=ok(await db.from('events').select('seating_layout').eq('id',b.event).single());return Response.json({counters:ok(await db.from('registration_counters').select('id,name,login_mode').eq('event_id',b.event).eq('archived',false)),ushers:ok(await db.from('event_ushers').select('id,name').eq('event_id',b.event).eq('active',true)),zones:(e.seating_layout?.targets||[]).filter(t=>t.type==='zone').map(t=>({id:t.id,name:t.label}))});}
 return fail('Unknown account action');
}

