import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.js':s,c)}});
const {validateManifest,verifyCard,cardDifferences,queueCardEnabled,collectionAwards}=await import('../app/queue-card-model.js');
const eid='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222',token='33333333-3333-4333-8333-333333333333';
const hash=v=>createHash('sha256').update(v).digest('hex');
const person={id,name:'Sample Awardee',category:'NPCC',promotion:'Captain',awards:'5 Years | Service',team:'Team Alpha',teams:'Team Alpha | Team Beta'};
const row={ref:eid+'/'+id,serial:14,token,name:person.name,ug:'NPCC',awards:['Service','5 Years','Team Alpha','Captain']};
test('only team representatives collect team awards; order and case are irrelevant',()=>{
 assert.deepEqual(collectionAwards(person),['Captain','5 Years','Service','Team Alpha']);
 const [card]=validateManifest(eid,[row],[person],hash);
 assert.equal(card.digest,hash(token));assert(!JSON.stringify(card).includes(token));
 assert.equal(verifyCard(person,card,token,hash).status,'queue_verified');
 assert.deepEqual(cardDifferences({...person,category:'npcc'},card),[]);
 assert.equal(verifyCard({...person,promotion:'Major'},card,token,hash).status,'queue_mismatch');
 assert.equal(verifyCard(person,card,'SL-00014',hash).status,'queue_wrong');
 assert.equal(verifyCard(person,null,token,hash).status,'queue_missing');
});
test('reject duplicate cards and cross-event references',()=>{
 assert.throws(()=>validateManifest(eid,[row,row],[person],hash),/Duplicate/);
 assert.throws(()=>validateManifest('44444444-4444-4444-8444-444444444444',[row],[person],hash),/not linked/);
});
test('queue scanning is opt-in for awardee events, independent of guest QR',()=>{
 const e={inviter_label:'Awardee',workspace_config:{features:{queueCards:true,qrCodes:false}}};
 assert(queueCardEnabled(e));assert(!queueCardEnabled({...e,inviter_label:'Trainee'}));assert(!queueCardEnabled({inviter_label:'Awardee'}));
});
