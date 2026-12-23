// Single-shot camera lifecycle, independent of the UI and injectable for tests.
export const cameraMessage=e=>e.name==='NotAllowedError'?'Camera permission was denied. Allow camera access in your browser, then try again.':e.name==='NotReadableError'?'Camera is already in use. Close other camera apps and try again.':e.message||'Could not open the camera. Use the external scanner instead.';
export function startQueueCamera({mediaDevices,loadReader,element,onScan,onReady,onError}){
 let active=true,consumed=false,controls,stream,stoppedControls;
 const stopControls=c=>{if(c&&stoppedControls!==c){stoppedControls=c;try{c.stop()}catch{}}};
 function release(){stopControls(controls);for(const t of stream?.getTracks()||[])t.stop();if(element?.srcObject){for(const t of element.srcObject.getTracks())t.stop();element.srcObject=null}}
 const done=(async()=>{
  try{
   if(!mediaDevices?.getUserMedia)throw Error('Camera unavailable. Use HTTPS and a browser with camera support.');
   const Reader=await loadReader();
   if(!active)return;
   stream=await mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
   if(!active){release();return}
   controls=await new Reader().decodeFromStream(stream,element,(result,_error,scanner)=>{
    if(!active||consumed||!result)return;
    consumed=true;stopControls(scanner);release();onScan(result.getText());
   });
   if(!active||consumed)release();else onReady();
  }catch(e){release();if(active&&!consumed)onError(cameraMessage(e))}
 })();
 return {done,stop(){active=false;release()}};
}
