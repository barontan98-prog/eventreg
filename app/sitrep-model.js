import {attendanceMetricRows,attendancePercent} from './attendance-metrics';
export {attendancePercent} from './attendance-metrics';
import {normaliseReportFormats,renderReportFormat,fieldToken,metricKey} from './report-format';
import {sortCounters} from './counter-order';
import {normaliseLayout,arrange} from './sitrep-layout';
import {attendanceConfig,guestGroup,activeGuest} from './attendance-config';
import {awardDashboard,catalogOf} from './awards-model';
import {rosterAttendance} from './attendance-model';
export const sitrepToggles={overall:'Overall totals',groupTotals:'Attendance groups',category:'Optional registration category breakdown',outstanding:'Outstanding attendees / allocations',registration:'Registration SITREP',awards:'Awards breakdown',promotion:'Promotion breakdown'};
export const defaults={heading:'',preparedBy:'',event:true,timestamp:true,overall:true,percentage:true,category:false,counter:true,outstanding:false,prepared:true,registration:true,groupTotals:true,awards:false,promotion:false};
export function normaliseSettings(v={}){const out={...defaults};for(const k of Object.keys(defaults)){if(typeof defaults[k]==='boolean'&&typeof v?.[k]==='boolean')out[k]=v[k];else if(typeof defaults[k]==='string'&&typeof v?.[k]==='string')out[k]=v[k].trim().slice(0,160)}return {...out,awardsLayout:normaliseLayout(v?.awardsLayout),reportFormats:normaliseReportFormats(v?.reportFormats)}}
export function reportData(event,rows,trainees,counters,registration){const config=attendanceConfig(event),cfg=normaliseSettings(event.sitrep_settings),activeT=config.participant.enabled?trainees:[];if(!registration)rows=rows.filter(g=>activeGuest(config,g.category));const pending=rows.filter(g=>!g.arrived_at),arrived=rows.length-pending.length;let categories=[...new Set([...(event.categories||[]).filter(c=>registration||activeGuest(config,c)),...rows.map(g=>g.category)])].map(name=>{const list=rows.filter(g=>g.category===name);return {name,expected:list.length,arrived:list.filter(g=>g.arrived_at).length,outstanding:list.filter(g=>!g.arrived_at).length}});const presentT=activeT.filter(t=>t.arrived_at).length,totalPresent=arrived+presentT,totalExpected=rows.length+activeT.length;const groupMetrics=config.groups.filter(g=>g.enabled!==false).map(g=>[g.label+' present',rows.filter(r=>r.arrived_at&&guestGroup(config,r.category)?.id===g.id).length]);if(!registration){const stats=(name,list)=>({name,expected:list.length,arrived:list.filter(x=>x.arrived_at).length,outstanding:list.filter(x=>!x.arrived_at).length});categories=[...(config.participant.enabled?[stats(config.participant.label,activeT)]:[]),...config.groups.filter(g=>g.enabled!==false).map(g=>stats(g.label,rows.filter(r=>guestGroup(config,r.category)?.id===g.id)))];}const breakdown=(field,title)=>[...new Set(activeT.map(t=>rosterAttendance(t,event)[field]||'Not recorded'))].map(name=>{const list=activeT.filter(t=>(rosterAttendance(t,event)[field]||'Not recorded')===name),arrived=list.filter(t=>t.arrived_at).length;return {name:title+' — '+name,expected:list.length,arrived,outstanding:list.length-arrived}});const corpsReports=!registration&&(cfg.awards||cfg.promotion)?awardDashboard(event,activeT,rows,cfg,trainees):[];const awardRows=registration||catalogOf(event).enabled?[]:[...(cfg.awards?breakdown('awards','Awards'):[]),...(cfg.promotion?breakdown('promotion','Promotion'):[])];const byCounter=sortCounters(counters).map(c=>({name:c.name+(c.archived?' (archived)':''),count:rows.filter(g=>g.arrived_at&&g.counter_id===c.id).length+activeT.filter(t=>t.arrived_at&&t.counter_id===c.id).length}));const other=totalPresent-byCounter.reduce((n,c)=>n+c.count,0);if(other>0)byCounter.push({name:'Unassigned / legacy',count:other});const roster=trainees.map(t=>{const count=rows.filter(g=>g.trainee_id===t.id).length,quota=t.quota??event.quota??0;return {name:t.name,count,quota,remaining:Math.max(0,quota-count),status:count>=quota?'Completed':count?'Partial':'Outstanding'}});const quota=roster.reduce((n,t)=>n+t.quota,0),linked=roster.reduce((n,t)=>n+t.count,0);const percent=(n,d)=>d?(n/d*100).toFixed(1)+'%':'0.0%';return {attendanceMetricRows:registration?null:attendanceMetricRows(categories,totalPresent,totalExpected,cfg.groupTotals),rawCorpsReports:corpsReports,corpsReports:arrange(corpsReports,cfg.awardsLayout),awardRows,categories,byCounter,pending:registration?pending:[...pending,...activeT.filter(t=>!t.arrived_at).map(t=>({...t,category:config.participant.label,inviter_name:''}))],roster,percent:registration?percent(linked,quota):percent(totalPresent,totalExpected),metrics:registration?[[`Total ${event.inviter_label||'Trainee'}s`,roster.length],['Allocated places',quota],['Registered linked guests',linked],['Remaining allocation',roster.reduce((n,t)=>n+t.remaining,0)],...['Completed','Partial','Outstanding'].map(s=>[s,roster.filter(t=>t.status===s).length]),['Unlinked guests',rows.filter(g=>!g.trainee_id).length]]:[['Total present',totalPresent],...(cfg.groupTotals&&config.participant.enabled?[[config.participant.label+' present',presentT]]:[]),...(cfg.groupTotals?groupMetrics:[]),['Expected attendees',totalExpected],['Outstanding',totalExpected-totalPresent]],numerator:registration?linked:totalPresent,denominator:registration?quota:totalExpected}}
export const sgTime=d=>new Date(d).toLocaleString('en-SG',{timeZone:'Asia/Singapore',hour12:false})+' SGT';
export function reportPresentation(event,data,settings,registration,now=new Date(),counterReady=true){
 const s=normaliseSettings(settings),type=registration?'Registration':'Attendance',fields=[],out=[],expansions={};
 const add=(key,label,value)=>{if(!fields.some(f=>f.key===key))fields.push({key,label,value:String(value??'—')});return fieldToken(key)};
 const heading=add('heading','Report heading',s.heading||(registration?'REGISTRATION SITREP':'ATTENDANCE SITREP'));
 out.push('*'+heading+'*');
 if(s.event)out.push(add('event','Event name',event.name));
 if(s.timestamp)out.push('As of '+add('timestamp','Current date and time',sgTime(now)));
 if(s.overall){
  out.push('');
  if(registration||!data.attendanceMetricRows){for(const [label,value] of data.metrics)out.push(label+': '+add(metricKey(label),label,value));}
  else {
   // Maintain all previously saved live field keys while presenting the new four-row structure.
   const legacy=new Map(data.metrics.map(([label,value])=>[label,label]));
   for(const [label,value] of data.metrics)add(metricKey(label),label,value);
   for(const [i,row] of data.attendanceMetricRows.entries()){
    for(const [j,[label,value]] of row.entries()){
     const old=i===0?(j===0?'Total present':data.metrics[j]?.[0]):i===1&&j===0?'Expected attendees':i===2&&j===0?'Outstanding':label;
     const key=metricKey(old||label);
     if(!legacy.has(old))add(key,label,value);
     else {const field=fields.find(f=>f.key===key);if(field)field.label=label;}
     out.push(label+': '+fieldToken(key));
    }
    if(i<data.attendanceMetricRows.length-1)out.push('');
   }
  }
 }
 if(registration&&s.percentage)out.push('Registration progress: '+add('progress','Registration progress',data.percent));
 if(s.category){
  const title=registration?'*Registration by Category*':'*Attendance by Check-in Group*';
  const list=data.categories.map(c=>registration?`${c.name}: ${c.expected} registered`:`${c.name}: ${c.arrived}/${c.expected} (${c.outstanding} outstanding) · ${attendancePercent(c.arrived,c.expected)}`);
  const categoryToken=add('categories','Check-in group / category breakdown',list.join('\n'));
  if(registration)out.push('',title,categoryToken);
  for(const c of data.categories){const key=encodeURIComponent(c.name);add('category:'+key+':expected',c.name+' — expected / registered',c.expected);if(!registration){add('category:'+key+':present',c.name+' — present',c.arrived);add('category:'+key+':outstanding',c.name+' — outstanding',c.outstanding);add('category:'+key+':percentage',c.name+' — attendance percentage',attendancePercent(c.arrived,c.expected));}}
  expansions.categories=data.categories.map(c=>{const k='category:'+encodeURIComponent(c.name),f=x=>fieldToken(k+':'+x);return registration?c.name+': '+f('expected')+' registered':c.name+': '+f('present')+'/'+f('expected')+' ('+f('outstanding')+' outstanding) · '+f('percentage')});

 }
 if(!registration&&data.corpsReports?.length){
  const corpsBlocks=[];
  for(const corps of data.corpsReports){
   const lines=[...corps.metrics.map(c=>c.name+': '+c.arrived+'/'+c.expected),...corps.teams.map(team=>team.name+': '+(team.representatives.length?team.representatives.map(r=>(r.name||'Representative')+(r.present?' (present)':' (absent)')).join(', '):'NO REPRESENTATIVE'))];
   corpsBlocks.push('*'+corps.name+'*\n'+lines.join('\n'));
  }
  out.push('',add('corps','Awards and promotions by corps',corpsBlocks.join('\n\n')));
  for(const corps of data.corpsReports){const prefix='corps:'+encodeURIComponent(corps.name);for(const c of corps.metrics){const k=prefix+':'+encodeURIComponent(c.name);add(k+':present',corps.name+' — '+c.name+' present',c.arrived);add(k+':expected',corps.name+' — '+c.name+' expected',c.expected);}for(const team of corps.teams)add(prefix+':team:'+encodeURIComponent(team.name),corps.name+' — '+team.name+' representative status',team.representatives.length?team.representatives.map(r=>(r.name||'Representative')+(r.present?' (present)':' (absent)')).join(', '):'NO REPRESENTATIVE');}
  expansions.corps=data.corpsReports.flatMap((corps,i)=>{const prefix='corps:'+encodeURIComponent(corps.name);return [...(i?['']:[]),'*'+corps.name+'*',...corps.metrics.map(c=>{const k=prefix+':'+encodeURIComponent(c.name);return c.name+': '+fieldToken(k+':present')+'/'+fieldToken(k+':expected')}),...corps.teams.map(t=>t.name+': '+fieldToken(prefix+':team:'+encodeURIComponent(t.name)))]});

 }
 if(!registration&&data.awardRows?.length){out.push('','*Award / Promotion breakdown*',add('awards','Award / promotion breakdown',data.awardRows.map(c=>c.name+': '+c.arrived+'/'+c.expected).join('\n')));for(const c of data.awardRows){const k='award:'+encodeURIComponent(c.name);add(k+':present',c.name+' — present',c.arrived);add(k+':expected',c.name+' — expected',c.expected);}expansions.awards=data.awardRows.map(c=>{const k='award:'+encodeURIComponent(c.name);return c.name+': '+fieldToken(k+':present')+'/'+fieldToken(k+':expected')});}
 if(!registration&&s.counter){add('counters','Attendance by counter',counterReady?data.byCounter.map(c=>`${c.name}: ${c.count}`).join('\n'):'Counter data unavailable');if(counterReady)for(const c of data.byCounter)add('counter:'+encodeURIComponent(c.name),c.name+' — checked in',c.count);}
 if(s.outstanding)out.push('',registration?'*Incomplete Allocations*':'*Outstanding Attendees*',add('outstanding_list',registration?'Incomplete allocation list':'Outstanding attendees list',(registration?data.roster.filter(t=>t.remaining>0).map(t=>`${t.name}: ${t.remaining} remaining`):data.pending.map(g=>`${g.name} (${g.category})`)).join('\n')));
 if(s.prepared&&s.preparedBy)out.push('','Prepared by: '+add('prepared_by','Prepared by',s.preparedBy));
 const defaultFormat=out.join('\n'),savedFormat=s.reportFormats[type]||null;
 return {type,defaultFormat,savedFormat,fields,expansions,text:renderReportFormat(savedFormat||defaultFormat,fields)};
}
export function reportText(...args){return reportPresentation(...args).text}

