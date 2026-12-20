import {useEffect,useRef,useState} from 'react';
import {useTranslations} from './useLocale';
import {Alert,Button,Checkbox,Group,Modal,ScrollArea,Text,TextInput,UnstyledButton} from '@mantine/core';
import {Check,Layers3,Plus,Save,Trash2} from 'lucide-react';
import {Layout} from '../studio-types';
import {clearGroupDraft,freshGroupDraft,groupDraftChanged,groupDraftConflict,restoreGroupDraft,writeGroupDraft,type GroupDraft} from './group-draft';
import './spatial.css';

export function GroupsPanel({layout,onChange,onSave,onRemove,activeGroup,onActivate,busy,draftScope='hardware'}:{layout:Layout;onChange:(layout:Layout)=>void;onSave:()=>Promise<void>;onRemove:(id:string)=>Promise<void>;activeGroup:string;onActivate:(id:string)=>void;busy:boolean;draftScope?:string}){
 const t=useTranslations();
 const [initial]=useState(()=>restoreGroupDraft(draftScope,layout,activeGroup));
 const [editing,setEditing]=useState(initial.draft.editing),[name,setName]=useState(initial.draft.name),[members,setMembers]=useState(initial.draft.members),[message,setMessage]=useState(''),[saving,setSaving]=useState(false),[conflict,setConflict]=useState(initial.conflict);
 type Destination={kind:'edit'|'activate';id:string};
 const [destination,setDestination]=useState<Destination|null>(null);
 const working=useRef(false),latest=useRef(layout),draft=useRef(initial.draft),mounted=useRef(true),scope=useRef(draftScope);latest.current=layout;
 const blocked=busy||saving;
 const changed=groupDraftChanged(draft.current);
 const publish=(next:Layout)=>{latest.current=next;onChange(next);};
 const show=(next:GroupDraft)=>{draft.current=next;setEditing(next.editing);setName(next.name);setMembers(next.members);};
 const remember=(patch:Partial<GroupDraft>)=>{const next=writeGroupDraft(scope.current,{...draft.current,...patch});show(next);return next;};
 const load=(id:string)=>{clearGroupDraft(scope.current,draft.current.revision);show(freshGroupDraft(latest.current,id));setMessage('');setConflict(false);};
 const navigate=(next:Destination)=>{clearGroupDraft(scope.current,draft.current.revision);setDestination(null);if(next.kind==='edit')load(next.id);else onActivate(next.id);};
 const requestNavigate=(next:Destination)=>{if(working.current||busy)return;if(changed)setDestination(next);else navigate(next);};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(scope.current!==draftScope){scope.current=draftScope;const restored=restoreGroupDraft(draftScope,layout,activeGroup);show(restored.draft);setConflict(restored.conflict);setDestination(null);setMessage('');}else if(!working.current){if(draft.current.revision)setConflict(groupDraftConflict(draft.current,layout));else show(freshGroupDraft(layout,draft.current.editing));}},[draftScope,layout.groups,layout.components,saving]);
 const save=async(activate=false)=>{
  if(working.current||busy)return false;
  if(conflict||groupDraftConflict(draft.current,latest.current)){setConflict(true);setMessage(t('group.chooseVersion'));return false;}
  if(!name.trim()){setMessage(t('group.nameRequired'));return false;}
  const validMembers=[...new Set(members)].filter(id=>latest.current.components.some(c=>c.id===id));
  if(!validMembers.length){setMessage(t('group.membersRequired'));return false;}
  working.current=true;setSaving(true);setMessage('');
  const id=editing==='new'?'group-'+crypto.randomUUID():editing,group={id,name:name.trim().slice(0,120),members:validMembers};
  // Keep this identity even if persistence fails: retry updates the same draft.
  const pending=remember({editing:id,name:group.name,members:validMembers,baseline:group}),pendingScope=scope.current;
  const next=latest.current;publish({...next,groups:next.groups.some(g=>g.id===id)?next.groups.map(g=>g.id===id?group:g):[...next.groups,group]});
  try{await onSave();clearGroupDraft(pendingScope,pending.revision);if(mounted.current&&scope.current===pendingScope){if(draft.current.revision===pending.revision)show({...pending,baseline:group,revision:0});setMessage(t('group.saved'));if(activate)onActivate(id);}return true;}
  catch(error){if(mounted.current&&scope.current===pendingScope)setMessage(t('group.saveError'));return false;}
  finally{working.current=false;if(mounted.current)setSaving(false);}
 };
 const remove=async()=>{
  if(working.current||busy)return;const removed=latest.current.groups.find(g=>g.id===editing);if(!removed)return;
  const pending=remember({}),pendingScope=scope.current;
  working.current=true;setSaving(true);setMessage('');
  try{await onRemove(removed.id);clearGroupDraft(pendingScope,pending.revision);if(mounted.current&&scope.current===pendingScope)load('new');}
  catch(error){if(mounted.current&&scope.current===pendingScope)setMessage(t('group.removeError'));}
  finally{working.current=false;if(mounted.current)setSaving(false);}
 };

 return <><Modal opened={destination!==null} onClose={()=>{if(!working.current)setDestination(null);}} closeOnEscape={!saving} closeOnClickOutside={!saving} closeButtonProps={{disabled:saving}} title={t('group.unsavedTitle')} centered classNames={{root:'rayloom'}}><Text size="sm" mb="lg">{t('group.unsavedBody')}</Text>{message&&<Text role="status" size="sm" mb="md">{message}</Text>}<Group justify="flex-end"><Button variant="subtle" disabled={blocked} onClick={()=>setDestination(null)}>{t('group.stay')}</Button><Button variant="default" disabled={blocked} onClick={()=>{if(destination)navigate(destination);}}>{t('group.discard')}</Button><Button disabled={blocked} onClick={()=>{const next=destination,pendingScope=scope.current;if(next)void save().then(saved=>{if(saved&&mounted.current&&scope.current===pendingScope)navigate(next);});}}>{t('group.saveAndLeave')}</Button></Group></Modal><div className="groups-workspace">
  <aside className="group-library" aria-label={t('group.library')}>
   <div className="section-heading-plain"><h2>{t('group.library')}</h2><Button size="sm" variant="subtle" disabled={blocked} aria-label={t('group.new')} onClick={()=>requestNavigate({kind:'edit',id:'new'})}><Plus size={17}/></Button></div>
   <UnstyledButton className="group-tile all-group" disabled={blocked} onClick={()=>requestNavigate({kind:'activate',id:'all'})}><Layers3 size={20}/><span><strong>{t('group.all')}</strong><small>{t('group.enabled')}</small></span>{activeGroup==='all'&&<Check size={16}/>}</UnstyledButton>
   {layout.groups.filter(g=>g.id!=='all').map(g=><UnstyledButton key={g.id} className={'group-tile '+(editing===g.id?'selected':'')} disabled={blocked} aria-pressed={editing===g.id} onClick={()=>requestNavigate({kind:'edit',id:g.id})}><Layers3 size={20}/><span><strong>{g.name}</strong><small>{t('counts.components',{count:g.members.length})}</small></span>{activeGroup===g.id&&<Check size={16}/>}</UnstyledButton>)}
   {layout.groups.filter(g=>g.id!=='all').length===0&&<p>{t('group.empty')}</p>}
  </aside>
  <section className="group-editor">
   <p className="studio-kicker">{editing==='new'?t('group.newHeading'):t('group.heading')}</p><h2>{editing==='new'?t('group.question'):name||t('group.name')}</h2>
   {conflict&&<Alert color="yellow" title={t('group.conflict')}><Text size="sm" mb="md">{t('group.conflictHelp')}</Text><Group><Button variant="default" disabled={blocked} onClick={()=>load(editing)}>{t('group.useSaved')}</Button><Button variant="light" disabled={blocked} onClick={()=>{remember({baseline:latest.current.groups.find(g=>g.id===editing)??null,members:draft.current.members.filter(id=>latest.current.components.some(c=>c.id===id))});setConflict(false);setMessage('');}}>{t('group.keepDraft')}</Button></Group></Alert>}
   <TextInput label={t('group.nameStep')} aria-label={t('group.name')} disabled={blocked} maxLength={120} placeholder={t('group.placeholder')} value={name} onChange={e=>{remember({name:e.currentTarget.value});setMessage('');}}/>
   <div className="section-heading-plain"><h3>{t('group.membersStep')}</h3><span>{t('group.selected',{count:members.length})}</span></div>
   <div className="studio-actions compact"><Button variant="subtle" size="compact-sm" disabled={blocked} onClick={()=>remember({members:layout.components.map(c=>c.id)})}>{t('group.selectAll')}</Button><Button variant="subtle" size="compact-sm" disabled={blocked} onClick={()=>remember({members:[]})}>{t('group.clear')}</Button></div>
   <ScrollArea className="group-member-scroll" type="auto" scrollbarSize={6}>
    {layout.components.map(c=><Checkbox className={'group-member-choice '+(members.includes(c.id)?'selected':'')} key={c.id} disabled={blocked} aria-label={t('group.addDevice',{name:c.name})} checked={members.includes(c.id)} onChange={event=>{const checked=event.currentTarget.checked;remember({members:checked?[...new Set([...draft.current.members,c.id])]:draft.current.members.filter(id=>id!==c.id)});}} label={<span><strong>{c.name}</strong><small>{c.points.length} LED · {c.device.name}</small></span>}/>)}
    {!layout.components.length&&<p className="spatial-list-empty">{t('group.noDevices')}</p>}
   </ScrollArea>
   {message&&<p role="status" className="group-message">{message}</p>}
   <div className="studio-actions"><Button disabled={blocked} onClick={()=>void save()} leftSection={<Save size={15}/>}>{t('group.save')}</Button>
    {editing!=='new'&&<><Button variant="light" disabled={blocked} onClick={()=>void save(true)}>{t('group.activate')}</Button><Button variant="subtle" color="red" disabled={blocked} aria-label={t('group.remove')} onClick={()=>void remove()}><Trash2 size={16}/></Button></>}
   </div>
   <p className="studio-source">{t('group.help')}</p>
  </section>
 </div></>;
}
