import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.js':s,c)}});
const {applyCatalogRename,planAwardRenames,renameSitrep}=await import('../app/award-renames.js');
const {awardDashboard}=await import('../app/awards-model.js');
const base={enabled:true,corps:['NPCC','NCDCC'].map(name=>({name,awards:['5 YEARS','15 YEARS'],promotions:['Captain'],teams:['NDP','Other']}))};
const steps=[{corps:'NPCC',kind:'awards',from:'5 YEARS',to:'Five Years'},{corps:'NPCC',kind:'promotions',from:'Captain',to:'Senior Captain'},{corps:'NPCC',kind:'teams',from:'NDP',to:'National Day Parade'}];
const next=steps.reduce(applyCatalogRename,base);
const sample={id:'1',arrived_at:'now',details:{UG:'npcc',Awards:'5 years | 15 YEARS',Promotion:'Captain','Team Awards':'NDP; Other','Team Award Representative':'NDP',Unrelated:'NDP'}};
test('renames exact award tokens and representatives only for the selected corps',()=>{
 const other={...sample,id:'2',details:{...sample.details,UG:'NCDCC'}};
 const plan=planAwardRenames(base,next,steps,[sample,other]);
 assert.deepEqual(plan.rows[0].after,{UG:'npcc',Awards:'Five Years | 15 YEARS',Promotion:'Senior Captain','Team Awards':'National Day Parade | Other','Team Award Representative':'National Day Parade',Unrelated:'NDP'});
 assert.equal(plan.rows[1].changed,false);
 const report=awardDashboard({workspace_config:{awardCatalog:next}},[{...sample,details:plan.rows[0].after}],[],{awards:true,promotion:true});
 assert.equal(report[0].metrics.find(x=>x.name==='Five Years').arrived,1);
 assert.equal(report[0].teams[0].representatives[0].present,true);
 assert.equal(sample.details.Awards,'5 years | 15 YEARS');
});
test('reject removal of assigned award and duplicate destination',()=>{
 assert.throws(()=>planAwardRenames(base,next,[],[sample]),/assigned/);
 assert.throws(()=>applyCatalogRename(base,{...steps[0],to:'15 years'}),/already/);
});
test('chained rename and case-only changes',()=>{
 const chain=[{...steps[0],to:'FIVE'},{...steps[0],from:'FIVE',to:'Five'}];
 const result=planAwardRenames(base,chain.reduce(applyCatalogRename,base),chain,[sample]);
 assert.equal(result.rows[0].after.Awards,'Five | 15 YEARS');
 const change={...steps[0],to:'5 Years'};
 assert.equal(planAwardRenames(base,applyCatalogRename(base,change),[change],[sample]).rows[0].after.Awards,'5 Years | 15 YEARS');
});
test('preserve SITREP live references and card order',()=>{
 const settings={awardsLayout:[{name:'NPCC',metrics:['5 YEARS','15 YEARS'],teams:['NDP']}],reportFormats:{Attendance:'{{corps:NPCC:5%20YEARS:present}} {{corps:NPCC:team:NDP}} {{corps:NCDCC:5%20YEARS:present}}'}};
 const updated=renameSitrep(settings,steps);
 assert.deepEqual(updated.awardsLayout[0].metrics,['Five Years','15 YEARS']);
 assert.deepEqual(updated.awardsLayout[0].teams,['National Day Parade']);
 assert.equal(updated.reportFormats.Attendance,'{{corps:NPCC:Five%20Years:present}} {{corps:NPCC:team:National%20Day%20Parade}} {{corps:NCDCC:5%20YEARS:present}}');
});
