import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const built=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordMediaReuse'; export {duplicateTemplate} from './server/magazordMediaConflict';"},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const sha='a'.repeat(64),fp='b'.repeat(64),now=Date.parse('2026-12-10T12:00:00Z');
const diagnostic={bodyRead:'json_ok',remoteMessage:api.duplicateTemplate,returnedMediaId:104,returnedMediaIdField:'message',transmittedSha256:sha};
function fixture(position=0){
 let job={id:'11111111-1111-4111-8111-111111111111',registration_id:'reg',store_id:'store',actor_id:'actor',environment:'homologation',
 parent_code:'DEST',child_code:'DESTF1',image_position:position,image_reference:'local-photo:v1:'+sha+':jpg:'+sha,
 fingerprint:fp,stage:'upload_started',media_id:null,duplicate_evidence:api.duplicateEvidence(409,diagnostic,fp,now)};
 let metadata={status:'success',data:{items:[{id:104,tipo:6,tipoMidia:1,mimeType:'image/jpeg'}],total:1}},
 targetLinks=position?[{midia:103,ordem:0,principal:true,produtoDerivacaoCodigo:'DESTF1',loja:7}]:[],
 targetExtra=[],clock=now,budget=28000,posts=0,calls=[],lose=false,postResult={status:'success'},mutateAfter=()=>{};
 const c={authorized:true,get job(){return job},base:'https://homologacaosilveiralab.painel.magazord.com.br/api',store:'store',actor:'actor',now:()=>clock,remaining:()=>budget,
 cas:async(stage,patch)=>{calls.push(['CAS',stage]);if(job.stage!==stage)return;job={...job,...structuredClone(patch)};return job;},
 remote:async(method,path,body)=>{calls.push([method,path]);assert.ok(!path.includes('upload'));assert.ok(!path.includes('cdn'));
 if(path.startsWith('/v2/site/midia?')){assert.equal(method,'GET');assert.ok(path.includes('id_midia=104&limit=2&page=1'));return metadata;}
 assert.ok(path.includes('/DEST/derivacao/DESTF1/midia')||path.includes('/DEST/midias'));
 if(method==='GET')return {status:'success',data:path.includes('/midias?')?[...targetLinks,...targetExtra]:targetLinks};
 assert.equal(method,'POST');posts++;assert.deepEqual(body,{midiaId:[104]});
 targetLinks=[...targetLinks,{midia:104,ordem:position,principal:position===0,produtoDerivacaoCodigo:'DESTF1',loja:7}];mutateAfter();
 if(lose)throw Error('lost response');return postResult;
 }};
 return {c,get job(){return job},metadata,calls,get posts(){return posts},
 patch:p=>Object.assign(job,p),targetLinks:v=>targetLinks=v,
 parentExtras:b=>{targetExtra=b;},clock:v=>clock=v,budget:v=>budget=v,lose:()=>lose=true,postResult:v=>postResult=v,after:fn=>mutateAfter=fn};
}
test('release gate enables only authorized Preview branch, tenant and store',()=>{
 const store='6058abd1-96e5-465b-a1df-292e5cf76de3',env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/magazord-homologacao-etapa3',MAGAZORD_STORE_ID:store,MAGAZORD_BASE_URL:'https://homologacaosilveiralab.painel.magazord.com.br/api'};
 assert.equal(api.mediaReuseEnabled(env,store),true);
 for(const change of [{VERCEL_ENV:'production'},{VERCEL_ENV:'development'},{VERCEL_ENV:undefined},{VERCEL_GIT_COMMIT_REF:'main'},
 {VERCEL_GIT_COMMIT_REF:undefined},{MAGAZORD_BASE_URL:'https://livrariasul.painel.magazord.com.br/api'},{MAGAZORD_BASE_URL:undefined},{MAGAZORD_STORE_ID:'other'}])
 assert.equal(api.mediaReuseEnabled({...env,...change},store),false);
 assert.equal(api.mediaReuseEnabled(env,'other'),false);assert.equal(api.mediaReuseEnabled({},store),false);
});
test('only exact HTTP409 duplicate with conflict-free ID produces observation',()=>{
 assert.equal(api.duplicateEvidence(409,diagnostic,fp,now).candidateId,104);
 for(const [status,change] of [[400,{}],[201,{}],[409,{bodyRead:'invalid_json'}],[409,{remoteMessage:'File already exists'}],
 [409,{returnedMediaId:undefined}],[409,{returnedMediaId:0}],[409,{returnedMediaId:9007199254740992}],[409,{transmittedSha256:'bad'}]])
 assert.equal(api.duplicateEvidence(status,{...diagnostic,...change},fp,now),undefined);
});
test('resolution only reads remote, preserves identity and atomically makes media available',async()=>{
 const f=fixture(),before=structuredClone(f.job);await api.resolveMediaReuse(f.c);
 assert.equal(f.job.stage,'uploaded');assert.equal(f.job.media_id,104);assert.equal(f.posts,0);
 for(const key of ['id','registration_id','fingerprint','image_reference'])assert.equal(f.job[key],before[key]);
 assert.equal(f.job.reuse_evidence.origin,'reused');assert.ok(!JSON.stringify(f.job.reuse_evidence).includes('urlOriginal'));
});
test('operational authorization is mandatory, with no individual receipt',async()=>{const f=fixture();f.c.authorized=false;await assert.rejects(api.resolveMediaReuse(f.c));assert.equal(f.calls.length,0);assert.equal(f.job.stage,'upload_started');});
for(const [name,change] of Object.entries({tenant:{base:'https://production.invalid/api'},store:{store:'other'},actor:{actor:'other'}}))
 test('scope fails closed: '+name,async()=>{const f=fixture();Object.assign(f.c,change);await assert.rejects(api.resolveMediaReuse(f.c));assert.equal(f.calls.length,0);});
