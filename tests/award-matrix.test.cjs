const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs'),path=require('path'),XLSX=require('xlsx'),JSZip=require('jszip');
const cache=new Map();
function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file).exports;const mod={exports:{}};cache.set(file,mod);const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;new Function('require','module','exports',code)(p=>p.startsWith('.')?load(path.resolve(path.dirname(file),p+'.js')):require(p),mod,mod.exports);return mod.exports}
(async()=>{
 const {findMatrixHeader,matrixColumns,autoMatrixMap,compileMatrix}=load('app/award-matrix.js');
 const {buildImportTemplate}=load('app/excel-template.js');
 const corps={name:'NCDCC',awards:['5 YEARS','HTC EXC','A & B, Award'],promotions:['SCLT','CAPTAIN'],teams:['Team Alpha']};
 const rows=[['','','3','2','1','1'],['','NAME','- CAPTAIN','- 5 YEARS','- HTC EXCELLENCE','- Team Alpha'],['','Sample One',1,1,0,1],['','SAMPLE ONE',0,0,1,0],['','Sample Two',0,1,0,0]];
 const detailRows=[['AWARDEE'],[],['ATTENDANCE','CONTACT','RSVP?','NAME','UG','DESIGNATION','AREA / DIV','UNIT'],[false,'91234567','Yes','Sample One','NCD','Officer','3RD','Sample School']];
 const header=findMatrixHeader(rows);assert.equal(header,1);
 const mapping=autoMatrixMap(matrixColumns(rows,header).columns,corps);
 const config={rows,header,corps,mapping,rosterFields:['UG','Contact Number','Designation','Area / Division','Unit','RSVP','Awards','Promotion','Team Awards','Team Award Representative'],detailRows,detailHeader:findMatrixHeader(detailRows)};
 const {records,unmatched}=compileMatrix(config);
 assert.equal(records.length,2);assert.equal(records[0].details.Awards,'5 YEARS | HTC EXC');assert.equal(records[0].details.Promotion,'CAPTAIN');assert.equal(records[0].details['Team Awards'],'Team Alpha');assert.equal(records[0].details['Team Award Representative'],'');assert.equal(records[0].details['Contact Number'],'91234567');assert.equal(records[0].details['Area / Division'],'3RD');assert.deepEqual(unmatched,['Sample Two']);
 assert.throws(()=>compileMatrix({...config,mapping:{...mapping,3:''}}),/Map or explicitly ignore/);
 assert.throws(()=>compileMatrix({...config,detailRows:[...detailRows,detailRows[3]]}),/Duplicate name/);
 const bytes=await buildImportTemplate([{Name:'',Quota:'',UG:'',Awards:'',Promotion:'','Team Awards':'','Team Award Representative':''}],{}, {catalog:{enabled:true,corps:[corps,{name:'NPCC',awards:['NP award'],promotions:['HO'],teams:[]}]}});
 const zip=await JSZip.loadAsync(bytes),xml=await zip.file('xl/worksheets/sheet1.xml').async('string');
 assert.match(xml,/<dataValidations count="5">/);assert.match(xml,/sqref="C2:C501"/);assert.match(xml,/sqref="D2:D501"/);assert.match(xml,/showDropDown="0"/);assert.match(xml,/ER_Award_/);assert.match(xml,/MATCH\(SUBSTITUTE/);
 const w=XLSX.read(bytes),named=w.Workbook.Names;assert(named.some(n=>n.Name==='ER_Corps'));assert(named.some(n=>n.Name==='ER_Promotion_2'));assert.equal(w.Workbook.Sheets.find(s=>s.name==='Validation Lists').Hidden,1);
 const sheet=w.Sheets['Validation Lists'];for(const [name,expected] of [['ER_Award_1','5 YEARS'],['ER_Award_2','NP award'],['ER_Promotion_1','SCLT'],['ER_Promotion_2','HO']]){const address=named.find(n=>n.Name===name).Ref.split('!')[1].split(':')[0].replace(/\$/g,'');assert.equal(sheet[address].v,expected)}
 assert.equal(XLSX.utils.sheet_to_json(w.Sheets.Records).filter(r=>r.Name).length,0);
 console.log('PASS: matrix compilation, duplicate-name handling, companion NR joining, real Excel list validation and distinct corps-specific ranges');
})().catch(e=>{console.error(e);process.exit(1)});
