import {Group} from '@mantine/core';
import {NumericInput} from './StudioControls';

export function RingStartControl({label,value,onChange}:{label:string;value:number;onChange:(angle:number)=>void}){
 const radians=value*Math.PI/180,x=24+15*Math.sin(radians),y=24-15*Math.cos(radians);
 return <Group gap="xs" align="end" wrap="nowrap">
  <NumericInput label={label} value={value} min={0} max={360} step={1} onChange={onChange}/>
  <svg aria-hidden="true" viewBox="0 0 48 48" width={48} height={48} style={{flexShrink:0,cursor:'crosshair'}}
    onClick={event=>{
     if(event.currentTarget.closest('fieldset:disabled'))return;
     const bounds=event.currentTarget.getBoundingClientRect();
     const dx=event.clientX-bounds.left-bounds.width/2,dy=event.clientY-bounds.top-bounds.height/2;
     if(Math.hypot(dx,dy)<3)return;
     onChange(Math.round((Math.atan2(dx,-dy)*180/Math.PI+360)%360)%360);
    }}>
   <circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" opacity=".4"/>
   <path d="M24 5v4m19 15h-4M24 43v-4M5 24h4" stroke="currentColor" opacity=".6"/>
   <circle cx={x} cy={y} r="7" fill="var(--mantine-color-ray-4, #c9ec89)"/>
   <text x={x} y={y+3} textAnchor="middle" fill="#141914" fontSize="9" fontWeight="bold">1</text>
  </svg>
 </Group>;
}
