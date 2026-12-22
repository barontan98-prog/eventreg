export const MODULES=['Overview','SITREP','Trainees','Guests','Registration Forms & Link','E-Ticket Readiness Check','Attendance','Registration Counters','Seating Management','Usher Management','Usher Dashboard','Reports'];
export const VERBS=['view','create','edit','delete'];
export const MODULE_VERBS={Overview:['view'],SITREP:['view','edit'],Trainees:VERBS,Guests:VERBS,'Registration Forms & Link':['view','create','edit'],'E-Ticket Readiness Check':['view'],Attendance:['view','create','edit'],'Registration Counters':VERBS,'Seating Management':['view','edit'],'Usher Management':VERBS,'Usher Dashboard':['view','edit'],Reports:['view']};
const grants=(modules,verbs=['view'])=>modules.flatMap(m=>verbs.filter(v=>MODULE_VERBS[m]?.includes(v)).map(v=>m+':'+v));
export const BUILTIN={
 super_admin:{name:'Super Admin',permissions:grants(MODULES,VERBS)},
 coordinator:{name:'Event Coordinator',permissions:grants(MODULES,VERBS)},
 registration_ic:{name:'Registration IC',permissions:[...grants(['Overview','SITREP','E-Ticket Readiness Check','Reports']),...grants(['Trainees','Guests','Attendance','Registration Counters'],VERBS)]},
 registration:{name:'Registration Personnel',permissions:grants(['Attendance'],['view','create'])},
 usher_ic:{name:'Usher IC',permissions:[...grants(['Overview','SITREP','Reports']),...grants(['Seating Management','Usher Management','Usher Dashboard'],VERBS)]},
 usher:{name:'Usher',permissions:grants(['Usher Dashboard'],['view','edit'])},
 control:{name:'Control Centre Personnel',permissions:grants(['Overview','SITREP','Registration Counters','Seating Management','Reports'])},
 observer:{name:'Observer',permissions:grants(['Overview','SITREP'])}
};
export const validPermissions=new Set(grants(MODULES,VERBS));
export const isSuperAdmin=p=>p?.role==='super_admin';
export const isEventManager=p=>isSuperAdmin(p)||p?.role==='coordinator';
export const can=(p,m,v='view')=>isEventManager(p)||!!p?.permissions?.includes(m+':'+v);
// Explicit default-deny API mapping. No system administration permissions in custom roles.
export function actionPermission(a,b={}){
 const map={trainees:['Trainees','view'],saveTrainee:['Trainees',b.record?.id?'edit':'create'],rosterFields:['Trainees','edit'],bulkQuota:['Trainees','edit'],updateQuota:['Trainees','edit'],importTrainees:['Trainees','create'],import:['Guests','create'],saveGuest:['Guests',b.guest?.id?'edit':'create'],edit:['Guests','edit'],settings:['Registration Forms & Link','edit'],ticketGet:['Registration Forms & Link','view'],ticketSave:['Registration Forms & Link','edit'],artUpload:['Registration Forms & Link','create'],artPreview:['Registration Forms & Link','view'],attendanceMapping:['Attendance','edit'],attendanceConfigSave:['Attendance','edit'],scan:['Attendance','create'],manual:['Attendance','create'],undoAttendance:['Attendance','edit'],counterList:['Registration Counters','view'],counterSave:['Registration Counters',b.id?'edit':'create'],counterRotate:['Registration Counters','edit'],counterArchive:['Registration Counters','delete'],seatingGet:['Seating Management','view'],seatingSave:['Seating Management','edit'],seatingAssign:['Seating Management','edit'],usherList:['Usher Management','view'],usherSave:['Usher Management','create'],usherRotate:['Usher Management','edit'],usherRevoke:['Usher Management','delete'],sitrepSave:['SITREP','edit'],logs:['Attendance','view']};
 if(a==='deleteRecords')return ['guests','trainees'].includes(b.kind)?[b.kind==='guests'?'Guests':'Trainees','delete']:null;
 if(a==='previewImport')return ['guests','trainees'].includes(b.kind)?[b.kind==='guests'?'Guests':'Trainees','create']:null;
 return Object.hasOwn(map,a)?map[a]:null;
}
export function eventAccess(p,event,now=Date.now()){return !!p?.active&&(!p.expires_at||Date.parse(p.expires_at)>now)&&(isSuperAdmin(p)||(p.role==='coordinator'?Array.isArray(p.event_ids)&&p.event_ids.includes(event):!!p.event_id&&p.event_id===event));}


// Shared report formats may be changed only by these event-authorised roles.
export const canEditReportPreview=p=>['super_admin','coordinator','registration_ic'].includes(p?.role);

export const canManageRegistration=p=>['super_admin','coordinator','registration_ic'].includes(p?.role);
