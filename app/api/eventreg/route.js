import {validateLayout} from '../../seating-model';
import {normaliseSettings} from '../../sitrep-model';
import {attendanceContact} from '../../attendance-model';
import {createClient} from '@supabase/supabase-js';
import {nameKey,fileKey,selectAsset,numberKey,artworkKey} from '../../ticket-model';
import {timingSafeEqual,randomBytes,createHash} from 'node:crypto';
export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str=(v,n=200)=>String(v??'').trim().slice(0,n);
const equal=(a,b)=>{if(!a||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const ok=(r)=>{if(r.error)throw Error(r.error.message);return r.data};
const fail=(message,status=400)=>Response.json({error:message},{status});
const safeEvent=e=>({id:e.id,name:e.name,venue:e.venue,event_date:e.event_date,fields:e.fields,quota:e.quota,public_open:e.public_open,trainee_open:e.trainee_open,inviter_label:e.inviter_label,organisation_mode:e.organisation_mode});
const guestInput=(g,e,category)=>{const name=str(g.name);if(!name)throw Error('Guest name required');if(!e.categories.includes(category))throw Error('Invalid category');if(e.organisation_mode==='required'&&!str(g.organisation))throw Error('Organisation is required');const details={};for(const f of e.fields||[]){const v=str(g.details?.[f.id||f.label]??g.details?.[f.legacyLabel||f.label],500);if(f.required&&!v)throw Error(f.label+' is required');if(v&&['select','radio','checkbox'].includes(f.type)){const values=f.type==='checkbox'?v.split(' | '):[v];if(values.some(x=>!(f.options||[]).includes(x)))throw Error('Invalid option for '+f.label)}if(v&&f.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))throw Error(f.label+' must be a valid email');if(v&&f.type==='tel'&&!/^[+0-9() .-]{5,40}$/.test(v))throw Error(f.label+' must be a valid phone number');if(v&&f.type==='number'&&!Number.isFinite(Number(v)))throw Error(f.label+' must be a number');details[f.id||f.label]=v}return {event_id:e.id,name,category,organisation:e.organisation_mode==='hidden'?'':str(g.organisation),seat:str(g.seat,40),details}};
async function all(db,table,eid){let rows=[];for(let i=0;;i+=500){const r=ok(await db.from(table).select('*').eq('event_id',eid).order('id').range(i,i+499));rows.push(...r);if(r.length<500)return rows}}
export async function POST(req){try{
 const b=await req.json(),a=b.action,key=req.headers.get('x-eventreg-key')||'',admin=equal(key,process.env.EVENTREG_ADMIN_SECRET),staff=admin||equal(key,process.env.EVENTREG_COUNTER_SECRET);
 if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return fail('Database not configured. See README.',503);
 const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 if(a==='login')return staff?Response.json({role:admin?'admin':'counter'}):fail('Invalid access key',401);
 if(a==='events'){if(!staff)return fail('Not authorised',401);return Response.json(ok(await db.from('events').select('*').order('created_at',{ascending:false})).map(({seating_layout,...event})=>event));}
 if(a==='create'){if(!admin)return fail('Not authorised',401);if(!str(b.name))throw Error('Event name required');return Response.json(ok(await db.from('events').insert({name:str(b.name),venue:str(b.venue),event_date:str(b.event_date)}).select().single()));}
 if(!uuid.test(b.event||''))return fail('Invalid event');
 const e=ok(await db.from('events').select('*').eq('id',b.event).single());
 if(a==='publicEvent')return Response.json(safeEvent(e));
 if(a==='inviters'){if(!e.public_open&&!e.trainee_open)throw Error('Registration closed');const ts=await all(db,'trainees',e.id);return Response.json(ts.map(({id,name})=>({id,name})));}
 if(a==='inviterInfo'){if(!e.public_open&&!e.trainee_open)throw Error('Registration closed');if(!uuid.test(b.inviter||''))throw Error('Select inviter');const t=ok(await db.from('trainees').select('id,quota').eq('event_id',e.id).eq('id',b.inviter).single());const {count,error}=await db.from('guests').select('id',{count:'exact',head:true}).eq('event_id',e.id).eq('trainee_id',t.id);if(error)throw Error(error.message);return Response.json({remaining:Math.max(0,(t.quota??e.quota)-count)});}
 if(a==='publicRegister'||a==='traineeRegister'){const kind=e.public_open?'guest':'trainee';if(!e.public_open&&!e.trainee_open)throw Error('Registration closed');if(!uuid.test(b.inviter||'')||!Array.isArray(b.guests)||b.guests.length<1||b.guests.length>100)throw Error('Select an inviter and enter guest details');const configured=kind==='guest'?e.self_category:e.invited_category;const preferred=kind==='guest'?'General':'Trainee Guest';const category=e.categories.includes(configured)?configured:e.categories.includes(preferred)?preferred:e.categories[0];const entries=b.guests.map(g=>guestInput(g,e,category));const template=ok(await db.from('ticket_templates').select('config').eq('event_id',e.id).maybeSingle());const r=ok(await db.rpc('register_invited_guests',{eid:e.id,inviter:b.inviter,entries,form_kind:kind}));return Response.json({passes:r.map(({id,token,name,category,organisation,seat})=>({id,token,name,category,organisation,seat})),template:template?.config?{available:true}:null});}
 if(a==='ticketFor'){
  if(!uuid.test(b.token||''))return fail('Invalid ticket',404);
  const g=ok(await db.from('guests').select('name,trainee_id').eq('event_id',e.id).eq('token',b.token).maybeSingle());if(!g)return fail('Invalid ticket',404);
  const r=ok(await db.from('ticket_templates').select('config').eq('event_id',e.id).maybeSingle());const c=r?.config;if(!c)return fail('No ticket template configured',404);if(!c.pages)return Response.json(c);
  const t=g.trainee_id?ok(await db.from('trainees').select('name,artwork_number').eq('event_id',e.id).eq('id',g.trainee_id).maybeSingle()):null;
  const pages=[];for(const p of c.pages){const asset=selectAsset(p,g,t);const row=ok(await db.from('ticket_artwork').select('image_data').eq('event_id',e.id).eq('id',asset).single());pages.push({image:row.image_data,qr:p.qr});}return Response.json({pages});
 }
 const attendanceGuest=(g,names)=>({id:g.id,counter_id:g.counter_id,name:g.name,category:g.category,organisation:g.organisation,seat:(e.seating_layout?.targets||[]).find(t=>t.id===g.seating_target)?.label||g.seat,seating_target:g.seating_target,seated_at:g.arrived_at?g.seated_at:null,arrived_at:g.arrived_at,counter:g.counter,arrival_method:g.arrival_method,inviter_name:names.get(g.trainee_id)||'',phone:attendanceContact(e,g,'phone'),car_plate:attendanceContact(e,g,'car_plate')});
 const hash=v=>createHash('sha256').update(v).digest('hex');
 const counterPublic=c=>({id:c.id,name:c.name,personnel:c.personnel,categories:c.categories,status:c.status,last_seen:c.last_seen,archived:c.archived});
 if(a==='counterSession'||a==='counterScan'){
  if(!uuid.test(b.counter_id||'')||!key||key.length>128)return fail('Invalid counter credentials',401);
  const digest=hash(key),c=ok(await db.from('registration_counters').select('*').eq('id',b.counter_id).eq('event_id',e.id).eq('credential_hash',digest).eq('archived',false).maybeSingle());
  if(!c)return fail('Invalid or revoked counter link',401);
  if(a==='counterSession'){
   const touched=ok(await db.from('registration_counters').update({last_seen:new Date().toISOString()}).eq('id',c.id).eq('credential_hash',digest).eq('archived',false).select().maybeSingle());if(!touched)return fail('Counter link revoked',401);
   const roster=await all(db,'trainees',e.id),names=new Map(roster.map(t=>[t.id,t.name])),rows=await all(db,'guests',e.id);
   return Response.json({counter:counterPublic(touched),event:safeEvent(e),expected:rows.length,arrived:rows.filter(g=>g.arrived_at).length,own:rows.filter(g=>g.arrived_at&&g.counter_id===c.id).length,rows:touched.status==='Open'?rows.filter(g=>!touched.categories.length||touched.categories.includes(g.category)).map(g=>attendanceGuest(g,names)):[]});
  }
  let token=b.token,method=b.method==='Manual'?'Manual':'QR';if(method==='Manual'){if(!uuid.test(b.id||''))return fail('Invalid guest');const g=ok(await db.from('guests').select('token').eq('event_id',e.id).eq('id',b.id).maybeSingle());token=g?.token;}
  if(!uuid.test(token||''))return Response.json({status:'invalid'});
  const r=ok(await db.rpc('counter_checkin',{eid:e.id,cid:c.id,secret_hash:digest,tok:token,method}));
  if(r.guest){const t=r.guest.trainee_id?ok(await db.from('trainees').select('id,name').eq('event_id',e.id).eq('id',r.guest.trainee_id).maybeSingle()):null;r.guest=attendanceGuest(r.guest,new Map(t?[[t.id,t.name]]:[]));}return Response.json(r);
 }
 if(['usherSession','usherLookup','usherSearch','usherMark'].includes(a)){
  if(!uuid.test(b.usher_id||'')||!key||key.length>128)return fail('Invalid usher credentials',401);
  const u=ok(await db.from('event_ushers').select('id,name,entrance').eq('event_id',e.id).eq('id',b.usher_id).eq('active',true).eq('credential_hash',hash(key)).maybeSingle());if(!u)return fail('Invalid or revoked usher link',401);
  if(a==='usherSession')return Response.json({usher:u,event:{id:e.id,name:e.name},layout:e.seating_layout});
  const roster=await all(db,'trainees',e.id),names=new Map(roster.map(t=>[t.id,t.name]));
  const safe=g=>{if(!g)return null;const {id,name,category,seat,seating_target,seated_at,arrived_at,inviter_name}=attendanceGuest(g,names);return {id,name,category,seat,seating_target,seated_at,arrived_at,inviter_name}};
  if(a==='usherSearch'){const q=str(b.query,100).toLowerCase();if(q.length<2)throw Error('Enter at least two characters');return Response.json((await all(db,'guests',e.id)).map(safe).filter(g=>[g.name,g.inviter_name,g.seat].join(' ').toLowerCase().includes(q)).slice(0,50));}
  if(a==='usherMark'){if(!uuid.test(b.id||'')||typeof b.marked!=='boolean')throw Error('Invalid seating update');ok(await db.rpc('seating_mark',{eid:e.id,gid:b.id,marked:b.marked}));}
  const byId=!!b.id,value=byId?b.id:b.token;if(!uuid.test(value||''))return Response.json({guest:null,layout:e.seating_layout});
  const g=ok(await db.from('guests').select('*').eq('event_id',e.id).eq(byId?'id':'token',value).maybeSingle());return Response.json({guest:safe(g),layout:e.seating_layout});
 }
 if(!staff)return fail('Not authorised',401);
 if(['counterList','counterSave','counterRotate','counterArchive'].includes(a)){
  if(!admin)return fail('Admin only',403);
  if(a==='counterList'){const cs=await all(db,'registration_counters',e.id),gs=await all(db,'guests',e.id),logs=await all(db,'attendance_log',e.id);return Response.json({counters:cs.map(c=>({...counterPublic(c),count:gs.filter(g=>g.arrived_at&&g.counter_id===c.id).length,last_activity:logs.filter(l=>l.counter_id===c.id).reduce((v,l)=>!v||l.at>v?l.at:v,null)})),logs});}
  if(b.id&&!uuid.test(b.id))throw Error('Invalid counter');
  if(a==='counterArchive'){if(!b.id)throw Error('Select counter');ok(await db.from('registration_counters').update({archived:true,status:'Closed',last_seen:null}).eq('event_id',e.id).eq('id',b.id));return Response.json({ok:true});}
  if(a==='counterRotate'){if(!b.id)throw Error('Select counter');const secret=randomBytes(32).toString('hex');const c=ok(await db.from('registration_counters').update({credential_hash:hash(secret),last_seen:null}).eq('event_id',e.id).eq('id',b.id).eq('archived',false).select().single());return Response.json({counter:counterPublic(c),secret});}
  const name=str(b.name,80),personnel=str(b.personnel,200),status=b.status||'Closed',categories=b.categories||[];
  if(!name||!['Open','Temporarily Closed','Closed'].includes(status)||!Array.isArray(categories)||categories.some(x=>!e.categories.includes(x)))throw Error('Invalid counter configuration');
  const data={name,personnel,status,categories:[...new Set(categories)]};
  if(b.id){const c=ok(await db.from('registration_counters').update(data).eq('event_id',e.id).eq('id',b.id).eq('archived',false).select().single());return Response.json({counter:counterPublic(c)});}
  const secret=randomBytes(32).toString('hex');const c=ok(await db.from('registration_counters').insert({...data,event_id:e.id,credential_hash:hash(secret)}).select().single());return Response.json({counter:counterPublic(c),secret});
 }
 if(a==='scan'||a==='manual'){
  if(!admin){const {count,error}=await db.from('registration_counters').select('id',{count:'exact',head:true}).eq('event_id',e.id).eq('archived',false);if(error)throw Error(error.message);if(count) return fail('Use your assigned registration counter link',403);}
  let token=b.token;if(a==='manual'){if(!uuid.test(b.id||''))throw Error('Invalid guest');token=ok(await db.from('guests').select('token').eq('event_id',e.id).eq('id',b.id).single()).token;}
  if(!uuid.test(token||''))return Response.json({status:'invalid'});
  const r=ok(await db.rpc('attendance_checkin',{eid:e.id,tok:token,station:str(b.counter,80)||'Counter',method:a==='manual'?'Manual':'QR'}));
  if(r.guest){const t=r.guest.trainee_id?ok(await db.from('trainees').select('id,name').eq('event_id',e.id).eq('id',r.guest.trainee_id).maybeSingle()):null;r.guest=attendanceGuest(r.guest,new Map(t?[[t.id,t.name]]:[]));}return Response.json(r);
 }
 if(a==='list'){const rows=await all(db,'guests',e.id),roster=await all(db,'trainees',e.id),names=new Map(roster.map(t=>[t.id,t.name]));return Response.json(rows.map(g=>admin?{...g,...attendanceGuest(g,names)}:attendanceGuest(g,names)));}
 if(!admin)return fail('Admin only',403);
 if(a==='seatingGet')return Response.json(e.seating_layout||{});
 if(a==='seatingLibrary'){const list=ok(await db.from('events').select('id,name,seating_layout'));return Response.json(list.filter(v=>v.id!==e.id&&v.seating_layout?.mode&&v.seating_layout.mode!=='free').map(v=>({id:v.id,name:v.name,layout_name:v.seating_layout.name})));}
 if(a==='seatingCopy'){if(!uuid.test(b.source||''))throw Error('Invalid venue');const v=ok(await db.from('events').select('seating_layout').eq('id',b.source).single());return Response.json(v.seating_layout);}
 if(a==='seatingSave'){const layout=validateLayout(b.layout);if(layout.targets.some(t=>t.category&&!e.categories.includes(t.category)))throw Error('Unknown target category');ok(await db.rpc('seating_save_layout',{eid:e.id,layout}));return Response.json({ok:true});}
 if(a==='seatingAssign'){const entries=b.entries;if(!Array.isArray(entries)||!entries.length||entries.length>1000||entries.some(r=>!uuid.test(r.id||'')||typeof r.target!=='string'||r.target.length>80)||new Set(entries.map(r=>r.id)).size!==entries.length)throw Error('Invalid allocation batch (1–1000 distinct guests)');ok(await db.rpc('seating_assign',{eid:e.id,entries}));return Response.json({ok:true});}
 if(a==='usherList')return Response.json(ok(await db.from('event_ushers').select('id,name,entrance,active').eq('event_id',e.id).order('name')));
 if(a==='usherSave'){const name=str(b.name,100),entrance=str(b.entrance,80);if(!name||entrance&&!(e.seating_layout?.nodes||[]).some(n=>n.id===entrance&&n.kind==='entrance'))throw Error('Invalid usher configuration');const secret=randomBytes(32).toString('hex');const usher=ok(await db.from('event_ushers').insert({event_id:e.id,name,entrance,credential_hash:hash(secret)}).select('id,name,entrance,active').single());return Response.json({usher,secret});}
 if(a==='usherRotate'||a==='usherRevoke'){if(!uuid.test(b.id||''))throw Error('Invalid usher');const secret=randomBytes(32).toString('hex');const usher=ok(await db.from('event_ushers').update(a==='usherRotate'?{credential_hash:hash(secret),active:true}:{active:false}).eq('event_id',e.id).eq('id',b.id).select('id,name,entrance,active').single());return Response.json(a==='usherRotate'?{usher,secret}:{usher});}
 if(a==='sitrepSave'){const settings=normaliseSettings(b.settings);const saved=ok(await db.from('events').update({sitrep_settings:settings}).eq('id',e.id).select('sitrep_settings').single());return Response.json(saved.sitrep_settings);}
 if(a==='undoAttendance'){if(!uuid.test(b.id||''))throw Error('Invalid guest');return Response.json({undone:ok(await db.rpc('attendance_undo',{eid:e.id,gid:b.id,station:str(b.counter,80)||'Counter'}))});}
 if(a==='attendanceMapping'){const mapping={};for(const k of ['phone','car_plate']){const v=b.mapping?.[k]||'';if(v&&v!=='none'&&!(e.fields||[]).some(f=>(f.id||f.label)===v))throw Error('Invalid field mapping');mapping[k]=v;}return Response.json(ok(await db.from('events').update({attendance_fields:mapping}).eq('id',e.id).select().single()));}
 if(a==='deleteEvent'){if(b.confirmation!=='DELETE')return fail('Deletion confirmation required');ok(await db.rpc('delete_event_permanently',{eid:e.id}));return Response.json({deleted:true});}
 if(a==='deleteRecords'){
  if(!['guests','trainees'].includes(b.kind))throw Error('Invalid register');
  if(b.all!==true&&!uuid.test(b.id||''))throw Error('Invalid record');
  let query=db.from(b.kind).delete({count:'exact'}).eq('event_id',e.id);
  if(b.all!==true)query=query.eq('id',b.id);
  const result=await query;
  if(result.error){if(b.kind==='trainees'&&result.error.code==='23503')throw Error('Cannot delete an inviter with registered guests. Delete their guests first.');throw Error(result.error.message);}
  return Response.json({deleted:result.count});
 }
 if(a==='settings'){const cats=[...new Set((b.categories||[]).map(x=>str(x,80)).filter(Boolean))];if(!cats.length||cats.length>40)throw Error('Provide 1–40 categories');const quota=Number(b.quota);if(!Number.isInteger(quota)||quota<0||quota>100)throw Error('Invalid quota');const fields=(b.fields||[]).slice(0,30).map(f=>({id:uuid.test(f.id||'')?f.id:crypto.randomUUID(),legacyLabel:str((e.fields||[]).find(x=>x.id===f.id&&f.id)?.legacyLabel||(!((e.fields||[]).some(x=>x.id===f.id&&f.id))&&(e.fields||[]).some(x=>!x.id&&x.label===f.legacyLabel)?f.legacyLabel:''),500)||undefined,column:str(f.column,120),description:str(f.description,1000),label:str(f.label,500),required:!!f.required,type:['text','textarea','select','radio','checkbox','number','date','email','tel'].includes(f.type)?f.type:'text',options:Array.isArray(f.options)?[...new Set(f.options.map(x=>str(x,100)).filter(Boolean))].slice(0,50):[]})).filter(f=>f.label);if(new Set(fields.map(f=>f.id)).size!==fields.length)throw Error('Duplicate field ID');if(new Set(fields.map(f=>(f.column||f.label).toLowerCase())).size!==fields.length)throw Error('Duplicate registry column name');if(new Set(fields.map(f=>f.label)).size!==fields.length)throw Error('Duplicate field label');if(fields.some(f=>['select','radio','checkbox'].includes(f.type)&&(!f.options.length||f.options.some(o=>o.includes(' | ')))))throw Error('Choice fields require options without the separator |');return Response.json(ok(await db.from('events').update({name:str(b.name)||e.name,venue:str(b.venue),event_date:str(b.event_date),categories:cats,quota,fields,inviter_label:str(b.inviter_label,40)||'Trainee',organisation_mode:['hidden','optional','required'].includes(b.organisation_mode)?b.organisation_mode:'optional',invited_category:cats.includes(b.invited_category)?b.invited_category:null,self_category:cats.includes(b.self_category)?b.self_category:null,public_open:!!b.public_open,trainee_open:!!b.trainee_open}).eq('id',e.id).select().single()));}
 if(a==='saveGuest'){const g=guestInput(b.guest,e,str(b.guest.category)||e.categories[0]);const inviter=b.guest.trainee_id||null;const gid=b.guest.id||null;if((inviter&&!uuid.test(inviter))||(gid&&!uuid.test(gid)))throw Error('Invalid guest or inviter');return Response.json(ok(await db.rpc('save_admin_guest',{eid:e.id,gid,inviter,entry:g})));}
 if(a==='previewImport'||a==='import'||a==='importTrainees'){
  const kind=a==='previewImport'?b.kind:a==='importTrainees'?'trainees':'guests';
  if(!['trainees','guests'].includes(kind)||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>500)throw Error('Import 1–500 rows per batch');
  const roster=kind==='trainees'?await all(db,'trainees',e.id):[];
  const names=new Set(roster.map(t=>nameKey(t.name))),numbers=new Set(roster.map(t=>numberKey(t.artwork_number)).filter(Boolean));
  const valid=[],issues=b.rows.map(r=>{try{
    if(kind==='guests'){valid.push({...guestInput(r,e,str(r.category)||e.categories[0]),source:'import'});return 'Valid';}
    const name=str(r.name),nk=nameKey(name),quota=r.quota===''||r.quota==null?null:Number(r.quota);
    const raw=String(r.artwork_number??'').trim(),num=numberKey(raw);
    if(!nk||quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100))throw Error('Invalid name or quota');
    if(raw&&!num)throw Error('Invalid artwork number');
    if(names.has(nk))throw Error('Duplicate name');
    if(num&&numbers.has(num))throw Error('Duplicate artwork number');
    names.add(nk);if(num)numbers.add(num);
    valid.push({event_id:e.id,name,quota,artwork_number:num||null,details:Object.fromEntries((e.roster_fields||[]).map(f=>[f,str(r.details?.[f],500)]))});return 'Valid';
  }catch(err){return err.message;}});
  if(a==='previewImport')return Response.json({issues});
  if(issues.some(x=>x!=='Valid'))throw Error('Import validation failed: row '+(issues.findIndex(x=>x!=='Valid')+1)+' — '+issues.find(x=>x!=='Valid')+'. Reopen the import preview.');
  return Response.json(ok(await db.from(kind).insert(valid).select()));
 }
 if(a==='trainees'){return Response.json(await all(db,'trainees',e.id));}
 if(a==='rosterFields'){const fields=(Array.isArray(b.fields)?b.fields:[]).map(x=>str(x,80)).filter(Boolean);if(fields.length>30||new Set(fields.map(x=>x.toLowerCase())).size!==fields.length||fields.some(x=>['name','number','quota','registered','remaining','guest','status'].includes(x.toLowerCase())))throw Error('Invalid or duplicate nominal roll column');return Response.json(ok(await db.from('events').update({roster_fields:fields}).eq('id',e.id).select().single()));}
 if(a==='saveTrainee'){const input=a==='saveTrainee'?[b.record]:b.rows;if(!Array.isArray(input)||!input.length||input.length>500)throw Error('Provide 1–500 records');const roster=await all(db,'trainees',e.id);const seen=new Set();const records=input.map(r=>{const name=str(r.name);const quota=r.quota===''||r.quota==null?null:Number(r.quota);if(!name||(quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100)))throw Error('Invalid name/quota');const matches=roster.filter(t=>nameKey(t.name)===nameKey(name)&&t.id!==r.id);if(matches.length||seen.has(nameKey(name)))throw Error('Duplicate name: '+name);seen.add(nameKey(name));const existing=roster.find(t=>t.id===r.id);if(r.id&&!existing)throw Error('Invalid inviter');const raw=String(r.artwork_number??existing?.artwork_number??'').trim();const artwork_number=raw?numberKey(raw):null;if(raw&&!artwork_number)throw Error('Invalid artwork number: '+name);return {id:r.id,event_id:e.id,name,quota,artwork_number,details:{...existing?.details,...Object.fromEntries((e.roster_fields||[]).map(f=>[f,str(r.details?.[f],500)]))}}});if(a==='saveTrainee'&&records[0].id){const {id,...data}=records[0];return Response.json(ok(await db.from('trainees').update(data).eq('event_id',e.id).eq('id',id).select().single()));}return Response.json(ok(await db.from('trainees').insert(records.map(({id,...r})=>r)).select()));}
 if(a==='bulkQuota'){if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>500||b.ids.some(x=>!uuid.test(x)))throw Error('Select up to 500 records');const quota=b.quota===null?null:Number(b.quota);if(quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100))throw Error('Invalid quota');return Response.json(ok(await db.from('trainees').update({quota}).eq('event_id',e.id).in('id',b.ids).select()));}
 if(a==='edit'){const g=guestInput(b.guest,e,str(b.guest.category));return Response.json(ok(await db.from('guests').update(g).eq('event_id',e.id).eq('id',b.guest.id).select().single()));}
 if(a==='updateQuota'){if(!uuid.test(b.id||''))throw Error('Invalid inviter');const quota=b.quota===null?null:Number(b.quota);if(quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100))throw Error('Invalid quota');return Response.json(ok(await db.from('trainees').update({quota}).eq('event_id',e.id).eq('id',b.id).select().single()));}
 if(a==='ticketGet'){const r=ok(await db.from('ticket_templates').select('config').eq('event_id',e.id).maybeSingle());return Response.json(r?.config||null);}
 if(a==='artUpload'){const data=b.image;if(typeof data!=='string'||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)||data.length>1400000)throw Error('Invalid or oversized artwork');const filename=str(b.filename,250);if(!filename)throw Error('Filename required');const r=ok(await db.from('ticket_artwork').insert({event_id:e.id,filename,image_data:data}).select('id,filename').single());return Response.json({...r,key:fileKey(r.filename)});}
 if(a==='artPreview'){if(!uuid.test(b.id||''))throw Error('Invalid artwork');return Response.json(ok(await db.from('ticket_artwork').select('image_data').eq('event_id',e.id).eq('id',b.id).single()));}
 if(a==='ticketSave'){const pages=b.config?.pages;if(!Array.isArray(pages)||!pages.length||pages.length>30)throw Error('Configure 1–30 pages');const config={pages:[]};for(const p of pages){const mode=p.mode==='personal'?'personal':'fixed';const assets=mode==='personal'?p.assets:[];if(!Array.isArray(assets)||assets.length>5000)throw Error('Invalid artwork list');const ids=mode==='fixed'?[p.fixed]:assets.map(x=>x.id);if(!ids.length||ids.some(x=>!uuid.test(x||'')))throw Error('Upload artwork for every page');const verified=[];for(let i=0;i<ids.length;i+=100){const batch=ids.slice(i,i+100);const rs=ok(await db.from('ticket_artwork').select('id,filename').eq('event_id',e.id).in('id',batch));if(rs.length!==new Set(batch).size)throw Error('Artwork not found');verified.push(...rs.map(r=>({id:r.id,filename:r.filename,key:fileKey(r.filename)})));}if(mode==='personal'&&p.match==='number'&&(verified.some(x=>!artworkKey(p,x))||new Set(verified.map(x=>artworkKey(p,x))).size!==verified.length))throw Error('Use unique numeric artwork filenames');if(mode==='personal'&&new Set(verified.map(x=>x.key)).size!==verified.length)throw Error('Duplicate personalised filenames');const qr=p.qr?{x:Number(p.qr.x),y:Number(p.qr.y),size:Number(p.qr.size)}:null;if(qr&&(!Object.values(qr).every(Number.isFinite)||qr.x<0||qr.x>100||qr.y<0||qr.y>100||qr.size<5||qr.size>80))throw Error('Invalid QR placement');config.pages.push({mode,match:['holder','number'].includes(p.match)?p.match:'inviter',fixed:mode==='fixed'?p.fixed:null,assets:mode==='personal'?verified:[],qr});}if(!config.pages.some(p=>p.qr))throw Error('Confirm an attendance QR on at least one page');return Response.json(ok(await db.from('ticket_templates').upsert({event_id:e.id,config}).select('config').single()).config);}
 if(a==='logs')return Response.json(await all(db,'attendance_log',e.id));
 return fail('Unknown action');
 }catch(e){const message=e.message||'Request failed';if(/artwork_number/i.test(message)&&/schema cache|does not exist|column/i.test(message)&&!/duplicate|unique constraint|check constraint/i.test(message))return fail('Database upgrade required: trainees.artwork_number is unavailable. Run migration_v0.05.3.sql in the Supabase SQL Editor for this project, then retry.',503);return fail(message);}}
