import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mfaToken } from './helpers/mfa.mjs';
import { mediaImages } from './helpers/mediaImages.mjs';

const built=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordMedia';"},
 bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const actor='11111111-1111-4111-8111-111111111111',store='22222222-2222-4222-8222-222222222222';
const registrationId='33333333-3333-4333-8333-333333333333';
const source='https://m.media-amazon.com/images/I/fixture.jpg';
const env={MAGAZORD_BASE_URL:'https://homologacaosilveiralab.painel.magazord.com.br/api',
 MAGAZORD_API_USER:'fixture',MAGAZORD_API_PASSWORD:'fixture',MAGAZORD_STORE_ID:store,
 SUPABASE_URL:'https://jcxdkrpmrfbrhzwbzhph.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
 SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
const request=(action,operationId,changes={})=>new Request('https://isbn.invalid/api/magazord/price?media=1',{
 method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+mfaToken(actor),'x-isbn-store-id':store},
 body:JSON.stringify({action,registrationId,reference:source,position:0,
 ...(operationId?{operationId}:{}),...changes})});
function fixture({lostUpload=false,lostLink=false,format='jpg',bytes=mediaImages[format],remoteStatus=201,remoteLinkStatus=201,
 remoteBody={status:'success',data:{id:'105'}},remoteType='application/json',persistFailure=false,
 reserveFailure=false,sourceFailure=false,timeout=false,clock,logger,hook=()=>{},initialStage,
 authActor=actor,authAal='aal2',authRole='operator',registrationStage='verified',registrationActor=actor,registrationStore=store,stallResponse=false,parentCode='LVP013',childCode='9788532530837'}={}){
 let job=null,uploads=0,links=0,queries=[],events=[],signals=[];const jobs=new Map();
 const fetcher=async(target,init)=>{
  const u=new URL(target);queries.push(u.pathname);signals.push(init.signal);await hook(u,init);
  if(u.hostname==='jcxdkrpmrfbrhzwbzhph.supabase.co'){
   if(u.pathname==='/auth/v1/user')return Response.json({id:authActor});
   if(u.pathname==='/rest/v1/profiles')return Response.json([{id:actor,active:true}]);
   if(u.pathname==='/rest/v1/store_users')return Response.json([{user_id:actor,store_id:store,role:authRole,active:true}]);
   if(u.pathname==='/rest/v1/stores')return Response.json([{id:store,active:true}]);
   if(u.pathname==='/rest/v1/magazord_registration_jobs')return Response.json(registrationStore===store?[{id:registrationId,store_id:store,
    actor_id:registrationActor,parent_code:parentCode,child_code:childCode,stage:registrationStage}]:[]);
   if(u.pathname.startsWith('/storage/v1/object/authenticated/isbn-registration-images/')){
    assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
    assert.equal(init.headers.apikey,'sb_secret_fixture');assert.equal(init.headers.Authorization,undefined);
    return new Response(bytes,{status:200,headers:{'content-type':'image/jpeg'}});
   }
   if(u.pathname==='/rest/v1/magazord_media_jobs'){
    if(init.method==='GET'){const position=u.searchParams.get('image_position');return Response.json([...jobs.values()].filter(x=>position?.startsWith('lt.')?x.image_position<Number(position.slice(3)):x.image_position===Number(position?.slice(3))));}
    if(init.method==='POST'){const next=JSON.parse(init.body);if(jobs.has(next.image_position))return Response.json({code:'conflict'},{status:409});job=next;if(initialStage)job.stage=initialStage;jobs.set(job.image_position,job);return Response.json([job]);}
    if(init.method==='PATCH'){
      const patch=JSON.parse(init.body);
      if(reserveFailure && patch.stage==='upload_started'){
        if(reserveFailure==='lost_after_commit'){job={...job,...patch};throw Error('lost reservation acknowledgement');}
        return Response.json({code:'fixture'},{status:503});
      }
      if(persistFailure && patch.stage==='uploaded'){
        if(persistFailure==='lost_after_commit'){job={...job,...patch};throw Error('lost db acknowledgement');}
        if(persistFailure==='conflict')return Response.json([]);
        if(persistFailure==='wrong_id')return Response.json([{...job,...patch,media_id:999}]);
        if(persistFailure==='timeout')throw new DOMException('sensitive exception text','TimeoutError');
        return Response.json({code:'fixture'},{status:503});
      }
      if(u.searchParams.get('stage')!=='eq.'+job.stage)return Response.json([]);
      job={...job,...patch};jobs.set(job.image_position,job);return Response.json([job]);
    }
   }
   throw Error('unexpected Supabase call '+u.pathname);
  }
  if(['m.media-amazon.com','conteudo.livrariascuritiba.com.br','books.google.com','books.google.com.br'].includes(u.hostname)){
    assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
    if(sourceFailure==='timeout')throw new DOMException('sensitive source URL','TimeoutError');
    return new Response(bytes,{status:sourceFailure==='redirect'?302:sourceFailure?403:200,headers:{'content-type':'image/'+(format==='jpg'?'jpeg':format)}});
  }
  assert.equal(u.hostname,'homologacaosilveiralab.painel.magazord.com.br');
  assert.equal(init.method,'POST','No extra Magazord product GETs');
  if(u.pathname==='/api/v2/site/midia/upload'){
    uploads++;
    const data=JSON.parse(init.body);
    assert.equal(data.tipo,6);assert.equal(data.tipoMidia,1);
    assert.deepEqual(Buffer.from(data.midiaFile,'base64'),Buffer.from(bytes));
    if(lostUpload)throw Error('transport lost');
    if(timeout)throw new DOMException('sensitive exception text','TimeoutError');
    return new Response(stallResponse?new ReadableStream({}):typeof remoteBody==='string'?remoteBody:JSON.stringify(remoteBody),{status:remoteStatus,headers:{'content-type':remoteType}});
  }
  if(u.pathname==='/api/v2/site/produto/'+parentCode+'/derivacao/'+childCode+'/midia'){
    links++;assert.deepEqual(JSON.parse(init.body),{midiaId:[105]});
    if(lostLink)throw Error('transport lost');
    return Response.json({status:'success'},{status:remoteLinkStatus});
  }
  throw Error('unexpected Magazord path '+u.pathname);
 };
 const handler=api.createMagazordMediaFunction({env,fetcher,now:clock,logger:logger||((event)=>events.push(event))});
 return {handler,uploads:()=>uploads,links:()=>links,
  setStage:stage=>{job.stage=stage;},job:()=>job,queries:()=>queries,events:()=>events,signals:()=>signals};
}


