import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fixture} from './helpers/magazordCharacteristicsFixture.mjs';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './shared/magazordCommercialFlow';export * from './src/services/magazordCommercialFlow';export * from './server/magazordCommercialPreflight';export {BIBLIOGRAPHIC_FIELDS} from './shared/magazordBibliographicFields';`},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const user={id:'11111111-1111-4111-8111-111111111111',storeId:'6058abd1-96e5-465b-a1df-292e5cf76de3',active:true,role:'operator',environment:'development'};
const input={parentCode:'LVP-NEW',childCode:'LVP-NEW-F1',title:'Livro',condition:'novo',categoryId:10,categoryStoreId:user.storeId,brandId:20,channelId:1,fiscalOrigin:0,unit:'UN',ncm:'49019900',description:'Texto',ean:''};
const review=(changes={})=>{
 const id=crypto.randomUUID();return {version:1,id,identity:api.commercialIdentity(user),input:{...input},price:'49,90',quantity:1,
  bibliography:{title:'Livro',isbn:'',author:'Autor',condition:'novo',bibliographic_values:{'5':'Autor'}},seo:{kind:'text',value:'Descrição'},
  media:{version:1,scope:JSON.stringify([id,input.childCode,user.id,user.storeId,user.role,user.environment]),items:[0,1].map(i=>({id:'image-'+i,kind:'reference',reference:'https://images.invalid/'+i+'.jpg'}))},...changes};
};
const session=r=>({review:r,registrationAttempted:false,media:r.media});
function engine(r=review(),changes={}){
 const s=session(r),calls=[],saved=[],observations=[];let current=true,c;
 const ports=Object.fromEntries(api.COMMERCIAL_STEPS.map(step=>[step,async mode=>{calls.push([step,mode]);if(step==='media')c.images(2,2);return 'confirmed';}]));
 Object.assign(ports,changes);
 c=api.createCommercialCoordinator({session:s,isCurrent:()=>current,save:value=>saved.push(structuredClone(value)),ports,onProgress:p=>observations.push(p)});
 return{c,s,calls,saved,observations,ports,changeIdentity(){current=false;}};
}
test('approved serial order, frozen IDs persisted before writes, image count and aggregate completion',async()=>{
 const f=engine();const result=await f.c.execute();
 assert.deepEqual(f.calls.map(c=>c[0]),api.COMMERCIAL_STEPS);assert.equal(result.complete,true);assert.equal(result.associated,2);
 assert.equal(f.saved[0].registrationAttempted,false);assert.equal(f.saved[1].registrationAttempted,true);
 assert.equal(f.saved[0].review.id,f.s.review.id);
});
test('every partial, uncertain or intervention result stops downstream steps, with no completion',async()=>{
 for(const step of api.COMMERCIAL_STEPS)for(const status of ['failed','uncertain','intervention','waiting']){
  const f=engine();f.ports[step]=async()=>status;const r=await f.c.execute();
  assert.equal(r.steps[step],status);assert.equal(r.complete,false);
  assert.ok(!f.calls.some(([name])=>api.COMMERCIAL_STEPS.indexOf(name)>api.COMMERCIAL_STEPS.indexOf(step)));
 }
});
test('uncertain error preserves intent; resumed journals confirm without repeating the simulated write',async()=>{
 const f=engine();let writes=0;
 f.ports.registration=async()=>{if(!writes++){throw Error('lost response');}return 'confirmed';};
 assert.equal((await f.c.execute()).steps.registration,'uncertain');assert.equal(f.s.registrationAttempted,true);
 // Port represents the existing journal's read/confirmation branch on resume.
 f.ports.registration=async()=>{f.calls.push(['registration','journal-read']);return 'confirmed';};
 assert.equal((await f.c.execute()).complete,true);assert.equal(writes,1);
});

test('real characteristics handler retains confirmation across coordinator consult/resume and aggregate completion',async()=>{
 const backend=fixture(),r=review(),b=backend.metadata;
 r.id=b.registration_id;r.identity=api.commercialIdentity({...user,storeId:b.store_id});
 Object.assign(r.input,{parentCode:b.parent_code,childCode:b.child_code,title:b.title,categoryStoreId:b.store_id});
 r.bibliography={title:b.title,isbn:b.isbn,author:b.author,condition:'novo',bibliographic_values:{'5':b.author,'11':b.isbn}};
 r.media.scope=JSON.stringify([r.id,b.child_code,user.id,b.store_id,user.role,user.environment]);
 const f=engine(r);
 f.ports.characteristics=async mode=>{
  let result=(await backend.act('status')).body;
  if(result.status==='not_started'&&mode==='run')result=(await backend.act('send')).body;
  return result.status==='confirmed'?'confirmed':'uncertain';
 };
 assert.equal((await f.c.execute()).complete,true);assert.equal(backend.puts,1);
 for(const mode of ['consult','run','consult']){
  f.observations.length=0;
  const result=await f.c.execute(mode);assert.equal(result.complete,true);
  assert.ok(f.observations.every(p=>p.steps.characteristics==='confirmed'));
  assert.equal(backend.puts,1);
 }
 backend.setCurrent({parent:'match',child:'divergent'});
 const result=await f.c.execute('consult');assert.equal(result.complete,false);
 assert.equal(result.steps.characteristics,'uncertain');assert.equal(backend.puts,1);
 assert.equal(backend.events[2].outcome,'accepted_value_confirmed');
});
test('double click and another coordinator for the same book cannot execute concurrently',async()=>{
 const f=engine();let release;f.ports.preflight=()=>new Promise(resolve=>release=resolve);
 const first=f.c.execute();await f.c.execute();
 try {
  const another=structuredClone(f.s.review);another.id=crypto.randomUUID();const scope=JSON.parse(another.media.scope);scope[0]=another.id;another.media.scope=JSON.stringify(scope);
  const other=engine(another);await other.c.execute();assert.equal(other.calls.length,0);
 } finally {release('confirmed');await first;}
 assert.equal(f.saved.length,2);
});
test('session/store loss, mutation of frozen review or persistence failure prevents downstream writes',async()=>{
 for(const action of ['identity','mutation']){
  const f=engine();f.ports.registration=async()=>{if(action==='identity')f.changeIdentity();else f.s.review.quantity=2;return 'confirmed';};
  const r=await f.c.execute();assert.equal(r.complete,false);assert.equal(r.steps.registration,'intervention');assert.equal(f.calls.some(([s])=>s==='price'),false);
 }
 const s=session(review());let calls=0;
 const c=api.createCommercialCoordinator({session:s,isCurrent:()=>true,save(){throw Error('quota');},ports:Object.fromEntries(api.COMMERCIAL_STEPS.map(step=>[step,async()=>{calls++;return 'confirmed';}]))});
 assert.equal((await c.execute()).complete,false);assert.equal(calls,0);
});
test('USED retains bibliographic ISBN, omits EAN; optional absent bibliography/SEO are explicitly not applicable',async()=>{
 const r=review({input:{...input,condition:'usado',ean:'9788576767480'},bibliography:{title:'Livro',isbn:'9788576767480',author:'',condition:'usado',bibliographic_values:{'11':'9788576767480'}},seo:{kind:'absent'}});
 assert.equal(api.assertCommercialReview(r).child.ean,undefined);assert.equal((await engine(r).c.execute()).steps.seo,'not_applicable');
 const empty=review({bibliography:{title:'Livro',isbn:'',author:'',condition:'novo',bibliographic_values:{}},seo:{kind:'empty'}}),f=engine(empty);
 assert.equal((await f.c.execute()).complete,true);assert.equal(f.calls.some(([s])=>s==='characteristics'||s==='seo'),false);
 assert.throws(()=>api.assertCommercialReview(review({quantity:0})));
});
test('unconfirmed image count never completes, and consult of an unstarted review does not advance',async()=>{
 const f=engine();f.ports.media=async()=>{f.c.images(1,2);return 'confirmed';};assert.equal((await f.c.execute()).complete,false);
 const fresh=engine();fresh.ports.preflight=async()=> 'waiting';await fresh.c.execute('consult');assert.equal(fresh.s.registrationAttempted,false);assert.equal(fresh.saved.length,0);
});
test('mandatory stages cannot become not applicable through an adapter result',async()=>{
 const f=engine();f.ports.stock=async()=> 'not_applicable';const r=await f.c.execute();assert.equal(r.steps.stock,'intervention');assert.equal(r.complete,false);
});
test('persisted media cannot replace the frozen cover/order/reference or another store scope',()=>{
 for(const change of [s=>s.media.items.reverse(),s=>s.media.items[0].reference='https://other.invalid/a.jpg',s=>s.media.scope='other-store']){
  const s=session(review());s.media=structuredClone(s.media);change(s);
  assert.throws(()=>api.createCommercialCoordinator({session:s,isCurrent:()=>true,save(){},ports:{}}));
 }
});

const env={MAGAZORD_BASE_URL:'https://homologacaosilveiralab.painel.magazord.com.br/api',MAGAZORD_STORE_ID:user.storeId,MAGAZORD_API_USER:'fixture',MAGAZORD_API_PASSWORD:'fixture',
 MAGAZORD_HOMOLOGATION_PRICE_OPERATION_ID:'22222222-2222-4222-8222-222222222222',MAGAZORD_HOMOLOGATION_PRICES:JSON.stringify({[user.storeId]:{channelId:1,tableId:1}}),
 MAGAZORD_HOMOLOGATION_CHANNELS:JSON.stringify({[user.storeId]:1}),MAGAZORD_HOMOLOGATION_STOCK:JSON.stringify({[user.storeId]:1}),SUPABASE_URL:'https://database.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture',
 VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/magazord-homologacao-etapa3',VERCEL_URL:'isbn-fixture-silveira8393-svgs-projects.vercel.app',VERCEL_DEPLOYMENT_ID:'dpl_fixture',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
const page=items=>({items,page:1,limit:100,total:items.length,total_pages:items.length?1:0,has_more:false});
function preflight(flags={}){
 const paths=[],network=[],r=review(),catalog=page(api.BIBLIOGRAPHIC_FIELDS.map(f=>({codigo:f.id,nome:f.name,tipo:3,tipoDescricao:'Texto',ativo:true,categorias:[10]})));
 const read=async path=>{paths.push(path);const url=new URL(path,'https://fixture.invalid');if(url.pathname.endsWith('/tabelaPreco'))return page([{id:1,ativa:true,nome:'Padrão'}]);
  assert.equal(url.searchParams.get('categorias'),'10');assert.equal(url.searchParams.has('produtoPaiCodigo'),false);return flags.catalog?flags.catalog(catalog):catalog;};
 const fetcher=async(url,init)=>{url=new URL(url);network.push({url,init});assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
  if(flags.unavailable)return new Response(null,{status:503});
  return Response.json(url.pathname.endsWith('/magazord_seo_operational_policies')?[{environment:'homologation',store_id:user.storeId,channel_id:1,enabled:flags.policy!==false,policy_version:2}]:[]);};
 return{r,paths,network,run:()=>api.commercialPreflight(r,{...env,...flags.env},fetcher,user.storeId,read,'https://'+env.VERCEL_URL)};
}
test('preflight proves complete category compatibility, table/config/journals/policy through reads only',async()=>{
 const f=preflight();await f.run();assert.equal(f.paths.length,2);assert.ok(f.network.length>=7);
});
test('missing category proof, pagination, wrong types, duplicate characteristic or incompatible category blocks preflight',async()=>{
 for(const change of [c=>({...c,has_more:true}),c=>({...c,total:99}),c=>({...c,items:c.items.slice(1)}),c=>({...c,items:[...c.items,c.items[0]],total:c.total+1}),
  c=>({...c,items:c.items.map(x=>({...x,tipo:1}))}),c=>({...c,items:c.items.map(x=>({...x,categorias:[11]}))})]){
  await assert.rejects(preflight({catalog:change}).run());
 }
});
test('production/other branch, disabled price/deposit/policy or unavailable journals prevent start',async()=>{
 for(const flags of [{env:{VERCEL_ENV:'production'}},{env:{VERCEL_GIT_COMMIT_REF:'other'}},{env:{MAGAZORD_HOMOLOGATION_PRICE_OPERATION_ID:''}},
  {env:{MAGAZORD_HOMOLOGATION_STOCK:'{}'}},{policy:false},{unavailable:true}])await assert.rejects(preflight(flags).run());
});

const adaptersBuild=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './src/services/magazordCommercialFlow';`},bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'existing-service-ports',setup(b){
 const exports={magazordRegistration:['submitMagazordRegistration'],magazordCharacteristics:['requestMagazordAuthor'],magazordPrice:['prepareMagazordPrice','submitMagazordPrice'],magazordStock:['magazordStock'],magazordSeo:['requestMagazordSeo'],magazordMedia:['magazordMedia']};
 b.onResolve({filter:/^\.\/magazord(?:Registration|Characteristics|Price|Stock|Seo|Media)$/},args=>({path:args.path.slice(2),namespace:'rpc'}));
 b.onLoad({filter:/.*/,namespace:'rpc'},args=>({contents:exports[args.path].map(name=>`exports.${name}=(...args)=>deps.${name}(...args);`).join('\n')+(args.path==='magazordMedia'?'exports.MediaRequestError=class extends Error{};':'')}));
}}]});
function adapters(flags={}){
 const r=review(),s=session(r),writes=[],calls=[],media=new Map();let current=true,c;
 if(flags.local){const originalHash='a'.repeat(64),transmittedHash='b'.repeat(64),reference=`local-photo:v1:${originalHash}:jpg:${transmittedHash}`;
  r.media.items=[{id:'image-0',kind:'local',reference,photo:{reference,format:'jpg',mime:'image/jpeg',originalHash,transmittedHash,originalSize:1,preparedSize:1,originalResolution:{width:1,height:1},preparedResolution:{width:1,height:1}}}];}
 const state={registration:'not_started',author:'bibliography_missing',price:'not_started',stock:'not_started',seo:'not_started'};
 const op='33333333-3333-4333-8333-333333333333';
 const after=(step,result)=>{writes.push(step);if(flags.lost===step){flags.lost=undefined;throw Error('response lost');}return result;};
 const deps={
  async submitMagazordRegistration(action,id,input,actor,commercial){calls.push('registration:'+action);assert.equal(id,r.id);assert.deepEqual(input,r.input);assert.equal(commercial,s.review);assert.equal(actor.storeId,user.storeId);
   if(action==='preview')return {commercialReady:true};
   if(action==='status')return state.registration==='verified'?{status:'verified'}:{status:'state',stage:state.registration};
   state.registration='verified';return after('registration',{status:'verified'});
  },
  async requestMagazordAuthor(action){calls.push('author:'+action);
   if(flags.authorResponse)return flags.authorResponse;
   if(action==='status')return {status:state.author};
   if(action==='capture'){state.author='not_started';return {status:'captured'};}
   if(action==='prepare')return {status:'prepared',fingerprint:'a'.repeat(64)};
   state.author=flags.authorUncertain?'uncertain':'confirmed';return after('characteristics',{status:state.author});
  },
  async prepareMagazordPrice(){calls.push('price:prepare');return {parentCode:r.input.parentCode,childCode:r.input.childCode,tableId:1,operationId:op,writesEnabled:true,operationStage:state.price};},
  async submitMagazordPrice(id,price,operation,actor,reconcile){calls.push('price:'+(reconcile?'reconcile':'send'));state.price='price_verified';return reconcile?{stage:'price_verified'}:after('price',{stage:'price_verified'});},
  async magazordStock(action){calls.push('stock:'+action);if(action==='prepare')return {stage:state.stock,childCode:r.input.childCode,operationId:op};state.stock=flags.stockUncertain?'stock_started':'stock_verified';return after('stock',{stage:state.stock});},
  async requestMagazordSeo(action){calls.push('seo:'+action);if(action==='status')return {status:state.seo};if(action==='prepare')return {status:'prepared',writeEnabled:true,operationId:op,fingerprint:'a'.repeat(64)};
   if(action==='reconcile'){state.seo='confirmed';return {status:'confirmed'};}state.seo='confirmed';return after('seo',{status:'confirmed'});},
  async magazordMedia(action,id,position,reference,actor){calls.push('media:'+position+':'+action);const stage=media.get(position)||'not_started',operationId=`44444444-4444-4444-8444-${String(position).padStart(12,'0')}`;
   if(action==='upload'){assert.ok(position===0||media.get(position-1)==='linked');media.set(position,'uploaded');after('upload-'+position,{});}
   if(action==='link'){assert.equal(stage,'uploaded');media.set(position,'linked');after('link-'+position,{});}
   const next=media.get(position)||stage;return {operationId,position,childCode:r.input.childCode,stage:next,status:next==='linked'?'linked':next==='uploaded'?'uploaded':'prepared'};
  },
 };
 const module={exports:{}};new Function('deps','module','exports',adaptersBuild.outputFiles[0].text)(deps,module,module.exports);
 const ports=module.exports.commercialPorts({session:s,user,isCurrent:()=>current,save(){},images:(n,total)=>c.images(n,total)});
 c=module.exports.createCommercialCoordinator({session:s,ports,isCurrent:()=>current,save(){}});
 return {c,ports,writes,calls,state,media,session:s,changeIdentity(){current=false;}};
}
test('existing adapters execute once, real media queue preserves order/count, and consult/resume use journals without replay',async()=>{
 const f=adapters();assert.equal((await f.c.execute()).complete,true);
 assert.deepEqual(f.writes,['registration','characteristics','price','stock','upload-0','link-0','upload-1','link-1','seo']);
 const before=[...f.writes];assert.equal((await f.c.execute('consult')).complete,true);assert.deepEqual(f.writes,before);
 assert.equal((await f.c.execute()).complete,true);assert.deepEqual(f.writes,before);f.ports.dispose();
});
test('response loss at each confirmed adapter recovers through consultation with unchanged write count',async()=>{
 for(const step of ['registration','characteristics','price','stock','upload-0','link-0','seo']){
  const f=adapters({lost:step});assert.equal((await f.c.execute()).complete,false);const before=f.writes.filter(w=>w===step).length;
  await f.c.execute('consult');await f.c.execute();assert.equal(f.writes.filter(w=>w===step).length,before,step);f.ports.dispose();
 }
});
test('unproven characteristics and stock_started stay stopped on run/consult with no new writes',async()=>{
 for(const flags of [{authorUncertain:true},{stockUncertain:true}]){
  const f=adapters(flags);const initial=await f.c.execute();assert.equal(initial.complete,false);const before=[...f.writes];
  const result=await f.c.execute('consult');await f.c.execute();assert.deepEqual(f.writes,before);
  assert.equal(result.steps[flags.stockUncertain?'stock':'characteristics'],flags.stockUncertain?'intervention':'uncertain');f.ports.dispose();
 }
});

test('historical bibliographic confirmation and current divergence are distinct; no send or aggregate completion',async()=>{
 for(const currentVerification of ['divergent','inconclusive']){
  const f=adapters({authorResponse:{status:'uncertain',confirmationRecorded:true,currentVerification}});
  const result=await f.c.execute();assert.equal(result.steps.characteristics,'intervention');assert.equal(result.complete,false);
  assert.match(result.message,/original preservada/);assert.match(result.message,currentVerification==='divergent'?/divergem/:/não foi concluída/);
  const before=[...f.writes];await f.c.execute('consult');await f.c.execute();assert.deepEqual(f.writes,before);
  assert.ok(!f.calls.includes('author:send'));f.ports.dispose();
 }
});
test('missing prepared local bytes block the first creation without trying to recover through upload',async()=>{
 const f=adapters({local:true});const r=await f.c.execute();assert.equal(r.steps.preflight,'failed');assert.equal(f.writes.length,0);assert.equal(f.calls.length,0);f.ports.dispose();
});
