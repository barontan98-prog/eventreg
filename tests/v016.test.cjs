const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs'),path=require('path');
const cache=new Map();function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file).exports;const mod={exports:{}};cache.set(file,mod);new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(p=>p.startsWith('.')?load(path.resolve(path.dirname(file),p+'.js')):require(p),mod,mod.exports);return mod.exports}
const {arrange,swapItems}=load('app/sitrep-layout.js'),{normaliseSettings}=load('app/sitrep-model.js');
const groups=[{name:'NPCC',metrics:[{name:'A'},{name:'B'},{name:'New'}],teams:[]},{name:'NCDCC',metrics:[],teams:[]}];
const layout=normaliseSettings({awardsLayout:[{name:'NCDCC'},{name:'NPCC',metrics:['B','A']}]}).awardsLayout;
assert.deepEqual(arrange(groups,layout).map(g=>g.name),['NCDCC','NPCC']);assert.deepEqual(arrange(groups,layout)[1].metrics.map(m=>m.name),['B','A','New']);const original=['A','B','C','D'];assert.deepEqual(swapItems(original,'A','D'),['D','B','C','A']);assert.deepEqual(swapItems(original,'D','A'),['D','B','C','A']);assert.deepEqual(swapItems(original,'B','B'),original);assert.deepEqual(swapItems(original,'A','missing'),original);assert.deepEqual(original,['A','B','C','D']);
const {workspacePreset,validateWorkspaceConfig,moduleName}=load('app/workspace-config.js'),{organisationRosterFields}=load('app/organisation-model.js'),{rosterColumns,applyCell,guestColumns,cellLines}=load('app/registry-columns.js'),{normaliseRSVP,guestRsvp}=load('app/attendance-model.js');
const cfg=workspacePreset('custom');cfg.modules.push('Organisation Lists');cfg.organisationLists={groups:[{name:'St John',areaLabel:'District',unitLabel:'Corps',areas:[{name:'District 1',units:['Corps A']},{name:'District 2',units:['Corps B']}]}]};
const event={workspace_config:validateWorkspaceConfig(cfg),roster_fields:organisationRosterFields(['RSVP']),fields:[],categories:['Guest']};
assert.equal(moduleName('Organisation Lists',event),'District & Corps List');const cols=rosterColumns(event,[]),r={details:{UG:'St John','Area / Division':'District 1',RSVP:'Y'}};
const unit=cols.find(c=>c.label==='Corps'),rsvp=cols.find(c=>c.label==='RSVP');assert.equal(rsvp.get(r),'Yes');assert.equal(applyCell(rsvp,r,'N').details.RSVP,'No');assert.deepEqual(unit.options(r),[{value:'Corps A',label:'Corps A'}]);assert.throws(()=>applyCell(unit,r,'Corps B'),/Invalid/);
assert.equal(normaliseRSVP('true'),'Yes');assert.equal(guestRsvp({}, {source:'walkin'}),'No');assert.equal(guestRsvp({}, {details:{RSVP:'N'}}),'No');
const gc=guestColumns(event,['Guest'],[]);assert.equal(applyCell(gc.find(c=>c.key==='registry_rsvp'),{details:{}},'Y').registry_rsvp,'Yes');
console.log('PASS: layout ordering, new-card fallback, RSVP normalisation, organisation hierarchy and guest columns');

const legacy={...event,roster_fields:['Awards','Team Award(s)','Promotion','Name Note'],workspace_config:{...event.workspace_config,awardCatalog:{enabled:false,corps:[]}}};
const awardRow={details:{Awards:'60th National Day Parade | 61st National Day Parade','Team Award(s)':'National Camp 2026; UACDC 2025',Promotion:'Major\nCaptain','Name Note':'Do not | split'}};
const legacyCols=rosterColumns(legacy,[]);
assert.equal(legacyCols.find(c=>c.label==='Awards').type,undefined);
assert.deepEqual(cellLines(legacyCols.find(c=>c.label==='Awards'),awardRow),['60th National Day Parade','61st National Day Parade']);
assert.deepEqual(cellLines(legacyCols.find(c=>c.label==='Team Award(s)'),awardRow),['National Camp 2026','UACDC 2025']);
assert.deepEqual(cellLines(legacyCols.find(c=>c.label==='Promotion'),awardRow),['Major','Captain']);
assert.deepEqual(cellLines(legacyCols.find(c=>c.label==='Name Note'),awardRow),[]);

const {isEmptyCell}=load('app/registry-columns.js');
for(const value of [null,undefined,'','  \n '])assert.equal(isEmptyCell({get:()=>value},{}),true);
for(const value of [0,false,'No','0','Award'])assert.equal(isEmptyCell({get:()=>value},{}),false);
assert.equal(isEmptyCell({type:'multi',get:()=>' | ; '},{}),true);
assert.equal(isEmptyCell({listDisplay:true,get:()=>'Award | '},{}),false);
console.log('PASS: v0.19 missing cell classification');

const {isMissingDataField,shouldHighlightEmptyCell}=load('app/registry-columns.js');
for(const label of ['Contact Number','Phone Number','Contact No.','Area','Area / Division','Division','District','Area / Division / District','Unit','School','Corps','Unit / School / Corps','RSVP','RSVP Status']){
 const c={label,get:r=>r.value};assert.equal(shouldHighlightEmptyCell(c,{value:'  '}),true,label);assert.equal(shouldHighlightEmptyCell(c,{value:'No'}),false,label);
}
for(const label of ['Name','Awards','Promotion','UG','Artwork No.','Category','Seat','Organisation','Attendance','Guests','Designation','Team Awards']){
 assert.equal(shouldHighlightEmptyCell({label,get:()=>''},{}),false,label);
}
for(const key of ['attendance_phone_override','registry_rsvp','registry_org:Area / Division','registry_org:Unit','detail:Unit']){
 assert.equal(isMissingDataField({key,label:'Renamed field'}),true,key);
}
assert.equal(shouldHighlightEmptyCell(unit,{details:{}}),true);
assert.equal(shouldHighlightEmptyCell(rsvp,{details:{RSVP:'No'}}),false);
console.log('PASS: v0.19 targeted missing data highlighting and configurable column names');
