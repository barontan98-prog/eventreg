import test from 'node:test';
import assert from 'node:assert/strict';
import {startQueueCamera} from '../app/desk-camera-model.js';
function fixture(){
 const track={readyState:'live',stop(){this.readyState='ended'}},stream={getTracks:()=>[track]},element={srcObject:null};
 let callback,requested,ready=0,stops=0,scans=[],errors=[];
 const controls={stop(){stops++}};
 class Reader{async decodeFromStream(s,e,cb){assert.equal(s,stream);e.srcObject=s;callback=cb;return controls}}
 const opts={mediaDevices:{async getUserMedia(c){requested=c;return stream}},loadReader:async()=>Reader,element,onReady:()=>ready++,onScan:v=>scans.push(v),onError:e=>errors.push(e)};
 return {opts,track,stream,element,controls,scan:v=>callback({getText:()=>v},null,controls),result:()=>({requested,ready,stops,scans,errors})};
}
test('requests rear camera, scans once and releases media',async()=>{
 const f=fixture(),c=startQueueCamera(f.opts);await c.done;assert.equal(f.result().requested.video.facingMode.ideal,'environment');assert.equal(f.result().ready,1);
 f.scan('printed-qr');f.scan('duplicate');c.stop();assert.deepEqual(f.result().scans,['printed-qr']);assert.equal(f.result().stops,1);assert.equal(f.track.readyState,'ended');assert.equal(f.element.srcObject,null);
});
test('permission denial reports actionable error',async()=>{const f=fixture();f.opts.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')};await startQueueCamera(f.opts).done;assert.match(f.result().errors[0],/permission was denied/);assert.equal(f.result().ready,0)});
test('close before permission resolves releases late stream and never scans',async()=>{const f=fixture();let resolve,started;const pending=new Promise(r=>started=r);f.opts.mediaDevices.getUserMedia=()=>{started();return new Promise(r=>resolve=r)};const c=startQueueCamera(f.opts);await pending;c.stop();resolve(f.stream);await c.done;assert.equal(f.track.readyState,'ended');assert.equal(f.result().ready,0);assert.deepEqual(f.result().scans,[])});
test('close while camera active prevents late scans',async()=>{const f=fixture(),c=startQueueCamera(f.opts);await c.done;c.stop();f.scan('late');assert.deepEqual(f.result().scans,[]);assert.equal(f.track.readyState,'ended')});
