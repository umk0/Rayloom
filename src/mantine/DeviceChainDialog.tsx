import {useRef,useState} from 'react';
import {ActionIcon,Alert,Button,Group,Modal,NumberInput,SimpleGrid,Stack,Text,TextInput} from '@mantine/core';
import {Plus,Trash2} from 'lucide-react';
import type {Component} from '../studio-types';
import {useTranslations} from './useLocale';

type Props={component:Component;onApply:(segments:{name:string;count:number}[])=>void;onClose:()=>void};

export function DeviceChainDialog({component,onApply,onClose}:Props){
 const t=useTranslations();
 const total=component.points.length,nextId=useRef(3);
 const [segments,setSegments]=useState(()=>[
  {id:1,name:component.name,count:Math.ceil(total/2)},
  {id:2,name:t('layout.chain.part',{number:2}),count:Math.floor(total/2)},
 ]);
 const [error,setError]=useState('');
 const assigned=segments.reduce((sum,segment)=>sum+segment.count,0);
 const valid=segments.length>=2&&assigned===total&&segments.every(segment=>Number.isInteger(segment.count)&&segment.count>0&&segment.name.trim());
 const addresses=component.points.map(point=>point.led).sort((a,b)=>a-b);
 let offset=0;
 const change=(id:number,update:{name?:string;count?:number})=>setSegments(previous=>previous.map(segment=>segment.id===id?{...segment,...update}:segment));
 const add=()=>{
  const id=nextId.current++;
  setSegments(previous=>{
   const last=previous.at(-1)!;
   const extra=assigned<total?total-assigned:last.count>1?1:0;
   return [...previous.slice(0,-1),{...last,count:last.count-(assigned===total&&extra===1?1:0)},
    {id,name:t('layout.chain.part',{number:id}),count:extra}];
  });
 };
 const apply=()=>{
  try{onApply(segments);onClose();}
  catch(reason){const message=reason instanceof Error?reason.message:'';setError(t(message==='layout.chain.missing'?message:'layout.chain.invalid'));}
 };
 return <Modal opened title={t('layout.chain.title',{name:component.name})} onClose={onClose} size="lg" classNames={{root:'rayloom'}} closeOnClickOutside={false}>
  <Stack gap="md">
   <Text size="sm" c="dimmed">{t('layout.chain.help')}</Text>
   <div className="ray-chain-preview" aria-hidden="true">{segments.map((segment,index)=><span key={segment.id} data-alternate={index%2||undefined} style={{flexGrow:segment.count}}/>)}</div>
   <Text size="sm" c={assigned===total?'dimmed':'orange'}>{t('layout.chain.assigned',{assigned,total})}</Text>
   {segments.map((segment,index)=>{
    const first=addresses[offset],last=addresses[offset+segment.count-1];
    offset+=segment.count;
    return <Stack key={segment.id} gap={4}>
     <Group wrap="nowrap" align="end">
      <SimpleGrid cols={{base:1,sm:2}} style={{flex:1,minWidth:0}}>
       <TextInput label={t('layout.chain.name',{number:index+1})} maxLength={120} value={segment.name} onChange={event=>change(segment.id,{name:event.currentTarget.value})}/>
       <NumberInput label={t('layout.chain.count')} value={segment.count||''} min={1} max={total} allowDecimal={false} onChange={count=>change(segment.id,{count:typeof count==='number'?count:0})}/>
      </SimpleGrid>
      <ActionIcon variant="subtle" color="gray" size={36} disabled={segments.length<=2} aria-label={t('layout.chain.remove',{number:index+1})} onClick={()=>setSegments(previous=>previous.filter(item=>item.id!==segment.id))}><Trash2 size={16}/></ActionIcon>
     </Group>
     {segment.count>0&&first!==undefined&&last!==undefined&&<Text size="xs" c="dimmed">{t('layout.chain.addresses',{first,last})}</Text>}
    </Stack>;
   })}
   {error&&<Alert color="red" role="alert">{error}</Alert>}
   <Group justify="space-between">
    <Button variant="light" leftSection={<Plus size={16}/>} disabled={segments.length>=Math.min(16,total)} onClick={add}>{t('layout.chain.add')}</Button>
    <Button disabled={!valid} onClick={apply}>{t('layout.chain.apply')}</Button>
   </Group>
  </Stack>
 </Modal>;
}
