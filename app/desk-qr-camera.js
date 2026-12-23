'use client';
import {useEffect,useRef,useState} from 'react';
import {startQueueCamera} from './desk-camera-model';
export default function DeskQrCamera({onScan,onClose}){
 const video=useRef(null),scan=useRef(onScan),[error,E]=useState(''),[ready,R]=useState(false);
 scan.current=onScan;
 useEffect(()=>{
  const camera=startQueueCamera({element:video.current,mediaDevices:navigator.mediaDevices,
   loadReader:async()=>(await import('@zxing/browser')).BrowserQRCodeReader,
   onScan:code=>scan.current(code),onReady:()=>R(true),onError:E});
  return camera.stop;
 },[]);
 return <div className="desk-camera"><div className="desk-camera-header"><span role="status">{error?'Camera unavailable':ready?'Point the camera at the printed QR code':'Starting camera…'}</span><button type="button" className="secondary" onClick={onClose}>Close camera</button></div>{error?<p className="error" role="alert">{error}</p>:null}<video ref={video} autoPlay playsInline muted aria-label="Queue card camera preview" hidden={!!error}/></div>;
}
