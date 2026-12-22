import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.js':s,c)}});
const {splitReportLine,joinReportLine,moveReportLine,fieldLine,expandReportLine,updateReportLines}=await import('../app/report-editor-model.js');
const {renderReportFormat,validateReportFormat}=await import('../app/report-format.js');
const {reportPresentation,reportData}=await import('../app/sitrep-model.js');
test('visual editor round trips literal wording and live fields without changing saved format',()=>{
 const format='*{{heading}}*\n\nPresent: {{metric:Total%20present}}/{{metric:Expected%20attendees}}\n{{event}}';
 assert.equal(updateReportLines(format.split('\n').map(l=>joinReportLine(splitReportLine(l)))),format);
 const lines=moveReportLine(format.split('\n'),3,0);
 assert.equal(lines[0],'{{event}}');
 assert.equal(renderReportFormat(lines.join('\n'),[{key:'event',value:'New event'},{key:'metric:Total%20present',value:9},{key:'metric:Expected%20attendees',value:10},{key:'heading',value:'SITREP'}]),'New event\n*SITREP*\n\nPresent: 9/10');
 assert.equal(fieldLine({key:'event',label:'Event name'}),'{{event}}');
 assert.equal(fieldLine({key:'metric:a',label:'Award present'}),'Award present: {{metric:a}}');
});
test('group breakdowns split into individually reorderable live rows',()=>{
 const event={name:'Event',inviter_label:'Awardee',categories:['Guest'],quota:2,sitrep_settings:{category:true}};
 const data=reportData(event,[{category:'Guest',arrived_at:'now'}],[{}],[],false);
 const r=reportPresentation(event,data,event.sitrep_settings,false);
 const lines=expandReportLine('{{categories}}',r.expansions);
 assert.equal(lines.length,2);
 assert.equal(renderReportFormat(lines.join('\n'),r.fields),r.fields.find(f=>f.key==='categories').value);
 assert.equal(expandReportLine('Intro {{categories}}',r.expansions),null);
 assert(validateReportFormat('Attendance',lines.join('\n')));
});
test('award blocks split without exposing or freezing live figures',()=>{
 const event={name:'Event',inviter_label:'Awardee'},data={metrics:[],categories:[],corpsReports:[{name:'NPCC',metrics:[{name:'Service',arrived:2,expected:3}],teams:[{name:'Team',representatives:[]}]}],awardRows:[],byCounter:[]};
 const r=reportPresentation(event,data,{counter:false},false);
 const lines=expandReportLine('{{corps}}',r.expansions);
 assert.equal(renderReportFormat(lines.join('\n'),r.fields),r.fields.find(f=>f.key==='corps').value);
 assert.match(renderReportFormat(lines.join('\n'),r.fields.map(f=>f.key.endsWith(':present')?{...f,value:'3'}:f)),/Service: 3\/3/);
});
