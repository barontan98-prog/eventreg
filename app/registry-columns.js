import {catalogOf,canonicalField,catalogValue,findCorps,splitList} from './awards-model';
import {eventFeatures,qrToolsEnabled} from './workspace-config';
const value=(r,k)=>r[k]??'';
const column=(key,label,extra={})=>({key,label,get:r=>value(r,key),set:(r,v)=>({...r,[key]:v}),...extra});
const detail=(key,label,extra={})=>({key:'detail:'+key,label,get:r=>r.details?.[key]??'',set:(r,v)=>({...r,details:{...r.details,[key]:v}}),...extra});
const readonly=(key,label,get)=>({key,label,get,readonly:true});
export function rosterColumns(event,guests){
 const allocation=eventFeatures(event).guestAllocations,catalog=catalogOf(event),cols=[column('name','Name',{required:true,width:280})];
 if(qrToolsEnabled(event))cols.push(column('artwork_number','Artwork No.',{width:115}));
 for(const f of event.roster_fields||[]){
  const canonical=canonicalField(f),controlled=catalog.enabled&&['UG','Awards','Promotion','Team Awards','Team Award Representative'].includes(canonical);
  const col=detail(f,f,{get:r=>catalog.enabled?catalogValue(r.details,canonical):r.details?.[f]??''});
  if(controlled){
   col.type=canonical==='UG'?'select':'multi';col.required=canonical==='UG';
   col.options=r=>{if(canonical==='UG')return catalog.corps.map(c=>({value:c.name,label:c.name}));const corps=findCorps(catalog,catalogValue(r.details,'UG'));const k=canonical==='Awards'?'awards':canonical==='Promotion'?'promotions':'teams';const values=canonical==='Team Award Representative'?(corps?.teams||[]).filter(v=>splitList(catalogValue(r.details,'Team Awards')).includes(v)):corps?.[k]||[];return values.map(v=>({value:v,label:v}));};
   col.set=(r,v)=>({...r,details:{...Object.fromEntries(Object.entries(r.details||{}).filter(([k])=>canonicalField(k)!==canonical)),[f]:v}});
  }
  cols.push(col);
 }
 if(allocation)cols.push(column('quota','Quota',{type:'number',width:100}),readonly('registered','Registered',r=>guests.filter(g=>g.trainee_id===r.id).length),readonly('remaining','Remaining',r=>Math.max(0,(r.quota===''||r.quota==null?event.quota:Number(r.quota))-guests.filter(g=>g.trainee_id===r.id).length)),readonly('guests','Guests',r=>guests.filter(g=>g.trainee_id===r.id).map(g=>g.name).join(', ')));
 cols.push(readonly('attendance','Attendance',r=>r.arrived_at?'Present':'Pending'));
 return cols;
}
export function guestColumns(event,categories,trainees,showInviter=true,showSeat=true){
 const cols=[column('name','Name',{required:true,width:280}),column('category','Category',{type:'select',required:true,options:()=>categories.map(v=>({value:v,label:v}))}),column('attendance_phone_override','Contact Number',{get:r=>r.attendance_phone_override??r.phone??r.attendance_phone??''})];
 if(showInviter&&eventFeatures(event).guestAllocations)cols.push(column('trainee_id',event.inviter_label||'Trainee',{type:'select',options:()=>trainees.map(t=>({value:t.id,label:t.name})),get:r=>r.trainee_id||''}));
 if(event.organisation_mode!=='hidden')cols.push(column('organisation','Organisation',{required:event.organisation_mode==='required'}));
 if(showSeat)cols.push(column('seat','Seat'));
 for(const f of event.fields||[]){const key=f.id||f.label,opts=(f.options||[]).map(v=>({value:v,label:v}));cols.push(detail(key,f.column||f.label,{get:r=>r.details?.[key]??r.details?.[f.legacyLabel||f.label]??'',type:f.type==='checkbox'?'multi':['select','radio'].includes(f.type)?'select':'text',required:!!f.required,options:()=>opts}));}
 cols.push(readonly('attendance','Attendance',r=>r.arrived_at?'Present':'Pending'));return cols;
}
export const splitValues=v=>String(v??'').split(/[|;\n]/).map(x=>x.trim()).filter(Boolean);
export function displayCell(c,r){const v=c.get(r);if(c.type==='select')return c.options(r).find(x=>x.value===v)?.label??String(v??'');return String(v??'');}
export function applyCell(c,r,value){
 if(c.readonly)return r;
 const v=String(value??'').trim();
 if(c.type==='select'&&v){const options=c.options(r),match=options.find(o=>String(o.value).toLowerCase()===v.toLowerCase())||options.find(o=>o.label.toLowerCase()===v.toLowerCase());if(!match)throw Error('Invalid '+c.label+': '+v);return c.set(r,match.value);}
 if(c.type==='multi'&&v){const opts=c.options(r),matches=splitValues(v).map(x=>{const m=opts.find(o=>String(o.value).toLowerCase()===x.toLowerCase()||o.label.toLowerCase()===x.toLowerCase());if(!m)throw Error('Invalid '+c.label+': '+x);return m.value;});return c.set(r,[...new Set(matches)].join(' | '));}
 return c.set(r,v);
}
export function validateGridRow(cols,r){
 for(const c of cols){if(c.readonly)continue;const v=c.get(r);if(c.required&&!String(v??'').trim())throw Error(c.label+' is required');if(c.type==='select'||c.type==='multi')applyCell(c,r,v);}
}
