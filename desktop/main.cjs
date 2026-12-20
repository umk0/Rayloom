const {app,BrowserWindow,ipcMain,Tray,Menu,nativeImage,dialog,shell,screen}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {resolveUserDataPath}=require('./user-data-path.cjs');
const {openLauncher}=require('./launcher/window.cjs');
const {readCatalogs,readLanguage,saveLanguage}=require('./app-locales.cjs');
const {createLocaleCatalog,createTranslator}=require('../shared/locale.mjs');
const {localizeError}=require('../shared/localized-errors.mjs');
let nativeText=createTranslator('en');
let refreshTrayMenu=()=>{};
let core,studio,runtimeClient,canvasRuntime,nativeEffectPreviews,window,tray,stopping=false,quitEngine=false,startupError=null,coreReady=false,runtimeChanging=false,runtimeInfo=null,updateService,pendingUpdate=null;
const root=path.resolve(__dirname,'..');
const localPreview=process.env.RAYLOOM_LOCAL_PREVIEW==='1';
const effectsId='org.openrgb.openrgbeffectsplugin';
app.setName('Rayloom');
app.setAppUserModelId('org.rayloom.studio');
const portableRelease=fs.existsSync(path.join(root,'portable-release.json'));
const dataDir=resolveUserDataPath({root,override:process.env.RAYLOOM_USER_DATA??process.env.LUMEN_USER_DATA,portable:portableRelease,localAppData:process.env.LOCALAPPDATA,appData:portableRelease?app.getPath('appData'):undefined});
const {hasOpenedEditor,firstRunProfile,applyFirstRunChoices}=require('./first-run.cjs');
const firstRun=process.platform==='win32'?firstRunProfile(dataDir,hasOpenedEditor(dataDir)):null;
app.setPath('userData',dataDir);
fs.mkdirSync(dataDir,{recursive:true});const settingsFile=path.join(dataDir,'app-settings.json');let appSettings={mode:'hardware'};try{appSettings={...appSettings,...JSON.parse(fs.readFileSync(settingsFile,'utf8'))};}catch{}
let modeChanging=false;
let startupLauncher,startupTimer;
let mode=process.env.RAYLOOM_MODE??process.env.LUMEN_MODE??((process.env.RAYLOOM_HARDWARE??process.env.LUMEN_HARDWARE)==='1'?'hardware':appSettings.mode);
if(!['hardware','virtual'].includes(mode))mode='hardware';
const safeName=name=>{if(typeof name!=='string'||!name.trim()||name.length>100||/[<>:"/\\|?*\x00-\x1f]/.test(name)||/[. ]$/.test(name)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name))throw new Error(nativeText('error.invalidName'));return name;};
const show=()=>{if(window){window.show();if(window.isMinimized())window.restore();window.focus();}};
if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(async()=>{
  // Initialize Chromium's first window before launching the persistent owner.
  // On Windows, starting that child first can retain Electron after app.exit.
  const {width:workWidth,height:workHeight}=screen.getPrimaryDisplay().workAreaSize;
  const minWidth=Math.min(1060,workWidth),minHeight=Math.min(700,workHeight);
  window=new BrowserWindow({
    show:false,width:Math.min(1480,workWidth),height:Math.min(1000,workHeight),
    minWidth,minHeight,frame:false,
    backgroundColor:'#101113',title:'Rayloom',autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}
  });
  if(process.platform==='win32')window.on('leave-full-screen',()=>window.setMinimumSize(minWidth,minHeight));
  if(process.platform==='win32')startupTimer=setTimeout(()=>{
    startupLauncher=openLauncher({phase:'starting',dataDir,onClose:()=>{startupLauncher.close();app.quit();}});
  },350);
  const {connectRuntime,RemoteStudio}=await import('./runtime-client.mjs');
  const {migrateLegacyEffectsProfile}=await import('../shared/legacy-brand-migration.mjs');
  runtimeClient=await connectRuntime(root,dataDir,mode);
  const greeting=await runtimeClient.call('hello');mode=greeting.mode;
  studio=new RemoteStudio(runtimeClient,dataDir,mode);await studio.sync();
  core={call:(method,params={})=>runtimeClient.call('core',{method,params})};
  const {CanvasRuntime}=await import('./canvas-runtime.mjs');
  canvasRuntime=new CanvasRuntime({BrowserWindow,ipcMain,getStudio:()=>studio});
  const {NativeEffectPreviews}=await import('./effect-previews.mjs');
  nativeEffectPreviews=new NativeEffectPreviews(root);
  if(!localPreview){
    const {UpdateService}=await import('./update-service.mjs');
    const installable=process.platform==='win32'&&process.arch==='x64'&&path.basename(path.dirname(root))==='current'&&
      fs.existsSync(path.join(root,'..','..','rayloom-install.json'));
    updateService=new UpdateService({version:JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,dataDir,installable});
  }
  const connectPreview=()=>{
    studio.onFrame=frame=>{if(window&&!window.isDestroyed())window.webContents.send('rayloom:preview',frame);};
    runtimeClient.on('tray.quit',()=>{quitEngine=true;app.quit();});
    runtimeClient.on('tray.pause',()=>void canvasRuntime.stop().catch(()=>{}));
  };connectPreview();
  const {changeRuntimeAccess}=await import('./runtime-access.mjs');
  const releaseManifest=portableRelease ? path.join(root,'..','release.json') : path.join(root,'release-history','current','release.json');
  const getRuntime=async(client=runtimeClient)=>{
    const current=await client.call('runtime.state');
    if(!current.settings.elevatedStartup)return current;
    let startupApprovalCurrent=false;
    try{
      const bytes=await fs.promises.readFile(releaseManifest);
      startupApprovalCurrent=createHash('sha256').update(bytes).digest('hex')===current.settings.approvedRuntimeRelease;
    }catch{}
    return {...current,startupApprovalCurrent};
  };
  const elevationCommand=async(operation,{noStart=false,restart=false}={})=>{
    const powershell=path.join(process.env.WINDIR,'System32/WindowsPowerShell/v1.0/powershell.exe');
    const run=require('node:util').promisify(require('node:child_process').execFile);
    try{const result=await run(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(root,'scripts/start-elevated-agent.ps1'),'-DataDir',dataDir,'-Operation',operation,'-Mode','hardware',...(noStart?['-NoStart']:[]),...(restart?['-Restart']:[])],{windowsHide:true,timeout:135000,maxBuffer:500000});return JSON.parse(result.stdout.trim());}
    catch(e){try{return JSON.parse(e.stdout.trim());}catch{return {ok:false,error:e.message};}}
  };
  let reattaching=null,accessRevision=0;
  const reconnect=async({launch=false,wait=false,previousPid,requireApproved=false,ordinaryOnly=false}={})=>{
    const {setTimeout:delay}=await import('node:timers/promises');
    const deadline=Date.now()+(wait?20000:0);
    const revision=accessRevision;
    do{
      let candidate;
      try{
        candidate=await connectRuntime(root,dataDir,mode,{launch,previousPid,requireApproved,ordinaryOnly});
        const nextStudio=new RemoteStudio(candidate,dataDir,mode);
        await nextStudio.sync();
        if(!candidate.connected)throw Error(nativeText('error.newEngineLost'));
        if(revision!==accessRevision){candidate.close();return;}
        runtimeClient.close();
        runtimeClient=candidate;studio=nextStudio;connectPreview();coreReady=false;
        return;
      }catch(error){
        candidate?.close();
        if(!wait||Date.now()>=deadline)throw error;
        await delay(100);
      }
    }while(true);
  };
  const reattach=()=>{
    if(!reattaching)reattaching=reconnect().finally(()=>{reattaching=null;});
    return reattaching;
  };
  // Reads that were already in flight must not report a stopped owner as an error
  // while Windows is handing off to another process. Reattach reads only.
  const readOwner=async(read,pending)=>{
    const revision=accessRevision;
    if(runtimeChanging)return pending();
    const client=runtimeClient,ownerStudio=studio;
    try{
      const value=await read(client,ownerStudio);
      return runtimeChanging||revision!==accessRevision?pending():value;
    }catch(error){
      if(runtimeChanging||revision!==accessRevision)return pending();
      if(client.connected)throw error;
      if(client===runtimeClient)await reattach();
      if(runtimeChanging||revision!==accessRevision)return pending();
      const value=await read(runtimeClient,studio);
      return runtimeChanging||revision!==accessRevision?pending():value;
    }
  };
  const pendingRuntime=()=>({mode,settings:{autoStart:false},ready:false,...runtimeInfo,changing:true});
  const runtimeStatus=async()=>{
    const status=await readOwner(async(client,ownerStudio)=>{
      const current=await getRuntime(client);
      const hardware=current.ready?await ownerStudio.invoke('hardware.status'):{starting:true};
      return {...current,hardware,changing:false};
    },pendingRuntime);
    if(!status.changing)runtimeInfo=status;
    return status;
  };
  const elevateRuntime=async(operation,{forceRestart=false}={})=>{
    if(process.platform!=='win32')throw Error(nativeText('error.memoryWindows'));
    if(localPreview&&operation==='Register')throw Error(nativeText('layout.probe.previewStartup'));
    if(runtimeChanging)throw Error(nativeText('error.pendingChange'));
    runtimeChanging=true;accessRevision++;
    try{
      const {setTimeout:delay}=await import('node:timers/promises');
      runtimeInfo=await changeRuntimeAccess({operation,forceRestart,
        getRuntime,getHardware:()=>studio.invoke('hardware.status'),command:elevationCommand,isConnected:()=>runtimeClient.connected,
        onPhase:phase=>{runtimeInfo={...runtimeInfo,changing:true,change:{operation,phase}};},
        reload:()=>runtimeClient.call('runtime.settings.reload'),
        shutdown:async()=>{
          await runtimeClient.call('shutdown');runtimeClient.close();
          const deadline=Date.now()+10000;while(fs.existsSync(path.join(dataDir,'runtime.json'))&&Date.now()<deadline)await delay(100);
          if(fs.existsSync(path.join(dataDir,'runtime.json')))throw Error(nativeText('error.engineClosing'));
        },
        reconnect,
      });
      coreReady=runtimeInfo.ready;return {...runtimeInfo,changing:false};
    }finally{runtimeChanging=false;}
  };
  const changeStartup=async(args)=>{
    if(runtimeChanging)throw Error(nativeText('error.pendingChange'));
    runtimeChanging=true;accessRevision++;
    try{
      const current=await runtimeClient.call('runtime.state');
      if(current.settings.elevatedStartup&&args.settings?.autoStart===false){runtimeChanging=false;return await elevateRuntime('Remove');}
      if(current.settings.elevatedStartup&&args.settings?.autoStart===true)return {...current,hardware:await studio.invoke('hardware.status')};
      return await runtimeClient.call('runtime.settings',args);
    }finally{runtimeChanging=false;}
  };
  let finishingFirstRun=false;
  const guard=event=>{if(event.sender!==window?.webContents||event.senderFrame!==window.webContents.mainFrame)throw new Error('Invalid sender');};
  const catalogDirectory=path.join(root,'shared','locales');
  const readLocaleCatalogs=()=>({...readCatalogs(catalogDirectory),...readCatalogs(path.join(dataDir,'locales'))});
  const resolveCatalog=(catalog,choice)=>catalog.resolve(choice&&choice!=='system'?[choice]:[...app.getPreferredSystemLanguages(),app.getLocale()]);
  const initialCatalog=createLocaleCatalog(readLocaleCatalogs());
  nativeText=initialCatalog.translator(resolveCatalog(initialCatalog,readLanguage(dataDir)));
  ipcMain.handle('rayloom:locale',(event,choice)=>{
    guard(event);
    const catalogs=readLocaleCatalogs(), localeCatalog=createLocaleCatalog(catalogs);
    if(choice===undefined){const stored=readLanguage(dataDir);nativeText=localeCatalog.translator(resolveCatalog(localeCatalog,stored));refreshTrayMenu();return {catalogs,choice:stored};}
    if(choice!=='system'&&!(typeof choice==='string'&&Object.hasOwn(localeCatalog.languages,choice)))throw Error('Unknown Rayloom language');
    const locale=resolveCatalog(localeCatalog,choice);
    saveLanguage(dataDir,choice,locale);
    nativeText=localeCatalog.translator(locale);refreshTrayMenu();
  });
  let installingProvider=false;
  ipcMain.handle('rayloom:sensor-provider',async(e,action)=>{
    guard(e);
    if(process.platform!=='win32')throw Error(nativeText('error.sensorWindows'));
    const {providerFile,providerDownload,providerStatus,bundledProviderStatus,installProvider,downloadAndInstallProvider}=await import('../shared/sensor-provider.mjs');
    const target=path.join(root,'core','release',providerFile);
    const bundled=bundledProviderStatus(root);
    if(action==='status')return bundled??providerStatus(target);
    if(bundled&&action!=='activate')throw Error(nativeText('error.bundledProvider'));
    if(action==='download'){await shell.openExternal(providerDownload);return null;}
    if(action!=='install'&&action!=='download-install'&&action!=='activate')throw Error(nativeText('error.sensorUnknownAction'));
    if(installingProvider||runtimeChanging||modeChanging)throw Error(nativeText('error.operationPending'));
    installingProvider=true;
    try{
      if(action==='install'){
        const result=await dialog.showOpenDialog(window,{title:nativeText('dialog.provider.title'),properties:['openFile'],filters:[{name:nativeText('dialog.provider.filter'),extensions:['dll']}]});
        if(result.canceled||!result.filePaths.length)return null;
        installProvider(result.filePaths[0],target);
      }
      if(action==='download-install')await downloadAndInstallProvider(target);
      if((bundled??providerStatus(target))!=='installed')throw Error(bundled
        ?nativeText('error.verifyFiles'):nativeText('error.selectProvider'));
      const current=await runtimeClient.call('hello');
      if(current.mode==='hardware'){
        if(runtimeChanging||modeChanging)throw Error(nativeText('error.retrySensorsAfter'));
        if(current.protectedRuntime&&(await runtimeClient.call('sensor-provider.status'))!=='installed'){
          await elevateRuntime('StartOnce',{forceRestart:true});
          if((await runtimeClient.call('sensor-provider.status'))!=='installed'){
            throw Error(nativeText('error.protectedSensorConnect'));
          }
          return 'installed';
        }
        modeChanging=true;
        try{
          await canvasRuntime.stop();
          await studio.invoke('sensor-provider.reload');
          coreReady=false;
        }finally{modeChanging=false;}
      }
      return 'installed';
    }finally{installingProvider=false;}
  });
  let applyingUpdate=false;
  async function prepareUpdate(target){
    if(runtimeChanging||modeChanging)throw Error(nativeText('error.hardwareBusy'));
    const file=updateService.installedPath();
    pendingUpdate={file,target:{...target,requestedVersion:updateService.downloaded.version}};
    quitEngine=true;
    app.quit();
    return {status:'launching'};
  }
  ipcMain.handle('rayloom:update',async(e,action)=>{
    guard(e);
    if(localPreview)return {status:'current'};
    if(action==='check')return updateService.check();
    if(action==='open-release'){
      if(updateService.available?.kind!=='release-page')throw Error('Check for updates first');
      await shell.openExternal(updateService.available.releasePage);
      return {status:'opened'};
    }
    if(action==='download')return updateService.download();
    if(action==='install'||action==='apply'){
      if(applyingUpdate||pendingUpdate)throw Error(nativeText('error.updateRunning'));
      applyingUpdate=true;
      let launcher;
      try{
        const {resolveUpdateTarget}=await import('../shared/install-release.mjs');
        const target=resolveUpdateTarget(root,dataDir);
        if(action==='install')return await prepareUpdate(target);
        if(!updateService.available)throw Error(nativeText('error.checkFirst'));
        launcher=openLauncher({phase:'downloading',version:updateService.available.version,parent:window,dataDir,onClose:()=>launcher.close()});
        await updateService.download(state=>launcher.update(state));
        launcher.update({phase:'updating',progress:null});
        return await prepareUpdate(target);
      }catch(error){
        launcher?.error(error.message);
        throw error;
      }finally{applyingUpdate=false;}
    }
    throw Error('Unknown update action');
  });
  const rpc=(method,params={})=>core.call('plugin.rpc',{plugin:effectsId,request:{...params,method}});
  ipcMain.handle('rayloom:snapshot',async e=>{
    guard(e);
    const snapshot=await readOwner(client=>client.call('snapshot'),()=>({starting:true,mode,devices:[],plugins:[]}));
    coreReady=!snapshot.starting&&!snapshot.error;startupError=snapshot.error;mode=snapshot.mode;return snapshot;
  });
  const methods=new Set(['catalog','scene.get','scene.apply','start','stop','screen.capture','screens','shaders','shader.read','shader.save','diagnostics','blendModes','globals.get','globals.set']);
  const pluginIds={'scheduler':'org.openrgb.openrgbschedulerplugin','http-hook':'org.openrgb.openrgbhttphookplugin','hardware-sync':'org.openrgb.openrgbhardwaresyncplugin','visual-map':'org.openrgb.openrgbvisualmapplugin','e131':'org.openrgb.openrgbe131receiverplugin','skin':'org.openrgb.openrgbskinplugin'};
  const pluginMethods=new Set(['config.get','config.set','start','stop','run','automap','add','load','delete','map.set','register','background','gradient.read','gradient.save']);
  ipcMain.handle('rayloom:plugin',async(e,id,method,params={})=>{guard(e);if(!pluginIds[id]||!pluginMethods.has(method)||JSON.stringify(params).length>900000)throw new Error('Invalid plugin request');if(id!=='skin'&&!['config.get','gradient.read'].includes(method))await studio.stop();return core.call('plugin.rpc',{plugin:pluginIds[id],request:{...params,method}});});
  ipcMain.handle('rayloom:studio',async(e,method,args={})=>{
    guard(e);if(JSON.stringify(args).length>900000)throw new Error('Request too large');
    if(method==='profile.export'){
      const selected=await dialog.showOpenDialog(window,{title:nativeText('profileTransfer.export'),properties:['openDirectory','createDirectory']});
      if(selected.canceled)return null;
      const {exportProfile}=await import('../shared/profile-transfer.mjs');
      const stamp=new Date().toISOString().replaceAll(':','-').replace(/\.\d+Z$/,'Z');
      return exportProfile(dataDir,path.join(selected.filePaths[0],'Rayloom-profile-'+stamp));
    }
    if(method==='state')return readOwner((_client,ownerStudio)=>ownerStudio.sync(),()=>studio.state());
    if(method==='runtime.elevate')return elevateRuntime(args.autoStart?'Register':'StartOnce');
    if(method==='runtime.status')return runtimeStatus();
    if(method==='runtime.state')return readOwner(client=>client.call(method,args),pendingRuntime);
    if(method==='runtime.settings')return changeStartup(args);
    if(method==='first-run.status')return {pending:mode==='hardware'&&!!firstRun?.pending()};
    if(method==='first-run.complete'){
      if(!firstRun||mode!=='hardware'||!firstRun.pending())return {pending:false};
      if(finishingFirstRun||runtimeChanging||modeChanging)throw Error(nativeText('error.pendingChange'));
      finishingFirstRun=true;
      try{
        await applyFirstRunChoices(args,{elevate:elevateRuntime,startup:autoStart=>changeStartup({settings:{autoStart}})});
        firstRun.complete();
        return {pending:false};
      }finally{finishingFirstRun=false;}
    }
    if(method==='hardware.status'&&runtimeChanging)return {starting:true};
    if(method.startsWith('calibration.')||method==='hardware.status'||method==='device.enabled')return studio.invoke(method,args);
    if(method==='telemetry')return studio.telemetry();
    if(method==='save')return studio.saveLayout(args.layout,{resume:args.resume===true});
    if(method==='play'){if(!coreReady)throw Error(nativeText('error.engineStarting'));return studio.play(args.config);}
    if(method==='stop'){await canvasRuntime.stop();await studio.stop();return studio.state();}
    if(method==='identify'||method==='rescan'||method==='diagnostics')return studio.invoke(method,args);
    if(method==='mode'){if(modeChanging)throw Error(nativeText('error.modePending'));modeChanging=true;try{await canvasRuntime.stop();const result=await studio.invoke('mode',args);mode=result.mode;studio.setMode(dataDir,mode);coreReady=false;return result;}finally{modeChanging=false;}}
    if(method==='catalog')return JSON.parse(fs.readFileSync(path.join(root,'data/device-catalog.json'),'utf8'));
    if(method==='plugins.reload')return studio.loadPlugins();
    if(method==='plugins.install'){
      const result=await dialog.showOpenDialog(window,{properties:['openDirectory'],title:nativeText('dialog.pluginFolder')});
      if(result.canceled)return null;
      const {installSdkPack}=await import('./sdk-packs.mjs');
      installSdkPack(root,studio.dir,result.filePaths[0]);
      return studio.loadPlugins();
    }
    if(method==='template.save'){const {saveDeviceTemplate}=await import('../shared/device-layouts.mjs');return saveDeviceTemplate(studio,args);}
    if(method==='scene.save'){const {createSceneRecord,upsertSceneRecord}=await import('../shared/scene-library.mjs');const item=createSceneRecord({name:args.name,layout:args.layout??studio.getLayout(),config:args.config});const list=studio.read('scenes',[]);studio.write('scenes',upsertSceneRecord(list,item,{replace:args.replace??true}));return studio.sync();}
    if(method==='scene.load'){const item=studio.read('scenes',[]).find(s=>s.name===args.name);if(!item)throw Error('Scene not found');await studio.saveLayout(item.layout);return {...studio.state(),config:item.config};}
    if(['game.start','game.stop','game.demo'].includes(method))return studio.invoke(method,args);
    if(method==='game.export'){const r=await dialog.showSaveDialog(window,{defaultPath:'gamestate_integration_rayloom.cfg',filters:[{name:'Game State Integration',extensions:['cfg']}]});if(!r.canceled)fs.writeFileSync(r.filePath,await studio.invoke('game.config'));return !r.canceled;}
    throw Error('Unknown studio method');
  });
  ipcMain.handle('rayloom:canvas',async(e,method,args={})=>{
    guard(e);if(JSON.stringify(args).length>900000)throw Error(nativeText('error.canvasRequestSize'));
    const {validateCanvasSource,canvasControls}=await import('./canvas-source.mjs');
    const list=()=>studio.read('canvas-effects',[]);
    if(args.target!==undefined&&!['preview','output'].includes(args.target))throw Error(nativeText('error.canvasTarget'));
    const tagged=(state,target)=>({...state,target});
    if(method==='state'){
      if(args.target==='preview')return tagged(canvasRuntime.state(),'preview');
      const remote=await runtimeClient.call('canvas',{method:'state'});
      return args.target==='output'||remote.running?tagged(remote,'output'):tagged(canvasRuntime.state(),'preview');
    }
    if(method==='list')return list();
    if(method==='read')return list().find(item=>item.id===args.id)??null;
    if(method==='save'){const source=validateCanvasSource(args.source),name=safeName(args.name),items=list();const id=items.some(i=>i.id===args.id)?args.id:require('node:crypto').randomUUID();const item={id,name,source,controls:canvasControls(source)};studio.write('canvas-effects',[...items.filter(i=>i.id!==id),item]);return item;}
    if(method==='import'){const r=await dialog.showOpenDialog(window,{title:nativeText('dialog.canvas.title'),properties:['openFile'],filters:[{name:nativeText('dialog.canvas.filter'),extensions:['html','htm']}]});if(r.canceled)return null;if(fs.statSync(r.filePaths[0]).size>800000)throw Error(nativeText('error.canvasLarge'));const source=validateCanvasSource(fs.readFileSync(r.filePaths[0],'utf8'));return {name:path.basename(r.filePaths[0],path.extname(r.filePaths[0])),source,controls:canvasControls(source)};}
    if(method==='export'){const source=validateCanvasSource(args.source);const r=await dialog.showSaveDialog(window,{defaultPath:safeName(args.name||'Canvas')+'.html',filters:[{name:nativeText('dialog.canvas.filter'),extensions:['html']}]});if(r.canceled)return false;fs.writeFileSync(r.filePath,source);return true;}
    if(method==='preview')return tagged(await canvasRuntime.start({...args,output:false}),'preview');
    if(method==='play'){await canvasRuntime.stop();return tagged(await runtimeClient.call('canvas',{method:'play',args}),'output');}
    if(method==='stop'){
      if(args.target==='preview')return tagged(await canvasRuntime.stop(),'preview');
      if(args.target!=='output')await canvasRuntime.stop();
      return tagged(await runtimeClient.call('canvas',{method:'stop'}),'output');
    }
    if(method==='parameters'){
      if(args.target==='preview')return tagged(canvasRuntime.update(args.parameters),'preview');
      const remote=await runtimeClient.call('canvas',{method:'state'});
      return args.target==='output'||remote.running?tagged(await runtimeClient.call('canvas',{method:'parameters',args}),'output'):tagged(canvasRuntime.update(args.parameters),'preview');
    }
    throw Error(nativeText('error.canvasMethod'));
  });
  ipcMain.handle('rayloom:theme-file',async(e)=>{guard(e);const r=await dialog.showOpenDialog(window,{properties:['openFile'],filters:[{name:'Rayloom theme / OpenRGB QSS',extensions:['json','qss']}]});if(r.canceled)return null;const file=r.filePaths[0];const text=fs.readFileSync(file,'utf8');if(text.length>200000)throw new Error('Theme too large');if(path.extname(file).toLowerCase()==='.json')return JSON.parse(text);const find=(re,fallback)=>text.match(re)?.[1]??fallback;return {name:path.basename(file),accent:find(/selection-background-color\s*:\s*(#[0-9a-fA-F]{6})/,'#b4f17b'),background:find(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{6})/,'#101113'),panel:find(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{6})/,'#191a1e'),text:find(/(?:^|[;{])\s*color\s*:\s*(#[0-9a-fA-F]{6})/,'#e9e9ed'),load_at_startup:true,importNote:nativeText('theme.qssImported')};});
  ipcMain.handle('rayloom:effect-preview',async(e,method,args={})=>{guard(e);if(!['frame','stop'].includes(method)||!args||typeof args!=='object'||JSON.stringify(args).length>64000)throw Error('Invalid preview request');return method==='frame'?nativeEffectPreviews.frame(args):nativeEffectPreviews.stop(args);});
  ipcMain.handle('rayloom:effects',async(e,method,params={})=>{guard(e);if(!methods.has(method)||JSON.stringify(params).length>900000)throw new Error('Invalid Effects request');if(method==='scene.apply')params={...params,profile:await rpc('scene.validate',{profile:migrateLegacyEffectsProfile(params.profile)})};if(['scene.apply','start','stop'].includes(method))await studio.stop();return rpc(method,params);});
  ipcMain.handle('rayloom:scenes',async(e,method,args={})=>{
    guard(e);const dir=path.join(dataDir,args.kind==='preset'?'presets':'scenes');fs.mkdirSync(dir,{recursive:true});
    if(method==='list')return fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5));
    if(method==='legacy') {const p=path.join(dataDir,'scene.json');if(!fs.existsSync(p))return null;const {effectProfile}=await import('./effects.mjs');return migrateLegacyEffectsProfile(effectProfile({...JSON.parse(fs.readFileSync(p,'utf8')),devices:await core.call('devices.list')}));}
    if(method==='import') {const r=await dialog.showOpenDialog(window,{filters:[{name:'Effects profile',extensions:['json']}],properties:['openFile']});if(r.canceled)return null;const text=fs.readFileSync(r.filePaths[0],'utf8');if(text.length>900000)throw new Error(nativeText('error.profileLarge'));const v=JSON.parse(text);return migrateLegacyEffectsProfile(v['OpenRGB Effects Plugin']??v.plugins?.['OpenRGB Effects Plugin']??v.Plugins?.['OpenRGB Effects Plugin']??v);}
    if(method==='export'){const r=await dialog.showSaveDialog(window,{defaultPath:safeName(args.name||'Scene')+'.json',filters:[{name:'Effects JSON',extensions:['json']}]});if(!r.canceled){fs.writeFileSync(r.filePath,JSON.stringify(args.profile,null,2));return true;}return false;}
    const file=path.join(dir,safeName(args.name)+'.json');
    if(method==='load')return migrateLegacyEffectsProfile(JSON.parse(fs.readFileSync(file,'utf8')));
    if(method==='delete'){fs.unlinkSync(file);return true;}
    if(method==='save'){const text=JSON.stringify(args.profile,null,2);if(text.length>900000)throw new Error(nativeText('error.profileLarge'));fs.writeFileSync(file+'.tmp',text);fs.renameSync(file+'.tmp',file);if(args.kind!=='preset'&&!await core.call('profiles.save-effects',{name:args.name,profile:args.profile}))throw new Error(nativeText('error.profileIntegration'));return true;}
    throw new Error('Unknown scene operation');
  });
  ipcMain.handle('rayloom:file',async(e,kind)=>{guard(e);if(!['gif','texture'].includes(kind))throw new Error('Invalid file kind');const r=await dialog.showOpenDialog(window,{filters:[{name:kind==='gif'?'GIF':'Texture',extensions:kind==='gif'?['gif']:['png','jpg','jpeg','bmp','webp']}],properties:['openFile']});return r.canceled?null:r.filePaths[0];});
  ipcMain.handle('rayloom:window',(e,action)=>{
    guard(e);
    if(runtimeChanging&&['quit','close','hide'].includes(action))throw Error(nativeText('error.windowsPrompt'));
    switch(action){
      case 'minimize':window.minimize();break;
      case 'maximize':window.isMaximized()?window.unmaximize():window.maximize();break;
      case 'fullscreen-enter':
        // Windows can include normal window frame margins in its minimum fullscreen size.
        if(process.platform==='win32')window.setMinimumSize(0,0);
        window.setFullScreen(true);break;
      case 'fullscreen-exit':window.setFullScreen(false);break;
      case 'hide':if(hasNativeTray)app.quit();else window.hide();break;
      case 'quit':quitEngine=true;app.quit();break;
      case 'close':app.quit();break;
      case 'state':break;
      default:throw new Error('Invalid window action');
    }
    return {maximized:window.isMaximized(),fullscreen:window.isFullScreen(),visible:window.isVisible(),minimized:window.isMinimized()};
  });
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',e=>e.preventDefault());
  const brandIcon=nativeImage.createFromPath(path.join(root,'public/brand/rayloom-256.png'));window.setIcon(brandIcon);
  if(process.platform==='darwin')app.dock?.setIcon(brandIcon);
  const {startWindowsTray}=await import('./background-tray.mjs');
  const hasNativeTray=await startWindowsTray(root,dataDir).catch(error=>{console.warn('Rayloom tray:',error.message);return false;});
  if(!hasNativeTray){
    tray=new Tray(brandIcon.resize({width:32,height:32}));
    tray.setToolTip('Rayloom');
    tray.on('click',show);tray.on('double-click',show);
    refreshTrayMenu=()=>tray.setContextMenu(Menu.buildFromTemplate([{label:nativeText('tray.open'),click:show},{label:nativeText('tray.pause'),click:()=>canvasRuntime.stop().then(()=>studio.stop()).catch(()=>{})},{type:'separator'},{label:nativeText('tray.quit'),click:()=>{quitEngine=true;app.quit();}}]));
    refreshTrayMenu();
  }
  await window.loadFile(path.join(root,'dist',(process.env.RAYLOOM_UI??process.env.LUMEN_UI)==='legacy'?'legacy.html':'index.html'));
  clearTimeout(startupTimer);startupLauncher?.close();show();
  if(!localPreview){
    void updateService.check().then(result=>{if(result.status==='available'&&!window.isDestroyed())window.webContents.send('rayloom:update-available',result);}).catch(error=>console.warn('Update check:',error.message));
    const updateTimer=setInterval(()=>{void updateService.check().then(result=>{if(result.status==='available'&&!window?.isDestroyed())window.webContents.send('rayloom:update-available',result);}).catch(error=>console.warn('Update check:',error.message));},6*60*60*1000);updateTimer.unref?.();
  }
  const screenshot=process.env.RAYLOOM_SCREENSHOT??process.env.LUMEN_SCREENSHOT;
  if(screenshot)setTimeout(async()=>{try{fs.writeFileSync(screenshot,(await window.webContents.capturePage()).toPNG());}finally{app.quit();}},5000);
}).catch(e=>{
  clearTimeout(startupTimer);
  console.error(e);
  if(process.platform!=='win32'){app.quit();return;}
  startupLauncher??=openLauncher({phase:'starting',dataDir,onClose:()=>{startupLauncher.close();app.quit();}});
  startupLauncher.error(e.message);
});
app.on('second-instance',show);
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',e=>{
  if(runtimeChanging){e.preventDefault();return;}
  if(runtimeClient&&!stopping){
    e.preventDefault();stopping=true;
    // Finish preview/calibration restoration before releasing Chromium. A
    // detached background process must not retain Electron's parent handles.
    Promise.resolve().then(async()=>{
      // A preview cache/file cleanup failure must not skip calibration recovery
      // or an explicitly requested shutdown of the lighting agent.
      for(const cleanup of [()=>nativeEffectPreviews?.dispose(),()=>canvasRuntime?.stop(),()=>studio.invoke('calibration.cancel',{resume:true}),()=>quitEngine?runtimeClient.call('shutdown'):null]){
        try{await cleanup();}catch(error){console.error(error);}
      }
    }).finally(async()=>{
      runtimeClient.close();tray?.destroy();
      if(quitEngine&&process.platform==='win32'){
        try{const {stopWindowsTray}=await import('./background-tray.mjs');await stopWindowsTray(root,dataDir);}
        catch(error){console.warn('Rayloom tray:',error.message);}
      }
      if(pendingUpdate){
        const {file,target}=pendingUpdate;
        try{
          const {setTimeout:delay}=await import('node:timers/promises');
          const descriptor=path.join(dataDir,'runtime.json'),deadline=Date.now()+15000;
          while(fs.existsSync(descriptor)&&Date.now()<deadline)await delay(100);
          if(fs.existsSync(descriptor))throw Error(nativeText('error.finishBeforeUpdate'));
          const child=require('node:child_process').spawn(file,[],{detached:true,stdio:'ignore',windowsHide:true,
            env:{...process.env,RAYLOOM_UPDATE_TARGET:JSON.stringify(target),ELECTRON_RUN_AS_NODE:undefined}});
          await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
          child.unref();
        }catch(error){dialog.showErrorBox(nativeText('error.updateTitle'),localizeError(error,nativeText));}
      }
      app.exit(0);
    });
  }
});
