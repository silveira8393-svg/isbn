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
function fixture({lostUpload=false,lostLink=false,format='jpg',bytes=mediaImages[format],remoteStatus=201,
 remoteBody={status:'success',data:{id:'105'}},remoteType='application/json',persistFailure=false,
 reserveFailure=false,sourceFailure=false,timeout=false,clock,logger,hook=()=>{},initialStage,createdAt='2026-12-08T00:00:00Z',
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
    if(init.method==='POST'){const next=JSON.parse(init.body);if(jobs.has(next.image_position))return Response.json({code:'conflict'},{status:409});job={...next,created_at:createdAt};if(initialStage)job.stage=initialStage;jobs.set(job.image_position,job);return Response.json([job]);}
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
    const h=createHash('sha256').update(bytes).digest('hex').slice(0,32);
    assert.equal(data.nomeArquivo,Date.parse(createdAt)<Date.parse('2026-12-09T20:41:00Z')?h+'.'+format:childCode+'_01_'+h+'.'+format);
    assert.deepEqual(Buffer.from(data.midiaFile,'base64'),Buffer.from(bytes));
    if(lostUpload)throw Error('transport lost');
    if(timeout)throw new DOMException('sensitive exception text','TimeoutError');
    return new Response(stallResponse?new ReadableStream({}):typeof remoteBody==='string'?remoteBody:JSON.stringify(remoteBody),{status:remoteStatus,headers:{'content-type':remoteType}});
  }
  if(u.pathname==='/api/v2/site/produto/'+parentCode+'/derivacao/'+childCode+'/midia'){
    links++;assert.deepEqual(JSON.parse(init.body),{midiaId:[105]});
    if(lostLink)throw Error('transport lost');
    return Response.json({status:'success'},{status:201});
  }
  throw Error('unexpected Magazord path '+u.pathname);
 };
 const handler=api.createMagazordMediaFunction({env,fetcher,now:clock,logger:logger||((event)=>events.push(event))});
 return {handler,uploads:()=>uploads,links:()=>links,
  setStage:stage=>{job.stage=stage;},job:()=>job,queries:()=>queries,events:()=>events,signals:()=>signals};
}

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const reference=(bytes=mediaImages.jpg,format='jpg',original='a'.repeat(64))=>`local-photo:v1:${original}:${format}:${digest(bytes)}`;
const photoRequest=(id, {bytes=mediaImages.jpg,format='jpg',ref=reference(bytes,format),headers={},stream,position='0',signal}={})=>new Request('https://isbn.invalid/api/magazord/price?media=1',{
 method:'POST',duplex:'half',signal,headers:{'content-type':'application/octet-stream',authorization:'Bearer '+mfaToken(actor),'x-isbn-store-id':store,
 'x-isbn-media-registration-id':registrationId,'x-isbn-media-operation-id':id,'x-isbn-media-position':position,
 'x-isbn-media-reference':ref,'x-isbn-media-format':format,'x-isbn-media-sha256':ref.split(':').at(-1),...headers},body:stream||bytes});
async function prepare(f,ref=reference(),position=0){
 const resp=await f.handler(request('prepare',undefined,{reference:ref,position}));assert.equal(resp.status,200);
 return (await resp.json()).operationId;
}
async function upload(f,options={}){const ref=options.ref||reference(options.bytes,options.format),id=await prepare(f,ref,Number(options.position||0));
 return {id,ref,response:await f.handler(photoRequest(id,{...options,ref}))};}
async function rejected(options,code,status=400){const f=fixture();const result=await upload(f,options);
 assert.equal(result.response.status,status);assert.equal((await result.response.json()).code,code);
 assert.equal(f.job(),null,'invalid bytes must not reserve a new journal row');assert.equal(f.uploads(),0);return f;}
