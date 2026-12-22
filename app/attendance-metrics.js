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
// An empty group has no denominator; display a dash rather than a misleading 0%.
export const attendancePercent=(arrived,expected)=>expected>0?(arrived/expected*100).toFixed(1)+'%':'—';
export function attendanceMetricRows(categories,totalPresent,totalExpected,showGroups=true){
 const groups=showGroups?categories:[];
 const name=g=>/^Guests$/i.test(g.name)?'Guest':g.name;
 return [
  [['Total Present',totalPresent],...groups.map(g=>[name(g)+' Present',g.arrived])],
  [['Expected Attendees',totalExpected],...groups.map(g=>['Expected '+pluralLabel(g.name),g.expected])],
  [['Total Outstanding',Math.max(0,totalExpected-totalPresent)],...groups.map(g=>[name(g)+' Outstanding',Math.max(0,g.expected-g.arrived)])],
  [['Total Percentage',attendancePercent(totalPresent,totalExpected)],...groups.map(g=>[name(g)+' Percentage',attendancePercent(g.arrived,g.expected)])]
 ];
}
