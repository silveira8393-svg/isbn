import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {mediaImages} from './helpers/mediaImages.mjs';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {useLocalPhotoSession as Session} from './src/hooks/useLocalPhotoSession';
 export * from './src/services/localPhotoSession';export * from './src/services/operationalMedia';
 export * from './src/utils/draft';export * from './src/utils/imageUrls';export * from './src/utils/registrationSnapshot';
 export {default as ImagesSection} from './src/components/magazord/ImagesSection';
 export {default as Existing} from './src/components/magazord/MagazordExistingMedia';
 export {default as Media} from './src/components/magazord/MagazordMedia';
 export {default as Registration} from './src/components/magazord/MagazordRealRegistration';
 export * from './src/utils/imagePreparationReview';
 export {default as ImageReview} from './src/components/magazord/PreparedImagesReview';
 export {default as RegistrationImage} from './src/components/dashboard/RegistrationImage';
`},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',plugins:[{name:'offline',setup(b){
 b.onResolve({filter:/.*/},args=>{
 let contents;
 if(args.path.endsWith('/services/prepareOnlineImage')){contents='exports.readOnlineImage=(...args)=>deps.readImage(...args)';}
 else if(args.path==='react')contents='module.exports=deps.react';
 else if(args.path==='react/jsx-runtime')contents='exports.jsx=exports.jsxs=(type,props)=>({type,props})';
 else if(args.path==='lucide-react')contents='module.exports=new Proxy({},{get:(_,key)=>String(key)})';
 else if(/lib[\/]supabase$/.test(args.path))contents='exports.supabase=deps.supabase;exports.supabaseUrl="https://jcxdkrpmrfbrhzwbzhph.supabase.co"';
 else if(/services[\/]magazordRegistration$/.test(args.path))contents='exports.submitMagazordRegistration=(...args)=>deps.submit(...args)';
 else if(args.path.endsWith('/services/magazordMedia'))contents='exports.lookupMagazordMedia=(...args)=>deps.lookup(...args)';
 else if(args.path==='./magazordMedia'&&args.importer.endsWith('mediaQueue.ts'))contents='exports.magazordMedia=(...args)=>deps.request(...args);exports.MediaRequestError=class extends Error{}';
 else if(args.importer.endsWith('MagazordRealRegistration.tsx')&&args.path.startsWith('./Magazord'))contents='module.exports='+JSON.stringify(args.path.slice(2));
 if(contents)return{path:args.path,namespace:'fixture',pluginData:contents};
 });b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.pluginData}));
}}]});
const user={id:'11111111-1111-4111-8111-111111111111',storeId:'22222222-2222-4222-8222-222222222222',active:true,role:'developer',environment:'development'};
const registrationId='33333333-3333-4333-8333-333333333333',childCode='U1';
const external='https://m.media-amazon.com/images/I/fixture.jpg';
const draft={condition:'usado',parentCode:'U1-P',childCode,title:'Fixture',category:'Livros',magazordCategoryId:10,magazordCategoryStoreId:user.storeId,unit:'UN',ncm:'49019900',fiscalOrigin:'0 - Nacional',price:'12,00',quantity:1,authors:['Autor'],additionalImageUrls:[],mainImageUrl:external,isbn13:'',isbn10:'',ean:'',synopsis:'Sinopse'};
const hash=b=>createHash('sha256').update(b).digest('hex');
const file=(suffix='')=>new File([mediaImages.jpg,suffix],'fixture.jpg',{type:'image/jpeg'});
async function prepared(original=file()) {const bytes=await original.arrayBuffer(),h=hash(new Uint8Array(bytes));return Object.freeze({blob:original,format:'jpg',mime:'image/jpeg',originalSize:original.size,preparedSize:original.size,originalResolution:{width:2,height:2},preparedResolution:{width:2,height:2},originalHash:h,transmittedHash:h,reference:'local-photo:v1:'+h+':jpg:'+h,preserved:true,processed:false,reasons:[]});}
function nodes(node){if(!node||typeof node!=='object')return[];return Array.isArray(node)?node.flatMap(nodes):[node,...nodes(node.props?.children)];}
function text(node){if(node==null)return'';if(typeof node!=='object')return String(node);return Array.isArray(node)?node.map(text).join(''):text(node.props?.children);}
function env(storage=new Map()){
 const deps={react:{useState(){},useRef(){},useEffect(){}},request:async()=>{throw Error('unexpected request')},submit:async()=>({payload:{},parentCode:'U1-P',childCode}),lookup:async()=>({registrationId,parentCode:'U1-P',childCode}),auth:[],storageCalls:[]};
 deps.supabase={auth:{onAuthStateChange(fn){deps.auth.push(fn);return{data:{subscription:{unsubscribe(){}}}};}},storage:{from(){throw Error('No Storage permitted');}}};
 const module={exports:{}};const sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 new Function('deps','module','exports','sessionStorage',built.outputFiles[0].text)(deps,module,module.exports,sessionStorage);
 return{api:module.exports,deps,storage};
}
function mount(e,name,initial){let cursor=0,effects=[],tree,dirty=false;const slots=[],cleanups=[];const props={...initial};
 e.deps.react.useState=init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];};
 e.deps.react.useRef=init=>{const i=cursor++;return slots[i]??={current:init};};
 e.deps.react.useEffect=(fn,ds=[])=>{const i=cursor++;if(!slots[i]||ds.some((d,n)=>d!==slots[i][n])){slots[i]=ds;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}};
 function render(){let count=0;do{assert.ok(++count<15,'effects settle');cursor=0;effects=[];dirty=false;tree=e.api[name](props);effects.forEach(fn=>fn());}while(dirty);}
 render();return{props,render,value:()=>tree,all:predicate=>nodes(tree).filter(predicate),find:predicate=>nodes(tree).find(predicate),text:()=>text(tree),unmount:()=>cleanups.forEach(fn=>fn?.()),button:label=>nodes(tree).find(n=>n.type==='button'&&text(n).includes(label))};
}
function requests(e,{stages=new Map(),failAt,late}={}){const calls=[];e.deps.request=async(action,id,position,reference,actor,operation,options)=>{
 calls.push({action,position,reference,photo:options.photo});
 if(late&&action==='upload')await late;
 if(failAt===position&&action==='upload')throw Error('synthetic lost transmission');
 let stage=stages.get(position)??'not_started';if(action==='upload')stage='uploaded';if(action==='link')stage='linked';stages.set(position,stage);
 return{status:stage==='linked'?'linked':stage==='uploaded'?'uploaded':'prepared',stage,position,childCode,operationId:operation??'44444444-4444-4444-8444-'+String(position).padStart(12,'0')};
 };return{calls,stages};}
async function select(e,count=1){const photos=e.api.createLocalPhotoSession(prepared),refs=[];for(let n=0;n<count;n++)refs.push(await photos.prepare(file(String(n))));return{photos,refs};}
const mediaProps=(photos,refs)=>({registrationId,childCode,references:refs,user:{...user},photoSession:photos});

test('session prepares multiple originals serially, freezes photos, and releases object URLs',async()=>{
 const e=env();let concurrent=0,max=0;const photos=e.api.createLocalPhotoSession(async f=>{concurrent++;max=Math.max(max,concurrent);const result=await prepared(f);concurrent--;return result;});
 const a=await photos.prepare(file()),b=await photos.prepare(file('b'));assert.equal(max,1);assert.ok(photos.get(a).preview.startsWith('blob:'));assert.ok(Object.isFrozen(photos.get(a).photo));photos.release(a);assert.equal(photos.get(a).photo,undefined);assert.equal(photos.get(a).diagnostic.released,true);photos.remove(b);assert.equal(photos.get(b),undefined);photos.clear();
});
test('selection and review preserve mixed order and metadata without persisting bytes',async()=>{
 const e=env(),{photos,refs}=await select(e,2);const snapshot=e.api.captureMediaSelection({registrationId,childCode,user},[refs[1],external,refs[0]],photos);
 assert.deepEqual(snapshot.items.map(i=>i.reference),[refs[1],external,refs[0]]);const serialized=JSON.stringify(snapshot);for(const forbidden of ['blob:','"blob"','"file"','base64','access_token'])assert.equal(serialized.includes(forbidden),false);photos.clear();
});
test('ImagesSection selects, previews, confirms, sets main and removes without Storage',async()=>{
 const e=env(),photos=e.api.createLocalPhotoSession(prepared);let current={...draft,mainImageUrl:undefined,additionalImageUrls:[]};let h;
 h=mount(e,'ImagesSection',{draft:current,user,photoSession:photos,onChange:updates=>{current={...current,...updates};h.props.draft=current;}});
 await h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({target:{files:[file(),file('b')],value:'x'}});h.render();assert.equal(h.all(n=>n.type==='img').length,2);
 h.button('Confirmar fotos').props.onClick();h.render();assert.equal(current.additionalImageUrls.length,1);assert.ok(current.mainImageUrl.startsWith('local-photo:'));
 h.find(n=>n.props?.title==='Tornar capa principal').props.onClick();h.render();const chosen=current.mainImageUrl;assert.ok(chosen);h.find(n=>n.props?.title==='Remover capa principal').props.onClick();h.render();assert.equal(photos.get(chosen),undefined);assert.ok(current.mainImageUrl);h.unmount();photos.clear();
});
test('preparation failure is visible and never adds a reference',async()=>{
 const e=env(),photos=e.api.createLocalPhotoSession(async()=>{throw Error('synthetic processing failure');});const h=mount(e,'ImagesSection',{draft,user,photoSession:photos,onChange(){throw Error('no change');}});
 await h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({target:{files:[file()],value:''}});h.render();assert.match(h.text(),/synthetic processing failure/);h.unmount();
});
test('pending photo removal releases its Blob and preview',async()=>{
 const e=env(),photos=e.api.createLocalPhotoSession(prepared),h=mount(e,'ImagesSection',{draft,user,photoSession:photos,onChange(){}});
 await h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({target:{files:[file()],value:''}});h.render();const reference=Object.keys(photos.diagnostics())[0];h.button('Remover prévia').props.onClick();h.render();assert.equal(photos.get(reference),undefined);h.unmount();
});
test('one confirmation sends mixed positions sequentially and releases only after linked',async()=>{
 const e=env(),{photos,refs}=await select(e,2),r=requests(e);let complete=false;const h=mount(e,'Media',{...mediaProps(photos,[refs[0],external,refs[1]]),onCompletion:v=>complete=v});
 h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();assert.equal(complete,true);assert.deepEqual(r.calls.filter(c=>['upload','link'].includes(c.action)).map(c=>[c.action,c.position]),[['upload',0],['link',0],['upload',1],['link',1],['upload',2],['link',2]]);
 assert.ok(r.calls.find(c=>c.action==='upload').photo.blob instanceof Blob);assert.equal(r.calls.find(c=>c.action==='upload'&&c.position===1).photo,undefined);assert.equal(photos.get(refs[0]).photo,undefined);assert.match(h.text(),/released.*true/);
 for(const value of e.storage.values())assert.equal(value.includes('blob:'),false);h.unmount();photos.clear();
});
test('five selected and three linked stay partial and never signal completion',async()=>{
 const e=env(),{photos,refs}=await select(e,5),r=requests(e,{failAt:3});let complete;const h=mount(e,'Media',{...mediaProps(photos,refs),onCompletion:v=>complete=v});
 h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();assert.match(h.text(),/Mídia parcialmente concluída/);assert.equal(complete,false);assert.equal(r.stages.get(2),'linked');assert.equal(r.stages.get(4),undefined);assert.ok(photos.get(refs[3]).photo);h.unmount();photos.clear();
});
test('restored uploaded links without a Blob or another upload',async()=>{
 const e=env(),{photos,refs}=await select(e);const snapshot=e.api.captureMediaSelection({registrationId,childCode,user},refs,photos);photos.clear();const r=requests(e,{stages:new Map([[0,'uploaded']])});const h=mount(e,'Media',{...mediaProps(photos,refs),initialSnapshot:snapshot});h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();assert.equal(r.calls.some(c=>c.action==='upload'),false);assert.match(h.text(),/Todas as imagens/);h.unmount();
});
for(const stage of ['upload_started','link_started'])test('UI blocks '+stage+' and later positions',async()=>{
 const e=env(),{photos,refs}=await select(e,2),r=requests(e,{stages:new Map([[0,stage]])});const h=mount(e,'Media',mediaProps(photos,refs));h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();assert.equal(r.calls.some(c=>['upload','link'].includes(c.action)),false);assert.match(h.text(),/Resultado incerto/);h.unmount();photos.clear();
});
test('restored prepared without Blob explicitly requests the original',async()=>{
 const e=env(),{photos,refs}=await select(e),snapshot=e.api.captureMediaSelection({registrationId,childCode,user},refs,photos);photos.clear();const r=requests(e);const h=mount(e,'Media',{...mediaProps(photos,refs),initialSnapshot:snapshot});h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();assert.match(h.text(),/Selecionar novamente o original/);assert.equal(r.calls.some(c=>c.action==='upload'),false);h.unmount();
});
test('cancelled late upload cannot confirm linked or release an unconfirmed photo',async()=>{
 const e=env(),{photos,refs}=await select(e);let resolve;const late=new Promise(r=>resolve=r),r=requests(e,{late});let complete;const h=mount(e,'Media',{...mediaProps(photos,refs),onCompletion:v=>complete=v});h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,5));h.render();h.button('Cancelar processamento').props.onClick();resolve();await new Promise(r=>setTimeout(r,10));h.render();assert.equal(complete,false);assert.equal(r.calls.some(c=>c.action==='link'),false);assert.ok(photos.get(refs[0]).photo);assert.match(h.text(),/cancelamento|incerto|Cancelamento/);h.unmount();photos.clear();
});
test('context change and unmount discard late write results',async()=>{
 const e=env(),{photos,refs}=await select(e);let resolve;const r=requests(e,{late:new Promise(r=>resolve=r)}),h=mount(e,'Media',mediaProps(photos,refs));h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,5));h.props.user={...user,storeId:'99999999-9999-4999-8999-999999999999'};h.render();resolve();await new Promise(r=>setTimeout(r,10));assert.equal(r.calls.some(c=>c.action==='link'),false);h.unmount();photos.clear();
});
test('session invalidation clears bytes and blocks further queue writes',async()=>{
 const e=env(),{photos,refs}=await select(e);let resolve;const r=requests(e,{late:new Promise(r=>resolve=r)}),h=mount(e,'Media',mediaProps(photos,refs));h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,5));photos.clear();resolve();await new Promise(r=>setTimeout(r,10));h.render();assert.equal(photos.get(refs[0]),undefined);assert.equal(r.calls.some(c=>c.action==='link'),false);h.unmount();
});
test('local references remain metadata in history and are never used as image URLs',async()=>{
 const e=env(),{photos,refs}=await select(e);const snapshot=e.api.createRegistrationSnapshot({...draft,mainImageUrl:refs[0]},new Date().toISOString());assert.equal(snapshot.fields.mainImageUrl,refs[0]);assert.equal(JSON.stringify(snapshot).includes('blob:'),false);
 const historic=mount(e,'RegistrationImage',{url:refs[0],label:'Capa'});assert.equal(historic.all(n=>n.type==='img').length,0);assert.match(historic.text(),/histórico/);historic.unmount();const current=mount(e,'RegistrationImage',{url:refs[0],label:'Capa',photoSession:photos});assert.ok(current.find(n=>n.type==='img').props.src.startsWith('blob:'));current.unmount();photos.clear();
});
test('legacy Storage read support is retained while new upload helper is disabled',async()=>{
 const e=env();assert.equal(e.api.isStoredBookImage('https://jcxdkrpmrfbrhzwbzhph.supabase.co/storage/v1/object/authenticated/isbn-registration-images/'+user.storeId+'/'+user.id+'/'+'a'.repeat(64)+'.jpg'),true);
 await assert.rejects(e.api.uploadLocalBookImage({},user,{client:e.deps.supabase,projectUrl:''}),/desativado/);
 assert.equal(readFileSync('src/utils/imageUrls.ts','utf8').includes('.upload('),false);
 for(const p of ['ImagesSection','MagazordExistingMedia'])assert.equal(readFileSync('src/components/magazord/'+p+'.tsx','utf8').includes('uploadLocalBookImage'),false);
});
for(const condition of ['novo','usado'])test('no-image '+condition+' including no ISBN is blocked',()=>{
 const e=env();assert.ok(e.api.validateRegistrationDraft({...draft,condition,mainImageUrl:undefined,additionalImageUrls:[]}).errors.mainImageUrl);assert.equal(e.api.validateRegistrationDraft({...draft,condition}).errors.mainImageUrl,undefined);
});
test('real registration creation is distinct from media completion',async()=>{
 const e=env();requests(e);const {photos,refs}=await select(e);let done=0;const h=mount(e,'Registration',{draft:{...draft,mainImageUrl:refs[0]},photoSession:photos,imagesReady:true,user,onBusy(){},onStarted(){},onDone(){done++;}});
 for(const label of ['ID da Marca Magazord','ID da loja/canal Magazord'])h.find(n=>n.type==='input'&&n.props['aria-label']===label).props.onChange({target:{value:'1'}});h.render();await h.button('Consultar códigos').props.onClick();h.render();await h.button('Confirmar criação real').props.onClick();h.render();assert.equal(h.button('Continuar para outro').props.disabled,true);h.button('Continuar para outro').props.onClick();assert.equal(done,0);h.find(n=>n.type==='MagazordMedia').props.onCompletion(true);h.render();assert.equal(h.button('Continuar para outro').props.disabled,false);h.button('Continuar para outro').props.onClick();assert.equal(done,1);h.unmount();
});
test('real registration refuses an empty image selection before preview request',async()=>{
 const e=env();let calls=0;e.deps.submit=async()=>{calls++;return{payload:{}};};const h=mount(e,'Registration',{draft:{...draft,mainImageUrl:undefined},user,onBusy(){},onStarted(){},onDone(){}});for(const label of ['ID da Marca Magazord','ID da loja/canal Magazord'])h.find(n=>n.type==='input'&&n.props['aria-label']===label).props.onChange({target:{value:'1'}});h.render();await h.button('Consultar códigos').props.onClick();h.render();assert.equal(calls,0);assert.match(h.text(),/Selecione pelo menos uma imagem/);h.unmount();
});


test('real phase 5.4 preparer is used by the transient selection session (decoder mocked)',async t=>{
 const original=globalThis.createImageBitmap;let closed=0;
 globalThis.createImageBitmap=async()=>({width:2,height:2,close(){closed++;}});
 t.after(()=>{globalThis.createImageBitmap=original;});
 const e=env(),photos=e.api.createLocalPhotoSession(),reference=await photos.prepare(file());
 assert.equal(photos.get(reference).photo.originalHash,hash(mediaImages.jpg));assert.equal(photos.get(reference).photo.preparedSize,mediaImages.jpg.length);assert.equal(closed,1);photos.clear();
});
test('selection invalidation discards a late preparation without creating a preview',async()=>{
 const e=env();let resolve;const photos=e.api.createLocalPhotoSession(async f=>{await new Promise(r=>resolve=r);return prepared(f);});
 const pending=photos.prepare(file());photos.clear();resolve();await assert.rejects(pending,/cancelada/);assert.equal(Object.keys(photos.diagnostics()).length,0);
});
test('legacy frozen order wins over a changed form selection',async()=>{
 const e=env();e.storage.set('isbn-magazord-media:v1:'+user.id+':'+user.storeId+':'+registrationId,JSON.stringify([external]));const {photos,refs}=await select(e);const r=requests(e),h=mount(e,'Media',mediaProps(photos,refs));h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,10));assert.ok(r.calls.every(c=>c.reference===external));h.unmount();photos.clear();
});
test('metadata persistence failure stops writes before the first request',async()=>{
 const e=env();const {photos,refs}=await select(e),r=requests(e);e.storage.set=()=>{throw Error('synthetic storage full');};const h=mount(e,'Media',mediaProps(photos,refs));h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,10));h.render();assert.equal(r.calls.length,0);assert.ok(photos.get(refs[0]).photo);h.unmount();photos.clear();
});
test('pending previews cannot be omitted from a media confirmation',async()=>{
 const e=env(),{photos,refs}=await select(e),r=requests(e),h=mount(e,'Media',{...mediaProps(photos,refs),selectionBusy:true});assert.equal(h.button('Confirmar envio').props.disabled,true);h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,5));assert.equal(r.calls.length,0);h.unmount();photos.clear();
});
test('auth refresh of the same session preserves photos, a new session releases them',async()=>{
 const e=env(),h=mount(e,'Session',{...user}),photos=h.value();
 const token=id=>'x.'+Buffer.from(JSON.stringify({session_id:id})).toString('base64url')+'.x';
 const first={user:{id:user.id},access_token:token('first-session')};e.deps.auth[0]('INITIAL_SESSION',first);
 // Session preparation itself remains real; inject a prepared test entry through a second selection owner for event-independent cleanup checks.
 const previous=globalThis.createImageBitmap;globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}});
 try{const reference=await photos.prepare(file());e.deps.auth[0]('SIGNED_IN',first);assert.ok(photos.get(reference)?.photo);e.deps.auth[0]('SIGNED_IN',{...first,access_token:token('second-session')});assert.equal(photos.get(reference),undefined);}finally{globalThis.createImageBitmap=previous;h.unmount();}
});
test('selection above twenty is rejected instead of silently truncating',()=>{
 const e=env();const references=Array.from({length:21},(_,i)=>'https://m.media-amazon.com/images/I/image'+i+'.jpg');assert.throws(()=>e.api.captureMediaSelection({registrationId,childCode,user},references),/vinte/);assert.ok(e.api.validateRegistrationDraft({...draft,additionalImageUrls:references.slice(1)}).errors.mainImageUrl);
});


test('existing-media recovery reuses the selector and blocks confirmation with unconfirmed previews',async()=>{
 const e=env(),{photos}=await select(e),h=mount(e,'Existing',{user,references:[external],photoSession:photos,onBusy(){}});
 const inputs=h.all(n=>n.type==='input');inputs[0].props.onChange({target:{value:'U1-P'}});inputs[1].props.onChange({target:{value:childCode}});h.render();await h.button('Localizar cadastro').props.onClick();h.render();
 const selector=h.find(n=>n.type?.name==='ImagesSection');assert.ok(selector);assert.equal(selector.props.photoSession,photos);selector.props.onPendingPhotosChange(1);h.render();assert.equal(h.find(n=>n.type?.name==='MagazordMedia').props.selectionBusy,true);h.unmount();photos.clear();
});
test('a late lookup cannot install another users registration in the recovery panel',async()=>{
 const e=env();let resolve;e.deps.lookup=async()=>{await new Promise(r=>resolve=r);return{registrationId,parentCode:'U1-P',childCode};};const h=mount(e,'Existing',{user,references:[external],onBusy(){}});const inputs=h.all(n=>n.type==='input');inputs[0].props.onChange({target:{value:'U1-P'}});inputs[1].props.onChange({target:{value:childCode}});h.render();const pending=h.button('Localizar cadastro').props.onClick();h.props.user={...user,id:'77777777-7777-4777-8777-777777777777'};h.render();resolve();await pending;h.render();assert.equal(h.find(n=>n.type?.name==='MagazordMedia'),undefined);h.unmount();
});

test('privacy choice applies to a whole selection before preparation, without changing previous photos',async()=>{
 const e=env(),choices=[],photos=e.api.createLocalPhotoSession(async(f,options)=>{choices.push(options.removePersonalMetadata);return{...await prepared(f),removePersonalMetadata:options.removePersonalMetadata};});
 const h=mount(e,'ImagesSection',{draft,user,photoSession:photos,onChange(){}});
 assert.match(h.text(),/localização e outros metadados pessoais/);
 const checkbox=()=>h.find(n=>n.type==='input'&&n.props.type==='checkbox');assert.equal(checkbox().props.checked,false);
 await h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({target:{files:[file()],value:''}});h.render();
 checkbox().props.onChange({target:{checked:true}});h.render();
 await h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({target:{files:[file('b'),file('c')],value:''}});h.render();
 assert.deepEqual(choices,[false,true,true]);assert.deepEqual(Object.values(photos.diagnostics()).map(d=>d.removePersonalMetadata),[false,true,true]);h.unmount();photos.clear();
});


test('Consultar estado reads only status and shows dated journal observations for every media kind',async()=>{
 const e=env(),{photos,refs}=await select(e),r=requests(e,{stages:new Map([[0,'upload_started'],[1,'uploaded']])});
 const h=mount(e,'Media',mediaProps(photos,[refs[0],external]));
 assert.equal(r.calls.length,0);h.button('Consultar estado').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();
 assert.deepEqual(r.calls.map(c=>c.action),['status','status']);assert.match(h.text(),/último estágio observado: upload_started/);
 assert.match(h.text(),/último estágio observado: uploaded/);assert.match(h.text(),/Horário da observação:/);assert.match(h.text(),/Observação obtida nesta sessão/);
 assert.ok(photos.get(refs[0]).photo);assert.equal(h.button('Continuar envio e associação').props.disabled,false);h.unmount();photos.clear();
});

test('frontend labels stale observations after a failed upload, then refreshes without writing',async()=>{
 const e=env(),{photos,refs}=await select(e),r=requests(e,{failAt:0}),h=mount(e,'Media',mediaProps(photos,refs));
 h.button('Confirmar envio').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();
 assert.match(h.text(),/Observação desatualizada/);assert.match(h.text(),/último estágio observado: not_started/);
 r.stages.set(0,'upload_started');const before=r.calls.length;h.button('Consultar estado').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();
 assert.deepEqual(r.calls.slice(before).map(c=>c.action),['status']);assert.match(h.text(),/último estágio observado: upload_started/);
 assert.match(h.text(),/Observação obtida nesta sessão/);assert.ok(photos.get(refs[0]).photo);h.unmount();photos.clear();
});


test('failed state query leaves the dated observation stale and never continues the queue',async()=>{
 const e=env(),{photos,refs}=await select(e),r=requests(e,{stages:new Map([[0,'uploaded']])}),h=mount(e,'Media',mediaProps(photos,refs));
 h.button('Consultar estado').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();
 e.deps.request=async action=>{r.calls.push({action});throw Error('synthetic journal read failure');};const before=r.calls.length;
 h.button('Consultar estado').props.onClick();await new Promise(r=>setTimeout(r,15));h.render();
 assert.deepEqual(r.calls.slice(before).map(c=>c.action),['status']);assert.match(h.text(),/último estágio observado: uploaded/);
 assert.match(h.text(),/Observação desatualizada/);assert.match(h.text(),/synthetic journal read failure/);assert.ok(photos.get(refs[0]).photo);h.unmount();photos.clear();
});

const settle=async h=>{for(let i=0;i<8;i++){await new Promise(r=>setImmediate(r));h.render();}};
test('automatic mixed review freezes online bytes, preserves order and adds no buttons',async()=>{
 const e=env(),{photos,refs}=await select(e);let loads=0,ready=false;e.deps.readImage=async()=>{loads++;return file('online'+loads);};
 const references=[external,refs[0],external.replace('fixture','other')];const h=mount(e,'ImageReview',{references,session:photos,user,onReady:v=>{ready=v;}});await settle(h);
 assert.equal(ready,true);assert.equal(loads,2);assert.equal(h.all(n=>n.type==='button').length,0);assert.match(h.text(),/capa principal/);assert.match(h.text(),/adicional 2/);assert.doesNotMatch(h.text(),/passaram por adequações/);
 const selection=e.api.captureMediaSelection({registrationId,childCode,user},references,photos);assert.deepEqual(selection.items.map(i=>i.reference),references.map(r=>photos.resolve(r)));assert.ok(selection.items.every(i=>i.kind==='local'));
 const again=await photos.prepareReference(external,()=>assert.fail('Never fetch reviewed URL again'));assert.equal(again,selection.items[0].reference);assert.equal(loads,2);h.unmount();photos.clear();
});
test('individual transformation messages show actual procedures and before/after without confirmation',async()=>{
 const e=env(),photos=e.api.createLocalPhotoSession(async f=>({...await prepared(f),processed:true,preserved:false,procedures:['resize','compression','conversion','orientation','metadata'],originalResolution:{width:1737,height:2560},preparedResolution:{width:1357,height:2000}}));e.deps.readImage=async()=>file();
 const h=mount(e,'ImageReview',{references:[external],session:photos,user,onReady(){}});await settle(h);assert.match(h.text(),/As imagens 1 passaram/);for(const word of ['Redimensionamento','Compressão','Conversão de formato','Correção de orientação','Remoção de metadados','1737 × 2560','1357 × 2000'])assert.ok(h.text().includes(word));assert.equal(h.all(n=>n.type==='button').length,0);h.unmount();photos.clear();
});
test('failed online preparation identifies image and cannot enable confirmation',async()=>{
 const e=env(),photos=e.api.createLocalPhotoSession(prepared);let ready=false;e.deps.readImage=async()=>{throw Error('corrompida');};const h=mount(e,'ImageReview',{references:[external],session:photos,user,onReady:v=>{ready=v;}});await settle(h);assert.equal(ready,false);assert.match(h.text(),/Imagem 1:.*Remova ou substitua/);assert.equal(photos.hasBlobs(),false);h.unmount();
});
test('late source read after review cancellation cannot replace session bytes',async()=>{
 const e=env(),photos=e.api.createLocalPhotoSession(prepared);let resolve;e.deps.readImage=async()=>new Promise(r=>{resolve=r;});const h=mount(e,'ImageReview',{references:[external],session:photos,user,onReady(){}});h.unmount();resolve(file());await new Promise(r=>setImmediate(r));assert.equal(photos.hasBlobs(),false);assert.equal(photos.resolve(external),external);
});
test('removing online selection frees its prepared bytes and object URL',async()=>{const e=env(),photos=e.api.createLocalPhotoSession(prepared);const ref=await photos.prepareReference(external,async()=>file());assert.ok(photos.get(ref).preview);photos.pruneSources([]);assert.equal(photos.hasBlobs(),false);assert.equal(photos.get(ref),undefined);});

test('identical prepared online images are blocked before confirmation instead of uploaded twice',async()=>{const e=env(),photos=e.api.createLocalPhotoSession(prepared);let ready=false;e.deps.readImage=async()=>file();const h=mount(e,'ImageReview',{references:[external,external.replace('fixture','other')],session:photos,user,onReady:v=>{ready=v;}});await settle(h);assert.equal(ready,false);assert.match(h.text(),/Imagem 2:.*evitar upload duplicado/);h.unmount();photos.clear();});
