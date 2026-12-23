import {provisionCounter,revealCounter,namedCounter,retireAssignedCounterLogin} from './counter-accounts';
import {validateReportFormat} from '../../report-format';
import {normaliseRSVP,inviterSummary} from '../../attendance-model';
import {organisationRosterFields} from '../../organisation-model';
import {accountActor,accountAction} from './accounts';
import {can,eventAccess,actionPermission,isEventManager,isSuperAdmin,canEditReportPreview,canManageRegistration} from '../../access-model';
import {validateLayout} from '../../seating-model';
import {normaliseSettings,reportData,reportPresentation} from '../../sitrep-model';
import {organisationChanges,updateOrganisationRows} from '../../organisation-renames';
import {awardChanges,planAwardRenames,renameSitrep} from '../../award-renames';
import {catalogOf,awardRosterFields,validateAwardDetails,catalogValue,canonicalField,findCorps} from '../../awards-model';
import {workspacePreset,validateWorkspaceConfig,workspaceConfig,qrToolsEnabled} from '../../workspace-config';
import {attendanceConfig,attendancePreset,validateAttendanceConfig,guestGroup,activeGuest,participantFields,participantToken,isAwardeeEvent,requiredVerificationFields} from '../../attendance-config';
import {attendanceContact,rosterAttendance,guestRsvp,detailValue} from '../../attendance-model';
import {createClient} from '@supabase/supabase-js';
import {nameKey,fileKey,selectAsset,numberKey,artworkKey} from '../../ticket-model';
import {queueCardEnabled,serialLabel,verifyCard,cardDifferences} from '../../queue-card-model';
import {timingSafeEqual,randomBytes,createHash} from 'node:crypto';
export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str=(v,n=200)=>String(v??'').trim().slice(0,n);
const equal=(a,b)=>{if(!a||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const ok=(r)=>{if(r.error)throw Error(r.error.message);return r.data};
const fail=(message,status=400)=>Response.json({error:message},{status});
const safeEvent=e=>({id:e.id,name:e.name,venue:e.venue,event_date:e.event_date,fields:e.fields,quota:e.quota,public_open:e.public_open,trainee_open:e.trainee_open,inviter_label:e.inviter_label,organisation_mode:e.organisation_mode,qr_codes_enabled:workspaceConfig(e).features.qrCodes});
const registryDetails=(g,entry,e)=>{if(g.registry_rsvp!==undefined){const v=normaliseRSVP(g.registry_rsvp);if(!['Yes','No','Not recorded'].includes(v))throw Error('RSVP must be Yes or No');entry.details.RSVP=v==='Not recorded'?'':v;}if(e.workspace_config?.modules?.includes('Organisation Lists')&&g.registry_org&&typeof g.registry_org==='object'){for(const k of ['UG','Area / Division','Unit','Designation'])if(Object.hasOwn(g.registry_org,k))entry.details[k]=str(g.registry_org[k],160);}return entry;};
const guestInput=(g,e,category)=>{const name=str(g.name);if(!name)throw Error('Guest name required');if(!e.categories.includes(category))throw Error('Invalid category');if(e.organisation_mode==='required'&&!str(g.organisation))throw Error('Organisation is required');const details={};for(const f of e.fields||[]){const v=str(g.details?.[f.id||f.label]??g.details?.[f.legacyLabel||f.label],500);if(f.required&&!v)throw Error(f.label+' is required');if(v&&['select','radio','checkbox'].includes(f.type)){const values=f.type==='checkbox'?v.split(' | '):[v];if(values.some(x=>!(f.options||[]).includes(x)))throw Error('Invalid option for '+f.label)}if(v&&f.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))throw Error(f.label+' must be a valid email');if(v&&f.type==='tel'&&!/^[+0-9() .-]{5,40}$/.test(v))throw Error(f.label+' must be a valid phone number');if(v&&f.type==='number'&&!Number.isFinite(Number(v)))throw Error(f.label+' must be a number');details[f.id||f.label]=v}return {event_id:e.id,name,category,organisation:e.organisation_mode==='hidden'?'':str(g.organisation),seat:str(g.seat,40),details}};
async function all(db,table,eid){let rows=[];for(let i=0;;i+=500){const r=ok(await db.from(table).select('*').eq('event_id',eid).order('id').range(i,i+499));rows.push(...r);if(r.length<500)return rows}}
export async function POST(req){const audit={};let response=await handle(req,audit);if(audit.actor&&!isEventManager(audit.actor)&&response.ok&&['saveGuest','edit','import'].includes(audit.action)){const value=await response.json(),strip=v=>{if(!v||typeof v!=='object')return v;const {token,...rest}=v;return rest};response=Response.json(Array.isArray(value)?value.map(strip):strip(value));}if(audit.actor&&!isEventManager(audit.actor)&&response.ok&&['settings','rosterFields','attendanceMapping'].includes(audit.action)){const {seating_layout,...value}=await response.json();response=Response.json(value);}if(audit.actor&&response.ok&&audit.write){try{let outcome='accepted',target=audit.target,event=audit.event;if(['scan','manual','counterScan','undoAttendance','usherMark','create'].includes(audit.action)){const r=await response.clone().json();if(['scan','manual','counterScan'].includes(audit.action)){outcome=r.status||outcome;target=r.guest?.id||target;}else if(audit.action==='undoAttendance')outcome=r.undone?'undone':'not_changed';else if(audit.action==='usherMark')outcome=r.guest?.seated_at?'seated':'not_seated';else if(audit.action==='create')event=r.id||event;}await audit.db.from('eventreg_user_activity').insert({actor_id:audit.actor.id,actor_name:audit.actor.name,event_id:uuid.test(event||'')?event:null,action:audit.action,outcome,target_id:uuid.test(target||'')?target:null});}catch{}}response.headers.set('Cache-Control','no-store');return response;}
async function handle(req,audit){try{
 const b=await req.json(),a=b.action,key=req.headers.get('x-eventreg-key')||'';let admin=false,staff=false;
 if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return fail('Database not configured. See README.',503);
 const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 const accountKey=key.startsWith('acct:'),actor=accountKey?await accountActor(db,key):null;
 if(accountKey&&!actor)return fail('Session expired or access revoked. Sign in again.',401);
 admin=isEventManager(actor)&&!actor.must_change_password;staff=!!actor&&!actor.must_change_password;
 audit.actor=actor;audit.db=db;audit.action=a;audit.event=uuid.test(b.event||'')?b.event:null;audit.target=b.id||b.guest?.id||b.record?.id||b.counter_id||b.usher_id||null;
 audit.write=['accountLogout','accountPassword','accountCreate','accountUpdate','accountAssignIC','accountDelete','accountReset','accountRevoke','accountRoleSave','accountRoleDelete','accountCoordinatorEvents','accountLinks','create','deleteEvent','deleteRecords','settings','workspaceSave','saveGuest','edit','import','importTrainees','saveTrainee','bulkQuota','updateQuota','rosterFields','scan','manual','undoAttendance','attendanceMapping','attendanceConfigSave','counterSave','counterArchive','counterRotate','counterProvision','counterCredentials','counterPasswordRotate','attendanceReset','counterScan','deskMark','deskWalkin','counterTrainee','counterWalkin','deskUndoTrainee','usherSave','usherRotate','usherRevoke','usherMark','seatingAssign','seatingSave','sitrepSave','sitrepFormatSave','ticketSave','artUpload'].includes(a);
 if(typeof a==='string'&&a.startsWith('account'))return await accountAction(db,a,b,key,actor,equal(key,process.env.EVENTREG_ADMIN_SECRET));
 if(actor?.must_change_password)return fail('Change your temporary password first',403);
 if(typeof a==='string'&&a.startsWith('usher'))return fail('Usher module temporarily unavailable',403);
 if(a==='login')return fail('Use your individual account. Shared access keys are no longer supported.',401);
 if(a==='events'){if(!staff)return fail('Not authorised',401);let q=db.from('events').select('*').order('created_at',{ascending:false});if(!isSuperAdmin(actor)){if(actor.role==='coordinator'){if(!actor.event_ids.length)return Response.json([]);q=q.in('id',actor.event_ids);}else q=q.eq('id',actor.event_id);}return Response.json(ok(await q).map(({seating_layout,...event})=>admin?event:{...safeEvent(event),categories:event.categories,roster_fields:can(actor,'Trainees')||can(actor,'Attendance','edit')?event.roster_fields:[],attendance_fields:can(actor,'Attendance','edit')?event.attendance_fields:undefined,attendance_config:can(actor,'Attendance')||can(actor,'SITREP')||can(actor,'Guests')?event.attendance_config:undefined,workspace_config:workspaceConfig(event),sitrep_settings:can(actor,'SITREP')?event.sitrep_settings:undefined,allow_station_links:event.allow_station_links}));} 
 if(a==='create'){
  if(!admin)return fail('Not authorised',401);if(!str(b.name))throw Error('Event name required');
  const workspace=workspacePreset(b.event_type||'custom'),row={name:str(b.name),venue:str(b.venue),event_date:str(b.event_date),workspace_config:workspace,categories:['Guest'],...(actor.role==='coordinator'?{created_by_coordinator:actor.id}:{})};
  if(workspace.type!=='custom'){row.sitrep_settings=normaliseSettings({category:false,awards:workspace.type==='htc',promotion:workspace.type==='htc'});row.inviter_label=workspace.type==='htc'?'Awardee':'Trainee';const categories=['Guest'];row.attendance_config=validateAttendanceConfig(attendancePreset(workspace.type,{inviter_label:row.inviter_label,categories}));row.categories=[...new Set([...categories,...row.attendance_config.groups.flatMap(g=>g.categories)])];if(workspace.awardCatalog.enabled)row.roster_fields=awardRosterFields();}
  return Response.json(ok(await db.from('events').insert(row).select().single()));
 }
 if(!uuid.test(b.event||''))return fail('Invalid event');
 if(actor&&!eventAccess(actor,b.event))return fail('Not authorised for this event',403);
 const e=ok(await db.from('events').select(a==='counterSession'&&b.pulse===true?'id,workspace_config,inviter_label,attendance_config,categories,roster_fields,allow_station_links':'*').eq('id',b.event).single());
 if(a==='workspaceSave'){
  if(!admin)return fail('Event Coordinator only',403);
  if(b.baseline&&JSON.stringify(validateWorkspaceConfig(b.baseline,e))!==JSON.stringify(workspaceConfig(e)))throw Error('Workspace settings changed. Refresh before editing.');
  const title=b.inviterLabel===undefined?e.inviter_label:str(b.inviterLabel,40);
  if(b.inviterLabel!==undefined&&!['Trainee','Awardee',e.inviter_label].includes(title))throw Error('Invalid participant type');
  const config=validateWorkspaceConfig(b.config,{...e,inviter_label:title}),patch={workspace_config:{...config,...(e.workspace_config?.queueCardManifest?{queueCardManifest:e.workspace_config.queueCardManifest}:{})}};
  if(b.attendance!==undefined){
   patch.inviter_label=title;patch.attendance_config=validateAttendanceConfig({...b.attendance,participant:{...b.attendance.participant,label:title}});
   patch.categories=[...new Set([...(e.categories||[]),...patch.attendance_config.groups.flatMap(g=>g.categories)])];if(patch.categories.length>40)throw Error('Maximum of 40 event categories');
   patch.sitrep_settings=normaliseSettings({...b.sitrep,reportFormats:e.sitrep_settings?.reportFormats});
   const selected=patch.attendance_config.participant.verifyFields;
   const fields=participantFields.filter(([id])=>selected.includes(id)||id==='awards'&&patch.sitrep_settings.awards||id==='promotion'&&patch.sitrep_settings.promotion).map(([id, label])=>({category:'UG',designation:'Designation',area:'Area / Division',unit:'Unit',team:'Team Award Representative'})[id]||label);
   patch.roster_fields=[...new Set([...(e.roster_fields||[]),...fields])];if(patch.roster_fields.length>30)throw Error('Maximum of 30 nominal roll fields');
  }
  if(b.attendance===undefined&&b.applyAttendance===true&&config.type!=='custom'){
   patch.attendance_config=validateAttendanceConfig(attendancePreset(config.type,e));
   patch.categories=[...new Set([...(e.categories||[]),...patch.attendance_config.groups.flatMap(g=>g.categories)])];
   if(patch.categories.length>40)throw Error('Maximum of 40 event categories');
  }
  if(config.awardCatalog.enabled){patch.roster_fields=awardRosterFields(patch.roster_fields||e.roster_fields||[]);if(patch.roster_fields.length>30)throw Error('Maximum of 30 nominal roll fields');}
  if(config.modules.includes('Organisation Lists')){patch.roster_fields=organisationRosterFields(patch.roster_fields||e.roster_fields||[]);if(patch.roster_fields.length>30)throw Error('Maximum of 30 nominal roll fields');}
  if(b.categories!==undefined){if(!Array.isArray(b.categories))throw Error('Invalid guest categories');const ac=patch.attendance_config||attendanceConfig(e);patch.categories=[...new Set([...b.categories.map(x=>str(x,80)).filter(Boolean),...ac.groups.flatMap(g=>g.categories)])];if(!patch.categories.length||patch.categories.length>40)throw Error('Provide 1–40 categories');const removed=(e.categories||[]).filter(c=>!patch.categories.includes(c));if(removed.length){const guests=await all(db,'guests',e.id);if(guests.some(g=>removed.includes(g.category)))throw Error('Cannot remove a category used by existing guests. Reassign their categories first.');const counters=await all(db,'registration_counters',e.id);if(counters.some(c=>(c.categories||[]).some(x=>removed.includes(x))))throw Error('Cannot remove a category assigned to a counter. Update the counter first.');}const fallback=patch.categories.filter(c=>guestGroup(ac,c)?.fallback);for(const k of ['invited_category','self_category']){if(!patch.categories.includes(e[k])||fallback.length&&!fallback.includes(e[k]))patch[k]=fallback[0]||null;} }
  const previous=catalogOf(e),infer=b.autoMatch!==false;
  if(!Array.isArray(b.awardRenames??[]))throw Error('Invalid award renames');
  const changes=awardChanges(previous,config.awardCatalog,b.awardRenames??[],infer);
  const groups=config.organisationLists.groups;
  if(groups.some(g=>g.designations.length)&&!patch.roster_fields?.some(f=>canonicalField(f)==='Designation')){
   const fields=patch.roster_fields||e.roster_fields||[];
   if(!fields.some(f=>canonicalField(f)==='Designation'))patch.roster_fields=[...fields,'Designation'];
   if(patch.roster_fields?.length>30)throw Error('Maximum of 30 nominal roll fields');
  }
  const org=organisationChanges(workspaceConfig(e).organisationLists,config.organisationLists,b.replacements??[],infer);
  let saved;
  if(JSON.stringify(previous)!==JSON.stringify(config.awardCatalog)||changes.length||org.length){
   const plan=planAwardRenames(previous,config.awardCatalog,changes,await all(db,'trainees',e.id));
   if(plan.steps.length)patch.sitrep_settings=renameSitrep(patch.sitrep_settings||e.sitrep_settings,plan.steps);
   const args={eid:e.id,expected_config:e.workspace_config??null,expected_sitrep:e.sitrep_settings??null,patch,roster:plan.rows};
   if(org.length){
    updateOrganisationRows(plan.rows,org,groups);
    const guests=await all(db,'guests',e.id);
    args.guest_rows=updateOrganisationRows(guests.map(g=>({id:g.id,before:g.details??null,after:{...g.details},changed:false})),org,groups);
   }
   const count=plan.rows.filter(r=>r.changed).length,guestCount=args.guest_rows?.filter(r=>r.changed).length||0;
   if(plan.steps.length||org.length||b.review){
    const review=createHash('sha256').update(JSON.stringify(args)).digest('hex');
    if(b.review!==review){
     audit.write=false;
     return Response.json({review,count,guestCount,changes:[...plan.steps,...org]});
    }
   }
   saved=ok(await db.rpc(org.length?'eventreg_save_lists':'eventreg_save_award_workspace',args));
  }else {saved=ok(await db.rpc('eventreg_save_workspace',{eid:e.id,expected_config:e.workspace_config??null,expected_sitrep:e.sitrep_settings??null,patch}));if(!saved)throw Error('Workspace changed. Refresh and save again.');}
  const {seating_layout,...rest}=saved;return Response.json(rest);
 }

 if(a==='publicEvent')return Response.json(safeEvent(e));
 if(a==='inviters'){if(!e.public_open&&!e.trainee_open)throw Error('Registration closed');const ts=await all(db,'trainees',e.id);return Response.json(ts.map(({id,name})=>({id,name})));}
 if(a==='inviterInfo'){if(!e.public_open&&!e.trainee_open)throw Error('Registration closed');if(!uuid.test(b.inviter||''))throw Error('Select inviter');const t=ok(await db.from('trainees').select('id,quota').eq('event_id',e.id).eq('id',b.inviter).single());const {count,error}=await db.from('guests').select('id',{count:'exact',head:true}).eq('event_id',e.id).eq('trainee_id',t.id);if(error)throw Error(error.message);return Response.json({remaining:Math.max(0,(t.quota??e.quota)-count)});}
 if(a==='publicRegister'||a==='traineeRegister'){const kind=e.public_open?'guest':'trainee';if(!e.public_open&&!e.trainee_open)throw Error('Registration closed');if(!uuid.test(b.inviter||'')||!Array.isArray(b.guests)||b.guests.length<1||b.guests.length>100)throw Error('Select an inviter and enter guest details');const configured=kind==='guest'?e.self_category:e.invited_category;const preferred=kind==='guest'?'General':'Trainee Guest';const eligible=isAwardeeEvent(e)?e.categories.filter(c=>guestGroup(attendanceConfig(e),c)?.showInviter&&activeGuest(attendanceConfig(e),c)):e.categories;const category=eligible.includes(configured)?configured:eligible.includes(preferred)?preferred:eligible.find(c=>/^guests?$/i.test(c))||eligible[0];if(!category)throw Error('No guest registration category is enabled');const entries=b.guests.map(g=>{const entry=guestInput(g,e,category);if(isAwardeeEvent(e)&&g.attendance_phone_override!==undefined){const phone=str(g.attendance_phone_override,40);if(phone&&!/^[+0-9() .-]{5,40}$/.test(phone))throw Error('Invalid contact number');entry.details.__attendance_phone_override=phone;}return entry;});const template=ok(await db.from('ticket_templates').select('config').eq('event_id',e.id).maybeSingle());const r=ok(await db.rpc('register_invited_guests',{eid:e.id,inviter:b.inviter,entries,form_kind:kind}));return Response.json({passes:r.map(({id,token,name,category,organisation,seat})=>({id,token,name,category,organisation,seat})),template:template?.config?{available:true}:null});}
 if(a==='ticketFor'){
  if(!uuid.test(b.token||''))return fail('Invalid ticket',404);
  const g=ok(await db.from('guests').select('name,trainee_id').eq('event_id',e.id).eq('token',b.token).maybeSingle());if(!g)return fail('Invalid ticket',404);
  const r=ok(await db.from('ticket_templates').select('config').eq('event_id',e.id).maybeSingle());const c=r?.config;if(!c)return fail('No ticket template configured',404);if(!c.pages)return Response.json(c);
  const t=g.trainee_id?ok(await db.from('trainees').select('name,artwork_number').eq('event_id',e.id).eq('id',g.trainee_id).maybeSingle()):null;
  const pages=[];for(const p of c.pages){const asset=selectAsset(p,g,t);const row=ok(await db.from('ticket_artwork').select('image_data').eq('event_id',e.id).eq('id',asset).single());pages.push({image:row.image_data,qr:p.qr});}return Response.json({pages});
 }
 const config=attendanceConfig(e);
 const attendanceGuest=(g,names)=>({id:g.id,counter_id:g.counter_id,name:g.name,category:g.category,organisation:g.organisation,seat:(e.seating_layout?.targets||[]).find(t=>t.id===g.seating_target)?.label||g.seat,seating_target:g.seating_target,seated_at:g.arrived_at?g.seated_at:null,arrived_at:g.arrived_at,counter:g.counter,arrival_method:g.arrival_method,inviter_name:names.get(g.trainee_id)||'',trainee_id:g.trainee_id,rsvp:guestRsvp(e,g),designation:g.attendance_designation||detailValue(g.details,'Designation','Rank')||(e.fields||[]).filter(f=>/designation|rank/i.test(f.label||'')).map(f=>g.details?.[f.id||f.label]).find(Boolean)||'',phone:g.details?.__attendance_phone_override??(attendanceContact(e,g,'phone')||g.attendance_phone||''),car_plate:attendanceContact(e,g,'car_plate')});
 const hash=v=>createHash('sha256').update(v).digest('hex');
 const counterLinkAllowed=e.allow_station_links!==false&&!!actor&&(isEventManager(actor)||can(actor,'Attendance','create')&&!actor.counter_id);
 const counterPublic=c=>({id:c.id,name:c.name,personnel:c.personnel,categories:c.categories,status:c.status,last_seen:c.last_seen,archived:c.archived,login_mode:namedCounter(c)?'named':'generic'});
 const queueEnabled=queueCardEnabled(e),manifest=queueEnabled?e.workspace_config?.queueCardManifest:null;
 const cardsById=new Map((manifest?.cards||[]).map(card=>[card.id,card]));
 const currentDesk=c=>{const state=c?.desk_state||{};return state.completedAt&&Date.now()-Date.parse(state.completedAt)>=5000?{}:state};
 const publicDesk=(c,ts)=>{const state=currentDesk(c),t=ts.find(t=>t.id===state.id),card=cardsById.get(t?.id);if(!t)return {id:null,revision:c?.desk_revision??0};const valid=!!card&&state.status==='queue_verified'&&state.snapshot===manifest?.syncedAt&&state.digest===card?.digest&&!cardDifferences(t,card).length;return {id:t.id,revision:c.desk_revision,status:valid?'queue_verified':state.status==='queue_verified'?'queue_changed':state.status||'',card:state.card||null,differences:state.differences||[],completedAt:state.completedAt||null};};
 const setDesk=async(c,state)=>{const updated=ok(await db.from('registration_counters').update({desk_state:state,desk_revision:c.desk_revision+1}).eq('id',c.id).eq('event_id',e.id).eq('desk_revision',c.desk_revision).eq('credential_hash',c.credential_hash).eq('status','Open').eq('archived',false).select().maybeSingle());return updated};
 const queueTrainee=t=>({...t,queue_serial:cardsById.has(t.id)?serialLabel(cardsById.get(t.id).serial):null});
 const deskUpdate=(c,t)=>({counter:counterPublic(c),queueEnabled,queueCardSync:manifest?.syncedAt||null,sharedDesk:queueEnabled&&c.status==='Open'?publicDesk(c,t?[t]:[]):null,trainee:t?queueTrainee(t):null});
 const deskPulse=async c=>{
  const state=currentDesk(c);let info=null;
  if(queueEnabled&&c.status==='Open'&&config.participant.enabled&&uuid.test(state.id||'')){
   const t=ok(await db.from('trainees').select('*').eq('event_id',e.id).eq('id',state.id).maybeSingle());
   if(t){const v=rosterAttendance(t,e);if(!c.categories?.length||c.categories.includes(v.category))info=v;}
  }
  return deskUpdate(c,info);
 };
 const deskData=async(c=null)=>{
  const [roster,rows]=await Promise.all([all(db,'trainees',e.id),all(db,'guests',e.id)]),names=new Map(roster.map(t=>[t.id,t.name]));
  const allowed=x=>!c?.categories?.length||c.categories.includes(x.category), open=!c||c.status==='Open';
  const rosterInfo=roster.map(t=>rosterAttendance(t,e)),byInviter=new Map(rosterInfo.map(t=>[t.id,t])),allInviters=rosterInfo.filter(allowed),ts=config.participant.enabled?allInviters:[],gs=rows.filter(g=>allowed(g)&&activeGuest(config,g.category));
  return {counter:c?counterPublic(c):null,event:{...safeEvent(e),categories:c?.categories?.length?c.categories:e.categories,attendance_config:config,workspace_config:workspaceConfig(e)},sharedDesk:queueEnabled&&c&&open?publicDesk(c,ts):null,queueCardSync:manifest?.syncedAt||null,inviters:open?allInviters.map(({id,name})=>({id,name})):[],expected:gs.length+ts.length,arrived:gs.filter(g=>g.arrived_at).length+ts.filter(t=>t.arrived_at).length,own:c?gs.filter(g=>g.arrived_at&&g.counter_id===c.id).length+ts.filter(t=>t.arrived_at&&t.counter_id===c.id).length:0,rows:open?gs.map(g=>({...attendanceGuest(g,names),inviter_info:guestGroup(config,g.category)?.showInviter?inviterSummary(byInviter.get(g.trainee_id)):null})):[],trainees:open?ts.map(queueTrainee):[]};
 };
 const deskWrite=async(c=null)=>{
  const station=c?.name||str(b.counter,80)||'Counter';
  const args={eid:e.id,cid:c?.id||null,secret_hash:c?.credential_hash||null,station};
  if(a==='deskResolve'||a==='counterResolve'){
   if(!qrToolsEnabled(e))return Response.json({status:'qr_disabled'});
   if(!config.participant.enabled)return Response.json({status:'disabled'});
   if(c&&c.status!=='Open')return Response.json({status:'closed'});
   const code=participantToken(b.token);if(!uuid.test(code||''))return Response.json({status:'invalid'});
   const t=ok(await db.from('trainees').select('*').eq('event_id',e.id).eq('code',code).maybeSingle());if(!t)return Response.json({status:'invalid'});
   const info=rosterAttendance(t,e);if(c?.categories?.length&&!c.categories.includes(info.category))return Response.json({status:'wrong_category'});
   if(queueEnabled&&c){const state=currentDesk(c);let selected=c;if(state.id!==t.id||state.completedAt){selected=await setDesk(c,{id:t.id});if(!selected)return Response.json({status:'queue_changed'});}return Response.json({status:'verify',trainee:info,deskUpdate:deskUpdate(selected,info)});}
   return Response.json({status:'verify',trainee:info});
  }
  if(a==='counterSelectQueue'){
   if(!queueEnabled||!c||!config.participant.enabled)return Response.json({status:'disabled'});
   if(c.status!=='Open')return Response.json({status:'closed'});
   if(b.revision!==c.desk_revision)return Response.json({status:'queue_changed'});
   if(b.id===null){const changed=await setDesk(c,{});return Response.json({status:changed?'queue_selected':'queue_changed',...(changed?{deskUpdate:deskUpdate(changed,null)}:{})});}
   if(!uuid.test(b.id||''))return Response.json({status:'invalid'});
   const t=ok(await db.from('trainees').select('*').eq('event_id',e.id).eq('id',b.id).maybeSingle());if(!t)return Response.json({status:'invalid'});
   const info=rosterAttendance(t,e);if(c.categories?.length&&!c.categories.includes(info.category))return Response.json({status:'wrong_category'});
   const state=currentDesk(c);
   if(state.id===t.id&&!state.completedAt)return Response.json({status:'queue_selected',deskUpdate:deskUpdate(c,info)});
   const changed=await setDesk(c,{id:t.id});return Response.json({status:changed?'queue_selected':'queue_changed',...(changed?{deskUpdate:deskUpdate(changed,info)}:{})});
  }
  if(a==='deskQueueVerify'||a==='counterQueueVerify'){
   if(!queueEnabled||!config.participant.enabled)return Response.json({status:'disabled'});
   if(c&&c.status!=='Open')return Response.json({status:'closed'});
   if(!uuid.test(b.id||''))return Response.json({status:'invalid'});
   const t=ok(await db.from('trainees').select('*').eq('event_id',e.id).eq('id',b.id).maybeSingle());if(!t)return Response.json({status:'invalid'});
   const info=rosterAttendance(t,e);if(c?.categories?.length&&!c.categories.includes(info.category))return Response.json({status:'wrong_category'});
   const card=cardsById.get(t.id),result=verifyCard(info,card,b.token,hash);
   if(c){const state=currentDesk(c);if(state.id!==t.id||state.completedAt||b.revision!==c.desk_revision)return Response.json({status:'queue_changed'});const changed=await setDesk(c,{id:t.id,status:result.status,card:result.card||null,differences:result.differences||[],snapshot:manifest?.syncedAt||null,digest:result.status==='queue_verified'?card.digest:null});if(!changed)return Response.json({status:'queue_changed'});return Response.json({...result,deskUpdate:deskUpdate(changed,info)});}
   return Response.json(result);
  }
  if(a==='deskMark'||a==='counterTrainee'||a==='deskUndoTrainee'){
   if(a!=='deskUndoTrainee'&&!config.participant.enabled)return Response.json({status:'disabled'});
   if(a!=='deskUndoTrainee'&&requiredVerificationFields(e,config).some(k=>!Array.isArray(b.confirmedFields)||!b.confirmedFields.includes(k)))return Response.json({status:'verification_required'});
   if(!uuid.test(b.id||''))throw Error('Invalid participant');
   const t=ok(await db.from('trainees').select('*').eq('event_id',e.id).eq('id',b.id).maybeSingle());
   if(!t)return Response.json({status:'invalid'});
   const info=rosterAttendance(t,e);
   if(queueEnabled&&a!=='deskUndoTrainee'&&!t.arrived_at){
    const card=cardsById.get(t.id);
    if(c){const state=currentDesk(c);if(!card||state.id!==t.id||state.completedAt||state.status!=='queue_verified'||state.digest!==card.digest||state.snapshot!==manifest?.syncedAt||b.revision!==c.desk_revision||cardDifferences(info,card).length)return Response.json({status:'queue_changed'});
     const result=ok(await db.rpc('eventreg_queue_mark',{...args,tid:t.id,category:info.category,revision:c.desk_revision,roster_revision:t.grid_revision,snapshot:manifest.syncedAt}));if(result.trainee)result.trainee=rosterAttendance(result.trainee,e);return Response.json(result);
    }
    const result=verifyCard(info,card,b.queueToken,hash);if(result.status!=='queue_verified')return Response.json(result);
   }
   const r=ok(await db.rpc('attendance_trainee_mark',{...args,tid:t.id,category:info.category,undo:a==='deskUndoTrainee'}));
   if(r.trainee)r.trainee=rosterAttendance(r.trainee,e);return Response.json(r);
  }
  const g=b.guest||{},group=guestGroup(config,str(g.category));
  if(!group?.walkIn||group.enabled===false)return fail('Walk-in registration disabled for this group',403);
  if(!group.showInviter&&g.trainee_id)return fail('This group does not accept an inviter',400);
  const entry=guestInput(g,!group.showInviter&&e.organisation_mode==='hidden'?{...e,organisation_mode:'optional'}:e,str(g.category)),inviter=g.trainee_id||null;
  if(inviter&&!uuid.test(inviter))throw Error('Invalid inviter');
  if(inviter&&c?.categories?.length){const t=ok(await db.from('trainees').select('*').eq('event_id',e.id).eq('id',inviter).maybeSingle());if(!t||!c.categories.includes(rosterAttendance(t,e).category))return fail('Inviter not assigned to this counter',403);}
  entry.attendance_phone=str(g.attendance_phone,40);entry.attendance_designation=str(g.attendance_designation,100);
  if(entry.attendance_phone&&!/^[+0-9() .-]{5,40}$/.test(entry.attendance_phone))throw Error('Invalid phone number');
  const r=ok(await db.rpc('attendance_walkin',{...args,inviter,entry}));
  if(r.guest){const t=inviter?ok(await db.from('trainees').select('id,name').eq('event_id',e.id).eq('id',inviter).maybeSingle()):null;r.guest=attendanceGuest(r.guest,new Map(t?[[t.id,t.name]]:[]));}return Response.json(r);
 };
 if(['deskSession','deskMark','deskUndoTrainee','deskWalkin','deskResolve','deskQueueVerify'].includes(a)){
  if(!staff||!can(actor,'Attendance',a==='deskSession'?'view':a==='deskUndoTrainee'?'edit':'create')||(!admin&&actor.counter_id))return fail('Attendance permission required',403);
  return a==='deskSession'?Response.json(await deskData()):await deskWrite();
 }
 if(['counterSession','counterScan','counterTrainee','counterWalkin','counterResolve','counterQueueVerify','counterSelectQueue'].includes(a)){
  if(!uuid.test(b.counter_id||''))return fail('Invalid counter credentials',401);
  if(actor){if(!can(actor,'Attendance',a==='counterSession'?'view':'create')||(!admin&&actor.counter_id!==b.counter_id))return fail('Counter assignment required',403);}
  else if(e.allow_station_links===false||!key||key.length>128)return fail('Counter links disabled or invalid',403);
  let cq=db.from('registration_counters').select('*').eq('id',b.counter_id).eq('event_id',e.id).eq('archived',false);if(!actor)cq=cq.eq('credential_hash',hash(key));const c=ok(await cq.maybeSingle());const digest=c?.credential_hash;
  if(!c)return fail('Invalid or revoked counter link',401);
  if(namedCounter(c)&&(!actor||actor.managed_counter||!isEventManager(actor)&&actor.role!=='registration_ic'))return fail('Registration IC counter requires an assigned named account',403);
  if(a==='counterSession'){
   // Heartbeat at most every 12 seconds; fast reads do not rewrite the counter.
   let current=c;
   if(!c.last_seen||Date.now()-Date.parse(c.last_seen)>=12000){
    current=ok(await db.from('registration_counters').update({last_seen:new Date().toISOString()}).eq('id',c.id).eq('credential_hash',digest).eq('archived',false).select().maybeSingle());if(!current)return fail('Counter link revoked',401);
   }
   return Response.json(b.pulse===true?await deskPulse(current):await deskData(current));
  }
  if(a==='counterTrainee'||a==='counterWalkin'||a==='counterResolve'||a==='counterQueueVerify'||a==='counterSelectQueue')return await deskWrite(c);
  let token=b.token,method=b.method==='Manual'?'Manual':'QR';if(method==='QR'&&!qrToolsEnabled(e))return Response.json({status:'qr_disabled'});if(method==='Manual'){if(!uuid.test(b.id||''))return fail('Invalid guest');const g=ok(await db.from('guests').select('token').eq('event_id',e.id).eq('id',b.id).maybeSingle());token=g?.token;}
  if(!uuid.test(token||''))return Response.json({status:'invalid'});
  if(config.groups.some(g=>g.enabled===false)){const guest=ok(await db.from('guests').select('category').eq('event_id',e.id).eq('token',token).maybeSingle());if(guest&&!activeGuest(config,guest.category))return Response.json({status:'disabled'});}
  const r=ok(await db.rpc('counter_checkin',{eid:e.id,cid:c.id,secret_hash:digest,tok:token,method}));
  if(r.guest){const t=r.guest.trainee_id?ok(await db.from('trainees').select('id,name').eq('event_id',e.id).eq('id',r.guest.trainee_id).maybeSingle()):null;r.guest=attendanceGuest(r.guest,new Map(t?[[t.id,t.name]]:[]));}return Response.json(r);
 }
 if(!staff)return fail('Not authorised',401);
 if(a==='attendanceReset'){
  if(!canManageRegistration(actor)||!can(actor,'Attendance','edit'))return fail('Attendance reset permission required',403);
  if(!uuid.test(b.id||'')||!['guests','trainees'].includes(b.kind))return fail('Invalid attendee',400);
  const person=ok(await db.from(b.kind).select('id').eq('event_id',e.id).eq('id',b.id).maybeSingle());if(!person)return fail('Attendee not found for this event',404);
  if(b.kind==='guests')return Response.json({undone:ok(await db.rpc('attendance_undo',{eid:e.id,gid:b.id,station:'Attendance reset'}))});
  const r=ok(await db.rpc('attendance_trainee_mark',{eid:e.id,tid:b.id,cid:null,secret_hash:null,station:'Attendance reset',category:'',undo:true}));return Response.json({undone:r.status==='undo'});
 }
 if(['counterProvision','counterCredentials','counterPasswordRotate'].includes(a)){
  if(!canManageRegistration(actor)||!can(actor,'Registration Counters','edit'))return fail('Counter account management permission required',403);
  if(a==='counterProvision'){const counters=(await all(db,'registration_counters',e.id)).filter(c=>!c.archived&&!namedCounter(c));let provisioned=0;for(const c of counters){await provisionCounter(db,c);provisioned++}return Response.json({provisioned});}
  if(!uuid.test(b.id||''))return fail('Invalid counter',400);
  const c=ok(await db.from('registration_counters').select('*').eq('event_id',e.id).eq('id',b.id).eq('archived',false).maybeSingle());if(!c)return fail('Counter not found',404);
  if(namedCounter(c))return fail('Registration IC counter uses named accounts only',403);
  return Response.json(await revealCounter(db,c,a==='counterPasswordRotate'));
 }
 if(a==='sitrepFormatSave'){
  if(!canEditReportPreview(actor)||!can(actor,'SITREP'))return fail('Report format editing permission required',403);
  const format=validateReportFormat(b.type,b.format),settings=normaliseSettings(e.sitrep_settings);
  const previous=settings.reportFormats[b.type]??null;
  if(b.previous!==previous)return fail('Another user changed this report format. Cancel and reopen the editor to load the latest format.',409);
  if(format===null)delete settings.reportFormats[b.type];else settings.reportFormats[b.type]=format;
  const saved=ok(await db.from('events').update({sitrep_settings:settings}).eq('id',e.id).select('sitrep_settings').single());
  return Response.json(saved.sitrep_settings);
 }
 if(a==='staffSummary'){
  if(!['Overview','SITREP','Registration Counters','Seating Management','Reports'].some(m=>can(actor,m)))return fail('Not authorised',403);
  const overview=can(actor,'Overview')||can(actor,'SITREP')||can(actor,'Reports'),counterView=can(actor,'Registration Counters'),seatingView=can(actor,'Seating Management');
  const gs=await all(db,'guests',e.id),ts=overview?await all(db,'trainees',e.id):[],cs=counterView||can(actor,'SITREP')||admin?await all(db,'registration_counters',e.id):[];
  const r={};if(overview){r.expected=gs.filter(g=>activeGuest(config,g.category)).length;r.arrived=gs.filter(g=>g.arrived_at&&activeGuest(config,g.category)).length;r.trainees=ts.length;r.traineeArrived=config.participant.enabled?ts.filter(t=>t.arrived_at).length:0;r.quota=ts.reduce((n,t)=>n+(t.quota??e.quota),0);r.registered=gs.filter(g=>g.trainee_id).length;r.categories=normaliseSettings(e.sitrep_settings).category?reportData(e,gs,ts,[],false).categories:[];}
  if(counterView)r.counters=cs.filter(c=>!c.archived).map(c=>({id:c.id,name:c.name,personnel:c.personnel,status:c.status,last_seen:c.last_seen,count:gs.filter(g=>g.arrived_at&&g.counter_id===c.id&&activeGuest(config,g.category)).length}));
  if(seatingView||can(actor,'SITREP')){r.allocated=gs.filter(g=>g.seating_target).length;r.seated=gs.filter(g=>g.seated_at&&g.arrived_at).length;r.zones=(e.seating_layout?.targets||[]).filter(t=>t.type==='zone').map(t=>({name:t.label,capacity:t.capacity,allocated:gs.filter(g=>g.seating_target===t.id).length,seated:gs.filter(g=>g.seating_target===t.id&&g.seated_at&&g.arrived_at).length}));}
  if(can(actor,'SITREP')){r.sitreps={};for(const reg of [false,true]){const d=reportData(e,gs,ts,cs,reg);if(!can(actor,'Trainees')&&!can(actor,'Attendance'))for(const group of d.corpsReports||[])for(const team of group.teams)team.representatives=team.representatives.map(r=>({present:r.present}));const cfg={...normaliseSettings(e.sitrep_settings),outstanding:admin&&normaliseSettings(e.sitrep_settings).outstanding,counter:(counterView||can(actor,'SITREP'))&&normaliseSettings(e.sitrep_settings).counter};const report=reportPresentation(e,d,cfg,reg,new Date(),true);r.sitreps[reg?'Registration':'Attendance']={metrics:cfg.overall?d.metrics:[],attendanceMetricRows:!reg&&cfg.overall?d.attendanceMetricRows:null,percent:cfg.percentage&&cfg.overall?d.percent:null,categories:reg&&cfg.category?d.categories:[],awardRows:d.awardRows,corpsReports:d.corpsReports,byCounter:reg||!cfg.counter?[]:d.byCounter,text:report.text,report}}r.sitrep_settings=normaliseSettings(e.sitrep_settings);}
  return Response.json(r);
 }
 if(!admin){
  if(a==='list'){
   if(!can(actor,'Guests')&&!can(actor,'Trainees')&&!can(actor,'E-Ticket Readiness Check')&&!(can(actor,'Seating Management')&&can(actor,'Seating Management','edit'))&&!(can(actor,'Attendance')&&!actor.counter_id))return fail('Guest list access denied',403);
   const roster=await all(db,'trainees',e.id),names=new Map(roster.map(t=>[t.id,t.name])),rows=await all(db,'guests',e.id);
   return Response.json(rows.map(g=>{const {id,name,category,seat,seating_target,seated_at,arrived_at,inviter_name}=attendanceGuest(g,names);
    if(can(actor,'Guests')){const {token,...rest}=g;return {...rest,...attendanceGuest(g,names)}}
    if(can(actor,'Attendance')&&!actor.counter_id)return {...attendanceGuest(g,names),trainee_id:g.trainee_id};
    if(can(actor,'Seating Management')&&can(actor,'Seating Management','edit'))return {id,name,category,seat,seating_target,seated_at,arrived_at,inviter_name,trainee_id:g.trainee_id};
    return {id,name,category,trainee_id:g.trainee_id,inviter_name};
   }));
  }
  if(a==='ticketGet'&&can(actor,'E-Ticket Readiness Check')){const r=ok(await db.from('ticket_templates').select('config').eq('event_id',e.id).maybeSingle());return Response.json(r?.config||null);}
  if(a==='trainees'&&!can(actor,'Trainees')&&(can(actor,'E-Ticket Readiness Check')||can(actor,'Guests')))return Response.json((await all(db,'trainees',e.id)).map(({id,name,artwork_number})=>({id,name,...(can(actor,'E-Ticket Readiness Check')?{artwork_number}:{})})));
  if(a==='seatingGet'&&can(actor,'Usher Management')&&!can(actor,'Seating Management')){const l=e.seating_layout||{};return Response.json({name:l.name||'Venue layout',mode:l.mode||'free',width:l.width||1000,height:l.height||700,image:'',targets:[],edges:[],nodes:(l.nodes||[]).filter(n=>n.kind==='entrance')});}
  const perm=actionPermission(a,b);if(!perm||!can(actor,perm[0],perm[1])||!can(actor,perm[0]))return fail('Permission denied',403);
  if(['scan','manual','undoAttendance','logs'].includes(a)&&actor.counter_id)return fail('Use your assigned counter station',403);
  if(a==='counterList'&&!['create','edit','delete'].some(v=>can(actor,'Registration Counters',v)))return fail('Use read-only counter summary',403);
  if(a==='logs'&&!can(actor,'Attendance','edit'))return fail('Attendance log access denied',403);
  // Existing handlers have an admin gate. Elevate only this explicitly authorised action after event and role checks.
  admin=true;
 }
 if(['counterList','counterSave','counterRotate','counterArchive'].includes(a)){
  if(!admin)return fail('Admin only',403);
  if(a==='counterList'){const cs=await all(db,'registration_counters',e.id),gs=await all(db,'guests',e.id),ts=await all(db,'trainees',e.id),logs=await all(db,'attendance_log',e.id);const icUsers=isEventManager(actor)?ok(await db.from('eventreg_users').select('id,name,username,counter_id,active').eq('event_id',e.id).eq('role','registration_ic').eq('managed_counter',false)):[];return Response.json({icUsers,counters:cs.map(c=>({...counterPublic(c),count:gs.filter(g=>g.arrived_at&&g.counter_id===c.id&&activeGuest(config,g.category)).length,participant_count:config.participant.enabled?ts.filter(t=>t.arrived_at&&t.counter_id===c.id).length:0,last_activity:logs.filter(l=>l.counter_id===c.id).reduce((v,l)=>!v||l.at>v?l.at:v,null)})),logs:logs.map(l=>({...l,participant_name:ts.find(t=>t.id===l.trainee_id)?.name||''}))});}
  if(b.id&&!uuid.test(b.id))throw Error('Invalid counter');
  if(a==='counterArchive'){if(!b.id)throw Error('Select counter');ok(await db.from('registration_counters').update({archived:true,status:'Closed',last_seen:null}).eq('event_id',e.id).eq('id',b.id));ok(await db.from('eventreg_users').update({active:false,session_after:Math.floor(Date.now()/1000)+1}).eq('event_id',e.id).eq('counter_id',b.id).eq('managed_counter',true));return Response.json({ok:true});}
  if(a==='counterRotate'){if(!b.id)throw Error('Select counter');const previous=ok(await db.from('registration_counters').select('*').eq('event_id',e.id).eq('id',b.id).single());if(namedCounter(previous))return fail('Named counters do not use access links',403);const secret=randomBytes(32).toString('hex');const c=ok(await db.from('registration_counters').update({credential_hash:hash(secret),last_seen:null}).eq('event_id',e.id).eq('id',b.id).eq('archived',false).select().single());return Response.json({counter:counterPublic(c),...(counterLinkAllowed?{secret}:{})});}
  const name=str(b.name,80),personnel=str(b.personnel,200),status=b.status||'Closed',categories=b.categories||[];
  if(!name||!['Open','Temporarily Closed','Closed'].includes(status)||!Array.isArray(categories)||categories.some(x=>!e.categories.includes(x)))throw Error('Invalid counter configuration');
  const previous=b.id?ok(await db.from('registration_counters').select('*').eq('event_id',e.id).eq('id',b.id).eq('archived',false).single()):null;
  const login_mode=namedCounter({name})?'named':b.login_mode??previous?.login_mode??'generic';if(!['generic','named'].includes(login_mode))throw Error('Invalid counter login mode');if((previous?login_mode!==(namedCounter(previous)?'named':'generic'):login_mode==='named')&&!isEventManager(actor))return fail('Only Super Admin or Event Coordinator can configure named counters',403);
  const data={name,personnel,status,categories:[...new Set(categories)],login_mode,...(login_mode==='named'&&previous&&!namedCounter(previous)?{credential_hash:hash(randomBytes(32).toString('hex')),last_seen:null}:{})};
  if(b.id){const c=ok(await db.from('registration_counters').update(data).eq('event_id',e.id).eq('id',b.id).eq('archived',false).select().single());if(namedCounter(c)){ok(await db.from('eventreg_users').update({active:false,session_after:Math.floor(Date.now()/1000)+1}).eq('event_id',e.id).eq('counter_id',c.id).eq('managed_counter',true));}const retired=namedCounter(c)?await retireAssignedCounterLogin(db,e.id,c.id):{};return Response.json({counter:counterPublic(c),...retired});}
  const secret=randomBytes(32).toString('hex');const c=ok(await db.from('registration_counters').insert({...data,event_id:e.id,credential_hash:hash(secret)}).select().single());let accountError;try{if(!namedCounter(c))await provisionCounter(db,c)}catch{accountError='Counter saved; login provisioning failed. Open Counter Credentials to retry.'}return Response.json({counter:counterPublic(c),...(counterLinkAllowed&&!namedCounter(c)?{secret}:{}),...(accountError?{accountError}:{})});
 }
 if(a==='scan'||a==='manual'){
  if(a==='scan'&&!qrToolsEnabled(e))return Response.json({status:'qr_disabled'});
  if(!admin){const {count,error}=await db.from('registration_counters').select('id',{count:'exact',head:true}).eq('event_id',e.id).eq('archived',false);if(error)throw Error(error.message);if(count) return fail('Use your assigned registration counter link',403);}
  let token=b.token;if(a==='manual'){if(!uuid.test(b.id||''))throw Error('Invalid guest');token=ok(await db.from('guests').select('token').eq('event_id',e.id).eq('id',b.id).single()).token;}
  if(!uuid.test(token||''))return Response.json({status:'invalid'});
  if(config.groups.some(g=>g.enabled===false)){const guest=ok(await db.from('guests').select('category').eq('event_id',e.id).eq('token',token).maybeSingle());if(guest&&!activeGuest(config,guest.category))return Response.json({status:'disabled'});}
  const r=ok(await db.rpc('attendance_checkin',{eid:e.id,tok:token,station:str(b.counter,80)||'Counter',method:a==='manual'?'Manual':'QR'}));
  if(r.guest){const t=r.guest.trainee_id?ok(await db.from('trainees').select('id,name').eq('event_id',e.id).eq('id',r.guest.trainee_id).maybeSingle()):null;r.guest=attendanceGuest(r.guest,new Map(t?[[t.id,t.name]]:[]));}return Response.json(r);
 }
 if(a==='list'){const rows=await all(db,'guests',e.id),roster=await all(db,'trainees',e.id),names=new Map(roster.map(t=>[t.id,t.name]));return Response.json(rows.map(g=>admin?{...g,...attendanceGuest(g,names)}:attendanceGuest(g,names)));}
 if(!admin)return fail('Admin only',403);
 if(a==='seatingGet')return Response.json(e.seating_layout||{});
 if(a==='seatingLibrary'){let q=db.from('events').select('id,name,seating_layout');if(!isSuperAdmin(actor))q=q.in('id',actor.event_ids);const list=ok(await q);return Response.json(list.filter(v=>v.id!==e.id&&v.seating_layout?.mode&&v.seating_layout.mode!=='free').map(v=>({id:v.id,name:v.name,layout_name:v.seating_layout.name})));}
 if(a==='seatingCopy'){if(!uuid.test(b.source||''))throw Error('Invalid venue');if(!eventAccess(actor,b.source))return fail('Not authorised for source event',403);const v=ok(await db.from('events').select('seating_layout').eq('id',b.source).single());return Response.json(v.seating_layout);}
 if(a==='seatingSave'){const layout=validateLayout(b.layout);if(layout.targets.some(t=>t.category&&!e.categories.includes(t.category)))throw Error('Unknown target category');ok(await db.rpc('seating_save_layout',{eid:e.id,layout}));return Response.json({ok:true});}
 if(a==='seatingAssign'){const entries=b.entries;if(!Array.isArray(entries)||!entries.length||entries.length>1000||entries.some(r=>!uuid.test(r.id||'')||typeof r.target!=='string'||r.target.length>80)||new Set(entries.map(r=>r.id)).size!==entries.length)throw Error('Invalid allocation batch (1–1000 distinct guests)');ok(await db.rpc('seating_assign',{eid:e.id,entries}));return Response.json({ok:true});}
 if(a==='sitrepSave'){const settings=normaliseSettings({...b.settings,reportFormats:e.sitrep_settings?.reportFormats});const saved=ok(await db.from('events').update({sitrep_settings:settings}).eq('id',e.id).select('sitrep_settings').single());return Response.json(saved.sitrep_settings);}
 if(a==='undoAttendance'){if(!uuid.test(b.id||''))throw Error('Invalid guest');return Response.json({undone:ok(await db.rpc('attendance_undo',{eid:e.id,gid:b.id,station:str(b.counter,80)||'Counter'}))});}
 if(a==='attendanceConfigSave'){
  const config=validateAttendanceConfig(b.config),categories=[...new Set([...(e.categories||[]),...config.groups.flatMap(g=>g.categories)])];if(categories.length>40)throw Error('Maximum of 40 event categories');
  const row=ok(await db.from('events').update({attendance_config:config,categories,inviter_label:config.participant.label}).eq('id',e.id).select().single());
  const {seating_layout,...rest}=row;return Response.json(rest);
 }
 if(a==='attendanceMapping'){const mapping={};for(const k of ['phone','car_plate']){const v=b.mapping?.[k]||'';if(v&&v!=='none'&&!(e.fields||[]).some(f=>(f.id||f.label)===v))throw Error('Invalid field mapping');mapping[k]=v;}return Response.json(ok(await db.from('events').update({attendance_fields:mapping}).eq('id',e.id).select().single()));}
 if(a==='deleteEvent'){if(b.confirmation!=='DELETE')return fail('Deletion confirmation required');ok(await db.rpc('delete_event_permanently',{eid:e.id}));return Response.json({deleted:true});}
 if(a==='deleteRecords'){
  if(!['guests','trainees'].includes(b.kind))throw Error('Invalid register');
  if(b.all!==true&&!uuid.test(b.id||''))throw Error('Invalid record');
  let query=db.from(b.kind).delete({count:'exact'}).eq('event_id',e.id);
  if(b.all!==true){query=query.eq('id',b.id);if(b.expected_revision!==undefined){if(!Number.isSafeInteger(b.expected_revision)||b.expected_revision<0)throw Error('Invalid registry revision');query=query.eq('grid_revision',b.expected_revision);}}
  const result=await query;
  if(result.error){if(b.kind==='trainees'&&result.error.code==='23503')throw Error('Cannot delete an inviter with registered guests. Delete their guests first.');throw Error(result.error.message);}
  if(b.expected_revision!==undefined&&result.count===0)throw Error('Registry conflict: record changed or was deleted. Refresh and review.');return Response.json({deleted:result.count});
 }
 if(a==='settings'){const cats=[...new Set((b.categories||[]).map(x=>str(x,80)).filter(Boolean))];if(!cats.length||cats.length>40)throw Error('Provide 1–40 categories');const quota=Number(b.quota);if(!Number.isInteger(quota)||quota<0||quota>100)throw Error('Invalid quota');const fields=(b.fields||[]).slice(0,30).map(f=>({id:uuid.test(f.id||'')?f.id:crypto.randomUUID(),legacyLabel:str((e.fields||[]).find(x=>x.id===f.id&&f.id)?.legacyLabel||(!((e.fields||[]).some(x=>x.id===f.id&&f.id))&&(e.fields||[]).some(x=>!x.id&&x.label===f.legacyLabel)?f.legacyLabel:''),500)||undefined,column:str(f.column,120),description:str(f.description,1000),label:str(f.label,500),required:!!f.required,type:['text','textarea','select','radio','checkbox','number','date','email','tel'].includes(f.type)?f.type:'text',options:Array.isArray(f.options)?[...new Set(f.options.map(x=>str(x,100)).filter(Boolean))].slice(0,50):[]})).filter(f=>f.label);if(new Set(fields.map(f=>f.id)).size!==fields.length)throw Error('Duplicate field ID');if(new Set(fields.map(f=>(f.column||f.label).toLowerCase())).size!==fields.length)throw Error('Duplicate registry column name');if(new Set(fields.map(f=>f.label)).size!==fields.length)throw Error('Duplicate field label');if(fields.some(f=>['select','radio','checkbox'].includes(f.type)&&(!f.options.length||f.options.some(o=>o.includes(' | ')))))throw Error('Choice fields require options without the separator |');return Response.json(ok(await db.from('events').update({name:str(b.name)||e.name,venue:str(b.venue),event_date:str(b.event_date),categories:cats,quota,fields,inviter_label:e.inviter_label||'Trainee',organisation_mode:['hidden','optional','required'].includes(b.organisation_mode)?b.organisation_mode:'optional',invited_category:cats.includes(b.invited_category)?b.invited_category:null,self_category:cats.includes(b.self_category)?b.self_category:null,public_open:!!b.public_open,trainee_open:!!b.trainee_open}).eq('id',e.id).select().single()));}
 if(a==='saveGuest'){const g=guestInput(b.guest,e,str(b.guest.category)||e.categories[0]);const inviter=b.guest.trainee_id||null;const gid=b.guest.id||null;if(gid){const previous=ok(await db.from('guests').select('details').eq('event_id',e.id).eq('id',gid).maybeSingle());for(const k of ['UG','RSVP','Area / Division','Unit','__attendance_phone_override'])if(previous?.details?.[k]!==undefined&&g.details[k]===undefined)g.details[k]=previous.details[k];}registryDetails(b.guest,g,e);if(b.guest.attendance_phone_override!==undefined){const phone=str(b.guest.attendance_phone_override,40);if(phone&&!/^[+0-9() .-]{5,40}$/.test(phone))throw Error('Invalid contact number');g.details.__attendance_phone_override=phone;}if((inviter&&!uuid.test(inviter))||(gid&&!uuid.test(gid)))throw Error('Invalid guest or inviter');if(gid&&b.expected_revision!==undefined){if(!Number.isSafeInteger(b.expected_revision)||b.expected_revision<0)throw Error('Invalid registry revision');return Response.json(ok(await db.rpc('save_grid_guest',{eid:e.id,gid,inviter,entry:g,expected_revision:b.expected_revision})));}return Response.json(ok(await db.rpc('save_admin_guest',{eid:e.id,gid,inviter,entry:g})));}
 if(a==='previewImport'||a==='import'||a==='importTrainees'){
  const kind=a==='previewImport'?b.kind:a==='importTrainees'?'trainees':'guests';
  if(!['trainees','guests'].includes(kind)||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>500)throw Error('Import 1–500 rows per batch');
  const roster=await all(db,'trainees',e.id),catalog=catalogOf(e),guestRows=kind==='guests'?await all(db,'guests',e.id):[],allocated=new Map(roster.map(t=>[t.id,guestRows.filter(g=>g.trainee_id===t.id).length]));
  const names=new Set(roster.map(t=>nameKey(t.name))),numbers=new Set(roster.map(t=>numberKey(t.artwork_number)).filter(Boolean));
  const valid=[],issues=b.rows.map(r=>{try{
    if(kind==='guests'){
      const entry=guestInput(r,e,str(r.category)||e.categories[0]),inviterName=str(r.inviter_name),matches=inviterName?roster.filter(t=>nameKey(t.name)===nameKey(inviterName)):[];
      if(inviterName&&matches.length!==1)throw Error('Inviter not found or ambiguous: '+inviterName);
      const inviter=matches[0],phone=str(r.attendance_phone,40);if(phone&&!/^[+0-9() .-]{5,40}$/.test(phone))throw Error('Invalid contact number');
      if(inviter&&(allocated.get(inviter.id)||0)>=(inviter.quota??e.quota))throw Error('Guest allocation exceeded for '+inviter.name);
      if(catalog.enabled&&r.import_ug){const corps=findCorps(catalog,r.import_ug);if(!corps)throw Error('Unknown guest UG / corps: '+r.import_ug);if(inviter&&findCorps(catalog,catalogValue(inviter.details,'UG'))?.name!==corps.name)throw Error('Guest UG does not match inviter');entry.details.UG=corps.name;}
      if(r.import_rsvp)entry.details.RSVP=normaliseRSVP(str(r.import_rsvp,80));registryDetails(r,entry,e);
      if(inviter)allocated.set(inviter.id,(allocated.get(inviter.id)||0)+1);
      valid.push({...entry,trainee_id:inviter?.id||null,attendance_phone:phone,source:'import'});return 'Valid';
    }
    const name=str(r.name),nk=nameKey(name),quota=r.quota===''||r.quota==null?null:Number(r.quota);
    const raw=String(r.artwork_number??'').trim(),num=numberKey(raw);
    if(!nk||quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100))throw Error('Invalid name or quota');
    if(raw&&!num)throw Error('Invalid artwork number');
    if(names.has(nk))throw Error('Duplicate name');
    if(num&&numbers.has(num))throw Error('Duplicate artwork number');
    const parsed=Object.fromEntries((e.roster_fields||[]).map(f=>[f,str(r.details?.[f],500)])),details=validateAwardDetails(catalog,parsed);names.add(nk);if(num)numbers.add(num);
    valid.push({event_id:e.id,name,quota,artwork_number:num||null,details});return 'Valid';
  }catch(err){return err.message;}});
  if(a==='previewImport')return Response.json({issues});
  if(issues.some(x=>x!=='Valid'))throw Error('Import validation failed: row '+(issues.findIndex(x=>x!=='Valid')+1)+' — '+issues.find(x=>x!=='Valid')+'. Reopen the import preview.');
  return Response.json(ok(kind==='guests'?await db.rpc('import_event_guests_v014',{eid:e.id,entries:valid}):await db.from(kind).insert(valid).select()));
 }
 if(a==='trainees'){return Response.json(await all(db,'trainees',e.id));}
 if(a==='rosterFields'){let fields=(Array.isArray(b.fields)?b.fields:[]).map(x=>str(x,80)).filter(Boolean);if(catalogOf(e).enabled)fields=awardRosterFields(fields);if(e.workspace_config?.modules?.includes('Organisation Lists'))fields=organisationRosterFields(fields);if(fields.length>30||new Set(fields.map(x=>x.toLowerCase())).size!==fields.length||fields.some(x=>['name','number','quota','registered','remaining','guest','status'].includes(x.toLowerCase())))throw Error('Invalid or duplicate nominal roll column');return Response.json(ok(await db.from('events').update({roster_fields:fields}).eq('id',e.id).select().single()));}
 if(a==='saveTrainee'){const input=a==='saveTrainee'?[b.record]:b.rows;if(!Array.isArray(input)||!input.length||input.length>500)throw Error('Provide 1–500 records');const roster=await all(db,'trainees',e.id);const seen=new Set();const records=input.map(r=>{const name=str(r.name);const quota=r.quota===''||r.quota==null?null:Number(r.quota);if(!name||(quota!==null&&(!Number.isInteger(quota)||quota<0||quota>100)))throw Error('Invalid name/quota');const matches=roster.filter(t=>nameKey(t.name)===nameKey(name)&&t.id!==r.id);if(matches.length||seen.has(nameKey(name)))throw Error('Duplicate name: '+name);seen.add(nameKey(name));const existing=roster.find(t=>t.id===r.id);if(r.id&&!existing)throw Error('Invalid inviter');const raw=String(r.artwork_number??existing?.artwork_number??'').trim();const artwork_number=raw?numberKey(raw):null;if(raw&&!artwork_number)throw Error('Invalid artwork number: '+name);return {id:r.id,event_id:e.id,name,quota,artwork_number,details:validateAwardDetails(catalogOf(e),{...Object.fromEntries(Object.entries(existing?.details||{}).filter(([k])=>!catalogOf(e).enabled||!['UG','Awards','Promotion','Team Awards','Team Award Representative'].includes(canonicalField(k)))),...Object.fromEntries((e.roster_fields||[]).map(f=>[f,str(Object.hasOwn(r.details||{},f)?r.details[f]:catalogOf(e).enabled?catalogValue(r.details,canonicalField(f)):undefined,500)]))})}});if(a==='saveTrainee'&&records[0].id){const {id,...data}=records[0];let q=db.from('trainees').update(data).eq('event_id',e.id).eq('id',id);if(b.expected_revision!==undefined){if(!Number.isSafeInteger(b.expected_revision)||b.expected_revision<0)throw Error('Invalid registry revision');const saved=ok(await q.eq('grid_revision',b.expected_revision).select().maybeSingle());if(!saved)throw Error('Registry conflict: participant changed or was deleted. Refresh and review.');return Response.json(saved);}return Response.json(ok(await q.select().single()));}return Response.json(ok(await db.from('trainees').insert(records.map(({id,...r})=>r)).select()));}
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

