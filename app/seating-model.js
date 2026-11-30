export const blankLayout=()=>({name:'Venue layout',mode:'free',image:'',width:1000,height:700,targets:[],nodes:[],edges:[]});
const clean=(v,n=100)=>String(v??'').trim().slice(0,n);
const point=p=>{const x=Number(p?.x),y=Number(p?.y);if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)throw Error('Invalid map coordinate');return {x,y}};
const id=v=>{const s=clean(v,80);if(!/^[a-zA-Z0-9_-]+$/.test(s))throw Error('Invalid layout identifier');return s};
export function validateLayout(raw){
 const m=raw||{},mode=m.mode;if(!['free','seat','zone','mixed'].includes(mode))throw Error('Invalid seating mode');
 const image=m.image||'';if(image&&(typeof image!=='string'||image.length>1800000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)))throw Error('Use a PNG, JPEG or WebP layout under 1.8 MB encoded');
 const width=Number(m.width),height=Number(m.height);if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>12000||height>12000)throw Error('Invalid image dimensions');
 if(!Array.isArray(m.targets)||!Array.isArray(m.nodes)||!Array.isArray(m.edges)||m.targets.length>3000||m.nodes.length>3000||m.edges.length>6000)throw Error('Layout limit exceeded');
 const nodes=m.nodes.map(n=>({id:id(n.id),label:clean(n.label),kind:n.kind==='entrance'?'entrance':'waypoint',...point(n)}));const ns=new Set(nodes.map(n=>n.id));if(ns.size!==nodes.length)throw Error('Duplicate waypoint ID');
 const labels=new Set(),ids=new Set();const targets=m.targets.map(t=>{const type=t.type;if(!['seat','zone'].includes(type)||(mode==='seat'&&type!=='seat')||(mode==='zone'&&type!=='zone'))throw Error('Target does not match seating mode');const label=clean(t.label),key=label.toLowerCase(),tid=id(t.id);if(!label||labels.has(key)||ids.has(tid))throw Error('Duplicate or empty seat/zone label');labels.add(key);ids.add(tid);const capacity=type==='seat'?1:Number(t.capacity);if(!Number.isInteger(capacity)||capacity<1||capacity>10000)throw Error('Invalid capacity');const access=t.access||'';if(access&&!ns.has(access))throw Error('Unknown access waypoint');const points=type==='zone'?(Array.isArray(t.points)?t.points.map(point):[]):[];if(type==='zone'&&(points.length<3||points.length>100))throw Error('Draw at least three zone corners');return {id:tid,label,type,capacity,access,blocked:!!t.blocked,reserved:!!t.reserved,category:clean(t.category,80),...point(t),points}});
 const es=new Set();const edges=m.edges.map(e=>{const a=id(e.a),b=id(e.b),k=[a,b].sort().join('|');if(!ns.has(a)||!ns.has(b)||a===b||es.has(k))throw Error('Invalid or duplicate pathway');es.add(k);return {a,b,blocked:!!e.blocked,accessible:e.accessible!==false}});
 return {name:clean(m.name)||'Venue layout',mode,image,width,height,targets,nodes,edges};
}
export function routeTo(layout,start,target,accessible=false){
 if(!target?.access||!start)return null;const nodes=new Map(layout.nodes.map(n=>[n.id,n]));if(!nodes.has(start)||!nodes.has(target.access))return null;
 const dist=new Map([[start,0]]),prev=new Map(),pending=new Set(nodes.keys()),adj=new Map([...nodes.keys()].map(k=>[k,[]]));
 for(const e of layout.edges){if(e.blocked||(accessible&&!e.accessible)||!nodes.has(e.a)||!nodes.has(e.b))continue;const a=nodes.get(e.a),b=nodes.get(e.b),d=Math.hypot((a.x-b.x)*layout.width,(a.y-b.y)*layout.height);adj.get(e.a).push([e.b,d]);adj.get(e.b).push([e.a,d]);}
 while(pending.size){let u=null,best=Infinity;for(const k of pending){const d=dist.get(k)??Infinity;if(d<best){best=d;u=k}}if(u===null)break;pending.delete(u);if(u===target.access){const path=[u];while(prev.has(path[0]))path.unshift(prev.get(path[0]));return path.map(k=>nodes.get(k))}for(const [v,w] of adj.get(u)){if(pending.has(v)&&best+w<(dist.get(v)??Infinity)){dist.set(v,best+w);prev.set(v,u)}}}return null;
}
export function autoAssignments(layout,rows){
 const used=new Map();for(const g of rows)if(g.seating_target)used.set(g.seating_target,(used.get(g.seating_target)||0)+1);
 const targets=layout.targets.filter(t=>!t.blocked&&!t.reserved);const groups=new Map();for(const g of rows.filter(g=>!g.seating_target)){const k=g.trainee_id||g.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(g)}const result=[];
 for(const group of groups.values()){const eligible=g=>targets.filter(t=>(!t.category||t.category===g.category)&&(used.get(t.id)||0)<t.capacity);let previous=null;for(const g of group){const options=eligible(g);if(previous)options.sort((a,b)=>Math.hypot(a.x-previous.x,a.y-previous.y)-Math.hypot(b.x-previous.x,b.y-previous.y));const t=options[0];if(!t)continue;result.push({id:g.id,target:t.id});used.set(t.id,(used.get(t.id)||0)+1);previous=t;}}return result;
}
