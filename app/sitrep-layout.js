export const normaliseLayout=v=>Array.isArray(v)?v.filter(x=>x&&typeof x.name==='string').slice(0,21).map(x=>({name:x.name.slice(0,160),metrics:names(x.metrics),teams:names(x.teams)})):[];
const names=v=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string').map(x=>x.slice(0,160)))].slice(0,310):[];
export function ordered(items,order=[]){const ranks=new Map(order.map((n,i)=>[n,i]));return [...items].sort((a,b)=>(ranks.get(a.name)??Infinity)-(ranks.get(b.name)??Infinity))}
export function arrange(groups,layout){const saved=normaliseLayout(layout);return ordered(groups,saved.map(g=>g.name)).map(g=>({...g,metrics:ordered(g.metrics,saved.find(x=>x.name===g.name)?.metrics),teams:ordered(g.teams,saved.find(x=>x.name===g.name)?.teams)}))}
export function moveItem(items,from,to){const list=[...items],i=list.indexOf(from),j=list.indexOf(to);if(i<0||j<0||i===j)return list;list.splice(i,1);list.splice(j,0,from);return list}
