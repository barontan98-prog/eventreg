import {splitList} from './awards-model';
export const serialLabel=n=>'SL-'+String(n).padStart(5,'0');
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const set=v=>[...new Set(v.map(norm).filter(Boolean))].sort();
export const collectionAwards=t=>[...new Set([t.promotion,t.awards,t.team].flatMap(splitList))];
export function cardDifferences(t,card){
 const differences=[];
 if(norm(t.name)!==norm(card.name))differences.push('Name');
 if(norm(t.category)!==norm(card.ug))differences.push('UG');
 if(JSON.stringify(set(collectionAwards(t)))!==JSON.stringify(set(card.awards)))differences.push('Promotions / awards for collection');
 return differences;
}
export function validateManifest(eventId,rows,roster,hash){
 if(!Array.isArray(rows)||!rows.length||rows.length>3000)throw Error('Select 1–3000 linked queue cards.');
 const known=new Set(roster.map(t=>t.id)),ids=new Set(),serials=new Set(),tokens=new Set(),cards=[];
 for(const card of rows){
  const [eid,id,extra]=String(card.ref||'').split('/');
  if(extra!==undefined||eid!==eventId||!uuid.test(id)||!known.has(id))throw Error('A card is not linked to a current awardee in this event.');
  if(!Number.isSafeInteger(card.serial)||card.serial<1||card.serial>9999999999||!uuid.test(card.token)||typeof card.name!=='string'||!card.name.trim()||card.name.length>250||typeof card.ug!=='string'||!card.ug.trim()||card.ug.length>100||!Array.isArray(card.awards)||!card.awards.length||card.awards.length>100||card.awards.some(x=>typeof x!=='string'||!x.trim()||x.length>160))throw Error('Invalid card details.');
  if(ids.has(id)||serials.has(card.serial)||tokens.has(card.token.toLowerCase()))throw Error('Duplicate awardee, serial or QR token.');
  ids.add(id);serials.add(card.serial);tokens.add(card.token.toLowerCase());cards.push({id,serial:card.serial,digest:hash(card.token.toLowerCase()),name:card.name.trim(),ug:card.ug.trim(),awards:card.awards.map(x=>x.trim())});
 }
 return cards;
}
export function verifyCard(t,card,raw,hash){
 if(!card)return {status:'queue_missing'};
 if(typeof raw!=='string'||!uuid.test(raw.trim())||hash(raw.trim().toLowerCase())!==card.digest)return {status:'queue_wrong'};
 const differences=cardDifferences(t,card);
 return {status:differences.length?'queue_mismatch':'queue_verified',card:{serial:serialLabel(card.serial),name:card.name,ug:card.ug,awards:card.awards},differences};
}
export const queueCardEnabled=e=>/^awardee$/i.test(e?.inviter_label||e?.attendance_config?.participant?.label||'')&&e?.workspace_config?.features?.queueCards===true;
