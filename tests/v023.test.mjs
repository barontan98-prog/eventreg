import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=async path=>fs.readFile(new URL('../'+path,import.meta.url),'utf8');
const moduleOf=async path=>import('data:text/javascript;base64,'+Buffer.from(await source(path)).toString('base64'));
const {sortCounters,counterName}=await moduleOf('app/counter-order.js');
const {canEditReportPreview,BUILTIN}=await moduleOf('app/access-model.js');
test('sort counter names naturally, without altering input',()=>{
 const original=['Counter 10','COUNTER 2','Counter 1','Bravo','Alpha','5'].map((name,id)=>({name,id}));
 assert.deepEqual(sortCounters(original).map(c=>counterName(c.name)),['Alpha','Bravo','Counter 1','COUNTER 2','Counter 5','Counter 10']);
 assert.equal(original[0].name,'Counter 10');
});
test('only the three requested roles can edit report snapshots',()=>{
 for (const role of Object.keys(BUILTIN)) assert.equal(canEditReportPreview({role}),['super_admin','coordinator','registration_ic'].includes(role));
 assert.equal(canEditReportPreview(null),false);
 assert.equal(canEditReportPreview({role:'custom',permissions:['SITREP:edit']}),false);
});
test('desk does not render participant UI until event loaded',async()=>{
 const code=await source('app/checkin-desk.js');
 assert(code.indexOf('if(!data?.event)return')<code.indexOf('{label.toUpperCase()} CHECK-IN'));
});
