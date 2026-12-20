import {useEffect,useId,useMemo,useRef,useState,type ReactNode} from 'react';
import {useTranslations} from './useLocale';
import {createPortal} from 'react-dom';
import {Button,NumberInput,SegmentedControl,TextInput,ScrollArea,Tabs,UnstyledButton} from '@mantine/core';
import {NumericInput,RayloomSelect} from './StudioControls';
import {ArrowDownLeft,Box,Focus,HelpCircle,Maximize2,Minimize2,MousePointer2,Save,Scan,Search,Square,Undo2,X,ZoomIn,ZoomOut} from 'lucide-react';
import {transform,deviceKey} from '../../shared/spatial.mjs';
import {isComponentAvailable,visibleComponents} from '../../shared/device-visibility.mjs';
import {boundsOfPoints,boundsVisible,centerOfPoints,defaultCamera,edgeIndicator,fitCamera,gridStep,keepPointInView,panCamera,pointerRotation,poseAroundCenter,projectPoint,screenBounds,screenDeltaAlongAxis,screenDeltaToWorld,zoomAt} from '../../shared/spatial-view.mjs';
import {Component,Layout} from '../studio-types';
import {Device,hex} from '../types';
import './spatial.css';

type Camera={cx:number;cy:number;cz:number;zoom:number;yaw:number;pitch:number};
type Viewport={width:number;height:number};
type World={x:number;y:number;z:number;led?:number};
type Projected={x:number;y:number;depth:number};
type Plane={x:number;y:number};
type Axis='x'|'y'|'z';
type TransformTool='move'|'rotate'|'scale';
type Drag={kind:TransformTool|'axis'|'pan'|'orbit';pointer:number;last:Plane;start:Plane;camera:Camera;component?:Component;origin?:Component;center?:World;pivot?:Plane;axis?:'x'|'y';axisWorld?:Axis;rotationAxis:Axis;angle:number;changed?:boolean};
type Props={layout:Layout;selected:string;onSelect:(id:string)=>void;onChange:(c:Component)=>void;devices:Device[];inspector?:ReactNode;onSave?:()=>void;dirty?:boolean;busy?:boolean;onExpandedChange?:(expanded:boolean)=>void;feedback?:{text:string;error?:boolean}};
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
const rotationField={x:'rx',y:'ry',z:'rz'} as const;
const wrapDegrees=(value:number)=>((value+180)%360+360)%360-180;
const editableTarget=(t:EventTarget|null)=>t instanceof HTMLElement&&!!t.closest('input,textarea,select,[contenteditable=true],[role=tab],[role=combobox],[role=listbox],[role=option],[role=switch],[role=slider]');