for(const [name,change] of Object.entries({empty:[],wrongId:[{id:105,tipo:6,tipoMidia:1,mimeType:'image/jpeg'}],wrongType:[{id:104,tipo:1,tipoMidia:1,mimeType:'image/jpeg'}],wrongMime:[{id:104,tipo:6,tipoMidia:1,mimeType:'text/html'}],ambiguous:[{id:104},{id:104}]}))
 test('candidate metadata rejected: '+name,async()=>{const f=fixture();f.metadata.data.items=change;f.metadata.data.total=change.length;await assert.rejects(api.resolveMediaReuse(f.c));assert.equal(f.job.stage,'upload_started');assert.equal(f.posts,0);});
test('preexisting media without ISBN source job or remote hash is eligible',async()=>{const f=fixture();f.patch({image_reference:'https://example.invalid/image.jpg'});await api.resolveMediaReuse(f.c);assert.equal(f.job.stage,'uploaded');assert.equal(f.posts,0);assert.equal(f.job.reuse_evidence.sha256,sha);});
test('mismatching internal reference digest remains blocked',async()=>{const f=fixture();f.patch({image_reference:'local-photo:v1:'+sha+':jpg:'+'c'.repeat(64)});await assert.rejects(api.resolveMediaReuse(f.c));assert.equal(f.calls.length,0);});
test('two resolution contenders produce one CAS winner',async()=>{const f=fixture();const r=await Promise.allSettled([api.resolveMediaReuse(f.c),api.resolveMediaReuse(f.c)]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.posts,0);});
test('first reuse GET-confirms main image after a single association',async()=>{const f=fixture();await api.resolveMediaReuse(f.c);await api.linkReusedMedia(f.c);assert.equal(f.job.stage,'linked');assert.equal(f.posts,1);assert.ok(f.job.reuse_evidence.confirmedAt);await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.posts,1);});
test('append preserves earlier order, cover and store exactly',async()=>{const f=fixture(1);await api.resolveMediaReuse(f.c);const before=structuredClone(f.job.reuse_evidence.beforeTarget);await api.linkReusedMedia(f.c);assert.deepEqual(f.job.reuse_evidence.beforeTarget,before);assert.equal(f.job.stage,'linked');});
test('changed target before CAS blocks all POSTs',async()=>{const f=fixture();await api.resolveMediaReuse(f.c);f.targetLinks([{midia:108,ordem:0,principal:true,produtoDerivacaoCodigo:'DESTF1',loja:7}]);await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.posts,0);assert.equal(f.job.stage,'uploaded');});
test('unexpected order/main or removal after association never marks linked',async()=>{const f=fixture(1);await api.resolveMediaReuse(f.c);f.after(()=>f.targetLinks([{midia:104,ordem:0,principal:true,produtoDerivacaoCodigo:'DESTF1',loja:7}]));await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.job.stage,'link_started');assert.equal(f.posts,1);await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.posts,1);});
test('lost association response is only reconciled by GET without a per-operation expiry',async()=>{const f=fixture();await api.resolveMediaReuse(f.c);f.lose();await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.job.stage,'link_started');assert.equal(f.posts,1);f.clock(now+120000);await api.linkReusedMedia(f.c,true);assert.equal(f.posts,1);assert.equal(f.job.stage,'linked');});
test('inconclusive GET cannot reconcile or repeat POST',async()=>{const f=fixture();await api.resolveMediaReuse(f.c);f.lose();await assert.rejects(api.linkReusedMedia(f.c));f.targetLinks([]);await assert.rejects(api.linkReusedMedia(f.c,true));assert.equal(f.job.stage,'link_started');assert.equal(f.posts,1);});
test('budget exhaustion blocks before any association',async()=>{const f=fixture();await api.resolveMediaReuse(f.c);f.budget(10000);await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.posts,0);});
test('repeated concurrent link calls have one POST winner',async()=>{const f=fixture();await api.resolveMediaReuse(f.c);const r=await Promise.allSettled([api.linkReusedMedia(f.c),api.linkReusedMedia(f.c)]);assert.equal(f.posts,1);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);});

test('parent checkpoints preserve sibling relationships and detect a sibling change',async()=>{
 const f=fixture();const sibling={midia:109,ordem:0,principal:true,produtoDerivacaoCodigo:'SIBLINGF1',loja:7};
 f.parentExtras([sibling]);await api.resolveMediaReuse(f.c);
 f.after(()=>f.parentExtras([]));await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.job.stage,'link_started');assert.equal(f.posts,1);
});
test('incomplete pagination blocks resolution',async()=>{
 const f=fixture();f.metadata.data.total=2;await assert.rejects(api.resolveMediaReuse(f.c));assert.equal(f.job.stage,'upload_started');
});
test('lost resolution acknowledgement never repeats upload or releases a changed proof',async()=>{
 const f=fixture(),cas=f.c.cas;f.c.cas=async(stage,patch)=>{await cas(stage,patch);throw Error('lost SQL acknowledgement');};
 await assert.rejects(api.resolveMediaReuse(f.c));assert.equal(f.job.stage,'uploaded');assert.equal(f.posts,0);
 await assert.rejects(api.resolveMediaReuse(f.c));f.c.cas=cas;await api.linkReusedMedia(f.c);assert.equal(f.posts,1);assert.equal(f.job.stage,'linked');
});
test('changed proof is not authorized even when media ID is valid',async()=>{
 const f=fixture();await api.resolveMediaReuse(f.c);f.job.reuse_evidence.sha256='c'.repeat(64);await assert.rejects(api.linkReusedMedia(f.c));assert.equal(f.posts,0);
});
