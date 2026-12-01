import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {StringDecoder} from 'node:string_decoder';
import {installProvider,providerFile,providerStatus} from '../shared/sensor-provider.mjs';
import {nativePluginFiles,nativePluginFile} from '../shared/native-plugin-files.mjs';
import {pipePath} from './runtime-wire.mjs';
import {setTimeout as delay} from 'node:timers/promises';

export class CoreClient {
  pending = new Map(); sequence = 0; buffer = ''; exited = false; decoder = new StringDecoder('utf8');
  constructor(root, runtime, {virtual = true, originalPlugin = false, allPlugins = true, preview = false} = {}) {
    this.root = root; this.runtime = runtime; this.virtual = preview || virtual; this.preview = preview;
    this.originalPlugin = originalPlugin;
    this.allPlugins = allPlugins && !originalPlugin && !preview;
    const name=`rayloom-${randomUUID()}`;
    this.pipe=process.platform==='linux'?path.join(os.tmpdir(),name):name;
    this.token=randomUUID();
  }
  async start() {
    fs.mkdirSync(path.join(this.runtime, 'plugins','settings','effect-profiles'), {recursive:true});
    const upgraded=path.join(this.root,'plugins','effects','release','RayloomEffectsPlugin.dll');
    const effects=nativePluginFile('effects');
    const source = this.originalPlugin ? path.join(this.root, 'downloads', effects) : fs.existsSync(upgraded)?upgraded:path.join(this.root, 'plugins','effects','release',effects);
    const candidates=[source];
    if(this.allPlugins)for(const dir of Object.keys(nativePluginFiles)){
      if(dir!=='effects')candidates.push(path.join(this.root,'plugins',dir,'release',nativePluginFile(dir)));
    }
    const root=fs.realpathSync(this.root);
    const plugins=candidates.map(file=>{
      const stat=fs.lstatSync(file,{throwIfNoEntry:false});
      if(!stat?.isFile())throw Error(`Missing or invalid bundled plugin: ${path.basename(file)}`);
      const resolved=fs.realpathSync(file);
      const relative=path.relative(root,resolved);
      if(relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Bundled plugin is outside the Rayloom installation');
      return resolved;
    });
    const linux=process.platform==='linux';
    const executable=path.join(this.root,'core','release',linux?'rayloom-core':'Rayloom-Core.exe');
    if (!fs.existsSync(executable)) throw new Error('Native core is not built. Run '+(linux?'scripts/build-linux.sh.':'scripts/build-core.cmd.'));
    const wrapper=path.join(this.root,'downloads',providerFile);
    const activeProvider=path.join(path.dirname(executable),providerFile);
    if(!linux&&this.allPlugins&&!this.virtual&&!fs.existsSync(activeProvider)&&providerStatus(wrapper)==='installed')installProvider(wrapper,activeProvider);
    this.log = fs.openSync(path.join(this.runtime,'core.log'),'w');
    this.child = spawn(executable, ['--gui','--noautoconnect',...(this.virtual ? ['--nodetect'] : []),'--config',this.runtime,'--loglevel','6'], {
      cwd:path.dirname(executable), windowsHide:true, stdio:['ignore',this.log,this.log],
      env:{
        ...process.env,RAYLOOM_CORE_PIPE:this.pipe,RAYLOOM_CORE_TOKEN:this.token,RAYLOOM_MANAGED_PLUGINS:JSON.stringify(plugins),
        RAYLOOM_VIRTUAL_DEVICE:this.virtual?'1':'0',RAYLOOM_EFFECT_PREVIEW:this.preview?'1':'0',
        // The bundled Hardware Sync plugin reads this name when selecting its sensor provider.
        LUMEN_VIRTUAL_DEVICE:this.virtual?'1':'0'
      }
    });
    this.child.once('error', e => {this.failure=e;this.exited=true;this.rejectAll(e);});
    this.child.once('exit', (code,signal) => {this.exited=true;this.exitCode=code;this.exitSignal=signal;this.failure=new Error(`Native core exited (${code ?? signal}); see ${this.runtime}/core.log`);this.rejectAll(this.failure);});
    const deadline = Date.now()+60000;
    while(Date.now()<deadline && !this.exited) {
      try {
        this.socket = await new Promise((resolve,reject) => {
          const socket=net.connect(pipePath(this.pipe));
          socket.once('connect',()=>{socket.removeListener('error',reject);resolve(socket);});
          socket.once('error',reject);
        });
        this.socket.on('data', chunk=>this.receive(chunk));
        this.socket.on('error',e=>this.rejectAll(e));
        this.socket.on('close',()=>this.rejectAll(new Error('Native core disconnected')));
        const status=await this.call('status');
        if(!status.managedPlugins){
          await this.stop();
          throw Error('Rebuild the Rayloom core to enable bundled plugin isolation.');
        }
        return status;
      } catch(e) { if(this.socket) throw e; await delay(150); }
    }
    throw this.failure ?? new Error('Native core startup timed out');
  }
  receive(chunk) {
    this.buffer+=this.decoder.write(chunk);
    if(this.buffer.length>8*1024*1024){this.socket.destroy();return;}
    let end;
    while((end=this.buffer.indexOf('\n'))>=0){
      const line=this.buffer.slice(0,end);this.buffer=this.buffer.slice(end+1);
      try {const response=JSON.parse(line);const p=this.pending.get(response.id);
        if(p){clearTimeout(p.timer);this.pending.delete(response.id);response.error?p.reject(new Error(response.error)):p.resolve(response.result);}
      } catch(e){this.rejectAll(e);}
    }
  }
  call(method, params={}) {
    if(!this.socket || this.socket.destroyed) return Promise.reject(new Error('Native core is offline'));
    const id=++this.sequence;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(`Core request timed out: ${method}`));},15000);
      this.pending.set(id,{resolve,reject,timer});
      this.socket.write(JSON.stringify({...params,id,method,token:this.token})+'\n');
    });
  }
  rejectAll(error){for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}this.pending.clear();}
  async stop(){
    if(this.child && !this.exited){
      try{await this.call('shutdown');}catch{}
      for(let i=0;i<30&&!this.exited;i++)await delay(100);
      if(!this.exited){this.forcedKill=true;this.child.kill();for(let i=0;i<20&&!this.exited;i++)await delay(50);}
    }
    this.socket?.destroy();
    if(this.log!==undefined){fs.closeSync(this.log);this.log=undefined;}
  }
}
