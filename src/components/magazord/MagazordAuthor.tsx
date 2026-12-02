import { useRef, useState } from 'react';
import type { User } from '../../types';
import type { AuthorBibliographyInput } from '../../../shared/magazordAuthorBibliography';
import { historicalAuthorTarget } from '../../../shared/magazordAuthorBibliography';
import { BIBLIOGRAPHIC_FIELDS, type BibliographicValues } from '../../../shared/magazordBibliographicFields';
import { requestMagazordAuthor, type AuthorOperation } from '../../services/magazordCharacteristics';

/** One bibliographic operation; the existing Author service/journal remains the only write path. */
export default function MagazordAuthor({registrationId,user,parentCode,childCode,initialBibliography}:{
  registrationId:string;user:User;parentCode:string;childCode:string;initialBibliography?:AuthorBibliographyInput;
}) {
  const seed=initialBibliography || {title:'',isbn:'',author:''};
  const [bibliography,setBibliography]=useState<AuthorBibliographyInput>({
    ...seed,condition:seed.condition || 'novo',bibliographic_values:seed.bibliographic_values || {
      ...(seed.author?{'5':seed.author}:{}),...(seed.isbn?{'11':seed.isbn}:{})},
  });
  const [busy,setBusy]=useState(false),[result,setResult]=useState<AuthorOperation>(),[message,setMessage]=useState('');
  const lock=useRef(false),sent=useRef(false);
  const valuesOf=(value:{author:string;bibliographic_values?:BibliographicValues|null})=>value.bibliographic_values || {'5':value.author};
  const description=(values:BibliographicValues)=>BIBLIOGRAPHIC_FIELDS.filter(field=>values[field.id])
    .map(field=>field.name+' = '+values[field.id]).join('; ');
  function editField(id:number,value:string) {
    setBibliography(current=>{
      const values={...current.bibliographic_values};
      if(value.trim())values[id]=value;else delete values[id];
      return {...current,bibliographic_values:values,author:values['5'] || '',isbn:values['11'] || ''};
    });
  }
  async function act(action:'capture'|'prepare'|'send'|'status'){
    if(lock.current||!user.active||action==='send'&&(sent.current||result?.status!=='prepared'))return;
    if(action==='capture'||action==='send'){
      const values=action==='capture'?valuesOf(bibliography):result?.status==='prepared'?valuesOf(result):{};
      if(!window.confirm((action==='capture'?'Preservar bibliografia imutável: ':'Confirmar uma única gravação conjunta: ')
        +description(values)+' no produto '+parentCode+' / '+childCode+' da HOMOLOGAÇÃO?'))return;
      if(action==='send')sent.current=true;
    }
    lock.current=true;setBusy(true);setMessage('');
    try{
      const next=await requestMagazordAuthor(action,registrationId,user,parentCode,childCode,{
        bibliography:action==='capture'?bibliography:undefined,
        fingerprint:result?.status==='prepared'?result.fingerprint:undefined,
        expectedAuthor:action==='send'&&result?.status==='prepared'?result.author:undefined,
      });
      setResult(next);
      if(next.status==='uncertain')setMessage('Resultado incerto. Não reenvie; consulte a confirmação bibliográfica.');
    }catch(error){setMessage(error instanceof Error?error.message:'Operação indisponível. Não reenvie.');}
    finally{lock.current=false;setBusy(false);}
  }
  if(historicalAuthorTarget(parentCode,childCode))return <p role="status" className="text-sm">
    Produto histórico: novas tentativas bibliográficas estão permanentemente bloqueadas.</p>;
  return <section className="space-y-2 rounded border border-sky-300 p-3" aria-label="Características bibliográficas">
    <h4 className="text-sm font-semibold">Características bibliográficas (homologação)</h4>
    <p className="text-xs">Uma única gravação conjunta no Pai {parentCode}, com confirmação por GET no Pai e no Filho.</p>
    {(result===undefined||result.status==='bibliography_missing')&&<div className="space-y-2 rounded border p-2">
      <p className="text-xs">Revise os valores antes de preservá-los. Campos ausentes serão omitidos. A preservação ainda não grava na Magazord.</p>
      <label className="block text-sm">Título exato do produto
        <input value={bibliography.title} disabled={busy} className="block w-full rounded border p-2"
          onChange={event=>setBibliography(current=>({...current,title:event.target.value}))}/></label>
      <label className="block text-sm">Condição do cadastro
        <select value={bibliography.condition || 'novo'} disabled={busy} className="block rounded border p-2"
          onChange={event=>setBibliography(current=>{
            const values={...current.bibliographic_values};
            if(event.target.value==='usado')delete values['12'];
            return {...current,condition:event.target.value as 'novo'|'usado',bibliographic_values:values};
          })}><option value="novo">NOVO</option><option value="usado">USADO</option></select></label>
      {BIBLIOGRAPHIC_FIELDS.map(field=><label key={field.id} className="block text-sm">{field.name}
        <input value={bibliography.bibliographic_values?.[field.id] || ''} maxLength={250}
          disabled={busy||field.id===12&&bibliography.condition==='usado'} className="block w-full rounded border p-2"
          onChange={event=>editField(field.id,event.target.value)}/></label>)}
      {bibliography.condition==='usado'&&<p className="text-xs">USADO conserva o ISBN bibliográfico e omite EAN13. Nenhum EAN comercial será criado na derivação.</p>}
      <button type="button" disabled={busy||!user.active} onClick={()=>void act('capture')} className="rounded border px-3 py-2 text-sm">
        Preservar bibliografia revisada</button>
    </div>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!user.active||busy} onClick={()=>void act('prepare')} className="rounded border px-3 py-2 text-sm">
        {busy?'Verificando...':'Validar características bibliográficas'}</button>
      <button type="button" disabled={!user.active||busy||result?.status!=='prepared'||sent.current}
        onClick={()=>void act('send')} className="rounded border border-blue-700 px-3 py-2 text-sm">
        Gravar características uma única vez — HOMOLOGAÇÃO</button>
      <button type="button" disabled={!user.active||busy} onClick={()=>void act('status')} className="rounded border px-3 py-2 text-sm">
        Consultar confirmação bibliográfica</button>
    </div>
    {message&&<p role="status" className="text-sm">{message}</p>}
    {result&&'author' in result&&<div className="rounded border p-2 text-sm">
      <p>Valores preservados para {parentCode} / {childCode}:</p>
      <ul>{BIBLIOGRAPHIC_FIELDS.filter(field=>valuesOf(result)[field.id]).map(field=>
        <li key={field.id}>{field.name} (ID {field.id}): {valuesOf(result)[field.id]}</li>)}</ul>
      {result.status==='prepared'&&<p>Validação concluída. Nenhum PUT enviado nesta preparação.</p>}
    </div>}
    {(result?.status==='confirmed'||result?.status==='uncertain')&&<div role="status" className="space-y-2 text-sm">
      <p>{{put_rejected:'PUT recusado. Não reenvie.',accepted_pending_get:'PUT aceito; confirmação completa por GET pendente.',
        accepted_value_confirmed:'PUT aceito e todos os valores confirmados imediatamente no Pai e no Filho.',
        indeterminate:'Resultado indeterminado. Não reenvie.',value_found_unproven:'Valores observados posteriormente; gravação não comprovada por esta leitura.'}[result.outcome]}</p>
      <p>PUT: HTTP {result.put?.http ?? 'sem resposta'}; classificação {result.put?.kind ?? 'sem evidência'}.
        IDs atualizados: {result.put?.updatedIds.join(', ') || 'não confirmados'}.</p>
      {result.put?.reason==='timeout'&&<p>Timeout. Preserve a tentativa; não reenvie.</p>}
      {!result.journalRecorded&&<p>Diagnóstico não persistido. O bloqueio permanece; não reenvie.</p>}
      {(['parent','child'] as const).map(side=><div key={side} className="rounded border p-2 text-xs">
        <p>GET {side==='parent'?'Pai':'Filho'}: HTTP {result.diagnostic[side].http ?? 'sem resposta'}.</p>
        {result.diagnostic[side].fields?.map(field=><p key={field.id}>
          {BIBLIOGRAPHIC_FIELDS.find(definition=>definition.id===field.id)?.name}: {field.valueMatches?'valor e tipo confirmados':field.found?'valor ou tipo divergente':'não confirmado'}.</p>)}
        {!result.diagnostic[side].fields&&<p>Autor: {result.diagnostic[side].author5ValueMatches?'confirmado':'não confirmado'}.</p>}
      </div>)}
    </div>}
    {result?.status==='not_started'&&<p role="status">Nenhuma tentativa PUT registrada.</p>}
  </section>;
}
