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

// Selection is based on line positions, not text: duplicate and blank lines remain distinct.
export function selectReportLines(selection,anchor,index,{shift=false,toggle=false}={},length){
 const current=new Set([...selection].filter(i=>Number.isInteger(i)&&i>=0&&i<length));
 if(!Number.isInteger(index)||index<0||index>=length)return {selected:current,anchor};
 if(shift&&Number.isInteger(anchor)&&anchor>=0&&anchor<length){
  const range=Array.from({length:Math.abs(index-anchor)+1},(_,i)=>Math.min(index,anchor)+i);
  return {selected:new Set(toggle?[...current,...range]:range),anchor};
 }
 if(toggle){current.has(index)?current.delete(index):current.add(index);return {selected:current,anchor:index}}
 return {selected:new Set([index]),anchor:index};
}
// The destination is an insertion boundary in the remaining (unselected) lines.
export function moveReportSelection(lines,indices,destination){
 const selected=new Set([...indices].filter(i=>Number.isInteger(i)&&i>=0&&i<lines.length));
 const group=[],remaining=[];
 lines.forEach((line,i)=>(selected.has(i)?group:remaining).push(line));
 if(!group.length||!Number.isInteger(destination)||destination<0||destination>remaining.length)return {lines,selected};
 if(group.length===lines.length)return {lines,selected};
 return {lines:[...remaining.slice(0,destination),...group,...remaining.slice(destination)],selected:new Set(group.map((_,i)=>destination+i))};
}
