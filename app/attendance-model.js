export function normaliseRSVP(value){const v=String(value??'').trim();if(/^(y|yes|confirmed|attending|true|registered|1)$/i.test(v))return 'Yes';if(/^(n|no|declined|not attending|false|0)$/i.test(v))return 'No';return v||'Not recorded'}
export const isPhoneField=f=>f.type==='tel'||/\b(phone|mobile|contact number|contact no|telephone|handphone)\b/i.test([f.label,f.column].join(' '));
export const primaryContactField=event=>{const fields=event.fields||[],mapped=event.attendance_fields?.phone;if(mapped&&mapped!=='none')return fields.find(f=>(f.id||f.label)===mapped);const matches=fields.filter(isPhoneField);return matches.length===1?matches[0]:undefined;};
export const inviterSummary=t=>t?{id:t.id,name:t.name,category:t.category,designation:t.designation,area:t.area,unit:t.unit,arrived_at:t.arrived_at}:null;
export function attendanceContact(event,guest,kind){
 const fields=event.fields||[], details=guest.details||{}, mapping=event.attendance_fields||{};
 const key=f=>f.id||f.label;
 const value=f=>String(details[key(f)]??details[f.legacyLabel||f.label]??'');
 if(mapping[kind]==='none')return '';
 if(mapping[kind]){const f=fields.find(f=>key(f)===mapping[kind]);return f?value(f):'';}
 const pattern=kind==='phone'?/\b(phone|mobile|contact number|telephone|handphone)\b/i:/\b(car plate|vehicle plate|licen[cs]e plate|registration number|number plate)\b/i;
 const matches=fields.filter(f=>pattern.test([f.column,f.label,f.description].join(' '))||(kind==='phone'&&f.type==='tel'));
 return matches.length===1?value(matches[0]):'';
}
export const detailValue=(details={},...labels)=>{const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');for(const label of labels){const hit=Object.keys(details||{}).find(k=>norm(k)===norm(label));if(hit&&String(details[hit]??'').trim())return String(details[hit]);}return ''};
export function rosterAttendance(t,event){
 const d=t.details||{},v=(...a)=>detailValue(d,...a);
 return {id:t.id,name:t.name,arrived_at:t.arrived_at,counter:t.counter,counter_id:t.counter_id,phone:v('Phone Number','Contact Number','Contact No','Phone','Mobile','Handphone','HP No','Telephone'),category:v('UG','Uniformed Group','Category','Organisation'),rsvp:normaliseRSVP(v('RSVP','RSVP Status','Attendance RSVP')),designation:v('Designation','Rank'),area:v('Area/Div','Area / Division','Area','Division','District'),unit:v('Unit','School','Corps','Organisation'),awards:v('Awards','Award','Award Category','Award(s)'),team:v('Team Award Representative','Team Award Rep'),teams:v('Team Awards','Team Award','Team Memberships','Team Award(s)'),promotion:v('Promotion','Promotions'),details:Object.fromEntries((event.roster_fields||[]).map(k=>[k,d[k]??'']))};
}
export function guestRsvp(event,g){const field=(event.fields||[]).find(f=>/rsvp/i.test(f.label||''));return normaliseRSVP(detailValue(g.details,'RSVP','RSVP Status')||(field&&detailValue(g.details,field.id||field.label,field.legacyLabel||field.label))||(g.source==='walkin'?'No': ['guest','trainee'].includes(g.source)?'Yes':'Not recorded'))}
