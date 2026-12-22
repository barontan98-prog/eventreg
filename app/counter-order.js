const collator=new Intl.Collator('en-SG',{numeric:true,sensitivity:'base'});
export function counterName(name){
 const value=String(name??'').trim();
 return /^\d+$/.test(value)?'Counter '+value:value;
}
export function sortCounters(counters=[]){
 return [...counters].sort((a,b)=>collator.compare(counterName(a.name),counterName(b.name))||collator.compare(String(a.id??''),String(b.id??'')));
}