function paddedJpeg(size){const original=Buffer.from(mediaImages.jpg),parts=[original.subarray(0,2)];let remaining=size-original.length;
 while(remaining){const length=Math.min(remaining,65537);assert.ok(length>=4);const app=Buffer.alloc(length);app[0]=255;app[1]=239;app.writeUInt16BE(length-2,2);parts.push(app);remaining-=length;}
 parts.push(original.subarray(2));return new Uint8Array(Buffer.concat(parts));}

test('binary JPEG uses the existing upload/link pipeline and JSON recovery without bytes',async()=>{
 const f=fixture(),{id,ref,response}=await upload(f);assert.equal(response.status,200);assert.equal(f.job().stage,'uploaded');
 assert.equal(f.job().image_reference,ref);assert.equal(f.uploads(),1);
 assert.equal((await f.handler(request('status',id,{reference:ref}))).status,200);
 assert.equal((await f.handler(request('link',id,{reference:ref}))).status,200);assert.equal(f.job().stage,'linked');assert.equal(f.links(),1);
 assert.equal(f.queries().some(x=>x.startsWith('/storage/')),false);
 assert.equal(JSON.stringify(f.events()).includes(ref),false);assert.equal(JSON.stringify(f.events()).includes(digest(mediaImages.jpg)),false);
});
for(const format of ['png','webp'])test('binary format '+format,async()=>{
 const bytes=mediaImages[format],f=fixture({format,bytes});assert.equal((await upload(f,{format,bytes})).response.status,200);
});
test('accepts exactly 4,000,000 bytes with declared length',async()=>{
 const bytes=paddedJpeg(4_000_000),f=fixture({bytes});assert.equal((await upload(f,{bytes,headers:{'content-length':String(bytes.length)}})).response.status,200);
});
test('rejects actual stream above decimal limit without Content-Length',()=>rejected({bytes:new Uint8Array(4_000_001)},'local_photo_too_large',413));
test('rejects declared length above limit',()=>rejected({headers:{'content-length':'4000001'}},'local_photo_too_large',413));
for(const length of ['1','999999','-1','abc','01'])test('rejects inconsistent length '+length,()=>rejected({headers:{'content-length':length}},'invalid_local_photo_length'));
test('body without Content-Length is bounded and accepted',async()=>{const f=fixture();assert.equal((await upload(f)).response.status,200);});
test('rejects empty body',()=>rejected({bytes:new Uint8Array()},'invalid_local_photo_length'));
test('rejects unsupported declared format',()=>rejected({headers:{'x-isbn-media-format':'gif'}},'invalid_local_photo_metadata'));
test('rejects declared PNG with JPEG bytes',()=>rejected({format:'png'},'media_source_invalid',409));
test('rejects incorrect transport MIME',()=>rejected({headers:{'content-type':'image/jpeg'}},'json_required',415));
test('rejects incomplete structural image',()=>rejected({bytes:mediaImages.jpg.slice(0,-2)},'media_source_invalid',409));
test('rejects image above resolution limit',async()=>{const b=Buffer.from(mediaImages.jpg);let p=2;while(p<b.length){const marker=b[p+1],length=b.readUInt16BE(p+2);
 if([192,193,194].includes(marker)){b.writeUInt16BE(5000,p+5);b.writeUInt16BE(5000,p+7);break;}p+=2+length;}
 await rejected({bytes:b},'media_source_invalid',409);
});
test('rejects transmitted hash mismatch',()=>rejected({ref:reference(mediaImages.png)},'local_photo_hash_mismatch'));
for(const [key,value] of Object.entries({'registration-id':'invalid','operation-id':'invalid','position':'20','sha256':'0'.repeat(64),'arbitrary':'value'}))
 test('rejects metadata '+key,()=>rejected({headers:{['x-isbn-media-'+key]:value}},'invalid_local_photo_metadata'));
