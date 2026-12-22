// Count saved attendees, not the filtered or unsaved rows currently visible.
export function pluralLabel(label){
 const name=String(label||'Attendee').trim();
 if(/\b(person)$/i.test(name))return name.replace(/person$/i,'People');
 if(/s$/i.test(name))return name;
 if(/[^aeiou]y$/i.test(name))return name.slice(0,-1)+'ies';
 if(/(?:ch|sh|x|z)$/i.test(name))return name+'es';
 return name+'s';
}
export function nominalRollMetrics(label,records){
 const name=pluralLabel(label),present=records.filter(r=>!!r.arrived_at).length;
 return [['Expected '+name,records.length],[name+' Present',present],['Outstanding',records.length-present]];
}
export function attendanceMetricRows(categories,totalPresent,totalExpected,showGroups=true){
 const groups=showGroups?categories:[];
 return [
  [['Total Present',totalPresent],...groups.map(g=>[(/^Guests$/i.test(g.name)?'Guest':g.name)+' Present',g.arrived])],
  [['Expected Attendees',totalExpected],...groups.map(g=>['Expected '+pluralLabel(g.name),g.expected])]
 ];
}
