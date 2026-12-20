import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {Accordion,Alert,Button,Group,Paper,SegmentedControl,Select,SimpleGrid,Stack,Switch,Text} from '@mantine/core';
import {Focus,Lightbulb,RotateCcw,Undo2,ZoomIn,ZoomOut} from 'lucide-react';
import type {Point} from '../studio-types';
import {NumericInput} from './StudioControls';
import {canRotateLedRing,generateLayoutPoints,ledRingStartAngle,placePointsOnRoute,rotateLedPositions,rotateLedRing} from '../../shared/device-layouts.mjs';
import {RingStartControl} from './RingStartControl';
import {useTranslations} from './useLocale';
import './device-layout-editor.css';

type Props={points:Point[];onChange:(points:Point[])=>void;onIdentify?:(led:number)=>Promise<void>;disabled?:boolean};
type View={x:number;y:number;w:number;h:number};
type Drag={led:number;pointer:number;start:Point[];dx:number;dy:number;changed:boolean};
const copy=(points:Point[])=>points.map(point=>({...point}));
const same=(a:Point[],b:Point[])=>a.length===b.length&&a.every((point,index)=>{const other=b[index];return other&&point.led===other.led&&point.x===other.x&&point.y===other.y&&point.z===other.z;});
const coordinate=(value:number)=>Math.round(Math.max(-100000,Math.min(100000,value))*10)/10;
const errorText=(value:unknown)=>value&&typeof value==='object'&&'message' in value?String(value.message):String(value);
const fit=(points:{x:number;y:number}[]):View=>{
  points=points.filter(point=>Number.isFinite(point.x)&&Number.isFinite(point.y));
  if(!points.length)return {x:-50,y:-30,w:100,h:60};
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const point of points){x0=Math.min(x0,point.x);y0=Math.min(y0,point.y);x1=Math.max(x1,point.x);y1=Math.max(y1,point.y);}
  const padding=Math.max(10,Math.max(x1-x0,y1-y0)*.12);
  return {x:x0-padding,y:y0-padding,w:Math.max(20,x1-x0+padding*2),h:Math.max(20,y1-y0+padding*2)};
};
const valid=(points:Point[])=>points.length>0&&points.length<=4096&&new Set(points.map(point=>point.led)).size===points.length&&points.every(point=>Number.isInteger(point.led)&&point.led>=0&&point.led<=65535&&[point.x,point.y,point.z].every(value=>Number.isFinite(value)&&Math.abs(value)<=100000));