test('rejects encoded/compressed body',()=>rejected({headers:{'content-encoding':'gzip'}},'invalid_local_photo_metadata'));
test('broken stream is pre-POST failure without journal reservation',async()=>{
 const stream=new ReadableStream({pull(controller){controller.error(new Error('synthetic broken stream'));}},{highWaterMark:0});
 await rejected({stream},'invalid_local_photo_body');
});
for(const [name,options,headers,status] of [
 ['no authentication',{}, {authorization:''},401],['missing AAL2',{}, {authorization:'Bearer '+mfaToken(actor,'aal1')},403],['unauthorized role',{authRole:'viewer'},{},403],
 ['wrong authenticated actor',{authActor:'44444444-4444-4444-8444-444444444444'},{},403],
 ['wrong store',{}, {'x-isbn-store-id':'44444444-4444-4444-8444-444444444444'},403],
 ['unverified registration',{registrationStage:'created'},{},409],['registration actor mismatch',{registrationActor:'44444444-4444-4444-8444-444444444444'},{},409],
 ['cross origin',{}, {origin:'https://other.invalid'},403],
 ])test(name+' before consuming binary',async()=>{
 const f=fixture(options);let reads=0;const stream=new ReadableStream({pull(c){reads++;c.enqueue(mediaImages.jpg);c.close();}},{highWaterMark:0});
 const response=await f.handler(photoRequest('55555555-5555-4555-8555-555555555555',{stream,headers}));
 assert.equal(response.status,status);assert.equal(reads,0);assert.equal(f.uploads(),0);assert.equal(f.job(),null);
});
test('wrong operation before reading bytes',async()=>{const f=fixture();const response=await f.handler(photoRequest('55555555-5555-4555-8555-555555555555'));
 assert.equal(response.status,423);assert.equal(f.job(),null);});
test('position cannot bypass preceding linked jobs',async()=>{const f=fixture();const {response}=await upload(f,{position:'1'});
 assert.equal((await response.json()).code,'previous_media_not_linked');assert.equal(f.job(),null);assert.equal(f.uploads(),0);});
test('simultaneous requests make at most one upload POST',async()=>{
 const f=fixture(),id=await prepare(f);const responses=await Promise.all([f.handler(photoRequest(id)),f.handler(photoRequest(id))]);
 assert.equal(f.uploads(),1);assert.ok(responses.some(r=>r.status===200));assert.ok(responses.every(r=>[200,409].includes(r.status)));
});
test('reserved identity rejects changed original or transmitted bytes',async()=>{
 const f=fixture(),{id}=await upload(f);
 for(const ref of [reference(mediaImages.jpg,'jpg','b'.repeat(64)),reference(mediaImages.png,'png')]){
 const response=await f.handler(photoRequest(id,{ref,format:ref.split(':')[3]}));assert.equal((await response.json()).code,'media_payload_changed');}
 assert.equal(f.uploads(),1);
});
for(const stage of ['uploaded','linked','upload_started','link_started'])test(stage+' never consumes repeat bytes or repeats upload',async()=>{
 const f=fixture(),{id}=await upload(f);f.setStage(stage);let reads=0;
 const stream=new ReadableStream({pull(c){reads++;c.error(new Error('must not read'));}},{highWaterMark:0});
 const response=await f.handler(photoRequest(id,{stream}));assert.equal(response.status,stage.endsWith('_started')?409:200);
 assert.equal(reads,0);assert.equal(f.uploads(),1);
});
test('remote outcome uncertain retains reservation and blocks another POST',async()=>{
 const f=fixture({lostUpload:true}),{id,response}=await upload(f);assert.equal(response.status,409);assert.equal(f.job().stage,'upload_started');
 assert.equal((await f.handler(photoRequest(id))).status,409);assert.equal(f.uploads(),1);
});
test('reservation persistence failure precedes remote POST',async()=>{
 const f=fixture({reserveFailure:true}),{response}=await upload(f);assert.equal(response.status,503);assert.equal(f.uploads(),0);assert.equal(f.job().stage,'prepared');
});
test('local JSON upload cannot create journal without binary bytes',async()=>{
 const f=fixture(),ref=reference(),id=await prepare(f,ref);const response=await f.handler(request('upload',id,{reference:ref}));
 assert.equal(response.status,415);assert.equal(f.job(),null);
});
test('original hash is declarative, transmitted hash alone is verified',async()=>{
 const f=fixture(),ref=reference(mediaImages.jpg,'jpg','b'.repeat(64));assert.notEqual(ref.split(':')[2],digest(mediaImages.jpg));
 assert.equal((await upload(f,{ref})).response.status,200);assert.equal(f.job().image_reference,ref);
});

