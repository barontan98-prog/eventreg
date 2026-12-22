import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
// Resolve the same extensionless ES module imports Next.js resolves.
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.js',context);
 return next(specifier,context);
}});
const {reportPresentation,reportData,normaliseSettings}=await import('../app/sitrep-model.js');
const {renderReportFormat,validateReportFormat,missingReportFields,metricKey,fieldToken}=await import('../app/report-format.js');
const event={id:'event-a',name:'Test awards',inviter_label:'Awardee',quota:2,categories:['Guest']};
const rows=[{id:'g1',category:'Guest',name:'Guest A',arrived_at:null}];
const cfg=normaliseSettings({category:true,counter:false});
const now=new Date('2026-12-22T12:00:00Z');
const report=(r,s=cfg,reg=false)=>reportPresentation(event,reportData(event,r,[],[],reg),s,reg,now);
test('shared format preserves live figures and order across arrivals',()=>{
 const initial=report(rows);const total=fieldToken(metricKey('Total present')),outstanding=fieldToken(metricKey('Outstanding'));
 const format='Outstanding: '+outstanding+'\nCustom heading\nChecked in: '+total+'\n{{event}}';
 const saved=normaliseSettings({...cfg,reportFormats:{Attendance:validateReportFormat('Attendance',format)}});
 assert.equal(report(rows,saved).text,'Outstanding: 1\nCustom heading\nChecked in: 0\nTest awards');
 assert.equal(report([{...rows[0],arrived_at:now.toISOString()}],saved).text,'Outstanding: 0\nCustom heading\nChecked in: 1\nTest awards');
 assert.equal(report(rows,saved,true).savedFormat,null);
 assert.equal(initial.savedFormat,null);
});
test('scope restricted fields never render hidden attendee names',()=>{
 const saved={...cfg,reportFormats:{Attendance:'{{outstanding_list}}\n{{event}}'},outstanding:false};
 const rendered=report(rows,saved);
 assert.equal(rendered.text,'—\nTest awards');
 assert(!JSON.stringify(rendered.fields).includes('Guest A'));
 assert.deepEqual(missingReportFields(rendered.savedFormat,rendered.fields),['outstanding_list']);
});
test('format validation and safe literal rendering',()=>{
 assert.throws(()=>validateReportFormat('unknown','{{event}}'));
 assert.throws(()=>validateReportFormat('Attendance','static text'));
 assert.throws(()=>validateReportFormat('Attendance','{{event}} {{oops'));
 assert.equal(validateReportFormat('Attendance',null),null);
 assert.equal(renderReportFormat('{{event}} {{unknown}}',[{key:'event',value:'{{unknown}}'}]),'{{unknown}} —');
});
test('default formats retain distinct saved event reports',()=>{
 const s=normaliseSettings({...cfg,reportFormats:{Attendance:'{{event}}',Registration:'{{timestamp}}',Other:'bad'}});
 assert.deepEqual(s.reportFormats,{Attendance:'{{event}}',Registration:'{{timestamp}}'});
 assert.equal(report(rows,s).text,'Test awards');
 assert.match(report(rows,s,true).text,/SGT/);
});
