// Formats contain only literal wording and references to live values, not captured attendance figures.
export const REPORT_FORMAT_LIMIT=16000;
export const REPORT_TYPES=['Attendance','Registration'];
const tokenRx=/\{\{([^{}\r\n]{1,500})\}\}/g;
export function normaliseReportFormats(formats){
 const out={};
 for(const type of REPORT_TYPES)if(typeof formats?.[type]==='string'&&formats[type].trim()&&formats[type].length<=REPORT_FORMAT_LIMIT)out[type]=formats[type];
 return out;
}
export function validateReportFormat(type,format){
 if(!REPORT_TYPES.includes(type))throw Error('Invalid report type');
 if(format===null)return null;
 if(typeof format!=='string'||!format.trim()||format.length>REPORT_FORMAT_LIMIT)throw Error('Enter a report format of 1–16,000 characters.');
 const matches=[...format.matchAll(tokenRx)];
 if(!matches.length)throw Error('Insert at least one live field before saving.');
 if(format.replace(tokenRx,'').includes('{{')||format.replace(tokenRx,'').includes('}}'))throw Error('Incomplete live field. Use the Insert live field menu.');
 return format;
}
export function renderReportFormat(format,fields){
 const values=new Map(fields.map(f=>[f.key,String(f.value??'—')]));
 return String(format??'').replace(tokenRx,(_,key)=>values.has(key)?values.get(key):'—');
}
export function missingReportFields(format,fields){
 const keys=new Set(fields.map(f=>f.key));
 return [...new Set([...String(format??'').matchAll(tokenRx)].map(m=>m[1]).filter(k=>!keys.has(k)))];
}
export const fieldToken=key=>'{{'+key+'}}';
export const metricKey=label=>'metric:'+encodeURIComponent(String(label));
