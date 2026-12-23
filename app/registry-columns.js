import {organisationOf,organisationField,organisationOptions,organisationLabel} from './organisation-model';
import {normaliseRSVP,guestRsvp,primaryContactField} from './attendance-model';
import {catalogOf,canonicalField,catalogValue,findCorps,splitList} from './awards-model';
import {eventFeatures,qrToolsEnabled} from './workspace-config';
// Presentation is independent of whether event catalogue validation is enabled.
export const isAwardListField=label=>['Awards','Promotion','Team Awards','Team Award Representative'].includes(canonicalField(label))||/^(?:individualawards?|awards?promotions?|promotions?awards?|teamawardreps?)$/.test(String(label??'').toLowerCase().replace(/[^a-z0-9]/g,''));
const value=(r,k)=>r[k]??'';
const column=(key,label,extra={})=>({key,label,get:r=>value(r,key),set:(r,v)=>({...r,[key]:v}),...extra});
const detail=(key,label,extra={})=>({key:'detail:'+key,label,get:r=>r.details?.[key]??'',set:(r,v)=>({...r,details:{...r.details,[key]:v}}),...extra});
const readonly=(key,label,get)=>({key,label,get,readonly:true});
export function rosterColumns(event,guests){
 const org=organisationOf(event),allocation=eventFeatures(event).guestAllocations,catalog=catalogOf(event),cols=[column('name','Name',{required:true,width:280})];
 if(qrToolsEnabled(event))cols.push(column('artwork_number','Artwork No.',{width:115}));
 for(const f of event.roster_fields||[]){
  const canonical=canonicalField(f),controlled=catalog.enabled&&['UG','Awards','Promotion','Team Awards','Team Award Representative'].includes(canonical);
  const col=detail(f,f,{listDisplay:isAwardListField(f),get:r=>catalog.enabled?catalogValue(r.details,canonical):r.details?.[f]??''});
  if(canonical==='RSVP'){col.type='select';col.options=r=>[...new Set(['Yes','No',...(col.get(r)&&!['Yes','No'].includes(col.get(r))?[col.get(r)]:[])])].map(v=>({value:v,label:v}));col.normalise=normaliseRSVP;col.set=(r,v)=>({...r,details:{...Object.fromEntries(Object.entries(r.details||{}).filter(([k])=>canonicalField(k)!=='RSVP')),[f]:v}});col.get=r=>{const v=normaliseRSVP(catalogValue(r.details,canonical));return v==='Not recorded'?'':v};}
  if(controlled){
   col.type=canonical==='UG'?'select':'multi';col.required=canonical==='UG';
   col.options=r=>{if(canonical==='UG')return catalog.corps.map(c=>({value:c.name,label:c.name}));const corps=findCorps(catalog,catalogValue(r.details,'UG'));const k=canonical==='Awards'?'awards':canonical==='Promotion'?'promotions':'teams';const values=canonical==='Team Award Representative'?(corps?.teams||[]).filter(v=>splitList(catalogValue(r.details,'Team Awards')).includes(v)):corps?.[k]||[];return values.map(v=>({value:v,label:v}));};
   col.set=(r,v)=>({...r,details:{...Object.fromEntries(Object.entries(r.details||{}).filter(([k])=>canonicalField(k)!==canonical)),[f]:v}});
  }
  const orgField=organisationField(f);
  if(orgField==='Designation'&&org.groups.some(g=>g.designations.length)){
   col.type='select';col.freeText=r=>!organisationOptions(org,r.details,orgField).length;col.options=r=>[...new Set([...organisationOptions(org,r.details,orgField),...(col.get(r)?[col.get(r)]:[])])].map(v=>({value:v,label:v}));
  }
  if(org.groups.length&&['UG','Area / Division','Unit'].includes(orgField)&&!controlled){
   col.type='select';if(orgField!=='UG')col.label=organisationLabel(org,orgField);
   col.options=r=>{const options=organisationOptions(org,r.details,orgField),current=String(col.get(r)||'');return [...new Set([...options,...(current?[current]:[])])].map(v=>({value:v,label:v}))};
  }
  cols.push(col);
 }
 if(allocation)cols.push(column('quota','Quota',{type:'number',width:100}),readonly('registered','Registered',r=>guests.filter(g=>g.trainee_id===r.id).length),readonly('remaining','Remaining',r=>Math.max(0,(r.quota===''||r.quota==null?event.quota:Number(r.quota))-guests.filter(g=>g.trainee_id===r.id).length)),readonly('guests','Guests',r=>guests.filter(g=>g.trainee_id===r.id).map(g=>g.name).join(', ')));
 cols.push({...readonly('attendance','Attendance',r=>r.arrived_at?'Present':'Pending'),width:180});
 return cols;
}
export function guestColumns(event,categories,trainees,showInviter=true,showSeat=true,compact=false){
 const primary=primaryContactField(event),org=organisationOf(event),cols=[column('name','Name',{required:true,width:280}),column('category','Category',{type:'select',required:true,options:()=>categories.map(v=>({value:v,label:v}))}),column('attendance_phone_override','Contact Number',{get:r=>r.attendance_phone_override??r.phone??r.attendance_phone??'',set:(r,v)=>({...r,attendance_phone_override:v,details:{...r.details,...Object.fromEntries((primary?[primary]:[]).map(f=>[f.id||f.label,v]))}})})];
 if(showInviter&&eventFeatures(event).guestAllocations)cols.push(column('trainee_id',event.inviter_label||'Trainee',{type:'select',options:()=>trainees.map(t=>({value:t.id,label:t.name})),get:r=>r.trainee_id||''}));
 if(event.organisation_mode!=='hidden')cols.push(column('organisation','Organisation',{required:event.organisation_mode==='required'}));
 if(showSeat)cols.push(column('seat','Seat'));
 const rsvpField=(event.fields||[]).find(f=>canonicalField(f.label)==='RSVP'||canonicalField(f.column)==='RSVP');
 cols.push(column('registry_rsvp','RSVP',{type:'select',normalise:normaliseRSVP,get:r=>{const v=r.registry_rsvp??guestRsvp(event,r);return v==='Not recorded'?'':v},options:r=>[...new Set(['Yes','No',...(!['Yes','No','Not recorded',''].includes(guestRsvp(event,r))?[guestRsvp(event,r)]:[])])].map(v=>({value:v,label:v})),set:(r,v)=>{const field=rsvpField&&(rsvpField.id||rsvpField.label);const equivalent=rsvpField?.options?.find(x=>normaliseRSVP(x)===v);return {...r,registry_rsvp:v,...(field?{details:{...r.details,[field]:equivalent??v}}:{})}}}));
 if(org.groups.length)for(const f of ['UG','Area / Division','Unit',...(org.groups.some(g=>g.designations.length)&&!(event.fields||[]).some(f=>canonicalField(f.label)==='Designation')?['Designation']:[])]){
  const get=r=>r.registry_org?.[f]??catalogValue(r.details,f),details=r=>({...r.details,...r.registry_org});
  cols.push(column('registry_org:'+f,f==='UG'?'UG':organisationLabel(org,f),{type:'select',get,freeText:r=>f==='Designation'&&!organisationOptions(org,details(r),f).length,options:r=>[...new Set([...organisationOptions(org,details(r),f),...(get(r)?[get(r)]:[])])].map(v=>({value:v,label:v})),set:(r,v)=>({...r,registry_org:{...r.registry_org,[f]:v}})}));
 }
 for(const f of event.fields||[]){if(f===rsvpField)continue;const key=f.id||f.label,isRSVP=canonicalField(f.label)==='RSVP'||canonicalField(f.column)==='RSVP',opts=(f.options||[]).map(v=>({value:v,label:v}));cols.push(detail(key,f.column||f.label,{listDisplay:isAwardListField(f.label)||isAwardListField(f.column),get:r=>{const v=r.details?.[key]??r.details?.[f.legacyLabel||f.label]??'';return isRSVP&&v?normaliseRSVP(v):v},...(isRSVP?{normalise:normaliseRSVP}:{}),type:isRSVP?'select':f.type==='checkbox'?'multi':['select','radio'].includes(f.type)?'select':'text',required:!!f.required,options:()=>isRSVP?['Yes','No'].map(v=>({value:v,label:v})):opts}));}
 cols.push({...readonly('attendance','Attendance',r=>r.arrived_at?'Present':'Pending'),width:180});
 if(compact){const keys=['name','attendance_phone_override','registry_rsvp','trainee_id'];const extra=cols.filter(c=>c.required&&c.key!=='category'&&!keys.includes(c.key)&&!(c.key.startsWith('detail:')&&(event.fields||[]).some(f=>'detail:'+(f.id||f.label)===c.key&&f===primary)));return [...keys.map(k=>cols.find(c=>c.key===k)).filter(Boolean),...extra,cols.find(c=>c.key==='attendance')]}
 return cols;
}
export const splitValues=v=>String(v??'').split(/[|;\n]/).map(x=>x.trim()).filter(Boolean);
export const cellLines=(c,r)=>c.type==='multi'||c.listDisplay?splitValues(c.get(r)):[];
export const isEmptyCell=(c,r)=>c.type==='multi'||c.listDisplay?splitValues(c.get(r)).length===0:String(c.get(r)??'').trim()==='';
// Limit the missing-data cue to the four requested field families, including renamed
// organisation headings. Other optional fields must retain their standard appearance.
export function isMissingDataField(c){
 const field=String(c.key??'').replace(/^(?:detail:|registry_org:)/,'');
 if(['attendance_phone_override','registry_rsvp'].includes(field))return true;
 return [c.label,field].some(name=>{
  const v=String(name??'').trim(),compact=v.toLowerCase().replace(/[^a-z0-9]/g,'');
  return ['Contact Number','RSVP','Area / Division','Unit'].includes(organisationField(v))||
   ['areadivisiondistrict','areadivdistrict','unitschoolcorps','schoolunitcorps','mobilenumber','telephonenumber','handphonenumber'].includes(compact);
 });
}
export const shouldHighlightEmptyCell=(c,r)=>isMissingDataField(c)&&isEmptyCell(c,r);
export function displayCell(c,r){const v=c.get(r);if(c.type==='select')return c.options(r).find(x=>x.value===v)?.label??String(v??'');return String(v??'');}
export function applyCell(c,r,value){
 if(c.readonly)return r;
 const raw=String(value??'').trim(),v=raw&&c.normalise?c.normalise(raw):raw;
 if(c.type==='select'&&v&&!c.freeText?.(r)){const options=c.options(r),match=options.find(o=>String(o.value).toLowerCase()===v.toLowerCase())||options.find(o=>o.label.toLowerCase()===v.toLowerCase());if(!match)throw Error('Invalid '+c.label+': '+v);return c.set(r,match.value);}
 if(c.type==='multi'&&v){const opts=c.options(r),matches=splitValues(v).map(x=>{const m=opts.find(o=>String(o.value).toLowerCase()===x.toLowerCase()||o.label.toLowerCase()===x.toLowerCase());if(!m)throw Error('Invalid '+c.label+': '+x);return m.value;});return c.set(r,[...new Set(matches)].join(' | '));}
 return c.set(r,v);
}
export function validateGridRow(cols,r){
 for(const c of cols){if(c.readonly)continue;const v=c.get(r);if(c.required&&!String(v??'').trim())throw Error(c.label+' is required');if(c.type==='select'||c.type==='multi')applyCell(c,r,v);}
}

