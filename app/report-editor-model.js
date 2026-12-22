import {fieldToken,REPORT_FORMAT_LIMIT} from './report-format';
// Preserve every existing character and live token while editing the visible lines.
const token=/\{\{([^{}\r\n]{1,500})\}\}/g;
export function splitReportLine(line){
 const parts=[];let start=0;
 for(const m of line.matchAll(token)){
  parts.push({text:line.slice(start,m.index)},{key:m[1]});start=m.index+m[0].length;
 }
 parts.push({text:line.slice(start)});return parts;
}
export const joinReportLine=parts=>parts.map(p=>Object.hasOwn(p,'key')?fieldToken(p.key):p.text).join('');
export function moveReportLine(lines,from,to){
 if(from<0||to<0||from>=lines.length||to>=lines.length||from===to)return lines;
 const out=[...lines];const [line]=out.splice(from,1);out.splice(to,0,line);return out;
}
export function fieldLine(field){return ['heading','event','timestamp','categories','corps','awards','counters','outstanding_list'].includes(field.key)?fieldToken(field.key):field.label+': '+fieldToken(field.key)}
export function expandReportLine(line,expansions={}){
 const parts=splitReportLine(line),keys=parts.filter(p=>Object.hasOwn(p,'key'));
 if(keys.length!==1||parts.some(p=>p.text?.trim()))return null;
 const expanded=expansions[keys[0].key];
 return Array.isArray(expanded)&&expanded.length?expanded:null;
}
export function updateReportLines(lines){const value=lines.join('\n');if(value.length>REPORT_FORMAT_LIMIT)throw Error('Report is too long. Remove some lines before adding more.');return value;}
