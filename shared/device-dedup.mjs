import {deviceKey} from './spatial.mjs';

// A few wireless peripherals expose the same physical device through both a
// receiver and a cable. The core keeps both transports available, while the
// studio must choose one target for a single physical device.
const priority=device=>{
 if(device?.serial==='RAYLOOM:EPOMAKER-HE108')return /PID_5030/i.test(device.location??'')?2:1;
 return 0;
};

export function dedupeDevices(devices=[]){
 const unique=new Map();
 for(const device of devices){
  const key=deviceKey(device),current=unique.get(key);
  if(!current||priority(device)>=priority(current))unique.set(key,device);
 }
 return [...unique.values()];
}