/** Controlled local draft. Persistence, port ownership and lighting stay with the caller. */
export function DeviceLayoutEditor({points,onChange,onIdentify,disabled=false}:Props){
  const t=useTranslations();
  const [kind,setKind]=useState('ring'),[radius,setRadius]=useState(50),[spacing,setSpacing]=useState(10),[columns,setColumns]=useState(()=>Math.max(1,Math.min(8,points.length))),[reverse,setReverse]=useState(false),[serpentine,setSerpentine]=useState(true);
  const [startAngle,setStartAngle]=useState(()=>Math.round(ledRingStartAngle(points))%360);
  const [turnAngle,setTurnAngle]=useState(90);
  const [route,setRoute]=useState<{x:number;y:number}[]>([]),[closedRoute,setClosedRoute]=useState(false),[guide,setGuide]=useState({x:0,y:0});
  const [selected,setSelected]=useState<number|null>(points[0]?.led??null),[view,setView]=useState<View>(()=>fit(points)),[undo,setUndo]=useState<Point[]|null>(null),[error,setError]=useState(''),[identifying,setIdentifying]=useState(false);
  const svg=useRef<SVGSVGElement>(null),drag=useRef<Drag|null>(null),pointsRef=useRef(points),lastProp=useRef(points),emitted=useRef<Point[]|null>(null),undoRef=useRef<Point[]|null>(null),mounted=useRef(true),working=useRef(false),identifyRevision=useRef(0);
  if(lastProp.current!==points){lastProp.current=points;pointsRef.current=points;}
  const inputValid=valid(points),blocked=disabled||identifying||!inputValid;
  const blockedRef=useRef(blocked);blockedRef.current=blocked;
  const active=inputValid?points.find(point=>point.led===selected):undefined;
  const first=inputValid?points.reduce((lowest,point)=>point.led<lowest.led?point:lowest):undefined;
  const remember=(before:Point[]|null)=>{undoRef.current=before?copy(before):null;setUndo(undoRef.current);};
  const stopDrag=()=>{const current=drag.current;drag.current=null;if(current&&svg.current?.hasPointerCapture?.(current.pointer))svg.current.releasePointerCapture(current.pointer);};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;identifyRevision.current++;drag.current=null;};},[]);
  useEffect(()=>{
    if(!points.some(point=>point.led===selected))setSelected(points[0]?.led??null);
    if(emitted.current&&same(points,emitted.current))return;
    // A different preset/port replaces the controlled draft, so old undo and
    // pointer gestures must never write its coordinates back over that choice.
    emitted.current=null;stopDrag();remember(null);setView(fit(points));setStartAngle(Math.round(ledRingStartAngle(points))%360);setRoute([]);setError('');identifyRevision.current++;
  },[points]);
  useEffect(()=>{if(disabled)stopDrag();},[disabled]);
  const emit=(next:Point[],history=true,fitView=false)=>{
    if(blockedRef.current||working.current)return false;
    const before=pointsRef.current,ids=new Set(before.map(point=>point.led));
    if(!valid(next)||next.length!==before.length||next.some(point=>!ids.has(point.led))){setError(t('layout.geometry.fixedAddresses'));return false;}
    if(same(before,next))return false;
    try{onChange(copy(next));if(history)remember(before);pointsRef.current=next;emitted.current=next;setError('');if(fitView)setView(fit(next));return true;}
    catch(reason){setError(errorText(reason));return false;}
  };
  const drawing=kind==='route',clicking=kind==='points';
  const placeSelected=(position:{x:number;y:number})=>{
    if(!clicking||blockedRef.current||selected===null)return;
    const ordered=pointsRef.current.map(point=>point.led).sort((a,b)=>a-b);
    if(emit(pointsRef.current.map(point=>point.led===selected?{...point,x:coordinate(position.x),y:coordinate(position.y)}:point))){
      const next=ordered[ordered.indexOf(selected)+1];
      if(next===undefined)setKind('line');else setSelected(next);
    }
  };
  const applyShape=()=>{if(blockedRef.current)return;try{
    const next=drawing?placePointsOnRoute(pointsRef.current,route,{closed:closedRoute,reverse}):generateLayoutPoints(kind,pointsRef.current,{radius,spacing,columns,reverse,serpentine,startAngle});
    if(emit(next,true,true)&&drawing){setRoute([]);setKind('line');}
  }catch(reason){const message=errorText(reason);setError(message==='layout.route.invalid'?t(message):message);}};
  const rotateRing=()=>{
    if(blockedRef.current)return;
    try{emit(rotateLedRing(pointsRef.current,startAngle),true,true);}
    catch(reason){setError(t(errorText(reason)));}
  };
  const turnMap=()=>{
    if(blockedRef.current)return;
    try{if(emit(rotateLedPositions(pointsRef.current,turnAngle),true,true))setStartAngle(Math.round(ledRingStartAngle(pointsRef.current))%360);}
    catch(reason){setError(errorText(reason));}
  };
  const move=(axis:'x'|'y'|'z',value:number)=>{if(!Number.isFinite(value)||selected===null)return;const next=pointsRef.current.map(point=>point.led===selected?{...point,[axis]:coordinate(value)}:point);emit(next,true,axis!=='z'&&next.some(point=>point.x<view.x||point.x>view.x+view.w||point.y<view.y||point.y>view.y+view.h));};
  const restore=()=>{const previous=undoRef.current;if(!previous||blockedRef.current)return;if(emit(copy(previous),false,true))remember(null);};
  const position=(event:{clientX:number;clientY:number})=>{
    const box=svg.current?.getBoundingClientRect();if(!box||!box.width||!box.height)return null;
    const scale=Math.min(box.width/view.w,box.height/view.h),left=(box.width-view.w*scale)/2,top=(box.height-view.h*scale)/2;
    return {x:view.x+(event.clientX-box.left-left)/scale,y:view.y+(event.clientY-box.top-top)/scale};
  };
  const pointerDown=(event:ReactPointerEvent<SVGCircleElement>,point:Point)=>{
    if(event.button!==0||blockedRef.current||drawing||clicking)return;const pos=position(event);if(!pos)return;
    event.preventDefault();event.stopPropagation();setSelected(point.led);event.currentTarget.focus();
    drag.current={led:point.led,pointer:event.pointerId,start:copy(pointsRef.current),dx:pos.x-point.x,dy:pos.y-point.y,changed:false};svg.current?.setPointerCapture(event.pointerId);
  };
  const pointerMove=(event:ReactPointerEvent<SVGSVGElement>)=>{
    const current=drag.current;if(!current||current.pointer!==event.pointerId||blockedRef.current)return;const pos=position(event);if(!pos)return;
    const next=pointsRef.current.map(point=>point.led===current.led?{...point,x:coordinate(pos.x-current.dx),y:coordinate(pos.y-current.dy)}:point);
    if(emit(next,false)&&!current.changed){remember(current.start);current.changed=true;}
  };
  const finishDrag=()=>{if(drag.current?.changed&&pointsRef.current.some(point=>point.x<view.x||point.x>view.x+view.w||point.y<view.y||point.y>view.y+view.h))setView(fit(pointsRef.current));stopDrag();};
  const zoom=(factor:number)=>setView(current=>{const w=Math.max(2,Math.min(400000,current.w*factor)),h=Math.max(2,Math.min(400000,current.h*factor));return {x:current.x+(current.w-w)/2,y:current.y+(current.h-h)/2,w,h};});
  const identify=async(led=selected)=>{
    if(!onIdentify||led===null||working.current||blockedRef.current)return;
    const token=++identifyRevision.current;working.current=true;setIdentifying(true);setError('');stopDrag();
    try{await onIdentify(led);}catch(reason){if(mounted.current&&token===identifyRevision.current)setError(errorText(reason));}
    finally{working.current=false;if(mounted.current)setIdentifying(false);}
  };
  const dot=Math.max(1.2,Math.max(view.w,view.h)/100);
  const routePreview=closedRoute&&route.length>2?[...route,route[0]]:route;
  const addGuide=(point:{x:number;y:number})=>{
    if(!drawing||blockedRef.current||route.length>=64)return;
    const next={x:coordinate(point.x),y:coordinate(point.y)};
    setRoute(current=>[...current,next]);
    if(next.x<view.x||next.x>view.x+view.w||next.y<view.y||next.y>view.y+view.h)setView(fit([...pointsRef.current,...route,next]));
  };
  return <Stack className="rayloom-device-layout-editor" gap="md">
    <Text size="sm" c="dimmed">{t('layout.geometry.intro')}</Text>
    {!inputValid&&<Alert color="yellow">{points.length?t('layout.geometry.invalidInput'):t('layout.geometry.noLeds')}</Alert>}
    {error&&<Alert color="red" role="alert">{error}</Alert>}
    <Paper withBorder radius="md" p="md">
      <Stack gap="md">
        <SegmentedControl aria-label={t('layout.geometry.shape')} value={kind} onChange={value=>{if(!blockedRef.current){setKind(value);if(value==='points')setSelected(Math.min(...pointsRef.current.map(point=>point.led)));}}} disabled={blocked} fullWidth data={[{value:'ring',label:t('layout.geometry.ring')},{value:'grid',label:t('layout.geometry.grid')},{value:'line',label:t('layout.geometry.line')},{value:'route',label:t('layout.route')},{value:'points',label:t('layout.probe.clicks')}]}/>
        {clicking?<Text size="sm" role="status">{t('layout.probe.place',{index:[...points].sort((a,b)=>a.led-b.led).findIndex(point=>point.led===selected)+1,total:points.length})}</Text>:<>
        <fieldset disabled={blocked} className="rayloom-layout-fieldset">
          {drawing?<Text size="sm" c="dimmed">{t('layout.route.instructions')}</Text>:
            <SimpleGrid cols={{base:1,sm:2}}>
              {kind==='ring'?<NumericInput label={t('layout.geometry.radius')} value={radius} onChange={setRadius} min={.1} max={1000} step={.1}/>:<NumericInput label={t('layout.geometry.spacing')} value={spacing} onChange={setSpacing} min={.1} max={1000} step={.1}/>}
              {kind==='ring'&&<RingStartControl label={t('layout.geometry.firstAngle')} value={startAngle} onChange={setStartAngle}/>}
              {kind==='grid'&&<NumericInput label={t('layout.geometry.columns')} value={columns} onChange={value=>setColumns(Math.max(1,Math.min(128,points.length,Math.round(value))))} min={1} max={Math.max(1,Math.min(128,points.length))}/>}
            </SimpleGrid>}
          <Group mt="md" gap="lg">
            <Switch label={t('layout.geometry.reverse')} checked={reverse} disabled={blocked} onChange={event=>setReverse(event.currentTarget.checked)}/>
            {kind==='grid'&&<Switch label={t('layout.geometry.serpentine')} checked={serpentine} disabled={blocked} onChange={event=>setSerpentine(event.currentTarget.checked)}/>}
            {drawing&&<Switch label={t('layout.route.closed')} checked={closedRoute} disabled={blocked} onChange={event=>setClosedRoute(event.currentTarget.checked)}/>}
          </Group>
          {kind==='ring'&&<Stack gap="xs" mt="sm"><Text size="xs" c="dimmed">{t('layout.geometry.angleHelp')}</Text><Group>
            <Button size="xs" variant="default" disabled={blocked||!canRotateLedRing(points)} onClick={rotateRing}>{t('layout.geometry.rotateRing')}</Button>
            {onIdentify&&first&&<Button size="xs" variant="subtle" disabled={blocked} leftSection={<Lightbulb size={14}/>} onClick={()=>void identify(first.led)}>{t('layout.geometry.identifyFirst')}</Button>}
          </Group></Stack>}
        </fieldset>
        <Group justify="space-between">
          <Text size="xs" c="dimmed">{t('layout.geometry.replace')}</Text>
          <Button variant="light" disabled={blocked||(drawing&&route.length<(closedRoute?3:2))} onClick={applyShape}>{t('layout.geometry.apply')}</Button>
        </Group>
        </>}
      </Stack>
    </Paper>
    <Paper withBorder radius="md" className="rayloom-layout-preview"><Group justify="space-between" p="sm" gap="xs"><Text fw={600} size="sm">{t('layout.geometry.positions')}</Text><Group gap={4}><Button variant="subtle" size="compact-xs" leftSection={<Focus size={14}/>} onClick={()=>setView(fit(pointsRef.current))}>{t('layout.geometry.fit')}</Button><Button aria-label={t('layout.geometry.zoomIn')} variant="subtle" size="compact-xs" onClick={()=>zoom(.75)}><ZoomIn size={15}/></Button><Button aria-label={t('layout.geometry.zoomOut')} variant="subtle" size="compact-xs" onClick={()=>zoom(4/3)}><ZoomOut size={15}/></Button><Button aria-label={t('layout.geometry.resetView')} variant="subtle" size="compact-xs" onClick={()=>setView(fit(pointsRef.current))}><RotateCcw size={15}/></Button></Group></Group>
      <Accordion variant="separated" px="sm" pb="xs"><Accordion.Item value="turn"><Accordion.Control>{t('layout.geometry.turnMap')}</Accordion.Control><Accordion.Panel>
        <fieldset disabled={blocked||drawing||clicking} className="rayloom-layout-fieldset"><Group align="end"><NumericInput label={t('layout.geometry.turnAmount')} value={turnAngle} onChange={setTurnAngle} min={-360} max={360}/><Button variant="light" onClick={turnMap}>{t('layout.geometry.turnMap')}</Button></Group></fieldset>
      </Accordion.Panel></Accordion.Item></Accordion>
      <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" className="rayloom-layout-svg" data-drawing={drawing||clicking||undefined} aria-label={t('layout.geometry.canvas')} onClick={event=>{const p=position(event);if(p){if(clicking)placeSelected(p);else addGuide(p);}}} onPointerMove={pointerMove} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={()=>{drag.current=null;}}>
        <path d={`M ${view.x} 0 H ${view.x+view.w} M 0 ${view.y} V ${view.y+view.h}`} className="rayloom-layout-axes" vectorEffect="non-scaling-stroke"/>
        {inputValid&&points.map(point=><circle key={point.led} cx={point.x} cy={point.y} r={dot} role="button" tabIndex={blocked?-1:0} aria-label={`LED ${point.led}`} aria-pressed={selected===point.led} aria-disabled={blocked} data-selected={selected===point.led||undefined} className="rayloom-layout-led" onFocus={()=>{if(!blockedRef.current&&!clicking)setSelected(point.led);}} onClick={()=>{if(!blockedRef.current&&!clicking)setSelected(point.led);}} onPointerDown={event=>pointerDown(event,point)} onKeyDown={event=>{if(blockedRef.current)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelected(point.led);}const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},delta=directions[event.key];if(delta){event.preventDefault();setSelected(point.led);const step=event.shiftKey?10:1;emit(pointsRef.current.map(current=>current.led===point.led?{...current,x:coordinate(current.x+delta[0]*step),y:coordinate(current.y+delta[1]*step)}:current));}}}><title>LED {point.led}</title></circle>)}
        {drawing&&<g className="rayloom-layout-route" aria-hidden="true">
          <polyline points={routePreview.map(point=>`${point.x},${point.y}`).join(' ')} vectorEffect="non-scaling-stroke"/>
          {route.map((point,index)=><circle key={index} cx={point.x} cy={point.y} r={dot*1.3} vectorEffect="non-scaling-stroke"/>)}
        </g>}
        {kind==='ring'&&first&&<text x={first.x+dot*1.6} y={first.y-dot*1.6} fontSize={dot*2.7} fontWeight="bold" fill="#c9ec89" pointerEvents="none" aria-hidden="true">1</text>}
      </svg>
      {drawing?<Stack p="sm" gap="xs">
        <SimpleGrid cols={2}>
          <NumericInput label={t('layout.geometry.x')} value={guide.x} onChange={x=>setGuide(current=>({...current,x}))} min={-100000} max={100000} step={.1}/>
          <NumericInput label={t('layout.geometry.y')} value={guide.y} onChange={y=>setGuide(current=>({...current,y}))} min={-100000} max={100000} step={.1}/>
        </SimpleGrid>
        <Group gap="xs">
          <Button size="xs" variant="light" disabled={blocked||route.length>=64} onClick={()=>addGuide(guide)}>{t('layout.route.add')}</Button>
          <Button size="xs" variant="subtle" disabled={blocked||!route.length} onClick={()=>setRoute(previous=>previous.slice(0,-1))}>{t('layout.route.undo')}</Button>
          <Button size="xs" variant="subtle" disabled={blocked||!route.length} onClick={()=>setRoute([])}>{t('layout.route.clear')}</Button>
        </Group>
      </Stack>:<Text size="xs" c="dimmed" p="sm">{t('layout.geometry.keyGuide')}</Text>}
    </Paper>
    {!drawing&&<Group justify="space-between"><Select label={t('layout.geometry.selected')} aria-label={t('layout.geometry.selected')} value={selected===null?null:String(selected)} onChange={value=>{if(value!==null&&!blockedRef.current)setSelected(Number(value));}} disabled={blocked} searchable={points.length>12} data={inputValid?points.map(point=>({value:String(point.led),label:`LED ${point.led}`})):[]}/><Group gap="xs"><Button variant="default" leftSection={<Undo2 size={15}/>} disabled={blocked||!undo} onClick={restore}>{t('layout.geometry.undo')}</Button>{onIdentify&&<Button variant="light" leftSection={<Lightbulb size={15}/>} loading={identifying} disabled={blocked||!active} onClick={()=>void identify()}>{t('layout.geometry.identify')}</Button>}</Group></Group>}
    {active&&!drawing&&<fieldset disabled={blocked} className="rayloom-layout-fieldset"><SimpleGrid cols={2}><NumericInput label={t('layout.geometry.x')} value={active.x} onChange={value=>move('x',value)} min={-100000} max={100000} step={.1}/><NumericInput label={t('layout.geometry.y')} value={active.y} onChange={value=>move('y',value)} min={-100000} max={100000} step={.1}/></SimpleGrid><Accordion variant="separated" mt="md"><Accordion.Item value="depth"><Accordion.Control>{t('layout.geometry.depth')}</Accordion.Control><Accordion.Panel><NumericInput label={t('layout.geometry.z')} hint={t('layout.geometry.depthHelp')} value={active.z} onChange={value=>move('z',value)} min={-100000} max={100000} step={.1}/></Accordion.Panel></Accordion.Item></Accordion></fieldset>}
  </Stack>;
}
