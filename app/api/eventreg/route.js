import {createClient} from '@supabase/supabase-js';
import {timingSafeEqual} from 'node:crypto';
export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str=(v,n=200)=>String(v??'').trim().slice(0,n);
const equal=(a,b)=>{if(!a||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const ok=(r)=>{if(r.error)throw Error(r.error.message);return r.data};
const fail=(message,status=400)=>Response.json({error:message},{status});
const safeEvent=e=>({id:e.id,name:e.name,venue:e.venue,event_date:e.event_date,fields:e.fields,quota:e.quota,public_open:e.public_open,trainee_open:e.trainee_open});
const guestInput=(g,e,category)=>{const name=str(g.name);if(!name)throw Error('Guest name required');if(!e.categories.includes(category))throw Error('Invalid category');const details={};for(const f of e.fields||[]){const v=str(g.details?.[f.label],500);if(f.required&&!v)throw Error(f.label+' is required');details[f.label]=v}return {event_id:e.id,name,category,organisation:str(g.organisation),seat:str(g.seat,40),details}};
async function all(db,table,eid){let rows=[];for(let i=0;;i+=500){const r=ok(await db.from(table).select('*').eq('event_id',eid).order('id').range(i,i+499));rows.push(...r);if(r.length<500)return rows}}
export async function POST(req){try{
 const b=await req.json(),a=b.action,key=req.headers.get('x-eventreg-key')||'',admin=equal(key,process.env.EVENTREG_ADMIN_SECRET),staff=admin||equal(key,process.env.EVENTREG_COUNTER_SECRET);
 if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return fail('Database not configured. See README.',503);
 const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 if(a==='login')return staff?Response.json({role:admin?'admin':'counter'}):fail('Invalid access key',401);
 if(a==='events'){if(!staff)return fail('Not authorised',401);return Response.json(ok(await db.from('events').select('*').order('created_at',{ascending:false})));}
 if(a==='create'){if(!admin)return fail('Not authorised',401);if(!str(b.name))throw Error('Event name required');return Response.json(ok(await db.from('events').insert({name:str(b.name),venue:str(b.venue),event_date:str(b.event_date)}).select().single()));}
 if(!uuid.test(b.event||''))return fail('Invalid event');
 const e=ok(await db.from('events').select('*').eq('id',b.event).single());
 if(a==='publicEvent')return Response.json(safeEvent(e));
 if(a==='publicRegister'){if(!e.public_open)throw Error('Registration closed');const category=e.categories.includes('General')?'General':e.categories[0];const g=guestInput(b.guest,e,category);g.seat='';return Response.json(ok(await db.from('guests').insert({...g,source:'self'}).select('id,token,name,category,organisation,seat').single()));}
 if(a==='traineeInfo'){if(!e.trainee_open||!uuid.test(b.code||''))throw Error('Invalid or closed invitation');const t=ok(await db.from('trainees').select('id,name,quota').eq('event_id',e.id).eq('code',b.code).single());const {count,error}=await db.from('guests').select('id',{count:'exact',head:true}).eq('trainee_id',t.id);if(error)throw Error(error.message);return Response.json({name:t.name,remaining:Math.max(0,(t.quota??e.quota)-count)});}
 if(a==='traineeRegister'){if(!uuid.test(b.code||'')||!Array.isArray(b.guests)||b.guests.length>100)throw Error('Invalid submission');const entries=b.guests.map(g=>guestInput(g,e,'Trainee Guest'));const r=ok(await db.rpc('register_trainee_guests',{eid:e.id,invite:b.code,entries}));return Response.json(r.map(({id,token,name,category,organisation,seat})=>({id,token,name,category,organisation,seat})));}
 if(!staff)return fail('Not authorised',401);
 if(a==='scan'){if(!uuid.test(b.token||''))return Response.json({status:'invalid'});return Response.json(ok(await db.rpc('checkin_guest',{eid:e.id,tok:b.token,station:str(b.counter,80)||'Counter'})));}
 if(a==='manual'){if(!uuid.test(b.id||''))throw Error('Invalid guest');const g=ok(await db.from('guests').select('token').eq('event_id',e.id).eq('id',b.id).single());return Response.json(ok(await db.rpc('checkin_guest',{eid:e.id,tok:g.token,station:str(b.counter,80)||'Counter'})));}
 if(a==='list'){const rows=await all(db,'guests',e.id);return Response.json(admin?rows:rows.map(({id,name,category,organisation,seat,arrived_at,counter})=>({id,name,category,organisation,seat,arrived_at,counter})));}
 if(!admin)return fail('Admin only',403);
 if(a==='settings'){const cats=[...new Set((b.categories||[]).map(x=>str(x,80)).filter(Boolean))];if(!cats.length||cats.length>40)throw Error('Provide 1–40 categories');const quota=Number(b.quota);if(!Number.isInteger(quota)||quota<0||quota>100)throw Error('Invalid quota');const fields=(b.fields||[]).slice(0,30).map(f=>({label:str(f.label,80),required:!!f.required})).filter(f=>f.label);if(new Set(fields.map(f=>f.label)).size!==fields.length)throw Error('Duplicate field label');return Response.json(ok(await db.from('events').update({name:str(b.name)||e.name,venue:str(b.venue),event_date:str(b.event_date),categories:cats,quota,fields,public_open:!!b.public_open,trainee_open:!!b.trainee_open}).eq('id',e.id).select().single()));}
 if(a==='import'){if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>500)throw Error('Import 1–500 rows per batch');const rows=b.rows.map(g=>({...guestInput(g,e,str(g.category)||e.categories[0]),source:'import'}));return Response.json(ok(await db.from('guests').insert(rows).select()));}
 if(a==='trainees'){return Response.json(await all(db,'trainees',e.id));}
 if(a==='importTrainees'){if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>500)throw Error('Import 1–500 trainees');const rows=b.rows.map(r=>{const name=str(r.name);const quota=r.quota===''||r.quota==null?null:Number(r.quota);if(!name||(quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100)))throw Error('Invalid trainee name/quota');return {event_id:e.id,name,quota}});return Response.json(ok(await db.from('trainees').insert(rows).select()));}
 if(a==='edit'){const g=guestInput(b.guest,e,str(b.guest.category));return Response.json(ok(await db.from('guests').update(g).eq('event_id',e.id).eq('id',b.guest.id).select().single()));}
 if(a==='logs')return Response.json(await all(db,'attendance_log',e.id));
 return fail('Unknown action');
 }catch(e){return fail(e.message||'Request failed');}}
