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
