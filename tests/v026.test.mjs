import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.js':s,c)}});
const {nominalRollMetrics}=await import('../app/attendance-metrics.js');
const {reportData,reportPresentation,normaliseSettings}=await import('../app/sitrep-model.js');
const {guestGroup,attendanceConfig}=await import('../app/attendance-config.js');
const event={name:'Promotion ceremony',inviter_label:'Awardee',quota:2,categories:['Guest','School Leader','Area Commandant','Disabled'],attendance_config:{version:1,participant:{label:'Awardee',enabled:true},groups:[{id:'guest',label:'Guests',fallback:true},{id:'school',label:'School Leaders',categories:['School Leader']},{id:'area',label:'Area Commandants',categories:['Area Commandant']},{id:'disabled',label:'Disabled',categories:['Disabled'],enabled:false}]}};
const ts=[{name:'Awardee A',arrived_at:'now'},{name:'Awardee B'}],gs=[{category:'Guest',arrived_at:'now'},{category:'Guest'},{category:'School Leader',arrived_at:'now'},{category:'Disabled',arrived_at:'now'}];
test('attendance rows share aligned enabled groups, zero count groups and exclude disabled groups',()=>{
 const d=reportData(event,gs,ts,[],false);
 assert.deepEqual(d.attendanceMetricRows,[
  [['Total Present',3],['Awardee Present',1],['Guest Present',1],['School Leaders Present',1],['Area Commandants Present',0]],
  [['Expected Attendees',5],['Expected Awardees',2],['Expected Guests',2],['Expected School Leaders',1],['Expected Area Commandants',0]]
 ]);
 assert.equal(reportData(event,gs,ts,[],true).attendanceMetricRows,null);
});
test('nominal roll cards count the entire scoped group, including zero rows',()=>{
 const config=attendanceConfig(event);
 assert.deepEqual(nominalRollMetrics('Awardee',ts),[['Expected Awardees',2],['Awardees Present',1],['Outstanding',1]]);
 const group=id=>gs.filter(r=>guestGroup(config,r.category)?.id===id);
 assert.deepEqual(nominalRollMetrics('Guests',group('guest')),[['Expected Guests',2],['Guests Present',1],['Outstanding',1]]);
 assert.deepEqual(nominalRollMetrics('Area Commandants',group('area')),[['Expected Area Commandants',0],['Area Commandants Present',0],['Outstanding',0]]);
});
test('default preview omits counter section and keeps previous saved formats live',()=>{
 const data=reportData(event,gs,ts,[],false),settings=normaliseSettings({counter:true});
 assert.doesNotMatch(reportPresentation(event,data,settings,false).text,/Attendance by Counter/i);
 assert.match(reportPresentation(event,data,settings,false).text,/Expected Guests: 2/);
 const saved={...settings,reportFormats:{Attendance:'{{metric:Total%20present}} / {{metric:Outstanding}}'}};
 assert.equal(reportPresentation(event,data,saved,false).text,'3 / 2');
});
