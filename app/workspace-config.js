import {validateOrganisations} from './organisation-model';
import {validateCatalog,awardPreset} from './awards-model';
// Workspace settings control presentation only, never account permissions.
export const workspaceModules=['Overview','SITREP','Trainees','Guests','QR Generator','E-Ticket Readiness Check','Attendance','Registration Counters','Seating Management','Reports','Organisation Lists'];
export const workspaceTypes=[['custom','Custom / Full workspace'],['htc','HTC Promotion and Awards Ceremony'],['cltc','Cadet Lieutenant Course Passing Out Parade'],['otc','Officer Training Course Commissioning Parade']];
const knownTypes=new Set(workspaceTypes.map(([id])=>id));
export const typeName=type=>workspaceTypes.find(([id])=>id===type)?.[1]||'Custom / Full workspace';
export function defaultModuleName(id,event={}){
 return id==='Organisation Lists'?(event.workspace_config?.organisationLists?.groups?.length===1?event.workspace_config.organisationLists.groups[0].areaLabel+' & '+event.workspace_config.organisationLists.groups[0].unitLabel+' List':'Organisation Lists'):id==='Overview'?'Event Overview':id==='QR Generator'?'Registration Forms & Link':id==='Attendance'?'Registration Check In':id==='Trainees'?(event.inviter_label||'Trainee')+'s':id;
}
export function workspacePreset(type='custom'){
 if(!knownTypes.has(type))throw Error('Invalid event type');
 const standard=workspaceModules.filter(x=>x!=='Organisation Lists');
 const modules=type==='cltc'||type==='otc'?standard.filter(x=>!['E-Ticket Readiness Check','Seating Management'].includes(x)):[...standard];
 return {version:1,type,modules,labels:{},organisationLists:{groups:[]},awardCatalog:type==='htc'?awardPreset():{enabled:false,corps:[]},features:{qrCodes:true,guestAllocations:true,queueCards:false}};
}
export function validateWorkspaceConfig(v,event={}){
 if(!v||!knownTypes.has(v.type)||!Array.isArray(v.modules)||v.modules.length>workspaceModules.length||v.modules.some(m=>!workspaceModules.includes(m))||new Set(v.modules).size!==v.modules.length||!v.modules.includes('Overview'))throw Error('Invalid workspace modules. Event Overview must remain enabled.');
 const labels={};if(v.labels&&typeof v.labels==='object'&&!Array.isArray(v.labels)){for(const m of workspaceModules){if(typeof v.labels[m]==='string'){const val=v.labels[m].trim();if(val.length>60)throw Error('Module names must be 60 characters or fewer');if(val)labels[m]=val;}}}
 const organisationLists=validateOrganisations(v.organisationLists);const names=v.modules.map(m=>(labels[m]||defaultModuleName(m,{...event,workspace_config:{organisationLists}})).toLowerCase());const reserved=['workspace settings','user management','role & permissions','my account','sign out','delete event'];if(new Set(names).size!==names.length||names.some(n=>reserved.includes(n)))throw Error('Visible module names must be unique and cannot use reserved system names');
 return {version:1,type:v.type,organisationLists,awardCatalog:validateCatalog(v.awardCatalog),features:{qrCodes:v.features?.qrCodes!==false,guestAllocations:v.features?.guestAllocations!==false,queueCards:v.features?.queueCards===true},modules:['Overview',...v.modules.filter(m=>m!=='Overview')],labels};
}
export function workspaceConfig(event={}){
 if(event?.workspace_config?.version===1){try{return validateWorkspaceConfig(event.workspace_config,event)}catch{}}
 return workspacePreset();
}
export const moduleName=(id,event)=>workspaceConfig(event).labels[id]||defaultModuleName(id,event);
export const visibleModules=(event,hasPermission)=>workspaceConfig(event).modules.filter(m=>m!=='Organisation Lists'&&hasPermission(m)&&(m!=='E-Ticket Readiness Check'||qrToolsEnabled(event)));

export const eventFeatures=event=>workspaceConfig(event).features;
export const qrToolsEnabled=event=>eventFeatures(event).qrCodes&&workspaceConfig(event).modules.includes('QR Generator');

