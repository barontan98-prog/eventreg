import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.js':s,c)}});
const {selectReportLines,moveReportSelection,updateReportLines}=await import('../app/report-editor-model.js');
const {renderReportFormat}=await import('../app/report-format.js');
const asArray=s=>[...s].sort((a,b)=>a-b);
test('shift range, reverse range, ctrl/meta toggle and additive shift preserve anchor',()=>{
 let r=selectReportLines(new Set(),null,4,{},8);
 r=selectReportLines(r.selected,r.anchor,1,{shift:true},8);
 assert.deepEqual(asArray(r.selected),[1,2,3,4]);assert.equal(r.anchor,4);
 r=selectReportLines(r.selected,r.anchor,6,{toggle:true},8);
 assert.deepEqual(asArray(r.selected),[1,2,3,4,6]);assert.equal(r.anchor,6);
 r=selectReportLines(r.selected,r.anchor,4,{shift:true,toggle:true},8);
 assert.deepEqual(asArray(r.selected),[1,2,3,4,5,6]);
 r=selectReportLines(r.selected,r.anchor,3,{toggle:true},8);
 assert.deepEqual(asArray(r.selected),[1,2,4,5,6]);
});
test('noncontiguous group retains relative order, live fields, blank lines and duplicates',()=>{
 const original=['Event: {{event}}','','Total: {{metric:Total%20present}}','Duplicate','Other','Duplicate'];
 const moved=moveReportSelection(original,new Set([5,1,2]),1);
 assert.deepEqual(moved.lines,['Event: {{event}}','','Total: {{metric:Total%20present}}','Duplicate','Duplicate','Other']);
 assert.deepEqual(asArray(moved.selected),[1,2,3]);
 assert.equal(renderReportFormat(updateReportLines(moved.lines),[{key:'event',value:'Example'},{key:'metric:Total%20present',value:12}]),'Event: Example\n\nTotal: 12\nDuplicate\nDuplicate\nOther');
 assert.equal(original.length,moved.lines.length);
});
test('contiguous range can move to beginning or end and repeated drops use new indices',()=>{
 const original=['a','b','c','d','e'];
 const end=moveReportSelection(original,new Set([1,2]),3);
 assert.deepEqual(end.lines,['a','d','e','b','c']);
 const start=moveReportSelection(end.lines,end.selected,0);
 assert.deepEqual(start.lines,['b','c','a','d','e']);
 assert.deepEqual(asArray(start.selected),[0,1]);
});
test('invalid, all-selected and no-op drops do not lose lines',()=>{
 const original=['a','','c'];
 for(const [indices,dest] of [[new Set(),1],[new Set([0,1,2]),0],[new Set([1]),-1],[new Set([1]),3],[new Set([1]),1]])assert.deepEqual(moveReportSelection(original,indices,dest).lines,original);
});