test('linked position zero permits the next sequential binary photo',async()=>{
 const f=fixture(),{id,ref}=await upload(f);assert.equal((await f.handler(request('link',id,{reference:ref}))).status,200);
 assert.equal((await upload(f,{position:'1'})).response.status,200);assert.equal(f.job().image_position,1);assert.equal(f.uploads(),2);
});
test('prepared local job permits safe retry with identical transmitted bytes after pre-POST failure',async()=>{
 let once=true;const f=fixture({hook:(url,init)=>{if(once&&init.method==='PATCH'&&JSON.parse(init.body).stage==='upload_started'){once=false;throw new Error('synthetic reservation transport failure');}}});
 const {id,response}=await upload(f);assert.equal(response.status,503);assert.equal(f.job().stage,'prepared');assert.equal(f.uploads(),0);
 assert.equal((await f.handler(photoRequest(id))).status,200);assert.equal(f.uploads(),1);
});
test('aborted binary request is cancelled before journal reservation',async()=>{
 const f=fixture(),id=await prepare(f),controller=new AbortController();controller.abort();
 const response=await f.handler(photoRequest(id,{signal:controller.signal,stream:new ReadableStream({},{highWaterMark:0})}));
 assert.equal(response.status,408);assert.equal(f.job(),null);assert.equal(f.uploads(),0);
});
test('binary failure does not allow replacing content of an existing prepared position',async()=>{
 const f=fixture({reserveFailure:true}),{id}=await upload(f);assert.equal(f.job().stage,'prepared');
 const ref=reference(mediaImages.png,'png');const response=await f.handler(photoRequest(id,{bytes:mediaImages.png,format:'png',ref}));
 assert.equal((await response.json()).code,'media_payload_changed');assert.equal(f.uploads(),0);
});
test('binary transport reaches the unchanged Vercel fetch dispatcher intact',async()=>{
 const f=fixture(),id=await prepare(f);globalThis.__isbnBinaryRouteHandler=f.handler;
 try{
 const builtRoute=await build({entryPoints:['api/magazord/price.ts'],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'synthetic-route-dependencies',setup(builder){
 builder.onLoad({filter:/server[\\/]magazord(?:Price|Stock|Media|Seo|Characteristics)\.ts$/},args=>{
 const name=args.path.match(/magazord(Price|Stock|Media|Seo|Characteristics)\.ts$/)[1];
 return {contents:`export const createMagazord${name}Function=()=>${name==='Media'?'globalThis.__isbnBinaryRouteHandler':"()=>{throw Error('wrong dispatcher branch')}"};`,loader:'js'};
 });}}]});
 const route=await import('data:text/javascript;base64,'+Buffer.from(builtRoute.outputFiles[0].text).toString('base64'));
 assert.equal(route.config.maxDuration,30);assert.equal((await route.default.fetch(photoRequest(id))).status,200);assert.equal(f.uploads(),1);
 }finally{delete globalThis.__isbnBinaryRouteHandler;}
});

test('new binary operation uses persisted child and sequence and keeps uncertain outcome blocked',async()=>{const f=fixture({createdAt:'2026-12-09T20:41:00Z',lostUpload:true});const ref=reference();const id=(await(await f.handler(request('prepare',undefined,{reference:ref}))).json()).operationId;assert.equal((await f.handler(photoRequest(id))).status,409);assert.equal((await f.handler(photoRequest(id))).status,409);assert.equal(f.uploads(),1);assert.equal(f.job().stage,'upload_started');});
