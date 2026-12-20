import {useEffect,useState} from 'react';
import {useTranslations} from './useLocale';
import {Button} from '@mantine/core';
import './spatial.css';
import {Component,Point} from '../studio-types';
import {Device} from '../types';
import {BoundedNumber,RayloomSelect,RayloomSwitch} from './StudioControls';
import {generatePoints} from '../../shared/spatial.mjs';
import {compatibleTemplates,remapTemplatePoints,nativeLayoutTemplate} from '../../shared/device-layouts.mjs';

export function MatrixEditor({component,device,onChange,onSplit,templates,run,onIdentify}:{component:Component;device?:Device;onChange:(c:Component)=>void;onSplit:(c:Component)=>void;templates:any[];onIdentify:(led?:number,color?:number)=>Promise<void>;run:(fn:()=>Promise<any>,message?:string)=>Promise<void>}){
 const t=useTranslations();
 const [kind,setKind]=useState('ring'),[count,setCount]=useState(component.points.length),[start,setStart]=useState(component.points[0]?.led??0),[columns,setColumns]=useState(8),[spacing,setSpacing]=useState(19),[radius,setRadius]=useState(60),[reverse,setReverse]=useState(false),[serpentine,setSerpentine]=useState(true),[led,setLed]=useState(component.points[0]?.led??0);
 const zone=device?.zones?.find(z=>z.index===component.zone),p=component.points.find(p=>p.led===led),first=zone?.startIndex??0,last=zone?first+zone.ledCount-1:65535;
 const availableTemplates:any[]=component.points.length?compatibleTemplates(templates,component):[],nativeTemplate=nativeLayoutTemplate(zone,component);
 useEffect(()=>{if(!component.points.some(p=>p.led===led))setLed(component.points[0]?.led??0);},[component.points,led]);
 const check=(points:Point[])=>{if(points.some(p=>p.led<first||p.led>last))throw Error(t('matrix.outside',{first,last}));};
 const generated=()=>generatePoints(kind,count,{columns,spacing,radius,start,reverse,serpentine});
 const apply=(points:Point[],source='rayloom:custom')=>{check(points);if(points.length!==component.points.length||points.some(p=>!component.points.some(q=>q.led===p.led)))throw Error(t('matrix.partial'));onChange({...component,points,source});};
 const xs=component.points.map(p=>p.x),ys=component.points.map(p=>p.y),x0=Math.min(0,...xs)-10,y0=Math.min(0,...ys)-10,w=Math.max(50,Math.max(...xs)-x0+10),h=Math.max(50,Math.max(...ys)-y0+10);
 return <div className="matrix-editor"><p>{t('matrix.intro')}</p><span className="port-range">{t('matrix.range',{first,last,count:component.points.length})}</span>
 <svg viewBox={[x0,y0,w,h].join(' ')} aria-label={t('matrix.label')} className="matrix-preview">{component.points.map(point=><circle key={point.led} cx={point.x} cy={point.y} r={Math.max(2,w/90)} fill={led===point.led?'#c9ec89':'#777b71'} tabIndex={0} role="button" aria-label={t('matrix.chooseLed',{number:point.led})} aria-pressed={led===point.led} onClick={()=>setLed(point.led)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setLed(point.led);}}}><title>LED {point.led}</title></circle>)}</svg>
 <RayloomSelect label={t('matrix.shape')} value={kind} onChange={setKind} options={[{value:'ring',label:t('matrix.ring')},{value:'grid',label:t('matrix.grid')},{value:'line',label:t('matrix.line')}]}/>
 <div className="studio-fields"><BoundedNumber label={t('matrix.first')} min={first} max={last} value={start} onChange={setStart}/><BoundedNumber label={t('matrix.total')} min={1} max={Math.max(1,Math.min(4096,last-start+1))} value={count} onChange={setCount}/>{kind==='grid'&&<BoundedNumber label={t('matrix.columns')} min={1} max={128} value={columns} onChange={setColumns}/>}<BoundedNumber label={kind==='ring'?t('matrix.radius'):t('matrix.spacing')} min={.1} max={1000} step={.1} value={kind==='ring'?radius:spacing} onChange={kind==='ring'?setRadius:setSpacing}/></div>
 <RayloomSwitch label={t('matrix.reverse')} selected={reverse} onChange={setReverse}/>{kind==='grid'&&<RayloomSwitch label={t('matrix.serpentine')} selected={serpentine} onChange={setSerpentine}/>}
 <div className="studio-actions matrix-actions"><Button size="sm" variant="light" onClick={()=>void run(async()=>apply(generated()))}>{t('matrix.apply')}</Button><Button size="sm" variant="light" onClick={()=>void run(async()=>{const points=generated();check(points);if(!points.every((p:Point)=>component.points.some(q=>q.led===p.led)))throw Error(t('matrix.mustOwn'));if(points.length===component.points.length)throw Error(t('matrix.allSelected'));onSplit({...component,id:component.id+'/part/'+Date.now(),name:t(kind==='ring'?'matrix.newFan':'matrix.newComponent'),points,source:'rayloom:custom',pose:{...component.pose,x:component.pose.x>99850?component.pose.x-150:component.pose.x+150}});},t('matrix.splitDone'))}>{t('matrix.split')}</Button></div>
 {nativeTemplate&&<Button className="studio-link" size="compact-sm" variant="subtle" onClick={()=>onChange({...component,points:nativeTemplate.points,source:zone?.matrix?.width?'OpenRGB native matrix':'OpenRGB LED order'})}>{t('matrix.restore')}</Button>}
 <RayloomSelect label={t('matrix.saved')} ariaLabel={t('matrix.template')} value="" placeholder={t('matrix.pick')} onChange={value=>{if(!/^\d+$/.test(value))return;const t=availableTemplates[Number(value)];if(t)void run(async()=>apply(remapTemplatePoints(t,component),t.name));}} options={availableTemplates.map((t,i)=>({value:String(i),label:t.name}))}/>
 <div className="matrix-calibration"><h3>{t('matrix.ledCalibration')}</h3><p>{t('matrix.ledHelp')}</p><RayloomSelect label={t('matrix.ledNumber')} value={String(led)} onChange={value=>setLed(Number(value))} options={component.points.map(p=>({value:String(p.led),label:String(p.led)}))}/>{p&&<div className="studio-fields">{(['x','y','z'] as const).map(axis=><BoundedNumber key={axis} label={'LED '+axis.toUpperCase()} min={-100000} max={100000} step={.1} value={p[axis]} onChange={value=>onChange({...component,points:component.points.map(q=>q.led===led?{...q,[axis]:value}:q)})}/>)}</div>}<Button size="sm" variant="light" disabled={!device||!zone||component.points.some(point=>point.led<0||point.led>=device.ledCount)} onClick={()=>void run(()=>onIdentify(led),t('matrix.ledTestDone'))}>{t('matrix.ledTest')}</Button></div>
 </div>;
}