// Client -> real backend handler -> mocked Auth/journal/source/Magazord. No external requests.
const clientBuilt=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './src/services/mediaQueue';export * from './src/services/magazordMedia';`},
 bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'session-fixture',setup(builder){
 builder.onLoad({filter:/src[\\/]lib[\\/]supabase\.ts$/},()=>({contents:`export const supabase={auth:{getSession:()=>globalThis.__queueGetSession()}};`,loader:'js'}));}}]});
const client=await import('data:text/javascript;base64,'+Buffer.from(clientBuilt.outputFiles[0].text).toString('base64'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const file=()=>new Blob([mediaImages.jpg],{type:'image/jpeg'});
async function photo(original=file(),output=original){const originalHash=digest(new Uint8Array(await original.arrayBuffer())),transmittedHash=digest(new Uint8Array(await output.arrayBuffer()));
 return Object.freeze({blob:output,format:'jpg',mime:'image/jpeg',originalSize:original.size,preparedSize:output.size,
 originalResolution:Object.freeze({width:2,height:2}),preparedResolution:Object.freeze({width:2,height:2}),originalHash,transmittedHash,
 reference:`local-photo:v1:${originalHash}:jpg:${transmittedHash}`,preserved:originalHash===transmittedHash,processed:originalHash!==transmittedHash,reasons:Object.freeze([])});}
function setup(t,options={}){
 const f=fixture(options),oldFetch=globalThis.fetch,oldSession=globalThis.__queueGetSession,requests=[],progress=[],released=[],snapshots=[];
 let context={registrationId,childCode:'9788532530837',user:{id:actor,storeId:store,role:'operator',active:true,environment:'development'},sessionKey:'session-generation-1'};
 let preparations=0;
 globalThis.__queueGetSession=async()=>({data:{session:{user:{id:actor},access_token:mfaToken(actor)}},error:null});
 globalThis.fetch=async(target,init)=>{assert.equal(target,'/api/magazord/price?media=1');requests.push({init,action:init.headers['Content-Type']==='application/octet-stream'?'binary':JSON.parse(init.body).action});
 return f.handler(new Request('https://isbn.invalid'+target,init));};
 t.after(()=>{globalThis.fetch=oldFetch;globalThis.__queueGetSession=oldSession;});
 const queue=(items=[{id:'p0',kind:'local',file:file()}],changes={})=>client.createMediaQueue({context,getContext:()=>context,items,
 prepare:async(original)=>{preparations++;return photo(original);},onProgress:value=>progress.push(value),onRelease:id=>released.push(id),saveSnapshot:value=>snapshots.push(value),...changes});
 return {...f,queue,requests,progress,released,snapshots,preparations:()=>preparations,context:()=>context,changeContext:value=>{context=value;}};
}
function jsonSnapshot(queue){const value=queue.getSnapshot(),serialized=JSON.stringify(value);assert.equal(serialized.includes('blob'),false);assert.equal(serialized.includes('file'),false);assert.equal(serialized.includes('access_token'),false);return JSON.parse(serialized);}

test('single photograph uses binary upload, JSON link and releases only after linked',async t=>{
 const f=setup(t),q=f.queue();assert.equal(q.getProgress().waitingPreparation,1);const result=await q.run();
 assert.equal(result.mediaStatus,'complete');assert.equal(result.associated,1);assert.equal(f.preparations(),1);assert.equal(f.uploads(),1);assert.equal(f.links(),1);
 const sent=f.requests.find(x=>x.action==='binary').init;assert.ok(sent.body instanceof Blob);assert.equal(sent.headers['x-isbn-media-position'],'0');
 assert.equal(sent.headers['x-isbn-media-sha256'],digest(mediaImages.jpg));assert.equal(sent.headers['x-isbn-media-format'],'jpg');assert.equal(sent.headers['x-isbn-media-registration-id'],registrationId);
 assert.equal(sent.headers['x-isbn-store-id'],store);assert.ok(sent.headers.Authorization.startsWith('Bearer '));assert.ok(sent.signal instanceof AbortSignal);
 assert.equal(q.getPrepared('p0'),undefined);assert.deepEqual(f.released,['p0']);assert.ok(f.progress.some(x=>x.transmitting===0));
 assert.equal(f.queries().some(x=>x.startsWith('/storage/')),false);jsonSnapshot(q);
});
test('several local photos are prepared one by one before the first remote write',async t=>{
 const f=setup(t),q=f.queue([0,1,2].map(i=>({id:'p'+i,kind:'local',file:file()})));const result=await q.run();
 assert.equal(result.mediaStatus,'complete');assert.equal(result.associated,3);assert.equal(f.preparations(),3);assert.equal(f.uploads(),3);assert.equal(f.links(),3);
 assert.deepEqual(f.requests.filter(x=>['binary','link'].includes(x.action)).map(x=>[x.action,x.action==='binary'?Number(x.init.headers['x-isbn-media-position']):JSON.parse(x.init.body).position]),
 [['binary',0],['link',0],['binary',1],['link',1],['binary',2],['link',2]]);assert.equal(f.snapshots[0].items.length,3);
});
test('mixed list preserves cover/additional order and uses existing external and legacy paths',async t=>{
 const f=setup(t),legacy='https://jcxdkrpmrfbrhzwbzhph.supabase.co/storage/v1/object/authenticated/isbn-registration-images/'+store+'/'+actor+'/'+'a'.repeat(64)+'.jpg';
 const q=f.queue([{id:'cover',kind:'reference',reference:source},{id:'local',kind:'local',file:file()},{id:'legacy',kind:'reference',reference:legacy}]);
 assert.equal((await q.run()).mediaStatus,'complete');assert.deepEqual(f.requests.filter(x=>x.action==='binary').map(x=>x.init.headers['x-isbn-media-position']),['1']);
 const uploads=f.requests.filter(x=>x.action==='upload');assert.equal(uploads.length,2);assert.equal(JSON.parse(uploads[0].init.body).reference,source);assert.equal(JSON.parse(uploads[1].init.body).reference,legacy);
 assert.equal(f.uploads(),3);assert.equal(f.links(),3);
});
test('prepared Blob and reference are frozen and reused after a safe pre-POST failure',async t=>{
 const f=setup(t,{reserveFailure:true}),q=f.queue();await q.prepare();const prepared=q.getPrepared('p0'),reference=prepared.reference;
 assert.ok(Object.isFrozen(prepared));assert.equal((await q.run()).mediaStatus,'pending');assert.equal(f.uploads(),0);assert.equal(q.getPrepared('p0').blob,prepared.blob);
 await q.run();assert.equal(q.getPrepared('p0').reference,reference);assert.equal(f.preparations(),1);assert.equal(f.uploads(),0);
});
test('failure before remote POST is recoverable, retains Blob and stops the sequence',async t=>{
 const f=setup(t),q=f.queue(undefined,{request:async(action,...args)=>{if(action==='upload')throw new client.MediaRequestError('media_preparation_unavailable','preparation failure');return client.magazordMedia(action,...args);}});
 const result=await q.run();assert.equal(result.recoverableFailures,1);assert.ok(q.getPrepared('p0'));assert.equal(f.uploads(),0);assert.equal(f.links(),0);
});
test('preparation failure causes no requests and keeps later positions pending',async t=>{
 const f=setup(t),q=f.queue([{id:'p0',kind:'local',file:file()},{id:'p1',kind:'local',file:file()}],{prepare:async()=>{throw Error('synthetic preparation failure');}});
 const result=await q.run();assert.equal(result.recoverableFailures,1);assert.equal(result.waitingPreparation,2);assert.equal(f.requests.length,0);
});
for(const stage of ['upload_started','link_started'])test(stage+' is blocked after journal recovery',async t=>{
 const f=setup(t),first=f.queue();await first.run();const snapshot=jsonSnapshot(first);f.setStage(stage);snapshot.items[0].lastKnownStage=stage;
 const before=f.uploads(),links=f.links(),q=f.queue([],{saved:snapshot});const result=await q.run();
 assert.equal(result.uncertain,1);assert.equal(result.mediaStatus,'pending');assert.equal(f.uploads(),before);assert.equal(f.links(),links);assert.equal(f.preparations(),1);
});
test('lost upload response does not repeat the remote POST on explicit resume',async t=>{
 const f=setup(t,{lostUpload:true}),q=f.queue();let result=await q.run();assert.equal(result.uncertain,1);assert.equal(f.job().stage,'upload_started');assert.ok(q.getPrepared('p0'));
 result=await q.run();assert.equal(result.uncertain,1);assert.equal(f.uploads(),1);assert.equal(f.links(),0);assert.equal(f.preparations(),1);
});
test('client network failure after upload acknowledgement recovers uploaded without retransmitting bytes',async t=>{
 const f=setup(t),real=globalThis.fetch;let lost=true;
 globalThis.fetch=async(target,init)=>{const response=await real(target,init);if(lost&&init.headers['Content-Type']==='application/octet-stream'){lost=false;throw Error('synthetic browser network loss');}return response;};
 const q=f.queue();assert.equal((await q.run()).uncertain,1);assert.equal(f.job().stage,'uploaded');const metadata=jsonSnapshot(q);const resumed=f.queue([],{saved:metadata});
 assert.equal((await resumed.run()).mediaStatus,'complete');assert.equal(f.uploads(),1);assert.equal(f.links(),1);assert.equal(f.preparations(),1);
});
test('lost link response leaves link_started and cannot trigger another association',async t=>{
 const f=setup(t,{lostLink:true}),q=f.queue();assert.equal((await q.run()).uncertain,1);assert.equal(f.job().stage,'link_started');
 await q.run();assert.equal(f.uploads(),1);assert.equal(f.links(),1);assert.ok(q.getPrepared('p0'));
});
test('linked recovery requires no Blob, upload, association or new preparation',async t=>{
 const f=setup(t),q=f.queue();await q.run();const metadata=jsonSnapshot(q),resumed=f.queue([],{saved:metadata});
 assert.equal(resumed.getProgress().mediaStatus,'pending','saved metadata is not fresh journal confirmation');assert.equal((await resumed.run()).mediaStatus,'complete');
 assert.equal(f.uploads(),1);assert.equal(f.links(),1);assert.equal(f.preparations(),1);
});
async function pending(t){const f=setup(t,{reserveFailure:true}),q=f.queue();await q.run();return {f,snapshot:jsonSnapshot(q)};}
test('prepared recovery without Blob requests a new selection and does not upload',async t=>{
 const {f,snapshot}=await pending(t),q=f.queue([],{saved:snapshot}),result=await q.run();assert.equal(result.needsSelection,1);assert.equal(f.uploads(),0);
});
test('matching original and transmitted hashes restore the exact reserved reference',async t=>{
 const {f,snapshot}=await pending(t),q=f.queue([],{saved:snapshot});const before=f.preparations();const result=await q.reselect('p0',file());
 assert.equal(result.items[0].activity,'prepared');assert.equal(q.getPrepared('p0').reference,snapshot.items[0].reference);assert.equal(f.preparations(),before+1);assert.equal(f.uploads(),0);
});
test('different original is rejected before recompression or reference replacement',async t=>{
 const {f,snapshot}=await pending(t),q=f.queue([],{saved:snapshot});const before=f.preparations(),result=await q.reselect('p0',new Blob([mediaImages.png],{type:'image/png'}));
 assert.equal(result.needsSelection,1);assert.match(result.items[0].message,/hash original/);assert.equal(f.preparations(),before);assert.equal(q.getSnapshot().items[0].reference,snapshot.items[0].reference);
});
test('different recompression hash is refused without modifying journal or reserved reference',async t=>{
 const {f,snapshot}=await pending(t),q=f.queue([],{saved:snapshot,prepare:original=>photo(original,new Blob([mediaImages.jpg,new Uint8Array([0])],{type:'image/jpeg'}))});
 const result=await q.reselect('p0',file());assert.equal(result.needsSelection,1);assert.match(result.items[0].message,/bytes diferentes/);assert.equal(q.getPrepared('p0'),undefined);
 assert.equal(q.getSnapshot().items[0].reference,snapshot.items[0].reference);assert.equal(f.job().image_reference,snapshot.items[0].reference);assert.equal(f.uploads(),0);
});
test('reselection first checks journal and skips original processing when already uploaded',async t=>{
 const f=setup(t),q=f.queue();await q.run();const snapshot=jsonSnapshot(q);snapshot.items[0].lastKnownStage='uploaded';f.setStage('uploaded');const resumed=f.queue([],{saved:snapshot});
 const original=new Blob([mediaImages.png],{type:'image/png'});original.arrayBuffer=()=>{throw Error('must not read original');};
 const result=await resumed.reselect('p0',original);assert.equal(result.items[0].lastKnownStage,'uploaded');assert.equal(result.busy,false);assert.equal(f.preparations(),1);
});
test('cancelled late write response is not applied, and recovery consults the actual journal',async t=>{
 const f=setup(t);let release,arrived;const waiting=new Promise(resolve=>{arrived=resolve;});
 const q=f.queue(undefined,{request:async(action,...args)=>{const result=await client.magazordMedia(action,...args);if(action==='upload'){arrived();await new Promise(resolve=>{release=resolve;});}return result;}});
 const active=q.run();await waiting;q.cancel();release();const result=await active;assert.equal(result.uncertain,1);assert.equal(result.associated,0);assert.equal(f.links(),0);
 assert.equal((await q.run()).mediaStatus,'complete');assert.equal(f.uploads(),1);assert.equal(f.links(),1);
});
test('double execution is blocked while first queue run is active',async t=>{
 const f=setup(t);let release,arrived;const waiting=new Promise(resolve=>{arrived=resolve;});
 const q=f.queue(undefined,{prepare:async original=>{arrived();await new Promise(resolve=>{release=resolve;});return photo(original);}});
 const active=q.run();await waiting;await assert.rejects(q.run(),/já está em execução/);release();await active;assert.equal(f.uploads(),1);assert.equal(f.links(),1);
});
for(const field of ['user','store','registration','session','role','environment','active'])test('context change '+field+' prevents late application and next writes',async t=>{
 const f=setup(t);let release,arrived;const waiting=new Promise(resolve=>{arrived=resolve;});
 const q=f.queue(undefined,{request:async(action,...args)=>{const result=await client.magazordMedia(action,...args);if(action==='upload'){arrived();await new Promise(resolve=>{release=resolve;});}return result;}});
 const active=q.run();await waiting;const context=structuredClone(f.context());
 if(field==='user')context.user.id='44444444-4444-4444-8444-444444444444';if(field==='store')context.user.storeId='44444444-4444-4444-8444-444444444444';
 if(field==='registration')context.registrationId='44444444-4444-4444-8444-444444444444';if(field==='session')context.sessionKey='other-session-generation';
 if(field==='role')context.user.role='admin';if(field==='environment')context.user.environment='production';if(field==='active')context.user.active=false;
 f.changeContext(context);release();await active;assert.equal(f.links(),0);assert.equal(q.getPrepared('p0'),undefined);await assert.rejects(q.run());
});
test('five selected and three linked are partial, never commercially complete',async t=>{
 const f=setup(t),q=f.queue([0,1,2,3,4].map(i=>({id:'p'+i,kind:'local',file:file()})),{request:async(action,reg,position,...args)=>{
 if(position===3&&action==='upload')throw new client.MediaRequestError('media_preparation_unavailable','synthetic stop');return client.magazordMedia(action,reg,position,...args);}});
 const result=await q.run();assert.equal(result.total,5);assert.equal(result.associated,3);assert.equal(result.mediaStatus,'partial');assert.equal(f.uploads(),3);assert.equal(f.links(),3);assert.equal(result.recoverableFailures,1);
});
test('empty list cannot complete media because books require images',async t=>{const f=setup(t),q=f.queue([]);assert.equal((await q.run()).mediaStatus,'empty');assert.equal(f.requests.length,0);});
test('cleanup callback failure never repeats remote operations or blocks next position',async t=>{
 const f=setup(t),q=f.queue([{id:'p0',kind:'local',file:file()},{id:'p1',kind:'local',file:file()}],{onRelease:()=>{throw Error('synthetic cleanup failure');}});
 assert.equal((await q.run()).mediaStatus,'complete');await q.run();assert.equal(f.uploads(),2);assert.equal(f.links(),2);assert.equal(q.getPrepared('p0'),undefined);
});
test('metadata persistence failure prevents writes without losing a prepared Blob',async t=>{
 const f=setup(t),q=f.queue(undefined,{saveSnapshot:()=>{throw Error('synthetic metadata persistence failure');}});
 assert.equal((await q.run()).recoverableFailures,1);assert.equal(f.uploads(),0);assert.equal(f.requests.length,0);assert.ok(q.getPrepared('p0'));
});
test('snapshot cannot restore into a different actor/store/registration or reorder reserved references',async t=>{
 const f=setup(t),q=f.queue();await q.prepare();const snapshot=jsonSnapshot(q);snapshot.scope='different context';assert.throws(()=>f.queue([],{saved:snapshot}));
 const original=jsonSnapshot(q);assert.throws(()=>f.queue([{id:'extra',kind:'reference',reference:source}],{saved:original}));
 assert.throws(()=>f.queue([{id:'bad',kind:'reference',reference:original.items[0].reference}]));
});


test('safe prepared retry preserves bytes and performs exactly one remote upload',async t=>{
 let failed=false;const f=setup(t,{hook:(_url,init)=>{if(!failed&&init.method==='PATCH'&&JSON.parse(init.body).stage==='upload_started'){failed=true;throw Error('synthetic reserve failure');}}});
 const q=f.queue();await q.run();const frozen=q.getPrepared('p0');assert.equal(f.job().stage,'prepared');assert.equal(f.uploads(),0);
 assert.equal((await q.run()).mediaStatus,'complete');assert.equal(f.preparations(),1);assert.equal(f.uploads(),1);
 const sent=f.requests.filter(x=>x.action==='binary');assert.equal(sent.length,2);assert.equal(sent[0].init.body,frozen.blob);assert.equal(sent[1].init.body,frozen.blob);
});
test('reselected prepared operation can finish using only matching hashes',async t=>{
 let failed=false;const f=setup(t,{hook:(_url,init)=>{if(!failed&&init.method==='PATCH'&&JSON.parse(init.body).stage==='upload_started'){failed=true;throw Error('synthetic reserve failure');}}});
 const first=f.queue();await first.run();const snapshot=jsonSnapshot(first);first.dispose();const q=f.queue([],{saved:snapshot});
 assert.equal((await q.run()).needsSelection,1);await q.reselect('p0',file());assert.equal((await q.run()).mediaStatus,'complete');assert.equal(f.uploads(),1);assert.equal(f.links(),1);
});
test('separate managers for the same journal position cannot duplicate the remote writes',async t=>{
 const f=setup(t),one=f.queue(),two=f.queue();await Promise.all([one.run(),two.run()]);assert.equal(f.uploads(),1);assert.equal(f.links(),1);
});
test('changing the original input array cannot change the queue order',async t=>{
 const f=setup(t),inputs=[{id:'cover',kind:'reference',reference:source},{id:'photo',kind:'local',file:file()}],q=f.queue(inputs);inputs.reverse();inputs[0].id='changed';
 await q.run();assert.deepEqual(q.getProgress().items.map(x=>x.id),['cover','photo']);assert.equal(f.requests.filter(x=>x.action==='binary')[0].init.headers['x-isbn-media-position'],'1');
});
test('stale context suppresses progress callbacks from late responses',async t=>{
 const f=setup(t);let release,arrived;const waiting=new Promise(resolve=>{arrived=resolve;});
 const q=f.queue(undefined,{request:async(action,...args)=>{const result=await client.magazordMedia(action,...args);if(action==='upload'){arrived();await new Promise(resolve=>{release=resolve;});}return result;}});
 const pending=q.run();await waiting;const before=f.progress.length;f.changeContext(null);release();await pending;assert.equal(f.progress.length,before);assert.equal(f.links(),0);
});
test('cancelled preparation never freezes or transmits its late result',async t=>{
 const f=setup(t);let release,arrived;const waiting=new Promise(resolve=>{arrived=resolve;});
 const q=f.queue(undefined,{prepare:async original=>{arrived();await new Promise(resolve=>{release=resolve;});return photo(original);}});
 const pending=q.run();await waiting;q.cancel();release();const result=await pending;assert.equal(result.items[0].activity,'cancelled');assert.equal(q.getPrepared('p0'),undefined);assert.equal(f.requests.length,0);
});
test('wrong child response stops the queue without associating into another product',async t=>{
 const f=setup(t),q=f.queue(undefined,{request:async(action,...args)=>({...await client.magazordMedia(action,...args),childCode:'OTHER'})});
 assert.equal((await q.run()).recoverableFailures,1);assert.equal(f.uploads(),0);assert.equal(f.links(),0);
});
test('invalid upload confirmation remains uncertain, then status can recover uploaded',async t=>{
 const f=setup(t);let once=true;const q=f.queue(undefined,{request:async(action,...args)=>{const result=await client.magazordMedia(action,...args);
 if(action==='upload'&&once){once=false;return {...result,status:'prepared',stage:'prepared'};}return result;}});
 assert.equal((await q.run()).uncertain,1);assert.equal(f.uploads(),1);assert.equal(f.links(),0);assert.equal((await q.run()).mediaStatus,'complete');assert.equal(f.uploads(),1);
});
for(const condition of ['missing session','different session actor','AAL1'])test('client security '+condition+' prevents Magazord writes',async t=>{
 const f=setup(t);globalThis.__queueGetSession=async()=>({data:{session:condition==='missing session'?null:{user:{id:condition==='different session actor'?'44444444-4444-4444-8444-444444444444':actor},access_token:mfaToken(actor,condition==='AAL1'?'aal1':'aal2')}},error:null});
 const q=f.queue();await q.run();assert.equal(f.uploads(),0);assert.equal(f.links(),0);if(condition!=='AAL1')assert.equal(f.requests.length,0);
});
test('client context guard can stop dispatch after getSession resolves',async t=>{
 const f=setup(t),p=await photo();await assert.rejects(client.magazordMedia('upload',registrationId,0,p.reference,f.context().user,'55555555-5555-4555-8555-555555555555',{photo:p,isCurrent:()=>false}));assert.equal(f.requests.length,0);
});
test('invalid photo metadata or stage response cannot be accepted by transport',async t=>{
 const f=setup(t),p=await photo();await assert.rejects(client.magazordMedia('upload',registrationId,0,p.reference,f.context().user,'55555555-5555-4555-8555-555555555555',{photo:{...p,format:'png'}}));assert.equal(f.requests.length,0);
 globalThis.fetch=async()=>Response.json({status:'uploaded',stage:'invented',operationId:'55555555-5555-4555-8555-555555555555',position:0,childCode:'9788532530837'});
 await assert.rejects(client.magazordMedia('status',registrationId,0,p.reference,f.context().user,'55555555-5555-4555-8555-555555555555'),/inválida/);
});


test('actual preparation preserves metadata and connects to binary client, real handler and sequential link (decoder mocked)',async t=>{
 const saved={bitmap:globalThis.createImageBitmap,canvas:globalThis.OffscreenCanvas};let closes=0,encodes=0;
 globalThis.createImageBitmap=async(_blob,options)=>{assert.equal(options.imageOrientation,'from-image');return {width:2,height:2,close(){closes++;}};};
 globalThis.OffscreenCanvas=class {getContext(){return {clearRect(){},drawImage(){}};}async convertToBlob(options){encodes++;assert.equal(options.type,'image/jpeg');assert.equal(options.quality,0.95);return file();}};
 t.after(()=>{globalThis.createImageBitmap=saved.bitmap;globalThis.OffscreenCanvas=saved.canvas;});
 const input=Buffer.concat([Buffer.from(mediaImages.jpg).subarray(0,2),Buffer.from([255,254,0,5,97,98,99]),Buffer.from(mediaImages.jpg).subarray(2)]);
 const f=setup(t,{bytes:input});
 const q=f.queue([{id:'actual-preparation',kind:'local',file:new Blob([input],{type:'image/jpeg'})}],{prepare:undefined});
 assert.equal((await q.run()).mediaStatus,'complete');const metadata=q.getSnapshot().items[0].photo;
 assert.equal(metadata.originalHash,digest(input));assert.equal(metadata.transmittedHash,digest(input));assert.equal(metadata.originalHash,metadata.transmittedHash);
 assert.equal(metadata.removePersonalMetadata,false);
 assert.equal(closes,1);assert.equal(encodes,0);assert.equal(f.uploads(),1);assert.equal(f.links(),1);assert.equal(q.getPrepared('actual-preparation'),undefined);
});


test('real backend pre-POST source failure remains recoverable and keeps position prepared',async t=>{
 const f=setup(t,{sourceFailure:true}),q=f.queue([{id:'cover',kind:'reference',reference:source}]);const result=await q.run();
 assert.equal(result.recoverableFailures,1);assert.equal(result.uncertain,0);assert.equal(f.job().stage,'prepared');assert.equal(f.uploads(),0);assert.equal(f.links(),0);
});
test('real backend hash rejection does not reserve or post a forged local Blob',async t=>{
 const f=setup(t),valid=await photo(),wrong='0'.repeat(64),forged={...valid,transmittedHash:wrong,reference:`local-photo:v1:${valid.originalHash}:jpg:${wrong}`};
 const q=f.queue([{id:'forged',kind:'local',photo:forged}]);const result=await q.run();assert.equal(result.recoverableFailures,1);assert.equal(f.job(),null);assert.equal(f.uploads(),0);
});

for(const privacy of [false,true,undefined])test('reselection restores privacy choice '+String(privacy)+' before validating the frozen hashes',async t=>{
 const f=setup(t),original=await photo(),selected={...original,...(privacy===undefined?{}:{removePersonalMetadata:privacy})};
 const q=f.queue([{id:'privacy',kind:'local',photo:selected}]);const snapshot=q.getSnapshot();
 assert.equal(snapshot.items[0].photo.removePersonalMetadata,privacy);let seen;
 const resumed=f.queue([],{saved:snapshot,prepare:async(file,options)=>{seen=options.removePersonalMetadata;return selected;}});
 await resumed.reselect('privacy',file());assert.equal(seen,privacy??true);assert.ok(resumed.getPrepared('privacy'));
});


test('status without operationId is GET-only in the backend and never prepares or writes',async t=>{
 const methods=[];const f=setup(t,{hook:(u,init)=>methods.push([u.hostname,init.method])});
 const q=f.queue([{id:'cover',kind:'reference',reference:source}]);
 const result=await q.consultStatus();
 assert.deepEqual(f.requests.map(r=>r.action),['status']);assert.ok(methods.every(([,m])=>m==='GET'));
 assert.equal(result.items[0].lastKnownStage,'not_started');assert.equal(result.items[0].observationStale,false);
 assert.ok(Number.isFinite(Date.parse(result.items[0].observedAt)));assert.equal(f.job(),null);
 assert.equal(f.uploads(),0);assert.equal(f.links(),0);assert.equal(f.preparations(),0);
 const id=result.items[0].operationId;
 assert.equal((await f.handler(request('status','55555555-5555-4555-8555-555555555555'))).status,423);
 for(const action of ['upload','link'])assert.equal((await f.handler(request(action))).status,423);
 assert.equal((await f.handler(request('status',id))).status,200);assert.equal(f.job(),null);
});

test('status never processes a local file without a prepared reference',async t=>{
 const f=setup(t),q=f.queue();await q.consultStatus();assert.equal(f.preparations(),0);assert.equal(f.requests.length,0);
});

for(const kind of ['upload','link'])test(kind+' rejection records stale observation, distinct HTTPs and read-only refresh',async t=>{
 const f=setup(t,kind==='upload'?{remoteStatus:409}:{remoteLinkStatus:403}),q=f.queue();
 const failed=await q.run(),old=failed.items[0];
 assert.equal(old.lastKnownStage,kind==='upload'?'not_started':'uploaded');assert.equal(old.observationStale,true);
 assert.equal(old.isbnHttpStatus,409);assert.equal(old.magazordHttpStatus,kind==='upload'?409:403);
 assert.equal(f.events().filter(e=>e.phase===kind&&e.outcome==='http_rejected').length,1);
 assert.equal(f.events().some(e=>e.phase===kind&&e.outcome==='transport'),false);
 const sent=f.uploads(),linked=f.links(),offset=f.requests.length;
 const result=await q.consultStatus();assert.deepEqual(f.requests.slice(offset).map(r=>r.action),['status']);
 assert.equal(result.items[0].lastKnownStage,kind==='upload'?'upload_started':'link_started');
 assert.equal(result.items[0].observationStale,false);assert.equal(result.uncertain,1);
 assert.ok(Date.parse(result.items[0].observedAt)>=Date.parse(old.observedAt));
 assert.equal(f.snapshots.at(-1).items[0].lastKnownStage,result.items[0].lastKnownStage);
 assert.equal(f.uploads(),sent);assert.equal(f.links(),linked);assert.ok(q.getPrepared('p0'));
 await q.consultStatus();assert.equal(f.uploads(),sent);assert.equal(f.links(),linked);
});

test('failed status preserves the previous stage and time, stays uncertain and cannot release bytes',async t=>{
 const f=setup(t,{lostUpload:true});let failStatus=false;
 const q=f.queue(undefined,{request:async(action,...args)=>{if(failStatus&&action==='status')throw Error('synthetic status failure');return client.magazordMedia(action,...args);}});
 const previous=(await q.run()).items[0];failStatus=true;const result=await q.consultStatus();
 assert.equal(result.items[0].lastKnownStage,previous.lastKnownStage);assert.equal(result.items[0].observedAt,previous.observedAt);
 assert.equal(result.items[0].observationStale,true);assert.equal(result.uncertain,1);assert.ok(q.getPrepared('p0'));
 assert.equal(f.uploads(),1);assert.equal(f.links(),0);assert.equal(f.released.length,0);
});

for(const change of ['user','store','session','registration','cancel','dispose'])test('late status is discarded after '+change,async t=>{
 const f=setup(t,{lostUpload:true});let defer=false,arrived,release;const ready=new Promise(r=>arrived=r);
 const q=f.queue(undefined,{request:async(action,...args)=>{
 const result=await client.magazordMedia(action,...args);if(defer&&action==='status'){arrived();await new Promise(r=>release=r);return {...result,status:'linked',stage:'linked'};}return result;}});
 const old=(await q.run()).items[0];defer=true;const pending=q.consultStatus();await ready;
 if(change==='cancel')q.cancel();else if(change==='dispose')q.dispose();else{
 const context=f.context(),other='77777777-7777-4777-8777-777777777777';
 f.changeContext({...context,...(change==='session'?{sessionKey:'new'}:change==='registration'?{registrationId:other}:{user:{...context.user,[change==='user'?'id':'storeId']:other}})});
 }
 release();await pending;assert.equal(q.getProgress().items[0].lastKnownStage,old.lastKnownStage);
 assert.equal(q.getProgress().items[0].observedAt,old.observedAt);assert.equal(f.released.length,0);assert.equal(f.links(),0);assert.equal(f.uploads(),1);
});

test('read-only status recovers uploaded after a lost browser response without associating',async t=>{
 const f=setup(t),real=globalThis.fetch;let once=true;
 globalThis.fetch=async(target,init)=>{const response=await real(target,init);if(once&&init.headers['Content-Type']==='application/octet-stream'){once=false;throw Error('lost browser response');}return response;};
 const q=f.queue();await q.run();const result=await q.consultStatus();assert.equal(result.items[0].lastKnownStage,'uploaded');
 assert.equal(result.items[0].activity,'awaiting_link');assert.equal(result.items[0].observationStale,false);assert.equal(f.uploads(),1);assert.equal(f.links(),0);assert.ok(q.getPrepared('p0'));
});

test('restored linked metadata remains historical until a successful status',async t=>{
 const f=setup(t),q=f.queue();await q.run();const snapshot=jsonSnapshot(q);const resumed=f.queue([],{saved:snapshot});
 assert.equal(resumed.getProgress().items[0].observationStale,true);assert.equal(resumed.getProgress().items[0].observedAt,snapshot.items[0].observedAt);
 const before=f.requests.length,result=await resumed.consultStatus();assert.deepEqual(f.requests.slice(before).map(r=>r.action),['status']);
 assert.equal(result.mediaStatus,'complete');assert.equal(result.items[0].observationStale,false);assert.equal(f.uploads(),1);assert.equal(f.links(),1);
});

test('ISBN HTTP 409 does not invent a Magazord status when no remote response was received',async t=>{
 const f=setup(t,{lostUpload:true}),q=f.queue();const item=(await q.run()).items[0];assert.equal(item.isbnHttpStatus,409);assert.equal(item.magazordHttpStatus,undefined);
 assert.equal(f.events().filter(e=>e.phase==='upload'&&e.outcome==='transport').length,1);assert.equal(f.events().some(e=>e.outcome==='http_rejected'),false);
});
