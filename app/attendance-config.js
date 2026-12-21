// Config is per event. Unmapped guest categories always remain in the fallback group.
const clean=(v,n=80)=>String(v??'').trim().slice(0,n);
const uniq=a=>[...new Set(a)];
const group=(id,label,categories=[],fallback=false,showInviter=true)=>({id,label,categories,fallback,showInviter,walkIn:true,enabled:true});
export const isAwardeeEvent=event=>/^awardee$/i.test(event?.inviter_label||event?.attendance_config?.participant?.label||'');
export const requiredVerificationFields=(event,config=attendanceConfig(event))=>isAwardeeEvent(event)?[]:config.participant.verifyFields;
export const participantFields=[['category','UG / Category'],['designation','Designation / Rank'],['area','Area / Division'],['unit','Unit / School'],['awards','Awards'],['team','Team Award Representative'],['promotion','Promotion']];
export const presets=[['htc','HTC Promotion and Awards Ceremony'],['cltc','Cadet Lieutenant Course Passing Out Parade'],['otc','Officer Training Course Commissioning Parade'],['custom','Custom event']];
export function attendancePreset(type,event={}){
 const cats=event.categories||[],school=cats.filter(c=>/school leader/i.test(c)),district=cats.filter(c=>/district leader/i.test(c));
 const schoolGroup=group('school','School leaders',school.length?school:['School Leader'],false,false);
 const guest=group('guest','Guests',[],true,true);
 const participant={enabled:type==='htc'||type==='custom',label:type==='htc'?'Awardee':event.inviter_label||'Participant',verifyFields:[]};
 return {version:1,participant,groups:type==='otc'?[guest,group('leadership','School / District leaders',[...(school.length?school:['School Leader']),...(district.length?district:['District Leader'])],false,false)]:type==='custom'?[guest]:[guest,schoolGroup]};
}
export function defaultAttendance(event={}){
 const leaders=(event.categories||[]).filter(c=>/school leader/i.test(c));
 return {version:1,participant:{enabled:true,label:event.inviter_label||'Trainee',verifyFields:[]},groups:[group('guest','Guests',[],true,true),...(leaders.length?[group('school','School leaders',leaders,false,false)]:[])]};
}
export function validateAttendanceConfig(input){
 if(!input||!Array.isArray(input.groups)||input.groups.length<1||input.groups.length>12)throw Error('Configure 1–12 attendance groups');
 const p=input.participant||{},label=clean(p.label);if(!label)throw Error('Participant label is required');
 const verifyFields=uniq((Array.isArray(p.verifyFields)?p.verifyFields:[]).map(v=>clean(v,100)).filter(Boolean));if(verifyFields.length>30)throw Error('Too many verification fields');
 const groups=input.groups.map(g=>{const id=clean(g.id,64),label=clean(g.label),categories=uniq((Array.isArray(g.categories)?g.categories:[]).map(c=>clean(c)).filter(Boolean));if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||id==='participant'||!label)throw Error('Every group requires a valid ID and name');return {id,label,categories:g.fallback?[]:categories.length?categories:[label],fallback:!!g.fallback,showInviter:g.showInviter!==false,walkIn:g.walkIn!==false,enabled:g.enabled!==false}});
 if(groups.filter(g=>g.fallback).length!==1)throw Error('There must be one group for remaining guest categories');
 if(uniq(groups.map(g=>g.id)).length!==groups.length||uniq(groups.map(g=>g.label.toLowerCase())).length!==groups.length)throw Error('Group names and IDs must be unique');
 const categories=groups.flatMap(g=>g.categories);if(uniq(categories).length!==categories.length)throw Error('A guest category can belong to only one group');
 return {version:1,participant:{enabled:p.enabled!==false,label,verifyFields},groups};
}
export function attendanceConfig(event={}){
 if(event.attendance_config?.version===1){try{return validateAttendanceConfig({...event.attendance_config,participant:{...event.attendance_config.participant,label:event.inviter_label||event.attendance_config.participant.label}})}catch{}}
 return defaultAttendance(event);
}
export function guestGroup(config,category){return config.groups.find(g=>!g.fallback&&g.categories.includes(category))||config.groups.find(g=>g.fallback)}
export function guestCategories(config,groupId,categories){return categories.filter(c=>guestGroup(config,c)?.id===groupId)}
export const participantQR=code=>'eventreg-participant:'+code;
export const participantToken=value=>String(value||'').startsWith('eventreg-participant:')?String(value).slice('eventreg-participant:'.length):null;
export const verifyLabel=(key)=>participantFields.find(([id])=>id===key)?.[1]||key.replace(/^custom:/,'');
export const verifyValue=(person,key)=>key.startsWith('custom:')?person.details?.[key.slice(7)]:person[key];

export const activeGuest=(config,category)=>guestGroup(config,category)?.enabled!==false;