export function SpatialCanvas({layout,selected,onSelect,onChange,devices,inspector,onSave,dirty=false,busy=false,onExpandedChange,feedback}:Props){
 const t=useTranslations();
 const readableDistance=(n:number)=>n>=1000?t('unit.m',{value:(n/1000).toLocaleString(document.documentElement.lang||undefined,{maximumFractionDigits:1})}):t('unit.mm',{value:Math.round(n)});
 const [mode,setMode]=useState<'2d'|'3d'>('2d');
 const [tool,setTool]=useState<TransformTool>('move'),[rotationAxis,setRotationAxis]=useState<Axis>('z');
 const [camera,setCamera]=useState<Camera>(()=>defaultCamera());
 const [viewport,setViewport]=useState<Viewport>({width:880,height:400});
 const [expanded,setExpanded]=useState(false),[help,setHelp]=useState(false),[panning,setPanning]=useState(false),[dragging,setDragging]=useState(false);
 const [announcement,setAnnouncement]=useState(''),[placeholderHeight,setPlaceholderHeight]=useState(480),[search,setSearch]=useState('');
 const rootRef=useRef<HTMLDivElement>(null),surfaceRef=useRef<HTMLDivElement>(null),svgRef=useRef<SVGSVGElement>(null);
 const actionRef=useRef({onSave,dirty,busy,help});actionRef.current={onSave,dirty,busy,help};
 const drag=useRef<Drag|null>(null),spaceHeld=useRef(false),hasFitted=useRef(false),lastComponentIds=useRef(''),cameraRef=useRef(camera),viewportRef=useRef(viewport);
 const lastEdit=useRef<Component|null>(null),gridId=useId().replace(/:/g,'');
 cameraRef.current=camera;viewportRef.current=viewport;
 const visible=useMemo(()=>visibleComponents(layout,devices) as Component[],[layout,devices]);
 const points=useMemo(()=>visible.map(c=>({c,points:c.points.map(p=>transform(p,c.pose) as World)})),[visible]);
 const pointsRef=useRef(points);pointsRef.current=points;
 const selectedRef=useRef(selected);selectedRef.current=selected;
 const allPoints=useMemo(()=>points.flatMap(v=>v.points),[points]);
 const worldBounds=useMemo(()=>boundsOfPoints(allPoints),[allPoints]);
 const selectedComponent=layout.components.find(c=>c.id===selected);
 const turnAxis=mode==='2d'?'z':rotationAxis;
 const changePose=(changes:Partial<Component['pose']>)=>{
  if(busy||!selectedComponent||Object.entries(changes).every(([key,value])=>selectedComponent.pose[key as keyof Component['pose']]===value))return;
  lastEdit.current=structuredClone(selectedComponent);
  onChange({...selectedComponent,pose:poseAroundCenter(selectedComponent.pose,changes,centerOfPoints(selectedComponent.points))});
 };
 const resizeComponent=(percent:number|string)=>{
  if(typeof percent==='number'&&Number.isFinite(percent)&&percent>=1&&percent<=10000)changePose({scale:percent/100});
 };
 const filteredComponents=layout.components.filter(c=>(c.name+' '+c.device.name).toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()));
 const colorDevices=new Map(devices.map(d=>[deviceKey(d),d]));
 const fit=(id?:string)=>{
  const target=id?pointsRef.current.find(v=>v.c.id===id)?.points??[]:pointsRef.current.flatMap(v=>v.points);
  if(!target.length)return;
  setCamera(fitCamera(target,cameraRef.current,viewportRef.current));
  setAnnouncement(id?t('space.focused'):t('space.fitted'));
 };
 const focusSelected=()=>fit(selectedRef.current||undefined);
 const setView=(next:'2d'|'3d',yaw?:number,pitch?:number)=>{
  const orientation=defaultCamera(next);
  const nextCamera={...cameraRef.current,yaw:yaw??orientation.yaw,pitch:pitch??orientation.pitch};
  setMode(next);setCamera(fitCamera(pointsRef.current.flatMap(v=>v.points),nextCamera,viewportRef.current));
 };
 const changeZoom=(factor:number)=>setCamera(c=>zoomAt(c,c.zoom*factor,{x:viewportRef.current.width/2,y:viewportRef.current.height/2},viewportRef.current));
 const openExpanded=async()=>{try{await window.rayloom.window('fullscreen-enter');setPlaceholderHeight(rootRef.current?.getBoundingClientRect().height??480);setExpanded(true);onExpandedChange?.(true);}catch{setAnnouncement(t('space.fullscreenFailed'));}};
 const closeExpanded=()=>{setExpanded(false);onExpandedChange?.(false);setHelp(false);drag.current=null;setDragging(false);spaceHeld.current=false;setPanning(false);void window.rayloom.window('fullscreen-exit').catch(()=>setAnnouncement(t('space.exitFailed')));};
 const pointAt=(e:{clientX:number;clientY:number})=>{const rect=svgRef.current!.getBoundingClientRect();return {x:(e.clientX-rect.left)*viewportRef.current.width/rect.width,y:(e.clientY-rect.top)*viewportRef.current.height/rect.height};};
 useEffect(()=>{
  const surface=surfaceRef.current;if(!surface)return;
  const resize=()=>{const rect=surface.getBoundingClientRect();if(rect.width&&rect.height)setViewport(old=>Math.abs(old.width-rect.width)<1&&Math.abs(old.height-rect.height)<1?old:{width:rect.width,height:rect.height});};
  const observer=new ResizeObserver(resize);observer.observe(surface);resize();
  svgRef.current?.focus({preventScroll:true});return()=>observer.disconnect();
 },[expanded]);
 useEffect(()=>{
  const ids=visible.map(c=>c.id).join('\n');
  if(allPoints.length&&(!hasFitted.current||lastComponentIds.current!==ids)){
   hasFitted.current=true;lastComponentIds.current=ids;fit();
  }
 },[visible.map(c=>c.id).join('|'),allPoints.length]);
 useEffect(()=>{
  if(!selected)return;
  const p=pointsRef.current.find(v=>v.c.id===selected)?.points??[];
  if(p.length&&!boundsVisible(screenBounds(p,cameraRef.current,viewportRef.current),viewportRef.current,24))fit(selected);
 },[selected]);
 useEffect(()=>{
  const surface=surfaceRef.current;if(!surface)return;
  const wheel=(event:WheelEvent)=>{
   event.preventDefault();event.stopPropagation();
   if(drag.current)return;
   const v=viewportRef.current,c=cameraRef.current,rect=surface.getBoundingClientRect(),anchor={x:(event.clientX-rect.left)*v.width/rect.width,y:(event.clientY-rect.top)*v.height/rect.height};
   const units=event.deltaMode===1?16:event.deltaMode===2?v.height:1;
   const dx=event.deltaX*units,dy=event.deltaY*units;
   if(event.altKey&&mode==='3d'){setCamera({...c,yaw:c.yaw+dy*.003,pitch:clamp(c.pitch+dx*.003,-Math.PI/2,Math.PI/2)});return;}
   if(event.shiftKey){setCamera(panCamera(c,-(Math.abs(dx)>Math.abs(dy)?dx:dy),0));return;}
   if(Math.abs(dx)>Math.abs(dy)&&!event.ctrlKey){setCamera(panCamera(c,-dx,-dy));return;}
   setCamera(zoomAt(c,c.zoom*Math.exp(clamp(-dy*(event.ctrlKey?.0006:.0018),-1,1)),anchor,v));
  };
  surface.addEventListener('wheel',wheel,{passive:false});
  return()=>surface.removeEventListener('wheel',wheel);
 },[expanded,mode]);
 useEffect(()=>{
  if(!expanded)return;
  const previous=document.activeElement;
  const overlayKeys=new WeakSet<KeyboardEvent>();
  const hasNestedOverlay=()=>Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"],[role="listbox"],.mantine-ColorInput-dropdown,.mantine-Popover-dropdown,.mantine-Combobox-dropdown,.mantine-Menu-dropdown'))
   .some(node=>node!==rootRef.current&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden');
  const capture=(event:KeyboardEvent)=>{
   // Record the owner before Mantine removes a popup during this same Escape.
   // The editor must not also exit fullscreen or steal focus from that popup.
   if(hasNestedOverlay())overlayKeys.add(event);
  };
  const key=(event:KeyboardEvent)=>{
   if(overlayKeys.has(event)||event.defaultPrevented||hasNestedOverlay())return;
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){
    event.preventDefault();const action=actionRef.current;if(action.dirty&&!action.busy)action.onSave?.();return;
   }
   if(event.key==='Escape'&&!editableTarget(event.target)&&!drag.current){
    event.preventDefault();if(actionRef.current.help){setHelp(false);return;}closeExpanded();
   }
   if(event.key==='Tab'&&rootRef.current){
    const targets=Array.from(rootRef.current.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex="0"]')).filter(el=>el.tabIndex>=0&&el.getClientRects().length);
    const first=targets[0],last=targets.at(-1),current=document.activeElement;
    if(event.shiftKey&&(current===first||!rootRef.current.contains(current))){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&(current===last||!rootRef.current.contains(current))){event.preventDefault();first?.focus();}
   }
  };
  window.addEventListener('keydown',capture,true);window.addEventListener('keydown',key);
  return()=>{window.removeEventListener('keydown',capture,true);window.removeEventListener('keydown',key);if(previous instanceof HTMLElement)previous.focus({preventScroll:true});};
 },[expanded]);
 useEffect(()=>()=>{if(expanded)void window.rayloom.window('fullscreen-exit').catch(()=>{});},[expanded]);
 const begin=(e:React.PointerEvent<SVGSVGElement>,component?:Component)=>{
  if(e.button>2)return;
  e.preventDefault();e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);
  const pos=pointAt(e),orbit=mode==='3d'&&(e.altKey||e.button===2),pan=e.button===1||e.button===2||spaceHeld.current;
  const axisWorld=(e.target as Element).closest('[data-axis]')?.getAttribute('data-axis') as Axis|undefined;
  const kind=orbit?'orbit':pan||!component||busy?'pan':axisWorld?'axis':tool;
  const editable=component&&kind!=='pan'&&kind!=='orbit';
  if(editable)onSelect(component.id);
  const center=editable?centerOfPoints(component.points):undefined;
  const pivot=component&&center?projectPoint(transform(center,component.pose),cameraRef.current,viewportRef.current):undefined;
  drag.current={kind,pointer:e.pointerId,last:pos,start:pos,camera:{...cameraRef.current},axisWorld,component:editable?structuredClone(component):undefined,origin:editable?structuredClone(component):undefined,center,pivot,rotationAxis:turnAxis,angle:0};
  setDragging(true);setPanning(kind==='pan');
 };
 const move=(e:React.PointerEvent<SVGSVGElement>)=>{
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;
  const pos=pointAt(e),c=cameraRef.current,previous=d.last,dx=pos.x-previous.x,dy=pos.y-previous.y;d.last=pos;
  if(d.kind==='pan'){setCamera(panCamera(c,dx,dy));return;}
  if(d.kind==='orbit'){setCamera({...c,yaw:c.yaw+dx*.007,pitch:clamp(c.pitch+dy*.007,-Math.PI/2,Math.PI/2)});return;}
  if(!d.component||busy)return;
  if((d.kind==='rotate'||d.kind==='scale')&&d.origin&&d.center&&d.pivot){
   const distance=(point:Plane)=>Math.hypot(point.x-d.pivot!.x,point.y-d.pivot!.y);
   const startRadius=distance(d.start),originPose=d.origin.pose;
   let changes:Partial<Component['pose']>;
   if(d.kind==='rotate'){
    d.angle+=mode==='2d'&&startRadius>=12?pointerRotation(previous,pos,d.pivot):dx*.75;
    const field=rotationField[d.rotationAxis],angle=originPose[field]+d.angle;
    changes={[field]:wrapDegrees(e.shiftKey?Math.round(angle/15)*15:angle)};
   }else{
    const ratio=startRadius>=12?(distance(pos)/startRadius):Math.exp((pos.x-d.start.x)/100);
    const scale=originPose.scale*ratio;
    changes={scale:clamp(e.shiftKey?Math.round(scale*10)/10:scale,.01,100)};
   }
   if(dx||dy){d.changed=true;onChange({...d.component,pose:poseAroundCenter(originPose,changes,d.center)});}
   return;
  }
  let x=dx,y=dy;
  if(e.shiftKey&&d.kind==='move'){d.axis??=Math.abs(pos.x-d.start.x)>=Math.abs(pos.y-d.start.y)?'x':'y';if(d.axis==='x')y=0;else x=0;}else d.axis=undefined;
  const delta=d.kind==='axis'&&d.axisWorld?{x:0,y:0,z:0,[d.axisWorld]:screenDeltaAlongAxis(x,y,d.axisWorld,c)*(e.shiftKey?.1:1)}:screenDeltaToWorld(x,y,c),pose={...d.component.pose};
  if(x||y)d.changed=true;
  for(const key of ['x','y','z'] as const)pose[key]=clamp(pose[key]+delta[key],-100000,100000);
  d.component={...d.component,pose};
  const output={...pose};
  if(e.ctrlKey)for(const key of ['x','y','z'] as const)if(d.kind!=='axis'||key===d.axisWorld)output[key]=Math.round(output[key]/10)*10;
  onChange({...d.component,pose:output});
  const center=transform(d.center??{x:0,y:0,z:0},output);
  setCamera(keepPointInView(c,center,viewportRef.current,48));
 };
 const finish=(e?:React.PointerEvent<SVGSVGElement>,commit=true)=>{
  const d=drag.current;
  if(commit&&d?.origin&&d.changed)lastEdit.current=d.origin;
  const pointer=e?.pointerId??d?.pointer;if(pointer!==undefined&&svgRef.current?.hasPointerCapture(pointer))svgRef.current.releasePointerCapture(pointer);
  drag.current=null;setDragging(false);setPanning(spaceHeld.current);
 };
 const cancelDrag=()=>{const d=drag.current;if(!d)return;if(d.origin&&d.changed){const current=layout.components.find(c=>c.id===d.origin!.id);if(current)onChange({...current,pose:{...d.origin.pose}});}setCamera(d.camera);finish(undefined,false);};
 const undoMove=()=>{if(lastEdit.current){const original=lastEdit.current,current=layout.components.find(c=>c.id===original.id);lastEdit.current=null;if(!current)return;const restored={...current,pose:{...original.pose}};onChange(restored);setCamera(fitCamera(restored.points.map(p=>transform(p,restored.pose)),cameraRef.current,viewportRef.current));setAnnouncement(t('space.undoNotice'));}};
 const keyboard=(e:React.KeyboardEvent)=>{
  // Keyboard canvas commands must never affect an inspector control or a
  // nested portal (for example a LED button in the matrix editor).
  if(e.target!==svgRef.current&&!(e.target instanceof Node&&svgRef.current?.contains(e.target)))return;
  if(editableTarget(e.target)||(e.target instanceof Element&&e.target.closest('button,a')))return;
  if(e.code==='Space'){spaceHeld.current=true;setPanning(true);e.preventDefault();return;}
  if(e.key.toLowerCase()==='f'||e.key==='0'){e.preventDefault();fit();return;}
  if(e.key==='Home'){e.preventDefault();focusSelected();return;}
  if(e.key==='+'||e.key==='='){e.preventDefault();changeZoom(1.2);return;}
  if(e.key==='-'){e.preventDefault();changeZoom(1/1.2);return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undoMove();return;}
  if(e.key==='Escape'&&drag.current){e.preventDefault();e.stopPropagation();cancelDrag();return;}
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();const amount=e.shiftKey?10:e.altKey?.1:1;
   const delta=screenDeltaToWorld((e.key==='ArrowRight'?amount:e.key==='ArrowLeft'?-amount:0)*cameraRef.current.zoom,(e.key==='ArrowDown'?amount:e.key==='ArrowUp'?-amount:0)*cameraRef.current.zoom,cameraRef.current);
   if(selectedComponent&&!busy){lastEdit.current=structuredClone(selectedComponent);const next={...selectedComponent,pose:{...selectedComponent.pose,x:clamp(selectedComponent.pose.x+delta.x,-100000,100000),y:clamp(selectedComponent.pose.y+delta.y,-100000,100000),z:clamp(selectedComponent.pose.z+delta.z,-100000,100000)}};onChange(next);setCamera(keepPointInView(cameraRef.current,transform({x:0,y:0,z:0},next.pose),viewportRef.current));}
   else setCamera(panCamera(cameraRef.current,(e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0),(e.key==='ArrowUp'?40:e.key==='ArrowDown'?-40:0)));
  }
 };
 const projected=points.map(({c,points})=>({c,points,screen:points.map(p=>projectPoint(p,camera,viewport) as Projected),bounds:screenBounds(points,camera,viewport,10)}));
 const selectedBounds=projected.find(item=>item.c.id===selected)?.bounds;
 const selectedPivot=selectedComponent&&selectedBounds?projectPoint(transform(centerOfPoints(selectedComponent.points),selectedComponent.pose),camera,viewport):null;
 const toolPosition=selectedPivot&&selectedBounds&&tool!=='move'?{
  x:clamp(tool==='scale'?selectedBounds.right+8:selectedPivot.x,14,viewport.width-14),
  y:clamp(tool==='scale'?selectedBounds.bottom+8:Math.min(selectedBounds.top-12,selectedPivot.y-28),14,viewport.height-14)
 }:null;
 const outside=projected.filter(v=>v.points.length&&!boundsVisible(v.bounds,viewport,16));
 const step=gridStep(camera.zoom),gridPixels=step*camera.zoom,origin=projectPoint({x:0,y:0,z:0},camera,viewport);
 const axisOrigin={x:38,y:viewport.height-34},axisBase=projectPoint({x:0,y:0,z:0},{...camera,cx:0,cy:0,cz:0,zoom:1},{width:0,height:0});
 const gridLines=useMemo(()=>{
  if(mode==='2d')return [];
  const extent=Math.max(viewport.width,viewport.height)/camera.zoom,range=step*Math.ceil(extent/step);
  const cx=Math.round(camera.cx/step)*step,cy=Math.round(camera.cy/step)*step,result:{a:World;b:World}[]=[];
  for(let i=-12;i<=12;i++){result.push({a:{x:cx+i*step,y:cy-range,z:0},b:{x:cx+i*step,y:cy+range,z:0}});result.push({a:{x:cx-range,y:cy+i*step,z:0},b:{x:cx+range,y:cy+i*step,z:0}});}
  return result;
 },[mode,camera,step,viewport]);
 const editor=<div ref={rootRef} className={'spatial-editor '+(expanded?'is-expanded ':'')+(dragging?'is-dragging':'')} role={expanded?'dialog':undefined} aria-modal={expanded?true:undefined} aria-label={expanded?t('space.editor'):undefined} onKeyDown={keyboard} onKeyUp={e=>{if(e.code==='Space'){spaceHeld.current=false;setPanning(false);}}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)){spaceHeld.current=false;setPanning(false);}}}>
  <div className="spatial-topbar"><div className="spatial-title"><Box size={17}/><div><strong>{expanded?t('space.editor'):t('space.layout')}</strong><small>{mode==='2d'?t('space.2dHelp'):t('space.3dHelp')}</small></div></div>
   <Tabs className="spatial-mode-tabs" value={mode} onChange={value=>{if(value==='2d'||value==='3d')setView(value);}} variant="pills"><Tabs.List aria-label={t('space.mode')}><Tabs.Tab value="2d" leftSection={<Square size={14}/>}>2D</Tabs.Tab><Tabs.Tab value="3d" leftSection={<Box size={14}/>}>3D</Tabs.Tab></Tabs.List></Tabs>
   <UnstyledButton className="spatial-expand" aria-label={expanded?t('space.exit'):t('space.enter')} onClick={expanded?closeExpanded:openExpanded}>{expanded?<Minimize2 size={15}/>:<Maximize2 size={15}/>}<span>{expanded?t('space.done'):t('space.fullscreen')}</span></UnstyledButton>
  </div>
  <div className="spatial-editor-body">
   {expanded&&<aside className="spatial-component-browser" aria-label={t('space.componentBrowser')}>
    <div className="spatial-inspector-heading"><Box size={16}/><strong>{t('space.components')}</strong><span>{layout.components.length}</span></div>
    <div className="spatial-component-search"><TextInput leftSection={<Search size={15}/>} aria-label={t('space.search')} value={search} onChange={event=>setSearch(event.currentTarget.value)} placeholder={t('space.searchPlaceholder')}/></div>
    <ScrollArea type="auto" scrollbarSize={6} className="spatial-component-list">{filteredComponents.map(c=>{const available=isComponentAvailable(c,colorDevices.get(c.deviceKey));return <UnstyledButton type="button" key={c.id} className={c.id===selected?'selected':''} aria-pressed={c.id===selected} onClick={()=>onSelect(c.id)}><span>{c.name}</span><small>{!available?t('space.offline'):!c.enabled?t('space.disabled'):c.points.length+' LED'}{!available||!c.enabled?t('space.unpluggedHint'):''}</small><Box size={14}/></UnstyledButton>;})}{!filteredComponents.length&&<p className="spatial-list-empty">{layout.components.length?t('space.noResults'):t('space.noDevices')}</p>}</ScrollArea>
    <p className="spatial-list-hint">{t('space.componentHelp')}</p>
   </aside>}
   <div className="spatial-stage-column">
   <div className="spatial-tools"><div><UnstyledButton onClick={()=>fit()} title={t('space.fitTitle')}><Scan size={15}/><span>{t('space.fit')}</span></UnstyledButton><UnstyledButton disabled={!selectedComponent} onClick={focusSelected} title={t('space.findTitle')}><Focus size={15}/><span>{t('space.find')}</span></UnstyledButton><UnstyledButton aria-label={t('space.undo')} onClick={undoMove} disabled={!lastEdit.current} title={t('space.undoTitle')}><Undo2 size={15}/></UnstyledButton></div><div>{mode==='3d'&&<RayloomSelect ariaLabel={t('space.angle')} value="" placeholder={t('space.anglePlaceholder')} onChange={value=>{if(value==='top')setView('3d',0,0);if(value==='front')setView('3d',0,Math.PI/2);if(value==='side')setView('3d',Math.PI/2,Math.PI/2);if(value==='volume')setView('3d');}} options={[{value:'volume',label:t('space.volume')},{value:'top',label:t('space.top')},{value:'front',label:t('space.front')},{value:'side',label:t('space.side')}]}/>}<UnstyledButton aria-label={t('space.zoomOut')} onClick={()=>changeZoom(1/1.2)}><ZoomOut size={15}/></UnstyledButton><UnstyledButton aria-label={t('space.resetZoom')} className="spatial-zoom" onClick={()=>fit()}>{Math.round(camera.zoom*100)}%</UnstyledButton><UnstyledButton aria-label={t('space.zoomIn')} onClick={()=>changeZoom(1.2)}><ZoomIn size={15}/></UnstyledButton><UnstyledButton aria-label={t('space.controls')} aria-expanded={help} onClick={()=>setHelp(!help)}><HelpCircle size={16}/></UnstyledButton></div></div>
   <div className="spatial-size-control">
    <SegmentedControl size="xs" aria-label={t('space.transformTool')} value={tool} onChange={value=>setTool(value as TransformTool)} disabled={busy} data={[
     {value:'move',label:t('space.toolMove')},{value:'rotate',label:t('space.toolRotate')},{value:'scale',label:t('space.toolScale')},
    ]}/>
    {tool==='rotate'&&mode==='3d'&&<SegmentedControl size="xs" aria-label={t('space.rotationAxis')} value={rotationAxis} onChange={value=>setRotationAxis(value as Axis)} disabled={busy} data={['X','Y','Z'].map(axis=>({value:axis.toLowerCase(),label:axis}))}/>}
    {selectedComponent?.points.length?<>
     {tool==='rotate'&&<fieldset disabled={busy} className="spatial-rotation-field"><NumericInput label={t('space.rotationAngle',{axis:turnAxis.toUpperCase()})} value={Math.round(selectedComponent.pose[rotationField[turnAxis]])} min={-360} max={360} onChange={value=>changePose({[rotationField[turnAxis]]:value})}/></fieldset>}
     <NumberInput size="xs" label={t('space.componentScale')} value={Math.round(selectedComponent.pose.scale*1000)/10} suffix="%" min={1} max={10000} step={10} disabled={busy} onChange={resizeComponent}/>
    </>:null}
   </div>
   <div className={'spatial-surface '+(panning?'is-panning':'')} ref={surfaceRef}>
    <svg ref={svgRef} className="spatial-canvas" viewBox={'0 0 '+viewport.width+' '+viewport.height} tabIndex={0} role="application" aria-label={mode==='2d'?t('space.2dCanvas'):t('space.3dCanvas')} aria-describedby={gridId+'-instructions'} onContextMenu={e=>e.preventDefault()} onPointerDown={e=>{const id=(e.target as Element).closest('[data-component]')?.getAttribute('data-component');begin(e,id?layout.components.find(c=>c.id===id):undefined);}} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancelDrag} onDoubleClick={e=>{const id=(e.target as Element).closest('[data-component]')?.getAttribute('data-component');if(id){onSelect(id);fit(id);}}}>
     <defs><pattern id={gridId} x={origin.x%gridPixels} y={origin.y%gridPixels} width={gridPixels} height={gridPixels} patternUnits="userSpaceOnUse"><path d={'M '+gridPixels+' 0 H 0 V '+gridPixels} fill="none" stroke="#30322d" strokeWidth=".65"/><circle r="1.2" fill="#494b42"/></pattern></defs>
     <rect width={viewport.width} height={viewport.height} fill={mode==='2d'?'url(#'+gridId+')':'#151713'}/>
     {gridLines.map((line,i)=>{const a=projectPoint(line.a,camera,viewport),b=projectPoint(line.b,camera,viewport);return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#3d4035" strokeWidth=".7" opacity=".5"/>;})}
     {projected.sort((a,b)=>(a.screen[0]?.depth??0)-(b.screen[0]?.depth??0)).map(({c,points,screen,bounds})=>{
      if(!bounds||!boundsVisible(bounds,viewport,0))return null;
      const active=c.id===selected,d=colorDevices.get(c.deviceKey),left=bounds.left,top=bounds.top,w=Math.max(32,bounds.right-left),h=Math.max(28,bounds.bottom-top);
      return <g key={c.id} data-component={c.id} className={'spatial-component '+(active?'selected':'')}  aria-label={c.name}><rect x={left} y={top} width={w} height={h} rx={7} fill={active?'#c9ec8912':'#20231de6'} stroke={active?'#c9ec89':'#5e6255'} strokeWidth={active?1.5:1} strokeDasharray={active?'':'4 5'}/>
       <text x={left+1} y={Math.max(15,top-9)} fill={active?'#e9eedf':'#a9ad9f'} fontSize={14}>{c.name.length>40?c.name.slice(0,38)+'…':c.name}{!d?t('space.disconnected'):''}{!c.enabled?t('space.switchedOff'):''}</text>
       {screen.map((p,i)=><circle key={points[i].led??i} cx={p.x} cy={p.y} r={clamp(camera.zoom*3,1.8,4.3)} fill={d&&points[i].led!==undefined&&d.colors[points[i].led!]!==undefined?hex(d.colors[points[i].led!]):active?'#c9ec89':'#747a69'}/>)}
      </g>;
     })}
     {mode==='3d'&&tool==='move'&&selectedComponent&&selectedPivot&&(()=>{const center=transform(centerOfPoints(selectedComponent.points),selectedComponent.pose),screen=selectedPivot;if(screen.x<0||screen.y<0||screen.x>viewport.width||screen.y>viewport.height)return null;return <g className="spatial-transform-handles">{([{axis:'x',color:'#ec9ca7'},{axis:'y',color:'#c8e09a'},{axis:'z',color:'#93bff3'}] as const).map(({axis,color})=>{const end=projectPoint({...center,[axis]:center[axis]+64/camera.zoom},camera,viewport);if(Math.hypot(end.x-screen.x,end.y-screen.y)<10)return null;return <g key={axis} data-component={selectedComponent.id} data-axis={axis} className="spatial-axis-handle"><title>{t('space.axis',{axis:axis.toUpperCase()})}</title><line x1={screen.x} y1={screen.y} x2={end.x} y2={end.y} stroke="transparent" strokeWidth="18"/><line x1={screen.x} y1={screen.y} x2={end.x} y2={end.y} stroke={color} strokeWidth="2.5"/><circle cx={end.x} cy={end.y} r="6" fill={color} stroke="#15232b" strokeWidth="2"/><text x={end.x+8} y={end.y-7} fill={color} fontSize="12" fontWeight="600">{axis.toUpperCase()}</text></g>;})}<circle cx={screen.x} cy={screen.y} r="4" fill="#e4eedb" pointerEvents="none"/></g>;})()}
     {selectedComponent&&selectedPivot&&toolPosition&&boundsVisible(selectedBounds,viewport)&&<g className="spatial-transform-handles">
      <line x1={selectedPivot.x} y1={selectedPivot.y} x2={toolPosition.x} y2={toolPosition.y} stroke="#c9ec89" strokeDasharray="3 4" opacity=".65" pointerEvents="none"/>
      <g data-component={selectedComponent.id} data-transform-handle={tool} transform={`translate(${toolPosition.x} ${toolPosition.y})`} className={'spatial-object-handle is-'+tool}>
       <title>{t(tool==='rotate'?(mode==='3d'?'space.rotate3dHelp':'space.rotate2dHelp'):'space.scaleDragHelp')}</title>
       <circle r="13" fill="#242a20" stroke="#c9ec89" strokeWidth="1.5"/>
       <path d={tool==='rotate'?'M 5 -4 A 6 6 0 1 1 -5 -4 M -5 -7 V -3 H -1':'M -6 6 L 6 -6 M 0 -6 H 6 V 0 M 0 6 H -6 V 0'} fill="none" stroke="#c9ec89" strokeWidth="1.5" pointerEvents="none"/>
      </g>
     </g>}
     {!allPoints.length&&<g fill="#94adbb" textAnchor="middle"><text x={viewport.width/2} y={viewport.height/2-5} fontSize="15">{t('space.noneEnabled')}</text><text x={viewport.width/2} y={viewport.height/2+20} fontSize="12">{t('space.enableOnDevices')}</text></g>}
     {mode==='3d'&&[{label:'X',p:{x:32,y:0,z:0},color:'#eba1a9'},{label:'Y',p:{x:0,y:32,z:0},color:'#b6d990'},{label:'Z',p:{x:0,y:0,z:32},color:'#8fbcf3'}].map(a=>{const p=projectPoint(a.p,{...camera,cx:0,cy:0,cz:0,zoom:1},{width:0,height:0});return <g key={a.label} pointerEvents="none"><line x1={axisOrigin.x} y1={axisOrigin.y} x2={axisOrigin.x+p.x-axisBase.x} y2={axisOrigin.y+p.y-axisBase.y} stroke={a.color}/><text x={axisOrigin.x+p.x+4} y={axisOrigin.y+p.y-3} fill={a.color} fontSize="10">{a.label}</text></g>;})}
    </svg>
    {outside.length>0&&<div className="spatial-offscreen-banner"><span>{t('space.outside',{count:outside.length})}</span><UnstyledButton onClick={()=>fit()}>{t('space.fit')}</UnstyledButton></div>}
    {outside.slice(0,8).map(({c,points})=>{const bounds=boundsOfPoints(points);if(!bounds)return null;const p=edgeIndicator({x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2,z:(bounds.minZ+bounds.maxZ)/2},camera,viewport);return <UnstyledButton key={c.id} className="spatial-edge-indicator" style={{left:p.x,top:p.y}} onClick={()=>{onSelect(c.id);fit(c.id);}} aria-label={t('space.findName',{name:c.name})} title={t('space.offscreenName',{name:c.name})}><ArrowDownLeft size={15} style={{transform:'rotate('+(p.angle+135)+'deg)'}}/></UnstyledButton>;})}
    {help&&<ScrollArea type="auto" scrollbarSize={6} className="spatial-help"><UnstyledButton className="spatial-help-close" aria-label={t('space.closeHelp')} onClick={()=>setHelp(false)}><X size={14}/></UnstyledButton><strong>{t('space.controls')}</strong><dl><dt>{t('space.wheel')}</dt><dd>{t('space.zoomAtCursor')}</dd><dt>{t('space.ctrlWheel')}</dt><dd>{t('space.preciseZoom')}</dd><dt>{t('space.pan')}</dt><dd>{t('space.moveCamera')}</dd><dt>{t('space.panSpace')}</dt><dd>{t('space.moveCamera')}</dd><dt>{t('space.shiftWheel')}</dt><dd>{t('space.panHorizontal')}</dd>{mode==='3d'&&<><dt>{t('space.altDrag')}</dt><dd>{t('space.orbit')}</dd><dt>{t('space.rightButton')}</dt><dd>{t('space.orbit')}</dd><dt>{t('space.altWheel')}</dt><dd>{t('space.turn')}</dd></>}<dt>{t('space.shiftDrag')}</dt><dd>{t('space.straight')}</dd><dt>{t('space.ctrlDrag')}</dt><dd>{t('space.snap')}</dd><dt>{t('space.arrows')}</dt><dd>{t('space.nudge')}</dd><dt>F / Home</dt><dd>{t('space.fitKeys')}</dd><dt>Ctrl + Z</dt><dd>{t('space.undo')}</dd></dl></ScrollArea>}
   </div>
   <div className="spatial-status" id={gridId+'-instructions'}><span><MousePointer2 size={12}/>{t(tool==='move'?'space.dragHelp':tool==='scale'?'space.scaleDragHelp':mode==='3d'?'space.rotate3dHelp':'space.rotate2dHelp')}{mode==='3d'?t('space.orbitHelp'):''}</span><span>{t('space.offscreenHelp')}</span></div>
   {help&&worldBounds&&<div className="spatial-world-size"><span>{t('space.bounds',{size:[readableDistance(worldBounds.maxX-worldBounds.minX),readableDistance(worldBounds.maxY-worldBounds.minY),...(mode==='3d'?[readableDistance(worldBounds.maxZ-worldBounds.minZ)]:[])].join(' × ')})}</span><span>{t('counts.components',{count:visible.length})} · {allPoints.length} LED</span></div>}
  </div>
  {expanded&&<aside className="spatial-expanded-inspector" aria-label={t('space.inspector')}>
   <div className="spatial-inspector-heading"><strong>{selectedComponent?t('space.inspectorHeading'):t('space.select')}</strong><span>{selectedComponent?selectedComponent.points.length+' LED':t('space.count',{count:layout.components.length})}</span></div>
   <div className="spatial-compact-selector"><RayloomSelect label={t('space.component')} value={selected} onChange={onSelect} options={layout.components.map(c=>({value:c.id,label:c.name,description:!isComponentAvailable(c,colorDevices.get(c.deviceKey))?t('space.offline'):!c.enabled?t('space.disabled'):c.points.length+' LED'}))}/></div>
   <ScrollArea type="auto" scrollbarSize={6} className="spatial-inspector-scroll">
    {selectedComponent&&inspector?inspector:<div className="spatial-select-hint"><Box size={28}/><strong>{t('space.selectTitle')}</strong><p>{t('space.selectHelp')}</p></div>}
   </ScrollArea>
   <div className="spatial-expanded-footer">
    {feedback?.text&&<p className={'spatial-feedback '+(feedback.error?'is-error':'')} role={feedback.error?'alert':'status'}>{feedback.text}</p>}
    <div className="spatial-save-state" role="status"><span className={dirty?'is-dirty':''}>{busy?t('space.working'):dirty?t('space.unsaved'):t('space.saved')}</span><kbd>Ctrl + S</kbd></div>
    <Button onClick={onSave} disabled={busy||!dirty||!onSave}><Save size={15}/>{t('space.save')}</Button>
    <small>{t('space.saveHelp')}</small>
   </div>
  </aside>}
  </div><span className="spatial-announcement" aria-live="polite">{announcement}</span>
 </div>;
 return expanded?<><div className="spatial-placeholder" style={{height:placeholderHeight}}><Maximize2 size={22}/><strong>{t('space.editorOpen')}</strong><UnstyledButton onClick={closeExpanded}>{t('space.back')}</UnstyledButton></div>{createPortal(<div className="rayloom rayloom-spatial-portal">{editor}</div>,document.body)}</>:editor;
}
