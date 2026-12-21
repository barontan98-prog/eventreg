// Browser-side Excel template generation. SheetJS writes workbook cells and names;
// native OOXML list validation is added with the existing JSZip dependency.
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {canonicalField} from './awards-model';

const LAST_ROW=501; // One import batch supports 500 people.
const xml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const list=(range,formula,multiple=false)=>`<dataValidation type="list" errorStyle="${multiple?'warning':'stop'}" allowBlank="1" showDropDown="0" showInputMessage="1" showErrorMessage="1" promptTitle="Select an option" prompt="${multiple?'For multiple values, type exact options separated by |.':'Select a value from the dropdown.'}" errorTitle="${multiple?'Multiple values?':'Invalid option'}" error="${multiple?'Use configured values separated by |. Import will verify each value.':'Choose an option from the list.'}" sqref="${range}"><formula1>${xml(formula)}</formula1></dataValidation>`;

/** Produce an XLSX with event-specific dropdowns on the Records worksheet. */
export async function buildImportTemplate(data,references={},options={}){
 const w=XLSX.utils.book_new();
 const records=XLSX.utils.json_to_sheet(data);
 XLSX.utils.book_append_sheet(w,records,'Records');
 for(const [name,values] of Object.entries(references))XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(values),name);
 const headers=Object.keys(data[0]||{}),corps=options.catalog?.enabled?options.catalog.corps:[],categories=options.categories||[];
 const idx=field=>{const exact=headers.findIndex(x=>x===field);if(exact!==-1)return exact;return headers.findIndex(x=>!(categories.length&&x==='Category')&&canonicalField(x)===field)};
 const validations=[],names=[],columns=[];
 const source=(name,values)=>{
  const col=XLSX.utils.encode_col(columns.length);
  columns.push([name,...(values.length?values:[''])]);
  names.push({Name:name,Ref:`'Validation Lists'!$${col}$2:$${col}$${Math.max(values.length,1)+1}`});
  return name;
 };
 const add=(i,formula,multiple=false)=>{if(i<0)return;const col=XLSX.utils.encode_col(i);validations.push(list(`${col}2:${col}${LAST_ROW}`,formula,multiple))};
 if(categories.length&&headers.includes('Category'))add(headers.indexOf('Category'),source('ER_GuestCategories',categories));
 const ug=idx('UG');
 if(corps.length&&ug>=0){
  add(ug,source('ER_Corps',corps.map(c=>c.name)));
  const ugCol=XLSX.utils.encode_col(ug);
  // MATCH is case-insensitive in Excel and permits wildcards, so escape those
  // characters to support literal user-configured corps names.
  const match=`IFERROR(MATCH(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE($${ugCol}2,"~","~~"),"*","~*"),"?","~?"),ER_Corps,0),0)`;
  for(const [header,prefix,field] of [['Awards','ER_Award_','awards'],['Promotion','ER_Promotion_','promotions'],['Team Awards','ER_Team_','teams'],['Team Award Representative','ER_Rep_','teams']]){
   const i=idx(header);if(i<0)continue;
   source(prefix+'0',[]);
   corps.forEach((c,k)=>source(prefix+(k+1),c[field]||[]));
   add(i,`INDIRECT("${prefix}"&${match})`,true);
  }
 }
 if(!validations.length)return XLSX.write(w,{type:'array',bookType:'xlsx'});
 // Named ranges support lists longer than the 255-character inline limit and
 // preserve exact option text, including commas and other special characters.
 const height=Math.max(...columns.map(c=>c.length));
 const matrix=Array.from({length:height},(_,r)=>columns.map(c=>c[r]??null));
 XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet(matrix),'Validation Lists');
 w.Workbook={Names:names,Sheets:w.SheetNames.map(name=>({name,Hidden:name==='Validation Lists'?1:0}))};
 const raw=XLSX.write(w,{type:'array',bookType:'xlsx'});
 const zip=await JSZip.loadAsync(raw);
 const path='xl/worksheets/sheet1.xml';
 const sheet=await zip.file(path).async('string');
 if(!sheet.includes('</sheetData>'))throw Error('Could not create Excel dropdowns');
 const validation=`<dataValidations count="${validations.length}">${validations.join('')}</dataValidations>`;
 zip.file(path,sheet.replace('</sheetData>','</sheetData>'+validation));
 return zip.generateAsync({type:'arraybuffer',compression:'DEFLATE'});
}
