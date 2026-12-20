import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {useTranslations} from './useLocale';
import {Accordion,Button,TextInput} from '@mantine/core';
import {ArrowLeft,Layers3,Lightbulb,Palette,RotateCcw,Save} from 'lucide-react';
import {Component,Layout} from '../studio-types';
import {Device} from '../types';
import {BoundedNumber,RayloomSelect,RayloomSwitch} from './StudioControls';
import {MatrixEditor} from './MatrixEditor';
import {CalibrationWizard} from './CalibrationWizard';
import './spatial.css';

type Props={component:Component;device?:Device;layout:Layout;onCalibrationApplied:(layout:Layout,calibrationBase?:Layout)=>void;onChange:(c:Component)=>void;onGroupsChange?:(groups:Layout['groups'])=>void;onSplit:(c:Component)=>void;onBack:()=>void;onIdentify:(led?:number,color?:number)=>Promise<void>;onSaveTemplate:()=>Promise<void>;onEditLayout?:(opener:HTMLButtonElement)=>void;templates:any[];run:(fn:()=>Promise<any>,message?:string)=>Promise<void>;busy:boolean};

export function PortInspector({component,device,layout,onCalibrationApplied,onChange,onGroupsChange,onSplit,onBack,onIdentify,onSaveTemplate,onEditLayout,templates,run,busy}:Props){
 const t=useTranslations();
 const [calibrating,setCalibrating]=useState<{id:string;revision:number}|null>(null),calibrationRevision=useRef(0);
 useEffect(()=>{setCalibrating(current=>current?.id===component.id?current:null);},[component.id]);
 const sourceZone=device?.zones?.find(z=>z.index===component.zone),calibration=component.calibration??{channelOrder:'RGB',brightness:100};
 const groups=layout.groups.filter(group=>group.id!=='all');
 return <div className="port-inspector">
  {calibrating?.id===component.id&&<CalibrationWizard key={calibrating.revision} component={component} layout={layout} onClose={()=>setCalibrating(current=>current===calibrating?null:current)} onApplied={onCalibrationApplied}/>}
  <section className="port-identity" aria-label={t('port.selected')}>
   <Button className="port-back" variant="subtle" size="sm" onClick={onBack}><ArrowLeft size={14}/>{t('port.back')}</Button>
   <TextInput className="port-name-field" label={t('port.name')} value={component.name} onChange={event=>onChange({...component,name:event.currentTarget.value})} maxLength={120} placeholder={t('port.placeholder')}/>
   <p className="port-source">{component.device.name}<span>{sourceZone?.name??t('port.zone',{number:component.zone+1})} · {component.points.length} LED</span></p>
   <div className={'port-connection '+(device?'is-connected':'')}><i/>{device?t('port.connected'):t('port.disconnected')}</div>
  </section>

  <section className="port-identify-section" aria-label={t('port.detect')}>
   <Button className="identify-port-button" variant="light" disabled={busy||!device} onClick={()=>void run(()=>onIdentify(),t('port.identified'))}><Lightbulb size={16}/>{t('port.identify')}</Button>
   <p>{device?t('port.identifyHelp'):t('port.identifyOffline')}</p>
   <Button variant="light" disabled={busy||!device} onClick={()=>setCalibrating({id:component.id,revision:++calibrationRevision.current})}><Palette size={16}/>{t('port.calibrate')}</Button>
   <p>{t('port.calibrateHelp')}</p>
  </section>

  <section className="port-participation" aria-label={t('port.participation')}>
   <RayloomSwitch label={t('port.enabled')} selected={component.enabled} onChange={enabled=>onChange({...component,enabled})}/>
   <p>{component.enabled?t('port.enabledHelp'):t('port.disabledHelp')}</p>
   <BoundedNumber label={t('port.brightness')} min={0} max={100} value={calibration.brightness} hint={t('port.brightnessHelp')} onChange={brightness=>onChange({...component,calibration:{...calibration,brightness}})}/>
  </section>

  {onEditLayout&&<section className="port-position" aria-label={t('port.layout')}><h3>{t('port.layout')}</h3><p>{t('port.layoutHelp')}</p><Button variant="light" disabled={busy||!component.points.length} onClick={event=>onEditLayout(event.currentTarget)}><Layers3 size={15}/>{t('port.layoutOpen')}</Button></section>}

  <section className="port-position" aria-label={t('port.positionLabel')}>
   <div className="section-heading-plain"><h3>{t('port.position')}</h3><Button size="sm" variant="subtle" onClick={()=>onChange({...component,pose:{...component.pose,x:0,y:0,z:0}})}>{t('port.centre')}</Button></div>
   <div className="studio-fields">{(['x','y'] as const).map(key=><BoundedNumber key={key} label={t('port.axisPosition',{axis:key.toUpperCase()})} min={-100000} max={100000} step={.1} value={component.pose[key]} hint={t('port.mm')} onChange={value=>onChange({...component,pose:{...component.pose,[key]:value}})}/>)}</div>
   <BoundedNumber label={t('port.rotation')} min={-360} max={360} value={component.pose.rz} hint={t('port.rotationHelp')} onChange={rz=>onChange({...component,pose:{...component.pose,rz}})}/>
   <Button className="spatial-reset-pose" size="sm" variant="subtle" onClick={()=>onChange({...component,pose:{...component.pose,x:0,y:0,z:0,rx:0,ry:0,rz:0}})}><RotateCcw size={14}/>{t('port.reset')}</Button>
  </section>

  <Accordion className="port-accordion" multiple>
   <Accordion.Item value="depth" className="port-advanced"><Accordion.Control>{t('port.depth')}</Accordion.Control><Accordion.Panel>
    <p>{t('port.depthHelp')}</p>
    <BoundedNumber label={t('port.depthZ')} min={-100000} max={100000} step={.1} value={component.pose.z} hint={t('port.depthMm')} onChange={z=>onChange({...component,pose:{...component.pose,z}})}/>
    <div className="studio-fields">{(['rx','ry'] as const).map(key=><BoundedNumber key={key} label={t('port.tilt',{axis:key.slice(1).toUpperCase()})} min={-360} max={360} value={component.pose[key]} hint={t('port.degrees')} onChange={value=>onChange({...component,pose:{...component.pose,[key]:value}})}/>)}</div>
    <BoundedNumber label={t('port.scale')} min={.01} max={100} step={.01} value={component.pose.scale} hint={t('port.scaleHelp')} onChange={scale=>onChange({...component,pose:{...component.pose,scale}})}/>
   </Accordion.Panel></Accordion.Item>

   <Accordion.Item value="groups" className="port-groups"><Accordion.Control><span><Layers3 size={15}/>{t('port.groups')}</span></Accordion.Control><Accordion.Panel>
    <p>{t('port.groupsHelp')}</p>
    {groups.length?groups.map(group=><RayloomSwitch key={group.id} label={group.name} selected={group.members.includes(component.id)} disabled={!onGroupsChange} onChange={included=>onGroupsChange?.(layout.groups.map(current=>current.id===group.id?{...current,members:included?[...new Set([...current.members,component.id])]:current.members.filter(id=>id!==component.id)}:current))}/>):<p className="port-empty-hint">{t('port.groupsEmpty')}</p>}
   </Accordion.Panel></Accordion.Item>

   <Accordion.Item value="calibration" className="port-calibration"><Accordion.Control>{t('port.manual')}</Accordion.Control><Accordion.Panel>
    <p>{t('port.manualHelp')}</p>
    <RayloomSelect label={t('port.rgbOrder')} value={calibration.channelOrder} onChange={value=>onChange({...component,calibration:{...calibration,channelOrder:value as typeof calibration.channelOrder}})} options={['RGB','RBG','GRB','GBR','BRG','BGR'].map(order=>({value:order,label:order}))}/>
    <div className="calibration-colors">{[[t('calibration.red'),255,'#ff6b72'],[t('calibration.green'),65280,'#91db9a'],[t('calibration.blue'),16711680,'#82afff']].map(([name,color,css])=><Button size="sm" variant="light" key={String(name)} disabled={busy||!device} style={{'--test-color':String(css)} as CSSProperties} onClick={()=>void run(()=>onIdentify(undefined,Number(color)),t('port.testFinished'))}><i/>{name}</Button>)}</div>
    <p>{t('port.testingHelp')}</p>
   </Accordion.Panel></Accordion.Item>

   <Accordion.Item value="matrix" className="port-matrix"><Accordion.Control>{t('port.ranges')}</Accordion.Control><Accordion.Panel>
    <MatrixEditor key={component.id} component={component} device={device} onChange={onChange} onSplit={onSplit} templates={templates} run={run} onIdentify={onIdentify}/>
    <Button className="port-template-save" size="sm" variant="light" disabled={busy} onClick={()=>void run(onSaveTemplate,t('port.savedTemplate'))}><Save size={14}/>{t('port.saveTemplate')}</Button>
   </Accordion.Panel></Accordion.Item>
  </Accordion>
 </div>;
}
