import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.js':s,c)}});
const {organisationChanges,updateOrganisationRows}=await import('../app/organisation-renames.js');
const {workspacePreset,visibleModules,validateWorkspaceConfig}=await import('../app/workspace-config.js');
const {rosterColumns,applyCell}=await import('../app/registry-columns.js');
const group={name:'NCDCC',areaLabel:'Division',unitLabel:'Unit',designations:['HO','TO'],areas:[{name:'3',units:['School']},{name:'4',units:['School']}]};
const lists={groups:[group,{...structuredClone(group),name:'NPCC',designations:['Inspector']}]};
const event={workspace_config:validateWorkspaceConfig({...workspacePreset(),modules:['Overview','Organisation Lists'],organisationLists:lists}),roster_fields:['Designation']};
test('one settings entry and per-UG designation options, retaining legacy entries',()=>{
 assert.deepEqual(visibleModules(event,()=>true),['Overview']);
 const col=rosterColumns(event,[]).find(c=>c.label==='Designation');
 const row={details:{UG:'NPCC',Designation:'Legacy'}};
 assert.deepEqual(col.options(row).map(o=>o.value),['Inspector','Legacy']);
 assert.throws(()=>applyCell(col,row,'HO'));
 assert.equal(applyCell(col,row,'Inspector').details.Designation,'Inspector');
});
test('reordering and deletions retain records. Unit changes respect original area and UG',()=>{
 const next=structuredClone(lists),g=next.groups[0];
 g.designations.reverse();g.areas.reverse();g.designations.pop();
 assert.deepEqual(organisationChanges(lists,next),[]);
 g.areas[1]={name:'3RD',units:['New School']};
 const rows=['NCDCC','NPCC','NCDCC'].map((UG,i)=>({after:{UG,District:i===2?'4':'3',School:'School',other:'3'}}));
 updateOrganisationRows(rows,organisationChanges(lists,next),next.groups);
 assert.deepEqual(rows.map(r=>r.after.School),['New School','School','School']);
 assert.equal(rows[0].after.other,'3');
});
test('ambiguous replacements require mapping and legacy names can be merged',()=>{
 const next=structuredClone(lists);next.groups[0].designations=['A','B'];
 assert.throws(()=>organisationChanges(lists,next),/Match/);
 const map=['HO','TO','Old'].map(from=>({ug:'NCDCC',field:'Designation',from,to:from==='TO'?'B':'A'}));
 const changes=organisationChanges(lists,next,map);
 assert.equal(updateOrganisationRows([{after:{UG:'NCDCC',Rank:'Old'}}],changes,next.groups)[0].after.Rank,'A');
 assert.throws(()=>organisationChanges(lists,next,[{...map[0],to:'Unknown'}]));
});
test('render organisation and replacement controls with legacy lists',()=>{
 const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
 const src=readFileSync(new URL('../app/organisation-lists.js',import.meta.url),'utf8');
 const out=ts.transpileModule(src,{fileName:'editor.tsx',compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const controls={};Function('React','exports',out)(React,controls);
 const render=component=>require('react-dom/server').renderToStaticMarkup(React.createElement(component,{value:{groups:[{...group,designations:undefined}]},groups:lists.groups,items:[],autoMatch:true}));
 const html=render(controls.OrganisationListsEditor);
 assert.match(html,/Organisation Lists/);assert.match(html,/Designation List/);assert.match(html,/Enter the division\/area\/district accordingly and add the units in, one per line\./);
 assert.match(render(controls.Replacements),/Add replacement/);
});
